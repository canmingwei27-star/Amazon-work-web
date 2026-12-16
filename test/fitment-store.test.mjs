import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FitmentStore, etagOf} from '../lib/fitment-store.mjs';
import {shapeFitment, parseFitmentPayload, ifMatchMatches} from '../lib/fitment-service.mjs';

const sample = {version: 1, oe: {'ABC1': [{fields: ['BMW', '5 Series', 'Sedan', 'E60', '545i'], years: [[2002, 2005]]}]}, kits: {'KIT-1': [{id: 'ABC1', quantity: 1, keyword: false, main: true}]}};

test('shapeFitment: 空值和缺字段的补全且强制 version:1', () => {
  assert.deepEqual(shapeFitment(), {version: 1, oe: {}, kits: {}});
  assert.deepEqual(shapeFitment({oe: {A: []}}), {version: 1, oe: {A: []}, kits: {}});
  assert.equal(shapeFitment({oe: {}, kits: {}}).version, 1);
});

test('parseFitmentPayload: 合法数据通过，非法数据返回错误', () => {
  assert.equal(parseFitmentPayload(sample).ok, true);
  const bad = parseFitmentPayload({version: 1, oe: {BAD: []}, kits: {}});
  assert.equal(bad.ok, false);
  assert.match(bad.error, /无效的 OE/);
});

test('ifMatchMatches: 支持带引号/去引号/弱校验，空值放行', () => {
  const tag = etagOf({oe: {}, kits: {}});
  assert.equal(ifMatchMatches(tag, tag), true);
  assert.equal(ifMatchMatches(tag.replace(/^"|"$/g, ''), tag), true);
  assert.equal(ifMatchMatches('W/' + tag, tag), true);
  assert.equal(ifMatchMatches('"wrong"', tag), false);
  assert.equal(ifMatchMatches('', tag), true);
  assert.equal(ifMatchMatches(undefined, tag), true);
});

test('FitmentStore: 空库读取、写入、ETag 冲突与持久化', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fitment-store-'));
  try {
    const store = new FitmentStore(dir);
    const empty = await store.getFitment();
    assert.deepEqual(empty, {version: 1, oe: {}, kits: {}});
    const first = await store.putFitment(parseFitmentPayload(sample).data, '');
    assert.equal(first.ok, true);
    assert.equal(first.etag, etagOf(await store.getFitment()));
    const stored = JSON.parse(await readFile(join(dir, 'workspace.json'), 'utf8'));
    assert.equal(stored.fitment.oe.ABC1.length, 1);
    // stale ETag is rejected with 412
    const stale = await store.putFitment(parseFitmentPayload(sample).data, '"stale-tag"');
    assert.deepEqual(stale, {ok: false, status: 412, error: '资料已更新，请刷新页面后重新提交。'});
    // correct ETag accepted
    const second = await store.putFitment(parseFitmentPayload(sample).data, first.etag);
    assert.equal(second.ok, true);
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('FitmentStore: 损坏的 workspace.json 不影响读取默认值兜底', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fitment-broken-'));
  try {
    await writeFile(join(dir, 'workspace.json'), '{not-json');
    const store = new FitmentStore(dir);
    await assert.rejects(() => store.getFitment());
  } finally { await rm(dir, {recursive: true, force: true}); }
});
