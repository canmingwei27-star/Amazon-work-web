import {readBody,sendJson} from '../../core/http.mjs';
import {AutomotiveStore} from './store.mjs';

export function automotiveRoutes(store,ai,skills) {
  const catalog = new AutomotiveStore(store);
  return async function handleAutomotive(req,res,url) {
    const oe = url.pathname === '/api/automotive/oe';
    try {
      const imageRoute = /^\/api\/automotive\/(oe|sku)\/image$/.exec(url.pathname);
      if (imageRoute) {
        const kind = imageRoute[1];
        if (req.method !== 'GET') return sendJson(res,405,{error:'请使用 GET'});
        const image = await catalog.getImage(url.searchParams.get(kind),kind);
        const match = typeof image === 'string' && /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
        if (!match) return sendJson(res,404,{error:'该 '+kind.toUpperCase()+' 没有图片'});
        res.writeHead(200,{'Content-Type':match[1],'Cache-Control':'private, no-cache'});
        return res.end(Buffer.from(match[2],'base64'));
      }
      if (url.pathname === '/api/automotive/oe/fitment') {
        if (req.method !== 'POST') return sendJson(res,405,{error:'请使用 POST'});
        const {oe,sku,fitment,skill,instructions=''} = await readBody(req,64*1024);
        if (typeof fitment !== 'string' || fitment.length > 12000 || !fitment.trim()) throw new Error('请填写文字适配资料');
        if(typeof instructions!=='string'||instructions.length>4000)throw new Error('整理指令最多 4000 字符');
        const selected = instructions.trim() ? {name:null,content:instructions.trim()} : await skills.get(skill || 'vehicle-fitment-matching');
        if (!selected) throw new Error('请先在 skll 库导入车型配对 skill，或选择已有技能');
        const context=sku?{sku:String(sku).slice(0,80)}:{oe:String(oe ?? '').slice(0,60)};
        const source = JSON.stringify({...context,fitment,skill:selected.content});
        const {reply} = await ai.complete('按输入中的 skill 字段所给规则整理车型适配资料。fitment 字段是待整理的原始资料。仅输出整理结果。',source);
        if (!reply.trim() || reply.length > 12000) throw new Error('整理结果为空或超过资料框上限');
        return sendJson(res,200,{fitment:reply.trim(),skill:selected.name});
      }
      if (req.method === 'GET' && oe) {
        if(url.searchParams.has('oe'))return sendJson(res,200,{item:await catalog.findOE(url.searchParams.get('oe'))});
        const page = Math.max(1,Number.parseInt(url.searchParams.get('page'),10)||1);
        return sendJson(res,200,await catalog.searchOE(url.searchParams.get('q'),page));
      }
      if (req.method === 'DELETE' && oe) {
        await catalog.mutate(()=>catalog.deleteOE(url.searchParams.get('oe')));
        return sendJson(res,200,{ok:true});
      }
      if (req.method === 'GET') {
        if(!url.searchParams.has('sku')){
          const page=Math.max(1,Number.parseInt(url.searchParams.get('page'),10)||1);
          return sendJson(res,200,await catalog.searchSkus(url.searchParams.get('q'),page));
        }
        const record = await catalog.getSku(url.searchParams.get('sku'));
        return record ? sendJson(res,200,record) : sendJson(res,404,{error:'未找到该 SKU'});
      }
      if (req.method !== 'POST') return sendJson(res,405,{error:'不支持的方法'});
      const input = await readBody(req,3*1024*1024);
      const result = await catalog.mutate(()=>oe ? catalog.saveOE(input) : catalog.saveSku(input));
      return sendJson(res,200,result);
    } catch (error) {
      return sendJson(res,400,{error:error.message});
    }
  };
}
