# 开发与 AI 迭代手册

维护基线：2026-12-17，网站 v1.4.8。本文是定位索引，不代替实时源码、远端分支和接口契约。

## 快速接手

- 当前生产状态（2026-12-17）：网站 v1.4.8，NAS 容器 `amazon-work-web-dashboard-1`（host 3080→3000），已启用 MySQL 存储（库 `qipei`，表 `app_kv`），AI 接入为 DeepSeek（`deepseek-flash` / `deepseek-v4-pro`），更新助手 `amazon-work-web-updater` 正常。
- 仓库：[canmingwei27-star/Amazon-work-web](https://github.com/canmingwei27-star/Amazon-work-web)，发布分支 main。
- Node.js 24，ES Modules；原生 HTTP、原生浏览器 JS/CSS，无第三方运行依赖，无前端编译步骤。
- 仓库根目录直接包含 server.mjs、server、public、test、Dockerfile。历史 Codex 交付副本位于 outputs/sellfox-dashboard；新机器应以检出的仓库根目录为准。
- 先读根目录 AGENTS.md，再按下表定位；不必先通读全部代码或聊天记录。
- 当前没有前后端独立发布或浏览器热更新。小修改也是发布新网站镜像，Docker 复用未变化的层。
- 源码、CI、NAS 是三个不同状态：已提交 → CI 测试并发布成功 → NAS 助手安装并健康运行。报告完成情况必须区分。

本地启动：

```sh
node --env-file-if-exists=.env server.mjs
```

默认端口 3000；PORT 可覆盖。DATA_DIR 指向本地测试目录，避免操作生产数据。首次无账号时网页初始化管理员；测试可用虚构 DASHBOARD_USER / DASHBOARD_PASSWORD。不要复制生产密钥到测试环境。

## 目录架构

```text
Amazon-work-web/
├─ server.mjs                       应用组装、鉴权、CSRF、路由分发
├─ public/
│  ├─ ui/                           网页壳、工作台、导航、基础样式、共用卡片及背景
│  ├─ system/
│  │  ├─ accounts/                  登录页与账号管理
│  │  ├─ ai/                        AI 接入与对话测试
│  │  ├─ updates/                   系统更新页面和样式
│  │  └─ skills/                    skll 管理页面和样式
│  └─ features/listing/             左侧 listing 入口对应的模块根目录
│     ├─ menu.html                  listing 二级菜单
│     ├─ attachment/                附件生成、文件解析、skill 设置
│     ├─ manual/                    填写信息生成
│     └─ library/                   listing库
├─ server/
│  ├─ core/                         HTTP 工具、页面组装、静态资源白名单
│  ├─ system/
│  │  ├─ storage/                   MySQL 与本地 JSON
│  │  ├─ ai/                        模型调用、密钥加密及 AI 接口
│  │  ├─ accounts/                  登录、会话及账号路由
│  │  ├─ updates/                   更新路由、版本信息、更新桥与独立助手实现
│  │  └─ skills/                    目录、GitHub 同步及技能接口
│  └─ features/listing/             共用生成、修订和校验
│     └─ library/                   SKU 资料库存取
├─ updater/agent.mjs                已安装更新助手使用的兼容入口
├─ docs/                            开发与复刻说明
├─ test/                            模块、HTTP 和 Docker 测试
└─ Dockerfile / compose.yaml        容器与部署入口
```

页面壳只定义公共导航、页头和片段位置，`server/core/pages.mjs` 组合各模块的 HTML。各页面的脚本、片段和专属样式放在同一个功能目录；页面片段由服务端组装，不直接对外提供。共用色彩、基础表单、表格和卡片样式在 `public/ui/`；当前 `base.css` 保留历史全局兼容规则。Listing、账号、AI、更新与技能均有各自的样式文件。

`server.mjs` 负责组装服务和分发接口，写入权限仍由公共鉴权及对应模块处理。系统模块提供存储、AI、账号、更新和技能服务，业务模块按需调用。旧静态资源 URL 由白名单映射到新位置；数据卷、库表和 Docker 更新助手入口沿用已有约定。

## 修改定位表

| 请求类型 | 优先读取/修改 | 关联验证 |
|---|---|---|
| 颜色、间距、表格样式 | public/ui/base.css、public/ui/theme.css | 受影响页面视觉检查 |
| 长表格横向滚动条、工作区表头吸顶 | public/ui/table-scroll.js、style.css | 多行宽表、左右同步、切换模块、窗口缩放 |
| 页面入口、静态资源 | public/ui/shell.html、server/core/assets.mjs 静态白名单 | test/ui-contract.test.mjs、server.test.mjs |
| Listing 生成 | public/features/listing/listing.js、public/features/listing/listing.css、server/features/listing/generate.mjs、/api/listing/generate | 标题上限、字段结构、登录和 CSRF |
| 工作台首页（卡片、搜索） | public/ui/shell.html、public/ui/navigation.js、launcher.css | ui-contract.test.mjs |

工作台和 listing 二级菜单的入口卡片统一复用 launcher.css。布局使用 `launcher-shell`、`launcher-grid` 和 `launcher-tile`；没有搜索栏的菜单附加 `launcher-shell--without-toolbar`，让卡片首行与工作台对齐。
| 登录、账号、退出、权限 | server/system/accounts/auth.mjs、public/system/accounts/login.*、public/system/accounts/accounts.js、server.mjs | auth.test.mjs、server.test.mjs |
| skll 技能管理 | public/system/skills/、server/system/skills/ | skill-catalog.test.mjs、server.test.mjs |
| 持久化与 MySQL | server/system/storage/json-store.mjs | mysql-store.test.mjs |
| CSRF、统一网页请求 | public/ui/api.js、server.mjs | server.test.mjs；检查所有写入入口 |
| 账号管理（含 AI 接入/对话测试） | server/system/ai/settings.mjs、server/system/ai/chat.mjs、public/system/ai/settings.js、/api/ai、/api/ai/chat | test/ai-settings.test.mjs、test/ai-chat.test.mjs、server.test.mjs |
| 系统更新页面 | public/system/updates/updates.js、模块 view.html、server/system/updates/bridge.mjs | server.test.mjs、updater.test.mjs |
| Docker 替换/备份/回滚 | server/system/updates/agent/core.mjs、engine.mjs、agent.mjs | updater.test.mjs及 CI Docker 集成测试 |
| 部署、构建、安装 | Dockerfile、compose.yaml、install.sh、deploy.sh、install-autoupdate.sh、updater.compose.yaml、.github/workflows/docker.yml | CI；适用部署检查 |
| 版本号与发布说明 | package.json、Dockerfile LABEL、server/system/updates/releases.mjs | release-notes.test.mjs |

## 增量工作流程（节省 token 与时间）

1. 用一句话明确本次改动及验收条件；已有信息足够时直接做，不重复确认。
2. 核对当前分支及远端，读取相关文件的差异；没有本地 Git 时用 GitHub 工具核对分支头和所需文件，不照搬旧副本覆盖新版本。
3. 根据定位表，只搜索相关模块。例如：

```sh
rg -n "tablewrap|scrollLeft" public/ui/table-scroll.js public/ui/base.css
rg -n "api/updates" server.mjs public/system/updates/updates.js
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
                    ├─ server/system/accounts/auth.mjs / ai-settings / ai-chat → JsonStore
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
| /api/listing/generate | 登录用户用已配置 AI 生成单 SKU 双语 Listing；服务端验证字段长度、后台专用 OE 与补充禁词 |
| /api/listing/revise | 登录用户用 AI 修改预览稿指定字段；合并后重新执行完整校验 |
| /api/listing/library | GET 搜索或按 SKU 查稿，POST 将确认后的预览稿按 SKU 写入 JsonStore |
| /api/skills | GET 查询技能或查看 SKILL.md；管理员 POST 导入/同步，DELETE 删除本地记录 |
| /api/status | 当前版本、登录状态与 CSRF 令牌 |
| / | 登录后返回组装后的工作台页面 |

静态资源白名单在 `server/core/assets.mjs` 的 `PUBLIC_FILES` / `PRIVATE_FILES` 中维护；新增静态 JS 须同时加入 `public/ui/shell.html` 与服务端白名单。涉及写入使用 `apiFetch`（附带 CSRF），服务端验证输入与权限。不能仅靠隐藏按钮保护接口。页面面板通过 `public/ui/navigation.js` 的 `show(panelId)` 互斥切换，配合 `[hidden]` 显隐与 `motion.js` 淡入。新增面板须同步更新 `public/ui/navigation.js` 的 `panels`、`public/ui/shell.html` 的按钮与 `server.test.mjs` / `ui-contract.test.mjs`。

## 持久化与安全边界

- 可选 MySQL 存储：`server/system/storage/json-store.mjs`（`MysqlKv` + `JsonStore`），由 `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME/DB_PREFIX` 启用，表 `<prefix>_kv(name,value,updated_at)`；未配置或连接失败自动回退本地 JSON。`server/system/accounts/auth.mjs`、`server/system/ai/settings.mjs` 通过 `JsonStore` 读写，旧文件在库无记录时仍被读取（迁移兜底）。
- `/app/data` 是核心持久化目录；`users.json` 保存账号（用户名、角色、密码哈希、停用状态）；`ai-settings.json` + `ai-master.key` 保存加密后的 AI 配置；两者在启用 MySQL 时写入 `qipei.app_kv`（json 行 `users.json` / `ai-settings.json`）。`workspace.json` 为串行原子写入的工作区数据（当前仅保留历史结构，不再被当前界面读写）。
- 账号及密码哈希由 `server/system/accounts/auth.mjs` 管理（scrypt）；会话在内存，网站重启后需重新登录。环境变量账号仅首次导入，不用于覆盖已有账号。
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

## UI 与前端实现注意事项（避坑清单）

以下问题都是实际调试中踩过并已修复的，改动界面/前端时先对照，避免回退。

### 1. 面板切换与角色可见性
- 面板互斥切换统一走 `public/ui/navigation.js` 的 `show(panelId)`（`panels = ['launcher','listing-panel','skills-panel','accounts-panel','updates-panel']`），仅改 `hidden` 与 `body.launcher-mode`；新增面板必须同时改 `panels`、`public/ui/shell.html` 的按钮与 `server.test.mjs`/`ui-contract.test.mjs`。
- 账号管理/系统更新按钮初始带 `hidden`，登录后由各自脚本按 `role==='admin'` 取消隐藏；非管理员永远不显示。隐藏按钮不能作为权限保护，接口必须服务端校验角色。
- 「AI 接入」没有独立面板/侧栏按钮/首页卡片：它并入 `#accounts-panel` 底部（`.acct-ai` 分隔区），由 `ai.js` 在 `tab-accounts` 点击或 `#accounts` 深链时刷新。`ui-contract.test.mjs` 断言 `ai-panel`、`tab-ai`、`tile-ai` 不存在。
- 深链 `/#accounts`、`/#updates` 由 `launcher.js` 的 `openFromHash()` 触发对应按钮 click；只在页面加载/hashchange 时执行。

### 2. 静态资源与缓存
- 所有静态 JS/CSS 必须在 `server.mjs` 的 `PUBLIC_FILES`（免登录：仅 `/login.*`、`/api.js`、`/mountain-road.jpg`）或 `PRIVATE_FILES` 白名单中，且 `index.html`/`login.html` 里引用；漏加即 404，且 CSP 限制只能加载同源。
- 改前端后浏览器可能读缓存：测试或验收时用强刷/无缓存，或用本地 `PORT=3111 DASHBOARD_USER=... DASHBOARD_PASSWORD=... DATA_DIR=/tmp/... node server.mjs` 起实例验证（别指向生产数据目录）。不要提交真实数据卷。

### 3. 样式与布局
- 全局样式在 `public/ui/base.css`（单文件很长，含各版本追加的覆盖段），主题变量在 `public/ui/theme.css`（`--d-*`、`.sf-card` 等）；磨砂玻璃卡片是 `.sf-card`，三个面板共用侧栏 `aside.app-side` + 主区 `main.app-main` + `header#page-header`。
- 不要恢复旧版 `body.fitment-mode`、`#fitment-panel`、`.launcher-*` 等已删除规则（曾有遗留规则导致滚动条/布局错乱）。
- `#update-progress-wrap` 是两列网格：圆环 `.upd-ring` 在左，`.progress-head` 与 `#update-progress-note` 在右列；百分比 `#update-progress-value` 绝对定位叠在圆环正中（56×56），原箭头图标 `.ring-icon` 已隐藏。改进度 UI 时三处一起看。
- 系统更新按钮显示条件由 `updates.js` 按 `state.phase` 计算（`idle` 时下载按钮看 `available`，`downloading/backing_up` 时出现「停止安装」）；`setControlsDisabled` 里维护了按钮 id 列表，新增按钮需加入。
- 工作台首页卡片搜索：`.launcher-tile` 的 `textContent` 包含「尚未开放」等字样，搜索时按整块文本匹配；禁用卡片 `disabled`。

### 4. 表单与事件绑定（常见静默失败）
- 面板脚本都在 `DOMContentLoaded` 后初始化，但**脚本自身出错会静默中断后续绑定**：改动后打开浏览器控制台确认无 JS 异常（曾出现 `$('tab-ai').addEventListener` 因元素被合并/删除而抛错，导致 AI 表单不工作的风险——现状已无该引用）。
- `ai.js` 与 `accounts.js` 各自维护独立 `request()`（都基于 `api.js` 的 `apiFetch`，自动带 CSRF）；写请求要 `${...}` 返回 JSON 并用 `r.ok` 判断。不要直接 `fetch` 绕过 CSRF。
- 表单提交用 `onsubmit = async e => { e.preventDefault(); ... }` 并先禁用按钮、`finally` 恢复，防止重复提交。
- `ai.js` 保存密钥后先 `refresh()` 再设状态提示，否则成功提示会被刷新覆盖。
- 模型名用 `input list="ai-model-options"` + `<datalist>`；服务商切换时 `applyProvider(key, force=true)` 同时重建 datalist 选项，并在刷新时对旧模型名做兼容映射（`deepseek-chat` 等 → `deepseek-flash`）。
- `input type="password"` 的 `autocomplete="off"`、已配置时不清空输入框、占位符显示 `已配置：••••abcd`。

### 5. 系统更新相关的前端细节
- 圆环百分比文本由 `updates.js` 写入 `#update-progress-value`（`percent + '%'`），初始 0%；`data-state` 控制颜色（done 绿 / error 红 / 其他蓝）。
- 「停止安装」仅在 `downloading`、`backing_up` 两个阶段显示（`updates.js` 的 `canStop`），点击确认后 POST `{action:'stop'}`；执行中（restarting/health_check）不显示，后端也会拒绝并提示等待。
- 状态轮询只在页面打开时运行；刷新后以服务端 `status.json` 为准。更新事件列表只展示最近 25 条，页面上不单独展示历史列表。

### 6. 登录与账号页
- 登录页 `login.html`/`login.js`；会话 Cookie `sf_session` 为 HttpOnly，12 小时，内存会话，重启需重新登录。前端只用 `/api/auth/status` 判断 `user`（未登录 401/空）。
- 账号表格行用 DOM API（`createElement`+`textContent`）生成，不要用 innerHTML 拼用户数据；当前登录账号的停用/删除按钮禁用。
- 账号与 AI 配置写入走 `JsonStore`：MySQL 启用时落库并保留本地 JSON 一份；MySQL 读不到记录时回退读本地文件。前端不需要感知存储位置。

### 7. 验证方式（本机无 Docker/MySQL 时）
- 静态检查：`node --check <file>`；`node --test` 全量（Docker 集成测试在本地跳过）。
- 前端行为：用 Chrome headless + CDP 或手工起 `PORT=3111` 实例，登录测试账号（`DASHBOARD_USER/DASHBOARD_PASSWORD` 环境变量初始化）后点面板、填表单；AI 对话测试可用本地 mock HTTP 服务模拟 `/chat/completions`，把接口地址填成 `http://127.0.0.1:9556/v1`。
- 不要在测试中连接生产 MySQL；MySQL 相关用 `test/mysql-store.test.mjs` 的假连接池。

## 后端与部署运维注意事项（避坑清单）

### MySQL 存储
- 启用：容器环境变量 `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME/DB_PREFIX`（见 `.env.example`）。未配置 `DB_HOST` 时 `MysqlKv.enabled=false`，所有读写自动回退 `/app/data/*.json`；**配了但连接失败/认证失败会自动打印「回退本地 JSON 存储」并继续启动**（不会挂掉）。
- MySQL 8.4 默认 `caching_sha2_password`：mysql2 连接必须带 `allowPublicKeyRetrieval: true`（已写在 `server/system/storage/json-store.mjs`），否则报 `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` 并导致容器重启循环。
- 首次启用会尝试 `CREATE DATABASE IF NOT EXISTS`（需要 CREATE 权限，失败则忽略，要求库已存在），然后 `CREATE TABLE IF NOT EXISTS <prefix>_kv(name PK, value LONGTEXT, updated_at)`。
- 数据流：`JsonStore.writeJson` 同时写本地文件与 MySQL；`readJson` 先查 MySQL，无记录（或未启用）回退本地文件。所以**升级后首读不丢旧数据，旧行要等第一次写才进库**。`users.json` 与 `ai-settings.json` 各占一行（name 为文件名）。AI 主密钥 `ai-master.key` 仍在数据卷，**不在 MySQL**，备份/迁移时两者都要保留。
- 网络：网站容器须能解析 MySQL 容器名。当前 NAS 上 `mysql` 容器被手工 `docker network connect amazon-work-web_default mysql` 接入网站网络；**MySQL 容器重建后需重新 connect**（或把 mysql 服务写进同一 compose）。
- 不要泄露/提交 `DB_PASSWORD`；`.env` 在 `.dockerignore` 中，不会进镜像。

### 更新助手与部署
- 更新助手不随网站自动升级，修改 `server/system/updates/agent/` 后需重建 updater 容器并保留 `amazon-work-web_update-state`、`amazon-work-web_update-backups` 卷。
- 历史坑：网站容器反复重启或更新失败会留下 `transaction.json`，助手进入 `error 存在待恢复的更新` 并停止自动检查；处理方式：确认新容器已手动跑好 `healthy` 后，删除 `/updates/transaction.json` 并 `docker restart amazon-work-web-updater`（重启后助手会重新检查并可能再次安装 latest）。
- 更新助手 `latest` 摘要比较基于镜像 RepoDigests；如果手动 `docker pull`/`compose up` 换过镜像但不一致，助手可能再次升级一次，属正常。
- CI：普通代码提交会自动跑测试构建并发布 latest；纯文档/注释提交用 `[skip ci]`，但**如果同一次推送包含带 `[skip ci]` 的提交，整批可能都不触发构建**——发布新代码时不要与 `[skip ci]` 提交一起推。
- CI 的「Verify non-root data volume writes」步骤曾引用已删除的 `lib/fitment-store.mjs` 导致构建失败，现改为用 `server/system/accounts/auth.mjs` 在 `/app/data` 写读校验；改动后端模块时同步看 `.github/workflows/docker.yml`。

### 安全与已知待办
- 管理员密码、MySQL root 密码为初始弱密码，建议更换；`docker-compose.yml` 中环境变量为明文（含 `DASHBOARD_PASSWORD`、`DB_PASSWORD`），文件权限 700，注意不要同步到公共位置。
- 临时 SSH 公钥 `workbuddy-nas-check` 可能残留在 NAS `~/.ssh/authorized_keys`，可 `sed -i '/workbuddy-nas-check/d' ~/.ssh/authorized_keys` 清理。
- 测试数据/临时脚本不要提交；不要在仓库或日志中写入真实账号、密钥或数据卷内容。
