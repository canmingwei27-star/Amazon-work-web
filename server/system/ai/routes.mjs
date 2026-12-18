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
  return {handleAi, handleAiChat};
}
