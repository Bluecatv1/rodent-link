// The island itself: ground, water, plants, landmarks and sky.
import * as THREE from '../../vendor/three.module.js';
import { BIOMES, PONDS, CAMP, STONES, LANDMARKS, HALF, height, blend, pondAt, pondLevel, noise, scatter, random } from './land.js';
import { speckle, caustics } from './effects.js';
import { merge, solid, paint, shapes, TREE_SHAPES, PLANT_SHAPES, ITEM_SHAPES } from './models.js';

const { ball, rod, cone } = shapes;
const SAND = new THREE.Color(0xffe9bd);
const SEABED = new THREE.Color(0x8fd6cf);
const PLANT_TINTS = {
  meadow: [0x97da85, 0xfff2b0, 0xffb8d2], blossom: [0xe9a9c0, 0xffffff, 0xffc4dc], pine: [0x79bda8, 0xc7e8ff, 0x6aa893],
  autumn: [0xe8b978, 0xff9a76, 0xd99a62], lavender: [0xb4a2e6, 0xa98cf0, 0x9d8fd4], willow: [0xa3d488, 0xffffff, 0x8ec47a],
  snow: [0xdcebf5, 0xbfe0ff, 0xcfe0ea], beach: [0xd8cfd6, 0xd8cfd6, 0xd8cfd6],
};

function ground(scene) {
  const geometry = new THREE.PlaneGeometry(HALF * 2.3, HALF * 2.3, 200, 200);
  geometry.rotateX(-Math.PI / 2);
  const points = geometry.attributes.position;
  const colors = new Float32Array(points.count * 3);
  const color = new THREE.Color();
  const biome = new THREE.Color();
  for (let i = 0; i < points.count; i += 1) {
    const x = points.getX(i);
    const z = points.getZ(i);
    const h = height(x, z);
    points.setY(i, h);
    color.setRGB(0, 0, 0);
    for (const [key, weight] of blend(x, z)) color.add(biome.set(BIOMES[key].ground).multiplyScalar(weight));
    if (h < 1.5 && !pondAt(x, z, 8)) color.lerp(SAND, Math.min(1, (1.5 - h) * 1.6));
    if (h < -0.4) color.lerp(SEABED, Math.min(1, (-0.4 - h) / 2));
    color.multiplyScalar(0.95 + noise(x / 4, z / 4) * 0.1).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const grain = speckle(12, { dabs: 2600, long: 6, depth: 42 });
  grain.repeat.set(70, 70);
  const land = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, map: grain }));
  land.receiveShadow = true;
  scene.add(land);
}

function water(scene) {
  const waves = caustics();
  waves.repeat.set(70, 70);
  const ripples = caustics();
  ripples.repeat.set(2, 2);
  const material = (color, opacity, map) => new THREE.MeshLambertMaterial({ color, map, transparent: true, opacity });
  const geometry = new THREE.PlaneGeometry(1400, 1400, 90, 90);
  geometry.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(geometry, material(0x7fd6ea, 0.8, waves));
  scene.add(sea);
  for (const pond of PONDS) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(pond.r * 1.05, 40), material(0x94e4ee, 0.82, ripples));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(pond.x, pondLevel(pond), pond.z);
    scene.add(disc);
    const next = random(Math.round(pond.x * 31 + pond.z));
    for (let i = 0; i < 7; i += 1) {
      const a = next() * 6.3;
      const r = next() * pond.r * 0.65;
      const pad = solid([[rod(0.7, 0.7, 0.06, 12), 0x8fd694], ...(i % 2 ? [[ball(0.24), 0xffb7d0, [0, 0.16, 0], [1, 0.7, 1]]] : [])]);
      pad.position.set(pond.x + Math.cos(a) * r, pondLevel(pond) + 0.05, pond.z + Math.sin(a) * r);
      scene.add(pad);
    }
  }
  const points = geometry.attributes.position;
  return (time) => {
    waves.offset.set(time * 0.012, time * 0.008);
    ripples.offset.set(time * 0.02, Math.sin(time * 0.4) * 0.05);
    for (let i = 0; i < points.count; i += 1) points.setY(i, Math.sin(points.getX(i) * 0.11 + time) * 0.12 + Math.cos(points.getZ(i) * 0.14 + time * 0.8) * 0.12);
    points.needsUpdate = true;
  };
}

