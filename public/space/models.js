// Every shape is built from smooth rounded pieces with their colour baked into the points.
import * as THREE from '../../vendor/three.module.js';
import { speckle } from './effects.js';

const ball = (r = 1, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const rod = (top, bottom, length, sides = 8) => new THREE.CylinderGeometry(top, bottom, length, sides);
const cone = (r, length, sides = 12) => new THREE.ConeGeometry(r, length, sides);
export const shapes = { ball, rod, cone };

// A piece is [geometry, colour, position, scale, rotation]. They become one geometry, drawn in one go.
export function merge(pieces) {
  const position = [];
  const normal = [];
  const color = [];
  const uv = [];
  const index = [];
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const tint = new THREE.Color();
  for (const [source, hex, at = [0, 0, 0], scale = [1, 1, 1], rotation = [0, 0, 0]] of pieces) {
    const geometry = source.clone();
    matrix.compose(new THREE.Vector3(...at), turn.setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(...scale));
    geometry.applyMatrix4(matrix);
    const start = position.length / 3;
    position.push(...geometry.attributes.position.array);
    normal.push(...geometry.attributes.normal.array);
    uv.push(...geometry.attributes.uv.array);
    tint.set(hex);
    for (let i = 0; i < geometry.attributes.position.count; i += 1) color.push(tint.r, tint.g, tint.b);
    const order = geometry.index ? geometry.index.array : [...Array(geometry.attributes.position.count).keys()];
    for (const i of order) index.push(i + start);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(index);
  return out;
}

// A faint dapple on every surface, so nothing looks like bare plastic.
export const paint = new THREE.MeshLambertMaterial({ vertexColors: true, map: speckle(3, { dabs: 700, long: 7, depth: 36 }) });
export function solid(pieces) {
  const mesh = new THREE.Mesh(merge(pieces), paint);
  mesh.castShadow = true;
  return mesh;
}

const crown = (color, light) => [
  [ball(1.5, 9, 7), color, [0, 2.9, 0]], [ball(1.1, 8, 6), light, [0.95, 2.5, 0.3]],
  [ball(1.15, 8, 6), color, [-0.9, 2.6, -0.2]], [ball(0.95, 8, 6), light, [0.1, 3.9, 0.1]],
];
const trunk = (color = 0xb98a6a, length = 2.4) => [rod(0.2, 0.34, length, 6), color, [0, length / 2, 0]];
const firs = (leaf, tip) => [trunk(0x9c7560, 1.4), [cone(1.6, 2.2, 8), leaf, [0, 2, 0]],
  [cone(1.25, 1.9, 8), leaf, [0, 3.1, 0]], [cone(0.85, 1.6, 8), tip, [0, 4.1, 0]]];
const leaves = (color) => Array.from({ length: 6 }, (_, i) => {
  const a = (i / 6) * Math.PI * 2;
  return [ball(1, 6, 4), color, [Math.cos(a) * 1.15, 3.9, Math.sin(a) * 1.15], [1.35, 0.14, 0.42], [0, -a, -0.45]];
});

export const TREE_SHAPES = {
  oak: () => [trunk(), ...crown(0x8fd694, 0xb3e6a1)],
  blossom: () => [trunk(0xa98478), ...crown(0xffb7d0, 0xffd3e2)],
  maple: () => [trunk(0x9a7058), ...crown(0xffab73, 0xffd27d)],
  pine: () => firs(0x5fae9b, 0x8ccdb8),
  snowpine: () => firs(0x7fb8ad, 0xf4f9ff),
  willow: () => [trunk(0xa89274), ...crown(0xa8d98a, 0xc8ea9f),
    ...[-1.2, -0.4, 0.5, 1.2].map((x, i) => [ball(1, 6, 5), 0xa8d98a, [x, 1.9, i % 2 ? 0.9 : -0.9], [0.3, 0.9, 0.3]])],
  palm: () => [[rod(0.16, 0.28, 4, 6), 0xc9a57c, [0, 2, 0]], ...leaves(0x8fd68a), [ball(0.24, 6, 5), 0x9a6b4a, [0.3, 3.6, 0]], [ball(0.24, 6, 5), 0x9a6b4a, [-0.2, 3.6, 0.2]]],
};

export const PLANT_SHAPES = {
  tuft: () => [[cone(0.12, 0.8, 5), 0xffffff, [0, 0.35, 0]], [cone(0.1, 0.6, 5), 0xffffff, [0.18, 0.25, 0.05], [1, 1, 1], [0, 0, -0.35]], [cone(0.1, 0.6, 5), 0xffffff, [-0.18, 0.25, 0], [1, 1, 1], [0, 0, 0.35]]],
  bloom: () => [[rod(0.03, 0.03, 0.5, 5), 0x86c58a, [0, 0.25, 0]], [ball(0.16, 6, 4), 0xffffff, [0, 0.55, 0], [1, 0.6, 1]], [ball(0.07, 5, 3), 0xffe083, [0, 0.66, 0]]],
  bush: () => [[ball(0.55, 7, 5), 0xffffff, [0, 0.35, 0]], [ball(0.4, 6, 4), 0xffffff, [0.45, 0.25, 0.1]], [ball(0.38, 6, 4), 0xffffff, [-0.42, 0.22, -0.1]]],
  rock: () => [[ball(0.55, 7, 5), 0xd8cfd6, [0, 0.15, 0], [1.2, 0.7, 1]]],
};

export const ITEM_SHAPES = {
  apple: () => [[ball(0.3), 0xff7b84, [0, 0.35, 0]], [rod(0.03, 0.03, 0.2, 5), 0x8a6248, [0, 0.68, 0]], [ball(0.1, 8, 6), 0x8fd694, [0.12, 0.7, 0], [1.4, 0.4, 0.8]]],
  berry: () => [[ball(0.17), 0x8f7ee8, [0.14, 0.25, 0]], [ball(0.17), 0x7b6ad8, [-0.14, 0.22, 0.08]], [ball(0.16), 0xa393f0, [0, 0.42, -0.08]], [ball(0.14, 8, 6), 0x8fd694, [0, 0.55, 0], [1.4, 0.4, 0.8]]],
  carrot: () => [[cone(0.2, 0.7), 0xffa45c, [0, 0.3, 0], [1, 1, 1], [Math.PI, 0, 0]], [cone(0.1, 0.45, 6), 0x7ecf7a, [0, 0.82, 0]]],
  mushroom: () => [[rod(0.11, 0.14, 0.36), 0xfff1dd, [0, 0.18, 0]], [ball(0.3), 0xc99672, [0, 0.4, 0], [1, 0.62, 1]]],
  toadstool: () => [[rod(0.11, 0.14, 0.36), 0xfff1dd, [0, 0.18, 0]], [ball(0.32), 0xff6f7d, [0, 0.42, 0], [1, 0.62, 1]], [ball(0.07, 6, 5), 0xffffff, [0.18, 0.55, 0.1]], [ball(0.07, 6, 5), 0xffffff, [-0.15, 0.58, -0.08]]],
  coconut: () => [[ball(0.34), 0x9a6b4a, [0, 0.32, 0]], [ball(0.08, 6, 5), 0xfff1dd, [0.1, 0.62, 0.05]]],
  stick: () => [[rod(0.07, 0.09, 1.1, 6), 0xb08562, [0, 0.1, 0], [1, 1, 1], [0, 0, Math.PI / 2]], [rod(0.05, 0.06, 0.4, 6), 0xb08562, [0.2, 0.2, 0.1], [1, 1, 1], [0.8, 0, 0.5]]],
  flower: () => [[rod(0.03, 0.03, 0.6, 5), 0x7ecf7a, [0, 0.3, 0]], ...[0, 1, 2, 3, 4].map((i) => [ball(0.13, 8, 6), 0xfff08a, [Math.cos(i * 1.26) * 0.17, 0.68, Math.sin(i * 1.26) * 0.17], [1, 0.5, 1]]), [ball(0.1, 8, 6), 0xff9ec2, [0, 0.72, 0]]],
  shell: () => [[ball(0.3), 0xffd0c4, [0, 0.1, 0], [1, 0.4, 0.85]], [ball(0.18), 0xffe9e0, [0, 0.16, -0.06], [1, 0.5, 0.8]]],
  crystal: () => [[cone(0.2, 0.5, 6), 0xbfe9ff, [0, 0.62, 0]], [cone(0.2, 0.3, 6), 0x9fd4ff, [0, 0.22, 0], [1, 1, 1], [Math.PI, 0, 0]]],
};

const eyes = (y, z, gap = 0.17, r = 0.065) => [-gap, gap].flatMap((x) => [[ball(r, 8, 6), 0x3a3048, [x, y, z]], [ball(r * 0.36, 5, 4), 0xffffff, [x + 0.02, y + 0.025, z + r * 0.8]]]);
const feet = (color, x, z, length = 0.3, r = 0.09) => [[-x, z], [x, z], [-x, -z], [x, -z]].map(([px, pz]) => [rod(r, r * 0.9, length, 6), color, [px, length / 2, pz]]);
const ears = (color, y, z, gap, scale) => [-gap, gap].map((x) => [ball(1, 8, 6), color, [x, y, z], scale, [0, 0, -x]]);

export const ANIMAL_SHAPES = {
  bunny: () => [[ball(0.42, 10, 8), 0xfff4f0, [0, 0.45, -0.05], [0.95, 0.9, 1.15]], [ball(0.3, 10, 8), 0xfff4f0, [0, 0.82, 0.34]], ...ears(0xffd3de, 1.25, 0.28, 0.13, [0.08, 0.34, 0.06]), ...eyes(0.88, 0.62, 0.13), [ball(0.05, 6, 5), 0xff9eb5, [0, 0.79, 0.65]], [ball(0.16, 10, 8), 0xffffff, [0, 0.55, -0.55]], ...feet(0xfff4f0, 0.2, 0.25, 0.18)],
  sheep: () => [[ball(0.6, 10, 8), 0xfffdfa, [0, 0.85, 0]], [ball(0.42, 10, 8), 0xfffdfa, [0.3, 1.05, -0.25]], [ball(0.42, 10, 8), 0xfff3fa, [-0.3, 1.05, -0.2]], [ball(0.4, 10, 8), 0xfffdfa, [0, 1.1, 0.25]], [ball(0.28, 10, 8), 0xb9a3b8, [0, 1.1, 0.68], [0.9, 1, 1]], ...ears(0xb9a3b8, 1.18, 0.62, 0.3, [0.14, 0.07, 0.08]), [ball(0.2, 10, 8), 0xfffdfa, [0, 1.38, 0.62]], ...eyes(1.14, 0.94, 0.11, 0.05), ...feet(0xb9a3b8, 0.25, 0.3, 0.42)],
  deer: () => [[ball(0.5, 10, 8), 0xdcab7c, [0, 1.15, -0.1], [0.85, 0.85, 1.4]], [rod(0.14, 0.2, 0.7), 0xdcab7c, [0, 1.55, 0.5], [1, 1, 1], [0.45, 0, 0]], [ball(0.3, 10, 8), 0xdcab7c, [0, 1.95, 0.7], [0.85, 0.9, 1.1]], [ball(0.13, 10, 8), 0xfff1e0, [0, 1.86, 0.98]], [ball(0.06, 6, 5), 0x3a3048, [0, 1.9, 1.1]], ...ears(0xdcab7c, 2.2, 0.62, 0.27, [0.09, 0.2, 0.06]), ...[-0.14, 0.14].flatMap((x) => [[rod(0.03, 0.04, 0.55, 5), 0xfff1e0, [x, 2.4, 0.62], [1, 1, 1], [-0.2, 0, -x * 2]], [rod(0.025, 0.03, 0.25, 5), 0xfff1e0, [x * 2.2, 2.5, 0.64], [1, 1, 1], [0, 0, -x * 7]]]), ...eyes(2.02, 0.95, 0.15, 0.06), [ball(0.14, 10, 8), 0xfff1e0, [0, 1.3, -0.82]], ...feet(0xc89669, 0.24, 0.45, 0.8, 0.09)],
  fox: () => [[ball(0.4, 10, 8), 0xffa66b, [0, 0.6, -0.05], [0.9, 0.85, 1.35]], [ball(0.32, 10, 8), 0xffa66b, [0, 0.95, 0.45]], [cone(0.18, 0.36), 0xfff4ea, [0, 0.87, 0.8], [1, 1, 1], [Math.PI / 2, 0, 0]], [ball(0.05, 6, 5), 0x3a3048, [0, 0.87, 1]], ...[-0.19, 0.19].map((x) => [cone(0.13, 0.32, 8), 0xff8f55, [x, 1.3, 0.4]]), ...eyes(1.02, 0.72, 0.13, 0.05), [ball(0.26, 10, 8), 0xffa66b, [0, 0.72, -0.72], [0.9, 0.9, 1.7], [0.45, 0, 0]], [ball(0.18, 10, 8), 0xfff4ea, [0, 0.95, -1.08]], ...feet(0x8a6a68, 0.2, 0.32, 0.35, 0.08)],
  hedgehog: () => [[ball(0.4, 10, 8), 0x9c8478, [0, 0.36, -0.08], [1, 0.82, 1.15]], ...Array.from({ length: 26 }, (_, i) => { const a = i * 2.4; const y = 0.45 + (i % 4) * 0.1; const r = 0.36 - (i % 4) * 0.06; return [cone(0.07, 0.25, 5), 0x8a7068, [Math.cos(a) * r, y, Math.sin(a) * r - 0.12], [1, 1, 1], [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8]]; }), [ball(0.23, 10, 8), 0xffe3c8, [0, 0.33, 0.36]], [ball(0.06, 6, 5), 0x3a3048, [0, 0.3, 0.6]], ...eyes(0.42, 0.53, 0.1, 0.045), ...feet(0xffe3c8, 0.2, 0.22, 0.1, 0.07)],
  capybara: () => [[ball(0.55, 10, 8), 0xc99a74, [0, 0.72, -0.1], [0.9, 0.85, 1.4]], [ball(0.36, 10, 8), 0xc99a74, [0, 1.05, 0.65], [0.95, 0.95, 1.2]], [ball(0.2, 10, 8), 0xb5855f, [0, 0.96, 1.05], [1.2, 0.9, 0.9]], ...ears(0xa97a58, 1.42, 0.55, 0.22, [0.09, 0.1, 0.06]), ...eyes(1.17, 0.98, 0.21, 0.05), ...feet(0xb5855f, 0.28, 0.42, 0.3, 0.12), [ball(0.14, 10, 8), 0xffa45c, [0, 1.52, 0.66]]],
  frog: () => [[ball(0.32, 10, 8), 0x8fdc86, [0, 0.26, 0], [1.1, 0.8, 1.05]], [ball(0.22, 10, 8), 0xd8f7b8, [0, 0.18, 0.14]], ...[-0.17, 0.17].map((x) => [ball(0.13, 10, 8), 0x8fdc86, [x, 0.52, 0.12]]), ...eyes(0.54, 0.24, 0.17, 0.06), ...[-0.3, 0.3].map((x) => [ball(0.14, 10, 8), 0x74c96f, [x, 0.12, -0.12], [0.8, 0.6, 1.4]])],
  duck: () => [[ball(0.36, 10, 8), 0xfff2a8, [0, 0.3, -0.05], [0.9, 0.85, 1.25]], [ball(0.23, 10, 8), 0xfff2a8, [0, 0.68, 0.28]], [ball(0.12, 10, 8), 0xffa45c, [0, 0.62, 0.52], [1, 0.45, 1.2]], ...eyes(0.74, 0.47, 0.1, 0.045), [cone(0.16, 0.34, 8), 0xffe985, [0, 0.45, -0.52], [1, 1, 1], [-1.1, 0, 0]], ...[-0.3, 0.3].map((x) => [ball(0.2, 10, 8), 0xffe985, [x, 0.34, -0.08], [0.35, 0.7, 1.15]])],
  penguin: () => [[ball(0.4, 10, 8), 0x55618c, [0, 0.6, 0], [1, 1.4, 0.95]], [ball(0.33, 10, 8), 0xffffff, [0, 0.52, 0.13], [0.95, 1.3, 0.85]], [ball(0.28, 10, 8), 0x55618c, [0, 1.2, 0.03]], [cone(0.09, 0.24, 8), 0xffb15c, [0, 1.16, 0.36], [1, 1, 1], [Math.PI / 2, 0, 0]], ...eyes(1.26, 0.28, 0.11, 0.05), ...[-0.42, 0.42].map((x) => [ball(0.2, 10, 8), 0x55618c, [x, 0.65, 0], [0.3, 1.2, 0.6], [0, 0, x]]), ...[-0.16, 0.16].map((x) => [ball(0.13, 10, 8), 0xffb15c, [x, 0.06, 0.18], [1, 0.45, 1.4]])],
  crab: () => [[ball(0.34, 10, 8), 0xff8d7a, [0, 0.28, 0], [1.35, 0.6, 0.95]], ...[-0.55, 0.55].map((x) => [ball(0.17, 10, 8), 0xff7866, [x, 0.34, 0.28], [1, 0.8, 1.2]]), ...[-0.13, 0.13].map((x) => [rod(0.025, 0.025, 0.2, 5), 0xff8d7a, [x, 0.52, 0.18]]), ...eyes(0.65, 0.19, 0.13, 0.07), ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => [rod(0.04, 0.03, 0.4, 5), 0xff7866, [s * 0.48, 0.14, -0.2 + i * 0.17], [1, 1, 1], [0, 0, s * 0.9]]))],
  turtle: () => [[ball(0.55, 10, 8), 0x78c6a8, [0, 0.36, 0], [1, 0.6, 1.2]], [ball(0.35, 10, 8), 0x9fdcbb, [0, 0.55, -0.02], [1, 0.55, 1.1]], [ball(0.22, 10, 8), 0xc4e8a8, [0, 0.36, 0.78]], ...eyes(0.45, 0.95, 0.1, 0.045), ...[[-0.55, 0.38], [0.55, 0.38], [-0.45, -0.45], [0.45, -0.45]].map(([x, z]) => [ball(0.22, 10, 8), 0xc4e8a8, [x, 0.14, z], [1.3, 0.35, 0.8], [0, x * z > 0 ? -0.5 : 0.5, 0]])],
};

