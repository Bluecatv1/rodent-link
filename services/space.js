// The shared world. It keeps only what players change; land and animals are worked out in the browser.
const path = require('node:path');
const { WebSocketServer } = require('ws');
const { jsonFile } = require('../src/json-file');
const { spaceView } = require('./space-view');

const EDGE = 170;
const REGROW_MS = 3 * 60 * 1000;
const FRIEND_MS = 2 * 60 * 1000;
const FIRE_MS = 8 * 60 * 1000;
const RATE = 40; // messages a second
const MOVES = ['idle', 'walk', 'run', 'swim', 'sit', 'dance', 'wave', 'faint'];
const EMOTES = ['wave', 'heart', 'here', 'dance', 'sit', 'laugh'];
const ITEMS = ['apple', 'berry', 'carrot', 'mushroom', 'toadstool', 'coconut', 'fish', 'cooked', 'stick', 'flower', 'shell', 'crystal'];

const within = (value, low, high) => Math.min(high, Math.max(low, value));
const isId = (value, limit) => Number.isInteger(value) && value >= 0 && value < limit;
const words = (list) => (Array.isArray(list)
  ? [...new Set(list.filter((w) => typeof w === 'string' && /^[a-z]{1,20}$/.test(w)))].slice(0, 40) : []);

function cleanSelf({ health, food, water, bag, seen, found }) {
  if (![health, food, water].every(Number.isFinite)) return null;
  const kept = ITEMS.filter((item) => Number.isInteger(bag?.[item]) && bag[item] > 0).map((item) => [item, Math.min(999, bag[item])]);
  return {
    health: within(health, 0, 100), food: within(food, 0, 100), water: within(water, 0, 100),
    bag: Object.fromEntries(kept), seen: words(seen), found: words(found),
  };
}

