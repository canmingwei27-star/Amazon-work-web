const defaults = [{name:'amazon-listing-workflow', purpose:'Listing 生成全流程', source:'内置', listing:true, content:'# amazon-listing-workflow\n按工作台内置的 Listing 全流程规则生成。'}];
const catalogFile = 'skill-catalog.json';
const validName = /^[a-z0-9][a-z0-9-]{0,79}$/;
const purposes = {
  'amazon-listing-workflow':'Listing 生成全流程', 'amazon-image-planning':'九图策划',
  'amazon-variant-planning':'变体规划', 'amazon-review-analysis':'评论分析',
};
function skill(content, source, fallback) {
  if (typeof content !== 'string' || !content.trim() || content.length > 40000) throw new Error('SKILL.md 须为 1–40,000 字符');
  const name = content.match(/^name:\s*["']?([a-z0-9-]+)/m)?.[1] || fallback;
  if (!validName.test(name || '')) throw new Error('请在 SKILL.md 的 name 字段填写技能名称');
  const description = content.match(/^description:\s*(.+)$/m)?.[1]?.replace(/^['"]|['"]$/g,'').trim();
  const listing = /(?:listing|item-highlight)/.test(name) && !/^amazon-(?:image|review|variant)/.test(name);
  return {name, purpose:purposes[name] || description?.slice(0,180) || name, source, listing, content};
}

export function githubSource(repo, branch = 'main') {
  const input = typeof repo === 'string' ? repo.trim() : '';
  const parsed = /^(?:https:\/\/)?github\.com\/([a-z\d-]{1,39})\/([a-z\d_.-]{1,100})\/?$/i.exec(input);
  const ref = typeof branch === 'string' ? branch.trim() : '';
  const repoName = parsed?.[2].replace(/\.git$/i,'');
  if (!repoName || repoName === '.' || repoName === '..' || !/^[\w.-]+(?:\/[\w.-]+)*$/.test(ref) || ref.includes('..') || ref.length > 100) {
    throw new Error('请输入 GitHub 仓库首页链接及有效分支');
  }
  return {owner:parsed[1], repo:repoName, ref};
}

export class SkillCatalog {
  constructor(store, fetcher = globalThis.fetch) {
    this.store = store;
    this.fetcher = fetcher;
    this.queue = Promise.resolve();
  }
  async records() {
    return (await this.store.readJson(catalogFile)) ?? defaults;
  }
  list(records) {
    return records.map(({content, ...info}) => info);
  }
  async get(name) {
    return (await this.records()).find(item => item.name === name);
  }
  mutate(update) {
    const job = this.queue.then(async () => {
      const records = update(await this.records());
      await this.store.writeJson(catalogFile, records);
      return this.list(records);
    });
    this.queue = job.catch(() => {});
    return job;
  }
  import(content) {
    return this.upsert([skill(content,'手动导入')]);
  }
  remove(name) {
    if (!validName.test(name)) throw new Error('技能名称无效');
    return this.mutate(records => records.filter(item => item.name !== name));
  }
  upsert(batch) {
    return this.mutate(records => {
      const result = new Map(records.map(item => [item.name,item]));
      for (const item of batch) result.set(item.name,item);
      if (result.size > 50) throw new Error('技能库最多保存 50 项');
      return [...result.values()];
    });
  }
  async fetchText(url, max) {
    const response = await this.fetcher(url, {redirect:'error', signal:AbortSignal.timeout(12000),
      headers:{'User-Agent':'Amazon-work-web','Accept':'application/vnd.github+json'}});
    if (!response.ok) throw new Error('GitHub 返回 ' + response.status);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let result = '', bytes = 0;
    for (;;) {
      const {done,value} = await reader.read();
      if (done) return result + decoder.decode();
      bytes += value.byteLength;
      if (bytes > max) {
        await reader.cancel();
        throw new Error('GitHub 文件超过大小限制');
      }
      result += decoder.decode(value,{stream:true});
    }
  }
  async sync(repo, branch) {
    const {owner,repo:name,ref} = githubSource(repo,branch);
    const base = 'https://api.github.com/repos/' + owner + '/' + name;
    const commit = JSON.parse(await this.fetchText(base+'/commits/'+encodeURIComponent(ref), 3_000_000));
    if (!/^[a-f0-9]{40}$/.test(commit.sha) || !/^[a-f0-9]{40}$/.test(commit.commit?.tree?.sha)) throw new Error('GitHub 分支未返回有效版本');
    const tree = JSON.parse(await this.fetchText(base+'/git/trees/'+commit.commit.tree.sha+'?recursive=1', 3_000_000));
    if (tree.truncated || !Array.isArray(tree.tree)) throw new Error('仓库文件清单不完整');
    const files = tree.tree.filter(entry => entry.type === 'blob' && /^(?:[A-Za-z0-9_-]+\/)*SKILL\.md$/.test(entry.path));
    if (!files.length || files.length > 30) throw new Error('同步仓库须包含 1–30 个 SKILL.md');
    const batch = [];
    for (let i=0;i<files.length;i+=5) {
      batch.push(...await Promise.all(files.slice(i,i+5).map(async file => {
        if (!/^[a-f0-9]{40}$/.test(file.sha)) throw new Error('GitHub 技能文件版本无效');
        const blob = JSON.parse(await this.fetchText(base+'/git/blobs/'+file.sha, 210000));
        if (blob.encoding !== 'base64' || typeof blob.content !== 'string') throw new Error('GitHub 技能文件编码无效');
        const bytes = Buffer.from(blob.content, 'base64');
        if (bytes.length > 150000) throw new Error('GitHub 文件超过大小限制');
        const content = bytes.toString('utf8');
        return {...skill(content,'GitHub · '+ref,file.path.split('/').at(-2) || name), revision:commit.sha, repository:owner+'/'+name};
      })));
    }
    if (new Set(batch.map(item => item.name)).size !== batch.length) throw new Error('仓库内存在重名技能');
    return this.upsert(batch);
  }
}
