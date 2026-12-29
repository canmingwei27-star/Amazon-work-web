(() => {
  const el = name => document.getElementById('general-image-' + name);
  const form = el('form');
  const planButton = form.querySelector('button');
  const generate = el('generate');
  const slot = el('slot');
  const status = el('status');
  let plan, type, reference, busy;
  const results = new Map();

  async function request(action, input) {
    const response = await apiFetch('/api/general/images/' + action, {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(input),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '图片请求失败');
    return data;
  }

  function lock(value) {
    busy = value;
    for (const control of [...form.elements, slot, el('prompt'), generate]) control.disabled = value;
  }

  function showResult() {
    const result = results.get(slot.value);
    el('result').hidden = !result;
    if (!result) return;
    el('preview').src = result.url;
    el('preview').alt = slot.value;
    el('download').href = result.url;
    el('download').download = slot.value + '.png';
    el('download').textContent = '下载 PNG（' + result.width + ' × ' + result.height + '）';
  }

  function showSlot() {
    const current = plan.slots.find(item => item.id === slot.value);
    el('notes').textContent = current.notes;
    el('prompt').value = current.prompt;
    showResult();
  }
  slot.addEventListener('change', showSlot);
  el('prompt').addEventListener('input', () => {
    plan.slots.find(item => item.id === slot.value).prompt = el('prompt').value;
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(form);
    const file = values.get('reference');
    lock(true);
    status.textContent = '正在策划图片…';
    try {
      let source;
      if (file.size) {
        if (file.size > 5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
          throw new Error('请选择 5 MB 以内的 PNG、JPEG 或 WebP 参考图');
        }
        source = 'data:' + file.type + ';base64,' + new Uint8Array(await file.arrayBuffer()).toBase64();
      }
      const nextType = values.get('type');
      const nextPlan = await request('plan', {
        type: nextType, details: values.get('details'), evidence: values.get('evidence'), reference: source,
      });
      for (const result of results.values()) URL.revokeObjectURL(result.url);
      results.clear();
      plan = nextPlan;
      reference = source;
      type = nextType;
      el('overview').textContent = plan.planMarkdown;
      slot.replaceChildren(...plan.slots.map(item => new Option(item.id, item.id)));
      showSlot();
      el('plan').hidden = false;
      status.textContent = '策划完成。请选择要生成的图位。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      lock(false);
    }
  });

  generate.addEventListener('click', async () => {
    if (busy || planButton.disabled) return;
    const prompt = el('prompt').value.trim();
    if (!prompt) { status.textContent = '请输入生成提示词。'; return; }
    const id = slot.value;
    lock(true);
    status.textContent = '正在生成 ' + id + '…';
    try {
      const [width, height] = type === 'listing' ? [2048, 2048] : type === 'regular' ? [970, 600] :
        id.endsWith('-D') ? [1464, 600] : [600, 450];
      const {image} = await request('generate', {
        type, slot: id, reference, prompt: prompt + '\nFinal composition: ' + width + ' × ' + height +
          ' pixels. Keep the entire product, text and important details inside safe margins.',
      });
      const source = new Image();
      source.src = image;
      await source.decode();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const scale = Math.min(width / source.naturalWidth, height / source.naturalHeight);
      const w = source.naturalWidth * scale, h = source.naturalHeight * scale;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('无法导出图片');
      const verified = await createImageBitmap(blob);
      const valid = verified.width === width && verified.height === height;
      verified.close();
      if (!valid) throw new Error('导出图片尺寸校验失败');
      const previous = results.get(id);
      if (previous) URL.revokeObjectURL(previous.url);
      results.set(id, {url: URL.createObjectURL(blob), width, height});
      showResult();
      status.textContent = id + ' 已生成。请预览核对产品外观和文案。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      lock(false);
    }
  });
})();
