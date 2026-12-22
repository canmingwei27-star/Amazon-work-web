(() => {
let currentRecord=null;
const bases = ["/features/automotive/batch-images/assets/MAIN.jpg","/features/automotive/batch-images/assets/PT01.jpg","/features/automotive/batch-images/assets/PT02.jpg","/features/automotive/batch-images/assets/PT03.jpg","/features/automotive/batch-images/assets/PT04.jpg","/features/automotive/batch-images/assets/A+01.jpg","/features/automotive/batch-images/assets/A+02.jpg","/features/automotive/batch-images/assets/A+03.jpg","/features/automotive/batch-images/assets/A+04.jpg","/features/automotive/batch-images/assets/A+05.jpg"];
const photoURLs=[];
const fitment=[[],[]];
const $ = id => document.getElementById('batch-'+id);
const fitmentHeights={3:250,6:250};
function fitmentEntry(line){
  const entry=line.match(/^(.+?)\s+(\d{4}(?:\s*[–-]\s*(?:\d{4}|present))?)$/);
  return entry?{model:entry[1],year:entry[2]}:{model:line,year:''};
}
const notes = ['白底套装','套装与安装 · 待补示意','OE 对照与产品信息','车型适配','单件结构','套装总览','完整适配','细节特写','安装位置 · 待补示意','工艺展示'];
const codes = ["MAIN","PT01","PT02","PT03","PT04","A+01","A+02","A+03","A+04","A+05"];
const loaded = list => list.map(src => {const image=new Image();image.src=src;return image;});
const defaultTemplates=loaded(bases);
const templates=defaultTemplates.slice();
const slotGroups=codes.map((_,index)=>index<5?'main':'aplus');
const slotEnabled=codes.map(()=>true);
const slotDeleted=codes.map(()=>false);
const slotOrder=codes.map((_,i)=>i);
const slotInstructions=codes.map(()=>({enabled:false,text:'',feedback:''}));
let draggedSlot=null;
const isMain=index=>slotGroups[index]==='main';
const photos=[];const partImages=[];const originalsByIndex=[];const cutouts=new Map();
function status(message){$('status').textContent=message;}
function contain(ctx,img,x,y,w,h){
  if(!img?.naturalWidth)return;
  const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight), dw=img.naturalWidth*scale, dh=img.naturalHeight*scale;
  ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
}
let activeSlot=0;
const values=Array.from({length:10},()=>({}));
const pictures=Array.from({length:10},()=>({}));

const sourceOE=[],oeRows=[];
const oeReviewNote='由 SKU 自动带入，后台搜索词默认不上图。';
const imageEdits=Array.from({length:10},()=>({}));
let imageHits=[], activeImage='', dragImage=null, imageResize=null;
const customImages=Array.from({length:10},()=>[]);let customImageId=0;
const typography=Array.from({length:10},()=>({overrides:{},added:[]}));
let textHits=[], activeText='', placing=false, textId=0, dragText=null, inlineEdit=null;
let groupKeys=new Set(), multiMode=false, marquee=null, groupDrag=null;
function art(canvas,i,fullSize=false){
  const editor=canvas.id==='batch-fillPreview';
  if(editor){textHits=[];imageHits=[];}
  const styles=typography[i];
  canvas.width=isMain(i)?(fullSize?1600:800):970;
  canvas.height=isMain(i)?(fullSize?1600:800):600;
  const ctx=canvas.getContext('2d');
  ctx.scale(canvas.width/1000,canvas.height/1000);

  const template=templates[i], customTemplate=template!==defaultTemplates[i];
  ctx.fillStyle='#fff';ctx.fillRect(0,0,1000,1000);
  if(template?.naturalWidth)ctx.drawImage(template,0,0,1000,1000);
  
  function paintImage(img,x,y,w,h,role,hexagon=false){
    if(!img?.naturalWidth)return;
    const opts=imageEdits[i][role]||{};
    const scale=(opts.scale??100)/100;
    x=opts.x??x;y=opts.y??y;w*=scale;h*=scale;
    const ratio=Math.min(w/img.naturalWidth,h/img.naturalHeight);
    const sw=img.naturalWidth*ratio,sh=img.naturalHeight*ratio;

    const stretchX=opts.stretchX??1,stretchY=opts.stretchY??1;
    const insetX=(w-sw)/2,insetY=(h-sh)/2;
    const bounds=[x+insetX*stretchX,y+insetY*stretchY,sw*stretchX,sh*stretchY];
    ctx.save();ctx.translate(x,y);ctx.scale(stretchX,stretchY);ctx.translate(-x,-y);
    ctx.globalAlpha=(opts.opacity??100)/100;
    if(hexagon){
      ctx.beginPath();
      [[.5,0],[1,.25],[1,.75],[.5,1],[0,.75],[0,.25]].forEach(([a,b],j)=>j?ctx.lineTo(x+a*w,y+b*h):ctx.moveTo(x+a*w,y+b*h));
      ctx.closePath();ctx.clip();
    }
    ctx.drawImage(img,x+insetX,y+insetY,sw,sh);ctx.restore();
    if(editor)imageHits.push({role,bounds,x,y,stretchX,stretchY,scale:opts.scale??100,opacity:opts.opacity??100});
  }
  
  const photo=(n,x,y,w,h,role=n)=>{
    if(n!==0||pictures[i][role]||photos[0]?.naturalWidth){paintImage(pictures[i][role]||photos[n],x,y,w,h,role);return;}
    const available=currentRecord?.parts.flatMap((part,j)=>Array.from({length:part.quantity},(_,k)=>[partImages[j],j+'-'+k]))??[];
    const count=available.filter(([img])=>img?.naturalWidth).length;
    if(!count)return;
    const columns=Math.ceil(Math.sqrt(count)), rows=Math.ceil(count/columns);
    available.filter(([img])=>img?.naturalWidth).forEach(([img,key],j)=>{
      paintImage(img,x+j%columns*w/columns,y+Math.floor(j/columns)*h/rows,w/columns,h/rows,'part-'+key);
    });
  };
  
  function paint(item){
    const t={...item,...styles.overrides[item.key]};
    if(t.deleted||(!t.value&&t.key!==activeText))return;
    ctx.save();
    if(editor&&inlineEdit?.key===t.key)ctx.globalAlpha=0;
    ctx.fillStyle=t.color;
    ctx.font=(t.italic?'italic ':'')+(t.bold?'bold ':'')+t.size+'px "'+t.font+'", Arial, sans-serif';
    ctx.textAlign=t.align;
    const badgeSize=t.size/21;
    const badgeOffset=t.align==='center'?t.width/2:t.align==='right'?t.width:0;
    const badgeX=t.x-30*badgeSize-badgeOffset;
    if(t.badge){
      ctx.save();ctx.translate(badgeX,t.y);ctx.scale(badgeSize,badgeSize);
      ctx.strokeStyle='#1bc8ec';ctx.lineWidth=1.7;
      ctx.beginPath();ctx.roundRect(0,-26,159,35,5);ctx.stroke();
      ctx.beginPath();ctx.moveTo(9,-9);ctx.lineTo(14,-4);ctx.lineTo(23,-17);ctx.stroke();
      ctx.restore();
    }
    const lines=t.value.split('\n');
    const span=Math.max(15,...lines.map(line=>Math.min(t.width,ctx.measureText(line).width)));
    lines.forEach((line,j)=>ctx.fillText(line,t.x,t.y+j*t.size*1.18,t.width));
    ctx.restore();
    if(editor)textHits.push({t,bounds:t.badge?[badgeX,t.y-26*badgeSize,159*badgeSize,35*badgeSize]:[t.x-(t.align==='center'?span/2:t.align==='right'?span:0),t.y-t.size,span,lines.length*t.size*1.18]});
  }
  const text=(value,x,y,size=29,color='#fff',width=900)=>{
    const heading=/^[A-Z][A-Z +&/-]+$/.test(value)&&size>=29;
    paint({key:'text-'+x+'-'+y,value,x,y,size,color,width,align:'left',bold:true,italic:heading,font:heading?'Barlow Condensed':'Barlow'});
  };
  const field=(key,fallback='')=>values[i][key]??fallback;
  const install=(x,y,w,h,role)=>pictures[i][role]?paintImage(pictures[i][role],x,y,w,h,role):missing(x+15,y+h/2);
  const box=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const missing=(x,y)=>text('Installation image needed',x,y,26,'#6c7889');
  const hex=(n,x,y,w,h,role=n)=>paintImage(pictures[i][role]||photos[n],x,y,w,h,role,true);
  switch(i){
    case 0:photo(0,65,55,870,890);break;
    case 1:text(field('title','KIT CONTENTS'),35,62,29);photo(0,40,132,295,214);install(500,130,430,210,'install');text(field('mark'),510,385,22);text(field('quantity'),39,495,24);text(field('feature'),39,539,22,'#c9edf9');photo(2,212,582,570,370);break;
    case 2:{
      const byOE=new Map();
      for(const row of oeRows){
        const oe=row.oe.trim();
        if(row.show&&oe&&!byOE.has(oe))byOE.set(oe,row);
      }
      const rows=[...byOE];
      const upper=ctx.createLinearGradient(0,0,0,450);
      upper.addColorStop(0,'#131518');
      upper.addColorStop(.54,'#202226');
      upper.addColorStop(1,'rgba(32,34,38,0)');
      if(!customTemplate)box(0,0,1000,450,upper);
      text(field('title','OE PART NUMBER CROSS-REFERENCE'),52,85,52,'#fff',896);
      box(52,114,896,2,'#10bde8');
      const columns=rows.length>3?2:1;
      const perColumn=Math.ceil(rows.length/columns);
      const gap=perColumn>4?47:59;
      const yStart=179+Math.max(0,(4-perColumn)*9);
      const tagWidth=159;
      rows.forEach(([oe,row],j)=>{
        const col=Math.floor(j/perColumn);
        const x=52+col*456,y=yStart+(j%perColumn)*gap;
        paint({key:'oe-badge-'+oe,value:oe,x:x+30,y,size:21,color:'#ffffff',width:tagWidth-38,align:'left',bold:true,italic:false,font:'Barlow',badge:true});
        const product=[row.quantity,row.name].filter(Boolean).join(' ');
        text(product,x+tagWidth+13,y,23,'#f3f5f7',columns===1?720:265);
      });
      text(field('matchNote','Match the OE numbers to your original parts before ordering.'),52,427,25,'#37d9f8',896);
      photo(0,105,506,790,457);break;
    }
    case 3:{
      const base=templates[i];
      if(!customTemplate&&base?.naturalWidth){
        ctx.drawImage(base,0,0,base.naturalWidth,Math.floor(base.naturalHeight*.478),0,0,1000,1000);
        box(37,42,926,914,'#0b1521e8');
      }
      ctx.strokeStyle='#14c7ef';ctx.lineWidth=2;
      ctx.strokeRect(37,42,926,914);
      text(field('title','VEHICLE FITMENT'),65,111,49,'#ffffff',855);
      box(66,137,868,3,'#0dbee7');
      box(493,171,1,743,'#2b576c');
      fitment.forEach((lines,col)=>{
        const x=65+col*446;
        text('MODEL',x,196,20,'#a8dced',245);
        text('YEAR',x+294,196,20,'#a8dced',113);
        const gap=Math.min(53,705/lines.length);
        lines.forEach((line,j)=>{
          const {model,year}=fitmentEntry(line);
          const y=237+gap*j;
          if(!year)box(x-4,y-28,415,38,'#173446');
          text(model,x,y,year?27:29,year?'#ffffff':'#67dfff',278);
          if(year)text(year,x+294,y,25,'#e9f4fc',115);
        });
      });
      break;
    }
    case 6:{
      const x=48,y=139,gap=47;
      if(!customTemplate)box(32,104,936,840,'#101820e8');
      text(field('title','VEHICLE FITMENT'),x,y,34);

      const columnWidth=420;
      fitment.forEach((lines,col)=>{
        const columnX=x+col*460;
        lines.forEach((line,j)=>{
          const {model,year}=fitmentEntry(line);
          const lineY=y+gap*(1+j);
          text(model,columnX,lineY,24,year?'#fff':'#79deff',year?columnWidth-125:columnWidth);
          if(year)text(year,columnX+columnWidth-108,lineY,23,'#edf4ff',108);
        });
      });
      break;
    }
    case 4:text(field('title','KIT COMPONENT'),55,110,39);text(field('function','Kit component'),52,182,24,'#fff',650);text(field('feature'),52,216,20,'#9de6ff',650);photo(2,190,352,620,610);break;
    case 5:text(field('title','KIT CONTENTS'),66,192,42);text(field('quantity'),66,254,28);text(field('feature'),66,310,26,'#fff',850);photo(0,365,474,547,434);break;
    case 7:
      text(field('title','COMPONENT DETAILS'),67,149,43);hex(2,42,278,288,545,'detail1');hex(4,357,278,288,545,'detail2');hex(8,671,278,288,545,'detail3');['caption1','caption2','caption3'].forEach((k,j)=>text(field(k),53+j*315,885,23,'#fff',272));break;
    case 8:photo(0,51,430,313,495);install(407,423,523,438,'install');text(field('mark'),421,897,22,'#26313d',500);break;
    case 9:hex(2,40,561,222,385);break;
  }
  customImages[i].forEach(({key,image})=>paintImage(image,300,300,400,400,key));
  styles.added.forEach(paint);

  if(editor)paintSelection(ctx);
}
function createArtCard(code,i){
  const button=document.createElement('button');button.className='tile';
  bindSlotDrag(button,i);
  const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');canvas.draggable=false;
  const title=document.createElement('strong');title.textContent=code;
  const note=document.createElement('small');note.textContent=notes[i];
  button.append(canvas,title,note);$('grid').append(button);
  button.onclick=()=>selectSlot(i);
  return canvas;
}
const artCards=codes.map(createArtCard);
const originals=$('original').getContext('2d');
function showOriginal(){
  const image=originalsByIndex[Number($('partSelect').value)];
  originals.clearRect(0,0,400,110);contain(originals,image,0,0,400,110);
}
function redraw(){artCards.forEach(art);showOriginal();art($('fillPreview'),activeSlot);if(typeof syncTextPanel==='function'){syncTextPanel();syncImagePanel();}}
[...photos,...templates].forEach(img=>img.addEventListener('load',redraw));
$('partSelect').onchange=()=>{showOriginal();$('result').getContext('2d').clearRect(0,0,400,110);$('assetState').textContent='待回传';};

async function readAPI(url, body){
  const response=await apiFetch(url,body===undefined?undefined:{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  });
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'请求失败');
  return data;
}
let skuRequest=0;
const assetURL=key=>'/api/automotive/batch-images/asset?'+new URLSearchParams({key});
const galleryURL='/api/automotive/batch-images';
function loadImage(src){
  if(!src)return Promise.resolve(null);
  const image=new Image();image.src=src;
  return image.decode().then(()=>image,()=>null);
}
async function loadSku(id,reset=true){
  const revision=++skuRequest;
  const record=await readAPI('/api/automotive/sku?'+new URLSearchParams({sku:id}));
  const parts=record.parts??record.oeList.map(oe=>({oe,quantity:1}));
  const all=[null,...parts.map(part=>part.oe)];
  const sources=all.map(oe=>oe?'/api/automotive/oe/image?'+new URLSearchParams({oe}):
    record.hasImage?'/api/automotive/sku/image?'+new URLSearchParams({sku:record.sku}):null);
  const images=await Promise.all(sources.map(loadImage));
  if(revision!==skuRequest)return;
  record.parts=parts;currentRecord=record;
  cutouts.clear();
  if(reset){
    values.forEach((_,i)=>{values[i]={};pictures[i]={};imageEdits[i]={};typography[i]={overrides:{},added:[]};customImages[i]=[];});
    draftReview.forEach((_,i)=>{draftReview[i]={status:'waiting',generated:{}};slotInstructions[i]={enabled:false,text:'',feedback:''};});
  }
  replaceList(originalsByIndex,images);
  replaceList(partImages,images.slice(1));
  const available=images.slice(1).filter(Boolean);
  const representative=images[parts.findIndex(part=>part.main)+1]&&parts.some(part=>part.main)?images[parts.findIndex(part=>part.main)+1]:available[0];
  replaceList(photos,[images[0],available[0],representative||available[0],available[1],available[1]||available[0],available[2],available[3],available[4],available[2]||available[0]]);
  const names=record.partNames||{};
  replaceList(sourceOE,[...parts.map(part=>[part.oe,names[part.oe]||'',String(part.quantity),true]),
    ...(record.backendOe||[]).map(oe=>[oe,names[oe]||'','',false])]);
  replaceList(oeRows,sourceOE.map(([oe,name,quantity,show])=>({oe,name,quantity,show})));
  const common=record.common?.rows||[];
  const matched=common.map(row=>row.label+' '+row.from+(row.to===row.from?'':'–'+(row.to??'present')));
  const half=Math.ceil(matched.length/2);
  replaceList(fitment,[matched.slice(0,half),matched.slice(half)]);
  const selector=$('partSelect');
  selector.replaceChildren(new Option('套装图',0),...parts.map((part,i)=>new Option(names[part.oe]||part.oe,i+1)));
  $('sku').value=record.sku;$('skuLabel').textContent=record.sku;$('skuSummary').textContent=record.sku+' · '+(record.name||'');
  const pack=parts.reduce((sum,part)=>sum+part.quantity,0);
  $('skuParts').textContent=parts.length+' 种零件 · '+pack+' 件';
  $('confirmedPack').value=pack||'';$('result').getContext('2d').clearRect(0,0,400,110);
  selectSlot(slotEnabled[activeSlot]?activeSlot:slotEnabled.indexOf(true));redraw();
  status(common.length?'已读取套装及共同适配资料。':'已读取套装。当前 SKU 没有可用的共同适配记录。');
}
$('query').onsubmit=async event=>{
  event.preventDefault();
  const id=$('sku').value.trim();
  if(!id)return;
  status('正在读取 SKU…');
  try{await loadSku(id);}catch(error){status(error.message);}
};
$('copy').onclick=async()=>{
  const image=originalsByIndex[Number($('partSelect').value)];
  if(!image)return status('这条素材没有原图。');
  try{
    const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
    canvas.getContext('2d').drawImage(image,0,0);
    const blob=await previewBlob(canvas,'image/png');
    await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);status('原图已复制。');
  }catch{status('当前浏览器未允许复制图片，可通过原始素材地址打开图片再复制。');}
};
$('chat').onclick=()=>window.open('https://chatgpt.com/','_blank','noopener,noreferrer');
$('upload').onclick=()=>$('cutoutFile').click();
$('cutoutFile').onchange=async event=>{
  const file=event.target.files[0], index=Number($('partSelect').value);
  event.target.value='';
  if(!file)return;
  const image=await reopenImage(file).catch(()=>null);
  if(!image)return status('无法读取 PNG。');
  applyCutout(index,image);
  const ctx=$('result').getContext('2d');ctx.clearRect(0,0,400,110);contain(ctx,image,0,0,400,110);
  $('assetState').textContent='已回传';redraw();
};
function applyCutout(index,image){
  if(!image)return;
  const previous=cutouts.get(index)||originalsByIndex[index];
  cutouts.set(index,image);
  if(index===0){photos[0]=image;return;}
  partImages[index-1]=image;
  photos.forEach((photo,j)=>{if(photo&&photo===previous)photos[j]=image;});
}
const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++)value=value&1?(value>>>1)^0xedb88320:value>>>1;
  return value>>>0;
});
function crc32(bytes){
  let crc=0xffffffff;
  for(const value of bytes)crc=(crc>>>8)^crcTable[(crc^value)&255];
  return (crc^0xffffffff)>>>0;
}
function zipFiles(files){
  const encoder=new TextEncoder(), contents=[], directory=[];
  let offset=0, directoryLength=0;
  for(const {name,bytes} of files){
    const filename=encoder.encode(name), crc=crc32(bytes);
    const local=new Uint8Array(30+filename.length), entry=new Uint8Array(46+filename.length);
    const start=new DataView(local.buffer), record=new DataView(entry.buffer);
    start.setUint32(0,0x04034b50,true);start.setUint16(4,20,true);start.setUint16(12,33,true);
    start.setUint32(14,crc,true);start.setUint32(18,bytes.length,true);start.setUint32(22,bytes.length,true);
    start.setUint16(26,filename.length,true);local.set(filename,30);
    record.setUint32(0,0x02014b50,true);record.setUint16(4,20,true);record.setUint16(6,20,true);record.setUint16(14,33,true);
    record.setUint32(16,crc,true);record.setUint32(20,bytes.length,true);record.setUint32(24,bytes.length,true);
    record.setUint16(28,filename.length,true);record.setUint32(42,offset,true);entry.set(filename,46);
    contents.push(local,bytes);directory.push(entry);
    offset+=local.length+bytes.length;directoryLength+=entry.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);
  end.setUint32(12,directoryLength,true);end.setUint32(16,offset,true);
  return new Blob([...contents,...directory,end.buffer],{type:'application/zip'});
}
const asinInput=$('exportAsin');
asinInput.oninput=()=>{asinInput.setCustomValidity('');$('downloadStatus').textContent='';};
async function downloadSuite(group,suffix){
  const indices=slotOrder.filter(index=>slotEnabled[index]&&slotGroups[index]===group);
  if(!indices.length){$('downloadStatus').textContent='这组没有启用的图位。';return;}
  const asin=asinInput.value.trim().toUpperCase();
  asinInput.value=asin;
  if(!/^[A-Z0-9]{10}$/.test(asin)){
    asinInput.setCustomValidity('请输入 10 位字母或数字组成的 ASIN。');
    asinInput.reportValidity();return;
  }
  asinInput.setCustomValidity('');
  const outputStatus=$('downloadStatus');
  const buttons=[$('exportMain'),$('exportAPlus')];
  buttons.forEach(button=>button.disabled=true);
  outputStatus.textContent='正在生成 ZIP…';
  try{
    await Promise.all([...indices.map(i=>templates[i]).filter(Boolean),...photos.filter(Boolean)].map(img=>img.decode()));
    await document.fonts.ready;
    const files=[];
    for(const i of indices){
      const canvas=document.createElement('canvas');
      art(canvas,i,true);
      const image=await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('JPG 编码失败')),'image/jpeg',.95));
      files.push({name:asin+'.'+codes[i]+'.jpg',bytes:new Uint8Array(await image.arrayBuffer())});
    }
    const file=asin+'.'+suffix+'.zip';
    const link=document.createElement('a');
    const url=URL.createObjectURL(zipFiles(files));
    link.href=url;link.download=file;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
    outputStatus.textContent='已生成 '+file+' · '+files.length+' 张 JPG';
  }catch(error){outputStatus.textContent='导出失败，请确认底图和素材已加载。';}
  finally{buttons.forEach(button=>button.disabled=false);}
}
$('exportMain').onclick=()=>downloadSuite('main','MAIN-PT');
$('exportAPlus').onclick=()=>downloadSuite('aplus','A+');



