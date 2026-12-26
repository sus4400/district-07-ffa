// District 07 (NEON DISTRICT) — FPS client entry.
// Tight-corridor ricochet FPS, 5 weapons, fluid wall-running + sliding + rigid grapple, FragPunk trade-off cards.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  collideMove3D, floorHeightAt, surfaceBelow, findWall, solidAt, raycastCity, EXTENT,
} from '../shared/citylayout.js';
import {
  WEAPONS, PRIMARY_WEAPONS, BODY, RESPAWN_DELAY,
  makeProjectile, makeInitialAmmo, projectileModsFor, expandShotDirs, advanceProjectile, applyAimAssist, weaponPushback,
} from '../shared/ballistics.js';
import {
  CARDS, MAX_CARDS, CARD_MAP, computeStats, sanitizeCardIds, sanitizeArenaCard, dealCards, dealArenaCard,
} from '../shared/cards.js';
import { SPEC_MAP, generateSpecialistPads } from '../shared/specialists.js';
import { buildCity } from './city.js';
import { CHARACTERS, createCharacter } from './characters.js';
import { createViewModel } from './viewmodel.js';
import { Effects } from './effects.js';
import { PathTracer } from './pathtracer.js';
import { Hud } from './hud.js';
import { sfx } from './audio.js';

const HALF = EXTENT / 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const nowMs = () => performance.now();
const LOW_FX = new URLSearchParams(location.search).has('lowfx');

// ---------------------------------------------------------------- renderer (optimized fillrate & shadows)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(LOW_FX ? 1 : Math.min(window.devicePixelRatio || 1, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = !LOW_FX;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4e8);
scene.fog = new THREE.FogExp2(0xd9d6ce, 0.0034);

const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.06, 420);
scene.add(camera); // required so camera-mounted FPS viewmodel & 3D card-break rig render

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new OutputPass());

// Real-Time WebGL2 Path Tracing (SSGI + Glossy Reflections + Contact AO) + SVGF Ray Reconstruction
const pathTracer = new PathTracer(renderer, scene, camera);
pathTracer.setMode(LOW_FX ? 'off' : 'on');

// ---------------------------------------------------------------- golden-hour daylight lighting
const hemi = new THREE.HemisphereLight(0xc9dff5, 0x948a7e, 1.28);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe8c2, 2.05);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -48;
sun.shadow.camera.right = 48;
sun.shadow.camera.top = 48;
sun.shadow.camera.bottom = -48;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 210;
sun.shadow.bias = -0.0009;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

const skyFill = new THREE.DirectionalLight(0xa8c8eb, 0.58);
skyFill.position.set(-40, 35, -35);
scene.add(skyFill);

// ---------------------------------------------------------------- world & FPS viewmodel
const { city, update: updateCity, setArenaMode, sunDir } = buildCity(scene);
const effects = new Effects(scene, city);
const viewModel = createViewModel(camera, CHARACTERS[0].hex, CHARACTERS[0].jacket);

// ---------------------------------------------------------------- camera rig (FPS default, [V] optional TPS)
let fpsMode = true;
const CAM = {
  eyeStand: 1.54,
  eyeSlide: 0.88,
  height: 1.58,
  shoulder: 0.72,
  dist: 4.8,
  minDist: 2.6,
  maxDist: 9.5,
  introDist: 4.1,
  introPitch: 0.1,
  minPitch: -1.32,    // near-vertical FPS look up
  maxPitch: 1.32,     // near-vertical FPS look down
  turnTime: 0.35,
  baseSensX: 0.0023,
  baseSensY: 0.0021,
  sensX: 0.0023,
  sensY: 0.0021,
};

// Persistent Quick Settings (saved in localStorage)
const DEFAULT_SETTINGS = {
  sens: 1.0,
  fov: 78,
  aimAssist: true,
  ptDefault: 'on',
  bgmVol: sfx.musicVol,
};
const settings = { ...DEFAULT_SETTINGS };
try {
  const raw = localStorage.getItem('district-settings-v1');
  if (raw) {
    const parsed = JSON.parse(raw);
    if (Number.isFinite(parsed.sens)) settings.sens = clamp(parsed.sens, 0.3, 2.5);
    if (Number.isFinite(parsed.fov)) settings.fov = clamp(Math.round(parsed.fov), 65, 105);
    if (typeof parsed.aimAssist === 'boolean') settings.aimAssist = parsed.aimAssist;
    if (['on', 'split', 'off'].includes(parsed.ptDefault)) settings.ptDefault = parsed.ptDefault;
    if (Number.isFinite(parsed.bgmVol)) settings.bgmVol = clamp(parsed.bgmVol, 0, 1);
  }
} catch {}
CAM.sensX = CAM.baseSensX * settings.sens;
CAM.sensY = CAM.baseSensY * settings.sens;
sfx.setMusicVolume(settings.bgmVol);
pathTracer.setMode(settings.ptDefault);
const cam = {
  yaw: 0, pitch: 0.06,
  curPitch: CAM.introPitch,
  curShoulder: 0,
  curEye: CAM.eyeStand,
  smoothY: 0,
  bobPhase: 0,
  curRoll: 0,
  dist: CAM.dist, curDist: CAM.introDist,
  effDist: CAM.introDist, effPitch: CAM.introPitch,
  recoilPitch: 0,
  fov: 78,
  lookDx: 0, lookDy: 0,
};

// ---------------------------------------------------------------- local player
const startSpawn = city.spawns[0] || { x: 0, z: 0 };
const local = {
  id: null, name: 'RUNNER', char: 0,
  x: startSpawn.x, y: 0, z: startSpawn.z,
  vx: 0, vy: 0, vz: 0, yaw: 0, onGround: true,
  hp: 100, maxHp: 100, alive: true, kills: 0, deaths: 0, score: 0,
  ping: 0,
  cards: [], stats: computeStats([]),
  ammo: makeInitialAmmo(),
  reloadWeapon: null, reloadStart: 0, reloadEnd: 0,
  railCharging: false, railCharge: 0, railTickT: 0,
  spec: null, specEnergy: 0, specActive: false, specCoolUntil: 0,
  speed: 0,
  primary: 'gun',     // gun | shotgun | smg | rail
  prevPrimary: 'shotgun',
  weapon: 'gun',
  vmRocketUntil: 0,
  respawnAt: 0,
  turn: 1,
  coyote: 0,
  jumpBuf: 0,
  airJumps: 1,        // double jump charge!
  doubleJumpMsgUntil: 0,
  jumpPadMsgUntil: 0,
  recoilJumpUntil: 0,
  parryCoolUntil: 0,
  mirrorCoolUntil: 0,
  streak: 0,
  lastCombatAt: 0,
  jumpPadCool: 0,
  groundY: 0,
  sliding: false,
  slideTimer: 0,
  slideCool: 0,
};

const GRAV_PLAYER = 25;
const JUMP_V = 9.5;
const MOVE_WALK = 8.8;
const MOVE_RUN = 13.4;
const GROUND_ACCEL = 66;
const GROUND_DECEL = 44;
const AIR_ACCEL = 28;

// Wall-run state (Titanfall 2 / Karlson style fluid wall chaining)
const wallRun = {
  active: false,
  side: 0,            // -1 left wall, +1 right wall
  nx: 0, nz: 0,
  timer: 0,
  maxTime: 2.1,
  stepT: 0,
  cool: 0,
  lastNx: 0, lastNz: 0,
};

// Upgraded kinetic slingshot grappling hook (buildings, ledges & ground!)
const GR = {
  range: 68,
  hookSpeed: 285,
  reelSpeed: 28.5,
  pullGravity: 8.6,
  reach: 2.1,
  cooldown: 0.16,
  swingSteer: 24,
};
const grapple = {
  state: 'idle',      // idle | flying | pull | cling
  surface: 'building',// 'building' | 'ground'
  ax: 0, ay: 0, az: 0,
  nx: 0, ny: 0, nz: 1,
  ox: 0, oy: 0, oz: 0,
  len: 0, ropeLen: 0, travel: 0, cool: 0,
  pullTime: 0,
  nearRoof: false,
  canLock: false,
  lockSurface: null,
  lockDist: 0,
  lockRoof: false,
};

const _rv1 = new THREE.Vector3(), _rv2 = new THREE.Vector3(), _rv3 = new THREE.Vector3();
const _UP = new THREE.Vector3(0, 1, 0);
const ropeGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
const clawBodyGeo = new THREE.CylinderGeometry(0.055, 0.08, 0.24, 6);
const clawProngGeo = new THREE.ConeGeometry(0.032, 0.22, 4);
const clawRingGeo = new THREE.TorusGeometry(0.11, 0.018, 6, 14);

function makeRope(colorHex) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xe2e7ee, roughness: 0.38, metalness: 0.72, emissive: colorHex, emissiveIntensity: 0.18 });
  const hookMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.35, metalness: 0.8 });
  const accentMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.28, metalness: 0.35, emissive: colorHex, emissiveIntensity: 0.85 });
  const group = new THREE.Group();
  group.visible = false;
  const mesh = new THREE.Mesh(ropeGeo, mat);
  const claw = new THREE.Group();
  const body = new THREE.Mesh(clawBodyGeo, hookMat);
  const ring = new THREE.Mesh(clawRingGeo, accentMat);
  ring.rotation.x = Math.PI / 2;
  claw.add(body, ring);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    const prong = new THREE.Mesh(clawProngGeo, hookMat);
    prong.position.set(Math.cos(a) * 0.095, -0.04, Math.sin(a) * 0.095);
    prong.rotation.z = Math.cos(a) * 0.75;
    prong.rotation.x = -Math.sin(a) * 0.75;
    claw.add(prong);
  }
  mesh.frustumCulled = false;
  claw.traverse((o) => { o.frustumCulled = false; });
  group.add(mesh, claw);
  scene.add(group);
  return {
    setColor(hex) { accentMat.color.set(hex); accentMat.emissive.set(hex); mat.emissive.set(hex); },
    set(ax, ay, az, bx, by, bz, r = 0.022) {
      _rv1.set(ax, ay, az); _rv2.set(bx, by, bz);
      _rv3.subVectors(_rv2, _rv1);
      const len = _rv3.length();
      if (len < 1e-3) { group.visible = false; return; }
      mesh.position.copy(_rv1).addScaledVector(_rv3, 0.5);
      _rv3.divideScalar(len);
      mesh.quaternion.setFromUnitVectors(_UP, _rv3);
      mesh.scale.set(r, len, r);
      claw.position.copy(_rv2);
      claw.quaternion.setFromUnitVectors(_UP, _rv3);
      claw.scale.setScalar(Math.max(0.75, r / 0.021));
      group.visible = true;
    },
    hide() { group.visible = false; },
    dispose() { group.removeFromParent(); mat.dispose(); hookMat.dispose(); accentMat.dispose(); },
  };
}

let localRope = makeRope(CHARACTERS[0].hex);
let localChar = null;

function rebuildLocalChar(idx) {
  if (localChar) localChar.dispose();
  localChar = createCharacter(idx);
  scene.add(localChar.root);
  localChar.root.visible = local.alive && (!deployed || !fpsMode);
  localChar.root.position.set(local.x, local.y, local.z);
  const P = CHARACTERS[idx] || CHARACTERS[0];
  localRope.setColor(P.hex);
  viewModel.setStyle(P.hex, P.jacket);
}

// ---------------------------------------------------------------- weapon switching & reload
function cancelReload() {
  local.reloadWeapon = null;
  local.reloadStart = 0;
  local.reloadEnd = 0;
}

function startReload(type = local.primary) {
  if (!joined || !local.alive || draftOpen) return;
  const w = WEAPONS[type];
  const a = local.ammo[type];
  if (!w || !a) return;
  const capMag = Math.max(1, Math.round(w.magSize * (local.stats?.magMult || 1)));
  if (a.mag >= capMag || a.res <= 0) return;
  if (local.reloadWeapon === type && gameTime < local.reloadEnd) return;
  local.railCharging = false;
  local.railCharge = 0;
  local.reloadWeapon = type;
  local.reloadStart = gameTime;
  local.reloadEnd = gameTime + w.reloadTime * (local.stats?.reloadMult || 1);
  sfx.reload();
  send({ t: 'reload', type });
}

// Local mirror of the 4 BO3/BO4 Zombies Specialist map pedestals (initialized immediately for intro scene!)
let specPads = generateSpecialistPads(city);
effects.syncSpecialistPads(specPads);
let activeHill = city.hills?.[0] ? { ...city.hills[0], timeLeft: 42, duration: 42, ownerId: null, ownerName: '', contested: false, capProg: 0 } : null;
effects.syncHill(activeHill, null);

function toggleSpecialist() {
  if (!local.spec || local.specEnergy <= 0) return;
  local.specActive = !local.specActive;
  local.railCharging = false;
  local.railCharge = 0;
  if (local.specActive) {
    cancelReload();
    viewModel.setWeapon(local.spec);
    sfx.weaponSwitch();
  } else {
    viewModel.setWeapon(local.primary);
    sfx.weaponSwitch();
  }
  hud.setSpecialist(local.spec, local.specEnergy, local.specActive);
}

function selectPrimary(type) {
  if (!PRIMARY_WEAPONS.includes(type)) return;
  const wasSpec = local.specActive;
  local.specActive = false;
  if (type !== local.primary || wasSpec) {
    if (type !== local.primary) local.prevPrimary = local.primary;
    local.primary = type;
    local.weapon = type;
    local.vmRocketUntil = 0;
    local.railCharging = false;
    local.railCharge = 0;
    if (local.reloadWeapon && local.reloadWeapon !== 'rocket') cancelReload();
    viewModel.setWeapon(type);
    sfx.weaponSwitch();
  }
  hud.markWeapon(local.primary);
  hud.setSpecialist(local.spec, local.specEnergy, local.specActive);
}

function cyclePrimary(dir) {
  const idx = PRIMARY_WEAPONS.indexOf(local.primary);
  const next = PRIMARY_WEAPONS[(idx + dir + PRIMARY_WEAPONS.length) % PRIMARY_WEAPONS.length];
  selectPrimary(next);
}

// ---------------------------------------------------------------- HUD & Card Draft (+ Global Arena Mutators!)
let deployed = false;
let draftHand = dealCards(3);
let arenaOffer = dealArenaCard(null);
let activeArenaCard = null;
let draftOpen = false;
let draftBrowseAll = false;

function refreshStatsFromCards() {
  const oldMax = local.maxHp || 100;
  const oldMag = local.stats?.magMult || 1;
  local.stats = computeStats(local.cards, activeArenaCard);
  local.maxHp = local.stats.maxHp;
  if (local.alive) {
    const ratio = clamp(local.hp / oldMax, 0, 1);
    local.hp = Math.max(1, Math.min(local.maxHp, Math.round(ratio * local.maxHp)));
  }
  if (local.stats.magMult !== oldMag) {
    local.ammo = makeInitialAmmo(local.stats);
  }
  setArenaMode(activeArenaCard);
  hud.setActiveCards(local.cards, local.stats);
  hud.setVitals(local);
}

function triggerInGameCardBreak(cardId) {
  const card = cardId ? CARD_MAP.get(cardId) : null;
  if (!card) return;
  viewModel.playCardBreak(card, () => {
    sfx.cardBreak(!!card.arena);
    shake = Math.max(shake, card.arena ? 0.42 : 0.22);
    hud.toast(card.arena ? `ARENA SHATTERED: ${card.name}` : `CARD BROKEN: ${card.name}`, 'ammo');
  });
}

function setLocalCards(nextIds, playSfx = true) {
  local.cards = sanitizeCardIds(nextIds);
  refreshStatsFromCards();
  if (playSfx) sfx.cardBreak(false);
  if (joined) send({ t: 'cards', cards: local.cards });
}

