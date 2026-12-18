# 登录与账号

前端位于 `public/system/accounts/`，后端位于 `server/system/accounts/`。`/api/auth/*` 提供状态、首次初始化、登录和退出；`/api/accounts` 由管理员管理账号。首次初始化才导入环境变量账号。会话在内存中，Cookie `sf_session` 为 HttpOnly，网站重启需重新登录。

账号表格用 DOM API 渲染，当前账号的停用和删除按钮保持禁用。定向测试为 `test/auth.test.mjs` 与 `test/server.test.mjs`。
