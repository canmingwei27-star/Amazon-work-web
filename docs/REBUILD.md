# 复刻搭建手册（备用）

> **按需读取**：仅在「新设备/新环境从头搭建一套同款平台（网站 + MySQL + 更新助手）」时使用。平时开发不读本文；日常开发看 [开发手册](DEVELOPMENT.md) 与 `AGENTS.md`。
>
> 适用版本：v1.4.8+（网站 `ghcr.io/canmingwei27-star/amazon-work-web:latest`）。**全新环境、不迁移旧数据**。如需迁移旧数据见文末附录。

最终形态：fnOS Docker 上三个容器 —— 网站 `amazon-work-web-dashboard-1`（3080→3000，healthcheck healthy）、MySQL 8.4 容器 `mysql`（库 `qipei`）、更新助手 `amazon-work-web-updater`；三者相连，网页功能：工作台首页 / 账号管理（含 AI 接入与对话测试）/ 系统更新。

## 0. 新设备前提

- fnOS 已安装，开启 **Docker** 与 **SSH**（控制面板 → 终端与 SSH，端口 22）。
- 设备可访问 `github.com`、`codeload.github.com`、`ghcr.io`（镜像源）。
- 建议先决定：网站管理员账号密码、MySQL root 密码（**不要用弱密码**）。

## 1. 部署网站（一条命令）

SSH 登录后（普通管理员账号即可）：

```sh
curl -fsSL https://raw.githubusercontent.com/canmingwei27-star/Amazon-work-web/main/install.sh | sh
```

- 仓库解到 `./amazon-work-web`（可带参数改路径：`install.sh /vol1/1000/nas/web/amazon-work-web`）。
- `deploy.sh` 会生成 `.env`（随机 `DASHBOARD_PASSWORD`）、`docker compose pull` 拉 latest 镜像并启动 `dashboard`；镜像拉不到则自动源码构建。
- 终端会打印 `Login user: admin` 与随机密码，**记录下来**。

## 2. 起 MySQL 8.4

```sh
docker run -d --name mysql --restart unless-stopped \
  -e MYSQL_ROOT_PASSWORD='你的MySQL密码' -e MYSQL_DATABASE=qipei \
  -v mysql-data:/var/lib/mysql mysql:8.4
```

- 端口 3306 不必暴露到宿主机（容器同网络可直连）；需要外部工具连库再加 `-p 3306:3306`。
- 等待就绪：`docker logs mysql | grep "ready for connections"`。

## 3. 连接网络与数据库环境变量

```sh
docker network connect amazon-work-web_default mysql
```

编辑 `amazon-work-web/.env`，追加（数值按实际改）：

```
DB_HOST=mysql
DB_PORT=3306
DB_USER=root
DB_PASSWORD=你的MySQL密码
DB_NAME=qipei
DB_PREFIX=app
```

可选：想用自定义管理员账号名，把 `.env` 里 `DASHBOARD_USER=...`、`DASHBOARD_PASSWORD=...` 改掉再重建。

重建网站容器使环境变量生效：

```sh
cd amazon-work-web && docker compose up -d dashboard
```

> 注意：`DB_HOST` 必须填容器名 `mysql`（不是 `127.0.0.1`），且两个容器要在同一网络。`mysql` 容器重建后需重新执行 `docker network connect amazon-work-web_default mysql`。

## 4. 安装更新助手（网页一键更新用）

```sh
curl -fsSL https://raw.githubusercontent.com/canmingwei27-star/Amazon-work-web/main/install-autoupdate.sh | sh
```

装好后每 5 分钟检查 GHCR `latest`，新摘要自动拉取安装；失败自动回滚。

## 5. 验证清单