const schema=[
 [['contents','实际装箱清单（内部确认）','','textarea']],
 [['title','英文标题','KIT CONTENTS'],['quantity','包装件数说明',''],['feature','套件特性',''],['mark','安装标注（标号＋英文名称）','']],
 [['title','英文标题','OE PART NUMBER CROSS-REFERENCE'],['matchNote','英文核对提醒','Match the OE numbers to your original parts before ordering.']],
 [['title','适配标题','VEHICLE FITMENT']],
 [['title','主推零件英文名称','KIT COMPONENT'],['function','零件用途说明',''],['feature','主推零件特性','']],
 [['title','英文标题','KIT CONTENTS'],['quantity','包装件数说明',''],['feature','套件特性','']],
 [['title','适配标题','VEHICLE FITMENT']],
 [['title','英文标题','COMPONENT DETAILS'],['caption1','特写一图注',''],['caption2','特写二图注',''],['caption3','特写三图注','']],
 [['mark','安装标注（标号＋英文名称）','']],
 []
];
const assets=[
 [[0,'套装实拍',0]],[[0,'套装实拍',0],['install','安装示意'],[2,'代表零件',2]],[[0,'套装实拍',0]],[],[[2,'主推零件实拍',2]],[[0,'套装实拍',0]],[],
 [['detail1','特写一',2],['detail2','特写二',4],['detail3','特写三',8]],[[0,'套装实拍',0],['install','安装示意']],[[2,'商品实拍',2]]
];
function redrawSlot(i){art(artCards[i],i);if(i===activeSlot)art($('fillPreview'),i);}
function selectSlot(i){
 if(inlineEdit)finishInlineEdit();
 activeSlot=i;syncSlotInstruction();activeText='';activeImage='';groupKeys.clear();marquee=null;groupDrag=null;updateGroupToolbar();placing=false;$('fillPreview').classList.remove('placing');
 $('fillTitle').textContent=codes[i]+' · '+notes[i];
 artCards.forEach((canvas,j)=>canvas.parentElement.setAttribute('aria-pressed',String(i===j)));
 const fields=$('fillFields'), images=$('fillImages');
 fields.replaceChildren();images.replaceChildren();
 for(const [key,label,fallback,type] of schema[i]){
   const wrap=document.createElement('label'), input=document.createElement(type||'input');
   input.value=values[i][key]??fallback;
   if(key==='contents')input.placeholder=i===0?'示例：曲轴箱通风阀 × 1（按实际装箱填写）':'Example: Crankcase vent valve × 1';
   input.addEventListener('input',()=>{values[i][key]=input.value;redrawSlot(i);markDraftEdited();});
   wrap.append(label,input);fields.append(wrap);
 }
 if(i===2){
   if(draftReview[2].status==='waiting')draftReview[2].status='pending';
   renderOEFields(fields);
 }
 if([3,6].includes(i)){

   const block=document.createElement('div');block.className='fitment-overview';
   const table=document.createElement('table');
   const caption=document.createElement('caption');caption.textContent='车型年款 · SKU 自动带入';
   const head=table.createTHead().insertRow();
   for(const label of ['车型','年款']){
     const cell=document.createElement('th');cell.scope='col';cell.textContent=label;head.append(cell);
   }
   const body=table.createTBody();
   for(const line of fitment.flat()){
     const {model,year}=fitmentEntry(line);
     const row=body.insertRow();
     if(year){row.insertCell().textContent=model;row.insertCell().textContent=year;}
     else{const cell=document.createElement('th');cell.colSpan=2;cell.textContent=model;row.append(cell);}
   }
   
   const shell=document.createElement('div');shell.className='fitment-resizable';
   const handle=document.createElement('div');handle.className='fitment-grip';
   handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','horizontal');
   handle.setAttribute('aria-label','调整车型年款框高度');
   handle.setAttribute('aria-valuemin','120');handle.setAttribute('aria-valuemax','560');
   const resize=height=>{
     fitmentHeights[i]=Math.min(560,Math.max(120,Math.round(height)));
     block.style.height=fitmentHeights[i]+'px';
     handle.setAttribute('aria-valuenow',fitmentHeights[i]);
   };
   resize(fitmentHeights[i]);
   let drag=null;
   handle.onpointerdown=event=>{
     if(event.button!==0)return;
     drag={y:event.clientY,height:fitmentHeights[i]};
     handle.setPointerCapture(event.pointerId);event.preventDefault();
   };
   handle.onpointermove=event=>{if(drag)resize(drag.height+event.clientY-drag.y);};
   handle.onpointerup=handle.onpointercancel=()=>{drag=null;};
   handle.onkeydown=event=>{
     if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
     event.preventDefault();resize(fitmentHeights[i]+(event.key==='ArrowDown'?20:-20));
   };
   table.prepend(caption);block.append(table);shell.append(block,handle);fields.append(shell);
 }
 if(!schema[i].length){const p=document.createElement('p');p.textContent=i>=10?'可在大图添加文字和图片。底图在「图片模板」中更换。':'此图沿用模板文案，换图在左边完成。';fields.append(p);}
 $('fillNote').textContent=i===0?'装箱清单仅用于核对实拍，主图保持无叠字。':i===2?'只勾选需要上图的 OE。后台搜索词请留在未勾选状态。':'留空的选填文案可在确认资料后补充。';
 for(const [key,label,source] of assets[i]){
   const card=document.createElement('label');card.className='fill-image';
   const chosen=pictures[i][key]||photos[source];
   const thumbnail=document.createElement(chosen?'img':'span');
   if(chosen){thumbnail.src=chosen.src;thumbnail.alt=label;}
   else{thumbnail.className='image-empty';thumbnail.textContent='待补图片';}
   const upload=document.createElement('input');upload.type='file';upload.accept='image/png,image/jpeg,image/webp';
   upload.onchange=()=>{
     const file=upload.files[0];if(!file)return;
     const reader=new FileReader();
     reader.onload=()=>{const picture=new Image();picture.onload=()=>{
       pictures[i][key]=picture;redrawSlot(i);if(i===activeSlot)syncImagePanel();
       if(i===activeSlot){const image=document.createElement('img');image.src=picture.src;image.alt=label;card.replaceChild(image,card.querySelector('img,.image-empty'));}
     };picture.onerror=()=>status('图片读取失败。');picture.src=reader.result;};
     reader.readAsDataURL(file);
   };
   card.append(label,thumbnail,upload);images.append(card);
 }
 
 if(!assets[i].length&&i!==3){const p=document.createElement('small');p.textContent='本图使用固定底图和右侧适配资料。';images.append(p);}
 const materials=images.closest('.fill-assets');
 if(materials)materials.hidden=i===3||i>=10;

 redrawSlot(i);syncTextPanel();syncImagePanel();showDraftReview();
}

