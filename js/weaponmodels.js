// High-Craft Procedural 3D Weapons, BO3/BO4 Zombies Specialists & Articulated 5-Finger FPS Hands.
// Built with beveled ExtrudeGeometry silhouettes, LatheGeometry turned barrels/canisters,
// CatmullRomCurve3 TubeGeometry cables/hoses, vertex-sculpted skull anatomy, and cached PBR CanvasTextures.
import * as THREE from 'three';

const TEX_CACHE = new Map();
function cachedTex(key, w, h, draw) {
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  TEX_CACHE.set(key, tex);
  return tex;
}

// ---------- Procedural PBR Surface Textures (cached once, zero leaks) ----------
function makeGunmetalTex() {
  return cachedTex('gunmetal', 256, 256, (g, w, h) => {
    g.fillStyle = '#3c434f';
    g.fillRect(0, 0, w, h);
    // Fine brushed metal streaks
    for (let y = 0; y < h; y += 2) {
      const v = 56 + ((y * 17) % 16);
      g.fillStyle = `rgba(${v},${v + 5},${v + 12},0.32)`;
      g.fillRect(0, y, w, 1);
    }
    // Machined panel seams + recessed hex rivets + subtle edge wear
    g.strokeStyle = '#1b1f26';
    g.lineWidth = 3;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.beginPath(); g.moveTo(10, 128); g.lineTo(w - 10, 128); g.stroke();
    g.strokeStyle = 'rgba(220,232,248,0.18)';
    g.lineWidth = 1.5;
    g.strokeRect(12, 12, w - 24, h - 24);
    for (const [rx, ry] of [[24, 24], [232, 24], [24, 114], [232, 114], [24, 142], [232, 142], [24, 232], [232, 232]]) {
      g.beginPath(); g.arc(rx, ry, 4.5, 0, Math.PI * 2);
      g.fillStyle = '#1d222b'; g.fill();
      g.strokeStyle = 'rgba(200,215,235,0.28)'; g.lineWidth = 1; g.stroke();
    }
    // Crisp technical stencil markings
    g.fillStyle = 'rgba(235,232,222,0.42)';
    g.font = '700 13px monospace';
    g.fillText('D-07 // MK-IV', 28, 56);
    g.fillRect(28, 66, 62, 3);
    g.fillStyle = 'rgba(233,245,66,0.55)';
    g.fillRect(184, 46, 36, 12);
  });
}

function makeGripTex() {
  return cachedTex('grip', 128, 128, (g, w, h) => {
    g.fillStyle = '#20242b';
    g.fillRect(0, 0, w, h);
    // Tactical diamond polymer knurling
    g.strokeStyle = '#12151a';
    g.lineWidth = 2;
    for (let i = -h; i < w + h; i += 10) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let y = 4; y < h; y += 10) for (let x = 4; x < w; x += 10) g.fillRect(x, y, 2, 2);
  });
}

function makeBoneTex() {
  return cachedTex('bone', 256, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ebe0c8');
    grad.addColorStop(0.55, '#d6c6a5');
    grad.addColorStop(1, '#9e8d70');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // Aged bone mottling & dark hairline cranial sutures
    for (let i = 0; i < 480; i++) {
      const x = (i * 73) % w, y = (i * 139) % h;
      g.fillStyle = i % 2 === 0 ? 'rgba(85,68,48,0.08)' : 'rgba(255,248,232,0.07)';
      g.fillRect(x, y, 5 + (i % 9), 3 + (i % 7));
    }
    g.strokeStyle = 'rgba(46,35,24,0.62)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(128, 0); g.lineTo(120, 44); g.lineTo(134, 88); g.lineTo(122, 134); g.lineTo(132, 182);
    g.moveTo(40, 90); g.lineTo(78, 104); g.lineTo(106, 94);
    g.moveTo(216, 90); g.lineTo(178, 104); g.lineTo(150, 94);
    g.stroke();
    // Faint glowing ancient Keeper sigils etched into forehead
    g.strokeStyle = 'rgba(72, 245, 162, 0.72)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(128, 36); g.lineTo(144, 62); g.lineTo(128, 86); g.lineTo(112, 62); g.closePath();
    g.moveTo(128, 44); g.lineTo(128, 78);
    g.moveTo(96, 62); g.lineTo(106, 62);
    g.moveTo(150, 62); g.lineTo(160, 62);
    g.stroke();
  });
}

function makeRuneRingTex() {
  return cachedTex('runering', 512, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#5effb0';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 8); g.lineTo(w, 8); g.moveTo(0, h - 8); g.lineTo(w, h - 8); g.stroke();
    g.fillStyle = '#8affc8';
    g.strokeStyle = '#5effb0';
    g.lineWidth = 2.5;
    // Repeating geometric Keeper runes around the levitating ring
    for (let x = 16; x < w; x += 32) {
      g.beginPath();
      if ((x / 32) % 3 === 0) {
        g.moveTo(x, 16); g.lineTo(x + 10, 32); g.lineTo(x, 48); g.lineTo(x - 10, 32); g.closePath();
      } else if ((x / 32) % 3 === 1) {
        g.moveTo(x - 8, 18); g.lineTo(x + 8, 18); g.lineTo(x, 46); g.closePath();
      } else {
        g.moveTo(x, 16); g.lineTo(x, 48); g.moveTo(x - 8, 28); g.lineTo(x + 8, 36);
      }
      g.stroke();
    }
  });
}

function makeChakramTex() {
  return cachedTex('chakram', 256, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#f2c15a');
    grad.addColorStop(0.5, '#c88c28');
    grad.addColorStop(1, '#8a5812');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // Ornate Greek/Atlantean meander engraving
    g.strokeStyle = '#472a08';
    g.lineWidth = 5;
    for (let y = 24; y < h; y += 64) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      for (let x = 12; x < w; x += 48) {
        g.strokeRect(x, y + 8, 32, 32);
        g.strokeRect(x + 8, y + 16, 16, 16);
      }
    }
    // Glowing amber enchantment vein
    g.strokeStyle = '#fff0a8';
    g.lineWidth = 2.5;
    for (let y = 56; y < h; y += 64) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
  });
}

function makeFuelTankTex() {
  return cachedTex('fueltank', 256, 256, (g, w, h) => {
    g.fillStyle = '#9c361d';
    g.fillRect(0, 0, w, h);
    // Hazard yellow/black chevron band around tank belly
    g.fillStyle = '#f2b824';
    g.fillRect(0, 96, w, 46);
    g.fillStyle = '#16181c';
    for (let x = -48; x < w + 48; x += 36) {
      g.beginPath(); g.moveTo(x, 142); g.lineTo(x + 18, 142); g.lineTo(x + 36, 96); g.lineTo(x + 18, 96); g.closePath(); g.fill();
    }
    // Brass straps + welded seam
    g.fillStyle = '#c48a34';
    g.fillRect(0, 26, w, 16);
    g.fillRect(0, 212, w, 16);
    // Analog white PSI pressure gauge printed on tank face
    g.beginPath(); g.arc(128, 66, 20, 0, Math.PI * 2); g.fillStyle = '#f5efe2'; g.fill();
    g.strokeStyle = '#181a1f'; g.lineWidth = 4; g.stroke();
    g.beginPath(); g.moveTo(128, 66); g.lineTo(140, 56); g.strokeStyle = '#e03535'; g.lineWidth = 3; g.stroke();
    // Stencil
    g.fillStyle = '#f5efe2';
    g.font = '800 18px monospace';
    g.textAlign = 'center';
    g.fillText('NAPALM-115', 128, 184);
  });
}

