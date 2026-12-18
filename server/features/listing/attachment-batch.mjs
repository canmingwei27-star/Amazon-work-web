const skuLine = /^\s*(?:商品\s*)?(?:MSKU|SKU)\s*[:：]\s*([^\s|]+)/gim;

export function attachmentBatches(attachment) {
  if (!Array.isArray(attachment.files)) return [attachment];
  if (!attachment.files.length || attachment.files.length > 8) throw new Error('每次可发送 1–8 个附件');
  const groups = new Map(), shared = [];
  for (const file of attachment.files) {
    if (typeof file?.facts !== 'string' || !file.facts.trim() || file.facts.length > 14000) throw new Error('每份附件正文须为 1–14,000 字符');
    const skus = [...new Set([...file.facts.matchAll(skuLine)].map(match=>match[1]))];
    if (skus.length > 1) throw new Error('单份附件有多个独立 SKU，请按 SKU 拆成多个附件');
    if (!skus.length) {shared.push(file);continue;}
    if (!groups.has(skus[0])) groups.set(skus[0],[]);
    groups.get(skus[0]).push(file);
  }
  const groupsToRun = groups.size ? [...groups] : [[null,[]]];
  const corrections = new Map();
  if (Array.isArray(attachment.corrections)) {
    if (attachment.corrections.length > 8) throw new Error('更正资料超过本批 SKU 数量');
    for (const item of attachment.corrections) {
      const text = typeof item?.text === 'string' ? item.text.trim() : '';
      if (text.length > 4000) throw new Error('每个 SKU 的更正资料最多 4,000 字符');
      if (groups.size > 1 && !groups.has(item.sku)) throw new Error('请先选择要更正的原始 SKU');
      corrections.set(item.sku,text);
    }
  }
  return groupsToRun.map(([expectedSku, files])=>{
    const sources = [...files,...shared];
    const facts = sources.map(file=>file.facts.trim()).join('\n\n');
    const correction = groups.size <= 1 ? corrections.values().next().value : corrections.get(expectedSku);
    const backendOe = [...new Set(sources.flatMap(file=>Array.isArray(file.backendOe)?file.backendOe:[]))];
    const revisedOe = [...(correction || '').matchAll(/^后台专用\s*OE\s*[:：]\s*([^\r\n]+)/gim)].at(-1)?.[1];
    return {facts:correction ? facts+'\n\n最新用户更正（优先于附件）：\n'+correction : facts,
      backendOe:revisedOe ? revisedOe.split(/[\s,，、]+/).filter(Boolean) : backendOe,
      skill:attachment.skill, expectedSku:correction ? null : expectedSku, sourceSku:expectedSku,
      label:expectedSku || '附件资料'};
  });
}
