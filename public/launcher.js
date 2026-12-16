// 工作台首页 + 统一的面板/页内导航协调（供各页面模块共享）。
(function () {
  const nav = document.querySelector('nav');
  const home = document.getElementById('tab-launcher');
  const launcher = document.getElementById('launcher');
  const panels = ['launcher', 'accounts-panel', 'updates-panel', 'fitment-panel'];

  /** Show exactly one top-level panel; anything else is hidden. */
  function show(panelId) {
    panels.forEach(id => { const el = document.getElementById(id); if (el) el.hidden = id !== panelId; });
    document.body.classList.toggle('launcher-mode', panelId === 'launcher');
    document.body.classList.toggle('fitment-mode', panelId === 'fitment-panel');
    window.scrollTo(0, 0);
  }
  window.__wbShowPanel = show;

  function setNavActive(button) {
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === button));
  }

  nav.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const fitmentLink = nav.querySelector('a[href="/fitment"]');
    const target = { 'tab-launcher': 'launcher', 'tab-accounts': 'accounts-panel', 'tab-updates': 'updates-panel' }[button.id];
    if (!target) return;
    if (fitmentLink) fitmentLink.classList.remove('nav-current');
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

  // 车型配对：页内 iframe 加载，避免整页跳转闪烁；侧栏与首页卡片统一处理。
  const frame = document.getElementById('fitment-frame');
  const fitmentPanel = document.getElementById('fitment-panel');
  function openFitment(event) {
    const link = event.target.closest('a[href="/fitment"]');
    if (!link || !frame || !fitmentPanel) return;
    event.preventDefault();
    show('fitment-panel');
    nav.querySelectorAll('button').forEach(b => b.classList.remove('active'));
    nav.querySelectorAll('a').forEach(a => a.classList.remove('nav-current'));
    link.classList.add('nav-current');
    const src = '/fitment?embed=1';
    if (frame.getAttribute('src') !== src) {
      frame.addEventListener('load', () => {
        try {
          const doc = frame.contentDocument;
          if (!doc || doc.getElementById('wb-embed-style')) return;
          const style = doc.createElement('style');
          style.id = 'wb-embed-style';
          style.textContent = '.app-side{display:none!important}.app-main{margin-left:0!important;max-width:none!important;padding:14px 22px 22px;min-height:100vh}.app-main>header{display:none!important}.fit-nav>a.sf-btn:first-child{display:none!important}';
          doc.head.append(style);
        } catch {}
      }, {once: true});
      frame.src = src;
    }
    fitmentPanel.classList.remove('panel-enter');
    void fitmentPanel.offsetWidth;
    fitmentPanel.classList.add('panel-enter');
  }
  document.addEventListener('click', openFitment);

  // 内嵌车型配对页（iframe）无法直接操作外层面板：通过 postMessage 通知外层导航。
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.data?.type !== 'wb-navigate') return;
    const hash = event.data.hash || '';
    if (!hash) { home ? home.click() : show('launcher'); return; }
    const button = document.getElementById({accounts: 'tab-accounts', updates: 'tab-updates'}[hash] ?? '');
    if (button) button.click();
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
