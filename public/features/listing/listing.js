(() => {
  const form = document.getElementById('listing-form');
  const status = document.getElementById('listing-status');
  const contents = document.getElementById('listing-copy');
  const files = document.getElementById('listing-files');
  const workspaceDrafts = new Map([['attachment',new Map()], ['manual',new Map()], ['library',new Map()]]);
  let products = workspaceDrafts.get('attachment');
  let selected;
  let page = 'menu';
  let generating = false;
  let attachmentBatch = [];
  let selectedSkill = '';
  let manualSkill = '';
  const selections = new Map();
  const menu = document.getElementById('listing-menu');
  const entryPage = document.getElementById('listing-entry');
  const libraryPage = document.getElementById('listing-library');
  const preview = document.getElementById('listing-preview');
  const uploadPanel = document.getElementById('listing-attachment-input');
  const settings = document.getElementById('listing-settings');
  const skillOptions = document.getElementById('listing-skill-options');
  const skillForm = document.getElementById('listing-skill-form');
  const skillStatus = document.getElementById('listing-skill-status');
  const skillApply = skillForm.querySelector('button');
  let skillRequest = 0;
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
  const dialog = document.getElementById('listing-chat');
  const chatLog = document.getElementById('listing-chat-log');
  const chatForm = document.getElementById('listing-chat-form');
  const chatSubmit = chatForm.querySelector('button[type=submit]');
  const fieldSelect = document.getElementById('listing-chat-field');
  const messages = new Map();
  let chatSku;

  function node(tag, text) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function field(parent, label, item) {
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
    parent.append(button, node('p', item.zh));
  }
  function documentFor(entry, interactive = false) {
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
    const title = group('标题');
    field(title, '标题第 1 段 · 主标题', draft.main);
    field(title, '标题第 2 段 · 商品亮点', draft.subtitle);
    const bullets = group('五点');
    draft.bullets.forEach((item, i) => field(bullets, '五点 ' + (i + 1), item));
    field(group('长描述'), '长描述', draft.description);
    if (draft.qa.length) {
      const qa = group('QA');
      qa.append(node('p', '候选 · 待审核'));
      draft.qa.forEach((item, i) => {
        field(qa, 'QA ' + (i + 1), item);
        qa.append(node('p', item.review));
      });
    }
    if (draft.st) field(group('后台搜索词'), '后台搜索词', {text: draft.st, zh: '目标站点后台搜索字段'});
    if (draft.variant || input.variant) field(group('变体名称'), '变体名称', {text: draft.variant || input.variant, zh: ''});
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
      show(0);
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
  function render() {
    const entry = products.get(selected);
    preview.hidden = page === 'menu';
    if (!entry) {
      contents.replaceChildren(node('p',page === 'library' ? '选择一个 SKU 查看详情。' : '生成后在这里预览。'));
      files.hidden = true;
      if(page==='attachment')document.dispatchEvent(new CustomEvent('listing-attachment-selection'));
      return;
    }
    contents.replaceChildren(documentFor(entry, true));
    if (page === 'attachment') {
      const switcher = node('div');
      switcher.className = 'listing-batch-switch';
      for (const sku of orderedAttachmentSkus()) {
        const item = products.get(sku);
        const button = node('button',sku+(item.input.parent ? ' · 父体' : ''));
        button.type = 'button';
        button.setAttribute('aria-pressed',String(sku===selected));
        button.onclick=()=>{selected=sku;selections.set(page,sku);render();};
        switcher.append(button);
      }
      if (switcher.children.length>1) contents.prepend(switcher);
      document.dispatchEvent(new CustomEvent('listing-attachment-selection',{detail:{sku:selected}}));
      const metadata = document.getElementById('listing-attachment-meta');
      metadata.replaceChildren(...[['站点',entry.input.market],['SKU',entry.input.sku],
        ['语言',entry.input.language],['变体名称',entry.draft.variant || entry.input.variant || '—']]
        .flatMap(([label,value])=>[node('dt', label),node('dd',value)]));
    }
    files.hidden = false;
    save.disabled = Boolean(products.get(selected).updatedAt);
    save.textContent = save.disabled ? '当前 SKU 已保存' : '保存当前 SKU';
    document.getElementById('listing-download').textContent = page === 'attachment' && attachmentBatch.length>1 ? '下载本批 Listing' : '下载双语 Listing';
    document.getElementById('listing-download-images').disabled = !products.get(selected).draft.images.length;
  }
  function showMessages() {
    chatLog.replaceChildren(...(messages.get(chatSku) || []).map(text => node('p', text)));
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  function addMessage(sku, text) {
    if (!messages.has(sku)) messages.set(sku, []);
    messages.get(sku).push(text);
    if (chatSku === sku) showMessages();
  }
  document.getElementById('listing-open-chat').onclick = () => {
    chatSku = selected;
    const entry = products.get(chatSku);
    document.getElementById('listing-chat-title').textContent = 'AI 修改对话 · ' + chatSku;
    for (const option of fieldSelect.options) {
      option.disabled = (entry.input.parent && ['qa','st','images','variant'].includes(option.value))
        || (option.value === 'st' && Boolean(entry.input.backendOe?.length));
    }
    if (fieldSelect.selectedOptions[0]?.disabled) fieldSelect.value = 'main';
    showMessages();
    dialog.showModal();
  };
  document.getElementById('listing-close-chat').onclick = () => dialog.close();
  chatForm.onsubmit = async event => {
    event.preventDefault();
    const sku = chatSku;
    const entry = products.get(sku);
    const drafts = products;
    const {field, instruction} = Object.fromEntries(new FormData(chatForm));
    if (!instruction.trim()) return;
    chatSubmit.disabled = true;
    addMessage(sku, '你 · ' + fieldSelect.selectedOptions[0].textContent + '\n' + instruction);
    try {
      const response = await apiFetch('/api/listing/revise', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({input:entry.input, draft:entry.draft, field, instruction}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '修改失败');
      if (drafts.get(sku) !== entry) throw new Error('当前 SKU 稿件已变化，请重新发送');
      drafts.set(sku, {input:{...entry.input, variant:result.draft.variant}, draft:result.draft});
      const changed = result.draft[field];
      const preview = Array.isArray(changed)
        ? changed.map((item, index) => (index + 1) + '. ' + [item.name, item.text, item.zh, item.layout].filter(Boolean).join('\n')).join('\n\n')
        : typeof changed === 'string' ? changed : changed.text + '\n' + changed.zh;
      addMessage(sku, 'AI · 修改后预览\n' + preview);
      chatForm.elements.namedItem('instruction').value = '';
      if (products === drafts && selected === sku) {
        render();
        status.textContent = 'AI 修订已更新到预览。确认后可保存当前 SKU。';
      }
    } catch (error) {
      addMessage(sku, '修改未应用 · ' + error.message);
    } finally {
      chatSubmit.disabled = false;
    }
  };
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
      if (!entry || entry.updatedAt) {
        const result = await requestLibrary('?' + new URLSearchParams({sku}));
        if (sequence !== openSequence) return;
        const current = products.get(sku);
        if (!current || current.updatedAt) products.set(sku, result);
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
      for (const item of result.items) {
        const row = node('div');
        row.className = 'listing-library-row';
        const button = node('button', item.sku);
        button.type = 'button';
        button.onclick = () => openRecord(item.sku);
        button.setAttribute('aria-pressed',String(item.sku === selected));
        row.append(button, node('span', item.variant ? item.variant + ' · ' + item.title : item.title),
          node('small', new Date(item.updatedAt).toLocaleString()));
        searchResults.append(row);
      }
      searchStatus.textContent = result.total ? '共 ' + result.total + ' 条 · 第 ' + (pageOffset / 25 + 1) + ' 页' : '没有匹配的已保存稿件';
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
  save.onclick = async () => {
    const sku = selected;
    const entry = products.get(sku);
    const drafts = products;
    if (!entry || entry.updatedAt) return;
    save.disabled = true;
    try {
      const stored = await requestLibrary('', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify(entry),
      });
      if (drafts.get(sku) === entry) drafts.set(sku, stored);
      if (products === drafts) status.textContent = sku + ' 已保存';
      if (page === 'library') searchLibrary();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      render();
    }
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
  async function generate(payload, source) {
    if (generating) throw new Error('正在生成，请等待当前请求结束');
    generating = true;
    try {
      const response = await apiFetch('/api/listing/generate', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '生成失败');
      workspaceDrafts.get(source).set(result.sku, {input:result.input, draft:result.draft});
      selections.set(source,result.sku);
      if (page === source) {
        selected = result.sku;
        render();
        status.textContent = '预览已生成，确认后可保存当前 SKU。';
      }
    } finally {
      generating = false;
    }
  }
  const manualFields=document.getElementById('listing-manual-fields');
  const manualInstructions=document.getElementById('listing-generation-instructions');
  const skuFitmentOption=document.getElementById('listing-sku-fitment-option');
  form.elements.useInstructions.onchange=()=>{
    const enabled=form.elements.useInstructions.checked;
    manualInstructions.hidden=!enabled;
    form.elements.instructions.disabled=!enabled;
  };
  const skuLookupStatus=document.getElementById('listing-automotive-sku');
  let skuLookupRequest=0;
  function syncManualMode() {
    const automotive=form.elements.mode.value==='automotive_oe';
    manualFields.hidden=automotive;
    for(const field of manualFields.querySelectorAll('textarea'))field.disabled=automotive;
    skuLookupStatus.hidden=!automotive;
    skuFitmentOption.hidden=!automotive;
    form.elements.useSkuFitment.disabled=!automotive;
    return automotive;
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
    const submit = form.querySelector('button[type=submit]');
    const input = Object.fromEntries(new FormData(form));
    delete input.useInstructions;
    input.parent = input.parent === 'on';
    input.useSkuFitment = input.useSkuFitment === 'on';
    input.skill = manualSkill;
    if(input.mode==='automotive_oe')input.source='automotive_sku';
    submit.disabled = true;
    status.textContent = '正在生成 Listing…';
    try {await generate(input,'manual');}
    catch (error) {status.textContent = error.message;}
    finally {submit.disabled = false;}
  };
  window.currentAttachmentSku = () => page === 'attachment' ? selected : undefined;
  window.generateListingFromAttachment = async (attachment,onEvent) => {
    if (generating) throw new Error('正在生成，请等待当前请求结束');
    generating = true;
    const received = [];
    const drafts = workspaceDrafts.get('attachment');
    let terminal;
    function receive(event) {
      if(event.type==='draft'){
        const {sku,input,draft} = event.result;
        drafts.set(sku,{input,draft});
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
        body:JSON.stringify({attachment:{...attachment,skill:selectedSkill}}),
      });
      if(!response.ok)throw new Error((await response.json()).error || '生成失败');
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
  settings.addEventListener('toggle',async () => {
    const request = ++skillRequest;
    if (!settings.open) return;
    skillOptions.replaceChildren();
    skillApply.disabled = true;
    skillStatus.textContent = '正在读取 skll 库…';
    try {
      const response = await apiFetch('/api/skills', {cache:'no-store'});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (request !== skillRequest || !settings.open) return;
      const available = result.items;
      const current = (page === 'manual' ? manualSkill : selectedSkill) || 'amazon-listing-workflow';
      for (const item of available) {
        const option = node('label');
        option.className = 'listing-skill-option';
        const radio = node('input');
        radio.type = 'radio';
        radio.name = 'skill';
        radio.value = item.name;
        radio.required = true;
        radio.checked = item.name === current;
        const text = node('span');
        text.append(node('strong', item.name));
        if (item.purpose && item.purpose !== item.name) {
          const purpose = node('small', item.purpose);
          purpose.title = item.purpose;
          text.append(purpose);
        }
        option.append(radio,text);
        skillOptions.append(option);
      }
      skillStatus.textContent = available.length ? '' : 'skll 库暂无技能，请先导入或同步。';
      skillApply.disabled = !skillOptions.querySelector(':checked');
    } catch(error) {
      if (request === skillRequest) skillStatus.textContent = error.message || '无法载入 skill 列表';
    }
  });
  skillOptions.onchange = () => {skillApply.disabled = !skillOptions.querySelector(':checked');};
  document.addEventListener('pointerdown', event => {
    if (settings.open && !settings.contains(event.target)) settings.open = false;
  });
  settings.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !settings.open) return;
    settings.open = false;
    settings.querySelector('summary').focus();
  });
  skillForm.onsubmit = event => {
    event.preventDefault();
    const name = new FormData(skillForm).get('skill');
    if (!name || skillApply.disabled) return;
    if(page === 'manual')manualSkill = name;
    else selectedSkill = name;
    settings.open = false;
    settings.querySelector('summary').focus();
    status.textContent = '下一次'+(page === 'manual'?'填写信息生成':'附件生成')+'调用：'+name;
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
