(() => {
  const panel=document.getElementById('theme-panel'), form=document.getElementById('site-theme-form');
  const status=document.getElementById('theme-status'), submit=form.querySelector('[type=submit]');
  const cancel=document.getElementById('theme-cancel'), file=document.getElementById('theme-file');
  const root=document.documentElement, media=matchMedia('(prefers-color-scheme: dark)');
  let saved, displayed, upload='', loading, saving=false;
  const fields=['mode','kind','fit','preset','color'];
  const wallpaper=settings=>settings.asset?'/api/theme/wallpaper?'+new URLSearchParams({v:settings.asset.id}):'';
  function apply(settings,localImage=''){
    displayed={settings,localImage};
    root.dataset.siteTheme=settings.mode==='system'?(media.matches?'dark':'light'):settings.mode;
    root.dataset.wallpaper=settings.kind;
    root.dataset.wallpaperPreset=settings.preset;
    root.style.setProperty('--site-wall-color',settings.color);
    root.style.setProperty('--site-wall-size',{cover:'cover',stretch:'100% 100%',contain:'contain'}[settings.fit]);
    const image=localImage||wallpaper(settings);
    if(image)root.style.setProperty('--site-custom-image','url("'+image+'")');
    else root.style.removeProperty('--site-custom-image');
  }
  media.addEventListener('change',()=>{if(displayed?.settings.mode==='system')apply(displayed.settings,displayed.localImage);});
  function settingsFromForm(){return {...saved,...Object.fromEntries(fields.map(field=>[field,form.elements[field].value]))};}
  function refreshControls(settings){
    panel.dataset.wallpaperKind=settings.kind;
    document.getElementById('theme-fit-control').hidden=settings.kind!=='static';
    document.getElementById('theme-presets').hidden=settings.kind==='solid';
    document.getElementById('theme-file-hint').hidden=settings.kind!=='static';
    document.getElementById('theme-dynamic-hint').hidden=settings.kind!=='animated';
    document.getElementById('theme-upload').hidden=settings.kind!=='static';
    document.getElementById('theme-color-control').hidden=settings.kind!=='solid';
    for(const button of form.querySelectorAll('[data-color]')){
      button.setAttribute('aria-pressed',String(button.dataset.color===settings.color));
    }
    const image=upload||wallpaper(settings);
    document.getElementById('theme-custom-option').hidden=!image||settings.kind!=='static';
    document.getElementById('theme-custom-thumb').style.backgroundImage=image?'url("'+image+'")':'';
  }
  function reset(){
    if(!saved)return;
    upload='';
    for(const field of fields)form.elements[field].value=saved[field];
    refreshControls(saved);apply(saved);
    cancel.disabled=true;
  }
  function preview(){
    if(!saved||saving)return;
    if(form.elements.kind.value==='animated'&&form.elements.preset.value==='custom')form.elements.preset.value='mountain';
    const settings=settingsFromForm();
    refreshControls(settings);apply(settings,upload);cancel.disabled=false;
  }
  form.onchange=preview;
  form.elements.color.oninput=preview;
  for(const button of form.querySelectorAll('[data-color]')){
    button.onclick=()=>{form.elements.color.value=button.dataset.color;preview();};
  }
  cancel.onclick=()=>{reset();status.textContent='已恢复已保存的主题';};
  document.getElementById('theme-upload').onclick=()=>file.click();
  file.onchange=()=>{
    const image=file.files[0];file.value='';
    if(!image||!saved)return;
    if(image.size>30*1024*1024||!['image/jpeg','image/png','image/webp'].includes(image.type)){
      status.textContent='请选择 30 MB 以内的 JPG、PNG 或 WebP。';return;
    }
    const reader=new FileReader();
    reader.onload=()=>{
      upload=reader.result;
      form.elements.preset.value='custom';
      form.elements.kind.value='static';
      preview();
    };
    reader.onerror=()=>{status.textContent='无法读取图片。';};
    reader.readAsDataURL(image);
  };
  async function request(options){
    const response=await apiFetch('/api/theme',options);
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'无法读取主题设置');
    return data.settings;
  }
  window.loadSiteTheme=()=>{
    if(saved||loading)return loading;
    loading=request().then(settings=>{
      saved=settings;reset();submit.disabled=false;status.textContent='';
    }).catch(error=>{status.textContent=error.message;}).finally(()=>{loading=null;});
    return loading;
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!saved||saving)return;
    const settings=settingsFromForm();
    saving=true;submit.disabled=true;status.textContent='正在保存主题…';
    try{
      saved=await request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...settings,upload:upload||undefined})});
      reset();status.textContent='已保存到当前账号';
    }catch(error){status.textContent=error.message;}
    finally{saving=false;submit.disabled=false;}
  };
  new MutationObserver(()=>{
    if(panel.hidden&&!saving&&saved){reset();status.textContent='';}
  }).observe(panel,{attributes:true,attributeFilter:['hidden']});
  window.loadSiteTheme();
})();