const LOOKS = {
  marmot: { fur: 0xd9a066, belly: 0xffe6c4, dark: 0x9c6b45, ear: [0.13, 0.13, 0.08], tail: [0.2, 0.2, 0.42], scarf: 0xff7aa2 },
  chinchila: { fur: 0xb9c2d8, belly: 0xf4f3fa, dark: 0x808aa8, ear: [0.25, 0.28, 0.07], tail: [0.3, 0.34, 0.55], scarf: 0x6fd3b0 },
};

// The two players stand upright, with limbs that swing on their own.
export function character(who) {
  const look = LOOKS[who] || LOOKS.marmot;
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.add(solid([
    [ball(0.55), look.fur, [0, 0.95, 0], [1, 1.12, 0.92]], [ball(0.42), look.belly, [0, 0.88, 0.2], [0.95, 1.1, 0.8]],
    [ball(0.46), look.fur, [0, 1.85, 0.05]], [ball(0.24), look.belly, [0, 1.7, 0.36], [1.25, 0.85, 0.9]],
    [ball(0.07, 8, 6), 0x6a4a55, [0, 1.8, 0.6]], ...eyes(1.98, 0.43, 0.18, 0.08),
    ...ears(look.fur, 2.28, 0, 0.32, look.ear), ...ears(0xffc4cd, 2.28, 0.05, 0.32, look.ear.map((v) => v * 0.6)),
    ...[-0.3, 0.3].map((x) => [ball(0.09, 8, 6), 0xffb3c0, [x, 1.76, 0.4], [1, 0.7, 0.4]]),
    [rod(0.36, 0.42, 0.2, 16), look.scarf, [0, 1.45, 0.02]], [ball(0.14), look.scarf, [0.24, 1.28, 0.36], [0.8, 1.6, 0.5]],
    [ball(1), look.dark, [0, 0.8, -0.72], look.tail, [-0.7, 0, 0]],
  ]));
  const limb = (x, y, z, length, radius) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    pivot.add(solid([[rod(radius, radius * 0.85, length), look.fur, [0, -length / 2, 0]], [ball(radius * 1.15), look.dark, [0, -length, 0.04], [1, 0.8, 1.25]]]));
    body.add(pivot);
    return pivot;
  };
  group.add(body);
  group.userData = { body, legs: [limb(-0.25, 0.55, 0, 0.45, 0.14), limb(0.25, 0.55, 0, 0.45, 0.14)], arms: [limb(-0.52, 1.3, 0.05, 0.52, 0.11), limb(0.52, 1.3, 0.05, 0.52, 0.11)] };
  return group;
}

export function bird(color) {
  const group = new THREE.Group();
  group.add(solid([[ball(0.3), color, [0, 0, 0], [0.8, 0.75, 1.3]], [ball(0.17), color, [0, 0.12, 0.38]], [cone(0.06, 0.18, 6), 0xffb15c, [0, 0.1, 0.58], [1, 1, 1], [Math.PI / 2, 0, 0]], [ball(0.16), color, [0, 0.02, -0.45], [0.7, 0.2, 1.2]]]));
  const wings = [-1, 1].map((side) => {
    const wing = solid([[ball(0.4), color, [side * 0.42, 0, 0], [1.2, 0.1, 0.55]]]);
    group.add(wing);
    return wing;
  });
  group.userData = { wings };
  return group;
}
