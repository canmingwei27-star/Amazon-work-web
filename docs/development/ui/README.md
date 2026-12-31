# 基础 UI 与导航

- `public/ui/shell.html` 是页面壳，含留空的工作台面板。`public/ui/navigation.js` 管理主导航和深链。应用从 `#<模块>/<子页>` 定位子功能；点击左侧模块回到二级菜单。
- 二级菜单复用 `public/ui/launcher.css` 的 `launcher-shell`、`launcher-grid`、`launcher-tile`。无搜索栏时使用 `launcher-shell--without-toolbar` 对齐首行。全局样式在 `base.css` 与主题样式中，模块专属样式放在对应功能目录。
- 模块 HTML 片段由 `server/core/pages.mjs` 组装。JS/CSS 在 `public/ui/shell.html` 和 `server/core/assets.mjs` 登记；同源 CSP 生效。表格滚动与动效使用 `table-scroll.js` 和 `motion.js`。
- 表单提交时禁用提交按钮，结束后恢复。账号权限由服务端检查。新增入口检查刷新、浏览器后退、窄屏和控制台错误。
- 表单区块复用 `form-panel`、`form-panel-header` 和 `form-panel-control`，分别用于外框、标题行与标题右侧控件。勾选展开使用 `label.form-toggle` 包裹复选框和文字，由业务模块控制对应字段的 `hidden` 状态。业务字段的网格和宽度由模块样式定义。
- 图片粘贴区复用 `paste-image` 样式和 `createPasteImage(box,status)`。容器可聚焦，内部提供预览图和移除按钮。组件负责粘贴、校验与预览，由业务模块读取 `value()` 并保存，已有图片通过 `restore(url)` 显示。
- 新增「Skill 按钮」统一在页面标题行右上角挂载 `createSkillPicker(details, {scope, defaults})`。系统组件提供齿轮、带说明的单选列表和应用按钮。请求 AI 前用 `getSelection()` 取得当前范围的有效选择。
- 定向验证：`node --test test/ui-contract.test.mjs test/server.test.mjs`。
## 工作台对话

首页对话通过 `POST /api/workbench/chat` 将自然语言整理为可编辑任务卡。页面跳转按已授权的模块执行；Listing 搜索和汽配单 SKU 生成复用原页面表单。点击任务卡按钮才启动实际操作。账号和更新页沿用原权限。任务卡保留在当前浏览器页面内。
