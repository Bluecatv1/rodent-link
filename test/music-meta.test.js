const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

// A hand-built ID3v2.3 tag, followed by one silent MPEG frame.
function taggedMp3() {
  const frame = (id, body) => {
    const head = Buffer.alloc(10);
    head.write(id, 0, 'latin1');
    head.writeUInt32BE(body.length, 4);
    return Buffer.concat([head, body]);
  };
  const text = (id, value) => frame(id, Buffer.concat([Buffer.from([3]), Buffer.from(value)]));
  const frames = Buffer.concat([
    text('TIT2', 'Night Run'), text('TPE1', 'หนูตะกร้า'), text('TALB', 'Burrow'),
    frame('APIC', Buffer.concat([Buffer.from('\0image/png\0\x03\0', 'latin1'), png])),
  ]);
  const size = [21, 14, 7, 0].map((shift) => (frames.length >> shift) & 0x7f);
  const audio = Buffer.alloc(417);
  audio.set([0xff, 0xfb, 0x90, 0x00]);
  return Buffer.concat([Buffer.from('ID3\x03\x00\x00', 'latin1'), Buffer.from(size), frames, audio]);
}

const upload = async (app, cookie, name, body) => (await app.request('/music/api/upload', {
  method: 'POST', cookie, body, headers: { 'x-file-name': name },
})).json();
const edit = (app, cookie, data) => app.request('/music/api/edit', {
  method: 'POST', cookie, body: JSON.stringify(data), headers: { 'content-type': 'application/json' },
});
const setCover = (app, cookie, id, body) => app.request(`/music/api/cover/${id}`, { method: 'POST', cookie, body });

test('reads title, artist, album and cover from the file', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const track = await upload(app, cookie, 'a.mp3', taggedMp3());
  assert.deepStrictEqual([track.title, track.artist, track.album], ['Night Run', 'หนูตะกร้า', 'Burrow']);
  const cover = await app.request(`/music/api/cover/${track.id}`, { cookie });
  assert.strictEqual(cover.headers.get('content-type'), 'image/png');
  assert.deepStrictEqual(Buffer.from(await cover.arrayBuffer()), png);
  assert.strictEqual((await app.request(`/music/api/cover/${track.id}`)).status, 303);
});

test('a file without tags still uploads, titled after its name', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const track = await upload(app, cookie, 'my%20song.flac', Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(60, 1)]));
  assert.deepStrictEqual([track.title, track.artist, track.album, track.cover], ['my song', '', '', null]);
  assert.strictEqual((await app.request(`/music/api/cover/${track.id}`, { cookie })).status, 404);
});

test('either user can correct details and set a cover', async (t) => {
  const app = await start(t);
  const marmot = await app.member('marmot');
  const chinchila = await app.member('chinchila');
  const { id } = await upload(app, marmot, 'a.flac', Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(60, 1)]));
  assert.strictEqual((await edit(app, chinchila, { id, title: 'New', artist: 'Me', album: 'Mine' })).status, 200);
  assert.strictEqual((await edit(app, chinchila, { id, title: ' ' })).status, 400);
  assert.strictEqual((await edit(app, chinchila, { id: 'no', title: 'x' })).status, 404);
  assert.strictEqual((await setCover(app, chinchila, id, Buffer.from('<svg onload=alert(1)>'))).status, 415);
  assert.strictEqual((await setCover(app, chinchila, id, png)).status, 200);
  const { tracks } = await (await app.request('/music/api/library', { cookie: marmot })).json();
  assert.deepStrictEqual([tracks[0].title, tracks[0].artist, tracks[0].cover], ['New', 'Me', 'png']);
});

test('the pages allow images from this site only', async (t) => {
  const app = await start(t);
  assert.match((await app.request('/login')).headers.get('content-security-policy'), /img-src 'self';/);
});

test('skips tags when ID3 tags are chained, and cuts long fields early', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const one = taggedMp3();
  const tagOnly = one.subarray(0, one.length - 417);
  for (const gap of [0, 512]) {
    const chained = await upload(app, cookie, 'chain.mp3', Buffer.concat([tagOnly, Buffer.alloc(gap), one]));
    assert.deepStrictEqual([chained.title, chained.artist, chained.cover], ['chain', '', null], `gap ${gap}`);
  }
  const { cleanField } = require('../services/music-meta');
  const started = Date.now();
  assert.strictEqual(cleanField('\x01'.repeat(30_000_000) + 'x').length <= 200, true);
  assert.ok(Date.now() - started < 500);
});
