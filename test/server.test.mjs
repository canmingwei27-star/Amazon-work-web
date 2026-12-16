import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('HTTP：登录、账号权限、退出与代理下 CSRF',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sellfox-http-'));const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),env:{...process.env,PORT:'0',DATA_DIR:dir,DASHBOARD_USER:'tester',DASHBOARD_PASSWORD:'test-password',SELLFOX_MCP_KEY:''},stdio:['ignore','pipe','pipe']});
 try{
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('startup timeout')),10000);child.stdout.on('data',data=>{const m=String(data).match(/listening on (\d+)/);if(m){clearTimeout(timer);resolve(m[1]);}});child.on('error',reject);});const base='http://127.0.0.1:'+port;
 assert.equal((await fetch(base+'/api/updates')).status,401);assert.equal((await fetch(base+'/',{redirect:'manual'})).status,302);assert.equal((await fetch(base+'/login')).status,200);
 const state=await(await fetch(base+'/api/auth/status')).json();assert.equal(state.bootstrapRequired,false);const tokenHeaders={'Content-Type':'application/json','X-CSRF-Token':state.csrfToken};
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:tokenHeaders,body:JSON.stringify({username:'tester',password:'test-password'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];assert(login.headers.get('set-cookie').includes('HttpOnly'));
 const headers={...tokenHeaders,Cookie:cookie};
 for(const p of ['/','/api.js','/style.css','/launcher.css','/launcher.js','/accounts.js','/updates.js','/motion.js','/table-scroll.js'])assert.equal((await fetch(base+p,{headers})).status,200,p);
 for(const p of ['/fitment','/fitment.js','/fitment-data.js']){const r=await fetch(base+p,{headers});assert.equal(r.status,404,p);}
 for(const p of ['/ads.js','/sales.js','/settings.js','/integration.js','/app.js','/workbench.js']){const r=await fetch(base+p,{headers});assert.equal(r.status,404,p);}
 assert.equal((await fetch(base+'/api/updates',{headers})).status,200);assert.equal((await fetch(base+'/api/ai',{headers})).status,200);assert.equal((await fetch(base+'/api/ai/chat',{method:'POST',headers,body:JSON.stringify({message:'hi'})})).status,502);assert.equal((await fetch(base+'/api/updates',{method:'POST',headers,body:JSON.stringify({action:'delete'})})).status,400);
 assert.equal((await fetch(base+'/api/fitment',{headers})).status,404);assert.equal((await fetch(base+'/api/settings',{headers})).status,404);assert.equal((await fetch(base+'/api/workspace',{headers})).status,404);assert.equal((await fetch(base+'/api/integration',{headers})).status,404);
 const created=await fetch(base+'/api/accounts',{method:'POST',headers,body:JSON.stringify({username:'member',password:'member-test-password',role:'member'})});assert.equal(created.status,201);assert(!JSON.stringify(await created.json()).includes('hash'));
 const memberLogin=await fetch(base+'/api/auth/login',{method:'POST',headers:tokenHeaders,body:JSON.stringify({username:'member',password:'member-test-password'})});const memberHeaders={...tokenHeaders,Cookie:memberLogin.headers.get('set-cookie').split(';')[0]};assert.equal((await fetch(base+'/api/accounts',{headers:memberHeaders})).status,403);
 assert.equal((await fetch(base+'/api/updates',{headers:memberHeaders})).status,403);assert.equal((await fetch(base+'/api/updates',{method:'POST',headers:{Cookie:cookie},body:'{}'})).status,403);
 assert.equal((await fetch(base+'/api/auth/logout',{method:'POST',headers})).status,200);assert.equal((await fetch(base+'/',{redirect:'manual'})).status,302);assert.equal((await fetch(base+'/api/accounts',{headers:memberHeaders})).status,403);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await rm(dir,{recursive:true,force:true});}
});
