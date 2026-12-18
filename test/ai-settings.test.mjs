import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AiSettings} from '../server/system/ai/settings.mjs';

test('AI 密钥加密保存、只回显掩码、支持清除', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-settings-'));
  try {
    const ai = new AiSettings(dir);
    assert.deepEqual(await ai.publicInfo(), {configured: false, endpoint: '', model: '', hint: ''});
    const saved = await ai.save({endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-secret-12345678abcd'});
    assert.equal(saved.configured, true);
    assert.equal(saved.hint, '••••abcd');
    assert.equal(saved.endpoint, 'https://api.openai.com/v1');
    const raw = await readFile(join(dir, 'ai-settings.json'), 'utf8');
    assert(!raw.includes('sk-secret'), '密文文件不应包含明文密钥');
    const secret = await ai.secret();
    assert.equal(secret.apiKey, 'sk-secret-12345678abcd');
    await ai.clear();
    assert.equal((await ai.publicInfo()).configured, false);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('AI 配置校验：缺密钥或非法地址被拒绝', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-settings-bad-'));
  try {
    const ai = new AiSettings(dir);
    await assert.rejects(ai.save({endpoint: 'https://api.openai.com/v1', model: '', apiKey: ''}), /请填写 AI 接口密钥/);
    await assert.rejects(ai.save({endpoint: 'ftp://x', model: '', apiKey: 'sk-x'}), /接口地址/);
  } finally { await rm(dir, {recursive: true, force: true}); }
});
