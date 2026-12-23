import test from 'node:test';
import assert from 'node:assert/strict';
import {commonFitment} from '../server/features/automotive/fitment.mjs';
import {automotiveRoutes} from '../server/features/automotive/routes.mjs';
import {AutomotiveStore} from '../server/features/automotive/store.mjs';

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

test('共同适配将实物及后台 OE 交给 AI，保存结果并识别资料变更',async()=>{
  const records=new Map();
  const store={readJson:async key=>records.get(key),writeJson:async(key,value)=>records.set(key,value)};
  const catalog=new AutomotiveStore(store);
  await catalog.saveOE({oe:'PART-A',name:'A',fitment:'BMW 325i 2001–2005'});
  await catalog.saveOE({oe:'PART-B',name:'B',fitment:'BMW 325i 2003–2006'});
  await catalog.saveSku({sku:'KIT-1',oeList:'PART-A PART-B',backendOe:'SEARCH-ONLY'});
  const calls=[];
  const route=automotiveRoutes(store,{complete:async(prompt,body)=>{
    assert.match(prompt,/COMPATIBLE WITH BMW\n5 Series Sedan \(E60\)\n545i 2002–2005/);
    const data=JSON.parse(body);
    calls.push(data);
    return {reply:JSON.stringify({text:'COMPATIBLE WITH BMW\n3 Series Sedan (E46)\n325i 2004–2005',
      rows:[{label:'BMW 325i',from:data.parts.length===2?2003:2004,to:2005}]})};
  }},{get(){assert.fail('共同适配不读取 Skill');}});
  async function request(method,expectedStatus=200){
    let output;
    const req={method,async *[Symbol.asyncIterator](){yield '{"sku":"KIT-1"}';}};
    await route(req,{writeHead(status){assert.equal(status,expectedStatus);},end(raw){output=JSON.parse(raw);}},
      new URL('http://localhost/api/automotive/sku/common-fitment?sku=KIT-1'));
    return output;
  }
  assert.deepEqual((await request('GET')).result,null);
  const partial=(await request('POST')).result;
  assert.deepEqual(partial.missing,['SEARCH-ONLY']);
  assert.deepEqual(calls[0].parts.map(part=>part.oe),['PART-A','PART-B']);
  await catalog.saveOE({oe:'SEARCH-ONLY',name:'Backend OE',fitment:'BMW 325i 2004–2008'});
  assert.deepEqual(await request('GET'),{result:null,stale:true});
  const computed=(await request('POST')).result;
  assert.deepEqual(calls[1].parts.map(part=>[part.oe,part.backendOnly]),[['PART-A',false],['PART-B',false],['SEARCH-ONLY',true]]);
  assert.deepEqual(computed.rows,[{label:'BMW 325i',from:2004,to:2005}]);
  assert.match(computed.text,/3 Series Sedan \(E46\)\n325i 2004–2005/);
  assert.deepEqual((await request('GET')).result,computed);
  await catalog.saveSku({sku:'KIT-1',oeList:'PART-A PART-B',backendOe:'SEARCH-ONLY',fitment:'BMW 325i 2004–2005'});
  assert.deepEqual(await request('GET'),{result:null,stale:true});
  await request('POST');
  assert.equal(calls.at(-1).skuFitment,'BMW 325i 2004–2005');
});
