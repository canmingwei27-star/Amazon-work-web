import {readBody, sendJson, sameSecret} from '../../core/http.mjs';

export function accountRoutes(accounts) {
  const loginAttempts = new Map();
  const passwordAttempts = new Map();

  async function handleAuth(req, res, isBootstrap) {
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

  async function handleAccounts(req, res, user) {
    if (user.role !== 'admin') return sendJson(res, 403, {error: '仅管理员可管理账号'});
    try {
      if (req.method === 'GET') {
        const online=user.username.toLowerCase()==='weicanming'?accounts.onlineAccountIds():null;
        const users=accounts.users.map(u=>online&&u.id!==user.id?
          {...accounts.safe(u),online:!u.disabled&&online.has(u.id)}:accounts.safe(u));
        return sendJson(res,200,{users,currentUser:user});
      }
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
  async function handlePassword(req,res,user){
    if(req.method!=='POST')return sendJson(res,405,{error:'请使用 POST'});
    const now=Date.now();
    for(const [id,value] of passwordAttempts)if(value.until<=now)passwordAttempts.delete(id);
    const attempt=passwordAttempts.get(user.id)||{count:0,until:now+300000};
    if(attempt.count>=10)return sendJson(res,429,{error:'尝试过于频繁，请5分钟后再试'});
    attempt.count++;passwordAttempts.set(user.id,attempt);
    try{
      const {currentPassword,newPassword}=await readBody(req,4096);
      const token=await accounts.changePassword(req,currentPassword,newPassword);
      passwordAttempts.delete(user.id);
      res.setHeader('Set-Cookie',accounts.cookie(token));
      return sendJson(res,200,{ok:true});
    }catch(error){return sendJson(res,400,{error:error.message});}
  }
  async function handlePresence(req,res,beaconToken){
    if(req.method!=='POST')return sendJson(res,405,{error:'请使用 POST'});
    try{
      const {tab,sequence,open,csrfToken}=await readBody(req,1024);
      if(beaconToken&&(open!==false||!sameSecret(csrfToken,beaconToken)))return sendJson(res,403,{error:'请求校验失败'});
      if(typeof tab!=='string'||!(/^[a-f0-9]{32}$/).test(tab)||!Number.isSafeInteger(sequence)||sequence<1||typeof open!=='boolean'){
        return sendJson(res,400,{error:'网页状态无效'});
      }
      accounts.updatePresence(req,tab,sequence,open);
      return sendJson(res,200,{ok:true});
    }catch{return sendJson(res,400,{error:'网页状态无效'});}
  }
  return {handleAuth, handleAccounts, handlePassword,handlePresence};
}
