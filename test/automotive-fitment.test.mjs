import test from 'node:test';
import assert from 'node:assert/strict';
import {commonFitment} from '../server/features/automotive/fitment.mjs';
import {automotiveRoutes} from '../server/features/automotive/routes.mjs';

test('套装按版本取年份交集，保留空档与开放结束年份',()=>{
  const row=(version,from,to)=>'BMW | 3 Series | Sedan | E46 | '+version+' | '+from+' | '+to;
  const result=commonFitment([
    {oe:'A',fitment:row('330i US',2001,'开放')},
    {oe:'B',fitment:[row('330i US',2002,2003),row('330i US',2005,'开放'),row('330i EU',2000,2008)].join('\n')},
  ]);
  assert.deepEqual(result.rows.map(({from,to})=>[from,to]),[[2002,2003],[2005,null]]);
  assert.deepEqual(commonFitment([{oe:'X',fitment:'旧版自由文本'}]).missing,['X']);
});

test('整理接口只发送文字和技能规则，即使请求带图片',async()=>{
  let submitted, output;
  const route=automotiveRoutes(null,{complete:async(_,input)=>{
    submitted=JSON.parse(input);return {reply:'整理结果'};
  }},{get:async name=>({name,content:'车型配对规则'})});
  const req={method:'POST',async *[Symbol.asyncIterator](){
    yield JSON.stringify({oe:'123',fitment:'原始文字',image:'不要发送的图片'});
  }};
  await route(req,{writeHead(status){assert.equal(status,200);},end(raw){output=JSON.parse(raw);}},
    new URL('http://localhost/api/automotive/oe/fitment'));
  assert.deepEqual(submitted,{oe:'123',fitment:'原始文字',skill:'车型配对规则'});
  assert.equal(output.skill,'vehicle-fitment-matching');
});

test('本次整理指令覆盖 Skill，服务端不指定七列输出',async()=>{
  const route=automotiveRoutes(null,{complete:async(prompt,input)=>{
    assert.doesNotMatch(prompt,/七列|每行格式/);
    assert.deepEqual(JSON.parse(input),{oe:'123',fitment:'原始文字',skill:'按英文车系分组'});
    return {reply:'整理结果'};
  }},{get(){assert.fail('本次指令应覆盖 Skill');}});
  const req={method:'POST',async *[Symbol.asyncIterator](){
    yield JSON.stringify({oe:'123',fitment:'原始文字',instructions:'按英文车系分组',image:'不发送'});
  }};
  await route(req,{writeHead(status){assert.equal(status,200);},end(raw){assert.equal(JSON.parse(raw).skill,null);}},
    new URL('http://localhost/api/automotive/oe/fitment'));
});