function makeHoloReticleTex(color = '#38f0ff') {
  return cachedTex('holo_' + color, 128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = 4;
    // Crisp glowing reflex ring + ticks + center dot
    g.beginPath(); g.arc(64, 64, 34, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(64, 16); g.lineTo(64, 34);
    g.moveTo(64, 94); g.lineTo(64, 112);
    g.moveTo(16, 64); g.lineTo(34, 64);
    g.moveTo(94, 64); g.lineTo(112, 64);
    g.stroke();
    g.beginPath(); g.arc(64, 64, 5, 0, Math.PI * 2); g.fill();
  });
}

// ---------- Geometry Helpers (Extrude / Lathe / Tube) ----------
// Extrude a 2D side-profile (Z = forward-back, Y = up-down) centered along X (thickness `width`)
function extrudeProfile(pts, width, bevel = 0.004) {
  const shape = new THREE.Shape();
  pts.forEach(([z, y], i) => (i === 0 ? shape.moveTo(z, y) : shape.lineTo(z, y)));
  shape.closePath();
  const safeBevel = bevel > 0 ? Math.min(bevel, width * 0.18) : 0;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: safeBevel > 0,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 2,
  });
  // Center extrusion along Z first, then rotate +90° around Y so shape's +X maps to -Z (forward)!
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Lathe profile along the Z axis (pairs of [radius, zCoord]).
// Automatically orders points by increasing zCoord and caps ends so normals ALWAYS face outward (never hollow!)
// and rotateX(+PI/2) maps y -> +z verbatim (negative z = forward toward muzzle, positive z = back toward shoulder).
function latheZ(pairs, segs = 20, capEnds = true) {
  const ordered = pairs[0][1] <= pairs[pairs.length - 1][1] ? [...pairs] : [...pairs].reverse();
  if (capEnds) {
    if (ordered[0][0] > 0.002) ordered.unshift([0.0005, ordered[0][1]]);
    if (ordered[ordered.length - 1][0] > 0.002) ordered.push([0.0005, ordered[ordered.length - 1][1]]);
  }
  const pts = ordered.map(([r, z]) => new THREE.Vector2(Math.max(0.0005, r), z));
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Lathe profile along the Y axis (pairs of [radius, yCoord]), guaranteed outward-facing solid normals!
function latheY(pairs, segs = 20, capEnds = true) {
  const ordered = pairs[0][1] <= pairs[pairs.length - 1][1] ? [...pairs] : [...pairs].reverse();
  if (capEnds) {
    if (ordered[0][0] > 0.002) ordered.unshift([0.0005, ordered[0][1]]);
    if (ordered[ordered.length - 1][0] > 0.002) ordered.push([0.0005, ordered[ordered.length - 1][1]]);
  }
  const pts = ordered.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  return geo;
}

function tubeCable(pts, radius = 0.006, segs = 16) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return new THREE.TubeGeometry(curve, segs, radius, 8, false);
}

function addMesh(parent, geo, mat, pos = null, rot = null, scale = null) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) {
    if (typeof scale === 'number') m.scale.setScalar(scale);
    else m.scale.set(scale[0], scale[1], scale[2]);
  }
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