function syncTextPanel(){
  const layer=$('freeLayer');
  layer.replaceChildren(new Option('点击图中文字或选择图层',''));
  for(const {t} of textHits)layer.add(new Option(t.value.replaceAll('\n',' ').slice(0,36)||'空白文字',t.key));
  const t=textHits.find(hit=>hit.t.key===activeText)?.t;
  layer.value=t?.key||'';
  $('freeProperties').disabled=!t;$('freeRemove').disabled=!t;
  if(!t)return;
  $('freeValue').value=t.value;$('freeFont').value=t.font;$('freeSize').value=t.size;
  $('freeAlign').value=t.align;$('freeBold').checked=t.bold;$('freeItalic').checked=t.italic;
  $('freeColor').value=t.color.length===4?'#'+[...t.color.slice(1)].map(c=>c+c).join(''):t.color;
}
function editText(change){
  if(!activeText)return;
  const edits=typography[activeSlot].overrides;
  edits[activeText]={...edits[activeText],...change};markDraftEdited();
  redrawSlot(activeSlot);
}
function selectText(key){groupKeys.clear();updateGroupToolbar();if(key)showWorkspaceTab('layers');activeText=key;activeImage='';art($('fillPreview'),activeSlot);syncTextPanel();syncImagePanel();}
function placeMode(on){
  placing=on;$('fillPreview').classList.toggle('placing',on);
  $('freeHint').textContent=on?'在左侧大图点击任意位置。':'点击大图里的文字即可选中并拖动。';
}
$('freeAdd').onclick=()=>placeMode(!placing);
$('freeLayer').onchange=()=>selectText($('freeLayer').value);
$('freeRemove').onclick=()=>{editText({deleted:true});selectText('');};
const styleFields={freeValue:'value',freeFont:'font',freeSize:'size',freeColor:'color',freeAlign:'align',freeBold:'bold',freeItalic:'italic'};
for(const [id,key] of Object.entries(styleFields)){
  $(id).oninput=e=>{
    const input=e.target;
    if(key==='size'&&input.value==='')return;
    const value=key==='size'?Math.max(8,Math.min(200,Number(input.value))):input.type==='checkbox'?input.checked:input.value;
    editText({[key]:value});
  };
  $(id).onchange=syncTextPanel;
}
const stage=$('fillPreview');
function canvasPoint(event){
  const box=stage.getBoundingClientRect();
  const scale=Math.min(box.width/stage.width,box.height/stage.height);
  const width=stage.width*scale,height=stage.height*scale;
  return [(event.clientX-box.left-(box.width-width)/2)*1000/width,(event.clientY-box.top-(box.height-height)/2)*1000/height];
}
stage.onpointerdown=event=>{
  if(event.button!==0)return;
  stage.focus({preventScroll:true});
  const [x,y]=canvasPoint(event);
  if(!placing&&(beginImageResize(event,x,y)||beginMultiPointer(event,x,y)))return;
  if(placing){
    if(x<0||x>1000||y<0||y>1000)return;
    const key='custom-'+(++textId);
    typography[activeSlot].added.push({key,value:'New text',x,y,size:42,color:'#ffffff',width:1000,align:'left',bold:true,italic:false,font:'Barlow'});
    placeMode(false);selectText(key);art(artCards[activeSlot],activeSlot);
    event.preventDefault();startInlineEdit(key,true);return;
  }
  const match=[...textHits].reverse().find(({bounds:[left,top,w,h]})=>x>=left&&x<=left+w&&y>=top&&y<=top+h);
  if(match){selectText(match.t.key);dragText={x:x-match.t.x,y:y-match.t.y};stage.setPointerCapture(event.pointerId);return;}
  const image=[...imageHits].reverse().find(({bounds:[left,top,w,h]})=>x>=left&&x<=left+w&&y>=top&&y<=top+h);
  selectImage(image?String(image.role):'');
  if(image){dragImage={x:x-image.x,y:y-image.y};stage.setPointerCapture(event.pointerId);}
};

