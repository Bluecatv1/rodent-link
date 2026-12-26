const test = require('node:test');
const assert = require('node:assert');
const WebSocket = require('ws');
const { start } = require('./helpers');

// Resolves with the socket and the messages it receives, or the refusing status.
function connect(app, cookie, origin = `http://${app.host}`) {
  return new Promise((resolve) => {
    const socket = new WebSocket(`ws://${app.host}/chat/ws`, { headers: { cookie, origin } });
    const inbox = [];
    const waiting = [];
    socket.on('message', (data) => {
      const message = JSON.parse(data);
      if (waiting.length) waiting.shift()(message);
      else inbox.push(message);
    });
    const next = () => (inbox.length ? Promise.resolve(inbox.shift()) : new Promise((r) => waiting.push(r)));
    socket.on('open', () => resolve({ socket, next, status: 101 }));
    socket.on('unexpected-response', (req, res) => resolve({ status: res.statusCode }));
    socket.on('error', () => {});
  });
}

test('refuses sockets without a session, from other origins, or before a password change', async (t) => {
  const app = await start(t);
  assert.strictEqual((await connect(app, '')).status, 401);
  const fresh = app.cookieOf(await app.form('/login', { username: 'marmot', password: 'first-pass' }));
  assert.strictEqual((await connect(app, fresh)).status, 401);
  const cookie = await app.member('chinchila');
  assert.strictEqual((await connect(app, cookie, 'http://evil.example')).status, 401);
});

test('delivers messages with the sender from the session and keeps history', async (t) => {
  const app = await start(t);
  const marmot = await connect(app, await app.member('marmot'));
  const chinchila = await connect(app, await app.member('chinchila'));
  assert.strictEqual((await marmot.next()).type, 'history');
  await chinchila.next();
  marmot.socket.send('not json');
  marmot.socket.send(JSON.stringify({ text: 'x'.repeat(1001) }));
  marmot.socket.send(JSON.stringify({ text: 'hi', from: 'chinchila' }));
  for (const client of [marmot, chinchila]) {
    const { type, message } = await client.next();
    assert.deepStrictEqual([type, message.from, message.text], ['message', 'marmot', 'hi']);
  }

  const restarted = await start(t, { dataDir: app.dataDir });
  const again = await connect(restarted, await restarted.member('marmot'));
  assert.strictEqual((await again.next()).messages[0].text, 'hi');
});

test('closes sockets when the session ends', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const client = await connect(app, cookie);
  const closed = new Promise((done) => client.socket.on('close', done));
  await app.form('/logout', {}, cookie);
  assert.strictEqual(await closed, 4001);
});
