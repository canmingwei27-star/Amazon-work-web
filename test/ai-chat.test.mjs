import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {AiSettings} from '../server/system/ai/settings.mjs';
import {AiChat} from '../server/system/ai/chat.mjs';

test('单任务停止不影响其他任务，费用与余额分别取自服务商数据', async () => {
  const chat=new AiChat({secret:async()=>({apiKey:'fixture',endpoint:'https://api.deepseek.com',model:'deepseek-flash'})},{
    fetchImpl:async(url,{signal,body})=>{
      if(url.endsWith('/user/balance'))return Response.json({balance_infos:[{currency:'CNY',total_balance:'12.50'}]});
      if(body.includes('停掉'))return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
      return Response.json({choices:[{message:{content:'ok'}}],usage:{prompt_cache_hit_tokens:0,prompt_cache_miss_tokens:1000,completion_tokens:1000}});
    },
  });
  const stopped=assert.rejects(chat.withOperation(()=>chat.send('停掉'),'/api/ai/chat'),/管理员停止/);
  await new Promise(resolve=>setImmediate(resolve));
  const [active]=chat.details();
  assert.equal(active.running,1);
  assert.equal(chat.stopTask(active.id).stopped,1);
  assert.equal((await chat.withOperation(()=>chat.send('继续'))).reply,'ok');
  await stopped;
  assert.equal(chat.details().find(task=>task.priced).cost,0.00075);
  assert.deepEqual((await chat.balance()).balances,[{currency:'CNY',total:'12.50'}]);
});

async function withAi(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'ai-chat-'));
  try { await fn(new AiSettings(dir)); } finally { await rm(dir, {recursive: true, force: true}); }
}

test('对话测试：用已保存密钥调用 /chat/completions 并返回回复', () => withAi(async settings => {
  let called = null;
  const chat = new AiChat(settings, {fetchImpl: async (url, init) => {
    called = {url, init, body: JSON.parse(init.body)};
    return {ok: true, status: 200, json: async () => ({model: 'gpt-4o-mini', choices: [{message: {content: '你好，我是测试回复'}}], usage: {total_tokens: 12}})};
  }});
  await settings.save({endpoint: 'https://api.openai.com/v1/', model: 'gpt-4o-mini', apiKey: 'sk-abcdef123456'});
  const result = await chat.send('你好');
  assert.equal(result.reply, '你好，我是测试回复');
  assert.equal(result.model, 'gpt-4o-mini');
  assert.equal(called.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(called.init.headers.Authorization, 'Bearer sk-abcdef123456');
  assert.equal(called.body.model, 'gpt-4o-mini');
  assert.deepEqual(called.body.messages, [{role: 'user', content: '你好'}]);
}));

test('对话测试：未配置密钥、空消息、接口报错都有明确错误', () => withAi(async settings => {
  const chat = new AiChat(settings, {fetchImpl: async () => ({ok: false, status: 401, json: async () => ({error: {message: 'Incorrect API key'}})})});
  await assert.rejects(chat.send('hi'), /尚未配置 AI 接口密钥/);
  await settings.save({endpoint: 'https://api.example.com/v1', model: '', apiKey: 'sk-x'});
  await assert.rejects(chat.send('   '), /请输入要发送的内容/);
  await assert.rejects(chat.send('hi'), /AI 接口返回错误 401/);
}));

test('对话测试：endpoint 已带 /chat/completions 时不重复拼接', () => withAi(async settings => {
  let url = '';
  const chat = new AiChat(settings, {fetchImpl: async u => { url = u; return {ok: true, status: 200, json: async () => ({choices: [{message: {content: 'ok'}}]})}; }});
  await settings.save({endpoint: 'https://x.example/v1/chat/completions', model: '', apiKey: 'sk-y'});
  await chat.send('hi');
  assert.equal(url, 'https://x.example/v1/chat/completions');
}));

test('DeepSeek：地址 https://api.deepseek.com 与默认模型 deepseek-flash', () => withAi(async settings => {
  let called = null;
  const chat = new AiChat(settings, {fetchImpl: async (url, init) => {
    called = {url, init, body: JSON.parse(init.body)};
    return {ok: true, status: 200, json: async () => ({model: 'deepseek-flash', choices: [{message: {content: 'DeepSeek 回复'}}]})};
  }});
  await settings.save({endpoint: 'https://api.deepseek.com', model: '', apiKey: 'sk-deepseek-test'});
  const result = await chat.send('你好');
  assert.equal(result.reply, 'DeepSeek 回复');
  assert.equal(called.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(called.body.model, 'deepseek-flash');
  assert.equal(called.init.headers.Authorization, 'Bearer sk-deepseek-test');
}));

test('全局停止取消活动请求，旧任务不能继续发起新请求',async()=>{
  let upstreamCalls=0;
  let onStart;
  const started=new Promise(resolve=>{onStart=resolve;});
  const chat=new AiChat({secret:async()=>({apiKey:'fixture',endpoint:'https://example.test'})},{
    fetchImpl:async(_url,{signal})=>{
      upstreamCalls++;
      if(upstreamCalls>1)return Response.json({choices:[{message:{content:'新任务'}}]});
      onStart();
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
    },
  });
  const run=chat.withOperation(async()=>{
    await assert.rejects(chat.send('进行中'),/管理员停止/);
    await assert.rejects(chat.send('旧任务下一批'),/管理员停止/);
  });
  await started;
  assert.equal(chat.status().active,1);
  assert.equal(chat.stopAll().stopped,1);
  await run;
  assert.equal(chat.status().active,0);
  assert.equal(upstreamCalls,1);
  assert.equal((await chat.withOperation(()=>chat.send('新任务'))).reply,'新任务');
});
