import {test} from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createServer} from 'node:http';

async function verifyWorkbenchRuntime(base,admin,owner){
 const provider=createServer((req,res)=>{req.resume();res.flushHeaders();});
 await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));
 const streamAbort=new AbortController();
 const deadline=AbortSignal.timeout(5000);
 const post=(path,headers,body)=>fetch(base+path,{method:'POST',headers,body:JSON.stringify(body),signal:deadline});
 try{
   const endpoint='http://127.0.0.1:'+provider.address().port;
   assert.equal((await post('/api/ai',admin,{endpoint,model:'test-model',apiKey:'test-key'})).status,200);
   const stream=await fetch(base+'/api/ai/runtime/events',{headers:owner,signal:AbortSignal.any([streamAbort.signal,deadline])});
   assert.match(stream.headers.get('content-type'),/text\/event-stream/);
   const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader();
   let buffer='';
   async function findTask(predicate){
     for(;;){
       const boundary=buffer.indexOf('\n\n');
       if(boundary>=0){
         const frame=buffer.slice(0,boundary);
         buffer=buffer.slice(boundary+2);
         if(frame.startsWith('data: ')){
           const match=JSON.parse(frame.slice(6)).tasks.find(predicate);
           if(match)return match;
         }
       }else{
         const {done,value}=await reader.read();
         assert(!done,'Task stream ended before the expected update');
         buffer+=value;
       }
     }
   }
   const imageRequest=post('/api/general/images/generate',owner,{type:'listing',slot:'MAIN',prompt:'Test product'});
   const task=await findTask(item=>item.path==='/api/general/images/generate'&&item.phase==='正在生成图片');
   assert.equal(task.state,'进行中');
   assert.equal((await post('/api/ai/runtime',owner,{})).status,403);
   assert.deepEqual(await (await post('/api/ai/runtime',owner,{id:task.id})).json(),{stopped:1});
   assert.equal((await imageRequest).status,400);
   assert.equal((await findTask(item=>item.id===task.id&&item.state==='已停止')).id,task.id);
 }finally{
   streamAbort.abort();
   await fetch(base+'/api/ai',{method:'DELETE',headers:admin});
   provider.closeAllConnections();
   await new Promise(resolve=>provider.close(resolve));
 }
}
test('HTTP：登录、账号权限、退出与代理下 CSRF',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sellfox-http-'));const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url),env:{...process.env,PORT:'0',DATA_DIR:dir,DASHBOARD_USER:'tester',DASHBOARD_PASSWORD:'test-password',SELLFOX_MCP_KEY:''},stdio:['ignore','pipe','pipe']});
 try{
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('startup timeout')),10000);child.stdout.on('data',data=>{const m=String(data).match(/listening on (\d+)/);if(m){clearTimeout(timer);resolve(m[1]);}});child.on('error',reject);});const base='http://127.0.0.1:'+port;
 assert.equal((await fetch(base+'/api/updates')).status,401);assert.equal((await fetch(base+'/',{redirect:'manual'})).status,302);assert.equal((await fetch(base+'/login')).status,200);
 const state=await(await fetch(base+'/api/auth/status')).json();assert.equal(state.bootstrapRequired,false);const tokenHeaders={'Content-Type':'application/json','X-CSRF-Token':state.csrfToken};
 const login=await fetch(base+'/api/auth/login',{method:'POST',headers:tokenHeaders,body:JSON.stringify({username:'tester',password:'test-password'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];assert(login.headers.get('set-cookie').includes('HttpOnly'));
 const headers={...tokenHeaders,Cookie:cookie};
 const preferenceUrl=base+'/api/skills/preference?scope=automotive-oe';
 assert.equal((await fetch(preferenceUrl)).status,401);
 const configSkill=await fetch(base+'/api/skills',{method:'POST',headers,body:JSON.stringify({action:'import',content:'---\nname: demo-fitment\ndescription: Fixture\n---\nExample rules'})});
 assert.equal(configSkill.status,200);
 assert.equal((await fetch(preferenceUrl,{method:'POST',headers,body:JSON.stringify({skill:'demo-fitment'})})).status,200);
 assert.equal((await (await fetch(preferenceUrl,{headers})).json()).skill,'demo-fitment');
 assert.equal((await (await fetch(base+'/api/skills/preference?scope=automotive-sku',{headers})).json()).skill,'');
 const sendAuto = (endpoint,data) => fetch(base+'/api/automotive/'+endpoint,{method:'POST',headers,body:JSON.stringify(data)});
 const photo='data:image/png;base64,AAAA';
 assert.equal((await sendAuto('oe',{oe:'ABC-001',name:'示例阀',fitment:'示例车型',image:photo})).status,200);
 assert.equal((await sendAuto('oe',{oe:'ABC-001',name:'示例阀',fitment:'更新车型'})).status,200);
 const oeResult=await (await fetch(base+'/api/automotive/oe?q=abc-001',{headers})).json();
 assert.equal(oeResult.items[0].oe,'ABC-001');
 assert.equal(oeResult.items[0].hasImage,true);
 assert.equal(oeResult.items[0].image,undefined);
 const exactOE=await (await fetch(base+'/api/automotive/oe?oe=abc-001',{headers})).json();
 assert.equal(exactOE.item.fitment,'更新车型');
 assert.equal(exactOE.item.hasImage,true);
 const partialOE=await (await fetch(base+'/api/automotive/oe?oe=abc',{headers})).json();
 assert.equal(partialOE.item,null);
 const storedPhoto=await fetch(base+'/api/automotive/oe/image?oe=ABC-001',{headers});
 assert.equal(storedPhoto.headers.get('content-type'),'image/png');
 assert.deepEqual(Buffer.from(await storedPhoto.arrayBuffer()),Buffer.from('AAAA','base64'));
 assert.equal((await sendAuto('sku',{sku:'KIT-1',oeList:'MISSING'})).status,400);
 assert.equal((await sendAuto('sku',{sku:'KIT-1',oeList:'abc-001'})).status,200);
 const skuPhoto='data:image/png;base64,AQID';
 assert.equal((await sendAuto('sku',{sku:'KIT-1',oeList:'abc-001',image:skuPhoto})).status,200);
 assert.equal((await sendAuto('sku',{sku:'KIT-1',oeList:'abc-001',notes:'更新备注'})).status,200);
 const skuResult=await (await fetch(base+'/api/automotive/sku?sku=KIT-1',{headers})).json();
 assert.deepEqual(skuResult.oeList,['ABC-001']);
 assert.equal(skuResult.hasImage,true);
 assert.equal(skuResult.imageKey,undefined);
 const skuImageUrl=base+'/api/automotive/sku/image?sku=KIT-1';
 assert.equal((await fetch(skuImageUrl)).status,401);
 assert.deepEqual(Buffer.from(await (await fetch(skuImageUrl,{headers})).arrayBuffer()),Buffer.from('AQID','base64'));
 const csv=await readFile(join(dir,'automotive','records.csv'),'utf8');
 assert.match(csv,/"OE","ABC-001"/);
 assert.match(csv,/"SKU","KIT-1"/);
 const photoPath=csv.match(/"(oe\/[A-Za-z0-9_-]{43}\/auto-img-[A-Za-z0-9_-]{43}\.png)"/)?.[1];
 assert.ok(photoPath);
 assert.deepEqual(await readFile(join(dir,'automotive',photoPath)),Buffer.from('AAAA','base64'));
 const skuPhotoPath=csv.match(/"(sku\/[A-Za-z0-9_-]{43}\/auto-img-[A-Za-z0-9_-]{43}\.png)"/)?.[1];
 assert.ok(skuPhotoPath);
 assert.deepEqual(await readFile(join(dir,'automotive',skuPhotoPath)),Buffer.from('AQID','base64'));
 assert.equal((await sendAuto('sku',{sku:'KIT-1',oeList:'abc-001',image:null})).status,200);
 assert.equal((await fetch(skuImageUrl,{headers})).status,404);
 const catalog=await readFile(join(dir,'automotive','oe-catalog.html'),'utf8');
 assert.ok(catalog.includes('<img src="'+photoPath+'" alt="ABC-001">'));
 assert.ok(catalog.includes('<th>备注</th><th>适配车型</th>'));
 const deleteOE=oe=>fetch(base+'/api/automotive/oe?oe='+oe,{method:'DELETE',headers});
 assert.equal((await deleteOE('ABC-001')).status,400);
 assert.equal((await sendAuto('oe',{oe:'ABC-002',name:'临时配件',image:photo})).status,200);
 assert.equal((await (await fetch(base+'/api/automotive/oe',{headers})).json()).total,2);
 assert.equal((await deleteOE('abc-002')).status,200);
 assert.equal((await deleteOE('ABC-002')).status,200);
 assert.equal((await (await fetch(base+'/api/automotive/oe',{headers})).json()).total,1);
 assert.equal((await fetch(base+'/api/automotive/oe/image?oe=ABC-002',{headers})).status,404);
 assert.doesNotMatch(await readFile(join(dir,'automotive','records.csv'),'utf8'),/ABC-002/);
 assert.equal((await sendAuto('sku',{sku:'KIT-2',oeList:'ABC-002'})).status,400);
 assert.equal((await sendAuto('sku',{sku:'KIT-3',name:'额外套装',oeList:'ABC-001*2'})).status,200);
 const skuDirectory=base+'/api/automotive/sku';
 assert.equal((await fetch(skuDirectory)).status,401);
 const directory=await (await fetch(skuDirectory,{headers})).json();
 assert.equal(directory.total,2);
 assert.deepEqual(directory.items.map(item=>item.sku).sort(),['KIT-1','KIT-3']);
 const filtered=await (await fetch(skuDirectory+'?'+new URLSearchParams({q:'额外套装'}),{headers})).json();
 assert.deepEqual(filtered.items.map(item=>item.sku),['KIT-3']);
 const details=await (await fetch(skuDirectory+'?sku=KIT-3',{headers})).json();
 assert.equal(details.parts[0].quantity,2);
 const editKit={sku:'KIT-3',name:'更新套装',oeList:'ABC-001*3',expectedUpdatedAt:details.updatedAt};
 const editSku=data=>fetch(skuDirectory,{method:'POST',headers,body:JSON.stringify(data)});
 const editResponse=await editSku(editKit);
 assert.equal(editResponse.status,200);
 const edited=await editResponse.json();
 assert.equal(edited.parts[0].quantity,3);
 assert.equal((await editSku(editKit)).status,400);
 const deleteSku=updatedAt=>fetch(skuDirectory+'?'+new URLSearchParams({sku:'KIT-3',updatedAt}),{method:'DELETE',headers});
 assert.equal((await deleteSku(details.updatedAt)).status,400);
 assert.equal((await deleteSku(edited.updatedAt)).status,200);
 assert.equal((await deleteSku(edited.updatedAt)).status,200);
 assert.equal((await fetch(skuDirectory+'?sku=KIT-3',{headers})).status,404);
 assert.equal((await fetch(skuDirectory+'/common-fitment?sku=KIT-3',{headers})).status,400);
 assert.equal((await editSku({...editKit,expectedUpdatedAt:edited.updatedAt})).status,400);
 assert.equal((await (await fetch(skuDirectory,{headers})).json()).total,1);
 assert.equal((await (await fetch(base+'/api/automotive/oe?oe=ABC-001',{headers})).json()).item.oe,'ABC-001');
 assert.equal((await fetch(base+'/api/automotive/oe?q=ABC-001')).status,401);
 for(const p of ['/','/api.js','/style.css','/launcher.css','/launcher.js','/accounts.js','/updates.js','/motion.js','/table-scroll.js'])assert.equal((await fetch(base+p,{headers})).status,200,p);
 for(const p of ['/fitment','/fitment.js','/fitment-data.js']){const r=await fetch(base+p,{headers});assert.equal(r.status,404,p);}
 for(const p of ['/ads.js','/sales.js','/settings.js','/integration.js','/app.js','/workbench.js']){const r=await fetch(base+p,{headers});assert.equal(r.status,404,p);}
 assert.equal((await fetch(base+'/api/updates',{headers})).status,200);assert.equal((await fetch(base+'/api/ai',{headers})).status,200);assert.equal((await fetch(base+'/api/ai/chat',{method:'POST',headers,body:JSON.stringify({message:'hi'})})).status,502);assert.equal((await fetch(base+'/api/updates',{method:'POST',headers,body:JSON.stringify({action:'delete'})})).status,400);
 assert.equal((await fetch(base+'/api/fitment',{headers})).status,404);assert.equal((await fetch(base+'/api/settings',{headers})).status,404);assert.equal((await fetch(base+'/api/workspace',{headers})).status,404);assert.equal((await fetch(base+'/api/integration',{headers})).status,404);
 const created=await fetch(base+'/api/accounts',{method:'POST',headers,body:JSON.stringify({username:'member',password:'member-test-password',role:'member'})});assert.equal(created.status,201);assert(!JSON.stringify(await created.json()).includes('hash'));
 const memberLogin=await fetch(base+'/api/auth/login',{method:'POST',headers:tokenHeaders,body:JSON.stringify({username:'member',password:'member-test-password'})});const memberHeaders={...tokenHeaders,Cookie:memberLogin.headers.get('set-cookie').split(';')[0]};assert.equal((await fetch(base+'/api/accounts',{headers:memberHeaders})).status,403);
 await verifyWorkbenchRuntime(base,headers,memberHeaders);
 assert.equal((await (await fetch(preferenceUrl,{headers:memberHeaders})).json()).skill,'');
 const listingPreferences=base+'/api/listing/preferences';
 assert.equal((await fetch(listingPreferences)).status,401);
 const saveBrand=(brand,accountHeaders)=>fetch(listingPreferences,{method:'POST',headers:accountHeaders,body:JSON.stringify({brand})});
 assert.equal((await saveBrand('Main Brand',headers)).status,200);
 assert.deepEqual(await (await fetch(listingPreferences,{headers:memberHeaders})).json(),{brand:''});
 assert.equal((await saveBrand('Member Brand',memberHeaders)).status,200);
 assert.deepEqual(await (await fetch(listingPreferences,{headers})).json(),{brand:'Main Brand'});
 assert.equal((await saveBrand('',headers)).status,200);
 assert.deepEqual(await (await fetch(listingPreferences,{headers:memberHeaders})).json(),{brand:'Member Brand'});
 const theme=base+'/api/theme';
 const themeInput={mode:'light',kind:'animated',fit:'contain',preset:'custom',color:'#203040',transparency:19,accent:'#ab51cf',upload:'data:image/png;base64,iVBORw0KGgo='};
 assert.equal((await fetch(theme)).status,401);
 const savedTheme=await fetch(theme,{method:'POST',headers:memberHeaders,body:JSON.stringify(themeInput)});
 assert.equal(savedTheme.status,200);
 const {settings}=await savedTheme.json();
 const wallpaper=theme+'/wallpaper?v='+settings.asset.id;
 assert.equal((await (await fetch(theme,{headers:memberHeaders})).json()).settings.mode,'light');
 assert.equal((await (await fetch(theme,{headers:memberHeaders})).json()).settings.transparency,19);
 assert.equal(settings.kind,'animated');
 assert.equal(settings.accent,'#ab51cf');
 assert.equal((await (await fetch(theme,{headers})).json()).settings.mode,'dark');
 assert.equal((await fetch(wallpaper,{headers})).status,404);
 assert.deepEqual(Buffer.from(await (await fetch(wallpaper,{headers:memberHeaders})).arrayBuffer()),Buffer.from('iVBORw0KGgo=','base64'));
 const {upload:themeUpload,...themeFields}=themeInput;
 for(const [transparency,status] of [[100,200],[101,400]]){
   const update=await fetch(theme,{method:'POST',headers:memberHeaders,body:JSON.stringify({...themeFields,transparency})});
   assert.equal(update.status,status);
 }
 assert.equal((await (await fetch(theme,{headers:memberHeaders})).json()).settings.transparency,100);
 assert.equal((await fetch(base+'/api/updates',{headers:memberHeaders})).status,403);assert.equal((await fetch(base+'/api/updates',{method:'POST',headers:{Cookie:cookie},body:'{}'})).status,403);
 const adminId=(await (await fetch(base+'/api/accounts',{headers})).json()).currentUser.id;
 assert.equal((await fetch(base+'/api/accounts',{method:'POST',headers,body:JSON.stringify({username:'weicanming',password:'second-admin-password',role:'admin'})})).status,201);
 const loginAgain=(username,password)=>fetch(base+'/api/auth/login',{method:'POST',headers:tokenHeaders,body:JSON.stringify({username,password})});
 const secondAdmin=await loginAgain('weicanming','second-admin-password');
 const secondHeaders={...tokenHeaders,Cookie:secondAdmin.headers.get('set-cookie').split(';')[0]};
 const presence=async(accountHeaders,username)=>(await (await fetch(base+'/api/accounts',{headers:accountHeaders})).json()).users.find(user=>user.username===username);
 const report=(tab,sequence,open)=>fetch(base+'/api/accounts/presence',{method:'POST',headers:memberHeaders,body:JSON.stringify({tab,sequence,open})});
 const tabA='a'.repeat(32),tabB='b'.repeat(32);
 assert.equal((await presence(secondHeaders,'member')).online,false);
 assert.equal((await report(tabA,1,true)).status,200);
 assert.equal((await presence(secondHeaders,'member')).online,true);
 assert.equal((await presence(headers,'member')).online,undefined);
 assert.equal((await report(tabB,1,true)).status,200);
 assert.equal((await report(tabA,2,false)).status,200);
 assert.equal((await presence(secondHeaders,'member')).online,true);
 assert.equal((await report(tabB,2,false)).status,200);
 assert.equal((await report(tabB,1,true)).status,200);
 assert.equal((await presence(secondHeaders,'member')).online,false);
 const protectedRemoval=await fetch(base+'/api/accounts',{method:'DELETE',headers:secondHeaders,body:JSON.stringify({id:adminId})});
 assert.equal(protectedRemoval.status,400);
 assert.match((await protectedRemoval.json()).error,/初始管理员/);
 const protectedDisable=await fetch(base+'/api/accounts',{method:'PATCH',headers:secondHeaders,body:JSON.stringify({id:adminId,disabled:true})});
 assert.equal(protectedDisable.status,400);
 assert.match((await protectedDisable.json()).error,/初始管理员账号不可停用/);
 assert.equal((await fetch(base+'/api/auth/logout',{method:'POST',headers})).status,200);assert.equal((await fetch(base+'/',{redirect:'manual'})).status,302);assert.equal((await fetch(base+'/api/accounts',{headers:memberHeaders})).status,403);
 assert.equal((await presence(secondHeaders,'tester')).online,false);
 const changePassword=(currentPassword,newPassword)=>fetch(base+'/api/accounts/password',{method:'POST',headers:memberHeaders,body:JSON.stringify({currentPassword,newPassword,id:adminId})});
 assert.equal((await changePassword('incorrect-password','member-new-password')).status,400);
 const changed=await changePassword('member-test-password','member-new-password');
 assert.equal(changed.status,200);
 assert.equal((await fetch(base+'/api/listing/preferences',{headers:memberHeaders})).status,401);
 assert.equal((await loginAgain('member','member-test-password')).status,401);
 assert.equal((await loginAgain('member','member-new-password')).status,200);
 assert.equal((await loginAgain('tester','test-password')).status,200);
 }finally{child.kill();await new Promise(r=>child.once('exit',r));await rm(dir,{recursive:true,force:true});}
});
