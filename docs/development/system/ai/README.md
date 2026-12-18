# AI 接入

前端 `public/system/ai/` 的片段合入账号管理底部。后端 `server/system/ai/` 负责读写 AI 配置和调用 OpenAI 兼容接口。密钥通过 AES-256-GCM 加密，浏览器只接收掩码；AI 测试使用本地 mock。DeepSeek 预设为 `deepseek-flash` 和 `deepseek-v4-pro`，旧模型名兼容映射在前端服务商设置中。

`/api/ai` 读写设置，`/api/ai/chat` 对话测试。保存密钥后先刷新配置，再显示成功提示。业务模块复用 AI 客户端。定向测试为 `test/ai-settings.test.mjs`、`test/ai-chat.test.mjs` 与 `test/server.test.mjs`。
