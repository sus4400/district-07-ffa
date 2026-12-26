// Shared projectile physics — the server simulates these authoritatively,
// clients simulate the same equations locally for smooth visuals/prediction.
import { makeRng, raycastCity } from './citylayout.js';

export const GRAVITY = 9.8;          // m/s^2 — real gravity on projectiles
export const RESPAWN_DELAY = 3.0;    // seconds until a killed player respawns

export const PRIMARY_WEAPONS = ['gun', 'shotgun', 'smg', 'rail'];

export const WEAPONS = {
  gun: {
    name: 'PULSE RIFLE',
    slot: 1,
    speed: 130,          // m/s
    gravity: GRAVITY,    // slight drop over long distances
    life: 4.5,           // longer flight so rounds keep ping-ponging down tight alleys
    radius: 0.12,
    damage: 12,
    cooldown: 0.145,
    serverCooldown: 0.11,
    bounces: 12,         // heavy alley ricochets!
    restitution: 0.79,   // keeps < 0.8 energy drop per wall while bouncing far
    groundRestitution: 0.76,
    groundFriction: 0.94,
    minBounceSpeed: 1.4,
    pellets: 1,
    spread: 0,
    recoil: 0.008,
    pushback: 1.15,      // crisp rifle shoulder impulse (m/s)
    magSize: 30,
    maxReserve: 90,
    reloadTime: 1.25,
  },
  shotgun: {
    name: 'SCATTERGUN',
    slot: 2,
    speed: 114,
    gravity: GRAVITY * 0.82,
    life: 3.6,
    radius: 0.1,
    damage: 9,           // 7 bouncing pellets = 63 close-range burst!
    cooldown: 0.72,
    serverCooldown: 0.56,
    bounces: 9,
    restitution: 0.90,
    groundRestitution: 0.82,
    groundFriction: 0.93,
    minBounceSpeed: 1.6,
    pellets: 7,
    spread: 0.072,
    recoil: 0.032,
    pushback: 5.6,       // punchy Force-A-Nature scattergun blast!
    magSize: 6,
    maxReserve: 24,
    reloadTime: 1.45,
  },
  smg: {
    name: 'VECTOR SMG',
    slot: 3,
    speed: 126,
    gravity: GRAVITY * 0.85,
    life: 4.0,
    radius: 0.1,
    damage: 7,
    cooldown: 0.078,
    serverCooldown: 0.056,
    bounces: 10,
    restitution: 0.90,
    groundRestitution: 0.82,
    groundFriction: 0.94,
    minBounceSpeed: 1.5,
    pellets: 1,
    spread: 0.022,
    recoil: 0.0052,
    pushback: 0.65,      // light high-ROF submachine flutter
    magSize: 36,
    maxReserve: 108,
    reloadTime: 1.15,
  },
  rail: {
    name: 'RAILGUN',
    slot: 4,
    speed: 240,          // scales up to 315 m/s at full charge
    gravity: 0.9,        // laser-flat precision bank shots
    life: 4.0,
    radius: 0.14,
    damage: 42,          // base damage; charged shot scales from 26 (quick) up to 74 (100% charge)
    chargeTime: 0.85,    // seconds to reach 100% charge
    cooldown: 0.72,
    serverCooldown: 0.55,
    bounces: 8,
    restitution: 0.96,
    groundRestitution: 0.88,
    groundFriction: 0.97,
    minBounceSpeed: 1.5,
    pellets: 1,
    spread: 0,
    recoil: 0.042,
    pushback: 6.8,       // scales with charge — massive electromagnetic kick at 100%!
    magSize: 5,
    maxReserve: 15,
    reloadTime: 1.5,
  },
  rocket: {
    name: 'ROCKET',
    slot: 5,
    speed: 42,
    gravity: GRAVITY,
    life: 6,
    radius: 0.3,
    damage: 48,
    splashRadius: 7,
    splashDamage: 34,
    cooldown: 0.85,
    serverCooldown: 0.6,
    bounces: 0,
    pellets: 1,
    spread: 0,
    recoil: 0.036,
    pushback: 9.2,       // heavy rocket backblast — great for midair recoil-jumps!
    magSize: 3,
    maxReserve: 6,
    reloadTime: 1.65,
  },
  // ---- Zombies Specialist projectiles (energy-driven, not standard ammo) ----
  chakram: {
    name: 'CHAKRAMS OF VENGEANCE',
    specialist: true,
    speed: 96,
    gravity: 0.4,
    life: 5.5,
    radius: 0.24,
    damage: 56,
    cooldown: 0.38,
    serverCooldown: 0.28,
    bounces: 16,         // insane corridor pinball razor disc!
    restitution: 0.97,
    groundRestitution: 0.92,
    groundFriction: 0.98,
    minBounceSpeed: 1.5,
    pellets: 1,
    spread: 0,
    recoil: 0.014,
    pushback: 1.6,
  },
  flame: {
    name: 'HELLFIRE',
    specialist: true,
    speed: 36,
    gravity: -1.4,       // slight warm buoyant flame curl
    life: 0.68,
    radius: 0.42,
    damage: 16,
    splashRadius: 3.4,
    splashDamage: 12,
    cooldown: 0.11,
    serverCooldown: 0.08,
    bounces: 1,
    restitution: 0.55,
    groundRestitution: 0.4,
    groundFriction: 0.75,
    minBounceSpeed: 1.0,
    pellets: 1,
    spread: 0.055,
    recoil: 0.004,
    pushback: 1.1,
  },
};

