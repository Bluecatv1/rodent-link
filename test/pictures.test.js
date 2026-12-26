const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./helpers');

const png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(40, 1)]);
const TEXT = 'หนูตัวแรก\nsecond line <b>';

const upload = (app, cookie, { day = '2026-12-26', description = '', body = png } = {}) => app.request('/pictures/api/upload', {
  method: 'POST', cookie, body, headers: { 'x-day': day, 'x-description': encodeURIComponent(description) },
});
const edit = (app, cookie, data) => app.request('/pictures/api/edit', { method: 'POST', cookie, body: JSON.stringify(data) });
const list = async (app, cookie) => (await (await app.request('/pictures/api/list', { cookie })).json()).pictures;

test('both users add pictures to a day, and descriptions survive edits and a restart', async (t) => {
  const app = await start(t);
  const marmot = await app.member('marmot');
  const chinchila = await app.member('chinchila');
  assert.strictEqual((await upload(app, marmot, { description: TEXT })).status, 201);
  const second = await (await upload(app, chinchila, { day: '2026-12-25' })).json();
  assert.strictEqual((await edit(app, marmot, { id: second.id, day: '2026-12-24', description: TEXT })).status, 200);
  const restarted = await start(t, { dataDir: app.dataDir });
  const pictures = await list(restarted, await restarted.member('marmot'));
  assert.deepStrictEqual(pictures.map((p) => [p.day, p.description, p.uploadedBy]),
    [['2026-12-26', TEXT, 'marmot'], ['2026-12-24', TEXT, 'chinchila']]);
});

test('refuses days that do not exist, broken descriptions and unknown pictures', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  for (const day of ['', '2026-02-30', '2026-13-01', '26/12/2026']) {
    assert.strictEqual((await upload(app, cookie, { day })).status, 400, day);
  }
  const broken = { 'x-day': '2026-12-26', 'x-description': '%E0%' };
  assert.strictEqual((await app.request('/pictures/api/upload', { method: 'POST', cookie, body: png, headers: broken })).status, 400);
  assert.strictEqual((await edit(app, cookie, { id: 'nope', day: '2026-12-26' })).status, 404);
  const picture = await (await upload(app, cookie)).json();
  assert.strictEqual((await edit(app, cookie, { id: picture.id, day: '2026-02-30' })).status, 400);
});

test('refuses other files and oversized pictures without leaving anything', async (t) => {
  const app = await start(t, { maxPicture: 32 });
  const cookie = await app.member('marmot');
  assert.strictEqual((await upload(app, cookie, { body: Buffer.from('<html>hi</html>') })).status, 415);
  assert.strictEqual((await upload(app, cookie)).status, 413);
  assert.strictEqual(fs.existsSync(path.join(app.dataDir, 'pictures')), false);
  assert.deepStrictEqual(await list(app, cookie), []);
});

test('sends pictures only to members', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const { id } = await (await upload(app, cookie)).json();
  const res = await app.request(`/pictures/api/file/${id}`, { cookie });
  assert.strictEqual(res.headers.get('content-type'), 'image/png');
  assert.deepStrictEqual(Buffer.from(await res.arrayBuffer()), png);
  assert.strictEqual((await app.request(`/pictures/api/file/${id}`)).status, 303);
  assert.strictEqual((await app.request('/pictures/api/file/abc', { cookie })).status, 404);
});
