const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');

const attempt = (app, ip, username, password) => app.request('/login', {
  method: 'POST', body: new URLSearchParams({ username, password }),
  headers: { 'cf-connecting-ip': ip, 'x-forwarded-proto': 'https' },
});

test('behind cloudflared, limits each visitor separately and marks cookies Secure', async (t) => {
  const app = await start(t, { trustCloudflare: true });
  for (let i = 0; i < 20; i += 1) await attempt(app, '203.0.113.9', `guess${i}`, 'nope');
  assert.strictEqual((await attempt(app, '203.0.113.9', 'marmot', 'first-pass')).status, 429);
  const res = await attempt(app, '198.51.100.7', 'marmot', 'first-pass');
  assert.strictEqual(res.status, 303);
  assert.match(res.headers.get('set-cookie'), /; Secure/);
});

test('ignores the visitor header unless cloudflare is trusted', async (t) => {
  const app = await start(t);
  for (let i = 0; i < 20; i += 1) await attempt(app, `203.0.113.${i}`, `guess${i}`, 'nope');
  assert.strictEqual((await attempt(app, '198.51.100.7', 'marmot', 'first-pass')).status, 429);
});

test('sends plain http visitors to https', async (t) => {
  const app = await start(t, { trustCloudflare: true });
  const res = await app.request('/login?next=%2Fchat', { headers: { 'x-forwarded-proto': 'http' } });
  assert.strictEqual(res.status, 308);
  assert.strictEqual(res.headers.get('location'), `https://${app.host}/login?next=%2Fchat`);
});
