import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {batchImageRoutes} from '../server/features/automotive/batch-images.mjs';
import {JsonStore} from '../server/system/storage/json-store.mjs';

test('批量图片通过现有数据库存储保存和恢复 SKU 套图及素材',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'batch-gallery-'));
  try{
    const database=new Map();
    const mysql={enabled:true,get:key=>database.get(key),set:(key,value)=>database.set(key,value),
      namesStartingWith:prefix=>[...database.keys()].filter(key=>key.startsWith(prefix))};
    const store=new JsonStore(dir,mysql);
    const sku={sku:'KIT-QA',name:'Test Kit'};
    const handle=batchImageRoutes(store,{getSku:async id=>id===sku.sku?sku:null},{
      complete:async()=>({reply:'{"PT02":{"title":"OE CROSS-REFERENCE","unexpected":"ignored"}}'}),
    },{get:async()=>({content:'Use verified SKU facts.'})});
    async function request(path,method='GET',body){
      let status,output;
      const req={method,async *[Symbol.asyncIterator](){if(body)yield JSON.stringify(body);}};
      const res={writeHead(code){status=code;},end(value){output=value;}};
      await handle(req,res,new URL('http://localhost/api/automotive/batch-images'+path));
      return {status,body:Buffer.isBuffer(output)?output:JSON.parse(output)};
    }
    const photo='data:image/jpeg;base64,/9j/2Q==';
    const saved=await request('','POST',{sku:sku.sku,asin:'B0HVNHVDY1',
      images:[{code:'MAIN',group:'main',source:photo}],
      project:{codes:['MAIN'],templatesSaved:[photo],replacements:[{}],added:[[]]}});
    assert.equal(saved.status,200);
    assert.equal(database.size,2);
    const list=await request('');
    assert.equal(list.body.items[0].sku,sku.sku);
    const restored=(await request('?sku='+sku.sku)).body;
    assert.equal(restored.project.templatesSaved[0],restored.images[0].asset);
    const image=await request('/asset?key='+restored.images[0].asset);
    assert.deepEqual(image.body,Buffer.from('/9j/2Q==','base64'));
    const copy=await request('/copy','POST',{sku:sku.sku,slots:[{code:'PT02',fields:{title:''}}]});
    assert.deepEqual(copy.body,{copy:{PT02:{title:'OE CROSS-REFERENCE'}}});
  }finally{await rm(dir,{recursive:true,force:true});}
});
