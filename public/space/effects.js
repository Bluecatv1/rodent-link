// Atmosphere: painted textures, drifting particles, coloured haze and a soft glow. All made here, nothing downloaded.
import * as THREE from '../../vendor/three.module.js';
import { random, floor, biomeAt } from './land.js';

function paintTexture(size, background, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d');
  if (background) {
    pen.fillStyle = background;
    pen.fillRect(0, 0, size, size);
  }
  draw(pen, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Pale speckles and strokes, multiplied over the colours underneath.
export function speckle(seed, { dabs = 1600, long = 3, depth = 46 } = {}) {
  const next = random(seed);
  return paintTexture(256, '#f6f6f6', (pen, size) => {
    for (let i = 0; i < dabs; i += 1) {
      const shade = 255 - Math.floor(next() * depth);
      pen.fillStyle = `rgb(${shade} ${shade} ${next() < 0.5 ? shade : 255})`;
      pen.beginPath();
      pen.ellipse(next() * size, next() * size, 1 + next() * 2, 1 + next() * long, next() * 6.3, 0, 7);
      pen.fill();
    }
  });
}

// Soft light lines for the water.
export function caustics() {
  const next = random(91);
  return paintTexture(256, '#d8f3f8', (pen, size) => {
    pen.strokeStyle = '#ffffff';
    pen.lineWidth = 3;
    for (let i = 0; i < 90; i += 1) {
      pen.beginPath();
      pen.arc(next() * size, next() * size, 8 + next() * 22, next() * 6.3, next() * 6.3);
      pen.stroke();
    }
  });
}

const softDot = () => paintTexture(64, null, (pen) => {
  for (let r = 32; r > 0; r -= 2) {
    pen.fillStyle = 'rgba(255,255,255,0.14)';
    pen.beginPath();
    pen.arc(32, 32, r, 0, 7);
    pen.fill();
  }
});
const flake = () => paintTexture(64, null, (pen) => {
  pen.fillStyle = '#ffffff';
  pen.beginPath();
  pen.ellipse(32, 32, 30, 17, 0.6, 0, 7);
  pen.fill();
});

// A box of particles that travels with the player and takes on the look of the place.
const AIR = {
  meadow: { color: 0xfff3a0, size: 0.24, fall: -0.15, sway: 0.7, soft: true },
  blossom: { color: 0xff9fc2, size: 0.34, fall: 1.1, sway: 1.4 },
  pine: { color: 0xcdf5e6, size: 0.2, fall: 0.1, sway: 0.5, soft: true },
  autumn: { color: 0xff9a45, size: 0.36, fall: 1.3, sway: 1.8 },
  lavender: { color: 0xc9a6ff, size: 0.26, fall: -0.2, sway: 0.8, soft: true },
  willow: { color: 0xe4ff62, size: 0.34, fall: 0, sway: 1.6, soft: true, blink: true },
  snow: { color: 0xffffff, size: 0.28, fall: 1.5, sway: 0.6, soft: true },
  beach: { color: 0xffffff, size: 0.18, fall: -0.05, sway: 0.9, soft: true },
  sea: { color: 0xffffff, size: 0.18, fall: -0.05, sway: 0.9, soft: true },
};
const HAZE = {
  meadow: 0xf4eef0, blossom: 0xffdbe8, pine: 0xd2ecef, autumn: 0xffe0c2, lavender: 0xe6d9fa,
  willow: 0xdef0d4, snow: 0xe6f0ff, beach: 0xfff0dc, sea: 0xdbf0fb,
};

function dots(count, map, size, color = 0xffffff) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  const material = new THREE.PointsMaterial({ map, size, color, transparent: true, depthWrite: false, alphaTest: 0.02 });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

const wrap = (value, span) => ((value % span) + span) % span - span / 2;

export function atmosphere(scene) {
  const count = 320;
  const looks = { soft: softDot(), flake: flake() };
  const next = random(17);
  const seeds = Array.from({ length: count }, () => [next(), next(), next(), next() * 6.3]);
  const motes = dots(count, looks.soft, 0.25);
  const sparks = dots(40, looks.soft, 0.3, 0xffb347);
  const dust = dots(60, looks.soft, 0.5, 0xfff4dc);
  let puffs = [];
  scene.add(motes, sparks, dust);
  const haze = new THREE.Color(HAZE.meadow);
  const tone = new THREE.Color();

  return {
    // Called where feet hit the ground.
    kick(x, y, z) {
      puffs = [...puffs.slice(-59), { x: x + (Math.random() - 0.5) * 0.6, y: y + 0.15, z: z + (Math.random() - 0.5) * 0.6, life: 0.7 }];
    },
    update(time, dt, at, fire) {
      const place = biomeAt(at.x, at.z);
      const air = AIR[place];
      const position = motes.geometry.attributes.position;
      motes.material.color.lerp(tone.set(air.color), 0.05);
      motes.material.size = air.size * (air.blink ? 0.7 + Math.abs(Math.sin(time * 2)) * 0.6 : 1);
      motes.material.map = air.soft ? looks.soft : looks.flake;
      seeds.forEach(([a, b, c, phase], i) => {
        const x = at.x + wrap(a * 50 + Math.sin(time * 0.4 + phase) * air.sway - at.x, 50);
        const z = at.z + wrap(b * 50 + Math.cos(time * 0.3 + phase) * air.sway - at.z, 50);
        const y = floor(x, z) + wrap(c * 12 - time * air.fall + Math.sin(time + phase) * 0.3, 12) + 6.2;
        position.setXYZ(i, x, y, z);
      });
      position.needsUpdate = true;

      sparks.visible = Boolean(fire);
      if (fire) {
        const spot = sparks.geometry.attributes.position;
        for (let i = 0; i < 40; i += 1) {
          const t = (time * 0.6 + i / 40) % 1;
          spot.setXYZ(i, fire.x + Math.sin(i * 7 + time) * t * 0.8, floor(fire.x, fire.z) + 0.6 + t * 4, fire.z + Math.cos(i * 5 + time) * t * 0.8);
        }
        spot.needsUpdate = true;
      }

      puffs = puffs.map((p) => ({ ...p, y: p.y + dt * 0.8, life: p.life - dt })).filter((p) => p.life > 0);
      const spots = dust.geometry.attributes.position;
      for (let i = 0; i < 60; i += 1) spots.setXYZ(i, puffs[i]?.x ?? 0, puffs[i]?.y ?? -99, puffs[i]?.z ?? 0);
      spots.needsUpdate = true;

      haze.lerp(tone.set(HAZE[place]), Math.min(1, dt * 0.8));
      scene.fog.color.copy(haze);
    },
  };
}

// A dreamy glow: the picture is drawn once, blurred small, and laid softly back over itself.
export function diffusion(renderer) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const stage = new THREE.Scene().add(quad);
  const options = { type: THREE.HalfFloatType };
  const full = new THREE.WebGLRenderTarget(1, 1, { ...options, samples: 4 });
  const small = [new THREE.WebGLRenderTarget(1, 1, options), new THREE.WebGLRenderTarget(1, 1, options)];
  const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const blur = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, shift: { value: new THREE.Vector2() } },
    vertexShader,
    fragmentShader: `uniform sampler2D map; uniform vec2 shift; varying vec2 vUv;
      void main() {
        vec3 sum = texture2D(map, vUv).rgb * 0.227;
        sum += (texture2D(map, vUv + shift * 1.38).rgb + texture2D(map, vUv - shift * 1.38).rgb) * 0.316;
        sum += (texture2D(map, vUv + shift * 3.23).rgb + texture2D(map, vUv - shift * 3.23).rgb) * 0.070;
        gl_FragColor = vec4(sum, 1.0);
      }`,
  });
  const mixdown = new THREE.ShaderMaterial({
    uniforms: { sharp: { value: full.texture }, soft: { value: small[0].texture } },
    vertexShader,
    fragmentShader: `uniform sampler2D sharp; uniform sampler2D soft; varying vec2 vUv;
      void main() {
        vec3 base = texture2D(sharp, vUv).rgb;
        vec3 glow = texture2D(soft, vUv).rgb;
        vec3 color = mix(base, glow, 0.16) + max(glow - 0.5, 0.0) * 0.28;
        float grey = dot(color, vec3(0.299, 0.587, 0.114));
        color = mix(vec3(grey), color, 1.14);
        float edge = smoothstep(1.25, 0.35, length(vUv - 0.5) * 1.6);
        gl_FragColor = vec4(color * mix(0.9, 1.0, edge), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const pass = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(stage, camera);
  };
  const size = new THREE.Vector2();
  return {
    render(scene, view) {
      renderer.getDrawingBufferSize(size);
      if (full.width !== size.x || full.height !== size.y) {
        full.setSize(size.x, size.y);
        small.forEach((target) => target.setSize(Math.max(1, size.x >> 2), Math.max(1, size.y >> 2)));
      }
      renderer.setRenderTarget(full);
      renderer.render(scene, view);
      blur.uniforms.map.value = full.texture;
      blur.uniforms.shift.value.set(4 / size.x, 0);
      pass(blur, small[1]);
      blur.uniforms.map.value = small[1].texture;
      blur.uniforms.shift.value.set(0, 4 / size.y);
      pass(blur, small[0]);
      pass(mixdown, null);
    },
  };
}
