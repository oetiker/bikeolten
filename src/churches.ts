/**
 * Churches outside the centre, each shaped by hand after a photo, with the outline and the heights of swissBUILDINGS3D. Unlike the buildings of
 * src/town-buildings.ts they come and go with their tile, so they cost neither start time nor memory elsewhere; further away src/far-houses.ts shows
 * nave and tower as two boxes. Device `safe` keeps the plain form of the survey.
 *
 * ANOTHER ONE: "special": "church-<name>" with wall and roof at the house in tools/facades.json (the prefix alone tells tools/far.py and src/buildings.ts),
 * and an entry in BUILD here: a list of steps, each a few milliseconds of work.
 */
import * as THREE from 'three';
import { followTime } from './clock';
import { Frame, Skin, flat, glassMaterial, solidMaterial, type Paint, type V3 } from './facade';
import { Builder, arch, paint, rect, side, span, top, within, type Hole, type Model, type P2, type Tri } from './town-buildings';
import type { Tile } from './tile';
import { show } from './tiles';
import type { World } from './world';
import { cityCorner } from './house-corner';
import { customs } from './house-customs';
import { arcadeHouses, courtHouse, southernHouse, terraceHouse } from './house-gables';
import { postOffice } from './house-post';
import { stadthalle } from './stadthalle';
import { freeHall, hallExtras } from './stadthalle-grounds';
import { house } from './zementi';
import { garages, yard } from './zementi-yard';
import { kleinholz, kleinholzExtras } from './kleinholz-house';
import { hpsz, hpszExtras } from './hpsz-house';
import { arkadis } from './arkadis';
import { lotExtras, newHouse } from './new-house';
import { freeStation, station, stationExtras } from './jetpack-station';
import { frieden, friedenHouse } from './church-frieden';
import { marien, marienTower } from './church-marien';
import { paulus, paulusBells, paulusBlock } from './church-paulus';

/** Metres from the camera within which bars, gutters and clocks are drawn. */
const NEAR = 420;

/** Height of the eaves for walls with many openings: too high for streaks, which would follow the triangles between the openings. */
export const CLEAN = 99;

interface Clock { f: Frame; s: number; v: number; d: number; hour: number; minute: number; gold: boolean }
export type Step = (b: Builder, model: Model, clocks: Clock[]) => void;

export class Churches {
  readonly group = new THREE.Group();
  private built = new Map<Tile, THREE.Object3D[]>();
  private solid?: THREE.Material; private glass?: THREE.Material;

  constructor(private world: World) { this.group.name = 'churches'; }

  /** Whether a marked building belongs here. */
  static draws(special: string | undefined): special is string { return special !== undefined && special in BUILD; }

  *attach(tile: Tile): Generator<void> {
    for (const [k, house] of tile.buildings.entries()) {
      const name = house[5]; if (!Churches.draws(name) || !BUILD[name].length) continue;
      const model = read(tile, k, this.world.data.base), b = new Builder(this.world), clocks: Clock[] = []; yield;
      for (const step of BUILD[name]) { step(b, model, clocks); yield; }
      const main = b.main.build(), fine = b.fine.build(), panes = b.panes.build(); for (const g of [main, fine]) g.deleteAttribute('cell'); yield;
      this.solid ??= solidMaterial(); this.glass ??= glassMaterial();
      const walls = new THREE.Mesh(main, this.solid), glass = new THREE.Mesh(panes, this.glass), small = new THREE.Mesh(fine, this.solid), near = new THREE.Group(), lod = new THREE.LOD();
      walls.castShadow = walls.receiveShadow = glass.receiveShadow = small.receiveShadow = true;
      main.computeBoundingSphere(); const { center, radius } = main.boundingSphere!;
      near.position.copy(center).negate(); near.add(small, ...clocks.flatMap(hands)); lod.position.copy(center); lod.addLevel(near, 0); lod.addLevel(new THREE.Object3D(), NEAR + radius);
      const more = name === 'house-stadthalle' ? hallExtras(b) : name === 'house-zementi' ? stationExtras() : name === 'house-kleinholz' ? kleinholzExtras() : name === 'house-hpsz' ? hpszExtras() : name === 'house-new' || name === 'house-arkadis' ? lotExtras() : [];
      this.built.set(tile, [...this.built.get(tile) ?? [], walls, glass, lod, ...more]); this.group.add(walls, glass, lod, ...more); show(walls); show(glass);
      yield;
    }
  }

