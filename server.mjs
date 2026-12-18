// Sellfox 运营中心 HTTP server — thin router on top of lib/* modules.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {UpdateBridge} from './update-bridge.mjs';
import {APP_VERSION, enrichUpdateStatus} from './release-notes.mjs';
import {Accounts} from './auth.mjs';
import {AiSettings} from './lib/ai-settings.mjs';
import {MysqlKv, JsonStore} from './lib/kv-mysql.mjs';
import {AiChat} from './lib/ai-chat.mjs';
import {generateListing, listingInput, readListingAttachment, reviseListing} from './lib/listing.mjs';
import {SkillCatalog} from './lib/skill-catalog.mjs';
import {ListingLibrary} from './lib/listing-library.mjs';
import {sendJson, sendText, redirect, readBody, sameSecret, contentTypeFor} from './lib/http-util.mjs';

const csrfToken = randomBytes(32).toString('hex');
const dataDir = process.env.DATA_DIR || fileURLToPath(new URL('./data/', import.meta.url));
const updates = new UpdateBridge(process.env.UPDATE_STATE_DIR || '/updates');
const mysql = new MysqlKv({
  host: process.env.DB_HOST || '',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'amazon_work',
  prefix: process.env.DB_PREFIX || 'app',
});
const mysqlReady = mysql.init().then(enabled => { console.log(enabled ? 'MySQL 存储已启用' : 'MySQL 未配置，使用本地 JSON 存储'); return enabled; }).catch(error => { console.error('MySQL 连接失败，回退本地 JSON 存储：' + (error?.message || error)); mysql.pool = null; return false; });
const store = new JsonStore(dataDir, mysql);
const listingLibrary = new ListingLibrary(store);
const skillCatalog = new SkillCatalog(store);
const accounts = new Accounts(dataDir, {store});
const aiSettings = new AiSettings(dataDir, {store});
const aiChat = new AiChat(aiSettings);
const authReady = accounts.init();
const loginAttempts = new Map();
const listingInFlight = new Set();
const port = Number(process.env.PORT || 3000);

const PUBLIC_FILES = {
  '/login': 'login.html', '/login.css': 'login.css', '/login.js': 'login.js',
  '/api.js': 'api.js', '/mountain-road.jpg': 'mountain-road.jpg',
};
const PRIVATE_FILES = {
  '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css',
  '/launcher.css': 'launcher.css', '/launcher.js': 'launcher.js',
  '/accounts.js': 'accounts.js', '/updates.js': 'updates.js',
  '/motion.js': 'motion.js', '/table-scroll.js': 'table-scroll.js',
  '/workbench-theme.css': 'workbench-theme.css',
  '/ai.js': 'ai.js', '/listing.js': 'listing.js', '/listing-import.js': 'listing-import.js', '/listing.css': 'listing.css',
  '/skills.js': 'skills.js',
};

const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; img-src 'self' data: https:";

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': CSP,
  };
}

async function serveStatic(res, file, cacheControl) {
  try {
    const data = await readFile(new URL('./public/' + file, import.meta.url));
    res.writeHead(200, {'Content-Type': contentTypeFor(file), 'Cache-Control': cacheControl});
    res.end(data);
  } catch {
    sendJson(res, 500, {error: '页面加载失败'});
  }
}

/** Auth: POST /api/auth/login and /api/auth/bootstrap, with per-IP rate limiting. */
async function handleAuth(req, res, url, isBootstrap) {
  if (req.method !== 'POST') return sendJson(res, 405, {error: '请使用 POST'});
  const now = Date.now(), ip = req.socket.remoteAddress;
  for (const [k, v] of loginAttempts) if (v.until < now) loginAttempts.delete(k);
  const attempt = loginAttempts.get(ip) || {count: 0, until: now + 300000};
  if (attempt.count >= 20) return sendJson(res, 429, {error: '尝试过于频繁，请5分钟后再试'});
  attempt.count++; loginAttempts.set(ip, attempt);
  try {
    const input = await readBody(req);
    if (isBootstrap) await accounts.add(input.username, input.password, 'admin', true);
    const session = await accounts.login(input.username, input.password);
    if (!session) return sendJson(res, 401, {error: '账号或密码错误，或账号已停用'});
    loginAttempts.delete(ip);
    res.setHeader('Set-Cookie', accounts.cookie(session.token));
    return sendJson(res, 200, {user: session.user});
  } catch (e) {
    return sendJson(res, 400, {error: isBootstrap ? e.message : '登录失败，请稍后重试'});
  }
}

