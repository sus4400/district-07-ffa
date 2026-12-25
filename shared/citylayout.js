// Shared deterministic city layout — used by BOTH the server (projectile/player
// collision, spawn points) and the client (rendering, movement collision), so
// everyone sees and simulates the exact same city.

export const CITY_SEED = 20261225;

export const GRID = 6;          // 6x6 tight city blocks
export const BLOCK = 12;        // tight block size (m)
export const STREET = 5.4;      // narrow alleys/streets (m) for wall-run chaining & rapid ricochets
export const PITCH = BLOCK + STREET;
export const EXTENT = GRID * PITCH; // compact 104.4 m arena

// Small deterministic PRNG (mulberry32)
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIGN_TEXTS = [
  'COFFEE', 'BAKERY', 'TRANSIT', 'BOOKS', 'RAMEN', 'STUDIO', 'MARKET', 'HOTEL',
  '24H', 'CLINIC', 'ARCADE', 'ROOFTOP', 'BLOCK 7', 'EXPRESS', 'METRO',
];
const SIGN_COLORS = ['#d96b43', '#3b7ea1', '#c7923e', '#4f8a6e', '#b5525c', '#5c6b7a'];

// District callout lookup: 4 distinct architectural quadrants + Central Plaza hub!
export const DISTRICTS = {
  plaza:   { code: 'MID', name: 'CENTRAL PLAZA',   color: '#e9f542' },
  metro:   { code: 'NW',  name: 'METRO DISTRICT',  color: '#4f9cf9' },
  market:  { code: 'NE',  name: 'MARKET ARCADE',   color: '#e87a4a' },
  foundry: { code: 'SW',  name: 'FOUNDRY YARD',    color: '#d9b43b' },
  heights: { code: 'SE',  name: 'SKYLINE HEIGHTS', color: '#38c996' },
};

export function districtAt(x, z) {
  if (Math.hypot(x, z) <= 13.5) return DISTRICTS.plaza;
  if (x < 0 && z < 0) return DISTRICTS.metro;
  if (x >= 0 && z < 0) return DISTRICTS.market;
  if (x < 0 && z >= 0) return DISTRICTS.foundry;
  return DISTRICTS.heights;
}

