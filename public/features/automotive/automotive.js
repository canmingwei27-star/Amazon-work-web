(() => {
  const pages = [...document.querySelectorAll('[data-automotive-page]')];
  const menu = document.getElementById('automotive-menu');
  const oeEntryTab=document.getElementById('oe-entry-tab');
  const oeSearchTab=document.getElementById('oe-search-tab');
  let oeQueryOpen=false;
  function showOETab(query) {
    oeQueryOpen=query;
    document.getElementById('sku-editor-tab').setAttribute('aria-pressed','false');
    document.getElementById('sku-directory-tab').setAttribute('aria-pressed','false');
    document.getElementById('sku-editor').hidden=true;
    document.getElementById('sku-skill-settings').hidden=true;
    document.getElementById('automotive-sku-directory').hidden=true;
    document.getElementById('sku-oe-workspace').hidden=false;
    oeEntryTab.setAttribute('aria-pressed',String(!query));
    oeSearchTab.setAttribute('aria-pressed',String(query));
    document.getElementById('oe-entry-panel').hidden=query;
    document.getElementById('oe-search-panel').hidden=!query;
    if(query){
      loadSavedOE();
    }
  }
  oeEntryTab.onclick=()=>showOETab(false);
  oeSearchTab.onclick=()=>showOETab(true);
  window.showAutomotivePage = route => {
    const legacyOE=route==='oe-entry';
    if(legacyOE)route='sku-entry';
    menu.hidden = pages.some(page=>page.dataset.automotivePage===route);
    for(const page of pages) page.hidden = page.dataset.automotivePage!==route;
    if(legacyOE)showOETab(oeQueryOpen);
    else oeQueryOpen=false;
  };
  async function request(endpoint,query,body,method) {
    const suffix = query ? '?' + new URLSearchParams(query) : '';
    const response = await apiFetch('/api/automotive/'+endpoint+suffix,body ? {
      method:method||'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    } : {method});
    const result = await response.json();
    if(!response.ok) throw new Error(result.error || '请求失败');
    return result;
  }
  function enableNameEditing(element,value,save){
    element.title='双击修改名称';
    element.ondblclick=async event=>{
      event.preventDefault();
      event.stopPropagation();
      const next=prompt('修改名称',value);
      if(next===null||next.trim()===value)return;
      try{await save(next.trim());}
      catch(error){alert(error.message);}
    };
  }
  function handler(id,run) {
    const form = document.getElementById(id);
    let pending = false;
    async function execute(action) {
      if(pending) return;
      pending = true;
      const status = form.querySelector('p[role=status]');
      const buttons = [...form.querySelectorAll('button')];
      buttons.forEach(button=>button.disabled=true);
      status.textContent='正在处理…';
      try {status.textContent=await action(Object.fromEntries(new FormData(form)),form);}
      catch(error){status.textContent=error.message;}
      finally {pending=false;buttons.forEach(button=>button.disabled=false);}
    }
    form.onsubmit = event => {event.preventDefault();execute(run);};
    return {form,execute};
  }
  const entry = handler('automotive-oe-entry',async input => {
    if(loadingOE)throw new Error('正在查询已有 OE，请稍后保存。');
    const image = await oePhoto.value();
    const saved = await request('oe',null,{...input,image});
    oePhoto.restore(saved.oe,saved.hasImage);
    if(entry.form.elements.oe.readOnly)closeOEEditor();
    return '已保存 OE '+saved.oe;
  });
  const oePhoto = imageInput('oe',entry.form);
  const oePicker=createSkillPicker(document.getElementById('oe-skill-settings'),{
    scope:()=> 'automotive-oe',defaults:['vehicle-fitment-matching'],
  });
  const process=document.getElementById('oe-fitment-process');
  const notesToggle=entry.form.elements.showNotes;
  const notesField=entry.form.querySelector('[data-oe-notes]');
  notesToggle.onchange=()=>{notesField.hidden=!notesToggle.checked;};
  const instructionsToggle=entry.form.elements.useInstructions;
  const instructionsField=entry.form.querySelector('[data-oe-instructions]');
  instructionsToggle.onchange=()=>{instructionsField.hidden=!instructionsToggle.checked;};
  const oeFields=['name','fitment','notes'];
  const oeInput=entry.form.elements.oe;
  let oeLookup=0,loadingOE=false;
  oeInput.onchange=async()=>{
    const id=++oeLookup;
    const oe=oeInput.value.trim();
    loadingOE=Boolean(oe&&!oeInput.readOnly);
    if(!loadingOE)return;
    const snapshot=oeFields.map(name=>entry.form.elements[name].value);
    const isCurrent=()=>id===oeLookup&&!oeInput.readOnly&&oeInput.value.trim()===oe;
    try {
      const {item}=await request('oe',{oe});
      if(!isCurrent())return;
      if(!item){
        entryStatus.textContent='未找到该 OE，可录入新资料。';
        return;
      }
      for(const [index,name] of oeFields.entries()) {
        const field=entry.form.elements[name];
        if(field.value===snapshot[index])field.value=item[name]??'';
      }
      notesToggle.checked=notesToggle.checked||Boolean(entry.form.elements.notes.value);
      notesToggle.onchange();
      if(oePhoto.isPristine())oePhoto.restore(item.oe,item.hasImage);
      syncOEClear();
      entryStatus.textContent='已带入数据库中的 OE '+item.oe+' 资料。';
    }catch(error){
      if(isCurrent())entryStatus.textContent=error.message;
    }finally{
      if(id===oeLookup)loadingOE=false;
    }
  };
  const entryStatus=entry.form.querySelector('p[role=status]');
  function imageInput(kind,form,box=document.getElementById(kind+'-image-box')) {
    const image=createPasteImage(box,form.querySelector('p[role=status]'));
    form.elements[kind].addEventListener('input',()=>{
      if(image.isPristine())image.restore('');
    });
    return {...image,restore(identifier,hasImage){
      image.restore(hasImage?'/api/automotive/'+kind+'/image?'+new URLSearchParams({[kind]:identifier,t:Date.now()}):'');
    }};
  }
  process.onclick=()=>entry.execute(async(input,form)=>{
    const instructions=instructionsToggle.checked?input.instructions.trim():'';
    const chosenSkill=instructions?'':await oePicker.getSelection();
    if(!instructions&&!chosenSkill)throw new Error('请选择 Skill 或填写整理指令');
    const result=await request('oe/fitment',null,{oe:input.oe,fitment:input.fitment,skill:chosenSkill,instructions});
    const currentInstructions=instructionsToggle.checked?form.elements.instructions.value.trim():'';
    if(form.elements.fitment.value!==input.fitment || form.elements.oe.value!==input.oe || currentInstructions!==instructions)throw new Error('资料已变化，请重新整理。');
    form.elements.fitment.value=result.fitment;
    syncOEClear();
    return '已按'+(result.skill?' '+result.skill+' ':'本次指令')+'整理，请核对后保存。';
  });
  const cancelEdit=document.getElementById('automotive-oe-cancel');
  const clearOE=document.getElementById('automotive-oe-clear');
  function syncOEClear() {
    const fields=entry.form.elements;
    clearOE.hidden=!['oe','name','fitment','notes','instructions'].some(name=>fields[name].value.trim())
      && document.getElementById('oe-image-preview').hidden && oePhoto.isPristine();
  }
  function resetOEEditor() {
    oeLookup++;
    loadingOE=false;
    entry.form.reset();
    notesToggle.onchange();
    instructionsToggle.onchange();
    entry.form.elements.oe.readOnly=false;
    cancelEdit.hidden=true;
    oePhoto.restore('',false);
    entryStatus.textContent='';
    syncOEClear();
  }
  function closeOEEditor() {
    resetOEEditor();
    showOETab(true);
  }
  clearOE.onclick=()=>{
    resetOEEditor();
    oeInput.focus();
  };
  entry.form.addEventListener('input',syncOEClear);
  entry.form.addEventListener('paste-image-change',syncOEClear);
  cancelEdit.onclick=closeOEEditor;
  const savedStatus=document.getElementById('automotive-oe-saved-status');
  const previousOE=document.getElementById('automotive-oe-prev');
  const nextOE=document.getElementById('automotive-oe-next');
  const oeSearch=document.getElementById('automotive-oe-search');
  const oeList=document.getElementById('automotive-oe-saved');
  const oeDetail=document.getElementById('automotive-oe-results');
  const showAllOE=document.getElementById('automotive-oe-show-all');
  let savedPage=1, savedRequest=0, oeQuery='', selectedOE='';
  previousOE.onclick=()=>loadSavedOE(savedPage-1);
  nextOE.onclick=()=>loadSavedOE(savedPage+1);
  async function loadSavedOE(page=savedPage) {
    const id=++savedRequest;
    try {
      const {items,total}=await request('oe',{page,q:oeQuery});
      if(id!==savedRequest)return;
      if(!items.length && page>1)return loadSavedOE(page-1);
      savedPage=page;
      renderOEList(items);
      savedStatus.textContent=total?'共 '+total+' 条 · 第 '+page+' 页':oeQuery?'未找到匹配的 OE':'暂无已保存的 OE';
      document.getElementById('automotive-oe-pages').hidden=total<=30;
      previousOE.disabled=page===1;
      nextOE.disabled=total<=page*30;
    } catch(error) {
      if(id===savedRequest)savedStatus.textContent=error.message;
    }
  }
  oeSearch.onsubmit=event=>{
    event.preventDefault();
    oeQuery=oeSearch.elements.q.value.trim();
    showAllOE.hidden=!oeQuery;
    document.getElementById('automotive-oe-saved-title').textContent=oeQuery?'查询结果':'已保存的 OE';
    loadSavedOE(1);
  };
  showAllOE.onclick=()=>{
    oeSearch.elements.q.value='';
    oeSearch.requestSubmit();
  };
  function fitmentMarkdown(source) {
    const content=document.createElement('div');
    content.className='oe-markdown';
    let block,list;
    function inline(target,line) {
      for(const part of line.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60|\*[^*]+\*)/g)){
        const marker=part.startsWith('**')&&part.endsWith('**')&&part.length>4?'**':
          part.startsWith('\x60')&&part.endsWith('\x60')&&part.length>2?'\x60':
          part.startsWith('*')&&part.endsWith('*')&&part.length>2?'*':'';
        if(!marker){target.append(part);continue;}
        const element=document.createElement(marker==='**'?'strong':marker==='*'?'em':'code');
        element.textContent=part.slice(marker.length,-marker.length);
        target.append(element);
      }
    }
    for(const raw of source.split(/\r?\n/)){
      const line=raw.trim();
      if(!line){block=list=null;continue;}
      const heading=/^(#{1,6})\s+(.+)$/.exec(line);
      const bullet=/^(?:[-+*]|(\d+)[.)])\s+(.+)$/.exec(line);
      if(heading){
        const title=document.createElement('h'+Math.min(6,heading[1].length+2));
        inline(title,heading[2]);
        content.append(title);
        block=list=null;
      }else if(bullet){
        const tag=bullet[1]?'ol':'ul';
        if(list?.localName!==tag){list=document.createElement(tag);content.append(list);}
        block=document.createElement('li');
        inline(block,bullet[2]);
        list.append(block);
      }else{
        if(list&&!/^\s/.test(raw))block=list=null;
        if(block)block.append(document.createElement('br'));
        else {block=document.createElement('p');content.append(block);}
        inline(block,line);
      }
    }
    return content;
  }
  function oeImage(item){
    const photo=document.createElement('img');
    photo.src='/api/automotive/oe/image?'+new URLSearchParams({oe:item.oe});
    photo.alt=item.oe+' 零件图片';
    photo.loading='lazy';
    return photo;
  }
  function renderOEList(items){
    const buttons=[];
    const select=item=>{
      selectedOE=item.oe;
      for(const [button,entry] of buttons)button.setAttribute('aria-pressed',String(entry.oe===selectedOE));
      renderOEDetail(item);
      oeDetail.scrollTop=0;
    };
    for(const item of items){
      const button=document.createElement('button');
      button.type='button';
      button.className='oe-query-row';
      const thumb=document.createElement('span');
      thumb.className='oe-query-thumb';
      if(item.hasImage){const image=oeImage(item);image.alt='';thumb.append(image);}
      else thumb.textContent='无图';
      const label=document.createElement('span');
      const number=document.createElement('strong');
      number.textContent=item.oe;
      const name=document.createElement('small');
      name.textContent=item.name;
      label.append(number,name);
      button.append(thumb,label);
      button.onclick=()=>select(item);
      buttons.push([button,item]);
    }
    oeList.replaceChildren(...buttons.map(([button])=>button));
    const active=items.find(item=>item.oe===selectedOE)||items[0];
    if(active)select(active);
    else{
      selectedOE='';
      oeDetail.textContent='所选 OE 的适配资料会显示在这里。';
    }
  }
  function renderOEDetail(item) {
    oeDetail.replaceChildren();
      const article=document.createElement('article');
      article.className='oe-result-card';
      const details=document.createElement('div');
      const title=document.createElement('h4');
      title.textContent=item.oe;
      const name=document.createElement('p');
      name.className='oe-result-name';
      name.textContent=item.name;
      details.append(title,name);
      article.append(details);
      if (item.hasImage) {
        article.classList.add('has-photo');
        article.append(oeImage(item));
      }
      const actions=document.createElement('div');
      actions.className='automotive-actions';
      const edit=document.createElement('button');
      edit.type='button';
      edit.textContent='编辑';
      edit.onclick=()=>{
        oeLookup++;
        loadingOE=false;
        for(const name of ['oe',...oeFields]) {
          entry.form.elements[name].value=item[name]??'';
        }
        entry.form.elements.oe.readOnly=true;
        entry.form.elements.instructions.value='';
        instructionsToggle.checked=false;
        instructionsToggle.onchange();
        notesToggle.checked=Boolean(item.notes);
        notesToggle.onchange();
        cancelEdit.hidden=false;
        entryStatus.textContent='';
        oePhoto.restore(item.oe,item.hasImage);
        syncOEClear();
        showOETab(false);
      };
      const remove=document.createElement('button');
      remove.type='button';
      remove.textContent='删除';
      remove.onclick=async()=>{
        if(!window.confirm('删除 OE '+item.oe+'？'))return;
        remove.disabled=true;
        try {
          const response=await apiFetch('/api/automotive/oe?'+new URLSearchParams({oe:item.oe}),{method:'DELETE'});
          if(!response.ok)throw new Error((await response.json()).error);
          await loadSavedOE();
        }catch(error){
          savedStatus.textContent=error.message;
        }finally{
          remove.disabled=false;
        }
      };
      actions.append(edit,remove);
      details.append(actions);
      const fitment=document.createElement('div');
      fitment.className='oe-query-fitment';
      const heading=document.createElement('h4');
      heading.textContent='车型适配';
      fitment.append(heading);
      if(item.fitment)fitment.append(fitmentMarkdown(item.fitment));
      else fitment.append('暂无适配资料。');
      if(item.notes){
        const notes=document.createElement('p');
        notes.textContent='备注：'+item.notes;
        fitment.append(notes);
      }
      article.append(fitment);
      oeDetail.append(article);
  }
  const directoryForm=document.getElementById('sku-directory-search');
  const directoryList=document.getElementById('sku-directory-list');
  const directoryStatus=document.getElementById('sku-directory-status');
  const directoryDetail=document.getElementById('sku-directory-detail');
  const directoryPages=document.getElementById('sku-directory-pages');
  const directoryPrev=document.getElementById('sku-directory-prev');
  const directoryNext=document.getElementById('sku-directory-next');
  let directorySku='', directoryPage=1, directoryQuery='', directoryRevision=0;
  const commonFitmentRequests=new Map();
  function calculateCommonFitment(sku){
    if(!commonFitmentRequests.has(sku)){
      const calculation=request('sku/common-fitment',null,{sku}).finally(()=>commonFitmentRequests.delete(sku));
      commonFitmentRequests.set(sku,calculation);
    }
    return commonFitmentRequests.get(sku);
  }
  function showDirectory(record){
    directorySku=record.sku;
    for(const button of directoryList.querySelectorAll('[data-sku]'))button.setAttribute('aria-pressed',String(button.dataset.sku===record.sku));
    const root=directoryDetail;
    const parts=record.parts || record.oeList.map(oe=>({oe,quantity:1}));
    const heading=document.createElement('h3');
    heading.textContent=record.sku;
    const details=document.createElement('p');
    details.className='sku-directory-meta';
    details.textContent=[record.name,parts.length+' 种 / '+parts.reduce((n,item)=>n+item.quantity,0)+' 件'].filter(Boolean).join(' · ');
    const summary=document.createElement('div');
    summary.className='sku-directory-summary';
    const identity=document.createElement('div');
    identity.append(heading,details);
    const actions=document.createElement('div');
    actions.className='automotive-actions';
    const edit=document.createElement('button');
    edit.type='button';
    edit.textContent='编辑套装';
    edit.onclick=()=>{
      showSkuTab(false);
      sku.execute(async()=>{
        const fresh=await request('sku',{sku:record.sku});
        populateSkuForm(fresh);
        setSkuEdit(fresh);
        sku.form.elements.name.focus();
        return '正在编辑套装 '+fresh.sku;
      });
    };
    const remove=document.createElement('button');
    remove.type='button';
    remove.textContent='删除套装';
    remove.onclick=async()=>{
      if(!confirm('删除套装 '+record.sku+'？关联的 OE 资料会保留。'))return;
      const revision=directoryRevision;
      remove.disabled=edit.disabled=true;
      try{
        await request('sku',{sku:record.sku,updatedAt:record.updatedAt??''},null,'DELETE');
        if(directoryRevision===revision){
          directorySku='';
          await loadDirectoryPage(directoryPage);
        }
      }catch(error){
        if(directoryRevision===revision)directoryStatus.textContent=error.message;
        remove.disabled=edit.disabled=false;
      }
    };
    actions.append(edit,remove);
    summary.append(identity,actions);
    const list=document.createElement('table');
    const header=list.createTHead().insertRow();
    for(const label of ['OE 号','配件名称','数量']){
      const cell=document.createElement('th');
      cell.textContent=label;
      header.append(cell);
    }
    const body=list.createTBody();
    for(const part of [...parts].sort((a,b)=>Number(Boolean(b.main))-Number(Boolean(a.main)))){
      const item=body.insertRow();
      const link=document.createElement('a');
      link.href='#automotive/oe-entry';
      link.textContent=part.oe;
      link.onclick=()=>{
        const form=document.getElementById('automotive-oe-search');
        form.elements.q.value=part.oe;
        form.requestSubmit();
        oeQueryOpen=true;
        if(location.hash==='#automotive/oe-entry')showOETab(true);
      };
      item.insertCell().append(link);
      const nameCell=item.insertCell();
      const name=document.createElement('span');
      name.textContent=record.partNames?.[part.oe]||'';
      enableNameEditing(name,name.textContent,async next=>{
        await request('sku',null,{oe:part.oe,name:next},'PATCH');
        await loadDirectorySku(record.sku);
      });
      nameCell.append(name,part.main?'（主配件）':'');
      item.insertCell().textContent=part.quantity;
    }
    const backend=document.createElement('p');
    backend.textContent=record.backendOe?.length?'后台专用 OE：'+record.backendOe.join('、'):'';
    const navigation=document.createElement('div');
    navigation.className='sku-directory-views';
    navigation.setAttribute('role','group');
    const toolbar=document.createElement('div');
    toolbar.className='sku-directory-toolbar';
    const viewActions=document.createElement('div');
    viewActions.className='automotive-actions';
    toolbar.append(navigation,viewActions);
    navigation.setAttribute('aria-label','套装查看方式');
    const content=document.createElement('div');
    content.className='sku-directory-content';
    let current=0;
    function option(label,render) {
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label;
      button.onclick=()=>{
        for(const sibling of navigation.children)sibling.setAttribute('aria-pressed',String(sibling===button));
        viewActions.replaceChildren();
        render(++current);
      };
      navigation.append(button);
      return button;
    }
    const first=option('套装明细',()=>{
      content.replaceChildren(list);
      if(backend.textContent)content.append(backend);
    });
    option('共同适配',token=>{
      const calculate=document.createElement('button');
      calculate.type='button';
      calculate.textContent='AI 计算共同适配';
      const status=document.createElement('p');
      status.setAttribute('role','status');
      const output=document.createElement('div');
      viewActions.append(calculate);
      content.replaceChildren(status,output);
      function show(result,stale){
        output.replaceChildren();
        if(!result){
          status.textContent=stale?'OE 资料已变化，请重新计算。':'暂无已保存的 AI 计算结果。';
          return;
        }
        calculate.textContent='重新计算共同适配';
        const missing=result.missing||[];
        status.textContent=result.rows.length?'已保存 '+result.rows.length+' 条共同适配。':missing.length?'现有资料未得出共同适配车型。':'已保存：未找到共同适配车型。';
        if(missing.length){
          const note=document.createElement('p');
          note.textContent='缺少适配资料，未参与计算：'+missing.join('、')+'。';
          output.append(note);
        }
        if(!result.rows.length)return;
        const text=result.text?.trim();
        if(text)output.append(fitmentMarkdown(text));
        else status.textContent='此结果没有分组文本，请重新计算共同适配。';
      }
      async function load(generate){
        calculate.disabled=true;
        status.textContent=generate?'AI 正在计算共同适配…':'正在读取已保存结果…';
        try{
          const data=await (generate?calculateCommonFitment(record.sku):request('sku/common-fitment',{sku:record.sku}));
          if(current!==token||!content.isConnected)return;
          if(!generate&&data.stale){await load(true);return;}
          show(data.result,data.stale);
        }catch(error){if(current===token)status.textContent=error.message;}
        finally{calculate.disabled=false;}
      }
      calculate.onclick=()=>load(true);
      load(false);
    });
    const oes=[...new Set([...parts.map(part=>part.oe),...(record.backendOe||[])])];
    if(oes.length)option('单个 OE 适配',()=>{
      const field=document.createElement('label');
      field.textContent='选择配件';
      const select=document.createElement('select');
      for(const oe of oes)select.add(new Option([oe,record.partNames?.[oe]].filter(Boolean).join(' · '),oe));
      field.append(select);
      const result=document.createElement('div');
      result.className='sku-directory-fitment';
      content.replaceChildren(field,result);
      const load=async()=>{
        const token=++current,oe=select.value;
        result.textContent='正在读取 OE '+oe+'…';
        try{
          const {item}=await request('oe',{oe});
          if(token!==current)return;
          result.replaceChildren(item?.fitment?fitmentMarkdown(item.fitment):'暂无适配资料。');
        }catch(error){if(token===current)result.textContent=error.message;}
      };
      select.onchange=load;
      load();
    });
    option('套装备注',()=>{
      const notes=document.createElement('p');
      notes.className='sku-directory-notes';
      notes.textContent=record.notes?.trim()||'暂无套装备注。';
      content.replaceChildren(notes);
    });
    const layout=document.createElement('div');
    layout.className='sku-directory-layout';
    layout.append(toolbar,content);
    root.replaceChildren(summary,layout);
    first.click();
  }
  function skuDirectoryPhoto(item){
    const image=document.createElement('img');
    image.src='/api/automotive/sku/image?'+new URLSearchParams({sku:item.sku,t:item.updatedAt??''});
    image.alt='';
    image.loading='lazy';
    return image;
  }
  const directoryTab=document.getElementById('sku-directory-tab');
  const editorTab=document.getElementById('sku-editor-tab');
  function showSkuTab(showDirectory) {
    oeEntryTab.setAttribute('aria-pressed','false');
    oeSearchTab.setAttribute('aria-pressed','false');
    document.getElementById('sku-oe-workspace').hidden=true;
    document.getElementById('sku-skill-settings').hidden=false;
    editorTab.setAttribute('aria-pressed',String(!showDirectory));
    directoryTab.setAttribute('aria-pressed',String(showDirectory));
    document.getElementById('sku-editor').hidden=showDirectory;
    document.getElementById('automotive-sku-directory').hidden=!showDirectory;
  }
  async function loadDirectorySku(sku,revision=++directoryRevision){
    if(!sku)return;
    directoryDetail.textContent='正在读取套装详情…';
    try{
      const record=await request('sku',{sku});
      if(revision===directoryRevision)showDirectory(record);
    }catch(error){
      if(revision===directoryRevision)directoryDetail.textContent=error.message;
    }
  }
  async function loadDirectoryPage(page){
    const revision=++directoryRevision;
    directoryStatus.textContent='正在读取套装目录…';
    directoryList.replaceChildren();
    directoryPrev.disabled=true;
    directoryNext.disabled=true;
    try{
      const {groups,total,skuTotal,size}=await request('sku',{q:directoryQuery,page,grouped:'1'});
      if(revision!==directoryRevision)return;
      const lastPage=Math.max(1,Math.ceil(total/size));
      if(page>lastPage)return loadDirectoryPage(lastPage);
      directoryPage=page;
      const items=groups.flatMap(group=>group.items);
      const selected=items.some(item=>item.sku===directorySku)?directorySku:items[0]?.sku;
      for(const group of groups){
        let parent=directoryList;
        if(group.series){
          const details=document.createElement('details');
          const title=document.createElement('summary');
          title.textContent=group.series+' · '+group.items.length+' 个 SKU';
          enableNameEditing(title,group.series,async next=>{
            await request('sku',null,{series:group.series,name:next},'PATCH');
            await loadDirectoryPage(directoryPage);
          });
          details.append(title);
          details.open=group.items.some(item=>item.sku===selected);
          directoryList.append(details);
          parent=details;
        }
        for(const item of group.items){
        const button=document.createElement('button');
        button.type='button';
        button.dataset.sku=item.sku;
        button.setAttribute('aria-pressed','false');
        const code=document.createElement('strong');
        code.textContent=item.sku;
        const label=document.createElement('span');
        label.append(code);
        if(item.name){const name=document.createElement('small');name.textContent=item.name;label.append(name);}
        button.append(label);
        if(item.hasImage)button.append(skuDirectoryPhoto(item));
        button.onclick=()=>loadDirectorySku(item.sku);
        parent.append(button);
        }
      }
      directoryPages.hidden=total<=size;
      directoryPrev.disabled=page<=1;
      directoryNext.disabled=page*size>=total;
      directoryStatus.textContent=total?'共 '+skuTotal+' 条 SKU · 第 '+page+' / '+Math.ceil(total/size)+' 页':
        directoryQuery?'没有匹配的 SKU。':'暂无已保存的 SKU。';
      if(items.length){
        await loadDirectorySku(selected,revision);
      }else directoryDetail.replaceChildren();
    }catch(error){
      if(revision===directoryRevision){directoryDetail.replaceChildren();directoryStatus.textContent=error.message;}
    }
  }
  directoryTab.onclick=()=>{
    showSkuTab(true);
    directoryQuery=directoryForm.elements.q.value.trim();
    loadDirectoryPage(1);
  };
  directoryForm.onsubmit=event=>{
    event.preventDefault();
    directoryQuery=directoryForm.elements.q.value.trim();
    loadDirectoryPage(1);
  };
  directoryPrev.onclick=()=>loadDirectoryPage(directoryPage-1);
  directoryNext.onclick=()=>loadDirectoryPage(directoryPage+1);
  editorTab.onclick=()=>showSkuTab(false);
  const skuRows=document.getElementById('sku-oe-rows');
  const skuCount=document.getElementById('sku-oe-count');
  const skuCards=document.getElementById('sku-oe-cards');
  const skuPicker=createSkillPicker(document.getElementById('sku-skill-settings'),{
    scope:()=> 'automotive-sku',defaults:['vehicle-fitment-conversion','vehicle-fitment-matching'],
  });
  const skuDrafts=new Map();
  const normalizeOE=value=>value.trim().normalize('NFKC').toUpperCase();
  function createSkuOECard(oe) {
    const form=document.getElementById('sku-oe-template').content.firstElementChild.cloneNode(true);
    const fields=form.elements;
    const status=form.querySelector('[role=status]');
    const photo=imageInput('oe',form,form.querySelector('.sku-part-photo'));
    fields.oe.value=oe;
    form.querySelector('h4').textContent='OE '+oe;
    for(const label of form.querySelectorAll('[data-expand]')) {
      const toggle=fields[label.dataset.expand];
      toggle.onchange=()=>{label.hidden=!toggle.checked;};
    }
    const names=['name','fitment','notes'];
    const initial=names.map(name=>fields[name].value);
    const loaded=request('oe',{oe}).then(({item})=>{
      if(!item)return;
      for(const [index,name] of names.entries())if(fields[name].value===initial[index])fields[name].value=item[name]??'';
      if(fields.notes.value){fields.showNotes.checked=true;fields.showNotes.onchange();}
      if(photo.isPristine())photo.restore(item.oe,item.hasImage);
      status.textContent='已带入数据库资料。';
    }).catch(error=>{status.textContent=error.message;throw error;});
    loaded.catch(()=>{});
    let pending=false;
    async function run(action) {
      if(pending)return;
      pending=true;
      try {await loaded;await action();}
      catch(error){status.textContent=error.message;}
      finally{pending=false;}
    }
    form.querySelector('[data-process]').onclick=()=>run(async()=>{
      const fitment=fields.fitment.value;
      const instructions=fields.useInstructions.checked?fields.instructions.value.trim():'';
      const skill=instructions?'':await skuPicker.getSelection();
      if(!instructions&&!skill)throw new Error('请选择 Skill 或填写整理指令');
      status.textContent='正在整理…';
      const result=await request('oe/fitment',null,{oe,fitment,instructions,skill});
      if(fields.fitment.value!==fitment || (fields.useInstructions.checked?fields.instructions.value.trim():'')!==instructions)throw new Error('资料已变化，请重新整理。');
      fields.fitment.value=result.fitment;
      status.textContent='整理完成，请核对后保存。';
    });
    form.onsubmit=event=>{
      event.preventDefault();
      run(async()=>{
        const saved=await request('oe',null,{oe,name:fields.name.value,fitment:fields.fitment.value,
          notes:fields.notes.value,image:await photo.value()});
        photo.restore(saved.oe,saved.hasImage);
        status.textContent='已保存 OE '+saved.oe;
      });
    };
    return form;
  }
  function syncSkuOECards() {
    const codes=new Map();
    for(const row of skuRows.children) {
      const input=row.querySelector('[data-oe]');
      const value=input.value.trim();
      if(value&&!/[\s,，、;；*×]/.test(value))codes.set(normalizeOE(value),value);
    }
    for(const [key,card] of skuDrafts)if(!codes.has(key))card.remove();
    for(const [key,oe] of codes) {
      if(!skuDrafts.has(key))skuDrafts.set(key,createSkuOECard(oe));
      skuCards.append(skuDrafts.get(key));
    }
    document.getElementById('sku-oe-empty').hidden=Boolean(codes.size);
  }
  function syncSkuCount() {
    skuCount.value=skuRows.children.length;
    syncSkuOECards();
  }
  function addSkuRow(part={}) {
    const row=document.createElement('div');
    row.className='sku-oe-row';
    row.innerHTML='<input data-oe aria-label="配件 OE" maxlength="60" placeholder="输入 OE">'+
      '<input data-quantity aria-label="数量" type="number" min="1" max="9999" value="1">'+
      '<label><input data-main type="checkbox">主配件</label>'+
      '<label><input data-backend type="checkbox">仅后台搜索词</label>'+
      '<button type="button">移除</button><button type="button" data-open-oe>录入适配</button>';
    const oe=row.querySelector('[data-oe]');
    const quantity=row.querySelector('[data-quantity]');
    const main=row.querySelector('[data-main]');
    const backend=row.querySelector('[data-backend]');
    oe.value=part.oe??'';
    oe.onchange=syncSkuOECards;
    row.querySelector('[data-open-oe]').onclick=()=>{
      syncSkuOECards();
      const card=skuDrafts.get(normalizeOE(oe.value));
      if(card)card.elements.name.focus();
      else oe.focus();
    };
    quantity.value=part.quantity??1;
    main.checked=Boolean(part.main);
    backend.checked=Boolean(part.backend);
    backend.onchange=()=>{
      if(backend.checked)main.checked=false;
      main.disabled=quantity.disabled=backend.checked;
    };
    backend.onchange();
    row.querySelector('button').onclick=()=>{
      row.remove();
      if(!skuRows.children.length)addSkuRow();
      syncSkuCount();
    };
    skuRows.append(row);
    return oe;
  }
  addSkuRow();
  document.getElementById('sku-oe-add').onclick=()=>{
    if(skuRows.children.length>=Number(skuCount.max))return;
    addSkuRow().focus();
    syncSkuCount();
  };
  skuCount.onchange=()=>{
    if(!skuCount.validity.valid){syncSkuCount();return;}
    const count=Number(skuCount.value);
    const extra=[...skuRows.children].slice(count);
    if(extra.some(row=>row.querySelector('[data-oe]').value.trim())&&!confirm('减少数量会移除末尾已填写的 OE，确认继续？')){
      syncSkuCount();
      return;
    }
    extra.forEach(row=>row.remove());
    while(skuRows.children.length<count)addSkuRow();
    syncSkuCount();
  };
  let editingSku=null;
  const sku = handler('automotive-sku-entry',async input => {
    const rows=[...skuRows.children].map(row=>({
      oe:row.querySelector('[data-oe]').value.trim(),
      quantity:Number(row.querySelector('[data-quantity]').value||1),
      main:row.querySelector('[data-main]').checked,
      backend:row.querySelector('[data-backend]').checked,
    })).filter(row=>row.oe);
    if(rows.some(row=>/[\s,，、;；*×]/.test(row.oe)))throw new Error('每个框填写一个 OE，数量填在右侧');
    if(new Set(rows.map(row=>row.oe.normalize('NFKC').toUpperCase())).size!==rows.length)throw new Error('OE 重复，请在同一行设置数量和用途');
    const parts=rows.filter(row=>!row.backend);
    if(!parts.length)throw new Error('请至少填写一个实物配件 OE');
    const record=await request('sku',null,{
      ...input,
      expectedUpdatedAt:editingSku?.updatedAt,
      oeList:parts.map(row=>row.oe+'*'+row.quantity).join('\n'),
      mainOe:parts.filter(row=>row.main).map(row=>row.oe).join(','),
      backendOe:rows.filter(row=>row.backend).map(row=>row.oe).join(','),
      image:await skuPhoto.value(),
    });
    resetSkuForm();
    showDirectory(record);
    try{
      const {stale}=await request('sku/common-fitment',{sku:record.sku});
      if(stale){
        await calculateCommonFitment(record.sku);
        return '已保存 SKU '+record.sku+'，共同适配已更新。';
      }
    }catch(error){
      return '已保存 SKU '+record.sku+'。共同适配未更新：'+error.message;
    }
    return '已保存 SKU '+record.sku;
  });
  const skuPhoto = imageInput('sku',sku.form);
  const skuLoad=document.getElementById('automotive-sku-load');
  const skuCancel=document.getElementById('sku-edit-cancel');
  function setSkuEdit(record){
    editingSku=record?{updatedAt:record.updatedAt??null}:null;
    sku.form.elements.sku.readOnly=Boolean(record);
    skuLoad.hidden=Boolean(record);
    skuCancel.hidden=!record;
    document.getElementById('sku-save').textContent=record?'保存修改':'保存 SKU';
  }
  function resetSkuForm(){
    setSkuEdit(null);
    sku.form.reset();
    skuRows.replaceChildren();
    skuCards.replaceChildren();
    skuDrafts.clear();
    skuCount.max=30;
    addSkuRow();
    syncSkuCount();
    for(const name of ['showFitment','showNotes','useInstructions'])sku.form.elements[name].onchange();
    skuPhoto.restore('',false);
  }
  skuCancel.onclick=()=>{
    resetSkuForm();
    directoryTab.click();
  };
  const skuProcess=document.getElementById('sku-fitment-process');
  for(const label of sku.form.querySelectorAll('[data-sku-expand]')){
    const toggle=sku.form.elements[label.dataset.skuExpand];
    toggle.onchange=()=>{
      label.hidden=!toggle.checked;
      if(toggle.name==='showFitment')skuProcess.hidden=!toggle.checked;
    };
  }
  skuProcess.onclick=()=>sku.execute(async(input,form)=>{
    const instructions=input.useInstructions?input.instructions.trim():'';
    const skill=instructions?'':await skuPicker.getSelection();
    if(!instructions&&!skill)throw new Error('请选择 Skill 或填写整理指令');
    const result=await request('oe/fitment',null,{sku:input.sku,fitment:input.fitment,instructions,skill});
    const fields=form.elements;
    const currentInstructions=fields.useInstructions.checked?fields.instructions.value.trim():'';
    if(fields.sku.value!==input.sku||fields.fitment.value!==input.fitment||instructions!==currentInstructions)throw new Error('资料已变化，请重新整理。');
    fields.fitment.value=result.fitment;
    return '整理完成，请核对后保存 SKU。';
  });
  function populateSkuForm(entry){
    const form=sku.form;
    form.elements.sku.value=entry.sku;
    form.elements.name.value=entry.name??'';
    const parts=entry.parts || entry.oeList.map(oe=>({oe,quantity:1}));
    const rows=[...parts,...(entry.backendOe || []).map(oe=>({oe,backend:true}))];
    skuRows.replaceChildren();
    skuCount.max=Math.max(30,rows.length);
    for(const row of rows)addSkuRow(row);
    if(!rows.length)addSkuRow();
    syncSkuCount();
    form.elements.notes.value=entry.notes??'';
    form.elements.fitment.value=entry.fitment??'';
    form.elements.showFitment.checked=Boolean(entry.fitment);
    form.elements.showNotes.checked=Boolean(entry.notes);
    form.elements.useInstructions.checked=false;
    form.elements.instructions.value='';
    for(const name of ['showFitment','showNotes','useInstructions'])form.elements[name].onchange();
    form.elements.series.value=entry.series??'';
    form.elements.launchCycle.value=entry.launchCycle??'';
    skuPhoto.restore(entry.sku,entry.hasImage);
  }
  skuLoad.onclick = () => {
    if(!sku.form.elements.sku.reportValidity())return;
    sku.execute(async input => {
      const entry = await request('sku',{sku:input.sku});
      populateSkuForm(entry);
      showDirectory(entry);
      return '已读取 SKU '+entry.sku;
    });
  };
  if(location.hash.startsWith('#automotive/'))window.showAutomotivePage(location.hash.split('/')[1]);
})();
