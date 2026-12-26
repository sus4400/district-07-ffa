// Shared FragPunk-style trade-off card deck (24 cards total):
//   - 18 Personal Trade-Off Cards (equip up to 2; every BUFF has a direct DEBUFF)
//   - 6 Global ARENA MUTATOR Cards (transforms the entire arena's physics/weather/rules for ALL players!)

export const MAX_CARDS = 2;

export const CARDS = [
  // ==================== PERSONAL TRADE-OFF CARDS (14) ====================
  {
    id: 'glass_cannon',
    name: 'GLASS CANNON',
    tag: 'LETHAL',
    accent: '#e04f5f',
    buff: '+55% Weapon Damage',
    debuff: '-40% Max Health (60 HP)',
    apply(s) {
      s.gunDmgMult *= 1.55;
      s.rocketDmgMult *= 1.55;
      s.rocketSplashDmgMult *= 1.45;
      s.maxHpMult *= 0.6;
    },
  },
  {
    id: 'juggernaut',
    name: 'JUGGERNAUT',
    tag: 'ARMOR',
    accent: '#2f7df6',
    buff: '+60% Max Health (160 HP)',
    debuff: '-25% Move & Sprint Speed',
    apply(s) {
      s.maxHpMult *= 1.6;
      s.moveMult *= 0.75;
    },
  },
  {
    id: 'featherweight',
    name: 'FEATHERWEIGHT',
    tag: 'MOBILITY',
    accent: '#289e6b',
    buff: '+35% Speed & +28% Jump',
    debuff: '-25% Max Health & -20% Damage',
    apply(s) {
      s.moveMult *= 1.35;
      s.jumpMult *= 1.28;
      s.maxHpMult *= 0.75;
      s.gunDmgMult *= 0.8;
      s.rocketDmgMult *= 0.8;
    },
  },
  {
    id: 'low_grav',
    name: 'MOON BOOTS',
    tag: 'AERIAL',
    accent: '#5b7cfa',
    buff: '-42% Gravity & +30% Air Control',
    debuff: '+35% Slower Weapon Cooldowns',
    apply(s) {
      s.gravMult *= 0.58;
      s.airCtrlMult *= 1.3;
      s.gunCdMult *= 1.35;
      s.rocketCdMult *= 1.35;
    },
  },
  {
    id: 'overclock',
    name: 'OVERCLOCKED',
    tag: 'FIREPOWER',
    accent: '#de8a2c',
    buff: '+65% Gun Fire Rate',
    debuff: '-30% Bullet Damage & +85% Recoil',
    apply(s) {
      s.gunCdMult *= 0.6;
      s.gunDmgMult *= 0.7;
      s.recoilMult *= 1.85;
    },
  },
  {
    id: 'ricochet',
    name: 'BANK SHOT',
    tag: 'TRICKSHOT',
    accent: '#d49a2a',
    buff: '+6 Bullet Bounces & +50% Bounce Damage',
    debuff: '-25% Direct (Unbounced) Gun Damage',
    apply(s) {
      s.extraBounces += 6;
      s.gunBounceDmgMult *= 1.5;
      s.gunDmgMult *= 0.75;
    },
  },
  {
    id: 'big_boom',
    name: 'HEAVY ORDNANCE',
    tag: 'EXPLOSIVE',
    accent: '#d96b43',
    buff: '+55% Rocket Radius & +35% Splash Damage',
    debuff: '+60% Rocket Cooldown & -25% Rocket Speed',
    apply(s) {
      s.rocketSplashRadMult *= 1.55;
      s.rocketSplashDmgMult *= 1.35;
      s.rocketCdMult *= 1.6;
      s.rocketSpeedMult *= 0.75;
    },
  },
  {
    id: 'winch',
    name: 'RIGID OVERDRIVE',
    tag: 'GRAPPLE',
    accent: '#3b8ea5',
    buff: '+45% Grapple Range & +45% Reel Speed',
    debuff: '-20% Max Health & -20% Walk Speed',
    apply(s) {
      s.grappleRangeMult *= 1.45;
      s.grappleSpeedMult *= 1.45;
      s.maxHpMult *= 0.8;
      s.moveMult *= 0.8;
    },
  },
  {
    id: 'high_vel',
    name: 'RAIL ROUNDS',
    tag: 'PRECISION',
    accent: '#7c65b8',
    buff: '+55% Shot Velocity & -70% Bullet Drop',
    debuff: 'No Ricochets & +25% Gun Cooldown',
    apply(s) {
      s.projSpeedMult *= 1.55;
      s.projGravMult *= 0.3;
      s.noBounces = true;
      s.gunCdMult *= 1.25;
    },
  },
  {
    id: 'vampire',
    name: 'SIPHON',
    tag: 'SUSTAIN',
    accent: '#b84b6a',
    buff: 'Heal +6 HP on Hit & +25 HP on Kill',
    debuff: '-20% Max Health & -15% Move Speed',
    apply(s) {
      s.healOnHit += 6;
      s.healOnKill += 25;
      s.maxHpMult *= 0.8;
      s.moveMult *= 0.85;
    },
  },
  {
    id: 'double_tap',
    name: 'EXTENDED MAGS',
    tag: 'LOGISTICS',
    accent: '#4a9e8c',
    buff: '+60% Mag Size & -35% Reload Time',
    debuff: '-20% Bullet Damage',
    apply(s) {
      s.magMult *= 1.6;
      s.reloadMult *= 0.65;
      s.gunDmgMult *= 0.8;
    },
  },
  {
    id: 'blitz_slide',
    name: 'PARKOUR BLITZ',
    tag: 'FLUID',
    accent: '#38a89d',
    buff: '+45% Slide Boost & +25% Wall-Run Speed',
    debuff: '-25% Max Health (75 HP)',
    apply(s) {
      s.slideMult *= 1.45;
      s.wallRunMult *= 1.25;
      s.maxHpMult *= 0.75;
    },
  },
  {
    id: 'triple_jump',
    name: 'SKY HOPPER',
    tag: 'VERTICAL',
    accent: '#4b8bf5',
    buff: '+2 Extra Midair Jumps (3 Air Jumps)',
    debuff: '-18% Ground Walk Speed & +25% Recoil',
    apply(s) {
      s.extraAirJumps += 2;
      s.moveMult *= 0.82;
      s.recoilMult *= 1.25;
    },
  },
  {
    id: 'spec_surge',
    name: 'ZOMBIES SURGE',
    tag: 'SPECIALIST',
    accent: '#c97b2e',
    buff: '-40% Specialist Energy Cost (More Uses)',
    debuff: '-20% Max Health & +25% Gun Cooldown',
    apply(s) {
      s.specCostMult *= 0.6;
      s.maxHpMult *= 0.8;
      s.gunCdMult *= 1.25;
    },
  },
  {
    id: 'recoil_jet',
    name: 'BACKBLAST JETS',
    tag: 'IMPULSE',
    accent: '#ff6b35',
    buff: '+125% Weapon Pushback Force & +1 Air Jump',
    debuff: '-22% Ground Move Speed & +35% Recoil',
    apply(s) {
      s.knockbackMult *= 2.25;
      s.extraAirJumps += 1;
      s.moveMult *= 0.78;
      s.recoilMult *= 1.35;
    },
  },
  {
    id: 'heavy_anchor',
    name: 'IRON STANCE',
    tag: 'STABILITY',
    accent: '#5a7088',
    buff: '-75% Gun Pushback, -60% Recoil & +25% HP',
    debuff: '-22% Jump Height & -25% Slide Speed',
    apply(s) {
      s.knockbackMult *= 0.25;
      s.recoilMult *= 0.4;
      s.maxHpMult *= 1.25;
      s.jumpMult *= 0.78;
      s.slideMult *= 0.75;
    },
  },
  {
    id: 'berserker',
    name: 'BLOODLUST',
    tag: 'AGGRO',
    accent: '#d92b4b',
    buff: '+40% Fire Rate, +20% Speed & +18 HP on Kill',
    debuff: 'Take +35% More Damage & -30% Mag Size',
    apply(s) {
      s.gunCdMult *= 0.6;
      s.moveMult *= 1.2;
      s.healOnKill += 18;
      s.damageTakenMult *= 1.35;
      s.magMult *= 0.7;
    },
  },
  {
    id: 'slingshot',
    name: 'APEX SLING',
    tag: 'GRAPPLE',
    accent: '#2ec99b',
    buff: '+55% Grapple Swing, +35% Launch & +1 Air Jump',
    debuff: '-25% Weapon Damage & -15% Max Health',
    apply(s) {
      s.grappleSpeedMult *= 1.35;
      s.grappleSteerMult *= 1.55;
      s.extraAirJumps += 1;
      s.gunDmgMult *= 0.75;
      s.rocketDmgMult *= 0.75;
      s.maxHpMult *= 0.85;
    },
  },

  // ==================== GLOBAL ARENA-CHANGING CARDS (6) ====================
  {
    id: 'arena_lowgrav',
    name: 'ZERO-G DISTRICT',
    tag: 'ARENA MUTATOR',
    arena: true,
    accent: '#4f8ef7',
    buff: 'Arena-Wide 48% Gravity & +30% Jump Height',
    debuff: 'Everyone Gets -22% Projectile Speed',
    apply(s) {
      s.gravMult *= 0.48;
      s.jumpMult *= 1.3;
      s.projSpeedMult *= 0.78;
    },
  },
  {
    id: 'arena_storm',
    name: 'STORM BLACKOUT',
    tag: 'ARENA MUTATOR',
    arena: true,
    accent: '#6879b8',
    buff: 'Thunderstorm Darkness & +25% All Damage',
    debuff: 'Heavy Storm Fog & Rain Visibility Drop',
    apply(s) {
      s.gunDmgMult *= 1.25;
      s.rocketDmgMult *= 1.25;
    },
  },
  {
    id: 'arena_ricochet',
    name: 'PINBALL ALLEY',
    tag: 'ARENA MUTATOR',
    arena: true,
    accent: '#e6a62e',
    buff: 'Arena-Wide +8 Bullet Bounces & +45% Bank Dmg',
    debuff: 'Everyone Gets -25% Direct (Unbounced) Damage',
    apply(s) {
      s.extraBounces += 8;
      s.gunBounceDmgMult *= 1.45;
      s.gunDmgMult *= 0.75;
    },
  },
  {
    id: 'arena_turbo',
    name: 'HYPER OVERDRIVE',
    tag: 'ARENA MUTATOR',
    arena: true,
    accent: '#e05348',
    buff: 'Arena-Wide +32% Speed, Wall-Run & Fire Rate',
    debuff: 'Everyone Takes +35% More Damage',
    apply(s) {
      s.moveMult *= 1.32;
      s.wallRunMult *= 1.28;
      s.gunCdMult *= 0.74;
      s.damageTakenMult *= 1.35;
    },
  },
  {
    id: 'arena_kickback',
    name: 'NEWTON CHAOS',
    tag: 'ARENA MUTATOR',
    arena: true,
    accent: '#ff7a29',
    buff: 'Arena-Wide +160% Gun & Rocket Recoil Pushback',
    debuff: 'Everyone Gets -20% Gravity & +40% Recoil',
    apply(s) {
      s.knockbackMult *= 2.6;
      s.gravMult *= 0.8;
      s.recoilMult *= 1.4;
    },
  },
  {
    id: 'arena_titan',
    name: 'HEAVY METAL',
    tag: 'ARENA MUTATOR',
    arena: true,
    accent: '#4b83d9',
    buff: 'Arena-Wide +50% HP, +40% Splash & +45% Grapple',
    debuff: 'Everyone Gets -18% Speed & +25% Gravity',
    apply(s) {
      s.maxHpMult *= 1.5;
      s.rocketSplashRadMult *= 1.4;
      s.grappleRangeMult *= 1.45;
      s.moveMult *= 0.82;
      s.gravMult *= 1.25;
    },
  },
];

