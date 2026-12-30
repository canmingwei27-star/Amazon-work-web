# 汽配模块

左侧「汽配」位于 `listing` 下方，对应 `public/features/automotive/` 根入口。二级菜单与工作台复用卡片布局。

「汽配 → SKU」内提供 SKU 录入、套装目录、OE 录入和 OE 查询。原 OE 录入链接兼容跳转至同一 SKU 工作区。

| 子功能 | 路径 | 行为 |
|---|---|---|
| OE录入 | `oe-entry/` | 粘贴图片并随 OE 保存，可单独使用 skll 整理适配文字 |
| OE 查询面板 | `oe-search/` | 从 OE 录入页的「OE 查询」按钮打开。按 OE 号或零件名称检索，精确件号优先。每页显示 30 条已保存 OE，可编辑或删除 |
| 批量图片 | `batch-images/` | 按 SKU 读取配件、数量、关联图和共同适配，在浏览器合成主副图及 A+。支持模板管理、图层编辑、AI 文案审核、分组 ZIP 与 SKU 图库 |

编辑复用 OE 录入表单，保留 OE 号和未更换的图片。删除前确认，已绑定 SKU 的 OE 须先解除关联。删除会刷新 CSV 与 OE 图文台账，数据库保留删除标记以避免从旧本地副本恢复记录。

OE 查询用紧凑列表显示缩略图、OE 号和名称，详情区只展示当前选中条目。适配资料中的 Markdown 标题、强调和列表渲染为文本结构。查询和浏览共用分页，完整详情在有界区域中滚动。OE 录入有内容时可用「清除」重置当前表单，数据库记录保留。
| SKU录入 | `sku-entry/` | OE 数量与明细行数联动，可设置数量、主配件或仅后台搜索词；套装目录可按 SKU 或名称检索所有已保存记录 |

OE 卡片按件号精确回填已有资料和图片。SKU 页的套装级适配与 OE 卡片共用右上角的 Skill，可用本次整理指令覆盖。独立 OE 与 SKU 的 Skill 选择分别按账号保存，可在刷新、重新登录后恢复。套装级车型适配、备注、套装系列及上架周期随 SKU 保存。套装目录左侧搜索和切换 SKU，右侧可切换套装明细、共同适配表和单个 OE 适配。

套装目录详情可通过「套装备注」查看已保存备注，也可编辑或删除。编辑复用 SKU 表单，按原 SKU 保存，拒绝覆盖已变化或已删除的版本。新增或编辑保存成功后清空表单，恢复一行空白配件。确认删除后，`DELETE /api/automotive/sku?sku=…` 会从目录和台账移除套装，关联 OE 及已有图库保留。

`server/features/automotive/` 负责数据校验与存取。GET/POST `/api/automotive/oe` 查询或保存 OE；GET/POST `/api/automotive/sku` 读取或保存 SKU。SKU GET 带 `sku` 返回单条详情，不带 `sku` 按 `q` 和 `page` 查询目录，每页最多 30 条。OE 查重使用规范化件号，页面保留原始拼写。SKU 保存前核对所有关联 OE 已录入。适配资料保留录入文本。记录使用 `JsonStore`，独立于 listing库。

定向验证：`node --test test/server.test.mjs test/ui-contract.test.mjs`。浏览器核对「OE录入 → OE查询 → SKU录入 → 刷新读取」。

`POST /api/automotive/oe/fitment` 仅发送文字适配资料和所选技能规则，优先选中 `vehicle-fitment-matching`。结果回填资料框。OE 资料保存在 `auto-oe-*`，图片按内容摘要去重保存在 `auto-img-*`，OE 记录引用图片键。启用 MySQL 后二者写入同一数据库的现有键值表。查询只返回 `hasImage`，通过需登录的 `GET /api/automotive/oe/image?oe=...` 单独取图。

旧版内嵌图片仍可读取，重新保存该 OE 时迁移到独立图片记录。写入先保存图片，再更新 OE 引用。覆盖和移除图片时保留旧图片记录，本版本不执行自动清理。

保存时在应用数据卷同步生成后台台账：

```text
/app/data/automotive/
├─ oe/<记录键>/     record.json 与该 OE 的图片副本
├─ sku/<记录键>/    record.json、配件关联与该 SKU 的图片副本
├─ records.csv      OE/SKU 数据台账及相对图片路径
└─ oe-catalog.html  黄色表头的 OE 图文台账，直接显示对应图片
```

CSV 使用 UTF-8 BOM。使用台账中的相对路径找图，路径相对 `automotive/`。旧记录重新保存后进入台账。数据库保存成功、台账写入失败时，可重试保存补齐。台账目录位于网站应用数据卷，与 MySQL 引擎数据目录分开。

SKU 录入与 OE 共用图片存储流程。支持粘贴或上传 PNG、JPEG、WebP（最多 2 MB），读取已有 SKU 时通过需登录的 /api/automotive/sku/image 单独取图。未更换或移除时保留原图，图片随 SKU 写入 CSV 台账，不传给 AI。

套装共同适配按品牌、车系、车身、底盘及改款、具体车型及版本匹配，再取全部实物 OE 的年份交集。后台专用 OE 不计件、不参与交集。年份行采用七列竖线格式，结束年份可填「开放」。缺少可计算资料时提示补全。

套装目录的「共同适配」可直接用网站 AI 设置计算交集，无需 Skill。GET/POST `/api/automotive/sku/common-fitment` 按 SKU 读取或计算，输入为套装级车型及有适配资料的实物和后台搜索 OE。页面复用 OE 车型适配的文本样式，显示按品牌和车系分组的英文结果。仅存结构化行的旧结果会提示重新计算。缺资料的件号会随结果按 SKU 保存并在页面标记。已保存的结果在关联 OE 或套装车型变化后失效，下次查看共同适配时自动重算。

## 批量图片与图库

「汽配 → 批量图片」读取已保存的 SKU，默认使用 MAIN、PT01–PT04 和 A+01–A+05 底图。可更换底图、调整图位数量及顺序。MAIN 图位保留，图片在操作员浏览器内贴图与排版。主副图和 A+ 分开打包，JPG 按 ASIN 与图位编号命名。

系统级 Skill 选择器使用 `automotive-batch-images` 账户偏好。管理员在 skll 库导入 `amazon-auto-template-images` 后，可用网站 AI 配置生成和修改文案。安装示意和特写由操作员上传或审核。PT02 是 OE 对照图，后台搜索词默认排除。

图库按 SKU 保存成品及可编辑状态。服务端入口为 `server/features/automotive/batch-images.mjs`，`/api/automotive/batch-images` 提供保存、检索和载入，`/asset` 提供图片，`/copy` 使用系统 AI 配置。图片与项目记录使用不同的 JsonStore 键。图片按内容去重，先保存素材再保存 SKU 项目记录。已启用 MySQL 的部署沿用现有键值表，本地 JSON 沿用网站回退机制。全屏商品预览读取已保存成品，打开编辑会恢复已保存图层。
