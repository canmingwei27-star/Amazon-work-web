import {createHash} from 'node:crypto';
import {listingInput, validateListing} from '../generate.mjs';

const prefix = 'listing-';
const validName = /^listing-[A-Za-z0-9_-]{43}\.json$/;
function key(sku) {
  return prefix + createHash('sha256').update(sku).digest('base64url') + '.json';
}

export class ListingLibrary {
  constructor(store) {
    this.store = store;
    this.writes = new Map();
  }

  async write(sku,action) {
    const job=(this.writes.get(sku)||Promise.resolve()).catch(()=>{}).then(action);
    this.writes.set(sku,job);
    try{return await job;}
    finally{if(this.writes.get(sku)===job)this.writes.delete(sku);}
  }

  async save(payload) {
    const input = listingInput(payload?.input);
    const draft = validateListing(payload?.draft, input);
    return this.write(input.sku,async()=>{
      const previous=await this.get(input.sku);
      if(payload.updatedAt&&payload.updatedAt!==previous?.updatedAt)throw new Error('资料库已有更新，请重新读取后保存');
      return this.persist(input,draft,previous);
    });
  }

  async persist(input,draft,previous) {
    const timestamp=Math.max(Date.now(),(Date.parse(previous?.updatedAt)||0)+1);
    const record={input:{...input,variant:draft.variant},draft,updatedAt:new Date(timestamp).toISOString()};
    await this.store.writeJson(key(input.sku),record);
    return record;
  }

  async saveField(payload) {
    const {sku,field,index,value,updatedAt}=payload??{};
    if(typeof sku!=='string'||!sku||sku.length>80)throw new Error('SKU 格式无效');
    if(!['main','subtitle','bullets','description','qa','st','variant'].includes(field))throw new Error('请选择可保存的字段');
    return this.write(sku,async()=>{
      const record=await this.get(sku);
      if(!record)throw new Error('请先保存当前 SKU，再保存单项修改');
      if(updatedAt!==record.updatedAt)throw new Error('资料库已有更新，请重新读取后保存');
      const input=listingInput(record.input);
      if(field==='st'&&input.backendOe.length)throw new Error('后台专用 OE 由资料清单确定');
      if(input.parent&&['qa','st','variant'].includes(field))throw new Error('父体没有此字段');
      const previous=record.draft[field];
      if(Array.isArray(previous)?!Number.isInteger(index)||index<0||index>=previous.length:index!==undefined)throw new Error('请选择有效的修改条目');
      const changed=Array.isArray(previous)?previous.map((item,i)=>i===index?value:item):value;
      const draft=validateListing({...record.draft,[field]:changed},input);
      return this.persist(input,draft,record);
    });
  }

  async get(sku) {
    return this.store.readJson(key(sku));
  }

  async search(query, offset, getSkuSeries = async () => '') {
    const term = query.normalize('NFKC').toLowerCase();
    const names = (await this.store.namesStartingWith(prefix)).filter(name => validName.test(name));
    const results = [];
    // Keep file descriptors and MySQL requests bounded when the library grows.
    for (let index = 0; index < names.length; index += 20) {
      const entries = await Promise.all(names.slice(index, index + 20).map(name => this.store.readJson(name)));
      for (const record of entries) {
        if (!record) continue;
        const {input, draft, updatedAt} = record;
        const searchable = [input.sku, input.variant, draft.main.text, draft.main.zh].join(' ').normalize('NFKC').toLowerCase();
        results.push({sku:input.sku, variant:input.variant, title:draft.main.text, updatedAt,
          parentSku:input.parentSku, searchable});
      }
    }
    results.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt) || a.sku.localeCompare(b.sku));
    const inheritedSeries = new Map();
    for (let index = 0; index < results.length; index += 20) {
      const batch = results.slice(index, index + 20);
      await Promise.all(batch.map(async item => { item.series = await getSkuSeries(item.sku); }));
      for (const item of batch) {
        if (item.series && item.parentSku && !inheritedSeries.has(item.parentSku)) {
          inheritedSeries.set(item.parentSku, item.series);
        }
      }
    }
    const groups = new Map();
    const normalize = value => value.normalize('NFKC').toLowerCase();
    for (const {searchable, parentSku, series: ownSeries, ...item} of results) {
      const series = ownSeries || inheritedSeries.get(item.sku) || '';
      if (!searchable.includes(term) && !normalize(series).includes(term)) continue;
      const id = series ? 'series:' + normalize(series) : 'sku:' + item.sku;
      if (!groups.has(id)) groups.set(id, {series, items:[]});
      groups.get(id).items.push(item);
    }
    const order = new Intl.Collator('zh-CN', {numeric:true, sensitivity:'base'});
    const page = [...groups.values()].slice(offset, offset + 25);
    for (const group of page) group.items.sort((a,b) => order.compare(a.sku,b.sku));
    return {groups:page, items:page.flatMap(group => group.items), total:groups.size,
      skuTotal:[...groups.values()].reduce((sum, group) => sum + group.items.length, 0)};
  }
}
