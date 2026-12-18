import {createHash} from 'node:crypto';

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
  }
  async saveOE(input) {
    const oe = oeNumber(input?.oe);
    const entry = {
      oe, name:field(input?.name,'零件名称',120,true),
      fitment:field(input?.fitment,'适配资料',12000),
      notes:field(input?.notes,'备注',2000), updatedAt:new Date().toISOString(),
    };
    await this.store.writeJson(key('oe',lookup(oe)),entry);
    return entry;
  }
  async searchOE(query) {
    const term = lookup(oeNumber(query));
    const exactKey = key('oe',term);
    const exact = await this.store.readJson(exactKey);
    const keys = (await this.store.namesStartingWith(prefix)).filter(name => /^auto-oe-[A-Za-z0-9_-]{43}\.json$/.test(name) && name !== exactKey);
    const matches = [];
    for (let i=0; i<keys.length; i+=20) {
      const batch = await Promise.all(keys.slice(i,i+20).map(name => this.store.readJson(name)));
      matches.push(...batch.filter(item => item && [item.oe,item.name].some(text=>lookup(text).includes(term))));
    }
    matches.sort((a,b)=>a.oe.localeCompare(b.oe));
    if (exact) matches.unshift(exact);
    return {items:matches.slice(0,30),total:matches.length};
  }
  async saveSku(input) {
    const sku = field(input?.sku,'SKU',80,true);
    const values = field(input?.oeList,'关联 OE',2400,true).split(/[\s,，、;；]+/).filter(Boolean);
    const ids = [...new Set(values.map(oe=>lookup(oeNumber(oe))))];
    if (!ids.length || ids.length > 30) throw new Error('每个 SKU 须关联 1–30 个 OE');
    const links = await Promise.all(ids.map(id=>this.store.readJson(key('oe',id))));
    const missing = ids.filter((_,i)=>!links[i]);
    if (missing.length) throw new Error('请先录入这些 OE：' + missing.join('、'));
    const entry = {sku,name:field(input?.name,'套装名称',120),oeList:links.map(item=>item.oe),
      notes:field(input?.notes,'备注',2000),updatedAt:new Date().toISOString()};
    await this.store.writeJson(key('sku',sku),entry);
    return entry;
  }
  async getSku(sku) {
    return this.store.readJson(key('sku',field(sku,'SKU',80,true)));
  }
}
