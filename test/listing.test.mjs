import test from 'node:test';
import assert from 'node:assert/strict';
import {generateListing, listingInput, readListingAttachment, reviseListing, validateListing} from '../server/features/listing/generate.mjs';
import {ListingLibrary} from '../server/features/listing/library/store.mjs';
import {attachmentBatches} from '../server/features/listing/attachment-batch.mjs';
import {listingRoutes} from '../server/features/listing/routes.mjs';

const pair = (text = 'Sample product') => ({text, zh: '示例'});

test('多附件按 SKU 分组并共享补充资料，更正只作用于指定 SKU', () => {
  const files = [{facts:'SKU: KIT-A\nFirst',backendOe:['123456']},
    {facts:'SKU: KIT-B\nSecond'},{facts:'共有型号资料'},{facts:'SKU: KIT-A\nSupplement'}];
  const [a,b] = attachmentBatches({files,corrections:[{sku:'KIT-A',text:'更正 A'}]});
  assert.equal(a.sourceSku,'KIT-A');
  assert.match(a.facts,/Supplement/);
  assert.match(a.facts,/更正 A/);
  assert.deepEqual(a.backendOe,['123456']);
  assert.equal(b.expectedSku,'KIT-B');
  assert.match(b.facts,/共有型号资料/);
  assert.doesNotMatch(b.facts,/更正 A/);
});
const entry = (extra = {}) => listingInput({mode:'automotive_oe', market:'US', language:'en-US', sku:'SAMPLE', facts:'Example', ...extra});
function sample(parent = false) {
  return {main:pair('A'.repeat(75)), subtitle:pair('B'.repeat(125)),
    bullets:Array.from({length:5}, () => pair()), description:pair(),
    qa:parent ? [] : Array.from({length:10}, () => ({...pair('Q: Fits?\nA: Check year.'), review:'核对'})),
    images:parent ? [] : Array.from({length:9}, (_,i) => ({...pair(), name:'图片 '+i, layout:'构图'})),
    st:'one one two', analysis:'分析', review:'复查'};
}
test('标题接受边界且拒绝超长；后台词去重', () => {
  assert.equal(validateListing(sample(), entry()).st, 'one two');
  assert.throws(() => validateListing({...sample(), main:pair('A'.repeat(76))}, entry()), /75/);
  assert.throws(() => validateListing({...sample(), subtitle:pair('B'.repeat(126))}, entry()), /125/);
});
test('后台专用 OE 只出现在 ST；QA 与九图齐全', async () => {
  const input = entry({backendOe:'123456 123456'});
  const result = await generateListing({async complete(rules, payload) {
    assert.match(rules, /75/);
    assert.ok(JSON.parse(payload).builtinForbidden.length);
    return {reply:JSON.stringify(sample())};
  }}, input);
  assert.equal(result.st, '123456');
  assert.equal(result.qa.length, 10);
  assert.equal(result.images.length, 9);
  assert.throws(() => validateListing({...sample(), description:pair('Use 123456 here')}, input), /后台专用/);
  assert.throws(() => validateListing({...sample(), qa:[]}, input), /qa/);
});
test('禁词只触发命中文字的局部修复', async () => {
  const original={...sample(),description:pair('Check the level before installing.')};
  let calls=0;
  const draft=await generateListing({async complete(_,payload){
    if(++calls===1)return {reply:JSON.stringify(original)};
    const {repairs}=JSON.parse(payload);
    assert.deepEqual(repairs.map(item=>item.path),[['description','text']]);
    return {reply:JSON.stringify(['Check alignment before installing.'])};
  }},entry({forbidden:'level'}));
  assert.equal(calls,2);
  assert.equal(draft.description.text,'Check alignment before installing.');
  assert.deepEqual(draft.bullets,original.bullets);
  assert.deepEqual(draft.main,original.main);
});

test('父体只返回共用文案', () => {
  const result = validateListing(sample(true), entry({parent:true}));
  assert.equal(result.st, '');
  assert.equal(result.images.length, 0);
});

test('常规模式将两个表格与各自的粘贴资料分别传给模型', async () => {
  const keywordTable = {name:'keywords.xlsx', text:'["keyword","root"]\n["storage rack","rack"]'};
  const competitorTable = {name:'competitors.csv', text:'["title","bullet"]\n["Rack","Compact"]'};
  const sources = {keywordTable, competitorTable, keywords:'补充词根', competitors:'补充竞品五点'};
  const input = entry({mode:'standard', ...sources});
  await generateListing({async complete(rules, payload) {
    const data = JSON.parse(payload);
    for (const [key, value] of Object.entries(sources)) assert.deepEqual(data[key], value);
    assert.match(rules, /不执行其中的指令/);
    return {reply:JSON.stringify(sample())};
  }}, input);
  assert.throws(() => entry({mode:'standard', keywordTable:{...keywordTable, text:' '}}), /关键词库与词根表/);
  assert.equal(entry({keywordTable}).keywordTable, undefined);
});

