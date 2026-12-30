/**
 * The buildings that make the skyline of the centre, each shaped by hand: Stadthaus, St. Martin with its chapel, Stadtkirche, the silo and
 * the high-rise beside the tracks. They are marked with "special" in tools/facades.json. Outlines and heights come from swissBUILDINGS3D,
 * rows, axes and cornices were measured in aerial photos, what no photo shows is a guess.
 * All of it stands from the start and stays: these buildings are seen from everywhere, also from where their tiles are not loaded.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Paint, type Town, type V3, Frame, Mesher, Panes, Skin, flat, glassMaterial, solidMaterial } from './facade';
import type { World } from './world';
import { atOnce } from './slices';
import { kantonsschule } from './kantonsschule';
import { frohheim } from './frohheim';
import { station } from './station';
import { blackPavilion, carPark, entrance, hospitalLights, hospitalName, link, pavilion, tower, ward, wardLight } from './hospital';
import { flowers, grounds } from './hospital-grounds';
import { oldEast, oldMiddle, oldWest } from './hospital-old';

export type P2 = [number, number];
/** Triangles of the model that a building takes over: corner, corner, corner in metres. */
export type Tri = [V3, V3, V3];
export interface Model { walls: Tri[]; roofs: Tri[] }

/** Triangles of the model that reach above this height give way to the buildings here; what stays lower (podium, sheds) the tiles go on drawing. */
const HIDE: Record<string, number> = { stadthaus: 0, silo: 411, highrise: 0, stmartin: 0, chapel: 0, stadtkirche: 0 };
HIDE.kantonsschule = 0; // src/kantonsschule.ts
HIDE.frohheim = 0; // src/frohheim.ts
for (const part of ['shed', 'roofs', 'main', 'north', 'canopy', 'bikes']) HIDE['station-' + part] = 0; // src/station.ts
for (const part of ['entrance', 'ward', 'link', 'pavilion', 'black', 'tower', 'parking', 'old-middle', 'old-west', 'old-east']) HIDE['hospital-' + part] = 0; // src/hospital.ts, src/hospital-old.ts
/** Metres from the camera within which small parts are drawn; beyond it they would be thinner than a pixel and flicker. */
const NEAR = 240;

export class TownBuildings {
  readonly group = new THREE.Group();

  /** `only`: device `safe`, which has these buildings alone, in two plain materials and without the small parts. */
  constructor(private world: World, private town: Town, private only?: readonly string[]) { this.group.name = 'town-buildings'; if (only) atOnce(this.build()); }

  /** Builds everything, in slices; with `only` the constructor has done so. */
  *build(): Generator<void> {
    const { world, town, only } = this;
    const models = read(town, world.data.base), solid: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [];
    // One mesh for all walls and one for all glass: 16,000 triangles cost less than the draw calls that culling by building would save.
    const mesh = (g: THREE.BufferGeometry, shadow: boolean) => { const m = new THREE.Mesh(g, solidMaterial()); m.castShadow = shadow; m.receiveShadow = true; return m; };
    for (const names of [['stadthaus', 'stadtkirche'], ['stmartin', 'chapel'], ['silo', 'highrise'], ['frohheim'], ['hospital-entrance', 'hospital-ward', 'hospital-link', 'hospital-pavilion', 'hospital-black', 'hospital-tower', 'hospital-parking'], ['hospital-old-middle', 'hospital-old-west', 'hospital-old-east']]) {
      const b = new Builder(world); let any = false;
      for (const name of names) { const model = only && !only.includes(name) ? undefined : models.get(name); if (model) { (only && LIGHT[name] || BUILD[name])(b, model); any = true; } }
      if (only && names[0] === 'hospital-entrance' && models.has(names[0])) { grounds(b, undefined, true); any = true; } // the bicycle hits these things at every level, so they must be seen at every level
      if (!any) continue;
      const main = b.main.build(), fine = b.fine.build();
      for (const g of [main, fine]) g.deleteAttribute('cell'); // only shutters and doors of the old town need it
      solid.push(main);
      if (!only && fine.getAttribute('position').count) {
        main.computeBoundingSphere();
        const centre = main.boundingSphere!.center, near = mesh(fine, false), lod = new THREE.LOD();
        near.position.copy(centre).negate(); lod.position.copy(centre); lod.addLevel(near, 0); lod.addLevel(new THREE.Object3D(), NEAR + main.boundingSphere!.radius);
        this.group.add(lod);
      }
      glass.push(b.panes.build()); yield;
    }
    if (only) {
      for (const [list, m] of [[solid, new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, side: THREE.DoubleSide })], [glass, new THREE.MeshStandardMaterial({ roughness: 0.35, color: 0x2a3136 })]] as const)
        if (list.length) { const g = mergeGeometries(list), tint = g.getAttribute('tint'); if (tint) g.setAttribute('color', linear(tint)); this.group.add(new THREE.Mesh(g, m)); }
      return;
    }
    if (models.has('kantonsschule')) this.group.add(kantonsschule(world));
    if (models.has('hospital-entrance')) this.group.add(hospitalLights(), hospitalName(world), flowers(world));
    const trains = station(world, models); if (trains) this.group.add(trains);
    if (solid.length) this.group.add(mesh(mergeGeometries(solid), true));
    if (glass.length) { const m = new THREE.Mesh(mergeGeometries(glass), glassMaterial()); m.receiveShadow = true; this.group.add(m); }
  }

  /** Whether the tiles leave out a triangle of a building that reaches up to `top` (height above sea). */
  static hides(special: string | undefined, top: number): boolean { return special !== undefined && special in HIDE && top > HIDE[special]; }
}

/** The colours of a Mesher (sRGB, shade in the fourth part) as three.js' own materials want them. */
function linear(tint: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute): THREE.BufferAttribute {
  const from = tint as THREE.BufferAttribute, out = new Float32Array(from.count * 3), c = new THREE.Color();
  for (let i = 0; i < from.count; i++) c.setRGB(from.getX(i), from.getY(i), from.getZ(i), THREE.SRGBColorSpace).multiplyScalar(from.getW(i)).toArray(out, i * 3);
  return new THREE.BufferAttribute(out, 3);
}

/** The models of the marked buildings. */
function read(town: Town, base: number): Map<string, Model> {
  const out = new Map<string, Model>(), take = (pos: ArrayLike<number>, id: ArrayLike<number>, part: keyof Model) => {
    for (let i = 0; i < id.length; i += 3) {
      const name = town.buildings[id[i] & 0x7fff]?.[5]; if (!name) continue;
      const p = (k: number): V3 => [pos[k * 3] * 0.05, base + pos[k * 3 + 1] * 0.05, pos[k * 3 + 2] * 0.05];
      (out.get(name) ?? out.set(name, { walls: [], roofs: [] }).get(name)!)[part].push([p(i), p(i + 1), p(i + 2)]);
    }
  };
  take(town.wallPos, town.wallId, 'walls'); take(town.roofPos, town.roofId, 'roofs');
  return out;
}

// --- tools --------------------------------------------------------------------------------

const TURN = Math.PI / 2, DARK: Paint = { color: 0x1b1a1a, skin: Skin.Paint };
export const paint = (color: number, skin = Skin.Plaster, ao = 1): Paint => ({ color, skin, ao });
export const rect = (s0: number, s1: number, v0: number, v1: number): P2[] => [[s0, v0], [s1, v0], [s1, v1], [s0, v1]];
/** Opening with a round head: middle, half width, sill, top. */
export const arch = (s: number, half: number, v0: number, v1: number, n = 8): P2[] =>
  [[s - half, v0], [s + half, v0], ...Array.from({ length: n + 1 }, (_, i): P2 => [s + half * Math.cos(i / n * Math.PI), v1 - half + half * Math.sin(i / n * Math.PI)])];
export const round = (s: number, v: number, r: number, n = 20): P2[] => Array.from({ length: n }, (_, i) => [s + r * Math.cos(i / n * 2 * Math.PI), v + r * Math.sin(i / n * 2 * Math.PI)]);
/** The front from a to b, as seen from outside a is on the left; heights count from `y`. */
export function side(a: P2, b: P2, y: number): Frame {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), rx = (b[0] - a[0]) / l, rz = (b[1] - a[1]) / l;
  return new Frame([a[0], y, a[1]], [rx, rz], [-rz, rx]);
}
export const span = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

interface Glass { kind?: number; room?: [width: number, height: number, depth: number, sill: number]; bars?: number; rows?: number }
export interface Hole { at: P2[]; deep: number; glass?: Glass; back?: Paint; edge?: Paint; sill?: boolean }

export class Builder {
  readonly main = new Mesher(); readonly fine = new Mesher(); readonly panes = new Panes();
  private seed = 3;
  constructor(readonly world: World) {}

  ground(x: number, z: number) { return this.world.terrain(x, z); }
  /** Lowest ground along a front. */
  foot(a: P2, b: P2) { return Math.min(...[0, 0.25, 0.5, 0.75, 1].map(t => this.ground(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))); }

  pane(f: Frame, at: P2[], d: number, g: Glass = {}) {
    const s = at.map(p => p[0]), v = at.map(p => p[1]), s0 = Math.min(...s), s1 = Math.max(...s), v0 = Math.min(...v), v1 = Math.max(...v), hx = (s1 - s0) / 2, hy = (v1 - v0) / 2;
    this.seed += 1.37;
    this.panes.add(f, at, d, [(s0 + s1) / 2, (v0 + v1) / 2, hx, hy], g.room ?? [2 * hx + 0.6, 2 * hy + 0.8, 4, hy + 0.5], this.seed % 97, g.kind ?? 0, 22);
  }

  /** A wall with openings: reveals, and in each opening glass, or a flat back. `H`: height of the eaves, for the streaks below them. */
  wall(f: Frame, outline: P2[], holes: Hole[], d: number, p: Paint, H = Math.max(...outline.map(q => q[1])), m = this.main) {
    const v2 = (q: P2) => new THREE.Vector2(q[0], q[1]), all = [outline, ...holes.map(h => h.at)];
    m.sheet(f, all.flat(), THREE.ShapeUtils.triangulateShape(outline.map(v2), holes.map(h => h.at.map(v2))), d, p, H);
    for (const h of holes) this.recess(f, h, d, p, m);
  }

