(() => {
  let sequence=0;
  async function readJson(url,options) {
    const response=await apiFetch(url,options);
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||'无法读取 Skill 设置');
    return result;
  }
  const preference=scope=>'/api/skills/preference?'+new URLSearchParams({scope});
  window.createSkillPicker = (settings,{scope,defaults=[],onApply=()=>{}}) => {
    const summary=document.createElement('summary');
    summary.className='settings-icon';
    summary.setAttribute('aria-label','Skill 设置');
    summary.title='Skill 设置';
    summary.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3h4l.6 2.6 1.4.8 2.5-.8 2 3.5-1.9 1.8v1.7l1.9 1.8-2 3.5-2.5-.8-1.4.8L14 21h-4l-.6-2.6-1.4-.8-2.5.8-2-3.5 1.9-1.8v-1.7l-1.9-1.8 2-3.5 2.5.8 1.4-.8z"/><circle cx="12" cy="12" r="3"/></svg>';
    const panel=document.createElement('div');
    panel.className='skill-picker-panel';
    panel.innerHTML='<fieldset><legend>调用的 Skill</legend><div class="skill-picker-options"></div></fieldset><div role="status"></div><div class="skill-picker-actions"><button type="button" disabled>应用</button></div>';
    settings.classList.add('skill-picker');
    settings.append(summary,panel);
    const options=panel.querySelector('.skill-picker-options');
    const status=panel.querySelector('[role=status]');
    const apply=panel.querySelector('button');
    const group='skill-picker-'+(++sequence);
    let revision=0, saving;
    async function load(key) {
      const [stored, catalog]=await Promise.all([readJson(preference(key)),readJson('/api/skills',{cache:'no-store'})]);
      const available=catalog.items;
      const skill=[stored.skill,...defaults].find(name=>available.some(item=>item.name===name))||'';
      return {skill,available};
    }
    settings.addEventListener('toggle',async()=>{
      const id=++revision;
      if(!settings.open)return;
      const key=scope();
      options.replaceChildren();
      apply.disabled=true;
      status.textContent='正在读取 skll 库…';
      try{
        const {skill,available}=await load(key);
        if(id!==revision||scope()!==key||!settings.open)return;
        for(const item of available){
          const row=document.createElement('label');
          row.className='skill-picker-option';
          const radio=document.createElement('input');
          Object.assign(radio,{type:'radio',name:group,value:item.name,checked:item.name===skill});
          const label=document.createElement('span');
          const title=document.createElement('strong');
          title.textContent=item.name;
          label.append(title);
          if(item.purpose&&item.purpose!==item.name){
            const purpose=document.createElement('small');
            purpose.textContent=purpose.title=item.purpose;
            label.append(purpose);
          }
          row.append(radio,label);
          options.append(row);
        }
        status.textContent=available.length?'':'skll 库暂无技能，请先导入或同步。';
        apply.disabled=!options.querySelector(':checked');
      }catch(error){if(id===revision)status.textContent=error.message;}
    });
    options.onchange=()=>{apply.disabled=Boolean(saving)||!options.querySelector(':checked');};
    apply.onclick=async()=>{
      const selected=options.querySelector(':checked');
      if(!selected||saving)return;
      const key=scope();
      const id=revision;
      apply.disabled=true;
      status.textContent='正在保存…';
      saving=readJson(preference(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({skill:selected.value})});
      try{
        const {skill}=await saving;
        if(id===revision&&scope()===key&&settings.open){
          settings.open=false;
          summary.focus();
          onApply(skill);
        }
      }catch(error){if(id===revision)status.textContent=error.message;}
      finally{saving=undefined;apply.disabled=!options.querySelector(':checked');}
    };
    document.addEventListener('pointerdown',event=>{if(settings.open&&!settings.contains(event.target))settings.open=false;});
    settings.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&settings.open){settings.open=false;summary.focus();}
    });
    return {async getSelection(key=scope()){
      if(saving)await saving;
      return (await load(key)).skill;
    }};
  };
})();