// Many copies of one shape, drawn in a single call.
function copies(scene, pieces, list, place) {
  const mesh = new THREE.InstancedMesh(merge(pieces), paint, list.length);
  mesh.receiveShadow = false;
  const dummy = new THREE.Object3D();
  list.forEach((item, i) => {
    dummy.position.set(item.x, height(item.x, item.z) - 0.05, item.z);
    dummy.rotation.set(0, item.turn || 0, 0);
    dummy.scale.setScalar(item.size || 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    place?.(mesh, item, i, dummy.matrix.clone());
  });
  scene.add(mesh);
  return mesh;
}

function flora(scene, world) {
  for (const [type, pieces] of Object.entries(TREE_SHAPES)) {
    for (const group of bySquare(world.trees.filter((t) => t.type === type))) copies(scene, pieces(), group).castShadow = true;
  }
  const near = [];
  const tint = new THREE.Color();
  Object.entries(PLANT_SHAPES).forEach(([type, pieces], kind) => {
    for (const group of bySquare(world.plants.filter((p) => p.type === type))) {
      const mesh = copies(scene, pieces(), group, (made, plant, i) => {
        if (type !== 'rock') made.setColorAt(i, tint.set(PLANT_TINTS[plant.biome][kind % 3]));
      });
      near.push({ mesh, x: group[0].x, z: group[0].z });
    }
  });
  // Far-off grass is too small to see.
  return (x, z) => near.forEach((square) => { square.mesh.visible = Math.hypot(square.x - x, square.z - z) < 130; });
}

// Small things are split into squares of the map, so only the ones in view are drawn.
const SQUARE = 68;
function bySquare(list) {
  const squares = new Map();
  for (const item of list) {
    const key = `${Math.floor(item.x / SQUARE)},${Math.floor(item.z / SQUARE)}`;
    squares.set(key, [...(squares.get(key) || []), item]);
  }
  return [...squares.values()];
}

// Things to pick up can be hidden one by one while they grow back.
function pickups(scene, world) {
  const where = new Map();
  const gone = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const [type, pieces] of Object.entries(ITEM_SHAPES)) {
    for (const group of bySquare(world.items.filter((i) => i.type === type))) {
      copies(scene, pieces(), group, (mesh, item, i, matrix) => where.set(item.id, { mesh, i, matrix }));
    }
  }
  return (id, visible) => {
    const spot = where.get(id);
    if (!spot) return;
    spot.mesh.setMatrixAt(spot.i, visible ? spot.matrix : gone);
    spot.mesh.instanceMatrix.needsUpdate = true;
  };
}

function put(scene, object, x, z, lift = 0) {
  object.position.set(x, height(x, z) + lift, z);
  scene.add(object);
  return object;
}

function landmarks(scene) {
  const at = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
  put(scene, solid([[cone(2.6, 2.8, 4), 0xff9ab5, [0, 1.4, 0], [1, 1, 1], [0, Math.PI / 4, 0]], [cone(0.9, 1.6, 3), 0x7d5a78, [0, 0.8, 1.72], [1, 1, 0.3]]]), CAMP.x - 5, CAMP.z + 2);
  for (const [dx, dz] of [[3.6, 1.2], [3.6, -2]]) put(scene, solid([[rod(0.35, 0.35, 2.2), 0xb98a6a, [0, 0.35, 0], [1, 1, 1], [Math.PI / 2, 0, 0]]]), CAMP.x + dx, CAMP.z + dz);
  put(scene, solid([[rod(1.1, 1.7, 8), 0xa98478, [0, 4, 0]], ...[[0, 11, 0, 4.6], [3.4, 9.4, 1, 3], [-3.2, 9.8, -1, 3.2], [0.4, 13.8, 0.6, 2.8], [0, 9.6, 3, 2.7]].map(([x, y, z, r], i) => [ball(r, 18, 12), i % 2 ? 0xffd3e2 : 0xffb7d0, [x, y, z]])]), at.greattree.x, at.greattree.z);
  put(scene, solid([...[0, 1, 2, 3, 4].map((i) => [rod(1.5 - i * 0.14, 1.64 - i * 0.14, 2, 20), i % 2 ? 0xff8f9c : 0xfffaf5, [0, 1 + i * 2, 0]]), [rod(1.1, 1.1, 0.3, 20), 0x6a7da8, [0, 10.1, 0]], [rod(0.7, 0.7, 1.3, 12), 0xfff0a0, [0, 10.9, 0]], [cone(1.1, 1.3, 16), 0x6a7da8, [0, 12.2, 0]]]), at.lighthouse.x, at.lighthouse.z);
  put(scene, solid(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [ball(1.3, 10, 8), i % 2 ? 0xe6cbd8 : 0xd9bfd0, [Math.cos(a) * 5, Math.sin(a) * 6, 0]]; })), at.arch.x, at.arch.z);
  for (let i = 0; i < 11; i += 1) {
    const a = (i / 11) * Math.PI * 2;
    const shroom = solid(ITEM_SHAPES.toadstool());
    shroom.scale.setScalar(2.2);
    put(scene, shroom, at.ring.x + Math.cos(a) * 5, at.ring.z + Math.sin(a) * 5);
  }
  put(scene, solid([[rod(0.12, 0.12, 4), 0xfffaf5, [0, 2, 0]], [ball(0.8), 0xff7aa2, [0.7, 3.6, 0], [1.2, 0.6, 0.1]]]), at.summit.x + 3, at.summit.z);
}