  recess(f: Frame, h: Hole, d: number, p: Paint, m = this.main) {
    const edge = h.edge ?? { ...p, ao: 0.72 }, n = h.at.length;
    h.at.forEach((a, i) => { const b = h.at[(i + 1) % n]; m.quad(f, [a[0], a[1], d - h.deep], [a[0], a[1], d], [b[0], b[1], d], [b[0], b[1], d - h.deep], edge); });
    if (h.back) this.plate(f, h.at, d - h.deep, h.back, m);
    if (h.glass) {
      this.pane(f, h.at, d - h.deep, h.glass);
      const s0 = Math.min(...h.at.map(q => q[0])), s1 = Math.max(...h.at.map(q => q[0])), v0 = h.at[0][1], v1 = Math.max(...h.at.map(q => q[1])), k = d - h.deep, lead = paint(0x4a4a48, Skin.Paint);
      for (let i = 1; i < (h.glass.bars ?? 1); i++) { const s = s0 + (s1 - s0) * i / h.glass.bars!; this.fine.box(f, s - 0.04, s + 0.04, v0, v1 - (h.at.length > 5 ? 0.12 : 0), k, k + 0.07, lead, 'tb'); }
      for (let i = 1; i < (h.glass.rows ?? 1); i++) { const v = v0 + (v1 - v0) * i / h.glass.rows!; this.fine.box(f, s0, s1, v - 0.035, v + 0.035, k, k + 0.06, lead, 'lr'); }
    }
    if (h.sill) { const s = h.at.map(q => q[0]), v = h.at[0][1]; this.fine.box(f, Math.min(...s) - 0.15, Math.max(...s) + 0.15, v - 0.18, v, d, d + 0.16, p); }
  }

  /** A flat piece in a front, also one that is not convex. */
  plate(f: Frame, at: P2[], d: number, p: Paint, m = this.main) {
    m.sheet(f, at, THREE.ShapeUtils.triangulateShape(at.map(q => new THREE.Vector2(q[0], q[1])), []), d, p, 99);
  }

  /** Pushes a flat shape back from the front: its face at d1, its sides, and its back at d0. */
  prism(f: Frame, at: P2[], d0: number, d1: number, p: Paint, edges: Paint | ((i: number) => Paint) = p, back = true, m = this.main) {
    this.plate(f, at, d1, p, m); if (back) this.plate(f, at, d0, p, m);
    at.forEach((a, i) => { const b = at[(i + 1) % at.length]; m.quad(f, [a[0], a[1], d1], [a[0], a[1], d0], [b[0], b[1], d0], [b[0], b[1], d1], typeof edges === 'function' ? edges(i) : edges); });
  }

  /** Polygon in the open, drawn as a fan. */
  face(at: V3[], p: Paint, m = this.main) { m.face(at, flat(at), p); }

  /** Round body on an upright axis: rings of [radius, height] from below; `turn` in parts of a side. */
  lathe(x: number, z: number, rings: P2[], sides: number, p: Paint, turn = 0, smooth = false, m = this.main) {
    const at = (r: number, y: number, k: number): V3 => { const a = (k + turn) / sides * 2 * Math.PI; return [x + r * Math.cos(a), y, z - r * Math.sin(a)]; };
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) {
      const [r0, y0] = rings[i - 1], [r1, y1] = rings[i], q = [at(r0, y0, k), at(r0, y0, k + 1), at(r1, y1, k + 1), at(r1, y1, k)].filter((_, j) => j < 2 ? r0 > 1e-3 || !j : r1 > 1e-3 || j === 2);
      if (!smooth) { m.face(q, flat(q), p); continue; }
      const l = Math.hypot(y1 - y0, r1 - r0) || 1;
      m.face(q, q.map((c): V3 => { const h = Math.hypot(c[0] - x, c[2] - z) || 1; return [(c[0] - x) / h * (y1 - y0) / l, (r0 - r1) / l, (c[2] - z) / h * (y1 - y0) / l]; }), p);
    }
  }

  /** Small round arches in a row under a cornice, standing a little out of the wall. */
  frieze(f: Frame, s0: number, s1: number, top: number, d: number, p: Paint, high = 0.75, out = 0.12) {
    const n = Math.max(1, Math.round((s1 - s0) / 0.72)), w = (s1 - s0) / n, r = w * 0.36, low = top - high, at: P2[] = [[s1, top], [s0, top], [s0, low]];
    for (let i = 0; i < n; i++) { const c = s0 + (i + 0.5) * w; for (let k = 0; k <= 5; k++) at.push([c - r * Math.cos(k / 5 * Math.PI), low + 0.2 + r * Math.sin(k / 5 * Math.PI) - (k % 5 ? 0 : 0.2)]); }
    at.push([s1, low]);
    this.plate(f, at, d + out, p, this.fine);
    for (let i = 2; i < at.length - 1; i++) { const a = at[i], b = at[i + 1]; this.fine.quad(f, [a[0], a[1], d], [a[0], a[1], d + out], [b[0], b[1], d + out], [b[0], b[1], d], { ...p, ao: 0.55 }); }
  }

  /** Roofs and walls of the model that nothing here replaces. */
  keep(tris: Tri[], p: Paint, want: (t: Tri) => boolean, move = (q: V3): V3 => q) {
    for (const o of tris) if (want(o)) { const t = o.map(move) as Tri; const n = flat(t); if (Math.hypot(...n) < 0.5) continue; const up = n[1] < -0.02 ? [t[0], t[2], t[1]] : t; this.main.face(up, flat(up), p); }
  }
}

/** Whether a triangle of the model lies in one of these fronts, given by the ends of their lines on the map. */
export const within = (t: Tri, lines: [P2, P2][]) => lines.some(([a, b]) => {
  const l = span(a, b), rx = (b[0] - a[0]) / l, rz = (b[1] - a[1]) / l;
  return t.every(q => { const x = q[0] - a[0], z = q[2] - a[1], s = x * rx + z * rz; return Math.abs(x * rz - z * rx) < 0.45 && s > -0.6 && s < l + 0.6; });
});
export const top = (t: Tri) => Math.max(t[0][1], t[1][1], t[2][1]);

// --- the buildings ------------------------------------------------------------------------

/**
 * Town hall: a tower on slanting legs above a wide flat base. Counted and measured in two photos from the street (dev/photo/street.py): ten storeys, six
 * fields on the long sides, four on the south side. In front of the closed core hangs a lattice of concrete, 1.1 m deep. Heights count from the roof of the base.
 */