export function generateCity(seed = CITY_SEED) {
  const rng = makeRng(seed);
  const buildings = [];
  const signs = [];
  const half = EXTENT / 2;

  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const cx = -half + (i + 0.5) * PITCH;
      const cz = -half + (j + 0.5) * PITCH;
      const roll = rng();

      // Carve out the 4 inner corners around (0, 0) to form the signature multi-level Central Plaza!
      const isCore = (i === 2 || i === 3) && (j === 2 || j === 3);
      if (isCore) {
        // Place a sleek setback tower toward the outer corner of each core block,
        // leaving a dramatic open central plaza with elevated overlook decks, ramps & 45° deflectors!
        const sx = i === 2 ? -1 : 1;
        const sz = j === 2 ? -1 : 1;
        const w = 5.4, d = 5.4;
        const h = 15 + Math.floor(rng() * 12);
        const bx = cx + sx * 2.45;
        const bz = cz + sz * 2.45;
        const distTint = i === 2 ? (j === 2 ? 0.72 : 0.08) : (j === 2 ? 0.40 : 0.88);
        buildings.push({ x: bx, z: bz, w, d, h, tint: distTint, district: districtAt(bx, bz).code });
        continue;
      }

      if (roll < 0.05) continue; // rare tight courtyard pocket

      // District-themed architectural palettes (NW glass/blue, NE terracotta brick, SW concrete/foundry, SE tall limestone)
      const qTint = () => {
        if (cx < 0 && cz < 0) return rng() < 0.65 ? 0.72 : 0.06; // NW Metro (glass/steel)
        if (cx >= 0 && cz < 0) return rng() < 0.65 ? 0.38 : 0.22; // NE Market (brick/terracotta)
        if (cx < 0 && cz >= 0) return rng() < 0.65 ? 0.08 : 0.88; // SW Foundry (concrete/olive)
        return rng() < 0.65 ? 0.56 : 0.72;                        // SE Heights (plaster/glass)
      };

      // Pass-through Arcade Tunnel blocks on 4 mid-outer quadrants (twin piers + wide walkable alley between!)
      const isTunnelBlock = (i === 1 && j === 2) || (i === 4 && j === 3) || (i === 2 && j === 1) || (i === 3 && j === 4);
      if (isTunnelBlock) {
        const h = 14 + rng() * 8;
        const tTint = qTint();
        const horiz = (i === 1 || i === 4);
        if (horiz) {
          buildings.push({ x: cx, z: cz - 3.6, w: 9.2, d: 2.9, h, tint: tTint, tunnel: true });
          buildings.push({ x: cx, z: cz + 3.6, w: 9.2, d: 2.9, h, tint: tTint, tunnel: true });
        } else {
          buildings.push({ x: cx - 3.6, z: cz, w: 2.9, d: 9.2, h, tint: tTint, tunnel: true });
          buildings.push({ x: cx + 3.6, z: cz, w: 2.9, d: 9.2, h, tint: tTint, tunnel: true });
        }
        continue;
      }

      const mega = roll > 0.85 || (cx >= 0 && cz >= 0 && roll > 0.72); // taller SE Skyline Heights
      const count = mega ? 1 : (rng() < 0.48 ? 1 : 2);

      for (let b = 0; b < count; b++) {
        const small = count === 2; // two tight buildings separated by a narrow bounce alley
        const w = mega ? BLOCK * (0.68 + rng() * 0.12) : (small ? 3.8 + rng() * 1.1 : 6.4 + rng() * 2.8);
        const d = mega ? BLOCK * (0.68 + rng() * 0.12) : (small ? 7.2 + rng() * 2.4 : 6.8 + rng() * 2.6);
        const h = mega ? 34 + rng() * 22 : 10 + rng() * 20;
        // keep buildings inset >= 1.1m from block edge so streets stay cleanly traversable & wall-runnable
        const ox = count === 1 ? 0 : (b === 0 ? -1 : 1) * (BLOCK * 0.27);
        const oz = (rng() - 0.5) * Math.max(0.4, (BLOCK - d - 2.0) * 0.45);
        const x = cx + ox + (rng() - 0.5) * 0.35;
        const z = cz + oz + (rng() - 0.5) * 0.35;

        buildings.push({
          x, z, w, d, h,
          tint: qTint(),
        });

        // painted architectural sign on a random face
        if (rng() < 0.48) {
          const face = Math.floor(rng() * 4);
          const sw = 2.6 + rng() * 2.8;
          const sh = 1.0 + rng() * 1.1;
          const sy = Math.min(h - 1.5, Math.max(3.2, h * (0.28 + rng() * 0.45)));
          const off = 0.14;
          let sx = x, sz = z, rotY = 0;
          if (face === 0) { sx = x - w / 2 - off; rotY = -Math.PI / 2; }
          if (face === 1) { sx = x + w / 2 + off; rotY = Math.PI / 2; }
          if (face === 2) { sz = z - d / 2 - off; rotY = Math.PI; }
          if (face === 3) { sz = z + d / 2 + off; rotY = 0; }
          signs.push({
            x: sx, y: sy, z: sz, w: sw, h: sh, rotY,
            text: SIGN_TEXTS[Math.floor(rng() * SIGN_TEXTS.length)],
            color: SIGN_COLORS[Math.floor(rng() * SIGN_COLORS.length)],
            floating: false,
          });
        }
      }
    }
  }

  // floating billboards above the streets
  for (let s = 0; s < 7; s++) {
    const x = -half + rng() * EXTENT;
    const z = -half + rng() * EXTENT;
    signs.push({
      x, y: 24 + rng() * 22, z,
      w: 8 + rng() * 6, h: 3 + rng() * 2.5,
      rotY: rng() * Math.PI * 2,
      text: SIGN_TEXTS[Math.floor(rng() * SIGN_TEXTS.length)],
      color: SIGN_COLORS[Math.floor(rng() * SIGN_COLORS.length)],
      floating: true,
      spin: 0.1 + rng() * 0.25,
    });
  }

  // spawn points: street intersections (never inside a building, and exclude (0,0) Central Plaza KOTH hub)
  const spawns = [];
  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j <= GRID; j++) {
      const x = -half + i * PITCH;
      const z = -half + j * PITCH;
      if (Math.abs(x) > half - 2 || Math.abs(z) > half - 2) continue;
      if (Math.hypot(x, z) < 3.0) continue; // keep Central Plaza clear for KOTH fights
      spawns.push({ x, z });
    }
  }
  // deterministic shuffle, take 12
  for (let i = spawns.length - 1; i > 0; i--) {
    const k = Math.floor(rng() * (i + 1));
    [spawns[i], spawns[k]] = [spawns[k], spawns[i]];
  }

  // Playable urban cover crates / concrete barriers tucked cleanly along sidewalk edges
  // (never blocking street centerlines or spawn intersections — great for FPS cover & ricochets!)
  const covers = [];
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const cx = -half + (i + 0.5) * PITCH;
      const cz = -half + (j + 0.5) * PITCH;
      if (rng() < 0.58) {
        const edge = BLOCK / 2 - 0.5;
        const side = Math.floor(rng() * 4);
        const horiz = side < 2;
        const w = horiz ? 2.4 : 0.75;
        const d = horiz ? 0.75 : 2.4;
        const h = 1.25;
        const x = side === 0 ? cx : (side === 1 ? cx : (side === 2 ? cx - edge : cx + edge));
        const z = side === 0 ? cz - edge : (side === 1 ? cz + edge : cz);
        // Ensure cover doesn't overlap a building
        let overlaps = false;
        for (const b of buildings) {
          if (Math.abs(x - b.x) < (w + b.w) / 2 + 0.35 && Math.abs(z - b.z) < (d + b.d) / 2 + 0.35) {
            overlaps = true; break;
          }
        }
        if (!overlaps) covers.push({ x, z, w, d, h, kind: rng() < 0.5 ? 'barrier' : 'crate' });
      }
    }
  }

  // Pneumatic rooftop Jump Pads placed cleanly at 4 mid-map sidewalk plazas
  const jumpPads = [];
  const jpCoords = [
    [-half + 1.5 * PITCH, -half + 2 * PITCH],
    [-half + 4.5 * PITCH, -half + 2 * PITCH],
    [-half + 2 * PITCH, -half + 4.5 * PITCH],
    [-half + 4 * PITCH, -half + 4.5 * PITCH],
  ];
  for (let k = 0; k < jpCoords.length; k++) {
    const [jx, jz] = jpCoords[k];
    // Nudge slightly if inside any building
    let ok = true;
    for (const b of buildings) {
      if (Math.abs(jx - b.x) < b.w / 2 + 1.3 && Math.abs(jz - b.z) < b.d / 2 + 1.3) { ok = false; break; }
    }
    if (ok) jumpPads.push({ id: k + 1, x: jx, y: 0, z: jz, r: 1.35, boost: 19.5 });
  }

  // Walkable Elevated 2nd-Floor Overlook Decks + Sloped Ramps framing the Central Plaza!
  // Completely clear of x=0 & z=0 street centerlines while creating true multi-level combat!
  const decks = [
    { x: -6.2, y: 3.1, z: -6.2, w: 4.4, d: 4.4, thick: 0.42 },
    { x:  6.2, y: 3.1, z: -6.2, w: 4.4, d: 4.4, thick: 0.42 },
    { x: -6.2, y: 3.1, z:  6.2, w: 4.4, d: 4.4, thick: 0.42 },
    { x:  6.2, y: 3.1, z:  6.2, w: 4.4, d: 4.4, thick: 0.42 },
  ];
  // 4 Walkable Sloped Ramps rising from y=0 street edge cleanly onto each Central Plaza Overlook Deck!
  const ramps = [
    { x: -6.2, z: -11.4, w: 2.6, d: 6.0, y0: 0, y1: 3.1, dir: '+z' },
    { x:  6.2, z: -11.4, w: 2.6, d: 6.0, y0: 0, y1: 3.1, dir: '+z' },
    { x: -6.2, z:  11.4, w: 2.6, d: 6.0, y0: 0, y1: 3.1, dir: '-z' },
    { x:  6.2, z:  11.4, w: 2.6, d: 6.0, y0: 0, y1: 3.1, dir: '-z' },
  ];

  // 8 Angled 45° Brushed-Steel Ricochet Deflector Panels at Central Plaza & blind alley corners!
  // Shooting these bounces bullets cleanly 90° around corners with boosted speed!
  const makeDeflector = (x, z, rotY, w = 2.8, h = 2.7) => ({
    x, z, w, h, thick: 0.44, rotY, cos: Math.cos(rotY), sin: Math.sin(rotY),
  });
  const deflectors = [
    // 4 Central Plaza diagonal bank-shot mirrors (tucked neatly at the diagonal corners)
    makeDeflector(-4.2, -4.2,  Math.PI / 4, 2.5, 2.6),
    makeDeflector( 4.2, -4.2, -Math.PI / 4, 2.5, 2.6),
    makeDeflector(-4.2,  4.2, -Math.PI / 4, 2.5, 2.6),
    makeDeflector( 4.2,  4.2,  Math.PI / 4, 2.5, 2.6),
    // 4 Outer District corner ricochet banks (offset cleanly off street centerlines)
    makeDeflector(-half + 1.18 * PITCH, -half + 1.18 * PITCH,  Math.PI / 4, 2.8, 2.7),
    makeDeflector(-half + 4.82 * PITCH, -half + 1.18 * PITCH, -Math.PI / 4, 2.8, 2.7),
    makeDeflector(-half + 1.18 * PITCH, -half + 4.82 * PITCH, -Math.PI / 4, 2.8, 2.7),
    makeDeflector(-half + 4.82 * PITCH, -half + 4.82 * PITCH,  Math.PI / 4, 2.8, 2.7),
  ];

  // Walkable elevated skybridges connecting neighboring buildings + 4 ground-floor tunnel canopies!
  const bridges = [];
  // Add overhead canopies onto the 4 pass-through tunnel blocks (ceiling at y=4.6m, walkable top!)
  const tunnelCenters = [
    [-half + 1.5 * PITCH, -half + 2.5 * PITCH, true],
    [-half + 4.5 * PITCH, -half + 3.5 * PITCH, true],
    [-half + 2.5 * PITCH, -half + 1.5 * PITCH, false],
    [-half + 3.5 * PITCH, -half + 4.5 * PITCH, false],
  ];
  for (const [tx, tz, horiz] of tunnelCenters) {
    bridges.push({
      x: tx, y: 4.6, z: tz,
      w: horiz ? 9.2 : 4.4,
      d: horiz ? 4.4 : 9.2,
      thick: 0.55,
      tunnelCap: true,
    });
  }
  for (let i = 0; i < buildings.length && bridges.length < 12; i++) {
    const a = buildings[i];
    if (a.h < 11 || a.h > 26 || a.tunnel) continue;
    for (let j = i + 1; j < buildings.length; j++) {
      const b = buildings[j];
      if (b.tunnel || Math.abs(a.h - b.h) > 3.5) continue;
      const dx = Math.abs(a.x - b.x);
      const dz = Math.abs(a.z - b.z);
      const y = Math.min(a.h, b.h) - 0.1;
      // Adjacent across X street
      if (dz < 2.5 && dx > (a.w + b.w) / 2 + 1.5 && dx < (a.w + b.w) / 2 + STREET + 4.5) {
        const minX = Math.min(a.x + a.w / 2, b.x + b.w / 2);
        const maxX = Math.max(a.x - a.w / 2, b.x - b.w / 2);
        if (maxX > minX + 1.2) {
          bridges.push({ x: (minX + maxX) / 2, y, z: (a.z + b.z) / 2, w: maxX - minX + 0.6, d: 2.6, thick: 0.42 });
          break;
        }
      }
      // Adjacent across Z street
      if (dx < 2.5 && dz > (a.d + b.d) / 2 + 1.5 && dz < (a.d + b.d) / 2 + STREET + 4.5) {
        const minZ = Math.min(a.z + a.d / 2, b.z + b.d / 2);
        const maxZ = Math.max(a.z - a.d / 2, b.z - b.d / 2);
        if (maxZ > minZ + 1.2) {
          bridges.push({ x: (a.x + b.x) / 2, y, z: (minZ + maxZ) / 2, w: 2.6, d: maxZ - minZ + 0.6, thick: 0.42 });
          break;
        }
      }
    }
  }

  // Moving Control Zones (King of the Hill) across varied elevations & landmarks!
  const hills = [];
  const isClearStreet = (x, z, pad = 1.6) => !buildings.some(
    (b) => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad
  );
  // 1. Central Plaza Helipad Hub (ground-level iconic center surrounded by decks, ramps & 45° deflectors)
  hills.push({ id: 1, name: 'CENTRAL PLAZA', area: 'PLAZA', x: 0, y: 0, z: 0, r: 5.4 });
  // 2. Elevated Skybridge Overlook
  const skyBr = bridges.find((br) => !br.tunnelCap);
  if (skyBr) {
    hills.push({ id: 2, name: 'SKYBRIDGE OVERLOOK', area: 'SKYBRIDGE', x: skyBr.x, y: skyBr.y, z: skyBr.z, r: 4.6 });
  }
  // 3. Elevated Central Overlook Deck (reachable by ramp, grapple, or jump!)
  hills.push({ id: 3, name: 'METRO OVERLOOK', area: 'DECK', x: decks[0].x, y: decks[0].y, z: decks[0].z, r: 4.4 });
  // 4. Launch Pad Plaza
  if (jumpPads.length > 0) {
    const jp = jumpPads[0];
    hills.push({ id: 4, name: 'LAUNCH PAD PLAZA', area: 'PLAZA', x: jp.x, y: 0, z: jp.z, r: 5.0 });
  }
  // 5. Mid-Height Rooftop Deck
  const midRoofs = buildings.filter((b) => !b.tunnel && b.h >= 10 && b.h <= 22 && b.w >= 5.2 && b.d >= 5.2);
  if (midRoofs.length > 0) {
    const rb = midRoofs[Math.floor(midRoofs.length / 2)];
    hills.push({ id: 5, name: 'ROOFTOP DECK', area: 'ROOFTOP', x: rb.x, y: rb.h, z: rb.z, r: Math.min(5.0, Math.min(rb.w, rb.d) * 0.56) });
  }
  // 6. Arcade Tunnel Corridor
  hills.push({
    id: 6, name: 'MARKET TUNNEL', area: 'TUNNEL',
    x: -half + 4.5 * PITCH, y: 0, z: -half + 3.5 * PITCH, r: 4.8,
  });

  return { buildings, signs, spawns, covers, jumpPads, bridges, decks, ramps, deflectors, hills, seed };
}

