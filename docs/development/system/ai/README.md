# AI 接入

前端 `public/system/ai/` 的片段合入账号管理底部。后端 `server/system/ai/` 负责读写 AI 配置和调用 OpenAI 兼容接口。密钥通过 AES-256-GCM 加密，浏览器只接收掩码；AI 测试使用本地 mock。DeepSeek 预设为 `deepseek-flash` 和 `deepseek-v4-pro`，旧模型名兼容映射在前端服务商设置中。

`/api/ai` 读写设置，`/api/ai/chat` 对话测试。保存密钥后先刷新配置，再显示成功提示。业务模块复用 AI 客户端。定向测试为 `test/ai-settings.test.mjs`、`test/ai-chat.test.mjs` 与 `test/server.test.mjs`。

管理员可查看运行中及最近 20 条任务并单独停止运行中的任务。DeepSeek 官方接口的余额按需实时查询。Flash 和 V4 Pro 费用按回传 token 用量展示非高峰至高峰的美元估算区间，任务未回传的用量不计入估算。运行记录随服务重启清空。

## 全站运行状态

已登录用户通过 GET `/api/ai/runtime` 查看运行中的 AI 请求数。页面底部仅在 AI 忙时显示提示。管理员可在 AI 接入区通过 POST 强制停止本轮全站 AI 请求，旧任务不能继续发送下一批；之后新发起的操作可正常运行。