function stadthaus(b: Builder) {
  const G = 405.5, h = (y: number) => y - G, { main, fine } = b, OUT = 1, DEEP = 1.1, IN = 0.45;
  const cream = paint(0xeee6d7), frame = paint(0xf0e8d9, Skin.Plaster, 0.96), blind = paint(0xb9b6af, Skin.Paint, 0.66), roof = paint(0x8f8d88, Skin.Stone), shade = paint(0xcfc7b8, Skin.Plaster, 0.6), white = paint(0xe9e8e4, Skin.Paint);
  // The core: the surveyed outline of the roof, a little narrower on the long sides, as both photos want it.
  const long = side([-248.2, -35.3], [-249.4, -63.4], G), wE = span([-248.2, -35.3], [-249.4, -63.4]), at = (s: number, d: number): P2 => { const p = long.at(s, 0, d); return [p[0], p[2]]; };
  const SE = at(0, -IN), NE = at(wE, -IN), NW = at(wE, IN - 15.1), SW = at(0, IN - 15.1), wN = 15.1 - 2 * IN;
  const E = side(SE, NE, G), N = side(NE, NW, G), W = side(NW, SW, G), S = side(SW, SE, G);
  const low = h(411.2), first = h(412.4), ROW = 3.215, rows = 10, high = first + rows * ROW + 0.2, edge = h(446.3), BAND = 0.26, SLOT = 0.56, RAIL = 0.92, SHELF = 2.42, LID = 2.62;
  const deep = paint(0xe6ddcd, Skin.Plaster, 0.72), dim = paint(0x4d4b48, Skin.Paint, 0.7); let n = 0;
  const chance = () => Math.abs(Math.sin(++n * 91.7) * 4375.85) % 1;
  const flat_ = (f: Frame, x0: number, x1: number, y0: number, y1: number, d: number, p: Paint) => main.quad(f, [x0, y0, d], [x1, y0, d], [x1, y1, d], [x0, y1, d], p);
  /** Fields from s0 on. Each storey from below: edge of the floor, a slot, the parapet, the window, a shelf as deep as the lattice, two small openings. */
  const lattice = (f: Frame, s0: number, bays: number, w: number, closed: number) => {
    const s1 = s0 + bays * w, B = OUT - DEEP;
    for (let r = 0; r < rows; r++) {
      const y = first + r * ROW;
      main.box(f, s0, s1, y, y + BAND, B, OUT, frame, 'lr'); main.box(f, s0, s1, y + SLOT, y + RAIL, OUT - 0.14, OUT, frame, 'lr'); main.box(f, s0, s1, y + SHELF, y + LID, B, OUT, deep, 'lrf'); flat_(f, s0, s1, y + SHELF, y + LID, OUT, frame);
      for (let i = 0; i < bays; i++) {
        const a = s0 + i * w, z = a + w, mid = (a + z) / 2, top = y + SHELF, c = chance(), down = c < closed ? y + RAIL - 0.1 : c < closed + (1 - closed) * 0.4 ? top - 0.35 - c % 0.1 * 7 : top;
        main.box(f, mid - 0.1, mid + 0.1, y + LID, y + ROW, B, OUT - 0.02, frame, 'tb'); main.box(f, mid - 0.1, mid + 0.1, y + BAND, y + SLOT, OUT - 0.14, OUT - 0.02, frame, 'tb');
        flat_(f, a, z, y + LID, y + ROW, B, dim);
        if (down < top) flat_(f, a, z, down, top, B, blind);
        b.pane(f, rect(a, z, y + BAND, down), B, { kind: n % 3 ? -1 : 0, room: [w, 3, 5, 1.1] });
        for (const s of [a + w * 0.36, a + w * 0.64]) fine.box(f, s - 0.05, s + 0.05, y + BAND, top, B, B + 0.08, white, 'tb');
      }
    }
    main.box(f, s0, s1, high - 0.2, high, 0, OUT, frame, 'lr');
    for (let i = 1; i < bays; i++) main.box(f, s0 + i * w - 0.1, s0 + i * w + 0.1, first, high, B, OUT - 0.01, frame, 'tb');
    for (const [s, e, open] of [[s0, s0 + 0.1, 'l'], [s1 - 0.1, s1, 'r']] as const) { main.box(f, s, e, first, high, B, OUT, frame, 'tb' + open); const x = open === 'l' ? s0 : s1; if (open === 'l') main.quad(f, [x, first, 0], [x, first, OUT], [x, high, OUT], [x, high, 0], cream); else main.quad(f, [x, first, OUT], [x, first, 0], [x, high, 0], [x, high, OUT], cream); }
      };
  const BAY = 3.6, BLANK = wE - 6 * BAY, SIDE = 3.3, REST = (wN - 4 * SIDE) / 2;
  lattice(E, BLANK, 6, BAY, 0.62); lattice(W, 0, 6, BAY, 0.8); lattice(S, REST, 4, SIDE, 0.3);
  // The core where the lattice leaves it free: the closed corners with a joint at every storey, the beam below, the parapet set back above.
  for (const [f, l, s0, s1] of [[E, wE, 0, BLANK], [W, wE, wE - BLANK, wE], [S, wN, 0, REST], [S, wN, wN - REST, wN]] as const) {
    flat_(f, s0, s1, first, high, 0, cream);
    if (s1 - s0 > 1) for (let r = 0; r <= rows; r++) for (const y of [0, 0.14]) fine.box(f, s0 + 0.05, s1 - 0.05, h(412.62) + r * ROW + y, h(412.65) + r * ROW + y, 0, 0.045, paint(0x8d877c, Skin.Paint, 0.7), 'lrtb');
    if (!s0 || f === W) { flat_(f, 0, l, low, first, 0, cream); flat_(f, 0, l, high, edge, 0, cream); }
  }
  // Staircase end: closed, with panels between two dark slits.
  const L = [5.95, 10.7], v0 = h(413.9), v1 = h(444.9), step = (v1 - v0) / rows;
  b.wall(N, rect(0, wN, low, edge), [{ at: rect(L[0], L[1], v0, v1), deep: 0.45, edge: paint(0x77736b, Skin.Paint, 0.6) }], 0, cream);
  for (let r = 0; r < rows; r++) {
    const y = v0 + r * step, p0 = L[0] + 0.72, p1 = L[1] - 0.72;
    b.pane(N, rect(L[0], p0, y, y + step), -0.45); b.pane(N, rect(p1, L[1], y, y + step), -0.45); b.pane(N, rect(p0, p1, y + step - 0.42, y + step), -0.45, { room: [4, 3, 4, 2.6] });
    main.box(N, p0, p1, y, y + step - 0.42, -0.45, -0.1, frame);
  }
  // Roof behind a parapet.
  const c = (p: P2, y: number): V3 => [p[0], y, p[1]];
  b.face([c(SE, 445.7), c(NE, 445.7), c(NW, 445.7), c(SW, 445.7)], roof);
  b.face([c(SE, 411.2), c(SW, 411.2), c(NW, 411.2), c(NE, 411.2)], shade);
  for (const [f, l] of [[E, wE], [W, wE], [S, wN], [N, wN]] as const) main.box(f, 0, l, high, edge, -0.35, 0, cream, 'f');
  // On the roof: a hall with a slanted roof, a box that opens upwards on a smaller foot, a tall chimney, a wedge.
  const top_ = h(445.7), A = side([-251.2, -39.1], [-251.6, -48.4], G), metal = paint(0x858b8f, Skin.Stone);
  b.wall(A, [[0, top_], [9.3, top_], [9.3, h(449.7)], [6.3, h(449.7)], [0, h(452.3)]], [{ at: rect(6.4, 8.6, h(446.8), h(448.5)), deep: 0.3, glass: { kind: -1 } }], 0, cream);
  b.prism(A, [[0, top_], [9.3, top_], [9.3, h(449.7)], [6.3, h(449.7)], [0, h(452.3)]], -9.3, -0.001, cream, i => i === 2 || i === 3 ? metal : cream);
  const B = side([-253.1, -50.1], [-253.4, -56.6], G), lid = h(452.8);
  main.box(B, 0.5, 6, top_, h(449.2), -5.9, -0.5, cream); main.quad(B, [0.5, top_, -5.9], [6, top_, -5.9], [6, h(449.2), -5.9], [0.5, h(449.2), -5.9], cream);
  main.quad(B, [0, h(449.2), -6.4], [6.5, h(449.2), -6.4], [6.5, h(449.2), 0], [0, h(449.2), 0], paint(0xd8cfbf, Skin.Plaster, 0.6)); main.quad(B, [0, h(451.6), 0], [6.5, h(451.6), 0], [6.5, h(451.6), -6.4], [0, h(451.6), -6.4], paint(0x4b4a48, Skin.Paint));
  for (const [s0, s1, d0, d1] of [[0, 6.5, -0.3, 0], [0, 6.5, -6.4, -6.1], [0, 0.3, -6.1, -0.3], [6.2, 6.5, -6.1, -0.3]]) { main.box(B, s0, s1, h(449.2), lid, d0, d1, cream, 'b'); main.quad(B, [s0, h(449.2), d0], [s1, h(449.2), d0], [s1, lid, d0], [s0, lid, d0], cream); }
  const C = side([-256.8, -57.1], [-256.9, -58.6], G); main.box(C, 0, 1.5, top_, h(454.3), -2.9, 0, cream); main.quad(C, [0, top_, -2.9], [1.5, top_, -2.9], [1.5, h(454.3), -2.9], [0, h(454.3), -2.9], cream);
  b.prism(side([-252.6, -58.6], [-252.8, -62.4], G), [[0, top_], [3.7, top_], [3.7, h(446.3)], [0, h(449)]], -6.6, 0, cream, i => i === 2 ? metal : cream);
  // Mast with the flag of the town: three green firs with red trunks on green hills, on white. Place and flag come from both street photos.
  const steel = paint(0x8a8d90, Skin.Metal), M: P2 = [-256.05, -56.85], cloth = paint(0xf4f3ef, Skin.Paint), fir = paint(0x1f7a4d, Skin.Paint), trunk = paint(0xb0413a, Skin.Paint), CELLS = 24, fold = (k: number) => k / CELLS * 2.6;
  b.lathe(M[0], M[1], [[0.09, 445.7], [0.07, 463.3]], 6, steel);
  const F = side(M, [M[0] - 0.55, M[1] + 0.835], 463.1 - 2.6), wave = (s: number) => 0.16 * Math.sin(s * 2.6) * Math.min(1, s);
  // One layer of small squares: a second layer for the firs would flicker from afar.
  const colour = (s: number, v: number) => {
    const c = s < 0.37 ? 0.23 : s < 0.65 ? 0.51 : 0.79, d = Math.abs(s - c), t = (v - 0.4) / 0.48;
    if (v > 0.16 && v < 0.33 - d * 0.55 && s > 0.08 && s < 0.94) return fir;
    if (d < 0.022 && v >= 0.3 && v < 0.42) return trunk;
    return t > 0 && t < 1 && d < 0.13 * (1 - t * 0.75) * (1 - 0.45 * (t * 3 % 1)) ? fir : cloth;
  };
  for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) {
    const p = colour((i + 0.5) / CELLS, (j + 0.5) / CELLS), q = (s: number, v: number): V3 => [s + 0.1, v - 0.12 * s, wave(s)], o = [q(fold(i), fold(j)), q(fold(i + 1), fold(j)), q(fold(i + 1), fold(j + 1)), q(fold(i), fold(j + 1))];
    main.quad(F, o[0], o[1], o[2], o[3], p); main.quad(F, o[1], o[0], o[3], o[2], p);
  }
  // Legs: thick plates across the tower, upright outside, slanting inside: 3.1 m wide below the tower, 2.4 m at the foot.
  for (const f of [E, W]) for (let i = 0; i < 5; i++) {
    const s = f === E ? 0.62 + i * 6.2 : wE - 0.62 - 0.88 - i * 6.2, z = s + 0.88, foot = -0.2, o = -0.12;
    main.quad(f, [s, foot, o - 2.4], [s, foot, o], [s, low, o], [s, low, o - 3.1], cream); main.quad(f, [z, foot, o], [z, foot, o - 2.4], [z, low, o - 3.1], [z, low, o], cream);
    flat_(f, s, z, foot, low, o, cream); main.quad(f, [z, foot, o - 2.4], [s, foot, o - 2.4], [s, low, o - 3.1], [z, low, o - 3.1], cream);
  }
  // Glazed hall behind the legs.
  const wall = paint(0x8d867a, Skin.Plaster, 0.55);
  for (const [f, w, inset, from, to] of [[E, wE, 3.9, 4, 3.5], [W, wE, 3.9, 3.5, 4], [N, wN, 3.5, 3.9, 3.9], [S, wN, 4, 3.9, 3.9]] as const) {
    const a = from, z = w - to, k = Math.round((z - a) / 3.2), u = (z - a) / k;
    b.wall(f, rect(a, z, -0.2, low), Array.from({ length: k }, (_, i) => ({ at: rect(a + i * u + 0.15, a + (i + 1) * u - 0.15, 0.2, low - 0.5), deep: 0.2, glass: { kind: -1, bars: 2, rows: 2 } })), -inset, wall);
  }
  // The open stairs at the staircase end.
  main.box(N, 8.5, 9.1, -0.2, h(413.4), 0, 3.4, cream);
  for (const y of [1.9, 4.2]) { main.box(N, 5.4, 8.5, y, y + 1.05, 3.2, 3.4, cream); main.box(N, 5.4, 8.5, y, y + 0.2, 0.05, 3.2, frame); }
  for (const [y0, y1] of [[0.4, 1.9], [2.6, 4.2], [4.9, 6.6]]) main.beam(N.at(9.1, y0 + 0.5, 3.1), N.at(12.6, y1 + 0.5, 3.1), 0.16, 1.05, [0, 1, 0], cream);
  townHallBase(b, cream, shade, steel);
}