function setArenaCardLocal(cardId, fromServer = false, byName = '') {
  const clean = sanitizeArenaCard(cardId);
  activeArenaCard = clean;
  refreshStatsFromCards();
  hud.setArenaCard(clean, byName);
  if (clean) {
    if (!fromServer) {
      // Close draft & watch your FPS hands physically snap the 3D Arena Card in half!
      closeDraft(true);
      triggerInGameCardBreak(clean);
    } else {
      sfx.cardBreak(true);
    }
  } else if (!fromServer) {
    sfx.cardShuffle();
  }
  if (!fromServer && joined) send({ t: 'arenaCard', card: clean });
  if (draftOpen) hud.renderDraft(draftHand, local.cards, local.stats, draftBrowseAll, arenaOffer, activeArenaCard);
}

function toggleCard(cardId) {
  const idx = local.cards.indexOf(cardId);
  if (idx >= 0) {
    setLocalCards(local.cards.filter((id) => id !== cardId), true);
  } else {
    const next = [...local.cards];
    if (next.length >= MAX_CARDS) next.shift();
    next.push(cardId);
    // Equip immediately and play the 3D two-handed in-game FragPunk card snap!
    setLocalCards(next, false);
    closeDraft(true);
    triggerInGameCardBreak(cardId);
    return;
  }
  hud.renderDraft(draftHand, local.cards, local.stats, draftBrowseAll, arenaOffer, activeArenaCard);
}

function rerollDraft() {
  draftHand = dealCards(3, local.cards);
  arenaOffer = dealArenaCard(activeArenaCard);
  sfx.cardShuffle();
  hud.renderDraft(draftHand, local.cards, local.stats, draftBrowseAll, arenaOffer, activeArenaCard);
}

function openDraft(freshDeal = false) {
  if (!deployed) return;
  if (freshDeal) {
    draftHand = dealCards(3, local.cards);
    arenaOffer = dealArenaCard(activeArenaCard);
  }
  draftOpen = true;
  fireGunHeld = false;
  fireRocketHeld = false;
  if (document.pointerLockElement === canvas && document.exitPointerLock) {
    try { document.exitPointerLock(); } catch {}
  }
  hud.setDraftOpen(true);
  hud.renderDraft(draftHand, local.cards, local.stats, draftBrowseAll, arenaOffer, activeArenaCard);
  hud.setPointerLocked(false, false);
}

function closeDraft(lockAim = true) {
  if (!draftOpen) return;
  draftOpen = false;
  hud.setDraftOpen(false);
  if (lockAim) requestAimLock();
  hud.setPointerLocked(pointerLocked, deployed);
}

let settingsOpen = false;
function saveSettings() {
  try { localStorage.setItem('district-settings-v1', JSON.stringify(settings)); } catch {}
}
function applySettings(patch = {}) {
  if (patch.sens !== undefined && Number.isFinite(patch.sens)) settings.sens = clamp(patch.sens, 0.3, 2.5);
  if (patch.fov !== undefined && Number.isFinite(patch.fov)) settings.fov = clamp(Math.round(patch.fov), 65, 105);
  if (patch.aimAssist !== undefined) settings.aimAssist = !!patch.aimAssist;
  if (patch.ptDefault !== undefined && ['on', 'split', 'off'].includes(patch.ptDefault)) {
    settings.ptDefault = patch.ptDefault;
    pathTracer.setMode(settings.ptDefault);
    hud.setPTMode(pathTracer.mode);
  }
  if (patch.bgmVol !== undefined && Number.isFinite(patch.bgmVol)) {
    settings.bgmVol = clamp(patch.bgmVol, 0, 1);
    sfx.setMusicVolume(settings.bgmVol);
  }
  CAM.sensX = CAM.baseSensX * settings.sens;
  CAM.sensY = CAM.baseSensY * settings.sens;
  saveSettings();
  hud.syncSettingsUI(settings);
}
function openSettings() {
  if (draftOpen) closeDraft(false);
  settingsOpen = true;
  fireGunHeld = false;
  fireRocketHeld = false;
  if (document.pointerLockElement === canvas && document.exitPointerLock) {
    try { document.exitPointerLock(); } catch {}
  }
  hud.syncSettingsUI(settings);
  hud.setSettingsOpen(true);
  hud.setPointerLocked(false, false);
}
function closeSettings(lockAim = true) {
  if (!settingsOpen) return;
  settingsOpen = false;
  hud.setSettingsOpen(false);
  if (lockAim && deployed) requestAimLock();
  hud.setPointerLocked(pointerLocked, deployed && !draftOpen);
}

const hud = new Hud({
  onSelect: (i) => selectChar(i),
  onSelectWeapon: (w) => selectPrimary(w),
  onToggleSpecialist: () => toggleSpecialist(),
  onDeploy: (name) => {
    sfx.unlock();
    sfx.startMusic();
    local.name = name;
    deployed = true;
    local.turn = 0;
    cam.curPitch = CAM.introPitch;
    connect();
    openDraft(true);
  },
  onToggleMute: () => sfx.toggleMute(),
  onToggleMusic: () => sfx.toggleMusic(),
  onToggleView: () => {
    fpsMode = !fpsMode;
    hud.setViewMode(fpsMode);
  },
  onTogglePT: () => cyclePathTracing(),
  onMapPing: (wx, wz) => {
    if (!joined || !local.alive) return;
    const py = floorHeightAt(city, wx, wz, 90, 0.2, 0.2);
    send({ t: 'ping', x: wx, y: py, z: wz, kind: 'loc' });
  },
  onOpenDraft: () => {
    if (settingsOpen) closeSettings(false);
    if (draftOpen) closeDraft(true);
    else openDraft(false);
  },
  onCloseDraft: () => closeDraft(true),
  onPickCard: (cardId) => {
    toggleCard(cardId);
  },
  onPickArenaCard: (arenaId) => {
    setArenaCardLocal(arenaId, false, local.name);
  },
  onRemoveCard: (cardId) => {
    setLocalCards(local.cards.filter((id) => id !== cardId), true);
    if (draftOpen) hud.renderDraft(draftHand, local.cards, local.stats, draftBrowseAll, arenaOffer, activeArenaCard);
  },
  onRerollDraft: () => rerollDraft(),
  onToggleBrowseAll: () => {
    draftBrowseAll = !draftBrowseAll;
    hud.renderDraft(draftHand, local.cards, local.stats, draftBrowseAll, arenaOffer, activeArenaCard);
  },
  onOpenSettings: () => (settingsOpen ? closeSettings(true) : openSettings()),
  onCloseSettings: () => closeSettings(true),
  onSettingChange: (patch) => applySettings(patch),
  onResetSettings: () => applySettings({ sens: 1.0, fov: 78, aimAssist: true, ptDefault: 'on', bgmVol: 0.42 }),
});
hud.setMuted(sfx.muted);
hud.setMusicMuted(sfx.musicMuted);
hud.syncSettingsUI(settings);
hud.setViewMode(fpsMode);
hud.setPTMode(pathTracer.mode);
rebuildLocalChar(local.char);

function cyclePathTracing() {
  const m = pathTracer.cycleMode();
  hud.setPTMode(m);
  const msg = {
    on: 'PATH TRACING + SVGF RAY RECONSTRUCTION: ON',
    split: 'PATH TRACING: SPLIT COMPARISON (RASTER | PT+RR)',
    raw: 'PATH TRACING: RAW STOCHASTIC RAYS (PRE-RECONSTRUCTION)',
    off: 'PATH TRACING: OFF (RASTER)',
  }[m];
  hud.toast(msg, m === 'off' ? 'warn' : 'ammo');
}
hud.setChars(local.char);
hud.setActiveName(local.name, local.char);
hud.setActiveCards(local.cards, local.stats);
hud.setVitals(local);
hud.markWeapon(local.primary);
hud.setStatus('STANDBY');

// ---------------------------------------------------------------- input & pointer lock
const keys = new Set();
let fireGunHeld = false, fireRocketHeld = false;
let dragOrbit = false, dragX = 0, dragY = 0;
let pointerLocked = false;

const canvas = renderer.domElement;

function requestAimLock() {
  if (!deployed || pointerLocked || !canvas.requestPointerLock) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {}
}

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  hud.setPointerLocked(pointerLocked, deployed && !draftOpen);
  if (!pointerLocked) {
    fireGunHeld = false;
    fireRocketHeld = false;
  }
});

function cycleChar(dir) { selectChar((local.char + dir + 4) % 4); }

function selectChar(idx) {
  idx = ((idx % 4) + 4) % 4;
  if (idx === local.char) { hud.setChars(idx); return; }
  local.char = idx;
  rebuildLocalChar(idx);
  hud.setChars(idx);
  hud.setActiveName(local.name, idx);
  hud.markWeapon(local.primary);
  if (joined) send({ t: 'select', char: idx });
}

function isTyping() {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA');
}

window.addEventListener('keydown', (e) => {
  if (isTyping()) return;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (settingsOpen) {
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyO') { e.preventDefault(); closeSettings(true); }
    return;
  }
  if (draftOpen) {
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyC') { e.preventDefault(); closeDraft(true); }
    else if (e.code === 'KeyR') rerollDraft();
    else if (!draftBrowseAll && e.code === 'Digit1' && draftHand[0]) { toggleCard(draftHand[0].id); }
    else if (!draftBrowseAll && e.code === 'Digit2' && draftHand[1]) { toggleCard(draftHand[1].id); }
    else if (!draftBrowseAll && e.code === 'Digit3' && draftHand[2]) { toggleCard(draftHand[2].id); }
    else if (!draftBrowseAll && e.code === 'Digit4' && arenaOffer) { setArenaCardLocal(activeArenaCard === arenaOffer.id ? null : arenaOffer.id, false, local.name); }
    return;
  }
  keys.add(e.code);
  if (e.repeat) return;
  // FPS weapons on 1-4 & Q quick-swap & R reload & Z map ping
  if (e.code === 'Digit1') selectPrimary('gun');
  else if (e.code === 'Digit2') selectPrimary('shotgun');
  else if (e.code === 'Digit3') selectPrimary('smg');
  else if (e.code === 'Digit4') selectPrimary('rail');
  else if (e.code === 'KeyQ') selectPrimary(local.prevPrimary);
  else if (e.code === 'KeyX') toggleSpecialist();
  else if (e.code === 'KeyR') startReload(local.primary);
  else if (e.code === 'KeyZ') { sfx.unlock(); tryWorldPing(); }
  else if (e.code === 'Tab') cycleChar(e.shiftKey ? -1 : 1);
  else if (e.code === 'Space') local.jumpBuf = 0.14;
  else if (e.code === 'KeyF') { sfx.unlock(); tryMeleeParry(); }
  else if (e.code === 'KeyT') { sfx.unlock(); tryDeployMirror(); }
  else if (e.code === 'KeyG') { sfx.unlock(); fireRocketHeld = true; }
  else if (e.code === 'KeyE') { sfx.unlock(); tryGrapple(); }
  else if (e.code === 'KeyC' && deployed) { sfx.unlock(); openDraft(false); }
  else if (e.code === 'KeyO') { sfx.unlock(); openSettings(); }
  else if (e.code === 'KeyV' && deployed) { fpsMode = !fpsMode; hud.setViewMode(fpsMode); }
  else if (e.code === 'KeyP') cyclePathTracing();
  else if (e.code === 'KeyH') hud.toggleHelp();
  else if (e.code === 'KeyM') hud.setMuted(sfx.toggleMute());
  else if (e.code === 'KeyN') hud.setMusicMuted(sfx.toggleMusic());
}, true);

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyG') fireRocketHeld = false;
}, true);

window.addEventListener('blur', () => {
  keys.clear();
  fireGunHeld = fireRocketHeld = false;
  local.railCharging = false;
  local.railCharge = 0;
  dragOrbit = false;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  if (isTyping() || draftOpen || settingsOpen) return;
  sfx.unlock();
  e.preventDefault();
  if (!deployed) return;

  // Middle click places a tactical world/map ping (and falls back to drag-orbit when unlocked)
  if (e.button === 1) {
    if (pointerLocked) {
      tryWorldPing();
    } else {
      tryWorldPing();
      dragOrbit = true;
      dragX = e.clientX; dragY = e.clientY;
    }
    return;
  }

  if (!pointerLocked) {
    requestAimLock();
    dragOrbit = true;
    dragX = e.clientX; dragY = e.clientY;
    return;
  }

  if (e.button === 0) beginPrimaryTrigger();
  else if (e.button === 2) { fireRocketHeld = true; tryFire('rocket'); }
});

const aimAssist = { friction: 0 };

window.addEventListener('mousemove', (e) => {
  const sensScale = 1 - 0.22 * aimAssist.friction;
  if (pointerLocked) {
    const dx = e.movementX || 0;
    const dy = e.movementY || 0;
    if (Math.abs(dx) > 180 || Math.abs(dy) > 180) return;
    cam.yaw -= dx * CAM.sensX * sensScale;
    cam.pitch = clamp(cam.pitch + dy * CAM.sensY * sensScale, CAM.minPitch, CAM.maxPitch);
    cam.lookDx = dx;
    cam.lookDy = dy;
    return;
  }
  if (!dragOrbit) return;
  const dx = e.clientX - dragX, dy = e.clientY - dragY;
  dragX = e.clientX; dragY = e.clientY;
  cam.yaw -= dx * 0.0038 * sensScale;
  cam.pitch = clamp(cam.pitch + dy * 0.0032 * sensScale, CAM.minPitch, CAM.maxPitch);
  cam.lookDx = dx;
  cam.lookDy = dy;
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) endPrimaryTrigger();
  if (e.button === 2) fireRocketHeld = false;
  dragOrbit = false;
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (deployed && fpsMode && !draftOpen) {
    cyclePrimary(e.deltaY > 0 ? 1 : -1);
  } else {
    cam.dist = clamp(cam.dist + e.deltaY * 0.0045, CAM.minDist, CAM.maxDist);
  }
}, { passive: false });

window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  pathTracer.setSize(w, h);
});

// ---------------------------------------------------------------- networking
let ws = null, wsOpen = false, joined = false, myId = null;
let reconnectAt = 0;
let nextShotId = 1;
const projectiles = new Map();
const remotes = new Map();
const drops = new Map(); // dropId -> { id, kind, x, y, z }
const mirrors = new Map(); // mirrorId -> { id, owner, x, y, z, w, h, thick, rotY, cos, sin }
const detonated = new Set();
let lastNetPingAt = 0;

function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function connect() {
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
  hud.setStatus('CONNECTING', '');
  try {
    ws = new WebSocket(proto + location.host);
  } catch {
    reconnectAt = nowMs() + 1600;
    return;
  }
  ws.onopen = () => {
    wsOpen = true;
    joined = false;
    myId = null;
    nextShotId = 1;
    hud.setStatus('SYNCING', '');
    send({ t: 'join', name: local.name });
  };
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handleMessage(msg);
  };
  ws.onclose = () => {
    wsOpen = false;
    joined = false;
    myId = null;
    endGrapple();
    clearRemotes();
    clearProjectiles();
    drops.clear();
    effects.clearDrops();
    mirrors.clear();
    effects.clearMirrors();
    hud.setStatus(deployed ? 'OFFLINE — RETRYING' : 'STANDBY', 'offline');
    if (deployed) reconnectAt = nowMs() + 1600;
  };
  ws.onerror = () => {};
}

function clearProjectiles() {
  for (const id of projectiles.keys()) effects.dropProjectile(id);
  projectiles.clear();
  detonated.clear();
}
function clearRemotes() {
  for (const id of [...remotes.keys()]) removeRemote(id);
}
function removeRemote(id) {
  const r = remotes.get(id);
  if (!r) return;
  if (r.char3d) r.char3d.dispose();
  if (r.rope) r.rope.dispose();
  if (r.tag) { scene.remove(r.tag.sprite); r.tag.dispose(); }
  remotes.delete(id);
}

