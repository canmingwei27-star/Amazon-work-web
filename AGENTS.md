# AI 接手入口

本项目是部署在用户 fnOS Docker 上的赛狐 Amazon 运营工作台。

1. 从[开发手册索引](docs/DEVELOPMENT.md)定位任务，读[系统规范](docs/development/SYSTEM.md)和对应模块说明。
2. 按模块定位源码及相关测试。例如普通 listing 开发只读系统规范与 [listing 说明](docs/development/features/listing/README.md)。触及共享界面、接口、其他模块或部署时，再打开对应说明。
3. 增量修改并做定向验证。保留现有功能、数据来源、DOM ID 和用户已有改动。新增业务模块按「左侧主入口 → 二级菜单 → 子功能」组织，同时登记索引。不要为普通开发读取生产数据、历史截图或 demo.html。

推送和部署以本次授权为准。NAS 由用户操作。提交、CI 发布和 NAS 安装状态分别报告。纯文档改动可用 `[skip ci]`，发布运行代码正常走 CI。
