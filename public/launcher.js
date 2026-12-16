// 工作台首页 + 统一的面板/页内导航协调（供各页面模块共享）。
(function () {
  const nav = document.querySelector('nav');
  const home = document.getElementById('tab-launcher');
  const launcher = document.getElementById('launcher');
  const panels = ['launcher', 'ai-panel', 'accounts-panel', 'updates-panel'];

  /** Show exactly one top-level panel; anything else is hidden. */
  function show(panelId) {
    panels.forEach(id => { const el = document.getElementById(id); if (el) el.hidden = id !== panelId; });
    document.body.classList.toggle('launcher-mode', panelId === 'launcher');
    window.scrollTo(0, 0);
  }
  window.__wbShowPanel = show;

  function setNavActive(button) {
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === button));
  }

  nav.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const target = { 'tab-launcher': 'launcher', 'tab-ai': 'ai-panel', 'tab-accounts': 'accounts-panel', 'tab-updates': 'updates-panel' }[button.id];
    if (!target) return;
    show(target);
    setNavActive(button);
  });

  launcher.querySelectorAll('[data-launch]').forEach(button => {
    button.addEventListener('click', () => document.getElementById(button.dataset.launch).click());
  });

  const search = document.getElementById('launcher-search');
  const searchBox = document.getElementById('launcher-searchbox');
  const searchInput = document.getElementById('launcher-query');
  search.addEventListener('click', () => {
    searchBox.hidden = !searchBox.hidden;
    search.setAttribute('aria-expanded', String(!searchBox.hidden));
    if (!searchBox.hidden) return searchInput.focus();
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));
  });
  searchInput.addEventListener('input', () => {
    const query = searchInput.value.trim().toLowerCase();
    let matches = 0;
    launcher.querySelectorAll('.launcher-tile').forEach(tile => {
      tile.hidden = !tile.textContent.toLowerCase().includes(query);
      if (!tile.hidden) matches++;
    });
    document.getElementById('launcher-empty').hidden = matches > 0;
  });

  // /#accounts、/#updates 等深链
  const hashPanels = {accounts: 'tab-accounts', updates: 'tab-updates'};
  function openFromHash() {
    const button = document.getElementById(hashPanels[location.hash.slice(1)] ?? '');
    if (button) button.click();
  }
  window.addEventListener('hashchange', openFromHash);
  openFromHash();

  show('launcher');
  setNavActive(home);
})();
