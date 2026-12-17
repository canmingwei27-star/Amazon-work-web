// AI 接入配置：密钥 AES-256-GCM 加密保存，只回显掩码与元信息，不返回明文。
import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';
import {mkdir, readFile, writeFile, rename} from 'node:fs/promises';
import {join} from 'node:path';

export class AiSettings {
  constructor(dataDir, {store = null} = {}) {
    this.dir = dataDir;
    this.store = store;
    this.queue = Promise.resolve();
  }

  async master() {
    await mkdir(this.dir, {recursive: true});
    const path = join(this.dir, 'ai-master.key');
    try {
      return await readFile(path);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const key = randomBytes(32);
      try {
        await writeFile(path, key, {mode: 0o600, flag: 'wx'});
        return key;
      } catch (e) {
        if (e.code === 'EEXIST') return readFile(path);
        throw e;
      }
    }
  }

  async load() {
    try {
      const doc = this.store ? await this.store.readJson('ai-settings.json') : JSON.parse(await readFile(join(this.dir, 'ai-settings.json'), 'utf8'));
      if (!doc) return null;
      const decipher = createDecipheriv('aes-256-gcm', await this.master(), Buffer.from(doc.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(doc.tag, 'base64'));
      return JSON.parse(Buffer.concat([decipher.update(Buffer.from(doc.data, 'base64')), decipher.final()]).toString('utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw new Error('AI 配置读取失败，请重新保存密钥');
    }
  }

  async persist(value) {
    await mkdir(this.dir, {recursive: true});
    const key = await this.master();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    const doc = {iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64')};
    if (this.store) { await this.store.writeJson('ai-settings.json', doc); return; }
    const path = join(this.dir, 'ai-settings.json');
    await writeFile(path + '.tmp', JSON.stringify(doc), {mode: 0o600});
    await rename(path + '.tmp', path);
  }

  serialize(fn) {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => {});
    return run;
  }

  async publicInfo() {
    const saved = await this.load().catch(() => null);
    if (!saved || !saved.apiKey) return {configured: false, endpoint: saved?.endpoint || '', model: saved?.model || '', hint: ''};
    const tail = saved.apiKey.slice(-4);
    return {
      configured: true,
      endpoint: saved.endpoint || '',
      model: saved.model || '',
      hint: '••••' + tail,
      updatedAt: saved.updatedAt || null,
    };
  }

  async save({endpoint, model, apiKey}) {
    return this.serialize(async () => {
      const clean = {
        endpoint: String(endpoint || '').trim(),
        model: String(model || '').trim(),
        apiKey: String(apiKey || '').trim(),
        updatedAt: new Date().toISOString(),
      };
      if (!clean.apiKey) throw new Error('请填写 AI 接口密钥');
      if (!/^https?:\/\//i.test(clean.endpoint)) throw new Error('接口地址需以 http:// 或 https:// 开头');
      await this.persist(clean);
      return this.publicInfo();
    });
  }

  async clear() {
    return this.serialize(async () => {
      await this.persist({endpoint: '', model: '', apiKey: '', updatedAt: null});
      return this.publicInfo();
    });
  }

  /** 仅用于服务端发起请求，绝不应直接返回给浏览器。 */
  async secret() {
    return this.load().catch(() => null);
  }
}