// AABB of a building (optionally padded)
export function buildingAabb(b, pad = 0) {
  return {
    minX: b.x - b.w / 2 - pad, maxX: b.x + b.w / 2 + pad,
    minZ: b.z - b.d / 2 - pad, maxZ: b.z + b.d / 2 + pad,
  };
}

export function pointInBuildings(city, x, z, pad = 0) {
  for (const b of city.buildings) {
    const a = buildingAabb(b, pad);
    if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) return true;
  }
  return false;
}

// 3D solid test: inside a building's footprint AND below its roof.
export function solidAt(city, x, y, z, pad = 0) {
  for (const b of city.buildings) {
    if (x >= b.x - b.w / 2 - pad && x <= b.x + b.w / 2 + pad &&
        z >= b.z - b.d / 2 - pad && z <= b.z + b.d / 2 + pad &&
        y <= b.h + pad && y >= -pad) return true;
  }
  return false;
}

// Ray vs one AABB (slab method). Returns { t, nx, ny, nz } of the entry face, or null.
function rayBox(ox, oy, oz, dx, dy, dz, minX, maxX, minY, maxY, minZ, maxZ, tMax) {
  let tmin = 0, tmax = tMax, axis = -1, sign = 0;
  if (Math.abs(dx) < 1e-9) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv, t2 = (maxX - ox) * inv, s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 0; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dy) < 1e-9) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv, t2 = (maxY - oy) * inv, s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 1; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dz) < 1e-9) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv, t2 = (maxZ - oz) * inv, s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 2; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (axis < 0) return null; // ray starts inside the box
  return { t: tmin, nx: axis === 0 ? sign : 0, ny: axis === 1 ? sign : 0, nz: axis === 2 ? sign : 0 };
}