function ownerColor(ownerId) {
  if (ownerId === myId) return CHARACTERS[local.char].accent;
  const r = remotes.get(ownerId);
  return r ? (CHARACTERS[r.char] || CHARACTERS[0]).accent : '#e08a3c';
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function resetMotion(x, z) {
  local.vx = 0; local.vz = 0; local.vy = 0;
  local.onGround = true;
  local.coyote = 0;
  local.jumpBuf = 0;
  local.airJumps = 1;
  local.groundY = 0;
  local.sliding = false;
  local.slideTimer = 0;
  local.railCharging = false;
  local.railCharge = 0;
  wallRun.active = false;
  wallRun.side = 0;
  wallRun.timer = 0;
  if (x !== undefined) {
    local.x = x; local.z = z; local.y = 0;
    cam.smoothY = 0;
    inputLastX = x; inputLastY = 0; inputLastZ = z;
  }
}

function playWeaponSfx(type, vol = 1) {
  if (type === 'rocket') sfx.rocket(vol);
  else if (type === 'shotgun') sfx.shotgun(vol);
  else if (type === 'smg') sfx.smg(vol);
  else if (type === 'rail') sfx.rail(vol);
  else if (type === 'chakram') sfx.chakramThrow(vol);
  else if (type === 'flame') sfx.hellfire(vol);
  else sfx.gun(vol);
}

function handleMessage(msg) {
  switch (msg.t) {
    case 'welcome': {
      myId = msg.id;
      joined = true;
      nextShotId = 1;
      local.id = msg.id;
      local.name = msg.name || local.name;
      resetMotion(msg.x, msg.z);
      local.alive = true;
      local.maxHp = local.stats.maxHp || msg.maxHp || 100;
      local.hp = local.maxHp;
      if (msg.ammo) local.ammo = msg.ammo;
      cancelReload();
      local.respawnAt = 0;
      local.turn = 0;
      endGrapple();
      cam.curDist = CAM.introDist;
      hud.setDead(false);
      hud.setActiveName(local.name, local.char);
      hud.setStatus('ONLINE', 'online');
      hud.setPointerLocked(pointerLocked, deployed && !draftOpen);
      clearRemotes();
      drops.clear();
      effects.clearDrops();
      for (const d of msg.drops || []) { drops.set(d.id, d); effects.addDrop(d); }
      mirrors.clear();
      effects.clearMirrors();
      for (const m of msg.mirrors || []) { mirrors.set(m.id, m); effects.addMirror(m); }
      if (Array.isArray(msg.specPads)) {
        specPads = msg.specPads;
        effects.syncSpecialistPads(specPads);
      }
      if (msg.hill) {
        activeHill = msg.hill;
        effects.syncHill(activeHill, myId);
        hud.setHill(activeHill, myId);
      }
      activeArenaCard = sanitizeArenaCard(msg.arenaCard);
      refreshStatsFromCards();
      hud.setArenaCard(activeArenaCard, '');
      local.spec = null; local.specEnergy = 0; local.specActive = false;
      hud.setSpecialist(null, 0, false);
      for (const p of msg.players || []) if (p.id !== myId) upsertRemote(p);
      if (local.char !== 0) send({ t: 'select', char: local.char });
      if (local.cards.length > 0) send({ t: 'cards', cards: local.cards });
      send({ t: 'netping', ts: nowMs(), rtt: 0 });
      break;
    }
    case 'netpong': {
      const rtt = Math.max(1, Math.round(nowMs() - Number(msg.ts || 0)));
      local.ping = local.ping ? Math.round(local.ping * 0.6 + rtt * 0.4) : rtt;
      hud.setMyPing(local.ping);
      break;
    }
    case 'ammo': {
      if (msg.ammo) local.ammo = msg.ammo;
      break;
    }
    case 'specState': {
      local.spec = msg.spec || null;
      local.specEnergy = msg.energy || 0;
      if (!local.spec || local.specEnergy <= 0) {
        if (local.specActive) {
          local.specActive = false;
          viewModel.setWeapon(local.primary);
        }
      }
      hud.setSpecialist(local.spec, local.specEnergy, local.specActive);
      break;
    }
    case 'full': {
      deployed = false;
      endGrapple();
      hud.showStart('SERVER FULL — 16 RUNNERS MAX. TRY AGAIN IN A MOMENT.');
      hud.setStatus('SERVER FULL', 'offline');
      try { ws && ws.close(); } catch {}
      break;
    }
    case 'snap': {
      const list = msg.players || [];
      for (const p of list) {
        if (p.id === myId) syncLocal(p);
        else upsertRemote(p);
      }
      if (msg.hill) {
        activeHill = msg.hill;
        effects.syncHill(activeHill, myId);
        hud.setHill(activeHill, myId);
      }
      hud.setStatus(`${list.length} ONLINE`, 'online');
      hud.setBoard(list.map((p) => (p.id === myId ? { ...p, name: local.name, ping: local.ping } : p)), myId, 16);
      break;
    }
    case 'shot': {
      if (projectiles.has(msg.id)) break;
      const w = WEAPONS[msg.type];
      if (!w) break;
      const spd = msg.speed ?? w.speed;
      const p = {
        id: msg.id, type: msg.type, owner: msg.owner,
        x: msg.x, y: msg.y, z: msg.z,
        vx: msg.dx * spd, vy: msg.dy * spd, vz: msg.dz * spd,
        speed: spd,
        gravity: msg.gravity ?? w.gravity,
        maxBounces: msg.maxBounces ?? w.bounces,
        charge: msg.charge ?? 0.5,
        age: 0, bounces: 0, dead: false, alive: true,
      };
      projectiles.set(p.id, p);
      const col = ownerColor(p.owner);
      effects.addProjectile(p, col);
      // Avoid duplicate audio/flash per shotgun pellet on remote shots
      const isFirstPellet = msg.type !== 'shotgun' || (msg.id % 1000 === 0);
      if (isFirstPellet) {
        effects.muzzleFlash(p.x, p.y, p.z, col, p.type === 'rocket' || p.type === 'shotgun' || p.type === 'rail');
        const d = Math.hypot(p.x - local.x, p.y - local.y, p.z - local.z);
        const atten = clamp(1 - d / 55, 0, 1);
        if (atten > 0.08) playWeaponSfx(p.type, atten * 0.65);
        const r = remotes.get(p.owner);
        if (r) {
          r.weapon = p.type === 'rocket' ? 'rocket' : 'gun';
          if (r.char3d) r.char3d.flashFire(r.weapon);
        }
      }
      break;
    }
    case 'ric': {
      const p = projectiles.get(msg.id);
      if (p) {
        p.x = msg.x; p.y = msg.y; p.z = msg.z;
        p.vx = msg.vx; p.vy = msg.vy; p.vz = msg.vz;
      }
      break;
    }
    case 'gone': {
      const p = projectiles.get(msg.id);
      if (p) projectiles.delete(msg.id);
      effects.dropProjectile(msg.id);
      effects.impact(msg.x, msg.y, msg.z, p ? ownerColor(p.owner) : '#e0a958', msg.reason);
      break;
    }
    case 'boom': {
      projectiles.delete(msg.id);
      effects.dropProjectile(msg.id);
      detonate(msg.id, msg.x, msg.y, msg.z, ownerColor(msg.by), msg.radius);
      break;
    }
    case 'ev': {
      handleEvent(msg);
      break;
    }
  }
}

function handleEvent(ev) {
  switch (ev.kind) {
    case 'join': {
      if (ev.id === myId) break;
      upsertRemote({
        id: ev.id, name: ev.name, char: ev.char, x: ev.x ?? 0, y: 0, z: ev.z ?? 0,
        yaw: 0, hp: 100, maxHp: 100, kills: 0, deaths: 0, score: 0, alive: true, g: null,
      });
      break;
    }
    case 'leave': removeRemote(ev.id); break;
    case 'select': {
      if (ev.id === myId) break;
      const r = remotes.get(ev.id);
      if (r) {
        r.char = ev.char;
        if (r.tag) r.tag.set(r.name, r.char, r.hp, r.maxHp);
        buildRemoteMesh(r);
      }
      break;
    }
    case 'cards': {
      if (ev.id === myId) {
        local.cards = sanitizeCardIds(ev.cards);
        local.stats = computeStats(local.cards, activeArenaCard);
        local.maxHp = ev.maxHp ?? local.stats.maxHp;
        if (ev.hp !== undefined) local.hp = ev.hp;
        hud.setActiveCards(local.cards, local.stats);
        hud.setVitals(local);
      } else {
        const r = remotes.get(ev.id);
        if (r) {
          r.cards = sanitizeCardIds(ev.cards);
          r.maxHp = ev.maxHp ?? 100;
          if (ev.hp !== undefined) r.hp = ev.hp;
          if (r.tag) r.tag.setHp(r.hp, r.maxHp);
        }
      }
      break;
    }
    case 'arenaCard': {
      setArenaCardLocal(ev.card, true, ev.byName || '');
      break;
    }
    case 'hillMove': {
      if (ev.hill) {
        activeHill = ev.hill;
        effects.syncHill(activeHill, myId);
        hud.setHill(activeHill, myId);
        sfx.hillMove();
        hud.toast(`CONTROL ZONE MOVED: ${activeHill.name} (${activeHill.area})`, 'ammo');
      }
      break;
    }
    case 'hillCap': {
      if (ev.by === myId) {
        sfx.hillCap();
        hud.toast(`ZONE SECURED: ${ev.hillName} · +15 PTS/S`, 'health');
      } else if (ev.byName) {
        hud.feed(`<b>${esc(ev.byName)}</b> secured <span class="wpn">${esc(ev.hillName || 'ZONE')}</span>`);
      }
      break;
    }
    case 'hit': {
      if (ev.by === myId && ev.target !== myId) {
        hud.hitmarker(false, ev.dmg || 0, !!ev.bounced);
        sfx.hit(false);
      }
      if (ev.target === myId) {
        local.hp = ev.hp;
        hud.hurt();
        if (Number.isFinite(ev.ox) && Number.isFinite(ev.oz)) {
          hud.addDamageArc(ev.ox, ev.oz, !!ev.bounced, ev.dmg || 12);
        }
        sfx.hurt();
      } else {
        const r = remotes.get(ev.target);
        if (r) { r.hp = ev.hp; if (r.tag) r.tag.setHp(ev.hp, r.maxHp); }
      }
      break;
    }
    case 'drop': {
      if (ev.drop) {
        drops.set(ev.drop.id, ev.drop);
        effects.addDrop(ev.drop);
      }
      break;
    }
    case 'dropGone': {
      drops.delete(ev.id);
      effects.removeDrop(ev.id);
      break;
    }
    case 'pickup': {
      drops.delete(ev.id);
      effects.removeDrop(ev.id);
      if (ev.by === myId) {
        if (ev.hp !== undefined) local.hp = ev.hp;
        sfx.pickup(ev.dropKind === 'health');
        hud.toast(ev.dropKind === 'health' ? '+45 HP MEDKIT' : '+AMMO CRATE REFILLED', ev.dropKind);
      } else {
        const r = remotes.get(ev.by);
        if (r && ev.hp !== undefined) { r.hp = ev.hp; if (r.tag) r.tag.setHp(r.hp, r.maxHp); }
      }
      break;
    }
    case 'ping': {
      const col = (CHARACTERS[ev.char] || CHARACTERS[0]).accent;
      effects.addPing(ev.x, ev.y, ev.z, col, ev.pkind || 'loc', ev.byName || '');
      sfx.ping(ev.pkind === 'enemy');
      break;
    }
    case 'specPickup': {
      const pad = specPads.find((p) => p.id === ev.padId);
      if (pad) pad.available = false;
      effects.setSpecialistPadAvailable(ev.padId, false);
      const sp = SPEC_MAP.get(ev.specId);
      if (ev.by === myId && sp) {
        local.spec = sp.id;
        local.specEnergy = ev.energy ?? 100;
        local.specActive = true;
        local.railCharging = false;
        local.railCharge = 0;
        cancelReload();
        viewModel.setWeapon(sp.id);
        sfx.specPickup();
        hud.setSpecialist(local.spec, local.specEnergy, true);
        hud.toast(`${sp.name} EQUIPPED · ${sp.desc.toUpperCase()}`, 'ammo');
      } else if (sp && ev.byName) {
        hud.feed(`<b>${esc(ev.byName)}</b> picked up <span class="wpn">${esc(sp.short)}</span>`);
      }
      break;
    }
    case 'specReady': {
      const pad = specPads.find((p) => p.id === ev.padId);
      if (pad) {
        pad.available = true;
        if (ev.x !== undefined && ev.z !== undefined) {
          pad.x = ev.x; pad.y = ev.y ?? 0; pad.z = ev.z;
        }
      }
      effects.setSpecialistPadAvailable(ev.padId, true, ev.x ?? null, ev.y ?? null, ev.z ?? null);
      break;
    }
    case 'specFx': {
      if (ev.fx === 'slam') {
        effects.gravitySlam(ev.x, ev.y, ev.z, ev.radius || 9.5);
        const d = Math.hypot(ev.x - local.x, ev.y - local.y, ev.z - local.z);
        sfx.gravitySlam(clamp(1 - d / 55, 0.15, 1));
        shakeByDistance(ev.x, ev.y, ev.z, 0.95);
      } else if (ev.fx === 'beam') {
        effects.vaporizeBeam(ev.x0, ev.y0, ev.z0, ev.x1, ev.y1, ev.z1);
        if (ev.by !== myId) {
          const d = Math.hypot(ev.x0 - local.x, ev.y0 - local.y, ev.z0 - local.z);
          if (d < 40) sfx.skullBeam(clamp(1 - d / 40, 0.1, 0.6));
        }
      }
      break;
    }
    case 'mirrorAdd': {
      if (ev.mirror) {
        mirrors.set(ev.mirror.id, ev.mirror);
        effects.addMirror(ev.mirror);
        const d = Math.hypot(ev.mirror.x - local.x, ev.mirror.z - local.z);
        if (d < 42) sfx.mirrorDeploy();
      }
      break;
    }
    case 'mirrorGone': {
      mirrors.delete(ev.id);
      effects.removeMirror(ev.id);
      break;
    }
    case 'meleeFx': {
      effects.meleeSlash(ev.x, ev.y, ev.z, ev.dx, ev.dy, ev.dz, !!ev.parried);
      if (ev.by !== myId) {
        const d = Math.hypot(ev.x - local.x, ev.y - local.y, ev.z - local.z);
        if (d < 28) {
          if (ev.parried) sfx.parry();
          else sfx.melee();
        }
      }
      break;
    }
    case 'parry': {
      const p = projectiles.get(ev.projId);
      if (p) {
        p.owner = ev.by;
        p.x = ev.x; p.y = ev.y; p.z = ev.z;
        p.vx = ev.vx; p.vy = ev.vy; p.vz = ev.vz;
        p.age = 0;
        p.parried = true;
      }
      effects.orientedRing(ev.x, ev.y, ev.z, 0, 1, 0, 0xffe84d, 2.8, 0.32);
      if (ev.by === myId) {
        viewModel.playMelee(true);
        sfx.parry();
        shake = Math.max(shake, 0.28);
        local.lastCombatAt = gameTime;
        const lbl = ev.projType === 'rocket' ? 'ROCKET PARRY' : 'BULLET PARRY';
        hud.pushMedal(lbl, 35, '#ffe84d');
      }
      break;
    }
    case 'knock': {
      if (ev.target === myId && local.alive) {
        local.vx += Number(ev.vx) || 0;
        local.vz += Number(ev.vz) || 0;
        local.vy = Math.max(local.vy, Number(ev.vy) || 5.5);
        local.onGround = false;
        local.sliding = false;
        shake = Math.max(shake, 0.24);
      }
      break;
    }
    case 'kill': {
      const wn = String(ev.weapon || '').toUpperCase();
      const medals = Array.isArray(ev.medals) ? ev.medals : [];
      const tagHtml = medals.slice(0, 2).map((m) => `<span class="mtag">${esc(m)}</span>`).join('');
      if (ev.killer) {
        hud.feed(`<b>${esc(ev.killerName)}</b> <span class="wpn">${wn}</span> <b>${esc(ev.victimName)}</b>${tagHtml}`);
      } else {
        hud.feed(`<b>${esc(ev.victimName)}</b> eliminated`);
      }
      if (ev.victim === myId) {
        local.alive = false;
        local.hp = 0;
        local.streak = 0;
        local.spec = null;
        local.specEnergy = 0;
        local.specActive = false;
        hud.setSpecialist(null, 0, false);
        local.respawnAt = gameTime + RESPAWN_DELAY;
        endGrapple();
        resetMotion();
        hud.setDead(true, ev.killerName || 'the alleys');
        effects.deathBurst(local.x, local.y, local.z, CHARACTERS[local.char].accent);
        if (localChar) localChar.root.visible = false;
      } else {
        const r = remotes.get(ev.victim);
        if (r) {
          r.alive = false; r.hp = 0; r.grap = null;
          if (r.tag) r.tag.setHp(0, r.maxHp);
          setRemoteVisible(r);
          effects.deathBurst(r.x, r.y, r.z, (CHARACTERS[r.char] || CHARACTERS[0]).accent);
        }
      }
      if (ev.killer === myId) {
        local.streak = ev.streak || (local.streak + 1);
        local.lastCombatAt = gameTime;
        hud.hitmarker(true, 0, medals.includes('BANK SHOT'));
        sfx.hit(true);
        draftHand = dealCards(3, local.cards);
        const medalColors = {
          'PARRY KILL': '#ffe84d',
          'SLINGSHOT KILL': '#2ec99b',
          'BANK SHOT': '#e9f542',
          'RECOIL JUMP': '#ff6b35',
          'AIRBORNE': '#52f2ff',
          'KINETIC SLASH': '#52f2ff',
          'DOUBLE KILL': '#ff9e38',
          'TRIPLE KILL': '#ff5252',
          'MEGA KILL': '#ff3870',
        };
        medals.forEach((m, i) => {
          const col = medalColors[m] || '#ffcf48';
          const pts = m === 'PARRY KILL' || m === 'SLINGSHOT KILL' || m === 'TRIPLE KILL' ? 50 : (m === 'RECOIL JUMP' ? 35 : 25);
          setTimeout(() => {
            hud.pushMedal(m, pts, col);
            sfx.medal(m);
          }, i * 190);
        });
      }
      break;
    }
    case 'respawn': {
      if (ev.id === myId) {
        resetMotion(ev.x, ev.z);
        local.alive = true;
        local.maxHp = ev.maxHp ?? local.stats.maxHp;
        local.hp = ev.hp ?? local.maxHp;
        local.ammo = makeInitialAmmo();
        local.spec = null; local.specEnergy = 0; local.specActive = false;
        hud.setSpecialist(null, 0, false);
        viewModel.setWeapon(local.primary);
        cancelReload();
        local.turn = 1;
        endGrapple();
        hud.setDead(false);
        draftHand = dealCards(3, local.cards);
      } else {
        const r = remotes.get(ev.id);
        if (r) {
          r.x = r.tx = ev.x; r.y = r.ty = 0; r.z = r.tz = ev.z;
          r.alive = true;
          r.maxHp = ev.maxHp ?? r.maxHp ?? 100;
          r.hp = ev.hp ?? r.maxHp;
          r.grap = null;
          if (r.tag) r.tag.setHp(r.hp, r.maxHp);
          setRemoteVisible(r);
        }
      }
      break;
    }
  }
}

function syncLocal(p) {
  local.hp = p.hp;
  if (p.maxHp !== undefined) local.maxHp = p.maxHp;
  local.kills = p.kills;
  local.deaths = p.deaths;
  local.score = p.score;
  if (p.alive !== local.alive) {
    if (!p.alive) {
      local.alive = false;
      endGrapple();
      resetMotion();
      if (localChar) localChar.root.visible = false;
      hud.setDead(true, '');
      if (local.respawnAt <= gameTime) local.respawnAt = gameTime + RESPAWN_DELAY;
    } else {
      local.alive = true;
      resetMotion(p.x, p.z);
      endGrapple();
      hud.setDead(false);
    }
  }
}

// ---------------------------------------------------------------- remotes
function makeTag(name, charIdx) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.2, 0.62, 1);
  const st = { name, accent: CHARACTERS[charIdx].accent, hp: 100, maxHp: 100 };
  const draw = () => {
    g.clearRect(0, 0, 256, 72);
    g.fillStyle = 'rgba(18, 22, 28, 0.72)';
    g.beginPath();
    g.roundRect(24, 6, 208, 56, 8);
    g.fill();
    g.font = '700 24px "Inter", "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f4f6f8';
    g.fillText(st.name, 128, 25);
    g.fillStyle = 'rgba(255, 255, 255, 0.16)';
    g.fillRect(46, 44, 164, 9);
    g.fillStyle = st.accent;
    g.fillRect(46, 44, 164 * clamp(st.hp / Math.max(1, st.maxHp), 0, 1), 9);
    tex.needsUpdate = true;
  };
  draw();
  return {
    sprite,
    set(name2, char2, hp, maxHp = st.maxHp) {
      st.name = name2;
      st.accent = (CHARACTERS[char2] || CHARACTERS[0]).accent;
      st.hp = hp;
      st.maxHp = maxHp;
      draw();
    },
    setHp(hp, maxHp = st.maxHp) {
      if (hp === st.hp && maxHp === st.maxHp) return;
      st.hp = hp;
      st.maxHp = maxHp;
      draw();
    },
    dispose() { mat.dispose(); tex.dispose(); },
  };
}

