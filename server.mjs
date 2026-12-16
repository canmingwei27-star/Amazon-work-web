import {UpdateBridge} from './update-bridge.mjs';
import {APP_VERSION,enrichUpdateStatus} from './release-notes.mjs';
const updates=new UpdateBridge(process.env.UPDATE_STATE_DIR||'/updates');
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual} from 'node:crypto';
import {randomBytes} from 'node:crypto';
const csrfToken=randomBytes(32).toString('hex');
import {empty as emptyFitment, validateBackup as validateFitment} from './public/fitment-data.js';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {Accounts} from './auth.mjs';
const dataDir=process.env.DATA_DIR||fileURLToPath(new URL('./data/',import.meta.url));
import {mkdir,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
const workspace={
 directory:dataDir,
 async read(){try{return JSON.parse(await readFile(join(dataDir,'workspace.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;return {version:1,fitment:{oe:{},kits:{}}};}},
 async mutate(fn){const data=await this.read();const result=fn(data);await mkdir(dataDir,{recursive:true});const path=join(dataDir,'workspace.json');await writeFile(path+'.tmp',JSON.stringify(data,null,2),{mode:0o600});await rename(path+'.tmp',path);return result;}
};
const accounts=new Accounts(workspace.directory);const authReady=accounts.init();const loginAttempts=new Map();
async function body(req){let raw='';for await(const c of req){raw+=c;if(Buffer.byteLength(raw)>24*1024*1024)throw new Error('请求超过 24MB');}return JSON.parse(raw);}
const port=Number(process.env.PORT||3000);let running=false;
function same(a,b){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function validDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s??'')&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;}
async function handle(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; img-src 'self' data: https:");
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/healthz')return send(res,200,{status:'ok'});

 await authReady;
 const publicFiles={'/login':'login.html','/login.css':'login.css','/login.js':'login.js','/api.js':'api.js','/mountain-road.jpg':'mountain-road.jpg'};
 if(req.method==='GET'&&publicFiles[url.pathname]){const file=publicFiles[url.pathname];res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.jpg')?'image/jpeg':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(new URL('./public/'+file,import.meta.url)));}
 const user=accounts.current(req);
 if(url.pathname==='/api/auth/status'&&req.method==='GET')return send(res,200,{user,bootstrapRequired:accounts.users.length===0,csrfToken});
 if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!same(req.headers['x-csrf-token']??'',csrfToken))return send(res,403,{error:'请求校验失败，请刷新网页后重试'});
 if(url.pathname==='/api/auth/login'||url.pathname==='/api/auth/bootstrap'){
  if(req.method!=='POST')return send(res,405,{error:'请使用 POST'});
  const now=Date.now(),ip=req.socket.remoteAddress;for(const [k,v]of loginAttempts)if(v.until<now)loginAttempts.delete(k);const attempt=loginAttempts.get(ip)||{count:0,until:now+300000};if(attempt.count>=20)return send(res,429,{error:'尝试过于频繁，请5分钟后再试'});attempt.count++;loginAttempts.set(ip,attempt);
  try{const input=await body(req);if(url.pathname.endsWith('bootstrap'))await accounts.add(input.username,input.password,'admin',true);const session=await accounts.login(input.username,input.password);if(!session)return send(res,401,{error:'账号或密码错误，或账号已停用'});loginAttempts.delete(ip);res.setHeader('Set-Cookie',accounts.cookie(session.token));return send(res,200,{user:session.user});}catch(e){return send(res,400,{error:url.pathname.endsWith('bootstrap')?e.message:'登录失败，请稍后重试'});}
 }
 if(!user){if(['/', '/fitment'].includes(url.pathname)){res.writeHead(302,{Location:'/login','Cache-Control':'no-store'});return res.end();}return send(res,401,{error:'请先登录',loginRequired:true});}
 if(url.pathname==='/api/fitment'){
  const tag = data => '"' + createHash('sha256').update(JSON.stringify(data)).digest('hex') + '"';
  if(req.method==='GET'){
   const data=(await workspace.read()).fitment;
   const payload=data?{version:1,oe:data.oe||{},kits:data.kits||{}}:{version:1,oe:{},kits:{}};
   res.setHeader('ETag',tag(payload));
   return send(res,200,payload);
  }
  if(req.method!=='PUT')return send(res,405,{error:'不支持的方法'});
  let next;
  try{next=validateFitment(await body(req));}
  catch(error){return send(res,400,{error:error.message});}
  try{
   await workspace.mutate(data=>{
    const cur=tag(data.fitment ?? emptyFitment());
    if(req.headers['if-match']&&req.headers['if-match']!==cur&&req.headers['if-match']!==cur.replace(/^"|"$/g,'')){
     const error=new Error('资料已更新，请刷新页面后重新提交。');
     error.code='FITMENT_CONFLICT';
     throw error;
    }
    data.fitment=next;
   });
  }catch(error){
   if(error.code==='FITMENT_CONFLICT')return send(res,412,{error:error.message});
   throw error;
  }
  res.setHeader('ETag',tag(next));
  return send(res,200,{ok:true});
 }
 if(url.pathname==='/api/updates'){
  if(user.role!=='admin')return send(res,403,{error:'仅管理员可管理系统更新'});
  try{if(req.method==='GET')return send(res,200,{...enrichUpdateStatus(await updates.status()),websiteVersion:APP_VERSION});if(req.method!=='POST')return send(res,405,{error:'不支持的方法'});const input=await body(req);if(input.action==='install'&&running)return send(res,409,{error:'数据查询正在执行，请完成后更新'});return send(res,202,await updates.request(input,user));}catch(e){return send(res,400,{error:e.message});}
 }
 if(url.pathname==='/api/auth/logout'&&req.method==='POST'){accounts.logout(req);res.setHeader('Set-Cookie',accounts.cookie('',true));return send(res,200,{ok:true});}
 if(url.pathname==='/api/accounts'){
  if(user.role!=='admin')return send(res,403,{error:'仅管理员可管理账号'});
  try{if(req.method==='GET')return send(res,200,{users:accounts.users.map(u=>accounts.safe(u)),currentUser:user});const input=await body(req);if(req.method==='POST')return send(res,201,await accounts.add(input.username,input.password,input.role||'member'));if(req.method==='PATCH'){if(typeof input.disabled!=='boolean')return send(res,400,{error:'状态无效'});return send(res,200,await accounts.disable(input.id,input.disabled,user));}if(req.method==='DELETE')return send(res,200,await accounts.remove(input.id,user));return send(res,405,{error:'不支持的方法'});}catch(e){return send(res,400,{error:e.message});}
 }
 if(req.method!=='GET')return send(res,405,{error:'仅支持读取'});
 if(url.pathname==='/api/status'){return send(res,200,{version:APP_VERSION,authentication:true,user,csrfToken});}
 const files={'/launcher.css':'launcher.css','/launcher.js':'launcher.js','/mountain-road.jpg':'mountain-road.jpg','/fitment':'fitment.html','/fitment.html':'fitment.html','/fitment.js':'fitment.js','/fitment-data.js':'fitment-data.js','/workbench-theme.css':'workbench-theme.css','/':'index.html','/index.html':'index.html','/style.css':'style.css','/table-scroll.js':'table-scroll.js','/motion.js':'motion.js','/accounts.js':'accounts.js','/updates.js':'updates.js','/api.js':'api.js','/login':'login.html','/login.css':'login.css','/login.js':'login.js'};
 if(!files[url.pathname])return send(res,404,{error:'Not found'});
 try{const file=files[url.pathname];res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.jpg')?'image/jpeg':'text/html; charset=utf-8','Cache-Control':'no-cache'});res.end(await readFile(new URL('./public/'+file,import.meta.url)));}catch{send(res,500,{error:'页面加载失败'});}
}
const server=http.createServer((req,res)=>{handle(req,res).catch(()=>{if(!res.headersSent)send(res,500,{error:'服务器处理失败，请检查配置与磁盘权限'});else res.end();});});
authReady.then(()=>server.listen(port,'0.0.0.0',()=>console.log(`Sellfox dashboard listening on ${server.address().port}`))).catch(()=>{console.error('账号数据初始化失败，请检查数据卷权限');process.exitCode=1;});

