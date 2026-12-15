import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
test('关键页面入口及模块节点存在且 ID 唯一',async()=>{const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);for(const id of ['sales-panel','sales-cards','report-basis','report-currency','tab-accounts','account-form','logout','official-form','official-rows'])assert(ids.includes(id),id);assert(!html.includes('integration.js'));assert(!html.includes('id="tab-integration"'));assert(html.includes('id="launcher"'));assert(!html.includes('id="tab-overview"'));assert(!html.includes('src="/app.js"'));});