  detach(tile: Tile) {
    freeHall(this.built.get(tile) ?? []); freeStation(this.built.get(tile) ?? []);
    for (const o of this.built.get(tile) ?? []) { this.group.remove(o); o.traverse(m => { if (m instanceof THREE.Mesh || m instanceof THREE.Points) m.geometry.dispose(); }); }
    this.built.delete(tile);
  }
}

/** The triangles of one house of a tile. */
function read(tile: Tile, k: number, base: number): Model {
  const take = (pos: Int16Array, id: Uint16Array) => { const out: Tri[] = [], p = (i: number): V3 => [tile.cx + pos[i * 3] * 0.05, base + pos[i * 3 + 1] * 0.05, tile.cz + pos[i * 3 + 2] * 0.05]; for (let i = 0; i < id.length; i += 3) if ((id[i] & 0x7fff) === k) out.push([p(i), p(i + 1), p(i + 2)]); return out; };
  return { walls: take(tile.wallPos, tile.wallId), roofs: take(tile.roofPos, tile.roofId) };
}

// --- clocks -------------------------------------------------------------------------------

const DARK = new THREE.MeshStandardMaterial({ color: 0x24221f, roughness: 0.5 }), GOLD = new THREE.MeshStandardMaterial({ color: 0xe0a92c, roughness: 0.35, metalness: 0.35 });

function hands(c: Clock): THREE.Mesh[] {
  const [x, y, z] = c.f.at(c.s, c.v, c.d), turn = Math.atan2(-c.f.r[1], c.f.r[0]);
  return ([[c.hour, 0.17], [c.minute, 0.11]] as const).map(([long, wide], i) => {
    // Lozenge with a short tail, as on most church clocks.
    const at = new THREE.Shape([[-wide * 0.35, -long * 0.22], [wide * 0.35, -long * 0.22], [wide * 0.4, long * 0.55], [wide, long * 0.72], [0, long], [-wide, long * 0.72], [-wide * 0.4, long * 0.55]].map(([a, b]) => new THREE.Vector2(a, b)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(at), c.gold ? GOLD : DARK); m.position.set(x + c.f.n[0] * i * 0.03, y, z + c.f.n[1] * i * 0.03);
    followTime(m, i as 0 | 1, turn);
    return m;
  });
}

const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
/** Roman hours as strokes standing on a circle, their feet towards the middle. */
export function numerals(b: Builder, f: Frame, s: number, v: number, r0: number, r1: number, d: number, p: Paint, w = 0.055) {
  ROMAN.forEach((text, i) => {
    const a = i / 12 * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a), h = r1 - r0, wide = h * 0.62, step = h * 0.3, widths = [...text].map(t => t === 'I' ? step : wide), all = widths.reduce((m, x) => m + x, 0); let x = -all / 2;
    const stroke = (x0: number, x1: number) => { const at = (u: number, r: number): P2 => [s + u * c + r * q, v - u * q + r * c]; b.plate(f, [at(x0 - w, r0), at(x0 + w, r0), at(x1 + w, r1), at(x1 - w, r1)], d, p, b.fine); };
    [...text].forEach((t, k) => { const m = x + widths[k] / 2, g = wide * 0.36; if (t === 'I') stroke(m, m); else { if (t === 'X') stroke(m - g, m + g); else stroke(m, m + g); stroke(t === 'X' ? m + g : m, m - g); } x += widths[k]; });
  });
}

/** Flat ring that stands a little out of the wall. */
export function band(b: Builder, f: Frame, s: number, v: number, r0: number, r1: number, d: number, p: Paint, n = 40) {
  const at = (r: number, k: number): V3 => [s + r * Math.cos(k / n * 2 * Math.PI), v + r * Math.sin(k / n * 2 * Math.PI), d];
  for (let k = 0; k < n; k++) b.fine.quad(f, at(r0, k), at(r1, k), at(r1, k + 1), at(r0, k + 1), p);
}

