import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchWeb} from '../server/system/ai/web-search.mjs';

test('网页检索只发送指定关键词并过滤不安全的来源链接',async()=>{
  const results=await searchWeb('ABC123 OE','mock-key',undefined,async(url,options)=>{
    assert.equal(url.origin,'https://api.search.brave.com');
    assert.equal(url.searchParams.get('q'),'ABC123 OE');
    assert.equal(options.headers['X-Subscription-Token'],'mock-key');
    assert.equal(options.redirect,'error');
    return Response.json({web:{results:[
      {url:'https://example.com/catalog',title:'零件目录',description:'ABC123'},
      {url:'javascript:alert(1)',title:'无效链接'},
    ]}});
  });
  assert.deepEqual(results,[{url:'https://example.com/catalog',title:'零件目录',excerpt:'ABC123'}]);
});