// ---------- Shared Material Library for Hero Weapons & Specialists ----------
export function createWeaponMaterials(accentHex = 0x2f7df6, sleeveHex = 0x2c3b4f) {
  const gunTex = makeGunmetalTex();
  const gripTex = makeGripTex();
  return {
    receiver: new THREE.MeshStandardMaterial({ map: gunTex, color: 0xe6edf5, roughness: 0.34, metalness: 0.62 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x28303b, roughness: 0.42, metalness: 0.52 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa5b4, roughness: 0.24, metalness: 0.88 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd0d8e2, roughness: 0.16, metalness: 0.94 }),
    grip: new THREE.MeshStandardMaterial({ map: gripTex, color: 0xd0d4dc, roughness: 0.84, metalness: 0.1 }),
    accent: new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.32, metalness: 0.3 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xd98945, roughness: 0.28, metalness: 0.82 }),
    coil: new THREE.MeshStandardMaterial({ color: 0xf0aa42, roughness: 0.22, metalness: 0.65, emissive: 0xffa62b, emissiveIntensity: 0.45 }),
    shellRed: new THREE.MeshStandardMaterial({ color: 0xc93232, roughness: 0.42, metalness: 0.15 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4b5744, roughness: 0.58, metalness: 0.22 }),
    warheadRed: new THREE.MeshStandardMaterial({ color: 0xd93b3b, roughness: 0.38, metalness: 0.32 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xaad8ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32 }),
    holoCyan: new THREE.MeshBasicMaterial({ map: makeHoloReticleTex('#4cf2ff'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    holoLime: new THREE.MeshBasicMaterial({ map: makeHoloReticleTex('#b6ff42'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    holoAmber: new THREE.MeshBasicMaterial({ map: makeHoloReticleTex('#ffc242'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    // Articulated Hand Materials
    sleeve: new THREE.MeshStandardMaterial({ color: sleeveHex, roughness: 0.72, metalness: 0.08 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.74, metalness: 0.14 }),
    glovePad: new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.45, metalness: 0.46 }),
    wristLed: new THREE.MeshBasicMaterial({ color: 0x4cf2ff }),
    // Specialist Hero Materials
    arcBlue: new THREE.MeshStandardMaterial({ color: 0x70c8ff, roughness: 0.18, metalness: 0.2, emissive: 0x2890ff, emissiveIntensity: 1.15 }),
    arcGlass: new THREE.MeshStandardMaterial({ color: 0x8ce2ff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.38 }),
    bone: new THREE.MeshStandardMaterial({ map: makeBoneTex(), color: 0xf4ecdc, roughness: 0.56, metalness: 0.06 }),
    teeth: new THREE.MeshStandardMaterial({ color: 0xefe5ce, roughness: 0.35, metalness: 0.05 }),
    skullGlow: new THREE.MeshStandardMaterial({ color: 0x62ffb2, roughness: 0.15, emissive: 0x26e68a, emissiveIntensity: 1.4 }),
    runeRing: new THREE.MeshBasicMaterial({ map: makeRuneRingTex(), transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
    gold: new THREE.MeshStandardMaterial({ map: makeChakramTex(), color: 0xffe29a, roughness: 0.24, metalness: 0.88, emissive: 0x6e4308, emissiveIntensity: 0.22 }),
    bladeEdge: new THREE.MeshStandardMaterial({ color: 0xdde5ef, roughness: 0.16, metalness: 0.94 }),
    rubyGlow: new THREE.MeshStandardMaterial({ color: 0xff7c38, roughness: 0.18, emissive: 0xff521a, emissiveIntensity: 1.1 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc98a3a, roughness: 0.32, metalness: 0.78 }),
    fuelTank: new THREE.MeshStandardMaterial({ map: makeFuelTankTex(), color: 0xffffff, roughness: 0.42, metalness: 0.45 }),
    flameOuter: new THREE.MeshStandardMaterial({ color: 0xff8a24, roughness: 0.1, emissive: 0xff5512, emissiveIntensity: 1.6, transparent: true, opacity: 0.88 }),
    flameCore: new THREE.MeshBasicMaterial({ color: 0x7ce6ff }),
    emberVent: new THREE.MeshStandardMaterial({ color: 0xff6b1c, roughness: 0.3, emissive: 0xff4508, emissiveIntensity: 0.9 }),
  };
}

// ---------- Articulated 5-Fingered Gloved Tactical Hand ----------
export function buildArticulatedHand(isLeft, mats) {
  const g = new THREE.Group();
  const s = isLeft ? -1 : 1;

  // Contoured tapered palm (ExtrudeGeometry)
  const palmGeo = extrudeProfile([
    [-0.044, -0.022], [0.038, -0.020], [0.046, 0.008], [0.026, 0.026], [-0.036, 0.024], [-0.048, 0.002],
  ], 0.056, 0.006);
  addMesh(g, palmGeo, mats.glove);

  // Molded carbon-fiber dorsal knuckle armor plate
  const knuckleGeo = extrudeProfile([
    [-0.012, 0.021], [0.034, 0.020], [0.038, 0.031], [0.002, 0.034], [-0.016, 0.028],
  ], 0.058, 0.004);
  addMesh(g, knuckleGeo, mats.glovePad);

  // 4 individually posed segmented fingers curling naturally around grip/forend!
  const seg1Geo = new THREE.CapsuleGeometry(0.0078, 0.022, 4, 8);
  const seg2Geo = new THREE.CapsuleGeometry(0.0068, 0.018, 4, 8);
  const fingerX = [-0.022, -0.007, 0.008, 0.022];
  const fingerScale = [0.95, 1.05, 1.0, 0.84];
  for (let i = 0; i < 4; i++) {
    const fGroup = new THREE.Group();
    fGroup.position.set(fingerX[i], 0.004, -0.044);
    fGroup.rotation.set(0.62 + i * 0.04, 0, 0);
    const p1 = addMesh(fGroup, seg1Geo, mats.glove, [0, -0.014 * fingerScale[i], 0], null, [1, fingerScale[i], 1]);
    // Armored finger knuckle pad
    addMesh(fGroup, new THREE.BoxGeometry(0.013, 0.008, 0.011), mats.glovePad, [0, -0.006, -0.006]);
    const tip = new THREE.Group();
    tip.position.set(0, -0.026 * fingerScale[i], 0);
    tip.rotation.set(0.82, 0, 0);
    addMesh(tip, seg2Geo, mats.glove, [0, -0.012 * fingerScale[i], 0], null, [1, fingerScale[i], 1]);
    fGroup.add(tip);
    g.add(fGroup);
    void p1;
  }

  // Opposable articulated 2-segment thumb wrapped cleanly along side!
  const thumb = new THREE.Group();
  thumb.position.set(-s * 0.032, 0.006, -0.012);
  thumb.rotation.set(0.42, s * 0.48, -s * 0.36);
  addMesh(thumb, seg1Geo, mats.glove, [0, 0.012, -0.014], [Math.PI / 2, 0, 0]);
  addMesh(thumb, seg2Geo, mats.glove, [-s * 0.004, 0.016, -0.034], [Math.PI / 2 + 0.35, 0, 0]);
  g.add(thumb);

  // Turned wrist collar + operator accent ring + tactical wrist chrono display on left forearm!
  const cuffGeo = latheZ([[0.032, 0.034], [0.040, 0.044], [0.042, 0.068], [0.036, 0.076]], 16);
  addMesh(g, cuffGeo, mats.darkMetal);
  addMesh(g, latheZ([[0.043, 0.048], [0.044, 0.064]], 16), mats.accent);

  // Tapered ballistic forearm sleeve extending BACKWARD (+Z) & angled cleanly toward each shoulder!
  const sleeveGeo = latheZ([[0.038, 0.068], [0.046, 0.16], [0.054, 0.38]], 14);
  const sleeve = addMesh(g, sleeveGeo, mats.sleeve, [s * 0.014, -0.016, 0], [0.18, isLeft ? -0.34 : 0.22, 0]);
  if (isLeft) {
    // Sleek holographic wrist telemetry strip mounted cleanly on top of left wrist
    addMesh(sleeve, new THREE.BoxGeometry(0.030, 0.008, 0.044), mats.darkMetal, [0, 0.042, 0.105]);
    addMesh(sleeve, new THREE.PlaneGeometry(0.022, 0.034), mats.wristLed, [0, 0.047, 0.105], [-Math.PI / 2, 0, 0]);
  }
  return g;
}

// ---------- 1. PULSE RIFLE (Sculpted Beveled Carbine + Holo Reflex + Reciprocating Bolt!) ----------
export function buildPulseRifle(mats) {
  const g = new THREE.Group();
  // Contoured beveled upper + lower receiver
  const recGeo = extrudeProfile([
    [-0.14, -0.028], [0.12, -0.028], [0.17, -0.012], [0.22, -0.006],
    [0.22, 0.036], [0.15, 0.048], [-0.11, 0.048], [-0.16, 0.026],
  ], 0.052, 0.006);
  addMesh(g, recGeo, mats.receiver);

  // Top beveled picatinny rail teeth
  for (let z = -0.17; z <= 0.10; z += 0.024) {
    addMesh(g, new THREE.BoxGeometry(0.022, 0.009, 0.013), mats.darkMetal, [0, 0.054, z]);
  }

  // Vented tactical M-LOK handguard shroud + accent trim stripe
  const shGeo = extrudeProfile([
    [0.06, -0.026], [0.27, -0.022], [0.29, 0.008], [0.26, 0.042], [0.06, 0.042],
  ], 0.058, 0.005);
  addMesh(g, shGeo, mats.darkMetal);
  addMesh(g, new THREE.BoxGeometry(0.064, 0.012, 0.19), mats.accent, [0, 0.024, -0.155]);
  // Cooling vent slots along barrel shroud
  for (let z = -0.24; z <= -0.10; z += 0.032) {
    addMesh(g, new THREE.BoxGeometry(0.065, 0.014, 0.016), mats.steel, [0, -0.002, z]);
  }

  // Precision lathe-turned fluted barrel + slotted compensator muzzle brake!
  const barrelGeo = latheZ([
    [0.013, -0.24], [0.013, -0.34], [0.018, -0.345], [0.020, -0.375],
    [0.016, -0.382], [0.021, -0.395], [0.014, -0.405],
  ], 18);
  addMesh(g, barrelGeo, mats.steel, [0, 0.012, 0]);
  // Inner bore dark hole
  addMesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.01, 12), mats.darkMetal, [0, 0.012, -0.403], [Math.PI / 2, 0, 0]);

  // Animated reciprocating chrome bolt carrier inside side ejection port!
  const bolt = addMesh(g, new THREE.BoxGeometry(0.012, 0.016, 0.068), mats.chrome, [0.028, 0.022, -0.015]);
  addMesh(g, new THREE.BoxGeometry(0.012, 0.020, 0.072), mats.darkMetal, [0.024, 0.022, -0.015]);

  // Contoured ergonomic pistol grip + trigger guard + curved trigger
  const gripGeo = extrudeProfile([
    [-0.10, -0.026], [-0.04, -0.026], [-0.072, -0.132], [-0.125, -0.125],
  ], 0.036, 0.005);
  addMesh(g, gripGeo, mats.grip);
  addMesh(g, tubeCable([[0, -0.024, 0.04], [0, -0.056, 0.028], [0, -0.056, -0.026], [0, -0.024, -0.036]], 0.0045, 10), mats.darkMetal);
  addMesh(g, tubeCable([[0, -0.025, 0.012], [0, -0.044, 0.018]], 0.0035, 6), mats.steel);

  // Angled curved magazine with brass bullet window!
  const magGeo = extrudeProfile([
    [0.02, -0.026], [0.082, -0.026], [0.106, -0.128], [0.052, -0.138],
  ], 0.032, 0.004);
  addMesh(g, magGeo, mats.darkMetal);
  addMesh(g, new THREE.BoxGeometry(0.036, 0.056, 0.018), mats.copper, [0, -0.084, -0.068], [-0.22, 0, 0]);

  // Angled tactical foregrip
  const fgGeo = extrudeProfile([[0.12, -0.024], [0.19, -0.024], [0.16, -0.066], [0.11, -0.058]], 0.028, 0.004);
  addMesh(g, fgGeo, mats.grip);

  // Holographic Reflex Optic Housing + real glowing reticle glass!
  const opticFrame = extrudeProfile([
    [-0.04, 0.056], [0.045, 0.056], [0.055, 0.095], [0.032, 0.108],
    [-0.028, 0.108], [-0.048, 0.092],
  ], 0.042, 0.003);
  addMesh(g, opticFrame, mats.darkMetal);
  addMesh(g, new THREE.PlaneGeometry(0.034, 0.032), mats.glass, [0, 0.084, -0.005]);
  addMesh(g, new THREE.PlaneGeometry(0.026, 0.026), mats.holoCyan, [0, 0.084, -0.004]);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.012, -0.42);
  g.add(muzzle);
  return { group: g, muzzle, anim: { bolt } };
}

// ---------- 2. SCATTERGUN (Twin Choke Barrels + Perforated Heat Shield + 12-Gauge Side Saddle + Ribbed Pump!) ----------
export function buildScattergun(mats) {
  const g = new THREE.Group();
  // Heavy contoured combat shotgun receiver
  const recGeo = extrudeProfile([
    [-0.14, -0.036], [0.09, -0.036], [0.12, 0.032], [0.09, 0.046], [-0.12, 0.046], [-0.16, 0.012],
  ], 0.068, 0.006);
  addMesh(g, recGeo, mats.receiver);

  // Twin precision lathe-turned barrels with flared tactical choke rings
  const bGeo = latheZ([
    [0.017, -0.08], [0.017, -0.37], [0.022, -0.382], [0.022, -0.412], [0.017, -0.422],
  ], 18);
  addMesh(g, bGeo, mats.steel, [-0.020, 0.022, 0]);
  addMesh(g, bGeo, mats.steel, [ 0.020, 0.022, 0]);
  // Under-barrel tubular magazine with knurled endcap
  addMesh(g, latheZ([[0.016, -0.08], [0.016, -0.35], [0.019, -0.365], [0.012, -0.378]], 14), mats.darkMetal, [0, -0.014, 0]);

  // Perforated steel heat shield bridging top of barrels
  addMesh(g, new THREE.BoxGeometry(0.064, 0.014, 0.24), mats.darkMetal, [0, 0.041, -0.22]);
  for (let z = -0.32; z <= -0.12; z += 0.028) {
    addMesh(g, new THREE.CylinderGeometry(0.006, 0.006, 0.016, 8), mats.chrome, [-0.016, 0.042, z]);
    addMesh(g, new THREE.CylinderGeometry(0.006, 0.006, 0.016, 8), mats.chrome, [ 0.016, 0.042, z]);
  }

  // Side-saddle carrier holding 5 detailed red & brass 12-gauge shotgun shells!
  addMesh(g, new THREE.BoxGeometry(0.012, 0.034, 0.135), mats.darkMetal, [-0.040, 0.004, 0.01]);
  const shellBody = new THREE.CylinderGeometry(0.0085, 0.0085, 0.038, 10);
  const shellBrass = new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10);
  for (let i = 0; i < 5; i++) {
    const sz = -0.044 + i * 0.026;
    addMesh(g, shellBody, mats.shellRed, [-0.046, 0.008, sz]);
    addMesh(g, shellBrass, mats.brass, [-0.046, -0.013, sz]);
  }

  // Animated ribbed ergonomic pump forend!
  const pump = new THREE.Group();
  pump.position.set(0, -0.018, -0.21);
  const pumpCore = latheZ([
    [0.028, 0.085], [0.034, 0.065], [0.034, -0.065], [0.028, -0.085],
  ], 14);
  addMesh(pump, pumpCore, mats.accent, null, null, [1.25, 0.92, 1]);
  for (let z = -0.055; z <= 0.055; z += 0.018) {
    addMesh(pump, new THREE.TorusGeometry(0.033, 0.0038, 6, 16), mats.grip, [0, 0, z], null, [1.22, 0.92, 1]);
  }
  g.add(pump);

  // Swept ergonomic shotgun grip + ghost-ring iron sights
  const gripGeo = extrudeProfile([
    [-0.12, -0.028], [-0.05, -0.028], [-0.11, -0.128], [-0.168, -0.112],
  ], 0.042, 0.006);
  addMesh(g, gripGeo, mats.grip);
  addMesh(g, new THREE.TorusGeometry(0.013, 0.0032, 8, 16), mats.darkMetal, [0, 0.064, 0.075]);
  addMesh(g, new THREE.BoxGeometry(0.005, 0.016, 0.010), mats.accent, [0, 0.052, -0.39]);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.022, -0.44);
  g.add(muzzle);
  return { group: g, muzzle, anim: { pump } };
}

// ---------- 3. VECTOR SMG (Iconic Kriss Angled Recoil Housing + Ported Suppressor + Micro Holo!) ----------
export function buildVectorSMG(mats) {
  const g = new THREE.Group();
  // Iconic Kriss Vector L-shaped angular receiver housing!
  const recGeo = extrudeProfile([
    [-0.11, -0.015], [0.01, -0.015], [0.045, -0.095], [0.115, -0.088],
    [0.145, 0.032], [0.11, 0.046], [-0.11, 0.046], [-0.13, 0.020],
  ], 0.048, 0.005);
  addMesh(g, recGeo, mats.receiver);
  // Crisp accent cheek/side slash
  addMesh(g, extrudeProfile([[0.01, 0.016], [0.135, 0.016], [0.125, 0.036], [0.02, 0.036]], 0.054, 0.002), mats.accent);

  // Turned stepped ported suppressor!
  const supGeo = latheZ([
    [0.016, -0.13], [0.022, -0.145], [0.022, -0.27], [0.018, -0.285], [0.014, -0.295],
  ], 18);
  addMesh(g, supGeo, mats.darkMetal, [0, 0.004, 0]);
  addMesh(g, new THREE.TorusGeometry(0.022, 0.003, 6, 16), mats.steel, [0, 0.004, -0.165]);
  addMesh(g, new THREE.TorusGeometry(0.022, 0.003, 6, 16), mats.steel, [0, 0.004, -0.255]);

  // Canted extended stick magazine emerging from Vector magwell
  const magGeo = extrudeProfile([
    [0.052, -0.085], [0.092, -0.085], [0.125, -0.215], [0.086, -0.222],
  ], 0.026, 0.003);
  addMesh(g, magGeo, mats.darkMetal);
  addMesh(g, new THREE.BoxGeometry(0.030, 0.018, 0.044), mats.accent, [0, -0.215, -0.105], [-0.22, 0, 0]);

  // Side-mounted tactical laser module + glowing emitter lens
  addMesh(g, new THREE.BoxGeometry(0.022, 0.020, 0.074), mats.darkMetal, [-0.034, 0.010, -0.085]);
  addMesh(g, new THREE.CylinderGeometry(0.005, 0.005, 0.008, 10), mats.holoLime, [-0.034, 0.010, -0.123], [Math.PI / 2, 0, 0]);

  // Compact vertical grip + folding trigger guard
  const gripGeo = extrudeProfile([[-0.095, -0.014], [-0.045, -0.014], [-0.068, -0.112], [-0.112, -0.106]], 0.034, 0.005);
  addMesh(g, gripGeo, mats.grip);

  // Compact micro reflex sight with glowing lime chevron
  addMesh(g, new THREE.BoxGeometry(0.034, 0.012, 0.056), mats.darkMetal, [0, 0.054, -0.01]);
  addMesh(g, new THREE.TorusGeometry(0.018, 0.0036, 8, 20), mats.darkMetal, [0, 0.076, -0.01]);
  addMesh(g, new THREE.PlaneGeometry(0.024, 0.024), mats.holoLime, [0, 0.076, -0.008]);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.004, -0.31);
  g.add(muzzle);
  return { group: g, muzzle, anim: {} };
}

// ---------- 4. RAILGUN (Twin Cantilevered Accelerator Blades + 6 Copper Coils + Braided Power Cables + Dorsal Capacitor!) ----------
export function buildRailgun(mats) {
  const g = new THREE.Group();
  // Heavy angular bullpup chassis
  const chassisGeo = extrudeProfile([
    [-0.14, -0.036], [0.10, -0.036], [0.14, -0.018], [0.14, 0.044],
    [0.06, 0.058], [-0.12, 0.058], [-0.16, 0.024],
  ], 0.064, 0.006);
  addMesh(g, chassisGeo, mats.receiver);

  // Twin sculpted magnetic accelerator rail blades with open central plasma gap!
  const bladeGeo = extrudeProfile([
    [0.10, -0.012], [0.47, -0.006], [0.50, 0.008], [0.46, 0.018], [0.10, 0.024],
  ], 0.016, 0.003);
  addMesh(g, bladeGeo, mats.steel, [-0.024, 0.026, 0]);
  addMesh(g, bladeGeo, mats.steel, [ 0.024, 0.026, 0]);
  // Lower mirror rail blades
  addMesh(g, bladeGeo, mats.darkMetal, [-0.024, -0.014, 0]);
  addMesh(g, bladeGeo, mats.darkMetal, [ 0.024, -0.014, 0]);

  // Central glowing plasma accelerator core rod (scales & brightens on charge!)
  const plasmaCore = addMesh(g, new THREE.CylinderGeometry(0.006, 0.006, 0.38, 10), mats.coil, [0, 0.010, -0.29], [Math.PI / 2, 0, 0]);

  // 6 Lathe-turned copper electromagnetic induction rings spanning the twin rails
  const coilRings = [];
  const ringGeo = new THREE.TorusGeometry(0.034, 0.006, 8, 20);
  for (let i = 0; i < 6; i++) {
    const z = -0.15 - i * 0.058;
    const m = addMesh(g, ringGeo, mats.coil, [0, 0.010, z], null, [1.05, 0.85, 1]);
    coilRings.push(m);
    // Steel clamp collar around each coil
    addMesh(g, new THREE.BoxGeometry(0.082, 0.010, 0.012), mats.darkMetal, [0, 0.044, z]);
  }

  // Braided high-voltage copper power cables curving from chassis capacitor into the accelerator rails!
  addMesh(g, tubeCable([[-0.036, 0.026, 0.03], [-0.056, -0.004, -0.05], [-0.042, 0.008, -0.16]], 0.0065, 14), mats.copper);
  addMesh(g, tubeCable([[ 0.036, 0.026, 0.03], [ 0.056, -0.004, -0.05], [ 0.042, 0.008, -0.16]], 0.0065, 14), mats.copper);

  // Dorsal high-voltage capacitor battery drum with glowing charge bars
  addMesh(g, latheZ([[0.022, 0.09], [0.026, 0.07], [0.026, -0.05], [0.022, -0.07]], 14), mats.darkMetal, [0, 0.068, 0.01]);
  addMesh(g, new THREE.BoxGeometry(0.012, 0.012, 0.10), mats.coil, [-0.025, 0.070, 0.01]);
  addMesh(g, new THREE.BoxGeometry(0.012, 0.012, 0.10), mats.coil, [ 0.025, 0.070, 0.01]);

  // Precision sniper holographic scope pod + glowing amber reticle
  addMesh(g, latheZ([[0.018, 0.06], [0.024, 0.04], [0.024, -0.07], [0.028, -0.11]], 16), mats.darkMetal, [0, 0.098, -0.02]);
  addMesh(g, new THREE.PlaneGeometry(0.032, 0.032), mats.holoAmber, [0, 0.098, -0.02]);

  // Sculpted pistol grip
  const gripGeo = extrudeProfile([[-0.09, -0.034], [-0.032, -0.034], [-0.066, -0.136], [-0.118, -0.128]], 0.038, 0.005);
  addMesh(g, gripGeo, mats.grip);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.010, -0.52);
  g.add(muzzle);
  return { group: g, muzzle, anim: { plasmaCore, coilRings } };
}

