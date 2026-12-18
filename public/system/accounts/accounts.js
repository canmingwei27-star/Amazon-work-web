document.addEventListener('DOMContentLoaded', async () => {
  const $ = s => document.querySelector(s);
  let current;
  const request = async (path, options) => {
    const r = await apiFetch(path, options), s = await r.json();
    if (!r.ok) throw new Error(s.error || '账号操作失败');
    return s;
  };

  async function list() {
    try {
      const data = await request('/api/accounts');
      $('#account-rows').replaceChildren();
      for (const user of data.users) {
        const tr = document.createElement('tr');
        for (const text of [user.username, user.role === 'admin' ? '管理员' : '运营成员', user.disabled ? '已停用' : '正常']) {
          const td = document.createElement('td'); td.textContent = text; tr.append(td);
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
        td.append(toggle);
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
        td.append(del); tr.append(td); $('#account-rows').append(tr);
      }
    } catch (e) { $('#account-status').textContent = e.message; }
  }

  try {
    const s = await request('/api/auth/status');
    current = s.user;
    if (!current) { location.replace('/login'); return; }
    $('#current-user').textContent = current.username + ' · ' + (current.role === 'admin' ? '管理员' : '运营成员');
    $('#tab-accounts').hidden = current.role !== 'admin';
  } catch (e) { $('#current-user').textContent = e.message; }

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
