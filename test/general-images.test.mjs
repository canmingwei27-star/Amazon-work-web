import {once} from 'node:events';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import test from 'node:test';
import {imageRoutes} from '../server/features/general/images.mjs';

test('图片策划和生成：参考图传给规划模型及图片编辑接口，拒绝无效图位', async t => {
  const reference = 'data:image/png;base64,iVBORw0KGgo=';
  const slots = ['MAIN', 'PT01', 'PT02', 'PT03', 'PT04', 'PT05', 'PT06']
    .map(id => ({id, notes: '构图说明', prompt: 'Product photograph'}));
  const plan = {planMarkdown: '策划说明', slots};
  const requests = [];
  const handle = imageRoutes({
    async complete(instructions, input) {
      assert.match(instructions, /技能指令/);
      assert.equal(input[1].image_url.url, reference);
      return {reply: JSON.stringify(plan)};
    },
  }, {
    async secret() { return {endpoint: 'https://example.test/v1/chat/completions', apiKey: 'test-key'}; },
  }, {
    async get(name) {
      assert.equal(name, 'amazon-image-generation');
      return {content: '技能指令'};
    },
  }, async (url, options) => {
    requests.push({url, ...options});
    return Response.json({data: [{b64_json: 'iVBORw0KGgo='}]});
  });
  const server = createServer((req, res) => handle(req, res, req.url.slice(1)));
  t.after(() => server.close());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const call = (action, input) => fetch('http://127.0.0.1:' + server.address().port + '/' + action, {
    method: 'POST', body: JSON.stringify({type: 'listing', ...input}),
  });
  const planned = await call('plan', {details: '测试产品', reference});
  assert.equal(planned.status, 200);
  assert.deepEqual(await planned.json(), plan);
  assert.equal((await call('generate', {slot: 'A+L01', prompt: 'test'})).status, 400);
  const edited = await call('generate', {slot: 'MAIN', prompt: 'test', reference});
  assert.deepEqual(await edited.json(), {image: reference});
  assert.equal(requests[0].url, 'https://example.test/v1/images/edits');
  assert.equal(requests[0].body.get('image').size, 8);
  const generated = await call('generate', {slot: 'PT06', prompt: 'test'});
  assert.equal(generated.status, 200);
  assert.equal(requests[1].url, 'https://example.test/v1/images/generations');
  assert.equal(JSON.parse(requests[1].body).size, '1024x1024');
});