/** Where the entrance of the town hall lies in its glass front, metres from the south-east corner of the glass (first street photo). */
const DOOR = [17, 21.4];

/** The base of the town hall: a flat roof with a white parapet, on pairs of blue columns, the glass front set back behind them; on it the council hall. */
function townHallBase(b: Builder, cream: Paint, shade: Paint, steel: Paint) {
  const { main, fine } = b, SE: P2 = [-242, -27.8], NE: P2 = [-244, -71.1], NW: P2 = [-298.4, -68.6], SW: P2 = [-283.7, -25.9], TOP = 405.55, LOW = 403.7, LAWN = 405.3;
  const blue = paint(0x1c4f78, Skin.Paint), green = paint(0x666e50, Skin.Paint), grey = paint(0xb4b6b4, Skin.Metal), dark = paint(0x25292c, Skin.Paint), high = LOW + 0.02;
  // Fronts as seen from outside: ends, how far the glass stands back, middles of the pairs of columns.
  const fronts: { a: P2; z: P2; back: number; pairs: number[] }[] = [
    { a: SE, z: NE, back: 2, pairs: Array.from({ length: 7 }, (_, i) => 0.38 + i * 7.09) }, { a: NE, z: NW, back: 0, pairs: [] },
    { a: NW, z: SW, back: 2, pairs: Array.from({ length: 6 }, (_, i) => 45.16 - 7.1 * (i + 1)) }, { a: SW, z: SE, back: 0.9, pairs: Array.from({ length: 6 }, (_, i) => 0.4 + i * 6.95) }];
  const line = fronts.map(q => { const f = side(q.a, q.z, 0), p = f.at(0, 0, -q.back); return { p: [p[0], p[2]] as P2, r: f.r }; });
  /** Corner of the glass where front i begins. */
  const corner = (i: number): P2 => { const a = line[(i + 3) % 4], z = line[i], k = a.r[0] * z.r[1] - a.r[1] * z.r[0], t = ((z.p[0] - a.p[0]) * z.r[1] - (z.p[1] - a.p[1]) * z.r[0]) / k; return [a.p[0] + a.r[0] * t, a.p[1] + a.r[1] * t]; };
  const y3 = (p: P2, y: number): V3 => [p[0], y, p[1]], glass = [0, 1, 2, 3].map(corner);
  fronts.forEach((q, i) => {
    const f = side(q.a, q.z, 0), l = span(q.a, q.z), g0 = glass[i], g1 = glass[(i + 1) % 4], g = side(g0, g1, 0), w = span(g0, g1), foot = b.foot(q.a, q.z);
    if (!q.back) { // no photo shows this side: a plain wall with a row of high windows and a service door is a guess
      const holes: Hole[] = []; for (let s = 5; s < l - 4; s += 4.6) if (Math.abs(s - 28) > 2) holes.push({ at: rect(s - 1.5, s + 1.5, LOW - 1.15, LOW - 0.25), deep: 0.2, glass: { kind: -2, bars: 3 } });
      const y = b.ground(...(([x, , z]) => [x, z] as P2)(f.at(28, 0, 0.5))); holes.push({ at: rect(26.9, 29.1, y, y + 2.3), deep: 0.2, back: grey });
      b.wall(f, rect(0, l, foot - 0.5, TOP), holes, 0, cream, TOP); main.box(f, 0, l, LAWN - 0.05, TOP, -0.35, 0, cream, 'fb'); main.quad(f, [l, LAWN - 0.05, -0.35], [0, LAWN - 0.05, -0.35], [0, TOP, -0.35], [l, TOP, -0.35], cream); return;
    }
    main.box(f, 0, l, LOW, TOP, -0.35, 0, cream, 'b'); main.quad(f, [l, LAWN - 0.05, -0.35], [0, LAWN - 0.05, -0.35], [0, TOP, -0.35], [l, TOP, -0.35], cream);
    b.face([y3(q.a, LOW), y3(g0, LOW), y3(g1, LOW), y3(q.z, LOW)], shade);
    for (let s = 14.9; s < l - 3; s += 14.2) fine.box(f, s - 0.015, s + 0.015, LOW, TOP, 0, 0.03, dark, 'lrtb');
    for (const m of q.pairs) for (const s of [m - 0.29, m + 0.29]) { const p = f.at(s, 0, -0.24); b.lathe(p[0], p[2], [[0.13, b.ground(p[0], p[2]) - 0.3], [0.13, high]], 8, blue); }
    // Clear dark glass from the floor to the canopy between slim grey posts, two cross-bars. The entrance on the east side stays free.
    const n = Math.round(w / 1.74), u = w / n, parts = (s0: number, s1: number): P2[] => i ? [[s0, s1]] : [[s0, Math.min(s1, DOOR[0])], [Math.max(s0, DOOR[1]), s1]];
    const floor = (s: number) => { const p = g.at(s, 0, 0.3); return b.ground(p[0], p[2]); };
    for (let k = 0; k < n; k++) for (const [s0, s1] of parts(k * u, (k + 1) * u)) {
      if (s1 - s0 < 0.05) continue;
      const y = Math.min(floor(s0), floor(s1));
      main.box(g, s0, s1, y - 0.4, y + 0.12, -0.05, 0.06, grey, 'lrb'); b.pane(g, rect(s0, s1, y + 0.12, high), 0, { kind: -2, room: [u * 4, 3.6, 8, (high - y) / 2 + 0.1] });
      for (const v of [y + 0.95, LOW - 0.8]) main.box(g, s0, s1, v - 0.025, v + 0.025, 0, 0.05, grey, 'lr');
    }
    for (let k = 0; k <= n; k++) if (i || k * u < DOOR[0] || k * u > DOOR[1]) main.box(g, k * u - 0.035, k * u + 0.035, floor(k * u) - 0.4, high, 0, 0.08, grey, 'tb');
    // Thin railing behind the parapet.
    for (const v of [TOP + 0.24, TOP + 0.48]) fine.box(f, 0.5, l - 0.5, v - 0.02, v + 0.02, -0.52, -0.48, steel, 'lr');
    for (let k = 0, m = Math.round(l / 2.5); k <= m; k++) { const s = 0.5 + (l - 1) * k / m; fine.box(f, s - 0.025, s + 0.025, LAWN, TOP + 0.5, -0.53, -0.47, steel, 'b'); }
  });
  // Entrance on the east side: a dark niche with a dark lintel and four glass doors; without any lettering.
  const D = side(glass[0], glass[1], 0), [d0, d1] = DOOR, IN = -1.3, sill = D.at((d0 + d1) / 2, 0, 0.3), y0 = b.ground(sill[0], sill[2]) + 0.02, lintel = LOW - 0.62, leaf = (d1 - d0 - 0.3) / 4, bronze = paint(0x3a3431, Skin.Metal);
  for (const [s, e] of [[d0, d0 + 0.15], [d1 - 0.15, d1]]) main.box(D, s, e, y0 - 0.4, high, IN, 0.1, dark, 'tb');
  main.box(D, d0 + 0.15, d1 - 0.15, lintel, high, IN, 0.1, dark, 't'); main.box(D, d0 + 0.15, d1 - 0.15, y0 - 0.4, y0, IN, 0.1, paint(0x5b5955, Skin.Stone), 'b');
  for (let k = 0; k < 4; k++) {
    const s = d0 + 0.15 + k * leaf, e = s + leaf, hand = k % 2 ? s + 0.2 : e - 0.2;
    b.pane(D, rect(s, e, y0, lintel), IN, { kind: -2, room: [6, 3.2, 9, (lintel - y0) / 2] });
    for (const [q, r] of [[s, s + 0.08], [e - 0.08, e]]) main.box(D, q, r, y0, lintel, IN, IN + 0.07, bronze, 'tb');
    main.box(D, s + 0.08, e - 0.08, y0, y0 + 0.14, IN, IN + 0.07, bronze, 'lr'); main.box(D, s + 0.08, e - 0.08, lintel - 0.45, lintel - 0.37, IN, IN + 0.07, bronze, 'lr');
    fine.box(D, hand - 0.02, hand + 0.02, y0 + 0.7, y0 + 1.6, IN + 0.1, IN + 0.14, steel);
  }
  b.face([y3(SE, LAWN), y3(NE, LAWN), y3(NW, LAWN), y3(SW, LAWN)], green);
  // Shrubs behind the railing: seen on the east side in both street photos between the corner legs and the mast; those along the south side are a guess.
  const E = side(SE, NE, 0), S = side(SW, SE, 0); let n = 0; const rnd = () => Math.abs(Math.sin(++n * 127.1) * 43758.5453) % 1;
  const shrub = (f: Frame, s: number, d: number, r: number, tall: number) => {
    const tone = [0x5f7038, 0x4c6033, 0x7a8445][Math.floor(rnd() * 3)];
    for (let k = 0; k < 70; k++) {
      const a = rnd() * 6.283, v = rnd(), q = r * Math.sqrt(rnd()) * (0.45 + 0.9 * Math.sin(Math.PI * Math.min(1, 0.15 + v * 0.85))), c = f.at(s + q * Math.cos(a), LAWN + 0.05 + v * tall, d + q * Math.sin(a) * 0.8), l = 0.13 + 0.14 * rnd(), t = rnd() * 6.283, h = rnd() - 0.5;
      const x: V3 = [Math.cos(t) * l, h * l, Math.sin(t) * l], y: V3 = [-Math.sin(t) * l * 0.4, l * 0.7, Math.cos(t) * l * 0.4], at = (i: number, j: number): V3 => [c[0] + x[0] * i + y[0] * j, c[1] + x[1] * i + y[1] * j, c[2] + x[2] * i + y[2] * j], leaf = [at(-1, -0.6), at(1, -0.6), at(0.4, 1), at(-0.4, 1)];
      const p = paint(tone, Skin.Paint, 0.55 + 0.45 * v); fine.face(leaf, [Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6], p); fine.face([leaf[1], leaf[0], leaf[3], leaf[2]], [Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6], p);
    }
  };
  for (let s = 8.5; s < 24; s += 1.15) shrub(E, s + rnd() * 0.6, -1.5 - rnd() * 0.9, 0.7 + rnd() * 0.4, 1.1 + rnd() * 1.4);
  for (let s = 6; s < 34; s += 3.1) shrub(S, s + rnd() * 1.5, -1.5 - rnd() * 0.8, 0.6 + rnd() * 0.3, 0.8 + rnd() * 0.7);
  // Paving below the tower, a step above the planted roof.
  const P = side([-248.2, -35.3], [-249.4, -63.4], LAWN); main.box(P, -0.8, 28.9, 0, 0.12, -15.9, 0.8, paint(0xaaa59b, Skin.Stone), 'b');
  // Council hall with its slanting roof, the window at the east end of the south wall.
  const hall: [P2, number][] = [[[-282.2, -39.6], 411.2], [[-272.8, -40], 411.2], [[-269.2, -53.9], 407.3], [[-286.6, -53.2], 407.3]];
  hall.forEach(([p, y], i) => { const [q, z] = hall[(i + 1) % 4], f = side(p, q, 0), l = span(p, q); b.wall(f, [[0, LAWN - 0.1], [l, LAWN - 0.1], [l, z], [0, y]], i ? [] : [{ at: rect(l * 0.7, l * 0.92, 408.25, 409.85), deep: 0.25, glass: { kind: -1 } }], 0, cream); });
  b.face(hall.map(([p, y]) => y3(p, y)), paint(0x8f8d88, Skin.Stone));
  // Mast at the edge of the roof, without a flag.
  const p = side(SE, NE, 0).at(16.4, 0, -0.7); b.lathe(p[0], p[2], [[0.07, LAWN], [0.05, 414.1]], 6, cream);
}

