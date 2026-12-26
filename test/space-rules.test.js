const test = require('node:test');
const assert = require('node:assert');

const load = async () => ({
  land: await import('../public/space/land.js'),
  life: await import('../public/space/life.js'),
  rules: await import('../public/space/survival.js'),
});

test('the island has every biome, a sea, a beach and fresh ponds', async () => {
  const { land } = await load();
  const seen = new Set();
  for (let x = -165; x < 165; x += 4) for (let z = -165; z < 165; z += 4) seen.add(land.biomeAt(x, z));
  for (const key of [...Object.keys(land.BIOMES), 'sea', 'beach']) assert.ok(seen.has(key), key);
  for (const pond of land.PONDS) assert.strictEqual(land.waterAt(pond.x, pond.z), 'fresh');
  assert.strictEqual(land.waterAt(165, 165), 'salt');
  for (const place of [land.CAMP, ...land.STONES, ...land.LANDMARKS]) assert.ok(land.height(place.x, place.z) > 0, JSON.stringify(place));
});

test('both players get the same world and the same animals', async () => {
  const { land, life } = await load();
  assert.deepStrictEqual(land.scatter(), land.scatter());
  const { trees, items } = land.scatter();
  assert.ok(trees.length > 400 && items.length > 300);
  for (const type of ['apple', 'carrot', 'berry', 'stick', 'coconut', 'shell', 'crystal']) assert.ok(items.some((i) => i.type === type), type);
  const herd = life.animals();
  assert.deepStrictEqual(herd, life.animals());
  assert.ok(herd.every((a) => a.x || a.z), 'every animal found a home');
  assert.deepStrictEqual(life.wander(herd[3], 500), life.wander(herd[3], 500));
});

test('hunger and thirst fall, an empty belly hurts, food and rest heal', async () => {
  const { rules } = await load();
  const later = rules.step(rules.START, 60);
  assert.ok(later.food < rules.START.food && later.water < later.food);
  assert.ok(rules.step({ health: 50, food: 0, water: 50 }, 10).health < 50);
  assert.ok(rules.step({ health: 50, food: 90, water: 90 }, 10).health > 50);
  assert.ok(rules.step({ health: 50, food: 20, water: 20 }, 10, { resting: true }).health > 50);
  assert.ok(rules.fainted(rules.step({ health: 1, food: 0, water: 0 }, 5)));
  assert.ok(rules.fainted(rules.step({ health: 0, food: 90, water: 90 }, 5, { resting: true })), 'stays down until woken');
  assert.strictEqual(rules.change(rules.START, { food: 500 }).food, 100);
});
