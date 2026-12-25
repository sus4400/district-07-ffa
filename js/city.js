// High-FPS Instanced Urban Arena: ~25 draw calls total (merged aspect-UV facades + InstancedMesh props),
// playable cover crates/barriers, pneumatic rooftop jump pads, walkable skybridges, and dynamic Storm/Zero-G weather.
import * as THREE from 'three';
import { generateCity, makeRng, EXTENT, GRID, BLOCK, STREET, PITCH } from '../shared/citylayout.js';

const SIGN_FONT = '"Inter", "Segoe UI", system-ui, sans-serif';

const BUILDING_PALETTES = [
  { wall: '#d9d1c3', trim: '#b8ae9c', glass: '#506980', lit: '#f8e0b0', roof: '#968f84', awning: '#36586e', style: 'concrete' },
  { wall: '#c7b5a1', trim: '#a3917d', glass: '#4c6175', lit: '#f5d9a6', roof: '#8a8176', awning: '#8c4b3c', style: 'concrete' },
  { wall: '#c47b60', trim: '#9e5d45', glass: '#465869', lit: '#f7deae', roof: '#826d63', awning: '#3c5c4b', style: 'brick' },
  { wall: '#e4ddd2', trim: '#c2bab0', glass: '#5b748c', lit: '#f8e5bf', roof: '#a09b93', awning: '#a67638', style: 'plaster' },
  { wall: '#7c8e9e', trim: '#5f7080', glass: '#3c556e', lit: '#f5dfb6', roof: '#6f7983', awning: '#3a4654', style: 'glass' },
  { wall: '#a5afa2', trim: '#859082', glass: '#4b636e', lit: '#f3dcb2', roof: '#7e877d', awning: '#874c45', style: 'concrete' },
];

