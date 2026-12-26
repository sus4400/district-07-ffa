// NEON DISTRICT — FFA server
// Serves the game (static files) AND runs the authoritative multiplayer
// simulation over WebSocket. Port-forward this port to let friends join.
//
//   node server.js            → http://localhost:3000
//   PORT=8080 node server.js  → custom port

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { generateCity, randomSpawn, raycastCity } from './shared/citylayout.js';
import {
  WEAPONS, BODY, RESPAWN_DELAY,
  makeProjectile, makeInitialAmmo, railDamageForCharge,
  projectileModsFor, expandShotDirs, advanceProjectile, projHitsPlayer, splashDamage,
} from './shared/ballistics.js';
import { computeStats, sanitizeCardIds, sanitizeArenaCard } from './shared/cards.js';
import {
  SPEC_MAP, SPEC_RESPAWN_SEC, SPEC_PICKUP_R, generateSpecialistPads, pickRandomPadSpot,
} from './shared/specialists.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS = 16;
const SNAP_HZ = 20;          // player position broadcast rate
const INPUT_MAX_STEP = 1.4;  // m — lenient per-message movement clamp
const MAX_Y = 90;            // players can grapple well above the rooftops
const GRAPPLE_RANGE = 70;    // m — max hook length

const city = generateCity();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.md': 'text/plain',
};

const server = http.createServer((req, res) => {
  req.socket?.setNoDelay?.(true);
  let url;
  try { url = new URL(req.url, 'http://x'); }
  catch { res.writeHead(400); return res.end('bad request'); }
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, players: joinedPlayers().length, maxPlayers: MAX_PLAYERS }));
  }
  let p = path.normalize(path.join(ROOT, url.pathname));
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  if (url.pathname === '/') p = path.join(ROOT, 'index.html');
  // only the game client's own files are public
  const rel = path.relative(ROOT, p).split(path.sep).join('/');
  const ext = path.extname(p).toLowerCase();
  if (!(rel === 'index.html' || /^(js|shared)\//.test(rel)) || !MIME[ext]) { res.writeHead(404); return res.end('not found'); }
  const headers = { 'Content-Type': MIME[ext], 'Cache-Control': 'no-cache' };
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); }
    else { res.writeHead(200, headers); res.end(data); }
  });
});

// Disable perMessageDeflate so small real-time FPS packets never wait on zlib framing
const wss = new WebSocketServer({ server, perMessageDeflate: false, maxPayload: 4096 });

const players = new Map();     // id -> player
const projectiles = new Map(); // shotId -> projectile
const drops = new Map();       // dropId -> { id, kind: 'health'|'ammo', x, y, z, expiresAt }
const mirrors = new Map();     // mirrorId -> { id, owner, x, y, z, w, h, thick, rotY, cos, sin, expiresAt }
const specPads = generateSpecialistPads(city, Math.random); // 4 randomized BO3/BO4 Zombies Specialist pedestals
let activeArenaCard = null;    // global FragPunk Arena Mutator card affecting ALL players!
let nextPlayerId = 1, nextShotId = 1, nextDropId = 1, nextMirrorId = 1;
const DROP_LIFE = 28;          // seconds before an uncollected kill drop disappears
const DROP_PICKUP_R = 2.1;     // m — pickup collection radius
const MIRROR_LIFE = 16;        // seconds a deployed 45° Energy Mirror stays active
const MIRROR_COOLDOWN = 5.0;   // seconds between mirror deployments (server-enforced leniently)
const MIRROR_MAX_PER_PLAYER = 2;
const MELEE_COOLDOWN = 0.72;   // seconds between kinetic melee / parry slashes
const MELEE_DAMAGE = 45;
const MELEE_RANGE = 3.5;
const PARRY_RANGE = 4.5;

// Moving Control Zone (King of the Hill) authoritative state
const HILL_DURATION = 42;      // seconds per hill before rotating
const HILL_CAP_TIME = 1.5;     // seconds uncontested hold before scoring begins
const HILL_TICK_PTS = 15;      // score awarded per second while holding
const koth = {
  index: 0,
  endsAt: now() + HILL_DURATION,
  ownerId: null,
  ownerName: '',
  contested: false,
  capId: null,
  capProg: 0,                  // 0..1 capture progress
  scoreAcc: 0,
};

function currentHill() {
  return city.hills[koth.index % city.hills.length];
}

function pubHill() {
  const h = currentHill();
  return {
    id: h.id, name: h.name, area: h.area,
    x: h.x, y: h.y, z: h.z, r: h.r,
    timeLeft: Math.max(0, +(koth.endsAt - now()).toFixed(1)),
    duration: HILL_DURATION,
    ownerId: koth.ownerId,
    ownerName: koth.ownerName,
    contested: koth.contested,
    capProg: +koth.capProg.toFixed(2),
  };
}

function pubPad(p) {
  return { id: p.id, specId: p.specId, x: p.x, y: p.y, z: p.z, available: p.available };
}

function raySphereHit(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, tMax) {
  const fx = ox - cx, fy = oy - cy, fz = oz - cz;
  const b = fx * dx + fy * dy + fz * dz;
  const c = fx * fx + fy * fy + fz * fz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= tMax ? t : -1;
}

function now() { return Date.now() / 1000; }

function uniqueName(base) {
  const taken = new Set([...players.values()].map((p) => p.name));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

function joinedPlayers() { return [...players.values()].filter((p) => p.joined); }

function broadcast(obj, exceptId = null) {
  const s = JSON.stringify(obj);
  for (const pl of players.values()) {
    if (!pl.joined || pl.ws.readyState !== 1) continue;
    if (exceptId !== null && pl.id === exceptId) continue;
    pl.ws.send(s);
  }
}

function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }

