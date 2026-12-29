# 通用

关键词库支持手动上传 Excel 并按产品归档。已有词性会保留，缺少的词性标为待确认。进入词库预览后可以筛选并逐行修订，再一次保存到对应 Excel。这两个操作无需调用 AI。

左侧「通用」进入二级菜单，选择「关键词分类」。深链为 `#general/keywords`。页面在 `public/features/general/`，服务在 `server/features/general/keywords.mjs`。

- 选择或粘贴卖家精灵 .xlsx，预先识别含「关键词」及「关键词翻译」的工作表。浏览器仅在剪贴板提供文件时支持文件粘贴。
- 目标站点为自由输入，按账号保存。产品资料支持表单、原文、AI 提取和自定义属性。表单已填写的值优先。
- 标题右上角复用系统 Skill 齿轮，范围为 `general-keywords`。同步 Car-parts 仓库后可选其关键词打标 Skill，开始分类前须选择并应用有效 Skill。运行中可停止，已填写资料和已选文件仍可继续使用。
- AI 只接收产品资料和待判断的关键词及译文。相同原关键词共用同一个结果。写回以工作表行号为准，在翻译右侧新增或复用「词性」。下载包含全部行，网页可按词性查看全部分类结果。分类完成后自动进入共享关键词库，统一使用站点的 MySQL 或本地 JSON 存储。可在同页切换到关键词库，先选择产品，再查看该产品历次分类结果和下载 Excel。同名产品归在一起，各次分类记录保留站点。
- 工作簿包含公式、合并单元格等依赖位置的内容时，先在 Excel 中手动插入「词性」列，服务随后直接写入该列。ExcelJS 支持范围以外的高级工作簿对象无法保证完整往返。

定向验证：`node --test test/general-keywords.test.mjs test/ui-contract.test.mjs test/server.test.mjs`。

## 图片生成

在「通用 → 图片生成」填写产品资料，可附竞品或评论资料及一张产品参考图。策划支持 Listing MAIN/PT01–PT06、普通 A+ 和高级 A+ 桌面及移动配对。可编辑每个图位的提示词、单独生成、预览与下载 PNG。浏览器按目标尺寸等比缩放并在需要时补白。

策划使用「AI 接入」的对话模型，上传参考图时要求模型支持视觉输入。同步 Car-parts 后会读取 `amazon-image-generation` 技能内容。生成使用 OpenAI 兼容的 `/images/generations`，附图时使用 `/images/edits`，接口须返回 `b64_json`。默认沿用 AI 接入的地址和密钥，模型默认为 `gpt-image-1`。服务端可配置 `IMAGE_API_ENDPOINT`、`IMAGE_API_KEY`、`IMAGE_API_MODEL`。
