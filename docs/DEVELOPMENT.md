# 开发手册索引

开发任务先读[系统规范](development/SYSTEM.md)，再打开下表对应的模块说明。**例如修改 listing，只读系统规范和 [listing 模块](development/features/listing/README.md)**。涉及基础 UI、存储、AI 或其他系统服务的改动，再按需打开对应文档。

## 索引更新规则

新增功能、子模块或页面入口时，同一次提交更新下方的**目录树**、**按需打开表**和对应模块说明。移动、改名或移除功能时，同步修正目录、名称和链接。已有功能的内部改动只更新受影响的模块说明，目录结构或文档入口发生变化时才调整索引。

```text
docs/
├─ DEVELOPMENT.md              开发根索引
├─ development/
│  ├─ SYSTEM.md                 系统规范和通用开发流程
│  ├─ ui/                       基础 UI、工作台、导航及共用样式
│  ├─ system/
│  │  ├─ storage/               MySQL 与本地 JSON
│  │  ├─ ai/                    AI 接入及模型调用
│  │  ├─ accounts/              登录、账号与权限
│  │  ├─ updates/               版本、更新助手和发布
│  │  ├─ skills/                skll 技能管理
│  │  └─ theme/                 账号级主题和壁纸
│  └─ features/
│     ├─ general/               关键词分类、关键词库、词根分析、图片生成
│     ├─ listing/               附件批量生成与变体绑定、填写信息生成、listing库
│     └─ automotive/            OE 图文录入、车型配对、SKU 关联、批量图片与图库
└─ REBUILD.md                   全新环境复刻
```

| 改动范围 | 按需打开 |
|---|---|
| 关键词分类、原表上传、关键词库和词根分析 | [通用](development/features/general/README.md) |
| Listing 和 A+ 图片策划、生成与下载 | [通用](development/features/general/README.md#图片生成) |
| 基础界面、导航、卡片、工作台对话 | [基础 UI](development/ui/README.md) |
| Listing 附件批量生成、实时状态、资料更正、变体绑定、填写生成和库 | [listing](development/features/listing/README.md) |
| OE 图片、车型配对、汽配 SKU、批量图片与图库 | [汽配](development/features/automotive/README.md) |
| MySQL、本地持久化 | [存储](development/system/storage/README.md) |
| 模型、密钥、对话接口 | [AI 接入](development/system/ai/README.md) |
| 登录、账号、会话 | [登录与账号](development/system/accounts/README.md) |
| GitHub 同步、技能查看 | [skll](development/system/skills/README.md) |
| 主题模式、壁纸与账号偏好 | [主题](development/system/theme/README.md) |
| 镜像、版本、更新助手 | [系统更新](development/system/updates/README.md) |
| 从零部署 | [复刻手册](REBUILD.md) |
