document.addEventListener('DOMContentLoaded', async () => {
  const $ = id => document.getElementById(id);
  const status = message => { $('ai-status').textContent = message; };
  const request = async (path, options) => {
    const r = await apiFetch(path, options);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'AI 配置操作失败');
    return data;
  };

  try {
    const session = await request('/api/auth/status');
    if (!session.user) return;
    const admin = session.user.role === 'admin';
    $('tab-ai').hidden = !admin;
  } catch { return; }

  async function refresh() {
    try {
      const info = await request('/api/ai');
      $('ai-endpoint').value = info.endpoint || '';
      $('ai-model').value = info.model || '';
      $('ai-key').value = '';
      $('ai-key').placeholder = info.configured ? '已配置：' + info.hint + '（留空保持不变）' : 'sk-...';
      const state = info.configured ? '已配置密钥 ' + info.hint + ' · ' + (info.model || '默认模型') : '尚未配置 AI 密钥';
      status(state);
    } catch (e) { status(e.message); }
  }

  $('tab-ai').addEventListener('click', refresh);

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
      status('已保存 AI 密钥 ' + info.hint);
      await refresh();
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
