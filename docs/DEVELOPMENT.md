# 开发与 AI 迭代手册

维护基线：2026-12-17，网站 v1.4.8。本文是定位索引，不代替实时源码、远端分支和接口契约。

## 快速接手

- 当前生产状态（2026-12-17）：网站 v1.4.8，NAS 容器 `amazon-work-web-dashboard-1`（host 3080→3000），已启用 MySQL 存储（库 `qipei`，表 `app_kv`），AI 接入为 DeepSeek（`deepseek-flash` / `deepseek-v4-pro`），更新助手 `amazon-work-web-updater` 正常。
- 仓库：[canmingwei27-star/Amazon-work-web](https://github.com/canmingwei27-star/Amazon-work-web)，发布分支 main。
- Node.js 24，ES Modules；原生 HTTP、原生浏览器 JS/CSS，无第三方运行依赖，无前端编译步骤。
- 仓库根目录直接包含 server.mjs、lib、public、test、Dockerfile。历史 Codex 交付副本位于 outputs/sellfox-dashboard；新机器应以检出的仓库根目录为准。
- 先读根目录 AGENTS.md，再按下表定位；不必先通读全部代码或聊天记录。
- 当前没有前后端独立发布或浏览器热更新。小修改也是发布新网站镜像，Docker 复用未变化的层。
- 源码、CI、NAS 是三个不同状态：已提交 → CI 测试并发布成功 → NAS 助手安装并健康运行。报告完成情况必须区分。

本地启动：

```sh
node --env-file-if-exists=.env server.mjs
```

默认端口 3000；PORT 可覆盖。DATA_DIR 指向本地测试目录，避免操作生产数据。首次无账号时网页初始化管理员；测试可用虚构 DASHBOARD_USER / DASHBOARD_PASSWORD。不要复制生产密钥到测试环境。

## 修改定位表

| 请求类型 | 优先读取/修改 | 关联验证 |
|---|---|---|
| 颜色、间距、表格样式 | public/style.css、public/workbench-theme.css | 受影响页面视觉检查 |
| 长表格横向滚动条、工作区表头吸顶 | public/table-scroll.js、style.css | 多行宽表、左右同步、切换模块、窗口缩放 |
| 页面入口、静态资源 | public/index.html、server.mjs 静态白名单 | test/ui-contract.test.mjs、server.test.mjs |
| 工作台首页（卡片、搜索） | public/index.html、public/launcher.js、launcher.css | ui-contract.test.mjs |
| 登录、账号、退出、权限 | auth.mjs、public/login.*、public/accounts.js、server.mjs | auth.test.mjs、server.test.mjs |
| CSRF、统一网页请求 | public/api.js、server.mjs | server.test.mjs；检查所有写入入口 |
| 账号管理（含 AI 接入/对话测试） | lib/ai-settings.mjs、lib/ai-chat.mjs、public/ai.js、/api/ai、/api/ai/chat | test/ai-settings.test.mjs、test/ai-chat.test.mjs、server.test.mjs |
| 系统更新页面 | public/updates.js、index.html、update-bridge.mjs | server.test.mjs、updater.test.mjs |
| Docker 替换/备份/回滚 | updater/core.mjs、engine.mjs、agent.mjs | updater.test.mjs及 CI Docker 集成测试 |
| 部署、构建、安装 | Dockerfile、compose.yaml、install.sh、deploy.sh、install-autoupdate.sh、updater.compose.yaml、.github/workflows/docker.yml | CI；适用部署检查 |
| 版本号与发布说明 | package.json、Dockerfile LABEL、release-notes.mjs | release-notes.test.mjs |

## 增量工作流程（节省 token 与时间）

1. 用一句话明确本次改动及验收条件；已有信息足够时直接做，不重复确认。
2. 核对当前分支及远端，读取相关文件的差异；没有本地 Git 时用 GitHub 工具核对分支头和所需文件，不照搬旧副本覆盖新版本。
3. 根据定位表，只搜索相关模块。例如：

```sh
rg -n "tablewrap|scrollLeft" public/table-scroll.js public/style.css
rg -n "api/updates" server.mjs public/updates.js
```

4. 做最小可用修改，不顺便重排压缩文件、批量格式化、升级依赖或抽象无关模块。当前部分文件较紧凑，按定位片段编辑即可。
5. 做有意义的定向验证，不为了简单样式修改新增镜像实现的测试。验证通过且无新疑点后，不反复跑相同检查。
6. 涉及公共逻辑时扩大检查；CI 仍负责全量测试、真实 Docker 更新/恢复验证及双架构镜像发布。
7. 按授权只推本次变化；更新相关文档并简报结果。无法确认 NAS 状态时明确说明。

定向测试示例：

```sh
node --test test/auth.test.mjs test/server.test.mjs
node --test test/updater.test.mjs
```

完整检查：`node --test`。真实 Docker 集成测试在 Linux CI 中运行：`DOCKER_INTEGRATION=1 node --test test/updater-docker.test.mjs`；普通本地测试默认跳过该项。当前测试会创建专用测试容器和卷，不应指向生产目标做试验。

## 架构、接口与扩展方式

```text
浏览器 public/* → server.mjs（会话/CSRF/权限）
                    ├─ auth.mjs / ai-settings / ai-chat → JsonStore
                    │      ├─ MySQL（DB_HOST 启用，表 `<prefix>_kv`）
                    │      └─ 回退 /app/data JSON 文件
                    └─ update-bridge → /updates 请求与状态
独立 updater/agent → Docker socket → 仅目标网站容器
```

主要路由：

| 路由 | 用途 |
|---|---|
| /healthz | 无登录健康检查 |
| /public 白名单：/login、/login.css、/login.js、/api.js、/mountain-road.jpg | 未登录可访问的静态资源 |
| /api/auth/status、login、bootstrap、logout | 登录状态、初始化和退出 |
| /api/accounts | 管理员账号管理（GET 列表 / POST 新增 / PATCH 停用启用 / DELETE 删除） |
| /api/updates | 管理员读取状态、检查、安装、自动更新设置 |
| /api/ai | 管理员读取 AI 配置（仅掩码）、保存密钥（AES-256-GCM 加密落盘）、清除 |
| /api/ai/chat | POST {message}：用已保存密钥调用 OpenAI 兼容 /chat/completions 做对话测试（DeepSeek 地址 `https://api.deepseek.com`，模型可选 `deepseek-flash`（V4.1 Flash，默认）/`deepseek-v4-pro`（V4 Pro）；模型缺省按地址推断；密钥不出服务器） |
| /api/status | 当前版本、登录状态与 CSRF 令牌 |
| / | 登录后返回工作台首页（index.html） |

静态资源白名单在 `server.mjs` 的 `PUBLIC_FILES` / `PRIVATE_FILES` 中维护；新增静态 JS 须同时加入 `public/index.html` 与服务端白名单。涉及写入使用 `apiFetch`（附带 CSRF），服务端验证输入与权限。不能仅靠隐藏按钮保护接口。页面面板通过 `public/launcher.js` 的 `show(panelId)` 互斥切换，配合 `[hidden]` 显隐与 `motion.js` 淡入。新增面板须同步更新 `launcher.js` 的 `panels`、`index.html` 的按钮与 `server.test.mjs` / `ui-contract.test.mjs`。

## 持久化与安全边界

- 可选 MySQL 存储：`lib/kv-mysql.mjs`（`MysqlKv` + `JsonStore`），由 `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME/DB_PREFIX` 启用，表 `<prefix>_kv(name,value,updated_at)`；未配置或连接失败自动回退本地 JSON。`auth.mjs`、`lib/ai-settings.mjs` 通过 `JsonStore` 读写，旧文件在库无记录时仍被读取（迁移兜底）。
- `/app/data` 是核心持久化目录；`users.json` 保存账号（用户名、角色、密码哈希、停用状态）；`ai-settings.json` + `ai-master.key` 保存加密后的 AI 配置；两者在启用 MySQL 时写入 `qipei.app_kv`（json 行 `users.json` / `ai-settings.json`）。`workspace.json` 为串行原子写入的工作区数据（当前仅保留历史结构，不再被当前界面读写）。
- 账号及密码哈希由 `auth.mjs` 管理（scrypt）；会话在内存，网站重启后需重新登录。环境变量账号仅首次导入，不用于覆盖已有账号。
- 写请求需要 CSRF token；代理下不要重新引入简单的 Origin/Host 相等判断。账号管理与系统更新仅管理员可用。
- 新增展示使用 `textContent` 等安全方式，外部数据不直接拼接为 HTML；不把真实业务数据放入日志或提交。
- 系统更新助手独立运行并访问 Docker socket；网页容器不挂载 socket。

## 后续维护记录

当前保留并生效的能力（更早的版本说明涉及已删除模块，不再列出）：

- 登录 / 账号 / 退出：玻璃卡片登录页，管理员可新增、停用、删除账号；会话 Cookie 为 HttpOnly，12 小时有效；写入使用同源 CSRF 令牌。
- 工作台首页：山路背景整图贴底（`<html>` 层），磨砂玻璃工具卡片与搜索框；卡片入口「评论分析 / 产品生图 / 图片策划 / 变体规划」为「尚未开放」占位。
- 系统更新：网页查看版本/状态/圆环进度（百分比数字在圆环正中央；下载/备份阶段可点「停止安装」取消，`stop` 请求在 `update-bridge` 中不受「更新正在执行」拦截，助手进程立即置停止标志并中止镜像拉取），检查更新、下载更新、立即安装、重试、停止安装（下载/备份阶段取消），自动安装开关（每 5 分钟检查），首次连接飞牛更新助手命令提示；更新记录列表不展示。
- Docker 更新助手：独立容器访问 Docker socket，仅操作目标网站容器；下载不断站、切换前备份 `/app/data`、健康检查失败自动恢复旧容器且不倒退数据；备份卷保留最近 5 份。
- 页面入口、静态资源白名单、接口、数据口径的改动须同步更新上述「修改定位表」「架构、接口与扩展方式」「持久化与安全边界」。