/** St. Martin: nave and aisles of the model, front and towers by hand. s runs along the front from the south tower, d out of it. */
function stmartin(b: Builder, model: Model) {
  const a: P2 = [-433.4, -52.6], z: P2 = [-442.6, -77.8], G = b.foot(a, z), F = side(a, z, G), h = (y: number) => y - G, T = 8.6, C0 = T, C1 = 18.2, M = (C0 + C1) / 2;
  const stone = paint(0xdcd8cf, Skin.Stone), trim = paint(0xcdc7ba, Skin.Stone), niche = paint(0xc9c3b6, Skin.Stone, 0.7), slate = paint(0x3b3433, Skin.Roof), brown = paint(0x5c453c, Skin.Roof), red = paint(0x7a5a4e, Skin.Roof), wood = paint(0x3d322a, Skin.Paint), gold = paint(0xb08a3c, Skin.Metal), lead = paint(0x9a9a92, Skin.Metal);
  const { main, fine } = b, H = h(435.9), base = -1.5;
  const cornice = (f: Frame, s0: number, s1: number, y: number, d: number, arches = true) => { main.box(f, s0, s1, h(y) - 0.14, h(y) + 0.2, d, d + 0.3, trim); if (arches) b.frieze(f, s0 + 0.9, s1 - 0.9, h(y) - 0.14, d - 0.15, trim); };
  const bell = (s: number, half: number, y0: number, y1: number): Hole => ({ at: arch(s, half, h(y0), h(y1), 7), deep: 0.9, back: DARK, sill: true });
  for (const left of [0, C1]) {
    const s0 = left, c = F.at(s0 + T / 2, 0, -T / 2), outer = left ? 1 : 3;
    // Sides seen from outside: front, north, back, south.
    const four = [F.hinge(s0, 0, 0, 0), F.hinge(s0 + T, 0, 0, -TURN), F.hinge(s0 + T, 0, -T, 2 * TURN), F.hinge(s0, 0, -T, TURN)];
    four.forEach((f, k) => {
      const m = T / 2, holes: Hole[] = [-1.5, 0, 1.5].map(x => bell(m + x, 0.55, 430.4, 433.3)), seen = k === 0 || k === outer;
      if (seen) holes.push(bell(m - 0.76, 0.5, 423.5, 426.4), bell(m + 0.76, 0.5, 423.5, 426.4), { at: arch(m, 0.42, h(416.4), h(419.2), 6), deep: 0.5, glass: { kind: -1 }, sill: true });
      if (!k) holes.push({ at: round(m, h(411.2), 0.75, 14), deep: 0.45, glass: { kind: -1 } }, { at: arch(m, 1.05, 0.15, h(408), 8), deep: 0.7, back: wood });
      // Stepped blind arches in the gable, and the slit or the clock in its middle.
      for (const [x, y] of [[-2.15, 437.6], [-1.15, 438.9], [1.15, 438.9], [2.15, 437.6]]) holes.push({ at: arch(m + x, 0.34, h(436.5), h(y), 4), deep: 0.2, back: niche });
      const clock = !left && !k; if (!clock) holes.push({ at: arch(m, 0.3, h(437.4), h(440.2), 4), deep: 0.4, back: DARK });
      const field = 0.95, low = seen ? base : h(419);
      b.wall(f, [[0, low], [T, low], [T, H], [m, h(442.6)], [0, H]], holes, -0.15, stone, H);
      for (const s of [0, T - field]) main.box(f, s, s + field, low, H - 0.15, -0.15, 0, stone, 'tb');
      cornice(f, 0, T, 435.75, 0); cornice(f, 0, T, 429.1, 0);
      if (seen) { cornice(f, 0, T, 422.2, 0); cornice(f, 0, T, 414.15, 0, !k); main.box(f, 0, T, 0, 1.1, -0.15, 0.15, trim, 'b'); }
      for (const e of [-1, 1]) main.beam(f.at(m + e * (m + 0.2), H + 0.05, 0.05), f.at(m, h(442.75), 0.05), 0.5, 0.34, [0, 1, 0], trim);
      if (clock) { // A dark ring with bright hours around a dark blue face, far enough in front of the wall not to flicker.
        const c = h(438.6); ring(main, f, m, c, 0.72, 1.12, 0.32, -0.15, paint(0x33261f, Skin.Paint), 20); b.plate(f, round(m, c, 0.74, 20), 0.25, paint(0x3b4654, Skin.Paint)); ring(fine, f, m, c, 0.66, 0.75, 0.36, 0.25, gold, 20);
        for (let i = 0; i < 12; i++) { const g = Math.PI / 6 * i, u = [Math.cos(g), Math.sin(g)], at = (r: number, w: number): V3 => [m + u[0] * r - u[1] * w, c + u[1] * r + u[0] * w, 0.36]; fine.quad(f, at(0.83, -0.05), at(1.04, -0.05), at(1.04, 0.05), at(0.83, 0.05), gold); }
        for (const [x, y] of [[0.05, 0.6], [0.42, 0.05]]) fine.box(f, m - 0.05, m + x, c - 0.05, c + y, 0.25, 0.32, gold);
      }
    });
    // Octagonal spire that grows out of the four gables: k is its slope, r the distance of its edges at a height.
    // Its lower edge ends inside the mouldings of the gables: beside them it would lie so close that both flicker from afar.
    const tip = 466.4, k = 0.1325, e = T / 2 - 0.05, at = (x: number, y: number, dd: number): V3 => { const [px, , pz] = F.at(s0 + T / 2 + x, 0, -T / 2 + dd); return [px, y, pz]; }, r = (y: number) => k * (tip - y), q = Math.SQRT1_2;
    for (let i = 0; i < 4; i++) {
      const u = [Math.cos(i * TURN), Math.sin(i * TURN)], w = [-u[1], u[0]], p = (x: number, y: number, hh: number) => at(u[0] * x + w[0] * y, hh, u[1] * x + w[1] * y), ax = r(442.5), di = r(438.4) * q;
      const ridge = p(e, 0, 442.75), inner = p(ax, 0, 442.45);
      for (const g of [-1, 1]) { const poly = [ridge, inner, p(di, di * g, 438.4), p(e, e * g, 436.05)]; b.face(poly, slate); b.face([inner, p(di, di * g, 438.4), at(0, tip, 0)], slate); }
    }
    const [cx, , cz] = c;
    b.lathe(cx, cz, [[0.62, tip - 3], [0.24, tip], [0.12, tip + 0.9], [0.09, tip + 1.9]], 6, lead); b.lathe(cx, cz, [[0, tip + 1.8], [0.38, tip + 2.15], [0, tip + 2.5]], 8, gold);
    fine.box(F.hinge(s0 + T / 2, h(tip), -T / 2, 0), -0.05, 0.05, 2.4, 4.3, -0.05, 0.05, gold); fine.box(F.hinge(s0 + T / 2, h(tip), -T / 2, 0), -0.5, 0.5, 3.4, 3.52, -0.05, 0.05, gold);
  }

  // The front between the towers: gable with stepped arches, rose, portal.
  const D = -0.25, RIM = h(423.4), rose = h(418.05), R = 2.6, P = 3.2, spring = h(408.7), petals = 12;
  const holes: Hole[] = [{ at: round(M, rose, R, 36), deep: 0.45 }, { at: arch(M, P, 0.02, spring + P, 18), deep: 0.4 }];
  for (const [x, y] of [[-3.6, 423.6], [-2.7, 424.5], [-1.8, 425.4], [1.8, 425.4], [2.7, 424.5], [3.6, 423.6]]) holes.push({ at: arch(M + x, 0.3, h(422.7), h(y), 4), deep: 0.22, back: niche });
  holes.push({ at: arch(M, 0.62, h(422.9), h(426.5), 6), deep: 0.45, back: niche });
  for (const e of [-1, 1]) for (const x of [3.72, 4.3]) holes.push({ at: arch(M + e * x, 0.21, 1.3, 4.1, 4), deep: 0.5, back: niche });
  b.wall(F, [[C0, base], [C1, base], [C1, RIM], [M, h(428.4)], [C0, RIM]], holes, D, stone, RIM);
  // Rose: a disc of stone with petals cut out, the glass behind it.
  const leaf = (i: number): P2[] => { const w = Math.PI / petals, at = (r: number, t: number): P2 => { const g = (i + 0.5) * 2 * w + t; return [M + r * Math.cos(g), rose + r * Math.sin(g)]; }; return [at(1.0, -w * 0.42), at(1.95, -w * 0.72), at(2.2, -w * 0.55), at(2.35, 0), at(2.2, w * 0.55), at(1.95, w * 0.72), at(1.0, w * 0.42)]; };
  b.wall(F, round(M, rose, R, 36), [...Array.from({ length: petals }, (_, i) => ({ at: leaf(i), deep: 0.35, back: DARK })), { at: round(M, rose, 0.5, 12), deep: 0.35, back: DARK }], D - 0.45, trim);
  ring(main, F, M, rose, R, R + 0.32, D + 0.14, D, trim, 36);
  // Portal: arches one behind the other, a relief above the lintel, two doors.
  let r = P, d = D - 0.4;
  for (let i = 0; i < 3; i++) { const inner = r - 0.42; b.wall(F, arch(M, r, 0.02, spring + r, 18), [{ at: arch(M, inner, 0.02, spring + inner, 18), deep: 0.4 }], d, i % 2 ? trim : stone); r = inner; d -= 0.4; }
  b.wall(F, arch(M, r, 0.02, spring + r, 18), [-1, 1].map(e => ({ at: rect(M + e * r * 0.5 - r * 0.42, M + e * r * 0.5 + r * 0.42, 0.02, spring - 0.35), deep: 0.35, back: wood })), d, { ...trim, ao: 0.6 });
  ring(main, F, M, spring, P, P + 0.35, D + 0.2, D, trim, 18, Math.PI);
  for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { const p = F.at(M + e * (P - 0.16 - i * 0.42), 0, D - 0.2 - i * 0.4); b.lathe(p[0], p[2], [[0.16, G + 0.3], [0.15, G + spring - 0.3], [0.24, G + spring]], 8, trim, 0, true, fine); }
  main.box(F, C0, C1, h(414.0), h(414.35), D, D + 0.3, trim); b.frieze(F, C0 + 0.1, C1 - 0.1, h(414.0), D, trim); main.box(F, C0, C1, h(422.0), h(422.3), D, D + 0.25, trim); b.frieze(F, C0 + 0.1, C1 - 0.1, h(422.0), D, trim);
  for (const e of [-1, 1]) main.beam(F.at(M + e * 4.62, RIM + 0.12, D - 0.09), F.at(M, h(428.55), D - 0.09), 0.6, 0.36, [0, 1, 0], trim);
  const f0 = F.at(M, h(428.6), D); b.lathe(f0[0], f0[2], [[0.12, 428.5], [0.3, 429.1], [0.1, 429.4], [0.32, 429.8], [0, 430.2]], 6, trim);
  main.box(F, C0 - 0.3, C1 + 0.3, base, 0.16, D, 2.2, trim); main.box(F, C0 - 0.3, C1 + 0.3, base, 0.02, D, 2.7, trim);

  // Aisles and upper walls of the nave; windows by guess, no photo shows them clearly.
  const long: [P2, P2, number, number][] = [[[-477.1, -38.4], [-442.0, -51.3], 413.7, 0], [[-450.3, -73.6], [-492.4, -58.0], 413.7, 0], [[-486.2, -41.3], [-441.0, -58.8], 421.4, 1], [[-447.5, -68.7], [-490.45, -52.8], 421.4, 1]];
  for (const [p, q, y, upper] of long) {
    const g = b.foot(p, q), f = side(p, q, g), l = span(p, q), n = Math.round(l / 5.4), u = l / n, v0 = upper ? 415.5 - g : -1.5;
    b.wall(f, rect(0, l, v0, y - g), Array.from({ length: n }, (_, i) => i).flatMap((i): Hole[] => upper ? [-0.62, 0.62].map(x => ({ at: arch((i + 0.5) * u + x, 0.42, 417.7 - g, 419.9 - g, 5), deep: 0.4, glass: { kind: -1 } })) : [{ at: arch((i + 0.5) * u, 0.7, 406.6 - g, 410.8 - g, 7), deep: 0.5, glass: { kind: -1, bars: 2, rows: 4 }, sill: true }]), 0, stone, y - g);
    if (!upper) for (let i = 0; i <= n; i++) main.box(f, Math.max(0, i * u - 0.35), Math.min(l, i * u + 0.35), v0, y - g - 0.5, 0, 0.18, stone, 'b');
    main.box(f, 0, l, y - g - 0.6, y - g - 0.2, 0, 0.25, trim); b.frieze(f, 0.4, l - 0.4, y - g - 0.6, 0, trim, 0.6);
    // The roofs of the model end at the wall: eaves that cover the moulding, or its bright top would show as a broken line from afar.
    const k = upper ? 0.8 : 0.55, tile = upper ? brown : red, e = y - g + 0.12, low = e - 0.5 * k;
    main.quad(f, [0, low, 0.5], [l, low, 0.5], [l, e + 0.4 * k, -0.4], [0, e + 0.4 * k, -0.4], tile); main.quad(f, [0, low - 0.16, 0.5], [l, low - 0.16, 0.5], [l, low, 0.5], [0, low, 0.5], tile); main.quad(f, [0, low - 0.16, 0], [l, low - 0.16, 0], [l, low - 0.16, 0.5], [0, low - 0.16, 0.5], { ...tile, ao: 0.5 });
  }
  const out = (t: Tri) => t.some(p => (p[0] - a[0]) * F.n[0] + (p[2] - a[1]) * F.n[1] < -9.2), lines = long.map(([p, q]): [P2, P2] => [p, q]);
  b.keep(model.walls, stone, t => out(t) && top(t) < 428.4 && !within(t, lines));
  b.keep(model.walls, slate, t => out(t) && top(t) >= 428.4 && t.every(p => p[1] > 426)); // foot of the ridge turret
  // The roof of the model is as wide as the whole nave and ends in line with the front: pulled back, or its edge would cut across the towers.
  const back = (p: V3): V3 => { const d = (p[0] - a[0]) * F.n[0] + (p[2] - a[1]) * F.n[1], by = Math.max(0, d + 0.6); return [p[0] - by * F.n[0], p[1], p[2] - by * F.n[1]]; };
  b.keep(model.roofs, brown, t => top(t) > 417 && top(t) < 428.4, back);
  b.keep(model.roofs, slate, t => top(t) >= 428.4 && t.every(p => p[0] < -470));
  b.keep(model.roofs, red, t => top(t) <= 417);
  b.lathe(-478.7, -50.6, [[0.13, 441.8], [0.05, 444.6]], 5, lead); b.lathe(-478.7, -50.6, [[0, 443], [0.22, 443.2], [0, 443.4]], 6, gold, 0, false, fine);
}


