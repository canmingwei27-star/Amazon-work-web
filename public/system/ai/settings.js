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


  let polling=false, stopping=false;
  const runtimeEvents=new EventSource('/api/ai/runtime/events');
  const publishRuntime=detail=>window.dispatchEvent(new CustomEvent('workbench-ai-runtime',{detail}));
  runtimeEvents.onmessage=event=>publishRuntime(JSON.parse(event.data));
  window.addEventListener('pagehide',event=>{if(!event.persisted)runtimeEvents.close();});
  const taskRows=document.createElement('ul');
  taskRows.className='ai-runtime-tasks';
  const balanceButton=document.createElement('button');
  balanceButton.type='button';
  balanceButton.textContent='刷新余额';
  balanceButton.hidden=true;
  const balanceStatus=document.createElement('p');
  balanceStatus.setAttribute('role','status');
  $('ai-runtime-action').after(balanceButton,balanceStatus,taskRows);
  const taskNames={
    '/api/ai/chat':'对话测试','/api/listing/generate':'Listing 生成','/api/listing/revise':'Listing 修改',
    '/api/general/keywords/classify':'关键词分类','/api/general/keywords/roots':'词根分析',
  };
  let taskVersion='';
  let balanceLabel='余额读取中', lastBalanceCheck=0, lastCompletedTask='';
  let indicatorParts=[];
  function updateIndicator(){
    $('ai-runtime-indicator').textContent=[...indicatorParts,balanceLabel].join('  ·  ');
  }
  function renderTasks(tasks){
    const version=JSON.stringify(tasks);
    if(version===taskVersion)return;
    taskVersion=version;
    taskRows.replaceChildren(...tasks.map(task=>{
      const row=document.createElement('li');
      const summary=document.createElement('div');
      const amount=task.priced
        ? '已估算 '+task.priced+'/'+task.calls+' 次 · US$'+task.cost.toFixed(8)+'–'+(task.cost*2).toFixed(8)
        : task.running?'等待用量回传':'暂无可计费用量';
      summary.textContent=[taskNames[task.path]||task.path,task.state,new Date(task.startedAt).toLocaleTimeString(),task.model,amount].filter(Boolean).join(' · ');
      row.append(summary);
      if(task.state==='进行中'){
        const stop=document.createElement('button');
        stop.type='button';
        stop.textContent='停止此任务';
        stop.onclick=async()=>{
          stop.disabled=true;
          try {
            const {stopped}=await request('/api/ai/runtime',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:task.id})});
            $('ai-runtime-action').textContent=stopped?'已发送单任务停止指令。':'该任务已结束。';
          } catch(error){$('ai-runtime-action').textContent=error.message;stop.disabled=false;}
          finally{refreshRuntime();}
        };
        row.append(stop);
      }
      return row;
    }));
  }
  async function refreshBalance(){
    if(balanceButton.disabled)return;
    lastBalanceCheck=Date.now();
    balanceButton.disabled=true;
    try {
      const result=await request('/api/ai/balance',{cache:'no-store'});
      balanceLabel=result.supported
        ? result.balances.map(item=>'可用余额 '+item.currency+' '+item.total).join(' · ')||'服务商未返回余额'
        : '当前接口不支持查询余额';
    }catch{balanceLabel='余额暂不可用';}
    finally{
      balanceButton.disabled=false;
      balanceStatus.textContent=balanceLabel;
      updateIndicator();
    }
  }
  balanceButton.onclick=refreshBalance;
  async function refreshRuntime(){
    if(polling||document.hidden)return;
    polling=true;
    try{
      const {active,canStop,tasks=[]}=await request('/api/ai/runtime',{cache:'no-store'});
      if(runtimeEvents.readyState!==EventSource.OPEN)publishRuntime({active,canStop,tasks});
      balanceButton.hidden=!canStop;
      if(!canStop)balanceStatus.textContent='';
      renderTasks(tasks);
      const label=active?'AI 运行中 · '+active+' 个请求':'AI 空闲';
      $('ai-runtime-status').textContent=label;
      const running=tasks.filter(task=>task.state==='进行中'||task.state==='停止中');
      const recent=tasks.find(task=>!running.includes(task));
      const shown=running[0]||recent;
      indicatorParts=[label];
      if(canStop&&shown){
        const prefix=running.length?'当前任务':'最近任务';
        const name=taskNames[shown.path]||shown.model||'AI';
        const cost=shown.priced
          ? '预估 US$'+shown.cost.toFixed(8)+'–'+(shown.cost*2).toFixed(8)
          : shown.running?'等待用量':'暂无用量';
        indicatorParts.push(prefix+' '+name+' '+cost);
      }
      if(canStop){
        const completedTask=recent?.id||'';
        if(Date.now()-lastBalanceCheck>=30000 ||
          (completedTask!==lastCompletedTask&&Date.now()-lastBalanceCheck>=5000)){
          lastCompletedTask=completedTask;
          refreshBalance();
        }
        updateIndicator();
      }else $('ai-runtime-indicator').textContent=label;
      $('ai-runtime-indicator').hidden=!canStop&&!active;
      $('ai-runtime-stop').hidden=!canStop;
      $('ai-runtime-stop').disabled=!active||stopping;
    }catch{
      $('ai-runtime-status').textContent='暂时无法读取 AI 运行状态';
      $('ai-runtime-indicator').hidden=true;
      $('ai-runtime-stop').disabled=true;
    }finally{polling=false;}
  }

  $('ai-runtime-stop').onclick=async()=>{
    if(stopping||!confirm('停止全站当前的 AI 请求？这会影响其他正在使用 AI 的成员。'))return;
    stopping=true;
    $('ai-runtime-stop').disabled=true;
    try{
      const {stopped}=await request('/api/ai/runtime',{method:'POST'});
      $('ai-runtime-action').textContent=stopped?'已向 '+stopped+' 个运行中的请求发出停止指令。':'当前没有进行中的 AI 请求。';
    }catch(error){$('ai-runtime-action').textContent=error.message;}
    finally{stopping=false;refreshRuntime();}
  };
  refreshRuntime();
  setInterval(refreshRuntime,2000);
  document.addEventListener('visibilitychange',refreshRuntime);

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