stage.onpointerleave=()=>{if(!imageResize)stage.style.cursor='';};
stage.onpointermove=event=>{
  updateResizeCursor(...canvasPoint(event));
  if(imageResize){resizeSelectedImage(event);return;}
  if(marquee||groupDrag){moveMultiPointer(event);return;}
  if(!dragText&&!dragImage)return;
  const [x,y]=canvasPoint(event);
  if(dragImage){editImage({x:Math.min(1000,Math.max(0,x-dragImage.x)),y:Math.min(1000,Math.max(0,y-dragImage.y))});return;}
  editText({x:Math.min(1000,Math.max(0,x-dragText.x)),y:Math.min(1000,Math.max(0,y-dragText.y))});
};
stage.onpointerup=stage.onpointercancel=event=>{if(marquee||groupDrag)endMultiPointer(event);dragText=null;dragImage=null;imageResize=null;updateResizeCursor(...canvasPoint(event));syncTextPanel();syncImagePanel();};


function syncImagePanel(){
  const list=$('freeImageLayer');
  list.replaceChildren(new Option('点击图中图片或选择图层',''));
  for(const hit of imageHits){
    const role=String(hit.role);
    const asset=assets[activeSlot].find(([key])=>String(key)===role);
    list.add(new Option(asset?.[1]||customImages[activeSlot].find(item=>item.key===role)?.name||'填充图片',role));
  }
  list.value=activeImage;
  $('deleteCustomImage').hidden=!customImages[activeSlot].some(item=>item.key===activeImage);
  const item=imageHits.find(hit=>String(hit.role)===activeImage);
  for(const id of ['freeImageScale','freeImageOpacity','freeImageReset'])$(id).disabled=!item;
  if(item){$('freeImageScale').value=item.scale;$('freeImageOpacity').value=item.opacity;}
  else{$('freeImageScale').value='';$('freeImageOpacity').value='';}
}
function selectImage(key){
  groupKeys.clear();updateGroupToolbar();if(key)showWorkspaceTab('layers');activeImage=key;activeText='';art($('fillPreview'),activeSlot);syncTextPanel();syncImagePanel();
}
function editImage(update){
  if(!activeImage)return;
  const settings=imageEdits[activeSlot];
  settings[activeImage]={...settings[activeImage],...update};
  redrawSlot(activeSlot);
}
$('freeImageLayer').onchange=event=>selectImage(event.target.value);
for(const [id,key,min,max] of [['freeImageScale','scale',10,250],['freeImageOpacity','opacity',0,100]]){
  $(id).oninput=event=>{if(event.target.value!=='')editImage({[key]:Math.max(min,Math.min(max,Number(event.target.value)))});};
  $(id).onchange=syncImagePanel;
}
$('freeImageReset').onclick=()=>{delete imageEdits[activeSlot][activeImage];redrawSlot(activeSlot);syncImagePanel();};



const draftReview=Array.from({length:10},()=>({status:'waiting',generated:{}}));
function showDraftReview(){
  const review=draftReview[activeSlot];
  $('reviewStatus').textContent={waiting:'等待生成文案',pending:'本图文案待审核',accepted:'本图文案已确认',template:'本图沿用底图固定文案'}[review.status];
  $('confirmDraft').disabled=review.status!=='pending';
}
function markDraftEdited(){
  if(draftReview[activeSlot].status==='accepted')draftReview[activeSlot].status='pending';
  showDraftReview();
}
$('confirmDraft').onclick=()=>{draftReview[activeSlot].status='accepted';showDraftReview();};