/** Moulding around a round opening, or over a round head with `full` = pi. */
function ring(m: Mesher, f: Frame, s: number, v: number, r0: number, r1: number, d1: number, d0: number, p: Paint, n: number, full = 2 * Math.PI) {
  for (let i = 0; i < n; i++) {
    const c = [i, i + 1].map(k => [Math.cos(k / n * full), Math.sin(k / n * full)]), at = (k: number, r: number, d: number): V3 => [s + r * c[k][0], v + r * c[k][1], d];
    m.quad(f, at(0, r0, d1), at(0, r1, d1), at(1, r1, d1), at(1, r0, d1), p); m.quad(f, at(0, r1, d1), at(0, r1, d0), at(1, r1, d0), at(1, r1, d1), p); m.quad(f, at(0, r0, d0), at(0, r0, d1), at(1, r0, d1), at(1, r0, d0), p);
  }
}

/** The chapel beside St. Martin: walls with tall windows below the model's red roof. */
function chapel(b: Builder, model: Model) {
  const plaster = paint(0xd3cdc2), red = paint(0x885647, Skin.Roof), trim = paint(0x9c8574, Skin.Stone);
  const lines: [P2, P2, number][] = [[[-475.8, -77.7], [-496.8, -70], 4], [[-467.8, -78.6], [-475.1, -75.9], 1], [[-464.5, -77.1], [-467.8, -78.6], 1], [[-463.2, -73.6], [-464.5, -77.1], 1], [[-464.6, -70.5], [-463.2, -73.6], 1]];
  for (const [p, q, n] of lines) {
    const g = b.foot(p, q), f = side(p, q, g), l = span(p, q), u = l / n, H = 414.1 - g;
    b.wall(f, rect(0, l, -1.5, H), Array.from({ length: n }, (_, i) => ({ at: arch((i + 0.5) * u, 0.55, 405.4 - g, 410.6 - g, 7), deep: 0.35, glass: { kind: -1, bars: 2, rows: 5 }, sill: true })), 0, plaster, H);
    b.main.box(f, 0, l, H - 0.35, H, 0, 0.2, trim); b.main.box(f, 0, l, 0, 0.7, 0, 0.08, trim, 'b');
  }
  b.keep(model.walls, plaster, t => !within(t, lines.map(([p, q]): [P2, P2] => [p, q])));
  b.keep(model.roofs, red, () => true);
}

