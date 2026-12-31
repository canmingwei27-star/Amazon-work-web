import {readBody, sendJson} from '../../core/http.mjs';
import {generateListing, listingInput, readListingAttachment, reviseListing} from './generate.mjs';
import {attachmentBatches} from './attachment-batch.mjs';

export function listingRoutes(aiChat, skillCatalog, listingLibrary, automotiveCatalog) {
  const listingInFlight = new Set();

  async function readAutomotiveSku(body) {
    const record=await automotiveCatalog.getSku(body.sku);
    if(!record)throw new Error('汽配库中没有这个 SKU，请先在汽配模块保存。');
    if(body.series && record.series !== body.series)throw new Error('SKU 不属于所选套装系列：'+record.sku);
    const parts=record.parts || record.oeList.map(oe=>({oe,quantity:1}));
    const savedRows=record.savedCommonFitment?.rows;
    const commonRows=savedRows?.length ? savedRows : record.common.rows;
    const rows=commonRows.map(({label,from,to})=>label+' '+(to===null?from+'–开放':from===to?from:from+'–'+to));
    const useSkuFitment=body.useSkuFitment===true;
    const skuFitment=record.fitment?.trim();
    if(useSkuFitment&&!skuFitment)throw new Error('该 SKU 尚未保存套装级适配车型，请先在汽配模块录入。');
    const fitment=useSkuFitment?skuFitment:rows.length?rows.join('\n'):'暂无已确认的套装共同适配车型，禁止推测车型或年份。';
    const facts=[
      '套装 SKU：'+record.sku,
      record.name&&'套装名称：'+record.name,
      record.series&&'套装系列：'+record.series,
      record.notes&&'套装备忘：'+record.notes,
      '实物配件：\n'+parts.map(part=>[part.oe,record.partNames?.[part.oe],part.quantity+' 件',part.main?'主配件':''].filter(Boolean).join(' · ')).join('\n'),
      (useSkuFitment?'SKU 已录入的套装级适配车型：\n':'已确认的套装共同适配：\n')+fitment,
    ].filter(Boolean).join('\n\n');
    return listingInput({mode:'automotive_oe',sku:record.sku,brand:body.brand,market:body.market,language:body.language,
      parent:body.parent,parentSku:body.parentSku,facts,backendOe:record.backendOe,skill:body.skill,instructions:body.instructions});
  }

  async function generate(input, emit = () => {}) {
    const activeSkill = input.skill ? await skillCatalog.get(input.skill) : await skillCatalog.get('amazon-listing-workflow');
    if (input.skill && !activeSkill) throw new Error('所选 skill 已不在技能库，请重新选择');
    aiChat.reportProgress?.('正在生成 Listing 草稿');
    emit('generating',input.sku,activeSkill?.name || '内置规则');
    const draft = await generateListing(aiChat,input,activeSkill,()=>{
      aiChat.reportProgress?.('正在检查草稿');
      emit('checking',input.sku);
    });
    return {sku:input.sku,input:{...input,variant:draft.variant,skill:activeSkill?.name || '',
      skillRevision:activeSkill?.revision || ''},draft};
  }

  async function streamAttachment(res, body) {
    aiChat.reportProgress?.('正在读取 Listing 附件','attachment');
    const batch = attachmentBatches(body);
    const parentSku = typeof body.parentSku === 'string' ? body.parentSku.trim() : '';
    if (parentSku.length > 80 || /[\r\n]/.test(parentSku)) throw new Error('父体 SKU 格式不正确');
    res.writeHead(200, {'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'});
    const send = value => {if(!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(value)+'\n');};
    const records = [];
    let total = batch.length;
    for (const item of batch) {
      if (res.destroyed || aiChat.operationSignal?.aborted) break;
      try {
        aiChat.reportProgress?.('正在读取 Listing 附件');
        send({type:'progress',stage:'reading',sku:item.label});
        const input = await readListingAttachment(aiChat,item);
        if (item.expectedSku && item.expectedSku !== input.sku) throw new Error('识别出的 SKU 与附件标注不一致');
        if (parentSku && (input.parent ? input.sku !== parentSku : input.sku === parentSku)) {
          throw new Error('附件的父子体角色与绑定的父体 SKU 冲突');
        }
        input.parentSku = input.parent ? '' : parentSku;
        if (res.destroyed) break;
        const result = await generate(input,(stage,sku,skill)=>send({type:'progress',stage,sku,skill}));
        send({type:'draft',result,sourceSku:item.sourceSku});
        records.push(result);
      } catch (error) {send({type:'item-error',sku:item.label,message:error.message});}
    }
    if (parentSku && records.length === batch.length && records.length > 1 && !records.some(record=>record.input.parent) && !res.destroyed && !aiChat.operationSignal?.aborted) {
      total++;
      try {
        const base = records[0].input;
        if (records.some(({input})=>input.market !== base.market || input.language !== base.language)) {
          throw new Error('子体站点或语言不一致，无法生成共用父体文案');
        }
        const facts = '用户确认这些子体属于同一父体。只提取各子体共有的商品事实，不沿用单个子体件数、独有配件或专有适配。\n' +
          records.map(({sku,draft})=>[sku,draft.variant,draft.main.text,...draft.bullets.map(item=>item.text)].join('\n')).join('\n\n');
        const parent = listingInput({mode:base.mode,sku:parentSku,parent:true,market:base.market,language:base.language,skill:base.skill,facts});
        const result = await generate(parent,(stage,sku,skill)=>send({type:'progress',stage,sku,skill}));
        records.push(result);
        send({type:'draft',result});
      } catch (error) {send({type:'item-error',sku:parentSku,message:error.message});}
    }
    if(records.length<total)aiChat.markFailed?.();
    send({type:'done',completed:records.length,total,parentSku});
    res.end();
  }

  async function handleListing(req, res, user, revise = false) {
    if (req.method !== 'POST') return sendJson(res, 405, {error: '请使用 POST'});
    if (listingInFlight.has(user.id) || listingInFlight.size >= 3) {
      return sendJson(res, 429, {error: '已有生成请求进行中，请稍后再试'});
    }
    listingInFlight.add(user.id);
    try {
      if (revise) {
        try { return sendJson(res, 200, {draft: await reviseListing(aiChat, await readBody(req, 256 * 1024))}); }
        catch (error) { return sendJson(res, 400, {error: error.message}); }
      }
      let input;
      try {
        const body = await readBody(req, 512 * 1024);
        if (body?.mode==='automotive_oe' && body.source==='automotive_variants') {
          const {skus,series}=body;
          const parentSku=typeof body.parentSku==='string'?body.parentSku.trim():'';
          if (!Array.isArray(skus)||skus.length<2||skus.length>8||
              skus.some(sku=>typeof sku!=='string'||!sku.trim()||sku.length>80)||
              typeof series!=='string'||series.length>120||
              !parentSku||parentSku.length>80||/[\r\n]/.test(parentSku)) {
            throw new Error('请选择 2–8 个子体 SKU 并填写有效父体 SKU');
          }
          const children=await Promise.all(skus.map(sku=>readAutomotiveSku({...body,sku,parentSku,parent:false})));
          const keys=[parentSku,...children.map(child=>child.sku)].map(sku=>sku.normalize('NFKC').toLowerCase());
          if(new Set(keys).size!==keys.length)throw new Error('父体和子体 SKU 必须各不相同');
          const stream=String(req.headers.accept).includes('application/x-ndjson');
          const send=value=>{
            if(stream&&!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(value)+'\n');
          };
          if(stream)res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8',
            'Cache-Control':'no-store','X-Accel-Buffering':'no'});
          send({type:'progress',completed:0,total:children.length+1});
          const heartbeat=stream?setInterval(()=>send({type:'heartbeat'}),15000):null;
          try {
            const records=[];
            for(const child of children) {
              if(res.destroyed)return;
              records.push(await generate(child));
              send({type:'progress',completed:records.length,total:children.length+1});
            }
            const facts='用户已确认这些 SKU 属于同一变体组。只写各子体共有事实。禁止将任何子体独有的件号、件数、配件或适配写进父体。\n'+
              records.map(({sku,draft})=>[sku,draft.main.text,...draft.bullets.map(item=>item.text)].join('\n')).join('\n\n');
            if(res.destroyed)return;
            const parent=await generate(listingInput({...children[0],sku:parentSku,parent:true,facts,backendOe:[]}));
            if(stream){
              send({type:'done',records:[parent,...records]});
              return res.end();
            }
            return sendJson(res,200,{records:[parent,...records]});
          } catch(error) {
            if(!stream)throw error;
            send({type:'error',message:error.message});
            return res.end();
          } finally {
            clearInterval(heartbeat);
          }
        }
        if (body?.attachment && String(req.headers.accept).includes('application/x-ndjson')) {
          return await streamAttachment(res,body.attachment);
        }
        if(body?.attachment){
          aiChat.reportProgress?.('正在读取 Listing 附件','attachment');
          input=await readListingAttachment(aiChat,body.attachment);
        }
        else if(body?.mode==='automotive_oe'&&body.source==='automotive_sku')input=await readAutomotiveSku(body);
        else input=listingInput(body);
      }
      catch (error) { return sendJson(res, 400, {error: error.message}); }
      try {
        return sendJson(res,200,await generate(input));
      } catch (error) {
        return sendJson(res, 502, {error: error.message});
      }
    } finally { listingInFlight.delete(user.id); }
  }

  async function handleListingLibrary(req, res, url) {
    if(req.method==='PATCH'){
      try{return sendJson(res,200,await listingLibrary.saveField(await readBody(req,32*1024)));}
      catch(error){return sendJson(res,400,{error:error.message});}
    }
    if (req.method === 'POST') {
      try {
        const payload = await readBody(req, 256 * 1024);
        return sendJson(res, 200, await listingLibrary.save(payload));
      } catch (error) {
        return sendJson(res, 400, {error: error.message});
      }
    }
    if (req.method !== 'GET') return sendJson(res, 405, {error: '不支持的方法'});
    const sku = url.searchParams.get('sku')?.trim();
    if (sku) {
      if (sku.length > 80) return sendJson(res, 400, {error: 'SKU 格式无效'});
      const record = await listingLibrary.get(sku);
      return record ? sendJson(res, 200, record) : sendJson(res, 404, {error: '未找到该 SKU'});
    }
    const offset = Number(url.searchParams.get('offset') || 0);
    if (!Number.isSafeInteger(offset) || offset < 0) return sendJson(res, 400, {error: '页码无效'});
    const query = (url.searchParams.get('q') || '').trim().slice(0, 160);
    return sendJson(res, 200, await listingLibrary.search(query, offset,
      automotiveCatalog?.getSkuSeries?.bind(automotiveCatalog)));
  }
  return {handleListing, handleListingLibrary};
}
