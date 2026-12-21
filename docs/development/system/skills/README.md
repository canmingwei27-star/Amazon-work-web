# skll 技能库

前端位于 `public/system/skills/`，后端位于 `server/system/skills/`。`/api/skills` 提供技能元数据和详情，管理员可导入 `SKILL.md`、指定公开 GitHub 仓库及分支同步，或删除工作台记录。同步使用固定提交版本读取规则文本。同步和删除的作用域是工作台数据库。

附件生成按需读取技能名称、用途及规则，具体接入见 [listing 模块](../../features/listing/README.md)。测试为 `test/skill-catalog.test.mjs` 与 `test/server.test.mjs`。

各功能的 Skill 按钮使用 `public/system/skills/picker.js` 中的 `createSkillPicker`。齿轮固定放在标题右上角，打开后显示技能名称、用途及「应用」。模块准备一个 `details` 容器并提供 `scope` 和候选默认值即可。

`GET /api/skills/preference?scope=...` 读取当前账号的选择，`POST` 接受 `{skill}` 并验证技能仍在库中。偏好通过系统存储保存，刷新与重新登录均可恢复。新增入口时在 `server/system/skills/preferences.mjs` 登记范围，后端也可直接复用该服务。生成或整理前通过组件的 `getSelection()` 取得对应选择。
