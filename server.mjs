import {keywordRoutes} from './server/features/general/keywords.mjs';
import {imageRoutes} from './server/features/general/images.mjs';
import {updateRoutes} from './server/system/updates/routes.mjs';
import {skillsRoutes} from './server/system/skills/routes.mjs';
import {listingRoutes} from './server/features/listing/routes.mjs';
import {listingPreferences} from './server/features/listing/preferences.mjs';
import {themeRoutes} from './server/system/theme/routes.mjs';
import {automotiveRoutes} from './server/features/automotive/routes.mjs';
import {batchImageRoutes} from './server/features/automotive/batch-images.mjs';
import {AutomotiveStore} from './server/features/automotive/store.mjs';
import {aiRoutes} from './server/system/ai/routes.mjs';
import {accountRoutes} from './server/system/accounts/routes.mjs';
import {PUBLIC_FILES, PRIVATE_FILES} from './server/core/assets.mjs';
import {renderWorkbench} from './server/core/pages.mjs';
// Sellfox 运营中心 HTTP server — thin router on top of lib/* modules.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {UpdateBridge} from './server/system/updates/bridge.mjs';
import {APP_VERSION} from './server/system/updates/releases.mjs';
import {Accounts} from './server/system/accounts/auth.mjs';
import {AiSettings} from './server/system/ai/settings.mjs';
import {MysqlKv, JsonStore} from './server/system/storage/json-store.mjs';
import {AiChat} from './server/system/ai/chat.mjs';
import {SkillCatalog} from './server/system/skills/catalog.mjs';
import {ListingLibrary} from './server/features/listing/library/store.mjs';
import {readBody, sendJson, sendText, redirect, sameSecret, contentTypeFor} from './server/core/http.mjs';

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
const {handleAuth, handleAccounts, handlePassword,handlePresence} = accountRoutes(accounts);
const {handleAi, handleAiChat, handleWorkbenchChat} = aiRoutes(aiSettings, aiChat);
const automotiveCatalog = new AutomotiveStore(store);
const {handleListing, handleListingLibrary} = listingRoutes(aiChat, skillCatalog, listingLibrary, automotiveCatalog);
const handleListingPreferences=listingPreferences(store);
const handleTheme=themeRoutes(store);
const handleAutomotive = automotiveRoutes(store,aiChat,skillCatalog);
const handleBatchImages = batchImageRoutes(store,automotiveCatalog,aiChat,skillCatalog);
const handleSkills = skillsRoutes(skillCatalog,store);
const handleKeywords = keywordRoutes(aiChat,skillCatalog,store);
const handleImages = imageRoutes(aiChat,aiSettings,skillCatalog);
const handleUpdates = updateRoutes(updates);
const port = Number(process.env.PORT || 3000);

const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; img-src 'self' data: blob: https:";

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': CSP,
  };
}

const trackedAiRoutes = new Map([
  ['/api/ai/chat', (req,res)=>handleAiChat(req,res)],
  ['/api/workbench/chat', (req,res,user)=>handleWorkbenchChat(req,res,user)],
  ['/api/listing/generate', (req,res,user)=>handleListing(req,res,user)],
  ['/api/listing/revise', (req,res,user)=>handleListing(req,res,user,true)],
  ...['plan','generate'].map(action=>['/api/general/images/'+action,(req,res)=>handleImages(req,res,action)]),
  ...['classify','roots','extract'].map(action=>['/api/general/keywords/'+action,(req,res,user,url)=>handleKeywords(req,res,url,user)]),
]);