async function handleAi(req, res, user) {
  try {
    if (req.method === 'GET') return sendJson(res, 200, await aiSettings.publicInfo());
    if (req.method === 'POST') {
      const input = await readBody(req);
      return sendJson(res, 200, await aiSettings.save(input));
    }
    if (req.method === 'DELETE') return sendJson(res, 200, await aiSettings.clear());
    return sendJson(res, 405, {error: '不支持的方法'});
  } catch (e) {
    return sendJson(res, 400, {error: e.message});
  }
}

async function handleAiChat(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, {error: '不支持的方法'});
  try {
    const input = await readBody(req);
    const result = await aiChat.send(input?.message);
    return sendJson(res, 200, result);
  } catch (e) {
    return sendJson(res, 502, {error: e.message});
  }
}

async function handleListing(req, res, user, revise = false) {
  if (req.method !== 'POST') return sendJson(res, 405, {error: '请使用 POST'});
  if (listingInFlight.has(user.id) || listingInFlight.size >= 3) {
    return sendJson(res, 429, {error: '已有生成请求进行中，请稍后再试'});
  }
  listingInFlight.add(user.id);
  try {
    if (revise) {
      try { return sendJson(res, 200, {draft: await reviseListing(aiChat, await readBody(req, 256 * 1024))}); }
      catch (error) { return sendJson(res, 400, {error: error.message}); }
    }
    let input;
    try {
      const body = await readBody(req, 128 * 1024);
      input = body?.attachment ? await readListingAttachment(aiChat, body.attachment) : listingInput(body);
    }
    catch (error) { return sendJson(res, 400, {error: error.message}); }
    try {
      const activeSkill = input.skill ? await skillCatalog.get(input.skill) : await skillCatalog.get('amazon-listing-workflow');
      if (input.skill && !activeSkill?.listing) return sendJson(res, 400, {error:'所选 skill 不可用于 Listing 生成'});
      const draft = await generateListing(aiChat, input, activeSkill);
      return sendJson(res, 200, {sku:input.sku, input:{...input, variant:draft.variant,
        skill:activeSkill?.name || '', skillRevision:activeSkill?.revision || ''}, draft});
    } catch (error) {
      return sendJson(res, 502, {error: error.message});
    }
  } finally { listingInFlight.delete(user.id); }
}

async function handleSkills(req, res, url, user) {
  try {
    if (req.method === 'GET') {
      const name = url.searchParams.get('name');
      if (!name) return sendJson(res, 200, {items:skillCatalog.list(await skillCatalog.records()), canManage:user.role === 'admin'});
      const item = await skillCatalog.get(name);
      return item ? sendJson(res, 200, item) : sendJson(res, 404, {error:'未找到技能'});
    }
    if (user.role !== 'admin') return sendJson(res, 403, {error:'仅管理员可管理技能'});
    const input = await readBody(req, 192 * 1024);
    if (req.method === 'DELETE') return sendJson(res, 200, {items:await skillCatalog.remove(input.name)});
    if (req.method === 'POST' && input.action === 'sync') return sendJson(res, 200, {items:await skillCatalog.sync(input.repository, input.branch)});
    if (req.method === 'POST' && input.action === 'import') return sendJson(res, 200, {items:await skillCatalog.import(input.content)});
    return sendJson(res, 405, {error:'不支持的技能操作'});
  } catch (error) {
    return sendJson(res, 400, {error:error.message});
  }
}

async function handleListingLibrary(req, res, url) {
  if (req.method === 'POST') {
    try {
      const payload = await readBody(req, 256 * 1024);
      return sendJson(res, 200, await listingLibrary.save(payload));
    } catch (error) {
      return sendJson(res, 400, {error: error.message});
    }
  }
  if (req.method !== 'GET') return sendJson(res, 405, {error: '不支持的方法'});
  const sku = url.searchParams.get('sku')?.trim();
  if (sku) {
    if (sku.length > 80) return sendJson(res, 400, {error: 'SKU 格式无效'});
    const record = await listingLibrary.get(sku);
    return record ? sendJson(res, 200, record) : sendJson(res, 404, {error: '未找到该 SKU'});
  }
  const offset = Number(url.searchParams.get('offset') || 0);
  if (!Number.isSafeInteger(offset) || offset < 0) return sendJson(res, 400, {error: '页码无效'});
  const query = (url.searchParams.get('q') || '').trim().slice(0, 160);
  return sendJson(res, 200, await listingLibrary.search(query, offset));
}

