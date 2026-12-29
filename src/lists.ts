/** The long lists of numbers in the head of town.bin (`shorten` in tools/tiles.py): "~count/stride/scale" stands for numbers that lie in one array of bytes. */

/** Puts the lists back in their places, in the order in which they were taken out. */
export function lengthen(head: unknown, data: Uint8Array): unknown {
  let at = 0;
  /** Seven bits a byte, the lowest first; the sign is the lowest bit of all. */
  const next = () => { let v = 0, f = 1, b; do { b = data[at++]; v += (b & 127) * f; f *= 128; } while (b > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const list = (text: string) => {
    const [n, stride, scale] = text.slice(1).split('/').map(Number), out = new Array<number>(n).fill(0);
    // Every column by itself: how much more or less it grows than the step before.
    for (let c = 0; c < stride; c++) for (let i = c, last = 0, step = 0; i < n; i += stride) { const v = next() + last + step; step = i >= stride ? v - last : 0; last = v; out[i] = v / scale; }
    return out;
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v[0] === '~' ? list(v) : v;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = walk(v[i]); return v; }
    if (v && typeof v === 'object') { const o = v as Record<string, unknown>; for (const k in o) o[k] = walk(o[k]); }
    return v;
  };
  return walk(head);
}