// --- roofs --------------------------------------------------------------------------------

export const lift = (p: P2, y: number): V3 => [p[0], y, p[1]];
/** A plane of a roof with its thickness: tiles on top, boards below and at the edges. */
export function slab(b: Builder, at: V3[], thick: number, tiles: Paint, board: Paint) {
  if (flat(at)[1] < 0) at = [...at].reverse();
  const low = at.map(([x, y, z]): V3 => [x, y - thick, z]), mid = at.reduce((m, p): V3 => [m[0] + p[0] / at.length, 0, m[2] + p[2] / at.length], [0, 0, 0] as V3);
  b.face(at, tiles); b.face([...low].reverse(), { ...board, ao: 0.7 });
  at.forEach((p, i) => { const j = (i + 1) % at.length, q = at[j], e: V3[] = [p, low[i], low[j], q], n = flat(e); b.face((p[0] - mid[0]) * n[0] + (p[2] - mid[2]) * n[2] < 0 ? e.reverse() : e, board); });
}

// --- Trimbach, reformed church --------------------------------------------------------------

/**
 * Measured in an aerial photo from the south-east (dev/photo/straight.py, about 0.1 m): south and east side. Guessed: north and west side, the
 * choir's north wall, windows of the hall behind. Heights are metres above sea, `h` counts them from the forecourt.
 */
