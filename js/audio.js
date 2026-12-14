"use strict";

/* =========================================================================
   PROCEDURAL AUDIO (Web Audio API, no file at all): 16-bit style synth and a rock riff
   ========================================================================= */
const volume = { music: 0.4, sfx: 0.7, muted: false };

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuf = null;
    this.musicTimer = null;
    this.step = 0;
    this.boss = false;
    this.locus = 0;
    this.lastFire = 0;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  get silent() { return volume.muted || volume.sfx <= 0.01; }

  tone(freq, dur, type, vol, slideTo, delay) {
    if (this.silent) return;
    if (!this.ensureCtx()) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    const v = (vol || 0.2) * volume.sfx;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0003, t0 + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol, filterFreq, filterType, delay, q) {
    if (this.silent) return;
    if (!this.ensureCtx()) return;
    if (!this.noiseBuf) {
      const len = this.ctx.sampleRate * 1;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = this.ctx.currentTime + (delay || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType || "bandpass";
    f.frequency.setValueAtTime(filterFreq || 1200, t0);
    if (q) f.Q.value = q;
    const g = this.ctx.createGain();
    const v = (vol || 0.2) * volume.sfx;
    g.gain.setValueAtTime(Math.max(0.0002, v), t0);
    g.gain.exponentialRampToValueAtTime(0.0003, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.ctx.destination);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.02);
  }

  /* ---- effects ---- */
  sfxLaser(heavy) { this.tone(heavy ? 700 : 960, heavy ? 0.16 : 0.08, "sawtooth", 0.07, heavy ? 180 : 240); }
  sfxBolt() { this.tone(520, 0.1, "square", 0.07, 260); this.noise(0.05, 0.05, 2400, "bandpass"); }
  sfxTurret(big) { this.tone(big ? 150 : 400, big ? 0.22 : 0.1, "square", 0.08, big ? 70 : 190); if (big) this.noise(0.18, 0.12, 500, "lowpass"); }
  sfxHit() { this.noise(0.05, 0.1, 1800, "bandpass", 0, 1.5); }
  sfxCrit() { this.tone(1200, 0.08, "square", 0.08, 1800); }
  sfxEnemyDie(boss) {
    this.tone(boss ? 90 : 190, boss ? 0.9 : 0.2, "sawtooth", boss ? 0.28 : 0.1, 40);
    this.noise(boss ? 0.6 : 0.14, boss ? 0.3 : 0.12, 500, "lowpass");
  }
  sfxExplosion(big) { this.noise(big ? 0.5 : 0.28, big ? 0.35 : 0.22, big ? 260 : 450, "lowpass"); this.tone(big ? 80 : 130, big ? 0.5 : 0.24, "sawtooth", 0.18, 36); }
  sfxCardSelect() { this.tone(520, 0.07, "square", 0.06, 780); }
  sfxDeploy() { this.tone(220, 0.12, "triangle", 0.12, 440); this.tone(587, 0.14, "square", 0.07, null, 0.07); }
  sfxRank() { [440, 554, 659].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.1, null, i * 0.06)); }
  sfxDeny() { this.tone(180, 0.16, "square", 0.08, 110); }
  sfxSynergy() { [440, 554.37, 659.25, 880].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.08, null, i * 0.055)); }
  sfxRampage() {
    [293.66, 293.66, 349.23, 392, 440, 523.25, 587.33].forEach((n, i) => { this.tone(n, 0.18, "sawtooth", 0.1, null, i * 0.075); this.tone(n / 2, 0.18, "square", 0.05, null, i * 0.075); });
    this.noise(0.5, 0.15, 3000, "highpass", 0.3);
  }
  sfxRiff() { [196, 233, 294, 392].forEach((n, i) => this.tone(n, 0.3, "sawtooth", 0.09, n * 0.97, i * 0.09)); }
  sfxVis() { this.tone(660, 0.07, "sine", 0.1); this.tone(990, 0.09, "sine", 0.1, null, 0.04); }
  sfxCoin() { this.tone(987.77, 0.07, "sine", 0.12); this.tone(1318.51, 0.13, "sine", 0.12, null, 0.06); }
  sfxHurt() { this.tone(180, 0.18, "sawtooth", 0.16, 60); this.noise(0.08, 0.12, 600, "lowpass"); }
  sfxCoreHit() { this.tone(110, 0.2, "square", 0.14, 70); this.noise(0.12, 0.15, 900, "bandpass"); }
  sfxKO() { this.tone(260, 0.6, "sawtooth", 0.16, 40); }
  sfxRespawn() { [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.16, "triangle", 0.1, null, i * 0.06)); }
  sfxDash() { this.noise(0.16, 0.12, 700, "bandpass", 0, 0.8); this.tone(240, 0.14, "sine", 0.05, 540); }
  sfxJet() { this.noise(0.3, 0.12, 1200, "bandpass"); this.tone(150, 0.3, "sawtooth", 0.06, 420); }
  sfxTelegraph() { this.tone(300, 0.12, "square", 0.05, 460); }
  // flamethrower: a short whoosh of filtered noise, called about every 0.3 s while the tower burns
  sfxFlame() { this.noise(0.34, 0.07, 1400, "bandpass", 0, 0.7); this.noise(0.3, 0.05, 260, "lowpass"); }
  sfxFireball() { this.noise(0.25, 0.14, 700, "bandpass"); this.tone(140, 0.25, "sawtooth", 0.07, 70); }
  sfxLava() { this.noise(0.3, 0.18, 400, "lowpass"); this.tone(90, 0.3, "square", 0.08, 40); }
  sfxRoar() { this.tone(80, 1.0, "sawtooth", 0.28, 40); this.noise(0.9, 0.28, 300, "lowpass"); }
  sfxScramble() { for (let i = 0; i < 6; i++) this.tone(300 + Math.random() * 1200, 0.07, "square", 0.05, null, i * 0.05); }
  sfxLevelUp() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, "square", 0.1, null, i * 0.1)); }
  sfxPhase() { this.tone(392, 0.15, "square", 0.08); this.tone(587, 0.2, "square", 0.08, null, 0.1); }
  sfxClick() { this.tone(660, 0.05, "square", 0.05); }
  sfxFreeze() { this.noise(0.5, 0.2, 5000, "highpass"); this.tone(1500, 0.5, "sine", 0.08, 400); }
  sfxHeal() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.16, "sine", 0.12, null, i * 0.07)); }
  sfxVictory() { [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((n, i) => { this.tone(n, 0.28, "square", 0.1, null, i * 0.13); this.tone(n / 2, 0.28, "triangle", 0.09, null, i * 0.13); }); }
  sfxDefeat() { [330, 311, 294, 261].forEach((f, i) => this.tone(f, 0.5, "sawtooth", 0.1, f * 0.95, i * 0.28)); }

  /* ---- music: a driving minor riff, drums while enemies are around, tenser against a boss ---- */
  startMusic(boss, locus) {
    this.stopMusic();
    this.boss = !!boss;
    this.locus = locus || 0;
    this.step = 0;
    const roots = [55, 58.27, 49, 51.91]; // A1, Bb1, G1, Eb1
    const root = roots[this.locus % 4];
    const riff = [0, 0, 3, 0, 5, 3, 7, 5];
    const stepMs = boss ? 150 : 185;
    this.musicTimer = setInterval(() => {
      if (volume.muted || volume.music <= 0.01 || !this.ensureCtx()) return;
      if (typeof game !== "undefined" && game.state !== "playing") return;
      const s = this.step++;
      const t0 = this.ctx.currentTime;
      const v = volume.music;
      const note = (f, dur, type, vol) => {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * v), t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0003, t0 + dur);
        o.connect(g); g.connect(this.ctx.destination);
        o.start(t0); o.stop(t0 + dur + 0.02);
      };
      const bar = Math.floor(s / 16) % 4;
      const shift = [0, 0, 5, 3][bar];
      const semi = riff[s % 8] + shift;
      note(root * Math.pow(2, semi / 12), 0.16, "sawtooth", 0.06);
      note(root * 2 * Math.pow(2, semi / 12), 0.12, "square", 0.02);
      const rampage = typeof game !== "undefined" && game.players && game.players.some((p) => p.rampage > 0);
      const fight = typeof game !== "undefined" && game.enemies && game.enemies.some((e) => !e.dead);
      if (fight || boss) {
        if (s % 4 === 0) note(50, 0.2, "sine", 0.22);
        if (s % 4 === 2) this.noise(0.05, 0.05 * v / 0.4, 6000, "highpass");
      }
      if (rampage && s % 2 === 0) note(root * 8 * Math.pow(2, [0, 3, 7, 10][(s / 2) % 4 | 0] / 12), 0.18, "square", 0.025);
      if (s % 16 === 0) note(root * 4 * Math.pow(2, shift / 12), 1.4, "triangle", 0.025);
    }, stepMs);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}

const sound = new SoundEngine();
