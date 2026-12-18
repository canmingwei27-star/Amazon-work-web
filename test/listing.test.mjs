import test from 'node:test';
import assert from 'node:assert/strict';
import {generateListing, listingInput, readListingAttachment, reviseListing, validateListing} from '../server/features/listing/generate.mjs';
import {ListingLibrary} from '../server/features/listing/library/store.mjs';

const pair = (text = 'Sample product') => ({text, zh: '示例'});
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
test('父体只返回共用文案', () => {
  const result = validateListing(sample(true), entry({parent:true}));
  assert.equal(result.st, '');
  assert.equal(result.images.length, 0);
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
