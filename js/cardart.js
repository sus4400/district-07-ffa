// FragPunk-style Punk-Zine / Pop-Art Shard Card Artwork Renderer.
// Renders bespoke, layered graphic-novel illustrations for all 24 cards (18 Personal + 6 Arena Mutators)
// using bold comic ink outlines, halftone dot patterns, starbursts, and risograph palettes.
// Shared by BOTH the 2D Card Draft / HUD thumbnails AND the 3D in-game card-breaking CanvasTexture!

const ART_CACHE = new Map();

// Curated pop-zine 3-color palettes per card (bg, secondary, pop)
const PALETTES = {
  glass_cannon:   { bg: '#211319', mid: '#e83b4f', pop: '#ffe14d', ink: '#0e1015', paper: '#f5efe2' },
  juggernaut:     { bg: '#131d2e', mid: '#2f7df6', pop: '#99d6ff', ink: '#0e1015', paper: '#f5efe2' },
  featherweight:  { bg: '#10241d', mid: '#1ec47c', pop: '#e6ff4d', ink: '#0e1015', paper: '#f5efe2' },
  low_grav:       { bg: '#151833', mid: '#5a78ff', pop: '#78f0ff', ink: '#0e1015', paper: '#f5efe2' },
  overclock:      { bg: '#26180f', mid: '#ff7b1c', pop: '#fff04d', ink: '#0e1015', paper: '#f5efe2' },
  ricochet:       { bg: '#241c0d', mid: '#f0b429', pop: '#fff28a', ink: '#0e1015', paper: '#f5efe2' },
  big_boom:       { bg: '#29140e', mid: '#ff5233', pop: '#ffd23f', ink: '#0e1015', paper: '#f5efe2' },
  winch:          { bg: '#102229', mid: '#26a9bd', pop: '#ffcf48', ink: '#0e1015', paper: '#f5efe2' },
  high_vel:       { bg: '#1b142e', mid: '#8e63ff', pop: '#6bf5ff', ink: '#0e1015', paper: '#f5efe2' },
  vampire:        { bg: '#260f19', mid: '#d92b66', pop: '#47f5a6', ink: '#0e1015', paper: '#f5efe2' },
  double_tap:     { bg: '#112420', mid: '#2ec4a6', pop: '#ffd04d', ink: '#0e1015', paper: '#f5efe2' },
  blitz_slide:    { bg: '#102424', mid: '#1cc7b3', pop: '#ff823a', ink: '#0e1015', paper: '#f5efe2' },
  triple_jump:    { bg: '#121d33', mid: '#3a86ff', pop: '#e8ff47', ink: '#0e1015', paper: '#f5efe2' },
  spec_surge:     { bg: '#21190e', mid: '#e88b23', pop: '#5effa1', ink: '#0e1015', paper: '#f5efe2' },
  recoil_jet:     { bg: '#29150b', mid: '#ff6b35', pop: '#fff04d', ink: '#0e1015', paper: '#f5efe2' },
  heavy_anchor:   { bg: '#161c24', mid: '#5a7088', pop: '#b8d8f0', ink: '#0e1015', paper: '#f5efe2' },
  berserker:      { bg: '#260c14', mid: '#d92b4b', pop: '#ffcf48', ink: '#0e1015', paper: '#f5efe2' },
  slingshot:      { bg: '#0e241f', mid: '#2ec99b', pop: '#e9f542', ink: '#0e1015', paper: '#f5efe2' },
  // Global Arena Mutators (dark obsidian + high-voltage foil)
  arena_lowgrav:  { bg: '#0c162b', mid: '#3b82ff', pop: '#7cf7ff', ink: '#090b10', paper: '#e9f542' },
  arena_storm:    { bg: '#0e1121', mid: '#7889e8', pop: '#f6ff70', ink: '#090b10', paper: '#e9f542' },
  arena_ricochet: { bg: '#211708', mid: '#f5b027', pop: '#ff5252', ink: '#090b10', paper: '#e9f542' },
  arena_turbo:    { bg: '#240c0e', mid: '#ff3b47', pop: '#ffe53b', ink: '#090b10', paper: '#e9f542' },
  arena_kickback: { bg: '#241208', mid: '#ff7a29', pop: '#fff04d', ink: '#090b10', paper: '#e9f542' },
  arena_titan:    { bg: '#0f1a2e', mid: '#4b83d9', pop: '#ffcf48', ink: '#090b10', paper: '#e9f542' },
};

const CARD_NUM = {
  glass_cannon: '01', juggernaut: '02', featherweight: '03', low_grav: '04',
  overclock: '05', ricochet: '06', big_boom: '07', winch: '08',
  high_vel: '09', vampire: '10', double_tap: '11', blitz_slide: '12',
  triple_jump: '13', spec_surge: '14',
  recoil_jet: '15', heavy_anchor: '16', berserker: '17', slingshot: '18',
  arena_lowgrav: 'A1', arena_storm: 'A2', arena_ricochet: 'A3', arena_turbo: 'A4',
  arena_kickback: 'A5', arena_titan: 'A6',
};

export function cardNumber(id) {
  return CARD_NUM[id] || '00';
}

// ---------- Graphic-Zine Drawing Primitives ----------
function drawSunburst(g, cx, cy, r, rays, colA, colB) {
  g.save();
  g.translate(cx, cy);
  const step = (Math.PI * 2) / rays;
  for (let i = 0; i < rays; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, r, i * step, (i + 0.5) * step);
    g.closePath();
    g.fillStyle = i % 2 === 0 ? colA : colB;
    g.fill();
  }
  g.restore();
}

