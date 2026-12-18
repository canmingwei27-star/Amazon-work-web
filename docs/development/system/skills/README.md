# skll 技能库

前端位于 `public/system/skills/`，后端位于 `server/system/skills/`。`/api/skills` 提供技能元数据和详情，管理员可导入 `SKILL.md`、指定公开 GitHub 仓库及分支同步，或删除工作台记录。同步使用固定提交版本读取规则文本。同步和删除的作用域是工作台数据库。

附件生成按需读取技能名称、用途及规则，具体接入见 [listing 模块](../../features/listing/README.md)。测试为 `test/skill-catalog.test.mjs` 与 `test/server.test.mjs`。
