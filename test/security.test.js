const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const WebSocket = require('ws');
const { start } = require('./helpers');

const statusFor = (app, host, extra = {}) => new Promise((resolve) => {
  const [hostname, port] = app.host.split(':');
  http.get({ hostname, port, path: '/login', headers: { host, ...extra } }, (res) => {
    res.resume();
    resolve(res.statusCode);
  });
});

test('refuses unknown host names, so DNS rebinding cannot reach the app', async (t) => {
  const app = await start(t, { allowedHosts: ['rodent.lan'] });
  assert.strictEqual(await statusFor(app, 'evil.example:2030'), 421);
  for (const host of ['localhost:2030', '127.0.0.1:2030', '[::1]:2030', '192.168.1.5:2030', 'rodent.lan:2030']) {
    assert.strictEqual(await statusFor(app, host), 200, host);
  }
});

test('an old-password login running during a password change gets no session', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const old = 'own-secret-6';
  const change = app.form('/password', { current: old, password: 'brand-new-secret', confirm: 'brand-new-secret' }, cookie);
  const logins = [60, 90, 120, 150].map((delay) => new Promise((done) => setTimeout(done, delay))
    .then(() => app.form('/login', { username: 'marmot', password: old })));
  assert.strictEqual((await change).status, 200);
  for (const res of await Promise.all(logins)) {
    if (res.status !== 303) continue;
    assert.strictEqual((await app.request('/chat', { cookie: app.cookieOf(res) })).status, 303);
  }
});

test('a signed-out socket cannot post', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const socket = new WebSocket(`ws://${app.host}/chat/ws`, { headers: { cookie, origin: `http://${app.host}` } });
  await new Promise((done) => socket.on('message', done));
  // Stop reading, like a client that ignores the close frame.
  socket._socket.pause();
  await app.form('/logout', {}, cookie);
  socket.send(JSON.stringify({ text: 'after logout' }));
  await new Promise((done) => setTimeout(done, 200));
  assert.strictEqual(fs.existsSync(path.join(app.dataDir, 'chat.jsonl')), false);
  socket.terminate();
});

test('a half-written chat line does not swallow the next message', async (t) => {
  const first = await start(t);
  const file = path.join(first.dataDir, 'chat.jsonl');
  fs.writeFileSync(file, '{"from":"marm');
  const app = await start(t, { dataDir: first.dataDir });
  assert.ok(fs.readFileSync(file, 'utf8').endsWith('\n'));
  assert.ok(app);
});

test('drops a request body that arrives too slowly', async (t) => {
  const app = await start(t, { bodyTimeout: 200 });
  const [hostname, port] = app.host.split(':');
  const closed = await new Promise((resolve) => {
    const req = http.request({ hostname, port, path: '/login', method: 'POST', headers: { 'content-length': 100 } });
    req.on('error', () => resolve(true));
    req.on('response', () => resolve(true));
    req.write('a');
    setTimeout(() => resolve(false), 3000).unref();
  });
  assert.strictEqual(closed, true);
});

test('aborted downloads do not leave files open', { skip: !fs.existsSync('/proc/self/fd') }, async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const body = Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(4 * 1024 * 1024)]);
  const track = await (await app.request('/music/api/upload', { method: 'POST', cookie, body, headers: { 'x-file-name': 'a.flac' } })).json();
  const open = () => fs.readdirSync('/proc/self/fd').filter((fd) => {
    try {
      return fs.readlinkSync(`/proc/self/fd/${fd}`).endsWith(`${track.id}.flac`);
    } catch {
      return false;
    }
  }).length;
  for (let i = 0; i < 10; i += 1) {
    const stop = new AbortController();
    await app.request(`/music/api/file/${track.id}`, { cookie, signal: stop.signal });
    stop.abort();
  }
  await new Promise((done) => setTimeout(done, 500));
  assert.strictEqual(open(), 0);
});
