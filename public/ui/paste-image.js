window.createPasteImage = function(box,status) {
  const preview=box.querySelector('img');
  const clear=box.querySelector('button');
  let current, pending;
  function show(src,canClear=Boolean(src)) {
    if(src)preview.src=src;
    else preview.removeAttribute('src');
    preview.hidden=!src;
    clear.hidden=!canClear;
    box.dispatchEvent(new Event('paste-image-change',{bubbles:true}));
  }
  function restore(src) {
    pending=undefined;
    current=undefined;
    show(src);
  }
  function useImage(file) {
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024) {
      status.textContent='请粘贴不超过 2 MB 的 PNG、JPEG 或 WebP 图片。';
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
      status.textContent='图片已就绪，保存后生效。';
    },error=>{if(pending===task)status.textContent=error.message;});
    reader.readAsDataURL(file);
  }
  box.onpaste=event=>{
    const file=[...event.clipboardData.files].find(item=>item.type.startsWith('image/'));
    if(file){event.preventDefault();useImage(file);}
  };
  clear.onclick=()=>{
    pending=undefined;
    current=null;
    show('',true);
    status.textContent='保存后移除图片。';
  };

  return {value:async()=>pending ? await pending : current,restore,isPristine:()=>!pending&&current===undefined};
};
