# Amazon 运营中心 · fnOS Docker

深蓝玻璃风格、山路背景的亚马逊运营中心网页，账号与系统更新由网页管理。Node.js 24，无第三方运行依赖，无前端构建步骤。

开发与 AI 接手：先读 [AGENTS.md](AGENTS.md)，再按 [开发手册](docs/DEVELOPMENT.md) 的定位表进行模块化增量修改。需要在一台全新设备上复刻整套平台时，按 [复刻搭建手册](docs/REBUILD.md) 操作（平时不需要读）。

## 一条命令部署

在飞牛开启 Docker，SSH 进入你希望保存项目的共享目录，执行：

```sh
curl -fsSL https://raw.githubusercontent.com/canmingwei27-star/Amazon-work-web/main/install.sh | sh
```

脚本下载本仓库到当前目录的 `amazon-work-web`，生成网站 admin 登录密码，尝试拉取 GHCR 镜像；镜像不可用时自动从源码构建。记下终端显示的登录密码。首次构建或拉取需要 NAS 可访问 GitHub、GHCR 或 Docker Hub。

打开 `http://100.66.1.3:3080`，使用生成的账号登录。不要在 GitHub、Issue 或聊天中填写密码或密钥。

也可以下载仓库后在飞牛 Docker 项目管理中选择 `compose.yaml`：先复制 `.env.example` 为 `.env` 并填写网站登录账号。

## 数据存储（可选 MySQL）

默认账号（`users.json`）与 AI 配置（`ai-settings.json`）写入数据卷 `/app/data`；如已在 Docker 部署 MySQL，可在网站容器环境变量中启用数据库存储：

| 变量 | 说明 | 示例 |
|---|---|---|
| `DB_HOST` | MySQL 主机（不设置则回退 JSON 文件） | `amazon-work-mysql` |
| `DB_PORT` | 端口，默认 3306 | `3306` |
| `DB_USER` / `DB_PASSWORD` | 数据库账号密码 | `root` / `****` |
| `DB_NAME` | 数据库名（缺失会报错，需预先 `CREATE DATABASE`） | `amazon_work` |
| `DB_PREFIX` | 表名前缀，默认 `app` → 表 `app_kv` | `app` |

启用后首次启动自动建表 `app_kv(name,value,updated_at)`；升级前已有的 `users.json` / `ai-settings.json` 在数据库无记录时仍会被读取（不丢数据），第一次写入后即以数据库为准，本地文件同时保留一份备份。

## 页面与功能

| 页面 | 功能 |
|---|---|
| 工作台（默认首页） | 留空的首页，功能从左侧导航进入 |
| 账号管理（仅管理员） | 新增账号（用户名、初始密码、角色：运营成员 / 管理员）、停用 / 启用、删除；被停用账号立即退出；当前登录账号不可停用或删除自己。页面下方含「AI 接入」：选择服务商（DeepSeek 默认：`https://api.deepseek.com`，模型可选 `deepseek-flash`（V4.1 Flash，默认）/ `deepseek-v4-pro`（V4 Pro，更强）；OpenAI：`https://api.openai.com/v1` + `gpt-4o-mini`；或自定义 OpenAI 兼容地址）并填写接口密钥（AES-256-GCM 加密保存、只回显掩码、可清除）及「对话测试」验证接口连通 |
| 系统更新（仅管理员） | 网站版本、更新状态、圆环进度与安装阶段说明、检查更新 / 下载更新 / 立即安装 / 重试、自动安装开关（每 5 分钟检查）、当前镜像版本与特性、最近备份、首次连接更新助手命令 |

侧栏导航：工作台、账号管理、系统更新（后两者仅管理员可见）。账号数据保存在数据卷的 `users.json`，修改环境变量不会重置已创建账号。

## Listing 生成

从左侧「listing」进入二级菜单，选择「附件生成」「填写信息生成」或「listing库」。附件支持 DOCX、XLSX、CSV、TSV 和 TXT，从内容提取单个 SKU、目标站点和语言。附件页设置用于选择 Listing skill。变体短名由 AI 根据产品规格生成。确认预览稿后按 SKU 保存，也可下载双语 Listing 和独立九图策划。listing库按 SKU、变体名称及标题搜索。稿件沿用 MySQL 设置和本地 JSON 回退。

左侧「skll」显示技能名称、用途、来源及状态。管理员可导入 SKILL.md、同步公开 GitHub 仓库的指定分支或删除工作台里的技能。同步以远端提交为版本依据，导入的 SKILL.md 文本用于生成规则。

## 通用 · 关键词分类