export const PERSONAL_CARDS = CARDS.filter((c) => !c.arena);
export const ARENA_CARDS = CARDS.filter((c) => !!c.arena);
export const CARD_MAP = new Map(CARDS.map((c) => [c.id, c]));

export function sanitizeCardIds(ids) {
  if (!Array.isArray(ids)) return [];
  const out = [];
  for (const id of ids) {
    const c = typeof id === 'string' ? CARD_MAP.get(id) : null;
    if (!c || c.arena || out.includes(id)) continue;
    out.push(id);
    if (out.length >= MAX_CARDS) break;
  }
  return out;
}

export function sanitizeArenaCard(id) {
  if (!id || typeof id !== 'string') return null;
  const c = CARD_MAP.get(id);
  return c && c.arena ? c.id : null;
}

export function computeStats(cardIds = [], arenaCardId = null) {
  const s = {
    maxHpMult: 1,
    maxHp: 100,
    moveMult: 1,
    jumpMult: 1,
    gravMult: 1,
    airCtrlMult: 1,
    slideMult: 1,
    wallRunMult: 1,
    extraAirJumps: 0,
    gunDmgMult: 1,
    gunBounceDmgMult: 1,
    rocketDmgMult: 1,
    rocketSplashDmgMult: 1,
    rocketSplashRadMult: 1,
    damageTakenMult: 1,
    gunCdMult: 1,
    rocketCdMult: 1,
    magMult: 1,
    reloadMult: 1,
    projSpeedMult: 1,
    rocketSpeedMult: 1,
    projGravMult: 1,
    extraBounces: 0,
    noBounces: false,
    recoilMult: 1,
    knockbackMult: 1,
    grappleRangeMult: 1,
    grappleSpeedMult: 1,
    grappleSteerMult: 1,
    specCostMult: 1,
    healOnHit: 0,
    healOnKill: 0,
  };
  for (const id of sanitizeCardIds(cardIds)) {
    CARD_MAP.get(id).apply(s);
  }
  const ac = sanitizeArenaCard(arenaCardId);
  if (ac) CARD_MAP.get(ac).apply(s);

  s.maxHp = Math.max(40, Math.min(240, Math.round(100 * s.maxHpMult)));
  s.moveMult = Math.max(0.55, Math.min(1.8, s.moveMult));
  s.jumpMult = Math.max(0.75, Math.min(1.75, s.jumpMult));
  s.gravMult = Math.max(0.32, Math.min(1.5, s.gravMult));
  s.gunCdMult = Math.max(0.4, Math.min(2.2, s.gunCdMult));
  s.rocketCdMult = Math.max(0.5, Math.min(2.4, s.rocketCdMult));
  s.reloadMult = Math.max(0.45, Math.min(1.8, s.reloadMult));
  s.specCostMult = Math.max(0.45, Math.min(1.4, s.specCostMult));
  return s;
}

// Deal 3 personal cards + 1 Arena Mutator choice (or `count` personal cards)
export function dealCards(count = 3, excludeIds = [], rng = Math.random) {
  const pool = PERSONAL_CARDS.filter((c) => !excludeIds.includes(c.id));
  const arr = pool.length >= count ? [...pool] : [...PERSONAL_CARDS];
  for (let i = arr.length - 1; i > 0; i--) {
    const k = Math.floor(rng() * (i + 1));
    [arr[i], arr[k]] = [arr[k], arr[i]];
  }
  return arr.slice(0, count);
}

export function dealArenaCard(currentArenaId = null, rng = Math.random) {
  const pool = ARENA_CARDS.filter((c) => c.id !== currentArenaId);
  const src = pool.length ? pool : ARENA_CARDS;
  return src[Math.floor(rng() * src.length)];
}
