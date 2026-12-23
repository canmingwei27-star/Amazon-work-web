import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, readFile, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MysqlKv, JsonStore} from '../server/system/storage/json-store.mjs';
import {Accounts} from '../server/system/accounts/auth.mjs';
import {themeRoutes} from '../server/system/theme/routes.mjs';
import {AutomotiveStore} from '../server/features/automotive/store.mjs';

function fakePool() {
  const rows = new Map();
  return {
    rows,
    async query(sql, params) {
      const s = sql.toLowerCase();
      if (s.startsWith('create table')) return [{}];
      if (s.startsWith('select')) return [rows.has(params[0]) ? [{value: rows.get(params[0])}] : []];
      if (s.startsWith('insert')) { rows.set(params[0], params[1]); return [{}]; }
      if (s.startsWith('delete')) { rows.delete(params[0]); return [{}]; }
      return [{}];
    },
    async end() {},
  };
}

test('主题壁纸与 OE 图片的内容写入 MySQL 键值表',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'workspace-images-'));
  try{
    const rows=new Map();
    const mysql={enabled:true,get:async key=>rows.get(key),set:async(key,value)=>rows.set(key,value)};
    const store=new JsonStore(dir,mysql);
    const image='data:image/png;base64,iVBORw0KGgo=';
    await new AutomotiveStore(store).saveOE({oe:'FIXTURE-01',name:'测试配件',image});
    const oeKey=[...rows.keys()].find(key=>key.startsWith('auto-oe-'));
    const {imageKey}=JSON.parse(rows.get(oeKey));
    assert.equal(JSON.parse(rows.get(imageKey)).data,image);
    const route=themeRoutes(store);
    let result;
    const req={method:'POST',async *[Symbol.asyncIterator](){
      yield JSON.stringify({mode:'light',kind:'static',fit:'cover',preset:'custom',color:'#142634',upload:image});
    }};
    await route(req,{writeHead(status){assert.equal(status,200);},end(value){result=JSON.parse(value);}},
      new URL('http://localhost/api/theme'),{id:'fixture-member',role:'member'});
    const part=JSON.parse(rows.get('theme-wall-'+result.settings.asset.id+'-0.json'));
    assert.equal(part.data,image.split(',')[1]);
    const accountKey=[...rows.keys()].find(key=>key.startsWith('theme-')&&!key.startsWith('theme-wall-'));
    assert.equal(JSON.parse(rows.get(accountKey)).asset.id,result.settings.asset.id);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('MysqlKv: 未配置 host 时 enabled=false 且读写回退', async () => {
  const kv = new MysqlKv({host: ''});
  assert.equal(kv.enabled, false);
  assert.equal(await kv.get('users.json'), null);
  assert.equal(await kv.set('users.json', '{}'), false);
});

test('JsonStore: 启用 MySQL 时写入落到数据库，读取优先数据库', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kv-mysql-'));
  try {
    const pool = fakePool();
    const kv = new MysqlKv({host: '127.0.0.1', createPool: () => pool});
    assert.equal(await kv.init(), true);
    assert.equal(kv.enabled, true);
    const store = new JsonStore(dir, kv);
    await store.writeJson('users.json', {version: 1, users: [{id: 'u1', username: 'a'}]});
    // 本地文件也写了一份（回退/迁移用）
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'users.json'), 'utf8')).users.length, 1);
    assert.equal(JSON.parse(pool.rows.get('users.json')).users[0].username, 'a');
    // 数据库里的内容优先于本地文件
    pool.rows.set('users.json', JSON.stringify({version: 1, users: [{id: 'u2', username: 'db-only'}]}));
    const data = await store.readJson('users.json');
    assert.equal(data.users[0].username, 'db-only');
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('JsonStore: 数据库无记录时回退本地已有 JSON（升级迁移不丢数据）', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kv-mysql-file-'));
  try {
    await writeFile(join(dir, 'users.json'), JSON.stringify({version: 1, users: [{id: 'u1', username: 'legacy'}]}));
    const pool = fakePool();
    const kv = new MysqlKv({host: '127.0.0.1', createPool: () => pool});
    await kv.init();
    const store = new JsonStore(dir, kv);
    assert.equal((await store.readJson('users.json')).users[0].username, 'legacy');
  } finally { await rm(dir, {recursive: true, force: true}); }
});

test('Accounts + 数据库存储：新增账号写入 MySQL，后续读取来自数据库', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kv-mysql-acc-'));
  try {
    const pool = fakePool();
    const kv = new MysqlKv({host: '127.0.0.1', createPool: () => pool});
    await kv.init();
    const store = new JsonStore(dir, kv);
    const a = new Accounts(dir, {store});
    await a.init();
    await a.add('alice', 'alice-password-123', 'admin', true);
    assert(pool.rows.has('users.json'), '账号应写入 MySQL');
    assert.match(pool.rows.get('users.json'), /alice/);
    const b = new Accounts(dir, {store});
    await b.init();
    assert.equal(b.users.length, 1);
    assert.equal(b.users[0].username, 'alice');
  } finally { await rm(dir, {recursive: true, force: true}); }
});
