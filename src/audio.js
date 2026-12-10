// Syntetizované zvuky (bez souborů): motor, siréna, klakson, náraz, zvonek tramvaje, jingly
export class Audio {
  constructor() { this.ctx = null; this.on = true; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.6 : 0; this.master.connect(c.destination);
    // motor
    this.eng = c.createOscillator(); this.eng.type = 'sawtooth'; this.eng2 = c.createOscillator(); this.eng2.type = 'square';
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 500;
    this.engG = c.createGain(); this.engG.gain.value = 0;
    this.eng.connect(this.engF); this.eng2.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.master);
    this.eng.start(); this.eng2.start();
    // siréna
    this.sir = c.createOscillator(); this.sir.type = 'triangle'; this.sirG = c.createGain(); this.sirG.gain.value = 0;
    this.sir.connect(this.sirG); this.sirG.connect(this.master); this.sir.start();
    // město – šum
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = last * 0.98 + (Math.random() * 2 - 1) * 0.02; d[i] = last * 4; }
    this.noiseBuf = buf;
    const n = c.createBufferSource(); n.buffer = buf; n.loop = true; const ng = c.createGain(); ng.gain.value = 0.05; n.connect(ng); ng.connect(this.master); n.start();
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.6 : 0; }
  suspend() { this.ctx && this.ctx.suspend(); }
  engine(active, speed, throttle) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const gear = Math.min(5, Math.floor(speed / 9)), rpm = 0.25 + ((speed - gear * 9) / 9) * 0.6 + throttle * 0.15;
    const f = 38 + rpm * 70 + gear * 6;
    this.eng.frequency.setTargetAtTime(f, t, 0.05); this.eng2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engF.frequency.setTargetAtTime(300 + throttle * 900 + speed * 10, t, 0.08);
    this.engG.gain.setTargetAtTime(active ? 0.10 + throttle * 0.08 : 0, t, 0.1);
  }
  siren(vol) {
    if (!this.ctx) return; const t = this.ctx.currentTime, ph = (t % 1.2) < 0.6;
    this.sir.frequency.setTargetAtTime(ph ? 760 : 1020, t, 0.02);
    this.sirG.gain.setTargetAtTime(vol * 0.07, t, 0.1);
  }
  tone(freqs, dur = 0.12, type = 'square', vol = 0.12, gap = 0) {
    if (!this.ctx) return; const c = this.ctx; let t = c.currentTime;
    for (const f of freqs) {
      const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02); t += gap || dur * 0.8;
    }
  }
  horn() { this.tone([392, 494], 0.35, 'square', 0.08, 0.001); }
  bell(dist = 0) { const v = Math.max(0, 0.14 - dist / 600); if (v > 0.01) this.tone([1320, 1320], 0.18, 'triangle', v, 0.22); }
  pickup() { this.tone([660, 880, 1320], 0.12, 'triangle', 0.15); }
  success() { this.tone([523, 659, 784, 1046], 0.2, 'triangle', 0.18); }
  fail() { this.tone([392, 330, 262], 0.25, 'sawtooth', 0.1); }
  crash(v) {
    if (!this.ctx || !this.noiseBuf) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    s.buffer = this.noiseBuf; f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(0.5 * v + 0.1, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.4);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(c.currentTime + 0.45);
  }
}