// Raycast against buildings + cover + bridges + ground (y = 0). Direction should be normalized.
// Returns the nearest hit { t, x, y, z, nx, ny, nz, surface } or null.
export function raycastCity(city, ox, oy, oz, dx, dy, dz, maxDist = 200) {
  let best = maxDist, hit = null;
  for (const b of city.buildings) {
    const r = rayBox(ox, oy, oz, dx, dy, dz,
      b.x - b.w / 2, b.x + b.w / 2, 0, b.h, b.z - b.d / 2, b.z + b.d / 2, best);
    if (r && r.t < best) {
      best = r.t;
      hit = { nx: r.nx, ny: r.ny, nz: r.nz, surface: 'building' };
    }
  }
  if (city.covers) {
    for (const c of city.covers) {
      const r = rayBox(ox, oy, oz, dx, dy, dz,
        c.x - c.w / 2, c.x + c.w / 2, 0, c.h, c.z - c.d / 2, c.z + c.d / 2, best);
      if (r && r.t < best) {
        best = r.t;
        hit = { nx: r.nx, ny: r.ny, nz: r.nz, surface: 'building' };
      }
    }
  }
  if (city.bridges) {
    for (const br of city.bridges) {
      const r = rayBox(ox, oy, oz, dx, dy, dz,
        br.x - br.w / 2, br.x + br.w / 2, br.y - br.thick, br.y, br.z - br.d / 2, br.z + br.d / 2, best);
      if (r && r.t < best) {
        best = r.t;
        hit = { nx: r.nx, ny: r.ny, nz: r.nz, surface: 'building' };
      }
    }
  }
  if (city.decks) {
    for (const dk of city.decks) {
      const r = rayBox(ox, oy, oz, dx, dy, dz,
        dk.x - dk.w / 2, dk.x + dk.w / 2, dk.y - dk.thick, dk.y, dk.z - dk.d / 2, dk.z + dk.d / 2, best);
      if (r && r.t < best) {
        best = r.t;
        hit = { nx: r.nx, ny: r.ny, nz: r.nz, surface: 'building' };
      }
    }
  }
  if (city.deflectors) {
    for (const df of city.deflectors) {
      // Transform ray into deflector's rotated local XZ frame for exact 45° OBB hit!
      const lx = (ox - df.x) * df.cos + (oz - df.z) * df.sin;
      const lz = -(ox - df.x) * df.sin + (oz - df.z) * df.cos;
      const ldx = dx * df.cos + dz * df.sin;
      const ldz = -dx * df.sin + dz * df.cos;
      const r = rayBox(lx, oy, lz, ldx, dy, ldz,
        -df.w / 2, df.w / 2, 0, df.h, -df.thick / 2, df.thick / 2, best);
      if (r && r.t < best) {
        best = r.t;
        const wnx = r.nx * df.cos - r.nz * df.sin;
        const wnz = r.nx * df.sin + r.nz * df.cos;
        hit = { nx: wnx, ny: r.ny, nz: wnz, surface: 'building' };
      }
    }
  }
  if (dy < -1e-9) {
    const tg = -oy / dy;
    if (tg >= 0 && tg < best) {
      best = tg;
      hit = { nx: 0, ny: 1, nz: 0, surface: 'ground' };
    }
  }
  if (!hit) return null;
  return { t: best, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, ...hit };
}

