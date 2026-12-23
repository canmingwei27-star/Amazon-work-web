// 工作台首页 + 统一的面板/页内导航协调（供各页面模块共享）。
(function () {
  const nav = document.querySelector('nav');
  const home = document.getElementById('tab-launcher');
  const launcher = document.getElementById('launcher');
  const features = {
    listing: {panel:'listing-panel', title:'listing', render:route=>window.showListingPage?.(route)},
    automotive: {panel:'automotive-panel', title:'汽配', render:route=>window.showAutomotivePage?.(route)},
    theme: {panel:'theme-panel', title:'主题', render:()=>window.loadSiteTheme?.()},
  };
  const panels = ['launcher', ...Object.values(features).map(feature=>feature.panel), 'skills-panel', 'accounts-panel', 'updates-panel'];

  /** Show exactly one top-level panel; anything else is hidden. */
  function show(panelId) {
    panels.forEach(id => { const el = document.getElementById(id); if (el) el.hidden = id !== panelId; });
    const feature = Object.values(features).find(item=>item.panel===panelId);
    document.body.classList.toggle('launcher-mode', panelId === 'launcher' || Boolean(feature));
    document.querySelector('#page-header h1').textContent = feature?.title || (panelId === 'skills-panel' ? 'skll' : '运营工作台');
    window.scrollTo(0, 0);
  }
  window.__wbShowPanel = show;

  function setNavActive(button) {
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === button));
  }

  nav.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.id.replace(/^tab-/,'');
    const feature = Object.hasOwn(features,id) ? features[id] : null;
    const target = feature?.panel || { 'tab-launcher': 'launcher', 'tab-skills': 'skills-panel', 'tab-accounts': 'accounts-panel', 'tab-updates': 'updates-panel' }[button.id];
    if (!target) return;
    if (event.isTrusted) {
      const hash = feature ? '#'+id : ({'tab-accounts':'#accounts','tab-updates':'#updates','tab-skills':'#skll'}[button.id] || '');
      history.replaceState(null,'',location.pathname + location.search + hash);
    }
    show(target);
    setNavActive(button);
    if (feature) {
      const [current,child] = location.hash.slice(1).split('/');
      feature.render(current === id ? child : undefined);
    }
    if (button.id === 'tab-skills') window.refreshSkills?.();
  });

  launcher.querySelectorAll('[data-launch]').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.launch.replace(/^tab-/,'');
      if (Object.hasOwn(features,id)) history.replaceState(null,'',location.pathname + location.search + '#' + id);
      document.getElementById(button.dataset.launch).click();
    });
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
  const hashPanels = {skll:'tab-skills',accounts:'tab-accounts',updates:'tab-updates',
    ...Object.fromEntries(Object.keys(features).map(id=>[id,'tab-'+id]))};
  function openFromHash() {
    const button = document.getElementById(hashPanels[location.hash.slice(1).split('/')[0]] ?? '');
    if (button) button.click();
  }
  window.addEventListener('hashchange', openFromHash);
  show('launcher');
  setNavActive(home);
  openFromHash();
})();
