# 汽配模块

左侧「汽配」位于 `listing` 下方，对应 `public/features/automotive/` 根入口。二级菜单与工作台复用卡片布局。

| 子功能 | 路径 | 行为 |
|---|---|---|
| OE录入 | `oe-entry/` | 按 OE 号保存原始件号、零件名称、适配资料和备注 |
| OE查询 | `oe-search/` | 支持按 OE 号或零件名称检索，精确件号优先，最多显示 30 条 |
| SKU录入 | `sku-entry/` | 保存或读取 SKU 及已录入 OE 的关联 |

`server/features/automotive/` 负责数据校验与存取。GET/POST `/api/automotive/oe` 查询或保存 OE；GET/POST `/api/automotive/sku` 读取或保存 SKU。OE 查重使用规范化件号，页面保留原始拼写。SKU 保存前核对所有关联 OE 已录入。适配资料保留录入文本。记录使用 `JsonStore`，独立于 listing库。

定向验证：`node --test test/server.test.mjs test/ui-contract.test.mjs`。浏览器核对「OE录入 → OE查询 → SKU录入 → 刷新读取」。
