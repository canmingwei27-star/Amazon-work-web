export async function searchWeb(query,key,signal,fetcher=globalThis.fetch){
  const url=new URL('https://api.search.brave.com/res/v1/web/search');
  url.search=new URLSearchParams({q:query,count:'6',text_decorations:'false',safesearch:'moderate'});
  let response;
  try{
    response=await fetcher(url,{headers:{Accept:'application/json','X-Subscription-Token':key},
      redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)].filter(Boolean))});
  }catch{
    signal?.throwIfAborted();
    throw Error('无法连接网页检索服务，请稍后重试');
  }
  if(!response.ok)throw Error('网页检索服务返回错误（HTTP '+response.status+'）');
  const data=await response.json();
  if(!Array.isArray(data?.web?.results))return [];
  return data.web.results.slice(0,6).flatMap(item=>{
    if(typeof item?.url!=='string'||item.url.length>2048)return [];
    const source=URL.parse(item.url);
    if(!source||!['https:','http:'].includes(source.protocol)||source.username||source.password)return [];
    return [{url:source.href,title:String(item.title||source.hostname).slice(0,180),
      excerpt:String(item.description||'').slice(0,900)}];
  });
}
