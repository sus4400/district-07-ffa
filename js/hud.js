// HUD — all DOM manipulation lives here; main.js only calls these methods.
import { CHARACTERS } from './characters.js';
import { PRIMARY_WEAPONS, WEAPONS } from '../shared/ballistics.js';
import { CARDS, PERSONAL_CARDS, ARENA_CARDS, CARD_MAP, MAX_CARDS } from '../shared/cards.js';
import { SPEC_MAP } from '../shared/specialists.js';
import { EXTENT, districtAt } from '../shared/citylayout.js';
import { getCardArtUrl, cardNumber } from './cardart.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function randomCallsign() {
  return 'RUNNER-' + Math.floor(100 + Math.random() * 900);
}

export class Hud {
  constructor({
    onSelect, onSelectWeapon, onToggleSpecialist, onDeploy, onToggleMute, onToggleMusic, onToggleView, onTogglePT, onMapPing,
    onOpenDraft, onCloseDraft, onPickCard, onPickArenaCard, onRemoveCard, onRerollDraft, onToggleBrowseAll,
    onOpenSettings, onCloseSettings, onSettingChange, onResetSettings,
  }) {
    this.onSelect = onSelect;
    this.onSelectWeapon = onSelectWeapon;
    this.onToggleSpecialist = onToggleSpecialist;
    this.onDeploy = onDeploy;
    this.onToggleMute = onToggleMute;
    this.onToggleMusic = onToggleMusic;
    this.onToggleView = onToggleView;
    this.onTogglePT = onTogglePT;
    this.onMapPing = onMapPing;
    this.onOpenDraft = onOpenDraft;
    this.onCloseDraft = onCloseDraft;
    this.onPickCard = onPickCard;
    this.onPickArenaCard = onPickArenaCard;
    this.onRemoveCard = onRemoveCard;
    this.onRerollDraft = onRerollDraft;
    this.onToggleBrowseAll = onToggleBrowseAll;
    this.onOpenSettings = onOpenSettings;
    this.onCloseSettings = onCloseSettings;
    this.onSettingChange = onSettingChange;
    this.onResetSettings = onResetSettings;

    this.buttons = [0, 1, 2, 3].map((i) => $('btn' + i));
    this.status = $('status');
    this.myPingEl = $('myPing');
    this.activeName = $('activeName');
    this.moveTag = $('moveTag');
    this.hpNum = $('hpNum');
    this.hpFill = $('hpFill');
    this.ammoBig = $('ammoBig');
    this.reloadTag = $('reloadTag');
    this.weaponSlots = {};
    this.weaponBars = {};
    this.weaponAmmos = {};
    for (const w of PRIMARY_WEAPONS) {
      this.weaponSlots[w] = $('wSlot_' + w);
      this.weaponBars[w] = $('cd_' + w);
      this.weaponAmmos[w] = $('am_' + w);
      this.weaponSlots[w]?.addEventListener('click', () => {
        this.onSelectWeapon?.(w);
        this.weaponSlots[w].blur();
      });
    }
    this.weaponAmmos.rocket = $('am_rocket');
    this.cdRocket = $('cdRocket');
    this.wRocket = $('wRocket');
    this.specSlot = $('specSlot');
    this.specName = $('specName');
    this.specKey = $('specKey');
    this.specDesc = $('specDesc');
    this.specBar = $('specBar');
    this.specSlot?.addEventListener('click', () => {
      this.onToggleSpecialist?.();
      this.specSlot.blur();
    });
    this.grapEl = $('grappleTag');
    this.crosshairEl = $('crosshair');
    this.aimPromptEl = $('aimPrompt');
    this.dmgPopsEl = $('dmgPops');
    this.chargeWrap = $('chargeWrap');
    this.chargeFill = $('chargeFill');
    this.chargeLbl = $('chargeLbl');
    this.toastEl = $('toast');
    this.pingLayer = $('pingLayer');
    this.dmgIndEl = $('dmgInd');
    this.hillHud = $('hillHud');
    this.hillArea = $('hillArea');
    this.hillName = $('hillName');
    this.hillTimer = $('hillTimer');
    this.hillState = $('hillState');
    this.hillFill = $('hillFill');
    this.hillWp = $('hillWp');
    this.hillDist = $('hillDist');
    this.minimap = $('minimap');
    this.mapZoneEl = document.querySelector('#minimapWrap .mhead span:first-child');
    this.mapCtx = this.minimap ? this.minimap.getContext('2d') : null;
    this.helpBtn = $('helpBtn');
    this.helpBox = $('helpBox');
    this.muteBtn = $('muteBtn');
    this.bgmBtn = $('bgmBtn');
    this.setBtn = $('setBtn');
    this.viewBtn = $('viewBtn');
    this.ptBtn = $('ptBtn');
    this.ptSplitLbl = $('ptSplitLbl');
    this.medalStack = $('medalStack');
    this.parryPill = $('parryPill');
    this.parryLbl = $('parryLbl');
    this.parryBar = $('parryBar');
    this.mirrorPill = $('mirrorPill');
    this.mirrorLbl = $('mirrorLbl');
    this.mirrorBar = $('mirrorBar');
    this.settingsModal = $('settingsModal');
    this.setCloseBtn = $('setCloseBtn');
    this.setDoneBtn = $('setDoneBtn');
    this.setResetBtn = $('setResetBtn');
    this.setSens = $('setSens');
    this.setSensVal = $('setSensVal');
    this.setFov = $('setFov');
    this.setFovVal = $('setFovVal');
    this.setBgmVol = $('setBgmVol');
    this.setBgmVolVal = $('setBgmVolVal');
    this.setAaVal = $('setAaVal');
    this.setAaOn = $('setAaOn');
    this.setAaOff = $('setAaOff');
    this.setPtVal = $('setPtVal');
    this.setPtOn = $('setPtOn');
    this.setPtSplit = $('setPtSplit');
    this.setPtOff = $('setPtOff');
    this.cardsBtn = $('cardsBtn');
    this.activeCardsEl = $('activeCards');
    this.draftEl = $('draft');
    this.draftStage = $('draftStage');
    this.draftGrid = $('draftGrid');
    this.draftSlots = $('draftSlots');
    this.draftStats = $('draftStats');
    this.arenaSection = $('arenaSection');
    this.arenaRow = $('arenaRow');
    this.arenaBanner = $('arenaBanner');
    this.abName = $('abName');
    this.abSub = $('abSub');
    this.shardLayer = $('shardLayer');
    this.rerollBtn = $('rerollBtn');
    this.browseAllBtn = $('browseAllBtn');
    this.playDraftBtn = $('playDraftBtn');
    this.statK = $('statK');
    this.statD = $('statD');
    this.statS = $('statS');
    this.boardRows = $('boardRows');
    this.boardCount = $('boardCount');
    this.feedEl = $('feed');
    this.hurtEl = $('hurt');
    this.lowhpEl = $('lowhp');
    this.hitEl = $('hitmarker');
    this.deathEl = $('death');
    this.deathBy = $('deathBy');
    this.respawnNum = $('respawnNum');
    this.startEl = $('start');
    this.startMsg = $('startMsg');
    this.nameInput = $('nameInput');
    this.deployBtn = $('deployBtn');

    this.buttons.forEach((btn, i) => btn.addEventListener('click', () => {
      this.onSelect?.(i);
      btn.blur();
    }));

    this.helpBtn?.addEventListener('click', () => {
      this.toggleHelp();
      this.helpBtn.blur();
    });
    this.muteBtn?.addEventListener('click', () => {
      if (this.onToggleMute) this.setMuted(this.onToggleMute());
      this.muteBtn.blur();
    });
    this.bgmBtn?.addEventListener('click', () => {
      if (this.onToggleMusic) this.setMusicMuted(this.onToggleMusic());
      this.bgmBtn.blur();
    });
    this.setBtn?.addEventListener('click', () => {
      this.onOpenSettings?.();
      this.setBtn.blur();
    });
    this.setCloseBtn?.addEventListener('click', () => this.onCloseSettings?.());
    this.setDoneBtn?.addEventListener('click', () => this.onCloseSettings?.());
    this.setResetBtn?.addEventListener('click', () => this.onResetSettings?.());
    this.setSens?.addEventListener('input', () => this.onSettingChange?.({ sens: Number(this.setSens.value) }));
    this.setFov?.addEventListener('input', () => this.onSettingChange?.({ fov: Number(this.setFov.value) }));
    this.setBgmVol?.addEventListener('input', () => this.onSettingChange?.({ bgmVol: Number(this.setBgmVol.value) / 100 }));
    this.setAaOn?.addEventListener('click', () => this.onSettingChange?.({ aimAssist: true }));
    this.setAaOff?.addEventListener('click', () => this.onSettingChange?.({ aimAssist: false }));
    this.setPtOn?.addEventListener('click', () => this.onSettingChange?.({ ptDefault: 'on' }));
    this.setPtSplit?.addEventListener('click', () => this.onSettingChange?.({ ptDefault: 'split' }));
    this.setPtOff?.addEventListener('click', () => this.onSettingChange?.({ ptDefault: 'off' }));
    this.viewBtn?.addEventListener('click', () => {
      this.onToggleView?.();
      this.viewBtn.blur();
    });
    this.ptBtn?.addEventListener('click', () => {
      this.onTogglePT?.();
      this.ptBtn.blur();
    });
    this.cardsBtn?.addEventListener('click', () => {
      this.onOpenDraft?.();
      this.cardsBtn.blur();
    });
    this.rerollBtn?.addEventListener('click', () => {
      this.onRerollDraft?.();
      this.rerollBtn.blur();
    });
    this.browseAllBtn?.addEventListener('click', () => {
      this.onToggleBrowseAll?.();
      this.browseAllBtn.blur();
    });
    this.playDraftBtn?.addEventListener('click', () => {
      this.onCloseDraft?.();
      this.playDraftBtn.blur();
    });
    // Clicking the tactical minimap drops a world/map ping at that street/roof coordinate!
    this.minimap?.addEventListener('click', (e) => {
      const rect = this.minimap.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const nz = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      const wx = nx * (EXTENT / 2);
      const wz = nz * (EXTENT / 2);
      this.onMapPing?.(wx, wz);
    });

    let saved = '';
    try { saved = localStorage.getItem('neon-name') || ''; } catch {}
    this.nameInput.value = saved || randomCallsign();
    const deploy = () => {
      let name = this.nameInput.value.trim().toUpperCase().replace(/[^A-Z0-9_\- ]/g, '').slice(0, 16);
      if (!name) name = randomCallsign();
      this.nameInput.value = name;
      try { localStorage.setItem('neon-name', name); } catch {}
      this.hideStart();
      this.onDeploy?.(name);
    };
    this.deployBtn.addEventListener('click', deploy);
    this.nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') deploy(); e.stopPropagation(); });

    this._last = {};
    this._activePrimary = 'gun';
    this._activeLabel = '';
    this._hurtTimer = 0;
    this._kickTimer = 0;
    this._toastTimer = 0;
    this._boardAt = 0;
    this._mapAt = 0;
    this._pingHudAt = 0;

    // Persistent pool of 6 Directional Damage Indicator arcs (zero per-hit DOM leaks!)
    this._dmgArcs = [];
    this._dmgArcCur = 0;
    if (this.dmgIndEl) {
      const NS = 'http://www.w3.org/2000/svg';
      for (let i = 0; i < 6; i++) {
        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '0 0 200 200');
        svg.setAttribute('class', 'dmg-arc');
        svg.innerHTML =
          '<path class="arc-main" d="M 66 24 A 84 84 0 0 1 134 24" />' +
          '<path class="arc-core" d="M 74 22 A 84 84 0 0 1 126 22" />' +
          '<polygon class="arc-tip" points="93,18 100,4 107,18" />';
        this.dmgIndEl.appendChild(svg);
        this._dmgArcs.push({ el: svg, ox: 0, oz: 0, life: 0, maxLife: 1.05, bounced: false });
      }
    }
  }

  addDamageArc(ox, oz, bounced = false, dmg = 12) {
    if (!this._dmgArcs.length || !Number.isFinite(ox) || !Number.isFinite(oz)) return;
    const slot = this._dmgArcs[this._dmgArcCur++ % this._dmgArcs.length];
    slot.ox = ox;
    slot.oz = oz;
    slot.maxLife = dmg >= 30 ? 1.35 : 1.0;
    slot.life = slot.maxLife;
    slot.bounced = !!bounced;
    slot.el.classList.toggle('bank', !!bounced);
  }

  updateDamageArcs(dt, local, camYaw) {
    if (!this._dmgArcs.length) return;
    const sy = Math.sin(camYaw), cy = Math.cos(camYaw);
    for (let i = 0; i < this._dmgArcs.length; i++) {
      const a = this._dmgArcs[i];
      if (a.life <= 0) continue;
      a.life -= dt;
      if (a.life <= 0) {
        a.el.style.opacity = '0';
        continue;
      }
      const dx = a.ox - local.x;
      const dz = a.oz - local.z;
      const dotF = dx * sy + dz * cy;
      const dotR = dx * (-cy) + dz * sy;
      const deg = Math.atan2(dotR, dotF) * (180 / Math.PI);
      const t = a.life / a.maxLife;
      const scale = 1.08 - 0.08 * t;
      a.el.style.opacity = Math.min(1, t * 1.45).toFixed(2);
      a.el.style.transform = `rotate(${deg.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    }
  }

  setHill(hill, myId) {
    if (!this.hillHud) return;
    this.hillHud.classList.toggle('show', !!hill);
    if (!hill) return;
    const col = hill.contested ? '#f5b027'
      : (hill.ownerId ? (hill.ownerId === myId ? '#22d38a' : '#ff4257') : '#e9f542');
    const sec = Math.max(0, Math.ceil(hill.timeLeft || 0));
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    const stateTxt = hill.contested ? 'CONTESTED!'
      : (hill.ownerId === myId ? 'HOLDING · +15/S'
        : (hill.ownerId ? `HELD: ${hill.ownerName}`
          : (hill.capProg > 0.05 ? `CAPTURING ${Math.round(hill.capProg * 100)}%` : 'OPEN ZONE')));
    const key = `${hill.id}|${sec}|${stateTxt}|${col}`;
    if (this._last.hillKey !== key) {
      this._last.hillKey = key;
      this.hillHud.style.setProperty('--hc', col);
      if (this.hillWp) this.hillWp.style.setProperty('--hc', col);
      this.hillArea.textContent = `KOTH // ${hill.area || 'ZONE'}`;
      this.hillName.textContent = hill.name || 'CONTROL ZONE';
      this.hillTimer.textContent = `${mm}:${ss}`;
      this.hillState.textContent = stateTxt;
    }
    const pct = hill.capProg > 0 && !hill.ownerId
      ? hill.capProg * 100
      : ((hill.timeLeft || 0) / Math.max(1, hill.duration || 42)) * 100;
    this.hillFill.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
  }

  updateHillWaypoint(hill, camera, local, tmpVec, myId) {
    if (!this.hillWp) return;
    if (!hill || !local.alive) { this.hillWp.classList.remove('show'); return; }
    const dist = Math.hypot(hill.x - local.x, (hill.y - local.y), hill.z - local.z);
    const inside = Math.hypot(hill.x - local.x, hill.z - local.z) <= (hill.r || 4.8) + 0.8 && Math.abs(local.y - hill.y) <= 4.5;
    if (inside) { this.hillWp.classList.remove('show'); return; }

    tmpVec.set(hill.x, hill.y + 2.5, hill.z);
    tmpVec.project(camera);
    const w = window.innerWidth, h = window.innerHeight;
    let sx = (tmpVec.x * 0.5 + 0.5) * w;
    let sy = (-tmpVec.y * 0.5 + 0.5) * h;
    const behind = tmpVec.z > 1;
    if (behind) {
      // Behind camera: push cleanly to left or right edge above the bottom HUD clusters
      sx = (w - sx) < w * 0.5 ? 72 : (w - 72);
      sy = h - 228;
    }
    const minX = 72, maxX = w - 72;
    const minY = 148, maxY = h - 228;
    sx = Math.max(minX, Math.min(maxX, sx));
    sy = Math.max(minY, Math.min(maxY, sy));
    this.hillWp.classList.add('show');
    this.hillWp.style.left = Math.round(sx) + 'px';
    this.hillWp.style.top = Math.round(sy) + 'px';
    const elevTag = hill.y > local.y + 3 ? ' ▲' : (hill.y < local.y - 3 ? ' ▼' : '');
    const dirTag = behind ? (sx <= minX + 2 ? '◀ ' : '▶ ') : '';
    const lbl = `${dirTag}${Math.round(dist)}m${elevTag}`;
    if (this._last.hillDist !== lbl) {
      this._last.hillDist = lbl;
      this.hillDist.textContent = lbl;
    }
  }

  setMyPing(ms) {
    if (!this.myPingEl) return;
    const v = Math.max(0, Math.round(ms));
    if (this._last.myPing === v) return;
    this._last.myPing = v;
    this.myPingEl.textContent = v > 0 ? `${v}ms` : '';
    this.myPingEl.style.color = v > 120 ? '#e04f5f' : (v > 65 ? '#e09a36' : '#6bd49c');
  }

  setAmmo(ammo, primary, reloading, reloadProg = 0) {
    if (!ammo) return;
    for (const k of [...PRIMARY_WEAPONS, 'rocket']) {
      const a = ammo[k];
      const el = this.weaponAmmos[k];
      if (!a || !el) continue;
      const key = `${a.mag}/${a.res}`;
      if (this._last['am_' + k] !== key) {
        this._last['am_' + k] = key;
        el.innerHTML = `${a.mag} <small>/${a.res}</small>`;
        el.classList.toggle('empty', a.mag === 0 && a.res === 0);
      }
    }
    const cur = ammo[primary];
    if (cur && this.ammoBig) {
      const bkey = `${primary}:${cur.mag}/${cur.res}`;
      if (this._last.ammoBig !== bkey) {
        this._last.ammoBig = bkey;
        this.ammoBig.innerHTML = `${cur.mag}<small>/ ${cur.res}</small>`;
        this.ammoBig.classList.toggle('empty', cur.mag === 0);
      }
    }
    if (this.reloadTag) {
      if (reloading) {
        this.reloadTag.textContent = `RELOADING ${Math.round(reloadProg * 100)}%`;
        this.reloadTag.classList.add('reloading');
      } else if (cur && cur.mag === 0 && cur.res === 0) {
        this.reloadTag.textContent = 'EMPTY · KILL FOR AMMO';
        this.reloadTag.classList.add('reloading');
      } else if (cur && cur.mag < (WEAPONS[primary]?.magSize || 1) && cur.res > 0) {
        this.reloadTag.textContent = 'R RELOAD';
        this.reloadTag.classList.remove('reloading');
      } else {
        this.reloadTag.textContent = WEAPONS[primary]?.name || '';
        this.reloadTag.classList.remove('reloading');
      }
    }
  }

  setRailCharge(charge, active) {
    if (!this.chargeWrap) return;
    this.chargeWrap.classList.toggle('show', !!active && charge > 0.01);
    if (!active) return;
    const pct = Math.round(Math.max(0, Math.min(1, charge)) * 100);
    this.chargeFill.style.width = pct + '%';
    this.chargeFill.classList.toggle('full', pct >= 99);
    this.chargeLbl.textContent = pct >= 99 ? 'FULL CHARGE' : `CHARGE ${pct}%`;
  }

  toast(text, cls = '') {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.className = 'show ' + cls;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.className = '';
    }, 1800);
  }

  updateWorldPings(pings, camera, localPos, tmpVec) {
    if (!this.pingLayer) return;
    if (!pings || pings.length === 0) {
      if (this.pingLayer.childElementCount > 0) this.pingLayer.innerHTML = '';
      return;
    }
    const now = performance.now();
    if (now - this._pingHudAt < 45) return;
    this._pingHudAt = now;
    const w = window.innerWidth, h = window.innerHeight;
    let html = '';
    for (const pg of pings) {
      tmpVec.set(pg.x, pg.y + 1.15, pg.z);
      const dist = Math.round(Math.hypot(pg.x - localPos.x, pg.y - localPos.y, pg.z - localPos.z));
      tmpVec.project(camera);
      if (tmpVec.z > 1) continue; // behind camera
      const sx = (tmpVec.x * 0.5 + 0.5) * w;
      const sy = (-tmpVec.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;
      const lbl = pg.pkind === 'enemy' ? `ENEMY · ${dist}m` : `${esc(pg.byName || 'PING')} · ${dist}m`;
      html += `<div class="wping" style="left:${sx.toFixed(0)}px;top:${sy.toFixed(0)}px;--pc:${pg.color}">` +
        `<div class="wp-pill">${lbl}</div><div class="wp-dia"></div></div>`;
    }
    this.pingLayer.innerHTML = html;
  }

  setSpecialist(specId, energy, equipped) {
    if (!this.specSlot) return;
    const sp = specId ? SPEC_MAP.get(specId) : null;
    const key = `${specId || ''}|${Math.round(energy || 0)}|${equipped ? 1 : 0}`;
    if (this._last.spec === key) return;
    this._last.spec = key;
    this.specSlot.classList.toggle('has', !!sp && energy > 0);
    this.specSlot.classList.toggle('active', !!sp && equipped);
    if (!sp) return;
    this.specSlot.style.setProperty('--sc', sp.accent);
    this.specName.textContent = sp.name;
    this.specKey.textContent = equipped ? 'ACTIVE [X]' : 'EQUIP [X]';
    this.specDesc.textContent = `${sp.game} · ${sp.desc} (${Math.round(energy)}%)`;
    this.specBar.style.width = Math.max(0, Math.min(100, energy)) + '%';
  }

  drawMinimap(city, local, remotes, drops, pings, specPads = [], hill = null, myId = null, mirrors = null) {
    const g = this.mapCtx;
    if (!g) return;
    const now = performance.now();
    if (now - this._mapAt < 50) return;
    this._mapAt = now;

    const S = 160;
    const half = EXTENT / 2;
    const toPx = (v) => ((v + half) / EXTENT) * S;

    g.fillStyle = '#141820';
    g.fillRect(0, 0, S, S);
    // Subtle tactical radar crosshair grid
    g.strokeStyle = 'rgba(243, 237, 224, 0.06)';
    g.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (S / 4) * i;
      g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
    }

    // Buildings footprint + walkable skybridges
    g.fillStyle = '#47505c';
    for (const b of city.buildings) {
      const bx = toPx(b.x - b.w / 2);
      const bz = toPx(b.z - b.d / 2);
      const bw = (b.w / EXTENT) * S;
      const bd = (b.d / EXTENT) * S;
      g.fillRect(bx, bz, bw, bd);
    }
    if (city.bridges) {
      g.fillStyle = '#6c7785';
      for (const br of city.bridges) {
        g.fillRect(toPx(br.x - br.w / 2), toPx(br.z - br.d / 2), (br.w / EXTENT) * S, (br.d / EXTENT) * S);
      }
    }
    // Central Plaza Helipad & Elevated Overlook Decks + Ramps
    if (city.decks) {
      g.fillStyle = '#5e6b7c';
      for (const dk of city.decks) {
        g.fillRect(toPx(dk.x - dk.w / 2), toPx(dk.z - dk.d / 2), (dk.w / EXTENT) * S, (dk.d / EXTENT) * S);
      }
    }
    if (city.ramps) {
      g.fillStyle = '#7e8a99';
      for (const rp of city.ramps) {
        g.fillRect(toPx(rp.x - rp.w / 2), toPx(rp.z - rp.d / 2), (rp.w / EXTENT) * S, (rp.d / EXTENT) * S);
      }
    }
    // 45° Steel Ricochet Deflectors (crisp acid-yellow angled slashes!)
    if (city.deflectors) {
      g.strokeStyle = '#e9f542';
      g.lineWidth = 2.0;
      for (const df of city.deflectors) {
        const cx = toPx(df.x), cz = toPx(df.z);
        const hl = Math.max(2.5, ((df.w * 0.5) / EXTENT) * S);
        g.beginPath();
        g.moveTo(cx - df.cos * hl, cz - df.sin * hl);
        g.lineTo(cx + df.cos * hl, cz + df.sin * hl);
        g.stroke();
      }
    }
    // Deployable 45° Holographic Energy Mirrors (bright cyan slashes!)
    if (mirrors && mirrors.size > 0) {
      g.strokeStyle = '#52f2ff';
      g.lineWidth = 2.4;
      for (const m of mirrors.values()) {
        const cx = toPx(m.x), cz = toPx(m.z);
        const hl = Math.max(3.0, (((m.w || 3.8) * 0.5) / EXTENT) * S);
        g.beginPath();
        g.moveTo(cx - m.cos * hl, cz - m.sin * hl);
        g.lineTo(cx + m.cos * hl, cz + m.sin * hl);
        g.stroke();
      }
    }
    // Live District Callout in Radar Header
    if (this.mapZoneEl && local) {
      const distInfo = districtAt(local.x, local.z);
      const dLbl = `${distInfo.code} · ${distInfo.name.split(' ')[0]}`;
      if (this._last.district !== dLbl) {
        this._last.district = dLbl;
        this.mapZoneEl.textContent = dLbl;
        this.mapZoneEl.style.color = distInfo.color;
      }
    }
    // Pneumatic Rooftop Jump Pads (small amber rings)
    if (city.jumpPads) {
      g.strokeStyle = '#f0ad3c';
      g.lineWidth = 1.4;
      for (const jp of city.jumpPads) {
        g.beginPath(); g.arc(toPx(jp.x), toPx(jp.z), 2.8, 0, Math.PI * 2); g.stroke();
      }
    }

    // Active Moving Control Zone (KOTH) pulsing circle on radar
    if (hill) {
      const hx = toPx(hill.x), hz = toPx(hill.z);
      const hr = Math.max(5.5, ((hill.r || 4.8) / EXTENT) * S);
      const hCol = hill.contested ? '#f5b027'
        : (hill.ownerId ? (hill.ownerId === myId ? '#22d38a' : '#ff4257') : '#e9f542');
      const pulse = 1 + Math.sin(now * 0.008) * 0.16;
      g.save();
      g.fillStyle = hCol + '30';
      g.beginPath(); g.arc(hx, hz, hr, 0, Math.PI * 2); g.fill();
      g.strokeStyle = hCol;
      g.lineWidth = 1.8;
      g.beginPath(); g.arc(hx, hz, hr * pulse, 0, Math.PI * 2); g.stroke();
      g.fillStyle = hCol;
      g.translate(hx, hz); g.rotate(Math.PI / 4);
      g.fillRect(-2.4, -2.4, 4.8, 4.8);
      g.restore();
    }

    // BO3/BO4 Zombies Specialist Map Pedestals (4 quadrant diamond landmarks!)
    for (const pad of specPads || []) {
      const sp = SPEC_MAP.get(pad.specId);
      if (!sp) continue;
      const px = toPx(pad.x), pz = toPx(pad.z);
      g.save();
      g.translate(px, pz);
      g.rotate(Math.PI / 4);
      if (pad.available) {
        g.fillStyle = sp.accent;
        g.fillRect(-3.8, -3.8, 7.6, 7.6);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.1;
        g.strokeRect(-3.8, -3.8, 7.6, 7.6);
      } else {
        g.strokeStyle = 'rgba(255,255,255,0.28)';
        g.lineWidth = 1;
        g.strokeRect(-3.2, -3.2, 6.4, 6.4);
      }
      g.restore();
    }

    // Active kill drops (health = green, ammo = amber)
    for (const d of drops.values()) {
      const dx = toPx(d.x), dz = toPx(d.z);
      g.fillStyle = d.kind === 'health' ? '#38b87c' : '#e39e32';
      g.fillRect(dx - 2.5, dz - 2.5, 5, 5);
    }

    // Active tactical pings (pulsing rings)
    for (const pg of pings) {
      const px = toPx(pg.x), pz = toPx(pg.z);
      const pulse = 4 + ((now * 0.012) % 8);
      g.strokeStyle = pg.color || '#2f7df6';
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(px, pz, pulse, 0, Math.PI * 2); g.stroke();
      g.fillStyle = pg.color || '#2f7df6';
      g.beginPath(); g.arc(px, pz, 2.5, 0, Math.PI * 2); g.fill();
    }

    // Remote operators
    for (const r of remotes.values()) {
      if (!r.alive) continue;
      const rx = toPx(r.x), rz = toPx(r.z);
      g.fillStyle = '#e04f5f';
      g.beginPath(); g.arc(rx, rz, 3.2, 0, Math.PI * 2); g.fill();
    }

    // Local player arrow + sight cone
    const lx = toPx(local.x), lz = toPx(local.z);
    const fx = Math.sin(local.yaw), fz = Math.cos(local.yaw);
    g.fillStyle = 'rgba(244, 241, 234, 0.18)';
    g.beginPath();
    g.moveTo(lx, lz);
    const ang = Math.atan2(fz, fx);
    g.arc(lx, lz, 22, ang - 0.45, ang + 0.45);
    g.closePath();
    g.fill();

    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(lx, lz, 3.8, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#161a20';
    g.lineWidth = 1.2;
    g.stroke();
  }

  setViewMode(isFps) {
    if (!this.viewBtn) return;
    this.viewBtn.textContent = isFps ? 'FPS [V]' : 'TPS [V]';
    this.viewBtn.classList.toggle('on', !!isFps);
  }

  setPTMode(mode) {
    if (this.ptBtn) {
      const labels = {
        on: 'PT+RR: ON [P]',
        split: 'PT+RR: SPLIT [P]',
        raw: 'PT: RAW RAYS [P]',
        off: 'PT+RR: OFF [P]',
      };
      this.ptBtn.textContent = labels[mode] || 'PT+RR: OFF [P]';
      this.ptBtn.className = mode === 'off' ? '' : mode;
    }
    if (this.ptSplitLbl) {
      if (mode === 'split') {
        this.ptSplitLbl.innerHTML = 'RASTER ◀ &nbsp;|&nbsp; ▶ <b>PATH TRACING + SVGF RAY RECONSTRUCTION</b>';
        this.ptSplitLbl.classList.add('show');
      } else if (mode === 'raw') {
        this.ptSplitLbl.innerHTML = '<b>RAW MONTE CARLO PATH-TRACED RADIANCE</b> (PRE-DENOISE)';
        this.ptSplitLbl.classList.add('show');
      } else {
        this.ptSplitLbl.classList.remove('show');
      }
    }
  }

  setMoveTelemetry(speed, moveState = '') {
    const sp = Math.round(speed);
    if (this._last.sp !== sp && this._activeLabel) {
      this._last.sp = sp;
      this.activeName.innerHTML = `${this._activeLabel}<span style="opacity:0.55;font-size:10px;letter-spacing:1px">${sp} m/s</span>`;
    }
    if (this._last.moveState !== moveState && this.moveTag) {
      this._last.moveState = moveState;
      this.moveTag.textContent = moveState;
      this.moveTag.classList.toggle('show', !!moveState);
    }
  }

  toggleHelp() {
    if (!this.helpBox) return;
    const open = this.helpBox.classList.toggle('open');
    this.helpBtn?.classList.toggle('on', open);
  }

  setMuted(muted) {
    if (!this.muteBtn) return;
    this.muteBtn.textContent = muted ? 'SFX OFF' : 'SFX ON';
    this.muteBtn.classList.toggle('on', !muted);
  }

  setMusicMuted(muted) {
    if (!this.bgmBtn) return;
    this.bgmBtn.textContent = muted ? 'BGM OFF' : 'BGM';
    this.bgmBtn.classList.toggle('on', !muted);
  }

  setSettingsOpen(open) {
    this.settingsModal?.classList.toggle('open', !!open);
    this.setBtn?.classList.toggle('on', !!open);
  }

  syncSettingsUI(s) {
    if (!s) return;
    if (this.setSens) this.setSens.value = String(s.sens);
    if (this.setSensVal) this.setSensVal.textContent = `${Number(s.sens).toFixed(2)}×`;
    if (this.setFov) this.setFov.value = String(s.fov);
    if (this.setFovVal) this.setFovVal.textContent = `${Math.round(s.fov)}°`;
    if (this.setBgmVol) this.setBgmVol.value = String(Math.round(s.bgmVol * 100));
    if (this.setBgmVolVal) this.setBgmVolVal.textContent = `${Math.round(s.bgmVol * 100)}%`;
    if (this.setAaVal) this.setAaVal.textContent = s.aimAssist ? 'ON' : 'OFF';
    this.setAaOn?.classList.toggle('on', !!s.aimAssist);
    this.setAaOff?.classList.toggle('on', !s.aimAssist);
    const pt = s.ptDefault || 'on';
    if (this.setPtVal) this.setPtVal.textContent = pt.toUpperCase();
    this.setPtOn?.classList.toggle('on', pt === 'on');
    this.setPtSplit?.classList.toggle('on', pt === 'split');
    this.setPtOff?.classList.toggle('on', pt === 'off');
  }

  setTacticalCooldowns(parryProg, parrySec, mirrorProg, mirrorSec) {
    const pk = `${Math.round(parryProg * 20)}|${Math.round(mirrorProg * 20)}`;
    if (this._last.tact === pk) return;
    this._last.tact = pk;
    if (this.parryBar) this.parryBar.style.width = `${Math.round(parryProg * 100)}%`;
    if (this.parryLbl) this.parryLbl.textContent = parryProg >= 0.99 ? 'RDY' : `${parrySec.toFixed(1)}s`;
    this.parryPill?.classList.toggle('cool', parryProg < 0.99);
    if (this.mirrorBar) this.mirrorBar.style.width = `${Math.round(mirrorProg * 100)}%`;
    if (this.mirrorLbl) this.mirrorLbl.textContent = mirrorProg >= 0.99 ? 'RDY' : `${mirrorSec.toFixed(1)}s`;
    this.mirrorPill?.classList.toggle('cool', mirrorProg < 0.99);
  }

  pushMedal(title, pts = 0, color = '#e9f542') {
    if (!this.medalStack || !title) return;
    const el = document.createElement('div');
    el.className = 'medal-badge';
    el.style.setProperty('--mc', color);
    el.innerHTML = `<span class="mb-title">${esc(title)}</span>` + (pts > 0 ? `<span class="mb-pts">+${pts}</span>` : '');
    this.medalStack.appendChild(el);
    while (this.medalStack.children.length > 3) this.medalStack.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 2100);
    setTimeout(() => el.remove(), 2500);
  }

  setPointerLocked(locked, deployed) {
    if (!this.aimPromptEl) return;
    this.aimPromptEl.classList.toggle('show', !!deployed && !locked);
  }

  kickCrosshair(amount = 0.7) {
    if (!this.crosshairEl) return;
    const px = Math.round(amount * 7);
    this.crosshairEl.style.setProperty('--spread', px + 'px');
    clearTimeout(this._kickTimer);
    this._kickTimer = setTimeout(() => {
      this.crosshairEl?.style.setProperty('--spread', '0px');
    }, 85);
  }

  // ---------- FragPunk Card-Shattering Animation! ----------
  shatterCard(rect, color = '#e06d44', shardCount = 10) {
    if (!this.shardLayer) return;
    const r = rect || {
      left: window.innerWidth * 0.5 - 120,
      top: window.innerHeight * 0.35 - 70,
      width: 240,
      height: 140,
    };

    // Fracture flash right on the card footprint
    const fl = document.createElement('div');
    fl.className = 'cflash';
    fl.style.left = r.left + 'px';
    fl.style.top = r.top + 'px';
    fl.style.width = r.width + 'px';
    fl.style.height = r.height + 'px';
    this.shardLayer.appendChild(fl);
    setTimeout(() => fl.remove(), 340);

    // Jagged polygon shard templates tiling across the broken card
    const polys = [
      'polygon(0% 0%, 58% 0%, 38% 48%, 0% 34%)',
      'polygon(58% 0%, 100% 0%, 100% 42%, 44% 52%)',
      'polygon(0% 34%, 40% 48%, 28% 100%, 0% 100%)',
      'polygon(40% 48%, 100% 40%, 100% 100%, 58% 100%)',
      'polygon(28% 100%, 42% 52%, 62% 100%)',
      'polygon(24% 8%, 74% 12%, 52% 62%)',
      'polygon(64% 26%, 98% 60%, 48% 72%)',
      'polygon(4% 62%, 50% 56%, 32% 96%)',
      'polygon(36% 0%, 82% 24%, 46% 42%)',
      'polygon(52% 54%, 94% 72%, 66% 98%)',
    ];
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    for (let i = 0; i < Math.min(shardCount, polys.length); i++) {
      const sh = document.createElement('div');
      sh.className = 'cshard';
      sh.style.left = r.left + 'px';
      sh.style.top = r.top + 'px';
      sh.style.width = r.width + 'px';
      sh.style.height = r.height + 'px';
      sh.style.clipPath = polys[i];
      sh.style.setProperty('--sc', color);
      const ang = (i / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const dist = 75 + Math.random() * 145;
      const tx = Math.cos(ang) * dist;
      const ty = Math.sin(ang) * dist + 55 + Math.random() * 70; // gravity drop arc
      const rot = (Math.random() > 0.5 ? 1 : -1) * (65 + Math.random() * 195);
      sh.style.setProperty('--tx', `${Math.round(tx)}px`);
      sh.style.setProperty('--ty', `${Math.round(ty)}px`);
      sh.style.setProperty('--rot', `${Math.round(rot)}deg`);
      sh.style.animationDelay = `${Math.round(Math.random() * 35)}ms`;
      this.shardLayer.appendChild(sh);
      setTimeout(() => sh.remove(), 700);
    }
  }

  setArenaCard(arenaId, byName = '') {
    const c = arenaId ? CARD_MAP.get(arenaId) : null;
    if (this.arenaBanner) {
      this.arenaBanner.classList.toggle('show', !!c);
      if (c) {
        this.arenaBanner.style.setProperty('--ac', c.accent);
        this.abName.textContent = c.name;
        this.abSub.textContent = `${c.buff} · ${c.debuff}`;
      }
    }
    if (c && byName) {
      this.shatterCard(null, c.accent, 10);
      this.toast(`ARENA SHATTERED: ${c.name} (${byName})`, 'ammo');
    }
  }

  setCrosshairStyle(weaponType, specAccent = null) {
    if (!this.crosshairEl) return;
    this.crosshairEl.classList.toggle('w-shotgun', weaponType === 'shotgun');
    this.crosshairEl.classList.toggle('w-rail', weaponType === 'rail');
    this.crosshairEl.style.setProperty('--ret', specAccent || '#ffffff');
  }

  // ---------- Card Draft UI ----------
  setDraftOpen(open) {
    this.draftEl?.classList.toggle('open', !!open);
    this.cardsBtn?.classList.toggle('on', !!open);
  }

  setActiveCards(cardIds, _stats) {
    if (this.cardsBtn) {
      this.cardsBtn.textContent = `DECK ${cardIds.length}/${MAX_CARDS} [C]`;
    }
    if (!this.activeCardsEl) return;
    this.activeCardsEl.innerHTML = '';
    for (const id of cardIds) {
      const c = CARD_MAP.get(id);
      if (!c) continue;
      const row = document.createElement('div');
      row.className = 'acard';
      row.style.borderLeftColor = c.accent;
      row.innerHTML =
        `<img class="ac-thumb" src="${getCardArtUrl(c.id)}" alt="" />` +
        `<div class="ac-txt">` +
        `<div class="ac-name">${esc(c.name)}</div>` +
        `<div class="ac-sub"><span class="up">+ ${esc(c.buff)}</span><span class="dn">− ${esc(c.debuff)}</span></div>` +
        `</div><button title="Shatter & remove card">×</button>`;
      row.querySelector('button').addEventListener('click', (e) => {
        e.stopPropagation();
        this.shatterCard(row.getBoundingClientRect(), c.accent, 7);
        this.onRemoveCard?.(id);
      });
      this.activeCardsEl.appendChild(row);
    }
  }

  renderDraft(hand, activeIds, stats, browseAll = false, arenaOffer = null, activeArenaId = null) {
    if (!this.draftGrid) return;

    if (this.draftStats && stats) {
      const pct = (v) => Math.round(v * 100) + '%';
      const cls = (v, invert = false) => {
        if (Math.abs(v - 1) < 0.02) return '';
        return (invert ? v < 1 : v > 1) ? 'pos' : 'neg';
      };
      const hpCls = stats.maxHp > 100 ? 'pos' : (stats.maxHp < 100 ? 'neg' : '');
      this.draftStats.innerHTML =
        `<span class="dstat">HP<b class="${hpCls}">${stats.maxHp}</b></span>` +
        `<span class="dstat">SPD<b class="${cls(stats.moveMult)}">${pct(stats.moveMult)}</b></span>` +
        `<span class="dstat">DMG<b class="${cls(stats.gunDmgMult)}">${pct(stats.gunDmgMult)}</b></span>` +
        `<span class="dstat">GRAV<b class="${cls(stats.gravMult, true)}">${pct(stats.gravMult)}</b></span>` +
        `<span class="dstat">GRAPPLE<b class="${cls(stats.grappleRangeMult)}">${Math.round(68 * stats.grappleRangeMult)}m</b></span>`;
    }

    if (this.draftSlots) {
      this.draftSlots.innerHTML = '<span>ACTIVE SLOTS:</span>';
      for (let i = 0; i < MAX_CARDS; i++) {
        const id = activeIds[i];
        const c = id ? CARD_MAP.get(id) : null;
        const slot = document.createElement('span');
        slot.className = 'dslot' + (c ? ' filled' : '');
        if (c) {
          slot.style.borderLeft = `3px solid ${c.accent}`;
          slot.innerHTML = `${esc(c.name)} <button title="Shatter & unequip">×</button>`;
          slot.querySelector('button').addEventListener('click', () => {
            this.shatterCard(slot.getBoundingClientRect(), c.accent, 6);
            this.onRemoveCard?.(c.id);
          });
        } else {
          slot.textContent = `SLOT ${i + 1} EMPTY`;
        }
        this.draftSlots.appendChild(slot);
      }
      // Show active global Arena Mutator slot too!
      const ac = activeArenaId ? CARD_MAP.get(activeArenaId) : null;
      const aslot = document.createElement('span');
      aslot.className = 'dslot' + (ac ? ' filled' : '');
      if (ac) {
        aslot.style.borderLeft = `3px solid ${ac.accent}`;
        aslot.innerHTML = `ARENA: ${esc(ac.name)} <button title="Clear arena card">×</button>`;
        aslot.querySelector('button').addEventListener('click', () => {
          this.shatterCard(aslot.getBoundingClientRect(), ac.accent, 8);
          this.onPickArenaCard?.(null);
        });
      } else {
        aslot.textContent = 'ARENA: DEFAULT DAYLIGHT';
      }
      this.draftSlots.appendChild(aslot);
    }

    if (this.browseAllBtn) {
      this.browseAllBtn.textContent = browseAll ? 'BACK TO DRAFT' : `ALL ${CARDS.length} CARDS`;
    }
    if (this.rerollBtn) {
      this.rerollBtn.style.display = browseAll ? 'none' : '';
    }

    const list = browseAll ? PERSONAL_CARDS : hand;
    this.draftStage?.classList.toggle('all-mode', browseAll);
    this.draftGrid.classList.toggle('all', browseAll);
    this.draftGrid.innerHTML = '';

    list.forEach((c, i) => {
      const picked = activeIds.includes(c.id);
      const btn = document.createElement('button');
      btn.className = 'tcard' + (picked ? ' picked' : '');
      btn.style.setProperty('--c', c.accent);
      const badge = picked ? 'ACTIVE ✓' : (browseAll ? 'SNAP' : `KEY ${i + 1}`);
      btn.innerHTML =
        `<div class="tc-head"><span class="tc-tag"><span class="tc-num">#${cardNumber(c.id)}</span>${esc(c.tag)}</span><span class="tc-key">${badge}</span></div>` +
        `<div class="tc-artwrap"><img class="tc-art" src="${getCardArtUrl(c.id)}" alt="${esc(c.name)}" /></div>` +
        `<div class="tc-ribbon">${esc(c.name)}</div>` +
        `<div class="tc-box tc-buff"><span>+ BUFF</span>${esc(c.buff)}</div>` +
        `<div class="tc-box tc-debuff"><span>− DEBUFF</span>${esc(c.debuff)}</div>`;
      btn.addEventListener('click', () => {
        const rect = btn.getBoundingClientRect();
        this.shatterCard(rect, c.accent, 10);
        this.onPickCard?.(c.id);
      });
      this.draftGrid.appendChild(btn);
    });

    // Render Global Arena Mutator card(s)
    if (this.arenaRow) {
      const arenaList = browseAll ? ARENA_CARDS : (arenaOffer ? [arenaOffer] : [ARENA_CARDS[0]]);
      this.arenaRow.style.gridTemplateColumns = browseAll ? 'repeat(auto-fill, minmax(210px, 1fr))' : '1fr';
      this.arenaRow.innerHTML = '';
      arenaList.forEach((c) => {
        const picked = activeArenaId === c.id;
        const btn = document.createElement('button');
        btn.className = 'tcard arena' + (picked ? ' picked' : '');
        btn.style.setProperty('--c', c.accent);
        const badge = picked ? 'ACTIVE ✓' : (browseAll ? 'SHATTER' : 'KEY 4');
        btn.innerHTML =
          `<div class="tc-head"><span class="tc-tag"><span class="tc-num">#${cardNumber(c.id)}</span>ARENA</span><span class="tc-key">${badge}</span></div>` +
          `<div class="tc-artwrap"><img class="tc-art" src="${getCardArtUrl(c.id)}" alt="${esc(c.name)}" /></div>` +
          `<div class="tc-ribbon">${esc(c.name)}</div>` +
          `<div class="tc-box tc-buff"><span>+ ARENA BUFF</span>${esc(c.buff)}</div>` +
          `<div class="tc-box tc-debuff"><span>− ARENA DEBUFF</span>${esc(c.debuff)}</div>`;
        btn.addEventListener('click', () => {
          const rect = btn.getBoundingClientRect();
          this.shatterCard(rect, c.accent, 10);
          this.onPickArenaCard?.(picked ? null : c.id);
        });
        this.arenaRow.appendChild(btn);
      });
    }
  }

  setGrappleReady(ready, active, surface = null, dist = 0, nearRoof = false) {
    const dm = ready ? Math.round(dist) : 0;
    const key = `${ready}|${active}|${surface}|${dm}|${nearRoof}`;
    if (this._last.grapKey === key) return;
    this._last.grapKey = key;
    if (this.crosshairEl) {
      this.crosshairEl.classList.toggle('grap-ready', !!ready && !active);
      this.crosshairEl.classList.toggle('grap-active', !!active);
    }
    if (this.grapEl && !active) {
      this.grapEl.classList.toggle('ready', !!ready);
      const tag = surface === 'ground' ? 'GROUND' : (nearRoof ? 'LEDGE' : 'WALL');
      this.grapEl.innerHTML = ready
        ? `GRAPPLE <b>E</b> · ${tag} ${dm}m`
        : 'GRAPPLE <b>E</b> · AIM AT SURFACE';
    }
  }

  showStartMsg(text) { this.startMsg.textContent = text; }
  hideStart() {
    const a = document.activeElement;
    if (a && this.startEl.contains(a) && a.blur) a.blur();
    this.nameInput.blur();
    this.deployBtn.blur();
    this.startEl.classList.add('hidden');
  }
  showStart(text) { this.startEl.classList.remove('hidden'); if (text) this.startMsg.textContent = text; }

  setGrapple(state) {
    if (this._last.grap === state) return;
    this._last.grap = state;
    const el = this.grapEl;
    if (!el) return;
    el.classList.toggle('on', !!state);
    if (state) el.classList.remove('ready');
    if (state === 'flying') el.textContent = 'GRAPPLE · LAUNCHING';
    else if (state === 'pull') el.textContent = 'SLINGSHOT · A/D SWING · SPACE VAULT';
    else if (state === 'cling') el.textContent = 'ANCHORED · SPACE TO VAULT';
    else el.innerHTML = 'GRAPPLE <b>E</b> · AIM AT SURFACE';
  }

  setStatus(text, cls = '') {
    if (this._last.status === text + cls) return;
    this._last.status = text + cls;
    this.status.textContent = text;
    this.status.className = 'status ' + cls;
  }

  setChars(active) {
    this.buttons.forEach((b, i) => b.classList.toggle('active', i === active));
  }

  setActiveName(name, charIndex) {
    const c = CHARACTERS[charIndex] || CHARACTERS[0];
    this._activeLabel = `${esc(c.name)} · ${esc(name)}`;
    this.activeName.innerHTML = `${this._activeLabel}<span style="opacity:0.65;font-size:10px;letter-spacing:1px">${this._last.sp || 0} m/s</span>`;
    this.activeName.style.borderBottomColor = c.accent;
  }

  setVitals({ hp, maxHp = 100, alive, kills, deaths, score }) {
    const shown = alive ? Math.max(0, Math.round(hp)) : 0;
    const cap = Math.max(1, Math.round(maxHp || 100));
    const key = `${shown}/${cap}`;
    if (this._last.hpKey !== key) {
      this._last.hpKey = key;
      this.hpNum.innerHTML = cap === 100 ? `${shown}` : `${shown}<small>/${cap}</small>`;
      const pct = Math.max(0, Math.min(100, (shown / cap) * 100));
      this.hpFill.style.width = pct + '%';
      this.hpFill.classList.toggle('low', pct <= 30);
      this.lowhpEl.classList.toggle('on', alive && shown > 0 && pct <= 30);
    }
    if (this._last.kills !== kills) { this._last.kills = kills; this.statK.textContent = kills; }
    if (this._last.deaths !== deaths) { this._last.deaths = deaths; this.statD.textContent = deaths; }
    if (this._last.score !== score) { this._last.score = score; this.statS.textContent = score; }
  }

  setCooldowns(primaryReady, rocketReady) {
    for (const w of PRIMARY_WEAPONS) {
      const bar = this.weaponBars[w];
      if (!bar) continue;
      bar.style.width = (w === this._activePrimary ? Math.round(primaryReady * 100) : 100) + '%';
    }
    if (this.cdRocket) this.cdRocket.style.width = Math.round(rocketReady * 100) + '%';
  }

  markWeapon(type) {
    if (PRIMARY_WEAPONS.includes(type)) this._activePrimary = type;
    for (const w of PRIMARY_WEAPONS) {
      this.weaponSlots[w]?.classList.toggle('active', w === this._activePrimary);
    }
  }

  hitmarker(kill = false, dmg = 0, bounced = false) {
    const el = this.hitEl;
    el.classList.remove('pop', 'kill', 'bank');
    void el.offsetWidth;
    if (kill) el.classList.add('kill');
    else if (bounced) el.classList.add('bank');
    el.classList.add('pop');

    if (this.dmgPopsEl && (dmg > 0 || kill)) {
      const pop = document.createElement('div');
      pop.className = 'dmg-pop' + (kill ? ' kill' : (bounced ? ' bank' : ''));
      const prefix = bounced ? 'BANK ' : '';
      pop.textContent = kill ? `${prefix}KILL${dmg ? ' -' + dmg : ''}` : `${prefix}-${dmg}`;
      pop.style.left = (14 + Math.round((Math.random() - 0.5) * 14)) + 'px';
      pop.style.top = (-16 + Math.round((Math.random() - 0.5) * 10)) + 'px';
      this.dmgPopsEl.appendChild(pop);
      setTimeout(() => pop.remove(), 680);
    }
  }

  hurt() {
    const el = this.hurtEl;
    el.classList.add('on', 'low');
    clearTimeout(this._hurtTimer);
    this._hurtTimer = setTimeout(() => {
      el.classList.remove('on');
      const parts = String(this._last.hpKey || '100/100').split('/');
      const cur = Number(parts[0]), cap = Number(parts[1]) || 100;
      const low = cur > 0 && (cur / cap) <= 0.3;
      el.classList.toggle('low', low);
    }, 90);
  }

  setDead(dead, byName = '') {
    if (this._last.dead === dead) return;
    this._last.dead = dead;
    this.deathEl.classList.toggle('on', dead);
    this.deathBy.textContent = dead && byName ? `Eliminated by ${byName}` : '';
  }

  setRespawn(sec) {
    this.respawnNum.textContent = Math.max(0, sec).toFixed(1);
  }

  feed(html) {
    const div = document.createElement('div');
    div.className = 'feed-item';
    div.innerHTML = html;
    this.feedEl.appendChild(div);
    while (this.feedEl.children.length > 6) this.feedEl.firstChild.remove();
    setTimeout(() => div.classList.add('fade'), 4200);
    setTimeout(() => div.remove(), 4900);
  }

  setBoard(players, myId, maxPlayers = 16) {
    const now = performance.now();
    if (now - this._boardAt < 180) return;
    this._boardAt = now;
    const list = [...players].sort((a, b) => (b.score - a.score) || (b.kills - a.kills) || (a.deaths - b.deaths));
    this.boardCount.textContent = `${list.length}/${maxPlayers}`;
    let html = '<div class="brow bhead"><span>#</span><span class="nm">OPERATOR</span><span class="k">K</span><span class="d">D</span><span class="pg">PING</span></div>';
    list.slice(0, 10).forEach((p, i) => {
      const acc = (CHARACTERS[p.char] || CHARACTERS[0]).accent;
      const ms = Math.max(0, Math.round(p.ping || 0));
      const pCls = ms > 120 ? ' hi' : (ms > 65 ? ' med' : '');
      html += `<div class="brow${p.id === myId ? ' me' : ''}${p.alive ? '' : ' dead'}">` +
        `<span class="rk">${i + 1}</span>` +
        `<span class="nm" style="color:${p.id === myId ? '#ffffff' : acc}">${esc(p.name)}${p.id === myId ? ' ◂' : ''}</span>` +
        `<span class="k">${p.kills}</span><span class="d">${p.deaths}</span>` +
        `<span class="pg${pCls}">${ms}ms</span></div>`;
    });
    this.boardRows.innerHTML = html;
  }
}
