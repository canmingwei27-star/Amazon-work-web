import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import ExcelJS from 'exceljs';
import {keywordRoutes} from '../server/features/general/keywords.mjs';

test('关键词分类按行写回，重复词仅判断一次，结果可从关键词库读取',async t=>{
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet('关键词数据');
  sheet.addRows([
    ['关键词','关键词翻译','AC推荐词','流量占比'],
    ['plastic rivet tool','塑料铆钉工具','原始值',0.3],
    ['plastic rivet tool','N/A','原始值 2',0.2],
    [],
    ['rivet gun','铆钉枪',null,0.1],
    [null,null,'保留原数据'],
  ]);
  // 数字表头和数值关键词必须能与文本表头共存。
  sheet.getCell('F1').value=2026;
  sheet.getColumn(4).width=25;
  sheet.getCell('D2').numFmt='0.00%';
  sheet.getCell('B1').font={bold:true};
  sheet.autoFilter='A1:D6';
  const other=workbook.addWorksheet('其他');
  other.addRow(['保留','001']);
  const picture=workbook.addImage({extension:'png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5XcAAAAASUVORK5CYII='});
  other.addImage(picture,'C1:D2');
  const roots=workbook.addWorksheet('Unique Words');
  roots.addRows([['词语','出现频次','百分比'],['rivet',3,0.5],['gun',1,0.25],['blue',1,0.25]]);
  roots.getCell('A2').font={italic:true};
  const file=Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64');
  const values=new Map();
  const store={
    async readJson(key){return values.get(key);},
    async writeJson(key,value){values.set(key,value);},
    async namesStartingWith(prefix){return [...values.keys()].filter(key=>key.startsWith(prefix));},
  };
  const ai={async complete(_system,input){
    const data=JSON.parse(input);
    if(data.roots){
      assert.deepEqual(data.roots.map(([word])=>word),['rivet','gun','blue']);
      return {reply:'[["品类","铆钉"],["品类","铆钉枪"],["颜色","蓝色"]]'};
    }
    assert.deepEqual(data.keywords,[['plastic rivet tool','塑料铆钉工具',true],['rivet gun','铆钉枪',false]]);
    return {reply:'[["精准词","塑料铆钉安装工具"],["流量词/大词",null]]'};
  }};
  const route=keywordRoutes(ai,{async get(name){
    if(name==='fixture'||name==='amazon-keyword-root-analysis')return {content:'测试规则'};
  }},store);
  const server=http.createServer((req,res)=>route(req,res,new URL(req.url,'http://localhost'),{id:'test'}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port+'/api/general/keywords/';
  async function request(path,data){
    const response=await fetch(base+path,data===undefined?{}:{method:'POST',body:JSON.stringify(data)});
    const result=await response.json();
    assert.equal(response.status,200,result.error);
    return result;
  }
  await request('preference',{market:'美国站'});
  assert.equal((await request('preference')).market,'美国站');
  const {sheets}=await request('inspect',{file});
  assert.deepEqual(sheets.map(item=>item.name),['关键词数据']);
  const missing=await fetch(base+'classify',{method:'POST',body:'{}'});
  assert.equal(missing.status,400);
  assert.match((await missing.json()).error,/Skill/);
  const result=await request('classify',{file,sheet:sheets[0].id,market:'美国站',facts:'塑料铆钉工具',product:'塑料铆钉工具',skill:'fixture',name:'原始关键词.xlsx'});
  assert.equal(result.name,'原始关键词_已分类.xlsx');
  assert.deepEqual(result.preview.map(({row,tag})=>[row,tag]),[[2,'精准词'],[3,'精准词'],[5,'流量词/大词'],[6,'待确认']]);
  const record=(await request('library')).items[0];
  assert.equal(record.id,result.id);
  assert.equal(record.product,'塑料铆钉工具');
  assert.equal((await request('library?id='+result.id)).file,result.file);
  const exported=new ExcelJS.Workbook();
  await exported.xlsx.load(Buffer.from(result.file,'base64'));
  const out=exported.getWorksheet('关键词数据');
  assert.deepEqual(out.getRow(1).values.slice(1),['关键词','关键词翻译','词性','AC推荐词','流量占比',,2026]);
  assert.equal(out.getRow(4).hasValues,false);
  assert.equal(out.getCell('D3').value,'原始值 2');
  assert.equal(out.getCell('B2').value,'塑料铆钉工具');
  assert.equal(out.getCell('B3').value,'塑料铆钉安装工具');
  assert.equal(result.translated,1);
  assert.equal(exported.getWorksheet('Unique Words').getCell('D1').value,null);
  const analyzed=await request('roots',{file:result.file,sheet:sheets[0].id,name:result.name,skill:'amazon-keyword-root-analysis'});
  assert.equal(analyzed.rootCount,3);
  const rootWorkbook=new ExcelJS.Workbook();
  await rootWorkbook.xlsx.load(Buffer.from(analyzed.file,'base64'));
  const exportedRoots=rootWorkbook.getWorksheet('Unique Words');
  assert.deepEqual(exportedRoots.getRow(2).values.slice(1),['rivet',3,0.5,'品类','精准词词根','铆钉']);
  assert.equal(exportedRoots.getCell('E3').value,null);
  assert.equal(exportedRoots.getCell('E4').value,'未收录');
  assert.equal(exportedRoots.getCell('D2').font.italic,true);
  assert.equal(out.getCell('E2').value,0.3);
  assert.equal(out.getCell('E2').numFmt,'0.00%');
  assert.equal(out.getColumn(5).width,25);
  assert.equal(out.getCell('C1').font.bold,true);
  assert.equal(exported.getWorksheet('其他').getCell('B1').value,'001');
  assert.equal(exported.getWorksheet('其他').getImages().length,1);
  const imported=await request('upload',{file:result.file,product:'手动上传',market:'美国站',name:'外部词库.xlsx'});
  assert.equal(imported.preview[0].tag,'精准词');
  const edited=await request('labels',{id:imported.id,changes:[{row:6,tag:'相关词'}]});
  assert.equal(edited.pending,0);
  assert.equal((await request('library?id='+imported.id)).preview.at(-1).tag,'相关词');
  const corrected=new ExcelJS.Workbook();
  await corrected.xlsx.load(Buffer.from(edited.file,'base64'));
  assert.equal(corrected.getWorksheet('关键词数据').getCell('C6').value,'相关词');
});