function buildRemoteMesh(r) {
  if (r.char3d) r.char3d.dispose();
  r.char3d = createCharacter(r.char);
  scene.add(r.char3d.root);
  r.char3d.root.position.set(r.x, r.y, r.z);
  r.char3d.root.rotation.y = r.yaw;
  r.speed = 0;
  if (!r.tag) {
    r.tag = makeTag(r.name, r.char);
    r.tag.setHp(r.hp, r.maxHp);
    scene.add(r.tag.sprite);
  }
  const hex = (CHARACTERS[r.char] || CHARACTERS[0]).hex;
  if (!r.rope) r.rope = makeRope(hex);
  r.rope.setColor(hex);
  r.rope.hide();
  setRemoteVisible(r);
}

function setRemoteVisible(r) {
  const vis = !!r.alive;
  if (r.char3d) r.char3d.root.visible = vis;
  if (r.tag) r.tag.sprite.visible = vis;
}

function upsertRemote(p) {
  let r = remotes.get(p.id);
  if (!r) {
    r = {
      id: p.id, name: p.name || 'RUNNER', char: p.char | 0,
      x: p.x ?? 0, y: p.y ?? 0, z: p.z ?? 0,
      tx: p.x ?? 0, ty: p.y ?? 0, tz: p.z ?? 0,
      yaw: p.yaw ?? 0, tyaw: p.yaw ?? 0,
      hp: p.hp ?? 100, maxHp: p.maxHp ?? 100, cards: p.cards ?? [],
      kills: p.kills ?? 0, deaths: p.deaths ?? 0, score: p.score ?? 0,
      alive: p.alive ?? true, speed: 0, weapon: 'gun', char3d: null, tag: null, rope: null,
      grap: p.g ?? null,
    };
    remotes.set(r.id, r);
    buildRemoteMesh(r);
    return r;
  }
  if (p.name) r.name = p.name;
  if (p.char !== undefined && (p.char | 0) !== r.char) {
    r.char = p.char | 0;
    if (r.tag) r.tag.set(r.name, r.char, p.hp ?? r.hp, p.maxHp ?? r.maxHp);
    buildRemoteMesh(r);
  }
  if (p.x !== undefined) {
    const far = Math.abs(p.x - r.tx) + Math.abs(p.z - r.tz) > 14;
    r.tx = p.x; r.ty = p.y ?? 0; r.tz = p.z;
    r.tyaw = p.yaw ?? r.tyaw;
    if (far) { r.x = r.tx; r.y = r.ty; r.z = r.tz; r.yaw = r.tyaw; }
  }
  if (p.maxHp !== undefined) r.maxHp = p.maxHp;
  if (p.hp !== undefined) {
    r.hp = p.hp;
    if (r.tag) r.tag.setHp(p.hp, r.maxHp);
  }
  if (p.kills !== undefined) r.kills = p.kills;
  if (p.deaths !== undefined) r.deaths = p.deaths;
  if (p.score !== undefined) r.score = p.score;
  if (p.g !== undefined) r.grap = p.g;
  if (p.alive !== undefined && p.alive !== r.alive) {
    r.alive = p.alive;
    setRemoteVisible(r);
    if (r.alive) { r.x = r.tx; r.y = r.ty; r.z = r.tz; r.grap = p.g ?? null; }
  }
  return r;
}

// ---------------------------------------------------------------- aiming + firing
let gameTime = 0;
const cooldownUntil = { gun: 0, shotgun: 0, smg: 0, rail: 0, rocket: 0 };
let shake = 0;
const _muzzle = new THREE.Vector3();
const _hand = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _projTmp = new THREE.Vector3();
const _aim = { hit: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, surface: null };

function tryWorldPing() {
  if (!joined || !local.alive || draftOpen) return;
  const hit = getAimPoint(_aim, true);
  if (!hit.hit) return;
  const kind = hit.surface === 'player' ? 'enemy' : 'loc';
  send({ t: 'ping', x: hit.x, y: hit.y, z: hit.z, kind });
}

function tryUseSpecialist() {
  if (!joined || !local.alive || draftOpen || !local.specActive || !local.spec) return;
  const sp = SPEC_MAP.get(local.spec);
  if (!sp || local.specEnergy <= 0 || gameTime < local.specCoolUntil) return;
  local.specCoolUntil = gameTime + sp.cooldown;
  const effCost = Math.max(1, Math.round(sp.cost * (local.stats?.specCostMult || 1)));
  local.specEnergy = Math.max(0, local.specEnergy - effCost);

  camera.getWorldDirection(_camFwd);
  if (fpsMode) {
    viewModel.getMuzzleWorld(sp.id, _muzzle);
    _muzzle.lerp(camera.position, 0.22);
    const mDx = _muzzle.x - camera.position.x, mDy = _muzzle.y - camera.position.y, mDz = _muzzle.z - camera.position.z;
    const mLen = Math.hypot(mDx, mDy, mDz);
    if (mLen > 0.05) {
      const mHit = raycastCity(city, camera.position.x, camera.position.y, camera.position.z, mDx / mLen, mDy / mLen, mDz / mLen, mLen + 0.18);
      if (mHit) {
        const safe = Math.max(0.08, mHit.t - 0.18);
        _muzzle.set(
          camera.position.x + (mDx / mLen) * safe,
          camera.position.y + (mDy / mLen) * safe,
          camera.position.z + (mDz / mLen) * safe
        );
      }
    }
  } else {
    localChar.root.position.set(local.x, local.y, local.z);
    localChar.getMuzzle('gun', _muzzle);
  }

  getAimPoint(_aim, true);
  let dx = _aim.x - _muzzle.x, dy = _aim.y - _muzzle.y, dz = _aim.z - _muzzle.z;
  const dl = Math.hypot(dx, dy, dz);
  const fwdDot = dl > 1e-4 ? (dx * _camFwd.x + dy * _camFwd.y + dz * _camFwd.z) / dl : -1;
  if (dl < 1.5 || fwdDot < 0.35) { dx = _camFwd.x; dy = _camFwd.y; dz = _camFwd.z; }
  else { dx /= dl; dy /= dl; dz /= dl; }
  if (settings.aimAssist && (sp.id === 'chakram' || sp.id === 'skull')) {
    [dx, dy, dz] = applyAimAssist(city, [_muzzle.x, _muzzle.y, _muzzle.z], [dx, dy, dz], sp.id === 'chakram' ? 'chakram' : 'gun', remotes.values(), myId);
  }

  viewModel.kick(sp.id);
  hud.kickCrosshair(sp.id === 'ragnarok' ? 1.8 : 0.9);

  let shotId = null;
  if (sp.id === 'ragnarok') {
    // Ground slam leap/drop impulse
    local.vy = Math.min(local.vy, -8);
    if (local.onGround) local.vy = 4.2;
    cam.recoilPitch = Math.min(0.12, cam.recoilPitch + 0.08);
  } else if (sp.id === 'skull') {
    sfx.skullBeam(1);
    cam.recoilPitch = Math.max(-0.06, cam.recoilPitch - 0.004);
    applyWeaponPushback('gun', dx, dy, dz, null, 0.72);
  } else if (sp.id === 'chakram' || sp.id === 'hellfire') {
    const pType = sp.id === 'chakram' ? 'chakram' : 'flame';
    shotId = nextShotId++;
    const dirs = expandShotDirs([dx, dy, dz], pType, shotId);
    const mods = projectileModsFor(pType, local.stats);
    const proj = makeProjectile(pType, myId, shotId, [_muzzle.x, _muzzle.y, _muzzle.z], dirs[0], mods);
    projectiles.set(proj.id, proj);
    effects.addProjectile(proj, sp.accent);
    effects.muzzleFlash(_muzzle.x, _muzzle.y, _muzzle.z, sp.accent, pType === 'flame');
    playWeaponSfx(pType, 1);
    cam.recoilPitch = Math.max(-0.08, cam.recoilPitch - (pType === 'chakram' ? 0.015 : 0.004));
    applyWeaponPushback(pType, dx, dy, dz);
  }

  send({
    t: 'specUse', shotId,
    px: _muzzle.x, py: _muzzle.y, pz: _muzzle.z,
    dx, dy, dz,
  });

  if (local.specEnergy <= 0) {
    local.spec = null;
    local.specActive = false;
    viewModel.setWeapon(local.primary);
  }
  hud.setSpecialist(local.spec, local.specEnergy, local.specActive);
}

function beginPrimaryTrigger() {
  if (!joined || !local.alive || draftOpen) return;
  if (local.specActive && local.spec) {
    fireGunHeld = true;
    tryUseSpecialist();
    return;
  }
  if (local.primary === 'rail') {
    // Hold-to-charge Railgun!
    const a = local.ammo.rail;
    if (local.reloadWeapon === 'rail' && gameTime < local.reloadEnd) return;
    if (!a || a.mag <= 0) {
      if (a && a.res > 0) startReload('rail');
      else { sfx.dryFire(); hud.toast('OUT OF AMMO · KILL FOR DROPS', 'warn'); }
      return;
    }
    if (gameTime < (cooldownUntil.rail || 0)) return;
    local.railCharging = true;
    local.railCharge = 0.08;
    local.railTickT = 0;
    fireGunHeld = true;
    return;
  }
  fireGunHeld = true;
  tryFire(local.primary);
}

function endPrimaryTrigger() {
  fireGunHeld = false;
  if (local.railCharging) {
    const ch = clamp(local.railCharge, 0.25, 1.0);
    local.railCharging = false;
    local.railCharge = 0;
    tryFire('rail', ch);
  }
}

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, tMin, tMax) {
  const fx = ox - cx, fy = oy - cy, fz = oz - cz;
  const b = fx * dx + fy * dy + fz * dz;
  const c = fx * fx + fy * fy + fz * fz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= tMin && t <= tMax ? t : -1;
}

