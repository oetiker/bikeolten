import * as THREE from 'three';
import { once } from './device';
import { random } from './kit';
import { atOnce } from './slices';

/** Layers of the plant texture. Cards with leaves come first, then the closed surfaces. */
export const LIME = 0, PLANE = 1, HORNBEAM = 2, SPRUCE = 3, DENSE = 4, NEEDLES = 5, BARK = 6, FLAKY = 7;
const N = 512, LAYERS = 8;

type Pen = OffscreenCanvasRenderingContext2D;
type Hsl = [h: number, s: number, l: number];
const css = ([h, s, l]: Hsl) => `hsl(${h} ${s}% ${l}%)`;

/** One leaf, its stalk at the origin and its tip up at height -1. */
const outline: Record<number, (c: Pen) => void> = {
  [LIME](c) { // heart-shaped with a drawn-out tip
    c.moveTo(0, -0.08); c.bezierCurveTo(-0.3, 0.12, -0.56, -0.18, -0.44, -0.5); c.bezierCurveTo(-0.34, -0.74, -0.12, -0.8, 0, -1);
    c.bezierCurveTo(0.12, -0.8, 0.36, -0.74, 0.46, -0.48); c.bezierCurveTo(0.56, -0.16, 0.28, 0.12, 0, -0.08);
  },
  [PLANE](c) { // five pointed lobes
    c.moveTo(0, 0);
    for (const [x, y] of [[-0.2, -0.12], [-0.55, -0.16], [-0.34, -0.36], [-0.62, -0.66], [-0.22, -0.62], [0, -1], [0.22, -0.62], [0.62, -0.66], [0.34, -0.36], [0.55, -0.16], [0.2, -0.12]]) c.lineTo(x, y);
  },
  [HORNBEAM](c) { c.moveTo(0, 0); c.bezierCurveTo(-0.38, -0.16, -0.36, -0.66, 0, -1); c.bezierCurveTo(0.36, -0.66, 0.38, -0.16, 0, 0); },
};

function leaf(c: Pen, kind: number, x: number, y: number, size: number, turn: number, squash: number, [h, s, l]: Hsl) {
  c.save(); c.translate(x, y); c.rotate(turn); c.scale(size * squash, size);
  const g = c.createLinearGradient(-0.5, 0, 0.5, -0.2);
  // The two halves are folded along the rib and catch the light differently.
  g.addColorStop(0, css([h, s, l * 1.14])); g.addColorStop(0.49, css([h, s, l * 1.02])); g.addColorStop(0.51, css([h + 4, s, l * 0.82])); g.addColorStop(1, css([h + 5, s, l * 0.74]));
  c.fillStyle = g; c.beginPath(); outline[kind](c); c.closePath(); c.fill();
  c.strokeStyle = css([h - 6, s * 0.8, l * 1.35]); c.lineWidth = 0.028; c.globalAlpha = 0.55;
  c.beginPath(); c.moveTo(0, 0.12); c.lineTo(0, -0.9);
  for (const t of [-0.22, -0.42, -0.6]) { c.moveTo(-0.28, t - 0.14); c.lineTo(0, t); c.lineTo(0.28, t - 0.14); }
  c.stroke(); c.restore();
}

/** Leaves from the shaded inside to the sunlit outside; `wrap` repeats them over the edges for a closed, tiling surface. */
function foliage(c: Pen, kind: number, count: number, size: number, hue: number, seed: number, wrap = false) {
  const rnd = random(seed), a = rnd() * 6, edge = (t: number) => 0.37 + 0.06 * Math.sin(t * 3 + a) + 0.05 * Math.sin(t * 7 + a * 2);
  const twigs = Array.from({ length: wrap ? 0 : 7 }, (_, i) => [(i - 3) * 0.42 + rnd() * 0.3 - 0.15, 0.3 + rnd() * 0.1]);
  c.lineCap = 'round';
  for (const [t, r] of twigs) {
    c.strokeStyle = '#4c3f2c'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(N / 2, N * 0.7);
    c.quadraticCurveTo(N / 2 + Math.sin(t) * N * r * 0.4, N * 0.5, N / 2 + Math.sin(t) * N * r, N * (0.56 - Math.cos(t) * r)); c.stroke();
  }
  for (let i = 0; i < count; i++) {
    const depth = i / count;
    let x = rnd() * N, y = rnd() * N, turn = rnd() * 6.283;
    if (!wrap) {
      const t = rnd() * 6.283, r = edge(t) * Math.sqrt(rnd());
      x = N * (0.5 + Math.sin(t) * r); y = N * (0.5 - Math.cos(t) * r);
      turn = Math.atan2(x - N / 2, N * 0.72 - y) + (rnd() - 0.5) * 1.7; // away from the twig
    }
    const l = 16 + 16 * depth + rnd() * 7, tone: Hsl = [hue + (rnd() - 0.5) * 16 - depth * 5, 27 + rnd() * 12, l], s = size * (0.75 + rnd() * 0.45), squash = 0.55 + rnd() * 0.5;
    for (const dx of wrap ? [-N, 0, N] : [0]) for (const dy of wrap ? [-N, 0, N] : [0])
      if (x + dx > -size && x + dx < N + size && y + dy > -size && y + dy < N + size) leaf(c, kind, x + dx, y + dy, s, turn, squash, tone);
  }
}

