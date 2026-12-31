import {createHash} from 'node:crypto';
import {commonFitment} from './fitment.mjs';
import {AutomotiveExport} from './export.mjs';

const key = (kind, id) => 'auto-' + kind + '-' + createHash('sha256').update(id).digest('base64url') + '.json';
const prefix = 'auto-oe-';
const lookup = value => value.normalize('NFKC').trim().toUpperCase();
function field(value, label, limit, required = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((required && !text) || text.length > limit) throw new Error(label + '须为' + (required ? ' 1–' : '不超过 ') + limit + ' 字符');
  return text;
}
const oeNumber = value => field(value, 'OE 号', 60, true);
export class AutomotiveStore {
  constructor(store) {
    this.store = store;
    this.export = store?.dir ? new AutomotiveExport(store.dir) : null;
    this.mutations = Promise.resolve();
  }
  mutate(action) {
    const job = this.mutations.then(action);
    this.mutations = job.catch(()=>{});
    return job;
  }
  async getImage(value, kind = 'oe') {
    const identifier = kind === 'oe' ? lookup(oeNumber(value)) : field(value,'SKU',80,true);
    const entry = await this.store.readJson(key(kind,identifier));
    return this.readImage(entry);
  }
  async readImage(entry) {
    if (!entry) return null;
    if (entry.imageKey) return (await this.store.readJson(entry.imageKey))?.data ?? null;
    return entry.image ?? null;
  }
  async saveOE(input) {
    const oe = oeNumber(input?.oe);
    const id = key('oe',lookup(oe));
    const entry = {
      oe, name:field(input?.name,'零件名称',120,true),
      fitment:field(input?.fitment,'适配资料',12000),
      notes:field(input?.notes,'备注',2000), updatedAt:new Date().toISOString(),
    };
    await this.saveRecord('oe',id,entry,input.image);
    return this.summary(entry);
  }
  async saveRecord(kind,id,entry,image) {
    const label = kind === 'oe' ? 'OE' : 'SKU';
    if (image != null && (typeof image !== 'string' || image.length > 2796230 || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image))) {
      throw new Error('图片须为 PNG、JPEG 或 WebP，最多 2 MB');
    }
    const previous = image === undefined ? await this.store.readJson(id) : null;
    const data = image ?? (image === undefined ? previous?.image : null);
    entry.imageKey = previous?.imageKey ?? null;
    if (data) {
      entry.imageKey = key('img',data);
      // Write the immutable payload before publishing its reference.
      if (!await this.store.readJson(entry.imageKey)) await this.store.writeJson(entry.imageKey,{data});
    }
    await this.store.writeJson(id,entry);
    if (this.export) {
      try {
        const photo = data ?? await this.readImage(entry);
        await this.export.write(kind,id.slice(('auto-'+kind+'-').length,-5),entry,photo);
      } catch {
        throw new Error(label+' 已保存，但台账或图片文件生成失败，可重新保存以重试');
      }
    }
  }
  summary(entry) {
    const {image,imageKey,...metadata} = entry;
    if(entry.oe){
      const {oe,name,fitment,notes,updatedAt}=entry;
      return {oe,name,fitment,notes,updatedAt,hasImage:Boolean(image||imageKey)};
    }
    return {...metadata,hasImage:Boolean(image || imageKey)};
  }
  async findOE(value) {
    const entry=await this.store.readJson(key('oe',lookup(oeNumber(value))));
    return entry&&!entry.deleted ? this.summary(entry) : null;
  }
  async searchOE(query,page = 1) {
    const term = query?.trim() ? lookup(oeNumber(query)) : '';
    const exactKey = key('oe',term);
    const exact = await this.store.readJson(exactKey);
    const keys = (await this.store.namesStartingWith(prefix)).filter(name => /^auto-oe-[A-Za-z0-9_-]{43}\.json$/.test(name) && name !== exactKey);
    const matches = [];
    for (let i=0; i<keys.length; i+=20) {
      const batch = await Promise.all(keys.slice(i,i+20).map(name => this.store.readJson(name)));
      matches.push(...batch.filter(item => item && !item.deleted && [item.oe,item.name].some(text=>lookup(text).includes(term))).map(item=>this.summary(item)));
    }
    matches.sort((a,b)=>a.oe.localeCompare(b.oe));
    if (exact && !exact.deleted) matches.unshift(this.summary(exact));
    return {items:matches.slice((page-1)*30,page*30),total:matches.length};
  }
  async deleteOE(value) {
    const oe = lookup(oeNumber(value));
    const id = key('oe',oe);
    const current = await this.store.readJson(id);
    if(!current)return;
    const skus = await this.store.namesStartingWith('auto-sku-');
    for(const skuKey of skus.filter(name=>/^auto-sku-[A-Za-z0-9_-]{43}\.json$/.test(name))) {
      const sku = await this.store.readJson(skuKey);
      if(!sku?.deleted&&(sku?.oeList?.some(part=>lookup(part)===oe) || sku?.backendOe?.some(part=>lookup(part)===oe))) {
        throw new Error('该 OE 已关联 SKU '+sku.sku+'，请先解除关联');
      }
    }
    // A tombstone also masks older local copies when MySQL is enabled.
    if(!current.deleted)await this.store.writeJson(id,{deleted:true});
    if(this.export) {
      try {await this.export.write('oe',id.slice(8,-5),null);}
      catch {throw new Error('OE 已删除，但台账刷新失败，请重试删除');}
    }
  }
  async saveSku(input) {
    const sku = field(input?.sku,'SKU',80,true);
    const id=key('sku',sku);
    if(input.expectedUpdatedAt!==undefined){
      const current=await this.store.readJson(id);
      if(!current||current.deleted||(current.updatedAt??null)!==input.expectedUpdatedAt)throw new Error('套装已变更，请从目录重新打开后编辑');
    }
    const values = field(input?.oeList,'关联 OE',2400,true).split(/[\s,，、;；]+/).filter(Boolean);
    const parts = new Map();
    for(const value of values){
      const match=/^([^*×]+)(?:[*×]([1-9]\d{0,3}))?$/.exec(value);
      if(!match)throw new Error('配件格式须为 OE 或 OE*数量');
      const id=lookup(oeNumber(match[1]));
      if(parts.has(id))throw new Error('重复 OE，请合并数量：'+id);
      parts.set(id,Number(match[2]||1));
    }
    const ids=[...parts.keys()];
    if (!ids.length || ids.length > 30) throw new Error('每个 SKU 须关联 1–30 个 OE');
    const links = await Promise.all(ids.map(id=>this.store.readJson(key('oe',id))));
    const missing = ids.filter((_,i)=>!links[i] || links[i].deleted);
    if (missing.length) throw new Error('请先录入这些 OE：' + missing.join('、'));
    const main = [...new Set(field(input?.mainOe,'主配件',2400).split(/[\s,，、;；]+/).filter(Boolean).map(lookup))];
    const backend = [...new Set(field(input?.backendOe,'后台专用 OE',2400).split(/[\s,，、;；]+/).filter(Boolean))];
    if(main.some(id=>!parts.has(id)))throw new Error('主配件须在实物配件中');
    if(backend.some(id=>parts.has(lookup(id))))throw new Error('后台专用 OE 不能同时计入实物配件');
    const entry = {sku,name:field(input?.name,'套装名称',120),oeList:links.map(item=>item.oe),
      parts:links.map(item=>({oe:item.oe,quantity:parts.get(lookup(item.oe)),main:main.includes(lookup(item.oe))})),backendOe:backend,
      fitment:field(input?.fitment,'套装车型适配资料',12000),
      notes:field(input?.notes,'备注',2000),series:field(input?.series,'套装系列',120),
      launchCycle:field(input?.launchCycle,'上架周期',60),updatedAt:new Date().toISOString()};
    await this.saveRecord('sku',id,entry,input.image);
    return {...this.summary(entry),partNames:Object.fromEntries(links.map(item=>[item.oe,item.name])),common:commonFitment(links)};
  }
  async deleteSku(value,expectedUpdatedAt) {
    const sku=field(value,'SKU',80,true);
    const id=key('sku',sku);
    const current=await this.store.readJson(id);
    if(!current)return;
    if(!current.deleted){
      if(expectedUpdatedAt!==null&&(current.updatedAt??'')!==expectedUpdatedAt)throw new Error('套装已变更，请刷新目录后再删除');
      await this.store.writeJson(id,{deleted:true});
    }
    if(this.export){
      try{await this.export.write('sku',id.slice('auto-sku-'.length,-5),null);}
      catch{throw new Error('套装已删除，但台账刷新失败，请重试删除');}
    }
  }
  async getSkuSeries(sku) {
    const record = await this.store.readJson(key('sku', sku));
    return record?.deleted ? '' : record?.series?.trim() || '';
  }
  async getSku(sku) {
    const record = await this.store.readJson(key('sku',field(sku,'SKU',80,true)));
    if(!record||record.deleted)return null;
    const links=await Promise.all(record.oeList.map(oe=>this.store.readJson(key('oe',lookup(oe)))));
    const savedCommonFitment=await this.store.readJson(key('sku-common',record.sku));
    return {...this.summary(record),partNames:Object.fromEntries(links.filter(Boolean).map(item=>[item.oe,item.name])),
      common:commonFitment(links.map((item,index)=>item||{oe:record.oeList[index],fitment:''})),
      savedCommonFitment:savedCommonFitment??null};
  }
  async searchSkus(query, page = 1, grouped = false) {
    const term=lookup(field(query,'搜索关键词',80));
    const keys=(await this.store.namesStartingWith('auto-sku-')).filter(name=>/^auto-sku-[A-Za-z0-9_-]{43}\.json$/.test(name));
    const matches=[];
    for(let i=0;i<keys.length;i+=20){
      const records=await Promise.all(keys.slice(i,i+20).map(name=>this.store.readJson(name)));
      for(const record of records){
        if(!record||record.deleted||typeof record.sku!=='string')continue;
        const {sku,name='',series='',updatedAt=''}=record;
        if(lookup(sku).includes(term)||lookup(name).includes(term)||(series&&lookup(series).includes(term)))matches.push({sku,name,series,updatedAt,hasImage:Boolean(record.image||record.imageKey)});
      }
    }
    matches.sort((a,b)=>Number(lookup(b.sku)===term)-Number(lookup(a.sku)===term)||
      b.updatedAt.localeCompare(a.updatedAt)||a.sku.localeCompare(b.sku));
    const size=30;
    if(grouped){
      const order=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
      const groups=new Map();
      for(const item of matches.sort((a,b)=>order.compare(a.sku,b.sku))){
        const series=typeof item.series==='string'?item.series.trim():'';
        const groupKey=series?'series:'+lookup(series):'sku:'+item.sku;
        if(!groups.has(groupKey))groups.set(groupKey,{series,items:[]});
        groups.get(groupKey).items.push(item);
      }
      const entries=[...groups.values()];
      return {groups:entries.slice((page-1)*size,page*size),total:entries.length,skuTotal:matches.length,page,size};
    }
    return {items:matches.slice((page-1)*size,page*size),total:matches.length,page,size};
  }
  async renameSeries(oldValue,newValue) {
    const previous=field(oldValue,'原套装系列',120,true);
    const next=field(newValue,'套装系列',120,true);
    const keys=(await this.store.namesStartingWith('auto-sku-')).filter(name=>/^auto-sku-[A-Za-z0-9_-]{43}\.json$/.test(name));
    let count=0;
    for(const id of keys){
      const record=await this.store.readJson(id);
      if(!record||record.deleted||record.series!==previous)continue;
      const updated={...record,series:next,updatedAt:new Date().toISOString()};
      await this.saveRecord('sku',id,updated);
      count++;
    }
    return {count};
  }
  async renamePart(value,name) {
    const oe=oeNumber(value);
    const id=key('oe',lookup(oe));
    const record=await this.store.readJson(id);
    if(!record||record.deleted)throw new Error('未找到该 OE');
    const updated={...record,name:field(name,'零件名称',120,true),updatedAt:new Date().toISOString()};
    await this.saveRecord('oe',id,updated);
    return this.summary(updated);
  }
  async commonFitmentSource(value) {
    const sku=field(value,'SKU',80,true);
    const record=await this.store.readJson(key('sku',sku));
    if(!record||record.deleted)throw new Error('未找到该 SKU');
    const parts=new Map(record.oeList.map(oe=>[lookup(oe),{oe,backendOnly:false}]));
    for(const oe of record.backendOe??[]){
      if(!parts.has(lookup(oe)))parts.set(lookup(oe),{oe,backendOnly:true});
    }
    const entries=await Promise.all([...parts.values()].map(async ({oe,backendOnly})=>{
      const part=await this.store.readJson(key('oe',lookup(oe)));
      return {oe,backendOnly,name:part?.name||'',fitment:part?.fitment||''};
    }));
    const skuFitment=record.fitment?.trim()||'';
    const signature=createHash('sha256').update(JSON.stringify({entries,skuFitment})).digest('base64url');
    return {sku,entries,skuFitment,signature};
  }
  async getAiCommonFitment(source) {
    const saved=await this.store.readJson(key('sku-common',source.sku));
    const stale=Boolean(saved&&saved.signature!==source.signature);
    return {result:stale?null:(saved??null),stale};
  }
  async saveAiCommonFitment(source,rows,missing,text='') {
    return this.mutate(async()=>{
      const latest=await this.commonFitmentSource(source.sku);
      if(latest.signature!==source.signature)throw new Error('OE 资料已变化，请重新计算。');
      const result={signature:source.signature,rows,missing,text,updatedAt:new Date().toISOString()};
      await this.store.writeJson(key('sku-common',source.sku),result);
      return result;
    });
  }
}