// Deterministic pellet/spread direction generator shared by client prediction and server simulation.
export function expandShotDirs(baseDir, type, seed) {
  const w = WEAPONS[type];
  const len = Math.hypot(baseDir[0], baseDir[1], baseDir[2]) || 1;
  const fx = baseDir[0] / len, fy = baseDir[1] / len, fz = baseDir[2] / len;
  const count = w?.pellets || 1;
  const spread = w?.spread || 0;
  if (count === 1 && spread <= 0) return [[fx, fy, fz]];

  // Orthonormal basis around forward vector
  let ux = 0, uy = 1, uz = 0;
  if (Math.abs(fy) > 0.96) { ux = 1; uy = 0; uz = 0; }
  // right = forward x up
  let rx = fy * uz - fz * uy;
  let ry = fz * ux - fx * uz;
  let rz = fx * uy - fy * ux;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  // true up = right x forward
  const vx = ry * fz - rz * fy;
  const vy = rz * fx - rx * fz;
  const vz = rx * fy - ry * fx;

  const rng = makeRng((seed * 2654435761) >>> 0);
  const dirs = [];
  for (let i = 0; i < count; i++) {
    let sx = 0, sy = 0;
    if (count > 1) {
      // Center pellet + crisp golden-angle ring so shotgun pattern feels tight & consistent
      if (i > 0) {
        const ang = (i - 1) * 2.399963 + rng() * 0.35;
        const rad = spread * (0.45 + 0.55 * Math.sqrt(i / (count - 1)));
        sx = Math.cos(ang) * rad;
        sy = Math.sin(ang) * rad;
      }
    } else {
      const ang = rng() * Math.PI * 2;
      const rad = spread * Math.sqrt(rng());
      sx = Math.cos(ang) * rad;
      sy = Math.sin(ang) * rad;
    }
    const dx = fx + rx * sx + vx * sy;
    const dy = fy + ry * sx + vy * sy;
    const dz = fz + rz * sx + vz * sy;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dirs.push([dx / dl, dy / dl, dz / dl]);
  }
  return dirs;
}

// Player body: two spheres (torso + big chibi head) used for hit detection.
export const BODY = {
  torso: { y: 0.80, r: 0.50 },
  head:  { y: 1.42, r: 0.45 },
};

export function makeInitialAmmo(stats = null) {
  const m = stats?.magMult || 1;
  const ammo = {};
  for (const [k, w] of Object.entries(WEAPONS)) {
    if (w.specialist) continue;
    const mag = Math.max(1, Math.round(w.magSize * m));
    const res = Math.max(mag, Math.round(w.maxReserve * m));
    ammo[k] = { mag, res };
  }
  return ammo;
}

export function railDamageForCharge(charge = 0.5) {
  const c = Math.max(0, Math.min(1, Number(charge) || 0));
  return Math.round(26 + c * 48); // 26 on quick tap → 74 at 100% full charge
}

