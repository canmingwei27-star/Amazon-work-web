# listing 模块

本页与[系统规范](../../SYSTEM.md)足够开始 Listing 的普通开发。调整共享 UI 或模型接口时，才查对应说明。

- 模块根目录为 `public/features/listing/`。左侧入口和工作台快捷方式都打开 `menu.html` 的二级菜单。子目录 `attachment/`、`manual/` 与 `library/` 分别对应附件生成、填写信息生成和 listing库。
- 附件页解析 DOCX、XLSX、CSV、TSV 或 TXT。后端读取单个 SKU、站点及语言；缺字段或检测到多个独立 SKU 时给出提示。变体短名由 AI 根据实际规格生成。设置面板从 `skll` 库读取当前技能，后端把所选 `SKILL.md` 规则交给模型。
- `server/features/listing/` 负责生成、修订、校验和 SKU 资料库。主标题最多 75 字符，商品亮点最多 125 字符，均含空格。后台专用 OE 只能进入后台搜索词。
- `/api/listing/generate` 生成草稿，`/api/listing/revise` 修改指定字段，`/api/listing/library` 按 SKU 读取、搜索或保存。生成与修改先预览；确认保存后更新同一 SKU。九图文本策划单独下载。
- 定向验证：`node --test test/listing.test.mjs test/ui-contract.test.mjs test/server.test.mjs`。
