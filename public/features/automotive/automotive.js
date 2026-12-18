(() => {
  const pages = [...document.querySelectorAll('[data-automotive-page]')];
  const menu = document.getElementById('automotive-menu');
  window.showAutomotivePage = route => {
    menu.hidden = pages.some(page=>page.dataset.automotivePage===route);
    for(const page of pages) page.hidden = page.dataset.automotivePage!==route;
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
  handler('automotive-oe-entry',async input => '已保存 OE '+(await request('oe',null,input)).oe);
  handler('automotive-oe-search',async input => {
    const results = document.getElementById('automotive-oe-results');
    results.replaceChildren();
    const {items,total} = await request('oe',{q:input.q});
    for(const item of items){
      const article=document.createElement('article');
      const title=document.createElement('strong');
      title.textContent=item.oe+' · '+item.name;
      article.append(title);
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
  const sku = handler('automotive-sku-entry',async input => '已保存 SKU '+(await request('sku',null,input)).sku);
  document.getElementById('automotive-sku-load').onclick = () => {
    if(!sku.form.elements.sku.reportValidity())return;
    sku.execute(async (input,form) => {
      const entry = await request('sku',{sku:input.sku});
      form.elements.name.value=entry.name;
      form.elements.oeList.value=entry.oeList.join('\n');
      form.elements.notes.value=entry.notes;
      return '已读取 SKU '+entry.sku;
    });
  };
  if(location.hash.startsWith('#automotive/'))window.showAutomotivePage(location.hash.split('/')[1]);
})();
