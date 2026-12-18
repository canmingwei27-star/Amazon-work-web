document.addEventListener('DOMContentLoaded', async () => {
  const $ = id => document.getElementById(id);
  const status = message => { $('ai-status').textContent = message; };
  const PROVIDERS = {
    deepseek: {endpoint: 'https://api.deepseek.com', models: ['deepseek-flash', 'deepseek-v4-pro'], model: 'deepseek-flash'},
    openai: {endpoint: 'https://api.openai.com/v1', models: ['gpt-4o-mini', 'gpt-4o'], model: 'gpt-4o-mini'},
  };
  const detectProvider = endpoint => {
    const e = String(endpoint || '');
    if (e.includes('deepseek')) return 'deepseek';
    if (e.includes('openai')) return 'openai';
    return e ? 'custom' : 'deepseek';
  };
  const applyProvider = (key, force = false) => {
    const preset = PROVIDERS[key];
    const datalist = $('ai-model-options');
    if (datalist) {
      datalist.replaceChildren();
      for (const m of (preset?.models || [])) {
        const opt = document.createElement('option');
        opt.value = m;
        opt.label = key === 'deepseek' ? (m.includes('pro') ? 'DeepSeek V4 Pro（更强）' : 'DeepSeek V4.1 Flash（快速）') : m;
        datalist.append(opt);
      }
    }
    if (!preset) return;
    if (force || !$('ai-endpoint').value.trim()) $('ai-endpoint').value = preset.endpoint;
    if (force || !$('ai-model').value.trim()) $('ai-model').value = preset.model;
  };
  $('ai-provider').addEventListener('change', event => applyProvider(event.target.value, true));
  const request = async (path, options) => {
    const r = await apiFetch(path, options);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'AI 配置操作失败');
    return data;
  };


  async function refresh() {
    try {
      const info = await request('/api/ai');
      $('ai-endpoint').value = info.endpoint || '';
      $('ai-model').value = info.model || '';
      const provider = detectProvider(info.endpoint);
      $('ai-provider').value = provider;
      applyProvider(provider, false);
      if (!info.endpoint) applyProvider('deepseek');
      if (provider === 'deepseek' && ['deepseek-chat', 'deepseek-v3.2-flash', 'deepseek-v3.2-pro', 'deepseek-v4-flash'].includes(info.model)) { $('ai-model').value = info.model === 'deepseek-v3.2-pro' ? 'deepseek-v4-pro' : 'deepseek-flash'; }
      $('ai-key').value = '';
      $('ai-key').placeholder = info.configured ? '已配置：' + info.hint + '（留空保持不变）' : (provider === 'deepseek' ? 'sk-...（DeepSeek 密钥）' : 'sk-...');
      const state = info.configured ? '已配置密钥 ' + info.hint + ' · ' + (info.model || '默认模型') : '尚未配置 AI 密钥';
      status(state);
    } catch (e) { status(e.message); }
  }

  const accountsTab = document.getElementById('tab-accounts');
  if (accountsTab) accountsTab.addEventListener('click', refresh);
  if (location.hash === '#accounts') refresh();

  $('ai-form').onsubmit = async event => {
    event.preventDefault();
    $('ai-save').disabled = true;
    try {
      const apiKeyInput = $('ai-key').value.trim();
      const info = await request('/api/ai', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({endpoint: $('ai-endpoint').value, model: $('ai-model').value, apiKey: apiKeyInput}),
      });
      await refresh();
      status('已保存 AI 密钥 ' + info.hint);
    } catch (e) { status(e.message); }
    finally { $('ai-save').disabled = false; }
  };

  $('ai-clear').onclick = async () => {
    if (!confirm('清除已保存的 AI 密钥？')) return;
    try { await request('/api/ai', {method: 'DELETE'}); status('已清除 AI 密钥'); await refresh(); }
    catch (e) { status(e.message); }
  };

  $('ai-chat-form').onsubmit = async event => {
    event.preventDefault();
    const input = $('ai-chat-input');
    const replyBox = $('ai-chat-reply');
    const message = input.value.trim();
    $('ai-chat-send').disabled = true;
    status('');
    $('ai-chat-status').textContent = 'AI 正在回复…';
    replyBox.hidden = true;
    try {
      const r = await apiFetch('/api/ai/chat', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({message})});
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || '对话测试失败');
      replyBox.textContent = data.reply;
      replyBox.hidden = false;
      $('ai-chat-status').textContent = '回复成功' + (data.model ? ' · ' + data.model : '');
    } catch (e) { $('ai-chat-status').textContent = e.message; }
    finally { $('ai-chat-send').disabled = false; }
  };
});
