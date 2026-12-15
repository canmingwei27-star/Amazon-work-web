const nav = document.querySelector('nav');
const home = document.getElementById('tab-launcher');
const launcher = document.getElementById('launcher');
const panelIds = [
  'overview', 'ads-panel', 'wb-panel',
   'accounts-panel', 'sales-panel', 'updates-panel'
];

function showHome() {
  for (const id of panelIds) { const el = document.getElementById(id); if (el) el.hidden = true; }
  launcher.hidden = false;
  window.scrollTo(0, 0);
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
const hashPanels = {accounts: 'accounts-panel', updates: 'updates-panel'};
function openFromHash() {
  const target = document.getElementById(hashPanels[location.hash.slice(1)] ?? '');
  if (target) target.click();
}
window.addEventListener('hashchange', openFromHash);
openFromHash();


/* 统一导航协调：任何非首页入口都先隐藏首页与所有面板，避免残留或误跳回首页。 */
(function(){
  const navEl=document.querySelector('nav');
  if(!navEl) return;
  const allPanels=['launcher','overview','ads-panel','wb-panel','accounts-panel','sales-panel','updates-panel'];
  navEl.addEventListener('click',event=>{
    const btn=event.target.closest('button');
    if(!btn) return;
    const isHome=btn.id==='tab-launcher';
    if(!isHome){
      const launcherEl=document.getElementById('launcher');
      if(launcherEl) launcherEl.hidden=true;
      document.body.classList.remove('launcher-mode');
      window.scrollTo(0,0);
      for(const id of allPanels){const el=document.getElementById(id);if(!el)continue;if(id==='accounts-panel'&&btn.id==='tab-accounts')continue;if(id==='updates-panel'&&btn.id==='tab-updates')continue;if(id!=='launcher'&&id!=='overview'&&id!=='ads-panel'&&id!=='wb-panel'&&id!=='sales-panel')continue;el.hidden=true;}
    }
  },true);
})();

/* 车型配对改为页内加载（iframe），避免整页跳转造成闪烁；点击侧栏或首页卡片均可。 */
(function(){
  const frame=document.getElementById('fitment-frame');
  const panel=document.getElementById('fitment-panel');
  if(!frame||!panel) return;
  const hiddenPanels=['launcher','overview','ads-panel','wb-panel','accounts-panel','sales-panel','updates-panel'];
  function openFitment(event){
    const link=event.target.closest('a[href="/fitment"]');
    if(!link) return;
    event.preventDefault();
    for(const id of hiddenPanels){const el=document.getElementById(id);if(el)el.hidden=true;}
    panel.hidden=false;
    document.body.classList.remove('launcher-mode');
    window.scrollTo(0,0);
    const src=frame.getAttribute('data-src')||'/fitment?embed=1';
    if(frame.getAttribute('src')!==src){frame.setAttribute('data-src',src);frame.src=src;}
    document.querySelectorAll('nav button').forEach(b=>b.classList.remove('active'));
    document.querySelectorAll('nav a').forEach(a=>a.classList.remove('nav-current'));
    link.classList.add('nav-current');
    panel.classList.remove('panel-enter');void panel.offsetWidth;panel.classList.add('panel-enter');
  }
  document.addEventListener('click',openFitment);
})();
