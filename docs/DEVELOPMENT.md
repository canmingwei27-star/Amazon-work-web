# 开发与 AI 迭代手册

维护基线：2026-12-16，网站 v1.3.21。本文是定位索引，不代替实时源码、远端分支和接口契约。

## 快速接手

- 仓库：[canmingwei27-star/Amazon-work-web](https://github.com/canmingwei27-star/Amazon-work-web)，发布分支 main。
- Node.js 24，ES Modules；原生 HTTP、原生浏览器 JS/CSS，无第三方运行依赖，无前端编译步骤。
- 仓库根目录直接包含 server.mjs、public、test、Dockerfile。历史 Codex 交付副本位于 outputs/sellfox-dashboard；新机器应以检出的仓库根目录为准，不依赖旧会话路径。
- 先读根目录 AGENTS.md，再按下表定位；不必先通读全部代码或聊天记录。
- 当前没有前后端独立发布或浏览器热更新。小修改也是发布新网站镜像，Docker 复用未变化的层。
- 源码、CI、NAS 是三个不同状态：已提交 → CI 测试并发布成功 → NAS 助手安装并健康运行。报告完成情况必须区分。

本地启动：

```sh
node --env-file-if-exists=.env server.mjs
```

默认端口3000；PORT 可覆盖。DATA_DIR 指向本地测试目录，避免操作生产数据。首次无账号时网页初始化管理员；测试可用虚构 DASHBOARD_USER / DASHBOARD_PASSWORD。不要复制生产密钥到测试环境。

## 修改定位表

| 请求类型 | 优先读取/修改 | 关联验证 |
|---|---|---|
| 颜色、间距、表格样式 | public/style.css | 受影响页面视觉检查 |
| 长表格横向滚动条、工作区表头吸顶 | public/table-scroll.js、style.css | 多行宽表、左右同步、切换模块、窗口缩放 |
| 页面入口、静态资源 | public/index.html、server.mjs 静态白名单 | test/ui-contract.test.mjs、server.test.mjs |
| 总览、店铺、利润 | public/app.js、server.mjs 的 /api/dashboard、mcp.mjs | mcp.test.mjs、server.test.mjs |
| 商品同步、图片、库存字段 | sync.mjs、public/workbench.js、advanced.js | sync.test.mjs |
| 广告官方汇总报告 | campaign-report.mjs、public/official-ads.js、server.mjs 的 /api/reports | campaign-report.test.mjs |
| 广告小时诊断 | ads.mjs、public/ads.js、/api/ads | ads.test.mjs |
| 3/7/14日负毛利提醒 | sales-anomalies.mjs、public/sales.js | sales-anomalies.test.mjs |
| 关键词、竞品、Listing、素材、任务、日历、复盘 | public/workbench.js、advanced.js、workflows.js | ui-contract.test.mjs；涉及存储再测 workspace.test.mjs |
| MCP 协议、工具发现、分页 | mcp.mjs | mcp.test.mjs及使用它的业务模块测试 |
| 接口密钥配置 | settings.mjs、public/settings.js、/api/settings | settings.test.mjs、server.test.mjs |
| 登录、账号、退出、权限 | auth.mjs、public/login.*、accounts.js、server.mjs | auth.test.mjs、server.test.mjs |
| CSRF、统一网页请求 | public/api.js、server.mjs | server.test.mjs；检查所有写入入口 |
| 工作区结构、导入导出 | workspace.mjs、/api/workspace及对应前端 | workspace.test.mjs、业务相关测试 |
| 系统更新页面 | public/updates.js、index.html、update-bridge.mjs | server.test.mjs、updater.test.mjs |
| Docker 替换/备份/回滚 | updater/core.mjs、engine.mjs、agent.mjs | updater.test.mjs及 CI Docker 集成测试 |
| 部署、构建、安装 | Dockerfile、compose.yaml、install.sh、deploy.sh、install-autoupdate.sh、updater.compose.yaml、.github/workflows/docker.yml | CI及适用部署检查 |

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
node --test test/sync.test.mjs
node --test test/auth.test.mjs test/server.test.mjs
node --test test/updater.test.mjs
```

完整检查：`node --test`。真实 Docker 集成测试在 Linux CI 中运行：`DOCKER_INTEGRATION=1 node --test test/updater-docker.test.mjs`；普通本地测试默认跳过该项。当前测试会创建专用测试容器和卷，不应指向生产目标做试验。

## 架构、接口与扩展方式

```text
浏览器 public/* → server.mjs（会话/CSRF/权限）
                    ├─ mcp.mjs → 赛狐 MCP → 业务模块
                    ├─ settings/auth/workspace → /app/data
                    └─ update-bridge → /updates 请求与状态
独立 updater/agent → Docker socket → 仅目标网站容器
```

主要路由：

| 路由 | 用途 |
|---|---|
| /healthz | 无登录健康检查 |
| /api/auth/status、login、bootstrap、logout | 登录状态、初始化和退出 |
| /api/accounts | 管理员账号管理 |
| /api/settings、/api/status | 密钥保存/测试与应用状态 |
| /api/dashboard、/api/ads | 利润总览与小时广告诊断 |
| /api/reports | 官方广告报告创建、列表、读取 |
| /api/sync/products、/api/sync/shipments | 商品库存与货件同步 |
| /api/sales-anomalies | 负毛利快照读取/同步 |
| /api/workspace | 工作区读取、记录写入、导入和删除 |
| /api/updates | 管理员读取状态、检查、安装、自动更新设置 |

新增模块：按已有模块方式组织前端，保留导航互斥和 hidden 行为；新增静态 JS 须同时加入 HTML 和服务器白名单。涉及写入使用 apiFetch，服务端验证输入与权限。不能仅靠隐藏按钮保护接口。新增数据集合须更新 collections、读取默认值、备份验证与对应界面，兼容历史备份。添加容器所需后端文件时检查 Dockerfile COPY。

## 业务口径：不可随意改变

- 总览是利润报表，不是经营看板；销售额、销量、毛利可能与其他报表不同。排查时先比对报表类型、店铺、日期、站点时区、币种及结算/发货口径。
- 原币种不直接跨币种相加；界面支持查询换算币种与原币种分别展示。
- 广告业务判断优先用完整日期范围的官方 SP 活动汇总报告。小时报告是诊断，不保证能代替完整汇总。报告须校验店铺、日期、类型、重复行及下载来源。
- ACOS = 花费 ÷ 归因销售额 ×100%，严格大于25%提醒。花费大于0且销售额0单独标识；缺字段、空报告、失败、未知不能当作0或正常。
- 最近3/7/14日各自读取，包含所选截止日；默认截至昨日。周期重叠不能累计。毛利润≤-15 USD进入提醒；保存快照不代表实时数据。
- 商品图片来自接口返回，缺图使用占位，不猜造图片或补造指标。
- 关键词排名、竞品观察、负责人、补货周期、任务等部分内容来自人工/导入，不冒充赛狐实时数据。具体范围见 README 与 工作台结构.md。

## MCP 接入

服务地址 https://api-mcp.sellfox.com/mcp，密钥 X-MCP-Key 由网页管理员配置，服务器保存，不返回前端。

赛狐网关可能只暴露 sf_discover / sf_describe / sf_execute 三个外层工具，三个不代表仅有三个业务能力。未知业务先发现，缺完整当前契约再描述，按契约执行；mcp.mjs 负责握手、SSE、契约和分页。不要凭截图猜字段、参数或财务含义。分页未完成、限流和请求失败应明确显示；创建报告等可能有副作用的请求不盲目重试。

## 持久化与安全边界

- /app/data 是核心持久化目录；workspace.json 为串行、原子写入的工作区，version 当前为1。
- 集合：products、keywords、competitors、listings、inventory、tasks、searchterms、adjustments、shipments、assets、feedback、reviews、salesSnapshots。
- 账号及密码哈希由 auth.mjs 管理；会话在内存，网站重启后需重新登录。环境变量账号仅首次导入，不用于覆盖已有账号。
- 密钥 AES-256-GCM 加密保存，解密主密钥同在数据卷；不能把这种方式描述为数据卷泄露后仍安全。工作区导出不含密钥和账号。
- 写请求需要 CSRF token；代理下不要重新引入简单 Origin/Host 相等判断。读写权限以当前后端代码为准，不假定所有写入都只限管理员。
- 新增展示使用 textContent 等安全方式，外部数据不直接拼接为 HTML；不把真实业务数据放入日志或提交。

## 发布与系统更新

运行代码发布时核对版本位置：package.json、Dockerfile 镜像版本标签、release-notes.mjs 的 APP_VERSION 与 RELEASES、public/index.html 页头。服务端状态接口从 release-notes.mjs 读取版本。每个运行版本必须登记一条面向运营人员的简短特性说明，并写入 Docker 的 io.amazon-work.release-notes 标签。

main 推送触发 .github/workflows/docker.yml：全量 Node 测试 → amd64 测试镜像 → 数据卷权限验证 → 真实容器更新/失败恢复验证 → 发布 GHCR latest 与提交 SHA 标签，支持 amd64/arm64。不要仅凭推送成功声称镜像可用。

**纯文档提交**不改版本及运行文件，使用 `[skip ci]` 避免无意义重建。若以后配置路径过滤，仍应保证运行文件、Docker 和测试变动能正常触发 CI。

部署约定：

| 项目 | 默认值 |
|---|---|
| 镜像 | ghcr.io/canmingwei27-star/amazon-work-web:latest |
| Compose 项目 / 服务 | amazon-work-web / dashboard |
| 网站容器 | amazon-work-web-dashboard-1 |
| 主机端口 → 容器 | 3080 → 3000 |
| 独立助手 | amazon-work-web-updater |
| 更新状态卷 | amazon-work-web_update-state → /updates |
| 更新备份卷 | amazon-work-web_update-backups → /backups，仅助手 |

这些是项目约定，不是实时 NAS 状态；不要在新环境中盲目操作同名资源。实际数据卷沿用已有挂载，不猜测或重建。

助手默认每300秒检查远端摘要，可由网页关闭自动安装。下载期间网站运行；安装停止网站、归档数据、保留旧容器、替换并检查健康，成功才删旧容器且不删数据卷。失败恢复旧容器，不自动倒退数据文件。备份最近5份、单份上限1GB。格式标签 io.amazon-work.data-schema 当前1，无标签旧镜像视作1；不兼容迁移必须另行设计，不能伪造标签绕过保护。

助手仅接受 check/install/configure 动作，不提供任意 Docker API 代理。网站不挂 socket，助手有主机 Docker 管理能力。静态 IP/共享其他容器网络等特殊部署拒绝自动替换。助手程序自身不随网站自动升级，修改 updater/* 后不能承诺已运行助手会自动获得新代码，须独立部署助手并保留状态、备份卷。

## 常见排查入口

| 现象 | 优先检查 |
|---|---|
| 数据对不上 | 报表口径/日期/店铺/币种，而非直接修改数值 |
| 广告只有活动ID、指标为空 | 是否取了活动列表或空小时数据；改查匹配日期的官方报告 |
| 跨站请求被拒绝 | apiFetch 的 CSRF、重启后旧页面令牌、代理配置 |
| Docker socket permission denied | NAS SSH 用户权限，必要时 sudo；不要 chmod 666 socket |
| 网页没有新功能 | CI 是否成功、镜像是否发布、助手日志、容器版本、刷新并重新登录 |
| 更新按钮不可用 | 管理员角色、助手心跳、/updates 挂载、进行中的更新 |
| 助手异常 | 只读查看 `sudo docker logs --tail=100 amazon-work-web-updater`，不要先删除容器和数据卷 |

## 新会话可直接使用的提示词

> 请接手 canmingwei27-star/Amazon-work-web。先读 AGENTS.md 和 docs/DEVELOPMENT.md 的定位表，核对当前远端分支。仅阅读并修改本次功能相关模块，做必要的定向验证，不扫描全仓库或重写无关功能。保持赛狐数据口径、登录权限和 Docker 数据卷兼容。此次需求：……；完成后是否推送：……。

## 后续维护记录

- v1.1.0：登录/账号/退出、产品缩略图、负毛利周期提醒、CSRF及报表来源修正。
- v1.2.0：网页系统更新与独立 Docker 更新助手。
- v1.2.1：长表格底部悬浮横向滚动条，随当前可见表格同步。
- v1.2.2：工作区表格表头吸顶固定，随横向滚动对齐，离开表格自动隐藏。

- v1.2.3：表头固定覆盖所有 main .tablewrap 表格，外层背景对齐卡片、内层裁切对齐表格，横向滚动不侵入卡片留白。
- v1.2.3 同步采用圆润毛玻璃工作区：渐变背景、半透明卡片、统一圆角；无 backdrop-filter 时保留浅色实底回退。

- v1.2.4：public/motion.js 管理导航切换轻量滑入；style.css 管理按下、悬停及弹窗反馈。尊重减少动态效果设置；不接管滚轮，不给同步横向滚动加平滑延迟。

- v1.2.5：业务表格金额、小数指标及百分比固定两位；计数和标识保留原类别。格式化只作用于展示，原始数据、计算、备份及原始详情保持精度。

- v1.2.6：总览统一金额币种入口，修改筛选自动刷新并合并进行中的请求，丢弃旧条件结果；利润明细移除币种列，金额用货币符号和两位小数。利润归属兼容实际返回的 shopInfos[].shopId/shopName（外层 shopId 可能为空）。
- v1.2.7：系统更新记录增加版本号和版本特性列；服务端为旧助手的最近一次完成记录补充当前版本，并从版本清单补充特性。新版助手会把镜像标签中的版本及特性写入后续事件。
- v1.2.8：全局查询时间改为赛狐风格日期范围按钮，提供双月日历及今天、昨天、本周、上周、本月、上月、近 3/7/14/30 天和“不含近 2 天”快捷规则；选定后写回真实开始/结束日期并立即重新查询，仍遵守利润报表单次最多 32 天限制。


销售异常（v1.2.11）：利润报表请求统一 USD，只有返回币种 USD 且毛利润 ≤ -15 才显示；未知币种计为未知。销量和销售额沿用利润报表。广告点击、花费来自同周期商品分析 dim_type=4/sub_type=0 的单 SKU 唯一匹配；ACOS=花费/广告销售额×100，CPC=花费/点击，零分母或缺失显示 —，不与利润费用混算。旧快照同样过滤阈值；更新后需重新拉取广告指标。CSV 包含新增列。


v1.2.12：销售异常读取全部美元负毛利，页面下拉互斥分类为 0<亏损≤5、5<亏损≤10、亏损>10 美元（默认），卡片、表格及 CSV 同步筛选。退货率=同周期利润报表 returnNum/salesNum×100，缺失或销量为零显示 —，CSV 输出百分数。旧快照需重新拉取以补全轻微亏损和退货率。

销售异常增加一日周期（所选截止当天，默认昨日），周期下拉默认最近7日；CSV按所选周期及亏损分类导出。修改截止日时，一日周期随截止日变化。



## v1.3.0 集成分析
入口 integration.mjs、public/integration.js。GET /api/integration/shops 读取授权店铺；GET /api/integration 要求 shop/start/end，最多186天，scope为赛狐0至5范围。在线商品与MSKU期间分析按店铺+MSKU唯一匹配，成本来自配对SKU的purchaseCost/headTripCost，成本币种按店主说明默认CNY，不与销售币种混算。旧导航及初始化脚本移除，旧数据和API兼容保留。查询由用户触发，不代表后台定时同步。

成本换算：public/cost-conversion.js，输入汇率方向为1目标币种=N CNY。人民币成本除以N，缺失金额或无效汇率保留未知；人民币目标使用1。CSV包含原值、目标币种、汇率及换算结果。仅重算采购和头程展示，不改变历史利润。

万里汇：GET /api/fx/worldfirst?target=USD，服务端WORLDFIRST_API_KEY、WORLDFIRST_API_BASE，使用Enhanced API Bearer认证和/api/open/v1/fx/rates/query。只查询，不创建报价或兑换；卖出目标币种10000、买入CNY，clientRate作为CNY/目标币种。页面显示报价时间、参考金额，CSV带来源及时间。无授权或失败不替代其他数据源。Docker需显式传入上述环境变量。官方文档：https://docs.worldfirst.com/wfdocs/api-sdk/query_rates 。

成本分析默认使用手动参考汇率，不要求万里汇API授权。官网入口只供查询，不代表自动同步；截至2026-11-17未验证到免登录公开行情接口，不能声称已接入公开实时汇率。此前账户API实现保留为可选服务端能力，默认隐藏入口。

集成分析汇率统一手动填写，移除万里汇查询入口及前端请求；币种变化清空汇率。商品首列使用在线产品mainImage，HTTPS校验、懒加载及加载失败占位；CSV导出图片地址。

集成分析排序：字段与升降序选择、表头点击切换，数值按数值排序，空值两种方向均置后，相等值保持原序。支持换算金额排序，导出沿用当前筛选排序；可恢复接口原始顺序。

移除今日总览导航及app.js初始化，默认显示集成分析，避免后台自动触发旧总览查询；旧总览DOM/API仅兼容保留。

自定义列：column-settings.js，勾选显示项、搜索、拖拽/按钮调序、固定左列、保存应用/取消/恢复默认。配置保存于当前浏览器localStorage；CSV使用当前可见列顺序。数值排序仍可点击表头。

列布局支持每列60至800px宽度、全表左右/上下内边距0至40px；固定布局避免长文本撑宽，截断文本可悬停查看；配置沿用localStorage，固定列偏移按配置宽度计算。

列宽直接拖动原始表头右边界调整（Pointer Events及捕获，支持触屏），松开自动保存，方向键每次10px。弹窗移除列宽数值编辑，保留显示/顺序/固定设置。

## v1.3.4 车型配对

导航「车型配对」打开 /fitment，沿用现有登录。/api/fitment 使用现有 CSRF 校验及 ETag 写入校验。OE、SKU 和适配资料由 Workspace 原子写入 /app/data/workspace.json 的 fitment 字段。旧数据缺少此字段时视为空库。车型页面支持导入原独立汽配工作台的 JSON 备份。通用工作区备份恢复保持当前车型资料，车型迁移请使用车型页面的独立导入导出。匹配在浏览器按确定的车型字段和年份规则运行，无外部服务依赖。

## v1.3.5 工作台首页

登录后默认展示工具首页。public/launcher.js 切换现有导航面板，public/launcher.css 仅给工具首页应用全屏山路背景、透明导航及磨砂卡片。集成分析和其余现有数据页面沿用原样式。首页搜索只过滤工具入口。

## v1.3.6 删除账号

管理员可在「账号管理」删除其他账号（DELETE /api/accounts，body {id}），需二次确认；不能删除当前登录账号。删除立即写入 users.json 并清空该账号全部会话，用户名可再次创建；账号删除仅移除 users.json 中的记录，共享工作区数据不受影响。


## v1.3.7 界面统一

public/workbench-theme.css 为独立页面提供与主工作台一致的侧栏、页头、圆角玻璃卡片、输入框和按钮样式，/fitment 改为引入该主题并复用统一侧栏（工作台、集成分析、车型配对、接口设置；管理员另见账号管理、系统更新），去掉了原深紫独立主题。集成分析筛选区由 .wb-tools 改为 .int-toolbar 紧凑工具栏加 .int-rate 汇率行，控件分两行对齐；页面头部隐藏重复的 WORKSPACE 小字（启动器模式除外）。新增静态 CSS 已加入 server.mjs 白名单。


## v1.3.8 全站暗色界面

style.css 末尾以 `--d-*` 变量追加暗色主题层（深蓝夜色渐变背景、`#ffffff0a` 磨砂卡片、蓝色主按钮、暗色输入框/表格/日历/弹窗/浮动表头），不修改原浅色规则与任何结构；workbench-theme.css 同步一套暗色变量供 /fitment 使用，fitment.html 内联颜色改为引用变量；login.css 登录页配色与主站一致。首页启动器保留山路背景与深色卡片。如后续新增浅色全局样式，需在末尾暗色层补对应规则。


## v1.3.9 界面统一与入口精简

- 首页启动器保留山路背景、透明导航与磨砂卡片（launcher.css / launcher-mode），其余面板（账号管理、系统更新）在离开首页时自动恢复工作台暗色主题，不再残留首页样式。
- 集成分析功能从界面移除：index.html 删除 `#integration-panel`、导航 `tab-integration`、首页「集成分析」卡片及 integration.js、integration-sort.js、column-settings.js、cost-conversion.js 四个脚本引用；public/launcher.js、accounts.js、settings.js、updates.js 中相关面板 ID 一并清理；/fitment 侧栏移除「集成分析」链接。server.mjs 的 /api/integration 接口及 integration.mjs 后端模块暂时保留以兼容旧链接，后续版本可再删。
- 车型配对页 `/fitment` 改为复用主工作台外壳：`app-side` 侧栏、`app-main` 主区域、页头与卡片样式与 index.html 同源（style.css + workbench-theme.css），仅保留自身内容区的少量局部样式。
- 「接口设置 / MCP 密钥」前端入口移除：index.html 删除 `tab-settings` 按钮与 `#settings-panel` 面板及 settings.js 引用；服务端 /api/settings 与 settings.mjs 暂保留（其他模块仍读取已保存密钥），如需彻底停用 MCP 请另行确认。


## v1.3.10 全站统一山路背景皮肤

- 所有页面（首页启动器、账号管理、系统更新、车型配对、登录页）统一使用 `/mountain-road.jpg` 全屏背景 + 透明侧栏 + 磨砂玻璃卡片（`#263139ab` 圆角 22px）+ 白色文字。主工作台由 `style.css` 末尾的 v1.3.10 皮肤层覆盖（不再区分 launcher-mode 的平面暗色页面）；车型配对通过 `workbench-theme.css` 同步；登录页 `login.css` 改同一背景与玻璃卡片。
- `server.mjs` 的 `publicFiles` 加入 `/mountain-road.jpg`，登录页未登录时也能加载背景图。
- 移除了 `/fitment` 侧栏残留的「接口设置」链接。


## v1.3.11 更新进度条图标

系统更新面板的安装进度由浏览器默认进度条改为圆环进度（`#update-progress` 隐藏，JS 在 `#update-progress-wrap` 插入 `.upd-ring` SVG：圆环轨道 + 蓝色进度弧 + 居中向上箭头）。完成时圆环变绿，失败/阻断变红；百分比仍显示在右侧。其余页面结构与样式未改。

## v1.3.12 页内切换与首页背景修复

- 车型配对不再整页跳转：`index.html` 增加 `#fitment-panel` 内嵌 iframe，侧栏「车型配对」和首页卡片点击后在页内加载 `/fitment?embed=1` 并淡入（`.panel-fade`）；fitment 页在 embed 模式下隐藏自身侧栏和页头。`server.mjs` 的 CSP `frame-ancestors` 由 'none' 放宽为 'self' 以允许同源 iframe。
- 首页背景图修复：`launcher.css` 的 `body.launcher-mode` 背景由不透明纯色改为 transparent，山路 `::before` 背景重新可见。
- 面板切换复位滚动到顶部（`accounts.js`、`updates.js`、`launcher.js`），`html` 平滑滚动关闭并禁用 `overflow-anchor`，避免切换时页面乱跳和惯性滚动导致的“跳回首页”。新增导航协调监听，非首页入口统一隐藏首页与残留面板。


## v1.3.13 移除更新记录

系统更新面板中的「更新记录」表格（`#update-events`）连同 `updates.js` 中填充该表格的逻辑一并删除；后端 `status.json` 仍保留事件数据，仅界面不再展示。

## v1.3.14 清理隐藏模块

- 删除已无入口的界面与脚本：overview / ads-panel / wb-panel / sales-panel 面板，以及 ads.js、advanced.js、app.js、column-settings.js、cost-conversion.js、date-range.js、integration-sort.js、integration.js、official-ads.js、sales.js、settings.js、workbench.js、workflows.js。
- 删除对应后端模块与接口：settings、reports、sync、sales-anomalies、workspace、ads、fx/worldfirst、integration、dashboard 等路由及相关模块（ads.mjs、campaign-report.mjs、integration.mjs、sales-anomalies.mjs、settings.mjs、sync.mjs、worldfirst.mjs、workspace.mjs、mcp.mjs），以及它们对应的测试。
- server.mjs 只保留：认证/账号、车型配对 /api/fitment、系统更新 /api/updates、/api/status（只返回版本与登录信息）；workspace.json 的读写改为只服务 fitment 字段。
- 前端入口保留：工作台（首页）、车型配对、账号管理、系统更新、登录页。


## v1.3.15 修复车型配对保存冲突

`server.mjs` 的 /api/fitment PUT 原先用 `req.headers['if-match']` 与带引号的 ETag 严格比较；浏览器首次加载发送的 If-Match 为 `"null"`（未带引号的旧值），导致首次保存全部返回 412「资料已更新，请刷新页面后重新提交」。现改为：客户端必须携带 If-Match，且值需等于当前 ETag（带引号）或其去引号形式，否则返回 412。已端到端验证单品录入、资料库查看/编辑/删除、套装补录、共同适配计算、备份导入导出与登录页。


## v1.3.16 整张背景贴底 / 空库弹窗修复

- 背景：所有页面（含首页、账号管理、系统更新、车型配对、登录页）统一为 `<html>` 一层 `background: url(/mountain-road.jpg) center/cover no-repeat fixed`，`body` 与内容层全部透明叠加，不再使用 `body::before` 或分页面背景；修复返回首页时背景消失。
- `/api/fitment` GET 空库时返回 `{version:1,oe:{},kits:{}}`（validateBackup 需要 version），修复页面出现「无法读取工作区资料：备份格式无效」。

## v1.3.17 重构

- 服务端拆分：`server.mjs` 只保留路由与装配；车型配对持久化与 ETag 条件写逻辑拆到 `lib/fitment-store.mjs`，校验/归一化纯函数拆到 `lib/fitment-service.mjs`，HTTP/CSRF/静态文件工具拆到 `lib/http-util.mjs`。
- 前端导航冲突修复：`public/launcher.js` 成为唯一的面板切换与页内车型配对加载协调器（`window.__wbShowPanel`）；`accounts.js`、`updates.js` 不再各自操作其他面板，只负责本页数据刷新与轮询。
- `updates.js` 重写为清晰的小函数（渲染/进度环/按钮状态分离），保留原有圆环进度、检查/下载/安装/重试四按钮和 5 秒轮询。
- 构建修复：`Dockerfile` 的 COPY 列表更新为现存模块并复制 `lib/`；CI 的非 root 数据卷检查改为验证 `FitmentStore`（此前引用的 `settings.mjs` 已在 v1.3.14 删除）；新增 `test/fitment-store.test.mjs` 与全部前端脚本语法检查。

## v1.3.18 车型配对整页内嵌 / 侧栏清理

- `launcher.js` 新增 `fitment-mode`：切到车型配对时隐藏外层侧栏、页头与首页卡片，`#fitment-panel` 以 fixed 全屏 iframe 覆盖视口，iframe 内直接显示车型配对页自己的侧栏、页头和内容（不再使用 `embed-mode` 隐藏自身侧栏），因此不再出现「运营工作台」大标题、首页卡片与内嵌页叠加的重复界面。切回工作台/账号管理/系统更新时自动退出 `fitment-mode`。
- 两个页面的侧栏都删掉了「亚马逊运营中心」副标题（`<small>`）。
- `style.css` 末尾追加 `.app-side{background:transparent!important;backdrop-filter:none!important}`，去掉车型配对页侧栏的半透明渐变/模糊层，整张山路背景从最底层无接缝铺满（之前侧栏底部与背景之间有一道可见接缝）。

## v1.3.19 内嵌车型配对页侧栏导航修复

- 车型配对作为整页 iframe 内嵌后，iframe 内的侧栏链接（工作台/账号管理/系统更新/车型配对/返回工作台）原先只能在 iframe 内部跳转，外层主页面无变化，表现为「点击没有反应」。
- `fitment.js` 在 `window !== window.top` 时监听 `aside a[href]` 与 `.fit-nav a.sf-btn[href]` 的点击，通过 `postMessage({type:'wb-navigate', hash})` 通知外层；`launcher.js` 监听 message 后切换外层对应面板（空 hash → 工作台，accounts → 账号管理，updates → 系统更新）。独立打开 /fitment 时仍走普通链接。

## v1.3.20 车型配对内嵌保留外层侧栏

- 问题：v1.3.18 打开车型配对后隐藏外层 <aside>，用户看到的是 iframe 里的侧栏；点击其「账号管理/系统更新」依赖 iframe→外层 postMessage，在缓存/时序下失效（点了没反应）。
- 方案：`body.fitment-mode` 不再隐藏外层侧栏，外层侧栏固定 235px 竖直显示并置于最上层（`z-index:5`，强制小屏断点也不变横排）；`#fitment-panel` 以 fixed 定位在侧栏右侧（left:235px）。`launcher.js` 在 iframe load 后向同源 iframe 注入 `<style id="wb-embed-style">` 隐藏 iframe 内部的 `.app-side`、`header` 与「返回工作台」，使页面只有一套侧栏与一份内容。外层侧栏按钮（工作台/车型配对/账号管理/系统更新）始终可用，不再依赖消息桥。原 `wb-navigate` 消息桥保留作为兜底。

## v1.3.21 删除车型配对模块

- 删除 `public/fitment.html`、`public/fitment.js`、`public/fitment-data.js`、`lib/fitment-store.mjs`、`lib/fitment-service.mjs` 及 `test/fitment-store.test.mjs`。
- `server.mjs` 移除 `/api/fitment`（GET/PUT+ETag）、`/fitment` 静态路由、`FitmentStore` 初始化与登录重定向中的 `/fitment`。
- `index.html` 移除侧栏「车型配对」链接、首页「车型配对」卡片、`#fitment-panel` iframe；`launcher.js` 移除 iframe 加载协调与 `wb-navigate` 消息桥；`style.css` 移除全部 `fitment-mode/#fitment-*` 规则。
- 侧栏现在只有「工作台 / 账号管理 / 系统更新」，首页卡片仅剩四个未开放入口。
