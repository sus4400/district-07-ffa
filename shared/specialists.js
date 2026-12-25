// Call of Duty Black Ops 3 & 4 Zombies Specialist Weapons placed at randomized map pedestals.
// Shared between server.js (authoritative spawns, pickups, dynamic relocation, energy, damage)
// and client (3D models, HUD, radar).

export const SPEC_RESPAWN_SEC = 20;
export const SPEC_PICKUP_R = 2.2;

export const SPECIALISTS = [
  {
    id: 'ragnarok',
    name: 'RAGNAROK DG-4',
    short: 'DG-4',
    game: 'BO3 / BO4',
    desc: 'Gravity Slam AoE Shockwave',
    accent: '#3b9eff',
    hex: 0x3b9eff,
    cost: 34,
    cooldown: 0.78,
    serverCooldown: 0.62,
    radius: 9.5,
    damage: 88,
  },
  {
    id: 'skull',
    name: 'SKULL OF NAN SAPWE',
    short: 'SKULL',
    game: 'BO3',
    desc: 'Continuous Vaporize Beam',
    accent: '#42d18c',
    hex: 0x42d18c,
    cost: 7,
    cooldown: 0.16,
    serverCooldown: 0.12,
    range: 28,
    damage: 18,
  },
  {
    id: 'chakram',
    name: 'CHAKRAMS OF VENGEANCE',
    short: 'CHAKRAM',
    game: 'BO4',
    desc: '16x Ricochet Razor Discs',
    accent: '#f0b23a',
    hex: 0xf0b23a,
    cost: 16,
    cooldown: 0.38,
    serverCooldown: 0.28,
    damage: 56,
  },
  {
    id: 'hellfire',
    name: 'HELLFIRE',
    short: 'HELLFIRE',
    game: 'BO4',
    desc: 'Corridor Flamethrower Stream',
    accent: '#e85d35',
    hex: 0xe85d35,
    cost: 5,
    cooldown: 0.11,
    serverCooldown: 0.08,
    damage: 16,
  },
];

export const SPEC_MAP = new Map(SPECIALISTS.map((s) => [s.id, s]));

// Pick a randomized open street intersection spaced nicely away from other active pads.
export function pickRandomPadSpot(city, otherPads = [], rng = Math.random) {
  const spawns = city.spawns || [];
  if (!spawns.length) return { x: 0, z: 0 };
  const shuffled = [...spawns];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const k = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[k]] = [shuffled[k], shuffled[i]];
  }
  let best = shuffled[0];
  let bestMinD = -1;
  for (const s of shuffled) {
    let minD = Infinity;
    for (const o of otherPads) {
      minD = Math.min(minD, Math.hypot(s.x - o.x, s.z - o.z));
    }
    if (minD >= 18) return { x: s.x, z: s.z };
    if (minD > bestMinD) { bestMinD = minD; best = s; }
  }
  return { x: best.x, z: best.z };
}

// Randomize all 4 Specialist pedestal spawns across distinct well-spaced street locations!
export function generateSpecialistPads(city, rng = Math.random) {
  const pads = [];
  for (let i = 0; i < SPECIALISTS.length; i++) {
    const sp = SPECIALISTS[i];
    const spot = pickRandomPadSpot(city, pads, rng);
    pads.push({
      id: i + 1,
      specId: sp.id,
      x: spot.x,
      y: 0,
      z: spot.z,
      available: true,
      respawnAt: 0,
    });
  }
  return pads;
}
