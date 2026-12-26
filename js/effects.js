// High-Impact Zero-Leak Pooled Visual Effects Engine:
// - Tapered dual-layer bullet tracers, ionized Railgun laser trails + Mach shockwave rings
// - Pre-allocated Jagged Lightning Bolt pool (Skull Keeper beams + Ragnarok DG-4 Tesla slams!)
// - Sculpted finned rockets, 8-bladed Atlantean chakrams, multi-layer Hellfire bursts
// - Normal-aligned ricochet scorch rings & directional spark fans (super-sparks on 45° deflectors!)
// - Persistent PointLight pool, GPU spark ring-buffer, and 3D Moving Control Zone (KOTH) beacon
import * as THREE from 'three';
import { WEAPONS } from '../shared/ballistics.js';
import { SPEC_MAP } from '../shared/specialists.js';
import {
  buildSpecialistPedestalProp, buildSingleChakram, createWeaponMaterials,
} from './weaponmodels.js';

let glowTex = null;
function getGlowTex() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.24, 'rgba(255,255,255,0.78)');
  gr.addColorStop(0.58, 'rgba(255,255,255,0.22)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

// Feathered longitudinal energy gradient texture for bullet/laser tracer sheaths (bright head -> transparent tail)
let tracerTex = null;
function getTracerTex() {
  if (tracerTex) return tracerTex;
  const c = document.createElement('canvas');
  c.width = 16; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.92)');
  gr.addColorStop(0.55, 'rgba(255,255,255,0.38)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 16, 128);
  tracerTex = new THREE.CanvasTexture(c);
  tracerTex.colorSpace = THREE.SRGBColorSpace;
  return tracerTex;
}

const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _side1 = new THREE.Vector3();
const _side2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _col = new THREE.Color();
const _warm = new THREE.Color(0xfff4da);

const MAX_SPARKS = 640;
const MAX_ADD_SPRITES = 64;
const MAX_SMK_SPRITES = 40;
const MAX_RINGS = 22;
const MAX_BALLS = 8;
const MAX_BEAMS = 24;
const MAX_BOLTS = 16;
const BOLT_SEGS = 10;
const MAX_LIGHTS = 2;
const MAX_PINGS = 8;

export class Effects {
  constructor(scene, city) {
    this.scene = scene;
    this.city = city;
    this.glowTex = getGlowTex();
    this.tracerTex = getTracerTex();
    this.projectiles = new Map();
    this.drops = new Map();
    this.specPads = new Map();
    this.pings = [];
    this.matCache = new Map();
    this._projMats = createWeaponMaterials(0xf0b23a, 0x2c3b4f);

    // Sculpted rocket & tapered tracer geometries:
    // Front (+Y -> +Z via +PI/2) is the bright bullet head; Back (-Y -> -Z) tapers cleanly to a razor point!
    const tracerCone = new THREE.CylinderGeometry(0.032, 0.003, 1, 8, 1, true);
    tracerCone.rotateX(Math.PI / 2);
    const coreCone = new THREE.CylinderGeometry(0.015, 0.002, 1, 6, 1, true);
    coreCone.rotateX(Math.PI / 2);
    const jetCone = new THREE.ConeGeometry(0.11, 0.56, 10, 1, true);
    jetCone.rotateX(-Math.PI / 2); // apex trails behind (-Z), base meets rocket nozzle (+Z)

    this.geo = {
      box: new THREE.BoxGeometry(1, 1, 1),
      sphere: new THREE.SphereGeometry(1, 14, 10),
      ring: new THREE.RingGeometry(0.78, 1, 28),
      octa: new THREE.OctahedronGeometry(0.32, 0),
      beam: new THREE.CylinderGeometry(0.04, 0.04, 1, 8, 1, true),
      cyl: new THREE.CylinderGeometry(1, 1, 1, 10, 1, true),
      torus: new THREE.TorusGeometry(1, 0.14, 8, 20),
      tracerCone,
      coreCone,
      jetCone,
      rocketBody: new THREE.CylinderGeometry(0.078, 0.088, 0.72, 12).rotateX(Math.PI / 2),
      rocketNose: new THREE.ConeGeometry(0.078, 0.28, 12).rotateX(Math.PI / 2),
      rocketFin: new THREE.BoxGeometry(0.26, 0.016, 0.16),
    };
    this.geo.rocketNose.translate(0, 0, 0.48);

    this.sharedMat = {
      rocketBody: new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.38, metalness: 0.72 }),
      rocketFin: new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.5, metalness: 0.55 }),
      rocketJet: new THREE.MeshBasicMaterial({ map: this.tracerTex, color: 0xffa838, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      rocketTail: new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffb259, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      bulletCore: new THREE.MeshBasicMaterial({ map: this.tracerTex, color: 0xffffff, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      bulletHead: new THREE.SpriteMaterial({ map: this.glowTex, color: 0xfff0c2, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      railOuter: new THREE.MeshBasicMaterial({ map: this.tracerTex, color: 0xffb638, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      railCore: new THREE.MeshBasicMaterial({ map: this.tracerTex, color: 0xffffff, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      railHead: new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffe49c, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }),
      chakramAura: new THREE.MeshBasicMaterial({ color: 0xff8c2b, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
      chakramTrail: new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffc44d, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
      flameOuter: new THREE.SpriteMaterial({ map: this.glowTex, color: 0xff6e1a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      flameCore: new THREE.SpriteMaterial({ map: this.glowTex, color: 0xfff2b8, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    };

    // ---- 1. Persistent PointLight Pool (ZERO shader recompiles on explosions/slams!) ----
    this.lightPool = [];
    this._lightCursor = 0;
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffad5c, 0, 26, 1.8);
      light.position.set(0, -100, 0);
      this.scene.add(light);
      this.lightPool.push({ light, life: 0, maxLife: 1, intensity: 0 });
    }

    // ---- 2. Single Persistent Pooled Spark Particle System ----
    this.sparkPos = new Float32Array(MAX_SPARKS * 3);
    this.sparkVel = new Float32Array(MAX_SPARKS * 3);
    this.sparkCol = new Float32Array(MAX_SPARKS * 3);
    this.sparkLife = new Float32Array(MAX_SPARKS);
    this.sparkGrav = new Float32Array(MAX_SPARKS);
    this._sparkCursor = 0;
    for (let i = 0; i < MAX_SPARKS; i++) this.sparkPos[i * 3 + 1] = -999;
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkCol, 3));
    this.sparkPoints = new THREE.Points(this.sparkGeo, new THREE.PointsMaterial({
      size: 0.22, map: this.glowTex, vertexColors: true, transparent: true, opacity: 0.96,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    }));
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    // ---- 3. Pooled Additive & Smoke Sprites ----
    this.addPool = [];
    this._addCur = 0;
    for (let i = 0; i < MAX_ADD_SPRITES; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const spr = new THREE.Sprite(mat);
      spr.visible = false;
      this.scene.add(spr);
      this.addPool.push({ spr, mat, life: 0, maxLife: 1, s0: 1, s1: 1, velY: 0, opacity: 1 });
    }

    this.smkPool = [];
    this._smkCur = 0;
    for (let i = 0; i < MAX_SMK_SPRITES; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.glowTex, color: 0x88827a, transparent: true, opacity: 0, depthWrite: false });
      const spr = new THREE.Sprite(mat);
      spr.visible = false;
      this.scene.add(spr);
      this.smkPool.push({ spr, mat, life: 0, maxLife: 1, s0: 1, s1: 1, velY: 0, opacity: 0.4 });
    }

    // ---- 4. Pooled Oriented Shockwave Rings (ground OR wall-normal aligned!) ----
    this.ringPool = [];
    this._ringCur = 0;
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(this.geo.ring, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.ringPool.push({ mesh, mat, life: 0, maxLife: 1, maxR: 4, baseOpacity: 0.78 });
    }

    // ---- 5. Pooled Explosion & Plasma Spheres ----
    this.ballPool = [];
    this._ballCur = 0;
    for (let i = 0; i < MAX_BALLS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffa84c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(this.geo.sphere, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.ballPool.push({ mesh, mat, life: 0, maxLife: 1, maxScale: 4 });
    }

    // ---- 6. Pooled Dual-Layer Laser / Vaporize / Ionized Rail Beams ----
    this.beamPool = [];
    this._beamCur = 0;
    for (let i = 0; i < MAX_BEAMS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x52e09b, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(this.geo.cyl, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.beamPool.push({ mesh, mat, life: 0, maxLife: 1, baseRad: 0.08, baseOp: 0.92, len: 1 });
    }

    // ---- 7. Pooled Jagged Crackling Lightning Arcs (Skull Beams & Ragnarok Gravity Slams!) ----
    this.boltPool = [];
    this._boltCur = 0;
    for (let i = 0; i < MAX_BOLTS; i++) {
      const arr = new Float32Array((BOLT_SEGS + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const mat = new THREE.LineBasicMaterial({ color: 0x70e8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      this.scene.add(line);
      this.boltPool.push({ line, geo, arr, mat, life: 0, maxLife: 0.25 });
    }

    // ---- 8. Persistent 3D Moving Control Zone (King of the Hill) Beacon ----
    this.hillGroup = new THREE.Group();
    this.hillGroup.visible = false;
    this.hillRingMat = new THREE.MeshBasicMaterial({ color: 0xe9f542, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
    this.hillWallMat = new THREE.MeshBasicMaterial({ color: 0xe9f542, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
    this.hillBeamMat = new THREE.MeshBasicMaterial({ color: 0xe9f542, transparent: true, opacity: 0.14, depthWrite: false });
    this.hillSweepMat = new THREE.MeshBasicMaterial({ color: 0xe9f542, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });

    this.hillRing = new THREE.Mesh(new THREE.RingGeometry(0.90, 1.0, 32), this.hillRingMat);
    this.hillRing.rotation.x = -Math.PI / 2;
    this.hillRing.position.y = 0.08;
    this.hillWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3.4, 28, 1, true), this.hillWallMat);
    this.hillWall.position.y = 1.7;
    this.hillBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 48, 10, 1, true), this.hillBeamMat);
    this.hillBeam.position.y = 24;
    this.hillSweep = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 32), this.hillSweepMat);
    this.hillSweep.rotation.x = -Math.PI / 2;
    this.hillSweep.position.y = 0.5;
    this.hillGroup.add(this.hillRing, this.hillWall, this.hillBeam, this.hillSweep);
    this.scene.add(this.hillGroup);
    this._hillPhase = 0;

    // ---- 9. Deployable 45° Holographic Energy Mirrors (shared texture & geometries, zero leaks) ----
    this.mirrors = new Map();
    this.mirrorTex = (() => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(26, 232, 255, 0.24)';
      g.fillRect(0, 0, 256, 256);
      // Diagonal holographic scan-grid
      g.strokeStyle = 'rgba(130, 248, 255, 0.35)';
      g.lineWidth = 2;
      for (let i = -256; i < 512; i += 22) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke();
        g.beginPath(); g.moveTo(i, 256); g.lineTo(i + 256, 0); g.stroke();
      }
      // Crisp acid-lime ricochet chevron arrows in center
      g.strokeStyle = '#e9f542';
      g.lineWidth = 10;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const oy of [88, 168]) {
        g.beginPath(); g.moveTo(58, oy + 26); g.lineTo(128, oy - 16); g.lineTo(198, oy + 26); g.stroke();
      }
      // Glowing border frame
      g.strokeStyle = '#7cf8ff';
      g.lineWidth = 12;
      g.strokeRect(6, 6, 244, 244);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    this.geo.mirrorPane = new THREE.BoxGeometry(1, 1, 0.08);
    this.geo.mirrorBase = new THREE.BoxGeometry(1, 0.16, 0.44);
    this.geo.mirrorPost = new THREE.BoxGeometry(0.11, 1, 0.14);
    this.sharedMat.mirrorBase = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.42, metalness: 0.72 });
    this.sharedMat.mirrorTrim = new THREE.MeshBasicMaterial({ color: 0x52f2ff });
  }

  syncHill(hill, myId) {
    if (!hill) { this.hillGroup.visible = false; return; }
    this.hillGroup.visible = true;
    this.hillGroup.position.set(hill.x, hill.y, hill.z);
    const r = hill.r || 4.8;
    this.hillRing.scale.set(r, r, 1);
    this.hillWall.scale.set(r, 1, r);
    this.hillSweep.scale.set(r, r, 1);
    const col = hill.contested ? 0xf5b027
      : (hill.ownerId ? (hill.ownerId === myId ? 0x22d38a : 0xff4257) : 0xe9f542);
    this.hillRingMat.color.setHex(col);
    this.hillWallMat.color.setHex(col);
    this.hillBeamMat.color.setHex(col);
    this.hillSweepMat.color.setHex(col);
  }

  _cachedMat(key, factory) {
    let m = this.matCache.get(key);
    if (!m) { m = factory(); this.matCache.set(key, m); }
    return m;
  }

  // ---------- Sculpted Multi-Layer Projectiles (Bullets, Railgun Lances, Finned Rockets, Chakrams, Flames) ----------
  addProjectile(p, colorHex) {
    if (this.projectiles.has(p.id)) return;
    const group = new THREE.Group();

    let sheath = null, core = null, maxLen = 0, rad = 1;
    if (p.type === 'rocket') {
      group.add(new THREE.Mesh(this.geo.rocketBody, this.sharedMat.rocketBody));
      const noseMat = this._cachedMat('rn_' + colorHex, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(colorHex), roughness: 0.35, metalness: 0.3 }));
      group.add(new THREE.Mesh(this.geo.rocketNose, noseMat));
      // 4 sculpted cruciform stabilizer fins
      const f1 = new THREE.Mesh(this.geo.rocketFin, this.sharedMat.rocketFin); f1.position.z = -0.28; group.add(f1);
      const f2 = new THREE.Mesh(this.geo.rocketFin, this.sharedMat.rocketFin); f2.position.z = -0.28; f2.rotation.z = Math.PI / 2; group.add(f2);
      // Roaring conical plasma exhaust jet + glow sprite
      const jet = new THREE.Mesh(this.geo.jetCone, this.sharedMat.rocketJet);
      jet.position.z = -0.62;
      group.add(jet);
      const tail = new THREE.Sprite(this.sharedMat.rocketTail);
      tail.scale.setScalar(1.35);
      tail.position.z = -0.46;
      group.add(tail);
    } else if (p.type === 'chakram') {
      // Actual 8-bladed Atlantean golden scythe disc + fiery circular slash halo!
      const spinWrap = new THREE.Group();
      const disc = buildSingleChakram(this._projMats);
      disc.scale.setScalar(2.4);
      disc.rotation.x = Math.PI / 2;
      spinWrap.add(disc);
      const aura = new THREE.Mesh(this.geo.ring, this.sharedMat.chakramAura);
      aura.scale.setScalar(0.46);
      aura.rotation.x = -Math.PI / 2;
      spinWrap.add(aura);
      group.add(spinWrap);
      const trail = new THREE.Sprite(this.sharedMat.chakramTrail);
      trail.scale.setScalar(0.95);
      group.add(trail);
    } else if (p.type === 'flame') {
      const sp = new THREE.Sprite(this.sharedMat.flameOuter);
      sp.scale.setScalar(1.55);
      group.add(sp);
      const coreSp = new THREE.Sprite(this.sharedMat.flameCore);
      coreSp.scale.setScalar(0.74);
      group.add(coreSp);
    } else if (p.type === 'rail') {
      const ch = p.charge ?? 0.5;
      maxLen = 4.4 + ch * 4.8;
      rad = 1.65 + ch * 1.1;
      sheath = new THREE.Mesh(this.geo.tracerCone, this.sharedMat.railOuter);
      sheath.scale.set(rad, rad, 0.2);
      sheath.position.z = -0.1;
      group.add(sheath);
      core = new THREE.Mesh(this.geo.coreCone, this.sharedMat.railCore);
      core.scale.set(rad * 0.9, rad * 0.9, 0.18);
      core.position.z = -0.09;
      group.add(core);
      const head = new THREE.Sprite(this.sharedMat.railHead);
      head.scale.setScalar(0.78 + ch * 0.65);
      group.add(head);
    } else {
      // Tapered glowing ballistic/plasma tracer lance (grows cleanly out of muzzle, NEVER clips behind gun!)
      const sheathMat = this._cachedMat('tr_sh_' + colorHex, () => new THREE.MeshBasicMaterial({
        map: this.tracerTex,
        color: new THREE.Color(0xffe082).lerp(new THREE.Color(colorHex), 0.48),
        transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
      }));
      const isPellet = p.type === 'shotgun';
      maxLen = isPellet ? 1.55 : (p.type === 'smg' ? 2.0 : 2.5);
      rad = isPellet ? 0.85 : 1.05;
      sheath = new THREE.Mesh(this.geo.tracerCone, sheathMat);
      sheath.scale.set(rad, rad, 0.15);
      sheath.position.z = -0.075;
      group.add(sheath);
      core = new THREE.Mesh(this.geo.coreCone, this.sharedMat.bulletCore);
      core.scale.set(rad * 0.85, rad * 0.85, 0.14);
      core.position.z = -0.07;
      group.add(core);
      const head = new THREE.Sprite(this.sharedMat.bulletHead);
      head.scale.setScalar(isPellet ? 0.30 : 0.44);
      group.add(head);
    }

    this.scene.add(group);
    this.projectiles.set(p.id, {
      group, type: p.type, smokeT: 0,
      originX: p.x, originY: p.y, originZ: p.z,
      lastX: p.x, lastY: p.y, lastZ: p.z,
      lastBounces: 0,
      sheath, core, maxLen, rad,
      charge: p.charge ?? 0.5,
    });
    this.syncProjectile(p, 0);
  }

  syncProjectile(p, dt = 0) {
    const vis = this.projectiles.get(p.id);
    if (!vis) return;
    vis.group.position.set(p.x, p.y, p.z);
    _v.set(p.vx, p.vy, p.vz);
    const spdSq = _v.lengthSq();
    if (spdSq > 1e-6) {
      _v.divideScalar(Math.sqrt(spdSq));
      _q.setFromUnitVectors(FORWARD, _v);
      vis.group.quaternion.copy(_q);
    }
    // Clamp tracer tail length to actual distance traveled from muzzle/last bounce so it NEVER clips backward into the gun!
    if (vis.sheath) {
      if ((p.bounces || 0) !== vis.lastBounces) {
        vis.lastBounces = p.bounces || 0;
        vis.originX = p.x; vis.originY = p.y; vis.originZ = p.z;
      }
      const traveled = Math.hypot(p.x - vis.originX, p.y - vis.originY, p.z - vis.originZ);
      const effLen = Math.min(vis.maxLen, Math.max(0.14, traveled));
      vis.sheath.scale.set(vis.rad, vis.rad, effLen);
      vis.sheath.position.z = -effLen * 0.5;
      if (vis.core) {
        vis.core.scale.set(vis.rad * 0.85, vis.rad * 0.85, effLen * 0.84);
        vis.core.position.z = -effLen * 0.42;
      }
    }
    if (dt > 0) {
      if (vis.type === 'rocket') {
        vis.smokeT += dt;
        if (vis.smokeT >= 0.032) {
          vis.smokeT = 0;
          this.puff(p.x - _v.x * 0.6, p.y - _v.y * 0.6, p.z - _v.z * 0.6, 0xd8d3ca, 0.55, 2.2, 0.52, 0.36);
          this.burst(p.x - _v.x * 0.5, p.y - _v.y * 0.5, p.z - _v.z * 0.5, '#ff9d3b', 2, 3.2, 0.22, 0.14, 4);
        }
      } else if (vis.type === 'flame') {
        vis.smokeT += dt;
        if (vis.smokeT >= 0.038) {
          vis.smokeT = 0;
          this.flash(p.x, p.y, p.z, 0xff6e20, 1.0, 2.1, 0.24, 1.2);
          this.puff(p.x, p.y + 0.15, p.z, 0x3b3532, 0.5, 1.8, 0.38, 0.26, 1.4);
          this.burst(p.x, p.y, p.z, '#ffb838', 2, 3.5, 0.3, 0.14, -1.5);
        }
      } else if (vis.type === 'chakram') {
        vis.group.children[0].rotation.y += dt * 26;
        vis.smokeT += dt;
        if (vis.smokeT >= 0.04) {
          vis.smokeT = 0;
          this.burst(p.x, p.y, p.z, '#ffbe42', 2, 2.8, 0.2, 0.12, 4);
        }
      } else if (vis.type === 'rail') {
        // Leave lingering ionized plasma beam trail + Mach shockwave rings!
        const stepD = Math.hypot(p.x - vis.lastX, p.y - vis.lastY, p.z - vis.lastZ);
        if (stepD >= 2.2) {
          const ch = vis.charge || 0.5;
          this.laserBeam(vis.lastX, vis.lastY, vis.lastZ, p.x, p.y, p.z, 0xffb838, 0.045 + ch * 0.045, 0.28 + ch * 0.16, 0.65);
          this.laserBeam(vis.lastX, vis.lastY, vis.lastZ, p.x, p.y, p.z, 0xffffff, 0.018 + ch * 0.018, 0.18 + ch * 0.1, 0.95);
          if (ch >= 0.45) {
            this.orientedRing(p.x, p.y, p.z, _v.x, _v.y, _v.z, 0xffe08a, 0.65 + ch * 0.55, 0.24);
          }
          vis.lastX = p.x; vis.lastY = p.y; vis.lastZ = p.z;
        }
      }
    }
  }

  dropProjectile(id) {
    const vis = this.projectiles.get(id);
    if (!vis) return false;
    this.scene.remove(vis.group);
    this.projectiles.delete(id);
    return true;
  }

  // ---------- Pooled Primitives (ZERO per-frame allocations!) ----------
  _pulseLight(x, y, z, colorHex, intensity, life) {
    const slot = this.lightPool[this._lightCursor++ % MAX_LIGHTS];
    slot.light.color.set(colorHex);
    slot.light.position.set(x, y, z);
    slot.light.intensity = intensity;
    slot.intensity = intensity;
    slot.life = life;
    slot.maxLife = life;
  }

  flash(x, y, z, colorHex, s0, s1, life, velY = 0) {
    const s = this.addPool[this._addCur++ % MAX_ADD_SPRITES];
    s.mat.color.set(colorHex);
    s.mat.opacity = 0.95;
    s.spr.position.set(x, y, z);
    s.spr.scale.setScalar(s0);
    s.spr.visible = true;
    s.life = life; s.maxLife = life; s.s0 = s0; s.s1 = s1; s.velY = velY; s.opacity = 0.95;
  }

  puff(x, y, z, colorHex, s0, s1, life, opacity = 0.42, velY = 0.7) {
    const s = this.smkPool[this._smkCur++ % MAX_SMK_SPRITES];
    s.mat.color.set(colorHex);
    s.mat.opacity = opacity;
    s.spr.position.set(x, y, z);
    s.spr.scale.setScalar(s0);
    s.spr.visible = true;
    s.life = life; s.maxLife = life; s.s0 = s0; s.s1 = s1; s.velY = velY; s.opacity = opacity;
  }

  smoke(x, y, z, count = 5) {
    for (let i = 0; i < count; i++) {
      this.puff(
        x + (Math.random() - 0.5) * 2.2,
        y + (Math.random() - 0.5) * 1.1,
        z + (Math.random() - 0.5) * 2.2,
        Math.random() > 0.4 ? 0x524e4a : 0x827c75,
        1.7 + Math.random() * 1.0, 5.4 + Math.random() * 1.6,
        0.85 + Math.random() * 0.45, 0.44, 1.3 + Math.random() * 0.9
      );
    }
  }

  burst(x, y, z, colorHex, count = 8, speed = 6, life = 0.38, _size = 0.16, gravity = 9.8, nx = 0, ny = 0, nz = 0) {
    _col.set(colorHex);
    const hasNorm = (nx * nx + ny * ny + nz * nz) > 0.1;
    const n = Math.min(count, 36);
    for (let i = 0; i < n; i++) {
      const idx = this._sparkCursor++ % MAX_SPARKS;
      const j = idx * 3;
      this.sparkPos[j] = x; this.sparkPos[j + 1] = y; this.sparkPos[j + 2] = z;
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const sr = Math.sqrt(1 - u * u);
      let vx = sr * Math.cos(th), vy = u * 0.55 + 0.45, vz = sr * Math.sin(th);
      if (hasNorm) {
        // Bias spark fan cleanly outward along surface normal (never buried inside walls!)
        vx = vx * 0.72 + nx * 1.15;
        vy = vy * 0.68 + ny * 1.15;
        vz = vz * 0.72 + nz * 1.15;
      }
      const sp = speed * (0.35 + Math.random() * 0.7);
      this.sparkVel[j] = vx * sp;
      this.sparkVel[j + 1] = vy * sp;
      this.sparkVel[j + 2] = vz * sp;
      const wMix = Math.random() * 0.45;
      this.sparkCol[j] = _col.r + (_warm.r - _col.r) * wMix;
      this.sparkCol[j + 1] = _col.g + (_warm.g - _col.g) * wMix;
      this.sparkCol[j + 2] = _col.b + (_warm.b - _col.b) * wMix;
      this.sparkLife[idx] = life * (0.7 + Math.random() * 0.4);
      this.sparkGrav[idx] = gravity;
    }
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.sparkGeo.attributes.color.needsUpdate = true;
  }

  ring(x, y, z, colorHex, maxR, life) {
    this.orientedRing(x, y, z, 0, 1, 0, colorHex, maxR, life);
  }

  orientedRing(x, y, z, nx, ny, nz, colorHex, maxR, life) {
    const r = this.ringPool[this._ringCur++ % MAX_RINGS];
    r.mat.color.set(colorHex);
    r.mat.opacity = 0.82;
    r.baseOpacity = 0.82;
    r.mesh.position.set(x + nx * 0.04, y + ny * 0.04, z + nz * 0.04);
    _v.set(nx, ny, nz);
    if (_v.lengthSq() > 1e-4) {
      _v.normalize();
      r.mesh.quaternion.setFromUnitVectors(FORWARD, _v);
    } else {
      r.mesh.rotation.set(-Math.PI / 2, 0, 0);
    }
    r.mesh.scale.setScalar(0.25);
    r.mesh.visible = true;
    r.life = life; r.maxLife = life; r.maxR = maxR;
  }

  laserBeam(x0, y0, z0, x1, y1, z1, colorHex, radius = 0.06, life = 0.22, opacity = 0.92) {
    _v.set(x0, y0, z0);
    _v2.set(x1 - x0, y1 - y0, z1 - z0);
    const len = _v2.length();
    if (len < 0.05) return;
    const bm = this.beamPool[this._beamCur++ % MAX_BEAMS];
    bm.mat.color.set(colorHex);
    bm.mat.opacity = opacity;
    bm.baseOp = opacity;
    bm.baseRad = radius;
    bm.len = len;
    bm.mesh.position.copy(_v).addScaledVector(_v2, 0.5);
    _v2.divideScalar(len);
    bm.mesh.quaternion.setFromUnitVectors(UP, _v2);
    bm.mesh.scale.set(radius, len, radius);
    bm.mesh.visible = true;
    bm.life = life; bm.maxLife = life;
  }

  // Spawn a crackling jagged lightning bolt between two world points (zero allocations!)
  lightningBolt(x0, y0, z0, x1, y1, z1, colorHex = 0x70e8ff, jitter = 0.42, life = 0.24) {
    const bt = this.boltPool[this._boltCur++ % MAX_BOLTS];
    bt.mat.color.set(colorHex);
    bt.mat.opacity = 0.96;
    _v.set(x1 - x0, y1 - y0, z1 - z0);
    const len = _v.length();
    if (len < 0.05) return;
    _v.divideScalar(len);
    // Build orthonormal tangent basis perpendicular to bolt axis
    if (Math.abs(_v.y) < 0.9) _side1.set(-_v.z, 0, _v.x).normalize();
    else _side1.set(1, 0, 0);
    _side2.crossVectors(_v, _side1).normalize();

    const arr = bt.arr;
    for (let i = 0; i <= BOLT_SEGS; i++) {
      const t = i / BOLT_SEGS;
      const env = Math.sin(t * Math.PI); // pin both endpoints cleanly!
      const j1 = (Math.random() - 0.5) * 2 * jitter * env;
      const j2 = (Math.random() - 0.5) * 2 * jitter * env;
      const k = i * 3;
      arr[k]     = x0 + (x1 - x0) * t + _side1.x * j1 + _side2.x * j2;
      arr[k + 1] = y0 + (y1 - y0) * t + _side1.y * j1 + _side2.y * j2;
      arr[k + 2] = z0 + (z1 - z0) * t + _side1.z * j1 + _side2.z * j2;
    }
    bt.geo.attributes.position.needsUpdate = true;
    bt.line.visible = true;
    bt.life = life; bt.maxLife = life;
  }

  // ---------- Composite Combat & Attack VFX ----------
  muzzleFlash(x, y, z, colorHex, big = false) {
    this.flash(x, y, z, 0xfff0c4, big ? 1.2 : 0.54, 0.1, 0.065);
    this.flash(x, y, z, colorHex || 0xffb84d, big ? 1.55 : 0.72, 0.14, 0.085);
    if (big) {
      this.puff(x, y, z, 0xc7c2ba, 0.45, 1.5, 0.28, 0.34, 0.65);
      this.burst(x, y, z, colorHex || '#ffd068', 5, 5.5, 0.18, 0.12, 6);
    }
  }

  impact(x, y, z, colorHex, kind, nx = 0, ny = 1, nz = 0, surface = '') {
    if (kind === 'expire') return;
    if (kind === 'player') {
      this.burst(x, y, z, '#ff5964', 12, 7.2, 0.36, 0.18, 7);
      this.flash(x, y, z, 0xffe4b5, 1.0, 0.12, 0.1);
      this.orientedRing(x, y, z, nx || 0, ny || 1, nz || 0, 0xff5964, 0.95, 0.2);
    } else if (kind === 'bounce') {
      const isMirror = surface === 'mirror';
      const isDefl = surface === 'deflector' || isMirror;
      const sc = isMirror ? '#52f2ff' : (isDefl ? '#e9f542' : (colorHex || '#ffd068'));
      this.burst(x, y, z, sc, isDefl ? 18 : 9, isDefl ? 12.0 : 7.8, isDefl ? 0.44 : 0.3, 0.15, 11, nx, ny, nz);
      this.flash(x, y, z, isMirror ? 0x8cfaff : (isDefl ? 0xf6ff7a : 0xffe4a0), isDefl ? 1.2 : 0.58, 0.08, 0.09);
      this.orientedRing(x, y, z, nx, ny, nz, isMirror ? 0x52f2ff : (isDefl ? 0xe9f542 : 0xffd275), isDefl ? 1.45 : 0.62, isDefl ? 0.28 : 0.18);
    } else {
      this.puff(x, y, z, 0xbab3a8, 0.35, 1.15, 0.3, 0.38, 0.6);
      this.burst(x, y, z, 0xffcb74, 9, 6.8, 0.34, 0.14, 11, nx, ny, nz);
      this.flash(x, y, z, 0xffe0a4, 0.56, 0.08, 0.08);
    }
  }

  explosion(x, y, z, _colorHex = '#ff9a3c', splashRad = WEAPONS.rocket.splashRadius) {
    const radScale = Math.max(0.7, splashRad / WEAPONS.rocket.splashRadius);
    const b = this.ballPool[this._ballCur++ % MAX_BALLS];
    b.mat.color.setHex(0xff9c38);
    b.mat.opacity = 0.92;
    b.mesh.position.set(x, y, z);
    b.mesh.scale.setScalar(0.65 * radScale);
    b.mesh.visible = true;
    b.life = 0.38; b.maxLife = 0.38; b.maxScale = 4.2 * radScale;

    this.flash(x, y, z, 0xfff5d6, 3.0 * radScale, 15 * radScale, 0.26);
    this.flash(x, y, z, 0xff7722, 3.8 * radScale, 13 * radScale, 0.4, 1.2);
    this.smoke(x, y + 0.7, z, Math.min(8, Math.round(6 * radScale)));

    const gy = Math.max(0.1, Math.min(y - 0.25, 0.6));
    const ry = y < 1.2 ? gy : y;
    this.ring(x, ry, z, 0xffae42, splashRad * 0.98, 0.46);
    this.ring(x, ry + 0.15, z, 0xffffff, splashRad * 0.65, 0.3);
    this._pulseLight(x, y + 0.8, z, 0xffad5c, 48, 0.38);
    this.burst(x, y, z, '#ffaa4a', 32, 18.5, 0.82, 0.26, 10.5);
  }

  deathBurst(x, y, z, colorHex) {
    this.burst(x, y + 1.0, z, colorHex, 24, 9.2, 0.78, 0.22, 8);
    this.puff(x, y + 1.0, z, 0xc9c3ba, 1.2, 3.4, 0.62, 0.44, 1.1);
    this.ring(x, y + 0.08, z, colorHex, 3.2, 0.45);
  }

  // ---------- 3D Kill Drops (Health Pack / Ammo Crate) ----------
  addDrop(d) {
    if (this.drops.has(d.id)) return;
    const group = new THREE.Group();
    const isHealth = d.kind === 'health';
    if (isHealth) {
      const boxM = this._cachedMat('drop_hb', () => new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.42, metalness: 0.12 }));
      const crossM = this._cachedMat('drop_hc', () => new THREE.MeshStandardMaterial({ color: 0x26b872, roughness: 0.35, emissive: 0x1c8a56, emissiveIntensity: 0.35 }));
      const caseMesh = new THREE.Mesh(this.geo.box, boxM); caseMesh.scale.set(0.56, 0.38, 0.32); group.add(caseMesh);
      const c1 = new THREE.Mesh(this.geo.box, crossM); c1.scale.set(0.24, 0.08, 0.35); group.add(c1);
      const c2 = new THREE.Mesh(this.geo.box, crossM); c2.scale.set(0.08, 0.24, 0.35); group.add(c2);
    } else {
      const crateM = this._cachedMat('drop_ab', () => new THREE.MeshStandardMaterial({ color: 0x3b473a, roughness: 0.62, metalness: 0.25 }));
      const bandM = this._cachedMat('drop_ac', () => new THREE.MeshStandardMaterial({ color: 0xe39e32, roughness: 0.38, metalness: 0.45, emissive: 0xb87314, emissiveIntensity: 0.28 }));
      const body = new THREE.Mesh(this.geo.box, crateM); body.scale.set(0.62, 0.34, 0.36); group.add(body);
      const stripe = new THREE.Mesh(this.geo.box, bandM); stripe.scale.set(0.64, 0.08, 0.38); stripe.position.y = 0.06; group.add(stripe);
    }
    const beamM = this._cachedMat('drop_bm_' + d.kind, () => new THREE.MeshBasicMaterial({ color: isHealth ? 0x26b872 : 0xe39e32, transparent: true, opacity: 0.28, depthWrite: false }));
    const beam = new THREE.Mesh(this.geo.beam, beamM); beam.scale.set(0.65, 3.2, 0.65); beam.position.y = 1.6; group.add(beam);
    group.position.set(d.x, d.y + 0.55, d.z);
    this.scene.add(group);
    this.drops.set(d.id, { group, kind: d.kind, baseY: d.y + 0.55, phase: Math.random() * 6 });
  }

  removeDrop(id) {
    const d = this.drops.get(id);
    if (!d) return;
    this.scene.remove(d.group);
    this.drops.delete(id);
  }

  clearDrops() {
    for (const id of [...this.drops.keys()]) this.removeDrop(id);
  }

  // ---------- BO3/BO4 Zombies Specialist Map Pedestals & Specialist Attack VFX ----------
  _makePadLabel(title, sub, accent) {
    const c = document.createElement('canvas');
    c.width = 384; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(14, 17, 22, 0.90)';
    g.fillRect(6, 6, 372, 84);
    g.fillStyle = accent;
    g.fillRect(6, 6, 10, 84);
    g.strokeStyle = accent; g.lineWidth = 3; g.strokeRect(6, 6, 372, 84);
    g.font = '900 28px "Barlow Condensed", "Impact", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffffff'; g.fillText(title, 198, 36);
    g.font = '700 16px "JetBrains Mono", monospace';
    g.fillStyle = accent; g.fillText(sub, 198, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  syncSpecialistPads(pads) {
    for (const p of pads || []) {
      const existing = this.specPads.get(p.id);
      if (existing) {
        existing.group.position.set(p.x, p.y, p.z);
        this.setSpecialistPadAvailable(p.id, p.available);
        continue;
      }
      const sp = SPEC_MAP.get(p.specId);
      if (!sp) continue;
      const group = new THREE.Group();
      const baseM = this._cachedMat('pad_base', () => new THREE.MeshStandardMaterial({ color: 0x323942, roughness: 0.65, metalness: 0.32 }));
      const trimM = this._cachedMat('pad_tr_' + sp.id, () => new THREE.MeshStandardMaterial({ color: sp.hex, roughness: 0.35, metalness: 0.35, emissive: sp.hex, emissiveIntensity: 0.42 }));
      const base = new THREE.Mesh(this.geo.cyl, baseM); base.scale.set(1.15, 0.24, 1.15); base.position.y = 0.12; base.receiveShadow = true; group.add(base);
      const collar = new THREE.Mesh(this.geo.torus, trimM); collar.scale.set(1.08, 1.08, 0.6); collar.rotation.x = Math.PI / 2; collar.position.y = 0.25; group.add(collar);

      const prop = buildSpecialistPedestalProp(sp.id);
      prop.position.y = 1.28;
      group.add(prop);

      const beamMat = this._cachedMat('pad_bm_' + sp.id, () => new THREE.MeshBasicMaterial({ color: sp.hex, transparent: true, opacity: 0.2, depthWrite: false }));
      const beam = new THREE.Mesh(this.geo.beam, beamMat); beam.scale.set(1.2, 11, 1.2); beam.position.y = 5.6; group.add(beam);

      const lblTex = this._makePadLabel(sp.name, `${sp.game} · ${sp.desc}`, sp.accent);
      const lbl = new THREE.Sprite(new THREE.SpriteMaterial({ map: lblTex, transparent: true, depthTest: true }));
      lbl.scale.set(3.2, 0.8, 1);
      lbl.position.y = 2.55;
      group.add(lbl);

      group.position.set(p.x, p.y, p.z);
      this.scene.add(group);
      this.specPads.set(p.id, { group, prop, beam, lbl, specId: sp.id, baseY: 1.28, phase: Math.random() * 6, available: p.available });
      this.setSpecialistPadAvailable(p.id, p.available);
    }
  }

  setSpecialistPadAvailable(padId, available, x = null, y = null, z = null) {
    const pad = this.specPads.get(padId);
    if (!pad) return;
    if (x !== null && z !== null) {
      pad.group.position.set(x, y ?? 0, z);
      if (available) this.ring(x, (y ?? 0) + 0.15, z, SPEC_MAP.get(pad.specId)?.hex || 0xffffff, 2.6, 0.55);
    }
    pad.available = !!available;
    pad.prop.visible = !!available;
    pad.beam.visible = !!available;
    pad.lbl.material.opacity = available ? 0.96 : 0.28;
  }

  // Ragnarok DG-4 Gravity Slam: Tesla Crater with 8 radial ground-crawling lightning bolts + plasma dome + triple shockwave!
  gravitySlam(x, y, z, radius = 9.5) {
    this.ring(x, y + 0.10, z, 0x3b9eff, radius, 0.56);
    this.ring(x, y + 0.20, z, 0x7cf0ff, radius * 0.78, 0.44);
    this.ring(x, y + 0.32, z, 0xffffff, radius * 0.48, 0.28);
    // Central cyan plasma dome
    const b = this.ballPool[this._ballCur++ % MAX_BALLS];
    b.mat.color.setHex(0x4cb8ff);
    b.mat.opacity = 0.82;
    b.mesh.position.set(x, y + 0.25, z);
    b.mesh.scale.setScalar(0.8);
    b.mesh.visible = true;
    b.life = 0.34; b.maxLife = 0.34; b.maxScale = radius * 0.48;
    // Vertical ionized shock pillar
    this.laserBeam(x, y, z, x, y + 11, z, 0x70d8ff, 0.38, 0.34, 0.75);
    this.laserBeam(x, y, z, x, y + 11, z, 0xffffff, 0.14, 0.22, 0.95);
    // 8 jagged radial Tesla lightning arcs crackling outward across the street!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const dist = radius * (0.72 + Math.random() * 0.32);
      this.lightningBolt(
        x, y + 0.65, z,
        x + Math.cos(a) * dist, y + 0.18 + Math.random() * 1.1, z + Math.sin(a) * dist,
        i % 2 === 0 ? 0x80e8ff : 0xffffff, 0.55, 0.36
      );
    }
    this.flash(x, y + 0.9, z, 0x70c4ff, 3.6, 16, 0.36);
    this.burst(x, y + 0.4, z, '#5eb8ff', 34, 18.5, 0.72, 0.26, 9.8, 0, 1, 0);
    this._pulseLight(x, y + 1.5, z, 0x5ab8ff, 58, 0.42);
  }

  // Skull of Nan Sapwe Vaporize Beam: 3-layer eldritch Keeper beam + 2 helical crackling lightning arcs!
  vaporizeBeam(x0, y0, z0, x1, y1, z1) {
    this.laserBeam(x0, y0, z0, x1, y1, z1, 0x26e68a, 0.14, 0.22, 0.46);
    this.laserBeam(x0, y0, z0, x1, y1, z1, 0xd4ffea, 0.048, 0.16, 0.96);
    this.lightningBolt(x0, y0, z0, x1, y1, z1, 0x5effb0, 0.32, 0.18);
    this.lightningBolt(x0, y0, z0, x1, y1, z1, 0xffffff, 0.20, 0.14);
    this.flash(x1, y1, z1, 0x62ffb2, 1.15, 2.4, 0.18);
    this.ring(x1, y1 + 0.08, z1, 0x4ef5a0, 1.45, 0.24);
    this.burst(x1, y1, z1, '#4ce098', 8, 6.8, 0.3, 0.15, 5);
  }

  // ---------- Deployable 45° Holographic Energy Mirrors ----------
  addMirror(m) {
    if (!m || this.mirrors.has(m.id)) return;
    const g = new THREE.Group();
    const w = m.w || 3.8, h = m.h || 3.4;
    const paneMat = new THREE.MeshBasicMaterial({
      map: this.mirrorTex, color: 0x70f6ff, transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
    });
    const pane = new THREE.Mesh(this.geo.mirrorPane, paneMat);
    pane.scale.set(w, h, 1);
    pane.position.y = h / 2 + 0.08;
    const base = new THREE.Mesh(this.geo.mirrorBase, this.sharedMat.mirrorBase);
    base.scale.set(w + 0.16, 1, 1);
    base.position.y = 0.08;
    const postL = new THREE.Mesh(this.geo.mirrorPost, this.sharedMat.mirrorBase);
    postL.scale.set(1, h + 0.1, 1);
    postL.position.set(-w / 2, h / 2 + 0.05, 0);
    const postR = new THREE.Mesh(this.geo.mirrorPost, this.sharedMat.mirrorBase);
    postR.scale.set(1, h + 0.1, 1);
    postR.position.set(w / 2, h / 2 + 0.05, 0);
    const topBar = new THREE.Mesh(this.geo.mirrorBase, this.sharedMat.mirrorTrim);
    topBar.scale.set(w + 0.1, 0.45, 0.26);
    topBar.position.y = h + 0.1;
    g.add(base, postL, postR, topBar, pane);
    g.position.set(m.x, m.y || 0, m.z);
    g.rotation.y = m.rotY || 0;
    this.scene.add(g);
    this.orientedRing(m.x, (m.y || 0) + 0.1, m.z, 0, 1, 0, 0x52f2ff, 2.8, 0.34);
    this.burst(m.x, (m.y || 0) + 1.2, m.z, '#52f2ff', 14, 7.5, 0.36, 0.16, 4);
    this.mirrors.set(m.id, { group: g, paneMat, life: m.life || 16, phase: 0 });
  }

  removeMirror(id) {
    const it = this.mirrors.get(id);
    if (!it) return;
    this.burst(it.group.position.x, it.group.position.y + 1.4, it.group.position.z, '#52f2ff', 10, 6.5, 0.32, 0.14, 5);
    this.scene.remove(it.group);
    it.paneMat.dispose();
    this.mirrors.delete(id);
  }

  clearMirrors() {
    for (const id of [...this.mirrors.keys()]) this.removeMirror(id);
  }

  // ---------- Kinetic Melee Slash & Rocket/Bullet Parry VFX ----------
  meleeSlash(x, y, z, dx, dy, dz, parried = false) {
    const sx = x + dx * 1.15, sy = y + dy * 1.15, sz = z + dz * 1.15;
    const col = parried ? 0xffe84d : 0x52f2ff;
    this.orientedRing(sx, sy, sz, dx, dy, dz, col, parried ? 2.6 : 1.55, parried ? 0.28 : 0.18);
    // Diagonal luminous kinetic blade swipe beam
    const rx = -dz, rz = dx;
    const rl = Math.hypot(rx, rz) || 1;
    const tx = rx / rl, tz = rz / rl;
    this.laserBeam(
      sx - tx * 1.05, sy + 0.55, sz - tz * 1.05,
      sx + tx * 1.05, sy - 0.55, sz + tz * 1.05,
      parried ? 0xffffff : 0x62f5ff, parried ? 0.11 : 0.065, 0.16, 0.94
    );
    this.burst(sx, sy, sz, parried ? '#ffe84d' : '#52f2ff', parried ? 22 : 10, parried ? 13 : 8, 0.32, 0.16, 5, dx, dy, dz);
    if (parried) {
      this.flash(sx, sy, sz, 0xfff59d, 2.6, 5.5, 0.22);
      this.lightningBolt(x, y, z, sx + dx * 1.8, sy + dy * 1.8, sz + dz * 1.8, 0xffe84d, 0.36, 0.22);
      this._pulseLight(sx, sy, sz, 0xffe84d, 38, 0.25);
    }
  }

  // ---------- 3D Tactical World Ping Beacons (bounded pool) ----------
  addPing(x, y, z, colorHex, pkind = 'loc', byName = '') {
    if (this.pings.length >= MAX_PINGS) {
      const old = this.pings.shift();
      this.scene.remove(old.group);
    }
    const colKey = pkind === 'enemy' ? '#e04f5f' : colorHex;
    const col = new THREE.Color(colKey).getHex();
    const group = new THREE.Group();
    const diaMat = this._cachedMat('pg_d_' + colKey, () => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92, depthWrite: false }));
    const beamMat = this._cachedMat('pg_b_' + colKey, () => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false }));
    const dia = new THREE.Mesh(this.geo.octa, diaMat); dia.position.y = 0.6; group.add(dia);
    const beam = new THREE.Mesh(this.geo.beam, beamMat); beam.scale.set(1.0, 14, 1.0); beam.position.y = 7; group.add(beam);
    group.position.set(x, y, z);
    this.scene.add(group);
    this.ring(x, y + 0.08, z, col, 2.2, 0.5);
    this.pings.push({ group, dia, x, y, z, pkind, byName, color: colKey, life: 7.5, maxLife: 7.5 });
  }

  update(dt) {
    const d = Math.min(dt, 0.05);

    for (const pool of [this.addPool, this.smkPool]) {
      for (let i = 0; i < pool.length; i++) {
        const s = pool[i];
        if (s.life <= 0) continue;
        s.life -= d;
        if (s.life <= 0) { s.spr.visible = false; continue; }
        const k = 1 - s.life / s.maxLife;
        s.spr.scale.setScalar(s.s0 + (s.s1 - s.s0) * (1 - (1 - k) * (1 - k)));
        if (s.velY) s.spr.position.y += s.velY * d;
        s.mat.opacity = s.opacity * (s.life / s.maxLife);
      }
    }

    for (let i = 0; i < this.ballPool.length; i++) {
      const b = this.ballPool[i];
      if (b.life <= 0) continue;
      b.life -= d;
      if (b.life <= 0) { b.mesh.visible = false; continue; }
      const k = 1 - b.life / b.maxLife;
      b.mesh.scale.setScalar(0.65 + (b.maxScale - 0.65) * (1 - (1 - k) * (1 - k)));
      b.mat.opacity = 0.9 * (b.life / b.maxLife);
    }

    for (let i = 0; i < this.ringPool.length; i++) {
      const r = this.ringPool[i];
      if (r.life <= 0) continue;
      r.life -= d;
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      const k = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.25 + (r.maxR - 0.25) * (1 - (1 - k) * (1 - k)));
      r.mat.opacity = r.baseOpacity * (r.life / r.maxLife);
    }

    for (let i = 0; i < this.beamPool.length; i++) {
      const bm = this.beamPool[i];
      if (bm.life <= 0) continue;
      bm.life -= d;
      if (bm.life <= 0) { bm.mesh.visible = false; continue; }
      const t = bm.life / bm.maxLife;
      bm.mat.opacity = bm.baseOp * t;
      const rad = bm.baseRad * (0.35 + 0.65 * t);
      bm.mesh.scale.set(rad, bm.len, rad);
    }

    for (let i = 0; i < this.boltPool.length; i++) {
      const bt = this.boltPool[i];
      if (bt.life <= 0) continue;
      bt.life -= d;
      if (bt.life <= 0) { bt.line.visible = false; continue; }
      bt.mat.opacity = (bt.life / bt.maxLife) * 0.96;
    }

    for (let i = 0; i < this.lightPool.length; i++) {
      const l = this.lightPool[i];
      if (l.life <= 0) continue;
      l.life -= d;
      l.light.intensity = l.life > 0 ? l.intensity * (l.life / l.maxLife) : 0;
    }

    let anySparks = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (this.sparkLife[i] <= 0) continue;
      anySparks = true;
      this.sparkLife[i] -= d;
      const j = i * 3;
      if (this.sparkLife[i] <= 0) {
        this.sparkPos[j + 1] = -999;
        continue;
      }
      this.sparkVel[j + 1] -= this.sparkGrav[i] * d;
      this.sparkPos[j] += this.sparkVel[j] * d;
      this.sparkPos[j + 1] += this.sparkVel[j + 1] * d;
      this.sparkPos[j + 2] += this.sparkVel[j + 2] * d;
      if (this.sparkPos[j + 1] < 0.04) {
        this.sparkPos[j + 1] = 0.04;
        this.sparkVel[j + 1] *= -0.35;
        this.sparkVel[j] *= 0.65;
        this.sparkVel[j + 2] *= 0.65;
      }
    }
    if (anySparks) this.sparkGeo.attributes.position.needsUpdate = true;

    for (const dr of this.drops.values()) {
      dr.phase += d * 2.6;
      dr.group.position.y = dr.baseY + Math.sin(dr.phase) * 0.14;
      dr.group.rotation.y += d * 1.4;
    }
    for (const pad of this.specPads.values()) {
      if (!pad.available) continue;
      pad.phase += d * 2.1;
      pad.prop.position.y = pad.baseY + Math.sin(pad.phase) * 0.16;
      pad.prop.rotation.y += d * 1.5;
    }

    if (this.hillGroup.visible) {
      this._hillPhase = (this._hillPhase + d * 0.72) % 1;
      this.hillSweep.position.y = 0.14 + this._hillPhase * 3.2;
      this.hillSweepMat.opacity = 0.52 * (1 - this._hillPhase);
      this.hillWallMat.opacity = 0.14 + Math.sin(this._hillPhase * Math.PI * 2) * 0.04;
    }

    for (const mr of this.mirrors.values()) {
      mr.phase += d * 5.2;
      mr.life = Math.max(0, mr.life - d);
      const fade = mr.life < 2.2 ? (0.35 + 0.65 * Math.abs(Math.sin(mr.phase * 2.5))) : 1;
      mr.paneMat.opacity = (0.58 + Math.sin(mr.phase) * 0.12) * fade;
    }

    for (let i = this.pings.length - 1; i >= 0; i--) {
      const pg = this.pings[i];
      pg.life -= d;
      if (pg.life <= 0) {
        this.scene.remove(pg.group);
        this.pings.splice(i, 1);
        continue;
      }
      pg.dia.rotation.y += d * 2.8;
      pg.dia.position.y = 0.65 + Math.sin(pg.life * 5) * 0.15;
    }
  }
}