// Per-weapon firing pushback impulse (m/s opposite the barrel direction),
// scaled by Railgun charge and active Shard Card knockbackMult.
export function weaponPushback(type, charge = null, stats = null) {
  const w = WEAPONS[type];
  const base = w?.pushback ?? 0;
  if (base <= 0) return 0;
  const chargeScale = type === 'rail'
    ? (0.45 + 0.55 * Math.max(0, Math.min(1, charge === null || charge === undefined ? 0.5 : Number(charge) || 0)))
    : 1;
  const cardMult = stats?.knockbackMult ?? 1;
  return base * chargeScale * cardMult;
}

export function projectileModsFor(type, stats, charge = null) {
  const w = WEAPONS[type];
  if (!w) return null;
  const s = stats || {
    projSpeedMult: 1, rocketSpeedMult: 1, projGravMult: 1,
    rocketSplashRadMult: 1, rocketSplashDmgMult: 1, noBounces: false, extraBounces: 0,
  };
  if (type === 'rocket') {
    return {
      speed: w.speed * s.projSpeedMult * s.rocketSpeedMult,
      gravity: w.gravity * s.projGravMult,
      maxBounces: 0,
      splashRadius: w.splashRadius * s.rocketSplashRadMult,
      splashDamage: w.splashDamage * s.rocketSplashDmgMult,
      charge: 1,
    };
  }
  if (type === 'rail') {
    const c = charge === null || charge === undefined ? 0.5 : Math.max(0, Math.min(1, Number(charge) || 0));
    return {
      speed: (200 + c * 115) * s.projSpeedMult,
      gravity: w.gravity * (1.2 - c * 0.7) * s.projGravMult,
      maxBounces: s.noBounces ? 0 : Math.max(0, Math.round(4 + c * 4) + s.extraBounces),
      splashRadius: 0,
      splashDamage: 0,
      charge: c,
    };
  }
  return {
    speed: w.speed * s.projSpeedMult,
    gravity: w.gravity * s.projGravMult,
    maxBounces: s.noBounces ? 0 : Math.max(0, w.bounces + s.extraBounces),
    splashRadius: 0,
    splashDamage: 0,
    charge: 0,
  };
}

export function makeProjectile(type, ownerId, shotId, from, dir, mods = null) {
  const w = WEAPONS[type];
  const speed = mods?.speed ?? w.speed;
  const gravity = mods?.gravity ?? w.gravity;
  const maxBounces = mods?.maxBounces ?? w.bounces;
  const splashRadius = mods?.splashRadius ?? w.splashRadius ?? 0;
  const splashDmg = mods?.splashDamage ?? w.splashDamage ?? 0;
  const charge = mods?.charge ?? 0;
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  return {
    id: shotId,
    type,
    owner: ownerId,
    x: from[0], y: from[1], z: from[2],
    vx: (dir[0] / len) * speed,
    vy: (dir[1] / len) * speed,
    vz: (dir[2] / len) * speed,
    speed,
    gravity,
    maxBounces,
    splashRadius,
    splashDamage: splashDmg,
    charge,
    age: 0,
    bounces: 0,
    dead: false,
    alive: true,
  };
}

// One physics step (semi-implicit Euler). Returns false if expired.
export function stepProjectile(p, dt) {
  const w = WEAPONS[p.type];
  const grav = p.gravity ?? w.gravity;
  p.vy -= grav * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z += p.vz * dt;
  p.age += dt;
  return p.age <= w.life;
}

// Sphere-vs-player-body test. px/py/pz = player feet position.
// Returns 'torso' | 'head' | null
export function projHitsPlayer(p, px, py, pz) {
  const t = BODY.torso, h = BODY.head, r = WEAPONS[p.type].radius;
  const dx = p.x - px, dy = p.y - py, dz = p.z - pz;
  const rt = t.r + r, rh = h.r + r;
  const dt2 = dy - t.y, dh2 = dy - h.y;
  if (dx * dx + dt2 * dt2 + dz * dz <= rt * rt) return 'torso';
  if (dx * dx + dh2 * dh2 + dz * dz <= rh * rh) return 'head';
  return null;
}

