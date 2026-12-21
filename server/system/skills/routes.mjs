import {readBody, sendJson} from '../../core/http.mjs';
import {skillPreferences} from './preferences.mjs';

export function skillsRoutes(skillCatalog,store) {
  const preferences=skillPreferences(store,skillCatalog);
  async function handleSkills(req, res, url, user) {
    try {
      if(url.pathname==='/api/skills/preference'){
        if(!user?.id)return sendJson(res,401,{error:'请先登录'});
        const scope=url.searchParams.get('scope');
        if(req.method==='GET')return sendJson(res,200,{skill:await preferences.get(user.id,scope)});
        if(req.method!=='POST')return sendJson(res,405,{error:'不支持的方法'});
        const {skill}=await readBody(req,4096);
        return sendJson(res,200,{skill:await preferences.save(user.id,scope,skill)});
      }
      if (req.method === 'GET') {
        const name = url.searchParams.get('name');
        if (!name) return sendJson(res, 200, {items:skillCatalog.list(await skillCatalog.records()), canManage:user.role === 'admin'});
        const item = await skillCatalog.get(name);
        return item ? sendJson(res, 200, item) : sendJson(res, 404, {error:'未找到技能'});
      }
      if (user.role !== 'admin') return sendJson(res, 403, {error:'仅管理员可管理技能'});
      const input = await readBody(req, 192 * 1024);
      if (req.method === 'DELETE') return sendJson(res, 200, {items:await skillCatalog.remove(input.name)});
      if (req.method === 'POST' && input.action === 'sync') return sendJson(res, 200, {items:await skillCatalog.sync(input.repository, input.branch)});
      if (req.method === 'POST' && input.action === 'import') return sendJson(res, 200, {items:await skillCatalog.import(input.content)});
      return sendJson(res, 405, {error:'不支持的技能操作'});
    } catch (error) {
      return sendJson(res, 400, {error:error.message});
    }
  }
  return handleSkills;
}
