// MySQL 文档存储（键值 JSON）。未配置 DB_HOST 时 mysql 为 null，所有调用方自动回退原 JSON 文件。
// 表：`<prefix>_kv` (name PK, value LONGTEXT, updated_at)
import {readFile as fsReadFile, writeFile as fsWriteFile, rename as fsRename, mkdir as fsMkdir, readdir} from 'node:fs/promises';
import {join} from 'node:path';

export class MysqlKv {
  constructor({host, port = 3306, user = 'root', password = '', database = 'amazon_work', prefix = 'app', createPool = null}) {
    this.config = {host, port, user, password, database};
    this.table = prefix + '_kv';
    this.createPool = createPool;
    this.pool = null;
  }

  get enabled() { return !!this.pool && String(this.config.host || '').length > 0; }

  async init() {
    if (!this.config.host) return false;
    let createPool = this.createPool;
    if (!createPool) {
      const mod = await import('mysql2/promise');
      createPool = (mod.default || mod).createPool;
    }
    // 数据库不存在时尝试自动创建（需账号有 CREATE 权限）
    try {
      const adminMod = await import('mysql2/promise');
      const admin = (adminMod.default || adminMod).createConnection({host: this.config.host, port: this.config.port, user: this.config.user, password: this.config.password, charset: 'utf8mb4', connectTimeout: 8000, allowPublicKeyRetrieval: true});
      try {
        await admin.query(`CREATE DATABASE IF NOT EXISTS \`${this.config.database.replace(/[^A-Za-z0-9_]/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      } finally { await admin.end().catch(() => {}); }
    } catch {}
    this.pool = createPool({...this.config, waitForConnections: true, connectionLimit: 5, charset: 'utf8mb4', connectTimeout: 8000, allowPublicKeyRetrieval: true});
    await this.pool.query(
      `CREATE TABLE IF NOT EXISTS \`${this.table}\` (` +
      '`name` VARCHAR(64) NOT NULL PRIMARY KEY,' +
      '`value` LONGTEXT NOT NULL,' +
      '`updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP' +
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
    );
    return true;
  }

  async get(name) {
    if (!this.enabled) return null;
    const [rows] = await this.pool.query(`SELECT value FROM \`${this.table}\` WHERE name=?`, [name]);
    return rows.length ? rows[0].value : null;
  }

  async set(name, value) {
    if (!this.enabled) return false;
    await this.pool.query(
      `INSERT INTO \`${this.table}\` (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value=VALUES(value)`,
      [name, value]
    );
    return true;
  }

  async namesStartingWith(prefix) {
    if (!this.enabled) return [];
    const [rows] = await this.pool.query(
      `SELECT name FROM \`${this.table}\` WHERE LEFT(name, ?) = ?`,
      [prefix.length, prefix],
    );
    return rows.map(row => row.name);
  }

  async close() { try { await this.pool?.end(); } catch {} this.pool = null; }
}

/** 统一存储：写入时优先 MySQL（启用则写库），读取时库优先、无记录回落本地文件。 */
export class JsonStore {
  constructor(dataDir, mysql = null) {
    this.dir = dataDir;
    this.mysql = mysql;
    this.queue = Promise.resolve();
  }

  file(name) { return join(this.dir, name); }

  async readRaw(name) {
    if (this.mysql?.enabled) {
      try {
        const raw = await this.mysql.get(name);
        if (raw) return raw;
      } catch {}
    }
    try { return await fsReadFile(this.file(name), 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }

  async readJson(name) {
    const raw = await this.readRaw(name);
    return raw ? JSON.parse(raw) : null;
  }

  async namesStartingWith(prefix) {
    let local = [];
    try { local = await readdir(this.dir); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    let remote = [];
    try { remote = await this.mysql?.namesStartingWith(prefix) ?? []; }
    catch {}
    return [...new Set([...local, ...remote])].filter(name => name.startsWith(prefix));
  }

  /** 串行原子写入；MySQL 启用时同时写库并保留本地文件一份用于迁移/回退。 */
  writeJson(name, data) {
    const run = this.queue.then(async () => {
      const text = JSON.stringify(data);
      await fsMkdir(this.dir, {recursive: true});
      const path = this.file(name);
      await fsWriteFile(path + '.tmp', text, {mode: 0o600});
      await fsRename(path + '.tmp', path);
      if (this.mysql?.enabled) await this.mysql.set(name, text);
    });
    this.queue = run.catch(() => {});
    return run;
  }
}
