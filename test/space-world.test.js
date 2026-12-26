const test = require('node:test');
const assert = require('node:assert');
const WebSocket = require('ws');
const { start } = require('./helpers');

function connect(app, cookie, origin = `http://${app.host}`) {
  return new Promise((resolve) => {
    const socket = new WebSocket(`ws://${app.host}/space/ws`, { headers: { cookie, origin } });
    const inbox = [];
    let waiting = null;
    socket.on('message', (data) => {
      inbox.push(JSON.parse(data));
      waiting?.();
    });
    // The next message of a type, skipping others.
    const next = async (type) => {
      for (;;) {
        const at = inbox.findIndex((m) => m.type === type);
        if (at >= 0) return inbox.splice(0, at + 1).at(-1);
        await new Promise((r) => { waiting = r; });
      }
    };
    const say = (message) => socket.send(typeof message === 'string' ? message : JSON.stringify(message));
    socket.on('open', () => resolve({ socket, next, say, inbox, status: 101 }));
    socket.on('unexpected-response', (req, res) => resolve({ status: res.statusCode }));
    socket.on('error', () => {});
  });
}
const pause = () => new Promise((r) => setTimeout(r, 150));

test('only signed-in players from this site get into the world', async (t) => {
  const app = await start(t);
  assert.strictEqual((await connect(app, '')).status, 401);
  const cookie = await app.member('marmot');
  assert.strictEqual((await connect(app, cookie, 'http://evil.example')).status, 401);
});

test('players see each other move, and bad messages are ignored', async (t) => {
  const app = await start(t);
  const marmot = await connect(app, await app.member('marmot'));
  assert.strictEqual((await marmot.next('welcome')).me, 'marmot');
  const chinchila = await connect(app, await app.member('chinchila'));
  await marmot.next('join');
  marmot.say('not json');
  marmot.say({ type: 'move', x: 'far', z: 1 });
  marmot.say({ type: 'move', x: 9999, z: 3, r: 1, m: 'walk', user: 'chinchila' });
  const moved = await chinchila.next('peer');
  assert.deepStrictEqual([moved.user, moved.x, moved.z, moved.m], ['marmot', 170, 3, 'walk']);
  marmot.socket.close();
  assert.strictEqual((await chinchila.next('left')).user, 'marmot');
});

test('what players change is shared and survives a restart', async (t) => {
  const app = await start(t);
  const marmot = await connect(app, await app.member('marmot'));
  const chinchila = await connect(app, await app.member('chinchila'));
  marmot.say({ type: 'take', id: 12 });
  assert.strictEqual((await marmot.next('taken')).by, 'marmot');
  chinchila.say({ type: 'take', id: 12 });
  marmot.say({ type: 'friend', id: 3 });
  assert.strictEqual((await chinchila.next('friend')).by, 'marmot');
  marmot.say({ type: 'move', x: 5, z: 6, r: 0, m: 'idle' });
  marmot.say({ type: 'self', health: 70, food: 500, water: 40, bag: { apple: 2, gold: 9 }, seen: ['bunny', '<b>'], found: ['camp'] });
  await pause();
  assert.strictEqual(marmot.inbox.filter((m) => m.type === 'taken').length, 0, 'taken once');
  marmot.socket.close();
  await pause();

  const again = await start(t, { dataDir: app.dataDir });
  const back = await connect(again, await again.member('marmot'));
  const { saved, world } = await back.next('welcome');
  assert.deepStrictEqual([saved.x, saved.z, saved.health, saved.food, saved.bag, saved.seen], [5, 6, 70, 100, { apple: 2 }, ['bunny']]);
  assert.ok(world.taken['12'] > Date.now() && world.friends['3'].by === 'marmot');
});

test('a wish stone lights only when both stand beside it', async (t) => {
  const app = await start(t);
  const marmot = await connect(app, await app.member('marmot'));
  const chinchila = await connect(app, await app.member('chinchila'));
  marmot.say({ type: 'move', x: 88, z: -6, r: 0, m: 'idle' });
  marmot.say({ type: 'stone', id: 0 });
  await pause();
  assert.ok(!marmot.inbox.some((m) => m.type === 'stone'));
  chinchila.say({ type: 'move', x: 86, z: -5, r: 0, m: 'idle' });
  await pause();
  chinchila.say({ type: 'stone', id: 0 });
  assert.deepStrictEqual((await marmot.next('stone')).lit, [0]);
  // A disguised stone number must not be counted again.
  chinchila.say({ type: 'stone', id: [0] });
  chinchila.say({ type: 'stone', id: '0' });
  await pause();
  assert.ok(!marmot.inbox.some((m) => m.type === 'stone'));
});

test('a gift arrives when close, and comes back when not', async (t) => {
  const app = await start(t);
  const marmot = await connect(app, await app.member('marmot'));
  marmot.say({ type: 'gift', item: 'apple' });
  assert.strictEqual((await marmot.next('kept')).item, 'apple');
  const chinchila = await connect(app, await app.member('chinchila'));
  marmot.say({ type: 'move', x: 0, z: 0, r: 0, m: 'idle' });
  chinchila.say({ type: 'move', x: 2, z: 0, r: 0, m: 'idle' });
  await pause();
  marmot.say({ type: 'gift', item: 'apple' });
  assert.strictEqual((await chinchila.next('gift')).from, 'marmot');
});

test('signing out closes the world, and a second window replaces the first', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const closed = (c) => new Promise((r) => c.socket.on('close', r));
  const first = await connect(app, cookie);
  const firstClosed = closed(first);
  const second = await connect(app, cookie);
  assert.strictEqual(await firstClosed, 4002);
  const secondClosed = closed(second);
  await app.form('/logout', {}, cookie);
  assert.strictEqual(await secondClosed, 4001);
});