function streamAiRuntime(req,res) {
  res.writeHead(200,{
    'Content-Type':'text/event-stream; charset=utf-8',
    'Cache-Control':'no-cache, no-transform',
    'X-Accel-Buffering':'no',
  });
  let last='';
  const send=(heartbeat=false)=>{
    const current=accounts.current(req);
    if(!current){res.end();return;}
    const next=JSON.stringify(aiChat.runtime(current));
    if(next===last&&!heartbeat)return;
    if(res.writableNeedDrain){res.end();return;}
    if(next===last)res.write(': heartbeat\n\n');
    else {
      last=next;
      res.write('data: '+next+'\n\n');
    }
  };
  const unsubscribe=aiChat.subscribe(send);
  const heartbeat=setInterval(()=>send(true),15000);
  res.once('close',()=>{clearInterval(heartbeat);unsubscribe();});
  send();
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

async function handle(req, res) {
  for (const [k, v] of Object.entries(securityHeaders())) res.setHeader(k, v);
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') return sendJson(res, 200, {status: 'ok'});

  await authReady;

  const publicFile = Object.hasOwn(PUBLIC_FILES, url.pathname) ? PUBLIC_FILES[url.pathname] : null;
  if (req.method === 'GET' && publicFile) return serveStatic(res, publicFile, 'no-store');

  const user = accounts.current(req);
  if (url.pathname === '/api/auth/status' && req.method === 'GET') {
    return sendJson(res, 200, {user, bootstrapRequired: accounts.users.length === 0, csrfToken});
  }
  const presenceBeacon=url.pathname==='/api/accounts/presence'&&req.method==='POST'&&!req.headers['x-csrf-token'];
  if (!presenceBeacon&&!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sameSecret(req.headers['x-csrf-token'] ?? '', csrfToken)) {
    return sendJson(res, 403, {error: '请求校验失败，请刷新网页后重试'});
  }
  if (url.pathname === '/api/auth/login') return handleAuth(req, res, false);
  if (url.pathname === '/api/auth/bootstrap') return handleAuth(req, res, true);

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
  if (url.pathname === '/api/accounts/password') return handlePassword(req,res,user);
  if (url.pathname === '/api/accounts/presence') return handlePresence(req,res,presenceBeacon?csrfToken:null);
  if (url.pathname === '/api/ai') return handleAi(req, res, user);
  if (url.pathname === '/api/ai/runtime/events' && req.method === 'GET') return streamAiRuntime(req,res);
  if (url.pathname === '/api/ai/runtime') {
    if (req.method === 'GET') return sendJson(res,200,aiChat.runtime(user));
    if (req.method !== 'POST') return sendJson(res,405,{error:'不支持的方法'});
    try {
      const input=req.headers['content-type']?.includes('application/json')?await readBody(req,4096):null;
      if(input?.id){
        if(typeof input.id!=='string')return sendJson(res,400,{error:'任务 ID 无效'});
        return sendJson(res,200,aiChat.stopTask(input.id,user));
      }
      if(user.role!=='admin')return sendJson(res,403,{error:'仅管理员可停止全站 AI 任务'});
      return sendJson(res,200,aiChat.stopAll());
    } catch { return sendJson(res,400,{error:'停止请求格式无效'}); }
  }
  const tracked=trackedAiRoutes.get(url.pathname);
  if(req.method==='POST'&&tracked){
    const taskId=String(req.headers['x-workbench-task']||'');
    return aiChat.withOperation(()=>tracked(req,res,user,url),url.pathname,
      /^[a-f0-9-]{36}$/.test(taskId)?taskId:'',{response:res,ownerId:user.id});
  }
  if(url.pathname==='/api/ai/balance'){
    if(user.role!=='admin')return sendJson(res,403,{error:'仅管理员可查看余额'});
    if(req.method!=='GET')return sendJson(res,405,{error:'不支持的方法'});
    try { return sendJson(res,200,await aiChat.balance()); }
    catch { return sendJson(res,502,{error:'暂时无法查询 DeepSeek 余额'}); }
  }
  if (url.pathname === '/api/ai/chat') return handleAiChat(req, res);
  if (url.pathname === '/api/workbench/chat') return handleWorkbenchChat(req,res,user);
  if (['/api/general/images/plan','/api/general/images/generate'].includes(url.pathname)) return handleImages(req,res,url.pathname.split('/').at(-1));
  if (['inspect','classify','extract','preference','library','upload','labels','roots'].some(part=>url.pathname==='/api/general/keywords/'+part)) return handleKeywords(req,res,url,user);
  if (url.pathname === '/api/listing/generate') return handleListing(req, res, user);
  if (url.pathname === '/api/listing/revise') return handleListing(req, res, user, true);
  if (url.pathname === '/api/listing/library') return handleListingLibrary(req, res, url);
  if (url.pathname === '/api/listing/preferences') return handleListingPreferences(req,res,user);
  if (url.pathname === '/api/theme'||url.pathname === '/api/theme/wallpaper') return handleTheme(req,res,url,user);
  if (['/api/skills','/api/skills/preference'].includes(url.pathname)) return handleSkills(req, res, url, user);
  if (['/api/automotive/oe','/api/automotive/sku','/api/automotive/oe/fitment','/api/automotive/oe/image','/api/automotive/sku/image','/api/automotive/sku/common-fitment'].includes(url.pathname)) return handleAutomotive(req,res,url);
  if (['/api/automotive/batch-images','/api/automotive/batch-images/asset','/api/automotive/batch-images/copy'].includes(url.pathname)) return handleBatchImages(req,res,url);
  if (req.method !== 'GET') return sendJson(res, 405, {error: '仅支持读取'});
  if (url.pathname === '/api/status') return sendJson(res, 200, {version: APP_VERSION, authentication: true, user, csrfToken});

  if (url.pathname === '/' || url.pathname === '/index.html') {
    return sendText(res, 200, await renderWorkbench(), 'text/html; charset=utf-8');
  }
  const file = Object.hasOwn(PRIVATE_FILES, url.pathname) ? PRIVATE_FILES[url.pathname] : null;
  if (!file) return sendJson(res, 404, {error: 'Not found'});
  return serveStatic(res, file, 'no-cache');
}

const server = http.createServer((req, res) => {
  aiChat.withOperation(()=>handle(req,res),String(req.url||'').split('?')[0]).catch(() => {
    if (!res.headersSent) sendJson(res, 500, {error: '服务器处理失败，请检查配置与磁盘权限'});
    else res.end();
  });
});
mysqlReady
  .then(() => authReady)
  .then(() => server.listen(port, '0.0.0.0', () => console.log(`Sellfox dashboard listening on ${server.address().port}`)))
  .catch(() => { console.error('账号数据初始化失败，请检查数据卷权限'); process.exitCode = 1; });