function spawnPoint() {
  const avoid = [
    ...[...players.values()].filter((p) => p.joined),
    ...specPads.filter((p) => p.available),
  ];
  return randomSpawn(city, Math.random, avoid);
}

function pubDrop(d) {
  return { id: d.id, kind: d.kind, x: d.x, y: d.y, z: d.z };
}

function pubMirror(m) {
  return {
    id: m.id, owner: m.owner,
    x: +m.x.toFixed(3), y: +m.y.toFixed(3), z: +m.z.toFixed(3),
    w: m.w, h: m.h, thick: m.thick,
    rotY: +m.rotY.toFixed(4), cos: +m.cos.toFixed(5), sin: +m.sin.toFixed(5),
    life: Math.max(0.1, +(m.expiresAt - now()).toFixed(1)),
  };
}

function spawnKillDrop(x, y, z) {
  const kind = Math.random() < 0.5 ? 'health' : 'ammo';
  const d = { id: nextDropId++, kind, x, y: Math.max(0, y), z, expiresAt: now() + DROP_LIFE };
  drops.set(d.id, d);
  broadcast({ t: 'ev', kind: 'drop', drop: pubDrop(d) });
}

function recomputePlayerStats(pl) {
  const oldMax = pl.maxHp || 100;
  pl.stats = computeStats(pl.cards, activeArenaCard);
  pl.maxHp = pl.stats.maxHp;
  if (pl.alive) {
    const ratio = Math.max(0, Math.min(1, pl.hp / oldMax));
    pl.hp = Math.max(1, Math.min(pl.maxHp, Math.round(ratio * pl.maxHp)));
  }
}

function refillAmmo(pl) {
  const m = pl.stats?.magMult || 1;
  for (const [k, w] of Object.entries(WEAPONS)) {
    if (w.specialist) continue;
    const a = pl.ammo[k];
    if (!a) continue;
    const capMag = Math.max(1, Math.round(w.magSize * m));
    const capRes = Math.max(capMag, Math.round(w.maxReserve * m));
    a.mag = capMag;
    a.res = Math.min(capRes, a.res + Math.ceil(capRes * 0.65));
  }
}

function respawn(pl) {
  const s = spawnPoint();
  pl.x = s.x; pl.y = 0; pl.z = s.z;
  pl.hp = pl.maxHp; pl.alive = true; pl.respawnAt = 0;
  pl.grap = null;
  pl.ammo = makeInitialAmmo(pl.stats);
  pl.reloadingUntil = 0;
  pl.reloadingWeapon = null;
  pl.spec = null;
  pl.specEnergy = 0;
  broadcast({ t: 'ev', kind: 'respawn', id: pl.id, x: s.x, y: 0, z: s.z, hp: pl.hp, maxHp: pl.maxHp });
  send(pl.ws, { t: 'ammo', ammo: pl.ammo });
}

// Explosive / incendiary splash detonation (rocket & hellfire flame bursts).
function areaBoom(id, p, directId = null) {
  const w = WEAPONS[p.type];
  const owner = players.get(p.owner);
  const dmgMult = p.type === 'rocket' ? (owner ? owner.stats.rocketDmgMult : 1) : (owner ? owner.stats.gunDmgMult : 1);
  const directDmg = Math.max(1, Math.round(w.damage * dmgMult));
  const rad = p.splashRadius || w.splashRadius;
  const sDmg = p.splashDamage || w.splashDamage;
  const hits = [];
  for (const other of players.values()) {
    if (!other.joined || !other.alive || other.id === p.owner) continue;
    const d = Math.hypot(other.x - p.x, other.z - p.z, (other.y + 1.0) - p.y);
    if (d > rad) continue;
    const dmg = other.id === directId ? directDmg : splashDamage(d, p.type, rad, sDmg);
    if (dmg > 0) hits.push({ id: other.id, dmg });
  }
  broadcast({ t: 'boom', id, x: p.x, y: p.y, z: p.z, by: p.owner, weapon: p.type, radius: rad, hits });
  for (const h of hits) {
    const victim = players.get(h.id);
    if (victim) applyDamage(victim, h.dmg, p.owner, p.type, false, p.x, p.z, {
      parried: !!p.parried,
      air: !!p.shotAir,
      slingshot: !!p.shotGrap,
      recoilJump: !!p.shotRecoil,
    });
  }
}

