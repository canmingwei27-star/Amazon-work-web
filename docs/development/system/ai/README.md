# AI 接入

前端 `public/system/ai/` 的片段合入账号管理底部。后端 `server/system/ai/` 负责读写 AI 配置和调用 OpenAI 兼容接口。密钥通过 AES-256-GCM 加密，浏览器只接收掩码；AI 测试使用本地 mock。DeepSeek 预设为 `deepseek-flash` 和 `deepseek-v4-pro`，旧模型名兼容映射在前端服务商设置中。

`/api/ai` 读写设置，`/api/ai/chat` 对话测试。保存密钥后先刷新配置，再显示成功提示。业务模块复用 AI 客户端。定向测试为 `test/ai-settings.test.mjs`、`test/ai-chat.test.mjs` 与 `test/server.test.mjs`。

管理员可查看运行中及最近 20 条任务并单独停止运行中的任务。DeepSeek 官方接口的余额按需实时查询。Flash 和 V4 Pro 费用按回传 token 用量展示非高峰至高峰的美元估算区间，任务未回传的用量不计入估算。运行记录随服务重启清空。

## 全站运行状态

工作台通过 GET `/api/ai/runtime/events` 接收 SSE 状态快照，断开时使用 GET `/api/ai/runtime` 的轮询结果。Listing、关键词和通用图片请求从业务路由开始跟踪，响应头 `X-AI-Task-Id` 可关联当前页面收到的结果。成员查看并停止自己的任务，管理员还可查看和停止全站任务。POST `/api/ai/runtime` 传任务 ID 可停止单项。运行记录保存在服务进程中，重启后清空。

在服务端环境配置 `WORKBENCH_SEARCH_API_KEY` 后，工作台显示「联网核对」。Brave Search 只收到独立填写的检索关键词，模型接收检索摘要和用户明确提交的核对材料。工作台显示来源链接。该入口读取公开索引中的摘要，无法访问未接入的私有库。
