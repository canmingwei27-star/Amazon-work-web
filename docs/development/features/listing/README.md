# listing 模块

本页与[系统规范](../../SYSTEM.md)足够开始 Listing 的普通开发。调整共享 UI 或模型接口时，才查对应说明。

- 模块根目录为 `public/features/listing/`。左侧入口和工作台快捷方式都打开 `menu.html` 的二级菜单。子目录 `attachment/`、`manual/` 与 `library/` 分别对应附件生成、填写信息生成和 listing库。
- 附件页每批支持 1–8 份 DOCX、XLSX、CSV、TSV 或 TXT。按附件标注的 SKU 分组，无 SKU 的附件作为共用资料。单份文件多个独立 SKU 时先拆分。缺少站点或语言时提示。变体短名由 AI 根据实际规格生成。设置面板从 `skll` 库读取技能，后端把所选 `SKILL.md` 规则交给模型。
- 附件生成使用 NDJSON 报告读取、生成、校验与逐 SKU 结果。左侧对话展示操作状态和复查摘要，可发送资料更正后重新生成。更正按原始 SKU 保留。绑定父体 SKU 后关联子体，资料齐备且站点和语言一致时生成共用父体文案，整批稿件可一并下载；确认后仍按 SKU 保存。
- `server/features/listing/` 负责生成、修订、校验和 SKU 资料库。主标题最多 75 字符，商品亮点最多 125 字符，均含空格。后台专用 OE 只能进入后台搜索词。
- 填写信息生成的汽配 OE 模式按 SKU 精确读取汽配库，生成时由服务端重新读取。套装明细和共同适配作为商品资料，后台专用 OE 单独传入后台搜索词。常规模式使用手工资料。右上角设置从 skll 库读取技能，填写信息与附件各自保留当前页面会话中的选择。
- `/api/listing/generate` 生成草稿，`/api/listing/revise` 修改指定字段，`/api/listing/library` 按 SKU 读取、搜索或保存。生成与修改先预览；确认保存后更新同一 SKU。九图文本策划单独下载。
- 定向验证：`node --test test/listing.test.mjs test/ui-contract.test.mjs test/server.test.mjs`。
- 汽配模式勾选「使用套装级适配车型」时，只读取该 SKU 单独保存的适配资料。该字段为空时提示补录。未勾选时使用实物 OE 的共同适配。
