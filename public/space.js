// Rodent Space: an island for two. The server shares what changes; the rest is worked out here.
import * as THREE from '../vendor/three.module.js';
import { CAMP, STONES, LANDMARKS, BIOMES, height, floor, biomeAt, waterAt } from './space/land.js';
import { SPECIES, animals, wander } from './space/life.js';
import { START, ITEMS, REVIVED, change, step, fainted } from './space/survival.js';
import { ANIMAL_SHAPES, character, bird, solid } from './space/models.js';
import { build } from './space/scenery.js';
import { atmosphere, diffusion } from './space/effects.js';
import { controls } from './space/controls.js';
import * as hud from './space/hud.js';

const byId = (id) => document.getElementById(id);
const canvas = byId('world');
const game = byId('game');
const name = game.dataset.user;
const friendName = name === 'marmot' ? 'chinchila' : 'marmot';
const colors = { marmot: '#ff9f66', chinchila: '#8ea2ff' };

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
// Sharp where the device can manage it; frame() turns it down if it cannot.
let sharpness = Math.min(1.75, window.devicePixelRatio);
renderer.setPixelRatio(sharpness);
// Speed is judged from the first picture on, and only twice-slow counts: loading and hidden tabs are not slowness.
let frames = 0;
let since = 0;
let slowSpells = 0;
document.addEventListener('visibilitychange', () => { since = 0; });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.5, 900);
const island = build(scene);
const drawMap = hud.map();
const air = atmosphere(scene);
const glow = diffusion(renderer);
let glowing = true;
// Real shadows where there is a mouse (a computer); everyone gets a soft round one underfoot.
if (window.matchMedia('(pointer: fine)').matches) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  island.sun.castShadow = true;
}
const shade = new THREE.MeshBasicMaterial({ color: 0x3a3060, transparent: true, opacity: 0.2, depthWrite: false });
const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
function footShadow(radius) {
  const mesh = new THREE.Mesh(disc, shade);
  mesh.scale.setScalar(radius);
  scene.add(mesh);
  return mesh;
}
// Tree trunks by map square, so walking into one stops you.
const trunks = new Map();
for (const tree of island.world.trees) {
  const key = `${Math.floor(tree.x / 8)},${Math.floor(tree.z / 8)}`;
  trunks.set(key, [...(trunks.get(key) || []), tree]);
}
function blocked(x, z) {
  for (let i = -1; i <= 1; i += 1) {
    for (let j = -1; j <= 1; j += 1) {
      for (const tree of trunks.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`) || []) {
        const d = Math.hypot(tree.x - x, tree.z - z);
        if (d < 0.75 * tree.size && d < Math.hypot(tree.x - me.x, tree.z - me.z)) return true;
      }
    }
  }
  return false;
}

const me = { x: CAMP.x, z: CAMP.z, r: Math.PI, m: 'idle', body: character(name) };
const friend = { online: false, x: CAMP.x, z: CAMP.z, r: 0, m: 'idle', shown: null, body: character(friendName), vitals: null };
friend.body.visible = false;
scene.add(me.body, friend.body);

let state = { vitals: { ...START }, bag: {}, seen: [], found: [] };
let taken = {};
let friends = {};
let lit = [];
let fire = null;
let joined = false;
let returning = false;
let skew = 0;
const now = () => Date.now() + skew;

// ---------- animals ----------
const herd = animals().map((animal) => {
  const mesh = solid(ANIMAL_SHAPES[animal.type]());
  scene.add(mesh);
  return { ...animal, mesh, at: null, happy: 0 };
});
const hearts = [];
const heartShape = [[new THREE.SphereGeometry(0.16, 8, 6), 0xff6f9c, [-0.11, 0.08, 0]], [new THREE.SphereGeometry(0.16, 8, 6), 0xff6f9c, [0.11, 0.08, 0]], [new THREE.ConeGeometry(0.26, 0.34, 10), 0xff6f9c, [0, -0.14, 0], [1, 1, 0.6], [Math.PI, 0, 0]]];
function loveFrom(x, y, z) {
  const mesh = solid(heartShape);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  hearts.push({ mesh, life: 1.6 });
}

const flock = Array.from({ length: 24 }, (_, i) => {
  const mesh = bird([0xff9fb8, 0x8ec8ff, 0xfff08a, 0xffffff][i % 4]);
  scene.add(mesh);
  return mesh;
});
const butterflies = Array.from({ length: 40 }, (_, i) => {
  const mesh = bird([0xffc2e0, 0xfff3a0, 0xc9b6ff, 0xb8f0ff][i % 4]);
  mesh.scale.setScalar(0.28);
  scene.add(mesh);
  return mesh;
});
const fishes = Array.from({ length: 8 }, () => {
  const mesh = solid([[new THREE.SphereGeometry(0.35, 10, 8), 0xffb27a, [0, 0, 0], [0.5, 0.8, 1.5]], [new THREE.ConeGeometry(0.28, 0.4, 8), 0xff8f6a, [0, 0, -0.65], [0.3, 1, 1], [Math.PI / 2, 0, 0]]]);
  scene.add(mesh);
  return mesh;
});

// ---------- the server ----------
let socket = null;
const say = (message) => {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
};
const sendSelf = () => joined && say({ type: 'self', ...state.vitals, bag: state.bag, seen: state.seen, found: state.found });

const receive = {
  welcome({ saved, peers, world, now: serverNow }) {
    skew = serverNow - Date.now();
    ({ taken, friends, lit, fire } = world);
    // The server's copy wins, so another device's progress is never overwritten by an old one.
    if (saved) {
      me.x = saved.x ?? me.x;
      me.z = saved.z ?? me.z;
      if (Number.isFinite(saved.health)) state = { vitals: { health: saved.health, food: saved.food, water: saved.water }, bag: saved.bag || {}, seen: saved.seen || [], found: saved.found || [] };
    }
    const first = !joined && !returning;
    joined = true;
    returning = true;
    away('');
    receive.left();
    for (const item of island.world.items) island.show(item.id, !(taken[item.id] > now()));
    island.light(lit);
    island.fire.place(fire);
    for (const peer of peers) meet(peer);
    if (first) hud.toast(saved ? 'Welcome back to the island.' : `Welcome, ${name}. Pick fruit, drink at a pond, and say hello to the animals.`);
  },
  join() { friend.online = true; hud.toast(`${friendName} arrived on the island.`); },
  left() { friend.online = false; friend.shown = null; friend.body.visible = false; byId('friend-vitals').textContent = ''; },
  peer: (m) => meet(m),
  vitals({ health, food, water }) { byId('friend-vitals').textContent = `${friendName}: health ${Math.round(health)}, food ${Math.round(food)}, water ${Math.round(water)}`; },
  taken({ id, until, by }) {
    taken = { ...taken, [id]: until };
    island.show(id, false);
    const item = island.world.items[id];
    if (by !== name || !item) return;
    give(item.type, 1);
    hud.toast(`You picked up: ${ITEMS[item.type].name}`);
  },
  friend({ id, by, until }) {
    friends = { ...friends, [id]: { by, until } };
    const animal = herd[id];
    if (animal?.at) loveFrom(animal.at.x, animal.mesh.position.y + 1.8, animal.at.z);
  },
  stone({ id, lit: all }) {
    lit = all;
    island.light(lit);
    state = { ...state, vitals: change(state.vitals, { health: 100, food: 40, water: 40 }) };
    hud.toast(lit.length >= STONES.length ? 'All five wishes are lit. Look north: a rainbow for you both!' : `You lit a wish stone together (${lit.length} of ${STONES.length}). You both feel wonderful.`);
    loveFrom(STONES[id].x, height(STONES[id].x, STONES[id].z) + 6, STONES[id].z);
  },
  fire({ x, z, until, by }) {
    fire = { x, z, until };
    island.fire.place(fire);
    if (by !== name) hud.toast(`${by} built a campfire.`);
  },
  emote({ user, kind }) {
    const lines = { wave: 'waves at you', heart: 'sends you a heart', here: 'says: over here! Check the map.', dance: 'is dancing', sit: 'sat down to rest', laugh: 'is laughing' };
    hud.toast(`${user} ${lines[kind]}`);
    if (kind === 'heart') loveFrom(friend.x, floor(friend.x, friend.z) + 3, friend.z);
  },
  gift({ from, item }) { give(item, 1); hud.toast(`${from} gave you: ${ITEMS[item].name}`); },
  gave({ to, item }) { hud.toast(`You gave ${to}: ${ITEMS[item].name}`); },
  kept({ item }) { give(item, 1); hud.toast('Too far away to share that.'); },
};

function meet(peer) {
  friend.online = true;
  if (Number.isFinite(peer.x)) Object.assign(friend, { x: peer.x, z: peer.z, r: peer.r || 0, m: peer.m || 'idle' });
}

// While there is no connection the island waits, so nothing done here can be lost.
function away(text, again) {
  byId('away').hidden = !text;
  byId('away').firstElementChild.textContent = text;
  byId('away').lastElementChild.hidden = !again;
  if (text) hud.closePanel();
}
byId('away').lastElementChild.addEventListener('click', () => location.reload());

function connect() {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/space/ws`);
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    receive[message.type]?.(message);
  };
  socket.onclose = async ({ code }) => {
    joined = false;
    if (code === 4001) return location.assign('/login');
    if (code === 4002) return away('The island is open somewhere else.', true);
    away('Connection lost, trying again…');
    // A restarted server forgets who was signed in; a refused socket does not say so.
    const page = await fetch('/space', { redirect: 'manual' }).catch(() => null);
    if (page?.type === 'opaqueredirect') return location.assign('/login');
    return setTimeout(connect, 3000);
  };
}

// ---------- doing things ----------
function give(item, count) {
  state = { ...state, bag: { ...state.bag, [item]: Math.max(0, (state.bag[item] || 0) + count) } };
  if (hud.panelTitle() === 'Bag') openBag();
  sendSelf();
}
const note = (list, value) => {
  if (state[list].includes(value)) return false;
  state = { ...state, [list]: [...state[list], value] };
  sendSelf();
  return true;
};
function eat(key) {
  if (!(state.bag[key] > 0)) return;
  state = { ...state, vitals: change(state.vitals, ITEMS[key]) };
  hud.toast(ITEMS[key].health < 0 ? 'Ugh, a spotted toadstool. That made you feel ill.' : `Yum: ${ITEMS[key].name}`);
  give(key, -1);
}
const friendNear = () => friend.online && Math.hypot(friend.x - me.x, friend.z - me.z) < 8;
const openBag = () => hud.bag(state.bag, { onUse: eat, friendNear: friendNear(), onGive: (item) => {
  // Out of the bag first, so a double tap cannot give the same thing twice.
  if (joined && state.bag[item] > 0 && say({ type: 'gift', item })) give(item, -1);
} });

let fishing = 0;
function fish() {
  if (fishing) return;
  hud.toast('You cast a line…');
  fishing = setTimeout(() => {
    fishing = 0;
    const caught = Math.random() < 0.65;
    if (caught) give('fish', 1);
    hud.toast(caught ? 'You caught a fish! Cook it at a campfire.' : 'It got away. Try again.');
  }, 2500 + Math.random() * 2000);
}

const nearFire = () => fire && fire.until > now() && Math.hypot(fire.x - me.x, fire.z - me.z) < 5;
let posed = null;

// What can be done right here, most useful first.
function choices() {
  const list = [];
  const food = (animal) => SPECIES[animal.type].likes;
  const animal = herd.filter((a) => a.at && Math.hypot(a.at.x - me.x, a.at.z - me.z) < 3.4)
    .sort((a, b) => Math.hypot(a.at.x - me.x, a.at.z - me.z) - Math.hypot(b.at.x - me.x, b.at.z - me.z))[0];
  const item = island.world.items.find((i) => !(taken[i.id] > now()) && Math.hypot(i.x - me.x, i.z - me.z) < 2.2);
  const stone = STONES.find((s) => !lit.includes(s.id) && Math.hypot(s.x - me.x, s.z - me.z) < 8);
  const together = stone && friend.online && Math.hypot(friend.x - stone.x, friend.z - stone.z) < 9;
  if (item) list.push({ label: `Pick up ${ITEMS[item.type].name}`, run: () => say({ type: 'take', id: item.id }) });
  if (stone) list.push({ label: together ? 'Make a wish together' : `Wait for ${friendName}`, run: () => (together ? say({ type: 'stone', id: stone.id }) : (say({ type: 'emote', kind: 'here' }), hud.toast(`You called ${friendName}.`))) });
  const water = waterAt(me.x, me.z);
  if (water === 'fresh' && state.vitals.water < 90) list.push({ label: 'Drink', run: () => { state = { ...state, vitals: change(state.vitals, { water: 22 }) }; hud.toast('Cool, fresh water.'); } });
  if (animal) {
    list.push({ label: `Pet ${SPECIES[animal.type].name}`, run: () => { animal.happy = 2; loveFrom(animal.at.x, animal.mesh.position.y + 1.8, animal.at.z); state = { ...state, vitals: change(state.vitals, { health: 2 }) }; } });
    if (state.bag[food(animal)] > 0) list.push({ label: `Feed ${ITEMS[food(animal)].name}`, run: () => { give(food(animal), -1); say({ type: 'friend', id: animal.id }); hud.toast(`The ${SPECIES[animal.type].name} likes you and will follow you for a while.`); } });
  }
  if (water === 'fresh' && state.vitals.water >= 90) list.push({ label: 'Drink', run: () => { state = { ...state, vitals: change(state.vitals, { water: 22 }) }; hud.toast('Cool, fresh water.'); } });
  if (water) list.push({ label: 'Fish', run: fish });
  if (water === 'salt') list.push({ label: 'Taste the sea', run: () => { state = { ...state, vitals: change(state.vitals, { water: -12 }) }; hud.toast('Salty! You are thirstier now.'); } });
  if (nearFire()) {
    if (state.bag.fish > 0) list.push({ label: 'Grill fish', run: () => { give('fish', -1); give('cooked', 1); hud.toast('Smells good.'); } });
    list.push({ label: 'Rest by the fire', run: () => { posed = 'sit'; } });
  } else if (state.bag.stick >= 3 && !water) {
    list.push({ label: 'Build campfire', run: () => { give('stick', -3); say({ type: 'fire' }); hud.toast('A warm campfire. Sit by it to heal.'); } });
  }
  if (friendNear()) list.push({ label: `Hug ${friendName}`, run: () => { say({ type: 'emote', kind: 'heart' }); loveFrom(me.x, floor(me.x, me.z) + 3, me.z); state = { ...state, vitals: change(state.vitals, { health: 4 }) }; } });
  return list.slice(0, 2);
}
let offered = [];
const input = controls(canvas, byId('stick'), { onAct: () => offered[0]?.run(), onSecond: () => offered[1]?.run() });

byId('bag-open').addEventListener('click', openBag);
byId('journal-open').addEventListener('click', () => hud.journal({ ...state, lit }));
byId('panel-close').addEventListener('click', hud.closePanel);
byId('emote-open').addEventListener('click', () => { byId('emotes').hidden = !byId('emotes').hidden; });
byId('emotes').append(...[['wave', 'Wave'], ['here', 'Over here'], ['heart', 'Heart'], ['dance', 'Dance'], ['sit', 'Sit'], ['laugh', 'Laugh']].map(([kind, label]) => hud.button('', () => {
  byId('emotes').hidden = true;
  if (['wave', 'dance', 'sit'].includes(kind)) posed = kind;
  say({ type: 'emote', kind });
}, label)));

// ---------- the loop ----------
function pose(body, motion, time) {
  const { body: trunk, legs, arms } = body.userData;
  const stride = motion === 'run' ? 1 : motion === 'walk' || motion === 'swim' ? 0.7 : 0;
  const swing = Math.sin(time * (motion === 'run' ? 14 : 9)) * stride;
  legs[0].rotation.x = swing;
  legs[1].rotation.x = -swing;
  arms[0].rotation.set(-swing, 0, 0);
  arms[1].rotation.set(swing, 0, 0);
  trunk.position.y = stride ? Math.abs(swing) * 0.1 : Math.sin(time * 2) * 0.02;
  trunk.rotation.set(motion === 'swim' ? 0.7 : 0, 0, 0);
  if (motion === 'wave') arms[1].rotation.z = 2.5 + Math.sin(time * 10) * 0.35;
  if (motion === 'dance') { trunk.rotation.y = Math.sin(time * 4) * 0.8; trunk.position.y = Math.abs(Math.sin(time * 8)) * 0.3; arms[0].rotation.z = -2.2; arms[1].rotation.z = 2.2; }
  if (motion === 'sit') { trunk.position.y = -0.4; legs[0].rotation.x = legs[1].rotation.x = -1.5; }
  if (motion === 'faint') { trunk.rotation.x = -1.4; trunk.position.y = 0.2; }
}

const myShadow = footShadow(0.75);
const friendShadow = footShadow(0.75);
for (const animal of herd) animal.shadow = footShadow(0.55);
let kicked = 0;
let faintedAt = 0;
function walk(dt, time) {
  if (fainted(state.vitals)) {
    if (!faintedAt) { faintedAt = time; hud.toast('You fainted. The island is carrying you home…'); }
    me.m = 'faint';
    if (time - faintedAt > 3.5) {
      faintedAt = 0;
      Object.assign(me, { x: CAMP.x, z: CAMP.z });
      state = { ...state, vitals: { ...REVIVED } };
      sendSelf();
      hud.toast('You woke up at Home Camp.');
    }
    return 0;
  }
  const move = input.move();
  if (!move) { me.m = posed || 'idle'; return 0; }
  posed = null;
  const { yaw } = input.view;
  const swimming = height(me.x, me.z) < -0.4;
  const speed = (swimming ? 4 : move.run ? 11 : 6.5) * (state.vitals.food < 10 || state.vitals.water < 10 ? 0.65 : 1);
  const dx = move.side * Math.cos(yaw) - move.forward * Math.sin(yaw);
  const dz = -move.side * Math.sin(yaw) - move.forward * Math.cos(yaw);
  const x = me.x + dx * speed * dt;
  const z = me.z + dz * speed * dt;
  // The open sea goes on for ever; you can only paddle near the shore.
  const open = (px, pz) => Math.abs(px) < 165 && Math.abs(pz) < 165 && (height(px, pz) > -3.4 || height(px, pz) > height(me.x, me.z)) && !blocked(px, pz);
  // Slide along whatever is in the way.
  const step = [[x, z], [x, me.z], [me.x, z]].find(([px, pz]) => open(px, pz));
  if (step) Object.assign(me, { x: step[0], z: step[1] });
  me.r = Math.atan2(dx, dz);
  me.m = swimming ? 'swim' : move.run ? 'run' : 'walk';
  return swimming || move.run ? 1 : 0.35;
}

function creatures(time, seconds) {
  for (const animal of herd) {
    const bond = friends[animal.id];
    const owner = bond && bond.until > now() ? (bond.by === name ? me : friend.online && friend) : null;
    let to;
    if (owner) {
      const a = animal.id * 2.4;
      to = { x: owner.x + Math.cos(a) * 2.4, z: owner.z + Math.sin(a) * 2.4 };
      to.heading = Math.atan2(owner.x - to.x, owner.z - to.z);
    } else to = wander(animal, seconds);
    const before = animal.at || to;
    const ease = owner || Math.hypot(to.x - before.x, to.z - before.z) > 1 ? 0.05 : 1;
    const x = before.x + (to.x - before.x) * ease;
    const z = before.z + (to.z - before.z) * ease;
    animal.at = { x, z };
    const species = SPECIES[animal.type];
    const hop = species.hop ? Math.max(0, Math.sin(time * 6 + animal.phase)) * species.hop : 0;
    animal.happy = Math.max(0, animal.happy - 0.016);
    animal.mesh.position.set(x, floor(x, z) + hop + Math.abs(Math.sin(animal.happy * 9)) * 0.5, z);
    animal.mesh.rotation.y = animal.happy ? Math.atan2(me.x - x, me.z - z) : to.heading;
    animal.mesh.visible = Math.hypot(x - me.x, z - me.z) < 130;
    if (Math.hypot(x - me.x, z - me.z) < 6 && note('seen', animal.type)) hud.toast(`New friend in your journal: ${species.name}`);
  }
  flock.forEach((mesh, i) => {
    const group = Math.floor(i / 6);
    const a = seconds * 0.12 + group * 1.6 + i * 0.09;
    const r = 45 + group * 22;
    mesh.position.set(Math.cos(a) * r + (i % 6) * 1.2, 24 + group * 4 + Math.sin(a * 3 + i) * 1.5, Math.sin(a) * r + (i % 3));
    mesh.rotation.y = -a;
    mesh.userData.wings.forEach((w, side) => { w.rotation.z = Math.sin(seconds * 9 + i) * 0.6 * (side ? -1 : 1); });
  });
  butterflies.forEach((mesh, i) => {
    const x = Math.cos(i * 2.4) * (10 + i * 1.7) + Math.sin(seconds * 0.6 + i) * 3;
    const z = Math.sin(i * 2.4) * (10 + i * 1.7) + Math.cos(seconds * 0.5 + i * 2) * 3;
    mesh.position.set(x, floor(x, z) + 1.4 + Math.sin(seconds * 3 + i) * 0.4, z);
    mesh.rotation.y = seconds * 0.6 + i;
    mesh.userData.wings.forEach((w, side) => { w.rotation.z = Math.sin(seconds * 22 + i) * 0.9 * (side ? -1 : 1); });
  });
  fishes.forEach((mesh, i) => {
    const a = i * 0.8;
    const leap = ((seconds * 0.35 + i * 0.37) % 1) * 2.4;
    mesh.position.set(Math.cos(a) * 142 + leap * 2, leap < 1 ? Math.sin(leap * Math.PI) * 3.5 : -3, Math.sin(a) * 142);
    mesh.rotation.set((leap - 0.5) * 2, Math.PI / 2, 0);
  });
}

function places() {
  const biome = biomeAt(me.x, me.z);
  const landmark = LANDMARKS.find((l) => Math.hypot(l.x - me.x, l.z - me.z) < 12);
  byId('where').textContent = landmark?.name || BIOMES[biome]?.name || (biome === 'sea' ? 'The Pastel Sea' : 'Sandy Shore');
  if (landmark && note('found', landmark.id)) hud.toast(`You found ${landmark.name}!`);
  if (BIOMES[biome] && note('found', biome)) hud.toast(`New place: ${BIOMES[biome].name}`);
}

let zoom = 11;
function inLeaves(point) {
  for (let i = -1; i <= 1; i += 1) {
    for (let j = -1; j <= 1; j += 1) {
      for (const tree of trunks.get(`${Math.floor(point.x / 8) + i},${Math.floor(point.z / 8) + j}`) || []) {
        const above = point.y - height(tree.x, tree.z);
        if (above > 1.2 * tree.size && above < 5 * tree.size && Math.hypot(tree.x - point.x, tree.z - point.z) < 2.1 * tree.size) return true;
      }
    }
  }
  return false;
}
const clock = new THREE.Timer();
const eye = new THREE.Vector3();
let slow = 0;
let moveSent = 0;
function frame() {
  clock.update();
  const dt = Math.min(0.1, clock.getDelta());
  const time = clock.getElapsed();
  const seconds = now() / 1000 % 100000;
  if (joined) {
    const effort = walk(dt, time);
    state = { ...state, vitals: step(state.vitals, dt, { effort, resting: me.m === 'sit' && nearFire() }) };
  }
  me.body.position.set(me.x, floor(me.x, me.z), me.z);
  me.body.rotation.y = me.r;
  pose(me.body, me.m, time);

  if (friend.online) {
    const shown = friend.shown || { x: friend.x, z: friend.z };
    friend.shown = { x: shown.x + (friend.x - shown.x) * Math.min(1, dt * 10), z: shown.z + (friend.z - shown.z) * Math.min(1, dt * 10) };
    friend.body.visible = true;
    friend.body.position.set(friend.shown.x, floor(friend.shown.x, friend.shown.z), friend.shown.z);
    friend.body.rotation.y = friend.r;
    pose(friend.body, friend.m, time);
  }
  creatures(time, seconds);
  island.animate(time, dt);
  island.follow(me.x, me.z);
  air.update(time, dt, me, fire?.until > now() ? fire : null);
  if (me.m === 'run' && time - kicked > 0.09) { air.kick(me.x, floor(me.x, me.z), me.z); kicked = time; }
  myShadow.position.set(me.x, floor(me.x, me.z) + 0.08, me.z);
  friendShadow.visible = friend.body.visible;
  friendShadow.position.set(friend.body.position.x, friend.body.position.y + 0.08, friend.body.position.z);
  for (const animal of herd) {
    animal.shadow.visible = animal.mesh.visible;
    animal.shadow.position.set(animal.at.x, floor(animal.at.x, animal.at.z) + 0.08, animal.at.z);
  }
  for (let i = hearts.length - 1; i >= 0; i -= 1) {
    const heart = hearts[i];
    heart.life -= dt;
    heart.mesh.position.y += dt * 1.2;
    heart.mesh.rotation.y += dt * 3;
    if (heart.life <= 0) { scene.remove(heart.mesh); heart.mesh.geometry.dispose(); hearts.splice(i, 1); }
  }

  if (joined && time - moveSent > 0.1) { say({ type: 'move', x: me.x, z: me.z, r: me.r, m: me.m }); moveSent = time; }
  if (time - slow > 0.25) {
    slow = time;
    offered = choices();
    hud.actions(offered);
    hud.vitals(state.vitals);
    places();
    island.trim(me.x, me.z);
    drawMap({ me: { x: me.x, z: me.z, color: colors[name] }, friend: friend.online ? { x: friend.x, z: friend.z, color: colors[friendName] } : null, lit, fire: fire?.until > now() ? fire : null });
    if (fire && fire.until <= now()) { fire = null; island.fire.place(null); }
    // Picked things grow back.
    for (const [id, until] of Object.entries(taken)) {
      if (until > now()) continue;
      island.show(Number(id), true);
      const { [id]: grown, ...rest } = taken;
      taken = rest;
    }
  }

  if (!since) { since = performance.now(); frames = 0; }
  frames += 1;
  if (performance.now() - since > 4000) {
    slowSpells = frames < 120 ? slowSpells + 1 : 0;
    // Too slow: drop the glow first, then the sharpness.
    if (slowSpells >= 2) {
      slowSpells = 0;
      if (glowing) glowing = false;
      else if (sharpness > 0.75) {
        sharpness = Math.max(0.75, sharpness - 0.25);
        renderer.setPixelRatio(sharpness);
      }
    }
    since = 0;
  }
  const { clientWidth: width, clientHeight: tall } = canvas;
  if (canvas.width !== Math.floor(width * renderer.getPixelRatio()) || canvas.height !== Math.floor(tall * renderer.getPixelRatio())) {
    renderer.setSize(width, tall, false);
    camera.aspect = width / tall;
    camera.updateProjectionMatrix();
  }
  const { yaw, pitch, distance } = input.view;
  const far = distance * (width < tall ? 1.15 : 0.85);
  const base = floor(me.x, me.z) + 1.6;
  const place = (reach) => eye.set(me.x + reach * Math.cos(pitch) * Math.sin(yaw), base + reach * Math.sin(pitch), me.z + reach * Math.cos(pitch) * Math.cos(yaw));
  // Come closer rather than look from inside a tree.
  let clear = 3.5;
  while (clear < far && !inLeaves(place(Math.min(far, clear + 1)))) clear += 1;
  zoom += (Math.min(far, clear) - zoom) * Math.min(1, dt * (clear < zoom ? 14 : 3));
  place(zoom);
  eye.y = Math.max(eye.y, height(eye.x, eye.z) + 1.5, 0.8);
  camera.position.copy(eye);
  camera.lookAt(me.x, base, me.z);
  if (glowing) glow.render(scene, camera);
  else {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }
}

connect();
setInterval(sendSelf, 4000);
window.addEventListener('pagehide', sendSelf);
// The browser stops calling this while the tab is hidden, so nobody starves in the background.
renderer.setAnimationLoop(frame);