// Axis-separated slide collision: try X then Z, revert whichever is blocked.
// Returns the new [x, z].
export function collideMove(city, x, z, dx, dz, radius = 0.45) {
  let nx = x + dx;
  if (pointInBuildings(city, nx, z, radius)) nx = x;
  let nz = z + dz;
  if (pointInBuildings(city, nx, nz, radius)) nz = z;
  return [nx, nz];
}

// 3D building & cover footprint check: only blocks against solids taller than y + stepUp.
export function blockedAtHeight(city, x, y, z, radius = 0.45, stepUp = 0.55) {
  for (const b of city.buildings) {
    if (b.h <= y + stepUp) continue;
    const a = buildingAabb(b, radius);
    if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) return true;
  }
  if (city.covers) {
    for (const c of city.covers) {
      if (c.h <= y + stepUp) continue;
      if (x >= c.x - c.w / 2 - radius && x <= c.x + c.w / 2 + radius &&
          z >= c.z - c.d / 2 - radius && z <= c.z + c.d / 2 + radius) return true;
    }
  }
  if (city.deflectors) {
    for (const df of city.deflectors) {
      if (df.h <= y + stepUp) continue;
      const lx = (x - df.x) * df.cos + (z - df.z) * df.sin;
      const lz = -(x - df.x) * df.sin + (z - df.z) * df.cos;
      if (Math.abs(lx) <= df.w / 2 + radius && Math.abs(lz) <= df.thick / 2 + radius) return true;
    }
  }
  return false;
}

