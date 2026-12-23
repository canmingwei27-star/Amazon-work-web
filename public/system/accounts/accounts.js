document.addEventListener('DOMContentLoaded', async () => {
  const $ = s => document.querySelector(s);
  let current,csrfToken;
  const request = async (path, options) => {
    const r = await apiFetch(path, options), s = await r.json();
    if (!r.ok) throw new Error(s.error || '账号操作失败');
    return s;
  };
  const passwordDialog=$('#password-dialog'),passwordForm=$('#password-form'),passwordStatus=$('#password-status');
  const presenceDots=new Map();
  function showPresence(dot,online){
    const label=online?'在线':'离线';
    dot.classList.toggle('is-online',online);
    dot.title=label;dot.setAttribute('aria-label',label);
  }
  function openPassword(){
    passwordForm.reset();
    passwordStatus.textContent='';
    passwordDialog.showModal();
    passwordForm.elements.currentPassword.focus();
  }
  $('#change-password').onclick=openPassword;
  $('#password-close').onclick=()=>passwordDialog.close();
  passwordDialog.onclose=()=>passwordForm.reset();
  passwordForm.onsubmit=async event=>{
    event.preventDefault();
    const {currentPassword,newPassword,confirmPassword}=Object.fromEntries(new FormData(passwordForm));
    if(newPassword!==confirmPassword){passwordStatus.textContent='两次输入的新密码不一致。';return;}
    const submit=passwordForm.querySelector('[type=submit]');
    submit.disabled=true;
    passwordStatus.textContent='正在保存密码…';
    try{
      await request('/api/accounts/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword,newPassword})});
      passwordForm.reset();
      passwordStatus.textContent='密码已更新，其他会话已退出。';
    }catch(error){passwordStatus.textContent=error.message;}
    finally{submit.disabled=false;}
  };

  async function list() {
    try {
      const data = await request('/api/accounts');
      $('#account-rows').replaceChildren();
      presenceDots.clear();
      for (const user of data.users) {
        const tr = document.createElement('tr');
        for (const text of [user.username, user.role === 'admin' ? '管理员' : '运营成员', user.disabled ? '已停用' : '正常']) {
          const td = document.createElement('td'); td.textContent = text; tr.append(td);
        }
        if(typeof user.online==='boolean'){
          const dot=document.createElement('span');
          dot.className='account-presence';
          dot.setAttribute('role','img');
          showPresence(dot,user.online);
          tr.firstElementChild.append(dot);
          presenceDots.set(user.id,dot);
        }
        const td = document.createElement('td');
        const toggle = document.createElement('button');
        toggle.textContent = user.disabled ? '启用' : '停用';
        toggle.disabled = user.id === current?.id;
        toggle.onclick = async () => {
          if (!confirm((user.disabled ? '启用' : '停用') + '账号 ' + user.username + '？')) return;
          toggle.disabled = true;
          try {
            await request('/api/accounts', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: user.id, disabled: !user.disabled})});
            await list();
          } catch (e) { $('#account-status').textContent = e.message; toggle.disabled = false; }
        };
        if(!user.protected)td.append(toggle);
        const del = document.createElement('button');
        del.type = 'button'; del.textContent = '删除'; del.disabled = user.id === current?.id;
        del.onclick = async () => {
          if (!confirm('永久删除账号 ' + user.username + '？删除后无法恢复，该账号将立即退出登录。')) return;
          del.disabled = true;
          try {
            await request('/api/accounts', {method: 'DELETE', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: user.id})});
            $('#account-status').textContent = '账号已删除：' + user.username;
            await list();
          } catch (e) { $('#account-status').textContent = e.message; del.disabled = false; }
        };
        if(!user.protected)td.append(del);
        if(user.id===current?.id){
          const password=document.createElement('button');
          password.type='button';password.textContent='修改密码';password.onclick=openPassword;
          td.append(password);
        }
        tr.append(td); $('#account-rows').append(tr);
      }
    } catch (e) { $('#account-status').textContent = e.message; }
  }

  try {
    const s = await request('/api/auth/status');
    csrfToken=s.csrfToken;
    current = s.user;
    if (!current) { location.replace('/login'); return; }
    $('#current-user').textContent = current.username + ' · ' + (current.role === 'admin' ? '管理员' : '运营成员');
    $('#tab-accounts').hidden = current.role !== 'admin';
  } catch (e) { $('#current-user').textContent = e.message; }

  const tab=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
  let sequence=0;
  function reportPresence(open){
    if(!current)return;
    return apiFetch('/api/accounts/presence',{
      method:'POST',keepalive:!open,headers:{'Content-Type':'application/json'},body:JSON.stringify({tab,sequence:++sequence,open}),
    }).catch(()=>{});
  }
  reportPresence(true);
  window.addEventListener('pagehide',()=>{
    if(!current)return;
    const sent=csrfToken&&navigator.sendBeacon?.('/api/accounts/presence',
      JSON.stringify({tab,sequence:++sequence,open:false,csrfToken}));
    if(!sent)reportPresence(false);
  });
  window.addEventListener('pageshow',()=>reportPresence(true));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)reportPresence(true);});
  setInterval(async()=>{
    await reportPresence(true);
    if(!current)return;
    try{
      if(current.username.toLowerCase()==='weicanming'&&!$('#accounts-panel').hidden){
        const {users}=await request('/api/accounts');
        for(const user of users){
          const dot=presenceDots.get(user.id);
          if(dot&&typeof user.online==='boolean')showPresence(dot,user.online);
        }
      }
    }catch{}
  },30000);

  $('#logout').onclick = async () => {
    $('#logout').disabled = true;
    try { await request('/api/auth/logout', {method: 'POST'}); location.replace('/login'); }
    catch (e) { alert(e.message); $('#logout').disabled = false; }
  };

  // 面板切换由 launcher.js 统一处理；这里只负责打开账号管理后刷新列表。
  $('#tab-accounts').addEventListener('click', () => { if (typeof list === 'function') list(); });

  $('#account-form').onsubmit = async e => {
    e.preventDefault(); $('#account-create').disabled = true;
    try {
      const data = Object.fromEntries(new FormData(e.target));
      await request('/api/accounts', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});
      e.target.reset();
      $('#account-status').textContent = '账号已创建，请将初始密码通过安全方式交给使用者';
      await list();
    } catch (err) { $('#account-status').textContent = err.message; }
    finally { $('#account-create').disabled = false; }
  };
});
