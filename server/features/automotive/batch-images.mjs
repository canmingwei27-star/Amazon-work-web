import {createHash} from 'node:crypto';
import {readBody,sendJson} from '../../core/http.mjs';

const prefix='auto-suite-';
const keyFor=sku=>prefix+createHash('sha256').update(sku).digest('hex').slice(0,40)+'.json';
const mediaKey=/^auto-suite-img-[a-f0-9]{40}\.json$/;
const imageData=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const fields=new Set(['title','quantity','mark','function','feature','contents','caption1','caption2','caption3','matchNote']);

export function batchImageRoutes(store,catalog,ai,skills){
  async function saveAsset(source){
    const match=typeof source==='string'&&imageData.exec(source);
    if(!match||match[2].length>11*1024*1024)throw new Error('只支持单张不超过 8 MB 的 JPG、PNG 或 WebP');
    const key='auto-suite-img-'+createHash('sha256').update(source).digest('hex').slice(0,40)+'.json';
    if(!await store.readRaw(key))await store.writeJson(key,{source});
    return key;
  }
  async function storeProject(project,count){
    if(!project||!Array.isArray(project.codes)||project.codes.length!==count)throw new Error('套图图位无效');
    const {templatesSaved,replacements,added,cutouts={},...settings}=project;
    if(![templatesSaved,replacements,added].every(items=>Array.isArray(items)&&items.length===count))throw new Error('套图素材清单无效');
    if(Buffer.byteLength(JSON.stringify(settings))>1024*1024)throw new Error('套图设置超过 1 MB');
    const templates=await Promise.all(templatesSaved.map(source=>source?saveAsset(source):null));
    const pictures=await Promise.all(replacements.map(async item=>Object.fromEntries(await Promise.all(
      Object.entries(item).map(async ([key,source])=>[key,await saveAsset(source)]),
    ))));
    const extras=await Promise.all(added.map(items=>Promise.all(items.map(async ({key,name,source})=>({
      key:String(key).slice(0,120),name:String(name).slice(0,180),asset:await saveAsset(source),
    })))));
    const sourceCutouts=Object.fromEntries(await Promise.all(Object.entries(cutouts).map(async ([index,source])=>{
      if(!/^\d+$/.test(index))throw new Error('抠图素材索引无效');
      return [index,await saveAsset(source)];
    })));
    return {...settings,templatesSaved:templates,replacements:pictures,added:extras,cutouts:sourceCutouts};
  }
  async function listRecords(){
    const names=(await store.namesStartingWith(prefix)).filter(name=>!mediaKey.test(name));
    const items=[];
    for(const name of names){
      const entry=await store.readJson(name);
      if(entry)items.push({sku:entry.sku,asin:entry.asin,title:entry.title,savedAt:entry.savedAt,count:entry.images.length});
    }
    return items.sort((a,b)=>b.savedAt-a.savedAt);
  }
  return async function handleBatch(req,res,url){
    try{
      if(url.pathname.endsWith('/asset')){
        if(req.method!=='GET')return sendJson(res,405,{error:'请使用 GET'});
        const key=url.searchParams.get('key')||'';
        const asset=mediaKey.test(key)?await store.readJson(key):null;
        const match=asset&&imageData.exec(asset.source);
        if(!match)return sendJson(res,404,{error:'找不到图片'});
        res.writeHead(200,{'Content-Type':'image/'+match[1],'Cache-Control':'private, max-age=86400'});
        return res.end(Buffer.from(match[2],'base64'));
      }
      if(url.pathname.endsWith('/copy')){
        if(req.method!=='POST')return sendJson(res,405,{error:'请使用 POST'});
        const {sku,skill,instructions='',slots}=await readBody(req,64*1024);
        const record=await catalog.getSku(sku);
        if(!record)return sendJson(res,404,{error:'未找到该 SKU'});
        if(typeof instructions!=='string'||instructions.length>4000||!Array.isArray(slots)||!slots.length)throw new Error('文案请求无效');
        const selected=await skills.get(skill||'amazon-auto-template-images');
        if(!selected)throw new Error('请先在 skll 库导入汽配套图 Skill');
        const bySlot=new Map(slots.filter(slot=>/^(MAIN|PT\d+|A\+\d+)$/.test(slot.code)).map(slot=>[
          slot.code,Object.keys(slot.fields??{}).filter(key=>fields.has(key)),
        ]));
        const source={sku:record.sku,name:record.name,parts:record.parts,partNames:record.partNames,fitment:record.fitment,
          slots,instructions,skill:selected.content};
        const {reply}=await ai.complete(
          '为亚马逊汽配图片起草英文文案。仅返回 JSON 对象，以图位编号为键，值为所请求字段及其文案。按商品事实生成，禁止虚构数量、适配、安装编号和特性。OE 号只能在 PT02 出现。MAIN 无叠字。缺资料时省略该字段。',
          JSON.stringify(source),
        );
        const response=JSON.parse(reply.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
        const result={};
        for(const [code,keys] of bySlot){
          const copy=Object.fromEntries(keys.flatMap(key=>{
            const value=response?.[code]?.[key];
            return typeof value==='string'&&value.trim()&&value.length<=3000?[[key,value.trim()]]:[];
          }));
          if(Object.keys(copy).length)result[code]=copy;
        }
        if(!Object.keys(result).length)throw new Error('AI 未返回可用的文案');
        return sendJson(res,200,{copy:result});
      }
      if(req.method==='GET'){
        const sku=url.searchParams.get('sku');
        if(sku===null)return sendJson(res,200,{items:await listRecords()});
        const entry=await store.readJson(keyFor(sku));
        return entry?sendJson(res,200,entry):sendJson(res,404,{error:'图库里没有该 SKU'});
      }
      if(req.method!=='POST')return sendJson(res,405,{error:'不支持的方法'});
      const {sku,asin='',images,project}=await readBody(req,64*1024*1024);
      const source=await catalog.getSku(sku);
      if(!source)return sendJson(res,404,{error:'请先保存该 SKU'});
      if(typeof asin!=='string'||(asin&&!/^[A-Z0-9]{10}$/.test(asin)))throw new Error('ASIN 格式无效');
      if(!Array.isArray(images)||!images.length||!Array.isArray(project?.codes))throw new Error('请至少保留一张成品图');
      const seen=new Set();
      const records=[];
      for(const {code,group,source:photo} of images){
        const expected=/^(MAIN|PT\d+)$/.test(code)?'main':/^A\+\d+$/.test(code)?'aplus':null;
        if(!expected||expected!==group||!project.codes.includes(code)||seen.has(code)||typeof photo!=='string'||!photo.startsWith('data:image/jpeg;'))throw new Error('成品图记录无效');
        seen.add(code);
        records.push({code,group,asset:await saveAsset(photo)});
      }
      const saved={sku:source.sku,asin,title:source.name||source.sku,images:records,savedAt:Date.now(),
        project:await storeProject(project,project.codes.length)};
      await store.writeJson(keyFor(source.sku),saved);
      return sendJson(res,200,{sku:saved.sku,count:records.length});
    }catch(error){
      return sendJson(res,400,{error:error.message||'套图请求失败'});
    }
  };
}
