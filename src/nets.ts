import type { Field, Vec } from './sculpt';

/**
 * The same surface nets as cast() in sculpt.ts, for the many pieces of the people: plain numbers in arrays that are used again for the
 * next piece, nothing thrown away per point, and the slope read from the corners of the cell instead of asking the field four more
 * times. What it returns is only valid until the next call.
 */
export interface Net { count: number; pos: Float64Array; nor: Float64Array; dark: Float32Array; tris: number; index: Uint32Array }

let d = new Float32Array(0), id = new Int32Array(0), near = new Int32Array(0);
const net: Net = { count: 0, pos: new Float64Array(0), nor: new Float64Array(0), dark: new Float32Array(0), tris: 0, index: new Uint32Array(0) };
/** Gives the memory back when the last piece is done. */
export function release() { d = new Float32Array(0); id = new Int32Array(0); near = new Int32Array(0); net.pos = new Float64Array(0); net.nor = new Float64Array(0); net.dark = new Float32Array(0); net.index = new Uint32Array(0); }

const B = 4;
export function skin(f: Field, lo: Vec, hi: Vec, cell: number, shade: number): Net {
  const [x0, y0, z0] = lo, nx = Math.ceil((hi[0] - x0) / cell) + 1, ny = Math.ceil((hi[1] - y0) / cell) + 1, nz = Math.ceil((hi[2] - z0) / cell) + 1, sy = nx, sz = nx * ny, all = sz * nz, safe = B * cell * 0.87 * 1.8, narrow = 2 * cell * 0.87 * 2.4;
  if (d.length < all) { d = new Float32Array(all); id = new Int32Array(all); near = new Int32Array(all / 8 + 3 * nx * ny | 0); }
  id.fill(-1, 0, all); let blocks = 0;
  // Most of the box is empty or solid: ask once per block and look closer only near the skin, first at eighths of the block.
  const fill = (i: number, j: number, k: number, size: number, v: number) => { const ke = Math.min(nz, k + size), je = Math.min(ny, j + size), ie = Math.min(nx, i + size); for (let c = k; c < ke; c++) for (let b = j; b < je; b++) d.fill(v, c * sz + b * sy + i, c * sz + b * sy + ie); };
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const mid = f(x0 + (i + B / 2) * cell, y0 + (j + B / 2) * cell, z0 + (k + B / 2) * cell);
    if (Math.abs(mid) > safe) { fill(i, j, k, B, mid); continue; }
    near[blocks++] = i; near[blocks++] = j; near[blocks++] = k;
    for (let q = 0; q < 8; q++) {
      const a = i + (q & 1) * 2, b = j + (q & 2), c = k + (q >> 2) * 2; if (a >= nx || b >= ny || c >= nz) continue;
      const v = f(x0 + (a + 1) * cell, y0 + (b + 1) * cell, z0 + (c + 1) * cell); if (Math.abs(v) > narrow) { fill(a, b, c, 2, v); continue; }
      const ke = Math.min(nz, c + 2), je = Math.min(ny, b + 2), ie = Math.min(nx, a + 2);
      for (let r = c; r < ke; r++) for (let t = b; t < je; t++) for (let u = a; u < ie; u++) d[r * sz + t * sy + u] = u === a + 1 && t === b + 1 && r === c + 1 ? v : f(x0 + u * cell, y0 + t * cell, z0 + r * cell);
    }
  }
  let n = 0;
  for (let q = 0; q < blocks; q += 3) {
    const ie = Math.min(nx - 1, near[q] + B), je = Math.min(ny - 1, near[q + 1] + B), ke = Math.min(nz - 1, near[q + 2] + B);
    if (net.pos.length < (n + B * B * B) * 3) { const p = new Float64Array(net.pos.length * 2 + 24000), s = new Float64Array(p.length); p.set(net.pos); s.set(net.nor); net.pos = p; net.nor = s; }
    const { pos, nor } = net;
    for (let k = near[q + 2]; k < ke; k++) for (let j = near[q + 1]; j < je; j++) for (let i = near[q]; i < ie; i++) {
      const o = k * sz + j * sy + i, a = d[o], b = d[o + 1], c = d[o + sy], e = d[o + sy + 1], g = d[o + sz], h = d[o + sz + 1], l = d[o + sz + sy], m = d[o + sz + sy + 1];
      const side = a < 0; if (side === b < 0 && side === c < 0 && side === e < 0 && side === g < 0 && side === h < 0 && side === l < 0 && side === m < 0) continue;
      // The mean of the places where the twelve edges of the cell pass through the skin.
      let x = 0, y = 0, z = 0, w = 0, t = 0;
      if (a < 0 !== b < 0) { x += a / (a - b); w++; } if (c < 0 !== e < 0) { x += c / (c - e); y++; w++; } if (g < 0 !== h < 0) { x += g / (g - h); z++; w++; } if (l < 0 !== m < 0) { x += l / (l - m); y++; z++; w++; }
      if (a < 0 !== c < 0) { y += a / (a - c); w++; } if (g < 0 !== l < 0) { y += g / (g - l); z++; w++; } if (b < 0 !== e < 0) { y += b / (b - e); x++; w++; } if (h < 0 !== m < 0) { y += h / (h - m); x++; z++; w++; }
      if (a < 0 !== g < 0) { z += a / (a - g); w++; } if (b < 0 !== h < 0) { z += b / (b - h); x++; w++; } if (c < 0 !== l < 0) { z += c / (c - l); y++; w++; } if (e < 0 !== m < 0) { z += e / (e - m); x++; y++; w++; }
      x /= w; y /= w; z /= w; id[o] = n; t = n++ * 3;
      const u0 = b - a, u1 = e - c, u2 = h - g, u3 = m - l, v0 = c - a, v1 = e - b, v2 = l - g, v3 = m - h, w0 = g - a, w1 = h - b, w2 = l - c, w3 = m - e;
      let p = u0 + (u1 - u0) * y; nor[t] = p + (u2 + (u3 - u2) * y - p) * z; p = v0 + (v1 - v0) * x; nor[t + 1] = p + (v2 + (v3 - v2) * x - p) * z; p = w0 + (w1 - w0) * x; nor[t + 2] = p + (w2 + (w3 - w2) * x - p) * y;
      pos[t] = x0 + (i + x) * cell; pos[t + 1] = y0 + (j + y) * cell; pos[t + 2] = z0 + (k + z) * cell;
    }
  }
  if (net.index.length < n * 18) net.index = new Uint32Array(n * 18); // three quads belong to a point at most
  if (net.dark.length < n) net.dark = new Float32Array(net.pos.length / 3);
  const { pos, nor, dark, index } = net; let t = 0;
  for (let q = 0; q < blocks; q += 3) {
    const ie = Math.min(nx - 1, near[q] + B), je = Math.min(ny - 1, near[q + 1] + B), ke = Math.min(nz - 1, near[q + 2] + B);
    for (let k = Math.max(1, near[q + 2]); k < ke; k++) for (let j = Math.max(1, near[q + 1]); j < je; j++) for (let i = Math.max(1, near[q]); i < ie; i++) {
      const o = k * sz + j * sy + i, u = d[o] < 0;
      for (let axis = 0; axis < 3; axis++) {
        if (u === d[o + (axis === 0 ? 1 : axis === 1 ? sy : sz)] < 0) continue;
        const p = axis === 0 ? sy : axis === 1 ? sz : 1, r = axis === 0 ? sz : axis === 1 ? 1 : sy, a = id[o - p - r], b = id[o - r], c = id[o], e = id[o - p];
        if (a < 0 || b < 0 || c < 0 || e < 0) continue; // cannot happen while the field changes no faster than the margin allows
        index[t] = a; index[t + 3] = a; if (u) { index[t + 1] = b; index[t + 2] = c; index[t + 4] = c; index[t + 5] = e; } else { index[t + 1] = c; index[t + 2] = b; index[t + 4] = e; index[t + 5] = c; } t += 6;
      }
    }
  }
  const s0 = shade * 0.35, s1 = shade;
  for (let i = 0; i < n; i++) {
    const o = i * 3; let x = pos[o], y = pos[o + 1], z = pos[o + 2], gx = nor[o], gy = nor[o + 1], gz = nor[o + 2];
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1, off = Math.max(-cell, Math.min(cell, f(x, y, z))) * 0.7; gx /= l; gy /= l; gz /= l;
    pos[o] = x -= gx * off; pos[o + 1] = y -= gy * off; pos[o + 2] = z -= gz * off; nor[o] = gx; nor[o + 1] = gy; nor[o + 2] = gz;
    const w = Math.max(0, 1 - f(x + gx * s0, y + gy * s0, z + gz * s0) / s0) * 0.6 + Math.max(0, 1 - f(x + gx * s1, y + gy * s1, z + gz * s1) / s1) * 0.4;
    dark[i] = 1 - 0.75 * Math.min(1, w);
  }
  net.count = n; net.tris = t; return net;
}