function applyDamage(target, dmg, killerId, weaponType, bounced = false, srcX = null, srcZ = null, styleMeta = null) {
  if (!target.alive || dmg <= 0) return;
  const finalDmg = Math.max(1, Math.round(dmg * (target.stats?.damageTakenMult || 1)));
  target.hp -= finalDmg;
  const killer = players.get(killerId);
  if (killer && killer.id !== target.id && killer.alive && killer.stats.healOnHit > 0) {
    killer.hp = Math.min(killer.maxHp, killer.hp + killer.stats.healOnHit);
  }
  const ox = Number.isFinite(srcX) ? srcX : (killer ? killer.x : target.x);
  const oz = Number.isFinite(srcZ) ? srcZ : (killer ? killer.z : target.z);
  broadcast({
    t: 'ev', kind: 'hit', by: killerId, target: target.id,
    dmg: finalDmg, weapon: weaponType, bounced: !!bounced, hp: Math.max(0, target.hp),
    ox: +ox.toFixed(2), oz: +oz.toFixed(2),
  });
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    target.grap = null;
    target.spec = null;
    target.specEnergy = 0;
    target.streak = 0;
    target.multiKill = 0;
    target.deaths++;
    target.respawnAt = now() + RESPAWN_DELAY;
    const medals = [];
    let stylePts = 0;
    let streak = 0;
    if (killer && killer.id !== target.id) {
      const t = now();
      killer.kills++;
      killer.streak = (killer.streak || 0) + 1;
      streak = killer.streak;
      if (t - (killer.lastKillAt || 0) <= 4.5) killer.multiKill = (killer.multiKill || 1) + 1;
      else killer.multiKill = 1;
      killer.lastKillAt = t;

      if (styleMeta?.parried) { medals.push('PARRY KILL'); stylePts += 50; }
      if (bounced && !styleMeta?.parried) { medals.push('BANK SHOT'); stylePts += 25; }
      if (weaponType === 'melee') { medals.push('KINETIC SLASH'); stylePts += 25; }
      if (styleMeta?.slingshot || killer.grap) { medals.push('SLINGSHOT KILL'); stylePts += 50; }
      else if (styleMeta?.recoilJump) { medals.push('RECOIL JUMP'); stylePts += 35; }
      else if (styleMeta?.air || killer.y > 1.4) { medals.push('AIRBORNE'); stylePts += 25; }

      if (killer.multiKill === 2) { medals.push('DOUBLE KILL'); stylePts += 25; }
      else if (killer.multiKill === 3) { medals.push('TRIPLE KILL'); stylePts += 50; }
      else if (killer.multiKill >= 4) { medals.push('MEGA KILL'); stylePts += 75; }

      if (streak === 3) { medals.push('3X STREAK'); stylePts += 30; }
      else if (streak === 5) { medals.push('RAMPAGE 5X'); stylePts += 60; }
      else if (streak >= 7 && streak % 2 === 1) { medals.push(`UNSTOPPABLE ${streak}X`); stylePts += 75; }

      killer.score += 100 + stylePts;
      if (killer.alive && killer.stats.healOnKill > 0) {
        killer.hp = Math.min(killer.maxHp, killer.hp + killer.stats.healOnKill);
      }
    }
    broadcast({
      t: 'ev', kind: 'kill',
      killer: killer ? killer.id : null,
      killerName: killer ? killer.name : null,
      victim: target.id, victimName: target.name,
      weapon: weaponType,
      medals,
      stylePts,
      streak,
    });
    // Drop either a Health Pack or Ammo Crate at the eliminated player's position
    spawnKillDrop(target.x, target.y, target.z);
  }
}

