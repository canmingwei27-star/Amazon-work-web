const nav = document.querySelector('nav');
const home = document.getElementById('tab-launcher');
const launcher = document.getElementById('launcher');
const panelIds = [
  'overview', 'integration-panel', 'ads-panel', 'wb-panel',
  'settings-panel', 'accounts-panel', 'sales-panel', 'updates-panel'
];

function showHome() {
  for (const id of panelIds) document.getElementById(id).hidden = true;
  launcher.hidden = false;
  document.body.classList.add('launcher-mode');
  document.querySelectorAll('nav a').forEach(link => link.classList.remove('nav-current'));
  nav.querySelectorAll('button').forEach(button => button.classList.toggle('active', button === home));
}

nav.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const isHome = button === home;
  launcher.hidden = !isHome;
  document.body.classList.toggle('launcher-mode', isHome);
  document.querySelectorAll('nav a').forEach(link => link.classList.remove('nav-current'));
  if (isHome) showHome();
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
  if (!searchBox.hidden) searchInput.focus();
  else {
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));
  }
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
showHome();

/* 支持从其他页面以 /#section 直达对应面板（工作台、集成分析、接口设置、账号管理、系统更新）。 */
const hashPanels = {integration: 'integration-panel', settings: 'settings-panel', accounts: 'accounts-panel', updates: 'updates-panel'};
function openFromHash() {
  const target = document.getElementById(hashPanels[location.hash.slice(1)] ?? '');
  if (target) target.click();
}
window.addEventListener('hashchange', openFromHash);
openFromHash();
