import {AsyncLocalStorage} from 'node:async_hooks';

// AI 对话测试：用已保存的密钥调用 OpenAI 兼容的 /chat/completions 接口。
// 仅服务端发起请求；密钥不出服务器，错误信息不包含密钥。
export class AiChat {
  constructor(settings, {fetchImpl = globalThis.fetch, timeoutMs = 45000} = {}) {
    this.settings = settings;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  #operation = new AsyncLocalStorage();
  #generation = new AbortController();
  #active = new Set();

  withOperation(run) {
    return this.#operation.run(this.#generation.signal,run);
  }

  status() {
    return {active:this.#active.size};
  }

  stopAll() {
    const stopped=this.#active.size;
    const previous=this.#generation;
    this.#generation=new AbortController();
    previous.abort(new Error('AI 请求已由管理员停止'));
    return {stopped};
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
    const globalStop=this.#operation.getStore()??this.#generation.signal;
    globalStop.throwIfAborted();
    signal?.throwIfAborted();
    const secret = await this.settings.secret();
    globalStop.throwIfAborted();
    signal?.throwIfAborted();
    if (!secret || !secret.apiKey) throw new Error('尚未配置 AI 接口密钥，请先在 AI 接入中保存');
    const url = this.buildUrl(secret.endpoint);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const signals=[globalStop,controller.signal];
    if(signal)signals.push(signal);
    this.#active.add(controller);
    try {
      let response;
      try {
        response = await this.fetch(url, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret.apiKey},
          body: JSON.stringify({model: secret.model || (String(secret.endpoint).includes('deepseek') ? 'deepseek-flash' : 'gpt-4o-mini'), messages}),
          signal: AbortSignal.any(signals),
        });
      } catch {
        globalStop.throwIfAborted();
        signal?.throwIfAborted();
        if(controller.signal.aborted)throw new Error('AI 请求超时，请检查网络或接口地址');
        throw new Error('无法连接 AI 接口，请检查接口地址与网络');
      }
      let data;
      try { data = await response.json(); } catch { data = null; }
      globalStop.throwIfAborted();
      signal?.throwIfAborted();
      if(controller.signal.aborted)throw new Error('AI 请求超时，请检查网络或接口地址');
      if (!response.ok) throw new Error('AI 接口返回错误 ' + response.status);
      const reply = data?.choices?.[0]?.message?.content;
      if (typeof reply !== 'string') throw new Error('AI 接口返回格式不符合预期');
      return {reply, model: data?.model || secret.model || '', usage: data?.usage || null};
    } finally {
      clearTimeout(timer);
      this.#active.delete(controller);
    }
  }
}
