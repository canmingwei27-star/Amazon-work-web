(() => {
  const pages = [...document.querySelectorAll('[data-automotive-page]')];
  const menu = document.getElementById('automotive-menu');
  const oeEntryTab=document.getElementById('oe-entry-tab');
  const oeSearchTab=document.getElementById('oe-search-tab');
  let oeQueryOpen=false;
  function showOETab(query) {
    oeQueryOpen=query;
    oeEntryTab.setAttribute('aria-pressed',String(!query));
    oeSearchTab.setAttribute('aria-pressed',String(query));
    document.getElementById('oe-entry-panel').hidden=query;
    document.getElementById('oe-search-panel').hidden=!query;
    if(query){
      loadSavedOE();
      if(search.form.elements.q.value.trim())search.form.requestSubmit();
    }else loadFitmentSkills();
  }
  oeEntryTab.onclick=()=>showOETab(false);
  oeSearchTab.onclick=()=>showOETab(true);
  window.showAutomotivePage = route => {
    menu.hidden = pages.some(page=>page.dataset.automotivePage===route);
    for(const page of pages) page.hidden = page.dataset.automotivePage!==route;
    if(route==='oe-entry')showOETab(oeQueryOpen);
    else oeQueryOpen=false;
    if(route==='sku-entry')loadFitmentSkills(document.getElementById('sku-fitment-skill'));
  };
  async function request(endpoint,query,body) {
    const suffix = query ? '?' + new URLSearchParams(query) : '';
    const response = await apiFetch('/api/automotive/'+endpoint+suffix,body ? {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    } : {});
    const result = await response.json();
    if(!response.ok) throw new Error(result.error || '请求失败');
    return result;
  }
  function handler(id,run) {
    const form = document.getElementById(id);
    let pending = false;
    async function execute(action) {
      if(pending) return;
      pending = true;
      const status = form.querySelector('[role=status]');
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
  const skill=document.getElementById('oe-fitment-skill');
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
      entryStatus.textContent='已带入数据库中的 OE '+item.oe+' 资料。';
    }catch(error){
      if(isCurrent())entryStatus.textContent=error.message;
    }finally{
      if(id===oeLookup)loadingOE=false;
    }
  };
  const entryStatus=entry.form.querySelector('[role=status]');
  let skillsRequest=0;
  async function loadFitmentSkills(target=skill){
    const id=++skillsRequest;
    try{
      const response=await apiFetch('/api/skills',{cache:'no-store'});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      if(id!==skillsRequest)return;
      const previous=target.value;
      const placeholder=new Option('请选择 skill','');
      placeholder.disabled=true;
      target.replaceChildren(placeholder,...result.items.map(item=>new Option(item.name,item.name)));
      const preferred=target.id==='sku-fitment-skill'?'vehicle-fitment-conversion':'vehicle-fitment-matching';
      target.value=[previous,preferred,'vehicle-fitment-matching'].find(name=>result.items.some(item=>item.name===name))||'';
      if(!result.items.length)entryStatus.textContent='请先在 skll 库导入技能。';
    }catch(error){if(id===skillsRequest)entryStatus.textContent=error.message;}
  }
  function imageInput(kind,form,box=document.getElementById(kind+'-image-box')) {
    const image=createPasteImage(box,form.querySelector('[role=status]'));
    form.elements[kind].addEventListener('input',()=>{
      if(image.isPristine())image.restore('');
    });
    return {...image,restore(identifier,hasImage){
      image.restore(hasImage?'/api/automotive/'+kind+'/image?'+new URLSearchParams({[kind]:identifier,t:Date.now()}):'');
    }};
  }
  process.onclick=()=>entry.execute(async(input,form)=>{
    const chosenSkill=skill.value;
    const instructions=instructionsToggle.checked?input.instructions.trim():'';
    if(!instructions&&!chosenSkill)throw new Error('请选择 Skill 或填写整理指令');
    const result=await request('oe/fitment',null,{oe:input.oe,fitment:input.fitment,skill:chosenSkill,instructions});
    const currentInstructions=instructionsToggle.checked?form.elements.instructions.value.trim():'';
    if(form.elements.fitment.value!==input.fitment || form.elements.oe.value!==input.oe || currentInstructions!==instructions || (!instructions&&skill.value!==chosenSkill))throw new Error('资料已变化，请重新整理。');
    form.elements.fitment.value=result.fitment;
    return '已按'+(result.skill?' '+result.skill+' ':'本次指令')+'整理，请核对后保存。';
  });
  const cancelEdit=document.getElementById('automotive-oe-cancel');
  function closeOEEditor() {
    oeLookup++;
    loadingOE=false;
    entry.form.reset();
    notesToggle.onchange();
    instructionsToggle.onchange();
    entry.form.elements.oe.readOnly=false;
    cancelEdit.hidden=true;
    oePhoto.restore('',false);
    showOETab(true);
  }
  cancelEdit.onclick=closeOEEditor;
  const savedStatus=document.getElementById('automotive-oe-saved-status');
  const previousOE=document.getElementById('automotive-oe-prev');
  const nextOE=document.getElementById('automotive-oe-next');
  let savedPage=1, savedRequest=0;
  previousOE.onclick=()=>loadSavedOE(savedPage-1);
  nextOE.onclick=()=>loadSavedOE(savedPage+1);
  async function loadSavedOE(page=savedPage) {
    const id=++savedRequest;
    try {
      const {items,total}=await request('oe',{page});
      if(id!==savedRequest)return;
      if(!items.length && page>1)return loadSavedOE(page-1);
      savedPage=page;
      renderOE(document.getElementById('automotive-oe-saved'),items);
      savedStatus.textContent=total?'共 '+total+' 条 · 第 '+page+' 页':'暂无已保存的 OE';
      document.getElementById('automotive-oe-pages').hidden=total<=30;
      previousOE.disabled=page===1;
      nextOE.disabled=total<=page*30;
    } catch(error) {
      if(id===savedRequest)savedStatus.textContent=error.message;
    }
  }
  const search = handler('automotive-oe-search',async input => {
    const results = document.getElementById('automotive-oe-results');
    results.replaceChildren();
    const {items,total} = await request('oe',{q:input.q});
    renderOE(results,items);
    return total ? '找到 '+total+' 条'+(total>items.length?'，显示前 '+items.length+' 条':'') : '未找到匹配的 OE';
  });
  function renderOE(results,items) {
    results.replaceChildren();
    for(const item of items){
      const article=document.createElement('article');
      const title=document.createElement('strong');
      title.textContent=item.oe+' · '+item.name;
      article.append(title);
      if (item.hasImage) {
        const photo=document.createElement('img');
        photo.src='/api/automotive/oe/image?'+new URLSearchParams({oe:item.oe});
        photo.alt=item.oe+' 适配资料图片';
        photo.loading='lazy';
        article.append(photo);
      }
      for(const text of [item.fitment,item.notes]){
        if(!text)continue;
        const paragraph=document.createElement('p');
        paragraph.textContent=text;
        article.append(paragraph);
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
          if(search.form.elements.q.value.trim())search.form.requestSubmit();
          await loadSavedOE();
        }catch(error){
          savedStatus.textContent=error.message;
        }finally{
          remove.disabled=false;
        }
      };
      actions.append(edit,remove);
      article.append(actions);
      results.append(article);
    }
  }
  function showDirectory(record){
    const root=document.getElementById('automotive-sku-directory');
    const parts=record.parts || record.oeList.map(oe=>({oe,quantity:1}));
    const heading=document.createElement('h3');
    heading.textContent=record.sku+' 适配车型目录';
    const details=document.createElement('p');
    details.textContent='套装明细：'+parts.length+' 种 / '+parts.reduce((n,item)=>n+item.quantity,0)+' 件';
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
        oeQueryOpen=true;
        if(location.hash==='#automotive/oe-entry')showOETab(true);
      };
      item.insertCell().append(link);
      item.insertCell().textContent=(record.partNames?.[part.oe]||'')+(part.main?'（主配件）':'');
      item.insertCell().textContent=part.quantity;
    }
    const backend=document.createElement('p');
    backend.textContent=record.backendOe?.length?'后台专用 OE：'+record.backendOe.join('、'):'';
    const commonTitle=document.createElement('h4');
    commonTitle.textContent='套装共同适配车型';
    const common=document.createElement('ul');
    const rows=record.common?.rows || [];
    const missing=record.common?.missing || [];
    for(const row of rows){
      const item=document.createElement('li');
      item.textContent=row.label+'　'+(row.to===null?row.from+'–开放':row.from===row.to?row.from:row.from+'–'+row.to);
      common.append(item);
    }
    const coverage=document.createElement('p');
    coverage.textContent='参与件号：'+parts.map(item=>item.oe).join('、')+(missing.length?'。待整理年份资料：'+missing.join('、'):rows.length?'。共 '+rows.length+' 条。':'。没有共同适配。');
    const navigation=document.createElement('nav');
    const content=document.createElement('div');
    content.className='sku-directory-content';
    let current=0;
    function option(label,render) {
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label;
      button.onclick=()=>{
        for(const sibling of navigation.children)sibling.setAttribute('aria-pressed',String(sibling===button));
        render(++current);
      };
      navigation.append(button);
      return button;
    }
    const first=option('套装明细',()=>{
      const title=document.createElement('h3');
      title.textContent='套装明细';
      content.replaceChildren(title,details,list,backend);
    });
    for(const oe of new Set([...parts.map(part=>part.oe),...(record.backendOe||[])])){
      option(oe+' · 适配明细',async token=>{
        content.textContent='正在读取 OE '+oe+'…';
        try{
          const {item}=await request('oe',{oe});
          if(token!==current)return;
          const title=document.createElement('h3');
          title.textContent=oe+(item?' · '+item.name:'');
          const notes=document.createElement('p');
          notes.textContent=item?.fitment||'暂无适配资料';
          content.replaceChildren(title,notes);
        }catch(error){if(token===current)content.textContent=error.message;}
      });
    }
    option('套装共同适配车型',()=>content.replaceChildren(commonTitle,coverage,common));
    const layout=document.createElement('div');
    layout.className='sku-directory-layout';
    layout.append(navigation,content);
    root.replaceChildren(heading,layout);
    first.click();
  }
  const directoryTab=document.getElementById('sku-directory-tab');
  const editorTab=document.getElementById('sku-editor-tab');
  function showSkuTab(showDirectory) {
    editorTab.setAttribute('aria-pressed',String(!showDirectory));
    directoryTab.setAttribute('aria-pressed',String(showDirectory));
    document.getElementById('sku-editor').hidden=showDirectory;
    document.getElementById('automotive-sku-directory').hidden=!showDirectory;
  }
  directoryTab.onclick=()=>showSkuTab(true);
  editorTab.onclick=()=>showSkuTab(false);
  const skuRows=document.getElementById('sku-oe-rows');
  const skuCount=document.getElementById('sku-oe-count');
  const skuCards=document.getElementById('sku-oe-cards');
  const skuSkill=document.getElementById('sku-fitment-skill');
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
      const skill=skuSkill.value;
      if(!instructions&&!skill)throw new Error('请选择 Skill 或填写整理指令');
      status.textContent='正在整理…';
      const result=await request('oe/fitment',null,{oe,fitment,instructions,skill});
      if(fields.fitment.value!==fitment || (fields.useInstructions.checked?fields.instructions.value.trim():'')!==instructions || (!instructions&&skuSkill.value!==skill))throw new Error('资料已变化，请重新整理。');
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
      oeList:parts.map(row=>row.oe+'*'+row.quantity).join('\n'),
      mainOe:parts.filter(row=>row.main).map(row=>row.oe).join(','),
      backendOe:rows.filter(row=>row.backend).map(row=>row.oe).join(','),
      image:await skuPhoto.value(),
    });
    skuPhoto.restore(record.sku,record.hasImage);
    showDirectory(record);
    return '已保存 SKU '+record.sku;
  });
  const skuPhoto = imageInput('sku',sku.form);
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
    const skill=skuSkill.value;
    if(!instructions&&!skill)throw new Error('请选择 Skill 或填写整理指令');
    const result=await request('oe/fitment',null,{sku:input.sku,fitment:input.fitment,instructions,skill});
    const fields=form.elements;
    const currentInstructions=fields.useInstructions.checked?fields.instructions.value.trim():'';
    if(fields.sku.value!==input.sku||fields.fitment.value!==input.fitment||instructions!==currentInstructions||(!instructions&&skuSkill.value!==skill))throw new Error('资料已变化，请重新整理。');
    fields.fitment.value=result.fitment;
    return '整理完成，请核对后保存 SKU。';
  });
  document.getElementById('automotive-sku-load').onclick = () => {
    if(!sku.form.elements.sku.reportValidity())return;
    sku.execute(async (input,form) => {
      const entry = await request('sku',{sku:input.sku});
      form.elements.name.value=entry.name;
      const parts=entry.parts || entry.oeList.map(oe=>({oe,quantity:1}));
      const rows=[...parts,...(entry.backendOe || []).map(oe=>({oe,backend:true}))];
      skuRows.replaceChildren();
      skuCount.max=Math.max(30,rows.length);
      for(const row of rows)addSkuRow(row);
      if(!rows.length)addSkuRow();
      syncSkuCount();
      form.elements.notes.value=entry.notes;
      form.elements.fitment.value=entry.fitment??'';
      form.elements.showFitment.checked=Boolean(entry.fitment);
      form.elements.showNotes.checked=Boolean(entry.notes);
      form.elements.useInstructions.checked=false;
      form.elements.instructions.value='';
      for(const name of ['showFitment','showNotes','useInstructions'])form.elements[name].onchange();
      form.elements.series.value=entry.series??'';
      form.elements.launchCycle.value=entry.launchCycle??'';
      skuPhoto.restore(entry.sku,entry.hasImage);
      showDirectory(entry);
      return '已读取 SKU '+entry.sku;
    });
  };
  if(location.hash.startsWith('#automotive/'))window.showAutomotivePage(location.hash.split('/')[1]);
})();