let picker;
function requestFields(i){
  return Object.fromEntries(schema[i].map(([key,,fallback])=>[key,values[i][key]??fallback]));
}
async function requestCopy(indices,instructions=''){
  if(!currentRecord)throw Error('请先查询 SKU');
  const record=currentRecord;
  const slots=indices.filter(i=>i!==0&&schema[i].length).map(i=>({code:codes[i],fields:requestFields(i)}));
  if(!slots.length)throw Error('当前图位没有可生成的文案字段');
  const skill=await picker.getSelection();
  const {copy}=await readAPI(galleryURL+'/copy',{sku:record.sku,skill,slots,instructions});
  if(currentRecord!==record)throw Error('SKU 已更换，请重新生成');
  for(const i of indices){
    const edits=copy[codes[i]]||{};
    let changed=false;
    for(const [key,value] of Object.entries(edits)){
      const review=draftReview[i];
      if(!instructions&&values[i][key]&&values[i][key]!==review.generated[key])continue;
      values[i][key]=value;review.generated[key]=value;changed=true;
    }
    if(changed)draftReview[i].status='pending';
  }
  artCards.forEach(art);selectSlot(activeSlot);
}
$('autoFill').onclick=async()=>{
  const button=$('autoFill');button.disabled=true;$('autoFillStatus').textContent='正在生成套图文案…';
  try{await requestCopy(slotOrder.filter(i=>slotEnabled[i]));$('autoFillStatus').textContent='已生成文案，请逐图审核。';}
  catch(error){$('autoFillStatus').textContent=error.message;}
  finally{button.disabled=false;}
};
let oePage=0;
function renderOEFields(target){
  oePage=Math.max(0,Math.min(oePage,oeRows.length-1));
  const list=document.createElement('div');
  list.className='oe-image-rows';
  const heading=document.createElement('div');heading.className='row';
  const title=document.createElement('strong');title.textContent='OE 与产品明细 · 已自动带入';
  const add=document.createElement('button');add.type='button';add.textContent='添加 OE';
  add.disabled=oeRows.length>=10;
  add.onclick=()=>{oeRows.push({oe:'',name:'',quantity:'',show:true});oePage=oeRows.length-1;markDraftEdited();updateOEFields();};
  const importButton=document.createElement('button');importButton.type='button';importButton.textContent='补回已移除的关联 OE';
  importButton.onclick=()=>{
    for(const [oe,name,quantity,show] of sourceOE){
      if(oeRows.length>=10)break;
      if(!oeRows.some(row=>row.oe===oe))oeRows.push({oe,name,quantity,show});
    }
    updateOEFields();$('autoFillStatus').textContent='已补回候选 OE 和英文品名，请核对显示范围及数量。';
  };
  heading.append(title,add,importButton);const note=document.createElement('small');note.textContent=oeReviewNote;list.append(heading,note);

  const pager=document.createElement('div');pager.className='oe-pager';
  const prev=document.createElement('button');prev.type='button';prev.textContent='上一条';prev.disabled=oePage===0;
  const next=document.createElement('button');next.type='button';next.textContent='下一条';next.disabled=oePage>=oeRows.length-1;
  const jump=document.createElement('select');jump.setAttribute('aria-label','跳到 OE 条目');
  oeRows.forEach((entry,i)=>jump.add(new Option((i+1)+' / '+oeRows.length+' · '+(entry.oe||'新增 OE'),i)));
  jump.value=oePage;
  const move=(page,focus)=>{oePage=page;updateOEFields();const replacement=document.querySelector('.oe-pager '+focus);(replacement?.disabled?document.querySelector('.oe-pager select'):replacement)?.focus({preventScroll:true});};
  prev.onclick=()=>move(oePage-1,'button:first-child');
  next.onclick=()=>move(oePage+1,'button:last-child');
  jump.onchange=()=>move(Number(jump.value),'select');
  pager.append(prev,jump,next);
  if(oeRows.length)list.append(pager);
  const row=oeRows[oePage], index=oePage;
  if(row){
    const card=document.createElement('fieldset');card.className='oe-image-card';
    const legend=document.createElement('legend');legend.textContent='产品 '+(index+1);
    card.append(legend);
    for(const [key,label,type] of [['oe','OE 号码','text'],['name','英文产品名称','text'],['quantity','对应数量','number'],['show','在图中显示','checkbox']]){
      const input=document.createElement('input');input.type=type;
      if(type==='checkbox')input.checked=row[key];else input.value=row[key];
      if(type==='number'){input.min='1';input.step='1';}
      input.oninput=()=>{row[key]=type==='checkbox'?input.checked:input.value;if(key==='oe')jump.options[index].textContent=(index+1)+' / '+oeRows.length+' · '+(row.oe||'新增 OE');redrawSlot(2);markDraftEdited();};
      const wrap=document.createElement('label');
      if(type==='checkbox')wrap.className='form-toggle';
      wrap.append(label,input);card.append(wrap);
    }
    const remove=document.createElement('button');remove.type='button';remove.textContent='移除此行';
    remove.onclick=()=>{oeRows.splice(index,1);markDraftEdited();updateOEFields();};
    card.append(remove);list.append(card);
  }
  target.append(list);
}
function updateOEFields(){
  const target=$('fillFields');
  target.querySelector('.oe-image-rows')?.remove();
  renderOEFields(target);
  redrawSlot(2);
}
$('confirmedPack').addEventListener('input',()=>redrawSlot(2));




const inlineBox=$('inlineText');
function positionInlineEdit(){
  if(!inlineEdit)return;
  const hit=textHits.find(hit=>hit.t.key===inlineEdit.key);
  if(!hit)return;
  const {t,bounds}=hit,[x,y,w,h]=bounds;
  const view=stage.getBoundingClientRect(), parent=stage.parentElement.getBoundingClientRect();
  const scale=Math.min(view.width/stage.width,view.height/stage.height);
  const width=stage.width*scale,height=stage.height*scale;
  const fontSize=Math.max(10,t.size*height/1000);
  const left=view.left-parent.left+(view.width-width)/2+x*width/1000;
  const top=view.top-parent.top+(view.height-height)/2+y*height/1000;
  Object.assign(inlineBox.style,{
    left:left+'px',top:top+'px',
    width:Math.max(Math.min(90,width*.2),Math.min(w*width/1000+22,width-x*width/1000))+'px',
    height:Math.max(fontSize*1.3,h*height/1000+4)+'px',
    fontFamily:'"'+t.font+'", Arial, sans-serif',fontSize:fontSize+'px',
    fontWeight:t.bold?'700':'400',fontStyle:t.italic?'italic':'normal',
    color:t.color,textAlign:t.align
  });
}
function finishInlineEdit(cancel=false){
  if(!inlineEdit)return;
  const {original}=inlineEdit;
  inlineEdit=null;
  inlineBox.hidden=true;
  if(cancel)editText({value:original});
  else art(stage,activeSlot);
  syncTextPanel();
}
function startInlineEdit(key,selectAll=false){
  const hit=textHits.find(hit=>hit.t.key===key);
  if(!hit)return;
  if(inlineEdit)finishInlineEdit();
  selectText(key);
  inlineEdit={key,original:hit.t.value};
  inlineBox.value=hit.t.value;
  inlineBox.hidden=false;
  art(stage,activeSlot);
  positionInlineEdit();
  inlineBox.focus({preventScroll:true});
  if(selectAll)inlineBox.select();
  else inlineBox.setSelectionRange(inlineBox.value.length,inlineBox.value.length);
}
inlineBox.oninput=()=>{if(inlineEdit){editText({value:inlineBox.value});positionInlineEdit();}};
inlineBox.onblur=()=>finishInlineEdit();
inlineBox.onkeydown=event=>{
  if(event.isComposing)return;
  if(event.key==='Escape'||(event.key==='Enter'&&!event.shiftKey)){
    event.preventDefault();event.stopPropagation();
    finishInlineEdit(event.key==='Escape');stage.focus({preventScroll:true});
  }
};
stage.ondblclick=event=>{
  if(placing||multiMode)return;
  const [x,y]=canvasPoint(event);
  const hit=[...textHits].reverse().find(item=>inside(x,y,item.bounds,5));
  if(hit){event.preventDefault();startInlineEdit(hit.t.key);}
};
new ResizeObserver(positionInlineEdit).observe(stage);

function imageHandles([x,y,w,h]){
  return [[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]].map(([horizontal,vertical])=>({
    horizontal,vertical,x:x+(horizontal+1)*w/2,y:y+(vertical+1)*h/2
  }));
}
function closestImageHandle(image,x,y){
  if(!image||multiMode)return null;
  let nearest=null, distance=Infinity;
  for(const handle of imageHandles(image.bounds)){
    const gap=Math.hypot(x-handle.x,y-handle.y);
    if(gap<distance){nearest=handle;distance=gap;}
  }
  return distance<=23?nearest:null;
}
function updateResizeCursor(x,y){
  const image=imageHits.find(hit=>String(hit.role)===activeImage);
  const handle=placing?null:imageResize?.handle||closestImageHandle(image,x,y);
  if(!handle){stage.style.cursor='';return;}
  const {horizontal,vertical}=handle;
  stage.style.cursor=!horizontal?'ns-resize':!vertical?'ew-resize':horizontal===vertical?'nwse-resize':'nesw-resize';
}
function beginImageResize(event,x,y){
  if(!activeImage||event.shiftKey)return false;
  const image=imageHits.find(hit=>String(hit.role)===activeImage);
  const handle=closestImageHandle(image,x,y);
  if(!handle)return false;
  imageResize={image,handle,start:[x,y]};
  stage.setPointerCapture(event.pointerId);
  return true;
}
function resizeSelectedImage(event){
  const {image,handle,start}=imageResize;
  const [x,y]=canvasPoint(event);
  const [left,top,width,height]=image.bounds;
  const {horizontal,vertical}=handle;
  const dx=(x-start[0])*horizontal,dy=(y-start[1])*vertical;
  let nextWidth=Math.max(15,width+dx),nextHeight=Math.max(15,height+dy);
  if(horizontal&&vertical){
    const minimum=Math.max(15/width,15/height);
    const factor=Math.max(minimum,1+(dx*width+dy*height)/(width*width+height*height));
    nextWidth=width*factor;nextHeight=height*factor;
  }
  const fx=nextWidth/width,fy=nextHeight/height;
  const nextLeft=horizontal<0?left+width-nextWidth:left;
  const nextTop=vertical<0?top+height-nextHeight:top;
  editImage({
    x:nextLeft-(left-image.x)*fx,
    y:nextTop-(top-image.y)*fy,
    stretchX:image.stretchX*fx,
    stretchY:image.stretchY*fy
  });
}

