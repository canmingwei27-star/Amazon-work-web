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

  async function readWorkbook(file) {
    const parts = await readOfficeParts(file, name =>
      name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
    const elements = (element, tag) => [...element.getElementsByTagNameNS('*', tag)];
    const text = (el, tag) => elements(el, tag).map(item => item.textContent).join('');
    const shared = parts.has('xl/sharedStrings.xml')
      ? elements(parseXml(parts.get('xl/sharedStrings.xml')), 'si').map(item => text(item, 't'))
      : [];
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
      return [name.split('/').at(-1), ...serializeRows(rows)];
    });
  }

  function serializeRows(rows) {
    const header = rows.findIndex(row => row.some(cell => /^(?:MSKU|SKU|商品 SKU)$/i.test(cell)));
    if (header < 0) return rows.map(row => row.join(' | '));
    const columns = rows[header];
    return [...rows.slice(0, header).map(row => row.join(' | ')), ...rows.slice(header + 1).flatMap(row =>
      row.flatMap((value, index) => value ? [(columns[index] || '列 ' + (index + 1)) + ': ' + value] : []))];
  }

  async function readTextTable(file, extension) {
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
    return serializeRows(rows);
  }

  input.onchange = () => { upload.disabled = !input.files.length; };
  upload.onclick = async () => {
    const file = input.files[0];
    if (!file) return;
    upload.disabled = true;
    status.textContent = '正在读取 ' + file.name + '…';
    try {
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
      status.textContent = '正在识别附件资料并生成…';
      await window.generateListingFromAttachment({facts, backendOe});
      status.textContent = '附件已识别，Listing 预览已生成。';
    } catch (error) {
      status.textContent = error instanceof RangeError ? '无法识别文件结构' : error.message;
    } finally {
      upload.disabled = !input.files.length;
    }
  };
})();
