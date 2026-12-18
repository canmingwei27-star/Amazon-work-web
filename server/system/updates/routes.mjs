import {readBody, sendJson} from '../../core/http.mjs';
import {APP_VERSION, enrichUpdateStatus} from './releases.mjs';

export function updateRoutes(updates) {
  async function handleUpdates(req, res, user) {
    if (user.role !== 'admin') return sendJson(res, 403, {error: '仅管理员可管理系统更新'});
    try {
      if (req.method === 'GET') return sendJson(res, 200, {...enrichUpdateStatus(await updates.status()), websiteVersion: APP_VERSION});
      if (req.method !== 'POST') return sendJson(res, 405, {error: '不支持的方法'});
      const input = await readBody(req);
      return sendJson(res, 202, await updates.request(input, user));
    } catch (e) {
      return sendJson(res, 400, {error: e.message});
    }
  }
  return handleUpdates;
}
