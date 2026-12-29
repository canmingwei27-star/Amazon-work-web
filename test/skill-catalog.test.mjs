import test from 'node:test';
import assert from 'node:assert/strict';
import {SkillCatalog, githubSource} from '../server/system/skills/catalog.mjs';

test('公开 GitHub 同步固定到提交，只读规则；删除只修改工作台记录', async () => {
  const revision = 'a'.repeat(40), tree = 'b'.repeat(40), blob = 'c'.repeat(40);
  const calls = [];
  let saved;
  const store = {readJson:async () => saved, writeJson:async (_,data) => {saved=data;}};
  const catalog = new SkillCatalog(store, async url => {
    calls.push(url);
    if (url.endsWith('/commits/main')) return Response.json({sha:revision,commit:{tree:{sha:tree}}});
    if (url.endsWith('/git/trees/'+tree+'?recursive=1')) return Response.json({tree:[
      {type:'blob',path:'skills/demo-listing/SKILL.md',sha:blob}, {type:'blob',path:'skills/demo-listing/run.sh'},
    ]});
    assert.equal(url,'https://api.github.com/repos/owner/repo/git/blobs/'+blob);
    return Response.json({encoding:'base64',content:Buffer.from('---\nname: demo-listing\ndescription: Listing 示例\n---\n生成文案').toString('base64')});
  });
  const result = await catalog.sync('https://github.com/owner/repo','main');
  assert.equal(result.find(item=>item.name==='demo-listing').revision,revision);
  assert.ok(!(result.find(item=>item.name==='demo-listing')).content);
  assert.equal((await catalog.get('demo-listing')).purpose,'Listing 示例');
  await catalog.remove('demo-listing');
  assert.equal(await catalog.get('demo-listing'),undefined);
  assert.equal(calls.length,3);
});

test('只允许 GitHub 仓库链接与安全分支格式', () => {
  const source = githubSource('github.com/owner/repo.git','feature/test');
  assert.equal(source.repo,'repo');
  assert.throws(()=>githubSource('https://example.test/owner/repo','main'));
  assert.throws(()=>githubSource('github.com/owner/repo','../main'));
});