wss.on('connection', (ws, req) => {
  // Disable TCP Nagle buffering (TCP_NODELAY) — eliminates 40-80ms artificial packet hold on Windows/Linux!
  req?.socket?.setNoDelay?.(true);
  ws._socket?.setNoDelay?.(true);
  const pl = {
    id: 0, name: null, char: 0, ws,
    x: 0, y: 0, z: 0, yaw: 0,
    hp: 100, maxHp: 100, kills: 0, deaths: 0, score: 0,
    ping: 0,
    cards: [], stats: computeStats([]),
    ammo: makeInitialAmmo(),
    reloadingUntil: 0, reloadingWeapon: null,
    spec: null, specEnergy: 0, lastSpecAt: 0,
    alive: true, respawnAt: 0,
    lastShot: 0, nextShot: 1,
    lastFire: { gun: 0, shotgun: 0, smg: 0, rail: 0, rocket: 0 },
    lastPingAt: 0,
    lastMirrorAt: 0,
    lastMeleeAt: 0,
    streak: 0,
    multiKill: 0,
    lastKillAt: 0,
    grap: null,
    joined: false,
  };
  players.set(ws, pl); // keyed by ws until join assigns id

  // without a listener, a malformed or oversized frame would crash the process
  ws.on('error', (err) => console.warn(`[ws] ${err.message}`));

  function handleMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (!pl.joined) {
      if (msg.t !== 'join') return;
      if (joinedPlayers().length >= MAX_PLAYERS) {
        send(ws, { t: 'full' });
        return;
      }
      pl.id = nextPlayerId++;
      pl.name = uniqueName(String(msg.name || 'RUNNER').slice(0, 16));
      const s = spawnPoint();
      pl.x = s.x; pl.y = 0; pl.z = s.z;
      pl.joined = true;
      // remove ws-keyed entry, re-key by id
      players.delete(ws);
      players.set(pl.id, pl);
      pl.stats = computeStats([], activeArenaCard);
      pl.maxHp = pl.stats.maxHp;
      pl.hp = pl.maxHp;
      pl.ammo = makeInitialAmmo(pl.stats);
      send(ws, {
        t: 'welcome', id: pl.id, name: pl.name, char: pl.char,
        x: s.x, z: s.z, hp: pl.hp, maxHp: pl.maxHp, cards: pl.cards,
        arenaCard: activeArenaCard,
        ammo: pl.ammo,
        drops: [...drops.values()].map(pubDrop),
        mirrors: [...mirrors.values()].map(pubMirror),
        specPads: specPads.map(pubPad),
        hill: pubHill(),
        players: joinedPlayers().map(pubPlayer),
      });
      broadcast({ t: 'ev', kind: 'join', id: pl.id, name: pl.name, char: pl.char, x: pl.x, z: pl.z });
      console.log(`[join] ${pl.name} (id ${pl.id}) — ${joinedPlayers().length} online`);
      return;
    }

    if (msg.t === 'input') {
      const px = Number(msg.x), pz = Number(msg.z);
      if (!Number.isFinite(px) || !Number.isFinite(pz)) return;
      const py = Math.min(MAX_Y, Math.max(0, Number(msg.y) || 0));
      const yaw = Number(msg.yaw) || 0;
      // lenient speed clamp against last known position
      const dx = px - pl.x, dz = pz - pl.z;
      const d = Math.hypot(dx, dz);
      if (d > INPUT_MAX_STEP && d > 0) {
        pl.x += (dx / d) * INPUT_MAX_STEP;
        pl.z += (dz / d) * INPUT_MAX_STEP;
      } else {
        pl.x = px; pl.z = pz;
      }
      pl.y = py;
      pl.yaw = yaw;
      return;
    }

    if (msg.t === 'grapple') {
      // visual/state only: the hook anchor is broadcast in snapshots so other
      // players can see the rope. Supports both buildings AND ground anchors.
      if (msg.on && pl.alive) {
        const gx = Number(msg.x), gy = Number(msg.y), gz = Number(msg.z);
        const maxRange = GRAPPLE_RANGE * pl.stats.grappleRangeMult + 4;
        const ok = [gx, gy, gz].every(Number.isFinite) &&
          Math.hypot(gx - pl.x, gy - (pl.y + 1.2), gz - pl.z) <= maxRange && gy >= -1 && gy <= 140;
        pl.grap = ok ? { x: gx, y: gy, z: gz } : null;
      } else {
        pl.grap = null;
      }
      return;
    }

    if (msg.t === 'cards') {
      const oldMag = pl.stats?.magMult || 1;
      pl.cards = sanitizeCardIds(msg.cards);
      recomputePlayerStats(pl);
      if (pl.stats.magMult !== oldMag) {
        pl.ammo = makeInitialAmmo(pl.stats);
        send(ws, { t: 'ammo', ammo: pl.ammo });
      }
      broadcast({ t: 'ev', kind: 'cards', id: pl.id, cards: pl.cards, maxHp: pl.maxHp, hp: pl.hp });
      return;
    }

    if (msg.t === 'arenaCard') {
      const nextArena = sanitizeArenaCard(msg.card);
      if (nextArena === activeArenaCard) return;
      activeArenaCard = nextArena;
      for (const p of players.values()) {
        if (!p.joined) continue;
        recomputePlayerStats(p);
      }
      broadcast({
        t: 'ev', kind: 'arenaCard',
        card: activeArenaCard, by: pl.id, byName: pl.name,
      });
      return;
    }

    if (msg.t === 'select') {
      const c = Math.floor(Number(msg.char));
      if (c >= 0 && c <= 3) {
        pl.char = c;
        broadcast({ t: 'ev', kind: 'select', id: pl.id, char: c });
      }
      return;
    }

    // ---- latency ping measurement (user ping in ms)
    if (msg.t === 'netping') {
      const rtt = Number(msg.rtt);
      if (Number.isFinite(rtt) && rtt >= 0 && rtt < 5000) pl.ping = Math.round(rtt);
      send(ws, { t: 'netpong', ts: msg.ts });
      return;
    }

    // ---- tactical world/map ping beacon
    if (msg.t === 'ping') {
      const t = now();
      if (t - pl.lastPingAt < 0.45) return;
      const px = Number(msg.x), py = Number(msg.y), pz = Number(msg.z);
      if (![px, py, pz].every(Number.isFinite)) return;
      pl.lastPingAt = t;
      const pkind = msg.kind === 'enemy' ? 'enemy' : 'loc';
      broadcast({
        t: 'ev', kind: 'ping',
        by: pl.id, byName: pl.name, char: pl.char,
        x: px, y: py, z: pz, pkind,
      });
      return;
    }

    // ---- BO3/BO4 Zombies Specialist Attack (Ragnarok DG-4 / Skull of Nan Sapwe / Chakrams / Hellfire)
    if (msg.t === 'specUse') {
      if (!pl.alive || !pl.spec || pl.specEnergy <= 0) return;
      const sp = SPEC_MAP.get(pl.spec);
      if (!sp) return;
      const t = now();
      if (t - pl.lastSpecAt < sp.serverCooldown) return;
      const mx = Number(msg.px), my = Number(msg.py), mz = Number(msg.pz);
      const dx0 = Number(msg.dx), dy0 = Number(msg.dy), dz0 = Number(msg.dz);
      if (![mx, my, mz, dx0, dy0, dz0].every(Number.isFinite)) return;
      const dlen = Math.hypot(dx0, dy0, dz0) || 1;
      const dx = dx0 / dlen, dy = dy0 / dlen, dz = dz0 / dlen;

      pl.lastSpecAt = t;
      const effCost = Math.max(1, Math.round(sp.cost * (pl.stats?.specCostMult || 1)));
      pl.specEnergy = Math.max(0, pl.specEnergy - effCost);

      if (sp.id === 'ragnarok') {
        // Gravity Spikes AoE slam around player
        const rad = sp.radius;
        broadcast({ t: 'ev', kind: 'specFx', fx: 'slam', by: pl.id, x: pl.x, y: pl.y, z: pl.z, radius: rad });
        for (const other of players.values()) {
          if (!other.joined || !other.alive || other.id === pl.id) continue;
          const d = Math.hypot(other.x - pl.x, other.z - pl.z, (other.y - pl.y) * 0.7);
          if (d > rad) continue;
          const fall = Math.max(0.45, 1 - (d / rad) * 0.55);
          const dmg = Math.max(1, Math.round(sp.damage * fall * pl.stats.gunDmgMult));
          applyDamage(other, dmg, pl.id, 'ragnarok', false, pl.x, pl.z);
        }
      } else if (sp.id === 'skull') {
        // Skull of Nan Sapwe continuous Vaporize beam (28m raycast)
        const maxD = sp.range;
        const wallHit = raycastCity(city, mx, my, mz, dx, dy, dz, maxD);
        let bestT = wallHit ? wallHit.t : maxD;
        let hitTarget = null;
        for (const other of players.values()) {
          if (!other.joined || !other.alive || other.id === pl.id) continue;
          const t1 = raySphereHit(mx, my, mz, dx, dy, dz, other.x, other.y + BODY.torso.y, other.z, BODY.torso.r + 0.35, bestT);
          const t2 = raySphereHit(mx, my, mz, dx, dy, dz, other.x, other.y + BODY.head.y, other.z, BODY.head.r + 0.35, bestT);
          const ht = t1 >= 0 && (t2 < 0 || t1 < t2) ? t1 : t2;
          if (ht >= 0 && ht < bestT) { bestT = ht; hitTarget = other; }
        }
        const ex = mx + dx * bestT, ey = my + dy * bestT, ez = mz + dz * bestT;
        broadcast({ t: 'ev', kind: 'specFx', fx: 'beam', by: pl.id, x0: mx, y0: my, z0: mz, x1: ex, y1: ey, z1: ez });
        if (hitTarget) {
          const dmg = Math.max(1, Math.round(sp.damage * pl.stats.gunDmgMult));
          applyDamage(hitTarget, dmg, pl.id, 'skull', false, pl.x, pl.z);
        }
      } else if (sp.id === 'chakram' || sp.id === 'hellfire') {
        const pType = sp.id === 'chakram' ? 'chakram' : 'flame';
        const shotId = Number.isInteger(Number(msg.shotId)) && Number(msg.shotId) >= pl.nextShot
          ? Number(msg.shotId) : pl.nextShot;
        pl.nextShot = shotId + 1;
        const dirs = expandShotDirs([dx, dy, dz], pType, shotId);
        const mods = projectileModsFor(pType, pl.stats);
        const proj = makeProjectile(pType, pl.id, shotId, [mx, my, mz], dirs[0], mods);
        projectiles.set(proj.id, proj);
        broadcast({
          t: 'shot', id: proj.id, type: pType, owner: pl.id,
          x: proj.x, y: proj.y, z: proj.z,
          dx: proj.vx / proj.speed, dy: proj.vy / proj.speed, dz: proj.vz / proj.speed,
          speed: proj.speed, gravity: proj.gravity, maxBounces: proj.maxBounces, charge: 0,
        });
      }

      if (pl.specEnergy <= 0) {
        pl.spec = null;
        pl.specEnergy = 0;
      }
      send(ws, { t: 'specState', spec: pl.spec, energy: pl.specEnergy });
      return;
    }

    // ---- Deployable 45° Energy Mirror (holographic portable ricochet panel!)
    if (msg.t === 'mirror') {
      if (!pl.alive) return;
      const t = now();
      if (t - (pl.lastMirrorAt || 0) < MIRROR_COOLDOWN) return;
      const mx = Number(msg.x), my = Number(msg.y), mz = Number(msg.z), rotY = Number(msg.rotY);
      if (!Number.isFinite(mx) || !Number.isFinite(my) || !Number.isFinite(mz) || !Number.isFinite(rotY)) return;
      if (Math.hypot(mx - pl.x, mz - pl.z) > 20 || my < -0.5 || my > MAX_Y) return;
      pl.lastMirrorAt = t;

      // Cap per-player active mirrors (oldest expires cleanly if exceeded)
      const owned = [...mirrors.values()].filter((m) => m.owner === pl.id);
      while (owned.length >= MIRROR_MAX_PER_PLAYER) {
        const old = owned.shift();
        mirrors.delete(old.id);
        broadcast({ t: 'ev', kind: 'mirrorGone', id: old.id });
      }
      if (mirrors.size >= 12) {
        const firstKey = mirrors.keys().next().value;
        mirrors.delete(firstKey);
        broadcast({ t: 'ev', kind: 'mirrorGone', id: firstKey });
      }
      const m = {
        id: nextMirrorId++,
        owner: pl.id,
        x: mx, y: Math.max(0, my), z: mz,
        w: 3.8, h: 3.4, thick: 0.44,
        rotY,
        cos: Math.cos(rotY),
        sin: Math.sin(rotY),
        expiresAt: t + MIRROR_LIFE,
      };
      mirrors.set(m.id, m);
      broadcast({ t: 'ev', kind: 'mirrorAdd', mirror: pubMirror(m), byName: pl.name });
      return;
    }

    // ---- Kinetic Melee Slash & Incoming Bullet/Rocket Parry!
    if (msg.t === 'melee') {
      if (!pl.alive) return;
      const t = now();
      if (t - (pl.lastMeleeAt || 0) < MELEE_COOLDOWN) return;
      const px = Number(msg.px), py = Number(msg.py), pz = Number(msg.pz);
      let dx = Number(msg.dx), dy = Number(msg.dy), dz = Number(msg.dz);
      if (![px, py, pz, dx, dy, dz].every(Number.isFinite)) return;
      if (Math.hypot(px - pl.x, py - (pl.y + 1.3), pz - pl.z) > 3.2) return;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      pl.lastMeleeAt = t;

      // 1) Deflect / Parry any incoming enemy bullets, rail slugs, chakrams OR ROCKETS!
      let parriedCount = 0;
      for (const proj of projectiles.values()) {
        if (proj.dead || proj.owner === pl.id) continue;
        const rx = proj.x - px, ry = proj.y - py, rz = proj.z - pz;
        const dist = Math.hypot(rx, ry, rz);
        if (dist > PARRY_RANGE) continue;
        const dot = dist > 0.05 ? (rx * dx + ry * dy + rz * dz) / dist : 1;
        if (dot < 0.22 && dist > 1.35) continue;

        // Parried! Flip ownership, boost speed 1.28x, aim straight along parrier's crosshair!
        const curSpd = Math.hypot(proj.vx, proj.vy, proj.vz) || WEAPONS[proj.type]?.speed || 42;
        const newSpd = Math.min(340, curSpd * 1.28);
        proj.owner = pl.id;
        proj.vx = dx * newSpd;
        proj.vy = dy * newSpd;
        proj.vz = dz * newSpd;
        proj.speed = newSpd;
        proj.age = 0;
        proj.parried = true;
        proj.bounces = Math.max(1, proj.bounces);
        proj.x = px + dx * Math.max(0.85, Math.min(2.0, dist));
        proj.y = py + dy * Math.max(0.85, Math.min(2.0, dist));
        proj.z = pz + dz * Math.max(0.85, Math.min(2.0, dist));
        parriedCount++;
        pl.score += 35;
        broadcast({
          t: 'ev', kind: 'parry',
          by: pl.id, byName: pl.name,
          projId: proj.id, projType: proj.type,
          x: +proj.x.toFixed(3), y: +proj.y.toFixed(3), z: +proj.z.toFixed(3),
          vx: +proj.vx.toFixed(2), vy: +proj.vy.toFixed(2), vz: +proj.vz.toFixed(2),
        });
      }

      // 2) Close-range Kinetic Slash damage + knockback impulse to enemies in front
      const dmg = Math.max(1, Math.round(MELEE_DAMAGE * (pl.stats?.gunDmgMult || 1)));
      const styleMeta = { air: !!msg.air, slingshot: !!msg.grap, recoilJump: !!msg.rec };
      for (const other of players.values()) {
        if (!other.joined || !other.alive || other.id === pl.id) continue;
        const ex = other.x - pl.x, ey = (other.y + 1.0) - (pl.y + 1.2), ez = other.z - pl.z;
        const dist = Math.hypot(ex, ey, ez);
        if (dist > MELEE_RANGE) continue;
        const dot = dist > 0.05 ? (ex * dx + ey * dy + ez * dz) / dist : 1;
        if (dot < 0.32 && dist > 1.2) continue;
        applyDamage(other, dmg, pl.id, 'melee', false, pl.x, pl.z, styleMeta);
        if (other.alive) {
          broadcast({
            t: 'ev', kind: 'knock', target: other.id, by: pl.id,
            vx: +(dx * 15.5).toFixed(2), vy: 6.4, vz: +(dz * 15.5).toFixed(2),
          });
        }
      }

      broadcast({
        t: 'ev', kind: 'meleeFx', by: pl.id,
        x: +px.toFixed(2), y: +py.toFixed(2), z: +pz.toFixed(2),
        dx: +dx.toFixed(3), dy: +dy.toFixed(3), dz: +dz.toFixed(3),
        parried: parriedCount > 0,
      });
      return;
    }

    // ---- manual weapon reload
    if (msg.t === 'reload') {
      const type = msg.type;
      if (!Object.hasOwn(WEAPONS, type)) return;
      const w = WEAPONS[type];
      const a = pl.ammo[type];
      if (!a || !pl.alive) return;
      const capMag = Math.max(1, Math.round(w.magSize * (pl.stats?.magMult || 1)));
      if (a.mag >= capMag || a.res <= 0) return;
      const t = now();
      if (pl.reloadingUntil > t && pl.reloadingWeapon === type) return;
      pl.reloadingWeapon = type;
      pl.reloadingUntil = t + w.reloadTime * (pl.stats?.reloadMult || 1) * 0.92;
      return;
    }

    if (msg.t === 'fire') {
      const type = msg.type;
      if (!Object.hasOwn(WEAPONS, type)) return;
      const w = WEAPONS[type];
      if (!pl.alive) return;
      const t = now();
      // Finish pending reload if its timer elapsed
      if (pl.reloadingWeapon && t >= pl.reloadingUntil) {
        const rw = WEAPONS[pl.reloadingWeapon];
        const ra = pl.ammo[pl.reloadingWeapon];
        if (rw && ra && ra.res > 0) {
          const capMag = Math.max(1, Math.round(rw.magSize * (pl.stats?.magMult || 1)));
          const take = Math.min(capMag - ra.mag, ra.res);
          ra.mag += take;
          ra.res -= take;
        }
        pl.reloadingWeapon = null;
        pl.reloadingUntil = 0;
      }
      // Enforce magazine ammo depletion
      const a = pl.ammo[type];
      if (!a || a.mag <= 0) {
        send(ws, { t: 'ammo', ammo: pl.ammo });
        return;
      }
      const cdMult = type === 'rocket' ? pl.stats.rocketCdMult : pl.stats.gunCdMult;
      if (t - (pl.lastFire[type] || 0) < w.serverCooldown * cdMult) return;
      // anti-replay: shot ids must be strictly newer than the last accepted one
      const shotId = Number(msg.shotId);
      if (!Number.isInteger(shotId) || shotId < pl.nextShot) return;
      // muzzle must be near the shooter
      const mx = Number(msg.px), my = Number(msg.py), mz = Number(msg.pz);
      if (!Number.isFinite(mx) || !Number.isFinite(my) || !Number.isFinite(mz)) return;
      if (Math.hypot(mx - pl.x, my - (pl.y + 1.4), mz - pl.z) > 3.2) return;
      const dir = [Number(msg.dx), Number(msg.dy), Number(msg.dz)];
      if (!dir.every(Number.isFinite)) return;
      pl.nextShot = shotId + 1;
      pl.lastFire[type] = t;
      a.mag = Math.max(0, a.mag - 1);
      if (a.mag === 0 && a.res > 0) {
        pl.reloadingWeapon = type;
        pl.reloadingUntil = t + w.reloadTime * (pl.stats?.reloadMult || 1) * 0.92;
      }
      const charge = type === 'rail' ? Math.max(0, Math.min(1, msg.charge !== undefined ? Number(msg.charge) : 0.5)) : null;
      const mods = projectileModsFor(type, pl.stats, charge);
      const dirs = expandShotDirs(dir, type, shotId);
      for (let k = 0; k < dirs.length; k++) {
        const pid = dirs.length === 1 ? shotId : shotId * 1000 + k;
        const proj = makeProjectile(type, pl.id, pid, [mx, my, mz], dirs[k], mods);
        proj.shotAir = !!msg.air;
        proj.shotGrap = !!msg.grap;
        proj.shotRecoil = !!msg.rec;
        projectiles.set(proj.id, proj);
        broadcast({
          t: 'shot', id: proj.id, type, owner: pl.id,
          x: proj.x, y: proj.y, z: proj.z,
          dx: proj.vx / proj.speed, dy: proj.vy / proj.speed, dz: proj.vz / proj.speed,
          speed: proj.speed, gravity: proj.gravity, maxBounces: proj.maxBounces, charge: proj.charge,
        });
      }
      send(ws, { t: 'ammo', ammo: pl.ammo });
      return;
    }
  }

  // one player's bad message must never take the server down for everyone
  ws.on('message', (raw) => {
    try { handleMessage(raw); }
    catch (err) { console.warn(`[bad message] ${err.message}`); }
  });

  ws.on('close', () => {
    const id = pl.id;
    if (pl.joined && players.has(id)) {
      players.delete(id);
      // kill its projectiles in flight
      for (const [sid, p] of projectiles) if (p.owner === id) projectiles.delete(sid);
      broadcast({ t: 'ev', kind: 'leave', id, name: pl.name });
      console.log(`[leave] ${pl.name} — ${players.size} online`);
    }
    players.delete(ws);
  });
});