/** A spruce branch seen from above: the axis runs from the bottom edge upwards, twigs with short needles branch off twice. */
function spray(c: Pen, seed: number) {
  const rnd = random(seed);
  const twig = (x: number, y: number, a: number, long: number, l: number, order: number) => {
    const n = Math.ceil(long / 2.1), dx = Math.sin(a), dy = -Math.cos(a);
    c.strokeStyle = '#4a3b29'; c.lineWidth = order ? 1.8 : 3.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx * long, y + dy * long); c.stroke();
    if (order < 2) for (let i = 1; i < (order ? 7 : 19); i++) {
      const t = i / (order ? 7 : 19), s = i % 2 * 2 - 1, reach = order ? long * 0.34 * (1 - t * 0.7) : N * 0.3 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)) ** 0.7;
      twig(x + dx * long * t, y + dy * long * t, a + s * (0.75 + rnd() * 0.35), reach * (0.7 + rnd() * 0.45), l + (rnd() - 0.4) * 4, order + 1);
    }
    c.lineWidth = 1.7;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = i / n, r = 10 * (0.7 + rnd() * 0.5), b = a + s * (0.5 + rnd() * 0.5), px = x + dx * long * t, py = y + dy * long * t;
      c.strokeStyle = css([92 + rnd() * 26, 17 + rnd() * 10, l * (0.7 + rnd() * 0.6) * (0.8 + 0.4 * t)]);
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.sin(b) * r, py - Math.cos(b) * r); c.stroke();
    }
  };
  twig(N * 0.5, N * 0.98, 0, N * 0.92, 18, 0); twig(N * 0.5, N * 0.98, 0.03, N * 0.9, 23, 0);
}

/** Bare twigs, fanning out from the middle of the bottom edge: only their alpha is used, kept in layers whose surface is closed. */
function twigs(c: Pen, seed: number) {
  const rnd = random(seed); c.strokeStyle = '#fff'; c.lineCap = 'round';
  const grow = (x: number, y: number, a: number, long: number, wide: number, order: number) => {
    const bend = (rnd() - 0.5) * 0.5, n = order ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const u = x + Math.sin(a) * long / n, v = y - Math.cos(a) * long / n;
      c.lineWidth = Math.max(1.5, wide * (1 - i / n * 0.6)); c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); x = u; y = v; a += bend / n + (rnd() - 0.5) * 0.12;
      // Side twigs stand off alternately, the longest in the middle.
      if (order < 3 && i) grow(x, y, a + (i % 2 * 2 - 1) * (0.45 + rnd() * 0.45), long * (order ? 0.5 : 0.62) * (1 - i / n * 0.55) * (0.7 + rnd() * 0.5), wide * 0.55, order + 1);
    }
  };
  for (const a of [-0.55, 0.02, 0.5]) grow(N * 0.5, N * 0.99, a + (rnd() - 0.5) * 0.2, N * (a * a > 0.1 ? 0.66 : 0.86), 6, 0);
}
/** Leaves lying on the ground, one tile; again only the alpha counts. */
function litter(c: Pen, seed: number) {
  const rnd = random(seed);
  for (let i = 0; i < 420; i++) { const x = rnd() * N, y = rnd() * N, turn = rnd() * 6.3, size = 13 + rnd() * 9, squash = 0.5 + rnd() * 0.5; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) if (Math.abs(x + dx - N / 2) < N * 0.56 && Math.abs(y + dy - N / 2) < N * 0.56) leaf(c, i % 3 ? LIME : HORNBEAM, x + dx, y + dy, size, turn, squash, [40, 60, 50]); }
}

/** Smooth noise that repeats after `cx` by `cy` cells. */
function lattice(cx: number, cy: number, seed: number) {
  const rnd = random(seed), v = Float32Array.from({ length: cx * cy }, rnd);
  return (x: number, y: number) => {
    x = ((x % 1) + 1) % 1 * cx; y = ((y % 1) + 1) % 1 * cy;
    const i = Math.floor(x), j = Math.floor(y), a = i % cx, b = (i + 1) % cx, c = (j % cy) * cx, d = ((j + 1) % cy) * cx;
    let s = x - i, t = y - j; s = s * s * (3 - 2 * s); t = t * t * (3 - 2 * t);
    return (v[c + a] * (1 - s) + v[c + b] * s) * (1 - t) + (v[d + a] * (1 - s) + v[d + b] * s) * t;
  };
}

