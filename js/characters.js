// Sculpted High-Craft Tactical Operators (~1.85m tall, realistic parkour-FPS proportions).
// Built with beveled ExtrudeGeometry armor plates, solid outward-facing LatheGeometry limbs/helmets/thrusters,
// procedural tactical weave & glowing HUD-visor textures, reactive jump-pack flames, and sculpted 3rd-person weapons.
// Right-handed local axes: +Z forward, +Y up, -X operator's right (weapon hand), +X operator's left.
import * as THREE from 'three';
import { createWeaponMaterials, buildPulseRifle, buildRocketLauncher } from './weaponmodels.js';

export const CHARACTERS = [
  {
    name: 'KAI', accent: '#2f7df6', hex: 0x2f7df6,
    jacket: 0x2c3b4f, vest: 0x1a202b, pants: 0x242a33, boot: 0x171b21,
    helmet: 0x243142, visor: 0x4ca8ff, skin: 0xe6bfa4, role: 'recon',
  },
  {
    name: 'YUKI', accent: '#ff4257', hex: 0xff4257,
    jacket: 0xe4dfd4, vest: 0x26232c, pants: 0x25242b, boot: 0x1d191e,
    helmet: 0x292630, visor: 0xff5268, skin: 0xf0cbb4, role: 'striker',
  },
  {
    name: 'NOVA', accent: '#f59e24', hex: 0xf59e24,
    jacket: 0x3b463d, vest: 0x202621, pants: 0x26292a, boot: 0x1d1c19,
    helmet: 0x303a32, visor: 0xffb838, skin: 0xd9b192, role: 'heavy',
  },
  {
    name: 'REI', accent: '#22d38a', hex: 0x22d38a,
    jacket: 0x252a32, vest: 0x171b22, pants: 0x1c2028, boot: 0x14171c,
    helmet: 0x1f252e, visor: 0x3ef0a5, skin: 0xe8c5ae, role: 'stealth',
  },
];

// ---------- Cached Procedural Character Textures ----------
const CHAR_TEX = new Map();
function makeFabricTex() {
  if (CHAR_TEX.has('fabric')) return CHAR_TEX.get('fabric');
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#c8ced6';
  g.fillRect(0, 0, 128, 128);
  // Subtle ripstop tactical carbon weave + stitched panel seams
  g.strokeStyle = 'rgba(20,24,32,0.16)';
  g.lineWidth = 1;
  for (let i = 0; i < 128; i += 8) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
  }
  g.strokeStyle = 'rgba(15,18,24,0.34)';
  g.lineWidth = 2;
  g.strokeRect(4, 4, 120, 120);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  CHAR_TEX.set('fabric', t);
  return t;
}

function makeVisorTex(hexColor) {
  const key = 'visor_' + hexColor;
  if (CHAR_TEX.has(key)) return CHAR_TEX.get(key);
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  const col = new THREE.Color(hexColor);
  const css = '#' + col.getHexString();
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.28, css);
  grad.addColorStop(1, '#101622');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 64);
  // Subtle HUD hex-scanlines inside visor
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 1;
  for (let y = 6; y < 64; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  CHAR_TEX.set(key, t);
  return t;
}

