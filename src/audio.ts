/** All sounds are synthesised, so there is nothing to download. */
export class Sound {
  private ctx?: AudioContext;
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

  private tone(f: number, length: number, volume: number, delay = 0, type: OscillatorType = 'sine') {
    const c = this.ctx; if (!c || this.muted) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + length);
  }
  bell() { for (const d of [0, 0.13]) { this.tone(2350, 0.9, 0.12, d); this.tone(3720, 0.6, 0.06, d); this.tone(5900, 0.3, 0.03, d); } }
  /** Another cyclist rings back: a smaller bell, quieter with the distance. */
  answer(distance: number) { const v = 0.09 / (1 + distance * 0.12); for (const d of [0.45, 0.6]) { this.tone(2790, 0.7, v, d); this.tone(4410, 0.45, v / 2, d); } }
  found() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 1.1, 0.12, i * 0.11, 'triangle')); }
  bump(strength: number) { this.tone(70, 0.18, Math.min(0.35, 0.06 * strength), 0, 'square'); }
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
