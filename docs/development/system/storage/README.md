# 存储

`server/system/storage/json-store.mjs` 提供 `MysqlKv` 和 `JsonStore`。配置 `DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME/DB_PREFIX` 后使用 `<prefix>_kv`。MySQL 8.4 的连接配置保留 `allowPublicKeyRetrieval`。首次启动会建所需键值表；早期已有 JSON 数据在库无对应记录时仍可读取，下次写时进入数据库。

MySQL 启用时保留 `/app/data` 本地副本，未启用时使用本地 JSON。AI 主密钥 `ai-master.key` 在数据卷，备份或迁移时与数据库一起保留。容器替换后确认网站仍能解析数据库主机名。测试用假连接池及独立临时目录，入口为 `test/mysql-store.test.mjs`。
