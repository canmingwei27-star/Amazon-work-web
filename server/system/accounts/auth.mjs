import {randomBytes,scrypt as derive,timingSafeEqual,createHash,randomUUID} from 'node:crypto';
import {promisify} from 'node:util';import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';import {join} from 'node:path';
const scrypt=promisify(derive),ttl=12*60*60*1000;
const presenceWindow=90000;
export class Accounts{
 constructor(dir,{store=null}={}){this.dir=dir;this.store=store;this.users=[];this.sessions=new Map();this.queue=Promise.resolve();}
 async init(){let data=null;try{if(this.store){data=await this.store.readJson('users.json');}else{data=JSON.parse(await readFile(join(this.dir,'users.json'),'utf8'));}}catch(e){if(e.code!=='ENOENT')throw e;}if(data!==null){if(!Array.isArray(data.users))throw new Error('Invalid users file');this.users=data.users;}else if(process.env.DASHBOARD_USER&&process.env.DASHBOARD_PASSWORD)await this.add(process.env.DASHBOARD_USER,process.env.DASHBOARD_PASSWORD,'admin');}
 async persist(){if(this.store){await this.store.writeJson('users.json',{version:1,users:this.users});return;}await mkdir(this.dir,{recursive:true});const p=join(this.dir,'users.json');await writeFile(p+'.tmp',JSON.stringify({version:1,users:this.users}),{mode:0o600});await rename(p+'.tmp',p);}
 protectedAccount(id){return this.users.find(user=>user.role==='admin')?.id===id;}
 safe(user){return user?{id:user.id,username:user.username,role:user.role,disabled:!!user.disabled,protected:this.protectedAccount(user.id)}:null;}
 serialize(fn){const promise=this.queue.then(fn);this.queue=promise.catch(()=>{});return promise;}
 async add(username,password,role='member',bootstrap=false){return this.serialize(async()=>{if(bootstrap&&this.users.length)throw new Error('初始化已完成');username=String(username??'').trim();if(!/^[\p{L}\p{N}_.@-]{2,40}$/u.test(username))throw new Error('账号需为2–40位文字、数字或 _ . @ -');if(typeof password!=='string'||password.length<8||password.length>128)throw new Error('密码长度需为8–128位');if(!['admin','member'].includes(role))throw new Error('账号角色无效');if(this.users.some(u=>u.username.toLowerCase()===username.toLowerCase()))throw new Error('账号已存在');if(this.users.length>=100)throw new Error('账号数量达到上限');const salt=randomBytes(16).toString('hex'),hash=(await scrypt(password,salt,64)).toString('hex'),user={id:randomUUID(),username,salt,hash,role,disabled:false,createdAt:new Date().toISOString()};this.users.push(user);try{await this.persist();}catch(e){this.users.pop();throw e;}return this.safe(user);});}
 async login(username,password){const user=this.users.find(u=>u.username.toLowerCase()===String(username??'').toLowerCase());const salt=user?.salt??'invalid-user-salt',hash=await scrypt(String(password??'').slice(0,128),salt,64);if(!user||user.disabled||!timingSafeEqual(hash,Buffer.from(user.hash,'hex')))return null;for(const [key,value]of this.sessions)if(value.expires<Date.now())this.sessions.delete(key);if(this.sessions.size>1000)throw new Error('会话过多，请稍后重试');const token=randomBytes(32).toString('hex');this.sessions.set(this.digest(token),{userId:user.id,expires:Date.now()+ttl});return {token,user:this.safe(user)};}
 digest(token){return createHash('sha256').update(token).digest('hex');}
 cookieToken(req){return /(?:^|;\s*)sf_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie??'')?.[1];}
 current(req){const token=this.cookieToken(req);if(!token)return null;const key=this.digest(token),session=this.sessions.get(key);if(!session||session.expires<Date.now()){this.sessions.delete(key);return null;}return this.safe(this.users.find(u=>u.id===session.userId&&!u.disabled));}
 updatePresence(req,tab,sequence,open){
  const token=this.cookieToken(req);
  if(!token)return;
  const session=this.sessions.get(this.digest(token));
  if(!session||session.expires<Date.now())return;
  const now=Date.now();
  session.tabs??=new Map();
  for(const [id,entry] of session.tabs)if(entry.updatedAt<now-presenceWindow)session.tabs.delete(id);
  const previous=session.tabs.get(tab);
  if((previous&&sequence<=previous.sequence)||(!previous&&session.tabs.size>=100))return;
  session.tabs.set(tab,{sequence,open,updatedAt:now});
 }
 onlineAccountIds(){
  const now=Date.now();
  return new Set([...this.sessions.values()].filter(session=>session.expires>now&&
    [...(session.tabs?.values()??[])].some(tab=>tab.open&&tab.updatedAt>=now-presenceWindow)).map(session=>session.userId));
 }
 logout(req){const token=this.cookieToken(req);if(token)this.sessions.delete(this.digest(token));}
 cookie(token,clear=false){return `sf_session=${clear?'':token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear?0:ttl/1000}${process.env.COOKIE_SECURE==='true'?'; Secure':''}`;}
 async changePassword(req,currentPassword,newPassword){
  return this.serialize(async()=>{
   const actor=this.current(req);
   if(!actor)throw new Error('登录已失效，请重新登录');
   if(typeof currentPassword!=='string'||!currentPassword||currentPassword.length>128)throw new Error('请填写当前密码');
   if(typeof newPassword!=='string'||newPassword.length<8||newPassword.length>128)throw new Error('新密码长度需为8–128位');
   if(currentPassword===newPassword)throw new Error('新密码须与当前密码不同');
   const user=this.users.find(item=>item.id===actor.id);
   const currentHash=await scrypt(currentPassword,user.salt,64);
   if(!timingSafeEqual(currentHash,Buffer.from(user.hash,'hex')))throw new Error('当前密码不正确');
   const salt=randomBytes(16).toString('hex'),hash=(await scrypt(newPassword,salt,64)).toString('hex');
   const old={salt:user.salt,hash:user.hash};Object.assign(user,{salt,hash});
   try{await this.persist();}catch(error){Object.assign(user,old);throw error;}
   for(const [key,session] of this.sessions)if(session.userId===user.id)this.sessions.delete(key);
   const token=randomBytes(32).toString('hex');
   const now=Date.now();
   this.sessions.set(this.digest(token),{userId:user.id,expires:now+ttl});
   return token;
  });
 }
 async disable(id,disabled,actor){return this.serialize(async()=>{if(id===actor.id)throw new Error('不能停用当前登录账号');if(disabled&&this.protectedAccount(id))throw new Error('初始管理员账号不可停用');const u=this.users.find(u=>u.id===id);if(!u)throw new Error('账号不存在');const old=u.disabled;u.disabled=disabled;try{await this.persist();}catch(e){u.disabled=old;throw e;}if(disabled)for(const [key,s]of this.sessions)if(s.userId===id)this.sessions.delete(key);return this.safe(u);});}
 async remove(id,actor){return this.serialize(async()=>{if(id===actor.id)throw new Error('不能删除当前登录账号');if(this.protectedAccount(id))throw new Error('初始管理员账号不可删除');const index=this.users.findIndex(u=>u.id===id);if(index<0)throw new Error('账号不存在');const [u]=this.users.splice(index,1);try{await this.persist();}catch(e){this.users.splice(index,0,u);throw e;}for(const [key,s]of this.sessions)if(s.userId===id)this.sessions.delete(key);return this.safe(u);});}
}
