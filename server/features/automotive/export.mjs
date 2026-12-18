import {mkdir,readdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const csv = value => {
  const raw = String(value ?? '');
  const safe = /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"','""') + '"';
};
const headers = ['记录类型','OE / SKU','名称','适配资料','实物配件','后台专用 OE','图片引用','备注','套装系列','上架周期','更新时间'];
const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export class AutomotiveExport {
  constructor(dataDir) {
    this.root = join(dataDir,'automotive');
    this.queue = Promise.resolve();
  }

  write(kind,id,record,imageData) {
    const job = this.queue.then(async()=>{
      if(!['oe','sku'].includes(kind)||!/^[A-Za-z0-9_-]{43}$/.test(id))throw new Error('汽配存储键无效');
      const recordsDir = join(this.root,kind,id);
      if (!record) {
        await rm(recordsDir,{recursive:true,force:true});
        await this.rebuild();
        return;
      }
      await mkdir(recordsDir,{recursive:true});
      const {image,...metadata} = record;
      const photo = typeof imageData === 'string' && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(imageData);
      if (photo && metadata.imageKey) {
        const filename=metadata.imageKey.replace(/\.json$/,'')+'.'+photo[1];
        await this.replace(join(recordsDir,filename),Buffer.from(photo[2],'base64'));
        metadata.imageFile=[kind,id,filename].join('/');
      }
      await this.replace(join(recordsDir,'record.json'),JSON.stringify(metadata,null,2)+'\n');
      await this.rebuild();
    });
    this.queue = job.catch(()=>{});
    return job;
  }

  async rebuild() {
      const rows = [headers];
      const oeRows = [];
      for(const type of ['oe','sku']){
        const parent = join(this.root,type);
        let children;
        try {children=await readdir(parent,{withFileTypes:true});}
        catch(error){if(error.code==='ENOENT')continue;throw error;}
        for(const child of children.filter(entry=>entry.isDirectory()&&/^[A-Za-z0-9_-]{43}$/.test(entry.name)).sort((a,b)=>a.name.localeCompare(b.name))){
          const data = JSON.parse(await readFile(join(parent,child.name,'record.json'),'utf8'));
          if(type==='oe')oeRows.push(data);
          const parts = data.parts?.map(item=>item.oe+'*'+item.quantity+(item.main?'（主配件）':'')).join('；');
          rows.push([type.toUpperCase(),data.oe||data.sku,data.name,data.fitment,parts,
            data.backendOe?.join('；'),data.imageFile || data.imageKey,data.notes,data.series,data.launchCycle,data.updatedAt]);
        }
      }
      await this.replace(join(this.root,'records.csv'),'\uFEFF'+rows.map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n');
      const columns=['图片','OE号','配件名称','备注','套装系列','上架周期','适配车型'];
      const body=oeRows.map(oe=>{
        const image=/^oe\/[A-Za-z0-9_-]{43}\/auto-img-[A-Za-z0-9_-]{43}\.(?:png|jpeg|webp)$/.test(oe.imageFile||'')
          ? '<img src="'+esc(oe.imageFile)+'" alt="'+esc(oe.oe)+'">' : '';
        return '<tr><td>'+image+'</td>'+[oe.oe,oe.name,oe.notes,oe.series,oe.launchCycle,oe.fitment].map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>';
      }).join('');
      await this.replace(join(this.root,'oe-catalog.html'),'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>OE 台账</title><style>body{margin:16px;font:15px system-ui}table{width:100%;border-collapse:collapse}th,td{border:1px solid #d0d7df;padding:8px;white-space:pre-wrap;overflow-wrap:anywhere}th{background:#ffc000;text-align:center}td:first-child{width:164px;text-align:center}td:nth-child(2){white-space:nowrap}img{width:146px;height:96px;object-fit:contain}</style><table><thead><tr>'+columns.map(label=>'<th>'+label+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></html>');
  }

  async replace(file,data) {
    const temp=file+'.tmp';
    await writeFile(temp,data,{encoding:'utf8',mode:0o600});
    await rename(temp,file);
  }
}
