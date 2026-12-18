import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {renderWorkbench} from '../server/core/pages.mjs';
import {PUBLIC_FILES, PRIVATE_FILES} from '../server/core/assets.mjs';

const root = new URL('../public/',import.meta.url);
test('页面片段合成后关键节点存在且 ID 唯一',async()=>{
  const html = await renderWorkbench();
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const id of ['tab-launcher','launcher','listing-panel','skills-panel','accounts-panel','updates-panel','account-form','ai-form','ai-chat-form','logout'])assert(ids.includes(id),id);
  for(const id of ['fitment-panel','ai-panel','tab-ai','ads-panel','sales-panel'])assert(!ids.includes(id),id);
  assert(!html.includes('<!-- view:'));
  assert(html.includes('src="/ui/navigation.js"'));
});
test('页面资源已登记且模块脚本语法有效',async()=>{
  const login = await readFile(new URL('system/accounts/login.html',root),'utf8');
  for(const [html,assets] of [[await renderWorkbench(),{...PUBLIC_FILES,...PRIVATE_FILES}],[login,PUBLIC_FILES]]){
    for(const [,path] of html.matchAll(/(?:src|href)="(\/[^"]+\.(?:css|js))"/g))assert(Object.hasOwn(assets,path),path);
  }
  for(const path of new Set([...Object.values(PUBLIC_FILES),...Object.values(PRIVATE_FILES)])){
    const file = new URL(path,root);
    await readFile(file);
    if(path.endsWith('.js'))execFileSync(process.execPath,['--check',fileURLToPath(file)]);
  }
  const files = await readdir(root,{recursive:true});
  const allowed = new Set([...Object.values(PUBLIC_FILES),...Object.values(PRIVATE_FILES)]);
  for(const file of files)if(file.endsWith('.js'))assert(allowed.has(file.replaceAll('\\','/')),file);
});
