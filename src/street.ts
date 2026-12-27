import * as THREE from 'three';
import { device, once } from './device';
import { Pace, Strips, box, model, piece, tube } from './kit';
import { away } from './ground';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';
import type { Bridge, Deck, Road, World } from './world';

const paint = (hex: number) => new THREE.Color(hex);

/** Points along a polyline at a fixed spacing: [x, y, z, dx, dz], or only those for which `keep` is true. */
export function walk(p: number[], spacing: number, start = 0, keep?: (x: number, z: number) => boolean): number[][] {
  const out: number[][] = [];
  let next = start, done = 0;
  for (let i = 0; i + 5 < p.length; i += 3) {
    const dx = p[i + 3] - p[i], dy = p[i + 4] - p[i + 1], dz = p[i + 5] - p[i + 2], l = Math.hypot(dx, dz) || 1e-6;
    for (; next <= done + l; next += spacing) {
      const t = (next - done) / l;
      if (keep && !keep(p[i] + dx * t, p[i + 2] + dz * t)) continue;
      out.push([p[i] + dx * t, p[i + 1] + dy * t, p[i + 2] + dz * t, dx / l, dz / l]);
    }
    done += l;
  }
  return out;
}

const COLORS = ['#7a2e25', '#1f4a3a', '#26384f', '#5a3d22', '#3d3d3d', '#6b5a1e', '#4d2a4a'];
/** Every trade keeps its colour, whichever sign is seen first. */
const TRADES = ['Bar', 'Kino', 'Beiz', 'Kiosk', 'Imbiss', 'Café', 'Restaurant', 'Velos', 'Apotheke', 'Bäckerei', 'Lebensmittel', 'Theater', 'Bank', 'Coiffure', 'Bibliothek',
  'Mode', 'Quartierladen', 'Schuhe', 'Blumen', 'Bijouterie', 'Kosmetik', 'Optik', 'Reisen', 'Boutique', 'Bücher', 'Metzgerei', 'Spielwaren', 'Gelateria', 'Confiserie'];

/** Number of the tile a point lies in. */
const square = (x: number, z: number) => (Math.floor(x / TILE) + 512) * 1024 + Math.floor(z / TILE) + 512;
const number = (t: Tile) => (t.i + 512) * 1024 + t.j + 512;

/** Lines by the tiles they run through or pass within `beside` metres, so that a tile need not look through the whole town. */
function through<T>(lines: T[], points: (l: T) => number[], beside: number): Map<number, T[]> {
  const out = new Map<number, T[]>();
  for (const l of lines) {
    const p = points(l), at = new Set<number>();
    for (let i = 0; i < p.length; i += 3) {
      const k = i + 3 < p.length ? i + 3 : i;
      for (let a = Math.floor((Math.min(p[i], p[k]) - beside) / TILE); a <= (Math.max(p[i], p[k]) + beside) / TILE; a++)
        for (let b = Math.floor((Math.min(p[i + 2], p[k + 2]) - beside) / TILE); b <= (Math.max(p[i + 2], p[k + 2]) + beside) / TILE; b++) at.add((a + 512) * 1024 + b + 512);
    }
    for (const key of at) (out.get(key) ?? out.set(key, []).get(key)!).push(l);
  }
  return out;
}

