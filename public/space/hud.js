// Everything on top of the picture. Text only ever goes in as text.
import { BIOMES, HALF, STONES, LANDMARKS, height, blend, pondAt } from './land.js';
import { ITEMS } from './survival.js';
import { SPECIES } from './life.js';

const byId = (id) => document.getElementById(id);
export function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
export function button(className, onClick, ...children) {
  const node = element('button', className, ...children);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function dot(color) {
  const node = element('span', 'swatch');
  node.style.background = color;
  return node;
}

let fade = 0;
export function toast(text) {
  const node = byId('toast');
  node.textContent = text;
  clearTimeout(fade);
  fade = setTimeout(() => { node.textContent = ''; }, 4200);
}

export function vitals(values) {
  for (const bar of document.querySelectorAll('.bar')) {
    const value = Math.round(values[bar.dataset.bar]);
    bar.lastElementChild.style.width = `${value}%`;
    bar.setAttribute('aria-valuenow', value);
    bar.classList.toggle('low', value < 25);
  }
}

// The island is painted once; dots are drawn over it.
export function map() {
  const canvas = byId('map');
  const pen = canvas.getContext('2d');
  const base = document.createElement('canvas');
  base.width = base.height = 170;
  const paint = base.getContext('2d');
  for (let px = 0; px < 170; px += 1) {
    for (let pz = 0; pz < 170; pz += 1) {
      const x = (px / 170) * HALF * 2 - HALF;
      const z = (pz / 170) * HALF * 2 - HALF;
      const h = height(x, z);
      const [key] = blend(x, z).sort((a, b) => b[1] - a[1])[0];
      paint.fillStyle = `#${BIOMES[key].ground.toString(16).padStart(6, '0')}`;
      if (h < 1.3 && !pondAt(x, z, 8)) paint.fillStyle = '#ffe9bd';
      if (h < 0 || (pondAt(x, z) && h < 1.4)) paint.fillStyle = '#8fdbea';
      paint.fillRect(px, pz, 1, 1);
    }
  }
  const size = canvas.width;
  const to = (v) => ((v + HALF) / (HALF * 2)) * size;
  const dot = (x, z, color, r) => {
    pen.beginPath();
    pen.arc(to(x), to(z), r, 0, 7);
    pen.fillStyle = color;
    pen.fill();
    pen.lineWidth = 3;
    pen.strokeStyle = '#3a3048';
    pen.stroke();
  };
  return ({ me, friend, lit, fire }) => {
    pen.drawImage(base, 0, 0, size, size);
    for (const stone of STONES) dot(stone.x, stone.z, lit.includes(stone.id) ? '#ffe45c' : '#ffffff', 7);
    if (fire) dot(fire.x, fire.z, '#ff9b52', 7);
    if (friend) dot(friend.x, friend.z, friend.color, 10);
    dot(me.x, me.z, me.color, 10);
  };
}

function panel(title, ...body) {
  byId('panel-title').textContent = title;
  byId('panel-body').replaceChildren(...body);
  const dialog = byId('panel');
  if (!dialog.open) dialog.showModal();
}
export const closePanel = () => byId('panel').close();
export const panelTitle = () => (byId('panel').open ? byId('panel-title').textContent : null);

export function bag(contents, { onUse, onGive, friendNear }) {
  const rows = Object.entries(contents).filter(([, n]) => n > 0).map(([key, count]) => {
    const item = ITEMS[key];
    const edible = item.food || item.water;
    return element('li', '', dot(item.color), element('span', 'name', `${item.name} ×${count}`),
      ...(edible ? [button('', () => onUse(key), 'Eat')] : []),
      ...(friendNear ? [button('', () => onGive(key), 'Give')] : []));
  });
  panel('Bag', rows.length ? element('ul', 'list', ...rows) : element('p', '', 'Nothing yet. Walk up to things and pick them up.'));
}

export function journal({ seen, found, lit, bag: contents }) {
  const tick = (known, label) => element('li', known ? 'done' : '', known ? label : '???');
  const animals = Object.entries(SPECIES).map(([key, s]) => tick(seen.includes(key), `${s.name}, likes ${ITEMS[s.likes].name.toLowerCase()}`));
  const places = [...LANDMARKS.map((l) => tick(found.includes(l.id), l.name)), ...Object.entries(BIOMES).map(([key, b]) => tick(found.includes(key), b.name))];
  panel('Journal',
    element('p', '', `Wish stones lit: ${lit.length} of ${STONES.length}. Stand beside one together to light it.`),
    element('h3', '', `Animals met: ${animals.filter((a) => a.className).length} of ${animals.length}`), element('ul', 'ticks', ...animals),
    element('h3', '', `Places found: ${places.filter((a) => a.className).length} of ${places.length}`), element('ul', 'ticks', ...places),
    element('p', '', `Keepsakes: ${contents.shell || 0} shells, ${contents.flower || 0} flowers, ${contents.crystal || 0} crystals.`));
}

export function actions(list) {
  const box = byId('actions');
  // Two apples share a label, so a button must look up what it does when pressed.
  box.list = list;
  const key = list.map((a) => a.label).join('|');
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(...list.map((action, i) => button(i ? 'act second' : 'act', () => box.list[i]?.run(), action.label)));
}