// Extra sights: balloons, giant mushrooms, snow crystals and little islands far out.
function wonders(scene) {
  const next = random(44);
  const balloons = [[0xff9fb8, 0xfff08a, -60, 46, -20], [0x9fd4ff, 0xffffff, 70, 56, 60]].map(([main, stripe, x, y, z]) => {
    const balloon = solid([[ball(5, 16, 12), main, [0, 0, 0], [1, 1.15, 1]], [ball(5.05, 16, 12), stripe, [0, 0, 0], [0.35, 1.16, 1.01]], [ball(5.05, 16, 12), stripe, [0, 0, 0], [1.01, 1.16, 0.35]], [rod(1, 0.8, 1.3), 0xb98a6a, [0, -8, 0]], ...[-0.8, 0.8].map((dx) => [rod(0.05, 0.05, 3, 4), 0x8a6a68, [dx, -6, 0]])]);
    balloon.position.set(x, y, z);
    scene.add(balloon);
    return { balloon, x, y, z };
  });
  for (let i = 0; i < 16; i += 1) {
    const size = 0.8 + next() * 1.8;
    const shroom = solid([[rod(0.3, 0.45, 2, 8), 0xfff1dd, [0, 1, 0]], [ball(1.4, 12, 8), [0xffb7d0, 0xc9b6ff, 0xffd59a][i % 3], [0, 2.2, 0], [1, 0.6, 1]], [ball(0.2, 6, 4), 0xffffff, [0.6, 2.9, 0.4]], [ball(0.17, 6, 4), 0xffffff, [-0.5, 2.95, -0.3]]]);
    shroom.scale.setScalar(size);
    put(scene, shroom, -55 + (next() - 0.5) * 60, 68 + (next() - 0.5) * 50);
  }
  for (let i = 0; i < 22; i += 1) {
    const crystal = solid([[cone(0.5, 2.4, 6), 0xc4ecff, [0, 1.2, 0]], [cone(0.35, 1.6, 6), 0xd9d4ff, [0.55, 0.7, 0.2], [1, 1, 1], [0, 0, -0.4]], [cone(0.3, 1.3, 6), 0xa9dcff, [-0.5, 0.6, -0.1], [1, 1, 1], [0, 0, 0.45]]]);
    crystal.scale.setScalar(0.6 + next());
    put(scene, crystal, 48 + (next() - 0.5) * 36, -74 + (next() - 0.5) * 36);
  }
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2 + next() * 0.4;
    const reach = 215 + next() * 90;
    const isle = solid([[ball(16, 14, 8), 0xffe6c0, [0, -3, 0], [1, 0.35, 1]], [ball(11, 12, 8), 0xaee0a0, [0, 0, 0], [1, 0.75, 1]], [ball(4, 9, 7), 0xffc4dc, [4, 9, 0]], [ball(3.4, 9, 7), 0x8fd6b8, [-5, 8, 3]]]);
    isle.position.set(Math.cos(a) * reach, 0, Math.sin(a) * reach);
    scene.add(isle);
  }
  return (time) => balloons.forEach(({ balloon, x, y, z }, i) => {
    balloon.position.set(x + Math.sin(time * 0.05 + i * 2) * 25, y + Math.sin(time * 0.4 + i) * 1.5, z + Math.cos(time * 0.05 + i * 2) * 25);
  });
}

function wishStones(scene) {
  const stones = STONES.map((stone) => {
    const material = new THREE.MeshLambertMaterial({ color: 0xb8b4d6, emissive: 0x000000 });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1), material);
    gem.scale.set(1, 1.7, 1);
    put(scene, gem, stone.x, stone.z, 3);
    put(scene, solid([[rod(1.8, 2.1, 0.5, 20), 0xded7ea, [0, 0.2, 0]], [rod(1.2, 1.4, 0.4, 20), 0xf0ebf7, [0, 0.55, 0]]]), stone.x, stone.z);
    return gem;
  });
  return { gems: stones, light: (ids) => ids.forEach((id) => { stones[id]?.material.color.set(0xfff0a0); stones[id]?.material.emissive.set(0xc9972f); }) };
}