// ---------- 5. ROCKET LAUNCHER (Turned Venturi Tube + Heat Shroud + Visible Finned Warhead + Optic Pod!) ----------
export function buildRocketLauncher(mats) {
  const g = new THREE.Group();
  // Heavy multi-stage lathe-turned launch tube with flared exhaust cone & ribbed muzzle collar
  const tubeGeo = latheZ([
    [0.058, 0.24], [0.048, 0.19], [0.048, -0.31], [0.060, -0.33], [0.060, -0.37], [0.050, -0.38],
  ], 22);
  addMesh(g, tubeGeo, mats.olive, [0.02, 0.02, 0]);

  // Ribbed dark reinforcement bands & accent hazard collar
  for (const z of [0.12, -0.04, -0.22]) {
    addMesh(g, new THREE.TorusGeometry(0.052, 0.007, 8, 22), mats.darkMetal, [0.02, 0.02, z]);
  }
  addMesh(g, new THREE.CylinderGeometry(0.053, 0.053, 0.042, 20), mats.accent, [0.02, 0.02, -0.28], [Math.PI / 2, 0, 0]);

  // Protruding red-nosed finned HE warhead seated cleanly in the muzzle!
  const warheadGeo = latheZ([
    [0.036, -0.32], [0.038, -0.38], [0.032, -0.43], [0.016, -0.47], [0.002, -0.49],
  ], 16);
  addMesh(g, warheadGeo, mats.warheadRed, [0.02, 0.02, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.039, 0.039, 0.016, 16), mats.coil, [0.02, 0.02, -0.385], [Math.PI / 2, 0, 0]);

  // Side-mounted rangefinder optical targeting pod + glowing glass lens
  addMesh(g, extrudeProfile([[-0.06, 0.038], [0.10, 0.038], [0.12, 0.088], [-0.04, 0.088]], 0.038, 0.005), mats.darkMetal, [-0.042, 0.01, -0.04]);
  addMesh(g, new THREE.CylinderGeometry(0.016, 0.016, 0.016, 14), mats.glass, [-0.042, 0.072, -0.155], [Math.PI / 2, 0, 0]);
  addMesh(g, new THREE.PlaneGeometry(0.024, 0.024), mats.holoAmber, [-0.042, 0.072, -0.02]);

  // Dual ergonomic trigger & support grips
  const gripGeo = extrudeProfile([[-0.02, -0.028], [0.035, -0.028], [0.012, -0.122], [-0.038, -0.118]], 0.036, 0.005);
  addMesh(g, gripGeo, mats.grip, [0.02, 0, 0.04]);
  addMesh(g, gripGeo, mats.grip, [0.02, 0, -0.15]);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.02, 0.02, -0.50);
  g.add(muzzle);
  return { group: g, muzzle, anim: {} };
}

