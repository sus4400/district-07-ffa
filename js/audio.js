// Lightweight procedural Web Audio sound effects (no external audio assets needed).
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuf = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('district-muted') === '1'; } catch {}
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      // Pre-build 0.6s white noise buffer for shots, impacts, and explosions
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    try { localStorage.setItem('district-muted', this.muted ? '1' : '0'); } catch {}
    if (!this.muted) this.unlock();
    return this.muted;
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    return !!this.ctx && this.ctx.state === 'running';
  }

  _noise(dur, filterFreq, filterType, gainStart, gainEnd = 0.001, q = 1) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(filterFreq, t);
    filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainStart, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gainEnd), t + dur);
    src.connect(filt).connect(g).connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  _tone(type, f0, f1, dur, vol) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  gun(vol = 1) {
    if (!this._ready()) return;
    const v = 0.14 * vol;
    this._noise(0.07, 1900, 'bandpass', v, 0.001, 1.4);
    this._tone('triangle', 340, 88, 0.075, 0.11 * vol);
  }

  shotgun(vol = 1) {
    if (!this._ready()) return;
    this._noise(0.18, 920, 'lowpass', 0.28 * vol, 0.001, 0.8);
    this._noise(0.09, 2400, 'bandpass', 0.14 * vol, 0.001, 1.1);
    this._tone('sawtooth', 160, 42, 0.16, 0.16 * vol);
  }

  smg(vol = 1) {
    if (!this._ready()) return;
    this._noise(0.045, 2500, 'bandpass', 0.11 * vol, 0.001, 1.6);
    this._tone('square', 460, 145, 0.045, 0.075 * vol);
  }

  rail(vol = 1) {
    if (!this._ready()) return;
    this._noise(0.14, 3400, 'highpass', 0.16 * vol, 0.001, 1.0);
    this._tone('sawtooth', 1420, 110, 0.24, 0.15 * vol);
    this._tone('sine', 240, 62, 0.22, 0.13 * vol);
  }

  wallStep() {
    if (!this._ready()) return;
    this._noise(0.045, 700, 'bandpass', 0.065, 0.001, 1.2);
    this._tone('sine', 165, 92, 0.04, 0.04);
  }

  slide() {
    if (!this._ready()) return;
    this._noise(0.22, 1150, 'bandpass', 0.08, 0.001, 0.9);
  }

  weaponSwitch() {
    if (!this._ready()) return;
    this._tone('triangle', 320, 520, 0.045, 0.045);
  }

  doubleJump() {
    if (!this._ready()) return;
    this._noise(0.08, 1600, 'bandpass', 0.075, 0.001, 1.2);
    this._tone('sine', 290, 580, 0.11, 0.065);
  }

  reload() {
    if (!this._ready()) return;
    this._noise(0.05, 1900, 'bandpass', 0.08, 0.001, 1.4);
    this._tone('triangle', 260, 420, 0.07, 0.06);
  }

  dryFire() {
    if (!this._ready()) return;
    this._tone('square', 180, 120, 0.035, 0.05);
  }

  pickup(isHealth = true) {
    if (!this._ready()) return;
    if (isHealth) {
      this._tone('sine', 520, 780, 0.14, 0.09);
      this._tone('triangle', 780, 1040, 0.16, 0.07);
    } else {
      this._tone('triangle', 360, 540, 0.1, 0.085);
      this._noise(0.06, 1500, 'bandpass', 0.07, 0.001, 1.4);
    }
  }

  ping(isEnemy = false) {
    if (!this._ready()) return;
    if (isEnemy) {
      this._tone('sawtooth', 880, 620, 0.11, 0.075);
    } else {
      this._tone('sine', 960, 1320, 0.12, 0.07);
    }
  }

  railChargeTick(charge) {
    if (!this._ready()) return;
    const f = 260 + Math.max(0, Math.min(1, charge)) * 780;
    this._tone('sine', f, f * 1.06, 0.065, 0.04);
  }

  specPickup() {
    if (!this._ready()) return;
    this._tone('triangle', 294, 440, 0.18, 0.11);
    this._tone('sine', 440, 660, 0.24, 0.09);
    this._tone('sawtooth', 147, 220, 0.28, 0.06);
  }

  gravitySlam(distFactor = 1) {
    if (!this._ready()) return;
    const v = Math.min(1, Math.max(0.12, distFactor));
    this._noise(0.55, 360, 'lowpass', 0.38 * v, 0.001, 0.9);
    this._tone('sine', 140, 26, 0.5, 0.32 * v);
    this._tone('sawtooth', 620, 95, 0.25, 0.14 * v);
  }

  skullBeam(vol = 1) {
    if (!this._ready()) return;
    this._tone('sawtooth', 190, 245, 0.14, 0.065 * vol);
    this._tone('sine', 520, 480, 0.14, 0.06 * vol);
  }

  chakramThrow(vol = 1) {
    if (!this._ready()) return;
    this._noise(0.1, 3200, 'bandpass', 0.14 * vol, 0.001, 2.2);
    this._tone('triangle', 920, 420, 0.14, 0.09 * vol);
  }

  hellfire(vol = 1) {
    if (!this._ready()) return;
    this._noise(0.14, 680, 'bandpass', 0.16 * vol, 0.001, 0.8);
    this._tone('sawtooth', 120, 74, 0.12, 0.065 * vol);
  }

  rocket(vol = 1) {
    if (!this._ready()) return;
    this._noise(0.26, 620, 'bandpass', 0.18 * vol, 0.001, 0.9);
    this._tone('sawtooth', 165, 58, 0.22, 0.12 * vol);
  }

  explosion(distFactor = 1) {
    if (!this._ready()) return;
    const v = Math.min(1, Math.max(0.08, distFactor));
    this._noise(0.55, 280, 'lowpass', 0.34 * v, 0.001, 0.8);
    this._tone('sine', 115, 28, 0.48, 0.28 * v);
  }

  ricochet(distFactor = 0.7) {
    if (!this._ready()) return;
    const v = 0.06 * Math.min(1, Math.max(0.1, distFactor));
    const base = 1750 + Math.random() * 550;
    this._tone('sine', base, base * 0.52, 0.11, v);
  }

  grappleLaunch() {
    if (!this._ready()) return;
    this._noise(0.1, 2400, 'highpass', 0.07, 0.001);
    this._tone('triangle', 520, 920, 0.09, 0.065);
  }

  grappleLatch() {
    if (!this._ready()) return;
    this._tone('square', 980, 420, 0.055, 0.075);
  }

  jump() {
    if (!this._ready()) return;
    this._tone('sine', 190, 340, 0.085, 0.055);
  }

  land(strength = 0.5) {
    if (!this._ready()) return;
    const v = Math.min(0.14, 0.04 + strength * 0.08);
    this._noise(0.065, 320, 'lowpass', v, 0.001);
    this._tone('sine', 110, 48, 0.07, v);
  }

  hit(kill = false) {
    if (!this._ready()) return;
    if (kill) {
      this._tone('triangle', 660, 990, 0.11, 0.1);
    } else {
      this._tone('triangle', 1200, 820, 0.045, 0.085);
    }
  }

  hurt() {
    if (!this._ready()) return;
    this._noise(0.09, 480, 'lowpass', 0.12, 0.001);
    this._tone('sawtooth', 140, 75, 0.1, 0.07);
  }

  cardPick() {
    if (!this._ready()) return;
    this._tone('triangle', 420, 680, 0.08, 0.085);
    this._tone('sine', 640, 960, 0.12, 0.065);
  }

  cardShuffle() {
    if (!this._ready()) return;
    this._noise(0.055, 2200, 'bandpass', 0.08, 0.001, 1.5);
    this._tone('triangle', 300, 440, 0.05, 0.045);
  }

  hillMove() {
    if (!this._ready()) return;
    this._tone('triangle', 330, 520, 0.14, 0.08);
    setTimeout(() => { if (this._ready()) this._tone('triangle', 520, 660, 0.16, 0.075); }, 110);
  }

  hillCap() {
    if (!this._ready()) return;
    this._tone('sine', 440, 660, 0.12, 0.08);
    setTimeout(() => { if (this._ready()) this._tone('triangle', 660, 880, 0.18, 0.08); }, 95);
  }

  // FragPunk-style crisp crystalline card-shatter sound!
  cardBreak(isArena = false) {
    if (!this._ready()) return;
    this._noise(0.14, 3200, 'highpass', isArena ? 0.24 : 0.16, 0.001, 1.2);
    this._tone('triangle', isArena ? 180 : 320, isArena ? 55 : 110, isArena ? 0.34 : 0.18, isArena ? 0.18 : 0.11);
    const notes = isArena ? [1420, 1860, 2320, 1180] : [1320, 1760, 2140];
    notes.forEach((f, i) => {
      setTimeout(() => {
        if (this._ready()) this._tone('sine', f, f * 0.72, 0.09, 0.055);
      }, i * 28);
    });
  }
}

export const sfx = new SoundEngine();
