import {createHash} from 'node:crypto';
import {readBody,sendJson} from '../../core/http.mjs';

const defaults={mode:'dark',kind:'static',fit:'cover',preset:'mountain',color:'#142634',transparency:33,accent:null,asset:null};
const chunkSize=768*1024;
const maxBytes=30*1024*1024;
const chunkKey=(id,i)=>'theme-wall-'+id+'-'+i+'.json';
function detect(bytes){
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
  if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';
  return '';
}
export function themeRoutes(store){
  return async function handleTheme(req,res,url,user){
    try{
      const settingsKey='theme-'+createHash('sha256').update(String(user.id)).digest('base64url')+'.json';
      const current={...defaults,...await store.readJson(settingsKey)};
      if(url.pathname.endsWith('/wallpaper')){
        if(req.method!=='GET')return sendJson(res,405,{error:'不支持的方法'});
        if(!current.asset||url.searchParams.get('v')!==current.asset.id)return sendJson(res,404,{error:'壁纸不存在'});
        const {id,count,type,size}=current.asset;
        const buffers=[];
        for(let i=0;i<count;i++){
          const part=await store.readJson(chunkKey(id,i));
          if(!part)return sendJson(res,404,{error:'壁纸文件不完整'});
          buffers.push(Buffer.from(part.data,'base64'));
        }
        res.writeHead(200,{'Content-Type':type,'Content-Length':size,'Cache-Control':'private, max-age=86400'});
        return res.end(Buffer.concat(buffers));
      }
      const respond=settings=>sendJson(res,200,{settings});
      if(req.method==='GET')return respond(current);
      if(req.method!=='POST')return sendJson(res,405,{error:'不支持的方法'});
      const {mode,kind,fit,preset,color,transparency=current.transparency,accent=current.accent,upload}=await readBody(req,42*1024*1024);
      if(!['system','light','dark'].includes(mode)||!['static','animated','solid'].includes(kind)||
        !['cover','stretch','contain'].includes(fit)||!['mountain','midnight','ocean','dawn','custom'].includes(preset)||
        typeof color!=='string'||!/^#[\da-f]{6}$/i.test(color)||
        !Number.isInteger(transparency)||transparency<0||transparency>100||
        (accent!==null&&(typeof accent!=='string'||!/^#[\da-f]{6}$/i.test(accent))))throw new Error('主题选项无效');
      let asset=current.asset;
      if(preset==='custom'&&upload!==undefined){
        const match=typeof upload==='string'&&/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(upload);
        if(!match)throw new Error('请上传 JPG、PNG 或 WebP 图片');
        const bytes=Buffer.from(match[2],'base64');
        if(bytes.length>maxBytes||detect(bytes)!==match[1])throw new Error('图片格式无效或超过 30 MB');
        const id=createHash('sha256').update(bytes).digest('hex').slice(0,32);
        const count=Math.ceil(bytes.length/chunkSize);
        if(id!==asset?.id)for(let i=0;i<count;i++){
          await store.writeJson(chunkKey(id,i),{data:bytes.subarray(i*chunkSize,(i+1)*chunkSize).toString('base64')});
        }
        asset={id,count,type:match[1],size:bytes.length};
      }
      if(preset==='custom'&&!asset)throw new Error('请先上传壁纸');
      const settings={mode,kind,fit,preset,color,transparency,accent,asset};
      await store.writeJson(settingsKey,settings);
      respond(settings);
    }catch(error){sendJson(res,400,{error:error.message||'主题设置失败'});}
  };
}
