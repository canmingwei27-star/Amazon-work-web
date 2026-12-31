(() => {
  const form = document.getElementById('listing-form');
  const brandField = form.elements.brand;
  const brandStatus = document.getElementById('listing-brand-status');
  let brandEdited=false, brandPending, brandSaving=false;
  async function requestBrand(options){
    const response=await apiFetch('/api/listing/preferences',options);
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'无法读取或保存品牌');
    return data.brand;
  }
  requestBrand().then(brand=>{if(!brandEdited)brandField.value=brand;}).catch(error=>{
    if(!brandEdited){brandStatus.textContent=error.message;brandStatus.hidden=false;}
  });
  async function saveBrand(){
    if(brandSaving)return;
    brandSaving=true;
    while(brandPending!==undefined){
      const brand=brandPending;
      brandPending=undefined;
      try{
        await requestBrand({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brand})});
        brandStatus.hidden=true;
      }catch(error){
        brandStatus.textContent='品牌未保存。'+error.message;
        brandStatus.hidden=false;
      }
    }
    brandSaving=false;
  }
  brandField.addEventListener('input',()=>{
    brandEdited=true;
    brandPending=brandField.value.trim();
    saveBrand();
  });
  const status = document.getElementById('listing-status');
  const contents = document.getElementById('listing-copy');
  const files = document.getElementById('listing-files');
  const workspaceDrafts = new Map([['attachment',new Map()], ['manual',new Map()], ['library',new Map()]]);
  let products = workspaceDrafts.get('attachment');
  let selected;
  let page = 'menu';
  let generating = false;
  let attachmentBatch = [];
  const selections = new Map();
  const menu = document.getElementById('listing-menu');
  const entryPage = document.getElementById('listing-entry');
  const entryWorkArea = document.getElementById('listing-work-area');
  const entryInput = document.getElementById('listing-entry-input');
  const entryPreview = document.getElementById('listing-entry-preview');
  const manualSwitch = document.getElementById('listing-manual-switch');
  const showInput = document.getElementById('listing-show-input');
  const showPreview = document.getElementById('listing-show-preview');
  const manualStatus = document.getElementById('listing-manual-status');
  let manualBatch = [];
  const libraryPage = document.getElementById('listing-library');
  const preview = document.getElementById('listing-preview');
  const uploadPanel = document.getElementById('listing-attachment-input');
  const settings = document.getElementById('listing-settings');
  const skillPicker=createSkillPicker(settings,{
    scope:()=>page==='manual'?'listing-manual':'listing-attachment',
    defaults:['amazon-listing-workflow'],
    onApply:name=>{status.textContent='下一次生成调用：'+name;},
  });
  const save = document.getElementById('listing-save');
  const search = document.getElementById('listing-search');
  const searchStatus = document.getElementById('listing-search-status');
  const searchResults = document.getElementById('listing-search-results');
  const previous = document.getElementById('listing-prev');
  const next = document.getElementById('listing-next');
  let pageOffset = 0;
  let activeQuery = '';
  let searchSequence = 0;
  let openSequence = 0;
  const revising=new WeakSet();
  const fieldKey=(field,index)=>index===undefined?field:field+':'+index;

  function node(tag, text) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function field(parent, label, item, revision) {
    parent.append(node('h4', label + ' · ' + Array.from(item.text).length + ' 字符'));
    parent.append(node('pre', item.text));
    const button = node('button', '复制原文');
    button.type = 'button';
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(item.text);
      } catch {
        const area = node('textarea');
        area.value = item.text;
        document.body.append(area);
        area.select();
        const copied = document.execCommand('copy');
        area.remove();
        if (!copied) { button.textContent = '请手动复制'; return; }
      }
      button.textContent = '已复制';
    };
    if(revision) {
      const toggle=node('input');
      toggle.type='checkbox';
      const choice=node('label');
      choice.className='form-toggle listing-revision-toggle';
      choice.append(toggle,'填写修改指令');
      const instruction=node('textarea');
      instruction.maxLength=2000;
      instruction.placeholder='填写本项修改要求';
      instruction.setAttribute('aria-label',label+'修改指令');
      instruction.hidden=true;
      const actions=node('div');
      actions.className='listing-actions';
      const edit=node('button','AI 修改');
      edit.type='button';
      const saveField=node('button','保存修改');
      saveField.type='button';
      saveField.hidden=!revision.entry.pendingFields?.has(fieldKey(revision.field,revision.index));
      const progress=node('p');
      progress.setAttribute('role','status');
      function sync(){
        instruction.hidden=!toggle.checked;
        edit.hidden=!toggle.checked||!instruction.value.trim();
      }
      toggle.onchange=sync;
      instruction.oninput=sync;
      edit.onclick=()=>reviseField(revision,instruction,edit,progress);
      saveField.onclick=()=>saveFieldRevision(revision,saveField,progress);
      sync();
      actions.append(button,edit,saveField);
      parent.append(choice,instruction,actions,progress);
    }else parent.append(button);
    parent.append(node('p',item.zh));
  }
  function documentFor(entry, interactive = false, activeTab = 0) {
    const {input, draft} = entry;
    const doc = node('article');
    doc.className = 'listing-doc';
    doc.append(node('h2', input.sku + (input.parent ? ' · 父体' : '')));
    doc.append(node('p', [input.market, input.language, input.parentSku ? '父体 SKU '+input.parentSku : '',draft.variant || input.variant, input.skill].filter(Boolean).join(' · ')));
    const groups = [];
    function group(label) {
      const panel = node('div');
      groups.push({label,panel});
      return panel;
    }
    function revision(field,index) {
      return interactive && !(field==='st'&&input.backendOe?.length)
        ? {entry,field,index,tab:groups.length-1} : undefined;
    }
    const title = group('标题');
    field(title, '标题第 1 段 · 主标题', draft.main, revision('main'));
    field(title, '标题第 2 段 · 商品亮点', draft.subtitle, revision('subtitle'));
    const bullets = group('五点');
    draft.bullets.forEach((item, i) => field(bullets, '五点 ' + (i + 1), item, revision('bullets',i)));
    field(group('长描述'), '长描述', draft.description, revision('description'));
    if (draft.qa.length) {
      const qa = group('QA');
      qa.append(node('p', '候选 · 待审核'));
      draft.qa.forEach((item, i) => {
        field(qa, 'QA ' + (i + 1), item, revision('qa',i));
        qa.append(node('p', item.review));
      });
    }
    if (draft.st) field(group('后台搜索词'), '后台搜索词', {text: draft.st, zh: '目标站点后台搜索字段'}, revision('st'));
    if (draft.variant || input.variant) field(group('变体名称'), '变体名称', {text: draft.variant || input.variant, zh: ''}, revision('variant'));
    if (interactive) {
      const tabs = node('div');
      tabs.className = 'listing-field-tabs';
      const show = active => groups.forEach(({panel,button},i) => {
        panel.hidden = i !== active;
        button.setAttribute('aria-pressed', String(i === active));
      });
      groups.forEach((item,i) => {
        item.button = node('button', item.label);
        item.button.type = 'button';
        item.button.onclick = () => show(i);
        tabs.append(item.button);
      });
      doc.append(tabs);
      show(activeTab);
    }
    doc.append(...groups.map(item => item.panel));
    const notes = node('details');
    notes.append(node('summary', '分析与复查'), node('p', draft.analysis), node('p', draft.review));
    doc.append(notes);
    return doc;
  }
  function download(name, docs) {
    const body = node('main');
    for (const doc of docs) body.append(doc);
    const script = "document.querySelectorAll('button').forEach(b=>b.onclick=()=>{const t=document.createElement('textarea');t.value=b.previousElementSibling.textContent;document.body.append(t);t.select();b.textContent=document.execCommand('copy')?'已复制':'请手动复制';t.remove()})";
    const page = '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Listing</title><style>body{background:#101b24;color:#f1f6fa;font:16px/1.6 system-ui;margin:24px}main{max-width:1000px;margin:auto}article{background:#192832;padding:20px;margin-bottom:16px;border-radius:16px}pre,p{white-space:pre-wrap;overflow-wrap:anywhere}pre{background:#111b29;padding:12px}button{background:#4868d8;color:white;border:0;padding:8px 12px;border-radius:7px}</style>' + body.outerHTML + '<script>' + script + '</script></html>';
    const url = URL.createObjectURL(new Blob([page], {type:'text/html;charset=utf-8'}));
    const a = node('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function render(activeTab=0) {
    const entry = products.get(selected);
    preview.hidden = page === 'menu';
    if (!entry) {
      contents.replaceChildren(node('p',page === 'library' ? '选择一个 SKU 查看详情。' : '生成后在这里预览。'));
      files.hidden = true;
      if(page==='attachment')document.dispatchEvent(new CustomEvent('listing-attachment-selection'));
      return;
    }
    contents.replaceChildren(documentFor(entry, true, activeTab));
    if (page === 'attachment' || (page === 'manual' && manualBatch.includes(selected))) {
      const switcher = node('div');
      switcher.className = 'listing-batch-switch';
      for (const sku of page === 'manual' ? manualBatch : orderedAttachmentSkus()) {
        const item = products.get(sku);
        const button = node('button',sku+(item.input.parent ? ' · 父体' : ''));
        button.type = 'button';
        button.setAttribute('aria-pressed',String(sku===selected));
        button.onclick=()=>{selected=sku;selections.set(page,sku);render();};
        switcher.append(button);
      }
      if (switcher.children.length>1) contents.prepend(switcher);
    }
    if (page === 'attachment') {
      document.dispatchEvent(new CustomEvent('listing-attachment-selection',{detail:{sku:selected}}));
      const metadata = document.getElementById('listing-attachment-meta');
      metadata.replaceChildren(...[['站点',entry.input.market],['SKU',entry.input.sku],
        ['语言',entry.input.language],['变体名称',entry.draft.variant || entry.input.variant || '—']]
        .flatMap(([label,value])=>[node('dt', label),node('dd',value)]));
    }
    files.hidden = false;
    save.disabled = Boolean(entry.updatedAt&&!entry.pendingFields?.size);
    save.textContent = save.disabled ? '当前 SKU 已保存' : '保存当前 SKU';
    document.getElementById('listing-download').textContent = page === 'attachment' && attachmentBatch.length>1 ? '下载本批 Listing' : '下载双语 Listing';
    document.getElementById('listing-download-images').disabled = !products.get(selected).draft.images.length;
  }
  async function reviseField({entry,field,index,tab},instruction,button,progress) {
    const sku=entry.input.sku;
    const drafts=products;
    if(drafts.get(sku)!==entry)return;
    if(revising.has(entry)){progress.textContent='当前 SKU 正在修改，请稍候。';return;}
    revising.add(entry);
    button.disabled=true;
    progress.textContent='正在修改…';
    try {
      const response=await apiFetch('/api/listing/revise',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({input:entry.input,draft:entry.draft,field,index,instruction:instruction.value.trim()}),
      });
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'修改失败');
      if(drafts.get(sku)!==entry)throw new Error('当前稿件已变化，请重新修改。');
      const pendingFields=new Set(entry.pendingFields);
      pendingFields.add(fieldKey(field,index));
      drafts.set(sku,{...entry,input:{...entry.input,variant:result.draft.variant},draft:result.draft,pendingFields});
      if(products===drafts&&selected===sku){
        render(tab);
        status.textContent='AI 修改已更新到预览，确认后可保存。';
      }
    }catch(error){progress.textContent=error.message;}
    finally{revising.delete(entry);button.disabled=false;}
  }
  async function saveFieldRevision({entry,field,index,tab},button,progress) {
    const sku=entry.input.sku;
    const drafts=products;
    if(drafts.get(sku)!==entry)return;
    if(!entry.updatedAt){progress.textContent='请先保存当前 SKU，再使用单项保存。';return;}
    if(revising.has(entry)){progress.textContent='当前 SKU 正在处理，请稍候。';return;}
    revising.add(entry);
    button.disabled=true;
    progress.textContent='正在保存修改…';
    try{
      const value=index===undefined?entry.draft[field]:entry.draft[field][index];
      const stored=await requestLibrary('',{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({sku,field,index,value,updatedAt:entry.updatedAt})});
      if(drafts.get(sku)!==entry)return;
      const pendingFields=new Set(entry.pendingFields);
      pendingFields.delete(fieldKey(field,index));
      drafts.set(sku,pendingFields.size?{...entry,updatedAt:stored.updatedAt,pendingFields}:stored);
      if(products===drafts&&selected===sku){
        render(tab);
        status.textContent='当前字段已保存。';
        if(page==='library')searchLibrary();
      }
    }catch(error){progress.textContent=error.message;}
    finally{revising.delete(entry);button.disabled=false;}
  }
  async function requestLibrary(query = '', options) {
    const response = await apiFetch('/api/listing/library' + query, options);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Listing 资料库请求失败');
    return result;
  }
  async function openRecord(sku) {
    const sequence = ++openSequence;
    try {
      const entry = products.get(sku);
      if (!entry || (entry.updatedAt&&!entry.pendingFields?.size)) {
        const result = await requestLibrary('?' + new URLSearchParams({sku}));
        if (sequence !== openSequence) return;
        const current = products.get(sku);
        if (!current || (current.updatedAt&&!current.pendingFields?.size)) products.set(sku, result);
      }
      if (sequence !== openSequence) return;
      selected = sku;
      selections.set('library',sku);
      render();
      status.textContent = products.get(sku).updatedAt ? '已打开保存的 Listing' : '当前显示该 SKU 尚未保存的预览稿';
      contents.scrollIntoView({block: 'start'});
    } catch (error) {
      if (sequence === openSequence) searchStatus.textContent = error.message;
    }
  }
  async function searchLibrary() {
    const sequence = ++searchSequence;
    searchStatus.textContent = '正在查询…';
    try {
      const params = new URLSearchParams({q: activeQuery, offset: String(pageOffset)});
      const result = await requestLibrary('?' + params);
      if (sequence !== searchSequence) return;
      searchResults.replaceChildren();
      for (const group of result.groups) {
        let container = searchResults;
        if (group.series) {
          container = node('details');
          container.append(node('summary', group.series + ' · ' + group.items.length + ' 个 SKU'));
          container.open = group.items.some(item => item.sku === selected);
          searchResults.append(container);
        }
        for (const item of group.items) {
        const row = node('div');
        row.className = 'listing-library-row';
        const button = node('button', item.sku);
        button.type = 'button';
        button.onclick = () => openRecord(item.sku);
        button.setAttribute('aria-pressed',String(item.sku === selected));
        row.append(button, node('span', item.variant ? item.variant + ' · ' + item.title : item.title),
          node('small', new Date(item.updatedAt).toLocaleString()));
          container.append(row);
        }
      }
      searchStatus.textContent = result.total ? '共 ' + result.skuTotal + ' 条 · 第 ' + (pageOffset / 25 + 1) + ' 页' : '没有匹配的已保存稿件';
      previous.hidden = pageOffset === 0;
      next.hidden = pageOffset + 25 >= result.total;
    } catch (error) {
      if (sequence === searchSequence) searchStatus.textContent = error.message;
    }
  }
  search.onsubmit = event => {
    event.preventDefault();
    activeQuery = new FormData(search).get('query').trim();
    pageOffset = 0;
    searchLibrary();
  };
  previous.onclick = () => {pageOffset = Math.max(0, pageOffset - 25); searchLibrary();};
  next.onclick = () => {pageOffset += 25; searchLibrary();};
  const workbenchReviews=new Map();
  const reviewKey=(source,sku)=>JSON.stringify([source,sku]);
  function publishReviews(){
    const detail=Array.from(workbenchReviews.values(),review=>({
      ...review,saving:revising.has(workspaceDrafts.get(review.source).get(review.sku)),
    }));
    window.dispatchEvent(new CustomEvent('workbench-listing-reviews',{detail}));
  }
  function rememberReview(taskId,source,sku){
    if(!taskId)return;
    const key=reviewKey(source,sku);
    workbenchReviews.delete(key);
    workbenchReviews.set(key,{taskId,source,sku});
    if(workbenchReviews.size>50)workbenchReviews.delete(workbenchReviews.keys().next().value);
    publishReviews();
  }
  window.openWorkbenchListingReview=(taskId,sku)=>{
    const review=Array.from(workbenchReviews.values()).find(item=>item.taskId===taskId&&(!sku||item.sku===sku));
    if(!review)return false;
    selections.set(review.source,review.sku);
    window.dispatchEvent(new CustomEvent('workbench-open-feature',{detail:'listing/'+review.source}));
    if(review.source==='manual')setManualView('preview');
    return true;
  };
  async function saveDraft(drafts,sku,source){
    const entry=drafts.get(sku);
    if (!entry || (entry.updatedAt&&!entry.pendingFields?.size)) return;
    if(revising.has(entry))throw Error('当前 SKU 正在处理，请稍候。');
    revising.add(entry);
    if(products===drafts&&selected===sku)save.disabled=true;
    publishReviews();
    try {
      const stored = await requestLibrary('', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify(entry),
      });
      if (drafts.get(sku) === entry){
        drafts.set(sku,stored);
        workbenchReviews.delete(reviewKey(source,sku));
      }
      if (products === drafts) status.textContent = sku + ' 已保存';
      if (page === 'library') searchLibrary();
    } finally {
      revising.delete(entry);
      publishReviews();
      render();
    }
  }
  window.saveWorkbenchListingReview=(taskId,sku)=>{
    const review=Array.from(workbenchReviews.values()).find(item=>item.taskId===taskId&&item.sku===sku);
    if(!review)throw Error('草稿已保存或不可用');
    return saveDraft(workspaceDrafts.get(review.source),sku,review.source);
  };
  save.onclick = async () => {
    try{await saveDraft(products,selected,page);}
    catch(error){status.textContent=error.message;}
  };
  function orderedAttachmentSkus() {
    return [...attachmentBatch].sort((a,b)=>Number(Boolean(products.get(b)?.input.parent))-Number(Boolean(products.get(a)?.input.parent)));
  }
  document.getElementById('listing-download').onclick = () => {
    const skus = page === 'attachment' && attachmentBatch.length ? orderedAttachmentSkus() : [selected];
    download('Listing.html',skus.map(sku=>documentFor(products.get(sku))));
  };
  document.getElementById('listing-download-images').onclick = () => {
    const entry = products.get(selected);
    const doc = node('article');
    doc.append(node('h2', '九图策划 · ' + entry.input.sku));
    entry.draft.images.forEach((image, i) => {
      field(doc, '图 ' + (i + 1) + ' · ' + image.name, image);
      doc.append(node('p', image.layout));
    });
    download('Image-Plan.html', [doc]);
  };
  function setManualView(view) {
    const manual = page === 'manual';
    const viewing = manual && view === 'preview';
    manualSwitch.hidden = !manual;
    entryWorkArea.classList.toggle('listing-manual-work-area', manual);
    entryInput.hidden = viewing;
    entryPreview.hidden = manual && !viewing;
    showInput.setAttribute('aria-pressed', String(!viewing));
    showPreview.setAttribute('aria-pressed', String(viewing));
  }
  showInput.onclick = () => setManualView('input');
  showPreview.onclick = () => setManualView('preview');

  async function generate(payload, source, workbenchId) {
    if (generating) throw new Error('正在生成，请等待当前请求结束');
    generating = true;
    try {
      const response = await apiFetch('/api/listing/generate', {
        method:'POST', headers:{'Content-Type':'application/json',
          ...(payload.source==='automotive_variants'?{Accept:'application/x-ndjson'}:{}),
          ...(workbenchId?{'X-Workbench-Task':workbenchId}:{})}, body:JSON.stringify(payload),
      });
      const result = response.headers.get('content-type')?.includes('application/x-ndjson')
        ? await readVariantResult(response) : await response.json();
      if (!response.ok) throw new Error(result.error || '生成失败');
      const records = result.records || [result];
      for (const record of records) {
        workspaceDrafts.get(source).set(record.sku, {input:record.input, draft:record.draft});
        rememberReview(response.headers.get('X-AI-Task-Id'),source,record.sku);
      }
      if (source === 'manual') manualBatch = result.records ? records.map(record=>record.sku) : [];
      const sku = records[0].sku;
      selections.set(source,sku);
      if (source === 'manual') manualStatus.textContent = '已生成预览。';
      if (page === source) {
        selected = sku;
        render();
        status.textContent = '预览已生成，确认后可保存当前 SKU。';
        if (source === 'manual') {
          setManualView('preview');
          showPreview.focus();
        }
      }
    } finally {
      generating = false;
    }
  }
  async function readVariantResult(response) {
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer='';
    try {
      for (;;) {
        const {done,value}=await reader.read();
        if(done)throw new Error('连接中断，未收到完整的 Listing 预览。');
        buffer+=value;
        const lines=buffer.split('\n');
        buffer=lines.pop();
        for(const line of lines){
          if(!line.trim())continue;
          const event=JSON.parse(line);
          if(event.type==='done')return event;
          if(event.type==='error')throw new Error(event.message);
          if(event.type==='progress')manualStatus.textContent=
            '正在生成 Listing…（'+event.completed+'/'+event.total+'）';
        }
      }
    } finally {
      await reader.cancel().catch(()=>{});
      reader.releaseLock();
    }
  }
  const manualFields=document.getElementById('listing-manual-fields');
  const productAttributes = document.getElementById('listing-product-attributes');
  const attributeTemplate = document.getElementById('listing-product-attribute-template');
  const addAttribute = document.getElementById('listing-add-product-attribute');
  addAttribute.onclick = () => {
    const row = attributeTemplate.content.firstElementChild.cloneNode(true);
    row.querySelector('button').onclick = () => {
      const fallback = row.nextElementSibling?.querySelector('input') || addAttribute;
      row.remove();
      productAttributes.hidden = !productAttributes.childElementCount;
      fallback.focus();
    };
    productAttributes.append(row);
    productAttributes.hidden = false;
    row.querySelector('input').focus();
  };
  const manualTables = [['keywordTable', 'listing-keyword-table', '关键词库与词根表'],
    ['competitorTable', 'listing-competitor-table', '竞品信息表']].map(([key, id, label]) => {
    const control = document.getElementById(id);
    const feedback = document.getElementById(id + '-status');
    const hint = feedback.textContent;
    control.onchange = () => {
      feedback.textContent = control.files[0] ? '生成时读取所选表格。' : hint;
    };
    return {key, control, feedback, label};
  });
  window.useKeywordsInListing=file=>{
    const {control,feedback}=manualTables[0];
    if(control.files.length&&!confirm('替换 Listing 已选的关键词表？'))return;
    const transfer=new DataTransfer();
    transfer.items.add(file);
    control.files=transfer.files;
    window.dispatchEvent(new CustomEvent('workbench-open-feature',{detail:'listing/manual'}));
    form.elements.mode.value='standard';
    form.elements.mode.dispatchEvent(new Event('change'));
    feedback.textContent='已带入关键词分类结果：'+file.name;
    control.focus();
  };
  const manualInstructions=document.getElementById('listing-generation-instructions');
  const skuFitmentOption=document.getElementById('listing-sku-fitment-option');
  form.elements.useInstructions.onchange=()=>{
    const enabled=form.elements.useInstructions.checked;
    manualInstructions.hidden=!enabled;
    form.elements.instructions.disabled=!enabled;
  };
  const skuLookupStatus=document.getElementById('listing-automotive-sku');
  const variantToggle=document.getElementById('listing-use-variants');
  const variantFields=document.getElementById('listing-variant-fields');
  const variantParent=document.getElementById('listing-variant-parent');
  const variantQuery=document.getElementById('listing-variant-query');
  const variantResults=document.getElementById('listing-variant-results');
  const variantSelected=document.getElementById('listing-variant-selected');
  const variantStatus=document.getElementById('listing-variant-status');
  const variantNext=document.getElementById('listing-variant-next');
  const variantSeries=document.getElementById('listing-variant-series');
  const chosenSkus=new Map();
  let searchPage=1, searchedQuery='', searchRequest=0, variantItems=[];
  function renderVariantChoices(){
    variantSelected.replaceChildren(...Array.from(chosenSkus.keys(),sku=>{
      const remove=node('button',sku+' ×');
      remove.type='button';
      remove.setAttribute('aria-label','移除 '+sku);
      remove.onclick=()=>{chosenSkus.delete(sku);renderVariantChoices();variantQuery.focus();};
      return remove;
    }));
    const visibleItems=variantItems.filter(item=>!variantSeries.value||item.series===variantSeries.value);
    variantResults.replaceChildren(...visibleItems.map(item=>{
      const label=node('label');
      label.className='form-toggle';
      const checkbox=node('input');
      checkbox.type='checkbox';
      checkbox.checked=chosenSkus.has(item.sku);
      checkbox.disabled=!checkbox.checked&&(chosenSkus.size>=8||
        [...chosenSkus.values()].some(series=>(series||item.series)&&item.series!==series));
      checkbox.onchange=()=>{
        if(checkbox.checked)chosenSkus.set(item.sku,item.series||'');
        else chosenSkus.delete(item.sku);
        renderVariantChoices();
        [...variantResults.querySelectorAll('input')][visibleItems.indexOf(item)]?.focus();
      };
      label.append(checkbox,[item.sku,item.name,item.series].filter(Boolean).join(' · '));
      return label;
    }));
    variantStatus.textContent='已选 '+chosenSkus.size+' 个子体（需要 2–8 个）';
  }
  async function searchVariants(query, number){
    const token=++searchRequest;
    variantNext.hidden=true;
    variantStatus.textContent='正在搜索套装…';
    try{
      const response=await apiFetch('/api/automotive/sku?'+new URLSearchParams({q:query,page:number}));
      const result=await response.json();
      if(token!==searchRequest)return;
      if(!response.ok)throw Error(result.error||'搜索套装失败');
      searchedQuery=query;
      variantItems=result.items;
      const series=[...new Set(variantItems.map(item=>item.series).filter(Boolean))];
      const previous=variantSeries.value;
      variantSeries.replaceChildren(new Option('所有匹配系列',''),...series.map(value=>new Option(value,value)));
      if(series.includes(previous))variantSeries.value=previous;
      document.getElementById('listing-variant-series-field').hidden=!series.length;
      searchPage=number;
      renderVariantChoices();
      if(!variantItems.length)variantStatus.textContent='没有匹配的套装 SKU。';
      variantNext.hidden=number*result.size>=result.total;
    }catch(error){if(token===searchRequest)variantStatus.textContent=error.message;}
  }
  document.getElementById('listing-variant-search').onclick=()=>searchVariants(variantQuery.value.trim(),1);
  variantNext.onclick=()=>searchVariants(searchedQuery,searchPage+1);
  variantSeries.onchange=renderVariantChoices;
  variantQuery.onkeydown=event=>{
    if(event.key==='Enter'){event.preventDefault();searchVariants(variantQuery.value.trim(),1);}
  };
  variantToggle.onchange=()=>{
    lookupManualSku();
    if(variantToggle.checked&&!variantItems.length)searchVariants('',1);
  };
  let skuLookupRequest=0;
  function syncManualMode() {
    const automotive=form.elements.mode.value==='automotive_oe';
    manualFields.hidden=automotive;
    for(const field of manualFields.querySelectorAll('input, textarea'))field.disabled=automotive;
    const variants=automotive&&variantToggle.checked;
    document.getElementById('listing-variant-option').hidden=!automotive;
    variantFields.hidden=!variants;
    variantParent.required=variants;
    form.elements.sku.disabled=variants;
    form.elements.sku.closest('label').hidden=variants;
    form.elements.parent.disabled=variants;
    form.elements.parent.closest('label').hidden=variants;
    skuLookupStatus.hidden=!automotive||variants;
    skuFitmentOption.hidden=!automotive;
    form.elements.useSkuFitment.disabled=!automotive;
    return automotive&&!variants;
  }
  async function lookupManualSku() {
    const token=++skuLookupRequest;
    if(!syncManualMode())return;
    const sku=form.elements.sku.value.trim();
    skuLookupStatus.textContent=sku?'正在读取汽配 SKU…':'输入 SKU 后自动读取汽配资料。';
    if(!sku)return;
    try {
      const response=await apiFetch('/api/automotive/sku?'+new URLSearchParams({sku}));
      const item=await response.json();
      if(token!==skuLookupRequest)return;
      if(!response.ok)throw new Error(response.status===404?'汽配库中没有这个 SKU，请先在汽配模块保存。':item.error||'读取 SKU 失败');
      skuLookupStatus.textContent='已读取 '+item.sku+(item.name?' · '+item.name:'')+' · '+item.oeList.length+' 种配件';
    }catch(error){if(token===skuLookupRequest)skuLookupStatus.textContent=error.message;}
  }
  form.elements.mode.onchange=lookupManualSku;
  form.elements.sku.onchange=lookupManualSku;
  form.elements.sku.oninput=()=>{
    skuLookupRequest++;
    if(syncManualMode())skuLookupStatus.textContent='输完 SKU 后自动读取汽配资料。';
  };
  syncManualMode();
  form.onsubmit = async event => {
    event.preventDefault();
    const workbenchId=form.dataset.workbenchTask;
    delete form.dataset.workbenchTask;
    const submit = form.querySelector('button[type=submit]');
    const formData = new FormData(form);
    const input = Object.fromEntries(formData);
    delete input.useInstructions;
    input.parent = input.parent === 'on';
    input.useSkuFitment = input.useSkuFitment === 'on';
    if(input.mode==='automotive_oe')input.source='automotive_sku';
    submit.disabled = true;
    manualStatus.textContent = '正在生成 Listing…';
    try {
      if (input.mode==='automotive_oe' && variantToggle.checked) {
        if(chosenSkus.size<2)throw Error('请至少选择两个子体 SKU');
        input.source='automotive_variants';
        input.skus=[...chosenSkus.keys()];
        input.series=[...chosenSkus.values()].find(Boolean)||'';
        input.parentSku=variantParent.value.trim();
      }
      if (input.mode === 'standard') {
        const fields = [['productName', '产品名称'], ['productCategory', '商品类目'],
          ['productFeatures', '核心功能'], ['productAudience', '适用对象'], ['productUsage', '使用场景'],
          ['productSpecs', '规格与属性'], ['productPackage', '包装内容'],
          ['productLimits', '不支持的功能与使用限制'], ['facts', '粘贴的本品资料']];
        const facts = fields.flatMap(([key, label]) => {
          const value = input[key]?.trim();
          delete input[key];
          return value ? [label + '：' + value] : [];
        });
        const names = formData.getAll('attributeName');
        const values = formData.getAll('attributeValue');
        delete input.attributeName;
        delete input.attributeValue;
        for (const [index, rawName] of names.entries()) {
          const name = rawName.trim();
          const value = values[index].trim();
          if (!name && !value) continue;
          if (!name || !value) throw new Error('请补全自定义属性的名称和属性值');
          facts.push('自定义属性 · ' + name + '：' + value);
        }
        input.facts = facts.join('\n');
        if (!input.facts) throw new Error('请填写本品资料，或粘贴已有资料');
        if (input.facts.length > 14000) throw new Error('本品资料合计最多 14,000 字符');
        const selectedTables = manualTables.map(table => ({...table, file: table.control.files[0]}));
        for (const {key, control, file, feedback, label} of selectedTables) {
          if (!file) continue;
          try {
            input[key] = await window.readListingManualTable(file);
            if (file === control.files[0]) {
              feedback.textContent = '表格已读取。';
            }
          } catch (error) {
            const message = label + '：' + (error instanceof RangeError ? '无法识别表格格式' : error.message);
            throw new Error(message);
          }
        }
      }
      input.skill=await skillPicker.getSelection('listing-manual');
      await generate(input,'manual',workbenchId);
    }
    catch (error) {
      manualStatus.textContent = error.message;
      if (page === 'manual') setManualView('input');
    }
    finally {submit.disabled = false;}
  };
  window.currentAttachmentSku = () => page === 'attachment' ? selected : undefined;
  window.generateListingFromAttachment = async (attachment,onEvent) => {
    if (generating) throw new Error('正在生成，请等待当前请求结束');
    generating = true;
    const received = [];
    const drafts = workspaceDrafts.get('attachment');
    let terminal,taskId;
    function receive(event) {
      if(event.type==='draft'){
        const {sku,input,draft} = event.result;
        drafts.set(sku,{input,draft});
        rememberReview(taskId,'attachment',sku);
        if(!received.includes(sku))received.push(sku);
        attachmentBatch=received.slice();
        const previous=selections.get('attachment');
        const active=received.includes(previous)?previous:received[0];
        selections.set('attachment',active);
        if(page==='attachment'){selected=active;render();}
      }
      if(event.type==='done')terminal=event;
      onEvent(event);
    }
    try {
      const response = await apiFetch('/api/listing/generate',{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},
        body:JSON.stringify({attachment:{...attachment,skill:await skillPicker.getSelection('listing-attachment')}}),
      });
      if(!response.ok)throw new Error((await response.json()).error || '生成失败');
      taskId=response.headers.get('X-AI-Task-Id');
      if(!response.headers.get('content-type')?.includes('application/x-ndjson')){
        const result=await response.json();
        receive({type:'draft',result});
        return {completed:1};
      }
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer='';
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        buffer+=value;
        const lines=buffer.split('\n');
        buffer=lines.pop();
        for(const line of lines)if(line.trim())receive(JSON.parse(line));
      }
      if(buffer.trim())receive(JSON.parse(buffer));
      if(!terminal)throw new Error('连接中断，已收到的预览仍可查看');
      return terminal;
    } finally {generating=false;}
  };
  window.showListingPage = route => {
    page = ['attachment','manual','library'].includes(route) ? route : 'menu';
    products = workspaceDrafts.get(page) || workspaceDrafts.get('attachment');
    openSequence++;
    menu.hidden = page !== 'menu';
    entryPage.hidden = !['attachment','manual'].includes(page);
    libraryPage.hidden = page !== 'library';
    uploadPanel.hidden = page !== 'attachment';
    form.hidden = page !== 'manual';
    setManualView('input');
    settings.open = false;
    settings.hidden = entryPage.hidden;
    document.getElementById('listing-entry-title').textContent = page === 'attachment' ? '附件生成' : '填写信息生成';
    selected = selections.get(page);
    if (page === 'library') {
      document.getElementById('listing-library-preview').append(preview);
      searchLibrary();
    } else if (page !== 'menu') {
      document.getElementById('listing-entry-preview').append(preview);
    }
    status.textContent = '';
    render();
  };
  if (location.hash.startsWith('#listing/')) window.showListingPage(location.hash.slice(9));
})();