const reformed: Step[] = (() => {
  const G = 409.6, h = (y: number) => y - G, DEEP = h(403.5);
  const white = paint(0xefeae0), reveal = paint(0xe2dccf), tiles = paint(0x6c4738, Skin.Roof), board = paint(0x6b5343, Skin.Paint), metal = paint(0x2b2926, Skin.Metal), post = paint(0xd9d2c4, Skin.Smooth), dark = paint(0x2a2725, Skin.Paint, 0.7);
  const E: P2 = [0.9512, 0.3085], N: P2 = [0.3085, -0.9512], go = (p: P2, e: number, n: number): P2 => [p[0] + E[0] * e + N[0] * n, p[1] + E[1] * e + N[1] * n];
  // Nave: south-west, south-east, north-east, north-west corner; tower likewise.
  const A: P2 = [-219.0, -1361.6], B: P2 = [-204.2, -1356.8], C: P2 = go(B, 0, 29.2), D: P2 = go(A, 0, 29.2), RIDGE = 425, mid = 7.45;
  const t = go([-215.3, -1363.8], -0.05, 0.4), T: P2[] = [go(t, -6.45, 0), t, go(t, 0, 4.2), go(t, -6.45, 4.2)];

  const tower: Step = (b, _m, clocks) => {
    const [sw, se, ne, nw] = T, low = h(408);
    const slots = [[0.15, 2.05], [2.4, 4.1], [4.45, 6.15]].map(([a, c]): Hole => ({ at: rect(a, c, h(432.4), h(436.95)), deep: 1.1, back: dark, edge: reveal }));
    const wall = (p: P2, q: P2, holes: Hole[], gable: boolean) => { const f = side(p, q, G), l = span(p, q), y = h(437.05); b.wall(f, gable ? [[0, low], [l, low], [l, y], [l / 2, h(438.35)], [0, y]] : rect(0, l, low, y), holes, 0, white, CLEAN); return f; };
    const south = wall(sw, se, slots, false), east = wall(se, ne, [{ at: rect(1.95, 2.4, h(428.75), h(429.35)), deep: 0.25, back: dark }], true);
    wall(ne, nw, slots, false); wall(nw, sw, [], true);
    for (const f of [south, side(ne, nw, G)]) b.main.box(f, 0.1, 6.2, h(432.25), h(432.4), 0, 0.12, reveal);
    const S = 3.22, Y = h(429.6), X = 2.1, Z = h(434.05);
    band(b, south, S, Y, 1.5, 1.66, 0.14, metal); band(b, south, S, Y, 1.2, 1.3, 0.14, metal); numerals(b, south, S, Y, 1.29, 1.51, 0.14, metal, 0.05);
    numerals(b, east, X, Z, 1.2, 1.55, 0.1, metal);
    clocks.push({ f: south, s: S, v: Y, d: 0.2, hour: 1.0, minute: 1.62, gold: false }, { f: east, s: X, v: Z, d: 0.16, hour: 0.95, minute: 1.4, gold: false });
    const r0 = lift([-221.2, -1368.5], 438.6), r1 = lift([-214.5, -1366.3], 438.6);
    slab(b, [lift([-222.1, -1366.0], 437.15), lift([-215.3, -1363.8], 437.15), r1, r0], 0.16, tiles, board); slab(b, [lift([-213.7, -1368.7], 437.15), lift([-220.4, -1370.9], 437.15), r0, r1], 0.16, tiles, board);
  };

  const nave: Step = b => {
    const south = side(A, B, G), W = span(A, B), east = side(B, C, G), roof = (s: number) => h(RIDGE - 0.32) - Math.abs(s - mid) * 0.448, low = DEEP;
    // Gable: eight small windows, below them the glazed ground floor behind posts.
    const small = [2.2, 3.82, 5.45, 7.07, 8.7, 10.35, 11.97, 13.6], ground: Hole = { at: rect(4.6, 14.1, h(409.9), h(412.5)), deep: 0.5, edge: reveal, glass: { bars: 1, room: [9.5, 2.8, 6, 0.1] } };
    b.wall(south, [[0, low], [W, low], [W, roof(W)], [mid, roof(mid)], [0, roof(0)]], [...small.map((s): Hole => ({ at: rect(s - 0.5, s + 0.5, h(414.15), h(415.75)), deep: 0.3, edge: reveal, glass: { bars: 2 }, sill: true })), ground,
      ...[-0.22, 0.12].map((s): Hole => ({ at: rect(mid + s, mid + s + 0.1, h(422.2), h(422.9)), deep: 0.15, back: dark }))], 0, white, CLEAN);
    for (let i = 1; i < 12; i++) b.main.box(south, 4.6 + i * 0.79 - 0.09, 4.6 + i * 0.79 + 0.09, h(409.9), h(412.5), -0.5, -0.06, post, 'tb');
    // Long side: six groups of three windows below the eaves.
    const holes: Hole[] = []; for (let g = 0; g < 6; g++) for (const x of [0.5, 1.52, 2.54]) { const s = 4.52 + g * 4.13 + x; holes.push({ at: rect(s - 0.37, s + 0.37, h(418.45), h(420.5)), deep: 0.28, edge: reveal, glass: { bars: 2, rows: 4 } }); }
    b.wall(east, rect(0, 29.2, low, h(421.3)), holes, 0, white, CLEAN);
    for (let g = 0; g < 6; g++) b.fine.box(east, 4.5 + g * 4.13, 7.62 + g * 4.13, h(418.3), h(418.45), 0, 0.14, reveal);
    for (const s of [3.55, 28.9]) { b.fine.box(east, s - 0.05, s + 0.05, h(407), h(420.75), 0.08, 0.18, metal); b.fine.box(east, s - 0.05, s + 0.05, h(420.65), h(420.75), 0.08, 0.7, metal); }
    b.wall(side(C, D, G), [[0, low], [W, low], [W, roof(0)], [W - mid, roof(mid)], [0, roof(W)]], [], 0, white); b.wall(side(D, A, G), rect(0, 29.2, low, roof(0) + 0.1), [], 0, white);
    // Roof, a little further out than the walls; its western half is narrower.
    const s0 = go(A, mid, -0.8), n0 = go(A, mid, 29.5), eave = (e: number) => RIDGE - Math.abs(e) * 0.448;
    for (const e of [8.85, -7.95]) slab(b, [lift(go(s0, e, 0), eave(e)), lift(s0, RIDGE), lift(n0, RIDGE), lift(go(n0, e, 0), eave(e))], 0.2, tiles, board);
    b.fine.box(side(go(s0, 8.85, 0), go(n0, 8.85, 0), G), 0, 30.3, h(eave(8.85)) - 0.2, h(eave(8.85)) - 0.02, 0, 0.14, metal);
  };

  const choir: Step = (b, model) => {
    const c: P2 = [-197.35, -1385.5], q: P2 = [-195.8, -1390.1], w: P2 = [-206.3, -1393.5], x: P2 = [-207.85, -1388.9], y = h(421.6), l = span(q, w);
    b.wall(side(c, q, G), rect(0, span(c, q), DEEP, y), [0.7, 1.75].map((s): Hole => ({ at: rect(s, s + 0.7, h(409), h(421)), deep: 0.3, edge: reveal, glass: { bars: 2, rows: 9 } })), 0, white);
    b.wall(side(q, w, G), [[0, DEEP], [l, DEEP], [l, y], [l / 2, h(424)], [0, y]], [], 0, white); b.wall(side(w, x, G), rect(0, span(w, x), DEEP, y), [], 0, white);
    const r0: P2 = [-202.4, -1387.2], r1: P2 = [-200.9, -1392.2];
    slab(b, [lift([-196.4, -1385.0], 421.3), lift([-194.7, -1390.2], 421.3), lift(r1, 424.35), lift(r0, 424.35)], 0.2, tiles, board); slab(b, [lift([-207.4, -1394.4], 421.3), lift([-209.0, -1389.5], 421.3), lift(r0, 424.35), lift(r1, 424.35)], 0.2, tiles, board);
    // The low hall to the west stays as surveyed; its windows are a guess.
    const west = (o: Tri) => top(o) < 420.6 && o.every(p => (p[0] - A[0]) * E[0] + (p[2] - A[1]) * E[1] < 0.35 && !T.some((_, i) => i === 0 && Math.abs((p[0] - T[0][0]) * N[0] + (p[2] - T[0][1]) * N[1] - 2.1) < 2.4 && p[1] > 417.5));
    b.keep(model.walls, white, west); b.keep(model.roofs, tiles, west);
    const hall = side([-240.7, -1394.2], [-227.2, -1389.85], G); for (let i = 0; i < 4; i++) for (const v of [h(409.8), h(413.4)]) { const s = 1.9 + i * 3.2; b.pane(hall, rect(s - 0.8, s + 0.8, v, v + 1.6), 0.06); for (const [u0, u1, v0, v1] of [[-0.9, 0.9, -0.1, 0], [-0.9, 0.9, 1.6, 1.7], [-0.9, -0.8, 0, 1.6], [0.8, 0.9, 0, 1.6], [-0.04, 0.04, 0, 1.6]]) b.fine.box(hall, s + u0, s + u1, v + v0, v + v1, 0.02, 0.1, post); }
  };
  return [tower, nave, choir];
})();