export function rampHeightAt(rp, x, z, pad = 0.25) {
  if (x < rp.x - rp.w / 2 - pad || x > rp.x + rp.w / 2 + pad ||
      z < rp.z - rp.d / 2 - pad || z > rp.z + rp.d / 2 + pad) return -1;
  let t = 0;
  if (rp.dir === '+z') t = (z - (rp.z - rp.d / 2)) / rp.d;
  else if (rp.dir === '-z') t = ((rp.z + rp.d / 2) - z) / rp.d;
  else if (rp.dir === '+x') t = (x - (rp.x - rp.w / 2)) / rp.w;
  else t = ((rp.x + rp.w / 2) - x) / rp.w;
  return rp.y0 + Math.max(0, Math.min(1, t)) * (rp.y1 - rp.y0);
}

// Axis-separated 3D slide collision that allows walking onto and across rooftops, crates & bridges.
export function collideMove3D(city, x, y, z, dx, dz, radius = 0.45, stepUp = 0.55) {
  let nx = x + dx;
  if (blockedAtHeight(city, nx, y, z, radius, stepUp)) nx = x;
  let nz = z + dz;
  if (blockedAtHeight(city, nx, y, nz, radius, stepUp)) nz = z;
  return [nx, nz];
}

// Highest walkable surface height at (x, z) reachable from current height y (ground, crates, rooftops, skybridges!).
export function floorHeightAt(city, x, z, y, radius = 0.42, stepUp = 0.55) {
  let best = 0;
  for (const b of city.buildings) {
    if (b.h > y + stepUp) continue;
    const a = buildingAabb(b, radius);
    if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) {
      if (b.h > best) best = b.h;
    }
  }
  if (city.covers) {
    for (const c of city.covers) {
      if (c.h > y + stepUp) continue;
      if (x >= c.x - c.w / 2 - radius && x <= c.x + c.w / 2 + radius &&
          z >= c.z - c.d / 2 - radius && z <= c.z + c.d / 2 + radius) {
        if (c.h > best) best = c.h;
      }
    }
  }
  if (city.bridges) {
    for (const br of city.bridges) {
      if (br.y > y + stepUp || y < br.y - 1.2) continue;
      if (x >= br.x - br.w / 2 - radius && x <= br.x + br.w / 2 + radius &&
          z >= br.z - br.d / 2 - radius && z <= br.z + br.d / 2 + radius) {
        if (br.y > best) best = br.y;
      }
    }
  }
  if (city.decks) {
    for (const dk of city.decks) {
      if (dk.y > y + stepUp || y < dk.y - 1.2) continue;
      if (x >= dk.x - dk.w / 2 - radius && x <= dk.x + dk.w / 2 + radius &&
          z >= dk.z - dk.d / 2 - radius && z <= dk.z + dk.d / 2 + radius) {
        if (dk.y > best) best = dk.y;
      }
    }
  }
  if (city.ramps) {
    for (const rp of city.ramps) {
      const rh = rampHeightAt(rp, x, z, radius);
      if (rh >= 0 && rh <= y + stepUp + 0.35 && rh > best) best = rh;
    }
  }
  return best;
}

