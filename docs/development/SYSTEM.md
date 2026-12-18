# 系统规范

新任务先用[开发索引](../DEVELOPMENT.md)定位，只读本页和目标模块的说明。依赖的公共契约、跨模块接口或部署行为受影响时，再打开对应说明。采用定向检索和测试。

## 公共约定

- Node.js 24、ES Modules、原生 HTTP 和浏览器 JS/CSS。根 `server.mjs` 组装模块并分发，`server/core/` 提供页面组装、静态资源白名单和 HTTP 工具。
- 前端写请求通过 `public/ui/api.js` 的 `apiFetch` 携带 CSRF。鉴权在服务端完成，页面按钮显隐只反映权限。外部文本用 `textContent` 渲染。
- 需要持久化时复用 `JsonStore`。盘上文件名和存储键是数据契约，改动前检查旧记录与可重试行为。测试使用独立数据目录和虚构数据。
- 新业务模块采用「左侧主入口 → 二级菜单 → 子功能」。代码分别置于 `public/features/<模块>/` 和 `server/features/<模块>/`；子页面有独立子目录。菜单复用工作台卡片样式，工作台按需提供快捷方式。
- 平行的模块说明放在 `docs/development/features/<模块>/README.md`，系统服务说明放在 `docs/development/system/<服务>/README.md`。新增入口更新索引。普通修改更新受影响的模块说明。

## 验证和发布

- 本地启动命令为 `node --env-file-if-exists=.env server.mjs`。默认端口 3000；开发时显式设置 `DATA_DIR` 避开生产数据。浏览器需要验证实际交互时使用测试账号。
- 小改动优先运行模块测试。兼顾页面注册、登录或接口时运行 `node --test test/ui-contract.test.mjs test/server.test.mjs`；涉及公共逻辑扩大测试。CI 继续跑全量测试和 Docker 集成。
- 修改前核对远端与工作区差异，保留用户已有改动。仅在用户授权范围内推送或部署。提交、镜像发布和 NAS 安装分别核实。仅纯文档推送可用 `[skip ci]`，避免与待发布代码混推。
