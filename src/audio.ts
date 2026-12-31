/** All sounds are synthesised, so there is nothing to download. */
export class Sound {
  ctx?: AudioContext;
  private wind?: GainNode; private windTone?: BiquadFilterNode; private train?: GainNode; private tick = 0;
  muted = false;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = this.ctx = new AudioContext();
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type: BiquadFilterType, f: number) => {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; s.loop = true; b.type = type; b.frequency.value = f; g.gain.value = 0;
      s.connect(b).connect(g).connect(ctx.destination); s.start();
      return { g, b };
    };
    const w = loop('bandpass', 500), t = loop('lowpass', 160);
    this.wind = w.g; this.windTone = w.b; this.train = t.g;
  }

  /** There is nothing to hear any more: the device of the sound is given back. */
  stop() { void this.ctx?.suspend(); }

  private tone(f: number, length: number, volume: number, delay = 0, type: OscillatorType = 'sine') {
    const c = this.ctx; if (!c || this.muted) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + length);
  }
  bell() { for (const d of [0, 0.13]) { this.tone(2350, 0.9, 0.12, d); this.tone(3720, 0.6, 0.06, d); this.tone(5900, 0.3, 0.03, d); } }
  /** Another cyclist rings back: a smaller bell, quieter with the distance. */
  answer(distance: number) { const v = 0.09 / (1 + distance * 0.12); for (const d of [0.45, 0.6]) { this.tone(2790, 0.7, v, d); this.tone(4410, 0.45, v / 2, d); } }
  /**
   * A crow calls: a rough "kraah", for a rook lower and flatter. A saw-toothed tone whose pitch rises and falls and that rattles about seventy times a second, through the
   * two resonances of the throat. `side`: -1 left to 1 right.
   */
  caw(distance: number, side: number, rook: boolean, times: number) {
    const c = this.ctx, loud = 0.2 / (1 + (distance / 9) ** 1.25); if (!c || this.muted || loud < 0.0015) return;
    const out = c.createGain(), pan = c.createStereoPanner(), air = c.createBiquadFilter(), f = (rook ? 395 : 505) * (0.94 + Math.random() * 0.12), long = rook ? 0.3 : 0.34; let t = c.currentTime + 0.02 + distance / 340;
    air.type = 'lowpass'; air.frequency.value = 9000 / (1 + distance / 45); pan.pan.value = Math.max(-0.8, Math.min(0.8, side * 0.8)); out.gain.value = loud; out.connect(air).connect(pan).connect(c.destination);
    for (let i = 0; i < times; i++) {
      const o = c.createOscillator(), rough = c.createOscillator(), depth = c.createGain(), g = c.createGain(), end = t + long * (0.9 + Math.random() * 0.2); o.type = 'sawtooth'; rough.type = 'square'; rough.frequency.value = 62 + Math.random() * 22; depth.gain.value = f * 0.13;
      o.frequency.setValueAtTime(f * 0.86, t); o.frequency.linearRampToValueAtTime(f * 1.1, t + long * 0.3); o.frequency.linearRampToValueAtTime(f * 0.8, end); rough.connect(depth).connect(o.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.035); g.gain.setValueAtTime(1, t + long * 0.55); g.gain.exponentialRampToValueAtTime(0.001, end);
      for (const [tone, q, v] of rook ? [[1050, 2.2, 1], [2100, 3, 0.5]] : [[1450, 2.4, 1], [2650, 3, 0.7]]) { const b = c.createBiquadFilter(), w = c.createGain(); b.type = 'bandpass'; b.frequency.value = tone; b.Q.value = q; w.gain.value = v; o.connect(b).connect(w).connect(g); }
      g.connect(out); o.start(t); rough.start(t); o.stop(end); rough.stop(end); t = end + 0.12 + Math.random() * 0.16;
    }
  }
  found() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 1.1, 0.12, i * 0.11, 'triangle')); }
  bump(strength: number) { this.tone(70, 0.18, Math.min(0.35, 0.06 * strength), 0, 'square'); }
  /** The mat of a trampoline lets go: a soft low tone that rises; `v` is the speed upwards in m/s. */
  spring(v: number) {
    const c = this.ctx; if (!c || this.muted) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime, f = 85 + v * 9;
    o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.1, t + 0.22); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.min(0.3, 0.05 + v * 0.028), t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.36); this.tone(48, 0.12, Math.min(0.2, v * 0.025));
  }
  /** A shoe on the ground; `v` is the speed in m/s. */
  step(v: number) { this.tone(95 + Math.random() * 30, 0.07, Math.min(0.05, 0.012 + v * 0.006), 0, 'triangle'); this.tone(420 + Math.random() * 160, 0.03, 0.006, 0.01, 'triangle'); }
  /** Wheels in shallow water. */
  wade() { for (let i = 0; i < 3; i++) this.tone(500 + Math.random() * 900, 0.09, 0.02, i * 0.04, 'triangle'); }
  /** Last seconds of a flight. */
  beep() { this.tone(980, 0.12, 0.05); }
  private jet?: GainNode; private jetTone?: BiquadFilterNode;
  /** The nozzles: rushing air with a growl below it; `thrust` 0 to 1. */
  thrust(k: number) {
    const c = this.ctx; if (!c || (!this.jet && k < 0.02)) return;
    if (!this.jet) {
      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); let low = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; low += (w - low) * 0.06; d[i] = w * 0.35 + low * 2.4; }
      const s = c.createBufferSource(), b = this.jetTone = c.createBiquadFilter(), g = this.jet = c.createGain(); s.buffer = n; s.loop = true; b.type = 'lowpass'; b.Q.value = 0.8; g.gain.value = 0; s.connect(b).connect(g).connect(c.destination); s.start();
    }
    this.jet.gain.setTargetAtTime(this.muted || k < 0.02 ? 0 : 0.03 + 0.11 * k, c.currentTime, 0.09); this.jetTone!.frequency.setTargetAtTime(260 + 1300 * k * k, c.currentTime, 0.12);
  }
  splash() { for (let i = 0; i < 9; i++) this.tone(300 + Math.random() * 900, 0.2, 0.06, i * 0.03, 'triangle'); }

  update(dt: number, speed: number, coasting: boolean, train: number) {
    const c = this.ctx; if (!c) return;
    const on = this.muted ? 0 : 1;
    this.wind!.gain.setTargetAtTime(on * Math.min(0.16, speed * speed * 0.0011), c.currentTime, 0.2);
    this.windTone!.frequency.setTargetAtTime(300 + speed * 55, c.currentTime, 0.2);
    this.train!.gain.setTargetAtTime(on * Math.max(0, 0.5 * (1 - train / 110)), c.currentTime, 0.3);
    if (coasting && speed > 1.5) { this.tick += dt * speed * 3; if (this.tick > 1) { this.tick = 0; this.tone(3100, 0.012, 0.018, 0, 'square'); } }
  }
}