function getAimPoint(out = _aim, includePlayers = true) {
  camera.getWorldDirection(_camFwd);
  const cp = camera.position;
  // In FPS mode cast straight from the eye; in TPS start cleanly PAST the player's body plane
  const startOff = fpsMode ? 0.12 : (cam.curDist + 0.35);
  const ox = cp.x + _camFwd.x * startOff;
  const oy = cp.y + _camFwd.y * startOff;
  const oz = cp.z + _camFwd.z * startOff;
  const maxD = 180;

  let bestT = maxD;
  let hit = false;
  let surface = null;
  let nx = 0, ny = 1, nz = 0;

  const h = raycastCity(city, ox, oy, oz, _camFwd.x, _camFwd.y, _camFwd.z, maxD);
  if (h) {
    bestT = h.t;
    hit = true;
    surface = h.surface;
    nx = h.nx; ny = h.ny; nz = h.nz;
  }

  if (includePlayers) {
    for (const r of remotes.values()) {
      if (!r.alive) continue;
      const t1 = raySphere(ox, oy, oz, _camFwd.x, _camFwd.y, _camFwd.z, r.x, r.y + BODY.torso.y, r.z, BODY.torso.r + 0.14, 0.1, bestT);
      if (t1 > 0 && t1 < bestT) { bestT = t1; hit = true; surface = 'player'; }
      const t2 = raySphere(ox, oy, oz, _camFwd.x, _camFwd.y, _camFwd.z, r.x, r.y + BODY.head.y, r.z, BODY.head.r + 0.14, 0.1, bestT);
      if (t2 > 0 && t2 < bestT) { bestT = t2; hit = true; surface = 'player'; }
    }
  }

  out.hit = hit;
  out.surface = surface;
  out.nx = nx; out.ny = ny; out.nz = nz;
  out.x = ox + _camFwd.x * bestT;
  out.y = oy + _camFwd.y * bestT;
  out.z = oz + _camFwd.z * bestT;
  return out;
}

// Apply Newtonian firing pushback impulse opposite the shot vector!
// Heavier weapons (Scattergun, charged Railgun, Rocket Launcher) kick noticeably harder,
// and shooting downward/backward mid-air (or on the ground with heavy weapons) enables recoil-jumps!
function applyWeaponPushback(type, dx, dy, dz, charge = null, scaleOverride = 1) {
  if (!local.alive || grapple.state === 'cling') return;
  const imp = weaponPushback(type, charge, local.stats) * scaleOverride;
  if (imp <= 0.01) return;

  const airborne = !local.onGround || local.sliding || wallRun.active;
  const hScale = airborne ? 1.0 : 0.58;
  local.vx -= dx * imp * hScale;
  local.vz -= dz * imp * hScale;

  // Vertical impulse: full lift while airborne, or pop cleanly off the floor if blasting straight down!
  const upKick = -dy * imp;
  if (airborne) {
    local.vy = clamp(local.vy + upKick * 0.92, -26, 22);
    if (upKick > 2.2) local.recoilJumpUntil = gameTime + 1.8;
  } else if (upKick > 3.0) {
    local.vy = Math.max(local.vy, upKick * 0.88);
    local.onGround = false;
    local.sliding = false;
    local.recoilJumpUntil = gameTime + 1.8;
  }

  // Soft ceiling on horizontal recoil speed so stacked impulse cards feel fast & controllable
  const maxRecoilSpd = 28 * Math.max(1, local.stats?.moveMult || 1);
  const hSpd = Math.hypot(local.vx, local.vz);
  if (hSpd > maxRecoilSpd) {
    const s = maxRecoilSpd / hSpd;
    local.vx *= s;
    local.vz *= s;
  }
}

function tryFire(type, railCharge = null) {
  if (!joined || !local.alive || draftOpen) return;
  const w = WEAPONS[type];
  if (!w || gameTime < (cooldownUntil[type] || 0)) return;
  if (local.reloadWeapon === type && gameTime < local.reloadEnd) return;

  // Enforce ammo depletion + auto-reload
  const a = local.ammo[type];
  if (a) {
    if (a.mag <= 0) {
      if (a.res > 0) startReload(type);
      else {
        cooldownUntil[type] = gameTime + 0.35;
        sfx.dryFire();
        hud.toast('OUT OF AMMO · KILL FOR DROPS', 'warn');
      }
      return;
    }
    a.mag = Math.max(0, a.mag - 1);
  }

  const cdMult = type === 'rocket' ? local.stats.rocketCdMult : local.stats.gunCdMult;
  cooldownUntil[type] = gameTime + w.cooldown * cdMult;

  if (type === 'rocket') {
    local.vmRocketUntil = gameTime + 0.55;
    viewModel.setWeapon('rocket');
  } else {
    local.vmRocketUntil = 0;
    viewModel.setWeapon(type);
  }

  // Compute muzzle position cleanly right at barrel tip (never inside a nearby wall!)
  camera.getWorldDirection(_camFwd);
  if (fpsMode) {
    viewModel.getMuzzleWorld(type, _muzzle);
    _muzzle.lerp(camera.position, 0.22);
    // Guard against barrel poking into a close wall/pillar: pull muzzle cleanly out of solid geometry
    const mDx = _muzzle.x - camera.position.x, mDy = _muzzle.y - camera.position.y, mDz = _muzzle.z - camera.position.z;
    const mLen = Math.hypot(mDx, mDy, mDz);
    if (mLen > 0.05) {
      const mHit = raycastCity(city, camera.position.x, camera.position.y, camera.position.z, mDx / mLen, mDy / mLen, mDz / mLen, mLen + 0.18);
      if (mHit) {
        const safe = Math.max(0.08, mHit.t - 0.18);
        _muzzle.set(
          camera.position.x + (mDx / mLen) * safe,
          camera.position.y + (mDy / mLen) * safe,
          camera.position.z + (mDz / mLen) * safe
        );
      }
    }
  } else {
    localChar.root.position.set(local.x, local.y, local.z);
    localChar.getMuzzle(type === 'rocket' ? 'rocket' : 'gun', _muzzle);
  }

  getAimPoint(_aim, true);
  let dx = _aim.x - _muzzle.x, dy = _aim.y - _muzzle.y, dz = _aim.z - _muzzle.z;
  const dl = Math.hypot(dx, dy, dz);
  // Never allow aim vector to point backward toward the camera/gun if target is close!
  const fwdDot = dl > 1e-4 ? (dx * _camFwd.x + dy * _camFwd.y + dz * _camFwd.z) / dl : -1;
  if (dl < 1.5 || fwdDot < 0.35) {
    dx = _camFwd.x; dy = _camFwd.y; dz = _camFwd.z;
  } else {
    dx /= dl; dy /= dl; dz /= dl;
  }
  // Subtle direct-fire aim assist (gentle magnetism within a tight cone; skips rockets)
  if (settings.aimAssist) {
    [dx, dy, dz] = applyAimAssist(city, [_muzzle.x, _muzzle.y, _muzzle.z], [dx, dy, dz], type, remotes.values(), myId);
  }

  const shotId = nextShotId++;
  const col = CHARACTERS[local.char].accent;
  const chargeVal = type === 'rail' ? clamp(railCharge ?? 0.5, 0.2, 1.0) : null;
  const mods = projectileModsFor(type, local.stats, chargeVal);
  const dirs = expandShotDirs([dx, dy, dz], type, shotId);

  for (let k = 0; k < dirs.length; k++) {
    const pid = dirs.length === 1 ? shotId : shotId * 1000 + k;
    const proj = makeProjectile(type, myId, pid, [_muzzle.x, _muzzle.y, _muzzle.z], dirs[k], mods);
    projectiles.set(proj.id, proj);
    effects.addProjectile(proj, col);
  }
  effects.muzzleFlash(_muzzle.x, _muzzle.y, _muzzle.z, col, type === 'rocket' || type === 'shotgun' || type === 'rail');

  local.weapon = type;
  localChar.flashFire(type === 'rocket' ? 'rocket' : 'gun');
  viewModel.kick(type);
  hud.markWeapon(local.primary);
  const kickVis = (type === 'rocket' || type === 'shotgun' || type === 'rail' ? 1.45 : 0.65) * Math.min(1.6, local.stats.recoilMult);
  hud.kickCrosshair(kickVis);
  playWeaponSfx(type, 1);

  const chargeRecoil = type === 'rail' ? (0.65 + (chargeVal || 0.5) * 0.75) : 1;
  const baseKick = (w.recoil || 0.01) * chargeRecoil;
  cam.recoilPitch = Math.max(-0.14, cam.recoilPitch - baseKick * local.stats.recoilMult);

  // Physical recoil pushback opposite the shot vector (scaled by weapon & charge!)
  applyWeaponPushback(type, dx, dy, dz, chargeVal);
  if (type === 'rocket' || type === 'shotgun' || (type === 'rail' && (chargeVal || 0.5) > 0.6)) {
    shake = Math.max(shake, type === 'rocket' ? 0.16 : 0.09);
  }

  local.lastCombatAt = gameTime;
  send({
    t: 'fire', type, shotId, charge: chargeVal,
    px: _muzzle.x, py: _muzzle.y, pz: _muzzle.z,
    dx, dy, dz,
    air: !local.onGround && local.y > 0.6,
    grap: grapple.state === 'pull' || grapple.state === 'cling',
    rec: gameTime < local.recoilJumpUntil,
  });

  // Auto-reload cleanly if magazine just emptied
  if (a && a.mag === 0 && a.res > 0) startReload(type);
}

// ---------------------------------------------------------------- Kinetic Melee / Rocket Parry [F] & 45° Energy Mirror [T]
const PARRY_CD = 0.82;
const MIRROR_CD = 5.5;

function tryMeleeParry() {
  if (!joined || !local.alive || draftOpen || settingsOpen) return;
  if (gameTime < local.parryCoolUntil) return;
  local.parryCoolUntil = gameTime + PARRY_CD;
  local.lastCombatAt = gameTime;

  camera.getWorldDirection(_camFwd);
  const px = local.x, py = local.y + 1.32, pz = local.z;
  viewModel.playMelee(false);
  sfx.melee();
  hud.kickCrosshair(1.1);
  // Crisp forward kinetic lunge burst
  local.vx += _camFwd.x * 3.4;
  local.vz += _camFwd.z * 3.4;

  send({
    t: 'melee',
    px, py, pz,
    dx: _camFwd.x, dy: _camFwd.y, dz: _camFwd.z,
    air: !local.onGround && local.y > 0.6,
    grap: grapple.state === 'pull' || grapple.state === 'cling',
    rec: gameTime < local.recoilJumpUntil,
  });
}

function tryDeployMirror() {
  if (!joined || !local.alive || draftOpen || settingsOpen) return;
  if (gameTime < local.mirrorCoolUntil) return;

  camera.getWorldDirection(_camFwd);
  const hit = getAimPoint(_aim, false);
  let mx, my, mz;
  if (hit.hit && Math.hypot(hit.x - local.x, hit.z - local.z) <= 15 && hit.surface === 'ground') {
    mx = hit.x; my = hit.y; mz = hit.z;
  } else {
    const dist = hit.hit ? clamp(Math.hypot(hit.x - local.x, hit.z - local.z) - 0.9, 2.6, 8.0) : 5.4;
    mx = clamp(local.x + Math.sin(cam.yaw) * dist, -HALF + 2.2, HALF - 2.2);
    mz = clamp(local.z + Math.cos(cam.yaw) * dist, -HALF + 2.2, HALF - 2.2);
    my = floorHeightAt(city, mx, mz, local.y + 1.5, 0.25, 0.55);
  }
  // Angle panel at 45° relative to player's view so firing straight down an alley banks bullets 90° around corners!
  const rotY = cam.yaw + Math.PI / 4;
  local.mirrorCoolUntil = gameTime + MIRROR_CD;
  sfx.mirrorDeploy();
  hud.toast('45° ENERGY MIRROR DEPLOYED (16s)', 'ammo');
  send({ t: 'mirror', x: mx, y: my, z: mz, rotY });
}

// ---------------------------------------------------------------- improved kinetic slingshot grapple (buildings, ledges & ground!)
function isNearRoofEdge(hit) {
  if (!hit || hit.surface !== 'building') return false;
  if (hit.ny > 0.5) return true;
  for (const b of city.buildings) {
    if (hit.x >= b.x - b.w / 2 - 0.35 && hit.x <= b.x + b.w / 2 + 0.35 &&
        hit.z >= b.z - b.d / 2 - 0.35 && hit.z <= b.z + b.d / 2 + 0.35 &&
        Math.abs(hit.y - b.h) < 2.6) {
      return true;
    }
  }
  return false;
}

const _gCamRight = new THREE.Vector3();
const _gCamUp = new THREE.Vector3();
const _gProbeOffsets = [
  [0, -0.045], [0, -0.085], [-0.045, -0.03], [0.045, -0.03], [-0.055, 0.02], [0.055, 0.02],
];

function findGrappleTarget(out = _aim) {
  const hx = local.x, hy = local.y + 1.2, hz = local.z;
  const maxRange = GR.range * local.stats.grappleRangeMult;

  const hit = getAimPoint(out, false);
  if (hit.hit && (hit.surface === 'building' || hit.surface === 'ground')) {
    const range = Math.hypot(hit.x - hx, hit.y - hy, hit.z - hz);
    if (range >= 1.8 && range <= maxRange) {
      return { hit, range, nearRoof: isNearRoofEdge(hit) };
    }
  }

  // Ledge-magnet fallback: when aiming just past a rooftop parapet or building edge,
  // fan 6 tight rays around the crosshair so mid-air rooftop grapples snap cleanly!
  camera.getWorldDirection(_camFwd);
  _gCamRight.crossVectors(_camFwd, _UP);
  if (_gCamRight.lengthSq() < 1e-4) _gCamRight.set(1, 0, 0);
  else _gCamRight.normalize();
  _gCamUp.crossVectors(_gCamRight, _camFwd).normalize();

  const cp = camera.position;
  const startOff = fpsMode ? 0.12 : (cam.curDist + 0.35);
  const ox = cp.x + _camFwd.x * startOff;
  const oy = cp.y + _camFwd.y * startOff;
  const oz = cp.z + _camFwd.z * startOff;

  let best = null;
  for (let i = 0; i < _gProbeOffsets.length; i++) {
    const [sx, sy] = _gProbeOffsets[i];
    let dx = _camFwd.x + _gCamRight.x * sx + _gCamUp.x * sy;
    let dy = _camFwd.y + _gCamRight.y * sx + _gCamUp.y * sy;
    let dz = _camFwd.z + _gCamRight.z * sx + _gCamUp.z * sy;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const h = raycastCity(city, ox, oy, oz, dx, dy, dz, maxRange + 2);
    if (!h || h.surface !== 'building') continue;
    const range = Math.hypot(h.x - hx, h.y - hy, h.z - hz);
    if (range < 2.0 || range > maxRange) continue;
    best = { hit: h, range, nearRoof: isNearRoofEdge(h) };
    break;
  }
  if (!best) return null;
  out.hit = true;
  out.surface = best.hit.surface;
  out.x = best.hit.x; out.y = best.hit.y; out.z = best.hit.z;
  out.nx = best.hit.nx; out.ny = best.hit.ny; out.nz = best.hit.nz;
  return { hit: out, range: best.range, nearRoof: best.nearRoof };
}

