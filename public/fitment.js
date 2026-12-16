import {openEnd, empty, owns, normalize, identifier, merge, identity, canonical, validateBackup} from './fitment-data.js';
const $ = id => document.getElementById(id);
let db = empty(), active, outputName, draft = [], draftOE = '', pending;
let revision = '';
const status = message => $('notice').textContent = message;
async function save(next) {
  const response = await apiFetch('/api/fitment', {
    method: 'PUT',
    headers: {'Content-Type':'application/json', 'If-Match':revision},
    body: JSON.stringify(next)
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '保存失败。');
  revision = response.headers.get('ETag');
  db = next;
  renderLibrary();
}
function yearText([start,end]) {
  return end === start ? String(start) : start+'–'+(end===openEnd?'':end);
}
function parseYears(text) {
  return text.split(/[,，、;；]/).map(part=>{
    const match = part.trim().match(/^(\d{4})(?:\s*([-–—~至+])\s*(\d{4})?)?$/);
    if (!match || +match[1]<1886 || (match[2]==='+' && match[3])) throw Error('无法识别年份 '+part);
    const start = +match[1], end = match[3] ? +match[3] : match[2] ? openEnd : start;
    if (end<start) throw Error('年份结束早于开始 '+part);
    return [start,end];
  });
}
function parseRows(text) {
  return text.split(/\r?\n/).flatMap((line,index)=>{
    if (!line.trim()) return [];
    const columns = line.split(line.includes('\t')?'\t':/[|｜]/).map(normalize);
    if (columns.join('|')==='品牌|车系|车身|底盘及改款|车型及版本|车型行年份') return [];
    try {
      if (columns.length!==6 || !columns[0] || !columns[1] || !columns[4]) throw Error('需要六列，品牌、车系和车型必填。');
      return [{fields:columns.slice(0,5),years:parseYears(columns[5])}];
    } catch(error) { throw Error('第 '+(index+1)+' 行：'+error.message); }
  });
}
const signature = rows => JSON.stringify(canonical(rows).map(row=>[identity(row.fields),row.years]).sort((a,b)=>a[0].localeCompare(b[0])));
function intersection(lists) {
  let rows = canonical(lists[0]);
  for (const list of lists.slice(1)) {
    const byModel = new Map(canonical(list).map(row=>[identity(row.fields),row.years]));
    rows = rows.flatMap(row=>{
      const years = [];
      for (const [a,b] of row.years) for (const [c,d] of byModel.get(identity(row.fields))||[]) {
        if (Math.max(a,c)<=Math.min(b,d)) years.push([Math.max(a,c),Math.min(b,d)]);
      }
      return years.length ? [{fields:row.fields,years:merge(years)}] : [];
    });
  }
  return rows;
}
function parseParts(text) {
  const entries = new Map();
  let block = [], keywords = false, marked = false;
  for (const raw of text.replace(/&nbsp;|&#160;/gi,' ').split(/\r?\n/)) {
    const line = normalize(raw).replace(/^(?:[-•]\s+)/,'').replace(/\\\*/g,'*').replace(/^\*\*(.*?)\*\*$/,'$1');
    if (!line) { block=[]; continue; }
    if (line==='主配件') {
      if (keywords || !block.length || marked) throw Error('主配件标记须紧跟一组实物 OE。');
      block.forEach(entry=>entry.main=true);
      marked=true;
      continue;
    }
    const marker = line.match(/^仅用于后台搜索词\s*[:：]?\s*(.*)$/);
    if (marker && !marker[1]) { keywords=true; block=[]; continue; }
    const isKeyword = keywords || Boolean(marker);
    const value = marker ? marker[1] : line;
    const pieces = value.split('*');
    if (pieces.length>2 || (pieces.length===2 && (isKeyword || !/^\d+$/.test(pieces[1].trim())))) throw Error('请核对数量或搜索词用途：'+line);
    const id = identifier(pieces[0]), quantity = pieces.length===2 ? Number(pieces[1]) : 1;
    if (!Number.isSafeInteger(quantity) || quantity<1) throw Error('数量须为正整数：'+line);
    if (entries.has(id)) throw Error('OE '+id+' 重复。请合并数量，并明确是否为实物或搜索词。');
    const entry = {id,quantity,keyword:isKeyword,main:false};
    entries.set(id,entry);
    if (marked || isKeyword) block=[];
    marked=false;
    if (!isKeyword) block.push(entry);
  }
  if (![...entries.values()].some(entry=>!entry.keyword)) throw Error('至少录入一项实物配件。');
  return [...entries.values()];
}
function formatRows(rows) {
  const brands = new Map();
  for (const {fields:[brand,series,body,chassis,model],years} of rows) {
    const name = brand.toUpperCase(), family = [series,body,chassis?'('+chassis+')':''].filter(Boolean).join(' ');
    if (!brands.has(name)) brands.set(name,new Map());
    const families = brands.get(name);
    if (!families.has(family)) families.set(family,[]);
    families.get(family).push(model+'　'+years.map(yearText).join('、'));
  }
  return [...brands].map(([brand,families])=>'COMPATIBLE WITH '+brand+'\n\n'+[...families].map(([family,models])=>family+'\n'+models.join('\n')).join('\n\n')).join('\n\n');
}
function tab(name) {
  for (const id of ['library','single','kit']) $(id).hidden=id!==name;
  document.querySelectorAll('[data-tab]').forEach(button=>button.classList.toggle('active',button.dataset.tab===name));
}
function button(label,action) {
  const element=document.createElement('button');
  element.type='button';element.textContent=label;element.onclick=()=>guard(action);
  return element;
}
async function guard(action) {
  try { await action(); } catch(error) { status(error.message); }
}
function setDetail(text,name) {
  $('detail').textContent=text;outputName=name;$('download').hidden=!name;
}
function showOE(id, keepDirectory=false) {
  if (!keepDirectory) {
    active={kind:'oe',id};$('detailTitle').textContent=id+' 明细';
    $('directory').replaceChildren();$('intersectionControls').replaceChildren();
  }
  const rows=db.oe[id];
  setDetail('OE '+id+'\n\n'+formatRows(rows)+'\n\nOE '+id+' 适配车型整理完毕，共 '+rows.length+' 条。',id);
}
function showKit(id, showParts=false) {
  active={kind:'kit',id};
  const parts=db.kits[id];
  $('detailTitle').textContent=id+' 适配车型目录';
  const controls=$('intersectionControls');
  controls.replaceChildren();
  $('directory').replaceChildren(button('1 套装明细',()=>{
    controls.replaceChildren();
    const physical=parts.filter(p=>!p.keyword).sort((a,b)=>Number(b.main)-Number(a.main));
    const keywords=parts.filter(p=>p.keyword);
    const text=id+'　'+physical.length+' 种配件 · '+physical.reduce((sum,p)=>sum+p.quantity,0)+' 件\n\n'+physical.map(p=>p.id+' × '+p.quantity+(p.main?'（主配件）':'')).join('\n')+(keywords.length?'\n\n仅用于后台搜索词\n'+keywords.map(p=>p.id).join('\n'):'');
    setDetail(text,id+'-套装明细');
  }));
  parts.forEach((p,index)=>$('directory').append(button((index+2)+' '+p.id+(p.keyword?'（搜索词）':'')+' 明细',()=>{
    controls.replaceChildren();
    if (!owns(db.oe,p.id)) { setDetail('缺少 OE '+p.id+' 的适配资料。'); return; }
    showOE(p.id,true);
  })));
  $('directory').append(button((parts.length+2)+' 套装共同适配车型',()=>{
    const calculate=()=>{
      const ids=[...controls.querySelectorAll('input:checked')].map(input=>input.value);
      if (!ids.length) { setDetail('请至少勾选一个参与计算的 OE。'); return; }
      const missing=ids.filter(x=>!owns(db.oe,x));
      if (missing.length) { setDetail('缺少适配资料：'+missing.join('、')); return; }
      const rows=intersection(ids.map(x=>db.oe[x]));
      setDetail('参与计算的 OE：'+ids.join('、')+'\n\n'+(rows.length?formatRows(rows):'未找到共同适配车型。')+'\n\n套装 '+ids.length+' 个 OE 的共同适配车型整理完毕，共 '+rows.length+' 条。',id+'-共同适配');
    };
    controls.replaceChildren();
    parts.forEach(p=>{
      const label=document.createElement('label'),input=document.createElement('input');
      input.type='checkbox';input.value=p.id;input.checked=!p.keyword;input.onchange=calculate;
      label.append(input,' '+p.id+(p.keyword?'（搜索词）':''));
      controls.append(label);
    });
    calculate();
  }));
  if (showParts) $('directory').firstChild.click();
  else setDetail('选择上方目录项查看明细。');
}
function renderLibrary() {
  const query=$('query').value.trim().toLowerCase();
  for (const [kind,target] of [['oe','oeList'],['kits','kitList']]) {
    const rows=Object.entries(db[kind]).filter(([id,value])=>(id+' '+JSON.stringify(value)+(kind==='kits'?' '+JSON.stringify(value.map(p=>db.oe[p.id]||[])):'')).toLowerCase().includes(query));
    $(target).replaceChildren();
    for (const [id,value] of rows) {
      const line=document.createElement('div'), title=document.createElement('b'), actions=document.createElement('div');
      line.className='record';actions.className='row';title.textContent=id;
      actions.append(button('查看',()=>kind==='oe'?showOE(id):showKit(id)),button('编辑',()=>{
        if (kind==='oe') loadOE(id,value);
        else {
          pending=undefined; $('progress').replaceChildren();
          $('sku').value=id;
          $('parts').value=value.map(p=>p.keyword?'仅用于后台搜索词：'+p.id:p.id+'*'+p.quantity+(p.main?'\n主配件':'')).join('\n\n');tab('kit');
        }
      }),button('删除',async()=>{
        if (kind==='oe' && Object.values(db.kits).some(parts=>parts.some(p=>p.id===id))) throw Error('该 OE 已绑定套装。请先修改或删除相关套装。');
        if (!confirm('删除 '+id+'？')) return;
        const next=structuredClone(db);delete next[kind][id];await save(next);resetDetail();status('已删除 '+id);
      }));
      line.append(title,actions);$(target).append(line);
    }
    if (!rows.length) $(target).textContent=query?'没有匹配资料。':'暂无资料。';
  }
}
function resetDetail() {
  active=undefined;$('detailTitle').textContent='查询结果';$('directory').replaceChildren();$('intersectionControls').replaceChildren();setDetail('在左侧选择 OE 或套装。');
}
function loadOE(id,rows=[]) {
  if (draft.length && !confirm('切换会清空当前暂存批次。继续？')) return;
  draft=[];draftOE='';$('draft').textContent='';
  $('oe').value=id;$('vehicles').required=true;$('vehicles').value=rows.map(r=>[...r.fields,r.years.map(yearText).join('、')].join(' | ')).join('\n');tab('single');
}
function stage() {
  const id=identifier($('oe').value);
  if (draft.length && draftOE!==id) throw Error('暂存已归属 '+draftOE+'，请恢复 OE 后继续。');
  return {id,rows:canonical([...draft,...parseRows($('vehicles').value)])};
}
async function stepKit() {
  const box=$('progress');box.replaceChildren();
  if (!pending) return;
  while (pending.index<pending.parts.length) {
    const current=pending.parts[pending.index].id;
    const previous=pending.parts.slice(0,pending.index).filter(p=>owns(db.oe,p.id));
    const message=document.createElement('p');
    if (!owns(db.oe,current)) {
      message.textContent='已完成 '+pending.index+' / '+pending.parts.length+'，请补录 OE '+current;
      box.append(message,button('补录 '+current,()=>loadOE(current)));return;
    }
    const duplicates=previous.filter(p=>signature(db.oe[p.id])===signature(db.oe[current]));
    if (duplicates.length) {
      message.textContent='已完成 '+pending.index+' / '+pending.parts.length+'。OE '+current+' 与 '+duplicates.map(p=>p.id).join('、')+' 的整份适配清单一致。';
      box.append(message,button('确认当前 OE',async()=>{pending.index++;await stepKit();}));return;
    }
    pending.index++;
  }
  const {id,parts}=pending;
  await save({...db,kits:{...db.kits,[id]:parts}});pending=undefined;
  $('sku').value='';$('parts').value='';tab('library');showKit(id);status('已保存套装 '+id+'，共确认 '+parts.length+' 个 OE。');
}
function download(text,name,type='text/plain') {
  const url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=name.replace(/[<>:"/\\|?*]/g,'_');link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('query').oninput=renderLibrary;
$('batch').onclick=()=>guard(async()=>{
  const {id,rows}=stage();
  if (!rows.length) throw Error('请先填写车型。');
  draft=rows;draftOE=id;$('vehicles').value='';$('vehicles').required=false;
  $('draft').textContent='已为 '+id+' 暂存 '+draft.length+' 条。';
});
$('oeForm').onsubmit=event=>{
  event.preventDefault();
  guard(async()=>{
    const {id,rows}=stage();
    if (!rows.length) throw Error('请填写车型。');
    const existing=owns(db.oe,id);
    if (!confirm('确认将 '+rows.length+' 条车型绑定至 OE '+id+'？'+(existing?' 本次将替换该 OE 的原清单。':''))) return;
    await save({...db,oe:{...db.oe,[id]:rows}});
    draft=[];draftOE='';$('draft').textContent='';$('vehicles').value='';$('vehicles').required=true;
    status('已保存 OE '+id+'。');
    if (pending) {
      if (pending.parts.slice(0,pending.index).some(part=>part.id===id)) pending.index=0;
      tab('kit');await stepKit();
    }
    else {tab('library');showOE(id);}
  });
};
$('kitForm').onsubmit=event=>{
  event.preventDefault();
  guard(async()=>{
    const id=identifier($('sku').value),parts=parseParts($('parts').value);
    if (owns(db.kits,id)&&!confirm('确认更新套装 '+id+'？')) return;
    pending={id,parts,index:0};await stepKit();
  });
};
$('backup').onclick=()=>download(JSON.stringify(db,null,2),'汽配工作台-车型资料备份.json','application/json');
$('restore').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  try {
    const file=$('file').files[0];
    if (!file) return;
    const data=validateBackup(JSON.parse(await file.text()));
    if (confirm('恢复备份会替换当前浏览器的全部车型配对资料。继续？')) {
      await save(data);pending=undefined;draft=[];draftOE='';$('draft').textContent='';$('progress').replaceChildren();resetDetail();tab('library');status('已恢复本地资料。');
    }
  } catch(error) { status(error.message); }
  finally { $('file').value=''; }
};
$('download').onclick=()=>download($('detail').textContent,outputName+'.txt');
try {
  const response = await apiFetch('/api/fitment');
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '工作区资料库暂不可用。');
  db = validateBackup(result);
  revision = response.headers.get('ETag');
} catch (error) {
  status('无法读取工作区资料：'+error.message);
}
renderLibrary();

// 侧栏与主页保持一致：仅管理员显示账号管理与系统更新入口。
try {
  const session = await (await fetch('/api/auth/status', {cache: 'no-store'})).json();
  if (session.user?.role === 'admin') {
    $('side-accounts').hidden = false;
    $('side-updates').hidden = false;
  }
} catch {}

// 内嵌在运营工作台 iframe 中时（window !== top），侧栏导航不能只在本 iframe 里跳转，要通知外层切换面板。
if (window !== window.top) {
  const targetOf = link => {
    const href = link.getAttribute('href') || '';
    if (href === '/fitment') return null;
    if (href.startsWith('/#')) return {hash: href.slice(2)};
    return {hash: ''};
  };
  document.addEventListener('click', event => {
    const link = event.target.closest('aside a[href], .fit-nav a.sf-btn[href]');
    if (!link) return;
    const target = targetOf(link);
    if (!target) return;
    if (target.hash) {
      // 账号管理 / 系统更新：直接通知外层（外层有这些面板）
      event.preventDefault();
      window.top.postMessage({type: 'wb-navigate', hash: target.hash}, location.origin);
      return;
    }
    // 工作台 / 品牌 / 返回工作台：通知外层回到首页；独立打开时走正常链接。
    event.preventDefault();
    window.top.postMessage({type: 'wb-navigate', hash: ''}, location.origin);
  });
}

