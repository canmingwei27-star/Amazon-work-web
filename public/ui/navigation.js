// 工作台首页 + 统一的面板/页内导航协调（供各页面模块共享）。
(function () {
  const nav = document.querySelector('nav');
  const home = document.getElementById('tab-launcher');
  const features = {
    listing: {panel:'listing-panel', title:'listing', render:route=>window.showListingPage?.(route)},
    general: {panel:'general-panel', title:'通用', render:route=>window.showGeneralPage?.(route)},
    automotive: {panel:'automotive-panel', title:'汽配', render:route=>window.showAutomotivePage?.(route)},
    theme: {panel:'theme-panel', title:'主题', render:()=>window.loadSiteTheme?.()},
  };
  const panels = ['launcher', ...Object.values(features).map(feature=>feature.panel), 'skills-panel', 'accounts-panel', 'updates-panel'];

  /** Show exactly one top-level panel; anything else is hidden. */
  function show(panelId) {
    panels.forEach(id => { const el = document.getElementById(id); if (el) el.hidden = id !== panelId; });
    const feature = Object.values(features).find(item=>item.panel===panelId);
    document.body.classList.toggle('launcher-mode', panelId === 'launcher' || Boolean(feature));
    document.querySelector('#page-header h1').textContent = feature?.title || (panelId === 'skills-panel' ? 'skll' : '运营工作台');
    window.scrollTo(0, 0);
  }
  window.__wbShowPanel = show;

  function setNavActive(button) {
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === button));
  }

  nav.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.id.replace(/^tab-/,'');
    const feature = Object.hasOwn(features,id) ? features[id] : null;
    const target = feature?.panel || { 'tab-launcher': 'launcher', 'tab-skills': 'skills-panel', 'tab-accounts': 'accounts-panel', 'tab-updates': 'updates-panel' }[button.id];
    if (!target) return;
    if (event.isTrusted) {
      const hash = feature ? '#'+id : ({'tab-accounts':'#accounts','tab-updates':'#updates','tab-skills':'#skll'}[button.id] || '');
      history.replaceState(null,'',location.pathname + location.search + hash);
    }
    show(target);
    setNavActive(button);
    if (feature) {
      const [current,child] = location.hash.slice(1).split('/');
      feature.render(current === id ? child : undefined);
    }
    if (button.id === 'tab-skills') window.refreshSkills?.();
  });

  // /#accounts、/#updates 等深链
  const hashPanels = {skll:'tab-skills',accounts:'tab-accounts',updates:'tab-updates',
    ...Object.fromEntries(Object.keys(features).map(id=>[id,'tab-'+id]))};
  function openFromHash() {
    const button = document.getElementById(hashPanels[location.hash.slice(1).split('/')[0]] ?? '');
    if (button) button.click();
  }
  window.addEventListener('hashchange', openFromHash);
  show('launcher');
  setNavActive(home);
  openFromHash();

  const chatForm=document.getElementById('workbench-chat-form');
  const chatInput=document.getElementById('workbench-chat-input');
  const chatStatus=document.getElementById('workbench-chat-status');
  const taskList=document.getElementById('workbench-task-list');
  const runningList=document.getElementById('workbench-running-list');
  const conversationRuns=new Map();
  const runtimeNames={
    '/api/workbench/chat':'整理对话任务','/api/listing/generate':'Listing 生成',
    '/api/listing/revise':'Listing 修改','/api/ai/chat':'对话测试',
    '/api/general/keywords/classify':'关键词分类','/api/general/keywords/roots':'词根分析',
  };
  let runtimeVersion='';
  const make=(tag,text)=>{
    const element=document.createElement(tag);
    element.textContent=text;
    return element;
  };
  function launch(task,values,runId) {
    const module=task.page.split('/')[0];
    const tab=document.getElementById(hashPanels[module]);
    if(!tab||tab.hidden)throw Error('当前账号无法打开该模块');
    history.pushState(null,'','#'+task.page);
    openFromHash();
    if(task.action==='search_listing'){
      const form=document.getElementById('listing-search');
      form.elements.query.value=values.query;
      form.requestSubmit();
    }
    if(task.action==='generate_listing'){
      const form=document.getElementById('listing-form');
      form.elements.mode.value='automotive_oe';
      document.getElementById('listing-use-variants').checked=false;
      form.elements.parent.checked=false;
      form.elements.sku.value=values.sku;
      form.elements.useInstructions.checked=Boolean(values.instructions);
      form.elements.useInstructions.dispatchEvent(new Event('change'));
      form.elements.instructions.value=values.instructions;
      form.elements.mode.dispatchEvent(new Event('change'));
      form.dataset.workbenchTask=runId;
      form.requestSubmit();
      delete form.dataset.workbenchTask;
    }
  }
  function addTask(message,reply,task){
    const card=make('article','');
    card.className='workbench-chat-task';
    const prompt=make('p',message);
    prompt.className='workbench-user-message';
    card.append(prompt);
    if(reply)card.append(make('p',reply));
    if(task){
      const runStatus=make('small','');
      runStatus.setAttribute('role','status');
      const fields={};
      const spec=task.action==='generate_listing'?[['sku','汽配 SKU',80],['instructions','生成指令',4000]]
        :task.action==='search_listing'?[['query','搜索词',160]]:[];
      for(const [key,title,max] of spec){
        const label=make('label',title);
        const input=make(key==='instructions'?'textarea':'input','');
        input.maxLength=max;
        input.value=task[key];
        label.append(input);
        card.append(label);
        fields[key]=input;
      }
      const button=make('button',task.action==='generate_listing'?'启动 Listing 生成':task.action==='search_listing'?'查询 Listing':'打开 '+task.page);
      button.type='button';
      button.onclick=()=>{
        const values=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
        if((fields.sku&&!values.sku)||(fields.query&&!values.query)){
          chatStatus.textContent='请填写 SKU 或搜索词。';
          return;
        }
        try {
          const runId=globalThis.crypto?.randomUUID?.()||
            Array.from(globalThis.crypto.getRandomValues(new Uint8Array(18)),value=>value.toString(16).padStart(2,'0')).join('');
          launch(task,values,runId);
          if(task.action==='generate_listing'){
            conversationRuns.set(card,{runId,runStatus,button});
            button.textContent='按当前参数再次启动';
            runStatus.textContent='已提交生成请求';
          }
        }
        catch(error){chatStatus.textContent=error.message;}
      };
      card.append(button,runStatus);
    }
    taskList.append(card);
    if(taskList.children.length>20){
      conversationRuns.delete(taskList.firstElementChild);
      taskList.firstElementChild.remove();
    }
  }
  window.addEventListener('workbench-ai-runtime',event=>{
    const {tasks,canStop}=event.detail;
    const version=JSON.stringify(event.detail);
    if(version===runtimeVersion)return;
    runtimeVersion=version;
    const active=tasks.filter(task=>['进行中','停止中'].includes(task.state));
    for(const {runId,runStatus,button} of conversationRuns.values()){
      const task=tasks.find(item=>item.workbenchId===runId);
      if(!task)continue;
      runStatus.textContent=task.state;
      button.disabled=active.includes(task);
    }
    const recent=tasks.filter(task=>!active.includes(task)).slice(0,5);
    runningList.replaceChildren();
    if(!canStop){
      runningList.append(make('p',event.detail.active?'AI 运行中 · '+event.detail.active+' 个请求':'当前没有 AI 请求'));
      return;
    }
    if(!active.length)runningList.append(make('p','当前没有运行任务'));
    for(const task of [...active,...recent]){
      const row=make('article','');
      row.className='workbench-runtime-row';
      const name=runtimeNames[task.path]||task.path||'AI 任务';
      const cost=task.priced?'预估 US$'+task.cost.toFixed(8)+'–'+(2*task.cost).toFixed(8):'';
      row.append(make('span',[name,task.state,task.model,cost].filter(Boolean).join(' · ')));
      if(task.state==='进行中'){
        const stop=make('button','停止');
        stop.type='button';
        stop.setAttribute('aria-label','停止 '+name);
        stop.onclick=async()=>{
          stop.disabled=true;
          try{
            const response=await apiFetch('/api/ai/runtime',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:task.id})});
            const result=await response.json();
            if(!response.ok)throw Error(result.error||'停止失败');
            stop.textContent=result.stopped?'停止中':'已结束';
          }catch(error){chatStatus.textContent=error.message;stop.disabled=false;}
        };
        row.append(stop);
      }
      runningList.append(row);
    }
  });
  chatForm.onsubmit=async event=>{
    event.preventDefault();
    const message=chatInput.value.trim();
    if(!message)return;
    const button=chatForm.querySelector('button');
    button.disabled=true;
    chatStatus.textContent='正在整理任务…';
    try{
      const response=await apiFetch('/api/workbench/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'无法整理任务');
      addTask(message,result.reply,result.task);
      chatInput.value='';
      chatStatus.textContent='';
    }catch(error){chatStatus.textContent=error.message;}
    finally{button.disabled=false;}
  };
})();