function drawHalftone(g, x, y, w, h, color, step = 10, maxR = 2.6, dir = 'bottom') {
  g.save();
  g.fillStyle = color;
  for (let py = y + step * 0.5; py < y + h; py += step) {
    const t = dir === 'bottom' ? (py - y) / h : (dir === 'top' ? 1 - (py - y) / h : 0.65);
    const r = maxR * Math.max(0.15, t);
    const offset = (Math.floor((py - y) / step) % 2) * (step * 0.5);
    for (let px = x + offset; px < x + w; px += step) {
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

function drawHazardStripes(g, x, y, w, h, colA, colB, stripeW = 14) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = colA;
  g.fillRect(x, y, w, h);
  g.fillStyle = colB;
  for (let i = -h; i < w + h; i += stripeW * 2) {
    g.beginPath();
    g.moveTo(x + i, y + h);
    g.lineTo(x + i + stripeW, y + h);
    g.lineTo(x + i + stripeW + h, y);
    g.lineTo(x + i + h, y);
    g.closePath();
    g.fill();
  }
  g.restore();
}

function drawStarburst(g, cx, cy, spikes, rOut, rIn, fill, stroke = '#0e1015', lw = 3.5) {
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = (i * Math.PI) / spikes - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke && lw > 0) { g.strokeStyle = stroke; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
}

function inkStroke(g, fill, lw = 4, stroke = '#0e1015') {
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (lw > 0) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.stroke();
  }
}

function drawBolt(g, pts, fill, lw = 3.5, stroke = '#0e1015') {
  g.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
  g.closePath();
  inkStroke(g, fill, lw, stroke);
}

// ---------- Per-Card Bespoke Illustrations (Coordinate Space: 260 x 195) ----------
function drawIllustration(g, id, P) {
  // Base backdrop fill
  g.fillStyle = P.bg;
  g.fillRect(0, 0, 260, 195);

  switch (id) {
    case 'glass_cannon': {
      drawSunburst(g, 130, 102, 180, 14, P.mid, '#9c1c2e');
      drawHalftone(g, 0, 0, 260, 195, 'rgba(14,16,21,0.34)', 10, 2.5, 'bottom');
      // Comic impact flash behind cannon
      drawStarburst(g, 184, 72, 11, 74, 40, P.pop, P.ink, 4);
      // Stylized Glass Skull Emblem left-center
      g.save();
      g.translate(82, 108);
      g.rotate(-0.12);
      g.beginPath();
      g.arc(0, -14, 42, Math.PI * 0.85, Math.PI * 2.15);
      g.lineTo(28, 34); g.lineTo(-28, 34); g.closePath();
      inkStroke(g, '#eaf6ff', 4.5, P.ink);
      // Glass facet shading
      g.beginPath();
      g.moveTo(-6, -54); g.lineTo(14, -14); g.lineTo(-4, 34); g.lineTo(-28, 34); g.lineTo(-38, -14);
      g.closePath();
      g.fillStyle = 'rgba(120, 215, 255, 0.42)'; g.fill();
      // Hollow skull eyes & nose
      g.beginPath(); g.ellipse(-15, -10, 10, 12, -0.15, 0, Math.PI * 2); inkStroke(g, P.ink, 2);
      g.beginPath(); g.ellipse(15, -10, 10, 12, 0.15, 0, Math.PI * 2); inkStroke(g, P.ink, 2);
      g.beginPath(); g.moveTo(0, 2); g.lineTo(-6, 15); g.lineTo(6, 15); g.closePath(); inkStroke(g, P.ink, 2);
      // Fracture crack lines across glass skull
      g.beginPath();
      g.moveTo(-14, -52); g.lineTo(-2, -26); g.lineTo(-16, -6); g.lineTo(6, 16); g.lineTo(-4, 34);
      g.moveTo(-2, -26); g.lineTo(28, -32);
      g.strokeStyle = P.ink; g.lineWidth = 3; g.stroke();
      g.restore();
      // Heavy angled cannon muzzle blasting right
      g.save();
      g.translate(148, 96);
      g.rotate(-0.36);
      g.beginPath(); g.roundRect(-42, -24, 92, 46, 6); inkStroke(g, '#252b36', 4.5, P.ink);
      g.beginPath(); g.rect(-24, -18, 54, 12); inkStroke(g, P.mid, 2.5, P.ink);
      g.beginPath(); g.roundRect(38, -29, 20, 56, 4); inkStroke(g, '#d8e3ee', 4, P.ink);
      g.restore();
      // Flying shattered glass shards
      const shards = [
        [[186, 30], [218, 18], [202, 54]],
        [[212, 76], [248, 66], [228, 102]],
        [[182, 124], [222, 134], [194, 158]],
        [[28, 34], [58, 22], [44, 56]],
      ];
      for (const s of shards) drawBolt(g, s, '#d8f6ff', 3.5, P.ink);
      break;
    }

    case 'juggernaut': {
      // Blueprint grid + bold diagonal band
      g.fillStyle = '#152540'; g.fillRect(0, 0, 260, 195);
      g.strokeStyle = 'rgba(153, 214, 255, 0.16)'; g.lineWidth = 1.5;
      for (let x = 0; x < 260; x += 22) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 195); g.stroke(); }
      for (let y = 0; y < 195; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(260, y); g.stroke(); }
      g.beginPath(); g.moveTo(0, 135); g.lineTo(260, 55); g.lineTo(260, 195); g.lineTo(0, 195); g.closePath();
      g.fillStyle = P.mid; g.fill();
      drawHalftone(g, 0, 110, 260, 85, 'rgba(14,16,21,0.3)', 9, 2.2, 'bottom');
      // Heavy Riot Shield silhouette
      g.beginPath();
      g.moveTo(130, 18); g.lineTo(204, 42); g.lineTo(192, 146); g.lineTo(130, 182); g.lineTo(68, 146); g.lineTo(56, 42);
      g.closePath();
      inkStroke(g, '#e4edf7', 5, P.ink);
      // Inner armored plate
      g.beginPath();
      g.moveTo(130, 32); g.lineTo(188, 52); g.lineTo(179, 138); g.lineTo(130, 166); g.lineTo(81, 138); g.lineTo(72, 52);
      g.closePath();
      inkStroke(g, '#28364a', 4, P.ink);
      // Armored Viewport Visor slit glowing cyan
      g.beginPath(); g.roundRect(88, 66, 84, 24, 3); inkStroke(g, P.pop, 4, P.ink);
      g.beginPath(); g.moveTo(96, 72); g.lineTo(148, 72); g.lineTo(138, 82); g.lineTo(96, 82); g.closePath();
      g.fillStyle = '#ffffff'; g.fill();
      // Heavy Cross-Bolts & Chevron
      g.beginPath();
      g.moveTo(96, 114); g.lineTo(130, 134); g.lineTo(164, 114); g.lineTo(164, 130); g.lineTo(130, 150); g.lineTo(96, 130);
      g.closePath();
      inkStroke(g, P.mid, 3.5, P.ink);
      // Rivets
      for (const [rx, ry] of [[78, 56], [182, 56], [86, 134], [174, 134]]) {
        g.beginPath(); g.arc(rx, ry, 4.5, 0, Math.PI * 2); inkStroke(g, P.pop, 2.5, P.ink);
      }
      // Bounced bullet ricochet dents
      drawStarburst(g, 198, 76, 7, 22, 9, '#ffe14d', P.ink, 3);
      break;
    }

    case 'featherweight': {
      drawSunburst(g, 165, 92, 190, 12, '#159960', '#10241d');
      // Kinetic wind ribbons
      for (let i = 0; i < 4; i++) {
        const y = 36 + i * 38;
        g.beginPath(); g.moveTo(-10, y); g.quadraticCurveTo(80, y - 16, 185, y + 6);
        g.strokeStyle = i % 2 === 0 ? P.pop : '#ffffff'; g.lineWidth = 4; g.stroke();
      }
      // Bold Winged Parkour High-Top Sneaker
      g.save();
      g.translate(132, 114);
      g.rotate(-0.22);
      // Wing feathers shooting back-left
      const feathers = [
        [[-8, -14], [-82, -56], [-46, -24], [-92, -32], [-52, -8], [-86, -4], [-22, 14]],
      ];
      drawBolt(g, feathers[0], P.pop, 4.5, P.ink);
      drawBolt(g, [[-14, -8], [-64, -36], [-36, -14], [-68, -12], [-22, 6]], '#ffffff', 3, P.ink);
      // Sneaker body
      g.beginPath();
      g.moveTo(-36, -34); g.lineTo(8, -34); g.lineTo(28, 0); g.lineTo(74, 14);
      g.quadraticCurveTo(86, 20, 82, 34); g.lineTo(-42, 34); g.closePath();
      inkStroke(g, '#f5efe2', 4.5, P.ink);
      // Green side flash panel
      g.beginPath();
      g.moveTo(-26, -16); g.lineTo(14, -6); g.lineTo(54, 18); g.lineTo(-28, 18); g.closePath();
      inkStroke(g, P.mid, 3.5, P.ink);
      // Chunky sole
      g.beginPath(); g.roundRect(-45, 24, 130, 16, 5); inkStroke(g, P.pop, 4, P.ink);
      // Laces
      g.strokeStyle = P.ink; g.lineWidth = 3.5;
      for (let i = 0; i < 3; i++) {
        g.beginPath(); g.moveTo(4 + i * 10, -24 + i * 9); g.lineTo(18 + i * 10, -28 + i * 9); g.stroke();
      }
      g.restore();
      break;
    }

    case 'low_grav': {
      // Deep space indigo + stars + halftone nebula
      drawHalftone(g, 0, 0, 260, 195, 'rgba(90,120,255,0.28)', 11, 2.8, 'top');
      // Big graphic cratered Moon
      g.beginPath(); g.arc(178, 66, 54, 0, Math.PI * 2); inkStroke(g, '#e8ecff', 4.5, P.ink);
      g.beginPath(); g.arc(164, 52, 13, 0, Math.PI * 2); inkStroke(g, '#b9c6f2', 3, P.ink);
      g.beginPath(); g.arc(196, 82, 10, 0, Math.PI * 2); inkStroke(g, '#b9c6f2', 3, P.ink);
      g.beginPath(); g.arc(154, 86, 7, 0, Math.PI * 2); inkStroke(g, '#b9c6f2', 2.5, P.ink);
      // Orbit ring sweeping across moon
      g.save();
      g.translate(178, 66); g.rotate(-0.35);
      g.beginPath(); g.ellipse(0, 0, 86, 18, 0, 0.2, Math.PI - 0.2);
      g.strokeStyle = P.pop; g.lineWidth = 5; g.stroke();
      g.restore();
      // Floating Gravity Boot on left with cyan thruster rings
      g.save();
      g.translate(84, 114); g.rotate(-0.28);
      // Anti-grav rings underneath
      for (let i = 0; i < 3; i++) {
        g.beginPath(); g.ellipse(0, 40 + i * 14, 34 - i * 8, 7 - i * 1.5, 0, 0, Math.PI * 2);
        g.strokeStyle = i === 0 ? P.pop : '#ffffff'; g.lineWidth = 3.5; g.stroke();
      }
      g.beginPath();
      g.moveTo(-22, -46); g.lineTo(16, -46); g.lineTo(22, -4); g.lineTo(54, 8);
      g.lineTo(54, 28); g.lineTo(-26, 28); g.closePath();
      inkStroke(g, '#f5efe2', 4.5, P.ink);
      g.beginPath(); g.rect(-26, 14, 80, 14); inkStroke(g, P.mid, 3.5, P.ink);
      g.beginPath(); g.rect(-20, -28, 36, 12); inkStroke(g, P.pop, 3, P.ink);
      g.restore();
      // Twinkling comic stars
      for (const [sx, sy, sr] of [[32, 34, 11], [108, 28, 8], [224, 148, 12], [38, 162, 8]]) {
        drawStarburst(g, sx, sy, 4, sr, sr * 0.35, '#ffe85c', P.ink, 2.5);
      }
      break;
    }

    case 'overclock': {
      drawHazardStripes(g, 0, 0, 260, 195, '#2b150c', '#3d1d0f', 18);
      // Giant Redlining Tachometer Dial
      g.beginPath(); g.arc(130, 138, 92, Math.PI, Math.PI * 2); inkStroke(g, '#161a22', 5, P.ink);
      // Green -> Orange -> Red RPM arcs
      const arcs = [
        [Math.PI, Math.PI * 1.45, '#38b87c'],
        [Math.PI * 1.45, Math.PI * 1.75, '#ff8a24'],
        [Math.PI * 1.75, Math.PI * 2.0, '#ff3344'],
      ];
      for (const [a1, a2, col] of arcs) {
        g.beginPath(); g.arc(130, 138, 74, a1, a2);
        g.strokeStyle = col; g.lineWidth = 18; g.stroke();
      }
      // Tick marks
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        g.beginPath();
        g.moveTo(130 + Math.cos(a) * 58, 138 + Math.sin(a) * 58);
        g.lineTo(130 + Math.cos(a) * 86, 138 + Math.sin(a) * 86);
        g.strokeStyle = '#f5efe2'; g.lineWidth = 3; g.stroke();
      }
      // Pegged needle shaking past MAX!
      g.save();
      g.translate(130, 138); g.rotate(0.28);
      drawBolt(g, [[0, -10], [88, -2], [0, 10], [-16, 0]], P.pop, 4, P.ink);
      g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); inkStroke(g, '#ff3344', 4, P.ink);
      g.restore();
      // Overheating twin brass shell casings & lightning bolts
      drawBolt(g, [[34, 22], [68, 22], [52, 54], [78, 54], [32, 102], [46, 64], [22, 64]], P.pop, 3.5, P.ink);
      drawStarburst(g, 214, 58, 9, 34, 16, '#ff4757', P.ink, 3.5);
      drawStarburst(g, 214, 58, 9, 18, 8, P.pop, P.ink, 2);
      break;
    }

    case 'ricochet': {
      // Diagonal urban alley walls left & right with crisp geometric ricochet bounce!
      g.fillStyle = '#1e1912'; g.fillRect(0, 0, 260, 195);
      drawHalftone(g, 0, 0, 260, 195, 'rgba(240,180,41,0.22)', 10, 2.4, 'top');
      // Left & Right concrete alley walls
      g.beginPath(); g.rect(-4, 0, 44, 195); inkStroke(g, '#4b5563', 4.5, P.ink);
      g.beginPath(); g.rect(220, 0, 44, 195); inkStroke(g, '#4b5563', 4.5, P.ink);
      // Brick/window strips on walls
      g.fillStyle = '#2d3440';
      for (let y = 16; y < 180; y += 34) {
        g.fillRect(8, y, 20, 20);
        g.fillRect(232, y, 20, 20);
      }
      // Glowing Z-trajectory ricochet beam!
      const path = [[24, 174], [218, 128], [42, 76], [218, 28]];
      g.beginPath();
      path.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.strokeStyle = P.ink; g.lineWidth = 14; g.lineJoin = 'miter'; g.stroke();
      g.strokeStyle = P.mid; g.lineWidth = 8; g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke();
      // Comic starburst impact flares at every bounce point
      drawStarburst(g, 218, 128, 8, 26, 11, P.pop, P.ink, 3);
      drawStarburst(g, 42, 76, 8, 28, 12, P.pop, P.ink, 3);
      drawStarburst(g, 218, 28, 10, 32, 14, '#ff594f', P.ink, 3);
      // Oversized gleaming gold bullet mid-flight on top segment
      g.save();
      g.translate(132, 52); g.rotate(-0.27);
      g.beginPath();
      g.moveTo(-28, -12); g.lineTo(14, -12); g.quadraticCurveTo(38, 0, 14, 12); g.lineTo(-28, 12); g.closePath();
      inkStroke(g, P.pop, 4, P.ink);
      g.beginPath(); g.rect(-28, -12, 16, 24); inkStroke(g, '#d97724', 3.5, P.ink);
      g.restore();
      break;
    }

    case 'big_boom': {
      drawSunburst(g, 130, 118, 195, 16, '#ff5233', '#b82514');
      // Layered comic mushroom / radial explosion cloud
      drawStarburst(g, 130, 110, 13, 88, 52, P.pop, P.ink, 4.5);
      drawStarburst(g, 130, 112, 10, 56, 32, '#ffffff', P.ink, 3.5);
      // Oversized Shark-Mouth Rocket Warhead diving diagonally!
      g.save();
      g.translate(132, 96); g.rotate(0.58);
      // Fins
      drawBolt(g, [[-56, -12], [-78, -36], [-32, -16]], '#ff3344', 4, P.ink);
      drawBolt(g, [[-56, 12], [-78, 36], [-32, 16]], '#ff3344', 4, P.ink);
      // Rocket fuselage
      g.beginPath();
      g.moveTo(-58, -22); g.lineTo(24, -22); g.quadraticCurveTo(72, 0, 24, 22); g.lineTo(-58, 22); g.closePath();
      inkStroke(g, '#2d3748', 4.5, P.ink);
      // Painted red nose cone
      g.beginPath();
      g.moveTo(22, -22); g.quadraticCurveTo(72, 0, 22, 22); g.closePath();
      inkStroke(g, '#ff3b47', 4, P.ink);
      // Shark grin teeth & angry eye!
      g.beginPath(); g.moveTo(2, 4); g.lineTo(34, 4); g.lineTo(28, 18); g.lineTo(6, 16); g.closePath();
      inkStroke(g, '#ffffff', 3, P.ink);
      g.beginPath(); g.moveTo(10, 4); g.lineTo(14, 16); g.moveTo(20, 4); g.lineTo(22, 17);
      g.strokeStyle = P.ink; g.lineWidth = 2.5; g.stroke();
      g.beginPath(); g.arc(14, -7, 6, 0, Math.PI * 2); inkStroke(g, P.pop, 2.5, P.ink);
      g.beginPath(); g.arc(16, -7, 2.5, 0, Math.PI * 2); g.fillStyle = P.ink; g.fill();
      g.restore();
      break;
    }

    case 'winch': {
      // Diagonal architectural cyan/teal skyline backdrop
      g.fillStyle = '#10242c'; g.fillRect(0, 0, 260, 195);
      drawHalftone(g, 0, 0, 260, 195, 'rgba(38,169,189,0.28)', 10, 2.5, 'bottom');
      // Corner skyscraper ledge top-right
      g.beginPath(); g.rect(162, 14, 102, 184); inkStroke(g, '#293542', 4.5, P.ink);
      g.fillStyle = '#18212b';
      for (let y = 34; y < 175; y += 30) { g.fillRect(178, y, 26, 18); g.fillRect(216, y, 26, 18); }
      // Taut diagonal braided steel cable from bottom-left to claw
      g.beginPath(); g.moveTo(-10, 186); g.lineTo(164, 52);
      g.strokeStyle = P.ink; g.lineWidth = 14; g.stroke();
      g.strokeStyle = P.pop; g.lineWidth = 7; g.stroke();
      g.setLineDash([7, 7]);
      g.strokeStyle = P.ink; g.lineWidth = 4; g.stroke();
      g.setLineDash([]);
      // Heavy 3-Prong Industrial Grapple Hook biting into rooftop ledge!
      g.save();
      g.translate(158, 56); g.rotate(-0.68);
      drawBolt(g, [[-12, -10], [28, -34], [14, -10], [38, 0], [14, 10], [28, 34], [-12, 10]], '#e6edf5', 4.5, P.ink);
      g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); inkStroke(g, P.mid, 4, P.ink);
      g.restore();
      // Sparks where hook bites concrete
      drawStarburst(g, 166, 50, 8, 24, 10, P.pop, P.ink, 3);
      // Motorized winch drum bottom-left
      g.beginPath(); g.arc(46, 148, 30, 0, Math.PI * 2); inkStroke(g, '#2c3a47', 4.5, P.ink);
      g.beginPath(); g.arc(46, 148, 15, 0, Math.PI * 2); inkStroke(g, P.pop, 3.5, P.ink);
      break;
    }

    case 'high_vel': {
      g.fillStyle = '#161029'; g.fillRect(0, 0, 260, 195);
      // Perspective speed lines
      drawSunburst(g, 240, 96, 260, 18, '#291c4d', '#161029');
      // Shattered target rings on right
      for (const [r, col] of [[44, P.mid], [28, '#f5efe2'], [14, '#ff4757']]) {
        g.beginPath(); g.ellipse(208, 96, r * 0.45, r, 0, 0, Math.PI * 2);
        inkStroke(g, col, 3.5, P.ink);
      }
      // Twin magnetic railgun prongs on left
      g.beginPath(); g.roundRect(-8, 56, 118, 22, 4); inkStroke(g, '#394256', 4.5, P.ink);
      g.beginPath(); g.roundRect(-8, 114, 118, 22, 4); inkStroke(g, '#394256', 4.5, P.ink);
      // Copper/violet induction coils
      for (let x = 16; x <= 84; x += 22) {
        g.beginPath(); g.rect(x, 60, 10, 14); inkStroke(g, P.mid, 2.5, P.ink);
        g.beginPath(); g.rect(x, 118, 10, 14); inkStroke(g, P.mid, 2.5, P.ink);
      }
      // Piercing Hyper-Velocity Cyan/White Rail Slug + shock cones!
      g.beginPath(); g.moveTo(32, 96); g.lineTo(256, 96);
      g.strokeStyle = P.ink; g.lineWidth = 18; g.stroke();
      g.strokeStyle = P.pop; g.lineWidth = 11; g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = 4.5; g.stroke();
      // Mach shockwave cones
      for (const mx of [128, 166]) {
        g.beginPath(); g.moveTo(mx + 22, 96); g.lineTo(mx - 12, 54); g.moveTo(mx + 22, 96); g.lineTo(mx - 12, 138);
        g.strokeStyle = '#ffffff'; g.lineWidth = 3.5; g.stroke();
      }
      drawStarburst(g, 208, 96, 10, 32, 12, '#ffffff', P.ink, 3);
      break;
    }

    case 'vampire': {
      drawSunburst(g, 130, 96, 180, 12, '#731634', '#260f19');
      drawHalftone(g, 0, 0, 260, 195, 'rgba(14,16,21,0.34)', 9, 2.4, 'bottom');
      // Faceted Crimson Heart / Siphon Core
      g.save();
      g.translate(130, 104);
      g.beginPath();
      g.moveTo(0, 56);
      g.bezierCurveTo(-78, 10, -76, -58, -28, -58);
      g.bezierCurveTo(-8, -58, 0, -38, 0, -32);
      g.bezierCurveTo(0, -38, 8, -58, 28, -58);
      g.bezierCurveTo(76, -58, 78, 10, 0, 56);
      g.closePath();
      inkStroke(g, P.mid, 5, P.ink);
      // Inner highlight & medical plus
      g.beginPath(); g.rect(-10, -24, 20, 48); g.rect(-24, -10, 48, 20);
      inkStroke(g, P.pop, 3.5, P.ink);
      // Sharp white vampire fangs biting from top
      drawBolt(g, [[-44, -66], [-28, -24], [-14, -66]], '#ffffff', 4, P.ink);
      drawBolt(g, [[44, -66], [28, -24], [14, -66]], '#ffffff', 4, P.ink);
      g.restore();
      // Rising green-crimson siphon orbs
      for (const [ox, oy, r] of [[42, 46, 11], [218, 42, 13], [52, 146, 9], [212, 152, 10]]) {
        g.beginPath(); g.arc(ox, oy, r, 0, Math.PI * 2); inkStroke(g, P.pop, 3.5, P.ink);
      }
      break;
    }

    case 'double_tap': {
      g.fillStyle = '#112622'; g.fillRect(0, 0, 260, 195);
      drawHalftone(g, 0, 0, 260, 195, 'rgba(46,196,166,0.26)', 10, 2.5, 'top');
      // Brass ammo chevrons behind
      drawStarburst(g, 130, 96, 10, 82, 52, P.mid, P.ink, 4);
      // Twin Jungle-Taped Curved Extended Magazines!
      g.save();
      g.translate(130, 102); g.rotate(-0.18);
      // Left curved mag
      g.beginPath(); g.roundRect(-48, -66, 38, 132, 6); inkStroke(g, '#27303b', 4.5, P.ink);
      // Right curved mag (flipped)
      g.beginPath(); g.roundRect(8, -62, 38, 132, 6); inkStroke(g, '#394654', 4.5, P.ink);
      // Brass rounds visible at top of mags
      for (const bx of [-42, -30, -18, 14, 26, 38]) {
        g.beginPath(); g.roundRect(bx, -78, 9, 18, 3); inkStroke(g, P.pop, 3, P.ink);
      }
      // Bold yellow tactical tape wrapping both magazines together!
      g.beginPath(); g.roundRect(-54, -22, 106, 44, 4); inkStroke(g, P.pop, 4.5, P.ink);
      g.beginPath(); g.moveTo(-52, -4); g.lineTo(50, -4); g.moveTo(-52, 10); g.lineTo(50, 10);
      g.strokeStyle = P.ink; g.lineWidth = 3; g.stroke();
      // "+60%" stencil stamp on tape
      g.font = '900 22px "Barlow Condensed", "Impact", sans-serif';
      g.fillStyle = P.ink; g.textAlign = 'center'; g.fillText('2X MAG', 0, 7);
      g.restore();
      break;
    }

    case 'blitz_slide': {
      // Slanted kinetic teal & orange skate/parkour zine aesthetic
      g.fillStyle = '#0e2426'; g.fillRect(0, 0, 260, 195);
      // Diagonal speed stripes
      g.beginPath(); g.moveTo(0, 155); g.lineTo(260, 62); g.lineTo(260, 195); g.lineTo(0, 195); g.closePath();
      inkStroke(g, P.mid, 4, P.ink);
      g.beginPath(); g.moveTo(0, 178); g.lineTo(260, 96); g.lineTo(260, 122); g.lineTo(0, 195); g.closePath();
      g.fillStyle = P.pop; g.fill();
      // Stylized Parkour Runner mid-crouch-slide silhouette!
      g.save();
      g.translate(128, 98); g.rotate(-0.22);
      // Head/helmet
      g.beginPath(); g.arc(-26, -42, 16, 0, Math.PI * 2); inkStroke(g, '#f5efe2', 4, P.ink);
      g.beginPath(); g.rect(-22, -46, 16, 8); inkStroke(g, P.pop, 2.5, P.ink);
      // Leaning torso & trailing arm
      drawBolt(g, [[-34, -26], [8, -22], [18, 12], [-28, 16]], '#1c2430', 4.5, P.ink);
      // Forward sliding leg
      drawBolt(g, [[8, 6], [76, 18], [72, 34], [2, 22]], '#f5efe2', 4.5, P.ink);
      // Bent knee-pad
      drawBolt(g, [[-22, 12], [18, 36], [-18, 42], [-42, 24]], P.mid, 4, P.ink);
      g.restore();
      // Friction sparks spraying behind sliding knee!
      for (const [sx, sy, sr] of [[64, 154, 18], [40, 162, 12], [90, 148, 11]]) {
        drawStarburst(g, sx, sy, 7, sr, sr * 0.4, '#ffe14d', P.ink, 2.5);
      }
      break;
    }

    case 'triple_jump': {
      // Crisp sky-cobalt vertical climb with 3 stacked shockwave rings!
      g.fillStyle = '#132445'; g.fillRect(0, 0, 260, 195);
      drawHalftone(g, 0, 0, 260, 195, 'rgba(58,134,255,0.34)', 10, 2.6, 'bottom');
      // Stylized graphic comic clouds
      const cloud = (cx, cy, sc) => {
        g.beginPath();
        g.arc(cx - 22 * sc, cy, 16 * sc, 0, Math.PI * 2);
        g.arc(cx, cy - 10 * sc, 22 * sc, 0, Math.PI * 2);
        g.arc(cx + 24 * sc, cy, 16 * sc, 0, Math.PI * 2);
        g.rect(cx - 24 * sc, cy - 2 * sc, 48 * sc, 18 * sc);
        inkStroke(g, '#f5efe2', 3.5, P.ink);
      };
      cloud(44, 154, 0.85);
      cloud(218, 62, 0.78);
      // 3 stacked jump-pad air rings (1, 2, 3!)
      for (let i = 0; i < 3; i++) {
        const y = 154 - i * 40;
        const rx = 58 - i * 8;
        g.beginPath(); g.ellipse(130, y, rx, 13, 0, 0, Math.PI * 2);
        inkStroke(g, i === 2 ? P.pop : P.mid, 4, P.ink);
      }
      // Giant soaring triple-chevron rocket arrow straight up!
      for (let i = 0; i < 3; i++) {
        const y = 126 - i * 38;
        drawBolt(g, [[130, y - 28], [166, y + 2], [148, y + 2], [130, y - 12], [112, y + 2], [94, y + 2]],
          i === 2 ? P.pop : '#ffffff', 4, P.ink);
      }
      break;
    }

    case 'spec_surge': {
      // BO3/BO4 Zombies Element-115 Energy Core Skull + Crackling Tesla Spikes
      drawSunburst(g, 130, 98, 190, 14, '#7d4414', '#21150a');
      drawHalftone(g, 0, 0, 260, 195, 'rgba(94,255,161,0.18)', 10, 2.2, 'top');
      // Crackling neon emerald/amber lightning arcs left & right
      drawBolt(g, [[22, 48], [66, 74], [48, 92], [86, 114], [42, 108], [58, 86], [14, 68]], P.pop, 3.5, P.ink);
      drawBolt(g, [[238, 48], [194, 74], [212, 92], [174, 114], [218, 108], [202, 86], [246, 68]], P.pop, 3.5, P.ink);
      // Glowing 115 Halo Starburst
      drawStarburst(g, 130, 96, 12, 74, 46, P.mid, P.ink, 4);
      // Iconic Nan Sapwe / Element 115 Skull
      g.beginPath();
      g.arc(130, 82, 42, Math.PI * 0.85, Math.PI * 2.15);
      g.lineTo(156, 136); g.lineTo(104, 136); g.closePath();
      inkStroke(g, '#f0e6cf', 4.5, P.ink);
      // Glowing Element-115 emerald eye sockets
      g.beginPath(); g.ellipse(114, 86, 11, 13, -0.15, 0, Math.PI * 2); inkStroke(g, P.pop, 3.5, P.ink);
      g.beginPath(); g.ellipse(146, 86, 11, 13, 0.15, 0, Math.PI * 2); inkStroke(g, P.pop, 3.5, P.ink);
      // Teeth slits
      for (let x = 114; x <= 146; x += 10) {
        g.beginPath(); g.moveTo(x, 120); g.lineTo(x, 136); g.strokeStyle = P.ink; g.lineWidth = 3; g.stroke();
      }
      // Crown jewel shard
      drawBolt(g, [[130, 24], [142, 48], [130, 62], [118, 48]], P.pop, 3.5, P.ink);
      break;
    }

    case 'recoil_jet': {
      // Backblast Jets: Double-barrel shotgun firing downward as a comic jetpack!
      drawSunburst(g, 130, 150, 210, 14, P.mid, '#5e1d0b');
      drawHalftone(g, 0, 0, 260, 195, 'rgba(14,16,21,0.32)', 9, 2.4, 'top');
      // Blazing thrust plume blasting downward
      drawBolt(g, [[82, 118], [52, 192], [102, 166], [130, 194], [158, 166], [208, 192], [178, 118]], P.pop, 4.5, P.ink);
      drawBolt(g, [[104, 118], [88, 168], [130, 152], [172, 168], [156, 118]], '#ffffff', 3.5, P.ink);
      // Upward propulsion chevrons on sides
      for (const [cx, cy] of [[42, 74], [218, 74]]) {
        drawBolt(g, [[cx, cy - 28], [cx + 22, cy - 2], [cx + 10, cy - 2], [cx, cy - 14], [cx - 10, cy - 2], [cx - 22, cy - 2]], P.pop, 3.5, P.ink);
      }
      // Twin inverted thruster barrels pointing straight down
      g.beginPath(); g.roundRect(92, 26, 32, 92, 6); inkStroke(g, '#2d3748', 4.5, P.ink);
      g.beginPath(); g.roundRect(136, 26, 32, 92, 6); inkStroke(g, '#2d3748', 4.5, P.ink);
      g.beginPath(); g.roundRect(84, 52, 92, 26, 4); inkStroke(g, P.mid, 4, P.ink);
      g.beginPath(); g.roundRect(88, 102, 84, 18, 4); inkStroke(g, '#e4edf7', 4, P.ink);
      drawStarburst(g, 130, 126, 9, 34, 15, '#ffffff', P.ink, 3);
      break;
    }

    case 'heavy_anchor': {
      // Iron Stance: Massive bolted industrial steel anchor & shockwave damper plate!
      g.fillStyle = '#151c26'; g.fillRect(0, 0, 260, 195);
      drawHazardStripes(g, 0, 160, 260, 35, '#5a7088', '#0e1015', 16);
      drawHalftone(g, 0, 0, 260, 160, 'rgba(184,216,240,0.18)', 10, 2.4, 'top');
      // Heavy steel anchor silhouette locked into the ground
      g.beginPath(); g.arc(130, 42, 22, 0, Math.PI * 2); inkStroke(g, P.pop, 4.5, P.ink);
      g.beginPath(); g.arc(130, 42, 10, 0, Math.PI * 2); inkStroke(g, '#151c26', 3.5, P.ink);
      // Crossbar & shaft
      g.beginPath(); g.roundRect(80, 62, 100, 18, 4); inkStroke(g, '#d8e3ee', 4.5, P.ink);
      g.beginPath(); g.roundRect(118, 56, 24, 96, 4); inkStroke(g, '#9fb5ca', 4.5, P.ink);
      // Twin curved flukes gripping steel floor
      drawBolt(g, [
        [52, 114], [74, 104], [84, 136], [130, 148], [176, 136], [186, 104], [208, 114],
        [192, 158], [130, 174], [68, 158],
      ], '#e6eef7', 4.5, P.ink);
      // Zero-recoil crosshair locked dead-center
      g.beginPath(); g.arc(130, 106, 28, 0, Math.PI * 2);
      g.strokeStyle = P.pop; g.lineWidth = 4; g.stroke();
      g.beginPath(); g.moveTo(92, 106); g.lineTo(168, 106); g.moveTo(130, 68); g.lineTo(130, 144);
      g.strokeStyle = P.pop; g.lineWidth = 3; g.stroke();
      break;
    }

    case 'berserker': {
      // Bloodlust: Feral crimson comic oni-visor mask with blazing gold eyes & slash marks!
      drawSunburst(g, 130, 96, 200, 16, P.mid, '#380913');
      // 3 diagonal comic claw slashes across background
      for (let i = 0; i < 3; i++) {
        const ox = 28 + i * 26;
        drawBolt(g, [[ox, 16], [ox + 20, 16], [ox + 150, 178], [ox + 126, 178]], 'rgba(14,16,21,0.55)', 0);
      }
      // Jagged Oni / Berserker Combat Mask
      drawBolt(g, [
        [130, 22], [190, 48], [196, 112], [166, 166], [130, 178], [94, 166], [64, 112], [70, 48],
      ], '#1b1d26', 5, P.ink);
      // Sharp crimson horn crests
      drawBolt(g, [[74, 58], [40, 18], [98, 40]], P.mid, 4.5, P.ink);
      drawBolt(g, [[186, 58], [220, 18], [162, 40]], P.mid, 4.5, P.ink);
      // Blazing angry angled eyes
      drawBolt(g, [[82, 74], [122, 88], [116, 104], [80, 94]], P.pop, 3.5, P.ink);
      drawBolt(g, [[178, 74], [138, 88], [144, 104], [180, 94]], P.pop, 3.5, P.ink);
      // Fanged respirator grin
      g.beginPath(); g.roundRect(92, 122, 76, 30, 6); inkStroke(g, P.mid, 4, P.ink);
      for (const fx of [100, 118, 136, 154]) {
        drawBolt(g, [[fx, 122], [fx + 6, 142], [fx + 12, 122]], '#ffffff', 2.5, P.ink);
      }
      break;
    }

    case 'slingshot': {
      // Apex Sling: Curved high-G grapple pendulum swing arc whipping past a skyscraper!
      g.fillStyle = '#0d221e'; g.fillRect(0, 0, 260, 195);
      drawHalftone(g, 0, 0, 260, 195, 'rgba(46,201,155,0.28)', 10, 2.5, 'bottom');
      // Sweeping pendulum swing arc trail!
      g.beginPath();
      g.arc(196, 36, 146, Math.PI * 0.56, Math.PI * 0.96);
      g.strokeStyle = P.ink; g.lineWidth = 22; g.lineCap = 'round'; g.stroke();
      g.strokeStyle = P.pop; g.lineWidth = 12; g.stroke();
      g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.stroke();
      // Taut diagonal tether line from anchor (196, 36) to swinging runner (86, 134)
      g.beginPath(); g.moveTo(196, 36); g.lineTo(86, 134);
      g.strokeStyle = P.ink; g.lineWidth = 10; g.stroke();
      g.strokeStyle = P.mid; g.lineWidth = 5; g.stroke();
      // Anchor claw & impact starburst top-right
      drawStarburst(g, 196, 36, 8, 28, 12, P.pop, P.ink, 3.5);
      g.beginPath(); g.arc(196, 36, 11, 0, Math.PI * 2); inkStroke(g, '#ffffff', 3.5, P.ink);
      // Stylized launching arrowhead runner riding the arc!
      g.save();
      g.translate(86, 134); g.rotate(-0.62);
      drawBolt(g, [[40, 0], [-24, -22], [-10, 0], [-24, 22]], '#f5efe2', 4.5, P.ink);
      drawBolt(g, [[24, 0], [-14, -12], [-6, 0], [-14, 12]], P.mid, 2.5, P.ink);
      g.restore();
      break;
    }

    // ==================== 6 ARENA MUTATOR CARDS ====================
    case 'arena_lowgrav': {
      // Zero-G District: Skyscrapers torn loose & floating upside down in space!
      g.fillStyle = '#091224'; g.fillRect(0, 0, 260, 195);
      drawHalftone(g, 0, 0, 260, 195, 'rgba(59,130,255,0.32)', 10, 2.5, 'top');
      // Big cyan gravity field rings
      for (const r of [84, 58]) {
        g.beginPath(); g.ellipse(130, 102, r, r * 0.34, -0.14, 0, Math.PI * 2);
        g.strokeStyle = P.pop; g.lineWidth = 4; g.stroke();
      }
      // Tilted floating skyscrapers!
      const bldg = (x, y, w, h, rot, col) => {
        g.save(); g.translate(x, y); g.rotate(rot);
        g.beginPath(); g.rect(-w / 2, -h / 2, w, h); inkStroke(g, col, 4, P.ink);
        g.fillStyle = P.pop;
        for (let wy = -h / 2 + 10; wy < h / 2 - 10; wy += 16) {
          g.fillRect(-w / 2 + 7, wy, w * 0.32, 8);
          g.fillRect(w * 0.1, wy, w * 0.32, 8);
        }
        g.restore();
      };
      bldg(62, 104, 48, 106, -0.26, '#233554');
      bldg(134, 86, 52, 118, 0.14, '#2d4b7a');
      bldg(206, 112, 44, 96, -0.34, '#1b2c47');
      // Floating concrete debris blocks
      for (const [dx, dy, s] of [[34, 34, 14], [190, 32, 16], [102, 164, 12], [234, 158, 12]]) {
        g.save(); g.translate(dx, dy); g.rotate(0.5);
        g.beginPath(); g.rect(-s / 2, -s / 2, s, s); inkStroke(g, '#e9f542', 3, P.ink);
        g.restore();
      }
      break;
    }

    case 'arena_storm': {
      // Storm Blackout: Pitch-black city skyline split by electric lightning!
      g.fillStyle = '#0c0f1f'; g.fillRect(0, 0, 260, 195);
      // Slashing diagonal storm rain
      g.strokeStyle = 'rgba(130, 155, 255, 0.35)'; g.lineWidth = 2;
      for (let i = -40; i < 290; i += 16) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i - 45, 195); g.stroke();
      }
      // Brooding dark clouds top
      for (const [cx, cy, r] of [[40, 22, 44], [116, 16, 52], [198, 22, 48], [248, 26, 36]]) {
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); inkStroke(g, '#283052', 3.5, P.ink);
      }
      // Silhouetted city skyline at bottom
      const towers = [[0, 112, 42], [40, 92, 36], [74, 126, 32], [104, 82, 44], [146, 116, 34], [178, 96, 40], [216, 118, 46]];
      for (const [tx, ty, tw] of towers) {
        g.beginPath(); g.rect(tx, ty, tw, 195 - ty); inkStroke(g, '#161b2e', 3.5, P.ink);
      }
      // Massive forked neon-yellow lightning bolt splitting the sky!
      drawBolt(g, [
        [146, 14], [110, 74], [136, 74], [94, 148], [162, 62], [136, 62], [174, 14],
      ], P.pop, 4, P.ink);
      drawBolt(g, [[114, 108], [62, 138], [88, 128]], '#ffffff', 3, P.ink);
      drawStarburst(g, 94, 148, 8, 28, 11, '#ffffff', P.ink, 3);
      break;
    }

    case 'arena_ricochet': {
      // Pinball Alley: Bumper rings + criss-crossing laser trajectories!
      g.fillStyle = '#1c1408'; g.fillRect(0, 0, 260, 195);
      drawHazardStripes(g, 0, 0, 260, 24, '#f5b027', '#0e1015', 14);
      drawHazardStripes(g, 0, 171, 260, 24, '#f5b027', '#0e1015', 14);
      // Criss-crossing glowing gold/red bounce laser lines
      const lines = [
        [14, 166, 74, 62, 186, 124, 244, 34],
        [244, 158, 146, 58, 48, 126, 18, 36],
      ];
      for (const pts of lines) {
        g.beginPath();
        for (let i = 0; i < pts.length; i += 2) {
          if (i === 0) g.moveTo(pts[i], pts[i + 1]);
          else g.lineTo(pts[i], pts[i + 1]);
        }
        g.strokeStyle = P.ink; g.lineWidth = 10; g.stroke();
        g.strokeStyle = '#ff5252'; g.lineWidth = 5; g.stroke();
        g.strokeStyle = '#fff59d'; g.lineWidth = 2; g.stroke();
      }
      // 3 Bold Pop-Art Pinball Bumpers
      for (const [bx, by, r, col] of [[74, 62, 26, '#f5b027'], [186, 124, 28, '#ff4757'], [146, 58, 22, '#38d9a9']]) {
        g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); inkStroke(g, '#f5efe2', 4.5, P.ink);
        g.beginPath(); g.arc(bx, by, r * 0.65, 0, Math.PI * 2); inkStroke(g, col, 3.5, P.ink);
        drawStarburst(g, bx, by, 5, r * 0.42, r * 0.2, '#ffffff', P.ink, 2);
      }
      break;
    }

    case 'arena_turbo': {
      // Hyper Overdrive: Perspective warp tunnel + blazing boost chevrons!
      drawSunburst(g, 130, 98, 200, 18, '#ff3b47', '#380b12');
      // Perspective city corridor rectangles receding to center
      for (let i = 0; i < 4; i++) {
        const inset = i * 24;
        g.beginPath();
        g.rect(inset, inset * 0.72, 260 - inset * 2, 195 - inset * 1.44);
        g.strokeStyle = i === 3 ? P.pop : 'rgba(255,229,59,0.55)';
        g.lineWidth = 3.5; g.stroke();
      }
      // Giant flaming double forward-chevron speed symbol!
      drawBolt(g, [[46, 36], [122, 98], [46, 160], [88, 160], [164, 98], [88, 36]], P.pop, 5, P.ink);
      drawBolt(g, [[122, 36], [198, 98], [122, 160], [164, 160], [240, 98], [164, 36]], '#ffffff', 5, P.ink);
      break;
    }

    case 'arena_kickback': {
      // Newton Chaos: Equal-and-opposite twin cannon blast shockwaves blasting apart!
      drawSunburst(g, 130, 98, 200, 16, P.mid, '#381506');
      drawStarburst(g, 130, 98, 12, 76, 42, P.pop, P.ink, 4.5);
      // Giant opposing action/reaction arrows bursting left & right!
      drawBolt(g, [[16, 98], [76, 48], [76, 76], [122, 76], [122, 120], [76, 120], [76, 148]], '#ffffff', 4.5, P.ink);
      drawBolt(g, [[244, 98], [184, 48], [184, 76], [138, 76], [138, 120], [184, 120], [184, 148]], '#ff3b47', 4.5, P.ink);
      // Center atomic impulse core
      g.beginPath(); g.arc(130, 98, 22, 0, Math.PI * 2); inkStroke(g, '#14171f', 4.5, P.ink);
      g.beginPath(); g.arc(130, 98, 10, 0, Math.PI * 2); inkStroke(g, P.pop, 3, P.ink);
      break;
    }

    case 'arena_titan': {
      // Heavy Metal: Armored titan steel fortress skyline + massive downward gravity chevron!
      g.fillStyle = '#0e182b'; g.fillRect(0, 0, 260, 195);
      drawHazardStripes(g, 0, 0, 260, 22, P.pop, '#0e1015', 14);
      drawHalftone(g, 0, 22, 260, 173, 'rgba(75,131,217,0.32)', 10, 2.5, 'bottom');
      // Armored steel hexagon core shield
      drawBolt(g, [[130, 32], [202, 66], [202, 134], [130, 174], [58, 134], [58, 66]], '#263957', 5, P.ink);
      drawBolt(g, [[130, 48], [186, 74], [186, 126], [130, 158], [74, 126], [74, 74]], P.mid, 4, P.ink);
      // Bold glowing '+50% HP' steel cross & twin gravity bars
      g.beginPath(); g.rect(116, 70, 28, 68); g.rect(96, 90, 68, 28); inkStroke(g, P.pop, 4, P.ink);
      for (const [rx, ry] of [[86, 78], [174, 78], [86, 124], [174, 124]]) {
        g.beginPath(); g.arc(rx, ry, 5, 0, Math.PI * 2); inkStroke(g, '#ffffff', 2.5, P.ink);
      }
      break;
    }

    default: {
      drawSunburst(g, 130, 98, 180, 12, P.mid, P.bg);
      drawStarburst(g, 130, 98, 8, 55, 28, P.pop, P.ink, 4);
      break;
    }
  }

  // Subtle corner comic print registration frame inside the illustration window
  g.strokeStyle = P.ink;
  g.lineWidth = 5;
  g.strokeRect(2.5, 2.5, 255, 190);
}

