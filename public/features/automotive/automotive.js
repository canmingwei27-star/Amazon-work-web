(() => {
  const pages = [...document.querySelectorAll('[data-automotive-page]')];
  const menu = document.getElementById('automotive-menu');
  window.showAutomotivePage = route => {
    menu.hidden = pages.some(page=>page.dataset.automotivePage===route);
    for(const page of pages) page.hidden = page.dataset.automotivePage!==route;
    if(route==='oe-entry')loadFitmentSkills();
    if(route==='oe-search') {
      loadSavedOE();
      if(search.form.elements.q.value.trim())search.form.requestSubmit();
    }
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
    const image = await oePhoto.value();
    const saved = await request('oe',null,{...input,image});
    oePhoto.restore(saved.oe,saved.hasImage);
    if(entry.form.elements.oe.readOnly)closeOEEditor();
    return '已保存 OE '+saved.oe;
  });
  const oePhoto = imageInput('oe',entry.form);
  const skill=document.getElementById('oe-fitment-skill');
  const process=document.getElementById('oe-fitment-process');
  const entryStatus=entry.form.querySelector('[role=status]');
  let skillsRequest=0;
  async function loadFitmentSkills(){
    const id=++skillsRequest;
    try{
      const response=await apiFetch('/api/skills',{cache:'no-store'});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      if(id!==skillsRequest)return;
      const previous=skill.value;
      const placeholder=new Option('请选择 skill','');
      placeholder.disabled=true;
      skill.replaceChildren(placeholder,...result.items.map(item=>new Option(item.name,item.name)));
      skill.value=result.items.some(item=>item.name===previous)?previous:
        result.items.some(item=>item.name==='vehicle-fitment-matching')?'vehicle-fitment-matching':'';
      if(!result.items.length)entryStatus.textContent='请先在 skll 库导入技能。';
    }catch(error){if(id===skillsRequest)entryStatus.textContent=error.message;}
  }
  function imageInput(kind,form) {
    const box=document.getElementById(kind+'-image-box');
    const fileInput=document.getElementById(kind+'-image-file');
    const preview=document.getElementById(kind+'-image-preview');
    const clear=document.getElementById(kind+'-image-clear');
    const status=form.querySelector('[role=status]');
    const field=form.elements[kind];
    let current, pending;
    function show(src,canClear=Boolean(src)) {
      if(src)preview.src=src;
      else preview.removeAttribute('src');
      preview.hidden=!src;
      clear.hidden=!canClear;
    }
    function restore(identifier,hasImage) {
      pending=undefined;
      current=undefined;
      if(fileInput)fileInput.value='';
      show(hasImage ? '/api/automotive/'+kind+'/image?'+new URLSearchParams({[kind]:identifier,t:Date.now()}) : '');
    }
    function useImage(file) {
      if(!file)return;
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024) {
        status.textContent='请选择不超过 2 MB 的 PNG、JPEG 或 WebP 图片。';
        return;
      }
      const reader=new FileReader();
      const task=new Promise((resolve,reject)=>{
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error('无法读取图片。'));
      });
      pending=task;
      task.then(data=>{
        if(pending!==task)return;
        current=data;
        show(data);
        status.textContent='图片已就绪，将随 '+kind.toUpperCase()+' 记录保存。';
      },error=>{if(pending===task)status.textContent=error.message;});
      reader.readAsDataURL(file);
    }
    box.onpaste=event=>{
      const file=[...event.clipboardData.files].find(item=>item.type.startsWith('image/'));
      if(file){event.preventDefault();useImage(file);}
    };
    if(fileInput)fileInput.onchange=()=>useImage(fileInput.files[0]);
    clear.onclick=()=>{
      pending=undefined;
      current=null;
      if(fileInput)fileInput.value='';
      show('',true);
      status.textContent='保存后移除图片。';
    };
    field.addEventListener('input',()=>{
      if(current===undefined&&!pending)show('');
    });
    return {value:async()=>pending ? await pending : current,restore};
  }
  process.onclick=()=>entry.execute(async(input,form)=>{
    if(!skill.value)throw new Error('请先选择适配整理 skill');
    const selectedSkill=skill.value;
    const instructions=input.fitmentInstructions;
    const result=await request('oe/fitment',null,{oe:input.oe,fitment:input.fitment,skill:selectedSkill,instructions});
    if(form.elements.fitment.value!==input.fitment || form.elements.oe.value!==input.oe ||
       form.elements.fitmentInstructions.value!==instructions || skill.value!==selectedSkill)throw new Error('资料已变化，请重新整理。');
    form.elements.fitment.value=result.fitment;
    return '已用 '+result.skill+' 整理，请核对后保存。';
  });
  const cancelEdit=document.getElementById('automotive-oe-cancel');
  function closeOEEditor() {
    entry.form.reset();
    entry.form.elements.oe.readOnly=false;
    cancelEdit.hidden=true;
    oePhoto.restore('',false);
    location.hash='#automotive/oe-search';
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
        for(const name of ['oe','name','fitment','notes','series','launchCycle']) {
          entry.form.elements[name].value=item[name]??'';
        }
        entry.form.elements.oe.readOnly=true;
        cancelEdit.hidden=false;
        entryStatus.textContent='';
        oePhoto.restore(item.oe,item.hasImage);
        location.hash='#automotive/oe-entry';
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
    const list=document.createElement('ul');
    for(const part of [...parts].sort((a,b)=>Number(Boolean(b.main))-Number(Boolean(a.main)))){
      const item=document.createElement('li');
      const link=document.createElement('a');
      link.href='#automotive/oe-search';
      link.textContent=part.oe;
      link.onclick=()=>{
        const form=document.getElementById('automotive-oe-search');
        form.elements.q.value=part.oe;
        form.requestSubmit();
      };
      item.append(link,' × '+part.quantity+(part.main?'（主配件）':''));
      list.append(item);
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
    root.replaceChildren(heading,details,list,backend,commonTitle,coverage,common);
  }
  const skuRows=document.getElementById('sku-oe-rows');
  const skuCount=document.getElementById('sku-oe-count');
  function syncSkuCount() {
    skuCount.value=skuRows.children.length;
  }
  function addSkuRow(part={}) {
    const row=document.createElement('div');
    row.className='sku-oe-row';
    row.innerHTML='<input data-oe aria-label="配件 OE" maxlength="60" placeholder="输入 OE">'+
      '<input data-quantity aria-label="数量" type="number" min="1" max="9999" value="1">'+
      '<label><input data-main type="checkbox">主配件</label>'+
      '<label><input data-backend type="checkbox">仅后台搜索词</label>'+
      '<button type="button">移除</button>';
    const oe=row.querySelector('[data-oe]');
    const quantity=row.querySelector('[data-quantity]');
    const main=row.querySelector('[data-main]');
    const backend=row.querySelector('[data-backend]');
    oe.value=part.oe??'';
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
      skuPhoto.restore(entry.sku,entry.hasImage);
      showDirectory(entry);
      return '已读取 SKU '+entry.sku;
    });
  };
  if(location.hash.startsWith('#automotive/'))window.showAutomotivePage(location.hash.split('/')[1]);
})();
