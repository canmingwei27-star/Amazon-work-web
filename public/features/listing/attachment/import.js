(() => {
  const input = document.getElementById('listing-import');
  const status = document.getElementById('listing-upload-status');
  const upload = document.getElementById('listing-upload-generate');
  const limit = 2 * 1024 * 1024;
  const decoder = new TextDecoder('utf-8');

  async function readOfficeParts(file, wanted) {
    if (file.size > 20 * 1024 * 1024) throw new Error('文件最多 20 MB');
    const buffer = await file.arrayBuffer();
    const view = new DataView(buffer);
    function u16(at) { return view.getUint16(at, true); }
    function u32(at) { return view.getUint32(at, true); }
    let end = buffer.byteLength - 22;
    for (; end >= Math.max(0, buffer.byteLength - 65557); end--) {
      if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === buffer.byteLength) break;
    }
    if (end < Math.max(0, buffer.byteLength - 65557)) throw new Error('无法识别 Office 文件');
    let cursor = u32(end + 16);
    const parts = new Map();
    let total = 0;
    for (let i = 0; i < u16(end + 10); i++) {
      if (u32(cursor) !== 0x02014b50) break;
      const length = u16(cursor + 28);
      const name = decoder.decode(new Uint8Array(buffer, cursor + 46, length));
      if (wanted(name)) {
        const local = u32(cursor + 42);
        const size = u32(cursor + 20);
        const method = u16(cursor + 10);
        if (u32(local) !== 0x04034b50 || u32(cursor + 24) > limit || size > limit || (u16(cursor + 8) & 1)) {
          throw new Error('文件内容过大或已加密');
        }
        const offset = local + 30 + u16(local + 26) + u16(local + 28);
        const bytes = new Uint8Array(buffer, offset, size);
        if (method === 0) {
          total += bytes.length;
          if (total > limit) throw new Error('文件内容过大');
          parts.set(name, decoder.decode(bytes));
        } else {
          if (method !== 8) throw new Error('压缩格式不受支持');
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          const reader = stream.getReader();
          const chunks = [];
          for (;;) {
            const {value, done} = await reader.read();
            if (done) break;
            total += value.length;
            if (total > limit) {
              await reader.cancel();
              throw new Error('文件内容过大');
            }
            chunks.push(value);
          }
          parts.set(name, await new Blob(chunks).text());
        }
      }
      cursor += 46 + length + u16(cursor + 30) + u16(cursor + 32);
    }
    if (!parts.size) throw new Error('文件中没有可读取的内容');
    return parts;
  }

  const namespace = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const wordElements = (element, name) => [...element.getElementsByTagNameNS(namespace, name)];
  const paragraph = el => [...el.getElementsByTagNameNS(namespace, '*')].map(part => {
    if (part.localName === 't') return part.textContent;
    if (part.localName === 'tab') return ' ';
    if (part.localName === 'br') return '\n';
    return '';
  }).join('').trim();

  const parseXml = value => new DOMParser().parseFromString(value, 'application/xml');
  async function readDocument(file) {
      const parts = await readOfficeParts(file, name => name === 'word/document.xml');
      const xml = parseXml(parts.get('word/document.xml'));
      const body = wordElements(xml, 'body')[0];
      if (!body) throw new Error('无法读取 Word 正文');
      return [...body.children].flatMap(el => {
        if (el.localName === 'p') return paragraph(el);
        if (el.localName === 'tbl') return wordElements(el, 'tr').map(row =>
          [...row.children].filter(cell => cell.localName === 'tc').map(cell =>
            wordElements(cell, 'p').map(paragraph).filter(Boolean).join(' / ')
          ).join(' | '));
        return [];
      }).filter(line => line.trim());
  }

  async function readWorkbook(file, manualTable = false) {
    const parts = await readOfficeParts(file, name =>
      name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(name)
      || (manualTable && ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels'].includes(name)));
    const elements = (element, tag) => [...element.getElementsByTagNameNS('*', tag)];
    const text = (el, tag) => elements(el, tag).map(item => item.textContent).join('');
    const shared = parts.has('xl/sharedStrings.xml')
      ? elements(parseXml(parts.get('xl/sharedStrings.xml')), 'si').map(item => text(item, 't'))
      : [];
    const sheetNames = new Map();
    if (manualTable && parts.has('xl/workbook.xml') && parts.has('xl/_rels/workbook.xml.rels')) {
      const targets = new Map(elements(parseXml(parts.get('xl/_rels/workbook.xml.rels')), 'Relationship')
        .map(item => [item.getAttribute('Id'), item.getAttribute('Target')]));
      for (const sheet of elements(parseXml(parts.get('xl/workbook.xml')), 'sheet')) {
        const id = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        const target = targets.get(id);
        if (target) sheetNames.set(target.startsWith('/') ? target.slice(1) : 'xl/' + target, sheet.getAttribute('name'));
      }
    }
    return [...parts].filter(([name]) => name.startsWith('xl/worksheets/')).flatMap(([name, source]) => {
      const rows = elements(parseXml(source), 'row').map(row => {
        const cells = [];
        for (const cell of elements(row, 'c')) {
          let col = 0;
          for (const letter of (cell.getAttribute('r') || '').match(/^[A-Z]{1,3}/)?.[0] || '') {
            col = col * 26 + letter.charCodeAt(0) - 64;
          }
          const raw = text(cell, 'v');
          const type = cell.getAttribute('t');
          const value = type === 's' ? shared[Number(raw)] ?? '' : type === 'inlineStr' ? text(cell, 't') : raw;
          if (col > 0 && value.trim()) cells[col - 1] = value.trim();
        }
        return cells;
      }).filter(row => row.length);
      if (!manualTable) return [name.split('/').at(-1), ...serializeRows(rows)];
      return rows.length ? ['工作表：' + (sheetNames.get(name) || name.split('/').at(-1)),
        ...rows.map(row => JSON.stringify(Array.from(row, cell => cell || '')))] : [];
    });
  }

  function serializeRows(rows) {
    const header = rows.findIndex(row => row.some(cell => /^(?:MSKU|SKU|商品 SKU)$/i.test(cell)));
    if (header < 0) return rows.map(row => row.join(' | '));
    const columns = rows[header];
    return [...rows.slice(0, header).map(row => row.join(' | ')), ...rows.slice(header + 1).flatMap(row =>
      row.flatMap((value, index) => value ? [(columns[index] || '列 ' + (index + 1)) + ': ' + value] : []))];
  }

  async function readTextTable(file, extension, manualTable = false) {
    if (file.size > limit) throw new Error('文本文件最多 2 MB');
    const text = (await file.text()).replace(/^\uFEFF/, '');
    if (extension === 'txt') return text.split(/\r?\n/);
    const delimiter = extension === 'tsv' ? '\t' : ',';
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"' && (quoted || cell === '')) {
        if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (!quoted && (char === delimiter || char === '\n')) {
        row.push(cell.trim()); cell = '';
        if (char === '\n') { if (row.some(Boolean)) rows.push(row); row = []; }
      } else cell += char;
    }
    if (quoted) throw new Error('表格中的引号未闭合');
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    return manualTable ? rows.map(row => JSON.stringify(row)) : serializeRows(rows);
  }

  window.readListingManualTable = async file => {
    const extension = file.name.split('.').at(-1).toLowerCase();
    if (!['xlsx', 'csv', 'tsv'].includes(extension)) throw new Error('请选择 XLSX、CSV 或 TSV 表格');
    const rows = extension === 'xlsx' ? await readWorkbook(file, true) : await readTextTable(file, extension, true);
    const text = rows.join('\n');
    if (!text || text.length > 24000) throw new Error('表格为空或提取内容超过 24,000 字符，请保留相关工作表或列后重新上传');
    return {name:file.name,text};
  };

  const fileList = document.getElementById('listing-attachment-files');
  const log = document.getElementById('listing-attachment-log');
  const correctionForm = document.getElementById('listing-attachment-correction');
  const correctionField = document.getElementById('listing-correction-text');
  const correctionButton = correctionForm.querySelector('button[type=submit]');
  const edit = document.getElementById('listing-attachment-edit');
  const bind = document.getElementById('listing-bind-variants');
  const binding = document.getElementById('listing-parent-binding');
  const parentField = document.getElementById('listing-parent-sku');
  const corrections = new Map();
  const sourceSku = new Map();
  let parsed;
  let pending = false;

  function add(text,kind='system') {
    const line = document.createElement('p');
    line.textContent = text;
    line.dataset.kind = kind;
    log.append(line);
    log.scrollTop = log.scrollHeight;
  }
  async function readFile(file) {
    const extension = file.name.split('.').at(-1).toLowerCase();
    if (!['docx', 'xlsx', 'csv', 'tsv', 'txt'].includes(extension)) {
      throw new Error('请上传 DOCX、XLSX、CSV、TSV 或 TXT 附件');
    }
    const lines = (extension === 'docx' ? await readDocument(file) : extension === 'xlsx'
      ? await readWorkbook(file) : await readTextTable(file, extension)).filter(line => line.trim());
    const facts = lines.join('\n');
    if (!facts || facts.length > 14000) throw new Error('文件内容为空或超过 14,000 字限制');
    const marker = lines.findIndex(line => /^这\s*[0-9]+\s*个\s*仅用于后台搜索词[。.]?$/.test(line));
    const count = marker < 0 ? 0 : Number(lines[marker].match(/[0-9]+/)[0]);
    const refs = count > 0 && count <= marker ? lines.slice(marker - count, marker) : [];
    const identified = refs.length && refs.every(line => /^[A-Za-z0-9][A-Za-z0-9.-]{2,39}$/.test(line));
    const explicit = lines.find(line => /^(?:后台专用\s*OE|后台搜索词)\s*[:：]/i.test(line));
    const explicitRefs = explicit?.replace(/^[^:：]+[:：]\s*/, '').split(/[\s,，、]+/).filter(Boolean) || [];
    const fromFile = identified ? refs : explicitRefs;
    const backendOe = fromFile.join(' ').length <= 250
        && fromFile.every(ref => /^[A-Za-z0-9][A-Za-z0-9.-]{2,39}$/.test(ref)) ? fromFile : [];

    return {name:file.name,facts,backendOe};
  }
  bind.onclick = () => {
    binding.hidden = !binding.hidden;
    bind.setAttribute('aria-expanded',String(!binding.hidden));
    if(!binding.hidden)parentField.focus();
  };
  document.addEventListener('listing-attachment-selection',event=>{
    edit.hidden = !event.detail?.sku;
  });
  edit.onclick = () => document.getElementById('listing-open-chat').click();
  input.onchange = () => {
    parsed = undefined;
    corrections.clear();
    sourceSku.clear();
    correctionButton.disabled = true;
    upload.disabled = !input.files.length;
    fileList.replaceChildren(...[...input.files].map(file=>{
      const item=document.createElement('li');
      item.textContent=file.name;
      return item;
    }));
  };
  async function run(correction) {
    if (pending) return;
    const parentSku = binding.hidden ? '' : parentField.value.trim();
    if (!binding.hidden && !parentSku) {status.textContent='请填写父体 SKU';parentField.focus();return;}
    if (!input.files.length || input.files.length > 8) {status.textContent='请选择 1–8 份附件';return;}
    pending = true;
    for(const control of [upload,correctionButton,input,bind,parentField])control.disabled=true;
    const started = Date.now();
    let phase = '读取本地附件';
    const tick = () => {status.textContent=phase+' · '+Math.floor((Date.now()-started)/1000)+' 秒';};
    const timer = setInterval(tick,1000);
    tick();
    try {
      if (!parsed) {
        parsed = await Promise.all([...input.files].map(readFile));
        add('已读取 '+parsed.length+' 份附件');
      }
      if (correction) add(correction,'user');
      const result = await window.generateListingFromAttachment({
        files:parsed,parentSku,corrections:[...corrections].map(([sku,text])=>({sku,text})),
      },event=>{
        if(event.type==='progress'){
          const names = {reading:'识别附件资料',generating:'按规则生成文案',checking:'校验文案与后台 OE'};
          phase = names[event.stage] || '处理中';
          add(phase+' · '+event.sku+(event.skill?' · '+event.skill:''));
          tick();
        }
        if(event.type==='draft'){
          const {sku,input,draft} = event.result;
          if(event.sourceSku)sourceSku.set(sku,event.sourceSku);
          add('预览已就绪 · '+sku+' · '+input.market+' · '+input.language);
          if(draft.review) add('复查摘要：'+draft.review);
        }
        if(event.type==='item-error')add(event.sku+'：'+event.message,'error');
      });
      status.textContent = result.completed ? '已生成 '+result.completed+' 份预览，确认后保存。' : '本次未生成预览，请查看上方提示。';
    } catch(error) {
      status.textContent = error instanceof RangeError ? '无法识别附件格式' : error.message;
      add(status.textContent,'error');
    } finally {
      clearInterval(timer);
      pending = false;
      for(const control of [upload,input,bind,parentField])control.disabled=false;
      correctionButton.disabled = !parsed;
    }
  }
  upload.onclick = () => run();
  correctionForm.onsubmit = event => {
    event.preventDefault();
    const text = correctionField.value.trim();
    if (!parsed || !text || pending) return;
    const selected = window.currentAttachmentSku?.() || '';
    const sku = sourceSku.get(selected) || selected;
    const correction = [corrections.get(sku),text].filter(Boolean).join('\n');
    if (correction.length > 4000) {status.textContent='该 SKU 的更正资料超过 4,000 字符';return;}
    corrections.set(sku,correction);
    correctionField.value = '';
    run(text);
  };
})();