let shadowTex = null;
function getShadowTex() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(18, 20, 26, 0.56)');
  gr.addColorStop(0.6, 'rgba(18, 20, 26, 0.24)');
  gr.addColorStop(1, 'rgba(18, 20, 26, 0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

// ---------- Shared Sculpted Character Part Geometries (Built Once, Zero Leaks!) ----------
function latheSolidY(pairs, segs = 16) {
  const ordered = pairs[0][1] <= pairs[pairs.length - 1][1] ? [...pairs] : [...pairs].reverse();
  if (ordered[0][0] > 0.002) ordered.unshift([0.0005, ordered[0][1]]);
  if (ordered[ordered.length - 1][0] > 0.002) ordered.push([0.0005, ordered[ordered.length - 1][1]]);
  const geo = new THREE.LatheGeometry(ordered.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  geo.computeVertexNormals();
  return geo;
}

function extrudeFront(pts, depth, bevel = 0.012) {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildSharedCharGeos() {
  // Athletic V-tapered armored torso shell
  const torsoGeo = extrudeFront([
    [-0.145, 0.0], [0.145, 0.0], [0.175, 0.18], [0.225, 0.36],
    [0.195, 0.48], [0.08, 0.50], [-0.08, 0.50], [-0.195, 0.48],
    [-0.225, 0.36], [-0.175, 0.18],
  ], 0.18, 0.022);

  // Angled tactical chest plate carrier (front & back contour)
  const plateGeo = extrudeFront([
    [-0.115, 0.14], [0.115, 0.14], [0.165, 0.32], [0.125, 0.45], [-0.125, 0.45], [-0.165, 0.32],
  ], 0.22, 0.016);

  // Contoured sculpted pelvic/hip armor block
  const pelvisGeo = extrudeFront([
    [-0.155, -0.04], [0.155, -0.04], [0.17, 0.08], [-0.17, 0.08],
  ], 0.17, 0.018);

  // Aerodynamic sculpted helmet shell (lathed dome with chin taper)
  const helmetGeo = latheSolidY([
    [0.095, -0.02], [0.125, 0.01], [0.138, 0.055], [0.126, 0.115], [0.092, 0.152], [0.03, 0.168],
  ], 20);
  helmetGeo.scale(0.95, 1.0, 1.12);

  // Curved wrap-around tactical visor shield (arc segment of cylinder!)
  const visorGeo = new THREE.CylinderGeometry(0.132, 0.126, 0.064, 18, 1, true, -Math.PI * 0.42, Math.PI * 0.84);

  // Sculpted respirator chin mask
  const maskGeo = extrudeFront([
    [-0.072, -0.082], [0.072, -0.082], [0.092, -0.02], [-0.092, -0.02],
  ], 0.09, 0.01);

  // Sculpted limbs (contoured athletic bicep, forearm, thigh, calf!)
  const upperArmGeo = latheSolidY([[0.052, -0.29], [0.058, -0.22], [0.068, -0.10], [0.062, 0.0]], 14);
  const forearmGeo  = latheSolidY([[0.042, -0.25], [0.048, -0.16], [0.058, -0.04], [0.052, 0.0]], 14);
  const thighGeo    = latheSolidY([[0.064, -0.40], [0.078, -0.24], [0.092, -0.08], [0.086, 0.0]], 16);
  const calfGeo     = latheSolidY([[0.048, -0.34], [0.058, -0.22], [0.072, -0.08], [0.062, 0.0]], 14);

  // Sculpted armored knee guard & shoulder pauldron
  const kneeGeo = extrudeFront([[-0.052, -0.055], [0.052, -0.055], [0.062, 0.02], [0, 0.06], [-0.062, 0.02]], 0.04, 0.01);
  const pauldronGeo = latheSolidY([[0.088, -0.04], [0.098, 0.01], [0.082, 0.065], [0.035, 0.09]], 14);

  // Multi-piece contoured parkour running boot (extruded side profile!)
  const bootShape = new THREE.Shape();
  bootShape.moveTo(-0.075, -0.045);
  bootShape.lineTo(0.155, -0.045);
  bootShape.quadraticCurveTo(0.175, -0.02, 0.145, 0.012);
  bootShape.lineTo(0.055, 0.038);
  bootShape.lineTo(0.045, 0.095);
  bootShape.lineTo(-0.062, 0.095);
  bootShape.lineTo(-0.082, 0.01);
  bootShape.closePath();
  const bootGeo = new THREE.ExtrudeGeometry(bootShape, {
    depth: 0.094, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2,
  });
  bootGeo.translate(0, 0, -0.047);
  bootGeo.rotateY(-Math.PI / 2); // +X boot toe -> +Z forward!
  bootGeo.computeVertexNormals();

  // Sculpted Twin-Nozzle Jump-Pack housing & thruster bells
  const packGeo = extrudeFront([[-0.115, 0.14], [0.115, 0.14], [0.14, 0.38], [0.095, 0.46], [-0.095, 0.46], [-0.14, 0.38]], 0.10, 0.014);
  const nozzleGeo = latheSolidY([[0.044, -0.08], [0.032, -0.02], [0.038, 0.04]], 14);
  const flameGeo = new THREE.ConeGeometry(0.036, 0.24, 10, 1, true);
  flameGeo.rotateX(Math.PI); // tip pointing downward (-Y)!

  return {
    torsoGeo, plateGeo, pelvisGeo, helmetGeo, visorGeo, maskGeo,
    upperArmGeo, forearmGeo, thighGeo, calfGeo, kneeGeo, pauldronGeo, bootGeo,
    packGeo, nozzleGeo, flameGeo,
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    sphere: new THREE.SphereGeometry(1, 14, 10),
    torus: new THREE.TorusGeometry(1, 0.18, 8, 22),
    disc: new THREE.CircleGeometry(0.56, 20),
  };
}

let G = null;
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

function mesh(parent, geo, mat, s = 1, p = null, r = null, castShadow = true) {
  const m = new THREE.Mesh(geo, mat);
  if (typeof s === 'number') { if (s !== 1) m.scale.setScalar(s); }
  else m.scale.set(s[0], s[1], s[2]);
  if (p) m.position.set(p[0], p[1], p[2]);
  if (r) m.rotation.set(r[0], r[1], r[2]);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function createCharacter(index) {
  if (!G) G = buildSharedCharGeos();
  const P = CHARACTERS[index] || CHARACTERS[0];
  const owned = [];
  const std = (o) => { const x = new THREE.MeshStandardMaterial(o); owned.push(x); return x; };
  const fabricTex = makeFabricTex();

  const m = {
    jacket: std({ map: fabricTex, color: P.jacket, roughness: 0.68, metalness: 0.1 }),
    vest: std({ color: P.vest, roughness: 0.52, metalness: 0.34 }),
    pants: std({ map: fabricTex, color: P.pants, roughness: 0.74, metalness: 0.08 }),
    boot: std({ color: P.boot, roughness: 0.48, metalness: 0.25 }),
    helmet: std({ color: P.helmet, roughness: 0.34, metalness: 0.44 }),
    visor: std({ map: makeVisorTex(P.visor), color: 0xffffff, roughness: 0.16, metalness: 0.65, emissive: P.visor, emissiveIntensity: 0.65, side: THREE.DoubleSide }),
    accent: std({ color: P.hex, roughness: 0.34, metalness: 0.32, emissive: P.hex, emissiveIntensity: 0.25 }),
    glove: std({ color: 0x1e232b, roughness: 0.72, metalness: 0.16 }),
    metal: std({ color: 0x626c7a, roughness: 0.3, metalness: 0.82 }),
    dark: std({ color: 0x191e26, roughness: 0.46, metalness: 0.42 }),
  };
  const flameMat = new THREE.MeshBasicMaterial({
    color: P.visor, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
  });
  owned.push(flameMat);

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  // Grounded contact shadow disc
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getShadowTex(), transparent: true, opacity: 0.66, depthWrite: false,
  });
  owned.push(shadowMat);
  const contactShadow = new THREE.Mesh(G.disc, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // ---------- sculpted pelvis & tactical utility belt (y = 0.88) ----------
  mesh(rig, G.pelvisGeo, m.pants, 1, [0, 0.88, 0]);
  mesh(rig, G.box, m.vest, [0.35, 0.055, 0.21], [0, 0.96, 0]);
  mesh(rig, G.box, m.accent, [0.09, 0.042, 0.03], [0, 0.96, 0.105]); // belt buckle
  mesh(rig, G.box, m.dark, [0.065, 0.11, 0.095], [-0.195, 0.91, 0.015]);
  mesh(rig, G.box, m.dark, [0.065, 0.11, 0.095], [ 0.195, 0.91, 0.015]);

  // ---------- sculpted V-taper armored torso & reactive twin-thruster Jump-Pack ----------
  const torso = new THREE.Group();
  torso.position.set(0, 0.96, 0);
  rig.add(torso);
  mesh(torso, G.torsoGeo, m.jacket);
  mesh(torso, G.plateGeo, m.vest);
  // Chest mag pouches + operator color ID slash
  mesh(torso, G.box, m.dark, [0.22, 0.095, 0.055], [0, 0.22, 0.13]);
  mesh(torso, G.box, m.accent, [0.26, 0.034, 0.255], [0, 0.41, 0.005]);
  // Collar & neck seal
  mesh(torso, G.cyl, m.dark, [0.072, 0.11, 0.072], [0, 0.51, 0]);
  mesh(torso, G.torus, m.vest, [0.115, 0.115, 0.14], [0, 0.495, 0], [Math.PI / 2, 0, 0]);

  // Twin-Nozzle Parkour Jump-Pack + live flaring ion thrusters!
  mesh(torso, G.packGeo, m.vest, 1, [0, 0, -0.155]);
  mesh(torso, G.box, m.accent, [0.16, 0.035, 0.025], [0, 0.41, -0.218]);
  const thrFlames = [];
  for (const sx of [-0.068, 0.068]) {
    mesh(torso, G.nozzleGeo, m.metal, 1, [sx, 0.14, -0.175], [0.22, 0, 0]);
    const fl = mesh(torso, G.flameGeo, flameMat, 1, [sx, 0.02, -0.205], [0.22, 0, 0], false);
    thrFlames.push(fl);
  }

  // ---------- sculpted aerodynamic helmet, curved glowing visor & distinct role headpieces ----------
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.01);
  torso.add(head);
  mesh(head, G.helmetGeo, m.helmet, 1, [0, -0.02, 0]);
  mesh(head, G.visorGeo, m.visor, 1, [0, 0.012, 0.018]);
  mesh(head, G.maskGeo, m.dark, 1, [0, 0.0, 0.088]);

  if (P.role === 'recon') {
    // KAI: swept comms fin antenna + ocular sensor pod
    mesh(head, G.box, m.metal, [0.018, 0.18, 0.034], [-0.135, 0.11, -0.02], [-0.18, 0, 0.08]);
    mesh(head, G.box, m.accent, [0.09, 0.024, 0.15], [0, 0.148, -0.01]);
  } else if (P.role === 'striker') {
    // YUKI: sleek swept aero shark-fin crest + glowing collar cowl
    mesh(head, G.box, m.accent, [0.036, 0.048, 0.21], [0, 0.145, -0.03], [0.18, 0, 0]);
    mesh(torso, G.torus, m.accent, [0.155, 0.155, 0.16], [0, 0.495, 0], [Math.PI / 2, 0, 0]);
  } else if (P.role === 'heavy') {
    // NOVA: heavy blast brow-shield + comms earcups + broad armored pauldrons
    mesh(head, G.box, m.helmet, [0.24, 0.034, 0.08], [0, 0.068, 0.105], [0.2, 0, 0]);
    mesh(head, G.cyl, m.dark, [0.054, 0.285, 0.054], [0, 0.01, -0.01], [0, 0, Math.PI / 2]);
    mesh(torso, G.pauldronGeo, m.vest, [1.28, 1.15, 1.35], [-0.275, 0.44, 0], [0, 0, 0.25]);
    mesh(torso, G.pauldronGeo, m.vest, [1.28, 1.15, 1.35], [ 0.275, 0.44, 0], [0, 0, -0.25]);
  } else {
    // REI: panoramic 4-lens night-vision goggle rig (quad glowing emerald optics!)
    for (const gx of [-0.072, -0.026, 0.026, 0.072]) {
      mesh(head, G.cyl, m.metal, [0.019, 0.048, 0.019], [gx, 0.024, 0.135], [Math.PI / 2, 0, 0]);
      mesh(head, G.cyl, m.visor, [0.013, 0.01, 0.013], [gx, 0.024, 0.158], [Math.PI / 2, 0, 0], false);
    }
  }

  // ---------- articulated contoured arms ----------
  function makeArm(side) {
    const sh = new THREE.Group();
    sh.position.set(side * 0.265, 0.42, 0);
    torso.add(sh);
    mesh(sh, G.pauldronGeo, m.vest, 0.92, [side * 0.01, 0.01, 0], [0, 0, -side * 0.22]);
    mesh(sh, G.upperArmGeo, m.jacket);
    const fore = new THREE.Group();
    fore.position.set(0, -0.29, 0);
    sh.add(fore);
    mesh(fore, G.sphere, m.dark, 0.054, [0, 0, 0]);
    mesh(fore, G.forearmGeo, m.jacket);
    mesh(fore, G.cyl, m.accent, [0.050, 0.036, 0.050], [0, -0.22, 0]);
    mesh(fore, G.box, m.glove, [0.068, 0.088, 0.078], [0, -0.28, 0.01]);
    const hand = new THREE.Object3D();
    hand.position.set(0, -0.28, 0.02);
    fore.add(hand);
    return { g: sh, fore, hand };
  }
  const armRo = makeArm(-1);
  const armLo = makeArm(1);
  const armR = armRo.g, foreR = armRo.fore;
  const armL = armLo.g, foreL = armLo.fore, leftHand = armLo.hand;

  // ---------- articulated contoured legs & sculpted parkour exo-boots ----------
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.115, 0.85, 0);
    rig.add(hip);
    mesh(hip, G.thighGeo, m.pants);
    // Side thigh armor plate
    mesh(hip, G.box, m.vest, [0.032, 0.16, 0.11], [side * 0.072, -0.18, 0.01]);
    const shin = new THREE.Group();
    shin.position.set(0, -0.40, 0);
    hip.add(shin);
    mesh(shin, G.kneeGeo, m.vest, 1, [0, -0.01, 0.058]);
    mesh(shin, G.calfGeo, m.pants);
    mesh(shin, G.bootGeo, m.boot, 1, [0, -0.395, 0.0]);
    mesh(shin, G.box, m.accent, [0.104, 0.022, 0.11], [0, -0.35, -0.01]);
    return { g: hip, shin };
  }
  const legRo = makeLeg(-1), legLo = makeLeg(1);
  const legR = legRo.g, shinR = legRo.shin;
  const legL = legLo.g, shinL = legLo.shin;

  // ---------- Sculpted 3rd-person Weapons (reusing high-craft models from weaponmodels.js!) ----------
  const wMats = createWeaponMaterials(P.hex, P.jacket);
  for (const mat of Object.values(wMats)) owned.push(mat);

  const gunMount = new THREE.Group();
  gunMount.position.set(-0.20, 0.28, 0.28);
  torso.add(gunMount);

  const builtGun = buildPulseRifle(wMats);
  const gun = builtGun.group;
  // weaponmodels face -Z; rotate +PI around Y so 3rd-person weapon faces +Z (character forward)!
  gun.rotation.y = Math.PI;
  gun.scale.setScalar(1.42);
  gun.position.set(0, 0.02, 0.14);
  gunMount.add(gun);
  const gunMuzzle = builtGun.muzzle;

  const builtRocket = buildRocketLauncher(wMats);
  const rocket = builtRocket.group;
  rocket.rotation.y = Math.PI;
  rocket.scale.setScalar(1.38);
  rocket.position.set(0.02, 0.05, 0.10);
  rocket.visible = false;
  gunMount.add(rocket);
  const rocketMuzzle = builtRocket.muzzle;

  // ---------- smooth damped athletic procedural animation ----------
  let phase = 0, flash = 0, curWeapon = 'gun';
  let smoothMv = 0, smoothRun = 0, landDip = 0;

  function update(dt, s = {}) {
    const step = Math.min(Math.max(dt, 0.0001), 0.05);
    const time = s.time ?? 0;
    const speed = s.speed ?? 0;
    const grounded = s.grounded ?? true;
    const pitch = s.pitch ?? 0;
    const grap = s.grapple ?? 0;
    const vy = s.vy ?? 0;
    const strafe = s.strafe ?? 0;
    const fwdSign = s.fwdSign ?? 1;
    const groundDist = s.groundDist ?? 0;

    if (s.weapon) curWeapon = s.weapon;
    gun.visible = curWeapon !== 'rocket';
    rocket.visible = curWeapon === 'rocket';

    const h = Math.max(0, groundDist);
    contactShadow.position.y = -h + 0.03;
    contactShadow.scale.setScalar(Math.max(0.35, 1 - h * 0.055));
    shadowMat.opacity = Math.max(0.06, 0.66 * Math.exp(-h * 0.14));

    const targetMv = Math.min(1, speed / 5.5);
    const targetRun = Math.min(1, Math.max(0, (speed - 7.5) / 5.0));
    smoothMv = damp(smoothMv, targetMv, 14, step);
    smoothRun = damp(smoothRun, targetRun, 10, step);
    if (smoothMv > 0.02) phase += step * (6.2 + speed * 0.85) * (fwdSign < -0.2 ? -0.85 : 1);
    flash = Math.max(0, flash - step * 7.5);
    landDip = damp(landDip, 0, 14, step);

    // Reactive jump-pack ion thruster glow when airborne, grappling, or sprinting!
    const thrust = (!grounded || grap > 0.5) ? 0.92 : (smoothRun * 0.55);
    flameMat.opacity = damp(flameMat.opacity, thrust, 14, step);
    const flFlick = 0.8 + Math.sin(time * 42) * 0.25 + thrust * 0.55;
    for (const fl of thrFlames) {
      fl.visible = flameMat.opacity > 0.04;
      fl.scale.set(0.85, flFlick, 0.85);
    }

    const A = 0.58 + smoothRun * 0.38;
    const stride = Math.sin(phase) * A * smoothMv;
    const flex = (p) => Math.max(0, Math.sin(p - Math.PI / 2));
    const kAmp = (0.35 + smoothRun * 0.85) * smoothMv;
    const kBase = (0.06 + smoothRun * 0.12) * smoothMv;
    const onRope = grap > 0.5;

    let tLegL, tShinL, tLegR, tShinR;
    let tArmLx, tArmLz, tForeLx, tArmLy = 0;
    let tArmRx, tArmRz, tForeRx;
    let tLean, tRoll, tBob;

    if (onRope) {
      tLegL = 0.34; tShinL = 0.55;
      tLegR = -0.28; tShinR = 0.82;
      tArmLx = -2.4; tArmLz = -0.18; tForeLx = -0.15;
      tArmRx = -1.15 + pitch * 0.5; tArmRz = 0.18; tForeRx = -0.55;
      tLean = 0.16; tRoll = 0; tBob = 0;
    } else if (grounded) {
      tLegL = stride;
      tLegR = -stride;
      tShinL = kBase + kAmp * flex(phase);
      tShinR = kBase + kAmp * flex(phase + Math.PI);
      tArmRx = -1.05 + pitch * 0.65 - flash * 0.22;
      tArmRz = 0.18;
      tForeRx = -0.62 + pitch * 0.18;
      tArmLx = -1.02 + pitch * 0.65 - flash * 0.18;
      tArmLy = -0.52;
      tArmLz = -0.28;
      tForeLx = -0.58 + pitch * 0.18;
      tLean = smoothMv * (0.07 + 0.12 * smoothRun) * (fwdSign < -0.2 ? -0.55 : 1);
      tRoll = Math.sin(phase) * 0.022 * smoothMv * smoothRun - strafe * 0.05 * smoothMv;
      tBob = Math.abs(Math.sin(phase)) * (0.038 + 0.034 * smoothRun) * smoothMv;
    } else {
      const up = Math.max(-1, Math.min(1, vy / 8));
      tLegL = -0.62 + 0.14 * up;
      tShinL = 0.88 - 0.14 * up;
      tLegR = 0.36 - 0.12 * up;
      tShinR = 0.52;
      tArmRx = -1.12 + pitch * 0.5;
      tArmRz = 0.18;
      tForeRx = -0.58;
      tArmLx = -1.05 + pitch * 0.5;
      tArmLy = -0.45;
      tArmLz = -0.28;
      tForeLx = -0.52;
      tLean = -0.04; tRoll = -strafe * 0.05; tBob = 0;
    }

    const rate = dt === 0 ? 1000 : 18;
    legL.rotation.x = damp(legL.rotation.x, tLegL, rate, step);
    shinL.rotation.x = damp(shinL.rotation.x, tShinL, rate, step);
    legR.rotation.x = damp(legR.rotation.x, tLegR, rate, step);
    shinR.rotation.x = damp(shinR.rotation.x, tShinR, rate, step);

    armL.rotation.x = damp(armL.rotation.x, tArmLx, rate, step);
    armL.rotation.y = damp(armL.rotation.y, tArmLy, rate, step);
    armL.rotation.z = damp(armL.rotation.z, tArmLz, rate, step);
    foreL.rotation.x = damp(foreL.rotation.x, tForeLx, rate, step);

    armR.rotation.x = damp(armR.rotation.x, tArmRx, 24, step);
    armR.rotation.z = damp(armR.rotation.z, tArmRz, 24, step);
    foreR.rotation.x = damp(foreR.rotation.x, tForeRx, 24, step);

    const idleBreath = Math.sin(time * 2.0) * 0.009 * (1 - smoothMv * 0.65);
    rig.position.y = damp(rig.position.y, tBob + idleBreath - landDip, 22, step);
    torso.rotation.x = damp(torso.rotation.x, tLean + landDip * 0.45, 16, step);
    torso.rotation.z = damp(torso.rotation.z, tRoll, 14, step);
    torso.rotation.y = damp(torso.rotation.y, -strafe * 0.12 * smoothMv, 12, step);

    head.rotation.x = damp(head.rotation.x, pitch * 0.36 - tLean * 0.5, 20, step);
    head.rotation.y = damp(head.rotation.y, Math.sin(time * 0.7) * 0.03 * (1 - smoothMv) + strafe * 0.1 * smoothMv, 10, step);

    gunMount.rotation.x = pitch;
    gunMount.position.y = 0.28 - flash * 0.026;
    gunMount.position.z = 0.28 - flash * 0.065;
  }

  function flashFire(type) {
    flash = 1;
    if (type) curWeapon = type;
  }

  function triggerLand(strength = 1) {
    landDip = Math.min(0.14, 0.05 + strength * 0.06);
  }

  function getMuzzle(type, out) {
    root.updateMatrixWorld(true);
    return out.setFromMatrixPosition((type === 'rocket' ? rocketMuzzle : gunMuzzle).matrixWorld);
  }

  function getGrappleHand(out) {
    root.updateMatrixWorld(true);
    return out.setFromMatrixPosition(leftHand.matrixWorld);
  }

  function dispose() {
    for (const mat of owned) if (mat && mat.dispose) mat.dispose();
    root.removeFromParent();
  }

  update(0, { time: 0 });
  return { root, rig, head, gunMount, P, update, flashFire, triggerLand, getMuzzle, getGrappleHand, dispose };
}
