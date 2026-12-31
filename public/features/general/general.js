(() => {
  const el=id=>document.getElementById('keyword-'+id);
  const scope='/api/general/keywords/';
  const model=createSkillPicker(el('skill'),{scope:()=> 'general-keywords'});
  const fields=new Map([['产品名称',el('product-name')]]);
  const hints={
    '核心功能':'产品能做什么','适用对象':'人群、动物、设备或型号','使用场景':'例如户外或庭院',
    '规格与属性':'材质、尺寸、容量等','包装内含':'主商品、件数及配件','不支持的功能':'例如不带摄像头','品牌信息':'选填',
  };
  for(const [name,hint] of Object.entries(hints)){
    const label=document.createElement('label'), input=document.createElement('input');
    label.textContent=name;
    Object.assign(input,{placeholder:hint,maxLength:1200});
    label.append(input);
    el('fields').append(label);
    fields.set(name,input);
  }
  let workbook, result, latest, view='classify', inspectRevision=0, running=false, viewing=0;
  let marketLoad, savedMarket, saveQueue=Promise.resolve();
  let libraryItems=[], libraryProduct='', activeRun;
  const draftLabels=new Map();

  async function request(endpoint,data,signal){
    const options=data===undefined?{cache:'no-store'}:{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
    };
    const response=await apiFetch(scope+endpoint,{...options,signal});
    const value=await response.json();
    if(!response.ok)throw Error(value.error||'操作失败，请重试');
    return value;
  }

  function loadMarket(){
    return marketLoad??=request('preference').then(({market})=>{
      savedMarket=market;
      if(!el('market').value)el('market').value=market;
    }).catch(()=>{marketLoad=null;el('market-status').textContent='站点读取失败，可重新输入。';});
  }

  function saveMarket(){
    const market=el('market').value.trim();
    saveQueue=saveQueue.catch(()=>{}).then(async()=>{
      await loadMarket();
      if(market===savedMarket)return;
      try{
        savedMarket=(await request('preference',{market})).market;
        el('market-status').textContent='站点已保存，下次自动沿用。';
      }catch(error){
        el('market-status').textContent='站点保存失败：'+error.message;
      }
    });
    return saveQueue;
  }
  el('market').addEventListener('change',saveMarket);

  window.showGeneralPage=route=>{
    const show=route==='keywords';
    document.getElementById('general-menu').hidden=show||route==='images'||route==='roots';
    document.getElementById('general-keywords').hidden=!show;
    document.getElementById('general-images').hidden=route!=='images';
    document.getElementById('general-roots').hidden=route!=='roots';
    if(show)loadMarket();
  };

  function switchView(next){
    view=next;
    viewing++;
    el('classify-tab').setAttribute('aria-pressed',String(next==='classify'));
    el('library-tab').setAttribute('aria-pressed',String(next==='library'));
    el('form').hidden=next!=='classify';
    el('library').hidden=next!=='library';
    if(next==='library'){
      el('result').hidden=true;
      refreshLibrary(viewing);
    }else if(latest)showResult(latest);
    else el('result').hidden=true;
  }
  el('classify-tab').onclick=()=>switchView('classify');
  el('library-tab').onclick=()=>switchView('library');

  function switchInput(raw){
    el('structured').hidden=raw;
    el('raw-panel').hidden=!raw;
    el('fill').setAttribute('aria-pressed',String(!raw));
    el('raw-tab').setAttribute('aria-pressed',String(raw));
  }
  el('fill').onclick=()=>switchInput(false);
  el('raw-tab').onclick=()=>switchInput(true);

  function addAttribute(name='',value=''){
    const row=document.createElement('div');
    row.className='keyword-custom-row';
    const inputs=[['属性名称',name,60],['属性值',value,1200]].map(([label,text,length])=>{
      const input=document.createElement('input');
      input.setAttribute('aria-label',label);
      Object.assign(input,{placeholder:label,value:text,maxLength:length});
      return input;
    });
    const remove=document.createElement('button');
    Object.assign(remove,{type:'button',textContent:'删除'});
    remove.onclick=()=>{row.remove();el('add').focus();};
    row.append(...inputs,remove);
    el('custom').append(row);
    return inputs[0];
  }
  el('add').onclick=()=>addAttribute().focus();

  function entered(){
    const entries=[...fields].map(([key,input])=>[key,input.value.trim()]);
    for(const row of el('custom').children)entries.push([...row.querySelectorAll('input')].map(input=>input.value.trim()));
    return entries.filter(([key,value])=>key&&value);
  }
  function summary(){return entered().map(([key,value])=>key+'：'+value).join('\n');}
  el('summary').onclick=()=>{
    const content=summary();
    el('summary-output').value=content;
    el('summary-output').hidden=!content;
    el('facts-status').textContent=content?'摘要已生成，可直接复制。':'请先填写产品信息。';
  };

  el('extract').onclick=async()=>{
    const raw=el('raw').value.trim();
    if(!raw){el('facts-status').textContent='请先粘贴产品资料。';return;}
    el('extract').disabled=true;
    el('facts-status').textContent='正在提取产品信息…';
    try{
      const response=await request('extract',{raw});
      let filled=0;
      const conflicts=[];
      for(const [name,value] of response.fields){
        const existing=fields.get(name);
        const custom=[...el('custom').children].find(row=>row.firstElementChild.value.trim()===name);
        const input=existing||custom?.querySelectorAll('input')[1];
        if(input){
          if(!input.value.trim()){input.value=value;filled++;}
          else if(input.value.trim()!==value)conflicts.push(name+'：'+value);
        }else {addAttribute(name,value);filled++;}
      }
      switchInput(false);
      el('facts-status').textContent='已填入 '+filled+' 项。'+(conflicts.length?'已保留手填值。原文提取值：'+conflicts.join('；'):'');
    }catch(error){el('facts-status').textContent=error.message;}
    finally{el('extract').disabled=false;}
  };

  async function choose(file){
    if(!file||running)return;
    const revision=++inspectRevision;
    workbook=null;
    el('sheet-field').hidden=true;
    el('run').disabled=true;
    el('file-status').textContent='正在读取 '+file.name+'…';
    try{
      if(!/\.xlsx$/i.test(file.name)||file.size>5*1024*1024)throw Error('请选择 5 MB 以内的 .xlsx 文件');
      const base64=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.onerror=()=>reject(Error('无法读取文件'));
        reader.readAsDataURL(file);
      });
      const {sheets}=await request('inspect',{file:base64});
      if(revision!==inspectRevision)return;
      workbook={name:file.name,file:base64};
      el('sheet').replaceChildren(...sheets.map(sheet=>new Option(sheet.name+' · '+sheet.rows+' 行',sheet.id)));
      el('sheet-field').hidden=sheets.length<2;
      el('file-status').textContent=file.name+(sheets.length===1?' · '+sheets[0].name:'');
    }catch(error){if(revision===inspectRevision)el('file-status').textContent=error.message;}
    finally{if(revision===inspectRevision)el('run').disabled=false;}
  }

  el('file-button').onclick=()=>el('file').click();
  el('file').onchange=()=>{
    choose(el('file').files[0]);
    el('file').value='';
  };
  el('paste').addEventListener('paste',event=>{
    const file=event.clipboardData?.files[0];
    event.preventDefault();
    if(file)choose(file);
    else el('file-status').textContent='剪贴板未提供 Excel 文件，可以使用「选择文件」。';
  });

  el('form').onsubmit=async event=>{
    event.preventDefault();
    if(running)return;
    const status=el('status');
    if(!workbook){status.textContent='请先选择或粘贴关键词原表。';return;}
    const raw=el('raw').value.trim(), text=summary();
    const facts=[text&&'确认的表单内容（冲突时优先）：\n'+text,raw&&'原始资料：\n'+raw].filter(Boolean).join('\n\n');
    if(!facts){status.textContent='请先填写或粘贴产品信息。';return;}
    running=true;
    el('run').disabled=true;
    el('file-button').disabled=true;
    const product=el('product-name').value.trim();
    const market=el('market').value.trim();
    if(!product||!market){running=false;el('run').disabled=false;el('file-button').disabled=false;status.textContent='请填写产品名称和目标站点。';return;}
    const controller=new AbortController();
    activeRun=controller;
    el('stop').hidden=false;
    const started=Date.now();
    const tick=()=>{status.textContent='正在分类并保存关键词库 · '+Math.floor((Date.now()-started)/1000)+' 秒';};
    tick();
    const timer=setInterval(tick,1000);
    try{
      await saveMarket();
      const skill=await model.getSelection();
      controller.signal.throwIfAborted();
      if(!skill){el('skill').open=true;throw Error('请在右上角 Skill 设置中选择并应用分类 Skill，再开始分类。');}
      latest=await request('classify',{...workbook,sheet:Number(el('sheet').value),market,product,facts,skill},controller.signal);
      const summary='已处理 '+latest.rows+' 行，补译 '+latest.translated+' 行，待确认 '+latest.pending+' 行。';
      status.textContent=summary+(latest.libraryWarning||'已保存到关键词库。');
      if(view==='classify')showResult(latest);
      else refreshLibrary(viewing);
    }catch(error){status.textContent=controller.signal.aborted?'已停止分类。':error.message;}
    finally{clearInterval(timer);activeRun=null;running=false;el('stop').hidden=true;el('run').disabled=false;el('file-button').disabled=false;}
  };

  el('stop').onclick=()=>activeRun?.abort();

  function tableRow(values){
    const tr=document.createElement('tr');
    for(const value of values){
      const td=document.createElement('td');
      if(value instanceof Node)td.append(value);
      else td.textContent=String(value);
      tr.append(td);
    }
    return tr;
  }
  function showResult(data){
    result=data;
    draftLabels.clear();
    el('edit-actions').hidden=view!=='library';
    el('save-labels').disabled=true;
    el('edit-status').textContent='';
    el('result').hidden=false;
    el('result-count').textContent=data.name+' · '+data.rows+' 行 · '+data.pending+' 待确认';
    el('filter').replaceChildren(new Option('全部词性',''),...Object.entries(data.counts).map(([tag,count])=>new Option(tag+' ('+count+')',tag)));
    renderRows();
  }
  function renderRows(){
    const tag=el('filter').value;
    el('preview').replaceChildren(...result.preview.filter(item=>!tag||item.tag===tag).map(item=>{
      if(view!=='library')return tableRow([item.row,item.word,item.translation,item.tag]);
      const select=document.createElement('select');
      select.setAttribute('aria-label','第 '+item.row+' 行词性');
      select.replaceChildren(...Object.keys(result.counts).map(label=>new Option(label,label)));
      select.value=draftLabels.get(item.row)||item.tag;
      select.onchange=()=>{
        if(select.value===item.tag)draftLabels.delete(item.row);
        else draftLabels.set(item.row,select.value);
        el('save-labels').disabled=!draftLabels.size;
        el('edit-status').textContent=draftLabels.size?'待保存 '+draftLabels.size+' 行':'';
      };
      return tableRow([item.row,item.word,item.translation,select]);
    }));
  }
  el('save-labels').onclick=async()=>{
    const id=result.id, revision=viewing;
    el('save-labels').disabled=true;
    el('preview').querySelectorAll('select').forEach(select=>select.disabled=true);
    el('filter').disabled=true;
    try{
      const data=await request('labels',{id,changes:[...draftLabels].map(([row,tag])=>({row,tag}))});
      const current=libraryItems.find(item=>item.id===id);
      if(current)current.pending=data.pending;
      if(latest?.id===id)latest=data;
      if(viewing===revision&&result.id===id){
        renderLibrary();
        showResult(data);
        el('edit-status').textContent='已保存，下载的 Excel 已更新。';
      }
    }catch(error){
      if(viewing===revision){el('edit-status').textContent=error.message;renderRows();el('save-labels').disabled=!draftLabels.size;}
    }finally{el('filter').disabled=false;}
  };
  el('filter').onchange=renderRows;
  function downloadWorkbook(workbook){
    if(!workbook)return;
    const bytes=Uint8Array.fromBase64(workbook.file);
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const link=document.createElement('a');
    link.href=url;
    link.download=workbook.name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  el('download').onclick=()=>downloadWorkbook(result);
  el('use-in-listing').onclick=()=>{
    if(!result?.file)return;
    const bytes=Uint8Array.fromBase64(result.file);
    const file=new File([bytes],result.name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    window.useKeywordsInListing?.(file);
  };

  const roots=id=>document.getElementById('roots-'+id);
  const rootSkill=createSkillPicker(roots('skill'),{scope:()=> 'general-roots',defaults:['amazon-keyword-root-analysis']});
  const rootQueue=[];
  let rootBusy=false;

  function renderRootQueue(){
    roots('queue').hidden=!rootQueue.length;
    roots('run').disabled=rootBusy||rootQueue.some(entry=>entry.loading)||!rootQueue.some(entry=>entry.data&&!entry.result);
    roots('file-button').disabled=roots('library-add').disabled=rootBusy;
    roots('items').replaceChildren(...rootQueue.map((entry,index)=>{
      const tr=document.createElement('tr');
      tr.insertCell().textContent=entry.name;
      const sheetCell=tr.insertCell();
      if(entry.sheets?.length>1){
        const select=document.createElement('select');
        select.setAttribute('aria-label',entry.name+' 的关键词工作表');
        select.replaceChildren(...entry.sheets.map(sheet=>new Option(sheet.name,sheet.id)));
        select.value=entry.data.sheet;
        select.disabled=rootBusy||Boolean(entry.result);
        select.onchange=()=>{entry.data.sheet=Number(select.value);};
        sheetCell.append(select);
      }else sheetCell.textContent=entry.sheets?.[0]?.name??'—';
      tr.insertCell().textContent=entry.status;
      const actions=tr.insertCell();
      if(entry.result){
        const download=document.createElement('button');
        download.type='button';
        download.textContent='下载 Excel';
        download.onclick=()=>downloadWorkbook(entry.result);
        actions.append(download);
      }
      const remove=document.createElement('button');
      remove.type='button';
      remove.textContent='移除';
      remove.disabled=rootBusy;
      remove.onclick=()=>{rootQueue.splice(index,1);renderRootQueue();};
      actions.append(remove);
      return tr;
    }));
  }

  async function addRootWorkbook(name,load){
    const entry={name,loading:true,status:'正在读取工作表…'};
    rootQueue.push(entry);
    renderRootQueue();
    try{
      const file=await load();
      const {sheets}=await request('inspect',{file});
      entry.sheets=sheets;
      entry.data={name,file,sheet:sheets[0].id};
      entry.status='待分析';
    }catch(error){entry.status=error.message;}
    entry.loading=false;
    renderRootQueue();
  }

  function addRootFiles(files){
    if(rootBusy)return;
    for(const file of files)addRootWorkbook(file.name,async()=>{
      if(!/\.xlsx$/i.test(file.name)||file.size>5*1024*1024)throw Error('请选择 5 MB 以内的 .xlsx 文件');
      return new Uint8Array(await file.arrayBuffer()).toBase64();
    });
  }
  roots('file-button').onclick=()=>roots('file').click();
  roots('file').onchange=()=>{
    addRootFiles(roots('file').files);
    roots('file').value='';
  };
  roots('paste').onpaste=event=>{
    event.preventDefault();
    const files=Array.from(event.clipboardData?.files??[]);
    if(files.length)addRootFiles(files);
    else roots('status').textContent='剪贴板里没有 Excel 文件，可点击「选择 Excel」上传。';
  };
  roots('library-button').onclick=async()=>{
    roots('library').hidden=!roots('library').hidden;
    if(roots('library').hidden)return;
    roots('library-add').disabled=true;
    try{
      const {items}=await request('library');
      roots('library-files').replaceChildren(...items.map(item=>{
        const option=new Option(item.product+' · '+item.name,item.id);
        option.dataset.name=item.name;
        return option;
      }));
      roots('status').textContent=items.length?'':'关键词库暂无表格。';
    }catch(error){roots('status').textContent=error.message;}
    finally{roots('library-add').disabled=rootBusy;}
  };
  roots('library-add').onclick=()=>{
    for(const option of roots('library-files').selectedOptions){
      addRootWorkbook(option.dataset.name,async()=>(await request('library?id='+encodeURIComponent(option.value))).file);
    }
    roots('library').hidden=true;
  };
  roots('form').onsubmit=async event=>{
    event.preventDefault();
    if(roots('run').disabled)return;
    rootBusy=true;
    renderRootQueue();
    try{
      const skill=await rootSkill.getSelection();
      if(!skill)throw Error('请先同步 Car-parts 仓库，并选择词根分析 Skill。');
      const facts=roots('facts').value;
      const pending=rootQueue.filter(entry=>entry.data&&!entry.result);
      roots('status').textContent='正在分析 '+pending.length+' 份表格…';
      let next=0;
      async function analyze(){
        while(next<pending.length){
          const entry=pending[next++];
          entry.status='正在分析…';
          renderRootQueue();
          try{
            entry.result=await request('roots',{...entry.data,facts,skill});
            entry.status='已回填 '+entry.result.rootCount+' 条词根';
          }catch(error){entry.status=error.message;}
          renderRootQueue();
        }
      }
      await Promise.all(Array.from({length:Math.min(2,pending.length)},analyze));
      const success=pending.filter(entry=>entry.result).length;
      roots('status').textContent='本批完成 '+success+' / '+pending.length+' 份表格。';
    }catch(error){roots('status').textContent=error.message;}
    finally{rootBusy=false;renderRootQueue();}
  };

  const productName=item=>item.product||'未归档产品';
  const productKey=item=>productName(item).normalize('NFKC').toLocaleLowerCase();

  function renderLibrary(){
    const inProduct=Boolean(libraryProduct);
    el('products').hidden=inProduct;
    el('product-history').hidden=!inProduct;
    el('library-back').hidden=!inProduct;
    el('result').hidden=true;
    const status=el('library-status');
    if(inProduct){
      const items=libraryItems.filter(item=>productKey(item)===libraryProduct);
      el('library-title').textContent=items.length?productName(items[0]):'产品词库';
      status.textContent='共 '+items.length+' 份关键词表。';
      el('library-list').replaceChildren(...items.map(item=>{
        const button=document.createElement('button');
        Object.assign(button,{type:'button',textContent:'查看词库'});
        button.onclick=async()=>{
          const selection=++viewing;
          button.disabled=true;
          try{
            const data=await request('library?'+new URLSearchParams({id:item.id}));
            if(viewing===selection)showResult(data);
          }catch(error){if(viewing===selection)status.textContent=error.message;}
          finally{button.disabled=false;}
        };
        return tableRow([item.name,item.market,item.rows,item.pending,new Date(item.created).toLocaleString(),button]);
      }));
      return;
    }
    const groups=Map.groupBy(libraryItems,productKey);
    el('library-title').textContent='产品列表';
    status.textContent=groups.size?'共 '+groups.size+' 个产品。':'暂无产品词库。分类完成后会自动归档。';
    el('product-list').replaceChildren(...[...groups].map(([key,items])=>{
      const button=document.createElement('button');
      Object.assign(button,{type:'button',textContent:'进入词库'});
      button.onclick=()=>{viewing++;libraryProduct=key;renderLibrary();};
      return tableRow([productName(items[0]),items.length,button]);
    }));
  }
  el('library-back').onclick=()=>{
    viewing++;
    libraryProduct='';
    renderLibrary();
  };

  async function refreshLibrary(revision){
    const status=el('library-status');
    status.textContent='正在读取关键词库…';
    try{
      const {items}=await request('library');
      if(viewing!==revision)return;
      libraryItems=items;
      renderLibrary();
    }catch(error){if(viewing===revision)status.textContent=error.message;}
  }

  let uploadSource, uploadRevision=0;
  const uploadForm=el('library-upload');
  const uploadButton=uploadForm.querySelector('button[type=submit]');
  el('upload-file').onchange=async()=>{
    const revision=++uploadRevision, file=el('upload-file').files[0];
    uploadSource=null;
    el('upload-sheet-field').hidden=true;
    if(!file)return;
    uploadButton.disabled=true;
    el('upload-status').textContent='正在读取工作表…';
    try{
      if(!/\.xlsx$/i.test(file.name)||file.size>5*1024*1024)throw Error('请选择 5 MB 以内的 .xlsx 文件');
      const bytes=new Uint8Array(await file.arrayBuffer());
      const data={file:bytes.toBase64(),name:file.name};
      const {sheets}=await request('inspect',data);
      if(revision!==uploadRevision)return;
      uploadSource=data;
      el('upload-sheet').replaceChildren(...sheets.map(sheet=>new Option(sheet.name,sheet.id)));
      el('upload-sheet-field').hidden=sheets.length<2;
      el('upload-status').textContent='可以上传到词库。';
    }catch(error){if(revision===uploadRevision)el('upload-status').textContent=error.message;}
    finally{if(revision===uploadRevision)uploadButton.disabled=false;}
  };
  uploadForm.onsubmit=async event=>{
    event.preventDefault();
    if(!uploadSource||uploadButton.disabled)return;
    uploadButton.disabled=true;
    el('upload-file').disabled=true;
    el('upload-status').textContent='正在上传到词库…';
    try{
      const data=await request('upload',{...uploadSource,sheet:Number(el('upload-sheet').value),
        product:el('upload-product').value,market:el('upload-market').value});
      uploadForm.reset();
      uploadSource=null;
      el('upload-sheet-field').hidden=true;
      el('upload-status').textContent='已上传 '+data.rows+' 行。';
      if(view==='library'){
        libraryProduct=productKey(data);
        const revision=++viewing;
        await refreshLibrary(revision);
        if(viewing===revision)showResult(data);
      }
    }catch(error){el('upload-status').textContent=error.message;}
    finally{el('upload-file').disabled=false;uploadButton.disabled=false;}
  };
})();