// =================================================================================================
// BO3 / BO4 ZOMBIES SPECIALIST HERO PROPS (Shared by BOTH FPS Viewmodel AND 3D Map Pedestals!)
// =================================================================================================

// ---------- 6. RAGNAROK DG-4 (Sculpted Wunderwaffe Gravity Spikes + Element-115 Glass Vials + Claw Blades!) ----------
function buildSingleGravitySpike(mats, isLeft = false) {
  const sp = new THREE.Group();

  // Machined telescoping piston shaft & knurled pommel cap
  const shaftGeo = latheY([
    [0.022, -0.15], [0.018, -0.12], [0.018, 0.08], [0.038, 0.10],
    [0.044, 0.14], [0.036, 0.16],
  ], 18);
  addMesh(sp, shaftGeo, mats.darkMetal);
  addMesh(sp, new THREE.CylinderGeometry(0.021, 0.021, 0.11, 14), mats.grip, [0, -0.03, 0]);
  // Heavy machined brass shock-collar flange
  addMesh(sp, latheY([[0.044, 0.125], [0.052, 0.14], [0.052, 0.162], [0.042, 0.172]], 18), mats.brass);

  // Glowing Element-115 Cyan Containment Vial (inner glowing arc core + outer translucent glass sleeve!)
  const core = addMesh(sp, latheY([[0.016, 0.16], [0.022, 0.22], [0.018, 0.30], [0.008, 0.33]], 14), mats.arcBlue);
  addMesh(sp, new THREE.CylinderGeometry(0.032, 0.032, 0.16, 18, 1, true), mats.arcGlass, [0, 0.24, 0]);
  // Top emitter dome cap + pointed discharge needle
  addMesh(sp, latheY([[0.038, 0.315], [0.030, 0.335], [0.012, 0.375], [0.002, 0.425]], 16), mats.steel);

  // Spinning brass Tesla induction rings orbiting the Element-115 glass core!
  const spinner = new THREE.Group();
  spinner.position.y = 0.24;
  addMesh(spinner, new THREE.TorusGeometry(0.044, 0.0045, 8, 22), mats.brass, [0, 0, 0], [Math.PI / 2 + 0.35, 0, 0]);
  addMesh(spinner, new THREE.TorusGeometry(0.040, 0.004, 8, 22), mats.arcBlue, [0, 0, 0], [Math.PI / 2 - 0.35, 0.8, 0]);
  sp.add(spinner);

  // 3 Sculpted Curved Beveled Steel Claw-Electrodes radiating 120° around the spike head!
  const clawShape = new THREE.Shape();
  clawShape.moveTo(0.032, 0.14);
  clawShape.lineTo(0.058, 0.17);
  clawShape.quadraticCurveTo(0.068, 0.27, 0.042, 0.39);
  clawShape.lineTo(0.030, 0.35);
  clawShape.quadraticCurveTo(0.048, 0.26, 0.040, 0.17);
  clawShape.closePath();
  const clawGeo = new THREE.ExtrudeGeometry(clawShape, {
    depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2,
  });
  clawGeo.translate(0, 0, -0.006);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + (isLeft ? 0.3 : -0.3);
    addMesh(sp, clawGeo, mats.steel, null, [0, a, 0]);
  }

  // Braided curved rubber power cable looping from handle up into the emitter flange
  addMesh(sp, tubeCable([[0.022, -0.06, 0.01], [0.055, 0.04, 0.02], [0.044, 0.14, 0.0]], 0.0055, 14), mats.copper);

  return { group: sp, spinner, core };
}