function layerHits(){
  return [
    ...imageHits.map(hit=>({...hit,key:'image:'+hit.role,type:'image'})),
    ...textHits.map(({t,bounds})=>({key:'text:'+t.key,id:t.key,type:'text',bounds,x:t.x,y:t.y,size:t.size,width:t.width}))
  ];
}
function selectedHits(){return layerHits().filter(hit=>groupKeys.has(hit.key));}
function unionBounds(hits){
  if(!hits.length)return null;
  const left=Math.min(...hits.map(({bounds:b})=>b[0]));
  const top=Math.min(...hits.map(({bounds:b})=>b[1]));
  const right=Math.max(...hits.map(({bounds:b})=>b[0]+b[2]));
  const bottom=Math.max(...hits.map(({bounds:b})=>b[1]+b[3]));
  return [left,top,right-left,bottom-top];
}
function rectangle(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1])];}
function inside(x,y,[left,top,w,h],margin=0){return x>=left-margin&&x<=left+w+margin&&y>=top-margin&&y<=top+h+margin;}
function overlaps([x,y,w,h],[l,t,sw,sh]){return x<=l+sw&&x+w>=l&&y<=t+sh&&y+h>=t;}
function paintSelection(ctx){
  const group=unionBounds(selectedHits());
  const selectedImage=imageHits.find(hit=>String(hit.role)===activeImage);
  const single=textHits.find(hit=>hit.t.key===activeText)||selectedImage;
  const selection=group||single?.bounds;
  if(!selection&&!marquee)return;
  ctx.save();ctx.strokeStyle='#54d8ff';ctx.lineWidth=2;ctx.setLineDash([7,4]);
  if(selection)ctx.strokeRect(...selection);
  if(group){
    ctx.setLineDash([]);ctx.fillStyle='#54d8ff';ctx.fillRect(group[0]+group[2]-9,group[1]+group[3]-9,18,18);
  }
  if(marquee){
    const box=rectangle(marquee.start,marquee.end);
    ctx.fillStyle='#54d8ff26';ctx.fillRect(...box);ctx.strokeRect(...box);
  }
  ctx.restore();
}
function updateGroupToolbar(){
  const count=groupKeys.size;
  $('scaleDownLayers').disabled=!count;$('scaleUpLayers').disabled=!count;
  $('selectionInfo').textContent=count?'已选 '+count+' 个 · 拖动选框移动，拖右下角缩放':'按住左键拖过空白区域即可框选';
}
function setGroup(hits){
  groupKeys=new Set(hits.map(hit=>hit.key));
  activeText='';activeImage='';
  updateGroupToolbar();art(stage,activeSlot);syncTextPanel();syncImagePanel();
}
function clampPoint(x,y){return [Math.max(0,Math.min(1000,x)),Math.max(0,Math.min(1000,y))];}
function beginMultiPointer(event,x,y){
  if(x<0||x>1000||y<0||y>1000)return false;
  const items=selectedHits(), box=unionBounds(items);
  const onHandle=box&&inside(x,y,[box[0]+box[2],box[1]+box[3],0,0],25);
  if(box&&(onHandle||inside(x,y,box))&&!event.shiftKey){
    groupDrag={items,box,start:[x,y],resize:!!onHandle};
  }else{
    const hit=layerHits().some(layer=>inside(x,y,layer.bounds));
    if(hit&&!multiMode&&!event.shiftKey)return false;
    setGroup([]);
    marquee={start:[x,y],end:[x,y]};
  }
  stage.setPointerCapture(event.pointerId);
  return true;
}
function transformGroup(items,box,dx,dy,factor){
  const lower=Math.max(...items.map(item=>item.type==='text'?8/item.size:10/item.scale));
  const upper=Math.min(...items.map(item=>item.type==='text'?300/item.size:400/item.scale));
  factor=Math.min(upper,Math.max(lower,factor));
  const [left,top]=box;
  for(const item of items){
    const position={x:left+(item.x-left)*factor+dx,y:top+(item.y-top)*factor+dy};
    if(item.type==='image'){
      const edits=imageEdits[activeSlot];
      edits[item.role]={...edits[item.role],...position,scale:item.scale*factor};
    }else{
      const edits=typography[activeSlot].overrides;
      edits[item.id]={...edits[item.id],...position,size:item.size*factor,width:item.width*factor};
    }
  }
  markDraftEdited();redrawSlot(activeSlot);
}
function moveMultiPointer(event){
  const end=clampPoint(...canvasPoint(event));
  if(marquee){marquee.end=end;art(stage,activeSlot);return;}
  const {items,box,start,resize}=groupDrag;
  const dx=end[0]-start[0],dy=end[1]-start[1];
  if(resize){
    const w=box[2],h=box[3];
    const factor=1+(dx*w+dy*h)/Math.max(1,w*w+h*h);
    transformGroup(items,box,0,0,factor);
  }else transformGroup(items,box,dx,dy,1);
}
function endMultiPointer(event){
  if(marquee){
    const span=rectangle(marquee.start,marquee.end);
    marquee=null;
    setGroup(event.type==='pointercancel'||Math.max(span[2],span[3])<5?[]:layerHits().filter(hit=>overlaps(span,hit.bounds)));
  }
  groupDrag=null;
}
function scaleSelected(factor){
  const items=selectedHits(),box=unionBounds(items);
  if(box)transformGroup(items,box,0,0,factor);
}
$('marqueeMode').onclick=()=>{
  multiMode=!multiMode;
  $('marqueeMode').setAttribute('aria-pressed',String(multiMode));
  stage.classList.toggle('marquee-enabled',multiMode);
};
$('selectAllLayers').onclick=()=>setGroup(layerHits());
$('scaleDownLayers').onclick=()=>scaleSelected(1/1.15);
$('scaleUpLayers').onclick=()=>scaleSelected(1.15);
const nudgeDirections={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
document.addEventListener('keydown',event=>{
  const direction=nudgeDirections[event.key];
  if(!direction||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey)return;
  if(event.target.closest?.('input,textarea,select,[contenteditable],[role="separator"],dialog'))return;
  if($('batch-page').hidden||document.querySelector('dialog[open]'))return;
  const group=selectedHits();
  const text=textHits.find(hit=>hit.t.key===activeText)?.t;
  const image=imageHits.find(hit=>String(hit.role)===activeImage);
  if(!group.length&&!text&&!image)return;
  event.preventDefault();
  const step=event.shiftKey?10:1;
  const dx=direction[0]*step*1000/(isMain(activeSlot)?1600:970);
  const dy=direction[1]*step*1000/(isMain(activeSlot)?1600:600);
  if(group.length){transformGroup(group,unionBounds(group),dx,dy,1);return;}
  const position=text||image;
  const move={x:position.x+dx,y:position.y+dy};
  if(text){editText(move);syncTextPanel();}
  else{editImage(move);syncImagePanel();}
});



$('addCustomImage').onclick=()=>$('customImageFile').click();
$('customImageFile').onchange=event=>{
  const file=event.target.files[0], slot=activeSlot;
  event.target.value='';
  if(!file)return;
  const url=URL.createObjectURL(file), image=new Image();
  image.onload=()=>{
    const key='custom-image-'+(++customImageId);
    customImages[slot].push({key,image,name:file.name});
    redrawSlot(slot);
    if(slot===activeSlot)selectImage(key);
    URL.revokeObjectURL(url);
  };
  image.onerror=()=>{
    URL.revokeObjectURL(url);$('selectionInfo').textContent='无法打开图片，请选择 PNG、JPG 或 WebP。';
  };
  image.src=url;
};
$('deleteCustomImage').onclick=()=>{
  const items=customImages[activeSlot], index=items.findIndex(item=>item.key===activeImage);
  if(index<0)return;
  items.splice(index,1);delete imageEdits[activeSlot][activeImage];
  selectImage('');redrawSlot(activeSlot);
};

function showWorkspaceTab(tab){
  const layerMode=tab==='layers';
  $('copyTab').setAttribute('aria-pressed',String(!layerMode));
  $('layerTab').setAttribute('aria-pressed',String(layerMode));
  $('copyPane').hidden=layerMode;
  $('layerPane').hidden=!layerMode;
}
$('copyTab').onclick=()=>showWorkspaceTab('copy');
$('layerTab').onclick=()=>showWorkspaceTab('layers');



function clearDragStyle(){
  $('grid').querySelectorAll('.dragging,.drop-before,.drop-after').forEach(node=>node.classList.remove('dragging','drop-before','drop-after'));
}
function moveSlot(source,target,after){
  if(source===target||!slotOrder.includes(source)||!slotOrder.includes(target))return;
  slotOrder.splice(slotOrder.indexOf(source),1);
  slotOrder.splice(slotOrder.indexOf(target)+(after?1:0),0,source);
  updateSlotVisibility();
}
function bindSlotDrag(button,index){
  button.draggable=true;button.dataset.slot=String(index);
  button.ondragstart=event=>{
    draggedSlot=index;button.classList.add('dragging');
    event.dataTransfer.setData('text/plain',String(index));event.dataTransfer.effectAllowed='move';
  };
  button.ondragover=event=>{
    if(draggedSlot===null||draggedSlot===index)return;
    event.preventDefault();event.dataTransfer.dropEffect='move';
    const after=event.clientX>button.getBoundingClientRect().left+button.offsetWidth/2;
    button.classList.toggle('drop-after',after);button.classList.toggle('drop-before',!after);
  };
  button.ondragleave=event=>{if(!button.contains(event.relatedTarget))button.classList.remove('drop-before','drop-after');};
  button.ondrop=event=>{
    if(draggedSlot===null)return;
    event.preventDefault();
    moveSlot(draggedSlot,index,event.clientX>button.getBoundingClientRect().left+button.offsetWidth/2);
    draggedSlot=null;clearDragStyle();
  };
  button.ondragend=()=>{draggedSlot=null;clearDragStyle();};
}
function syncSlotInstruction(){
  const state=slotInstructions[activeSlot];
  $('slotInstructionPanel').open=state.enabled;
  $('slotInstruction').value=state.text;
  $('instructionStatus').textContent=state.feedback;
}

$('useSlotInstruction').onclick=event=>{
  event.preventDefault();
  const state=slotInstructions[activeSlot];state.enabled=!state.enabled;syncSlotInstruction();
  if(state.enabled)$('slotInstruction').focus({preventScroll:true});
};
$('slotInstruction').oninput=event=>{
  const state=slotInstructions[activeSlot];
  state.text=event.target.value;state.feedback='';$('instructionStatus').textContent='';
};

$('applySlotInstruction').onclick=async()=>{
  const i=activeSlot,state=slotInstructions[i],request=state.text.trim(),button=$('applySlotInstruction');
  if(!request){$('slotInstruction').focus();return;}
  button.disabled=true;state.feedback='正在修改…';syncSlotInstruction();
  try{await requestCopy([i],request);state.feedback='已修改，请审核左侧预览。';}
  catch(error){state.feedback=error.message;}
  finally{button.disabled=false;if(i===activeSlot)syncSlotInstruction();}
};
let selectedTemplate=0;
function updateSlotVisibility(){
  for(const i of slotOrder){const card=artCards[i].parentElement;card.hidden=!slotEnabled[i];$('grid').append(card);}
  document.querySelector('.slot-count').textContent=slotEnabled.filter(Boolean).length+' 张';
}
function showTemplates(message=''){
  const list=$('templateSlots');
  list.replaceChildren();
  slotOrder.filter(i=>!slotDeleted[i]).forEach(i=>list.add(new Option(codes[i]+' · '+notes[i]+(slotEnabled[i]?'':'（已停用）'),i)));
  list.value=selectedTemplate;
  $('templateName').value=notes[selectedTemplate];
  const image=templates[selectedTemplate], preview=$('templateImage');
  preview.hidden=!image;
  if(image)preview.src=image.src;
  else preview.removeAttribute('src');
  $('blankTemplate').hidden=!!image;

  $('resetTemplate').textContent=defaultTemplates[selectedTemplate]?'恢复默认底图':'清除底图';
  $('resetTemplate').disabled=!defaultTemplates[selectedTemplate]&&!image;
  $('toggleTemplateSlot').textContent=slotEnabled[selectedTemplate]?'停用图位':'启用图位';
  const onlyEnabled=slotEnabled[selectedTemplate]&&slotEnabled.filter(Boolean).length===1;
  $('toggleTemplateSlot').disabled=onlyEnabled;
  $('deleteTemplate').disabled=onlyEnabled||codes[selectedTemplate]==='MAIN';
  $('templateStatus').textContent=message||'底图按图位尺寸填满，图层位置保留。';
}
function addSlot(group){
  const index=codes.length;
  const prefix=group==='main'?'PT':'A+';
  const number=codes.filter(code=>code.startsWith(prefix)).length+1;
  const code=prefix+String(number).padStart(2,'0');
  codes.push(code);notes.push(group==='main'?'自定义副图':'自定义 A+');
  const insertAfter=slotOrder.findLastIndex(id=>slotGroups[id]===group);
  slotGroups.push(group);slotEnabled.push(true);slotDeleted.push(false);slotInstructions.push({enabled:false,text:'',feedback:''});
  slotOrder.splice(insertAfter+1,0,index);
  templates.push(null);defaultTemplates.push(null);
  values.push({});pictures.push({});imageEdits.push({});typography.push({overrides:{},added:[]});
  customImages.push([]);schema.push([]);assets.push([]);draftReview.push({status:'waiting',generated:{}});
  artCards.push(createArtCard(code,index));updateSlotVisibility();
  selectedTemplate=index;selectSlot(index);showTemplates('已新增 '+code+'，可上传底图。');
}
$('openTemplates').onclick=()=>{selectedTemplate=activeSlot;showTemplates();$('templateDialog').showModal();};
$('templateSlots').onchange=()=>{selectedTemplate=Number($('templateSlots').value);showTemplates();};
$('addPTSlot').onclick=()=>addSlot('main');
$('addAPlusSlot').onclick=()=>addSlot('aplus');
$('toggleTemplateSlot').onclick=()=>{
  const index=selectedTemplate;
  if(slotEnabled[index]&&slotEnabled.filter(Boolean).length===1)return;
  slotEnabled[index]=!slotEnabled[index];
  updateSlotVisibility();
  if(!slotEnabled[index]&&activeSlot===index)selectSlot(slotEnabled.indexOf(true));
  if(slotEnabled[index])selectSlot(index);
  showTemplates(slotEnabled[index]?'已启用 '+codes[index]+'。':'已停用 '+codes[index]+'，下载时跳过该图。');
};
$('replaceTemplate').onclick=()=>$('templateFile').click();
$('templateFile').onchange=async event=>{
  const file=event.target.files[0], index=selectedTemplate;
  event.target.value='';
  if(!file)return;
  const reader=new FileReader();
  reader.onload=async()=>{
    try{
      const image=new Image();image.src=reader.result;await image.decode();
      templates[index]=image;redrawSlot(index);
      if(index===selectedTemplate)showTemplates('已替换 '+codes[index]+' 底图。');
    }catch{showTemplates('无法读取底图，请选择 PNG、JPG 或 WebP。');}
  };
  reader.onerror=()=>showTemplates('无法读取底图。');
  reader.readAsDataURL(file);
};

$('resetTemplate').onclick=()=>{
  const index=selectedTemplate;
  templates[index]=defaultTemplates[index];
  redrawSlot(index);
  showTemplates(defaultTemplates[index]?'已恢复 '+codes[index]+' 的默认底图。':'已清除 '+codes[index]+' 的底图。');
};
$('resetDefaultSet').onclick=()=>{
  let changed=false;
  for(const [index,base] of defaultTemplates.entries()){
    if(!base)continue;
    if(templates[index]!==base){templates[index]=base;changed=true;}
    if(slotDeleted[index]){slotDeleted[index]=false;slotEnabled[index]=true;changed=true;}
  }
  updateSlotVisibility();
  redraw();
  showTemplates(changed?'已恢复这套 10 张默认底图。':'当前已使用这套默认底图。');
};


const galleryDialog=$('skuGallery'), fullGallery=$('skuGalleryFullscreen');
let galleryRecords=[], galleryActive=null, galleryURLs=[], fullURLs=[], gallerySelection=0;
function previewBlob(canvas,type='image/jpeg'){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('图片编码失败')),type,.95));
}
function blobData(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
  });
}
function imageBlob(image){
  if(!image)return null;
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
  canvas.getContext('2d').drawImage(image,0,0);
  return previewBlob(canvas,'image/png').then(blobData);
}
async function captureProject(sku,asin){
  const [images,templatesSaved,replacements,added,cutoutsSaved]=await Promise.all([
    Promise.all(slotOrder.filter(i=>slotEnabled[i]).map(async i=>{
      const canvas=document.createElement('canvas');art(canvas,i,true);
      return {code:codes[i],group:slotGroups[i],source:await blobData(await previewBlob(canvas))};
    })),
    Promise.all(templates.map((image,i)=>image&&image!==defaultTemplates[i]?imageBlob(image):null)),
    Promise.all(pictures.map(async item=>Object.fromEntries(await Promise.all(Object.entries(item).map(async ([key,image])=>[key,await imageBlob(image)]))))),
    Promise.all(customImages.map(items=>Promise.all(items.map(async ({key,name,image})=>({key,name,source:await imageBlob(image)}))))),
    Promise.all([...cutouts].map(async ([index,image])=>[index,await imageBlob(image)])),
  ]);
  return {
    sku,asin,savedAt:Date.now(),title:currentRecord?.name||sku,images,
    project:{codes:[...codes],notes:[...notes],slotGroups:[...slotGroups],slotEnabled:[...slotEnabled],slotDeleted:[...slotDeleted],slotOrder:[...slotOrder],
      values,templatesSaved,replacements,added,cutouts:Object.fromEntries(cutoutsSaved),imageEdits,typography,draftReview,slotInstructions,oeRows,
      pack:$('confirmedPack').value,activeSlot,textId,customImageId}
  };
}
$('saveInGallery').onclick=async()=>{
  const sku=currentRecord?.sku,asin=$('exportAsin').value.trim().toUpperCase();
  if(!sku){$('downloadStatus').textContent='请填写 SKU 后保存。';return;}
  const button=$('saveInGallery');button.disabled=true;
  $('downloadStatus').textContent='正在保存当前套图…';
  try{
    if(inlineEdit)finishInlineEdit();
    await Promise.all([...templates.filter(Boolean),...photos.filter(Boolean)].map(image=>image.decode()));
    await document.fonts.ready;
    const project=await captureProject(sku,/^[A-Z0-9]{10}$/.test(asin)?asin:'');
    await readAPI(galleryURL,project);
    $('downloadStatus').textContent='已保存到图库 · '+sku+' · '+project.images.length+' 张';
  }catch(error){$('downloadStatus').textContent='保存失败：'+error.message;}
  finally{button.disabled=false;}
};
function galleryElement(tag,value,className=''){
  const element=document.createElement(tag);if(value)element.textContent=value;if(className)element.className=className;return element;
}
function galleryImage(entry,urls){
  const url=assetURL(entry.asset);
  const img=document.createElement('img');img.src=url;img.alt=entry.code;return img;
}
function renderProductPreview(root,record,urls){
  root.replaceChildren();urls.splice(0).forEach(url=>URL.revokeObjectURL(url));
  if(!record)return;
  const frame=galleryElement('article','','product-preview');
  frame.append(galleryElement('div','汽车用品 › 配件','product-preview-head'));
  const main=record.images.filter(image=>image.group==='main');
  const ap=record.images.filter(image=>image.group==='aplus');
  const view=galleryElement('div','','product-gallery');
  const thumbs=galleryElement('div','','product-thumbs'),hero=galleryElement('div','','product-hero'),info=galleryElement('div','','product-summary');
  info.append(galleryElement('h2',record.title),galleryElement('p','SKU '+record.sku));
  if(record.asin)info.append(galleryElement('p','ASIN '+record.asin));
  if(record.project.pack)info.append(galleryElement('p','Package quantity: '+record.project.pack));
  const entries=main.map(entry=>{
    const button=galleryElement('button');button.type='button';button.setAttribute('aria-label','查看 '+entry.code);
    const image=galleryImage(entry,urls);button.append(image);thumbs.append(button);
    return {button,image};
  });
  function showHero(index){
    entries.forEach(({button},i)=>button.setAttribute('aria-pressed',String(i===index)));
    const image=entries[index]?.image;
    hero.replaceChildren(image?image.cloneNode():galleryElement('p','此套图没有主副图。'));
  }
  entries.forEach(({button},i)=>button.onclick=()=>showHero(i));showHero(Math.max(0,main.findIndex(image=>image.code==='MAIN')));
  view.append(thumbs,hero,info);frame.append(view);
  if(ap.length){
    const aplus=galleryElement('section','','product-aplus');
    aplus.append(galleryElement('h3','商品详情 · A+'));
    for(const entry of ap)aplus.append(galleryImage(entry,urls));
    frame.append(aplus);
  }
  root.append(frame);
}
function showGalleryRecord(record){
  galleryActive=record||null;
  $('galleryEmpty').hidden=!!record;$('galleryRecord').hidden=!record;
  if(record){
    $('gallerySku').textContent=record.sku;
    $('galleryAsin').textContent=(record.asin?'ASIN '+record.asin+' · ':'')+record.images.length+' 张';
    $('galleryMain').disabled=!record.images.some(image=>image.group==='main');
    $('galleryAPlus').disabled=!record.images.some(image=>image.group==='aplus');
  }
  renderProductPreview($('galleryEmbedded'),record,galleryURLs);
  $('galleryList').querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.sku===record?.sku)));
}
function renderGalleryList(){
  const search=$('gallerySearch').value.trim().toLowerCase();
  const records=galleryRecords.filter(item=>(item.sku+' '+item.asin).toLowerCase().includes(search));
  const list=$('galleryList');list.replaceChildren();
  for(const record of records){
    const button=galleryElement('button',record.sku,'gallery-sku-button');button.type='button';button.dataset.sku=record.sku;
    button.append(galleryElement('small',record.count+' 张'));button.onclick=()=>openGalleryRecord(record.sku);list.append(button);
  }
  $('galleryEmpty').textContent=search?'没有匹配的 SKU。':'暂无套图，先在批量图片页保存一个 SKU。';

  const record=records.find(item=>item.sku===galleryActive?.sku)||records[0];
  if(record)openGalleryRecord(record.sku);
  else{gallerySelection++;showGalleryRecord(null);}

}