function tryGrapple() {
  if (!joined || !local.alive || draftOpen || grapple.state !== 'idle' || grapple.cool > 0) return;
  const res = findGrappleTarget(_aim);
  if (!res) { grapple.cool = 0.12; return; }
  const { hit, range, nearRoof } = res;
  const hx = local.x, hy = local.y + 1.2, hz = local.z;

  // Cancel wall-run cleanly if grappling mid-wallrun
  wallRun.active = false;
  wallRun.side = 0;

  grapple.state = 'flying';
  grapple.surface = hit.surface;
  if (hit.surface === 'ground') {
    grapple.ax = hit.x;
    grapple.ay = Math.max(0.14, hit.y + 0.14);
    grapple.az = hit.z;
  } else {
    grapple.ax = hit.x + hit.nx * 0.1;
    grapple.ay = hit.y + hit.ny * 0.1;
    grapple.az = hit.z + hit.nz * 0.1;
  }
  grapple.nx = hit.nx; grapple.ny = hit.ny; grapple.nz = hit.nz;
  grapple.ox = hx; grapple.oy = hy; grapple.oz = hz;
  grapple.len = range;
  grapple.ropeLen = range;
  grapple.travel = 0;
  grapple.pullTime = 0;
  grapple.nearRoof = nearRoof;

  send({ t: 'grapple', on: true, x: grapple.ax, y: grapple.ay, z: grapple.az });
  const col = CHARACTERS[local.char].accent;
  effects.muzzleFlash(hx, hy, hz, col, false);
  sfx.grappleLaunch();
  hud.setGrapple('flying');
}

function endGrapple(silent = false) {
  if (grapple.state === 'idle') return;
  grapple.state = 'idle';
  grapple.cool = GR.cooldown;
  if (!silent) send({ t: 'grapple', on: false });
  hud.setGrapple('');
  if (localRope) localRope.hide();
}

// ---------------------------------------------------------------- projectiles
function detonate(id, x, y, z, color, radius = WEAPONS.rocket.splashRadius) {
  if (detonated.has(id)) return;
  detonated.add(id);
  if (detonated.size > 600) detonated.delete(detonated.values().next().value);
  effects.explosion(x, y, z, color, radius);
  const d = Math.hypot(x - local.x, y - (local.y + 1.2), z - local.z);
  sfx.explosion(clamp(1 - d / 55, 0.12, 1));
  shakeByDistance(x, y, z, 0.72);
}

function shakeByDistance(x, y, z, amount) {
  const d = Math.hypot(x - local.x, (y - 1.2) - (local.y + 1.2), z - local.z);
  const f = clamp(1 - d / 28, 0, 1);
  if (f > 0) shake = Math.max(shake, amount * f * f + 0.06 * f);
}

const _projTargets = [];
const _activeMirrors = [];

function updateProjectiles(dt) {
  _projTargets.length = 0;
  for (const r of remotes.values()) if (r.alive) _projTargets.push(r);
  if (joined && local.alive && myId !== null) _projTargets.push(local);
  _activeMirrors.length = 0;
  for (const m of mirrors.values()) _activeMirrors.push(m);

  for (const [id, p] of projectiles) {
    const speed = Math.hypot(p.vx, p.vy, p.vz) || 1;
    const total = Math.max(1, Math.min(24, Math.ceil((speed * dt) / 0.25)));
    const sub = dt / total;
    const col = ownerColor(p.owner);
    let removed = false;

    for (let s = 0; s < total; s++) {
      const ev = advanceProjectile(city, p, sub, _projTargets, _activeMirrors);
      if (!ev) continue;
      if (ev.kind === 'bounce') {
        if (p.owner === myId || speed > 8) {
          effects.impact(ev.x, ev.y, ev.z, col, 'bounce', ev.nx, ev.ny, ev.nz, ev.surface);
          const d = Math.hypot(ev.x - local.x, ev.y - local.y, ev.z - local.z);
          if (d < 36 && (p.type !== 'shotgun' || (p.id % 1000) < 2)) sfx.ricochet(1 - d / 36);
        }
        continue;
      }
      projectiles.delete(id);
      effects.dropProjectile(id);
      if (p.type === 'rocket' || p.type === 'flame') detonate(id, ev.x, p.y, ev.z, col, p.splashRadius || WEAPONS[p.type].splashRadius);
      else effects.impact(ev.x, ev.y, ev.z, col, ev.kind);
      removed = true;
      break;
    }
    if (!removed) effects.syncProjectile(p, dt);
  }
}

// ---------------------------------------------------------------- fluid FPS 3D physics + wall-run + slide
let inputSendTimer = 0, inputLastX = startSpawn.x, inputLastY = 0, inputLastZ = startSpawn.z;

