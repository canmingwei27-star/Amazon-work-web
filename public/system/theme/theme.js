(() => {
  const panel=document.getElementById('theme-panel'), form=document.getElementById('site-theme-form');
  const status=document.getElementById('theme-status'), submit=form.querySelector('[type=submit]');
  const cancel=document.getElementById('theme-cancel'), file=document.getElementById('theme-file');
  const root=document.documentElement, media=matchMedia('(prefers-color-scheme: dark)');
  let saved, displayed, upload='', loading, saving=false;
  const fields=['mode','kind','fit','preset','color','transparency'];
  const tones=new Map();
  const presetAccents={
    midnight:{light:'#5865a4',dark:'#646bb9'},
    ocean:{light:'#24738b',dark:'#317a9b'},
    dawn:{light:'#a25777',dark:'#885c9e'},
    mountain:{light:'#487663',dark:'#487663'},
  };
  const wallpaper=settings=>settings.asset?'/api/theme/wallpaper?'+new URLSearchParams({v:settings.asset.id}):'';
  function isLight(r,g,b){return r*.2126+g*.7152+b*.0722>=155;}
  function customTone(source){
    if(tones.has(source))return tones.get(source);
    const result=new Promise(resolve=>{
      const picture=new Image();
      picture.onload=()=>{
        try{
          const canvas=document.createElement('canvas');canvas.width=16;canvas.height=8;
          const ctx=canvas.getContext('2d',{willReadFrequently:true});
          ctx.drawImage(picture,0,0,canvas.width,canvas.height);
          const pixels=ctx.getImageData(0,0,canvas.width,4).data;
          let light=0;
          const buckets=new Map();
          const palette=ctx.getImageData(0,0,canvas.width,canvas.height).data;
          for(let i=0;i<pixels.length;i+=4)if(isLight(pixels[i],pixels[i+1],pixels[i+2]))light++;
          for(let i=0;i<palette.length;i+=4){
            const [r,g,b]=[palette[i],palette[i+1],palette[i+2]],high=Math.max(r,g,b),low=Math.min(r,g,b);
            if(high-low<20||high<48||low>211||palette[i+3]<128)continue;
            const key=[r>>5,g>>5,b>>5].join('-');
            const bucket=buckets.get(key)||{r:0,g:0,b:0,count:0};
            bucket.r+=r;bucket.g+=g;bucket.b+=b;bucket.count++;
            buckets.set(key,bucket);
          }
          const best=[...buckets.values()].sort((a,b)=>b.count-a.count)[0];
          const accent=best?'#'+[best.r,best.g,best.b].map(channel=>Math.round(channel/best.count).toString(16).padStart(2,'0')).join(''):'';
          resolve({tone:light>=pixels.length/8?'light':'dark',accent});
        }catch{resolve({tone:'dark',accent:''});}
      };
      picture.onerror=()=>resolve({tone:'dark',accent:''});
      picture.src=source;
    });
    tones.clear();tones.set(source,result);
    return result;
  }
  function setAccent(color){
    const number=Number.parseInt(color.slice(1),16);
    const channels=[number>>>16,(number>>>8)&255,number&255];
    const linear=channels.map(value=>{const c=value/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
    const brightness=linear[0]*.2126+linear[1]*.7152+linear[2]*.0722;
    root.style.setProperty('--site-accent',color);
    root.style.setProperty('--site-accent-ink',brightness>.179?'#000':'#fff');
  }
  function accentFromSolid(color){
    const number=Number.parseInt(color.slice(1),16),rgb=[number>>>16,(number>>>8)&255,number&255];
    const tint=isLight(...rgb)?0:255;
    return '#'+rgb.map(channel=>Math.round(channel*.78+tint*.22).toString(16).padStart(2,'0')).join('');
  }
  function apply(settings,localImage=''){
    const selection={settings,localImage};displayed=selection;
    root.dataset.siteTheme=settings.mode==='system'?(media.matches?'dark':'light'):settings.mode;
    root.dataset.wallpaper=settings.kind;
    root.dataset.wallpaperPreset=settings.preset;
    root.style.setProperty('--site-wall-color',settings.color);
    root.style.setProperty('--site-wall-size',{cover:'cover',stretch:'100% 100%',contain:'contain'}[settings.fit]);
    const panelAlpha=(100-settings.transparency)/100;
    root.style.setProperty('--site-panel-alpha',String(panelAlpha));
    root.style.setProperty('--site-panel-blur',22*panelAlpha+'px');
    root.toggleAttribute('data-panel-clear',settings.transparency===100);
    const image=localImage||wallpaper(settings);
    if(image)root.style.setProperty('--site-custom-image','url("'+image+'")');
    else root.style.removeProperty('--site-custom-image');
    const fallback=presetAccents[settings.preset]?.[root.dataset.siteTheme]||'#5850a8';
    setAccent(settings.accent||(settings.kind==='solid'?accentFromSolid(settings.color):fallback));
    if(settings.kind==='solid'){
      const color=Number.parseInt(settings.color.slice(1),16);
      root.dataset.wallContrast=isLight(color>>>16,(color>>>8)&255,color&255)?'light':'dark';
    }else if(settings.preset==='custom'&&image){
      root.dataset.wallContrast='dark';
    }else root.dataset.wallContrast=settings.kind==='animated'&&settings.preset!=='mountain'&&root.dataset.siteTheme==='light'?'light':'dark';
    const sample=settings.kind==='solid'?'':settings.preset==='custom'?image:settings.preset==='mountain'?'/ui/assets/mountain-road.jpg':'';
    if(sample)customTone(sample).then(({tone,accent})=>{
      if(displayed!==selection)return;
      if(settings.preset==='custom'&&(settings.kind==='static'||root.dataset.siteTheme==='light'))root.dataset.wallContrast=tone;
      if(!settings.accent&&accent)setAccent(accent);
    });
  }
  media.addEventListener('change',()=>{if(displayed?.settings.mode==='system')apply(displayed.settings,displayed.localImage);});
  function settingsFromForm(){return {...saved,...Object.fromEntries(fields.map(field=>[field,form.elements[field].value])),
    transparency:form.elements.transparency.valueAsNumber,accent:form.elements.accentMode.value==='custom'?form.elements.accent.value:null};}
  function refreshControls(settings){
    panel.dataset.wallpaperKind=settings.kind;
    document.getElementById('theme-fit-control').hidden=settings.kind!=='static';
    document.getElementById('theme-presets').hidden=settings.kind==='solid';
    document.getElementById('theme-file-hint').hidden=settings.kind==='solid';
    document.getElementById('theme-dynamic-hint').hidden=settings.kind!=='animated';
    document.getElementById('theme-upload').hidden=settings.kind==='solid';
    document.getElementById('theme-color-control').hidden=settings.kind!=='solid';
    document.getElementById('theme-transparency-value').textContent=settings.transparency+'%';
    document.getElementById('theme-accent-custom').hidden=!settings.accent;
    for(const button of form.querySelectorAll('[data-color]')){
      button.setAttribute('aria-pressed',String(button.dataset.color===settings.color));
    }
    const image=upload||wallpaper(settings);
    document.getElementById('theme-custom-option').hidden=!image||settings.kind==='solid';
    document.getElementById('theme-custom-thumb').style.backgroundImage=image?'url("'+image+'")':'';
  }
  function reset(){
    if(!saved)return;
    upload='';
    for(const field of fields)form.elements[field].value=saved[field];
    form.elements.accentMode.value=saved.accent?'custom':'auto';
    form.elements.accent.value=saved.accent||'#5850a8';
    refreshControls(saved);apply(saved);
    cancel.disabled=true;
  }
  function preview(){
    if(!saved||saving)return;
    const settings=settingsFromForm();
    refreshControls(settings);apply(settings,upload);cancel.disabled=false;
  }
  form.onchange=preview;
  form.elements.color.oninput=preview;
  form.elements.transparency.oninput=preview;
  form.elements.accent.oninput=preview;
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
