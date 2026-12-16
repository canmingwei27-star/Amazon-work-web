document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const tab = $('tab-updates');
  let pending = false, reconnecting = false, active = false;

  const PROGRESS = {starting: 8, downloading: 24, backing_up: 48, restarting: 68, health_check: 88, updated: 100, rolling_back: 76, recovering: 35};
  const PHASES = {idle: '检查完成', starting: '正在连接', downloading: '正在下载', backing_up: '正在备份', restarting: '正在安装', health_check: '正在验证', updated: '更新成功', rolling_back: '正在恢复', rolled_back: '已恢复旧版', error: '需要处理', failed: '需要人工处理', blocked: '已暂停重试', recovering: '正在恢复', not_installed: '未安装助手', cleanup_warning: '清理提醒'};
  const RETRY_PHASES = ['error', 'failed', 'rolled_back', 'blocked', 'recovery_failed', 'cleanup_warning'];
  const BUSY_PHASES = ['starting', 'downloading', 'backing_up', 'restarting', 'health_check', 'rolling_back', 'recovering'];
  const RING_CIRCUMFERENCE = 2 * Math.PI * 23;

  const busy = s => BUSY_PHASES.includes(s.phase);
  const dateText = v => (v ? new Date(v).toLocaleString() : '—');

  async function request(options) {
    const response = await apiFetch('/api/updates', options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '更新服务暂不可用');
    return data;
  }

  function ensureRing() {
    const wrap = $('update-progress-wrap');
    if (!wrap || wrap.querySelector('.upd-ring')) return wrap?.querySelector('.upd-ring') ?? null;
    const ring = document.createElement('span');
    ring.className = 'upd-ring';
    ring.setAttribute('aria-hidden', 'true');
    ring.innerHTML = '<svg viewBox="0 0 56 56"><circle class="ring-track" cx="28" cy="28" r="23"/><circle class="ring-fill" cx="28" cy="28" r="23" stroke-dasharray="' + RING_CIRCUMFERENCE.toFixed(2) + '" stroke-dashoffset="' + RING_CIRCUMFERENCE.toFixed(2) + '"/></svg><span class="ring-icon"><svg viewBox="0 0 24 24"><path d="M12 19V6m0 0-6 6m6-6 6 6"/></svg></span>';
    wrap.insertBefore(ring, wrap.firstChild);
    return ring;
  }

  function renderProgress(state, percent, running) {
    const ring = ensureRing();
    $('update-progress-wrap').hidden = false;
    $('update-progress').value = percent;
    $('update-progress-value').textContent = percent + '%';
    $('update-progress-note').textContent = state.phase === 'updated' ? '安装完成'
      : running ? '按安装阶段估算；下载阶段不代表实际字节进度'
      : state.phase === 'idle' ? '等待安装' : state.message || '等待安装';
    if (ring) {
      const clamped = Math.max(0, Math.min(100, percent));
      ring.querySelector('.ring-fill').style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - clamped / 100));
      ring.dataset.state = state.phase === 'updated' ? 'done' : ['error', 'failed', 'blocked'].includes(state.phase) ? 'error' : 'busy';
    }
  }

  function renderControls(state) {
    const running = busy(state);
    const retry = state.configured && !running && RETRY_PHASES.includes(state.phase);
    const canInstall = state.configured && !running && state.available === true && state.phase === 'idle';
    const canDownload = canInstall;
    $('update-check').disabled = !state.configured || running;
    $('update-auto').disabled = !state.configured || running;
    $('update-auto').checked = state.autoEnabled === true;
    $('update-install').disabled = !canInstall && state.phase !== 'downloaded';
    $('update-install').hidden = retry;
    $('update-retry').disabled = !retry;
    $('update-retry').hidden = !retry;
    $('update-download').disabled = !canDownload;
    $('update-download').hidden = state.phase !== 'idle' || !state.available || !state.configured;
    // v1.3.23 停止安装：下载/备份阶段允许取消，防止 NAS 卡机
    const canStop = running && ['downloading', 'backing_up'].includes(state.phase);
    $('update-stop').hidden = !canStop;
    $('update-stop').disabled = !canStop;
  }

  async function refresh() {
    if (!active) return;
    try {
      const state = await request();
      if (reconnecting) { reconnecting = false; location.reload(); return; }
      pending = false;
      const phaseText = !state.configured ? '助手未连接' : state.available && state.phase === 'idle' ? '发现新版本' : PHASES[state.phase] || state.phase;
      $('update-version').textContent = 'v' + state.websiteVersion;
      $('update-phase').textContent = phaseText;
      const candidate = state.available && state.candidateVersion
        ? '发现新版本 v' + String(state.candidateVersion).replace(/^v/, '') + (state.candidateFeature ? ' · ' + state.candidateFeature : '')
        : '';
      $('update-message').textContent = candidate || state.message || '等待检查';
      const percent = state.phase === 'updated' ? 100 : (PROGRESS[state.phase] ?? 0);
      renderProgress(state, percent, busy(state));
      renderControls(state);
      $('update-setup').hidden = state.configured;
      $('update-meta').textContent = '当前镜像版本：' + (state.currentVersion || '—')
        + ' · 当前特性：' + (state.currentRelease || '—')
        + ' · 提交：' + (state.currentRevision?.slice(0, 7) || '—')
        + ' · 上次检查：' + dateText(state.lastCheckAt)
        + ' · 上次更新：' + dateText(state.lastUpdateAt)
        + (state.backupFile ? ' · 最近备份：' + state.backupFile : '');
    } catch (e) {
      $('update-message').textContent = e.message + '；连接恢复后会继续显示状态。';
      reconnecting = true;
    }
  }

  function setControlsDisabled(disabled) {
    for (const id of ['update-check', 'update-install', 'update-retry', 'update-download', 'update-stop', 'update-auto']) $(id).disabled = disabled;
  }

  async function command(action, extra = {}) {
    if (pending) return;
    pending = true;
    setControlsDisabled(true);
    try {
      await request({method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({action, ...extra})});
      $('update-message').textContent = '请求已提交，等待更新助手处理…';
      setTimeout(refresh, 2500);
    } catch (e) {
      $('update-message').textContent = e.message;
      pending = false;
      setControlsDisabled(false);
    }
  }

  function confirmThen(message, action) {
    return () => { if (confirm(message)) command(action); };
  }

  (async () => {
    try {
      const response = await apiFetch('/api/auth/status');
      const session = await response.json();
      tab.hidden = session.user?.role !== 'admin';
    } catch { return; }
    // 面板显隐由 launcher.js 统一处理；这里只负责刷新数据与轮询。
    tab.addEventListener('click', () => { active = true; refresh(); });
    document.querySelector('nav').addEventListener('click', e => {
      const button = e.target.closest('button');
      if (button && button !== tab) active = false;
    });
    $('update-check').onclick = () => command('check');
    $('update-install').onclick = confirmThen('安装最新已发布镜像？下载期间可继续使用，切换时会短暂停机。失败将恢复旧版容器。', 'install');
    $('update-retry').onclick = confirmThen('重新尝试安装最新已发布镜像？下载期间可继续使用，切换时会短暂停机。失败将恢复旧版容器。', 'install');
    $('update-download').onclick = confirmThen('下载最新镜像？下载期间网站继续运行，不会停机。', 'install');
    $('update-stop').onclick = confirmThen('停止安装？正在进行的下载/备份将立即取消，网站保持运行。', 'stop');
    $('update-auto').onchange = e => command('configure', {autoEnabled: e.target.checked});
    setInterval(() => { if (active && !document.hidden) refresh(); }, 5000);
  })();
});
