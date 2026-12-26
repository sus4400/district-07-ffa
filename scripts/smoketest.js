// End-to-end smoke test: boots server.js on a test port and drives two real
// WebSocket clients through join → select → movement clamp → gun → rockets → kill → respawn → leave.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.TEST_PORT || 3987);
const HTTP = `http://127.0.0.1:${PORT}`;

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${extra ? ' — ' + extra : ''}`); }
}

class Client {
  constructor(name) { this.name = name; this.msgs = []; this.pos = 0; this.waiters = []; this.ws = null; }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
      this.ws.on('open', resolve);
      this.ws.on('error', reject);
      this.ws.on('message', (raw) => {
        let m; try { m = JSON.parse(raw.toString()); } catch { return; }
        this.msgs.push(m);
        for (const w of [...this.waiters]) {
          if (w.pred(m) && this.msgs.indexOf(m) >= w.from) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            clearTimeout(w.timer);
            this.pos = this.msgs.indexOf(m) + 1;
            w.resolve(m);
          }
        }
      });
    });
  }
  send(obj) { this.ws.send(JSON.stringify(obj)); }
  waitFor(pred, timeout, label) {
    for (let i = this.pos; i < this.msgs.length; i++) {
      if (pred(this.msgs[i])) { this.pos = i + 1; return Promise.resolve(this.msgs[i]); }
    }
    return new Promise((resolve, reject) => {
      const from = this.msgs.length;
      const w = { pred, from, resolve };
      w.timer = setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error(`timeout waiting for ${label} (${this.name})`));
      }, timeout);
      this.waiters.push(w);
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

const snapOf = (m, id) => m.players.find((p) => p.id === id);
const waitSnap = (c, pred, timeout, label) => c.waitFor((m) => m.t === 'snap' && pred(m), timeout, label);

function aim(mx, my, mz, tx, ty, tz, speed) {
  const dx = tx - mx, dz = tz - mz;
  const dist = Math.hypot(dx, dz);
  const t = dist / speed;
  const ay = ty + 0.5 * 9.8 * t * t - my; // compensate gravity drop
  const len = Math.hypot(dx, ay, dz);
  return [dx / len, ay / len, dz / len];
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const timer = setTimeout(() => reject(new Error('server start timeout: ' + out)), 8000);
    child.stdout.on('data', (d) => {
      out += d.toString();
      if (out.includes(`localhost:${PORT}`)) { clearTimeout(timer); resolve(child); }
    });
    child.stderr.on('data', (d) => { out += d.toString(); });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`server exited early (${code}): ${out}`)); });
  });
}

async function main() {
  const server = await startServer();
  console.log('server up on port', PORT);
  let a, b;
  try {
    // ---- static hosting ----
    const r1 = await fetch(`${HTTP}/`);
    const html = await r1.text();
    check('GET / serves index.html', r1.status === 200 && html.includes('NEON DISTRICT') && html.includes('importmap'));
    const r2 = await fetch(`${HTTP}/js/main.js`);
    check('GET /js/main.js', r2.status === 200 && (await r2.text()).includes('EffectComposer'));
    for (const f of ['/js/characters.js', '/js/effects.js', '/js/hud.js', '/js/city.js', '/js/audio.js', '/js/viewmodel.js', '/shared/ballistics.js', '/shared/citylayout.js', '/shared/cards.js', '/shared/specialists.js']) {
      const r = await fetch(HTTP + f);
      check(`GET ${f}`, r.status === 200);
    }
    const r3 = await fetch(`${HTTP}/nope.html`);
    check('unknown extension → 404', r3.status === 404);
    const rHealth = await fetch(`${HTTP}/health`);
    const healthJson = await rHealth.json();
    check('GET /health → 200 OK JSON', rHealth.status === 200 && healthJson.ok === true);

    // ---- join ----
    a = new Client('A'); await a.connect();
    a.send({ t: 'join', name: 'TESTA' });
    const wa = await a.waitFor((m) => m.t === 'welcome', 2000, 'A welcome');
    check('A welcome', wa.id === 1 && wa.name === 'TESTA' && wa.hp === 100);
    check('A spawn finite', Number.isFinite(wa.x) && Number.isFinite(wa.z));

    b = new Client('B'); await b.connect();
    b.send({ t: 'join', name: 'TESTB' });
    const wb = await b.waitFor((m) => m.t === 'welcome', 2000, 'B welcome');
    check('B welcome', wb.id === 2 && wb.name === 'TESTB');
    check('B sees A in welcome list', wb.players.some((p) => p.id === 1 && p.name === 'TESTA'));
    const joinEv = await a.waitFor((m) => m.t === 'ev' && m.kind === 'join' && m.id === 2, 2000, 'A join event');
    check('A gets join event for B with position', joinEv.name === 'TESTB' && Number.isFinite(joinEv.x));

    // ---- character select broadcast ----
    b.send({ t: 'select', char: 2 });
    const sel = await a.waitFor((m) => m.t === 'ev' && m.kind === 'select' && m.id === 2, 1500, 'select event');
    check('select broadcast', sel.char === 2);

    // ---- movement: walk B along the streets to 4.5 m from A, then verify the server clamps a teleport ----
    const ax = wa.x, az = wa.z;
    let bx = wb.x, bz = wb.z;
    const dirX = bx > ax ? 1 : -1;
    const tx = ax + dirX * 4.5, tz = az; // same street as A
    const waypoints = [];
    if (Math.abs(bz - az) > 0.01) waypoints.push({ x: bx, z: az }); // leg 1: along street x = bx
    waypoints.push({ x: tx, z: tz });
    for (const wp of waypoints) {
      for (let guard = 0; guard < 500 && Math.hypot(wp.x - bx, wp.z - bz) > 0.05; guard++) {
        const dx = wp.x - bx, dz = wp.z - bz, dl = Math.hypot(dx, dz);
        const st = Math.min(1.0, dl);
        bx += dx / dl * st; bz += dz / dl * st;
        b.send({ t: 'input', x: bx, y: 0, z: bz, yaw: 0 });
      }
    }
    const snapWalk = await waitSnap(b, (m) => {
      const p = snapOf(m, 2);
      return p && Math.abs(p.x - bx) < 0.02 && Math.abs(p.z - bz) < 0.02;
    }, 3000, 'walk snapshot');
    check('server follows step-by-step street inputs', snapWalk.players.length >= 2);
    // one teleport attempt far from the last position: server may only move INPUT_MAX_STEP (1.4 m)
    b.send({ t: 'input', x: bx + 100, y: 0, z: bz, yaw: 0 });
    const snapMove = await waitSnap(b, (m) => {
      const p = snapOf(m, 2);
      return p && p.x > bx + 1.0;
    }, 2500, 'clamped movement snapshot');
    const bNow = snapOf(snapMove, 2);
    const aNow = snapOf(snapMove, 1);
    const moved = Math.hypot(bNow.x - bx, bNow.z - bz);
    check('teleport clamped to INPUT_MAX_STEP (1.4m)', Math.abs(moved - 1.4) < 0.02 && Math.abs(bNow.x - (bx + 1.4)) < 0.02 && Math.abs(bNow.z - bz) < 0.02,
      `moved ${moved.toFixed(3)}m`);
    check('A untouched', Math.abs(aNow.x - ax) < 0.01 && Math.abs(aNow.z - az) < 0.01);

    const B = { x: bNow.x, z: bNow.z };
    const A = { x: aNow.x, z: aNow.z };
    const dAB = Math.hypot(A.x - B.x, A.z - B.z);
    check('players within rocket range', dAB > 2 && dAB < 8, `distance ${dAB.toFixed(2)}m`);

    // ---- bad/out-of-order shot id rejected ----
    b.send({ t: 'fire', type: 'gun', shotId: 0, px: B.x, py: 1.3, pz: B.z, dx: 0, dy: 0, dz: 1 });
    b.send({ t: 'fire', type: 'rocket', shotId: 5, px: B.x + 50, py: 1.3, pz: B.z, dx: 0, dy: 0, dz: 1 }); // muzzle far from player → rejected, id not consumed
    b.send({ t: 'fire', type: 'rocket', shotId: 1, px: B.x + 50, py: 1.3, pz: B.z, dx: 0, dy: 0, dz: 1 });
    await sleep(150);
    check('bad muzzle / old shot ids ignored', !b.msgs.some((m) => m.t === 'shot'), 'no shots should echo');

    // ---- gun shot: shotId 1, real projectile, hits A for 12 ----
    let [dx, dy, dz] = aim(B.x, 1.3, B.z, A.x, 1.15, A.z, 130);
    b.send({ t: 'fire', type: 'gun', shotId: 1, px: B.x, py: 1.3, pz: B.z, dx, dy, dz });
    const shotGun = await a.waitFor((m) => m.t === 'shot' && m.id === 1, 1500, 'gun shot event');
    check('gun shot broadcast', shotGun.owner === 2 && shotGun.type === 'gun' && Math.abs(shotGun.dx - dx) < 1e-6);
    const goneGun = await a.waitFor((m) => m.t === 'gone' && m.id === 1, 2000, 'gun gone');
    check('gun projectile hit player', goneGun.reason === 'player', `reason=${goneGun.reason}`);
    const hitGun = await a.waitFor((m) => m.t === 'ev' && m.kind === 'hit' && m.target === 1 && m.weapon === 'gun', 1500, 'gun hit');
    check('gun dealt 12 damage', hitGun.dmg === 12 && hitGun.hp === 88 && hitGun.by === 2, `dmg=${hitGun.dmg} hp=${hitGun.hp}`);
    check('hit event carries directional origin (ox, oz)', Number.isFinite(hitGun.ox) && Number.isFinite(hitGun.oz) && Math.hypot(hitGun.ox - A.x, hitGun.oz - A.z) > 1);

    // ---- rocket 1: shotId 2 ----
    [dx, dy, dz] = aim(B.x, 1.3, B.z, A.x, 1.15, A.z, 42);
    const fireRocket = (id) => b.send({ t: 'fire', type: 'rocket', shotId: id, px: B.x, py: 1.3, pz: B.z, dx, dy, dz });
    fireRocket(2);
    // replay of an old id must be ignored
    fireRocket(2);
    const boom1 = await a.waitFor((m) => m.t === 'boom' && m.id === 2, 2500, 'rocket 1 boom');
    check('rocket boom authored by B', boom1.by === 2 && boom1.weapon === 'rocket');
    check('rocket direct hit listed', Array.isArray(boom1.hits) && boom1.hits.some((h) => h.id === 1 && h.dmg === 48));
    check('rocket did not hurt owner', !boom1.hits.some((h) => h.id === 2));
    const hitR1 = await a.waitFor((m) => m.t === 'ev' && m.kind === 'hit' && m.weapon === 'rocket' && m.target === 1, 1500, 'rocket 1 hit');
    check('rocket 1 hp 40', hitR1.dmg === 48 && hitR1.hp === 40, `hp=${hitR1.hp}`);
    await sleep(250);
    const replays = a.msgs.filter((m) => m.t === 'shot' && m.id === 2).length;
    check('duplicate shotId replay rejected', replays === 1, `echoed ${replays} times`);

    // ---- rocket 2: shotId 3 (after cooldown) → kill ----
    await sleep(500);
    fireRocket(3);
    const boom2 = await a.waitFor((m) => m.t === 'boom' && m.id === 3, 2500, 'rocket 2 boom');
    check('rocket 2 boom', boom2.by === 2);
    const kill = await a.waitFor((m) => m.t === 'ev' && m.kind === 'kill' && m.victim === 1, 1500, 'kill event');
    check('kill credited to B', kill.killer === 2 && kill.killerName === 'TESTB' && kill.victimName === 'TESTA' && kill.weapon === 'rocket');
    const snapKill = await waitSnap(b, (m) => { const p = snapOf(m, 1); return p && p.alive === false; }, 1500, 'dead snapshot');
    const deadA = snapOf(snapKill, 1), liveB = snapOf(snapKill, 2);
    check('A dead with 0 hp in snapshot', deadA.hp === 0 && deadA.alive === false && deadA.deaths === 1);
    check('B credited 1 kill + 100 score', liveB.kills === 1 && liveB.score === 100);

    // ---- respawn after RESPAWN_DELAY ----
    const t0 = Date.now();
    const resp = await a.waitFor((m) => m.t === 'ev' && m.kind === 'respawn' && m.id === 1, 5000, 'respawn event');
    const waited = (Date.now() - t0) / 1000;
    check('A respawned at a spawn point', Number.isFinite(resp.x) && Number.isFinite(resp.z) && resp.y === 0);
    check('respawn honoured delay', waited > 1.8, `waited ${waited.toFixed(2)}s after kill observed`);
    const snapResp = await waitSnap(b, (m) => { const p = snapOf(m, 1); return p && p.alive === true && p.hp === 100; }, 1500, 'respawn snapshot');
    check('respawn snapshot full hp', snapOf(snapResp, 1).hp === 100);

    // ---- rocket splash falloff sanity via shared module ----
    const bl = await import('../shared/ballistics.js');
    const cl = await import('../shared/citylayout.js');
    check('splashDamage falls off with distance', bl.splashDamage(0, 'rocket') === 34 && bl.splashDamage(3.5, 'rocket') === 17 && bl.splashDamage(7, 'rocket') === 0);
    check('projectile gravity is real', (() => { const p = bl.makeProjectile('gun', 1, 1, [0, 1.5, 0], [0, 0, 1]); bl.stepProjectile(p, 0.5); return p.vy < -4 && p.y < 1.5; })());

    // ---- ricochets: shared physics used by both server and client ----
    const testCity = cl.generateCity();
    const wall = testCity.buildings.reduce((a, b) => (b.w * b.d > a.w * a.d ? b : a));
    const faceX = wall.x - wall.w / 2;
    // raycast straight at the -X wall of the widest building
    const ray = cl.raycastCity(testCity, faceX - 5, 2, wall.z, 1, 0, 0, 30);
    check('raycastCity hits building wall with outward normal', !!ray && ray.surface === 'building' && ray.nx === -1 && Math.abs(ray.x - faceX) < 1e-6,
      ray ? `surface=${ray.surface} nx=${ray.nx}` : 'no hit');
    // gun round fired at that wall must bounce instead of dying
    const bp = bl.makeProjectile('gun', 1, 7, [faceX - 4, 2.5, wall.z], [1, 0, 0]);
    let firstEv = null, gunEvents = 0, gunDead = false;
    for (let i = 0; i < 400; i++) {
      const ev = bl.advanceProjectile(testCity, bp, 1 / 120);
      if (ev) {
        if (!firstEv) firstEv = ev;
        gunEvents++;
        if (ev.kind === 'bounce') {
          if (firstEv === ev) {
            check('gun round ricochets off building (velocity reflected)', bp.vx < 0 && ev.nx === -1 && bp.bounces === 1 && Math.hypot(bp.vx, bp.vy, bp.vz) < 130 * 0.8,
              `vx=${bp.vx.toFixed(1)} bounces=${bp.bounces}`);
          }
        }
      }
      if (bp.dead) { gunDead = true; break; }
    }
    check('ricochet loses energy and stays in flight for a while', firstEv && firstEv.kind === 'bounce' && firstEv.surface === 'building' && gunEvents >= 2 && gunDead && bp.bounces >= 1 && bp.bounces <= bl.WEAPONS.gun.bounces,
      `events=${gunEvents} bounces=${bp.bounces} dead=${gunDead}`);
    // rocket must explode on the wall (no bounce)
    const rp = bl.makeProjectile('rocket', 1, 8, [faceX - 6, 2.5, wall.z], [1, 0, 0]);
    let rocketEv = null;
    for (let i = 0; i < 400 && !rocketEv; i++) { const ev = bl.advanceProjectile(testCity, rp, 1 / 120); if (ev) rocketEv = ev; }
    check('rocket detonates on building contact', !!rocketEv && rocketEv.kind === 'building' && rp.dead && rp.bounces === 0,
      rocketEv ? `kind=${rocketEv.kind}` : 'none');

    // ---- grapple anchor (building + ground) is carried in snapshots for other players ----
    b.send({ t: 'grapple', on: true, x: B.x + 18, y: 26, z: B.z });
    const snapGrap = await waitSnap(b, (m) => { const p = snapOf(m, 2); return p && Array.isArray(p.g); }, 1500, 'grapple snapshot');
    const g2 = snapOf(snapGrap, 2).g;
    check('grapple anchor broadcast to others', g2.length === 3 && Math.abs(g2[0] - (B.x + 18)) < 1e-6 && g2[1] === 26 && g2[2] === B.z);
    // ground grapple anchor (y ~ 0.14) accepted
    b.send({ t: 'grapple', on: true, x: B.x + 12, y: 0.14, z: B.z });
    const snapGroundGrap = await waitSnap(b, (m) => { const p = snapOf(m, 2); return p && Array.isArray(p.g) && Math.abs(p.g[1] - 0.14) < 1e-5; }, 1500, 'ground grapple snapshot');
    check('ground grapple anchor accepted & broadcast', Math.abs(snapOf(snapGroundGrap, 2).g[1] - 0.14) < 1e-5);
    b.send({ t: 'grapple', on: true, x: B.x + 500, y: 26, z: B.z }); // out of range → cleared
    const snapGrapOff = await waitSnap(b, (m) => { const p = snapOf(m, 2); return p && p.g === null; }, 1500, 'grapple cleared on bad anchor');
    check('out-of-range grapple anchor rejected', snapOf(snapGrapOff, 2).g === null);

    // ---- FragPunk-style buff/debuff cards: authoritative HP & damage modifiers ----
    b.send({ t: 'cards', cards: ['glass_cannon', 'winch'] });
    const cardEvB = await a.waitFor((m) => m.t === 'ev' && m.kind === 'cards' && m.id === 2, 1500, 'B cards event');
    check('cards broadcast with stacked maxHp debuff', cardEvB.cards.length === 2 && cardEvB.maxHp === 48 && cardEvB.hp === 48, `maxHp=${cardEvB.maxHp} hp=${cardEvB.hp}`);
    // winch card extends grapple range beyond base 70m (up to ~101m)
    b.send({ t: 'grapple', on: true, x: B.x + 88, y: 12, z: B.z });
    const snapWinch = await waitSnap(b, (m) => { const p = snapOf(m, 2); return p && Array.isArray(p.g) && Math.abs(p.g[0] - (B.x + 88)) < 1e-5; }, 1500, 'winch extended grapple');
    check('winch card extends server grapple range', Math.abs(snapOf(snapWinch, 2).g[0] - (B.x + 88)) < 1e-5);
    // juggernaut boosts maxHp to 160
    a.send({ t: 'cards', cards: ['juggernaut'] });
    const cardEvA = await b.waitFor((m) => m.t === 'ev' && m.kind === 'cards' && m.id === 1, 1500, 'A juggernaut event');
    check('juggernaut boosts maxHp to 160', cardEvA.maxHp === 160 && cardEvA.hp === 160, `maxHp=${cardEvA.maxHp}`);
    // glass_cannon (+55% gun dmg) deals 19 dmg instead of 12
    const [gdx, gdy, gdz] = aim(B.x, 1.3, B.z, resp.x, 1.15, resp.z, 130);
    // verify computeStats directly for deterministic damage scaling
    const cd = await import('../shared/cards.js');
    const gcStats = cd.computeStats(['glass_cannon']);
    check('glass_cannon buff/debuff math exact', gcStats.maxHp === 60 && Math.round(12 * gcStats.gunDmgMult) === 19 && Number.isFinite(gdx + gdy + gdz));

    // ---- multi-weapon FPS arsenal: scattergun 7-pellet spread + charged railgun + ammo + drops + pings ----
    const dirs7 = bl.expandShotDirs([0, 0, 1], 'shotgun', 42);
    check('scattergun expands into 7 high-bounce pellets', dirs7.length === 7 && bl.WEAPONS.shotgun.bounces >= 8 && bl.WEAPONS.gun.bounces >= 10);
    b.send({ t: 'fire', type: 'shotgun', shotId: 10, px: B.x, py: 1.3, pz: B.z, dx: 0, dy: 0, dz: 1 });
    await a.waitFor((m) => m.t === 'shot' && m.type === 'shotgun' && m.id === 10006, 1500, 'shotgun 7th pellet');
    check('server broadcasts all 7 shotgun pellets', a.msgs.filter((m) => m.t === 'shot' && m.type === 'shotgun').length === 7);
    const ammoAfterShot = await b.waitFor((m) => m.t === 'ammo' && m.ammo.shotgun.mag === 5, 1500, 'shotgun ammo depleted');
    check('ammo depletes on server after firing', ammoAfterShot.ammo.shotgun.mag === 5 && ammoAfterShot.ammo.gun.mag === 29);

    // full-charge railgun (charge = 1.0 -> 315 m/s, 74 base dmg)
    b.send({ t: 'fire', type: 'rail', shotId: 11, charge: 1.0, px: B.x, py: 1.3, pz: B.z, dx: 0, dy: 0, dz: 1 });
    const railShot = await a.waitFor((m) => m.t === 'shot' && m.type === 'rail' && m.id === 11, 1500, 'charged railgun shot');
    check('charged railgun fires high-velocity low-drop slug', railShot.speed >= 300 && railShot.gravity < 1 && bl.railDamageForCharge(1.0) === 74);

    // kill earlier must have spawned a health or ammo drop
    check('kill dropped health or ammo crate', a.msgs.some((m) => m.t === 'ev' && m.kind === 'drop' && (m.drop.kind === 'health' || m.drop.kind === 'ammo')));

    // tactical map/world ping broadcast
    b.send({ t: 'ping', x: B.x + 4, y: 0, z: B.z, kind: 'enemy' });
    const pingEv = await a.waitFor((m) => m.t === 'ev' && m.kind === 'ping' && m.by === 2, 1500, 'world ping event');
    check('tactical world ping broadcast to all players', pingEv.pkind === 'enemy' && pingEv.byName === 'TESTB');

    // user network latency ping (ms)
    b.send({ t: 'netping', ts: 12345, rtt: 28 });
    const pong = await b.waitFor((m) => m.t === 'netpong' && m.ts === 12345, 1500, 'netpong');
    const snapPing = await waitSnap(a, (m) => { const p = snapOf(m, 2); return p && p.ping === 28; }, 1500, 'ping snapshot');
    check('user latency ping tracked & broadcast in snapshots', pong.ts === 12345 && snapOf(snapPing, 2).ping === 28);

    const wallHit = cl.findWall(testCity, faceX - 0.5, 2.0, wall.z, 1, 0, 1.0);
    check('findWall detects adjacent building for wall-run', !!wallHit && wallHit.nx === -1 && wallHit.roofY > 5);

    // ---- BO3/BO4 Zombies Specialist map pedestals: welcome pads, pickup & authoritative attack ----
    check('welcome includes 4 Zombies Specialist pads', Array.isArray(wa.specPads) && wa.specPads.length === 4 &&
      ['ragnarok', 'skull', 'chakram', 'hellfire'].every((id) => wa.specPads.some((p) => p.specId === id)));
    const pad = wa.specPads.find((p) => p.specId === 'ragnarok');
    let px = B.x, pz = B.z;
    for (let guard = 0; guard < 400 && Math.hypot(pad.x - px, pad.z - pz) > 0.4; guard++) {
      const dxp = pad.x - px, dzp = pad.z - pz, dl = Math.hypot(dxp, dzp);
      const st = Math.min(1.1, dl);
      px += (dxp / dl) * st; pz += (dzp / dl) * st;
      b.send({ t: 'input', x: px, y: 0, z: pz, yaw: 0 });
    }
    const specPick = await a.waitFor((m) => m.t === 'ev' && m.kind === 'specPickup' && m.by === 2, 2000, 'specialist pickup');
    check('walking onto pedestal equips Ragnarok DG-4', specPick.specId === 'ragnarok' && specPick.energy === 100);
    b.send({ t: 'specUse', px, py: 1.4, pz, dx: 0, dy: 0, dz: 1 });
    const slamFx = await a.waitFor((m) => m.t === 'ev' && m.kind === 'specFx' && m.fx === 'slam' && m.by === 2, 1500, 'ragnarok slam fx');
    const specAfter = await b.waitFor((m) => m.t === 'specState' && m.energy < 100, 1500, 'specialist energy consumed');
    check('Ragnarok Gravity Slam triggers AoE shockwave & drains energy', slamFx.radius >= 9 && specAfter.energy === 66, `energy=${specAfter.energy}`);

    // ---- Expanded 24-card deck (18 Personal + 6 Arena Mutators) + Global Arena Mutator card broadcast ----
    check('24-card deck has 18 personal + 6 arena mutators', cd.CARDS.length === 24 && cd.PERSONAL_CARDS.length === 18 && cd.ARENA_CARDS.length === 6);
    b.send({ t: 'arenaCard', card: 'arena_storm' });
    const arenaEv = await a.waitFor((m) => m.t === 'ev' && m.kind === 'arenaCard', 1500, 'arena card event');
    check('arena mutator card broadcasts to all players', arenaEv.card === 'arena_storm' && arenaEv.byName === 'TESTB');
    const comboStats = cd.computeStats(['double_tap'], 'arena_ricochet');
    check('personal + arena cards stack cleanly', comboStats.magMult === 1.6 && comboStats.extraBounces === 8);
    const jetStats = cd.computeStats(['recoil_jet', 'slingshot'], 'arena_kickback');
    const anchorStats = cd.computeStats(['heavy_anchor']);
    check('new impulse, stability & slingshot cards compute exact stats',
      Math.abs(jetStats.knockbackMult - 2.25 * 2.6) < 1e-4 &&
      jetStats.grappleSteerMult === 1.55 &&
      jetStats.extraAirJumps === 2 &&
      anchorStats.knockbackMult === 0.25 &&
      anchorStats.maxHp === 125);
    const pbSmg = bl.weaponPushback('smg');
    const pbGun = bl.weaponPushback('gun');
    const pbShot = bl.weaponPushback('shotgun');
    const pbRailLow = bl.weaponPushback('rail', 0.2);
    const pbRailFull = bl.weaponPushback('rail', 1.0);
    const pbRocket = bl.weaponPushback('rocket');
    const pbRocketJet = bl.weaponPushback('rocket', null, jetStats);
    check('weapon firing pushback scales by weapon class, charge & cards',
      pbSmg > 0 && pbSmg < pbGun && pbGun < pbShot && pbShot < pbRailFull && pbRailFull < pbRocket &&
      pbRailLow < pbRailFull && pbRocketJet > pbRocket * 5,
      `smg=${pbSmg} gun=${pbGun} shot=${pbShot} rail=${pbRailLow.toFixed(1)}->${pbRailFull} rocket=${pbRocket}`);

    // ---- Moving Control Zone (King of the Hill): welcome hill, capture & score tick ----
    check('welcome includes KOTH control zone', !!wa.hill && typeof wa.hill.name === 'string' && wa.hill.r >= 4 && wa.hill.timeLeft > 0);
    check('city has multiple varied KOTH zones (including skybridge/rooftop)', testCity.hills.length >= 5 && testCity.hills.some((h) => h.y > 5));
    const h0 = wa.hill;
    let hx = px, hz = pz;
    for (let guard = 0; guard < 400 && Math.hypot(h0.x - hx, h0.z - hz) > 0.5; guard++) {
      const dxh = h0.x - hx, dzh = h0.z - hz, dl = Math.hypot(dxh, dzh);
      const st = Math.min(1.1, dl);
      hx += (dxh / dl) * st; hz += (dzh / dl) * st;
      b.send({ t: 'input', x: hx, y: h0.y, z: hz, yaw: 0 });
    }
    const hillCapEv = await a.waitFor((m) => m.t === 'ev' && m.kind === 'hillCap' && m.by === 2, 3000, 'hill capture event');
    check('holding control zone captures it and broadcasts hillCap', hillCapEv.byName === 'TESTB' && hillCapEv.hillName === h0.name);
    const snapHill = await waitSnap(b, (m) => {
      const p = snapOf(m, 2);
      return m.hill && m.hill.ownerId === 2 && p && p.score >= 115;
    }, 2500, 'hill score tick snapshot');
    check('holding KOTH zone awards +15 PTS/s score ticks', snapHill.hill.ownerId === 2 && snapOf(snapHill, 2).score >= 115, `score=${snapOf(snapHill, 2).score}`);

    // ---- Handcrafted Map Overhaul: Central Plaza, 45° Deflectors, Ramps, Decks & 4 Districts ----
    check('map has 45° deflectors, overlook decks, ramps & districts',
      testCity.deflectors.length >= 8 && testCity.decks.length >= 4 && testCity.ramps.length >= 4 &&
      cl.districtAt(0, 0).code === 'MID' && cl.districtAt(-25, -25).code === 'NW' && cl.districtAt(25, 25).code === 'SE');
    // Fire straight (+X) into the first 45° Central Plaza deflector at (-4.2, -4.2, rotY=+PI/4): must bank ~90° toward -Z!
    const df0 = testCity.deflectors[0];
    const dp = bl.makeProjectile('gun', 1, 99, [df0.x - 2.0, 1.2, df0.z], [1, 0, 0]);
    let defEv = null;
    for (let i = 0; i < 120 && !defEv; i++) {
      const ev = bl.advanceProjectile(testCity, dp, 1 / 120);
      if (ev && ev.surface === 'deflector') defEv = ev;
    }
    check('45° steel deflector banks bullets ~90° around corners', !!defEv && Math.abs(dp.vx) < 20 && Math.abs(dp.vz) > 95,
      defEv ? `vx=${dp.vx.toFixed(1)} vz=${dp.vz.toFixed(1)}` : 'no deflector hit');
    // Verify walkable ramp smoothly interpolates height up to 3.1m Overlook Deck
    const rp0 = testCity.ramps[0];
    const rhMid = cl.floorHeightAt(testCity, rp0.x, rp0.z, 1.6);
    check('walkable ramps smoothly elevate players to overlook decks', rhMid > 1.3 && rhMid < 1.8, `midH=${rhMid.toFixed(2)}`);

    // ---- Subtle Aim Assist & Subtle Ricochet Magnetism ----
    // 1. Direct aim assist: 2.5° off-center shot toward a visible enemy 14m down Central Plaza nudges gently (< 1.8°), not aggressively
    const offRad = 2.5 * (Math.PI / 180);
    const rawDir = [Math.sin(offRad), 0, Math.cos(offRad)];
    const enemyFwd = [{ id: 2, alive: true, x: 0, y: 0, z: 14 }];
    const assisted = bl.applyAimAssist(testCity, [0, 1.05, 0], rawDir, 'gun', enemyFwd, 1);
    const deltaDeg = Math.acos(Math.max(-1, Math.min(1, rawDir[0] * assisted[0] + rawDir[1] * assisted[1] + rawDir[2] * assisted[2]))) * (180 / Math.PI);
    check('subtle aim assist nudges near-miss shot toward visible enemy', deltaDeg > 0.6 && deltaDeg < 1.8 && assisted[0] < rawDir[0],
      `turn=${deltaDeg.toFixed(2)}deg`);

    // 2. Aim assist ignores wide misses (8° off), rockets, and enemies occluded behind a solid building
    const wideRad = 8 * (Math.PI / 180);
    const wideDir = [Math.sin(wideRad), 0, Math.cos(wideRad)];
    const wideOut = bl.applyAimAssist(testCity, [0, 1.05, 0], wideDir, 'gun', enemyFwd, 1);
    const rocketOut = bl.applyAimAssist(testCity, [0, 1.05, 0], rawDir, 'rocket', enemyFwd, 1);
    const blkB = wall; // solid building wall from earlier test
    const behindWallDir = [1, 0, 0];
    const behindWallTarget = [{ id: 2, alive: true, x: blkB.x + blkB.w / 2 + 2.5, y: 0, z: blkB.z + 0.5 }];
    const wallOrigin = [blkB.x - blkB.w / 2 - 2.0, 1.05, blkB.z];
    const wallOut = bl.applyAimAssist(testCity, wallOrigin, behindWallDir, 'gun', behindWallTarget, 1);
    check('aim assist ignores wide angles, rockets, and enemies behind walls',
      Math.abs(wideOut[0] - wideDir[0]) < 1e-6 &&
      Math.abs(rocketOut[0] - rawDir[0]) < 1e-6 &&
      Math.abs(wallOut[2] - behindWallDir[2]) < 1e-6);

    // 3. Subtle ricochet target-catching: bounce off building wall with a visible enemy ~8° off specular in the open street!
    const bounceDist = 4.4;
    const off8 = 8 * (Math.PI / 180);
    // Pure reflection of (+1, 0, 0) off west wall (nx=-1) is (-1, 0, 0); enemy stands 4.4m across the 5.4m street at 8° off
    const ricTarget = { id: 2, alive: true, x: faceX - Math.cos(off8) * bounceDist, y: 0, z: wall.z + Math.sin(off8) * bounceDist };
    const rpPure = bl.makeProjectile('gun', 1, 501, [faceX - 1.5, 1.05, wall.z], [1, 0, 0]);
    const rpMag = bl.makeProjectile('gun', 1, 502, [faceX - 1.5, 1.05, wall.z], [1, 0, 0]);
    let evPure = null, evMag = null;
    for (let i = 0; i < 80; i++) {
      if (!evPure) { const e = bl.advanceProjectile(testCity, rpPure, 1 / 120); if (e && e.kind === 'bounce') evPure = e; }
      if (!evMag) { const e = bl.advanceProjectile(testCity, rpMag, 1 / 120, [ricTarget]); if (e && e.kind === 'bounce') evMag = e; }
      if (evPure && evMag) break;
    }
    const spdPure = Math.hypot(rpPure.vx, rpPure.vy, rpPure.vz);
    const spdMag = Math.hypot(rpMag.vx, rpMag.vy, rpMag.vz);
    const ricTurnDeg = Math.acos(Math.max(-1, Math.min(1,
      (rpPure.vx * rpMag.vx + rpPure.vy * rpMag.vy + rpPure.vz * rpMag.vz) / (spdPure * spdMag)
    ))) * (180 / Math.PI);
    // Also verify the steered bounce actually goes on to hit the enemy while the pure unsteered bounce misses!
    let hitMag = false, hitPure = false;
    for (let i = 0; i < 60; i++) {
      bl.advanceProjectile(testCity, rpPure, 1 / 120);
      bl.advanceProjectile(testCity, rpMag, 1 / 120);
      if (bl.projHitsPlayer(rpPure, ricTarget.x, ricTarget.y, ricTarget.z)) hitPure = true;
      if (bl.projHitsPlayer(rpMag, ricTarget.x, ricTarget.y, ricTarget.z)) { hitMag = true; break; }
    }
    check('ricochet subtly bends toward nearest visible enemy in cone & catches them',
      !!evMag && evMag.steered === true && rpMag.vz > 0 && ricTurnDeg > 3.0 && ricTurnDeg < 11.0 &&
      Math.abs(spdMag - spdPure) < 0.05 && hitMag && !hitPure,
      `steered=${evMag?.steered} turn=${ricTurnDeg.toFixed(2)}deg hitMag=${hitMag} hitPure=${hitPure}`);

    // 4. Ricochet never bends aggressively for wide angles (35°) or toward the bullet owner
    const off35 = 35 * (Math.PI / 180);
    const wideRicTargets = [
      { id: 1, alive: true, x: faceX - 8, y: 0, z: wall.z + 0.5 }, // owner — must ignore!
      { id: 2, alive: true, x: faceX - Math.cos(off35) * 10, y: 0, z: wall.z + Math.sin(off35) * 10 }, // 35° off — too wide!
    ];
    const rpWide = bl.makeProjectile('gun', 1, 503, [faceX - 1.5, 1.05, wall.z], [1, 0, 0]);
    let evWide = null;
    for (let i = 0; i < 80 && !evWide; i++) {
      const e = bl.advanceProjectile(testCity, rpWide, 1 / 120, wideRicTargets);
      if (e && e.kind === 'bounce') evWide = e;
    }
    check('ricochet ignores shooter and wide-angle enemies (non-aggressive)',
      !!evWide && evWide.steered === false && Math.abs(rpWide.vz) < 1e-4);

    // ---- Deployable 45° Energy Mirror + Kinetic Melee / Rocket Parry + Style Medals ----
    // Move A and B cleanly into open Central Plaza facing each other
    const walkTo = async (client, fromX, fromZ, toX, toZ) => {
      let cx = fromX, cz = fromZ;
      for (let g = 0; g < 300 && Math.hypot(toX - cx, toZ - cz) > 0.4; g++) {
        const ddx = toX - cx, ddz = toZ - cz, dl = Math.hypot(ddx, ddz);
        const st = Math.min(1.1, dl);
        cx += (ddx / dl) * st; cz += (ddz / dl) * st;
        client.send({ t: 'input', x: cx, y: 0, z: cz, yaw: 0 });
      }
      return { x: cx, z: cz };
    };
    const snapNow = await waitSnap(a, (m) => m.players.length === 2, 1500, 'pre-mirror snap');
    const pA0 = snapOf(snapNow, 1), pB0 = snapOf(snapNow, 2);
    const pA1 = await walkTo(a, pA0.x, pA0.z, -3.2, 0);
    const pB1 = await walkTo(b, pB0.x, pB0.z, 2.5, 0);
    await sleep(80);

    // 1. Deploy 45° Energy Mirror off to the side at (0, 0, -4.5) & verify broadcast + 90° bullet reflection
    a.send({ t: 'mirror', x: 0, y: 0, z: -4.5, rotY: Math.PI / 4 });
    const mirEv = await b.waitFor((m) => m.t === 'ev' && m.kind === 'mirrorAdd', 1500, 'mirrorAdd event');
    check('deployable 45° Energy Mirror broadcasts to all players', !!mirEv.mirror && mirEv.mirror.owner === 1 && mirEv.mirror.w > 3);
    const mp = bl.makeProjectile('gun', 1, 701, [-2.0, 1.2, -4.5], [1, 0, 0]);
    let mirHit = null;
    for (let i = 0; i < 80 && !mirHit; i++) {
      const e = bl.advanceProjectile(testCity, mp, 1 / 120, null, [mirEv.mirror]);
      if (e && e.surface === 'mirror') mirHit = e;
    }
    check('deployed 45° Energy Mirror banks bullets ~90° with full energy',
      !!mirHit && Math.abs(mp.vx) < 20 && Math.abs(mp.vz) > 100,
      mirHit ? `vx=${mp.vx.toFixed(1)} vz=${mp.vz.toFixed(1)}` : 'no mirror hit');

    // 2. Rocket Parry: A fires rocket straight (+X) toward B; B triggers Kinetic Melee/Parry (-X) to deflect it back!
    a.send({ t: 'fire', type: 'rocket', shotId: 40, px: pA1.x + 0.5, py: 1.3, pz: pA1.z, dx: 1, dy: 0, dz: 0, air: true });
    await b.waitFor((m) => m.t === 'shot' && m.type === 'rocket' && m.id === 40, 1500, 'incoming rocket shot');
    await sleep(65); // let rocket travel ~2.7m into B's parry cone
    b.send({ t: 'melee', px: pB1.x, py: 1.3, pz: pB1.z, dx: -1, dy: 0, dz: 0 });
    const parryEv = await a.waitFor((m) => m.t === 'ev' && m.kind === 'parry' && m.by === 2, 1500, 'rocket parry event');
    check('Kinetic Melee parries incoming rocket back at shooter with boosted speed',
      parryEv.projId === 40 && parryEv.projType === 'rocket' && parryEv.vx < -45,
      `vx=${parryEv.vx}`);

    // Note: parried rocket flies right back and explodes on A! Wait for A's respawn or test fresh melee hit + style kill!
    const pB2 = await walkTo(b, pB1.x, pB1.z, pA1.x + 1.8, pA1.z);
    await sleep(800); // melee cooldown
    b.send({ t: 'melee', px: pB2.x, py: 1.3, pz: pB2.z, dx: -1, dy: 0, dz: 0, air: true });
    const meleeHit = await a.waitFor((m) => m.t === 'ev' && m.kind === 'hit' && m.weapon === 'melee' && m.target === 1, 1500, 'melee hit');
    check('Kinetic Melee deals close-range slash damage', meleeHit.dmg >= 40, `dmg=${meleeHit.dmg}`);

    // 4. Style Kill Medals: if A already died to parried rocket + melee, check that kill event; otherwise finish A with airborne recoil-jump rocket!
    let styleKill = b.msgs.find((m) => m.t === 'ev' && m.kind === 'kill' && m.victim === 1 && Array.isArray(m.medals) && m.medals.length > 0 && m.killer === 2 && m.weapon !== 'rocket');
    if (!styleKill) {
      b.send({ t: 'fire', type: 'rocket', shotId: 41, px: pB2.x - 0.5, py: 1.3, pz: pB2.z, dx: -1, dy: 0, dz: 0, air: true, rec: true });
      styleKill = await b.waitFor((m) => m.t === 'ev' && m.kind === 'kill' && m.victim === 1 && Array.isArray(m.medals) && m.medals.length > 0, 2000, 'style kill event');
    }
    check('style kill event broadcasts live medals & bonus style points',
      Array.isArray(styleKill.medals) && styleKill.medals.length > 0 && styleKill.stylePts >= 25,
      `medals=${JSON.stringify(styleKill.medals)} pts=${styleKill.stylePts}`);

    // ---- disconnect ----
    b.close();
    const leave = await a.waitFor((m) => m.t === 'ev' && m.kind === 'leave' && m.id === 2, 2000, 'leave event');
    check('leave broadcast', leave.name === 'TESTB');
    const snapLeft = await waitSnap(a, (m) => m.players.length === 1, 1500, 'snapshot after leave');
    check('only A remains', snapLeft.players.length === 1 && snapLeft.players[0].id === 1);
  } catch (err) {
    failed++;
    console.log('  FAIL uncaught —', err.message);
  } finally {
    try { a && a.close(); } catch {}
    try { b && b.close(); } catch {}
    server.kill();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
  await sleep(150);
  process.exit(failed ? 1 : 0);
}

main();
