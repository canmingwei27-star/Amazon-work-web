(() => {
  const rows = document.getElementById('skill-rows');
  const status = document.getElementById('skill-status');
  const search = document.getElementById('skill-search');
  const sync = document.getElementById('skill-sync');
  const file = document.getElementById('skill-file');
  const importButton = document.getElementById('skill-import');
  const dialog = document.getElementById('skill-details');
  let items = [], canManage = false, busy = false;
  async function request(query = '', method = 'GET', body) {
    const response = await apiFetch('/api/skills' + query, {method,
      ...(body ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '技能操作失败');
    return result;
  }
  function element(tag, value) {
    const el = document.createElement(tag);
    el.textContent = value;
    return el;
  }
  function button(label, action) {
    const el = element('button', label);
    el.type = 'button';
    el.onclick = action;
    return el;
  }
  function render() {
    const query = search.value.trim().toLowerCase();
    rows.replaceChildren();
    for (const skill of items.filter(item => (item.name + ' ' + item.purpose).toLowerCase().includes(query))) {
      const row = element('tr', '');
      row.append(...[skill.name, skill.purpose, skill.source, '已启用'].map(value => element('td', value)));
      const actions = element('td', '');
      actions.className = 'skill-actions';
      actions.append(button('查看', async () => {
        try {
          const detail = await request('?' + new URLSearchParams({name:skill.name}));
          document.getElementById('skill-detail-title').textContent = detail.name + ' · SKILL.md';
          document.getElementById('skill-content').textContent = detail.content;
          dialog.showModal();
        } catch (error) {status.textContent = error.message;}
      }));
      if (canManage) {
        const remove = button('删除', () => {
          if (confirm('从工作台删除 ' + skill.name + '？')) mutate('DELETE',{name:skill.name},'已删除技能');
        });
        remove.className = 'skill-remove';
        remove.disabled = busy;
        actions.append(remove);
      }
      row.append(actions);
      rows.append(row);
    }
    if (!rows.children.length) {
      const row = element('tr','');
      const empty = element('td','没有匹配的技能');
      empty.colSpan = 5;
      row.append(empty);
      rows.append(row);
    }
  }
  async function mutate(method, body, done) {
    if (busy) return;
    busy = true;
    status.textContent = '正在处理…';
    sync.querySelector('button').disabled = importButton.disabled = true;
    render();
    try {
      items = (await request('', method, body)).items;
      status.textContent = done;
    } catch (error) {status.textContent = error.message;}
    finally {
      busy = false;
      sync.querySelector('button').disabled = importButton.disabled = false;
      render();
    }
  }
  window.refreshSkills = async () => {
    if (busy) return;
    try {
      const catalog = await request();
      items = catalog.items;
      canManage = catalog.canManage;
      importButton.hidden = document.getElementById('skill-sync-card').hidden = !canManage;
      render();
    } catch (error) {status.textContent = error.message;}
  };
  search.oninput = render;
  document.getElementById('skill-close').onclick = () => dialog.close();
  sync.onsubmit = event => {
    event.preventDefault();
    mutate('POST',{action:'sync',...Object.fromEntries(new FormData(sync))},'GitHub 技能已同步');
  };
  importButton.onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    try {
      if (selected.size > 150000) throw new Error('SKILL.md 文件过大');
      await mutate('POST',{action:'import',content:await selected.text()},'已导入技能');
    } catch (error) {status.textContent = error.message;}
    finally {file.value = '';}
  };
  if(location.hash === '#skll') window.refreshSkills();
})();