// Deepest face of the building/cover/deflector/mirror the projectile centre is currently inside
// (padded by the projectile radius). Returns { nx, ny, nz, depth } or null.
function buildingHit(city, p, r, mirrors = null) {
  for (const b of city.buildings) {
    const minX = b.x - b.w / 2 - r, maxX = b.x + b.w / 2 + r;
    const minZ = b.z - b.d / 2 - r, maxZ = b.z + b.d / 2 + r;
    const top = b.h + r;
    if (p.x <= minX || p.x >= maxX || p.z <= minZ || p.z >= maxZ || p.y >= top) continue;
    let depth = p.x - minX, nx = -1, ny = 0, nz = 0;
    if (maxX - p.x < depth) { depth = maxX - p.x; nx = 1; ny = 0; nz = 0; }
    if (p.z - minZ < depth) { depth = p.z - minZ; nx = 0; ny = 0; nz = -1; }
    if (maxZ - p.z < depth) { depth = maxZ - p.z; nx = 0; ny = 0; nz = 1; }
    if (top - p.y < depth) { depth = top - p.y; nx = 0; ny = 1; nz = 0; }
    return { nx, ny, nz, depth };
  }
  if (city.covers) {
    for (const c of city.covers) {
      const minX = c.x - c.w / 2 - r, maxX = c.x + c.w / 2 + r;
      const minZ = c.z - c.d / 2 - r, maxZ = c.z + c.d / 2 + r;
      const top = c.h + r;
      if (p.x <= minX || p.x >= maxX || p.z <= minZ || p.z >= maxZ || p.y >= top) continue;
      let depth = p.x - minX, nx = -1, ny = 0, nz = 0;
      if (maxX - p.x < depth) { depth = maxX - p.x; nx = 1; ny = 0; nz = 0; }
      if (p.z - minZ < depth) { depth = p.z - minZ; nx = 0; ny = 0; nz = -1; }
      if (maxZ - p.z < depth) { depth = maxZ - p.z; nx = 0; ny = 0; nz = 1; }
      if (top - p.y < depth) { depth = top - p.y; nx = 0; ny = 1; nz = 0; }
      return { nx, ny, nz, depth };
    }
  }
  if (city.deflectors) {
    for (const df of city.deflectors) {
      if (p.y < -r || p.y > df.h + r) continue;
      const lx = (p.x - df.x) * df.cos + (p.z - df.z) * df.sin;
      const lz = -(p.x - df.x) * df.sin + (p.z - df.z) * df.cos;
      const hw = df.w / 2 + r, ht = df.thick / 2 + r;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= ht) continue;
      // Pick the deflector face opposing the incoming velocity so fast bullets can never slip onto the back face!
      const n0x = -df.sin, n0z = df.cos;
      const sgn = (p.vx * n0x + p.vz * n0z) <= 0 ? 1 : -1;
      return { nx: n0x * sgn, ny: 0, nz: n0z * sgn, depth: Math.max(0.01, ht - lz * sgn), deflector: true };
    }
  }
  if (mirrors && mirrors.length > 0) {
    for (const m of mirrors) {
      if (p.y < m.y - r || p.y > m.y + m.h + r) continue;
      const lx = (p.x - m.x) * m.cos + (p.z - m.z) * m.sin;
      const lz = -(p.x - m.x) * m.sin + (p.z - m.z) * m.cos;
      const hw = m.w / 2 + r, ht = (m.thick || 0.44) / 2 + r;
      if (Math.abs(lx) >= hw || Math.abs(lz) >= ht) continue;
      const n0x = -m.sin, n0z = m.cos;
      const sgn = (p.vx * n0x + p.vz * n0z) <= 0 ? 1 : -1;
      return { nx: n0x * sgn, ny: 0, nz: n0z * sgn, depth: Math.max(0.01, ht - lz * sgn), deflector: true, mirror: true, mirrorId: m.id };
    }
  }
  if (city.decks) {
    for (const dk of city.decks) {
      const minX = dk.x - dk.w / 2 - r, maxX = dk.x + dk.w / 2 + r;
      const minZ = dk.z - dk.d / 2 - r, maxZ = dk.z + dk.d / 2 + r;
      const bot = dk.y - dk.thick - r, top = dk.y + r;
      if (p.x <= minX || p.x >= maxX || p.z <= minZ || p.z >= maxZ || p.y <= bot || p.y >= top) continue;
      const ny = (top - p.y < p.y - bot) ? 1 : -1;
      const depth = ny > 0 ? top - p.y : p.y - bot;
      return { nx: 0, ny, nz: 0, depth };
    }
  }
  return null;
}

