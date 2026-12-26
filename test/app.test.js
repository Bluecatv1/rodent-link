const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

const SERVICES = ['/chat', '/music', '/space'];
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rl-'));

async function start(t, dataDir = tempDir()) {
  const server = createApp({ dataDir, users: ['marmot', 'chinchila'], initialPassword: 'first-pass' });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.shutdown());
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (url, cookie = '') => fetch(base + url, { redirect: 'manual', headers: { cookie } });
  const post = (url, form, cookie = '', headers = {}) => fetch(base + url, {
    method: 'POST', redirect: 'manual', headers: { cookie, ...headers }, body: new URLSearchParams(form),
  });
  const login = async (username, password, next = '') => {
    const res = await post('/login', { username, password, next });
    return { res, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
  };
  const change = (cookie, current, password) =>
    post('/password', { current, password, confirm: password }, cookie);
  return { get, post, login, change, dataDir };
}

test('redirects anonymous requests for every service to login', async (t) => {
  const app = await start(t);
  for (const url of [...SERVICES, '/chat/room/1', '/', '/password']) {
    const res = await app.get(url);
    assert.strictEqual(res.status, 303, url);
    assert.ok(res.headers.get('location').startsWith('/login'), url);
  }
});

test('one login opens all three services for both users', async (t) => {
  const app = await start(t);
  for (const user of ['marmot', 'chinchila']) {
    const { res, cookie } = await app.login(user, 'first-pass');
    assert.match(res.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    assert.strictEqual(res.headers.get('location'), '/password');
    for (const url of SERVICES) assert.strictEqual((await app.get(url, cookie)).headers.get('location'), '/password');
    const changed = await app.change(cookie, 'first-pass', `own-secret-${user.length}`);
    const fresh = changed.headers.get('set-cookie').split(';')[0];
    for (const url of SERVICES) assert.strictEqual((await app.get(url, fresh)).status, 200, url);
  }
});

test('rejects wrong password and unknown user', async (t) => {
  const app = await start(t);
  for (const [user, password] of [['marmot', 'nope'], ['rat', 'first-pass']]) {
    const { res, cookie } = await app.login(user, password);
    assert.strictEqual(res.status, 401);
    assert.strictEqual(cookie, '');
  }
});

test('only follows local next paths', async (t) => {
  const app = await start(t);
  const { cookie } = await app.login('marmot', 'first-pass');
  await app.change(cookie, 'first-pass', 'new-secret-1');
  const local = await app.login('marmot', 'new-secret-1', '/music');
  assert.strictEqual(local.res.headers.get('location'), '/music');
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', '/\t/evil.example']) {
    const { res } = await app.login('marmot', 'new-secret-1', bad);
    assert.strictEqual(res.headers.get('location'), '/', bad);
  }
});

test('changes password, rotates session, drops others, survives restart', async (t) => {
  const app = await start(t);
  const first = await app.login('marmot', 'first-pass');
  const other = await app.login('marmot', 'first-pass');
  assert.strictEqual((await app.change(first.cookie, 'x', 'new-secret-1')).status, 400);
  for (const weak of ['short', 'password123', 'marmot-marmot'.slice(0, 6), 'first-pass']) {
    assert.strictEqual((await app.change(first.cookie, 'first-pass', weak)).status, 400, weak);
  }
  const ok = await app.change(first.cookie, 'first-pass', 'new-secret-1');
  assert.strictEqual(ok.status, 200);
  const fresh = ok.headers.get('set-cookie').split(';')[0];
  assert.strictEqual((await app.get('/chat', fresh)).status, 200);
  for (const stale of [first.cookie, other.cookie]) {
    assert.strictEqual((await app.get('/chat', stale)).status, 303);
  }

  const restarted = await start(t, app.dataDir);
  assert.strictEqual((await restarted.login('marmot', 'first-pass')).res.status, 401);
  assert.strictEqual((await restarted.login('marmot', 'new-secret-1')).res.headers.get('location'), '/');
  assert.strictEqual((await restarted.login('chinchila', 'first-pass')).res.status, 303);
});

test('logout ends the session', async (t) => {
  const app = await start(t);
  const { cookie } = await app.login('marmot', 'first-pass');
  await app.post('/logout', {}, cookie);
  assert.match((await app.get('/password', cookie)).headers.get('location'), /^\/login/);
});

test('blocks repeated wrong passwords', async (t) => {
  const app = await start(t);
  for (let i = 0; i < 5; i += 1) await app.login('marmot', 'nope');
  assert.strictEqual((await app.login('marmot', 'first-pass')).res.status, 429);
});

test('blocks an IP that sprays many usernames', async (t) => {
  const app = await start(t);
  for (let i = 0; i < 20; i += 1) await app.login(`guess${i}`, 'nope');
  const { res } = await app.login('chinchila', 'first-pass');
  assert.strictEqual(res.status, 429);
  assert.ok(Number(res.headers.get('retry-after')) > 0);
});

test('a successful login does not reset the IP count', async (t) => {
  const app = await start(t);
  for (let i = 0; i < 19; i += 1) {
    await app.login(`guess${i}`, 'nope');
    if (i === 10) await app.login('marmot', 'first-pass');
  }
  await app.login('guess19', 'nope');
  assert.strictEqual((await app.login('marmot', 'first-pass')).res.status, 429);
});

test('sends security headers and blocks cross-site posts', async (t) => {
  const app = await start(t);
  const res = await app.get('/login');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.strictEqual(res.headers.get('x-frame-options'), 'DENY');
  assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
  const cross = await app.post('/login', {}, '', { 'sec-fetch-site': 'cross-site' });
  assert.strictEqual(cross.status, 403);
});

test('rejects cross-origin and oversized posts', async (t) => {
  const app = await start(t);
  const form = { username: 'marmot', password: 'first-pass' };
  assert.strictEqual((await app.post('/login', form, '', { origin: 'http://evil.example' })).status, 403);
  assert.strictEqual((await app.post('/login', { ...form, pad: 'a'.repeat(20000) })).status, 413);
});