/** The closed bark of one layer, with a break after every 64 rows. */
function* bark(out: Uint8Array, flaky: boolean): Generator<void> {
  const bend = lattice(5, 3, 1), ridge = lattice(26, 5, 2), fine = lattice(60, 24, 3), moss = lattice(4, 3, 4), dust = lattice(130, 130, 5), patch = lattice(9, 7, 6), patch2 = lattice(15, 12, 7);
  for (let j = 0; j < N; j++) {
    if (j % 64 === 63) yield;
    for (let i = 0; i < N; i++) {
      const x = i / N, y = j / N, k = (j * N + i) * 4;
      let r: number, g: number, b: number;
      if (flaky) {
        // Plane trees shed their bark in plates: olive, grey and fresh cream lie side by side.
        const u = x + bend(x, y) * 0.05, p = patch(u, y) * 0.65 + patch2(u, y) * 0.35, l = 0.86 + dust(x, y) * 0.16 + fine(x, y) * 0.1;
        const [cr, cg, cb] = p > 0.6 ? [186, 178, 146] : p > 0.47 ? [142, 138, 108] : p > 0.36 ? [112, 106, 86] : [92, 86, 72];
        const rim = Math.min(...[0.6, 0.47, 0.36].map(e => Math.abs(p - e))) < 0.008 ? 0.8 : 1;
        r = cr * l * rim; g = cg * l * rim; b = cb * l * rim;
      } else {
        const u = x + bend(x, y) * 0.07, f = Math.abs(ridge(u, y) * 0.75 + ridge(u * 2, y * 2 + 0.3) * 0.25 - 0.5) * 2;
        const l = 0.66 + 0.42 * Math.min(1, f * 2.2) + (fine(x, y) - 0.5) * 0.3 + (dust(x, y) - 0.5) * 0.22, m = Math.max(0, moss(x, y) - 0.5) * 0.7;
        r = 124 * l * (1 - m * 0.3); g = 112 * l * (1 + m * 0.1); b = 95 * l * (1 - m * 0.3);
      }
      out[k] = Math.min(255, r); out[k + 1] = Math.min(255, g); out[k + 2] = Math.min(255, b); out[k + 3] = 255;
    }
  }
}

let made: THREE.DataArrayTexture | undefined;
/** All leaves and barks, drawn once at the start. */
export function plantTexture(): THREE.DataArrayTexture { return made ?? atOnce(painting()); }
/** The same in slices, one layer after the other: `plantTexture` finds it done afterwards, and whoever asks before draws it at once. */
export function* painting(): Generator<void, THREE.DataArrayTexture> {
  if (made) return made;
  const data = new Uint8Array(N * N * 4 * LAYERS), c = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true })!;
  const draw = (layer: number, back: string | null, paint: () => void) => {
    c.clearRect(0, 0, N, N);
    if (back) { c.fillStyle = back; c.fillRect(0, 0, N, N); }
    paint();
    const px = c.getImageData(0, 0, N, N).data, sum = [0, 0, 0, 1e-6];
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) { sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; sum[3]++; }
    // Empty pixels get the mean colour, or the leaves would grow dark rims in the smaller mip levels.
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 8) for (let k = 0; k < 3; k++) px[i + k] = sum[k] / sum[3];
    data.set(px, layer * N * N * 4);
  };
  draw(LIME, null, () => foliage(c, LIME, 165, 46, 85, 3)); yield;
  draw(PLANE, null, () => foliage(c, PLANE, 105, 62, 80, 5)); yield;
  draw(HORNBEAM, null, () => foliage(c, HORNBEAM, 180, 44, 89, 8)); yield;
  draw(SPRUCE, null, () => spray(c, 4)); yield;
  draw(DENSE, 'hsl(88 32% 15%)', () => foliage(c, LIME, 620, 54, 86, 9, true)); yield;
  draw(NEEDLES, 'hsl(100 20% 11%)', () => { const r = random(6); for (let i = 0; i < 5200; i++) { const x = r() * N, y = r() * N, a = r() * 6.3; c.strokeStyle = css([92 + r() * 26, 21, 10 + 17 * r() * (0.5 + i / 10400)]); c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); c.stroke(); } }); yield;
  yield* bark(data.subarray(BARK * N * N * 4, (BARK + 1) * N * N * 4), false); yield;
  yield* bark(data.subarray(FLAKY * N * N * 4, (FLAKY + 1) * N * N * 4), true); yield;
  // What the closed layers have no use for: their alpha holds the bare twigs of winter and the leaves on the ground, so that no season needs a texture of its own.
  const hide = (layer: number, paint: () => void) => {
    c.clearRect(0, 0, N, N); paint(); const px = c.getImageData(0, 0, N, N).data, at = layer * N * N * 4;
    for (let i = 3; i < px.length; i += 4) data[at + i] = px[i];
  };
  hide(BARK, () => twigs(c, 11)); yield; hide(FLAKY, () => twigs(c, 27)); yield; hide(DENSE, () => litter(c, 5)); yield;
  if (made) return made; // somebody could not wait: all plants share one picture
  made = once(new THREE.DataArrayTexture(data, N, N, LAYERS));
  made.colorSpace = THREE.SRGBColorSpace; made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.minFilter = THREE.LinearMipmapLinearFilter; made.magFilter = THREE.LinearFilter;
  made.generateMipmaps = true; made.anisotropy = 4; made.needsUpdate = true;
  return made;
}