export function buildRagnarok(mats) {
  const g = new THREE.Group();
  const rSpike = buildSingleGravitySpike(mats, false);
  rSpike.group.position.set(0.0, -0.03, -0.05);
  rSpike.group.rotation.set(-0.32, 0, -0.10);
  const lSpike = buildSingleGravitySpike(mats, true);
  lSpike.group.position.set(-0.42, -0.03, -0.05);
  lSpike.group.rotation.set(-0.32, 0, 0.10);
  g.add(rSpike.group, lSpike.group);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(-0.21, 0.02, -0.32);
  g.add(muzzle);
  return {
    group: g,
    muzzle,
    anim: { ragSpikes: [rSpike.group, lSpike.group], ragSpinners: [rSpike.spinner, lSpike.spinner] },
  };
}

// ---------- 7. SKULL OF NAN SAPWE (Vertex-Sculpted Anatomical Skull + Carved Teeth + 115 Crystals + Keeper Rune Halos!) ----------
export function buildSkullCore(mats) {
  const sk = new THREE.Group();

  // Vertex-sculpted anatomical cranium (deep eye sockets, brow ridge, cheekbones, tapered jaw!)
  const cranGeo = new THREE.SphereGeometry(0.088, 30, 22);
  const pos = cranGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // Elongate cranium slightly back-to-front and taller
    y *= 1.12;
    z *= 1.08;
    // Pinch temples inward
    if (y > -0.01 && y < 0.055 && Math.abs(x) > 0.052 && z < 0.03) x *= 0.86;
    // Taper lower cheek / maxilla inward toward front teeth
    if (y < -0.015) {
      const k = Math.min(1, (-y - 0.015) / 0.075);
      x *= (1 - k * 0.34);
      if (z > 0.02) z *= (1 - k * 0.25);
    }
    // Bulge heavy brow ridge above eyes (front is -Z!)
    if (z < -0.045 && y > 0.018 && y < 0.044 && Math.abs(x) < 0.068) {
      z -= 0.014 * Math.cos((Math.abs(x) / 0.068) * (Math.PI / 2));
    }
    // Carve deep recessed orbital eye sockets on front (-Z)!
    for (const ex of [-0.033, 0.033]) {
      const dEye = Math.hypot(x - ex, (y - 0.004) * 1.15);
      if (z < -0.03 && dEye < 0.028) {
        const push = Math.cos((dEye / 0.028) * (Math.PI / 2));
        z += push * 0.034; // carve inward!
      }
    }
    // Carve triangular nasal cavity
    const dNose = Math.hypot(x * 1.5, (y + 0.024) * 1.1);
    if (z < -0.04 && dNose < 0.018) {
      z += Math.cos((dNose / 0.018) * (Math.PI / 2)) * 0.028;
    }
    // Flare sculpted cheekbones (zygomatic arches) under outer eyes
    if (z < -0.015 && y > -0.036 && y < -0.002 && Math.abs(x) > 0.035) {
      x += Math.sign(x) * 0.010;
      z -= 0.008;
    }
    pos.setXYZ(i, x, y, z);
  }
  cranGeo.computeVertexNormals();
  addMesh(sk, cranGeo, mats.bone, [0, 0.026, 0]);

  // Recessed obsidian socket interiors + fiery glowing Element-115 emerald eye embers!
  for (const ex of [-0.032, 0.032]) {
    addMesh(sk, new THREE.SphereGeometry(0.020, 12, 10), mats.darkMetal, [ex, 0.028, -0.066]);
    addMesh(sk, new THREE.SphereGeometry(0.012, 12, 10), mats.skullGlow, [ex, 0.028, -0.074]);
  }
  // Dark nasal septum void
  addMesh(sk, new THREE.ConeGeometry(0.011, 0.026, 4), mats.darkMetal, [0, 0.002, -0.076]);

  // Upper teeth row (6 individually carved teeth)
  const toothGeo = new THREE.BoxGeometry(0.009, 0.014, 0.008);
  for (let i = 0; i < 6; i++) {
    const a = -0.68 + (i / 5) * 1.36;
    addMesh(sk, toothGeo, mats.teeth, [Math.sin(a) * 0.038, -0.038, -0.042 - Math.cos(a) * 0.034], [0, a, 0]);
  }

  // Articulated Sculpted Mandible (Lower Jaw) + 6 lower teeth (rattles when channeling!)
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.044, -0.018);
  const jawGeo = extrudeProfile([
    [-0.028, 0.026], [0.008, -0.026], [0.056, -0.024], [0.062, 0.002], [0.014, 0.004], [-0.008, 0.032],
  ], 0.074, 0.005);
  addMesh(jawGroup, jawGeo, mats.bone);
  for (let i = 0; i < 6; i++) {
    const a = -0.64 + (i / 5) * 1.28;
    addMesh(jawGroup, toothGeo, mats.teeth, [Math.sin(a) * 0.034, 0.001, -0.022 - Math.cos(a) * 0.032], [0, a, 0]);
  }
  sk.add(jawGroup);

  // Faceted Emerald Element-115 Crystal Cluster erupting from the ritual skull crown!
  const crysGeo = new THREE.ConeGeometry(0.016, 0.078, 5);
  addMesh(sk, crysGeo, mats.skullGlow, [0.026, 0.116, -0.016], [0.18, 0.4, -0.35]);
  addMesh(sk, crysGeo, mats.skullGlow, [0.046, 0.098, -0.028], [0.35, 0.1, -0.68], 0.72);
  addMesh(sk, crysGeo, mats.skullGlow, [-0.022, 0.112, 0.008], [-0.15, 0.8, 0.28], 0.65);

  // Ancient hammered bronze ritual circlet riveted onto the brow
  addMesh(sk, new THREE.TorusGeometry(0.082, 0.006, 8, 26), mats.brass, [0, 0.068, 0.002], [Math.PI / 2 - 0.12, 0, 0]);

  // Dual counter-rotating engraved Keeper-Rune levitation halos!
  const runeOuter = addMesh(sk, new THREE.CylinderGeometry(0.126, 0.126, 0.026, 32, 1, true), mats.runeRing, [0, 0.025, 0], [0.22, 0, 0.18]);
  const runeInner = addMesh(sk, new THREE.CylinderGeometry(0.104, 0.104, 0.018, 28, 1, true), mats.runeRing, [0, 0.025, 0], [-0.28, 0, -0.22]);

  return { group: sk, jaw: jawGroup, runeOuter, runeInner };
}