// Merge simple transformed BoxGeometries with aspect-scaled UVs into 1 single BufferGeometry (ZERO cloned textures!)
function mergeScaledBoxes(items) {
  const count = items.length;
  if (!count) return null;
  const pos = new Float32Array(count * 24 * 3);
  const norm = new Float32Array(count * 24 * 3);
  const uv = new Float32Array(count * 24 * 2);
  const idx = new Uint32Array(count * 36);

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const uPos = unit.attributes.position.array;
  const uNorm = unit.attributes.normal.array;
  const uUv = unit.attributes.uv.array;
  const uIdx = unit.index.array;

  for (let i = 0; i < count; i++) {
    const b = items[i];
    const vOff = i * 24;
    const iOff = i * 36;
    const repW = Math.max(1, Math.round(b.w / 5.2));
    const repD = Math.max(1, Math.round(b.d / 5.2));
    const repH = Math.max(1, Math.round(b.h / 8.5));

    for (let v = 0; v < 24; v++) {
      const vi = (vOff + v) * 3;
      const ui = (vOff + v) * 2;
      pos[vi] = uPos[v * 3] * b.w + b.x;
      pos[vi + 1] = uPos[v * 3 + 1] * b.h + b.h / 2;
      pos[vi + 2] = uPos[v * 3 + 2] * b.d + b.z;
      norm[vi] = uNorm[v * 3];
      norm[vi + 1] = uNorm[v * 3 + 1];
      norm[vi + 2] = uNorm[v * 3 + 2];

      // BoxGeometry face order: 0(+X), 1(-X), 2(+Y roof), 3(-Y), 4(+Z), 5(-Z)
      const face = Math.floor(v / 4);
      let su = 1, sv = 1;
      if (face === 0 || face === 1) { su = repD; sv = repH; }
      else if (face === 4 || face === 5) { su = repW; sv = repH; }
      else { su = 0.05; sv = 0.05; } // clean roof corner
      uv[ui] = uUv[v * 2] * su;
      uv[ui + 1] = uUv[v * 2 + 1] * sv;
    }
    for (let k = 0; k < 36; k++) idx[iOff + k] = uIdx[k] + vOff;
  }
  unit.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

// Helper to build a single InstancedMesh from an array of { pos, scale, rot?, color? }
const _dummy = new THREE.Object3D();
const _col = new THREE.Color();
function makeInstanced(geo, mat, list, castShadow = false, receiveShadow = true) {
  if (!list.length) return null;
  const inst = new THREE.InstancedMesh(geo, mat, list.length);
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;
  let hasColor = false;
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    _dummy.position.set(it.pos[0], it.pos[1], it.pos[2]);
    _dummy.scale.set(it.scale[0], it.scale[1], it.scale[2]);
    if (it.rot) _dummy.rotation.set(it.rot[0], it.rot[1], it.rot[2]);
    else _dummy.rotation.set(0, 0, 0);
    _dummy.updateMatrix();
    inst.setMatrixAt(i, _dummy.matrix);
    if (it.color !== undefined) {
      hasColor = true;
      inst.setColorAt(i, _col.set(it.color));
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  if (hasColor && inst.instanceColor) inst.instanceColor.needsUpdate = true;
  return inst;
}

function makeDeflectorTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  // Brushed dark steel plate
  g.fillStyle = '#363f4c';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    g.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    g.fillRect(0, y, 256, 2);
  }
  // Top & bottom acid-lime/yellow hazard stripes
  const drawStrip = (sy) => {
    g.fillStyle = '#e9f542';
    g.fillRect(0, sy, 256, 28);
    g.fillStyle = '#12151c';
    for (let x = -32; x < 288; x += 36) {
      g.beginPath(); g.moveTo(x, sy + 28); g.lineTo(x + 18, sy + 28); g.lineTo(x + 34, sy); g.lineTo(x + 16, sy); g.closePath(); g.fill();
    }
  };
  drawStrip(0);
  drawStrip(228);
  // Crisp center ricochet chevron arrows (visual affordance: bank shots here!)
  g.strokeStyle = '#e9f542';
  g.lineWidth = 10;
  g.lineCap = 'square';
  for (const cx of [74, 128, 182]) {
    g.beginPath();
    g.moveTo(cx - 18, 92); g.lineTo(cx + 12, 128); g.lineTo(cx - 18, 164);
    g.stroke();
  }
  g.strokeStyle = '#12151c';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 248);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlazaFloorTexture() {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const g = c.getContext('2d');
  g.clearRect(0, 0, s, s);
  // Crisp dark concrete octagonal plaza pad
  g.save();
  g.translate(256, 256);
  const oct = (r) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
  };
  oct(246);
  g.fillStyle = '#313742';
  g.fill();
  g.strokeStyle = '#e9f542';
  g.lineWidth = 9;
  g.stroke();
  oct(216);
  g.strokeStyle = 'rgba(243, 237, 224, 0.25)';
  g.lineWidth = 4;
  g.stroke();
  // Crossed avenue stencil ticks & inner helipad ring
  g.beginPath(); g.arc(0, 0, 128, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(233, 245, 66, 0.65)'; g.lineWidth = 7; g.setLineDash([22, 14]); g.stroke(); g.setLineDash([]);
  g.font = '900 108px "Barlow Condensed", "Impact", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(243, 237, 224, 0.34)';
  g.fillText('D-07', 0, 6);
  // Subtle quadrant tint markers pointing to the 4 districts
  const qs = [[-138, -138, '#4f9cf9', 'METRO'], [138, -138, '#e87a4a', 'MARKET'], [-138, 138, '#d9b43b', 'FOUNDRY'], [138, 138, '#38c996', 'HEIGHTS']];
  g.font = '800 20px "JetBrains Mono", monospace';
  for (const [qx, qy, col, lbl] of qs) {
    g.fillStyle = col;
    g.fillText(lbl, qx, qy);
  }
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSignTexture(text, bgColor) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = bgColor;
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = 'rgba(18, 22, 28, 0.2)';
  g.fillRect(0, 48, 256, 16);
  g.strokeStyle = 'rgba(255, 250, 242, 0.72)';
  g.lineWidth = 3;
  g.strokeRect(5, 5, 246, 54);
  g.font = `700 28px ${SIGN_FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#faf6f0';
  g.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStreetTileTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');

  g.fillStyle = '#434850';
  g.fillRect(0, 0, size, size);

  const rng = makeRng(9012);
  for (let i = 0; i < 4200; i++) {
    const v = 54 + Math.floor(rng() * 30);
    g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    g.fillRect(rng() * size, rng() * size, 2, 2);
  }

  const roadHalfPx = (STREET / 2 / PITCH) * size;
  const blockStart = roadHalfPx;
  const blockSize = size - roadHalfPx * 2;

  g.fillStyle = 'rgba(24, 27, 32, 0.16)';
  g.fillRect(0, roadHalfPx * 0.3, size, roadHalfPx * 0.45);
  g.fillRect(0, size - roadHalfPx * 0.75, size, roadHalfPx * 0.45);
  g.fillRect(roadHalfPx * 0.3, 0, roadHalfPx * 0.45, size);
  g.fillRect(size - roadHalfPx * 0.75, 0, roadHalfPx * 0.45, size);

  g.fillStyle = 'rgba(232, 224, 206, 0.46)';
  const dashCount = 6;
  for (let i = 0; i < dashCount; i++) {
    const t0 = blockStart + 18 + (i / dashCount) * (blockSize - 36);
    const len = ((blockSize - 36) / dashCount) * 0.46;
    g.fillRect(t0, 0, len, 3); g.fillRect(t0, size - 3, len, 3);
    g.fillRect(0, t0, 3, len); g.fillRect(size - 3, t0, 3, len);
  }

  g.fillStyle = 'rgba(238, 234, 224, 0.56)';
  const stripeLen = 22, stripeW = 5;
  for (let o = 8; o < roadHalfPx - 10; o += 11) {
    g.fillRect(blockStart + 4, o, stripeLen, stripeW);
    g.fillRect(blockStart + blockSize - 4 - stripeLen, o, stripeLen, stripeW);
    g.fillRect(blockStart + 4, size - o - stripeW, stripeLen, stripeW);
    g.fillRect(blockStart + blockSize - 4 - stripeLen, size - o - stripeW, stripeLen, stripeW);
    g.fillRect(o, blockStart + 4, stripeW, stripeLen);
    g.fillRect(o, blockStart + blockSize - 4 - stripeLen, stripeW, stripeLen);
    g.fillRect(size - o - stripeW, blockStart + 4, stripeW, stripeLen);
    g.fillRect(size - o - stripeW, blockStart + blockSize - 4 - stripeLen, stripeW, stripeLen);
  }

  g.fillStyle = '#9c968d';
  g.fillRect(blockStart, blockStart, blockSize, blockSize);
  const tiles = 6, step = blockSize / tiles;
  for (let ix = 0; ix < tiles; ix++) {
    for (let iy = 0; iy < tiles; iy++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(255,252,245,0.04)' : 'rgba(30,32,36,0.04)';
      g.fillRect(blockStart + ix * step, blockStart + iy * step, step, step);
    }
  }
  g.strokeStyle = 'rgba(68, 64, 58, 0.24)';
  g.lineWidth = 1.2;
  for (let i = 1; i < tiles; i++) {
    const p = blockStart + i * step;
    g.beginPath(); g.moveTo(p, blockStart); g.lineTo(p, blockStart + blockSize); g.stroke();
    g.beginPath(); g.moveTo(blockStart, p); g.lineTo(blockStart + blockSize, p); g.stroke();
  }
  g.strokeStyle = '#c8c2b7'; g.lineWidth = 4;
  g.strokeRect(blockStart + 2, blockStart + 2, blockSize - 4, blockSize - 4);
  g.strokeStyle = 'rgba(22, 26, 32, 0.52)'; g.lineWidth = 3.5;
  g.strokeRect(blockStart - 1.5, blockStart - 1.5, blockSize + 3, blockSize + 3);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(GRID, GRID);
  tex.anisotropy = 4;
  return tex;
}

function makeFacadeTexture(pal, seed) {
  const rng = makeRng(seed);
  const w = 256, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');

  g.fillStyle = pal.wall;
  g.fillRect(0, 0, w, h);

  if (pal.style === 'brick') {
    g.fillStyle = 'rgba(65, 32, 20, 0.16)';
    for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1);
    for (let y = 0; y < h; y += 8) {
      const off = ((y / 8) % 2) * 10;
      for (let x = off; x < w; x += 20) g.fillRect(x, y, 1, 8);
    }
  } else {
    for (let i = 0; i < 650; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(28,32,38,0.055)';
      g.fillRect(rng() * w, rng() * h, 4 + rng() * 14, 2 + rng() * 6);
    }
  }

  const rows = 4, cols = pal.style === 'glass' ? 5 : 4;
  const rowH = h / rows, colW = w / cols;
  for (let r = 0; r < rows; r++) {
    const ry = r * rowH;
    g.fillStyle = pal.trim; g.fillRect(0, ry, w, 6);
    g.fillStyle = 'rgba(22, 26, 34, 0.22)'; g.fillRect(0, ry + 6, w, 3);
    for (let col = 0; col < cols; col++) {
      const padX = pal.style === 'glass' ? 5 : 10;
      const wx = col * colW + padX, wy = ry + 13;
      const ww = colW - padX * 2, wh = rowH - 22;
      g.fillStyle = 'rgba(20, 24, 30, 0.38)';
      g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      if (rng() < 0.22) {
        g.fillStyle = pal.lit;
        g.globalAlpha = 0.78 + rng() * 0.2;
        g.fillRect(wx, wy, ww, wh);
        g.globalAlpha = 1;
        if (rng() < 0.5) { g.fillStyle = 'rgba(130, 108, 82, 0.28)'; g.fillRect(wx, wy, ww, wh * 0.35); }
      } else {
        const grad = g.createLinearGradient(wx, wy, wx, wy + wh);
        grad.addColorStop(0, pal.glass); grad.addColorStop(1, '#263442');
        g.fillStyle = grad; g.fillRect(wx, wy, ww, wh);
      }
      g.fillStyle = 'rgba(255, 246, 232, 0.12)';
      g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + ww * 0.58, wy); g.lineTo(wx, wy + wh * 0.65); g.closePath(); g.fill();
      g.fillStyle = pal.trim; g.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      g.fillStyle = 'rgba(255, 250, 244, 0.38)'; g.fillRect(wx - 2, wy + wh + 1, ww + 4, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function makeSkyDome(sunDir) {
  const skyGeo = new THREE.SphereGeometry(340, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uStorm: { value: 0 },
      uFlash: { value: 0 },
      uZeroG: { value: 0 },
      uZenith: { value: new THREE.Color('#2d6db5') },
      uMid: { value: new THREE.Color('#7db5e8') },
      uHorizon: { value: new THREE.Color('#f4d8b8') },
      uGround: { value: new THREE.Color('#a6aeb5') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime, uStorm, uFlash, uZeroG;
      uniform vec3 uZenith, uMid, uHorizon, uGround;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.52;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 3; i++) { v += a * noise(p); p = rot * p * 2.04; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 sunD = normalize(uSunDir);
        float h = d.y;
        vec3 zen = mix(uZenith, vec3(0.11, 0.14, 0.21), uStorm);
        vec3 mid = mix(uMid, vec3(0.19, 0.23, 0.30), uStorm);
        vec3 hor = mix(uHorizon, vec3(0.26, 0.30, 0.36), uStorm);
        zen = mix(zen, vec3(0.18, 0.34, 0.62), uZeroG * 0.5);
        vec3 col = mix(hor, mid, smoothstep(-0.02, 0.24, max(h, 0.0)));
        col = mix(col, zen, smoothstep(0.18, 0.78, max(h, 0.0)));
        if (h < 0.0) col = mix(hor, uGround * (1.0 - uStorm * 0.65), smoothstep(0.0, -0.18, h));
        float sunAmt = max(dot(d, sunD), 0.0);
        float sunVis = 1.0 - uStorm * 0.88;
        col += vec3(1.0, 0.84, 0.62) * pow(sunAmt, 8.0) * 0.34 * sunVis;
        col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 64.0) * 0.45 * sunVis;
        col += vec3(1.0, 0.98, 0.92) * smoothstep(0.9982, 0.9994, sunAmt) * 1.15 * sunVis;
        if (h > 0.02) {
          float sp = mix(0.012, 0.042, uStorm);
          vec2 uv = d.xz / (h + 0.24) * 1.35 + vec2(uTime * sp, uTime * sp * 0.5);
          float c1 = fbm(uv);
          float thresh = mix(0.45, 0.25, uStorm);
          float cloud = smoothstep(thresh, thresh + 0.3, c1);
          cloud *= smoothstep(0.02, 0.22, h) * (1.0 - smoothstep(0.75, 0.98, h) * 0.35);
          vec3 dayLit = mix(vec3(0.95, 0.96, 0.98), vec3(1.0, 0.94, 0.84), pow(sunAmt, 2.0));
          vec3 stormLit = vec3(0.34, 0.38, 0.46) + vec3(0.55, 0.62, 0.75) * uFlash;
          vec3 cloudCol = mix(mix(vec3(0.72, 0.79, 0.88), vec3(0.14, 0.17, 0.23), uStorm),
                              mix(dayLit, stormLit, uStorm), smoothstep(0.42, 0.8, c1 + sunAmt * 0.2 * sunVis));
          col = mix(col, cloudCol, cloud * mix(0.84, 0.94, uStorm));
        }
        col += vec3(0.45, 0.52, 0.65) * uFlash * 0.45;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.frustumCulled = false;
  return { mesh, mat: skyMat };
}

export function buildCity(scene) {
  const city = generateCity();
  const group = new THREE.Group();
  scene.add(group);

  const sunDir = new THREE.Vector3(46, 56, 32).normalize();
  const sky = makeSkyDome(sunDir);
  group.add(sky.mesh);

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(EXTENT + 420, EXTENT + 420),
    new THREE.MeshStandardMaterial({ color: 0x5c6066, roughness: 0.92, metalness: 0.05 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  group.add(apron);

  const streetTex = makeStreetTileTexture();
  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(EXTENT, EXTENT),
    new THREE.MeshStandardMaterial({ map: streetTex, roughness: 0.88, metalness: 0.04 })
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // ---- Batch buildings into just 6 merged BufferGeometries (1 per palette, ZERO cloned textures!) ----
  const byPal = BUILDING_PALETTES.map(() => []);
  const trimInst = [];      // plinths, parapets, roof caps
  const awningInst = [];    // storefront fabric awnings
  const hvacInst = [];      // HVAC boxes & wall AC units
  const steelInst = [];     // streetlamp poles, trusses, masts, water-tower legs, bridge rails
  const lampInst = [];      // streetlamp glowing bulbs
  const concreteInst = [];  // planters, bollards, jersey barriers
  const crateInst = [];     // tactical street shipping crates
  const trunkInst = [];
  const crownInst = [];
  const tankInst = [];      // rooftop wooden water towers
  const bridgeInst = [];    // walkable elevated skybridges

  const detRng = makeRng(20261226);

  for (const b of city.buildings) {
    const pIdx = Math.min(BUILDING_PALETTES.length - 1, Math.floor(b.tint * BUILDING_PALETTES.length));
    const pal = BUILDING_PALETTES[pIdx];
    byPal[pIdx].push(b);

    // Base plinth + rooftop cap & parapet walls
    trimInst.push({ pos: [b.x, 1.15, b.z], scale: [b.w + 0.1, 2.3, b.d + 0.1], color: pal.trim });
    trimInst.push({ pos: [b.x, b.h + 0.02, b.z], scale: [b.w - 0.1, 0.06, b.d - 0.1], color: pal.roof });
    const rimH = 0.34, rimT = 0.28, ry = b.h + rimH / 2;
    trimInst.push({ pos: [b.x, ry, b.z - b.d / 2 + rimT / 2], scale: [b.w, rimH, rimT], color: pal.trim });
    trimInst.push({ pos: [b.x, ry, b.z + b.d / 2 - rimT / 2], scale: [b.w, rimH, rimT], color: pal.trim });
    trimInst.push({ pos: [b.x - b.w / 2 + rimT / 2, ry, b.z], scale: [rimT, rimH, b.d - rimT * 2], color: pal.trim });
    trimInst.push({ pos: [b.x + b.w / 2 - rimT / 2, ry, b.z], scale: [rimT, rimH, b.d - rimT * 2], color: pal.trim });

    // Storefront awning
    if (detRng() < 0.64) {
      const aFace = Math.floor(detRng() * 4);
      const awLen = (aFace < 2 ? b.d : b.w) * 0.56;
      if (aFace === 0) awningInst.push({ pos: [b.x - b.w / 2 - 0.36, 2.55, b.z], scale: [0.85, 0.2, awLen], rot: [0, 0, 0.28], color: pal.awning });
      else if (aFace === 1) awningInst.push({ pos: [b.x + b.w / 2 + 0.36, 2.55, b.z], scale: [0.85, 0.2, awLen], rot: [0, 0, -0.28], color: pal.awning });
      else if (aFace === 2) awningInst.push({ pos: [b.x, 2.55, b.z - b.d / 2 - 0.36], scale: [awLen, 0.2, 0.85], rot: [-0.28, 0, 0], color: pal.awning });
      else awningInst.push({ pos: [b.x, 2.55, b.z + b.d / 2 + 0.36], scale: [awLen, 0.2, 0.85], rot: [0.28, 0, 0], color: pal.awning });
    }

    // Wall AC + Rooftop HVAC
    if (detRng() < 0.55) {
      const side = detRng() > 0.5 ? 1 : -1;
      hvacInst.push({ pos: [b.x + side * (b.w / 2 + 0.2), 3.6 + detRng() * 4, b.z + (detRng() - 0.5) * (b.d * 0.4)], scale: [0.45, 0.55, 0.82] });
    }
    const cx = (detRng() > 0.5 ? 1 : -1) * (b.w * 0.26);
    const cz = (detRng() > 0.5 ? 1 : -1) * (b.d * 0.26);
    hvacInst.push({ pos: [b.x + cx, b.h + 0.48, b.z + cz], scale: [Math.min(1.8, b.w * 0.24), 0.95, Math.min(1.4, b.d * 0.22)] });

    // Classic rooftop water tower or mast
    if (b.h > 18 && b.w > 5.5 && detRng() < 0.36) {
      const wx = b.x - cx, wz = b.z - cz;
      for (const lx of [-0.42, 0.42]) for (const lz of [-0.42, 0.42]) {
        steelInst.push({ pos: [wx + lx, b.h + 0.65, wz + lz], scale: [0.1, 1.3, 0.1] });
      }
      tankInst.push({ pos: [wx, b.h + 2.0, wz], scale: [0.82, 1.5, 0.82] });
    } else if (b.h > 22 && detRng() < 0.55) {
      const mh = 3.5 + detRng() * 4.5;
      steelInst.push({ pos: [b.x - cx, b.h + mh / 2, b.z - cz], scale: [0.1, mh, 0.1] });
    }
  }

  // Build 6 merged building facade meshes (6 draw calls total!)
  for (let pIdx = 0; pIdx < BUILDING_PALETTES.length; pIdx++) {
    const geo = mergeScaledBoxes(byPal[pIdx]);
    if (!geo) continue;
    const pal = BUILDING_PALETTES[pIdx];
    const tex = makeFacadeTexture(pal, 400 + pIdx * 71);
    const mat = new THREE.MeshStandardMaterial({
      map: tex, roughness: pal.style === 'glass' ? 0.36 : 0.78, metalness: pal.style === 'glass' ? 0.28 : 0.06,
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // Playable street cover crates & concrete jersey barriers!
  const crateColors = ['#486680', '#9e5c45', '#4c6e58', '#a67f3d'];
  for (let i = 0; i < (city.covers || []).length; i++) {
    const c = city.covers[i];
    if (c.kind === 'crate') {
      crateInst.push({ pos: [c.x, c.h / 2, c.z], scale: [c.w, c.h, c.d], color: crateColors[i % crateColors.length] });
    } else {
      concreteInst.push({ pos: [c.x, c.h / 2, c.z], scale: [c.w, c.h, c.d], color: '#9c9890' });
    }
  }

  // Playable walkable elevated skybridges & ground-floor tunnel caps!
  for (const br of city.bridges || []) {
    bridgeInst.push({ pos: [br.x, br.y - br.thick / 2, br.z], scale: [br.w, br.thick, br.d] });
    // Safety side railings along the bridge span
    if (!br.tunnelCap) {
      if (br.w > br.d) {
        steelInst.push({ pos: [br.x, br.y + 0.45, br.z - br.d / 2 + 0.08], scale: [br.w, 0.1, 0.1] });
        steelInst.push({ pos: [br.x, br.y + 0.45, br.z + br.d / 2 - 0.08], scale: [br.w, 0.1, 0.1] });
      } else {
        steelInst.push({ pos: [br.x - br.w / 2 + 0.08, br.y + 0.45, br.z], scale: [0.1, 0.1, br.d] });
        steelInst.push({ pos: [br.x + br.w / 2 - 0.08, br.y + 0.45, br.z], scale: [0.1, 0.1, br.d] });
      }
    }
  }

  // Elevated 2nd-Floor Central Plaza Overlook Decks (walkable concrete balconies + steel support pillars!)
  for (const dk of city.decks || []) {
    bridgeInst.push({ pos: [dk.x, dk.y - dk.thick / 2, dk.z], scale: [dk.w, dk.thick, dk.d] });
    // 4 steel support columns underneath each overlook deck
    const px = dk.w / 2 - 0.25, pz = dk.d / 2 - 0.25;
    for (const sx of [-px, px]) for (const sz of [-pz, pz]) {
      steelInst.push({ pos: [dk.x + sx, (dk.y - dk.thick) / 2, dk.z + sz], scale: [0.28, dk.y - dk.thick, 0.28] });
    }
    // Low edge railing facing the plaza
    const rx = dk.x < 0 ? dk.x + dk.w / 2 - 0.08 : dk.x - dk.w / 2 + 0.08;
    steelInst.push({ pos: [rx, dk.y + 0.45, dk.z], scale: [0.1, 0.12, dk.d] });
  }

  // Walkable Sloped Ramps rising smoothly from y=0 up to Overlook Decks!
  for (const rp of city.ramps || []) {
    const rise = rp.y1 - rp.y0;
    const run = (rp.dir === '+z' || rp.dir === '-z') ? rp.d : rp.w;
    const len = Math.hypot(run, rise);
    const tilt = Math.atan2(rise, run);
    const cy = (rp.y0 + rp.y1) / 2 - 0.14;
    if (rp.dir === '+z' || rp.dir === '-z') {
      const sgn = rp.dir === '+z' ? -1 : 1;
      bridgeInst.push({ pos: [rp.x, cy, rp.z], scale: [rp.w, 0.28, len], rot: [sgn * tilt, 0, 0] });
      // Side guide curbs
      steelInst.push({ pos: [rp.x - rp.w / 2 + 0.08, cy + 0.22, rp.z], scale: [0.1, 0.12, len], rot: [sgn * tilt, 0, 0] });
      steelInst.push({ pos: [rp.x + rp.w / 2 - 0.08, cy + 0.22, rp.z], scale: [0.1, 0.12, len], rot: [sgn * tilt, 0, 0] });
    } else {
      const sgn = rp.dir === '+x' ? 1 : -1;
      bridgeInst.push({ pos: [rp.x, cy, rp.z], scale: [len, 0.28, rp.d], rot: [0, 0, sgn * tilt] });
    }
  }

  // Central Plaza Signature Landmark: Crossed High Steel Gantry Archway + Painted Octagon Floor!
  const plazaDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(17.5, 17.5),
    new THREE.MeshStandardMaterial({ map: makePlazaFloorTexture(), transparent: true, roughness: 0.85, metalness: 0.08, depthWrite: false })
  );
  plazaDecal.rotation.x = -Math.PI / 2;
  plazaDecal.position.y = 0.03;
  group.add(plazaDecal);

  // Overhead crossed steel trusses framing Central Plaza (y = 10.6m, clear of street combat)
  steelInst.push({ pos: [0, 10.6, -6.2], scale: [14.5, 0.42, 0.42] });
  steelInst.push({ pos: [0, 10.6,  6.2], scale: [14.5, 0.42, 0.42] });
  steelInst.push({ pos: [-6.2, 10.6, 0], scale: [0.42, 0.42, 14.5] });
  steelInst.push({ pos: [ 6.2, 10.6, 0], scale: [0.42, 0.42, 14.5] });
  for (const sx of [-6.2, 6.2]) for (const sz of [-6.2, 6.2]) {
    steelInst.push({ pos: [sx, 6.85, sz], scale: [0.36, 7.5, 0.36] });
  }

  // Perimeter Highway Overpass Wall + Support Pillars enclosing all 4 sides of the 104m arena!
  const half = EXTENT / 2;
  const wallOff = half + 1.8;
  const wallLen = EXTENT + 4.4;
  // Concrete perimeter retaining walls (height 4.2m) + overhead expressway bridge deck (y = 9.8m)
  concreteInst.push({ pos: [0, 2.1, -wallOff], scale: [wallLen, 4.2, 1.4], color: '#6b7078' });
  concreteInst.push({ pos: [0, 2.1,  wallOff], scale: [wallLen, 4.2, 1.4], color: '#6b7078' });
  concreteInst.push({ pos: [-wallOff, 2.1, 0], scale: [1.4, 4.2, wallLen], color: '#6b7078' });
  concreteInst.push({ pos: [ wallOff, 2.1, 0], scale: [1.4, 4.2, wallLen], color: '#6b7078' });
  // Elevated highway deck ledges framing the arena silhouette
  concreteInst.push({ pos: [0, 10.4, -(wallOff + 4.2)], scale: [wallLen + 14, 1.6, 7.2], color: '#585e68' });
  concreteInst.push({ pos: [0, 10.4,  (wallOff + 4.2)], scale: [wallLen + 14, 1.6, 7.2], color: '#585e68' });
  concreteInst.push({ pos: [-(wallOff + 4.2), 10.4, 0], scale: [7.2, 1.6, wallLen + 14], color: '#585e68' });
  concreteInst.push({ pos: [ (wallOff + 4.2), 10.4, 0], scale: [7.2, 1.6, wallLen + 14], color: '#585e68' });
  // Highway support columns along the perimeter
  for (let p = -half; p <= half; p += PITCH) {
    concreteInst.push({ pos: [p, 5.2, -(wallOff + 4.2)], scale: [1.4, 10.4, 1.4], color: '#4d535c' });
    concreteInst.push({ pos: [p, 5.2,  (wallOff + 4.2)], scale: [1.4, 10.4, 1.4], color: '#4d535c' });
    concreteInst.push({ pos: [-(wallOff + 4.2), 5.2, p], scale: [1.4, 10.4, 1.4], color: '#4d535c' });
    concreteInst.push({ pos: [ (wallOff + 4.2), 5.2, p], scale: [1.4, 10.4, 1.4], color: '#4d535c' });
  }

  // 360° Distant Outer Skyline Ring (88 silhouette towers in ONE single InstancedMesh draw call!)
  const skylineInst = [];
  const skyRng = makeRng(77421);
  const skyTones = ['#5b697c', '#69778a', '#4f5d70', '#778394', '#636d7c'];
  for (let k = 0; k < 88; k++) {
    const ang = (k / 88) * Math.PI * 2 + (skyRng() - 0.5) * 0.05;
    const rad = half + 18 + (k % 3) * 26 + skyRng() * 24;
    const sx = Math.cos(ang) * rad;
    const sz = Math.sin(ang) * rad;
    const sw = 9 + skyRng() * 14;
    const sd = 9 + skyRng() * 14;
    const sh = 24 + skyRng() * 68;
    skylineInst.push({ pos: [sx, sh / 2, sz], scale: [sw, sh, sd], color: skyTones[k % skyTones.length] });
  }

  // 45° Angled Steel Ricochet Deflector Panels (1 InstancedMesh with hazard-chevron steel texture!)
  const deflectorInst = [];
  for (const df of city.deflectors || []) {
    deflectorInst.push({ pos: [df.x, df.h / 2, df.z], scale: [df.w, df.h, df.thick], rot: [0, -df.rotY, 0] });
    // Heavy steel edge stanchions
    const ex = Math.cos(df.rotY) * (df.w / 2);
    const ez = Math.sin(df.rotY) * (df.w / 2);
    steelInst.push({ pos: [df.x - ex, df.h / 2, df.z - ez], scale: [0.22, df.h + 0.16, 0.36], rot: [0, -df.rotY, 0] });
    steelInst.push({ pos: [df.x + ex, df.h / 2, df.z + ez], scale: [0.22, df.h + 0.16, 0.36], rot: [0, -df.rotY, 0] });
  }

  // Overhead steel street trusses
  for (let i = 1; i < GRID; i++) {
    for (let j = 1; j < GRID; j++) {
      if ((i + j) % 3 !== 0) continue;
      const sx = -half + i * PITCH, sz = -half + j * PITCH;
      const span = STREET + 2.4;
      const hTruss = 8.5 + ((i * 7 + j * 3) % 5) * 1.4;
      if (i % 2 === 0) steelInst.push({ pos: [sx, hTruss, sz + BLOCK * 0.28], scale: [span, 0.24, 0.3] });
      else steelInst.push({ pos: [sx + BLOCK * 0.28, hTruss, sz], scale: [0.3, 0.24, span] });
    }
  }

  // Streetlamps, planter trees & bollards
  const leafColors = ['#567f54', '#6c915d', '#879c59'];
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const bx = -half + (i + 0.5) * PITCH, bz = -half + (j + 0.5) * PITCH;
      const edge = BLOCK / 2 - 0.65;
      if ((i + j) % 2 === 0) {
        const lx = bx + edge * (i % 2 === 0 ? 1 : -1), lz = bz + edge * (j % 2 === 0 ? 1 : -1);
        steelInst.push({ pos: [lx, 2.9, lz], scale: [0.15, 5.8, 0.15] });
        steelInst.push({ pos: [lx + (i % 2 === 0 ? 0.45 : -0.45), 5.72, lz], scale: [0.95, 0.09, 0.12] });
        lampInst.push({ pos: [lx + (i % 2 === 0 ? 0.82 : -0.82), 5.65, lz], scale: [0.42, 0.11, 0.2] });
      } else {
        const tx = bx + edge * (i % 2 === 0 ? -1 : 1), tz = bz + edge * (j % 2 === 0 ? -1 : 1);
        concreteInst.push({ pos: [tx, 0.18, tz], scale: [0.95, 0.36, 0.95], color: '#b2aba0' });
        trunkInst.push({ pos: [tx, 1.18, tz], scale: [0.11, 1.85, 0.11] });
        crownInst.push({ pos: [tx, 2.65, tz], scale: [0.98, 0.88, 0.98], color: leafColors[(i * 3 + j) % 3] });
        concreteInst.push({ pos: [bx - (tx - bx), 0.34, bz - (tz - bz)], scale: [0.22, 0.68, 0.22], color: '#8f8b84' });
      }
    }
  }

  // Emit all instanced batches (~12 draw calls for ALL city props!)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  const foliageGeo = new THREE.IcosahedronGeometry(1, 1);

  const lampGlassMat = new THREE.MeshStandardMaterial({
    color: 0xf7ecd6, roughness: 0.32, emissive: 0xffd592, emissiveIntensity: 0.35,
  });

  const batches = [
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.06 }), trimInst, false, true),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.05 }), awningInst, false, true),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0x7d858c, roughness: 0.65, metalness: 0.35 }), hvacInst, false, true),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0x353c45, roughness: 0.55, metalness: 0.52 }), steelInst, false, true),
    makeInstanced(boxGeo, lampGlassMat, lampInst, false, false),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.06 }), concreteInst, true, true),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.64, metalness: 0.28 }), crateInst, true, true),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0x5d6570, roughness: 0.72, metalness: 0.35 }), bridgeInst, true, true),
    makeInstanced(cylGeo, new THREE.MeshStandardMaterial({ color: 0x6b5342, roughness: 0.9 }), trunkInst, false, true),
    makeInstanced(foliageGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }), crownInst, true, true),
    makeInstanced(cylGeo, new THREE.MeshStandardMaterial({ color: 0x7a5c44, roughness: 0.85 }), tankInst, false, true),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ map: makeDeflectorTexture(), roughness: 0.38, metalness: 0.62 }), deflectorInst, true, true),
    makeInstanced(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.08 }), skylineInst, false, false),
  ];
  for (const b of batches) if (b) group.add(b);

  // Pneumatic Rooftop Jump Pads (4 sleek air-vent launch pads with pulsing amber rings!)
  const jpBaseMat = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.5, metalness: 0.6 });
  const jpGlowMat = new THREE.MeshStandardMaterial({ color: 0xf0ad3c, roughness: 0.3, emissive: 0xe69524, emissiveIntensity: 0.75 });
  const jpRingGeo = new THREE.TorusGeometry(0.95, 0.11, 8, 20);
  const jpRings = [];
  for (const jp of city.jumpPads || []) {
    const pad = new THREE.Mesh(cylGeo, jpBaseMat);
    pad.scale.set(1.25, 0.16, 1.25);
    pad.position.set(jp.x, 0.08, jp.z);
    group.add(pad);
    const ring = new THREE.Mesh(jpRingGeo, jpGlowMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(jp.x, 0.22, jp.z);
    group.add(ring);
    jpRings.push(ring);
  }

  // Painted storefront signs (limited to crisp subset for low draw calls)
  const signGeo = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < Math.min(18, city.signs.length); i++) {
    const s = city.signs[i];
    if (s.floating) continue;
    const tex = makeSignTexture(s.text, s.color);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58, metalness: 0.08 });
    const mesh = new THREE.Mesh(signGeo, mat);
    mesh.scale.set(s.w, s.h, 1);
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.y = s.rotY;
    group.add(mesh);
  }

  // Dust motes (180) & Storm Blackout rain (700)
  const MOTES = 180;
  const pos = new Float32Array(MOTES * 3);
  const drift = new Float32Array(MOTES * 2);
  for (let i = 0; i < MOTES; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 100;
    pos[i * 3 + 1] = 1.2 + Math.random() * 32;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 100;
    drift[i * 2] = 1.1 + Math.random() * 1.1;
    drift[i * 2 + 1] = 0.25 + Math.random() * 0.4;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    color: 0xfff3de, size: 0.16, transparent: true, opacity: 0.32, sizeAttenuation: true, depthWrite: false,
  }));
  group.add(motes);

  const RAIN = 700;
  const rPos = new Float32Array(RAIN * 3);
  const rVel = new Float32Array(RAIN);
  for (let i = 0; i < RAIN; i++) {
    rPos[i * 3] = (Math.random() - 0.5) * 84;
    rPos[i * 3 + 1] = Math.random() * 40;
    rPos[i * 3 + 2] = (Math.random() - 0.5) * 84;
    rVel[i] = 26 + Math.random() * 14;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xc2d4e8, size: 0.15, transparent: true, opacity: 0, sizeAttenuation: true, depthWrite: false,
  });
  const rain = new THREE.Points(rainGeo, rainMat);
  rain.visible = false;
  group.add(rain);

  let arenaMode = null;
  let stormBlend = 0, zeroGBlend = 0, flashVal = 0, nextLightning = 3.5;

  function setArenaMode(id) { arenaMode = id || null; }

  function update(dt, elapsed, camPos = null, lights = null) {
    const d = Math.min(dt, 0.1);
    const wantStorm = arenaMode === 'arena_storm' ? 1 : 0;
    const wantZeroG = arenaMode === 'arena_lowgrav' ? 1 : 0;
    stormBlend += (wantStorm - stormBlend) * Math.min(1, d * 2.5);
    zeroGBlend += (wantZeroG - zeroGBlend) * Math.min(1, d * 2.5);

    if (wantStorm > 0.5) {
      nextLightning -= d;
      if (nextLightning <= 0) { flashVal = 1.0; nextLightning = 3.2 + Math.random() * 5.0; }
    }
    flashVal = Math.max(0, flashVal - d * 4.2);

    sky.mat.uniforms.uTime.value = elapsed;
    sky.mat.uniforms.uStorm.value = stormBlend;
    sky.mat.uniforms.uZeroG.value = zeroGBlend;
    sky.mat.uniforms.uFlash.value = flashVal;
    if (camPos) sky.mesh.position.copy(camPos);

    lampGlassMat.emissiveIntensity = 0.35 + stormBlend * 1.9;
    // Pulse jump pad chevron rings subtly
    for (let i = 0; i < jpRings.length; i++) {
      jpRings[i].position.y = 0.2 + ((elapsed * 0.9 + i * 0.25) % 0.55);
    }

    if (lights) {
      const { sun, hemi, skyFill, fog } = lights;
      sun.intensity = 2.05 * (1 - stormBlend * 0.72) + flashVal * 1.4;
      hemi.intensity = 1.28 * (1 - stormBlend * 0.52) + flashVal * 0.45;
      skyFill.intensity = 0.58 * (1 - stormBlend * 0.4);
      fog.density = 0.0034 + stormBlend * 0.011;
      fog.color.setRGB(
        0.85 * (1 - stormBlend) + 0.17 * stormBlend + flashVal * 0.18,
        0.84 * (1 - stormBlend) + 0.20 * stormBlend + flashVal * 0.20,
        0.81 * (1 - stormBlend) + 0.25 * stormBlend + flashVal * 0.24
      );
    }

    const arr = moteGeo.attributes.position.array;
    const upSign = zeroGBlend > 0.4 ? 1.8 : -0.4;
    for (let i = 0; i < MOTES; i++) {
      arr[i * 3] += drift[i * 2] * d;
      arr[i * 3 + 1] += drift[i * 2 + 1] * d * upSign;
      if (arr[i * 3] > 50) arr[i * 3] = -50;
      if (arr[i * 3 + 1] < 0.8) arr[i * 3 + 1] = 34;
      if (arr[i * 3 + 1] > 35) arr[i * 3 + 1] = 1.2;
    }
    moteGeo.attributes.position.needsUpdate = true;

    rain.visible = stormBlend > 0.04;
    if (rain.visible) {
      rainMat.opacity = stormBlend * 0.62;
      const rArr = rainGeo.attributes.position.array;
      const cx = camPos ? camPos.x : 0, cz = camPos ? camPos.z : 0;
      for (let i = 0; i < RAIN; i++) {
        rArr[i * 3 + 1] -= rVel[i] * d;
        rArr[i * 3] += 3.5 * d;
        if (rArr[i * 3 + 1] < 0) {
          rArr[i * 3 + 1] = 34 + Math.random() * 8;
          rArr[i * 3] = cx + (Math.random() - 0.5) * 72;
          rArr[i * 3 + 2] = cz + (Math.random() - 0.5) * 72;
        }
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
  }

  return { city, update, setArenaMode, sunDir };
}
