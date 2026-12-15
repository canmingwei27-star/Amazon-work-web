import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('HTTP：登录、账号权限、退出与代理下 CSRF',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sellfox-http-'));const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),env:{...process.env,PORT:'0',DATA_DIR:dir,DASHBOARD_USER:'tester',DASHBOARD_PASSWORD:'test-password',SELLFOX_MCP_KEY:''},stdio:['ignore','pipe','pipe']});
 try{
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('startup timeout')),10000);child.stdout.on('data',data=>{const m=String(data).match(/listening on (\d+)/);if(m){clearTimeout(timer);resolve(m[1]);}});child.on('error',reject);});const base='http://127.0.0.1:'+port;
 assert.equal((await fetch(base+'/api/settings')).status,401);assert.equal((await fetch(base+'/',{redirect:'manual'})).status,302);assert.equal((await fetch(base+'/login')).status,200);
 const state=await(await fetch(base+'/api/auth/status')).json();assert.equal(state.bootstrapRequired,false);const tokenHeaders={'Content-Type':'application/json','X-CSRF-Token':state.csrfToken};
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:tokenHeaders,body:JSON.stringify({username:'tester',password:'test-password'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];assert(login.headers.get('set-cookie').includes('HttpOnly'));const headers={...tokenHeaders,Cookie:cookie,Origin:'https://external-proxy.example'};
 for(const p of ['/','/api.js','/app.js','/date-range.js','/ads.js','/advanced.js','/settings.js','/workflows.js','/accounts.js','/updates.js'])assert.equal((await fetch(base+p,{headers})).status,200,p);
 assert.equal((await fetch(base+'/api/updates',{headers})).status,200);assert.equal((await fetch(base+'/api/updates',{method:'POST',headers,body:JSON.stringify({action:'delete'})})).status,400);
 const put=await fetch(base+'/api/settings',{method:'PUT',headers,body:JSON.stringify({key:'fake-test-key'})});assert.equal(put.status,200);const config=await(await fetch(base+'/api/settings',{headers})).json();assert.equal(config.configured,true);assert(!JSON.stringify(config).includes('fake-test-key'));
 const denied=await fetch(base+'/api/workspace',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie,Origin:'http://evil.example'},body:'{}'});assert.equal(denied.status,403);
 assert.equal((await fetch(base+'/api/fitment')).status,401);
 assert.equal((await fetch(base+'/fitment',{redirect:'manual'})).status,302);
 assert.match(await (await fetch(base+'/fitment',{headers})).text(), /车型配对/);
 const initialFitment=await fetch(base+'/api/fitment',{headers});
 assert.deepEqual(await initialFitment.json(),{version:1,oe:{},kits:{}});
 const fitment={version:1,oe:{'001':[{fields:['BMW','5 Series','Sedan','E60','545i'],years:[[2002,2005]]}]},kits:{}};
 const writeFitment={method:'PUT',headers:{...headers,'If-Match':initialFitment.headers.get('etag')},body:JSON.stringify(fitment)};
 assert.equal((await fetch(base+'/api/fitment',{...writeFitment,headers:{Cookie:cookie}})).status,403);
 assert.equal((await fetch(base+'/api/fitment',writeFitment)).status,200);
 assert.equal((await fetch(base+'/api/fitment',writeFitment)).status,412);
 assert.deepEqual(await (await fetch(base+'/api/fitment',{headers})).json(),fitment);
 assert.equal((await fetch(base+'/api/workspace',{method:'POST',headers,body:JSON.stringify({collection:'tasks',record:{title:'QA',sku:'QA',status:'待分析'}})})).status,200);const data=await(await fetch(base+'/api/workspace',{headers})).json();assert.equal(data.tasks.length,1);assert(!JSON.stringify(data).includes('fake-test-key'));
 const created=await fetch(base+'/api/accounts',{method:'POST',headers,body:JSON.stringify({username:'member',password:'member-test-password',role:'member'})});assert.equal(created.status,201);assert(!JSON.stringify(await created.json()).includes('hash'));
 const memberLogin=await fetch(base+'/api/auth/login',{method:'POST',headers:tokenHeaders,body:JSON.stringify({username:'member',password:'member-test-password'})});const memberHeaders={...tokenHeaders,Cookie:memberLogin.headers.get('set-cookie').split(';')[0]};assert.equal((await fetch(base+'/api/accounts',{headers:memberHeaders})).status,403);assert.equal((await fetch(base+'/api/settings',{method:'PUT',headers:memberHeaders,body:JSON.stringify({key:'invalid'})})).status,403);
 assert.equal((await fetch(base+'/api/updates',{headers:memberHeaders})).status,403);assert.equal((await fetch(base+'/api/updates',{method:'POST',headers:{Cookie:cookie},body:'{}'})).status,403);
 assert.equal((await fetch(base+'/api/auth/logout',{method:'POST',headers})).status,200);assert.equal((await fetch(base+'/api/workspace',{headers})).status,401);assert.equal((await fetch(base+'/api/workspace',{headers:memberHeaders})).status,200);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await rm(dir,{recursive:true,force:true});}
});