```sh
docker ps --format '{{.Names}} | {{.Status}}'
# 期望：amazon-work-web-dashboard-1 Up (healthy)、mysql Up、amazon-work-web-updater Up
docker logs --tail=20 amazon-work-web-dashboard-1
# 期望：MySQL 存储已启用 + Sellfox dashboard listening on 3000
curl -s http://127.0.0.1:3080/healthz    # {"status":"ok"}
docker exec mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SHOW TABLES FROM qipei;"'   # 应有 app_kv
```

网页 `http://<设备IP>:3080`：
1. `admin` + `.env` 里的 `DASHBOARD_PASSWORD` 登录。
2. 侧栏：工作台 / 账号管理 / 系统更新；首页 4 张「尚未开放」卡片。
3. 系统更新：版本号正确、状态「检查完成 / 当前已是最新镜像」。
4. 账号管理：新建一个账号 → 表格出现 → 确认已入库：
   ```sh
   docker exec mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" qipei -e "SELECT name, LEFT(value,60) FROM app_kv;"'
   ```
   应出现 `users.json` 行。
5. 账号管理下方「AI 接入」：服务商选 DeepSeek（自动填 `https://api.deepseek.com`，模型 `deepseek-flash` 或 `deepseek-v4-pro`）→ 填 API Key → 保存密钥 → 显示 `••••后4位` → 下方「对话测试」发消息能收到回复。

## 6. 常见故障

| 现象 | 原因 / 处理 |
|---|---|
| 容器日志 `MySQL 未配置，使用本地 JSON 存储` | `.env` 没写 `DB_*` 或没重建容器 → 补 `.env` 后 `docker compose up -d dashboard` |
| 日志 `MySQL 连接失败，回退本地 JSON 存储：…ECONNREFUSED/ENOTFOUND` | `mysql` 没接入 `amazon-work-web_default` 网络，或 `DB_HOST` 填错 → `docker network connect amazon-work-web_default mysql` |
| 容器反复重启、日志 `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` | 用了 v1.4.7 或更早镜像；MySQL 8.4 需要 `allowPublicKeyRetrieval: true`（v1.4.8+ 已内置）→ 拉取 latest |
| 系统更新页 `存在待恢复的更新` | 更新中断遗留 `/updates/transaction.json`：确认网站已健康运行后删掉该文件并 `docker restart amazon-work-web-updater` |
| 8080 端口被占 | 改 `compose.yaml` 的 `ports`（如 `3081:3000`）后 `docker compose up -d` |
| 网页登录密码忘记 | 改 `.env` 中 `DASHBOARD_PASSWORD` 后重建；或登录管理员在「账号管理」重置/新增 |
| AI 密钥保存后对话测试报错 | 检查 Key 是否有效、DeepSeek 账户余额/网络；模型名用 `deepseek-flash` 或 `deepseek-v4-pro` |

## 附录 A：顺手备份（推荐，防止 fnOS 崩了要从头来）

```sh
# MySQL 数据
docker exec mysql sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" qipei' > qipei-$(date +%F).sql
# 网站数据卷（至少含 ai-master.key，没有它 AI 密钥解不开）
docker run --rm -v amazon-work-web_workspace-data:/data -v $PWD:/backup alpine \
  tar czf /backup/workspace-data-$(date +%F).tgz -C /data .
# 部署配置（含 DB_* 与密码，注意妥善保管）
cp amazon-work-web/.env ./env-backup-$(date +%F).txt
```

## 附录 B：还要旧数据时（仅按需）

1. 旧设备按附录 A 备份，把文件拷到新设备。
2. 新设备按 1–4 完成安装。
3. 导入 MySQL：`docker exec -i mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' qipei < qipei-旧.sql`
4. 还原数据卷：`docker run --rm -v amazon-work-web_workspace-data:/data -v $PWD:/backup alpine sh -c 'cd /data && tar xzf /backup/workspace-data-旧.tgz'`
5. `docker compose up -d dashboard` 重启，用旧账号登录验证。

> 关键：`ai-master.key` 与 `ai-settings.json` 必须成对；`users.json` 在 MySQL 的 `app_kv` 里有一份，数据卷里也有回退副本。
