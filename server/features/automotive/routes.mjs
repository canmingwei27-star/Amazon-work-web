import {readBody,sendJson} from '../../core/http.mjs';
import {AutomotiveStore} from './store.mjs';

export function automotiveRoutes(store) {
  const catalog = new AutomotiveStore(store);
  return async function handleAutomotive(req,res,url) {
    const oe = url.pathname === '/api/automotive/oe';
    try {
      if (req.method === 'GET' && oe) return sendJson(res,200,await catalog.searchOE(url.searchParams.get('q')));
      if (req.method === 'GET') {
        const record = await catalog.getSku(url.searchParams.get('sku'));
        return record ? sendJson(res,200,record) : sendJson(res,404,{error:'未找到该 SKU'});
      }
      if (req.method !== 'POST') return sendJson(res,405,{error:'不支持的方法'});
      const input = await readBody(req,64*1024);
      const result = oe ? await catalog.saveOE(input) : await catalog.saveSku(input);
      return sendJson(res,200,result);
    } catch (error) {
      return sendJson(res,400,{error:error.message});
    }
  };
}