function campfire(scene) {
  const group = new THREE.Group();
  group.add(solid([...[0, 1, 2].map((i) => [rod(0.14, 0.14, 1.6, 6), 0x9a7058, [0, 0.2, 0], [1, 1, 1], [Math.PI / 2, i * 2.1, 0]]), ...Array.from({ length: 8 }, (_, i) => [ball(0.25, 7, 5), 0xcfc4cf, [Math.cos(i * 0.79), 0.1, Math.sin(i * 0.79)]])]));
  const flames = [[0xffa45c, 0.45, 1.3], [0xffe07a, 0.25, 0.9]].map(([color, r, h]) => {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), new THREE.MeshBasicMaterial({ color }));
    flame.position.y = 0.3 + h / 2;
    group.add(flame);
    return flame;
  });
  group.visible = false;
  scene.add(group);
  return {
    place(fire) {
      group.visible = Boolean(fire);
      if (fire) group.position.set(fire.x, height(fire.x, fire.z), fire.z);
    },
    flicker(time) { flames.forEach((f, i) => f.scale.set(1, 1 + Math.sin(time * 9 + i * 2) * 0.16, 1)); },
  };
}

function sky(scene) {
  const top = new THREE.Color(0x9fd4ff);
  const horizon = new THREE.Color(0xffe4ee);
  const dome = new THREE.SphereGeometry(600, 24, 16);
  const colors = [];
  const mix = new THREE.Color();
  for (let i = 0; i < dome.attributes.position.count; i += 1) {
    mix.lerpColors(horizon, top, Math.min(1, Math.max(0, dome.attributes.position.getY(i) / 260))).toArray(colors, i * 3);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
  scene.fog = new THREE.Fog(0xf4e6f2, 90, 330);
  const sun = new THREE.Mesh(ball(18, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff3b8, fog: false }));
  sun.position.set(220, 260, -380);
  scene.add(sun, new THREE.HemisphereLight(0xeaf4ff, 0xc3a8dc, 1.9));
  const halo = new THREE.Mesh(ball(34, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.28, fog: false, depthWrite: false }));
  halo.position.copy(sun.position);
  const light = new THREE.DirectionalLight(0xffe2b8, 1.9);
  light.position.copy(sun.position);
  light.shadow.mapSize.set(1536, 1536);
  Object.assign(light.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 160 });
  light.shadow.bias = -0.0008;
  light.shadow.normalBias = 0.6;
  scene.add(halo, light, light.target);
  const next = random(5);
  const puff = merge([[ball(6), 0xffffff], [ball(4.5), 0xffffff, [6, -1, 1]], [ball(4), 0xffffff, [-6, -1.5, 0]], [ball(3.5), 0xfff4fa, [2, 3, 0]]]);
  const clouds = Array.from({ length: 22 }, () => {
    const cloud = new THREE.Mesh(puff, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    cloud.position.set((next() - 0.5) * 600, 70 + next() * 45, (next() - 0.5) * 600);
    cloud.scale.set(1 + next(), 0.6, 1);
    scene.add(cloud);
    return cloud;
  });
  const rainbow = new THREE.Group();
  [0xff9aa8, 0xffc48a, 0xfff09a, 0xaee6a0, 0x9fd4ff, 0xc3b1f5].forEach((color, i) => {
    rainbow.add(new THREE.Mesh(new THREE.TorusGeometry(120 - i * 3.4, 1.7, 8, 80, Math.PI), new THREE.MeshBasicMaterial({ color, fog: false, transparent: true, opacity: 0.75 })));
  });
  rainbow.position.set(0, -8, -150);
  rainbow.visible = false;
  scene.add(rainbow);
  // The shadows are drawn only around the player.
  const follow = (x, z) => {
    light.position.set(x + 30, 46, z - 40);
    light.target.position.set(x, 0, z);
  };
  return { light, follow, rainbow, drift: (dt) => clouds.forEach((c) => { c.position.x += dt * 1.4; if (c.position.x > 320) c.position.x = -320; }) };
}

export function build(scene) {
  const world = scatter();
  const air = sky(scene);
  ground(scene);
  const ripple = water(scene);
  const trim = flora(scene, world);
  landmarks(scene);
  const float = wonders(scene);
  const show = pickups(scene, world);
  const stones = wishStones(scene);
  const fire = campfire(scene);
  return {
    world,
    show,
    fire,
    trim,
    sun: air.light,
    follow: air.follow,
    light(ids) {
      stones.light(ids);
      air.rainbow.visible = ids.length >= STONES.length;
    },
    animate(time, dt) {
      ripple(time);
      float(time);
      air.drift(dt);
      fire.flicker(time);
      stones.gems.forEach((gem, i) => { gem.rotation.y += dt; gem.position.y = height(STONES[i].x, STONES[i].z) + 3 + Math.sin(time * 1.5 + i) * 0.3; });
    },
  };
}
