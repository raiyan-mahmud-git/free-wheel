import { clamp } from '../core/math.js';
import { SURF } from '../world/terrain.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.windGain = null;
    this.windFilter = null;
    this.tireGain = null;
    this.tireFilter = null;
    this.hubAccum = 0;
    this.birdTimer = 3.5;
  }
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.65 : 0.0;
    this.master.connect(this.ctx.destination);

    // Continuous pink-ish noise buffer for wind & tire roll
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      d[i] = (b0 + b1 + b2 + w * 0.08) * 1.4;
    }

    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = buf; windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 0.9;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();

    const tireSrc = this.ctx.createBufferSource();
    tireSrc.buffer = buf; tireSrc.loop = true;
    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'lowpass';
    this.tireFilter.frequency.value = 260;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0.0;
    tireSrc.connect(this.tireFilter).connect(this.tireGain).connect(this.master);
    tireSrc.start();
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.65 : 0.0, this.ctx.currentTime, 0.06);
  }
  silence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.windGain) this.windGain.gain.setTargetAtTime(0.0, t, 0.05);
    if (this.tireGain) this.tireGain.gain.setTargetAtTime(0.0, t, 0.05);
  }
  update(dt, speed, surf, grounded, pedaling, tucking, nightAmt, skid = 0) {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const absSpd = Math.abs(speed);

    // Wind rush scales dynamically with velocity & aero tuck
    const wVol = clamp(0.015 + Math.pow(absSpd / 20, 1.5) * 0.36 * (tucking ? 1.25 : 1.0), 0, 0.45);
    const wFreq = 260 + absSpd * 38;
    this.windGain.gain.setTargetAtTime(wVol, t, 0.08);
    this.windFilter.frequency.setTargetAtTime(wFreq, t, 0.08);

    // Tire roll texture by surface + brake skid hiss on loose surfaces
    if (grounded && absSpd > 0.35) {
      let mult = 0.14, freq = 340;
      if (surf === SURF.GRAVEL) { mult = 0.34; freq = 950; }
      else if (surf === SURF.GRASS) { mult = 0.22; freq = 620; }
      else if (surf === SURF.WATER) { mult = 0.42; freq = 1350; }
      else if (surf === SURF.BRIDGE) { mult = 0.28; freq = 520; }
      else if (surf === SURF.SAND) { mult = 0.26; freq = 420; }
      else if (surf === SURF.SNOW) { mult = 0.24; freq = 760; }
      else if (surf === SURF.ROCK) { mult = 0.30; freq = 680; }
      const skidBoost = skid > 0.05 ? skid * 0.18 : 0;
      const tv = clamp((absSpd / 14) * mult + skidBoost, 0, 0.45);
      this.tireGain.gain.setTargetAtTime(tv, t, 0.05);
      this.tireFilter.frequency.setTargetAtTime(freq + absSpd * 25 + skid * 900, t, 0.05);
    } else {
      this.tireGain.gain.setTargetAtTime(0, t, 0.06);
    }

    // Authentic freehub ratchet buzz when coasting!
    if (!pedaling && absSpd > 2.2) {
      this.hubAccum += dt * (absSpd * 3.8);
      if (this.hubAccum >= 1.0) {
        this.hubAccum -= Math.floor(this.hubAccum);
        this._tickHub(clamp(absSpd / 18, 0.15, 0.8));
      }
    }

    // Ambient distant birdsong in daylight
    this.birdTimer -= dt;
    if (this.birdTimer <= 0 && nightAmt < 0.5) {
      this.birdTimer = 4.5 + Math.random() * 8.0;
      this._birdChirp();
    }
  }
  _tickHub(vol) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2400 + Math.random() * 250, t);
    osc.frequency.exponentialRampToValueAtTime(820, t + 0.012);
    g.gain.setValueAtTime(0.025 * vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.016);
  }
  _birdChirp() {
    const t = this.ctx.currentTime;
    const base = 2400 + Math.random() * 1400;
    for (let i = 0; i < 2; i++) {
      const s = t + i * 0.13;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, s);
      osc.frequency.exponentialRampToValueAtTime(base * 1.28, s + 0.06);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, s + 0.1);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(0.018, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.11);
      osc.connect(g).connect(this.master);
      osc.start(s); osc.stop(s + 0.12);
    }
  }
  bell() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    for (let strike = 0; strike < 2; strike++) {
      const s = t + strike * 0.13;
      [2380, 4760, 6210].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, s);
        const amp = [0.22, 0.09, 0.04][i];
        g.gain.setValueAtTime(0.0001, s);
        g.gain.linearRampToValueAtTime(amp, s + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.95 / (i + 1));
        osc.connect(g).connect(this.master);
        osc.start(s); osc.stop(s + 1.0);
      });
    }
  }
  shift() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.032);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.04);
  }
  thump(intensity = 0.5) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.22 * clamp(intensity, 0.15, 1.0), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.15);
  }
  chime() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const s = t + i * 0.07;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, s);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.linearRampToValueAtTime(0.11, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.9);
      osc.connect(g).connect(this.master);
      osc.start(s); osc.stop(s + 0.95);
    });
  }
}

export const audio = new AudioEngine();