export function projHitsBuilding(city, p) {
  return !!buildingHit(city, p, WEAPONS[p.type].radius);
}

// Reflect velocity about a unit normal, losing energy (restitution < 1).
function reflect(p, nx, ny, nz, restitution) {
  const vn = p.vx * nx + p.vy * ny + p.vz * nz;
  if (vn >= 0) return;
  const k = (1 + restitution) * vn;
  p.vx -= k * nx;
  p.vy -= k * ny;
  p.vz -= k * nz;
}

// Rotate unit vector (vx, vy, vz) toward unit vector (tx, ty, tz) by at most maxAngleRad.
function rotateToward(vx, vy, vz, tx, ty, tz, maxAngleRad) {
  if (maxAngleRad <= 1e-6) return [vx, vy, vz];
  const dot = Math.max(-1, Math.min(1, vx * tx + vy * ty + vz * tz));
  const ang = Math.acos(dot);
  if (ang <= 1e-5) return [vx, vy, vz];
  if (ang <= maxAngleRad) return [tx, ty, tz];
  const sinA = Math.sin(ang);
  if (sinA < 1e-6) return [vx, vy, vz];
  const w0 = Math.sin(ang - maxAngleRad) / sinA;
  const w1 = Math.sin(maxAngleRad) / sinA;
  const nx = vx * w0 + tx * w1;
  const ny = vy * w0 + ty * w1;
  const nz = vz * w0 + tz * w1;
  const nl = Math.hypot(nx, ny, nz) || 1;
  return [nx / nl, ny / nl, nz / nl];
}

function rayHitsSphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, maxT) {
  const fx = ox - cx, fy = oy - cy, fz = oz - cz;
  const b = fx * dx + fy * dy + fz * dz;
  const c = fx * fx + fy * fy + fz * fz - r * r;
  const disc = b * b - c;
  if (disc < 0) return false;
  const t = -b - Math.sqrt(disc);
  return t >= 0.05 && t <= maxT;
}

// Subtle direct-fire aim assist (gentle bullet magnetism within a tight cone).
// Never pulls through walls, never overrides an already on-body/headshot aim ray,
// and skips splash/flame weapons so players can still freely aim rockets at feet or walls.
export function applyAimAssist(city, origin, dir, type, targets, ownerId = null) {
  if (!targets || type === 'rocket' || type === 'flame') return dir;
  const dLen = Math.hypot(dir[0], dir[1], dir[2]);
  if (dLen < 1e-6) return dir;
  const dx = dir[0] / dLen, dy = dir[1] / dLen, dz = dir[2] / dLen;
  const ox = origin[0], oy = origin[1], oz = origin[2];

  const isRail = type === 'rail';
  const maxConeRad = (isRail ? 2.6 : 3.6) * (Math.PI / 180);
  const maxTurnRad = (isRail ? 1.15 : 1.75) * (Math.PI / 180);
  const cosMaxCone = Math.cos(maxConeRad);
  const maxRange = isRail ? 64 : 48;
  const wRad = WEAPONS[type]?.radius || 0.12;

  let bestAng = maxConeRad;
  let bestDir = null;

  for (const t of targets) {
    if (!t || t.alive === false || (ownerId !== null && t.id === ownerId)) continue;
    const dist = Math.hypot(t.x - ox, (t.y + 1.08) - oy, t.z - oz);
    if (dist < 1.8 || dist > maxRange) continue;

    // Preserve exact player aim if raw ray already hits head or torso (never pull headshots down!)
    if (
      rayHitsSphere(ox, oy, oz, dx, dy, dz, t.x, t.y + BODY.head.y, t.z, BODY.head.r + wRad, dist + 1) ||
      rayHitsSphere(ox, oy, oz, dx, dy, dz, t.x, t.y + BODY.torso.y, t.z, BODY.torso.r + wRad, dist + 1)
    ) {
      return [dx, dy, dz];
    }

    // Pick whichever body anchor (upper chest or head) is closer to the player's crosshair ray
    let tx = t.x - ox, ty = (t.y + 1.05) - oy, tz = t.z - oz;
    let tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    let dot = dx * tx + dy * ty + dz * tz;

    let hx = t.x - ox, hy = (t.y + BODY.head.y) - oy, hz = t.z - oz;
    const hl = Math.hypot(hx, hy, hz) || 1;
    hx /= hl; hy /= hl; hz /= hl;
    const hDot = dx * hx + dy * hy + dz * hz;
    if (hDot > dot) {
      tx = hx; ty = hy; tz = hz; tl = hl; dot = hDot;
    }

    if (dot < cosMaxCone) continue;
    const ang = Math.acos(Math.min(1, Math.max(-1, dot)));
    if (ang >= bestAng) continue;

    // Require clear line-of-sight (never pull shots toward enemies behind cover)
    if (city && raycastCity(city, ox, oy, oz, tx, ty, tz, Math.max(0.2, tl - 0.55))) continue;

    bestAng = ang;
    bestDir = [tx, ty, tz];
  }

  if (!bestDir) return [dx, dy, dz];
  const tEdge = Math.max(0, Math.min(1, 1 - bestAng / maxConeRad));
  const turn = Math.min(bestAng * 0.55, maxTurnRad * (0.45 + 0.55 * tEdge));
  return rotateToward(dx, dy, dz, bestDir[0], bestDir[1], bestDir[2], turn);
}

