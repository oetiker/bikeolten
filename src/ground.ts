import * as THREE from 'three';
import { device } from './device';
import type { Pavement } from './pavement';
import { Far } from './far';
import { light } from './glass';
import { Pace } from './kit';
import { textures } from './textures';
import { TRACK_COLOUR, TRACK_KIND, closePlan, openPlan, trackGeometry, trackPlan, trackThings } from './pumptrack';
import { divide, nearTrack, onSite } from './pumptrack-plan';
import { PLAY_COLOUR, PLAY_KIND, PLAY_PARS, closePlay, hangSails, measure, openPlay, playGeometry, playPlan, playThings, takeSails } from './saeli';
import { inPlay, nearPlay, paintPlay } from './saeli-plan';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';
import { cut, patchFaces, type Point } from './tunnels';
import { bankPieces, nearBank } from './woodbridge';
import type { World } from './world';

/** Cells of 2 m in a patch, in a tile, and samples in a row of a tile's heights (with one of rim before and two behind). */
const CELLS = 64, SIDE = TILE / 2, GRID = SIDE + 3;
/** Up to here a patch is drawn in full detail, measured to its middle. */
const NEAR = 290;

const NOISE = /* glsl */`
// Whole numbers, stirred as such: fractions of large products run out of digits a few hundred metres from the middle of the town, and the grass looked knitted.
float hash(vec2 p){ uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; return float(n >> 8) / 16777216.; }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;

function finish(t: THREE.Texture): THREE.Texture { t.flipY = false; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }

/** Distance from a point to a polyline [x, z, ...]. */
export function away(p: number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - p[i] - dx * t, z - p[i + 1] - dz * t));
  }
  return best;
}

/** What is drawn for one tile. */
interface Square { tile: Tile; paint: Paint | null; patches: { near: THREE.Mesh; far: THREE.Mesh; raised: THREE.Mesh | null; x: number; z: number }[]; deck: THREE.Mesh | null; rough: boolean;
  /** The whole tile in the coarse level. */
  all: THREE.Mesh | null;
  /** The surface of the pumptrack, in the one tile that has it. */
  track?: THREE.Mesh[];
  /** The playground of the Saelischulhaus, in the one tile that has it. */
  play?: THREE.Mesh[] }
/** Textures and materials of one tile; used again for another one, so that the shaders are not looked up every time. */
interface Paint { masks: Record<'maskA' | 'maskB' | 'aerial', { value: THREE.Texture | null }>; ground: THREE.Material; deck: THREE.Material; track: THREE.Material; play: THREE.Material }
/** Triangles in one tile, measured from its middle. */
interface Faces { pos: number[]; nor: number[]; kind: number[] }

export class Ground implements Layer {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  readonly far: Far;
  private squares = new Map<Tile, Square>(); private idle: Paint[] = [];
  /** Indices of a whole patch, for both levels of detail; shared by all of them. */
  private whole = new Map<number, THREE.BufferAttribute>();
  private pads = new Map<string, Faces>();

  constructor(private world: World, private renderer: THREE.WebGLRenderer) {
    this.far = new Far(world); this.group.add(this.far.group); this.cutPads();
  }

  *attach(tile: Tile): Generator<void> {
    const { world, renderer } = this, paint = this.idle.pop() ?? this.paint(), q: Square = { tile, paint, patches: [], deck: null, rough: false, all: null }; this.squares.set(tile, q);
    paintPlay(tile); yield* this.shelter(tile);
    // One picture per step; the memory they came in is not needed any more. On the device `safe` the masks have pixels of a metre, half as many a side.
    for (const [name, key] of [['maskA', 'maskA'], ['maskB', 'maskB']] as const) {
      const side = Math.sqrt(tile[key]!.length / 4), t = finish(new THREE.DataTexture(tile[key], side, side)); renderer.initTexture(t); paint.masks[name].value = t; (t.image as { data: unknown }).data = null; tile[key] = null; yield;
    }
    const t = finish(new THREE.Texture(tile.aerial)); t.colorSpace = THREE.SRGBColorSpace; renderer.initTexture(t); paint.masks.aerial.value = t; tile.aerial?.close(); tile.aerial = null; yield;
    // Samples of this tile that belong to the world.
    const lo = (min: number, corner: number) => Math.max(0, Math.ceil((min - corner) / 2)), hi = (max: number, corner: number) => Math.min(SIDE, Math.floor((max - corner) / 2) - 1);
    const c0 = lo(world.minX, tile.x0), c1 = hi(world.maxX, tile.x0), r0 = lo(world.minZ, tile.z0), r1 = hi(world.maxZ, tile.z0);
    for (let r = 0; r < SIDE; r += CELLS) for (let c = 0; c < SIDE; c += CELLS) {
      const a = Math.max(c, c0), b = Math.max(r, r0), w = Math.min(c + CELLS, c1) - a, h = Math.min(r + CELLS, r1) - b; if (w <= 0 || h <= 0) continue;
      const make = (skip: number) => this.mesh(tile, this.patch(tile, a, b, w, h, skip), paint.ground);
      const raised = yield* this.raised(tile, a, b, w, h);
      q.patches.push({ near: make(1), far: make(4), raised: raised && this.mesh(tile, raised, paint.ground), x: tile.x0 + (a + w / 2) * 2, z: tile.z0 + (b + h / 2) * 2 }); yield;
    }
    if (q.patches.length) q.all = this.mesh(tile, this.patch(tile, c0, r0, c1 - c0, r1 - r0, 4), paint.ground);
    if (nearTrack(tile.x0, tile.z0, tile.x0 + TILE, tile.z0 + TILE)) { renderer.initTexture(openPlan()); yield; q.track = [this.mesh(tile, trackGeometry(tile), paint.track)]; yield; for (const m of trackThings(tile)) { const o = this.mesh(tile, m.geometry, m.material as THREE.Material); o.castShadow = m.castShadow; q.track.push(o); } yield; }
    if (nearPlay(tile.x0, tile.z0, tile.x0 + TILE, tile.z0 + TILE)) { renderer.initTexture(openPlay()); yield; q.play = [this.mesh(tile, playGeometry(tile), paint.play)]; yield; for (const m of playThings(tile, (x, z) => world.surveyed(x, z))) { const o = this.mesh(tile, m.geometry, m.material as THREE.Material); o.castShadow = m.castShadow; hangSails(o, m.name); o.onBeforeRender = measure; q.play.push(o); } yield; }
    this.surfaces(q); this.far.cover(tile, true);
    // Neighbours whose decks end on ground that is known only now.
    for (const o of this.squares.values()) if (o.rough && Math.abs(o.tile.i - tile.i) <= 1 && Math.abs(o.tile.j - tile.j) <= 1) { yield; this.surfaces(o); }
  }

  /**
   * What lies below something, for the snow: roofs go into the fourth channel of the first mask, bridges into that of the second one (0 covered,
   * 255 free). The channels are there anyway, so this takes no memory.
   */
  private *shelter(tile: Tile): Generator<void> {
    const { maskA, maskB, roofPos: r, x0, z0 } = tile; if (!maskA || !maskB) return;
    const side = Math.sqrt(maskA.length / 4), scale = side / 264, pace = new Pace();
    /** Covers the pixels whose middle lies in a triangle given in pixels. */
    const cover = (to: Uint8Array, ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
      const y1 = Math.min(side - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); y <= y1; y++) {
        const h = y + 0.5; let lo = Infinity, hi = -Infinity;
        const edge = (px: number, py: number, qx: number, qy: number) => { if (py > h === qy > h) return; const x = px + (qx - px) * (h - py) / (qy - py); if (x < lo) lo = x; if (x > hi) hi = x; };
        edge(ax, ay, bx, by); edge(bx, by, cx, cy); edge(cx, cy, ax, ay);
        for (let x = Math.max(0, Math.ceil(lo - 0.5)), end = Math.min(side - 1, Math.floor(hi - 0.5)); x <= end; x++) to[(y * side + x) * 4 + 3] = 0;
      }
    };
    const near = (v: number) => (v * 0.05 + TILE / 2 + 4) * scale;
    for (let i = 0; i + 8 < r.length; i += 9) { cover(maskA, near(r[i]), near(r[i + 2]), near(r[i + 3]), near(r[i + 5]), near(r[i + 6]), near(r[i + 8])); if (!(i % 1152)) yield* pace.rest(); }
    const x = (v: number) => (v - x0 + 4) * scale, z = (v: number) => (v - z0 + 4) * scale;
    for (const d of this.world.data.decks) {
      if (Math.abs(d.o[0] - tile.cx) > 400 || Math.abs(d.o[1] - tile.cz) > 400) continue;
      for (const [, t] of d.top) for (let i = 0; i + 5 < t.length; i += 6) cover(maskB, x(t[i]), z(t[i + 1]), x(t[i + 2]), z(t[i + 3]), x(t[i + 4]), z(t[i + 5]));
      yield* pace.rest();
    }
  }

  detach(tile: Tile) {
    const q = this.squares.get(tile); if (!q) return;
    this.squares.delete(tile); this.far.cover(tile, false);
    for (const m of [...q.patches.flatMap(p => p.raised ? [p.near, p.far, p.raised] : [p.near, p.far]), ...(q.deck ? [q.deck] : []), ...(q.all ? [q.all] : []), ...q.track ?? [], ...q.play ?? []]) this.free(m);
    if (q.track) closePlan(); if (q.play) { closePlay(); q.play.forEach(takeSails); }
    for (const m of Object.values(q.paint!.masks)) { m.value?.dispose(); m.value = null; }
    this.idle.push(q.paint!);
  }

  private mesh(tile: Tile, g: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(g, material); mesh.position.set(tile.cx, 0, tile.cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
    show(mesh); this.group.add(mesh); return mesh;
  }
  private free(m: THREE.Mesh) { this.group.remove(m); if ([...this.whole.values()].includes(m.geometry.index!)) m.geometry.setIndex(null); m.geometry.dispose(); }

  private patch(tile: Tile, c0: number, r0: number, w: number, h: number, skip: number): THREE.BufferGeometry {
    const { world } = this, { base } = world.data, us: number[] = [], vs: number[] = [];
    for (let i = 0; i < w; i += skip) us.push(i);
    for (let i = 0; i < h; i += skip) vs.push(i);
    us.push(w); vs.push(h);
    // One extra ring, pulled down, hides cracks between levels of detail.
    us.unshift(0); us.push(w); vs.unshift(0); vs.push(h);
    const n = us.length, m = vs.length, more: number[] = [], lean: number[] = [], H = tile.height; let pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const c = c0 + us[i], r = r0 + vs[j], k = (j * n + i) * 3, at = (r + 1) * GRID + c + 1;
      const skirt = i === 0 || j === 0 || i === n - 1 || j === m - 1;
      pos[k] = (c + 0.5) * 2 - TILE / 2;
      pos[k + 1] = base + H[at] / 100 + (skip === 1 && !skirt ? tile.pavement?.corner(at) ?? 0 : 0) - (skirt ? 4 : skip > 1 && onSite(tile.x0 + (c + 0.5) * 2, tile.z0 + (r + 0.5) * 2) ? 2 : skip > 1 && inPlay(tile.x0 + (c + 0.5) * 2, tile.z0 + (r + 0.5) * 2) ? 0.6 : 0); // from afar the coarse ground stays below the pumptrack and the playground
      pos[k + 2] = (r + 0.5) * 2 - TILE / 2;
      const x = (H[at - 1] - H[at + 1]) / 100, z = (H[at - GRID] - H[at + GRID]) / 100, l = Math.hypot(x, 4, z);
      nor[k] = x / l; nor[k + 1] = 4 / l; nor[k + 2] = z / l;
    }
    const corners = (j: number, i: number) => [[(j - 1) * n + i - 1, j * n + i - 1, (j - 1) * n + i], [(j - 1) * n + i, j * n + i - 1, j * n + i]];
    const g = new THREE.BufferGeometry(), x0 = tile.x0 + c0 * 2 + 1, z0 = tile.z0 + r0 * 2 + 1;
    const bank = nearBank(x0, z0, x0 + w * 2, z0 + h * 2), track = skip === 1 && nearTrack(x0, z0, x0 + w * 2, z0 + h * 2);
    const play = skip === 1 && nearPlay(x0, z0, x0 + w * 2, z0 + h * 2);
    if (bank || track || play || world.bores.touches(x0, z0, x0 + w * 2, z0 + h * 2)) {
      const index: number[] = [], { cx, cz } = tile;
      for (let j = 1; j < m; j++) for (let i = 1; i < n; i++) for (const t of corners(j, i)) {
        if (play && i > 1 && j > 1 && i < n - 1 && j < m - 1 && inPlay(x0 + i * 2 - 3, z0 + j * 2 - 3)) continue; // src/saeli.ts has its own surface there
        const whole = t.map(q => [pos[q * 3] + cx, pos[q * 3 + 2] + cz] as Point); let left = world.bores.trim(whole); if (track) { let met = false; const rest = (left ?? [whole]).flatMap(p => { const d = divide(p, true); if (d) met = true; return d?.beside ?? [p]; }); if (met) left = rest; }
        // At the Alte Brücke the ground has steps: its pieces there get their own heights.
        const high = (x: number, z: number) => { const u = (x - tile.x0) / 2 - 0.5, v = (z - tile.z0) / 2 - 0.5, c = Math.floor(u), r = Math.floor(v), f = u - c, k = v - r, H0 = (r + 1) * GRID + c + 1, y = (e: number) => base + H[H0 + e] / 100;
          return f + k < 1 ? y(0) + (y(1) - y(0)) * f + (y(GRID) - y(0)) * k : y(GRID + 1) + (y(GRID) - y(GRID + 1)) * (1 - f) + (y(1) - y(GRID + 1)) * (1 - k); };
        if (bank && i > 1 && j > 1 && i < n - 1 && j < m - 1) for (const piece of left ?? [whole]) {
          const level = bankPieces(piece, high); if (!level) continue;
          left = (left ?? []).filter(p => p !== piece).concat(level.beside);
          for (const p of level.within) for (let k = 1; k + 1 < p.length; k++) {
            const [a, b, c] = [p[0], p[k], p[k + 1]], e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...v) * Math.sign(v[1]) || 1;
            for (const q of [a, b, c]) { index.push(n * m + more.length / 3); more.push(q[0] - cx, q[1], q[2] - cz); lean.push(v[0] / l, v[1] / l, v[2] / l); }
          }
        }
        if (!left) { index.push(...t); continue; }
        // Cut exactly at the outline of a tunnel portal: new corners keep height and slope of this triangle.
        const [a, b, c] = t.map(q => q * 3), bx = pos[b] - pos[a], bz = pos[b + 2] - pos[a + 2], ex = pos[c] - pos[a], ez = pos[c + 2] - pos[a + 2], det = bx * ez - bz * ex;
        for (const p of left) {
          const at = p.map(([X, Z]) => { const x = X - cx, z = Z - cz, g = ((x - pos[a]) * ez - (z - pos[a + 2]) * ex) / det, h = (bx * (z - pos[a + 2]) - bz * (x - pos[a])) / det, mix = (f: Float32Array, e: number) => f[a + e] * (1 - g - h) + f[b + e] * g + f[c + e] * h;
            more.push(x, mix(pos, 1), z); lean.push(mix(nor, 0), mix(nor, 1), mix(nor, 2)); return n * m + more.length / 3 - 1; });
          for (let k = 1; k + 1 < at.length; k++) index.push(at[0], at[k], at[k + 1]);
        }
      }
      if (more.length) { pos = new Float32Array([...pos, ...more]); nor = new Float32Array([...nor, ...lean]); }
      g.setIndex(index);
    } else {
      const key = n * 1000 + m; let index = this.whole.get(key);
      if (!index) { const list: number[] = []; for (let j = 1; j < m; j++) for (let i = 1; i < n; i++) for (const t of corners(j, i)) list.push(...t); this.whole.set(key, index = new THREE.BufferAttribute(new Uint16Array(list), 1)); }
      g.setIndex(index);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    return g;
  }

  /** The pavements beside their kerbs: pieces that end sharply at the kerb, laid on the plain ground of a patch, which goes on below them. */
  private *raised(tile: Tile, c0: number, r0: number, w: number, h: number): Generator<void, THREE.BufferGeometry | null> {
    const { pavement: p, height: H } = tile, { base } = this.world.data; if (!p?.any) return null;
    const pos: number[] = [], nor: number[] = [], index: number[] = [], known = new Map<number, number>(), pace = new Pace();
    for (let r = r0; r < r0 + h; r++) { for (let c = c0; c < c0 + w; c++) {
      const k = (r + 1) * GRID + c + 1; if (!p.state[k]) continue;
      const x0 = (c + 0.5) * 2 - TILE / 2, z0 = (r + 0.5) * 2 - TILE / 2, y = [0, 1, GRID, GRID + 1].map(q => H[k + q] / 100 + p.lift[k + q] / 2000);
      for (const piece of p.pieces(k)) {
        const at = piece.map(([x, z]) => {
          const key = Math.round((x + 200) * 128) * 65536 + Math.round((z + 200) * 128), old = known.get(key); if (old !== undefined) return old;
          const f = (x - x0) / 2, g = (z - z0) / 2, slope = (e: number) => { const o = (q: number) => H[q + e] / 100 + p.lift[q + e] / 2000 - H[q - e] / 100 - p.lift[q - e] / 2000; return ((o(k) * (1 - f) + o(k + 1) * f) * (1 - g) + (o(k + GRID) * (1 - f) + o(k + GRID + 1) * f) * g) / 4; };
          const a = -slope(1), b = -slope(GRID), l = Math.hypot(a, 1, b); nor.push(Math.round(a / l * 127), Math.round(127 / l), Math.round(b / l * 127), 0);
          pos.push(x, base + (f + g < 1 ? y[0] + (y[1] - y[0]) * f + (y[2] - y[0]) * g : y[3] + (y[2] - y[3]) * (1 - f) + (y[1] - y[3]) * (1 - g)), z); known.set(key, pos.length / 3 - 1); return pos.length / 3 - 1;
        });
        for (let n = 1; n + 1 < at.length; n++) index.push(at[0], at[n], at[n + 1]);
      }
    } yield* pace.rest(); }
    if (!index.length) return null;
    const g = new THREE.BufferGeometry(); g.setIndex(index); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Int8BufferAttribute(nor, 4, true)); return g;
  }

  /** Cuts a triangle at the borders of the tiles and calls back with the convex pieces; heights stay in its plane. */
  private share(v: number[][], piece: (i: number, j: number, corners: number[][]) => void) {
    const [a, b, c] = v, min = (k: number) => Math.floor(Math.min(a[k], b[k], c[k]) / TILE), max = (k: number) => Math.floor(Math.max(a[k], b[k], c[k]) / TILE), i0 = min(0), i1 = max(0), j0 = min(2), j1 = max(2);
    if (i0 === i1 && j0 === j1) { piece(i0, j0, v); return; }
    const ux = b[0] - a[0], uz = b[2] - a[2], wx = c[0] - a[0], wz = c[2] - a[2], det = ux * wz - uz * wx;
    if (Math.abs(det) < 1e-9) { piece(Math.floor((a[0] + b[0] + c[0]) / 3 / TILE), Math.floor((a[2] + b[2] + c[2]) / 3 / TILE), v); return; } // an upright flap
    const high = (x: number, z: number) => { const s = ((x - a[0]) * wz - (z - a[2]) * wx) / det, t = (ux * (z - a[2]) - uz * (x - a[0])) / det; return a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t; };
    let rest: Point[] = v.map(p => [p[0], p[2]]);
    for (let i = i0; i <= i1; i++) {
      const [left, right] = cut(rest, 1, 0, (i + 1) * TILE); let column = left; rest = right;
      for (let j = j0; j <= j1; j++) { const [top, below] = cut(column, 0, 1, (j + 1) * TILE); column = below; if (top.length) piece(i, j, top.map(([x, z]) => [x, high(x, z), z])); }
    }
  }

  /** The surfaces of bridges and in front of tunnels within a tile: same shader as the ground, but each triangle knows its surface, because the masks show what lies below. */
  private surfaces(q: Square) {
    const { world } = this, { tile } = q, own = this.pads.get(tile.i + ',' + tile.j), f: Faces = { pos: [...own?.pos ?? []], nor: [...own?.nor ?? []], kind: [...own?.kind ?? []] }, n = new THREE.Vector3();
    q.rough = false;
    const x1 = tile.x0 + TILE, z1 = tile.z0 + TILE;
    for (const d of world.data.decks) {
      let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity; for (let i = 0; i < d.ring.length; i += 2) { a = Math.min(a, d.ring[i]); c = Math.max(c, d.ring[i]); b = Math.min(b, d.ring[i + 1]); e = Math.max(e, d.ring[i + 1]); }
      if (a > x1 || c < tile.x0 || b > z1 || e < tile.z0) continue;
      const [, , dx, dz] = d.o, ring = [...d.ring, d.ring[0], d.ring[1]];
      const rim = (x: number, z: number) => away(ring, x, z) < 0.05 && ![...d.open, ...d.seam ?? []].some(l => away(l, x, z) < 0.3);
      // On land the terrain is kept 3 cm lower; the last edge of the deck goes down to it, so that no step shows.
      const height = (x: number, z: number, end: boolean) => { const y = world.level(d, x, z); if (end && !world.ready(x, z)) q.rough = true; return end ? Math.min(y, Math.max(y - 0.08, world.terrain(x, z) - world.raise(x, z) + 0.004)) : y; };
      for (const [kind, t] of d.top) for (let i = 0; i < t.length; i += 6) {
        if (Math.min(t[i], t[i + 2], t[i + 4]) > x1 || Math.max(t[i], t[i + 2], t[i + 4]) < tile.x0 || Math.min(t[i + 1], t[i + 3], t[i + 5]) > z1 || Math.max(t[i + 1], t[i + 3], t[i + 5]) < tile.z0) continue;
        const mx = (t[i] + t[i + 2] + t[i + 4]) / 3, mz = (t[i + 1] + t[i + 3] + t[i + 5]) / 3;
        const along = (world.level(d, mx + dx * 0.05, mz + dz * 0.05) - world.level(d, mx - dx * 0.05, mz - dz * 0.05)) * 10;
        n.set(-along * dx - d.x * dz, 1, -along * dz + d.x * dx).normalize();
        const add = (...v: number[][]) => this.share(v, (i, j, p) => { if (i !== tile.i || j !== tile.j) return; if (tile.decking) this.stepped(tile.decking, f, tile, p, n, kind); else this.fan(f, tile.cx, tile.cz, p, n, kind); });
        const c = [0, 2, 4].map(k => { const x = t[i + k], z = t[i + k + 1], end = rim(x, z); return { x, z, end, v: [x, height(x, z, end), z] }; });
        add(c[0].v, c[1].v, c[2].v);
        // Between two of its points the edge can still hang over the ground: a flap of the same surface closes the gap.
        c.forEach((p, k) => {
          const q = c[(k + 1) % 3];
          if (!p.end || !q.end || !rim((p.x + q.x) / 2, (p.z + q.z) / 2)) return;
          const [e, f] = [p.v, q.v].map(v => [v[0], v[1] - 0.2, v[2]]);
          add(p.v, e, q.v); add(q.v, e, f);
        });
      }
    }
    if (q.deck) { this.free(q.deck); q.deck = null; }
    if (!f.pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(f.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(f.nor, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(f.kind, 1));
    q.deck = this.mesh(tile, g, q.paint!.deck);
  }

  /** A piece of a deck with the pavement on it raised. */
  private stepped(on: Pavement, f: Faces, { cx, cz }: Tile, v: number[][], n: THREE.Vector3, kind: number) {
    const flat = v.map(p => [p[0] - cx, p[2] - cz] as Point); let area = 0; flat.forEach((p, i) => { const q = flat[(i + 1) % flat.length]; area += p[0] * q[1] - q[0] * p[1]; });
    if (Math.abs(area) < 1e-4) { const mean = (e: 0 | 1) => flat.reduce((s, p) => s + p[e], 0) / flat.length, high = on.raise(mean(0), mean(1)) > 0; this.fan(f, cx, cz, v.map((p, i) => [p[0], p[1] + (high ? on.sheet(...flat[i]) : 0), p[2]]), n, kind); return; } // an upright flap, whose ends may lie on a kerb
    let i = 1; for (let k = 1, most = 0; k + 1 < v.length; k++) { const a = Math.abs((flat[k][0] - flat[0][0]) * (flat[k + 1][1] - flat[0][1]) - (flat[k][1] - flat[0][1]) * (flat[k + 1][0] - flat[0][0])); if (a > most) { most = a; i = k; } }
    const [a, b, c] = [v[0], v[i], v[i + 1]], ux = b[0] - a[0], uz = b[2] - a[2], wx = c[0] - a[0], wz = c[2] - a[2], det = ux * wz - uz * wx;
    for (const { p, high } of on.split(flat)) this.fan(f, cx, cz, p.map(([x, z]) => { const X = x + cx - a[0], Z = z + cz - a[2], s = (X * wz - Z * wx) / det, t = (ux * Z - uz * X) / det; return [x + cx, a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t + (high ? on.sheet(x, z) : 0), z + cz]; }), n, kind);
  }

  private fan(f: Faces, cx: number, cz: number, p: number[][], n: THREE.Vector3, kind: number) {
    for (let k = 1; k + 1 < p.length; k++) for (const v of [p[0], p[k], p[k + 1]]) { f.pos.push(v[0] - cx, v[1], v[2] - cz); f.nor.push(n.x, n.y, n.z); f.kind.push(kind); }
  }

  /** The ground in front of tunnel portals and on top of the free box, for all tiles at once. */
  private cutPads() {
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const t of this.world.data.tunnels ?? []) for (const p of [...t.pads, ...(t.roof ? [t.roof] : [])]) patchFaces(p, (kind, c) => {
      const n = b.set(c[2][0] - c[1][0], c[2][1] - c[1][1], c[2][2] - c[1][2]).cross(a.set(c[0][0] - c[1][0], c[0][1] - c[1][1], c[0][2] - c[1][2])).normalize();
      this.share(c, (i, j, piece) => { const key = i + ',' + j, f = this.pads.get(key) ?? this.pads.set(key, { pos: [], nor: [], kind: [] }).get(key)!; this.fan(f, (i + 0.5) * TILE, (j + 0.5) * TILE, piece, n, kind); });
    });
  }

  /** The material of the terrain and that of the bridge decks. */
  private paint(): Paint {
    const core = this.world.data.core.map(v => v.toFixed(1)); const masks: Paint['masks'] = { maskA: { value: null }, maskB: { value: null }, aerial: { value: null } }, uniforms = { ...masks, time: this.time };
    const [ground, deck, track, play] = ['', 'DECK', 'TRACK', 'PLAY'].map(kind => {
    const m = less(new THREE.MeshStandardMaterial({ roughness: 1 })); // lays its own snow
    if (kind) m.defines = { ...m.defines, [kind]: '' };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms, textures, trackPlan, playPlan, { showAt: light.showAt, showHue: light.showHue }); // fireworks: a long shine on the water below them
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vN; varying vec2 vL; flat varying vec2 vC;\n#ifdef DECK\nattribute float kind; flat varying float vKind;\n#endif')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position.xz; vC = modelMatrix[3].xz; vW = vec3(position.x + vC.x, position.y, position.z + vC.y); vN = normal;\n#ifdef DECK\nvKind = kind;\n#endif');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          #ifdef DECK
          flat varying float vKind;
          #endif
          #ifdef TRACK
          uniform sampler2D trackMap;
          #endif
          // Edge of a surface: half covered is the border, blurred over one pixel; far away the coverage itself is right.
          vec3 edge(vec3 v){ vec3 e = clamp(fwidth(v) * .7, .02, .5); return smoothstep(.5 - e, .5 + e, v); }
          varying vec3 vW, vN; varying vec2 vL; flat varying vec2 vC; uniform sampler2D maskA, maskB, aerial; uniform float time; uniform vec3 showAt, showHue; ${NOISE}
          #ifdef PLAY
          ${PLAY_PARS}
          #endif
          // The masks have pixels of half a metre; plain filtering turns their slanted borders into waves, a cubic spline keeps them straight.
          vec3 spline(sampler2D map, vec2 uv, vec2 dx, vec2 dy){
            vec2 size = vec2(textureSize(map, 0)), q = uv * size - .5, i = floor(q), f = q - i, g = 1. - f;
            vec2 w0 = g * g * g / 6., w3 = f * f * f / 6., w1 = 2. / 3. - f * f * (1. - .5 * f), s = w0 + w1, t = 1. - s;
            vec2 a = (i + w1 / s - .5) / size, b = (i + w3 / t + 1.5) / size;
            return (textureGrad(map, a, dx, dy).rgb * s.x + textureGrad(map, vec2(b.x, a.y), dx, dy).rgb * t.x) * s.y
                 + (textureGrad(map, vec2(a.x, b.y), dx, dy).rgb * s.x + textureGrad(map, b, dx, dy).rgb * t.x) * t.y; }
          uniform sampler2D cobbleColor, cobbleMap, asphaltMap; vec3 lean = vec3(0.); float rough = 1.;
          float wet = 0.; vec2 ripple = vec2(0.);`)
        .replace('#include <color_fragment>', /* glsl */`
          // Sizes are measured from the middle of the tile: 4 km out the steps of world coordinates are too coarse for it. Both pictures have a rim.
          vec2 p = vL + vC, uvw = vL / 264. + .5; const vec2 frame = vec2(1. / 264.);
          vec3 a = vec3(0.), b = vec3(0.), photo = texture2D(aerial, vL / 272. + .5).rgb;
          vec2 dpx = dFdx(vL), dpy = dFdy(vL); // inside a branch the size of a pixel has to be given
          float px = length(fwidth(vL)), raw = 1., gap = 0.; // raw: the street with its soft border; gap: joints of the cobbles
          #ifdef DECK
          // Kinds: 0 road, 1 pavement, 2 island, 3 rail bed, 4 cobbles, 5 yard, 6 grass, 7 as the masks say (the ground in front of tunnel portals).
          a = vec3(vKind < .5, vKind > .5 && vKind < 2.5, vKind > 5.5); b = vec3(vKind > 2.5 && vKind < 3.5, vKind > 3.5 && vKind < 4.5, 0.);
          if (vKind > 6.5) {
            vec2 du = dpx * frame, dv = dpy * frame; vec3 c = textureGrad(maskB, uvw, du, dv).rgb; a = px < .6 ? spline(maskA, uvw, du, dv) : textureGrad(maskA, uvw, du, dv).rgb;
            vec3 sharp = edge(vec3(a.r, a.g + a.r + c.g, 0.)); b = vec3(edge(c).rg, 0.); a = vec3(sharp.rg, smoothstep(.36, .64, a.b)); }
          #else
          // Paving reaches below the street and the cobbles, or the bare ground would show in the joint. Only green has a soft edge.
          vec2 du = dpx * frame, dv = dpy * frame;
          if (px < .6) { a = spline(maskA, uvw, du, dv); b = spline(maskB, uvw, du, dv); }
          else { a = textureGrad(maskA, uvw, du, dv).rgb; b = textureGrad(maskB, uvw, du, dv).rgb; }
          raw = a.r; float lawn = smoothstep(.36, .64, a.b), shore = smoothstep(.36, .5, b.b);
          vec3 sharp = edge(vec3(a.r, a.g + a.r + b.g, 0.)); b = edge(b); a = vec3(sharp.rg, lawn);
          #ifdef TRACK
          photo = vec3(.17, .235, .1);${TRACK_KIND}
          #endif
          #ifdef PLAY
          ${PLAY_KIND}
          #endif
          #endif
          float fine = 1. - smoothstep(.04, .3, px), mid = 1. - smoothstep(.3, 2.5, px);
          float n1 = noise(p * 14.) - .5, n2 = noise(p * 1.7) - .5, n3 = noise(p * .13) - .5;
          vec3 col = mix(vec3(.34, .33, .31), photo * 1.15, .55) * (1. + n1 * .22 * fine + n2 * .12 * mid);
          vec3 grass = mix(vec3(.10, .19, .045), photo * vec3(.95, 1.15, .7), .35);
          grass *= 1. + n1 * .7 * fine + n2 * .35 * mid + n3 * .4;
          grass = meadow(grass); col = mix(col, grass, a.b);
          // Pavements and yards are asphalt: from the air (10 cm) as grey as the streets. Here they stay much lighter, so that one sees where the carriageway ends.
          // Slabs lie in the old town with the Kirchgasse and in front of St. Mauritius in Trimbach.
          vec2 kt = vec2(1., -1.) / 2.1; if (a.r + a.g > .002) { vec3 tar = textureGrad(asphaltMap, p * kt, dpx * kt, dpy * kt).rgb; float tar2 = textureGrad(asphaltMap, p.yx / 9.7, dpx.yx / 9.7, dpy.yx / 9.7).b * 2.;
          col = mix(col, vec3(.245, .238, .224) * mix(1., tar.b * 2., .55) * mix(1., tar2, .4) * (1. + n2 * .1 * mid + n3 * .16), a.g);
          vec2 t1 = abs(p - vec2(-140., 45.)) - vec2(160., 75.), t2 = abs(p - vec2(-686.5, -1430.5)) - vec2(26., 27.); float laid = step(min(max(t1.x, t1.y), max(t2.x, t2.y)), 0.);
          vec2 slab = abs(fract(p / .6) - .5); col *= 1. - .25 * smoothstep(.47, .49, max(slab.x, slab.y)) * fine * a.g * laid;
          col = mix(col, vec3(.092, .093, .097) * mix(1., tar.b * 2., .8) * mix(1., tar2, .45) * (1. + n2 * .1 * mid + n3 * .25), a.r);
          lean = vec3(tar.r - .5, 0., .5 - tar.g) * .8 * a.r; rough = mix(1., .84, a.r); }
          if (b.g > .002) {
          // Cobbles laid in arcs, 4.4 x 2.2 m of them in the texture; clouds of dirt keep the repeats from showing.
          vec2 k = vec2(1., -1.) / vec2(4.4, 2.2); vec3 stone = textureGrad(cobbleColor, p * k, dpx * k, dpy * k).rgb / .22, set_ = textureGrad(cobbleMap, p * k, dpx * k, dpy * k).rgb;
          float worn = textureGrad(asphaltMap, p / 13., dpx / 13., dpy / 13.).b * 2.;
          col = mix(col, vec3(.235, .222, .205) * stone * (1. + n2 * .16 + n3 * .3) * mix(1., worn, .3), b.g);
          lean = mix(lean, vec3(set_.r - .5, 0., .5 - set_.g) * 1.5, b.g); rough = mix(rough, .95 - .25 * smoothstep(.4, .55, set_.b), b.g); gap = 1. - smoothstep(.41, .49, set_.b);
          }
          col = mix(col, vec3(.21, .175, .15) * (1. + n1 * .9 * fine + n2 * .2 * mid), b.r);
          #ifdef TRACK
          float snowless = 1. - snowfall.x;${TRACK_COLOUR}
          #endif
          #ifdef PLAY
          ${PLAY_COLOUR}
          #endif
          float wall = 1. - smoothstep(.5, .68, normalize(vN).y);
          // No street is steeper than 60 %: where the masks paint one on a bank, it is the wall of an abutment.
          wall = max(wall, max(a.r, a.g) * (1. - smoothstep(.72, .86, normalize(vN).y)));
          #ifdef TRACK
          wall = 0.; a = vec3(0., tarred + gritty, 1. - tarred - gritty); // nobody clears the snow there, wheels tread it down
          #endif
          if (wall > .002) {
            // Masonry only where something is built or paved within a few metres; other steep places are earth and layered limestone between tufts of grass.
            float along = (p.x + p.y) * .9, built = 1.;
            #ifndef DECK
            vec4 about = textureLod(maskA, uvw, ${device.coarse === 2 ? '2.' : '3.'}); built = smoothstep(.04, .16, about.r + about.g + 1. - about.a);
            // In the middle of the town the banks of the Aare are walls, too, where nothing is paved above them.
            vec2 inner = min(p - vec2(${core[0]}, ${core[1]}), vec2(${core[2]}, ${core[3]}) - p); built = max(built, smoothstep(0., 60., min(inner.x, inner.y)));
            #endif
            vec2 course = vec2(along, vW.y) / vec2(.9, .42); course.x += step(1., mod(course.y, 2.)) * .5;
            vec2 ashlar = abs(fract(course) - .5);
            vec3 face = vec3(.36, .33, .28) * (.8 + .35 * hash(floor(course)) * fine) * (1. - .3 * smoothstep(.43, .49, max(ashlar.x, ashlar.y)) * fine);
            if (built < 1.) {
              float layer = noise(vec2(along * .5, vW.y * 2.4 + n3 * 3.)), crumb = noise(vec2(along * 3.1, vW.y * 7.)) - .5;
              vec3 rock = mix(vec3(.13, .115, .085), vec3(.27, .255, .215), smoothstep(.3, .75, layer)) * (1. + crumb * .7 * mid + n1 * .3 * fine);
              face = mix(mix(col, rock, smoothstep(.42, .66, layer * .5 + (n2 + .5) * .35 + wall * .22)), face, built);
            }
            col = mix(col, face, wall);
          }
          if (snowfall.x > 0.) {
            vec2 du_ = dpx * frame, dv_ = dpy * frame; float open = textureGrad(maskA, uvw, du_, dv_).a, beside = 1. - textureLod(maskA, uvw, ${device.coarse === 2 ? '2.' : '3.'}).a;
            #ifdef DECK
            beside = 0.;
            #else
            open = min(open, textureGrad(maskB, uvw, du_, dv_).a);
            #endif
            if (underRoof(vW)) open = 0.;
            float big = snowNoise(p * .31), small = mix(.5, snowNoise(p * 2.3), mid), drift = big * .55 + small * .45;
            // Meadows and yards lie white; pavements are trodden; streets are cleared to their edges; cobbles keep it in the joints and along the walls; rails run between white sleepers.
            float lies = mix(1. - .22 * smoothstep(.62, .8, drift), 1., a.b), trod = smoothstep(.3, .62, drift + beside * .35) * .82;
            lies = mix(lies, trod, a.g); lies = mix(lies, 1. - smoothstep(.6, .97, raw + (drift - .5) * .4 + (snowNoise(p * 9.) - .5) * .16 * mid), a.r);
            lies = mix(lies, max(mix(.34, gap * .8, fine) * (.55 + .8 * big), smoothstep(.24, .42, beside + (drift - .5) * .4 + (snowNoise(p * 9.) - .5) * .16 * mid)), b.g); lies = mix(lies, smoothstep(.12, .5, drift + .08) * .9, b.r);
            lies = clamp(lies, 0., 1.) * smoothstep(.45, .72, normalize(vN).y) * (1. - wall) * open * snowfall.x;
            float damp = max(a.r, b.g * .7) * open * snowfall.x; col *= 1. - .38 * damp; rough = mix(rough, .42 + .3 * small, damp);
            col = mix(col, SNOW_WHITE * (.9 + .14 * drift + n1 * .07 * fine) * mix(1., .82, max(a.g, b.g) * (1. - beside)), lies); rough = mix(rough, .95, lies);
            vec2 q = p * .7; float here = snowNoise(q); lean = mix(lean, vec3(here - snowNoise(q + vec2(.3, 0.)), 0., here - snowNoise(q + vec2(0., .3))) * .35 * mid, lies); wall *= 1. - lies;
          }
          #ifndef DECK
          wet = shore * smoothstep(.8, .93, normalize(vN).y); // no water climbs the banks
          #endif
          if (wet > 0.) { vec2 w = p * .9 + time * vec2(.5, .8); float w0 = noise(w); ripple = vec2(w0 - noise(w + vec2(.35, 0.)), w0 - noise(w + vec2(0., .35))); }
          col = mix(col, vec3(.045, .118, .106) * (1. + n3 * .3), wet); // milky turquoise in the sun, dark in the shade
          diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(rough, .09, wet);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 bump = (vec3(n1 * .08 * fine, 0., 0.) + lean * (1. - wall)) * (1. - wet) + vec3(ripple.x, 0., ripple.y) * wet * .2 * (1. - smoothstep(.1, 1.2, px));
          normal = normalize(normal + (viewMatrix * vec4(bump, 0.)).xyz);`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          // At flat angles calm water shows the dark banks opposite, not the bright sky: below about 10 degrees the mirror is dim and brownish green.
          if (wet > 0.) { vec3 off = reflect(normalize(vW - cameraPosition), inverseTransformDirection(normal, viewMatrix)); reflectedLight.indirectSpecular *= mix(vec3(1.), mix(vec3(.20, .21, .17), vec3(.62, .68, .74), smoothstep(.10, .34, off.y)), wet);
            vec3 q = normalize(showAt - vW); reflectedLight.indirectSpecular += showHue * wet * .5 * exp(90. * dot(normalize(off.xz), normalize(q.xz)) - 90. - 9. * (off.y - q.y) * (off.y - q.y)); }`);
    };
    return m;
    });
    return { masks, ground, deck, track, play };
  }

  update(camera: THREE.Vector3, dt: number) {
    this.time.value += dt; this.far.update(camera, dt);
    for (const q of this.squares.values()) {
      let some = false;
      for (const c of q.patches) { const near = Math.hypot(c.x - camera.x, c.z - camera.z) < NEAR; c.near.visible = near; if (c.raised) c.raised.visible = near; c.far.visible = !near; some ||= near; }
      // A tile that is far as a whole is drawn at once: with a town of tiles the number of draw calls decides the frame time.
      if (q.all) { q.all.visible = !some; if (!some) for (const c of q.patches) c.far.visible = false; }
    }
  }
}
