import {readBody, sendJson} from '../../core/http.mjs';
import {generateListing, listingInput, readListingAttachment, reviseListing} from './generate.mjs';

export function listingRoutes(aiChat, skillCatalog, listingLibrary) {
  const listingInFlight = new Set();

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
        const body = await readBody(req, 128 * 1024);
        input = body?.attachment ? await readListingAttachment(aiChat, body.attachment) : listingInput(body);
      }
      catch (error) { return sendJson(res, 400, {error: error.message}); }
      try {
        const activeSkill = input.skill ? await skillCatalog.get(input.skill) : await skillCatalog.get('amazon-listing-workflow');
        if (input.skill && !activeSkill) return sendJson(res, 400, {error:'所选 skill 已不在技能库，请重新选择'});
        const draft = await generateListing(aiChat, input, activeSkill);
        return sendJson(res, 200, {sku:input.sku, input:{...input, variant:draft.variant,
          skill:activeSkill?.name || '', skillRevision:activeSkill?.revision || ''}, draft});
      } catch (error) {
        return sendJson(res, 502, {error: error.message});
      }
    } finally { listingInFlight.delete(user.id); }
  }

  async function handleListingLibrary(req, res, url) {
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
    return sendJson(res, 200, await listingLibrary.search(query, offset));
  }
  return {handleListing, handleListingLibrary};
}