function createSpace({ dataDir }) {
  const db = jsonFile(path.join(dataDir, 'space.json'), {});
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  const online = new Map(); // user -> { socket, sessionId, at }
  const land = import('../public/space/land.js');
  let state = { players: {}, taken: {}, friends: {}, lit: [], fire: null, ...db.read() };
  let dirty = false;

  const change = (patch) => {
    state = { ...state, ...patch };
    dirty = true;
  };
  const keep = (user, patch) => change({ players: { ...state.players, [user]: { ...state.players[user], ...patch } } });
  const save = () => {
    if (!dirty) return;
    try {
      db.write(state);
      dirty = false;
    } catch (error) {
      console.error(error);
    }
  };
  const timer = setInterval(save, 5000);
  timer.unref();
  // A phone that fell asleep never says goodbye; drop it when it stops answering.
  const heartbeat = setInterval(() => online.forEach(({ socket }) => {
    if (!socket.alive) return socket.terminate();
    socket.alive = false;
    return socket.ping();
  }), 15000);
  heartbeat.unref();

  const tell = (socket, message) => socket.readyState === socket.OPEN && socket.send(JSON.stringify(message));
  const all = (message) => online.forEach(({ socket }) => tell(socket, message));
  const others = (user, message) => online.forEach(({ socket }, name) => name !== user && tell(socket, message));
  const current = (entries) => Object.fromEntries(Object.entries(entries).filter(([, v]) => (v.until || v) > Date.now()));

  const handlers = {
    move(user, { x, z, r, m }) {
      if (![x, z, r].every(Number.isFinite) || !MOVES.includes(m)) return;
      const at = { x: within(x, -EDGE, EDGE), z: within(z, -EDGE, EDGE), r, m };
      online.get(user).at = at;
      keep(user, { x: at.x, z: at.z });
      others(user, { type: 'peer', user, ...at });
    },
    self(user, message) {
      const clean = cleanSelf(message);
      if (!clean) return;
      keep(user, clean);
      others(user, { type: 'vitals', user, health: clean.health, food: clean.food, water: clean.water });
    },
    take(user, { id }) {
      if (!isId(id, 20000) || state.taken[id] > Date.now()) return;
      const until = Date.now() + REGROW_MS;
      change({ taken: { ...current(state.taken), [id]: until } });
      all({ type: 'taken', id, until, by: user });
    },
    friend(user, { id }) {
      if (!isId(id, 500)) return;
      const friend = { by: user, until: Date.now() + FRIEND_MS };
      change({ friends: { ...current(state.friends), [id]: friend } });
      all({ type: 'friend', id, ...friend });
    },
    fire(user) {
      const at = online.get(user).at;
      if (!at) return;
      // Just in front of whoever built it, not under their feet.
      change({ fire: { x: at.x + Math.sin(at.r) * 2.2, z: at.z + Math.cos(at.r) * 2.2, until: Date.now() + FIRE_MS } });
      all({ type: 'fire', ...state.fire, by: user });
    },
    emote(user, { kind }) {
      if (EMOTES.includes(kind)) others(user, { type: 'emote', user, kind });
    },
    // The giver has already taken it out of their bag, so it must either arrive or come back.
    gift(user, { item }) {
      if (!ITEMS.includes(item)) return;
      const me = online.get(user);
      const [name, friend] = [...online].find(([other]) => other !== user) || [];
      const close = me.at && friend?.at && Math.hypot(me.at.x - friend.at.x, me.at.z - friend.at.z) <= 12;
      if (!close || friend.socket.readyState !== friend.socket.OPEN) return tell(me.socket, { type: 'kept', item });
      tell(friend.socket, { type: 'gift', from: user, item });
      return tell(me.socket, { type: 'gave', to: name, item });
    },
    async stone(user, { id }) {
      const { STONES } = await land;
      if (!isId(id, STONES.length)) return;
      const stone = STONES[id];
      const near = [...online.values()].filter(({ at }) => stone && at && Math.hypot(at.x - stone.x, at.z - stone.z) < 9);
      if (near.length < 2 || state.lit.includes(id)) return;
      change({ lit: [...state.lit, id] });
      all({ type: 'stone', id, lit: state.lit });
    },
  };

  function accept(socket, user, sessionId) {
    online.get(user)?.socket.close(4002, 'Opened elsewhere');
    online.set(user, { socket, sessionId, at: null });
    let recent = [];
    socket.on('error', () => {});
    socket.alive = true;
    socket.on('pong', () => { socket.alive = true; });
    socket.on('close', () => {
      if (online.get(user)?.socket !== socket) return;
      online.delete(user);
      save();
      others(user, { type: 'left', user });
    });
    socket.on('message', async (data) => {
      // A closing socket can still deliver frames.
      if (socket.readyState !== socket.OPEN || online.get(user)?.socket !== socket) return;
      const now = Date.now();
      recent = recent.filter((t) => now - t < 1000);
      if (recent.length >= RATE) return;
      recent = [...recent, now];
      try {
        const message = JSON.parse(data);
        if (Object.hasOwn(handlers, message?.type)) await handlers[message.type](user, message);
      } catch (error) {
        if (!(error instanceof SyntaxError)) console.error(error);
      }
    });
    const peers = [...online].filter(([name]) => name !== user).map(([name, { at }]) => ({ user: name, ...state.players[name], ...at }));
    tell(socket, {
      type: 'welcome', me: user, now: Date.now(), saved: state.players[user] || null, peers,
      world: { taken: current(state.taken), friends: current(state.friends), lit: state.lit, fire: state.fire?.until > Date.now() ? state.fire : null },
    });
    others(user, { type: 'join', user });
  }

  return {
    title: 'Space',
    render: spaceView,
    upgrade(req, socket, head, { user, sessionId }) {
      wss.handleUpgrade(req, socket, head, (ws) => accept(ws, user, sessionId));
    },
    sessionEnded(sessionId) {
      for (const { socket, sessionId: id } of online.values()) if (id === sessionId) socket.close(4001, 'Signed out');
    },
    close() {
      clearInterval(timer);
      clearInterval(heartbeat);
      save();
      for (const { socket } of online.values()) socket.terminate();
    },
  };
}

module.exports = { createSpace };