function pubPlayer(p) {
  return {
    id: p.id, name: p.name, char: p.char,
    x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3), yaw: +p.yaw.toFixed(3),
    hp: p.hp, maxHp: p.maxHp, cards: p.cards, ping: p.ping,
    spec: p.spec, specEnergy: p.specEnergy,
    kills: p.kills, deaths: p.deaths, score: p.score, alive: p.alive,
    g: p.grap ? [p.grap.x, p.grap.y, p.grap.z] : null,
  };
}

// ---- authoritative simulation tick (60 Hz) ----
const TICK = 1 / 60;
let lastSnap = 0;

setInterval(() => {
  const t = now();

  // Collect alive players & active mirrors once per tick
  const alivePlayers = [];
  for (const pl of players.values()) {
    if (pl.joined && pl.alive) alivePlayers.push(pl);
  }
  const activeMirrors = [];
  for (const [mid, m] of [...mirrors]) {
    if (t >= m.expiresAt) {
      mirrors.delete(mid);
      broadcast({ t: 'ev', kind: 'mirrorGone', id: mid });
    } else {
      activeMirrors.push(m);
    }
  }

  // projectiles — substepped so fast bullets can't tunnel through bodies or walls.
  // Bullets ricochet off buildings/mirrors/ground (shared advanceProjectile); rockets explode.
  for (const [id, p] of [...projectiles]) {
    const w = WEAPONS[p.type];
    const speed = Math.hypot(p.vx, p.vy, p.vz) || 1;
    const total = Math.max(1, Math.min(24, Math.ceil((speed * TICK) / 0.25)));
    const sub = TICK / total;

    for (let s = 0; s < total; s++) {
      const ev = advanceProjectile(city, p, sub, alivePlayers, activeMirrors);
      if (ev && ev.kind === 'bounce') {
        if (ev.steered) {
          broadcast({
            t: 'ric', id,
            x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3),
            vx: +p.vx.toFixed(2), vy: +p.vy.toFixed(2), vz: +p.vz.toFixed(2),
          });
        }
        continue; // ricochet, still in flight
      }

      if (p.dead) {
        projectiles.delete(id);
        if (p.type === 'rocket' || p.type === 'flame') areaBoom(id, p);
        else broadcast({ t: 'gone', id, x: p.x, y: p.y, z: p.z, reason: ev ? ev.kind : 'expire' });
        break;
      }

      let hitTarget = null;
      for (const target of players.values()) {
        if (!target.joined || !target.alive || target.id === p.owner) continue;
        if (projHitsPlayer(p, target.x, target.y, target.z)) { hitTarget = target; break; }
      }
      if (!hitTarget) continue;

      projectiles.delete(id);
      if (p.type === 'rocket' || p.type === 'flame') {
        areaBoom(id, p, hitTarget.id);
      } else {
        broadcast({ t: 'gone', id, x: p.x, y: p.y, z: p.z, reason: 'player' });
        const owner = players.get(p.owner);
        const baseDmg = p.type === 'rail' ? railDamageForCharge(p.charge) : w.damage;
        const mult = owner ? owner.stats.gunDmgMult * (p.bounces > 0 ? owner.stats.gunBounceDmgMult : 1) : 1;
        // Incoming hit origin points straight back along the bullet's final velocity vector
        // (so ricochets accurately point toward the alley/wall the bank-shot came from!)
        const hSpd = Math.hypot(p.vx, p.vz);
        const srcX = hSpd > 0.1 ? p.x - (p.vx / hSpd) * 16 : (owner ? owner.x : p.x);
        const srcZ = hSpd > 0.1 ? p.z - (p.vz / hSpd) * 16 : (owner ? owner.z : p.z);
        applyDamage(hitTarget, Math.max(1, Math.round(baseDmg * mult)), p.owner, p.type, p.bounces > 0, srcX, srcZ, {
          parried: !!p.parried,
          air: !!p.shotAir,
          slingshot: !!p.shotGrap,
          recoilJump: !!p.shotRecoil,
        });
      }
      break;
    }
  }

  // finish reloads, respawns & kill-drop pickups
  for (const p of players.values()) {
    if (!p.joined) continue;
    if (p.reloadingWeapon && t >= p.reloadingUntil) {
      const rw = WEAPONS[p.reloadingWeapon];
      const ra = p.ammo[p.reloadingWeapon];
      if (rw && ra && ra.res > 0) {
        const capMag = Math.max(1, Math.round(rw.magSize * (p.stats?.magMult || 1)));
        const take = Math.min(capMag - ra.mag, ra.res);
        ra.mag += take;
        ra.res -= take;
        send(p.ws, { t: 'ammo', ammo: p.ammo });
      }
      p.reloadingWeapon = null;
      p.reloadingUntil = 0;
    }
    if (!p.alive && p.respawnAt && t >= p.respawnAt) respawn(p);
  }

  for (const [did, d] of [...drops]) {
    if (t >= d.expiresAt) {
      drops.delete(did);
      broadcast({ t: 'ev', kind: 'dropGone', id: did });
      continue;
    }
    for (const p of players.values()) {
      if (!p.joined || !p.alive) continue;
      if (Math.hypot(p.x - d.x, p.z - d.z, (p.y + 0.6) - (d.y + 0.6)) > DROP_PICKUP_R) continue;
      if (d.kind === 'health') {
        if (p.hp >= p.maxHp) continue;
        p.hp = Math.min(p.maxHp, p.hp + 45);
      } else {
        refillAmmo(p);
        send(p.ws, { t: 'ammo', ammo: p.ammo });
      }
      drops.delete(did);
      broadcast({ t: 'ev', kind: 'pickup', id: did, by: p.id, dropKind: d.kind, hp: p.hp, maxHp: p.maxHp });
      break;
    }
  }

  // BO3/BO4 Zombies Specialist map pedestals: respawn AT A NEW RANDOMIZED LOCATION & pickup detection
  for (const pad of specPads) {
    if (!pad.available) {
      if (t >= pad.respawnAt) {
        const others = specPads.filter((o) => o.id !== pad.id);
        const spot = pickRandomPadSpot(city, others, Math.random);
        pad.x = spot.x;
        pad.z = spot.z;
        pad.available = true;
        pad.respawnAt = 0;
        broadcast({
          t: 'ev', kind: 'specReady', padId: pad.id, specId: pad.specId,
          x: pad.x, y: pad.y, z: pad.z,
        });
      }
      continue;
    }
    for (const p of players.values()) {
      if (!p.joined || !p.alive) continue;
      if (Math.hypot(p.x - pad.x, p.z - pad.z, p.y - pad.y) > SPEC_PICKUP_R) continue;
      pad.available = false;
      pad.respawnAt = t + SPEC_RESPAWN_SEC;
      p.spec = pad.specId;
      p.specEnergy = 100;
      broadcast({
        t: 'ev', kind: 'specPickup', padId: pad.id, specId: pad.specId,
        by: p.id, byName: p.name, energy: 100,
      });
      send(p.ws, { t: 'specState', spec: p.spec, energy: p.specEnergy });
      break;
    }
  }

  // Moving Control Zone (King of the Hill): rotate, detect elevation-aware control, award PTS/s
  if (city.hills && city.hills.length > 0) {
    if (t >= koth.endsAt) {
      koth.index = (koth.index + 1) % city.hills.length;
      koth.endsAt = t + HILL_DURATION;
      koth.ownerId = null;
      koth.ownerName = '';
      koth.contested = false;
      koth.capId = null;
      koth.capProg = 0;
      koth.scoreAcc = 0;
      broadcast({ t: 'ev', kind: 'hillMove', hill: pubHill() });
    }
    const h = currentHill();
    const inside = [];
    for (const p of players.values()) {
      if (!p.joined || !p.alive) continue;
      const hd = Math.hypot(p.x - h.x, p.z - h.z);
      if (hd <= h.r + 0.55 && p.y >= h.y - 1.2 && p.y <= h.y + 4.8) inside.push(p);
    }
    if (inside.length === 0) {
      koth.contested = false;
      koth.ownerId = null;
      koth.ownerName = '';
      koth.capId = null;
      koth.capProg = Math.max(0, koth.capProg - TICK * 0.8);
      koth.scoreAcc = 0;
    } else if (inside.length > 1) {
      koth.contested = true;
      koth.scoreAcc = 0;
    } else {
      const holder = inside[0];
      koth.contested = false;
      if (koth.capId !== holder.id) {
        koth.capId = holder.id;
        koth.capProg = 0;
        koth.ownerId = null;
        koth.ownerName = '';
        koth.scoreAcc = 0;
      }
      if (koth.capProg < 1) {
        koth.capProg = Math.min(1, koth.capProg + TICK / HILL_CAP_TIME);
        if (koth.capProg >= 1) {
          koth.ownerId = holder.id;
          koth.ownerName = holder.name;
          broadcast({ t: 'ev', kind: 'hillCap', by: holder.id, byName: holder.name, hillName: h.name });
        }
      } else {
        koth.ownerId = holder.id;
        koth.ownerName = holder.name;
        koth.scoreAcc += TICK;
        if (koth.scoreAcc >= 1.0) {
          koth.scoreAcc -= 1.0;
          holder.score += HILL_TICK_PTS;
        }
      }
    }
  }

  // snapshots
  if (t - lastSnap >= 1 / SNAP_HZ) {
    lastSnap = t;
    broadcast({ t: 'snap', players: joinedPlayers().map(pubPlayer), hill: pubHill() });
  }
}, TICK * 1000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`NEON DISTRICT FFA`);
  console.log(`  http://localhost:${PORT}   (port-forward TCP ${PORT} or deploy via Fly.io / Render)`);
  console.log(`  max players: ${MAX_PLAYERS} · TCP_NODELAY enabled`);
});
