// AI 对话测试：用已保存的密钥调用 OpenAI 兼容的 /chat/completions 接口。
// 仅服务端发起请求；密钥不出服务器，错误信息不包含密钥。
export class AiChat {
  constructor(settings, {fetchImpl = globalThis.fetch, timeoutMs = 45000} = {}) {
    this.settings = settings;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  buildUrl(endpoint) {
    const base = String(endpoint || '').trim().replace(/\/+$/, '');
    if (!base) throw new Error('请先配置 AI 接口地址');
    if (/\/chat\/completions$/.test(base)) return base;
    return base + '/chat/completions';
  }

  async send(message) {
    const text = String(message ?? '').trim();
    if (!text) throw new Error('请输入要发送的内容');
    if (text.length > 4000) throw new Error('单条消息最多 4000 字');
    return this.request([{role: 'user', content: text}]);
  }

  async complete(system, input, signal) {
    return this.request([{role: 'system', content: system}, {role: 'user', content: input}], 120000, signal);
  }

  async request(messages, timeoutMs = this.timeoutMs, signal) {
    const secret = await this.settings.secret();
    if (!secret || !secret.apiKey) throw new Error('尚未配置 AI 接口密钥，请先在 AI 接入中保存');
    const url = this.buildUrl(secret.endpoint);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await this.fetch(url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret.apiKey},
        body: JSON.stringify({model: secret.model || (String(secret.endpoint).includes('deepseek') ? 'deepseek-flash' : 'gpt-4o-mini'), messages}),
        signal: signal ? AbortSignal.any([signal,controller.signal]) : controller.signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error('AI 请求超时，请检查网络或接口地址');
      throw new Error('无法连接 AI 接口，请检查接口地址与网络');
    } finally {
      clearTimeout(timer);
    }
    let data;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok) {
      throw new Error('AI 接口返回错误 ' + response.status);
    }
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string') throw new Error('AI 接口返回格式不符合预期');
    return {reply, model: data?.model || secret.model || '', usage: data?.usage || null};
  }
}