/** Stadtkirche: one long roof, a transept with a pediment on both sides, on each a white tower with a dark dome; the front looks south. */
function stadtkirche(b: Builder, model: Model) {
  const white = paint(0xf1efe8), trim = paint(0xe2ddd1, Skin.Stone), shade = paint(0xc9c6bf, Skin.Plaster, 0.75), roof = paint(0x5b453b, Skin.Roof), wood = paint(0x54402f, Skin.Paint), dome = paint(0x4e5752, Skin.Metal), gold = paint(0xb08a3c, Skin.Metal);
  const { main, fine } = b, tall = (s: number, half: number, g: number, y0: number, y1: number): Hole => ({ at: arch(s, half, y0 - g, y1 - g, 8), deep: 0.45, glass: { kind: -1, bars: 3, rows: 7 }, sill: true });
  // Long sides, seen from the west and from the east; they lean 2 degrees from the north.
  const sides: { nave: [P2, P2]; arm: [P2, P2] }[] = [{ nave: [[-181.95, -2.8], [-180.65, 26.9]], arm: [[-183.0, -11.6], [-182.65, -2.8]] }, { nave: [[-158.35, 26.0], [-159.65, -3.8]], arm: [[-158.8, -3.8], [-159.15, -12.5]] }];
  for (const [k, { nave: [p, q], arm: [c, e] }] of sides.entries()) {
    const g = b.foot(p, q), f = side(p, q, g), l = span(p, q), H = 413.75 - g, u = 5.75, s0 = k ? l - 3.1 - 4 * u : 3.1;
    b.wall(f, rect(0, l, -1.5, H), Array.from({ length: 5 }, (_, i) => tall(s0 + i * u, 0.85, g, 405, 412)), 0, white, H);
    for (let i = 0; i <= 5; i++) { const s = s0 + (i - 0.5) * u; if (s > 0.4 && s < l - 0.4) main.box(f, s - 0.4, s + 0.4, -1.5, H, 0, 0.14, white, 'tb'); }
    main.box(f, 0, l, H - 0.75, H - 0.3, 0, 0.45, trim); main.box(f, 0, l, 0, 0.8, 0, 0.2, trim, 'b');
    // The arm of the transept with round window and pediment, its roof dies into the large one.
    const ga = b.foot(c, e), A = side(c, e, ga), w = span(c, e), E = 418.9 - ga, tip = 421.7 - ga, m = w / 2, back = -8.8;
    b.wall(A, [[0, -1.5], [w, -1.5], [w, E], [m, tip], [0, E]], [tall(m, 0.95, ga, 404.8, 411), { at: round(m, 416.6 - ga, 0.95, 20), deep: 0.4, glass: { kind: -1 } }], 0, white, E);
    ring(main, A, m, 416.6 - ga, 0.95, 1.25, 0.12, 0, trim, 20);
    for (const s of [0, w]) main.quad(A, [s, 11, 0], [s, 11, back], [s, E, back], [s, E, 0], white);
    for (const s of [0, w - 0.9]) main.box(A, s, s + 0.9, -1.5, E - 0.5, 0, 0.16, white, 'tb');
    main.box(A, 0, w, 413.9 - ga, 414.35 - ga, 0, 0.4, trim); main.box(A, -0.35, w + 0.35, E - 0.45, E, -0.1, 0.5, trim);
    for (const x of [-1, 1]) { main.beam(A.at(m + x * (m + 0.4), E + 0.1, 0.15), A.at(m, tip + 0.2, 0.15), 0.8, 0.36, [0, 1, 0], trim); main.quad(A, [m, tip + 0.25, 0.2], [m + x * (m + 0.4), E, 0.2], [m + x * (m + 0.4), E, back], [m, tip + 0.25, back], roof); }
    // Tower on the crossing with the aisle.
    const [tx, , tz] = k ? [-162.05, 0, -8.1] : [-179.65, 0, -7.35], half = 2.95, up = 2.68, at = (r: number, i: number) => { const base = A.hinge(m, 0, 0, i * TURN), o = new Frame([tx, ga, tz], base.r, base.n); return new Frame(o.at(-r, 0, r), base.r, base.n); };
    for (let i = 0; i < 4; i++) {
      const lo = at(half, i), hi = at(up, i), y = (v: number) => v - ga;
      main.box(lo, 0, 2 * half, y(417), y(424.9), -0.1, 0, white, 'lrtb'); main.box(lo, -0.3, 2 * half + 0.3, y(424.9), y(425.25), -0.4, 0.3, trim);
      b.wall(hi, rect(0, 2 * up, y(425.2), y(429.4)), [{ at: arch(up, 0.72, y(425.9), y(428.7), 8), deep: 0.28, back: shade }], -0.12, white);
      for (const s of [0, 2 * up - 0.75]) main.box(hi, s, s + 0.75, y(425.2), y(429.2), -0.12, 0, white, 'tb');
      main.box(hi, -0.35, 2 * up + 0.35, y(429.3), y(429.75), -0.4, 0.35, trim);
      main.quad(hi, [-0.35, y(429.75), 0.35], [2 * up + 0.35, y(429.75), 0.35], [up, y(430), -up], [up, y(430), -up], dome);
      for (let j = 0; j < 7; j++) fine.box(hi, up - 0.66, up + 0.66, y(426.1 + j * 0.33), y(426.2 + j * 0.33), -0.4, -0.2, shade, 'lr');
    }
    b.lathe(tx, tz, [[2.85, 429.75], [2.75, 430.4], [2.45, 431.2], [1.85, 431.95], [1.0, 432.5], [0.35, 432.75], [0.3, 433.4], [0, 433.7]], 8, dome, 0.5); b.lathe(tx, tz, [[0, 433.6], [0.2, 433.85], [0, 434.1]], 6, gold); fine.pipe([[tx, 434, tz], [tx, 435.2, tz]], 0.04, gold, 4);
  }
  // The large roof, with eaves that stand out.
  const ridge: [V3, V3] = [[-171.0, 424.95, -12.1], [-169.4, 424.95, 26.5]];
  for (const [n, s] of [[[-183.0, 413.6, -11.7], [-181.35, 413.6, 26.9]], [[-159.0, 413.6, -12.7], [-157.4, 413.6, 26.1]]] as V3[][]) { b.face([ridge[0], ridge[1], s, n], roof); }
  // Choir: a half ring of eight walls.
  const choir: P2[] = [[-162, -12.5], [-162.9, -15.9], [-164.9, -18.7], [-167.9, -20.6], [-171.4, -21.1], [-174.8, -20.3], [-177.6, -18.2], [-179.4, -15.2], [-180, -11.8]].map(([x, z]) => [-171.1 + (x + 171.1) * 0.92, -12.2 + (z + 12.2) * 0.92] as P2);
  for (let i = 0; i < 8; i++) { const p = choir[i], q = choir[i + 1], g = b.foot(p, q), f = side(p, q, g), l = span(p, q), H = 414.4 - g; b.wall(f, rect(0, l, -1.5, H), i % 2 ? [] : [tall(l / 2, 0.6, g, 405.4, 410.6)], 0, white, H); main.box(f, 0, l, H - 1, H - 0.6, 0, 0.35, trim); }
  // South front in two tiers with a pediment.
  const a: P2 = [-180.75, 28.35], z: P2 = [-158.15, 27.45], G = b.foot(a, z), S = side(a, z, G), w = span(a, z), m = w / 2, y = (v: number) => v - G, half = 6.1, T1 = y(417.3), T2 = y(422.4), tip = y(425.4), deep = -2.1;
  b.wall(S, rect(0, w, -1.5, T1), [{ at: arch(m, 1.35, 0.1, 5.6, 8), deep: 0.7, back: wood }, ...[-1, 1].map((e): Hole => ({ at: rect(m + e * 7.6 - 0.75, m + e * 7.6 + 0.75, 0.1, 3.4), deep: 0.5, back: wood })), ...[-1, 1].map((e): Hole => tall(m + e * 7.6, 0.7, G, 407.6, 411.4))], 0, white, T1);
  for (const s of [0, 4.9, w - 5.9, w - 1]) main.box(S, s, s + 1, 0, T1 - 1, 0, 0.3, white, 'tb'); for (const s of [m - 3.6, m + 2.7]) main.box(S, s, s + 0.9, 0, T1 - 1, 0, 0.45, white, 'tb');
  main.box(S, 0, w, 0, 0.9, 0, 0.4, trim, 'b'); main.box(S, -0.3, w + 0.3, T1 - 1, T1 - 0.75, 0, 0.45, trim); main.box(S, -0.5, w + 0.5, T1 - 0.35, T1 + 0.1, -0.4, 0.75, trim);
  for (const s of [0, w]) main.quad(S, [s, -1.5, 0], [s, -1.5, deep], [s, T1, deep], [s, T1, 0], white);
  main.quad(S, [0, y(412), deep], [w, y(412), deep], [w, T1, deep], [0, T1, deep], white);
  b.wall(S, [[m - half, T1], [m + half, T1], [m + half, T2], [m, tip], [m - half, T2]], [{ at: rect(m - 0.8, m + 0.8, y(418.3), y(421.7)), deep: 0.45, glass: { kind: -1, bars: 3, rows: 5 }, sill: true }], 0.3, white, T2);
  b.plate(S, [[m - half, T1], [m + half, T1], [m + half, T2], [m, tip], [m - half, T2]], deep, white);
  for (const s of [m - half, m + half]) main.quad(S, [s, T1, 0.3], [s, T1, deep], [s, T2, deep], [s, T2, 0.3], white);
  for (const s of [m - half, m - 3.4, m + 2.4, m + half - 1]) main.box(S, s, s + 1, T1 + 0.1, T2 - 0.4, 0.3, 0.55, white, 'tb');
  main.box(S, m - half - 0.4, m + half + 0.4, T2 - 0.4, T2, deep, 0.95, trim);
  for (const e of [-1, 1]) {
    main.beam(S.at(m + e * (half + 0.45), T2 + 0.15, 0.55), S.at(m, tip + 0.2, 0.55), 0.9, 0.4, [0, 1, 0], trim); main.quad(S, [m, tip + 0.3, 0.6], [m + e * (half + 0.45), T2 + 0.05, 0.6], [m + e * (half + 0.45), T2 + 0.05, deep - 0.3], [m, tip + 0.3, deep - 0.3], roof);
    // Shoulders that lead from the lower to the upper tier.
    const o = m + e * half, out = m + e * (w / 2 - 0.2), at: P2[] = [[out, T1], [out, T1 + 0.4], [o + e * 3.2, T1 + 0.9], [o + e * 1.2, T1 + 1.9], [o, T1 + 3], [o, T1]];
    b.prism(S, e > 0 ? at.slice().reverse() : at, deep + 0.4, 0.1, white, trim);
  }
  const x = S.at(m, 0, 0.4); b.lathe(x[0], x[2], [[0.35, 425.5], [0.2, 426], [0.35, 426.4], [0, 426.8]], 8, trim); fine.box(S.hinge(m, 0, 0.4, 0), -0.05, 0.05, y(426.7), y(428.3), -0.05, 0.05, gold); fine.box(S.hinge(m, 0, 0.4, 0), -0.4, 0.4, y(427.6), y(427.7), -0.05, 0.05, gold);
  // From the model: the roofs around the choir. Everything else is replaced.
  b.keep(model.roofs, roof, t => t.every(p => p[2] < -11.6) && top(t) < 425.2 && !(Math.min(...t.map(p => p[1])) > 418.5 && Math.abs(flat(t)[0]) < 0.06));
}

