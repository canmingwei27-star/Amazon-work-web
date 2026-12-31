// 工作台首页 + 统一的面板/页内导航协调（供各页面模块共享）。
(function () {
  const nav = document.querySelector('nav');
  const home = document.getElementById('tab-launcher');
  const pageHeader = document.getElementById('page-header');
  const userActions = pageHeader.querySelector('.user-actions');
  const workbenchAccount = document.getElementById('workbench-account');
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
    const inWorkbench = panelId === 'launcher';
    const accountTarget = inWorkbench ? workbenchAccount : pageHeader;
    if(userActions.parentElement!==accountTarget)accountTarget.append(userActions);
    if(!inWorkbench)workbenchAccount.open=false;
    pageHeader.hidden=inWorkbench;
    pageHeader.querySelector('h1').textContent = feature?.title || (panelId === 'skills-panel' ? 'skll' : '运营工作台');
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
  const transcript=document.getElementById('workbench-transcript');
  const chatTitle=document.getElementById('workbench-chat-title');
  const shortcuts=document.getElementById('workbench-shortcuts');
  const sendButton=chatForm.querySelector('[type="submit"]');
  const recentConversations=document.getElementById('workbench-recent');
  const archivedConversations=document.getElementById('workbench-archived');
  const workbenchLayout=chatForm.closest('.workbench-layout');
  const historyPanel=document.getElementById('workbench-history');
  const historyToggle=document.getElementById('workbench-history-toggle');
  const fileInput=document.getElementById('workbench-files');
  const attachmentList=document.getElementById('workbench-attachments');
  const permission=document.getElementById('workbench-permission');
  const model=document.getElementById('workbench-model');
  const profileDialog=document.getElementById('workbench-profile');
  const deleteDialog=document.getElementById('workbench-delete-dialog');
  const profileForm=document.getElementById('workbench-profile-form');
  const profileStatus=document.getElementById('workbench-profile-status');
  const profileKey='amazon-workbench-profiles';
  const permissionKey='amazon-workbench-permission';
  const profiles={agentName:'大肥鱼',userName:'我',agentImage:'',userImage:''};
  try{
    const stored=JSON.parse(localStorage.getItem(profileKey));
    for(const key of Object.keys(profiles))if(typeof stored?.[key]==='string')profiles[key]=stored[key];
    const savedPermission=localStorage.getItem(permissionKey);
    if([...permission.options].some(option=>option.value===savedPermission))permission.value=savedPermission;
  }catch{}
  permission.onchange=()=>{try{localStorage.setItem(permissionKey,permission.value);}catch{}};
  model.onchange=()=>{currentConversation.model=model.value;};
  apiFetch('/api/workbench/chat').then(async response=>{
    if(!response.ok)return;
    const {models}=await response.json();
    model.append(...models.map(name=>new Option(name,name)));
  }).catch(()=>{});
  const conversations=[];
  let currentConversation;
  const conversationRuns=new Map();
  const runtimeNames={
    '/api/workbench/chat':'整理对话任务','/api/listing/generate':'Listing 生成',
    '/api/listing/revise':'Listing 修改','/api/ai/chat':'对话测试',
    '/api/general/keywords/classify':'关键词分类','/api/general/keywords/roots':'词根分析',
    '/api/general/keywords/extract':'产品资料提取','/api/general/images/plan':'图片策划',
    '/api/general/images/generate':'图片生成',
  };
  const runtimePages={
    '/api/listing/generate':'listing/manual','/api/listing/revise':'listing/manual',
    '/api/general/keywords/classify':'general/keywords','/api/general/keywords/extract':'general/keywords',
    '/api/general/keywords/roots':'general/roots','/api/general/images/plan':'general/images',
    '/api/general/images/generate':'general/images',
  };
  const runtimeFeedback=document.getElementById('workbench-runtime-feedback');
  function openFeature(page){
    if(location.hash!=='#'+page)history.pushState(null,'','#'+page);
    openFromHash();
  }
  window.addEventListener('workbench-open-feature',event=>{
    if(['listing/manual','listing/attachment','general/keywords'].includes(event.detail))openFeature(event.detail);
  });
  let runtimeVersion='';
  let hasActiveRuntime=false;
  const make=(tag,text)=>{
    const element=document.createElement(tag);
    element.textContent=text;
    return element;
  };
  function identity(role){
    const label=make('div','');
    label.className='workbench-profile-label';
    label.dataset.role=role;
    const image=profiles[role+'Image'];
    const frame=make('span','');
    frame.className='workbench-avatar';
    const custom=/^data:image\/(png|jpeg|webp|gif);base64,/.test(image);
    if(custom||role==='agent'){
      const avatar=make('img','');
      if(!custom)frame.classList.add('workbench-avatar-default');
      avatar.src=custom?image:'/ui/assets/big-fish-avatar.png';
      avatar.alt='';
      frame.append(avatar);
    }else frame.textContent='👤';
    label.append(frame,make('span',profiles[role+'Name']));
    return label;
  }
  function renderProfiles(){
    document.getElementById('workbench-brand').replaceChildren(identity('agent'));
    chatInput.placeholder='问'+profiles.agentName+'，或交给它一个运营任务…';
    for(const conversation of conversations){
      for(const card of conversation.cards){
        for(const label of card.querySelectorAll('[data-role]'))label.replaceWith(identity(label.dataset.role));
      }
    }
  }
  const readImage=file=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('无法读取 '+file.name));
    reader.readAsDataURL(file);
  });
  document.getElementById('workbench-profile-open').onclick=()=>{
    profileForm.reset();
    profileForm.elements.agentName.value=profiles.agentName;
    profileForm.elements.userName.value=profiles.userName;
    profileStatus.textContent='';
    profileDialog.showModal();
  };
  document.getElementById('workbench-profile-cancel').onclick=()=>profileDialog.close();
  profileForm.onsubmit=async event=>{
    event.preventDefault();
    const submit=profileForm.querySelector('[type=submit]');
    submit.disabled=true;
    try{
      const next={...profiles};
      for(const [role,reset,defaultName] of [['agent','resetAgent','大肥鱼'],['user','resetUser','我']]){
        next[role+'Name']=profileForm.elements[role+'Name'].value.trim()||defaultName;
        const file=profileForm.elements[role+'Image'].files[0];
        if(profileForm.elements[reset].checked)next[role+'Image']='';
        else if(file){
          if(file.size>1024*1024||!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw Error('请选择 1 MB 以内的 PNG、JPG、WebP 或 GIF。');
          next[role+'Image']=await readImage(file);
        }
      }
      localStorage.setItem(profileKey,JSON.stringify(next));
      Object.assign(profiles,next);
      renderProfiles();
      profileDialog.close();
    }catch(error){profileStatus.textContent=error.message;}
    finally{submit.disabled=false;}
  };
  function showHistory(visible){
    historyPanel.hidden=!visible;
    workbenchLayout.classList.toggle('has-history',visible);
    historyToggle.setAttribute('aria-expanded',String(visible));
  }
  historyToggle.onclick=()=>showHistory(historyPanel.hidden);
  function renderAttachments(){
    attachmentList.replaceChildren(...currentConversation.files.map(file=>{
      const remove=make('button',file.name+' ×');
      remove.type='button';
      remove.setAttribute('aria-label','移除附件 '+file.name);
      remove.onclick=()=>{
        currentConversation.files=currentConversation.files.filter(item=>item!==file);
        renderAttachments();
        updateComposer();
      };
      return remove;
    }));
    attachmentList.hidden=!currentConversation.files.length;
  }
  function addFiles(files){
    currentConversation.files=[...currentConversation.files,...files].slice(0,5);
    currentConversation.status=currentConversation.files.length===5?'每条消息最多 5 个附件。':'';
    renderAttachments();
    updateComposer();
  }
  document.getElementById('workbench-attach').onclick=()=>fileInput.click();
  fileInput.onchange=()=>{addFiles(fileInput.files);fileInput.value='';};
  chatForm.addEventListener('paste',event=>{
    const data=event.clipboardData;
    if(!data?.files.length)return;
    event.preventDefault();
    const text=data.getData('text/plain');
    if(text){
      chatInput.setRangeText(text,chatInput.selectionStart,chatInput.selectionEnd,'end');
      chatInput.value=chatInput.value.slice(0,4000);
      currentConversation.draft=chatInput.value;
    }
    addFiles(data.files);
  });
  chatForm.addEventListener('dragover',event=>{
    if(!event.dataTransfer?.types.includes('Files'))return;
    event.preventDefault();
    chatForm.classList.add('is-dropping');
  });
  chatForm.addEventListener('dragleave',event=>{
    if(!chatForm.contains(event.relatedTarget))chatForm.classList.remove('is-dropping');
  });
  chatForm.addEventListener('drop',event=>{
    chatForm.classList.remove('is-dropping');
    if(!event.dataTransfer?.files.length)return;
    event.preventDefault();
    addFiles(event.dataTransfer.files);
  });
  function renderConversations(focusConversation){
    recentConversations.replaceChildren();
    archivedConversations.replaceChildren();
    const ordered=[...conversations].reverse().sort((a,b)=>Number(b.pinned)-Number(a.pinned));
    for(const conversation of ordered){
      const row=make('div','');
      row.className='workbench-conversation';
      const open=make('button','');
      open.type='button';
      open.title=conversation.title;
      const active=conversation===currentConversation;
      open.setAttribute('aria-current',String(active));
      if(conversation.pinned){
        const pin=make('span','◆');
        pin.setAttribute('aria-label','已置顶');
        pin.className='workbench-pin';
        open.append(pin);
      }
      open.append(make('span',conversation.title));
      open.onclick=()=>openConversation(conversation);
      const actions=make('details','');
      const toggle=make('summary','⋯');
      toggle.setAttribute('aria-label',conversation.title+'的更多操作');
      const menu=make('div','');
      menu.className='workbench-conversation-menu';
      for(const [label,property] of [
        [conversation.pinned?'取消置顶':'置顶','pinned'],
        [conversation.archived?'取消归档':'归档','archived'],
      ]){
        const action=make('button',label);
        action.type='button';
        action.onclick=()=>{
          conversation[property]=!conversation[property];
          renderConversations(conversation);
        };
        menu.append(action);
      }
      const remove=make('button','删除会话');
      remove.type='button';
      remove.className='workbench-conversation-delete';
      remove.onclick=()=>{
        document.getElementById('workbench-delete-description').textContent='删除「'+conversation.title+'」后无法恢复。';
        deleteDialog.returnValue='';
        deleteDialog.showModal();
        deleteDialog.addEventListener('close',()=>{
          if(deleteDialog.returnValue!=='delete')return;
          const index=conversations.indexOf(conversation);
          if(index<0)return;
          conversations.splice(index,1);
          conversation.request?.abort();
          for(const card of conversation.cards)conversationRuns.delete(card);
          if(conversation===currentConversation)openConversation(newConversation());
          else{
            const position=ordered.indexOf(conversation);
            const next=ordered[position+1]||ordered[position-1];
            renderConversations(next);
            if(!next)document.getElementById('workbench-new-chat').focus();
          }
        },{once:true});
      };
      menu.append(remove);
      actions.append(toggle,menu);
      row.append(open,actions);
      const list=conversation.archived?archivedConversations:recentConversations;
      list.append(row);
      if(conversation===focusConversation){
        list.closest('details').open=true;
        toggle.focus();
      }
    }
    for(const [list,label] of [[recentConversations,'暂无会话'],[archivedConversations,'暂无归档会话']]){
      if(!list.children.length)list.append(make('small',label));
    }
  }
  function updateComposer(){
    const hasMessages=currentConversation.cards.length>0;
    transcript.hidden=!hasMessages;
    chatTitle.hidden=hasMessages;
    shortcuts.hidden=hasMessages;
    chatStatus.textContent=currentConversation.status;
    sendButton.disabled=currentConversation.pending||(!chatInput.value.trim()&&!currentConversation.files.length);
  }
  function openConversation(conversation){
    currentConversation=conversation;
    chatInput.value=conversation.draft;
    model.value=conversation.model;
    taskList.replaceChildren(...conversation.cards);
    renderAttachments();
    updateComposer();
    renderConversations();
    transcript.scrollTop=transcript.scrollHeight;
    chatInput.focus();
  }
  function startConversation(){
    showHistory(false);
    openConversation(newConversation());
  }
  function newConversation(){
    return {cards:[],files:[],model:'',draft:'',status:'',pending:false,pinned:false,archived:false,title:''};
  }
  function setChatStatus(conversation,status){
    conversation.status=status;
    if(conversation===currentConversation)updateComposer();
  }
  document.getElementById('workbench-new-chat').onclick=startConversation;
  chatInput.addEventListener('input',()=>{
    currentConversation.draft=chatInput.value;
    updateComposer();
  });
  shortcuts.addEventListener('click',event=>{
    const button=event.target.closest('[data-prompt]');
    if(!button)return;
    chatInput.value=button.dataset.prompt;
    currentConversation.draft=chatInput.value;
    updateComposer();
    chatInput.focus();
  });
  document.getElementById('launcher').addEventListener('keydown',event=>{
    const actions=event.target.closest('.workbench-conversation>details[open]');
    if(event.key!=='Escape'||!actions)return;
    actions.open=false;
    actions.querySelector('summary').focus();
  });
  document.addEventListener('click',event=>{
    document.querySelectorAll('.workbench-conversation>details[open]').forEach(actions=>{
      if(!actions.contains(event.target))actions.open=false;
    });
  });
  currentConversation=newConversation();
  renderProfiles();
  updateComposer();
  renderConversations();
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
  function addTask(conversation,message,reply,task,attachments,autoRun){
    const card=make('article','');
    card.className='workbench-chat-task';
    const prompt=make('p',message);
    prompt.className='workbench-user-message';
    card.append(identity('user'),prompt);
    if(attachments.length){
      const files=make('small',attachments.map(item=>item.name).join('、'));
      files.className='workbench-sent-files';
      card.append(files);
    }
    if(reply){
      const response=make('p',reply);
      response.className='workbench-agent-message';
      card.append(identity('agent'),response);
    }
    let runButton;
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
      runButton=button;
      button.onclick=()=>{
        if(task.action==='generate_listing'&&permission.value==='read'){
          setChatStatus(conversation,'当前为只读。请切换到「执行前确认」，再启动生成。');
          return;
        }
        const values=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
        if((fields.sku&&!values.sku)||(fields.query&&!values.query)){
          setChatStatus(conversation,'请填写 SKU 或搜索词。');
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
        catch(error){setChatStatus(conversation,error.message);}
      };
      card.append(button,runStatus);
    }
    conversation.cards.push(card);
    if(conversation.cards.length>20)conversationRuns.delete(conversation.cards.shift());
    if(conversation===currentConversation){
      taskList.replaceChildren(...conversation.cards);
      updateComposer();
      transcript.scrollTop=transcript.scrollHeight;
      if(autoRun&&permission.value==='full'&&!document.getElementById('launcher').hidden)runButton?.click();
    }
  }
  window.addEventListener('workbench-ai-runtime',event=>{
    const {tasks}=event.detail;
    const version=JSON.stringify(event.detail);
    if(version===runtimeVersion)return;
    runtimeVersion=version;
    const active=tasks.filter(task=>['进行中','停止中'].includes(task.state));
    if(active.length&&!hasActiveRuntime)runningList.closest('details').open=true;
    hasActiveRuntime=Boolean(active.length);
    for(const {runId,runStatus,button} of conversationRuns.values()){
      const task=tasks.find(item=>item.workbenchId===runId);
      if(!task)continue;
      runStatus.textContent=task.state;
      button.disabled=active.includes(task);
    }
    const recent=tasks.filter(task=>!active.includes(task)).slice(0,5);
    runningList.replaceChildren();
    document.getElementById('workbench-running-title').textContent=active.length?'运行任务 · '+active.length:'运行任务';
    if(!tasks.length)runningList.append(make('p','当前没有运行任务'));
    for(const task of [...active,...recent]){
      const row=make('article','');
      row.className='workbench-runtime-row';
      const name=runtimeNames[task.path]||task.path||'AI 任务';
      const cost=task.priced?'预估 US$'+task.cost.toFixed(8)+'–'+(2*task.cost).toFixed(8):'';
      row.append(make('span',[name,task.state,active.includes(task)?task.phase:null,task.model,cost].filter(Boolean).join(' · ')));
      const page=task.source==='attachment'?'listing/attachment':runtimePages[task.path];
      const actions=make('div','');
      actions.className='workbench-runtime-actions';
      if(page){
        const source=make('button','打开功能页');
        source.type='button';
        source.onclick=()=>{
          if(window.openWorkbenchListingReview?.(task.id))return;
          openFeature(page);
        };
        actions.append(source);
      }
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
          }catch(error){runtimeFeedback.textContent=error.message;stop.disabled=false;}
        };
        actions.append(stop);
      }
      row.append(actions);
      runningList.append(row);
    }
  });
  const reviewList=document.getElementById('workbench-listing-reviews');
  window.addEventListener('workbench-listing-reviews',event=>{
    reviewList.replaceChildren();
    if(event.detail.some(review=>!review.saving))reviewList.closest('details').open=true;
    for(const review of event.detail){
      const row=make('article','');
      row.className='workbench-runtime-row';
      row.append(make('span','Listing · '+review.sku+' · '+(review.saving?'保存中':'待确认保存')));
      const actions=make('div','');
      actions.className='workbench-runtime-actions';
      const view=make('button','查看／修改草稿');
      view.type='button';
      view.onclick=()=>window.openWorkbenchListingReview(review.taskId,review.sku);
      const save=make('button','确认保存');
      save.type='button';
      save.disabled=review.saving;
      save.onclick=async()=>{
        runtimeFeedback.textContent='';
        try{
          await window.saveWorkbenchListingReview(review.taskId,review.sku);
          runtimeFeedback.textContent=review.sku+' 已保存到 Listing 库';
        }catch(error){runtimeFeedback.textContent=error.message;}
      };
      actions.append(view,save);
      row.append(actions);
      reviewList.append(row);
    }
  });
  chatForm.onsubmit=async event=>{
    event.preventDefault();
    const conversation=currentConversation;
    const message=chatInput.value.trim();
    if((!message&&!conversation.files.length)||conversation.pending)return;
    const submittedDraft=conversation.draft;
    const autoRun=permission.value==='full';
    const submittedFiles=[...conversation.files];
    if(!conversation.title){
      conversation.title=message||submittedFiles[0].name;
      conversations.push(conversation);
      showHistory(true);
      renderConversations();
    }
    const history=conversation.cards.slice(-4).map(card=>({
      message:card.querySelector('.workbench-user-message').textContent.slice(0,2000),
      reply:(card.querySelector('.workbench-agent-message')?.textContent||'').slice(0,2000),
    }));
    conversation.pending=true;
    const controller=new AbortController();
    conversation.request=controller;
    setChatStatus(conversation,'正在回复…');
    try{
      const attachments=await Promise.all(submittedFiles.map(async file=>{
        const name=file.name.slice(0,255);
        if(file.size<=1024*1024&&/^image\/(png|jpeg|webp)$/.test(file.type)){
          return {name,image:await readImage(file)};
        }
        if(file.type.startsWith('text/')||/\.(txt|md|csv|tsv|json|log)$/i.test(name)){
          return {name,text:(await file.slice(0,32000).text()).slice(0,8000)};
        }
        return {name};
      }));
      const response=await apiFetch('/api/workbench/chat',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({message,history,attachments,model:conversation.model})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||'无法整理任务');
      controller.signal.throwIfAborted();
      if(conversation.draft===submittedDraft){
        conversation.draft='';
        if(conversation===currentConversation)chatInput.value='';
      }
      conversation.files=conversation.files.filter(file=>!submittedFiles.includes(file));
      if(conversation===currentConversation)renderAttachments();
      setChatStatus(conversation,'');
      addTask(conversation,message||'请查看附件',result.reply,result.task,attachments,autoRun);
    }catch(error){
      setChatStatus(conversation,error.message);
    }finally{
      conversation.request=null;
      conversation.pending=false;
      if(conversation===currentConversation)updateComposer();
    }
  };
  chatInput.onkeydown=event=>{
    if(event.key!=='Enter'||event.shiftKey||event.isComposing||event.keyCode===229)return;
    event.preventDefault();
    chatForm.requestSubmit();
  };
})();
