import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';

function deepseek(endpoint) {
  try { return new URL(endpoint).origin === 'https://api.deepseek.com'; }
  catch { return false; }
}

function usageCost(model, usage) {
  const rates = model === 'deepseek-flash' ? [0.003,0.15,0.6] :
    model === 'deepseek-v4-pro' ? [0.022,0.66,1.98] : null;
  const tokens = [usage?.prompt_cache_hit_tokens,usage?.prompt_cache_miss_tokens,usage?.completion_tokens];
  if (!rates || tokens.some(n=>!Number.isSafeInteger(n)||n<0)) return null;
  return tokens.reduce((sum,n,i)=>sum+n*rates[i],0)/1e6;
}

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

  #tasks = new Map();
  #recent = [];
  #listeners = new Set();

  async withOperation(run, path = '', workbenchId = '', context = null) {
    const controller = new AbortController();
    const task = {id:randomUUID(),path,workbenchId,ownerId:context?.ownerId,
      startedAt:null,calls:0,priced:0,cost:0,model:'',running:0,failed:false};
    const signal = AbortSignal.any([this.#generation.signal,controller.signal]);
    const operation = {signal,controller,task};
    if(context){
      context.response.setHeader('X-AI-Task-Id',task.id);
      context.response.once('close',()=>{if(!context.response.writableFinished)controller.abort();});
      this.#start(operation);
    }
    try { return await this.#operation.run(operation,run); }
    catch(error){task.failed=true;throw error;}
    finally {
      if(task.startedAt!==null){
        this.#tasks.delete(task.id);
        task.failed ||= (context?.response.statusCode??200)>=400;
        this.#recent.unshift({...task,state:signal.aborted?'已停止':task.failed?'有请求失败':'已完成'});
        this.#recent.length=Math.min(this.#recent.length,100);
        this.#notify();
      }
    }
  }

  #start(operation) {
    operation.task.startedAt??=Date.now();
    this.#tasks.set(operation.task.id,operation);
    this.#notify();
  }

  #notify() {
    for(const listener of this.#listeners)listener();
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return ()=>this.#listeners.delete(listener);
  }

  get operationSignal() {
    return this.#operation.getStore()?.signal;
  }

  reportProgress(phase,source) {
    const operation=this.#operation.getStore();
    if(!operation||(operation.task.phase===phase&&!source))return;
    operation.task.phase=phase;
    if(source)operation.task.source=source;
    this.#notify();
  }

  markFailed() {
    const operation=this.#operation.getStore();
    if(operation)operation.task.failed=true;
  }

  runtime(user) {
    const admin=user.role==='admin';
    const visible=task=>admin||task.ownerId===user.id;
    const tasks=this.details(visible);
    return {active:tasks.filter(task=>['进行中','停止中'].includes(task.state)).length,canStop:admin,tasks};
  }

  status() {
    return {active:this.#active.size};
  }

  details(visible=()=>true) {
    const active=Array.from(this.#tasks.values(),({task,signal})=>({...task,state:signal.aborted?'停止中':'进行中'}));
    return [...active.filter(visible),...this.#recent.filter(visible).slice(0,20)]
      .map(({ownerId,...task})=>task);
  }

  stopTask(id,user) {
    const operation=this.#tasks.get(id);
    if(!operation || operation.signal.aborted)return {stopped:0};
    if(user&&user.role!=='admin'&&operation.task.ownerId!==user.id)return {stopped:0};
    operation.controller.abort(new Error(user?.role==='member'?'AI 任务已停止':'AI 任务已由管理员停止'));
    this.#notify();
    return {stopped:1};
  }

  async balance() {
    const secret=await this.settings.secret();
    if(!secret?.apiKey || !deepseek(secret.endpoint))return {supported:false};
    const response=await this.fetch('https://api.deepseek.com/user/balance',{
      headers:{Authorization:'Bearer '+secret.apiKey},signal:AbortSignal.timeout(8000),redirect:'error',
    });
    if(!response.ok)throw new Error('DeepSeek 余额查询失败（HTTP '+response.status+'）');
    const data=await response.json();
    if(!Array.isArray(data.balance_infos))throw new Error('余额响应无效');
    return {supported:true,balances:data.balance_infos.filter(item=>['USD','CNY'].includes(item?.currency))
      .map(item=>({currency:item.currency,total:String(item.total_balance)}))};
  }

  stopAll() {
    const stopped=this.#tasks.size||this.#active.size;
    const previous=this.#generation;
    this.#generation=new AbortController();
    previous.abort(new Error('AI 请求已由管理员停止'));
    this.#notify();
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

  async complete(system, input, signal, modelOverride) {
    return this.request([{role: 'system', content: system}, {role: 'user', content: input}], 120000, signal,modelOverride);
  }

  async request(messages, timeoutMs = this.timeoutMs, signal,modelOverride) {
    const operation=this.#operation.getStore();
    const globalStop=operation?.signal??this.#generation.signal;
    globalStop.throwIfAborted();
    signal?.throwIfAborted();
    const secret = await this.settings.secret();
    globalStop.throwIfAborted();
    signal?.throwIfAborted();
    if (!secret || !secret.apiKey) throw new Error('尚未配置 AI 接口密钥，请先在 AI 接入中保存');
    const url = this.buildUrl(secret.endpoint);
    const model = modelOverride || secret.model || (String(secret.endpoint).includes('deepseek') ? 'deepseek-flash' : 'gpt-4o-mini');
    const task=operation?.task;
    if(task){
      task.calls++;
      task.running++;
      task.model=model;
      this.#start(operation);
    }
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
          body: JSON.stringify({model, messages}),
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
      const cost = task && deepseek(secret.endpoint) ? usageCost(model,data?.usage) : null;
      if(cost!==null){task.priced++;task.cost+=cost;}
      const reply = data?.choices?.[0]?.message?.content;
      if (typeof reply !== 'string') throw new Error('AI 接口返回格式不符合预期');
      return {reply, model: data?.model || secret.model || '', usage: data?.usage || null};
    } catch(error) {
      if(task)task.failed=true;
      throw error;
    } finally {
      if(task){task.running--;this.#notify();}
      clearTimeout(timer);
      this.#active.delete(controller);
    }
  }
}
