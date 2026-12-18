import {readBody, sendJson} from '../../core/http.mjs';

export function skillsRoutes(skillCatalog) {
  async function handleSkills(req, res, url, user) {
    try {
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
