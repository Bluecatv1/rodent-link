// Animals move as a function of the shared clock, so both players see them in the same place.
import { HALF, biomeAt, floor, pondAt, random, SEED, PONDS } from './land.js';

export const SPECIES = {
  bunny: { name: 'Bunny', likes: 'carrot', home: 'meadow', count: 9, range: 9, speed: 0.55, hop: 0.45 },
  sheep: { name: 'Cloud Sheep', likes: 'flower', home: 'lavender', count: 6, range: 8, speed: 0.18, hop: 0 },
  deer: { name: 'Deer', likes: 'apple', home: 'blossom', count: 6, range: 14, speed: 0.3, hop: 0 },
  fox: { name: 'Fox', likes: 'berry', home: 'autumn', count: 5, range: 15, speed: 0.4, hop: 0 },
  hedgehog: { name: 'Hedgehog', likes: 'mushroom', home: 'pine', count: 6, range: 6, speed: 0.25, hop: 0 },
  capybara: { name: 'Capybara', likes: 'carrot', home: 'willow', count: 5, range: 6, speed: 0.14, hop: 0 },
  frog: { name: 'Frog', likes: 'berry', home: 'pond', count: 10, range: 3, speed: 0.5, hop: 0.6 },
  duck: { name: 'Duck', likes: 'berry', home: 'pond', count: 8, range: 5, speed: 0.28, hop: 0 },
  penguin: { name: 'Penguin', likes: 'fish', home: 'snow', count: 6, range: 7, speed: 0.22, hop: 0 },
  crab: { name: 'Crab', likes: 'coconut', home: 'beach', count: 8, range: 4, speed: 0.45, hop: 0 },
  turtle: { name: 'Sea Turtle', likes: 'fish', home: 'beach', count: 4, range: 5, speed: 0.08, hop: 0 },
};

function home(type, next) {
  const species = SPECIES[type];
  if (species.home === 'pond') {
    const pond = PONDS[Math.floor(next() * PONDS.length)];
    const angle = next() * Math.PI * 2;
    const reach = type === 'duck' ? pond.r * 0.45 : pond.r + 1;
    return { x: pond.x + Math.cos(angle) * reach, z: pond.z + Math.sin(angle) * reach };
  }
  for (let tries = 0; tries < 4000; tries += 1) {
    const x = (next() - 0.5) * HALF * 1.7;
    const z = (next() - 0.5) * HALF * 1.7;
    if (biomeAt(x, z) === species.home && !pondAt(x, z, species.range / 2)) return { x, z };
  }
  return { x: 0, z: 0 };
}

export function animals() {
  const next = random(SEED + 7);
  return Object.entries(SPECIES).flatMap(([type, species]) => Array.from({ length: species.count }, () => ({
    type, ...home(type, next), phase: next() * 100,
  }))).map((animal, id) => ({ ...animal, id }));
}

// A wandering loop round home. `seconds` is the server's clock.
export function wander(animal, seconds) {
  const { range, speed } = SPECIES[animal.type];
  const t = seconds * speed / Math.max(3, range) + animal.phase;
  let x = animal.x + Math.sin(t) * range * 0.7 + Math.sin(t * 2.3 + 1) * range * 0.3;
  let z = animal.z + Math.cos(t * 0.8) * range * 0.7 + Math.cos(t * 1.7) * range * 0.3;
  // Land animals never walk out to sea; they turn back home.
  if (SPECIES[animal.type].home !== 'pond' && floor(x, z) < 0) ({ x, z } = animal);
  const heading = Math.atan2(Math.cos(t) * 0.7 + Math.cos(t * 2.3 + 1) * 0.69, -Math.sin(t * 0.8) * 0.56 - Math.sin(t * 1.7) * 0.51);
  return { x, z, heading };
}
