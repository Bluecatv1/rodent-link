const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rl-'));

// Starts an app and returns cookies for users who already chose their own password.
async function start(t, options = {}) {
  const dataDir = options.dataDir || tempDir();
  const server = createApp({
    users: ['marmot', 'chinchila'], initialPassword: 'first-pass', ...options, dataDir,
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => {
    server.shutdown();
  });
  const host = `127.0.0.1:${server.address().port}`;
  const request = (url, { cookie = '', ...init } = {}) =>
    fetch(`http://${host}${url}`, { redirect: 'manual', ...init, headers: { cookie, ...init.headers } });
  const form = (url, body, cookie) =>
    request(url, { method: 'POST', body: new URLSearchParams(body), cookie });
  const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0];
  async function member(name) {
    const own = `own-secret-${name.length}`;
    const first = await form('/login', { username: name, password: 'first-pass' });
    if (first.status === 401) return cookieOf(await form('/login', { username: name, password: own }));
    const changed = await form('/password', { current: 'first-pass', password: own, confirm: own }, cookieOf(first));
    return cookieOf(changed);
  }
  return { host, request, form, member, dataDir, cookieOf };
}

module.exports = { start };
