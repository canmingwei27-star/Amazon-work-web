import {createHash} from 'node:crypto';
import {readBody,sendJson} from '../../core/http.mjs';

export function listingPreferences(store){
  return async function handleListingPreferences(req,res,user){
    const key='listing-brand-'+createHash('sha256').update(String(user.id)).digest('base64url')+'.json';
    try{
      if(req.method==='GET')return sendJson(res,200,{brand:(await store.readJson(key))?.brand??''});
      if(req.method!=='POST')return sendJson(res,405,{error:'不支持的方法'});
      const {brand}=await readBody(req,4096);
      if(typeof brand!=='string'||brand.trim().length>120)return sendJson(res,400,{error:'品牌最多 120 个字符。'});
      const value=brand.trim();
      await store.writeJson(key,{brand:value});
      return sendJson(res,200,{brand:value});
    }catch(error){
      return sendJson(res,400,{error:error.message||'无法读取或保存品牌'});
    }
  };
}