// Ground/roof/bridge/deck/ramp height directly below (x, y, z) for shadows and altitude checks.
export function surfaceBelow(city, x, y, z, radius = 0.25) {
  let best = 0;
  for (const b of city.buildings) {
    if (b.h > y + 0.15) continue;
    const a = buildingAabb(b, radius);
    if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) {
      if (b.h > best) best = b.h;
    }
  }
  if (city.covers) {
    for (const c of city.covers) {
      if (c.h > y + 0.15) continue;
      if (x >= c.x - c.w / 2 - radius && x <= c.x + c.w / 2 + radius &&
          z >= c.z - c.d / 2 - radius && z <= c.z + c.d / 2 + radius) {
        if (c.h > best) best = c.h;
      }
    }
  }
  if (city.bridges) {
    for (const br of city.bridges) {
      if (br.y > y + 0.15) continue;
      if (x >= br.x - br.w / 2 - radius && x <= br.x + br.w / 2 + radius &&
          z >= br.z - br.d / 2 - radius && z <= br.z + br.d / 2 + radius) {
        if (br.y > best) best = br.y;
      }
    }
  }
  if (city.decks) {
    for (const dk of city.decks) {
      if (dk.y > y + 0.15) continue;
      if (x >= dk.x - dk.w / 2 - radius && x <= dk.x + dk.w / 2 + radius &&
          z >= dk.z - dk.d / 2 - radius && z <= dk.z + dk.d / 2 + radius) {
        if (dk.y > best) best = dk.y;
      }
    }
  }
  if (city.ramps) {
    for (const rp of city.ramps) {
      const rh = rampHeightAt(rp, x, z, radius);
      if (rh >= 0 && rh <= y + 0.35 && rh > best) best = rh;
    }
  }
  return best;
}

