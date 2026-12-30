/** Church bells and distant bangs for the show in src/finale.ts, all of it computed: there is nothing to download. */

/** Partials of a bell: times the strike note, strength, seconds until a third is left. The third above it is a small one, as in most bells. */
const PARTIALS: [ratio: number, strength: number, long: number][] = [[0.5, 0.42, 4.2], [1, 0.5, 2.6], [1.0028, 0.2, 2.4], [1.189, 0.46, 2.1], [1.193, 0.2, 1.9], [1.5, 0.16, 1.1], [2, 0.8, 1.35], [2.006, 0.34, 1.2], [2.52, 0.16, 0.7], [3.01, 0.32, 0.62], [4.17, 0.2, 0.36], [5.43, 0.12, 0.22], [6.8, 0.07, 0.14], [8.2, 0.05, 0.09]];
/** Strike note of the bell that is computed; the others are the same one, played slower or faster, and so also ring longer or shorter. */
const NOTE = 294;
/** The peal, large to small: note in Hz, seconds between two strokes, place from left to right. */
const PEAL: [note: number, every: number, side: number][] = [[196, 1.63, -0.35], [247, 1.41, 0.3], [294, 1.27, -0.12], [330, 1.16, 0.42], [392, 1.01, 0.08]];

export class Peal {
  /** Everything runs through here; silent when the sound of the game is off. */
  readonly out: GainNode;
  private room: ConvolverNode; private dry: GainNode; private bell: AudioBuffer; private boom: AudioBuffer; private crack: AudioBuffer;
  private next: number[]; private left = 0;

  constructor(private ctx: BaseAudioContext) {
    const rate = ctx.sampleRate, out = this.out = ctx.createGain(), press = ctx.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 5; press.release.value = 0.4;
    this.dry = ctx.createGain(); this.dry.connect(press); press.connect(out); out.connect(ctx.destination);
    // The town answers: two seconds of noise that dies away and loses its brightness.
    const echo = ctx.createBuffer(2, rate * 2.2, rate); for (const c of [0, 1]) { const d = echo.getChannelData(c); let low = 0; for (let i = 0; i < d.length; i++) { const s = i / rate; low += (Math.random() * 2 - 1 - low) * (0.32 * Math.exp(-s * 1.3) + 0.03); d[i] = low * Math.exp(-s * 2.6) * Math.min(1, s * 60); } }
    this.room = ctx.createConvolver(); this.room.buffer = echo; const wet = ctx.createGain(); wet.gain.value = 0.55; this.room.connect(wet).connect(press);
    this.bell = ctx.createBuffer(1, rate * 7, rate); const b = this.bell.getChannelData(0);
    // Each partial is a turning pointer, which spares some four million sines.
    for (const [ratio, strength, long] of PARTIALS) {
      const w = 2 * Math.PI * NOTE * ratio / rate, shrink = Math.exp(-1 / (long * rate)), c = Math.cos(w) * shrink, s = Math.sin(w) * shrink, n = Math.min(b.length, long * 7 * rate); let x = 0, y = strength * 0.22;
      for (let i = 0; i < n; i++) { b[i] += x; const q = x * c + y * s; y = y * c - x * s; x = q; }
    }
    let knock = 0; for (let i = 0; i < b.length; i++) { const s = i / rate; if (s < 0.05) { knock += (Math.random() * 2 - 1 - knock) * 0.4; b[i] += knock * 0.16 * Math.exp(-s * 90); } b[i] *= Math.min(1, s / 0.003) * Math.min(1, (7 - s) / 0.8); }
    // A bang far away: the high part is lost on the way, a low push and a rolling tail are left.
    this.boom = ctx.createBuffer(1, rate * 1.8, rate); const d = this.boom.getChannelData(0); let l1 = 0, l2 = 0;
    for (let i = 0; i < d.length; i++) { const s = i / rate; l1 += (Math.random() * 2 - 1 - l1) * 0.09; l2 += (l1 - l2) * 0.09; d[i] = (l2 * 4.2 * Math.exp(-s * 4.2) + Math.sin(2 * Math.PI * (62 * s - 14 * s * s)) * 0.5 * Math.exp(-s * 8)) * Math.min(1, s / 0.012) * Math.min(1, (1.8 - s) / 0.3); }
    this.crack = ctx.createBuffer(1, rate * 1.6, rate); const e = this.crack.getChannelData(0);
    for (let k = 0; k < 130; k++) { const at = Math.floor((0.1 + 1.4 * Math.random() ** 0.8) * rate), v = 0.1 + 0.4 * Math.random(); for (let i = 0; i < 260 && at + i < e.length; i++) e[at + i] += (Math.random() * 2 - 1) * v * Math.exp(-i / 45); }
    this.next = PEAL.map((_, i) => (PEAL.length - 1 - i) * 1.1); // the smallest begins
  }

  private play(buffer: AudioBuffer, when: number, volume: number, pace: number, side: number, dull: number, echo: number) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner(), e = c.createGain(); s.buffer = buffer; s.playbackRate.value = pace; g.gain.value = volume; f.type = 'lowpass'; f.frequency.value = dull; p.pan.value = Math.max(-0.9, Math.min(0.9, side)); e.gain.value = echo;
    s.connect(f).connect(g).connect(p); p.connect(this.dry); p.connect(e).connect(this.room); s.start(when);
  }

  /** Rings on until `clock` (seconds since the start of the show), as loud as `swell`; to be called often. */
  ring(clock: number, swell: number) {
    PEAL.forEach(([note, every, side], i) => {
      while (this.next[i] < clock + 0.08) {
        // A swinging bell is struck on both sides, one a little harder than the other, and never quite in time.
        const stroke = this.next[i]; this.next[i] += every * (0.985 + 0.03 * Math.random()); if (swell < 0.01 || stroke < clock - 0.3) continue;
        this.play(this.bell, this.ctx.currentTime + Math.max(0, stroke - clock), swell * 0.2 * (this.left++ % 2 ? 0.86 : 1) * (0.92 + 0.16 * Math.random()), note / NOTE, side, 5200, 0.8);
      }
    });
  }
  /** A burst that far away, now. `size` 1 is an ordinary one. */
  bang(distance: number, side: number, size: number) { this.play(this.boom, this.ctx.currentTime, 0.75 * size / (1 + distance / 260), 0.85 + 0.35 * Math.random(), side * 0.7, 3000 / (1 + distance / 160), 1); }
  crackle(distance: number, side: number) { this.play(this.crack, this.ctx.currentTime, 0.13 / (1 + distance / 260), 0.9 + 0.3 * Math.random(), side * 0.7, 5200 / (1 + distance / 400), 0.5); }
  end() { this.out.disconnect(); }
}