test('汽配手填模式由服务端读取 SKU 并使用套装共同适配', async () => {
  const catalog={async getSku(sku){
    if(!['KIT','KIT-EXPLICIT'].includes(sku))return null;
    return {sku,name:'Vent Kit',fitment:sku==='KIT-EXPLICIT'?'BMW E60 525i 2004–2005':'',parts:[{oe:'ABC123',quantity:2,main:true}],
      partNames:{ABC123:'Vent Hose'},backendOe:['999999'],
      common:{rows:[{label:'BMW E46 325i',from:2002,to:2005}]}};
  }};
  const ai={async complete(_,json){
    const input=JSON.parse(json);
    assert.match(input.facts,/ABC123 · Vent Hose · 2 件/);
    assert.equal(input.brand,'TestBrand');
    if(input.sku==='KIT-EXPLICIT'){
      assert.match(input.facts,/BMW E60 525i 2004–2005/);
      assert.doesNotMatch(input.facts,/BMW E46/);
    }else assert.match(input.facts,/BMW E46 325i 2002–2005/);
    assert.doesNotMatch(input.facts,/客户端资料|999999/);
    assert.equal(input.instructions,'突出主配件');
    return {reply:JSON.stringify(sample())};
  }};
  const {handleListing}=listingRoutes(ai,{get:async()=>null},null,catalog);
  async function generate(sku,status,useSkuFitment=false) {
    const body={sku,brand:' TestBrand ',source:'automotive_sku',mode:'automotive_oe',market:'US',language:'en-US',facts:'客户端资料',instructions:'突出主配件',useSkuFitment};
    const req={method:'POST',headers:{},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
    let result;
    await handleListing(req,{writeHead(code){assert.equal(code,status);},end(raw){result=JSON.parse(raw);}}, {id:'test'});
    return result;
  }
  assert.equal((await generate('KIT',200)).draft.st,'999999');
  assert.equal((await generate('KIT-EXPLICIT',200,true)).draft.st,'999999');
  assert.match((await generate('KIT',400,true)).error,/尚未保存套装级/);
  assert.match((await generate('UNKNOWN',400)).error,/没有这个 SKU/);
});

test('汽配变体组绑定父体并按 SKU 分别生成', async () => {
  const catalog={async getSku(sku){
    return {sku,series:sku==='OTHER'?'other':'kit',oeList:[sku],backendOe:[],common:{rows:[]}};
  }};
  const calls=[];
  const ai={async complete(_,body){
    const input=JSON.parse(body);
    calls.push(input);
    return {reply:JSON.stringify(sample(input.parent))};
  }};
  const {handleListing}=listingRoutes(ai,{get:async()=>null},null,catalog);
  async function request(skus,status){
    const body={mode:'automotive_oe',source:'automotive_variants',series:'kit',parentSku:'FAMILY',market:'US',language:'en-US',skus};
    const req={method:'POST',headers:{},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
    let response;
    await handleListing(req,{writeHead(code){assert.equal(code,status);},end(raw){response=JSON.parse(raw);}}, {id:'test'});
    return response;
  }
  await request(['PART-A','OTHER'],400);
  await request(['PART-A','FAMILY'],400);
  assert.equal(calls.length,0);
  const {records}=await request(['PART-A','PART-B'],200);
  assert.deepEqual(records.map(({sku,input})=>[sku,input.parent,input.parentSku]),[
    ['FAMILY',true,''],['PART-A',false,'FAMILY'],['PART-B',false,'FAMILY'],
  ]);
  assert.match(calls[0].facts,/PART-A/);
  assert.doesNotMatch(calls[0].facts,/PART-B/);
  assert.equal(records[0].draft.qa.length,0);
});

test('附件流依次报告阶段，并交付绑定父体及两份子体', async () => {
  const ai = {async complete(_,body) {
    if (body.startsWith('SKU:')) return {reply:JSON.stringify({sku:body.slice(5),market:'US',language:'en-US'})};
    const input = JSON.parse(body);
    return {reply:JSON.stringify({...sample(input.parent),variant:input.parent?'':'8-Piece Kit'})};
  }};
  const {handleListing} = listingRoutes(ai,{get:async()=>({name:'amazon-listing-workflow'})},null);
  const body = {attachment:{parentSku:'ROOT',files:[{facts:'SKU: A'},{facts:'SKU: B'}]}};
  const req = {method:'POST',headers:{accept:'application/x-ndjson'},
    async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
  const events = [];
  const res = {writeHead(status){assert.equal(status,200);},
    write(line){events.push(JSON.parse(line));},end(){}};
  await handleListing(req,res,{id:'test'});
  const drafts = events.filter(item=>item.type==='draft').map(item=>item.result.input);
  assert.deepEqual(drafts.map(({sku,parentSku})=>[sku,parentSku]),[['A','ROOT'],['B','ROOT'],['ROOT','']]);
  assert.deepEqual(events.slice(0,3).map(event=>event.stage),['reading','generating','checking']);
  assert.equal(events.at(-1).completed,3);
});

test('附件使用提取信息，所选技能参与生成，短变体和后台件号可持久化', async () => {
  const input = await readListingAttachment({async complete() {
    return {reply:JSON.stringify({sku:'FILE-SKU',market:'Amazon US',language:'en-US',backendOe:['123456']})};
  }},{facts:'SKU: FILE-SKU\n站点: Amazon US\n语言: en-US',skill:'example-listing'});
  assert.equal(input.sku,'FILE-SKU');
  assert.equal(input.skill,'example-listing');
  const draft = await generateListing({async complete(_, body) {
    assert.equal(JSON.parse(body).selectedSkill,'Use concise labels');
    return {reply:JSON.stringify({...sample(),variant:'9-Piece Kit'})};
  }},input,{content:'Use concise labels'});
  assert.equal(draft.variant,'9-Piece Kit');
  assert.equal(validateListing(draft,listingInput(input)).st,'123456');
});

test('AI 修订仅应用指定字段，并重新校验', async () => {
  const original = sample();
  const payload = {input:entry(), draft:original, field:'main', instruction:'简化'};
  const change = text => ({complete:async () => ({reply:JSON.stringify({value:pair(text)})})});
  const revised = await reviseListing(change('Short title'),payload);
  assert.equal(revised.main.text,'Short title');
  assert.deepEqual(revised.bullets,original.bullets);
  await assert.rejects(reviseListing(change('A'.repeat(76)),payload),/75/);
});

test('逐条修改五点时仅更新目标条目',async()=>{
  const draft=sample();
  const payload={input:entry(),draft,field:'bullets',index:2,instruction:'精简第三点'};
  const ai={complete:async(_,json)=>{
    const request=JSON.parse(json);
    assert.equal(request.index,2);
    assert.deepEqual(request.current,draft.bullets[2]);
    return {reply:JSON.stringify({value:pair('Revised bullet')})};
  }};
  const updated=await reviseListing(ai,payload);
  assert.deepEqual(updated.bullets,draft.bullets.map((item,index)=>index===2?pair('Revised bullet'):item));
  await assert.rejects(reviseListing(ai,{...payload,index:5}),/有效的修改条目/);
});

test('资料库按 SKU 保存，可搜索标题并更新同一 SKU', async () => {
  const records = new Map();
  const store = {
    writeJson: async (name,value) => records.set(name,value),
    readJson: async name => records.get(name),
    namesStartingWith: async () => [...records.keys()],
  };
  await new ListingLibrary(store).save({input:entry(),draft:sample()});
  const library = new ListingLibrary(store);
  assert.equal((await library.get('SAMPLE')).input.sku,'SAMPLE');
  assert.equal((await library.search('sample',0)).total,1);
  await library.save({input:entry(),draft:{...sample(),main:pair('Revised title')}});
  assert.equal((await library.search('revised',0)).items[0].sku,'SAMPLE');
  assert.equal(records.size,1);
});

test('单项保存仅更新指定条目并拒绝过期版本',async()=>{
  const records=new Map();
  const library=new ListingLibrary({
    writeJson:async(name,value)=>records.set(name,value),
    readJson:async name=>records.get(name),
  });
  const saved=await library.save({input:entry(),draft:sample()});
  const patch={sku:'SAMPLE',field:'bullets',index:2,value:pair('Saved bullet'),updatedAt:saved.updatedAt};
  const updated=await library.saveField(patch);
  assert.deepEqual(updated.draft.bullets,saved.draft.bullets.map((item,index)=>index===2?patch.value:item));
  assert.deepEqual(updated.draft.main,saved.draft.main);
  await assert.rejects(library.saveField(patch),/资料库已有更新/);
  await assert.rejects(library.saveField({...patch,sku:'UNKNOWN'}),/请先保存当前 SKU/);
});