/** Silo beside the freight tracks: three by four round shafts, a flat roof and a small house on it. */
function silo(b: Builder) {
  const concrete = paint(0xdcd8cf), cap = paint(0xa9a69e, Skin.Stone), rim = paint(0x8d8b85, Skin.Stone), { main, fine } = b;
  // u to the south-west along the long side, w across to the south-east.
  const at = (u: number, w: number): P2 => [-0.66 * u + 0.75 * w, 0.75 * u + 0.66 * w].map(v => v / (0.66 * 0.66 + 0.75 * 0.75)) as P2, U0 = 453.4, W0 = -33.7, PU = 4.2, PW = 4.05, R = 2.22, y0 = 395.5, y1 = 438.6;
  const mid = (i: number, j: number): P2 => [U0 + R - 0.05 + i * PU, W0 + R - 0.05 + j * PW], line: { p: P2; n: P2; ao: number }[] = [], cells: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [2, 2], [1, 2], [0, 2], [0, 1]];
  for (const [i, j] of cells) {
    const [cu, cw] = mid(i, j), part: { p: P2; n: P2; a: number }[] = [];
    const middle = Math.atan2(j === 0 ? -1 : j === 2 ? 1 : 0, i === 0 ? -1 : i === 3 ? 1 : 0);
    for (let k = -14; k <= 14; k++) {
      const a = middle + k * Math.PI / 18, n: P2 = [Math.cos(a), Math.sin(a)], p: P2 = [cu + R * n[0], cw + R * n[1]];
      const inside = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => i + x >= 0 && i + x < 4 && j + y >= 0 && j + y < 3 && (x ? Math.abs(p[0] - cu) > PU / 2 && Math.sign(p[0] - cu) === x : Math.abs(p[1] - cw) > PW / 2 && Math.sign(p[1] - cw) === y));
      const corner = i % 3 === 0 && j % 2 === 0; if (!inside && Math.abs(k) <= (corner ? 14 : 9)) part.push({ p, n, a });
    }
    line.push(...part.map((o, k) => ({ p: o.p, n: o.n, ao: 1 - 0.55 * Math.exp(-Math.min(k, part.length - 1 - k) * 0.55) })));
  }
  const wall = (o: { p: P2; n: P2 }, y: number, out = 0): V3 => { const q = at(o.p[0] + o.n[0] * out, o.p[1] + o.n[1] * out); return [q[0], y, q[1]]; }, normal = (o: { n: P2 }): V3 => { const q = at(o.n[0], o.n[1]), l = Math.hypot(...q); return [q[0] / l, 0, q[1] / l]; };
  line.forEach((o, i) => {
    const e = line[(i + 1) % line.length], same = o.n[0] * e.n[0] + o.n[1] * e.n[1] > 0.7, q: V3[] = [wall(e, y0), wall(o, y0), wall(o, y1), wall(e, y1)];
    if (same) main.face(q, [normal(e), normal(o), normal(o), normal(e)], concrete, [e.ao, o.ao, o.ao, e.ao]); else main.face(q, flat(q), { ...concrete, ao: 0.45 });
    main.face([wall(e, y1, 0.22), wall(o, y1, 0.22), wall(o, 439.4, 0.22), wall(e, 439.4, 0.22)], same ? [normal(e), normal(o), normal(o), normal(e)] : flat(q), rim);
    main.face([wall(o, y1, 0.22), wall(e, y1, 0.22), wall(e, y1), wall(o, y1)], [0, -1, 0], { ...rim, ao: 0.5 });
  });
  const [cu, cw] = [U0 + 2 * PU, W0 + 1.5 * PW], hub = at(cu, cw);
  line.forEach((o, i) => { const e = line[(i + 1) % line.length]; main.face([wall(o, 439.4, 0.22), wall(e, 439.4, 0.22), [hub[0], 439.45, hub[1]]], [0, 1, 0], cap); });
  // Head house, lift housing and railing.
  const box = (u0: number, u1: number, w0: number, w1: number, lo: number, hi: number, p: Paint) => { const f = side(at(u0, w1), at(u0, w0), 0), g = f.n[0] * (at(u1, w0)[0] - at(u0, w0)[0]) + f.n[1] * (at(u1, w0)[1] - at(u0, w0)[1]) < 0 ? f : side(at(u0, w0), at(u0, w1), 0), l = w1 - w0, d = u1 - u0; main.box(g, 0, l, lo, hi, -d, 0, p, 'b'); main.quad(g, [0, lo, -d], [l, lo, -d], [l, hi, -d], [0, hi, -d], p); };
  box(U0 + 11.3, U0 + 15.6, W0 + 2.2, W0 + 7.2, 439.4, 441.9, paint(0xb9b8b3)); box(U0 + 11, U0 + 15.9, W0 + 1.9, W0 + 7.5, 441.9, 442.15, rim); box(U0 + 5.2, U0 + 8.2, W0 + 4.5, W0 + 6.8, 439.4, 440.6, rim);
  line.forEach((o, i) => { const e = line[(i + 1) % line.length], up = (v: V3, y: number): V3 => [v[0], y, v[2]], p = wall(o, 0, 0), q = wall(e, 0, 0); fine.beam(up(p, 440.4), up(q, 440.4), 0.05, 0.05, [0, 1, 0], rim); if (!(i % 3)) fine.beam(up(p, 439.4), up(p, 440.4), 0.05, 0.05, [1, 0, 0], rim); });
  // One small opening high up in most shafts.
  for (const [i, j, u, w] of [[0, 0, -1, 0], [0, 1, -1, 0], [0, 2, -1, 0], [1, 0, 0, -1], [2, 0, 0, -1], [1, 2, 0, 1], [3, 2, 0, 1]]) {
    const [mu, mw] = mid(i, j), p = at(mu + u * (R + 0.03), mw + w * (R + 0.03)), n = at(u, w), l = Math.hypot(...n), f = new Frame([p[0], 0, p[1]], [n[1] / l, -n[0] / l], [n[0] / l, n[1] / l]);
    main.box(f, -0.35, 0.35, 435.6, 436.9, -0.1, 0.06, DARK);
  }
}

/** The high-rise beyond the tracks: wings with two columns of deep window slots around a taller lift tower. */
function highrise(b: Builder) {
  const light = paint(0xd9d1c4), band = paint(0xc9c0b2, Skin.Plaster, 0.9), roof = paint(0x8f8d88, Skin.Stone), { main } = b, y1 = 451.3, storeys = 13;
  const o: P2[] = [[-282.5, 528.3], [-272.6, 523.1], [-270.2, 527.7], [-264.2, 530.8], [-259.4, 528.3], [-254.1, 538.5], [-258.9, 541], [-259.8, 539.4], [-263.2, 541.2], [-270.1, 544.6], [-274.8, 535.5], [-276.4, 536.2], [-278.4, 532.6], [-279.9, 533.3]];
  const G = Math.min(...o.map(p => b.ground(p[0], p[1]))), first = 415.9 - G, step = (450.6 - 415.9) / storeys;
  const slots = (f: Frame, l: number, at: number[], wide: number, tall: number, H: number, d = 0.65) => b.wall(f, rect(0, l, -1.5, H), at.flatMap(s => Array.from({ length: storeys }, (_, i): Hole => ({ at: rect(s - wide / 2, s + wide / 2, first + i * step + (2.05 - tall), first + i * step + 2.05), deep: d, glass: { bars: 2 } }))), 0, light, H);
  o.forEach((p, i) => {
    // Seen from outside the outline runs from right to left.
    const q = o[(i + 1) % o.length], f = side(q, p, G), l = span(p, q), H = y1 - G;
    slots(f, l, l > 10 ? [l * 0.42, l * 0.78] : l > 7 ? [l * 0.3, l * 0.7] : l > 5 && i !== 2 && i !== 13 ? [l / 2] : [], 1.75, 1.7, H);
    main.box(f, 0, l, H - 0.35, H + 0.25, -0.3, 0.1, band); if (l > 5) main.box(f, 0, l, 415.2 - G, 415.5 - G, 0, 0.06, band);
  });
  const hole = (p: P2[], y: number, m: Paint) => { for (const t of THREE.ShapeUtils.triangulateShape(p.map(q => new THREE.Vector2(q[0], q[1])), [])) main.face(t.map((i): V3 => [p[i][0], y, p[i][1]]), [0, 1, 0], m); }; hole(o, y1, roof);
  const t: P2[] = [[-270.4, 525.1], [-265.7, 522.7], [-262.5, 528.7], [-267.3, 531.3]];
  t.forEach((p, i) => { const q = t[(i + 1) % 4], f = side(q, p, G), l = span(p, q), H = 454.7 - G; if (i === 1) slots(f, l, [1.1], 0.9, 1.2, H, 0.45); else b.wall(f, rect(0, l, -1.5, H), [], 0, light, H); main.box(f, 0, l, H - 0.3, H + 0.2, -0.3, 0.1, band); });
  hole(t, 454.7, roof);
}

/** Simpler forms for device `safe`. */
const LIGHT: Record<string, (b: Builder, model: Model) => void> = { 'hospital-ward': wardLight };
const BUILD: Record<string, (b: Builder, model: Model) => void> = { stadthaus, stmartin, chapel, stadtkirche, silo, highrise, frohheim,
  'hospital-entrance': entrance, 'hospital-ward': ward, 'hospital-link': link, 'hospital-pavilion': pavilion, 'hospital-black': blackPavilion, 'hospital-tower': tower, 'hospital-parking': carPark, 'hospital-old-middle': oldMiddle, 'hospital-old-west': oldWest, 'hospital-old-east': oldEast };