// Find a nearby vertical building wall along a horizontal direction (dx, dz) for wall-running.
// Returns { nx, ny, nz, dist, roofY } or null.
export function findWall(city, x, y, z, dx, dz, maxDist = 0.95) {
  const hit = raycastCity(city, x, y, z, dx, 0, dz, maxDist);
  if (!hit || hit.surface !== 'building' || Math.abs(hit.ny) > 0.2) return null;
  // Find building roof height for ledge-mantle awareness
  let roofY = 20;
  for (const b of city.buildings) {
    if (hit.x >= b.x - b.w / 2 - 0.2 && hit.x <= b.x + b.w / 2 + 0.2 &&
        hit.z >= b.z - b.d / 2 - 0.2 && hit.z <= b.z + b.d / 2 + 0.2) {
      roofY = b.h;
      break;
    }
  }
  return { nx: hit.nx, ny: 0, nz: hit.nz, dist: hit.t, roofY };
}

// Pick a spawn far from `avoid` positions (array of {x, z}); falls back to the farthest candidate.
export function randomSpawn(city, rng = Math.random, avoid = []) {
  let best = city.spawns[0], bestD = -1;
  for (let i = 0; i < 16; i++) {
    const s = city.spawns[Math.floor(rng() * city.spawns.length)];
    let d = Infinity;
    for (const p of avoid) d = Math.min(d, Math.hypot(p.x - s.x, p.z - s.z));
    if (d >= 12) return { x: s.x, z: s.z };
    if (d > bestD) { bestD = d; best = s; }
  }
  return { x: best.x, z: best.z };
}