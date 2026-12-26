const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./helpers');

const flac = Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(60, 1)]);
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40, 2)]);

const upload = (app, cookie, name, body) => app.request('/music/api/upload', {
  method: 'POST', cookie, body, headers: { 'x-file-name': encodeURIComponent(name) },
});
const send = (app, cookie, url, data) => app.request(url, {
  method: 'POST', cookie, body: JSON.stringify(data), headers: { 'content-type': 'application/json' },
});
const library = async (app, cookie) => (await app.request('/music/api/library', { cookie })).json();

test('both users upload into one pool that records the uploader', async (t) => {
  const app = await start(t);
  const marmot = await app.member('marmot');
  const chinchila = await app.member('chinchila');
  assert.strictEqual((await upload(app, marmot, 'a.flac', flac)).status, 201);
  assert.strictEqual((await upload(app, chinchila, 'b.mp4', mp4)).status, 201);
  const { tracks } = await library(app, marmot);
  assert.deepStrictEqual(tracks.map((x) => [x.name, x.uploadedBy]), [['a.flac', 'marmot'], ['b.mp4', 'chinchila']]);
});

test('one track can be in many albums, edited by either user, and survives restart', async (t) => {
  const app = await start(t);
  const marmot = await app.member('marmot');
  const chinchila = await app.member('chinchila');
  const track = await (await upload(app, marmot, 'a.flac', flac)).json();
  for (const name of ['night', 'day']) {
    const album = await (await send(app, marmot, '/music/api/albums', { name })).json();
    const ids = { albumId: album.id, trackId: track.id };
    assert.strictEqual((await send(app, chinchila, '/music/api/albums/add', ids)).status, 200);
    await send(app, chinchila, '/music/api/albums/add', ids);
  }
  const restarted = await start(t, { dataDir: app.dataDir });
  const cookie = await restarted.member('marmot');
  const { albums } = await library(restarted, cookie);
  assert.deepStrictEqual(albums.map((x) => x.trackIds), [[track.id], [track.id]]);
  const ids = { albumId: albums[0].id, trackId: track.id };
  await send(restarted, cookie, '/music/api/albums/remove', ids);
  assert.deepStrictEqual((await library(restarted, cookie)).albums[0].trackIds, []);
  assert.strictEqual((await send(restarted, cookie, '/music/api/albums/add', { albumId: 'no', trackId: 'no' })).status, 404);
  assert.strictEqual((await send(restarted, cookie, '/music/api/albums', { name: ' ' })).status, 400);
});

test('rejects other file types and oversized files without leaving anything', async (t) => {
  const app = await start(t, { maxUpload: 32 });
  const cookie = await app.member('marmot');
  assert.strictEqual((await upload(app, cookie, 'x.flac', Buffer.from('<html>hello</html>'))).status, 415);
  assert.strictEqual((await upload(app, cookie, 'big.flac', flac)).status, 413);
  assert.deepStrictEqual(fs.readdirSync(path.join(app.dataDir, 'music')), []);
});

test('a path in the file name is only a label', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const track = await (await upload(app, cookie, '../../evil.flac', flac)).json();
  assert.strictEqual(track.name, 'evil.flac');
  assert.deepStrictEqual(fs.readdirSync(path.join(app.dataDir, 'music')), [`${track.id}.flac`]);
});

test('streams files with ranges, only to members', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const track = await (await upload(app, cookie, 'a.flac', flac)).json();
  const url = `/music/api/file/${track.id}`;
  const whole = await app.request(url, { cookie });
  assert.strictEqual(whole.headers.get('content-type'), 'audio/flac');
  assert.deepStrictEqual(Buffer.from(await whole.arrayBuffer()), flac);
  for (const [range, expected] of [['bytes=0-3', 'fLaC'], ['bytes=-2', '\x01\x01'], ['bytes=62-', '\x01\x01']]) {
    const part = await app.request(url, { cookie, headers: { range } });
    assert.strictEqual(part.status, 206, range);
    assert.strictEqual(await part.text(), expected, range);
  }
  assert.strictEqual((await app.request(url, { cookie, headers: { range: 'bytes=999-' } })).status, 416);
  assert.strictEqual((await app.request(url)).status, 303);
  assert.strictEqual((await app.request('/music/api/file/nope', { cookie })).status, 404);
});