async function openGalleryRecord(sku){
  const revision=++gallerySelection;
  try{
    const record=await readAPI(galleryURL+'?'+new URLSearchParams({sku}));
    if(revision===gallerySelection&&galleryDialog.open)showGalleryRecord(record);
  }catch(error){$('galleryStatus').textContent=error.message;}
}
$('openGallery').onclick=async()=>{
  galleryDialog.showModal();$('galleryStatus').textContent='正在读取图库…';
  try{
    galleryRecords=(await readAPI(galleryURL)).items;
    renderGalleryList();$('galleryStatus').textContent=galleryRecords.length+' 个 SKU';
  }catch(error){$('galleryStatus').textContent='无法读取图库：'+error.message;}
};
$('gallerySearch').oninput=renderGalleryList;
$('galleryFullscreen').onclick=()=>{
  if(!galleryActive)return;
  $('galleryFullSku').textContent='SKU '+galleryActive.sku;
  renderProductPreview($('galleryFullContent'),galleryActive,fullURLs);fullGallery.showModal();fullGallery.scrollTop=0;
};
fullGallery.onclose=()=>fullURLs.splice(0).forEach(url=>URL.revokeObjectURL(url));
galleryDialog.onclose=()=>galleryURLs.splice(0).forEach(url=>URL.revokeObjectURL(url));
async function downloadGalleryGroup(group,suffix){
  const record=galleryActive;if(!record)return;
  const prefix=(record.asin||record.sku).replace(/[<>:"/\\|?*]/g,'_');
  const files=await Promise.all(record.images.filter(item=>item.group===group).map(async item=>({
    name:prefix+'.'+item.code+'.jpg',bytes:new Uint8Array(await (await fetch(assetURL(item.asset))).arrayBuffer())
  })));
  const url=URL.createObjectURL(zipFiles(files));const link=document.createElement('a');
  link.href=url;link.download=prefix+'.'+suffix+'.zip';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
$('galleryMain').onclick=()=>downloadGalleryGroup('main','MAIN-PT');
$('galleryAPlus').onclick=()=>downloadGalleryGroup('aplus','A+');
async function reopenImage(blob){
  const image=new Image(),url=URL.createObjectURL(blob);
  image.src=url;
  try{await image.decode();return image;}catch(error){URL.revokeObjectURL(url);throw error;}
}
function replaceList(list,next){list.splice(0,list.length,...next);}
$('galleryEdit').onclick=async()=>{
  const record=galleryActive;if(!record)return;
  const project=record.project;
  const button=$('galleryEdit');button.disabled=true;
  try{
    await loadSku(record.sku,false);
    const [restoredTemplates,restoredPictures,restoredAdded,restoredCutouts]=await Promise.all([
      Promise.all(project.templatesSaved.map((blob,i)=>blob?loadImage(assetURL(blob)):defaultTemplates[i]||null)),
      Promise.all(project.replacements.map(async item=>Object.fromEntries(await Promise.all(Object.entries(item).map(async ([key,blob])=>[key,await loadImage(assetURL(blob))]))))),
      Promise.all(project.added.map(items=>Promise.all(items.map(async ({key,name,asset})=>({key,name,image:await loadImage(assetURL(asset))}))))),
      Promise.all(Object.entries(project.cutouts||{}).map(async ([index,key])=>[Number(index),await loadImage(assetURL(key))])),
    ]);
    const state=structuredClone(project);
    replaceList(codes,state.codes);replaceList(notes,state.notes);replaceList(slotGroups,state.slotGroups);replaceList(slotEnabled,state.slotEnabled);replaceList(slotDeleted,state.slotDeleted||state.codes.map(()=>false));replaceList(slotOrder,state.slotOrder);
    replaceList(values,state.values);replaceList(imageEdits,state.imageEdits);replaceList(typography,state.typography);replaceList(draftReview,state.draftReview);replaceList(slotInstructions,state.slotInstructions);
    replaceList(oeRows,state.oeRows);replaceList(templates,restoredTemplates);replaceList(pictures,restoredPictures);replaceList(customImages,restoredAdded);
    restoredCutouts.forEach(([index,image])=>applyCutout(index,image));
    while(schema.length<codes.length){schema.push([]);assets.push([]);defaultTemplates.push(null);}
    schema.length=codes.length;assets.length=codes.length;defaultTemplates.length=codes.length;
    textId=state.textId;customImageId=state.customImageId;
    $('sku').value=record.sku;$('skuLabel').textContent=record.sku;$('exportAsin').value=record.asin;$('confirmedPack').value=state.pack;
    $('grid').replaceChildren();replaceList(artCards,codes.map(createArtCard));
    updateSlotVisibility();selectSlot(slotEnabled[state.activeSlot]?state.activeSlot:slotEnabled.indexOf(true));redraw();
    galleryDialog.close();$('downloadStatus').textContent='已从图库打开 '+record.sku+'，可以继续编辑。';
  }catch(error){$('galleryStatus').textContent='无法打开编辑：'+error.message;}
  finally{button.disabled=false;}
};


$('renameTemplate').onclick=()=>{
  const input=$('templateName'), name=input.value.trim();
  if(!name){$('templateStatus').textContent='请填写模板名称。';input.focus();return;}
  notes[selectedTemplate]=name;
  artCards[selectedTemplate].parentElement.querySelector('small').textContent=name;
  if(selectedTemplate===activeSlot)$('fillTitle').textContent=codes[activeSlot]+' · '+name;
  showTemplates('已更新 '+codes[selectedTemplate]+' 的模板名称。');
};
$('templateName').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();$('renameTemplate').click();}};
$('deleteTemplate').onclick=()=>{
  const index=selectedTemplate;
  if(codes[index]==='MAIN')return;
  if(slotEnabled[index]&&slotEnabled.filter(Boolean).length===1)return;
  if(!confirm('删除 '+codes[index]+' · '+notes[index]+'？此图位将从当前套图移除。'))return;
  const code=codes[index];
  slotDeleted[index]=true;slotEnabled[index]=false;
  templates[index]=defaultTemplates[index];
  pictures[index]={};customImages[index]=[];imageEdits[index]={};typography[index]={overrides:{},added:[]};
  updateSlotVisibility();
  if(activeSlot===index)selectSlot(slotOrder.find(i=>slotEnabled[i]));
  selectedTemplate=activeSlot;
  showTemplates('已删除 '+code+'，导出时跳过该图。');
};
function openFullPreview(){
  $('previewTitle').textContent=codes[activeSlot]+' · '+notes[activeSlot];
  art($('large'),activeSlot);
  $('preview').showModal();
}
$('openFullPreview').onclick=openFullPreview;

picker=window.createSkillPicker($('batch-skill-settings'),{
  scope:()=> 'automotive-batch-images',
  defaults:['amazon-auto-template-images'],
  onApply:skill=>{$('selectedSkill').textContent=skill;}
});

selectSlot(0);
redraw();
picker.getSelection().then(skill=>{if(skill)$('selectedSkill').textContent=skill;}).catch(()=>{});
Promise.all([400,700].flatMap(weight=>['normal','italic'].flatMap(style=>['Barlow','Barlow Condensed'].map(family=>document.fonts.load(style+' '+weight+' 20px "'+family+'"'))))).then(redraw);


})();