export function buildSkullOfNanSapwe(mats) {
  const g = new THREE.Group();
  const core = buildSkullCore(mats);
  core.group.position.set(-0.04, 0.025, -0.17);
  // Turn sculpted face into dramatic 3/4 view so glowing eye sockets, carved teeth & jaw face the player!
  core.group.rotation.set(0.06, 2.55, 0);
  g.add(core.group);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(-0.04, 0.04, -0.29);
  g.add(muzzle);
  return {
    group: g,
    muzzle,
    anim: { skullGroup: core.group, skullJaw: core.jaw, runeOuter: core.runeOuter, runeInner: core.runeInner },
  };
}

// ---------- 8. CHAKRAMS OF VENGEANCE (Ornate Atlantean Etched Gold Ring + 8 Sculpted Crescent Scythe Blades!) ----------
export function buildSingleChakram(mats) {
  const ch = new THREE.Group();

  // Lathe-turned sculpted double-beveled golden hoop!
  const rimShape = new THREE.Shape();
  rimShape.absarc(0, 0, 0.108, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.072, 0, Math.PI * 2, true);
  rimShape.holes.push(hole);
  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 32,
  });
  rimGeo.translate(0, 0, -0.006);
  addMesh(ch, rimGeo, mats.gold);

  // Inner glowing enchanted ruby/amber rune channel ring
  addMesh(ch, new THREE.TorusGeometry(0.088, 0.0038, 8, 32), mats.rubyGlow);

  // 8 Razor-Sharp Curved Crescent Scythe Blades forged around the perimeter!
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0.098, -0.010);
  bladeShape.quadraticCurveTo(0.145, -0.006, 0.156, 0.036);
  bladeShape.quadraticCurveTo(0.128, 0.024, 0.098, 0.018);
  bladeShape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.005, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1,
  });
  bladeGeo.translate(0, 0, -0.0025);

  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    addMesh(ch, bladeGeo, mats.bladeEdge, null, [0, 0, a]);
    // Ornate glowing jewel stud at each blade root
    addMesh(ch, new THREE.OctahedronGeometry(0.0075, 0), mats.rubyGlow, [Math.cos(a) * 0.090, Math.sin(a) * 0.090, 0.008]);
    addMesh(ch, new THREE.OctahedronGeometry(0.0075, 0), mats.rubyGlow, [Math.cos(a) * 0.090, Math.sin(a) * 0.090, -0.008]);
  }

  // Crossed leather-wrapped ergonomic inner grip bar
  addMesh(ch, new THREE.CylinderGeometry(0.009, 0.009, 0.148, 10), mats.grip, [0, 0, 0], [0, 0, Math.PI / 2]);
  addMesh(ch, new THREE.SphereGeometry(0.016, 12, 10), mats.gold, [0, 0, 0]);
  addMesh(ch, new THREE.OctahedronGeometry(0.012, 0), mats.rubyGlow, [0, 0, 0.014]);
  addMesh(ch, new THREE.OctahedronGeometry(0.012, 0), mats.rubyGlow, [0, 0, -0.014]);

  return ch;
}

