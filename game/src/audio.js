// Synthesised sound: prop engine, wind, ring chime, drop whistle, thuds.
// Everything is generated with WebAudio; M mutes. Starts on first input.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 620;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(lp); this.engineOsc2.connect(lp);
    lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
    // Wind: filtered noise, level follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.wind = ctx.createBufferSource();
    this.wind.buffer = buf; this.wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;
    this.wind.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    this.wind.start();
  }
  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 42 + throttle * 88;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying && !this.muted ? 0.05 + throttle * 0.075 : 0, t, 0.1);
    this.windGain.gain.setTargetAtTime(flying && !this.muted ? Math.min(0.11, speed / 1600) : 0, t, 0.15);
  }
  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  ring(combo) {
    const base = 660 + Math.min(combo, 8) * 55;
    this.tone(base, 0.32, 'sine', 0.18);
    this.tone(base * 1.5, 0.4, 'sine', 0.14, null, 0.07);
  }
  missionDone() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.17, null, i * 0.11));
  }
  dropWhistle() { this.tone(1500, 1.1, 'sine', 0.07, 420); }
  splash(good) {
    this.tone(good ? 880 : 220, 0.5, 'triangle', 0.16, good ? 1320 : 140);
    if (good) this.tone(1174, 0.5, 'sine', 0.12, null, 0.12);
  }
  thud(hard) { this.tone(hard ? 70 : 95, 0.35, 'sine', hard ? 0.32 : 0.18, 45); }
  stall() { this.tone(1180, 0.14, 'square', 0.045); }
  click() { this.tone(740, 0.07, 'triangle', 0.08); }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
