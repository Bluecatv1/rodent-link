// The island, worked out from numbers alone, so both players get the same one.
export const HALF = 170;          // the world runs from -HALF to HALF
export const SEED = 20261226;

export const BIOMES = {
  meadow: { name: 'Daisy Meadow', at: [0, 0], ground: 0xa9e38c },
  blossom: { name: 'Blossom Wood', at: [72, 8], ground: 0xf7c0d6 },
  pine: { name: 'Blue Pine Forest', at: [-25, -68], ground: 0x8acdb6 },
  autumn: { name: 'Maple Hollow', at: [-78, 2], ground: 0xf7cc8a },
  lavender: { name: 'Lavender Fields', at: [18, 78], ground: 0xcdb8f5 },
  willow: { name: 'Willow Marsh', at: [-55, 68], ground: 0xb6e09c },
  snow: { name: 'Snowcap Hill', at: [48, -74], ground: 0xf2f6fc },
};

export const PONDS = [
  { x: 24, z: -16, r: 11 }, { x: -52, z: 66, r: 15 }, { x: -88, z: -30, r: 9 },
  { x: 76, z: 40, r: 10 }, { x: -12, z: -40, r: 8 },
];

export const CAMP = { x: 0, z: 8 };
export const STONES = [
  { id: 0, x: 88, z: -6 }, { id: 1, x: -34, z: -96 }, { id: 2, x: -104, z: 14 },
  { id: 3, x: 20, z: 104 }, { id: 4, x: 48, z: -74 },
];
export const LANDMARKS = [
  { id: 'camp', name: 'Home Camp', x: CAMP.x, z: CAMP.z },
  { id: 'greattree', name: 'The Great Blossom Tree', x: 70, z: 6 },
  { id: 'lighthouse', name: 'Striped Lighthouse', x: 90, z: 50 },
  { id: 'arch', name: 'Sea Arch', x: -74, z: 34 },
  { id: 'summit', name: 'Snowcap Summit', x: 48, z: -74 },
  { id: 'ring', name: 'Mushroom Ring', x: -92, z: -8 },
];

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, z) => {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + SEED) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
export function noise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  return mix(mix(hash(ix, iz), hash(ix + 1, iz), fx), mix(hash(ix, iz + 1), hash(ix + 1, iz + 1), fx), fz);
}
const ramp = (from, to, value) => smooth(Math.min(1, Math.max(0, (value - from) / (to - from))));

// Ground height without ponds. The sea is at 0.
function hills(x, z) {
  const rolling = noise(x / 38, z / 38) * 6 + noise(x / 13, z / 13) * 1.6;
  const summit = 22 * Math.exp(-((x - 48) ** 2 + (z + 74) ** 2) / (2 * 21 ** 2));
  const edge = Math.hypot(x, z) / 140 + (noise(x / 45 + 7, z / 45) - 0.5) * 0.24;
  const land = 1 - ramp(0.68, 1.04, edge);
  return -6 + (7 + rolling + summit) * land;
}

export const pondAt = (x, z, margin = 0) => PONDS.find((p) => Math.hypot(x - p.x, z - p.z) < p.r + margin) || null;
export const pondLevel = (pond) => Math.max(1.4, hills(pond.x, pond.z) - 0.6);

export function height(x, z) {
  let h = hills(x, z);
  for (const pond of PONDS) {
    const d = Math.hypot(x - pond.x, z - pond.z);
    if (d > pond.r * 1.9) continue;
    const level = pondLevel(pond);
    h = mix(level + 0.35, h, ramp(pond.r, pond.r * 1.9, d));                 // flat bank
    h = mix(level - 2.2, h, ramp(pond.r * 0.35, pond.r, d));                 // bowl
  }
  return h;
}

