// Hunger, thirst and health. All three run from 0 to 100.
export const START = { health: 100, food: 80, water: 80 };

export const ITEMS = {
  apple: { name: 'Apple', color: '#ff7b84', food: 18, water: 6 },
  berry: { name: 'Berries', color: '#8f7ee8', food: 10, water: 6 },
  carrot: { name: 'Carrot', color: '#ffa45c', food: 16, water: 3 },
  mushroom: { name: 'Brown mushroom', color: '#c99672', food: 14 },
  toadstool: { name: 'Spotted toadstool', color: '#ff6f7d', food: 6, health: -18 },
  coconut: { name: 'Coconut', color: '#9a6b4a', food: 8, water: 28 },
  fish: { name: 'Fish', color: '#ffb27a', food: 20 },
  cooked: { name: 'Grilled fish', color: '#d9853f', food: 45, health: 15 },
  stick: { name: 'Stick', color: '#b08562' },
  flower: { name: 'Flower', color: '#ffd93d' },
  shell: { name: 'Shell', color: '#ffb6a8' },
  crystal: { name: 'Snow crystal', color: '#9fd4ff' },
};

const clamp = (value) => Math.min(100, Math.max(0, value));
export const change = (vitals, by) => ({
  health: clamp(vitals.health + (by.health || 0)),
  food: clamp(vitals.food + (by.food || 0)),
  water: clamp(vitals.water + (by.water || 0)),
});

// One step of time. Running and swimming cost more; resting by a fire heals.
export function step(vitals, seconds, { effort = 0, resting = false } = {}) {
  // Someone who has fainted stays down until they are woken at camp.
  if (vitals.health <= 0) return vitals;
  const food = -seconds * (0.11 + effort * 0.08);
  const water = -seconds * (0.16 + effort * 0.12);
  const empty = (vitals.food <= 0 ? 1 : 0) + (vitals.water <= 0 ? 1.3 : 0);
  const fed = vitals.food > 40 && vitals.water > 40;
  const health = empty ? -seconds * empty : seconds * ((fed ? 0.5 : 0) + (resting ? 3 : 0));
  return change(vitals, { food, water, health });
}

export const fainted = (vitals) => vitals.health <= 0;
export const REVIVED = { health: 60, food: 55, water: 55 };