// --- Trimbach, St. Mauritius ----------------------------------------------------------------

/**
 * Measured in a photo from the south-east at eye level (dev/photo/straight.py, about 0.1 m): gable, east side, tower. Guessed: west side, apse, the
 * north and west side of the tower. Main roof, apse and sacristy keep the triangles of the survey.
 */
const mauritius: Step[] = (() => {
  const G = 420, h = (y: number) => y - G, LOW = h(416.5);
  const plaster = paint(0xd6cec3), reveal = paint(0xc6b594, Skin.Smooth), tiles = paint(0x584740, Skin.Roof), board = paint(0x3f332b, Skin.Paint), metal = paint(0x33302d, Skin.Metal), stone = paint(0xb7b4aa, Skin.Stone), wood = paint(0x7a4a2c, Skin.Door), dark = paint(0x262321, Skin.Paint, 0.7);
  // s runs along the nave to the north, d to the east, from the south-east corner of the nave.
  const at = (s: number, d: number): P2 => [-702.4 + 0.443 * s + 0.896 * d, -1421.7 - 0.896 * s + 0.443 * d], A: P2 = [-714.0, -1427.5], B = at(0, 0), C = at(19.86, 0), K = at(19.86, 3.13), L: P2 = [-686.1, -1448.0], M: P2 = [-684.4, -1447.1];
  const W1: P2 = [-705.2, -1445.2], W0: P2 = [-710.1, -1435.4], T: P2[] = [[-717.9, -1433.4], [-712.3, -1430.6], [-709.97, -1435.3], [-715.57, -1438.1]];
  const window = (s: number, half: number, y0: number, y1: number): Hole => ({ at: arch(s, half, h(y0), h(y1), 10), deep: 0.35, edge: reveal, glass: { bars: 2, rows: 5 } });
  /** Frame of light brown stone around a round-headed window, a finger out of the plaster. */
  const frame = (b: Builder, f: Frame, s: number, half: number, y0: number, y1: number, w = 0.16) => {
    const o = arch(s, half + w, h(y0) - w, h(y1) + w, 10), i = arch(s, half, h(y0), h(y1), 10); for (let k = 0; k < o.length; k++) { const j = (k + 1) % o.length; b.fine.quad(f, [...o[k], 0.03], [...o[j], 0.03], [...i[j], 0.03], [...i[k], 0.03], reveal); }
  };

  const tower: Step = (b, _m, clocks) => {
    const [sw, se, ne, nw] = T, mid = 3.13, y = h(443), peak = h(446.75), kink = h(443.7), bells = [2.1, 3.15, 4.25].map((s): Hole => ({ at: arch(s, 0.33, h(439.3), h(442.55), 8), deep: 0.7, back: dark }));
    const gable: P2[] = [[0, LOW], [6.26, LOW], [6.26, y], [mid + 2.4, kink], [mid, peak], [mid - 2.4, kink], [0, y]];
    const south = side(sw, se, G), east = side(se, ne, G), north = side(ne, nw, G), west = side(nw, sw, G), D = span(se, ne);
    b.wall(south, gable, bells, 0, plaster, CLEAN); b.wall(north, gable, bells, 0, plaster, CLEAN); b.wall(east, rect(0, D, LOW, y), [], 0, plaster, CLEAN); b.wall(west, rect(0, D, LOW, y), [], 0, plaster, CLEAN);
    for (const f of [south, north]) b.main.box(f, 1.4, 4.95, h(439.1), h(439.3), 0, 0.12, stone);
    for (const [f, s] of [[east, 2.55], [west, D - 2.55]] as const) {
      const v = h(440.3); band(b, f, s, v, 0, 1.0, 0.08, dark, 32); band(b, f, s, v, 1.0, 1.06, 0.12, stone, 32); band(b, f, s, v, 1.53, 1.62, 0.1, metal); numerals(b, f, s, v, 1.1, 1.52, 0.1, metal);
      clocks.push({ f, s, v, d: 0.16, hour: 1.0, minute: 1.42, gold: true });
    }
    // Steep roof whose lowest part is flatter, as wide as the eaves of the survey.
    const p = (d: number, s: number, yy: number): V3 => { const q = south.at(mid + d, 0, -s); return [q[0], yy, q[2]]; };
    for (const e of [-1, 1]) { slab(b, [p(e * 2.45, -0.45, 443.75), p(0, -0.45, 447.1), p(0, D + 0.45, 447.1), p(e * 2.45, D + 0.45, 443.75)], 0.16, tiles, board); slab(b, [p(e * 3.55, -0.45, 442.75), p(e * 2.45, -0.45, 443.75), p(e * 2.45, D + 0.45, 443.75), p(e * 3.55, D + 0.45, 442.75)], 0.16, tiles, board); }
    const c = p(0, 0.9, 0), gold = paint(0xc9992f, Skin.Metal), cross = b.fine; b.lathe(c[0], c[2], [[0.06, 447], [0.05, 449.9]], 6, metal, 0, false, cross); b.lathe(c[0], c[2], [[0, 447.75], [0.2, 447.95], [0, 448.15]], 10, gold, 0, true, cross);
    cross.box(new Frame([c[0], 0, c[2]], south.r, south.n), -0.42, 0.42, 449.2, 449.28, -0.04, 0.04, metal);
  };

  const nave: Step = b => {
    const south = side(A, B, G), W = span(A, B), mid = 6.39, east = side(B, C, G), y = h(428.75);
    const door = arch(mid, 0.8, h(420.15), h(423.2), 10);
    b.wall(south, [[0, LOW], [W, LOW], [W, y], [mid, h(436.05)], [0, y]], [window(6.3, 0.4, 428.5, 430.4), { at: door, deep: 0.5, back: wood, edge: stone }], 0, plaster, CLEAN); frame(b, south, 6.3, 0.4, 428.5, 430.4, 0.12);
    for (const e of [-1, 1]) { b.main.box(south, mid + e * 1.4 - 0.28, mid + e * 1.4 + 0.28, h(419.8), h(423.85), 0, 0.35, stone, 'b'); b.fine.box(south, mid + e * 1.4 - 0.36, mid + e * 1.4 + 0.36, h(423.65), h(423.85), 0, 0.45, stone); }
    b.main.box(south, mid - 1.9, mid + 1.9, h(423.85), h(424.35), 0, 0.42, stone); b.prism(south, [[mid - 2.15, h(424.35)], [mid + 2.15, h(424.35)], [mid, h(425.3)]], 0, 0.6, stone, i => i ? { ...tiles, skin: Skin.Metal } : stone, false);
    b.main.box(south, mid - 2, mid + 2, h(419.6), h(420.1), 0, 1, stone, 'b');
    const E: [number, number, number][] = [[4.35, 423.4, 426.9], [10.2, 423.4, 426.9], [16.2, 425.0, 426.9]];
    b.wall(east, rect(0, 19.86, LOW, h(428.5)), [...E.map(([s, v0, v1]) => window(s, 0.5, v0, v1)), { at: rect(15.0, 17.1, h(420.15), h(422.85)), deep: 0.3, back: wood, edge: reveal }], 0, plaster, CLEAN); for (const [s, v0, v1] of E) frame(b, east, s, 0.5, v0, v1);
    const west = side(W1, W0, G); b.wall(west, rect(0, span(W1, W0), LOW, h(428.5)), [2.6, 7.6].map(s => window(s, 0.5, 423.4, 426.9)), 0, plaster, CLEAN); for (const s of [2.6, 7.6]) frame(b, west, s, 0.5, 423.4, 426.9);
    // Canopy over the side entrance: lean-to on three wooden posts.
    const q = (s: number, d: number, yy: number): V3 => lift(at(s, d), yy); slab(b, [q(11.4, 0, 424.6), q(11.4, 3.35, 422.95), q(19.86, 3.35, 422.95), q(19.86, 0, 424.6)], 0.14, tiles, board);
    for (const s of [12.2, 14.4, 16.9]) b.main.box(side(at(s, 3), at(s + 1, 3), G), -0.09, 0.09, h(419.9), h(423), -0.09, 0.09, wood, 'tb');
  };

  const choir: Step = (b, model) => {
    const south = side(C, K, G), east = side(K, L, G), y = h(428.3), three = [3.2, 4.8, 6.4];
    b.wall(south, rect(0, 3.13, LOW, y), [], 0, plaster, CLEAN); b.wall(east, rect(0, span(K, L), LOW, y), three.map(s => window(s, 0.48, 423.6, 426.9)), 0, plaster, CLEAN); for (const s of three) frame(b, east, s, 0.48, 423.6, 426.9, 0.2);
    const porch = side(L, M, G), l = span(L, M); b.wall(porch, rect(0, l, LOW, h(423.8)), [{ at: rect(0.45, 1.45, h(421), h(423.1)), deep: 0.25, back: wood, edge: reveal }], 0, plaster); for (let i = 0; i < 3; i++) b.main.box(porch, 0.1, 1.8, h(419.8), h(420.95) - i * 0.3, 0, 0.9 + i * 0.35, stone, 'b');
    const lines: [P2, P2][] = [[A, B], [B, C], [C, K], [K, L], [W1, W0], [L, M]], ofTower = (t: Tri) => t.every(p => { const x = p[0] - T[0][0], z = p[2] - T[0][1], s = x * 0.894 + z * 0.447, d = x * 0.447 - z * 0.894; return s > -0.7 && s < 7 && d > -0.7 && d < 5.9; });
    b.keep(model.walls, plaster, t => !ofTower(t) && !within(t, lines) && top(t) < 429.8);
    b.keep(model.roofs, tiles, t => top(t) < 437 && !(top(t) < 424 && t.every(p => p[2] > -1441.5 && p[0] > -699)));
    // Verge boards and gutters along the edge of the surveyed roof.
    const ridge: V3 = [-708.4, 436.2, -1424.4]; for (const e of [[-702.2, 428.2, -1421.3], [-714.9, 427.9, -1427.6]] as V3[]) b.main.beam(ridge, e, 0.12, 0.3, [0, 1, 0], board);
    b.fine.pipe([[-702.2, 428.25, -1421.3], [-693.2, 428.15, -1439.45]], 0.09, metal); b.fine.pipe([[-690.7, 427.9, -1437.8], [-685.3, 427.9, -1448.8]], 0.09, metal);
    for (const [s, d] of [[0.25, 0.14], [20.1, 3.27]]) b.fine.pipe([lift(at(s, d + 0.35), 428), lift(at(s, d), 427.3), lift(at(s, d), 420)], 0.06, metal);
  };

  /** What stands on the forecourt: posts, lamps with white globes, benches. */
  const court: Step = b => {
    const m = b.fine, white = paint(0xf4f2ea, Skin.Smooth);
    for (const s of [24, 26.2, 28.4]) { const [x, z] = at(s, 5); b.lathe(x, z, [[0.2, b.ground(x, z) - 0.2], [0.18, b.ground(x, z) + 0.65], [0, b.ground(x, z) + 0.78]], 4, stone, 0.5, false, m); }
    for (const [s, d] of [[10.5, 6], [24.8, 6.6]]) { const [x, z] = at(s, d), g = b.ground(x, z); b.lathe(x, z, [[0.06, g], [0.045, g + 2.75]], 6, metal, 0, true, m); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { b.lathe(x + i * 0.3, z + j * 0.3, [[0, g + 2.5], [0.13, g + 2.56], [0.18, g + 2.69], [0.13, g + 2.82], [0, g + 2.88]], 8, white, 0, true, m); m.beam([x, g + 2.45, z], [x + i * 0.3, g + 2.5, z + j * 0.3], 0.03, 0.03, [0, 1, 0], metal); } }
    for (const [s, d] of [[18.3, 0.6], [22.6, 3.8]]) { const p = at(s, d), f = side(p, at(s + 1, d), b.ground(...p)); m.box(f, -0.9, 0.9, 0.4, 0.47, -0.2, 0.2, wood); for (const e of [-0.7, 0.7]) m.box(f, e - 0.05, e + 0.05, 0, 0.4, -0.18, 0.18, stone, 't'); }
  };
  return [tower, nave, choir, court];
})();

const BUILD: Record<string, Step[]> = { 'house-kleinholz': kleinholz, 'house-hpsz': hpsz, 'house-new': newHouse, 'house-arkadis': arkadis, 'house-arkadis-link': [], 'house-stadthalle': stadthalle, 'house-zementi': [...house, ...yard, ...station], 'house-zementi-garages': garages, 'house-stadthalle-stand': [], // drawn with the hall
  'house-city-corner': cityCorner, 'house-post-customs': customs, 'house-post-arcade': arcadeHouses, 'house-post-bay': terraceHouse, 'house-post-court': courtHouse, 'house-post-south': southernHouse, 'house-post-office': postOffice, 'church-reformed': reformed, 'church-mauritius': mauritius, 'church-frieden': frieden, 'church-frieden-house': friedenHouse,
  'church-paulus': paulus, 'church-paulus-block': paulusBlock, 'church-paulus-bells': paulusBells,
  'church-marien': marien, 'church-marien-tower': marienTower };
