(() => {
  const pages = [...document.querySelectorAll('[data-automotive-page]')];
  const menu = document.getElementById('automotive-menu');
  window.showAutomotivePage = route => {
    menu.hidden = pages.some(page=>page.dataset.automotivePage===route);
    for(const page of pages) page.hidden = page.dataset.automotivePage!==route;
    if(route==='oe-entry')loadFitmentSkills();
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
    const image = fitmentImage;
    const saved = await request('oe',null,{...input,image});
    if (fitmentImage === image) resetImage(undefined);
    return '已保存 OE '+saved.oe;
  });
  const box=document.getElementById('oe-image-box');
  const fileInput=document.getElementById('oe-image-file');
  const preview=document.getElementById('oe-image-preview');
  const clear=document.getElementById('oe-image-clear');
  const skill=document.getElementById('oe-fitment-skill');
  const process=document.getElementById('oe-fitment-process');
  const entryStatus=entry.form.querySelector('[role=status]');
  let fitmentImage, skillsRequest=0, imageRequest=0;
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
  function useImage(file){
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){
      entryStatus.textContent='请选择不超过 2 MB 的 PNG、JPEG 或 WebP 图片。';return;
    }
    const id=++imageRequest;
    const reader=new FileReader();
    reader.onload=()=>{
      if(id!==imageRequest)return;
      fitmentImage=reader.result;
      preview.src=fitmentImage;
      preview.hidden=clear.hidden=false;
      entryStatus.textContent='图片已就绪，将随 OE 记录保存。';
    };
    reader.onerror=()=>{if(id===imageRequest)entryStatus.textContent='无法读取图片。';};
    reader.readAsDataURL(file);
  }
  box.onpaste=event=>{
    const image=[...event.clipboardData.files].find(file=>file.type.startsWith('image/'));
    if(image){event.preventDefault();useImage(image);}
  };
  fileInput.onchange=()=>useImage(fileInput.files[0]);
  function resetImage(value){
    imageRequest++;
    fitmentImage=value;
    preview.removeAttribute('src');
    preview.hidden=clear.hidden=true;
    fileInput.value='';
  }
  clear.onclick=()=>resetImage(null);
  process.onclick=()=>entry.execute(async(input,form)=>{
    if(!skill.value)throw new Error('请先选择适配整理 skill');
    const result=await request('oe/fitment',null,{oe:input.oe,fitment:input.fitment,skill:skill.value});
    if(form.elements.fitment.value!==input.fitment || form.elements.oe.value!==input.oe)throw new Error('资料已变化，请重新整理。');
    form.elements.fitment.value=result.fitment;
    return '已用 '+result.skill+' 整理，请核对后保存。';
  });
  handler('automotive-oe-search',async input => {
    const results = document.getElementById('automotive-oe-results');
    results.replaceChildren();
    const {items,total} = await request('oe',{q:input.q});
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
      results.append(article);
    }
    return total ? '找到 '+total+' 条'+(total>items.length?'，显示前 '+items.length+' 条':'') : '未找到匹配的 OE';
  });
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
  const sku = handler('automotive-sku-entry',async input => {
    const record=await request('sku',null,input);
    showDirectory(record);
    return '已保存 SKU '+record.sku;
  });
  document.getElementById('automotive-sku-load').onclick = () => {
    if(!sku.form.elements.sku.reportValidity())return;
    sku.execute(async (input,form) => {
      const entry = await request('sku',{sku:input.sku});
      form.elements.name.value=entry.name;
      form.elements.oeList.value=(entry.parts || entry.oeList.map(oe=>({oe,quantity:1}))).map(item=>item.oe+(item.quantity===1?'':'*'+item.quantity)).join('\n');
      form.elements.mainOe.value=(entry.parts || []).filter(item=>item.main).map(item=>item.oe).join(', ');
      form.elements.backendOe.value=(entry.backendOe || []).join(', ');
      form.elements.notes.value=entry.notes;
      showDirectory(entry);
      return '已读取 SKU '+entry.sku;
    });
  };
  if(location.hash.startsWith('#automotive/'))window.showAutomotivePage(location.hash.split('/')[1]);
})();
