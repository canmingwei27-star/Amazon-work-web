export function fitmentRows(text) {
  return text.split(/\r?\n/).flatMap(line => {
    const parts = line.split('|').map(value=>value.trim());
    if(parts.length!==7)return [];
    const [brand,series,body,chassis,variant,from,to] = parts;
    const end=to==='开放'?Infinity:Number(to);
    if(!brand||!series||!chassis||!variant||!/^\d{4}$/.test(from)||(!/^\d{4}$/.test(to)&&to!=='开放')||Number(from)>end)return [];
    return [{label:[brand,series,body,chassis,variant].filter(Boolean).join(' · '),
      key:JSON.stringify(parts.slice(0,5).map(value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,' '))),
      from:Number(from),to:end}];
  });
}

export function commonFitment(entries) {
  const parsed=entries.map(item=>fitmentRows(item.fitment));
  const missing=entries.filter((_,index)=>!parsed[index].length).map(item=>item.oe);
  if(!parsed.length||missing.length)return {missing,rows:[]};
  const shared=new Map();
  for(const first of parsed[0]){
    let ranges=[[first.from,first.to]];
    for(const rows of parsed.slice(1)){
      const same=rows.filter(row=>row.key===first.key);
      ranges=ranges.flatMap(([from,to])=>same.flatMap(row=>{
        const start=Math.max(from,row.from),end=Math.min(to,row.to);
        return start<=end?[[start,end]]:[];
      }));
    }
    if(!shared.has(first.key))shared.set(first.key,{label:first.label,ranges:[]});
    shared.get(first.key).ranges.push(...ranges);
  }
  return {missing,rows:[...shared.values()].flatMap(({label,ranges})=>{
    const merged=[];
    for(const range of ranges.sort((a,b)=>a[0]-b[0])){
      const last=merged.at(-1);
      if(last&&range[0]<=last[1]+1)last[1]=Math.max(last[1],range[1]);
      else merged.push(range);
    }
    return merged.map(([from,to])=>({label,from,to:Number.isFinite(to)?to:null}));
  })};
}