/** One kind of thing that stands in many places: a single mesh for all loaded tiles. */
class Pool {
  private mesh: THREE.InstancedMesh; private owner: Tile[] = []; private m = new THREE.Matrix4();
  constructor(private group: THREE.Group, private shape: THREE.BufferGeometry, private shadow: boolean, private material: THREE.Material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })) { this.mesh = this.make(64); }

  private make(room: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.shape, this.material, room);
    mesh.count = 0; mesh.visible = false; mesh.castShadow = this.shadow; mesh.receiveShadow = true;
    mesh.frustumCulled = false; mesh.boundingSphere = new THREE.Sphere(); // it is all around the rider
    this.group.add(mesh); return mesh;
  }

  /** `places`: [x, y, z, angle]. */
  put(tile: Tile, places: number[][]) {
    const n = this.owner.length, all = n + places.length; if (all === n) return;
    if (all > this.mesh.instanceMatrix.count) {
      const old = this.mesh; this.mesh = this.make(Math.max(all, old.instanceMatrix.count * 2));
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0, n * 16)); this.group.remove(old); old.dispose();
    }
    const to = this.mesh.instanceMatrix.array;
    places.forEach(([x, y, z, a], i) => { this.m.makeRotationY(-a).setPosition(x, y, z).toArray(to, (n + i) * 16); this.owner.push(tile); });
    this.changed(n, all);
  }

  /** The last ones move into the gaps. */
  drop(tile: Tile) {
    const { owner } = this, m = this.mesh.instanceMatrix.array; let lo = Infinity, hi = 0;
    for (let i = 0; i < owner.length; i++) if (owner[i] === tile) {
      while (owner.length > i + 1 && owner[owner.length - 1] === tile) owner.pop();
      const last = owner.length - 1; if (last > i) { owner[i] = owner[last]; m.copyWithin(i * 16, last * 16, last * 16 + 16); lo = Math.min(lo, i); hi = i + 1; }
      owner.pop();
    }
    this.changed(lo, hi);
  }

  private changed(from: number, to: number) {
    this.mesh.count = this.owner.length; this.mesh.visible = this.owner.length > 0;
    if (to > from) { this.mesh.instanceMatrix.addUpdateRange(from * 16, (to - from) * 16); this.mesh.instanceMatrix.needsUpdate = true; }
  }
}

/**
 * Something that lies in several tiles: a bridge, or a zebra across a border. The first `attach` that finds all of them loaded builds it in one
 * piece, and it stays while one of them is there.
 */
interface Span { at: number[]; x: number; z: number; draw: (s: Strips, pace: Pace) => Generator<void>; material: THREE.Material; shadow: boolean; on: Set<Tile>; work?: Generator<void>; mesh?: THREE.Mesh; /** Tile whose list it comes from; without one it is known for good. */ from?: Tile }