// How strongly each biome colours this spot; the weights add up to 1.
export function blend(x, z) {
  const wx = x + (noise(x / 17, z / 17) - 0.5) * 26;
  const wz = z + (noise(x / 17 + 31, z / 17) - 0.5) * 26;
  const near = Object.entries(BIOMES).map(([key, b]) => [key, Math.hypot(wx - b.at[0], wz - b.at[1])]);
  const best = Math.min(...near.map(([, d]) => d));
  const weighted = near.map(([key, d]) => [key, Math.max(0, 1 - (d - best) / 14)]).filter(([, w]) => w > 0);
  const total = weighted.reduce((sum, [, w]) => sum + w, 0);
  return weighted.map(([key, w]) => [key, w / total]);
}

export function biomeAt(x, z) {
  const h = height(x, z);
  if (h < -0.15) return 'sea';
  if (h < 1.3 && !pondAt(x, z, 8)) return 'beach';
  return blend(x, z).sort((a, b) => b[1] - a[1])[0][0];
}

// What kind of water is under or beside this spot.
export function waterAt(x, z) {
  const pond = pondAt(x, z, 1.8);
  if (pond && height(x, z) < pondLevel(pond) + 0.3) return 'fresh';
  return height(x, z) < 0.35 ? 'salt' : null;
}
// Where a walker stands: on the ground, or floating when the water is deep.
export function floor(x, z) {
  const pond = pondAt(x, z);
  const surface = pond ? pondLevel(pond) : 0;
  return Math.max(height(x, z), surface - 0.55);
}

const TREES = { meadow: 'oak', blossom: 'blossom', pine: 'pine', autumn: 'maple', lavender: 'oak', willow: 'willow', snow: 'snowpine', beach: 'palm' };
const DENSITY = { meadow: 0.06, blossom: 0.5, pine: 0.62, autumn: 0.55, lavender: 0.04, willow: 0.24, snow: 0.16, beach: 0.09 };
const PICKS = {
  meadow: ['carrot', 'berry', 'stick', 'flower'], blossom: ['apple', 'flower', 'stick'],
  pine: ['mushroom', 'berry', 'stick'], autumn: ['apple', 'mushroom', 'toadstool', 'stick'],
  lavender: ['flower', 'berry', 'carrot'], willow: ['toadstool', 'berry', 'stick'],
  snow: ['berry', 'crystal'], beach: ['coconut', 'shell', 'shell', 'stick'],
};
const clear = (x, z) => Math.hypot(x - CAMP.x, z - CAMP.z) > 9
  && STONES.every((s) => Math.hypot(x - s.x, z - s.z) > 6) && LANDMARKS.every((l) => Math.hypot(x - l.x, z - l.z) > 7);

// Trees, bushes, flowers, rocks and things to pick up, in the same places for everyone.
export function scatter() {
  const next = random(SEED);
  const trees = [];
  const plants = [];
  const items = [];
  for (let gx = -HALF + 20; gx < HALF - 20; gx += 5.5) {
    for (let gz = -HALF + 20; gz < HALF - 20; gz += 5.5) {
      const x = gx + next() * 5;
      const z = gz + next() * 5;
      const roll = next();
      const biome = biomeAt(x, z);
      if (biome !== 'sea' && !pondAt(x, z, 2) && clear(x, z) && roll < DENSITY[biome]) {
        trees.push({ type: TREES[biome], x, z, size: 0.8 + next() * 0.6, turn: next() * 6.3 });
      }
      for (let i = 0; i < 3; i += 1) {
        const px = gx + next() * 7;
        const pz = gz + next() * 7;
        const where = biomeAt(px, pz);
        if (where === 'sea' || pondAt(px, pz, 0.5) || !clear(px, pz)) continue;
        const type = where === 'beach' ? 'rock' : ['tuft', 'bloom', 'bush'][Math.floor(next() ** 1.6 * 3)];
        plants.push({ type, biome: where, x: px, z: pz, size: 0.6 + next() * 0.8, turn: next() * 6.3 });
      }
      const ix = gx + next() * 7;
      const iz = gz + next() * 7;
      const spot = biomeAt(ix, iz);
      if (spot !== 'sea' && !pondAt(ix, iz, 0.5) && next() < 0.3) {
        const kinds = PICKS[spot];
        items.push({ id: items.length, type: kinds[Math.floor(next() * kinds.length)], x: ix, z: iz });
      }
    }
  }
  return { trees, plants, items };
}