function updateLocal(dt) {
  const active = deployed && local.alive && !draftOpen && !settingsOpen;
  const typing = isTyping();
  const st = local.stats;
  grapple.cool = Math.max(0, grapple.cool - dt);
  local.jumpBuf = Math.max(0, local.jumpBuf - dt);
  local.slideCool = Math.max(0, local.slideCool - dt);
  local.jumpPadCool = Math.max(0, local.jumpPadCool - dt);
  wallRun.cool = Math.max(0, wallRun.cool - dt);

  // Camera-relative horizontal basis (right-handed: forward x up = right)
  let iz = 0, ix = 0;
  if (active && !typing) {
    if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  }
  const yaw = cam.yaw;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = -Math.cos(yaw), rz = Math.sin(yaw); // TRUE screen-right
  let mx = fx * iz + rx * ix, mz = fz * iz + rz * ix;
  const mlen = Math.hypot(mx, mz);
  if (mlen > 0) { mx /= mlen; mz /= mlen; }
  const moving = mlen > 0;
  const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const crouchHeld = active && !typing && (keys.has('ControlLeft') || keys.has('ControlRight'));
  const maxSpeed = (running ? MOVE_RUN : MOVE_WALK) * st.moveMult;
  const gravPlayer = GRAV_PLAYER * st.gravMult;
  const jumpVel = JUMP_V * st.jumpMult;
  const reelSpeed = GR.reelSpeed * st.grappleSpeedMult;

  // ---- finish active reload & update Railgun hold-to-charge
  if (local.reloadWeapon && gameTime >= local.reloadEnd) {
    const rw = WEAPONS[local.reloadWeapon];
    const ra = local.ammo[local.reloadWeapon];
    if (rw && ra && ra.res > 0) {
      const capMag = Math.max(1, Math.round(rw.magSize * (local.stats?.magMult || 1)));
      const take = Math.min(capMag - ra.mag, ra.res);
      ra.mag += take;
      ra.res -= take;
    }
    cancelReload();
  }
  if (local.railCharging) {
    if (!active || local.primary !== 'rail') {
      local.railCharging = false;
      local.railCharge = 0;
    } else {
      local.railCharge = Math.min(1, local.railCharge + dt / WEAPONS.rail.chargeTime);
      local.railTickT -= dt;
      if (local.railTickT <= 0) {
        local.railTickT = local.railCharge >= 0.99 ? 0.22 : 0.11;
        sfx.railChargeTick(local.railCharge);
      }
    }
  }

  // ---- upgraded slingshot grapple state machine
  if (grapple.state !== 'idle' && (!active || !keys.has('KeyE'))) {
    // Slingshot release: preserve swing momentum and pop smoothly upward over rooftops or fast whips!
    if (grapple.state === 'pull') {
      const hSpd = Math.hypot(local.vx, local.vz);
      if (grapple.nearRoof && local.vy > -3) {
        local.vy = Math.max(local.vy, 7.0 * st.jumpMult);
      } else if (hSpd > 9.5 && local.vy > -4) {
        local.vy = Math.max(local.vy, 5.2 * st.jumpMult);
      }
    }
    endGrapple();
  }
  if (grapple.state === 'flying') {
    grapple.travel += GR.hookSpeed * dt;
    if (grapple.travel >= grapple.len) {
      grapple.travel = grapple.len;
      grapple.state = 'pull';
      grapple.pullTime = 0;
      local.onGround = false;
      local.airJumps = 1 + (st.extraAirJumps || 0); // grapple latch refreshes air jumps!
      local.sliding = false;
      wallRun.active = false;
      wallRun.side = 0;
      const targetY = grapple.surface === 'ground'
        ? Math.max(grapple.ay + 0.95, local.y + 1.05)
        : (grapple.nearRoof ? grapple.ay + 1.15 : grapple.ay);
      const dxA = local.x - grapple.ax;
      const dyA = (local.y + 1.2) - targetY;
      const dzA = local.z - grapple.az;
      const L = Math.hypot(dxA, dyA, dzA) || 1;
      grapple.ropeLen = L;
      const ux = dxA / L, uy = dyA / L, uz = dzA / L;
      const vOut = local.vx * ux + local.vy * uy + local.vz * uz;
      if (vOut > 0) {
        local.vx -= vOut * ux;
        local.vy -= vOut * uy;
        local.vz -= vOut * uz;
      }
      // Crisp initial whip-in that preserves existing sideways swing speed!
      const kick = 11.6 * st.grappleSpeedMult;
      local.vx -= ux * kick;
      local.vy -= uy * kick;
      local.vz -= uz * kick;
      local.vy = Math.max(local.vy, grapple.surface === 'ground' ? 3.6 : 3.4);
      effects.impact(grapple.ax, grapple.ay, grapple.az, CHARACTERS[local.char].accent, 'bounce', grapple.nx, grapple.ny, grapple.nz);
      sfx.grappleLatch();
      shake = Math.max(shake, 0.12);
      hud.setGrapple('pull');
    }
  }

  let vx = local.vx, vy = local.vy, vz = local.vz;
  let onGround = local.onGround;
  const wasOnGround = onGround;
  const gripping = grapple.state === 'pull' || grapple.state === 'cling';

  if (onGround) {
    local.coyote = 0.13;
    local.airJumps = 1 + (st.extraAirJumps || 0); // refresh double/triple jumps on ground/rooftop!
    wallRun.active = false;
    wallRun.side = 0;
    wallRun.lastNx = 0; wallRun.lastNz = 0;
  } else {
    local.coyote = Math.max(0, local.coyote - dt);
  }

  // ---- detect / maintain wall-running (airborne next to tight building walls!)
  const curFloor = floorHeightAt(city, local.x, local.z, local.y, 0.42, 0.55);
  const canWallRun = active && !onGround && grapple.state === 'idle' && (local.y - curFloor > 0.22 || vy > 0);
  if (canWallRun) {
    const probeY = local.y + 1.05;
    const rightHit = findWall(city, local.x, probeY, local.z, rx, rz, 0.96);
    const leftHit = findWall(city, local.x, probeY, local.z, -rx, -rz, 0.96);

    if (wallRun.active) {
      const keepHit = wallRun.side === 1 ? rightHit : leftHit;
      const wallStillAligned = keepHit && (keepHit.nx * wallRun.nx + keepHit.nz * wallRun.nz > 0.7);
      wallRun.timer += dt;
      if (!wallStillAligned || wallRun.timer >= wallRun.maxTime || iz < 0) {
        wallRun.active = false;
        wallRun.side = 0;
        wallRun.lastNx = wallRun.nx;
        wallRun.lastNz = wallRun.nz;
        wallRun.cool = 0.22;
      } else {
        wallRun.nx = keepHit.nx;
        wallRun.nz = keepHit.nz;
      }
    } else if (iz > 0 && Math.hypot(vx, vz) > 3.2) {
      // Pick closest valid wall not on same-wall cooldown
      let pick = null, side = 0;
      const allowed = (h) => h && (wallRun.cool <= 0 || (h.nx * wallRun.lastNx + h.nz * wallRun.lastNz) < 0.75);
      const okR = allowed(rightHit), okL = allowed(leftHit);
      if (okR && (!okL || rightHit.dist <= leftHit.dist)) { pick = rightHit; side = 1; }
      else if (okL) { pick = leftHit; side = -1; }
      if (pick) {
        wallRun.active = true;
        wallRun.side = side;
        wallRun.nx = pick.nx;
        wallRun.nz = pick.nz;
        wallRun.timer = 0;
        wallRun.stepT = 0.14;
        local.airJumps = 1 + (st.extraAirJumps || 0); // wall-run refreshes air jumps!
        local.sliding = false;
        vy = Math.max(vy * 0.25, 2.6);
        sfx.wallStep();
      }
    }
  } else {
    wallRun.active = false;
    wallRun.side = 0;
  }

  // ---- state-specific velocity update
  if (grapple.state === 'pull') {
    onGround = false;
    local.sliding = false;
    grapple.pullTime += dt;
    // Smoothly arc over rooftop parapets (`nearRoof`) and keep ground grapples gliding above asphalt!
    const effAy = grapple.surface === 'ground'
      ? Math.max(grapple.ay + 0.95, local.y + 1.05)
      : (grapple.nearRoof ? grapple.ay + 1.15 : grapple.ay);
    const dxA = local.x - grapple.ax;
    const dyA = (local.y + 1.2) - effAy;
    const dzA = local.z - grapple.az;
    const L = Math.hypot(dxA, dyA, dzA) || 0.001;
    const ux = dxA / L, uy = dyA / L, uz = dzA / L;
    // Check if the player swung cleanly past the anchor so we auto-slingshot instead of yanking backward
    const lookDotToAnchor = -(fx * ux + fz * uz);
    const swungPast = grapple.pullTime > 0.28 && L < 4.8 && lookDotToAnchor < -0.35;

    if (local.jumpBuf > 0) {
      // High-energy Titanfall Slingshot Vault: keeps swing momentum + adds forward & upward pop!
      vy = Math.max(vy + 4.8, jumpVel * 1.16);
      vx += fx * 5.2 * st.grappleSpeedMult;
      vz += fz * 5.2 * st.grappleSpeedMult;
      if (grapple.nearRoof) local.airJumps = Math.max(local.airJumps, 1);
      local.jumpBuf = 0;
      endGrapple();
      sfx.jump();
    } else if (swungPast) {
      vy = Math.max(vy, 5.4 * st.jumpMult);
      endGrapple();
      sfx.jump();
    } else if (L <= GR.reach) {
      if (grapple.surface === 'ground') {
        const hSpd = Math.hypot(vx, vz);
        const targetSpd = Math.max(hSpd, 17.5 * st.moveMult);
        if (hSpd > 0.5) { vx = (vx / hSpd) * targetSpd; vz = (vz / hSpd) * targetSpd; }
        else { vx = fx * targetSpd; vz = fz * targetSpd; }
        vy = Math.max(vy, 5.0 * st.jumpMult);
        endGrapple();
        sfx.jump();
      } else if (grapple.nearRoof) {
        // Crisp auto-mantle vault right onto the rooftop!
        vx = -grapple.nx * 6.0 + fx * 4.2;
        vz = -grapple.nz * 6.0 + fz * 4.2;
        vy = 9.0 * st.jumpMult;
        local.airJumps = Math.max(local.airJumps, 1);
        endGrapple();
        sfx.jump();
      } else {
        grapple.state = 'cling';
        vx = vy = vz = 0;
        hud.setGrapple('cling');
      }
    } else {
      grapple.ropeLen = Math.max(GR.reach * 0.9, Math.min(grapple.ropeLen, L) - reelSpeed * dt);
      vy -= GR.pullGravity * st.gravMult * dt;
      const steerMult = st.airCtrlMult * (st.grappleSteerMult || 1);
      // Responsive WASD + look-orbit pendulum swing steering around the anchor!
      let sx = moving ? mx : 0;
      let sz = moving ? mz : 0;
      if (iz > 0) {
        sx += fx * 0.45;
        sz += fz * 0.45;
      }
      const sl = Math.hypot(sx, sz);
      if (sl > 0.01) {
        sx /= sl; sz /= sl;
        const mDotU = sx * ux + sz * uz;
        const tx = sx - mDotU * ux;
        const ty = -mDotU * uy;
        const tz = sz - mDotU * uz;
        const steer = GR.swingSteer * steerMult * dt;
        vx += tx * steer; vy += ty * steer; vz += tz * steer;
      }
      const vOut = vx * ux + vy * uy + vz * uz;
      const targetRadial = -reelSpeed;
      if (vOut > targetRadial) {
        const corr = (targetRadial - vOut) * Math.min(1, dt * 24);
        vx += ux * corr; vy += uy * corr; vz += uz * corr;
        const vOut2 = vx * ux + vy * uy + vz * uz;
        if (vOut2 > 0) { vx -= ux * vOut2; vy -= uy * vOut2; vz -= uz * vOut2; }
      }
      // Minimal tangential drag so pendulum whips carry real momentum!
      const tanDamp = Math.exp(-dt * 0.22);
      vx *= tanDamp; vz *= tanDamp;
    }
  } else if (grapple.state === 'cling') {
    onGround = false;
    vx = vy = vz = 0;
    if (local.jumpBuf > 0) {
      vx = grapple.nx * 7.2 + fx * 5.2;
      vz = grapple.nz * 7.2 + fz * 5.2;
      vy = 9.4 * st.jumpMult;
      local.jumpBuf = 0;
      endGrapple();
      sfx.jump();
    }
  } else if (wallRun.active) {
    // Fluid wall-running along tangent + instant high-energy wall-jump!
    const fDotN = fx * wallRun.nx + fz * wallRun.nz;
    let tx = fx - fDotN * wallRun.nx;
    let tz = fz - fDotN * wallRun.nz;
    const tl = Math.hypot(tx, tz);
    if (tl > 0.01) { tx /= tl; tz /= tl; }
    else { tx = -wallRun.nz * wallRun.side; tz = wallRun.nx * wallRun.side; }

    const curSpd = Math.hypot(vx, vz);
    const wMult = st.moveMult * (st.wallRunMult || 1);
    const wallSpd = clamp(Math.max(curSpd, 15.2 * wMult), 14.2 * wMult, 25.0 * wMult);

    if (local.jumpBuf > 0) {
      // Crisp Titanfall-style wall-jump: outward kick + forward boost + vertical pop!
      vx = tx * (wallSpd + 2.2) + wallRun.nx * 9.8;
      vz = tz * (wallSpd + 2.2) + wallRun.nz * 9.8;
      vy = Math.max(9.8 * st.jumpMult, vy + 7.2);
      wallRun.lastNx = wallRun.nx;
      wallRun.lastNz = wallRun.nz;
      wallRun.active = false;
      wallRun.side = 0;
      wallRun.cool = 0.28;
      local.jumpBuf = 0;
      sfx.jump();
    } else {
      // Hug wall gently & glide forward with low gravity
      vx = tx * wallSpd - wallRun.nx * 1.4;
      vz = tz * wallSpd - wallRun.nz * 1.4;
      vy = Math.max(-2.6, vy - 3.6 * st.gravMult * dt);
      wallRun.stepT -= dt;
      if (wallRun.stepT <= 0) {
        wallRun.stepT = 0.2;
        sfx.wallStep();
      }
    }
  } else {
    // Standard grounded / slide / fluid air-strafe locomotion
    const hSpd = Math.hypot(vx, vz);

    // Crouch-slide entry & decay
    if (onGround && crouchHeld) {
      if (!local.sliding && hSpd > 6.2 && local.slideCool <= 0) {
        local.sliding = true;
        local.slideTimer = 0.72;
        local.slideCool = 0.35;
        const boost = Math.min(24 * st.moveMult, hSpd * 1.32 * (st.slideMult || 1));
        vx = (vx / hSpd) * boost;
        vz = (vz / hSpd) * boost;
        sfx.slide();
      }
    } else {
      local.sliding = false;
    }

    // Jump / slide-hop / bunny-hop / DOUBLE JUMP!
    if (local.jumpBuf > 0 && active) {
      if (local.coyote > 0) {
        vy = jumpVel * (local.sliding ? 1.04 : 1.0);
        if (local.sliding) {
          vx *= 1.06; vz *= 1.06;
          local.sliding = false;
        }
        onGround = false;
        local.coyote = 0;
        local.jumpBuf = 0;
        sfx.jump();
      } else if (!onGround && local.airJumps > 0) {
        // Crisp Double Jump with optional directional air redirect!
        local.airJumps--;
        vy = Math.max(vy * 0.25, jumpVel * 0.96);
        if (moving) {
          const curH = Math.hypot(vx, vz);
          const djSpd = Math.max(curH, maxSpeed * 1.04);
          vx = lerp(vx, mx * djSpd, 0.65);
          vz = lerp(vz, mz * djSpd, 0.65);
        }
        local.jumpBuf = 0;
        local.doubleJumpMsgUntil = gameTime + 0.42;
        sfx.doubleJump();
      }
    }

    if (onGround) {
      if (local.sliding) {
        local.slideTimer -= dt;
        const decel = 8.5 * dt;
        const sp = Math.hypot(vx, vz);
        if (sp <= decel + 2.0 || local.slideTimer <= 0) {
          local.sliding = false;
        } else {
          // Gentle steering while sliding
          const scale = (sp - decel) / sp;
          vx = vx * scale + mx * 6.5 * dt;
          vz = vz * scale + mz * 6.5 * dt;
        }
      } else {
        const tvx = active && moving ? mx * maxSpeed : 0;
        const tvz = active && moving ? mz * maxSpeed : 0;
        const rate = moving ? GROUND_ACCEL : GROUND_DECEL;
        const dxv = tvx - vx, dzv = tvz - vz;
        const dist = Math.hypot(dxv, dzv);
        const maxDelta = rate * dt;
        if (dist <= maxDelta) { vx = tvx; vz = tvz; }
        else { vx += (dxv / dist) * maxDelta; vz += (dzv / dist) * maxDelta; }
      }
    } else {
      // Quake / Titanfall wishDir air-strafing — preserves bunny-hop, wall-jump & grapple speed!
      if (active && moving) {
        const wishSpd = maxSpeed * 1.05;
        const curInWish = vx * mx + vz * mz;
        const addSpd = wishSpd - curInWish;
        if (addSpd > 0) {
          const accelSpd = Math.min(addSpd, AIR_ACCEL * st.airCtrlMult * dt);
          vx += mx * accelSpd;
          vz += mz * accelSpd;
        }
      } else {
        const drag = Math.exp(-dt * 0.45);
        vx *= drag; vz *= drag;
      }

      // Auto ledge-mantle: jumping into the top 1.7m of a roof vaults you smoothly up onto it
      if (active && iz > 0 && vy > -5.5) {
        const frontWall = findWall(city, local.x, local.y + 0.9, local.z, fx, fz, 0.82);
        if (frontWall && frontWall.roofY > local.y + 0.35 && frontWall.roofY <= local.y + 1.85) {
          vy = Math.max(vy, 7.8 * st.jumpMult);
        }
      }
    }
  }

  // ---- sub-stepped 3D horizontal movement
  const moveX = vx * dt, moveZ = vz * dt;
  const moveDist = Math.hypot(moveX, moveZ);
  if (moveDist > 1e-6) {
    const steps = Math.max(1, Math.min(8, Math.ceil(moveDist / 0.32)));
    const sx = moveX / steps, sz = moveZ / steps;
    const prevX = local.x, prevZ = local.z;
    for (let i = 0; i < steps; i++) {
      const [nx, nz] = collideMove3D(city, local.x, local.y, local.z, sx, sz, 0.45, 0.58);
      local.x = clamp(nx, -HALF + 0.8, HALF - 0.8);
      local.z = clamp(nz, -HALF + 0.8, HALF - 0.8);
    }
    const actualDx = local.x - prevX, actualDz = local.z - prevZ;
    if (!wallRun.active) {
      if (Math.abs(moveX) > 1e-4 && Math.abs(actualDx) < Math.abs(moveX) * 0.1) vx = 0;
      if (Math.abs(moveZ) > 1e-4 && Math.abs(actualDz) < Math.abs(moveZ) * 0.1) vz = 0;
    }
    const spd = Math.hypot(actualDx, actualDz) / Math.max(dt, 1e-4);
    local.speed = damp(local.speed, spd, 14, dt);
  } else {
    local.speed = damp(local.speed, 0, 14, dt);
  }

  // ---- 3D vertical motion + rooftop floor landing
  const floorY = floorHeightAt(city, local.x, local.z, local.y, 0.42, 0.58);
  if (grapple.state === 'cling') {
    vy = 0;
  } else {
    if (onGround && local.y > floorY + 0.12) {
      onGround = false;
    }
    if (!onGround || local.y > floorY || vy > 0) {
      if (grapple.state !== 'pull' && !wallRun.active) vy -= gravPlayer * dt;
      local.y += vy * dt;
      if (local.y <= floorY && vy <= 0) {
        const impactVy = -vy;
        local.y = floorY;
        vy = 0;
        if (grapple.state !== 'pull') {
          onGround = true;
          wallRun.active = false;
          wallRun.side = 0;
          if (!wasOnGround && impactVy > 3.5) {
            const s = clamp((impactVy - 3.5) / 14, 0.2, 1.2);
            if (localChar) localChar.triggerLand(s);
            sfx.land(s);
            if (impactVy > 15) {
              shake = Math.max(shake, Math.min(0.32, (impactVy - 15) * 0.02));
            }
          }
        }
      }
    } else if (onGround) {
      local.y = floorY;
    }
  }

  // ---- hard rigid cable position projection (horizontal-only on ground grapple to prevent floor shudder!)
  if (grapple.state === 'pull') {
    const effAy = grapple.surface === 'ground' ? Math.max(grapple.ay + 0.95, local.y + 1.05) : grapple.ay;
    const px = local.x - grapple.ax;
    const py = (local.y + 1.2) - effAy;
    const pz = local.z - grapple.az;
    const curL = Math.hypot(px, py, pz);
    if (curL > grapple.ropeLen && curL > 1e-3) {
      const excess = curL - grapple.ropeLen;
      const pullX = -(px / curL) * excess;
      const pullY = grapple.surface === 'ground' ? 0 : -(py / curL) * excess;
      const pullZ = -(pz / curL) * excess;
      const [cx, cz] = collideMove3D(city, local.x, local.y, local.z, pullX, pullZ, 0.45, 0.58);
      local.x = clamp(cx, -HALF + 0.8, HALF - 0.8);
      local.z = clamp(cz, -HALF + 0.8, HALF - 0.8);
      if (pullY !== 0) {
        const newFloor = floorHeightAt(city, local.x, local.z, local.y, 0.42, 0.58);
        local.y = Math.max(newFloor, local.y + pullY);
      }
    }
  }

  local.y = clamp(local.y, 0, 90);
  local.groundY = surfaceBelow(city, local.x, local.y, local.z, 0.25);

  // ---- Pneumatic Rooftop Jump Pads!
  if (active && local.jumpPadCool <= 0 && local.y < 1.3 && city.jumpPads) {
    for (const jp of city.jumpPads) {
      if (Math.hypot(local.x - jp.x, local.z - jp.z) <= jp.r) {
        vy = jp.boost * st.jumpMult;
        onGround = false;
        local.sliding = false;
        local.airJumps = 1 + (st.extraAirJumps || 0);
        local.jumpPadCool = 0.45;
        local.jumpPadMsgUntil = gameTime + 0.65;
        effects.ring(jp.x, 0.2, jp.z, 0xf0ad3c, 2.8, 0.36);
        sfx.doubleJump();
        shake = Math.max(shake, 0.14);
        break;
      }
    }
  }

  local.vx = vx; local.vy = vy; local.vz = vz; local.onGround = onGround;
  local.yaw = yaw;

  // Return viewmodel from rocket back to primary gun cleanly
  if (local.vmRocketUntil > 0 && gameTime >= local.vmRocketUntil) {
    local.vmRocketUntil = 0;
    viewModel.setWeapon(local.primary);
  }

  // ---- local 3D character mesh (hidden in FPS mode, visible on intro & optional [V] TPS)
  local.turn = Math.min(1, local.turn + dt / CAM.turnTime);
  if (localChar) {
    const intro = !deployed;
    localChar.root.visible = local.alive && (intro || !fpsMode);
    if (localChar.root.visible) {
      const e = 1 - Math.pow(1 - local.turn, 3);
      const faceYaw = intro ? cam.yaw + Math.PI * 0.82 : cam.yaw + (1 - e) * Math.PI * 0.82;
      localChar.root.position.set(local.x, local.y, local.z);
      localChar.root.rotation.y = faceYaw;
      localChar.update(dt, {
        time: gameTime,
        speed: local.speed,
        grounded: onGround,
        pitch: intro ? 0.08 : cam.curPitch,
        weapon: local.weapon === 'rocket' ? 'rocket' : 'gun',
        grapple: gripping ? 1 : 0,
        vy: local.vy,
        strafe: ix,
        fwdSign: iz,
        groundDist: Math.max(0, local.y - local.groundY),
      });
    }
  }

  // ---- rigid grapple cable visual (anchored straight to our FPS left hand wrist!)
  if (localRope) {
    if (!active || grapple.state === 'idle') {
      localRope.hide();
    } else {
      if (fpsMode) {
        viewModel.getLeftGrappleWorld(_hand);
      } else if (localChar) {
        localChar.getGrappleHand(_hand);
      } else {
        _hand.set(local.x - rx * 0.34, local.y + 1.22, local.z - rz * 0.34);
      }
      if (grapple.state === 'flying') {
        const t = clamp(grapple.travel / Math.max(grapple.len, 0.001), 0, 1);
        localRope.set(_hand.x, _hand.y, _hand.z,
          lerp(grapple.ox, grapple.ax, t), lerp(grapple.oy, grapple.ay, t), lerp(grapple.oz, grapple.az, t), 0.018);
      } else {
        localRope.set(_hand.x, _hand.y, _hand.z, grapple.ax, grapple.ay, grapple.az, 0.022);
      }
    }
  }

  // ---- network position sync (split steps <= 1.15m so server anti-teleport clamp never trips)
  inputSendTimer += dt;
  if (joined) {
    const dx = local.x - inputLastX, dz = local.z - inputLastZ;
    const hDist = Math.hypot(dx, dz);
    const vDist = Math.abs(local.y - inputLastY);
    if (inputSendTimer >= 0.05 || hDist > 0.95 || vDist > 0.8) {
      inputSendTimer = 0;
      if (hDist > 1.15) {
        const segs = Math.ceil(hDist / 1.1);
        for (let i = 1; i <= segs; i++) {
          const f = i / segs;
          send({
            t: 'input',
            x: +lerp(inputLastX, local.x, f).toFixed(3),
            y: +lerp(inputLastY, local.y, f).toFixed(3),
            z: +lerp(inputLastZ, local.z, f).toFixed(3),
            yaw: +local.yaw.toFixed(3),
          });
        }
      } else {
        send({
          t: 'input',
          x: +local.x.toFixed(3), y: +local.y.toFixed(3), z: +local.z.toFixed(3),
          yaw: +local.yaw.toFixed(3),
        });
      }
      inputLastX = local.x; inputLastY = local.y; inputLastZ = local.z;
    }
  }
}

function updateRemotes(dt) {
  for (const r of remotes.values()) {
    if (!r.hasOwnProperty('tx')) continue;
    const k = 1 - Math.exp(-dt * 18);
    const px = r.x, pz = r.z, py = r.y;
    r.x += (r.tx - r.x) * k;
    r.y += (r.ty - r.y) * k;
    r.z += (r.tz - r.z) * k;
    let dyaw = r.tyaw - r.yaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    r.yaw += dyaw * k;
    const spd = Math.hypot(r.x - px, r.z - pz) / Math.max(dt, 1e-3);
    r.speed = damp(r.speed, spd, 12, dt);
    const gBelow = surfaceBelow(city, r.x, r.y, r.z, 0.25);
    const gDist = Math.max(0, r.y - gBelow);
    if (r.char3d) {
      r.char3d.root.position.set(r.x, r.y, r.z);
      r.char3d.root.rotation.y = r.yaw;
      r.char3d.update(dt, {
        time: gameTime,
        speed: r.speed,
        grounded: gDist <= 0.12 && Math.abs(r.y - py) < 0.25,
        pitch: 0.04,
        weapon: r.weapon,
        grapple: r.grap && r.alive ? 1 : 0,
        groundDist: gDist,
      });
    }
    if (r.tag) r.tag.sprite.position.set(r.x, r.y + 2.34, r.z);
    if (r.rope) {
      if (r.alive && r.grap) {
        if (r.char3d) r.char3d.getGrappleHand(_hand);
        else _hand.set(r.x + Math.cos(r.yaw) * 0.34, r.y + 1.22, r.z - Math.sin(r.yaw) * 0.34);
        r.rope.set(_hand.x, _hand.y, _hand.z, r.grap[0], r.grap[1], r.grap[2], 0.022);
      } else r.rope.hide();
    }
  }
}