// Subtle ricochet target-catching: after a specular bounce, gently steer toward the
// nearest visible enemy within a natural reflection cone (never aggressive / never 180° homing).
// Preserves exact post-bounce speed and returns true if steered.
export function steerRicochet(city, p, nx, ny, nz, targets, surface = 'building') {
  if (!targets || p.type === 'rocket' || p.type === 'flame') return false;
  const speed = Math.hypot(p.vx, p.vy, p.vz);
  if (speed < 2.0) return false;
  const vxHat = p.vx / speed, vyHat = p.vy / speed, vzHat = p.vz / speed;

  const isDeflector = surface === 'deflector';
  const isChakram = p.type === 'chakram';
  const isShotgun = p.type === 'shotgun';
  const maxConeRad = (isChakram ? 24 : (isDeflector ? 22 : (isShotgun ? 14 : 18))) * (Math.PI / 180);
  const maxTurnRad = (isChakram ? 13 : (isDeflector ? 12 : (isShotgun ? 7.5 : 10.5))) * (Math.PI / 180);
  const cosMaxCone = Math.cos(maxConeRad);
  const maxRange = isShotgun ? 24 : 36;
  const minRange = 1.4;
  const grav = p.gravity ?? WEAPONS[p.type]?.gravity ?? GRAVITY;

  const sox = p.x + nx * 0.04;
  const soy = p.y + ny * 0.04;
  const soz = p.z + nz * 0.04;

  let bestDist = Infinity;
  let bestDot = -1;
  let bestDir = null;

  for (const t of targets) {
    if (!t || t.alive === false || t.id === p.owner) continue;
    const rawDx = t.x - p.x;
    const rawDy = (t.y + 1.02) - p.y;
    const rawDz = t.z - p.z;
    const dist = Math.hypot(rawDx, rawDy, rawDz);
    if (dist < minRange || dist > maxRange || dist >= bestDist) continue;

    // Gentle gravity drop lead so arcing bullets don't dip below the target's knees
    const flightT = dist / Math.max(speed, 10);
    const gravLift = Math.min(1.35, 0.5 * Math.max(0, grav) * flightT * flightT);
    const aimDx = rawDx;
    const aimDy = rawDy + gravLift;
    const aimDz = rawDz;
    const aimLen = Math.hypot(aimDx, aimDy, aimDz) || 1;
    const tx = aimDx / aimLen, ty = aimDy / aimLen, tz = aimDz / aimLen;

    // Never bend back into or along the wall/floor we just bounced off
    if (tx * nx + ty * ny + tz * nz <= 0.14) continue;

    const dot = vxHat * tx + vyHat * ty + vzHat * tz;
    if (dot < cosMaxCone) continue;

    // Require clear line-of-sight from the bounce point to the player
    if (city && raycastCity(city, sox, soy, soz, tx, ty, tz, Math.max(0.2, dist - 0.55))) continue;

    bestDist = dist;
    bestDot = dot;
    bestDir = [tx, ty, tz];
  }

  if (!bestDir) return false;
  const ang = Math.acos(Math.min(1, Math.max(-1, bestDot)));
  if (ang <= 1e-4) return false;

  const edgeFrac = ang / maxConeRad;
  const tEdge = Math.max(0, Math.min(1, 1 - edgeFrac));
  const turn = Math.min(ang * (0.88 - 0.30 * edgeFrac), maxTurnRad * (0.55 + 0.45 * tEdge));
  const [rx, ry, rz] = rotateToward(vxHat, vyHat, vzHat, bestDir[0], bestDir[1], bestDir[2], turn);
  p.vx = rx * speed;
  p.vy = ry * speed;
  p.vz = rz * speed;
  return true;
}