export function buildChakrams(mats) {
  const g = new THREE.Group();
  const rCh = buildSingleChakram(mats);
  rCh.position.set(0.01, -0.01, -0.15);
  rCh.rotation.set(Math.PI / 2 - 0.18, 0, -0.22);
  const lCh = buildSingleChakram(mats);
  lCh.position.set(-0.41, -0.01, -0.15);
  lCh.rotation.set(Math.PI / 2 - 0.18, 0, 0.22);
  g.add(rCh, lCh);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(-0.08, 0.0, -0.34);
  g.add(muzzle);
  return { group: g, muzzle, anim: { chakramSpinners: [rCh, lCh] } };
}

// ---------- 9. HELLFIRE (Heavy Industrial Twin-Tank Flamethrower + Braided Fuel Hoses + Live Dual-Layer Pilot Flame!) ----------
export function buildHellfireCore(mats) {
  const g = new THREE.Group();

  // Cast-iron beveled manifold receiver body
  const bodyGeo = extrudeProfile([
    [-0.12, -0.042], [0.14, -0.042], [0.18, -0.010], [0.16, 0.048], [-0.10, 0.048], [-0.14, 0.014],
  ], 0.082, 0.007);
  addMesh(g, bodyGeo, mats.receiver);

  // Twin Lathe-Turned Domed Pressurized Napalm Fuel Canisters (with PSI gauge & hazard stripe texture!)
  const tankGeo = latheZ([
    [0.004, 0.135], [0.028, 0.125], [0.039, 0.10], [0.039, -0.10],
    [0.028, -0.125], [0.014, -0.138], [0.014, -0.155],
  ], 20);
  addMesh(g, tankGeo, mats.fuelTank, [-0.072, -0.006, -0.02]);
  addMesh(g, tankGeo, mats.fuelTank, [ 0.072, -0.006, -0.02]);
  // Heavy brass mounting clamps & top shutoff valve wheels
  for (const sx of [-0.072, 0.072]) {
    addMesh(g, new THREE.TorusGeometry(0.041, 0.005, 8, 18), mats.brass, [sx, -0.006, 0.055]);
    addMesh(g, new THREE.TorusGeometry(0.041, 0.005, 8, 18), mats.brass, [sx, -0.006, -0.075]);
    addMesh(g, new THREE.TorusGeometry(0.014, 0.0032, 6, 12), mats.warheadRed, [sx, 0.042, 0.055], [Math.PI / 2, 0, 0]);
  }

  // Curved braided copper fuel hoses feeding both tanks into the ignition manifold!
  addMesh(g, tubeCable([[-0.072, -0.006, -0.165], [-0.078, -0.035, -0.22], [-0.025, -0.016, -0.24]], 0.0085, 16), mats.copper);
  addMesh(g, tubeCable([[ 0.072, -0.006, -0.165], [ 0.078, -0.035, -0.22], [ 0.025, -0.016, -0.24]], 0.0085, 16), mats.copper);

  // Heavy perforated stainless flame-projector barrel + inner glowing ember vents!
  const barrelGeo = latheZ([
    [0.032, -0.14], [0.034, -0.40], [0.044, -0.42], [0.044, -0.455], [0.034, -0.468],
  ], 20);
  addMesh(g, barrelGeo, mats.darkMetal, [0, 0.014, 0]);
  // Inner glowing heat-core visible through cooling slots
  const emberCore = addMesh(g, new THREE.CylinderGeometry(0.023, 0.023, 0.26, 14), mats.emberVent, [0, 0.014, -0.28], [Math.PI / 2, 0, 0]);
  for (let z = -0.38; z <= -0.19; z += 0.034) {
    addMesh(g, new THREE.TorusGeometry(0.035, 0.0042, 6, 18), mats.steel, [0, 0.014, z]);
  }

  // Brass striker igniter fork + live dual-layer flickering blue-core / orange-tip pilot flame!
  addMesh(g, tubeCable([[0, -0.022, -0.38], [0, -0.028, -0.48], [0, 0.012, -0.495]], 0.0055, 12), mats.brass);
  const pilotGroup = new THREE.Group();
  pilotGroup.position.set(0, 0.028, -0.495);
  const flameOuterGeo = new THREE.ConeGeometry(0.018, 0.052, 10);
  const flameCoreGeo = new THREE.ConeGeometry(0.009, 0.028, 8);
  addMesh(pilotGroup, flameOuterGeo, mats.flameOuter, [0, 0.018, 0]);
  addMesh(pilotGroup, flameCoreGeo, mats.flameCore, [0, 0.010, 0]);
  g.add(pilotGroup);

  // Industrial pistol grip + top carry handle arch
  const gripGeo = extrudeProfile([[-0.11, -0.038], [-0.048, -0.038], [-0.082, -0.136], [-0.134, -0.128]], 0.040, 0.006);
  addMesh(g, gripGeo, mats.grip);
  addMesh(g, tubeCable([[0, 0.046, 0.08], [0, 0.095, 0.06], [0, 0.095, -0.12], [0, 0.046, -0.14]], 0.0085, 14), mats.steel);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.014, -0.52);
  g.add(muzzle);
  return { group: g, muzzle, anim: { hellfirePilot: pilotGroup, emberCore } };
}

// ---------- Shared Hero Prop Builder for the 4 3D Map Specialist Pedestals ----------
let _pedestalMats = null;
export function buildSpecialistPedestalProp(specId) {
  if (!_pedestalMats) _pedestalMats = createWeaponMaterials(0xe9f542, 0x2c3b4f);
  const wrap = new THREE.Group();
  if (specId === 'ragnarok') {
    const s1 = buildSingleGravitySpike(_pedestalMats, false).group;
    const s2 = buildSingleGravitySpike(_pedestalMats, true).group;
    s1.position.set(-0.20, -0.12, 0); s1.rotation.z = 0.24;
    s2.position.set( 0.20, -0.12, 0); s2.rotation.z = -0.24;
    wrap.add(s1, s2);
    wrap.scale.setScalar(1.65);
  } else if (specId === 'skull') {
    const sk = buildSkullCore(_pedestalMats).group;
    wrap.add(sk);
    wrap.scale.setScalar(2.85);
  } else if (specId === 'chakram') {
    const c1 = buildSingleChakram(_pedestalMats);
    const c2 = buildSingleChakram(_pedestalMats);
    c1.position.set(-0.12, 0, 0.02); c1.rotation.set(0.25, 0.45, 0);
    c2.position.set( 0.12, 0, -0.02); c2.rotation.set(-0.25, -0.45, 0.4);
    wrap.add(c1, c2);
    wrap.scale.setScalar(2.45);
  } else {
    const hf = buildHellfireCore(_pedestalMats).group;
    hf.position.set(0, 0, 0.16);
    wrap.add(hf);
    wrap.scale.setScalar(1.65);
  }
  return wrap;
}