// ---------------------------------------------------------------- camera (crisp FPS with wall-run tilt + optional TPS)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _look = new THREE.Vector3();

const _aaRes = { strength: 0, onBody: false, tx: 0, ty: 0, tz: 0 };

function findCrosshairAssistTarget(ox, oy, oz, fx, fy, fz) {
  if (!settings.aimAssist || !deployed || !local.alive || draftOpen || settingsOpen || remotes.size === 0) return null;
  const maxCone = 6.2 * (Math.PI / 180);
  const cosMax = Math.cos(maxCone);
  let bestAng = maxCone;
  let found = false;

  for (const r of remotes.values()) {
    if (!r.alive) continue;
    const tx = r.x, ty = r.y + 1.06, tz = r.z;
    const dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 2.2 || dist > 46) continue;
    const ux = dx / dist, uy = dy / dist, uz = dz / dist;
    const dot = fx * ux + fy * uy + fz * uz;
    if (dot < cosMax) continue;
    const ang = Math.acos(clamp(dot, -1, 1));
    if (ang >= bestAng) continue;
    if (raycastCity(city, ox, oy, oz, ux, uy, uz, dist - 0.55)) continue;

    bestAng = ang;
    _aaRes.tx = tx;
    _aaRes.ty = ty;
    _aaRes.tz = tz;
    _aaRes.strength = Math.pow(clamp(1 - ang / maxCone, 0, 1), 1.3);
    _aaRes.onBody =
      raySphere(ox, oy, oz, fx, fy, fz, r.x, r.y + BODY.head.y, r.z, BODY.head.r + 0.08, 0.2, dist + 1) > 0 ||
      raySphere(ox, oy, oz, fx, fy, fz, r.x, r.y + BODY.torso.y, r.z, BODY.torso.r + 0.08, 0.2, dist + 1) > 0;
    found = true;
  }
  return found ? _aaRes : null;
}

function updateCamera(dt) {
  const intro = !deployed;
  if (intro) cam.yaw -= dt * 0.18;

  cam.recoilPitch = damp(cam.recoilPitch, 0, 17, dt);

  if (intro) {
    cam.curPitch = damp(cam.curPitch, CAM.introPitch, 9, dt);
  } else {
    // Subtle crosshair friction + micro rotational adhesion when tracking a visible enemy
    const prePitch = clamp(cam.pitch + cam.recoilPitch, CAM.minPitch, CAM.maxPitch);
    const preCp = Math.cos(prePitch), preSp = Math.sin(prePitch);
    const preFx = Math.sin(cam.yaw) * preCp, preFy = -preSp, preFz = Math.cos(cam.yaw) * preCp;
    const eyeY = cam.smoothY + cam.curEye;
    const aa = findCrosshairAssistTarget(local.x, eyeY, local.z, preFx, preFy, preFz);
    aimAssist.friction = damp(aimAssist.friction, aa ? aa.strength : 0, 16, dt);

    const activeInput = local.speed > 0.8 || Math.hypot(cam.lookDx, cam.lookDy) > 0.25;
    if (aa && !aa.onBody && activeInput && (pointerLocked || dragOrbit)) {
      const adx = aa.tx - local.x;
      const ady = aa.ty - eyeY;
      const adz = aa.tz - local.z;
      const horiz = Math.hypot(adx, adz);
      if (horiz > 0.5) {
        const wantYaw = Math.atan2(adx, adz);
        const wantPitch = clamp(-Math.atan2(ady, horiz), CAM.minPitch, CAM.maxPitch);
        const dYaw = Math.atan2(Math.sin(wantYaw - cam.yaw), Math.cos(wantYaw - cam.yaw));
        const dPitch = wantPitch - cam.pitch;
        const rate = Math.min(1, dt * 1.45 * aa.strength);
        const maxStep = 0.0055; // <= ~0.31° per frame so it never feels snappy
        cam.yaw += clamp(dYaw * rate, -maxStep, maxStep);
        cam.pitch = clamp(cam.pitch + clamp(dPitch * rate * 0.75, -maxStep, maxStep), CAM.minPitch, CAM.maxPitch);
      }
    }
    cam.curPitch = cam.pitch;
  }

  const pitch = clamp(cam.curPitch + cam.recoilPitch, CAM.minPitch, CAM.maxPitch);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  _forward.set(Math.sin(cam.yaw) * cp, -sp, Math.cos(cam.yaw) * cp);
  _right.set(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));

  shake = Math.max(0, shake - dt * 2.8);
  const s2 = shake * shake * 0.65;

  // Strafe & wall-run camera roll
  let strafeTilt = 0;
  if (!intro && local.alive && !draftOpen) {
    if (keys.has('KeyD') || keys.has('ArrowRight')) strafeTilt -= 0.026;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) strafeTilt += 0.026;
  }
  const targetRoll = intro ? 0 : (
    wallRun.active ? wallRun.side * 0.23 :
      (local.sliding ? -0.065 : strafeTilt)
  );
  cam.curRoll = damp(cam.curRoll, targetRoll, 12, dt);

  // Smooth eye height (stand vs slide) & smooth step Y (eliminates any ground step-up jitter!)
  const wantEye = local.sliding ? CAM.eyeSlide : CAM.eyeStand;
  cam.curEye = damp(cam.curEye, wantEye, 16, dt);
  if (Math.abs(local.y - cam.smoothY) > 1.2 || !local.onGround) {
    cam.smoothY = local.y;
  } else {
    cam.smoothY = damp(cam.smoothY, local.y, 24, dt);
  }

  if (!intro && fpsMode && local.alive) {
    // True First-Person Shooter eye camera with integrated smooth bob phase (zero rubber-band jitter!)
    cam.curDist = 0;
    cam.effDist = 0;
    cam.effPitch = pitch;
    if (local.onGround && !local.sliding && local.speed > 1.0) {
      cam.bobPhase += dt * (7.2 + local.speed * 0.42);
    }
    const bobAmp = local.onGround && !local.sliding ? clamp((local.speed - 1.0) / 10, 0, 1) * 0.026 : 0;
    const bob = Math.sin(cam.bobPhase) * bobAmp;
    _camPos.set(local.x, cam.smoothY + cam.curEye + bob, local.z);
  } else {
    // Intro orbit or optional [V] third-person view
    let wantShoulder = intro ? 0 : CAM.shoulder;
    if (wantShoulder > 0.01) {
      const shHit = raycastCity(city, local.x, local.y + CAM.height, local.z, _right.x, 0, _right.z, wantShoulder + 0.36);
      if (shHit) wantShoulder = Math.max(0, shHit.t - 0.36);
    }
    cam.curShoulder = damp(cam.curShoulder, wantShoulder, 16, dt);
    _pivot.set(local.x + _right.x * cam.curShoulder, local.y + CAM.height, local.z + _right.z * cam.curShoulder);

    const want = intro ? CAM.introDist : cam.dist;
    let d = want;
    const hit = raycastCity(city, _pivot.x, _pivot.y, _pivot.z, -_forward.x, -_forward.y, -_forward.z, want + 0.35);
    if (hit) d = clamp(hit.t - 0.34, 1.35, want);
    cam.curDist = damp(cam.curDist, d, d < cam.curDist ? 36 : 8, dt);
    cam.effDist = cam.curDist;
    cam.effPitch = pitch;

    _camPos.copy(_pivot).addScaledVector(_forward, -cam.curDist);
    if (_camPos.y < 0.32) _camPos.y = 0.32;
  }

  // Dynamic athletic FOV (honors user's Base FOV slider + athletic speed boost!)
  const baseFov = intro ? 64 : (fpsMode ? settings.fov : Math.max(62, settings.fov - 10));
  const speedBoost = !intro && local.alive ? (
    grapple.state === 'pull' ? 11 :
      wallRun.active ? 9 :
        local.sliding ? 7 :
          clamp((local.speed - 9.0) * 0.85, 0, 6)
  ) : 0;
  const targetFov = baseFov + speedBoost;
  if (Math.abs(targetFov - cam.fov) > 0.02) {
    cam.fov = damp(cam.fov, targetFov, 9, dt);
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
  }

  camera.position.set(
    _camPos.x + (Math.random() - 0.5) * s2,
    _camPos.y + (Math.random() - 0.5) * s2,
    _camPos.z + (Math.random() - 0.5) * s2
  );
  _look.copy(camera.position).add(_forward);
  camera.lookAt(_look);
  if (Math.abs(cam.curRoll) > 0.0005) camera.rotateZ(cam.curRoll);

  // Update two-handed 3D FPS viewmodel
  const reloading = !!local.reloadWeapon && gameTime < local.reloadEnd;
  const reloadProg = reloading
    ? clamp((gameTime - local.reloadStart) / Math.max(0.05, local.reloadEnd - local.reloadStart), 0, 1)
    : 0;
  viewModel.update(dt, {
    visible: !intro && fpsMode && local.alive,
    speed: local.speed,
    grounded: local.onGround,
    wallSide: wallRun.active ? wallRun.side : 0,
    sliding: local.sliding,
    lookDx: cam.lookDx,
    lookDy: cam.lookDy,
    grappling: grapple.state !== 'idle',
    reloading,
    reloadProg,
    railCharge: local.railCharging ? local.railCharge : 0,
  });
  cam.lookDx = damp(cam.lookDx, 0, 18, dt);
  cam.lookDy = damp(cam.lookDy, 0, 18, dt);
}

function updateHud() {
  hud.setVitals(local);
  const gunType = local.primary;
  const pMax = WEAPONS[gunType].cooldown * local.stats.gunCdMult;
  const rMax = WEAPONS.rocket.cooldown * local.stats.rocketCdMult;
  hud.setCooldowns(
    clamp(1 - ((cooldownUntil[gunType] || 0) - gameTime) / pMax, 0, 1),
    clamp(1 - ((cooldownUntil.rocket || 0) - gameTime) / rMax, 0, 1)
  );
  const reloading = !!local.reloadWeapon && gameTime < local.reloadEnd;
  const reloadProg = reloading
    ? clamp((gameTime - local.reloadStart) / Math.max(0.05, local.reloadEnd - local.reloadStart), 0, 1)
    : 0;
  hud.setAmmo(local.ammo, local.primary, reloading, reloadProg);
  hud.setRailCharge(local.railCharge, local.railCharging && local.primary === 'rail');

  const target = deployed && local.alive && !draftOpen && grapple.state === 'idle' ? findGrappleTarget(_aim) : null;
  grapple.canLock = !!target;
  grapple.lockSurface = target ? target.hit.surface : null;
  grapple.lockDist = target ? target.range : 0;
  grapple.lockRoof = target ? !!target.nearRoof : false;
  hud.setGrappleReady(!!target, grapple.state !== 'idle', grapple.lockSurface, grapple.lockDist, grapple.lockRoof);

  const moveState = wallRun.active
    ? (wallRun.side === 1 ? 'WALL RUN R · SPACE JUMP' : 'WALL RUN L · SPACE JUMP')
    : (local.sliding ? 'SLIDING · SPACE HOP'
      : (grapple.state === 'pull' ? 'SLINGSHOT · A/D SWING · SPACE VAULT'
        : (gameTime < local.jumpPadMsgUntil ? 'JUMP PAD LAUNCH'
          : (gameTime < local.doubleJumpMsgUntil ? 'DOUBLE JUMP' : ''))));
  hud.setMoveTelemetry(Math.hypot(local.vx, local.vz), moveState);

  hud.setTacticalCooldowns(
    clamp(1 - (local.parryCoolUntil - gameTime) / PARRY_CD, 0, 1),
    Math.max(0, local.parryCoolUntil - gameTime),
    clamp(1 - (local.mirrorCoolUntil - gameTime) / MIRROR_CD, 0, 1),
    Math.max(0, local.mirrorCoolUntil - gameTime)
  );
  hud.updateWorldPings(effects.pings, camera, local, _projTmp);
  hud.updateHillWaypoint(activeHill, camera, local, _projTmp, myId);
  hud.drawMinimap(city, local, remotes, drops, effects.pings, specPads, activeHill, myId, mirrors);
  hud.setSpecialist(local.spec, local.specEnergy, local.specActive);
  const specAccent = local.specActive && local.spec ? SPEC_MAP.get(local.spec)?.accent : null;
  hud.setCrosshairStyle(local.specActive ? 'spec' : local.primary, specAccent);

  if (!local.alive) hud.setRespawn(local.respawnAt - gameTime);
}

// ---------------------------------------------------------------- main loop
let lastT = nowMs() / 1000;

renderer.setAnimationLoop(() => {
  const t = nowMs() / 1000;
  const dt = clamp(t - lastT, 0.001, 0.05);
  lastT = t;
  gameTime += dt;

  updateLocal(dt);
  updateRemotes(dt);
  updateProjectiles(dt);

  // Specialist weapons / guns auto-fire while held (except Railgun which charges & fires on release)
  if (fireGunHeld) {
    if (local.specActive && local.spec) tryUseSpecialist();
    else if (local.primary !== 'rail') tryFire(local.primary);
  }
  if (fireRocketHeld || keys.has('KeyG')) tryFire('rocket');

  // Dynamic Combat Soundtrack intensity: ramps up during KOTH contests, streaks, specialists & gunfights!
  if (deployed) {
    let inten = 0.22;
    if (gameTime - local.lastCombatAt < 4.5) inten = Math.max(inten, 0.52);
    if (activeHill && (activeHill.contested || activeHill.ownerId === myId)) inten = Math.max(inten, activeHill.contested ? 0.92 : 0.62);
    if (local.streak >= 2) inten = Math.max(inten, 0.85);
    if (local.specActive) inten = Math.max(inten, 0.90);
    if (!local.alive || draftOpen) inten = 0.14;
    sfx.setMusicIntensity(inten);
  }

  updateCamera(dt);
  updateCity(dt, gameTime, camera.position, { sun, hemi, skyFill, fog: scene.fog });
  effects.update(dt);
  hud.updateDamageArcs(dt, local, cam.yaw);
  updateHud();

  // Periodic user latency ping (ms)
  if (joined && nowMs() - lastNetPingAt >= 1500) {
    lastNetPingAt = nowMs();
    send({ t: 'netping', ts: lastNetPingAt, rtt: local.ping });
  }

  sun.position.set(local.x + sunDir.x * 90, local.y + sunDir.y * 90, local.z + sunDir.z * 90);
  sun.target.position.set(local.x, local.y, local.z);
  sun.target.updateMatrixWorld();

  if (reconnectAt && nowMs() >= reconnectAt) {
    reconnectAt = 0;
    if (deployed && !wsOpen) connect();
  }

  if (pathTracer.mode !== 'off') {
    pathTracer.render(activeArenaCard === 'arena_storm' ? 1 : 0);
  } else {
    composer.render();
  }
});

updateCamera(0.016);

// Debug / inspection hook
window.__neon = {
  local, cam, grapple, wallRun, remotes, projectiles, drops, mirrors, specPads, city, hud, selectChar, selectPrimary,
  toggleSpecialist, tryUseSpecialist, startReload, tryWorldPing, tryMeleeParry, tryDeployMirror,
  effects, camera, scene, renderer, pathTracer, settings, openSettings, closeSettings,
  tryGrapple, tryFire, getAimPoint, raycastCity, solidAt, CAM, sfx, CARDS, setLocalCards, openDraft, closeDraft, viewModel,
  getHill: () => activeHill,
};
