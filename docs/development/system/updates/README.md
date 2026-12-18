# 系统更新与发布

`public/system/updates/` 是更新页面，`server/system/updates/` 是接口、版本信息和更新助手实现。网站通过 `/updates` 状态卷与独立助手通信，只有助手访问 Docker socket。旧助手使用兼容入口 `updater/agent.mjs`。

下载和备份阶段可停止。切换前备份数据卷，健康检查失败回到旧容器，数据回滚需从备份单独恢复。助手自身升级需要重建其容器并保留更新状态与备份卷。出现残留更新事务时先确认目标容器健康及备份可用，再处理事务文件。

镜像版本同步修改 `package.json`、`Dockerfile` 标签与 `server/system/updates/releases.mjs`。GitHub Actions 的非 root 数据卷烟雾测试通过账号模块写读。定向测试为 `test/updater.test.mjs` 和 `test/release-notes.test.mjs`；真实 Docker 集成由 Linux CI 运行。全新 NAS 按[复刻手册](../../../REBUILD.md)部署。