// Advance one substep of `dt` and resolve world collisions (buildings + mirrors + ground).
// Optional `targets` enables subtle ricochet steering toward the nearest visible enemy.
// Optional `mirrors` adds deployable holographic 45° energy reflectors!
// Sets p.dead = true when the projectile is finished. Returns:
//   null                                  → still flying, no impact
//   { kind: 'bounce', surface, x, y, z, nx, ny, nz, steered } → ricocheted, still flying
//   { kind: 'building' | 'ground' | 'expire', x, y, z } → dead
export function advanceProjectile(city, p, dt, targets = null, mirrors = null) {
  const w = WEAPONS[p.type];
  if (!stepProjectile(p, dt)) {
    p.dead = true;
    return { kind: 'expire', x: p.x, y: p.y, z: p.z };
  }
  const r = w.radius;
  const maxB = p.maxBounces ?? w.bounces;

  // --- buildings, deflectors & deployable energy mirrors (walls + roofs)
  const b = buildingHit(city, p, r, mirrors);
  if (b) {
    p.x += b.nx * (b.depth + 0.002);
    p.y += b.ny * (b.depth + 0.002);
    p.z += b.nz * (b.depth + 0.002);
    if (p.bounces < maxB) {
      // 45° steel deflectors & deployable energy mirrors conserve velocity cleanly!
      const surface = b.mirror ? 'mirror' : (b.deflector ? 'deflector' : 'building');
      reflect(p, b.nx, b.ny, b.nz, (b.deflector || b.mirror) ? Math.max(w.restitution, 0.99) : w.restitution);
      p.bounces++;
      const steered = targets ? steerRicochet(city, p, b.nx, b.ny, b.nz, targets, b.mirror ? 'deflector' : surface) : false;
      return { kind: 'bounce', surface, x: p.x, y: p.y, z: p.z, nx: b.nx, ny: b.ny, nz: b.nz, steered };
    }
    p.dead = true;
    return { kind: 'building', x: p.x, y: p.y, z: p.z };
  }

  // --- ground
  const floor = 0.05;
  if (p.y <= floor && p.vy < 0) {
    p.y = floor;
    if (p.bounces < maxB && -p.vy > w.minBounceSpeed) {
      p.vy = -p.vy * w.groundRestitution;
      p.vx *= w.groundFriction;
      p.vz *= w.groundFriction;
      p.bounces++;
      const steered = targets ? steerRicochet(city, p, 0, 1, 0, targets, 'ground') : false;
      return { kind: 'bounce', surface: 'ground', x: p.x, y: 0, z: p.z, nx: 0, ny: 1, nz: 0, steered };
    }
    p.dead = true;
    return { kind: 'ground', x: p.x, y: 0, z: p.z };
  }
  return null;
}

// Splash falloff: full damage at center, linear to 0 at splashRadius.
export function splashDamage(dist, type, radiusOverride = null, maxDmgOverride = null) {
  const w = WEAPONS[type];
  const rad = radiusOverride ?? w.splashRadius;
  const maxDmg = maxDmgOverride ?? w.splashDamage;
  const d = Math.max(0, 1 - dist / rad);
  return Math.round(maxDmg * d);
}