async function handleUpdates(req, res, user) {
  if (user.role !== 'admin') return sendJson(res, 403, {error: '仅管理员可管理系统更新'});
  try {
    if (req.method === 'GET') return sendJson(res, 200, {...enrichUpdateStatus(await updates.status()), websiteVersion: APP_VERSION});
    if (req.method !== 'POST') return sendJson(res, 405, {error: '不支持的方法'});
    const input = await readBody(req);
    return sendJson(res, 202, await updates.request(input, user));
  } catch (e) {
    return sendJson(res, 400, {error: e.message});
  }
}

async function handleAccounts(req, res, user) {
  if (user.role !== 'admin') return sendJson(res, 403, {error: '仅管理员可管理账号'});
  try {
    if (req.method === 'GET') return sendJson(res, 200, {users: accounts.users.map(u => accounts.safe(u)), currentUser: user});
    const input = await readBody(req);
    if (req.method === 'POST') return sendJson(res, 201, await accounts.add(input.username, input.password, input.role || 'member'));
    if (req.method === 'PATCH') {
      if (typeof input.disabled !== 'boolean') return sendJson(res, 400, {error: '状态无效'});
      return sendJson(res, 200, await accounts.disable(input.id, input.disabled, user));
    }
    if (req.method === 'DELETE') return sendJson(res, 200, await accounts.remove(input.id, user));
    return sendJson(res, 405, {error: '不支持的方法'});
  } catch (e) {
    return sendJson(res, 400, {error: e.message});
  }
}

async function handle(req, res) {
  for (const [k, v] of Object.entries(securityHeaders())) res.setHeader(k, v);
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') return sendJson(res, 200, {status: 'ok'});

  await authReady;

  const publicFile = PUBLIC_FILES[url.pathname];
  if (req.method === 'GET' && publicFile) return serveStatic(res, publicFile, 'no-store');

  const user = accounts.current(req);
  if (url.pathname === '/api/auth/status' && req.method === 'GET') {
    return sendJson(res, 200, {user, bootstrapRequired: accounts.users.length === 0, csrfToken});
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sameSecret(req.headers['x-csrf-token'] ?? '', csrfToken)) {
    return sendJson(res, 403, {error: '请求校验失败，请刷新网页后重试'});
  }
  if (url.pathname === '/api/auth/login') return handleAuth(req, res, url, false);
  if (url.pathname === '/api/auth/bootstrap') return handleAuth(req, res, url, true);

  if (!user) {
    if (url.pathname === '/') return redirect(res, '/login');
    return sendJson(res, 401, {error: '请先登录', loginRequired: true});
  }

  if (url.pathname === '/api/updates') return handleUpdates(req, res, user);
  if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
    accounts.logout(req);
    res.setHeader('Set-Cookie', accounts.cookie('', true));
    return sendJson(res, 200, {ok: true});
  }
  if (url.pathname === '/api/accounts') return handleAccounts(req, res, user);
  if (url.pathname === '/api/ai') return handleAi(req, res, user);
  if (url.pathname === '/api/ai/chat') return handleAiChat(req, res);
  if (url.pathname === '/api/listing/generate') return handleListing(req, res, user);
  if (url.pathname === '/api/listing/revise') return handleListing(req, res, user, true);
  if (url.pathname === '/api/listing/library') return handleListingLibrary(req, res, url);
  if (url.pathname === '/api/skills') return handleSkills(req, res, url, user);
  if (req.method !== 'GET') return sendJson(res, 405, {error: '仅支持读取'});
  if (url.pathname === '/api/status') return sendJson(res, 200, {version: APP_VERSION, authentication: true, user, csrfToken});

  const file = PRIVATE_FILES[url.pathname];
  if (!file) return sendJson(res, 404, {error: 'Not found'});
  return serveStatic(res, file, 'no-cache');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) sendJson(res, 500, {error: '服务器处理失败，请检查配置与磁盘权限'});
    else res.end();
  });
});
mysqlReady
  .then(() => authReady)
  .then(() => server.listen(port, '0.0.0.0', () => console.log(`Sellfox dashboard listening on ${server.address().port}`)))
  .catch(() => { console.error('账号数据初始化失败，请检查数据卷权限'); process.exitCode = 1; });
