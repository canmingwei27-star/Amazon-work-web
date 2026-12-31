import {readBody, sendJson} from '../../core/http.mjs';

export function aiRoutes(aiSettings, aiChat) {
  async function handleAi(req, res, user) {
    try {
      if (req.method === 'GET') return sendJson(res, 200, await aiSettings.publicInfo());
      if (req.method === 'POST') {
        const input = await readBody(req);
        return sendJson(res, 200, await aiSettings.save(input));
      }
      if (req.method === 'DELETE') return sendJson(res, 200, await aiSettings.clear());
      return sendJson(res, 405, {error: '不支持的方法'});
    } catch (e) {
      return sendJson(res, 400, {error: e.message});
    }
  }

  async function handleAiChat(req, res) {
    if (req.method !== 'POST') return sendJson(res, 405, {error: '不支持的方法'});
    try {
      const input = await readBody(req);
      const result = await aiChat.send(input?.message);
      return sendJson(res, 200, result);
    } catch (e) {
      return sendJson(res, 502, {error: e.message});
    }
  }
  async function handleWorkbenchChat(req,res,user) {
    if(req.method!=='POST')return sendJson(res,405,{error:'请使用 POST'});
    const pages=['listing','listing/manual','listing/attachment','listing/library','general','general/keywords',
      'general/roots','general/images','automotive','automotive/sku-entry','automotive/batch-images','theme','skll'];
    if(user.role==='admin')pages.push('accounts','updates');
    try{
      const {message}=await readBody(req,24000);
      if(typeof message!=='string'||!message.trim()||message.length>4000)throw Error('请输入 1–4,000 字的任务说明');
      const {reply}=await aiChat.complete(
        '你是运营工作台任务助手。返回 JSON {"reply":"","page":"","query":"","sku":"","instructions":"","action":""}。可用页面：'+pages.join(', ')+
        '。action 只可为 open、search_listing、generate_listing 或空。search_listing 用 query 查询 Listing 库。generate_listing 仅适用于用户明确给出准确汽配 SKU 的单 SKU 生成，可把明确的写作要求放入 instructions。需要附件、其他设置或修改已保存内容时打开对应页面，回复中说明需要用户补充什么。不要编造 SKU、参数或声称已执行。',
        message.trim());
      const result=JSON.parse(reply.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,''));
      const str=(key,max)=>typeof result?.[key]==='string'?result[key].trim().slice(0,max):'';
      const action=str('action',40);
      const sku=str('sku',80);
      const query=str('query',160);
      const page=str('page',40);
      const task=action==='generate_listing'&&sku?{action,page:'listing/manual',sku,instructions:str('instructions',4000)}
        :action==='search_listing'&&query?{action,page:'listing/library',query}
        :pages.includes(page)?{action:'open',page}:null;
      return sendJson(res,200,{reply:str('reply',4000),task});
    }catch(error){return sendJson(res,400,{error:error instanceof SyntaxError?'AI 未返回有效任务，请重试':error.message});}
  }
  return {handleAi, handleAiChat, handleWorkbenchChat};
}