// ---------- Public API 1: Cached Data URL for 2D Draft & HUD Card Art ----------
export function getCardArtUrl(cardId) {
  if (ART_CACHE.has(cardId)) return ART_CACHE.get(cardId);
  const c = document.createElement('canvas');
  c.width = 260;
  c.height = 195;
  const g = c.getContext('2d');
  const P = PALETTES[cardId] || PALETTES.glass_cannon;
  drawIllustration(g, cardId, P);
  const url = c.toDataURL('image/png');
  ART_CACHE.set(cardId, url);
  return url;
}

// ---------- Public API 2: Full Collectible Shard Card Canvas (for 3D In-Game Card Break!) ----------
export function paintFullShardCard(g, card, W = 320, H = 460) {
  const id = card?.id || 'glass_cannon';
  const P = PALETTES[id] || PALETTES.glass_cannon;
  const isArena = !!card?.arena;

  g.save();
  // Outer cardstock: cream bone for personal cards, acid-yellow/obsidian foil for Arena Mutators
  g.fillStyle = isArena ? '#11141c' : P.paper;
  g.fillRect(0, 0, W, H);

  // Thick comic ink border
  g.strokeStyle = isArena ? '#e9f542' : P.ink;
  g.lineWidth = 10;
  g.strokeRect(5, 5, W - 10, H - 10);

  // Top header strip (Index # + Tag)
  g.fillStyle = isArena ? '#e9f542' : P.ink;
  g.fillRect(14, 14, W - 28, 34);
  g.font = '900 18px "Barlow Condensed", "Impact", "Segoe UI", sans-serif';
  g.textAlign = 'left';
  g.fillStyle = isArena ? '#0e1015' : P.paper;
  g.fillText(`#${cardNumber(id)}  //  ${card?.tag || 'SHARD'}`, 24, 37);

  // Artwork window (scaled cleanly from 260x195)
  const artX = 14, artY = 54, artW = W - 28, artH = 212;
  g.save();
  g.translate(artX, artY);
  g.scale(artW / 260, artH / 195);
  drawIllustration(g, id, P);
  g.restore();

  // Tilted comic title ribbon overlapping bottom edge of illustration!
  g.save();
  g.translate(W / 2, artY + artH + 4);
  g.rotate(-0.025);
  g.fillStyle = P.ink;
  g.fillRect(-W * 0.45 + 4, -22 + 4, W * 0.9, 44);
  g.fillStyle = isArena ? '#e9f542' : P.mid;
  g.fillRect(-W * 0.45, -22, W * 0.9, 44);
  g.strokeStyle = P.ink;
  g.lineWidth = 4;
  g.strokeRect(-W * 0.45, -22, W * 0.9, 44);
  g.font = '900 26px "Barlow Condensed", "Impact", "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.fillStyle = isArena ? '#0e1015' : '#ffffff';
  g.fillText(String(card?.name || 'SHARD CARD').slice(0, 18), 0, 9);
  g.restore();

  // Buff & Debuff printed stat blocks
  const drawStat = (y, label, text, bg, accent) => {
    g.fillStyle = bg;
    g.fillRect(18, y, W - 36, 60);
    g.fillStyle = accent;
    g.fillRect(18, y, 8, 60);
    g.strokeStyle = P.ink;
    g.lineWidth = 3;
    g.strokeRect(18, y, W - 36, 60);
    g.textAlign = 'left';
    g.font = '900 13px "JetBrains Mono", "Consolas", monospace';
    g.fillStyle = accent;
    g.fillText(label, 34, y + 20);
    g.font = '800 16px "Barlow Condensed", "Segoe UI", sans-serif';
    g.fillStyle = isArena ? '#f5efe2' : '#111318';
    const clean = String(text || '');
    g.fillText(clean.length > 29 ? clean.slice(0, 28) + '…' : clean, 34, y + 44);
  };

  drawStat(302, '+ BUFF', card?.buff, isArena ? '#172620' : '#dcf7e9', '#1ca866');
  drawStat(372, '− DEBUFF', card?.debuff, isArena ? '#29151a' : '#fce0e4', '#e03b4f');

  // Subtle vertical snap score-line down center so the 3D snap reads crisply!
  g.strokeStyle = isArena ? 'rgba(233,245,66,0.4)' : 'rgba(14,16,21,0.22)';
  g.lineWidth = 2;
  g.setLineDash([8, 6]);
  g.beginPath();
  g.moveTo(W / 2, 14);
  g.lineTo(W / 2, H - 14);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}
