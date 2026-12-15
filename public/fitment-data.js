export const openEnd = 10000;
export const empty = () => ({version:1, oe:{}, kits:{}});
export const owns = (object,key) => Object.hasOwn(object,key);
export const normalize = value => value.normalize('NFKC').trim().replace(/\s+/g,' ');
export function identifier(value) {
  const id = normalize(value).replace(/\\([*_])/g,'$1');
  if (!id || /[\r\n|*]/.test(id) || ['__proto__','constructor','prototype'].includes(id)) throw Error('请输入有效的 OE 号或 SKU。');
  return id;
}
export function merge(intervals) {
  const result = [];
  for (const [start,end] of [...intervals].sort((a,b)=>a[0]-b[0]||a[1]-b[1])) {
    const previous = result.at(-1);
    if (previous && start <= previous[1]+1) previous[1] = Math.max(previous[1],end);
    else result.push([start,end]);
  }
  return result;
}
function yearText([start,end]) {
  return end === start ? String(start) : start+'–'+(end===openEnd?'':end);
}
export const identity = fields => JSON.stringify(fields.map(field=>normalize(field).toLowerCase()));
export function canonical(rows) {
  const groups = new Map();
  for (const {fields,years} of rows) {
    const key = identity(fields);
    if (!groups.has(key)) groups.set(key,{fields,years:[]});
    groups.get(key).years.push(...years);
  }
  return [...groups.values()].map(row=>({...row,years:merge(row.years)}));
}
export function validateBackup(data) {
  if (data?.version!==1 || !data.oe || Array.isArray(data.oe) || typeof data.oe!=='object' || !data.kits || Array.isArray(data.kits) || typeof data.kits!=='object') throw Error('备份格式无效。');
  const result=empty();
  for (const [id,rows] of Object.entries(data.oe)) {
    if (identifier(id)!==id || !Array.isArray(rows) || !rows.length) throw Error('无效的 OE 数据 '+id);
    for (const row of rows) {
      if (!Array.isArray(row?.fields) || row.fields.length!==5 || row.fields.some(v=>typeof v!=='string'||/[|\r\n\t]/.test(v)) || !row.fields[0].trim() || !row.fields[1].trim() || !row.fields[4].trim() || !Array.isArray(row.years) || !row.years.length || row.years.some(y=>!Array.isArray(y)||y.length!==2||!y.every(Number.isInteger)||y[0]<1886||y[0]>=openEnd||y[1]<y[0]||y[1]>openEnd)) throw Error('无效的车型数据 '+id);
    }
    result.oe[id]=canonical(rows);
  }
  for (const [id,parts] of Object.entries(data.kits)) {
    if (identifier(id)!==id || !Array.isArray(parts) || !parts.some(p=>p?.keyword===false)) throw Error('无效的套装 '+id);
    const unique=new Set();
    for (const p of parts) {
      if (typeof p?.id!=='string'||identifier(p.id)!==p.id||!owns(result.oe,p.id)||unique.has(p.id)||!Number.isSafeInteger(p.quantity)||p.quantity<1||typeof p.keyword!=='boolean'||typeof p.main!=='boolean'||(p.keyword&&(p.main||p.quantity!==1))) throw Error('无效的套装明细 '+id);
      unique.add(p.id);
    }
    result.kits[id]=parts;
  }
  return result;
}