从「通用」进入「关键词分类」。选择或粘贴卖家精灵 Excel，填入本品资料。目标站点按账号保存。右上角齿轮使用系统 Skill 设置。分类后的文件保留原表行序，在「关键词翻译」右侧写入「词性」，并按产品自动归档。点击同页「关键词库」，先选产品，再查看或下载对应词库。

## 系统更新（独立更新助手）

推送 `main` 后 GitHub Actions 先跑测试，再构建 amd64/arm64 镜像；助手每 5 分钟检查已发布镜像，默认自动安装。需等 CI 成功发布后才可检测到更新。

### 现有飞牛部署，首次连接一次

目标须为 `amazon-work-web-dashboard-1`，Compose 项目 `amazon-work-web`、服务 `dashboard`，使用本仓库 GHCR latest 镜像和持久化 `/app/data`。在有 Docker 权限的飞牛 SSH 终端执行：

```sh
curl -fsSL https://raw.githubusercontent.com/canmingwei27-star/Amazon-work-web/main/install-autoupdate.sh | sh
```

脚本新增独立更新助手，首次自动升级会为网站挂载状态卷；保留现有端口、账号、密钥和数据。之后刷新网页、重新登录管理员即可管理更新。查看过程：`docker logs --tail=50 amazon-work-web-updater`。可选：将 `updater.compose.yaml` 作为独立 Compose 项目导入，二选一。

助手访问 Docker socket，拥有主机 Docker 管理能力；网站不挂载 socket。助手不发布端口，程序校验容器名、镜像来源和 Compose 身份，仅更新此网站。助手自身不随网站自动替换，后续升级助手需重建其容器并保留更新卷。

### 更新与恢复

- 下载时网站继续运行。切换时停止旧网站，备份 `/app/data`，重建并验证健康，成功后才删除旧容器。保留原端口、环境变量、数据卷、安全参数及普通网络；不删除原数据卷。
- 120 秒内健康检查未通过，恢复旧版容器。恢复为代码/容器恢复，**不会自动倒退数据文件**；更新前 tar 备份供人工恢复。备份卷 `amazon-work-web_update-backups` 仅助手访问，保留最近 5 份，每份上限 1GB；备份失败则中止更新并重启旧版。
- 数据格式标签 `io.amazon-work.data-schema` 改变时拒绝自动安装，需人工迁移。当前格式 1；历史无标签按 1 处理。失败镜像暂停自动重试，可网页手动重试或等待新镜像。中断通过事务日志恢复，已开始的手动请求不重复执行。
- 静态容器 IP、共享其他容器网络、非持久化数据目录需手动更新。重建保留 Compose 标签，但不修改飞牛原 YAML；如果后来强制重建丢失 `/updates` 挂载，助手会重新连接。不要同时运行其他更新器或手动重建同一容器。
- 网页关闭自动安装后仍定期检查。紧急暂停助手：`docker stop amazon-work-web-updater`，网站继续运行；恢复：`docker start amazon-work-web-updater`。

## 保存、更新与回滚

`workspace-data` 卷挂载到 `/app/data`，保存账号（`users.json`）等运行数据。保护数据卷访问权限。

```sh
# 项目目录中更新镜像
sh deploy.sh
# 查看状态与日志
 docker compose ps
 docker compose logs --tail=100 dashboard
```

更新镜像保留数据卷。**不要执行 `docker compose down -v`**，它会删除数据卷，账号也会随之丢失。若需要回滚镜像，可将 compose 的 `latest` 改成已发布的提交 SHA 标签。恢复账号需保留数据卷中的 `users.json`。

仓库 push main 后，GitHub Actions 运行测试并构建 amd64/arm64 镜像到 `ghcr.io/canmingwei27-star/amazon-work-web`。若匿名拉取失败，部署脚本自动源码构建，无需输入 GitHub Token。

## 开发与验证

基础 UI 放在 `public/ui/`；存储、AI、账号、更新和技能归入 `server/system/`，对应页面资源位于 `public/system/`；Listing 前后端分别位于 `public/features/listing/` 和 `server/features/listing/`。完整目录树和修改入口见[开发手册](docs/DEVELOPMENT.md)。

```sh
node --test
node --env-file-if-exists=.env server.mjs
```

覆盖登录/账号持久化、CSRF、系统更新助手与回滚、页面入口与脚本语法检查。健康检查只确认网站可用，不代表外部业务授权成功。当前开发机器没有 Docker，构建由 GitHub Actions 验证，飞牛实际运行需现场确认。

网站是单一共享工作区。管理员管理账号及系统更新。账号不开放公众注册，只有首次未初始化时可创建首位管理员；公开访问前请先完成初始化。通过公网访问时使用 HTTPS。

参考：[GitHub 官方 Docker 发布文档](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images)。