export class Street implements Layer {
  readonly group = new THREE.Group();
  readonly lampGlow = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc26b, emissiveIntensity: 0 });
  private meshes = new Map<Tile, THREE.Mesh[]>();
  private spans = new Map<number, Span[]>();
  private marked: Map<number, Road[]>; private rails: Map<number, { m: number; p: number[] }[]>;
  private pools: Record<string, Pool[]>; private signs = new Map<string, Pool>();
  private paint = this.matte({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  private steel = this.matte({ metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide }); private wire = this.matte({ side: THREE.DoubleSide }); private solid = this.matte({ side: THREE.DoubleSide });

  constructor(private world: World) {
    const { data } = world;
    this.marked = through(data.roads.filter(r => !r.t && ['primary', 'secondary', 'tertiary'].includes(r.k)), r => r.p, 16); // a tunnel has its own lines
    this.rails = through(data.rails, r => r.p, 4);
    for (const b of data.bridges) this.span(b.p.filter((_, i) => i % 3 !== 1), b.w / 2, { draw: s => this.bridge(b, s), material: this.solid, shadow: true });
    for (const d of data.decks) this.span([...d.ring, d.ring[0], d.ring[1], ...d.piers.flat()], 0, { draw: (s, pace) => this.body(world, d, s, pace), material: this.solid, shadow: true });
    this.pools = this.kinds();
  }

  private matte(options: THREE.MeshStandardMaterialParameters) { return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...options }); }

  /** `line`: [x, z, ...] through everything that asks for the height of the ground, or as far from it as `wide`. */
  private span(line: number[], wide: number, what: Pick<Span, 'draw' | 'material' | 'shadow' | 'from'>) {
    const at = new Set<number>(); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < line.length; i += 2) {
      const [x, z] = [line[i], line[i + 1]], [u, v] = i + 3 < line.length ? [line[i + 2], line[i + 3]] : [x, z], n = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 8));
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      for (let k = 0; k <= n; k++) for (const a of [-wide, wide]) for (const b of [-wide, wide]) { const p = x + (u - x) * k / n + a, q = z + (v - z) * k / n + b; if (this.world.exists(p, q)) at.add(square(p, q)); }
    }
    const span: Span = { ...what, at: [...at], x: (x0 + x1) / 2, z: (z0 + z1) / 2, on: new Set() };
    for (const key of span.at) (this.spans.get(key) ?? this.spans.set(key, []).get(key)!).push(span);
  }

  private add(g: THREE.BufferGeometry, material: THREE.Material, shadow: boolean, x: number, z: number): THREE.Mesh {
    const mesh = new THREE.Mesh(g, material); g.computeBoundingSphere();
    mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.position.set(x, 0, z); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    this.group.add(mesh); show(mesh);
    return mesh;
  }

  *attach(tile: Tile): Generator<void> {
    const pace = new Pace(), made: THREE.Mesh[] = []; this.meshes.set(tile, made);
    const done = (s: Strips, material: THREE.Material) => { if (!s.empty) made.push(this.add(s.build(), material, false, tile.cx, tile.cz)); };
    const marks = new Strips(tile.cx, tile.cz); yield* this.markings(tile, marks, pace); done(marks, this.paint); yield* pace.rest();
    yield* this.railway(tile, done, pace);
    for (const [kind, pools] of Object.entries(this.pools)) {
      const places = tile.objects[kind] ?? [];
      for (let i = 0; i < places.length; i += 200) for (const p of pools) { p.put(tile, places.slice(i, i + 200)); yield* pace.rest(); }
    }
    yield* this.lettering(tile, pace);
    for (const s of this.spans.get(number(tile)) ?? []) {
      s.on.add(tile); if (s.mesh || !s.at.every(k => this.world.ready(((k >> 10) - 511.5) * TILE, ((k & 1023) - 511.5) * TILE))) continue;
      yield* pace.rest();
      s.work ??= this.build(s, pace);
      for (let r = s.work.next(); !r.done; r = s.work.next()) yield;
    }
  }

  private *build(s: Span, pace: Pace): Generator<void> {
    const strips = new Strips(s.x, s.z); yield* s.draw(strips, pace); yield* pace.rest(0.5);
    s.mesh = this.add(strips.build(), s.material, s.shadow, s.x, s.z);
  }

  detach(tile: Tile) {
    for (const mesh of this.meshes.get(tile) ?? []) { this.group.remove(mesh); mesh.geometry.dispose(); }
    this.meshes.delete(tile);
    for (const list of Object.values(this.pools)) for (const p of list) p.drop(tile);
    for (const p of this.signs.values()) p.drop(tile);
    for (const s of [...this.spans.get(number(tile)) ?? []]) {
      s.on.delete(tile); if (s.on.size && s.from !== tile) continue;
      if (s.mesh) { this.group.remove(s.mesh); s.mesh.geometry.dispose(); }
      s.mesh = s.work = undefined;
      if (s.from) for (const key of s.at) this.spans.set(key, this.spans.get(key)!.filter(o => o !== s));
    }
  }

  private *markings(tile: Tile, s: Strips, pace: Pace): Generator<void> {
    const { world } = this, white = paint(0xe4e4de), yellow = paint(0xf0b400), own = number(tile);
    const at = (x: number, z: number, y: number) => [x, world.surface(x, z, y + 0.5) + 0.035, z];
    /** Where a dash has its corners. */
    const corners = (q: number[], shift: number, len: number, half: number) => {
      const [x, , z, dx, dz] = q, cx = x - dz * shift, cz = z + dx * shift, c = (a: number, b: number) => [cx + dx * a - dz * b, cz + dz * a + dx * b];
      return [c(0, half), c(len, half), c(len, -half), c(0, -half)];
    };
    const draw = (to: Strips, c: number[][], y: number, color: THREE.Color) => { const [a, b, d, e] = c.map(([x, z]) => at(x, z, y)); to.quad(a, b, d, e, color); };
    /** A dash belongs to the tile half a metre inside its smallest x and z: from there it never reaches beyond the rim of the heights. */
    const dash = (q: number[], shift: number, len: number, half: number, color: THREE.Color) => { const c = corners(q, shift, len, half); if (square(Math.min(...c.map(p => p[0])) + 0.5, Math.min(...c.map(p => p[1])) + 0.5) === own) draw(s, c, q[1], color); };
    const near = (x: number, z: number) => Math.abs(x - tile.cx) < TILE / 2 + 16 && Math.abs(z - tile.cz) < TILE / 2 + 16;
    /** Width of a street at the point of its line nearest to (x, z). */
    const local = (r: Road, x: number, z: number) => { let best = Infinity, w = r.w; r.wide.forEach((v, i) => { const d = Math.hypot(r.p[i * 3] - x, r.p[i * 3 + 2] - z); if (d < best) { best = d; w = v; } }); return w; };
    for (const r of this.marked.get(own) ?? []) {
      // No middle line across traffic islands.
      const holes = (r.gaps ?? []).map(([a, b]) => { const part = r.p.slice(Math.max(0, a - 1) * 3, (b + 1) * 3), [x, , z] = part, [u, , v] = part.slice(-3); return [(x + u) / 2, (z + v) / 2, Math.hypot(u - x, v - z) / 2 + 1.5]; });
      if (!r.o && r.l !== 1) for (const q of walk(r.p, 6, 1, near)) {
        if (holes.some(([x, z, d]) => Math.hypot(q[0] + q[3] * 1.5 - x, q[2] + q[4] * 1.5 - z) < d)) continue;
        let len = 3; while (len > 0 && world.bores.ceiling(q[0] + q[3] * len, q[2] + q[4] * len, q[1] + 0.5) < Infinity) len -= 0.1; // the line ends at the mouth
        if (len > 0.5) dash(q, 0, len, 0.075, white);
        yield* pace.rest();
      }
      if (r.c) for (const side of [-1, 1]) for (const q of walk(r.p, 2.4, 1, near)) { if (!holes.some(([x, z, d]) => Math.hypot(q[0] - x, q[2] - z) < d)) dash(q, side * (local(r, q[0], q[2]) / 2 - 1.5), 1.2, 0.06, yellow); yield* pace.rest(); }
    }
    for (const [x, y, z, a, w] of tile.objects.zebra ?? []) {
      const dx = Math.cos(a), dz = Math.sin(a), stripes: number[][][] = [];
      for (let t = -w / 2 + 0.5; t < w / 2 - 0.2; t += 1) stripes.push(corners([x - dx * 1.7, y, z - dz * 1.7, dx, dz], t, 3.4, 0.25));
      const inside = stripes.flat().every(([u, v]) => u >= tile.x0 - 1 && v >= tile.z0 - 1 && u < tile.x0 + TILE + 3 && v < tile.z0 + TILE + 3);
      if (inside) for (const c of stripes) draw(s, c, y, yellow);
      else this.span(stripes.flat(2), 0, { *draw(to) { for (const c of stripes) draw(to, c, y, yellow); }, material: this.paint, shadow: false, from: tile });
      yield* pace.rest();
    }
  }

  private *railway(tile: Tile, done: (s: Strips, material: THREE.Material) => void, pace: Pace): Generator<void> {
    const steel = new Strips(tile.cx, tile.cz), wire = new Strips(tile.cx, tile.cz), grey = paint(0x8d8a86), black = paint(0x30302e), own = number(tile), here = (x: number, z: number) => square(x, z) === own;
    for (const { m, p } of this.rails.get(own) ?? []) {
      // The stretches between two points whose middle lies here.
      const last = p.length / 3 - 1, inside = (i: number) => i < last && here((p[i * 3] + p[i * 3 + 3]) / 2, (p[i * 3 + 2] + p[i * 3 + 5]) / 2);
      for (let i = 0; i < last; i++) if (inside(i)) {
        const from = i; while (i - from < 40 && inside(i + 1)) i++;
        for (const side of [-0.75, 0.75]) steel.ribbon(p, 0.045, side, 0.24, grey, 0.14, from, i + 1);
        if (m) wire.ribbon(p, 0.015, 0, 5.6, black, 0.03, from, i + 1);
        yield* pace.rest();
      }
      this.pools.sleeper[0].put(tile, walk(p, 1.2, 0.3, here).map(q => [q[0], q[1] + 0.05, q[2], Math.atan2(q[4], q[3])]));
      // A mast belongs to the tile of its foot, which knows whether something stands there.
      if (m) this.pools.mast[0].put(tile, walk(p, 55, 20).filter(q => here(q[0] - q[4] * 2.6, q[2] + q[3] * 2.6) && !this.world.blocked(q[0] - q[4] * 2.6, q[2] + q[3] * 2.6)).map(q => [q[0], q[1], q[2], Math.atan2(q[4], q[3])]));
      yield* pace.rest();
    }
    done(steel, this.steel); yield* pace.rest(); done(wire, this.wire); yield* pace.rest();
  }

  /** Handrail, two bars and posts; `off` metres to the right of the line, `foot` above it. */
  private railing(s: Strips, p: number[], off: number, foot = 0) {
    const iron = paint(0x59646a);
    s.ribbon(p, 0.04, off, foot + 1.08, iron, 0.06);
    for (const h of [0.75, 0.42, 0.1]) s.ribbon(p, 0.015, off, foot + h, iron, 0.03);
    for (const [x, y, z, dx, dz] of walk(p, 2, 0.05)) s.box(x - dz * off, y + foot, y + foot + 1.05, z + dx * off, dx, dz, 0.03, 0.03, iron);
  }

  /** Small footbridges and steps that the survey does not have. */
  private *bridge(b: Bridge, s: Strips): Generator<void> {
    const total = walk(b.p, 1).length;
    s.ribbon(b.p, b.w / 2, 0, -0.02, paint(0x8d8b86), 0.4);
    for (const e of [-1, 1]) this.railing(s, b.p, e * (b.w / 2 - 0.12));
    for (const [x, y, z, dx, dz] of walk(b.p, total > 40 ? total / Math.round(total / 24) : 1e6, total / Math.max(2, Math.round(total / 24)))) {
      const t = this.world.terrain(x, z);
      if (y - t > 2.5) s.box(x, t - 2, y - 0.4, z, dx, dz, 0.9, b.w / 2 - 0.4, paint(0x9c978c));
    }
  }

  /** Everything of a surveyed bridge except its street, which src/ground.ts draws. */
  private *body(world: World, d: Deck, s: Strips, pace: Pace): Generator<void> {
    const concrete = paint(0x9a9790), shade = paint(0x827f79), stone = paint(0x9c978c), timber = paint(0x6b4a2f);
    const top = (x: number, z: number, y = 0) => [x, world.level(d, x, z) + y, z];
    // Edges in steps of at most 2 m, because the deck is curved.
    const line = (p: number[]) => {
      const out: number[] = [];
      for (let i = 0; i + 3 < p.length; i += 2) {
        const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 2));
        for (let k = i ? 1 : 0; k <= n; k++) out.push(...top(p[i] + (p[i + 2] - p[i]) * k / n, p[i + 1] + (p[i + 3] - p[i + 1]) * k / n));
      }
      return out;
    };
    const along = (x: number, z: number) => (x - d.o[0]) * d.o[2] + (z - d.o[1]) * d.o[3];
    const inside = (x: number, z: number) => d.roof !== null && along(x, z) > d.roof[0] && along(x, z) < d.roof[1];
    for (const [, t] of d.top) for (let i = 0; i < t.length; i += 6) {
      const [a, b, c] = [0, 2, 4].map(k => top(t[i + k], t[i + k + 1], -d.thick));
      s.quad(a, c, b, b, shade); yield* pace.rest();
    }
    const ring = [...d.ring, d.ring[0], d.ring[1]];
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const [ax, az, bx, bz] = ring.slice(i, i + 4);
      if (d.open.some(l => away(l, (ax + bx) / 2, (az + bz) / 2) < 0.3)) continue;
      // On land the side stays well below the street, or the coarse terrain would show it as a line.
      const y = (x: number, z: number) => world.terrain(x, z) > world.level(d, x, z) - 0.15 ? -0.2 : -0.02;
      s.quad(top(ax, az, y(ax, az)), top(bx, bz, y(bx, bz)), top(bx, bz, -d.thick), top(ax, az, -d.thick), concrete); yield* pace.rest();
    }
    // The planks of the Alte Brücke lie 2.6 m over the bank, and the boarding goes with them.
    const longer = (l: number[]) => [0, l.length - 2].flatMap((i, k) => { const u = along(l[i], l[i + 1]), way = Math.sign(u) * 2.4, more = [l[i] + d.o[2] * way, l[i + 1] + d.o[3] * way]; return inside(l[i], l[i + 1]) ? k ? [...l, ...more] : [...more] : k ? l : []; });
    for (const l of d.open.flatMap(l => world.bores.beside(l))) {
      const p = line(d.roof ? longer(l) : l), old = (i: number) => inside(p[i], p[i + 2]);
      for (let i = 0, j; i + 3 < p.length; i = j) { // runs with and without the old timber
        for (j = i + 3; j + 3 < p.length && old(j) === old(i); j += 3);
        const q = p.slice(i, j + 3); yield* pace.rest();
        if (!old(i)) { s.ribbon(q, d.rim / 2, -d.rim / 2, 0.12, concrete, d.thick + 0.12); this.railing(s, q, -d.rim / 2, 0.12); continue; }
        s.ribbon(q, 0.1, -0.1, 0, timber, d.thick);
        for (const [x, y, z, dx, dz] of walk(q, 0.42)) s.box(x + dz * 0.15, y, y + 1.12, z - dx * 0.15, dx, dz, 0.18, 0.03, timber);
        for (const [x, y, z, dx, dz] of walk(q, 3.6, 2)) s.box(x + dz * 0.3, y, y + 3.1, z - dx * 0.3, dx, dz, 0.13, 0.13, timber);
      }
    }
    if (d.roof) {
      // The planks of the Alte Brücke, from edge to edge.
      const across = (u: number) => {
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i + 3 < ring.length; i += 2) {
          const a = along(ring[i], ring[i + 1]) - u, b = along(ring[i + 2], ring[i + 3]) - u;
          if (a > 0 === b > 0) continue;
          const k = a / (a - b), v = (ring[i + 1] + (ring[i + 3] - ring[i + 1]) * k - d.o[1]) * d.o[2] - (ring[i] + (ring[i + 2] - ring[i]) * k - d.o[0]) * d.o[3];
          lo = Math.min(lo, v); hi = Math.max(hi, v);
        }
        return [lo, hi].map(v => [d.o[0] + d.o[2] * u - d.o[3] * v, d.o[1] + d.o[3] * u + d.o[2] * v]);
      };
      const wood = paint(0x8a6a48), gap = paint(0x5b4029), n = Math.round((d.roof[1] - d.roof[0]) / 0.5), step = (d.roof[1] - d.roof[0]) / n;
      for (let i = 0; i < n; i++) {
        const u = d.roof[0] + i * step;
        if (![u + 0.001, u + step].every(q => isFinite(across(q)[0][0]))) continue; // the roof reaches further than the deck
        const cut = ([a, b]: number[][], y: number) => [top(a[0], a[1], y), top(b[0], b[1], y)];
        const [a, b] = cut(across(u + 0.001), 0), [p, q] = cut(across(u + 0.04), 0), [e, f] = cut(across(u + step), 0);
        s.quad(a, b, q, p, gap); s.quad(p, q, f, e, wood);
        const low = ([x, y, z]: number[]) => [x, y - d.thick, z];
        s.quad(low(a), low(e), low(f), low(b), timber); yield* pace.rest();
      }
    }
    for (const p of d.piers) {
      yield* pace.rest();
      const xz = Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
      const foot = Math.min(...xz.map(v => world.terrain(v.x, v.y))) - 1.5, high = (v: THREE.Vector2) => top(v.x, v.y, 0.05 - d.thick), deep = (v: THREE.Vector2) => [v.x, foot, v.y];
      xz.forEach((v, i) => { const w = xz[(i + 1) % xz.length]; s.quad(high(v), high(w), deep(w), deep(v), stone); });
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(xz, [])) s.quad(high(xz[a]), high(xz[b]), high(xz[c]), high(xz[c]), stone);
    }
  }

  /** What stands in many places, by its name in the files, and the parts of the railway. */
  private kinds(): Record<string, Pool[]> {
    const pool = (g: THREE.BufferGeometry, shadow: boolean, material?: THREE.Material) => new Pool(this.group, g, shadow, material);
    const wheel = (x: number, z: number) => piece(new THREE.TorusGeometry(0.33, 0.025, 5, 14), 0x1d1d1d, x, 0.35, z);
    const parked: THREE.BufferGeometry[] = [];
    [0xb0382e, 0x2f5f8a, 0x3e7a4d, 0xd9d4c8, 0x333333].forEach((c, i) => {
      const z = (i - 2) * 0.62;
      parked.push(wheel(-0.52, z), wheel(0.52, z), piece(box(0.75, 0.04, 0.04), c, 0, 0.78, z), piece(box(0.6, 0.04, 0.04), c, 0.05, 0.55, z, 0, 0, 0.75),
        piece(box(0.05, 0.55, 0.04), c, -0.22, 0.62, z), piece(box(0.22, 0.05, 0.12), 0x222222, -0.24, 0.95, z), piece(box(0.05, 0.05, 0.5), 0x333333, 0.42, 1, z));
    });
    return {
      lamp: [pool(model(piece(tube(0.05, 0.09, 6), 0x59605f, 0, 3), piece(box(0.12, 0.1, 0.9), 0x59605f, 0, 6, 0.35)), true), pool(new THREE.BoxGeometry(0.22, 0.08, 0.5).translate(0, 5.93, 0.6), false, this.lampGlow)],
      bench: [pool(model(piece(box(1.7, 0.06, 0.45), 0x8b5a35, 0, 0.45), piece(box(1.7, 0.4, 0.05), 0x8b5a35, 0, 0.75, -0.24, -0.15),
        piece(box(0.06, 0.45, 0.4), 0x3c4042, -0.7, 0.22), piece(box(0.06, 0.45, 0.4), 0x3c4042, 0.7, 0.22)), true)],
      fountain: [pool(model(piece(tube(1.5, 1.4, 0.8, 8), 0xb9b2a2, 0, 0.4), piece(tube(1.3, 1.3, 0.05, 16), 0x3f6f74, 0, 0.8), piece(tube(0.18, 0.28, 2.4, 8), 0xb9b2a2, 0, 1.2),
        piece(new THREE.SphereGeometry(0.28, 10, 8), 0xc8a24a, 0, 2.55), piece(box(1, 0.05, 0.05), 0x6a5a3a, 0, 1.7)), true)],
      bin: [pool(model(piece(tube(0.22, 0.2, 0.9), 0x4d5357, 0, 0.45), piece(tube(0.24, 0.24, 0.06), 0x2e3336, 0, 0.92)), true)],
      post: [pool(model(piece(box(0.55, 0.75, 0.4), 0xf2c200, 0, 1.15), piece(box(0.1, 0.8, 0.1), 0x555555, 0, 0.4)), true)],
      bus: [pool(model(piece(tube(0.04, 0.04, 2.7), 0x70777a, 0, 1.35), piece(box(0.06, 0.5, 0.5), 0x2c5aa0, 0, 2.6)), true)],
      signal: [pool(model(piece(tube(0.06, 0.06, 3), 0x4a4f52, 0, 1.5), piece(box(0.25, 0.85, 0.28), 0x1c1f21, 0, 2.8), piece(new THREE.SphereGeometry(0.09, 8, 6), 0x30ff70, 0.12, 2.52)), true)],
      rack: [pool(model(...parked), true)],
      sleeper: [pool(piece(box(0.24, 0.12, 2.5), 0x6f655a), false)],
      mast: [pool(model(piece(box(0.18, 7, 0.18), 0x7e8a86, 0, 3.5, 2.6), piece(box(0.08, 0.08, 2.9), 0x7e8a86, 0, 6.1, 1.3)), true)],
    };
  }

  private *lettering(tile: Tile, pace: Pace): Generator<void> {
    const by = new Map<string, number[][]>();
    for (const [trade, x, y, z, a] of tile.signs) (by.get(trade) ?? by.set(trade, []).get(trade)!).push([x, y + 3.05, z, -a]);
    for (const [trade, places] of by) {
      let pool = this.signs.get(trade);
      if (!pool) {
        const c = document.createElement('canvas'), k = TRADES.indexOf(trade); c.width = 512 * device.paint; c.height = 112 * device.paint;
        const g = c.getContext('2d')!; g.scale(device.paint, device.paint);
        g.fillStyle = COLORS[(k < 0 ? trade.length : k) % COLORS.length]; g.fillRect(0, 0, 512, 112);
        g.strokeStyle = '#ffffff55'; g.lineWidth = 4; g.strokeRect(8, 8, 496, 96);
        g.fillStyle = '#f6ecd6'; g.font = '600 58px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(trade, 256, 60, 470);
        const t = once(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
        this.signs.set(trade, pool = new Pool(this.group, new THREE.BoxGeometry(2.7, 0.59, 0.1), false, new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 })));
      }
      pool.put(tile, places); yield* pace.rest();
    }
  }
}
