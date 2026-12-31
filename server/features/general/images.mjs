import {readBody, sendJson} from '../../core/http.mjs';

const layouts = {
  listing: ['MAIN', ...Array.from({length: 6}, (_, i) => 'PT0' + (i + 1))],
  regular: Array.from({length: 5}, (_, i) => 'A+L0' + (i + 1)),
  premium: Array.from({length: 6}, (_, i) => ['A+P0' + (i + 1) + '-D', 'A+P0' + (i + 1) + '-M']).flat(),
};

export function imageRoutes(aiChat, settings, catalog, fetcher = globalThis.fetch) {
  return async (req, res, action) => {
    if (req.method !== 'POST') return sendJson(res, 405, {error: '仅支持 POST'});
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const {type, details, evidence, reference, slot, prompt} = await readBody(req, 8 * 1024 * 1024);
      if (!Object.hasOwn(layouts, type)) throw new Error('请选择图片类型');
      const image = typeof reference === 'string' && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(reference);
      if (reference && (!image || Buffer.byteLength(image[2], 'base64') > 5 * 1024 * 1024)) throw new Error('参考图须为 5 MB 以内的 PNG、JPEG 或 WebP');
      if (action === 'plan') {
        aiChat.reportProgress?.('正在策划图位');
        if (typeof details !== 'string' || !details.trim() || details.length > 10000 || (evidence && (typeof evidence !== 'string' || evidence.length > 10000))) {
          throw new Error('请填写产品资料，产品资料和竞品资料各限 10000 字');
        }
        const skill = await catalog.get('amazon-image-generation');
        const ids = layouts[type];
        const instructions = `你负责 Amazon 商品图片策划。只使用用户提供的产品事实。
Listing MAIN 使用纯白背景，只展示实际销售的商品及其随附物，不添加文案或水印。
副图可展示使用、细节、尺寸、包装和卖点。普通 A+ 为 970×600，高级 A+ 的 -D 为 1464×600、-M 为 600×450，分别构图。
竞品资料只用于发现购买顾虑和卖点缺口，不复制品牌、产品设计、构图、文字或声明。不要编造尺寸、材料、认证、评价、保修或价格。
有参考图时锁定轮廓、结构、颜色、材质、标识和实际配件，锁定要求重复写进每张生成提示词。
图内文案使用简洁美式英语，保留产品本身可见文字。
${skill?.content || ''}
仅输出 JSON，不用 Markdown 代码块。格式为 {"planMarkdown":"中文总体策划","slots":[{"id":"图位","notes":"中文构图、卖点、文案及风险说明","prompt":"完整英文图片生成提示词，含风格与反向要求"}]}。图位必须严格按顺序为 ${ids.join(', ')}。`;
        const input = JSON.stringify({details, evidence});
        const {reply} = await aiChat.complete(instructions, image ? [
          {type: 'text', text: input}, {type: 'image_url', image_url: {url: reference}},
        ] : input, controller.signal);
        let plan;
        try { plan = JSON.parse(reply.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')); }
        catch { throw new Error('AI 策划返回格式无效，请重试'); }
        if (typeof plan?.planMarkdown !== 'string' || !Array.isArray(plan.slots) || plan.slots.length !== ids.length ||
          !ids.every((id, i) => plan.slots[i]?.id === id && typeof plan.slots[i].notes === 'string' &&
            typeof plan.slots[i].prompt === 'string' && plan.slots[i].prompt.trim() && plan.slots[i].prompt.length <= 10000)) {
          throw new Error('AI 策划缺少图位或提示词，请重试');
        }
        return sendJson(res, 200, plan);
      }

      if (!layouts[type].includes(slot) || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 10000) {
        throw new Error('请选择有效图位并填写生成提示词');
      }
      const secret = await settings.secret();
      const endpoint = process.env.IMAGE_API_ENDPOINT || secret?.endpoint;
      const key = process.env.IMAGE_API_ENDPOINT ? process.env.IMAGE_API_KEY : secret?.apiKey;
      if (!endpoint || !key) throw new Error('请先在 AI 接入中配置支持图片生成的接口，或设置独立图片 API');
      const size = type === 'listing' ? '1024x1024' : '1536x1024';
      const model = process.env.IMAGE_API_MODEL || 'gpt-image-1';
      const fields = {model, size, prompt};
      let body = JSON.stringify(fields);
      const headers = {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json'};
      if (image) {
        body = new FormData();
        for (const [name, value] of Object.entries(fields)) body.set(name, value);
        body.set('image', new Blob([Buffer.from(image[2], 'base64')], {type: 'image/' + image[1]}), 'reference.' + image[1]);
        delete headers['Content-Type'];
      }
      const url = endpoint.replace(/\/+$/, '').replace(/\/(chat\/completions|images\/(generations|edits))$/, '');
      aiChat.reportProgress?.('正在生成图片');
      const response = await fetcher(url + '/images/' + (image ? 'edits' : 'generations'), {
        method: 'POST', headers, body, redirect: 'error',
        signal: AbortSignal.any([controller.signal, aiChat.operationSignal, AbortSignal.timeout(180000)].filter(Boolean)),
      }).catch(() => {
        aiChat.operationSignal?.throwIfAborted();
        throw new Error('无法连接图片接口或生成超时，请检查图片 API 配置');
      });
      if (!response.ok) throw new Error('图片接口返回错误 ' + response.status);
      const data = await response.json().catch(() => null);
      aiChat.operationSignal?.throwIfAborted();
      const encoded = data?.data?.[0]?.b64_json;
      if (typeof encoded !== 'string' || encoded.length > 24_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
        throw new Error('图片接口未返回有效的 PNG 数据');
      }
      return sendJson(res, 200, {image: 'data:image/png;base64,' + encoded});
    } catch (error) {
      if (!res.destroyed) return sendJson(res, 400, {error: error instanceof SyntaxError ? '请求格式无效' : error.message});
    }
  };
}
