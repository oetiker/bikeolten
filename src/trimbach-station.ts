/**
 * The railway station of Trimbach: waiting house with its open hall, platform, level crossing, glass shelter and the small things around them.
 * Outlines come from the survey, heights and small things from one photo (src/trimbach-plan.json); the ground below is made by tools/trimbach_station.py.
 * In a world without that ground nothing is drawn and nothing changes. It comes and goes with its tile.
 *
 * Station coordinates: s metres along the track to the south-west, d metres to the right of its middle, heights above the sea.
 */
import * as THREE from 'three';
import { followTime } from './clock';
import { device, once } from './device';
import { type Paint, type V3, Mesher, Skin, flat, solidMaterial } from './facade';
import { Pace } from './kit';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import plan from './trimbach-plan.json';
import type { World } from './world';

const [OX, OZ] = plan.origin, [UX, UZ] = plan.along, [RX, RZ] = plan.right, BITS = TILE * 2, SQUARE = [Math.floor(OX / TILE), Math.floor(OZ / TILE)];
const { platform: P, house: H, shelter: G, crossing: X } = plan;
const along = (x: number, z: number) => (x - OX) * UX + (z - OZ) * UZ, aside = (x: number, z: number) => (x - OX) * RX + (z - OZ) * RZ;
const line = (l: number[][], v: number) => { let i = 1; while (i < l.length - 1 && l[i][0] < v) i++; const [a, b] = [l[i - 1], l[i]], k = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0] || 1))); return a[1] + (b[1] - a[1]) * k; };

/** Top of the rails along the station, [s, height]; null as long as the world has no ground for it. */
let rails: number[][] | null = null;
const top = (s: number) => line(rails!, s);
const back = (s: number) => s <= G.s[1] ? H.d[0] : 3.5;
const edge = (s: number) => line(P.edge, s);
/** Top of the platform, without asking whether it reaches there; the same as `deck` in tools/trimbach_station.py. */
const deck = (s: number, d: number) => top(s) + edge(s) + (line(P.house, s) - edge(s)) * Math.max(0, Math.min(1, (d - 2.4) / 2.1));
const floor = () => top(15.5) + 0.1;
const DOOR = [14.45, 16.5], WALL = 0.25;

/** Heights of the platform, of the floor of the hall and of the shelter, on which one can ride; null beside them. */
export function stationDeck(x: number, z: number): number | null {
  if (!rails || x > 12 || x < -115 || z < -1770 || z > -1680) return null;
  const s = along(x, z), d = aside(x, z); if (s < P.from || s > P.to || d < P.front || d > H.d[1]) return null;
  if (d <= back(s)) return deck(s, d);
  if (s > H.room && s < H.s[1]) return floor();
  return s > G.s[0] - 0.3 && s < G.s[1] && d < G.d[1] ? deck(s, 4) : null;
}
/** The edge of the platform where it is a step: nobody rides over it by accident, neither down before the train nor up. */
export function stationWall(x: number, z: number, y: number): boolean | null {
  if (!rails || x > 12 || x < -115 || z < -1770 || z > -1680) return null;
  const s = along(x, z), d = aside(x, z); if (d < 1.2 || d > 1.5 + Math.min(0.35, Math.max(0, s - 15) * 0.05) || s < P.from || s > P.to + 0.3 || edge(s) < 0.15) return null;
  return y > top(s) - 1.5 && y < top(s) + 3 ? true : null;
}

/** Where the grey hut and the shelter of the town data stand. */
const hut = (s: number, d: number) => s > 7 && s < 20.5 && d > 2 && d < 9.8 || s > G.s[0] - 1.5 && s < G.s[1] + 1.5 && d > 3.4 && d < 8.4;
/** Takes the hut of the town data away. Phones unpack walls and roofs anew each time the tile is drawn: then again. */
export function clearHut(t: Tile) {
  if (!rails || t.i !== SQUARE[0] || t.j !== SQUARE[1]) return;
  const old = (ids: Uint16Array, pos: Int16Array) => { const all = new Map<number, boolean>(); ids.forEach((id, i) => { const x = t.cx + pos[i * 3] * 0.05, z = t.cz + pos[i * 3 + 2] * 0.05; all.set(id, (all.get(id) ?? true) && hut(along(x, z), aside(x, z))); }); return all; };
  const keep = <A extends Int16Array | Uint16Array>(a: A, ids: Uint16Array, all: Map<number, boolean>): A => { const n = a.length / ids.length; return a.filter((_, i) => !all.get(ids[Math.floor(i / n)])) as A; };
  const walls = old(t.wallId, t.wallPos), roofs = old(t.roofId, t.roofPos);
  t.wallPos = keep(t.wallPos, t.wallId, walls); t.wallInfo = keep(t.wallInfo, t.wallId, walls); t.wallId = keep(t.wallId, t.wallId, walls);
  t.roofPos = keep(t.roofPos, t.roofId, roofs); t.roofId = keep(t.roofId, t.roofId, roofs);
}

/** Prepares the tile: the hut goes, walls, posts and lamps are solid. */
export function guardStation(t: Tile, world: World) {
  if (t.i !== SQUARE[0] || t.j !== SQUARE[1]) return;
  const l: number[][] = []; for (const { p } of world.data.rails) for (let i = 0; i < p.length; i += 3) { const s = along(p[i], p[i + 2]); if (s > -60 && s < 160 && Math.abs(aside(p[i], p[i + 2])) < 0.8) l.push([s, p[i + 1] + plan.rail]); }
  l.sort((a, b) => a[0] - b[0]); rails = l.length > 4 ? l : null; if (!rails) return;
  const at = (s: number, d: number) => world.terrain(OX + UX * s + RX * d, OZ + UZ * s + RZ * d); if (at(0, 2) < top(0) - 0.12) { rails = null; return; } // the street still lies below the rails
  clearHut(t);
  if (t.objects.bench) t.objects.bench = t.objects.bench.filter(([x, , z]) => { const s = along(x, z), d = aside(x, z); return !(s > 5 && s < 45 && d > 1 && d < 9); });
  const [s0, s1] = H.s, [d0, d1] = H.d;
  for (let r = 0; r < BITS; r++) for (let c = 0; c < BITS; c++) {
    const x = t.x0 + (c + 0.5) / 2, z = t.z0 + (r + 0.5) / 2, s = along(x, z), d = aside(x, z); if (s < 0 || s > 110 || d < -5 || d > 9.8) continue;
    const k = r * (BITS / 8) + (c >> 3), bit = 1 << (c & 7), on = (a: number, b: number, e: number, f: number, m = 0.3) => s > a - m && s < b + m && d > e - m && d < f + m;
    if (hut(s, d)) t.solid[k] &= ~bit;
    const house = on(s0, H.room, d0, d1) || on(H.room, s1, d1 - 0.75, d1) || on(s1 - WALL, s1, d0, d1) || on(H.room, s1, d0, d0 + WALL) && !(s > DOOR[0] + 0.1 && s < DOOR[1] - 0.1);
    const posts = POSTS.some(([a, b, m]) => Math.hypot(s - a, d - b) < m) || plan.lamps.some(([a, b]) => Math.hypot(s - a, d - b) < 0.4);
    if (house || posts || on(G.s[0], G.s[1], G.d[1] - 0.1, G.d[1]) || on(G.s[1] - 0.1, G.s[1], G.d[0] + 1, G.d[1]) || on(6.87, 7.95, 4.84, 4.84) || on(BENCH[0], BENCH[1], BENCH[2], BENCH[3], 0.1)) t.solid[k] |= bit;
  }
}
/** Single things that stop the bike: s, d, radius. Sign post, steel bin, hydrant, green bin. */
const POSTS = [[4.66, 5, 0.35], [9.85, 4.1, 0.45], [10.7, -3.8, 0.4], [27.2, 5.3, 0.4]], BENCH = [29.2, 31.1, 5, 5.5];

/** Lamps for the few lights that follow the bike, as x, foot, z. */
export const stationLights = (): number[][] => rails ? [...plan.lamps, [36.2, 6]].map(([s, d], i) => [OX + UX * s + RX * d, top(s) - (i < plan.lamps.length ? 0.4 : 3.2), OZ + UZ * s + RZ * d]) : [];

/* ---- The picture ---- */
/** Added to a skin: a place below a roof, or swept, where no snow lies (src/facade.ts). */
const DRY = 16;
const paint = (color: number, skin: Skin = Skin.Paint, ao = 1): Paint => ({ color, skin, ao }), dry = (p: Paint): Paint => ({ ...p, skin: p.skin + DRY });
const CREAM = paint(0xece0bd, Skin.Plaster), BASE = paint(0x8d95a0, Skin.Plaster), TILES = paint(0x64534a, Skin.Roof), WOOD = paint(0x9c5c2e), BEAM = paint(0x925a30), PALE = paint(0xb7b4ab, Skin.Stone), TAR = paint(0x626266, Skin.Stone);
const RUBBER = paint(0x37383b, Skin.Stone), STEEL = paint(0xaab0b4, Skin.Metal), DARK = paint(0x3a3f42), GUTTER = paint(0x4c4644), WHITE = paint(0xe6e6e0), LIGHT = paint(0xc9cdcd, Skin.Smooth), BLUE = paint(0x1b3f98), BROWN = paint(0xa8552c), GREEN = paint(0x2f6b45);
const NEAR = 160, CLOCK = { s: 42, d: 3.4, h: 4.05, r: 0.34 };
type Point = [s: number, d: number, y: number];
const v3 = ([s, d, y]: Point): V3 => [OX + UX * s + RX * d, y, OZ + UZ * s + RZ * d];

/** Collects pieces given in station coordinates. */
class Shapes {
  readonly mesh = new Mesher(); empty = true;
  /** Seen from outside of the body around `middle`, or from above: the shadow is moved along the normal, so it has to point out. */
  face(p: Point[], c: Paint, middle?: Point) {
    let q = p.map(v3), n = flat(q); const m = middle && v3(middle);
    if (m ? n[0] * (q[0][0] - m[0]) + n[1] * (q[0][1] - m[1]) + n[2] * (q[0][2] - m[2]) < 0 : n[1] < 0) { q = q.reverse(); n = [-n[0], -n[1], -n[2]]; }
    this.mesh.face(q, n, c); this.empty = false;
  }
  box(s0: number, s1: number, d0: number, d1: number, y0: number, y1: number, c: Paint, lid = c) {
    const m: Point = [(s0 + s1) / 2, (d0 + d1) / 2, (y0 + y1) / 2]; for (const y of [y0, y1]) this.face([[s0, d0, y], [s1, d0, y], [s1, d1, y], [s0, d1, y]], y === y1 ? lid : c, m);
    for (const d of [d0, d1]) this.face([[s0, d, y0], [s1, d, y0], [s1, d, y1], [s0, d, y1]], c, m); for (const s of [s0, s1]) this.face([[s, d0, y0], [s, d1, y0], [s, d1, y1], [s, d0, y1]], c, m);
  }
  /** A convex shape in the plane across the track, [d, y], pushed along it. */
  prism(at: number[][], s0: number, s1: number, c: Paint, sides: Paint | ((i: number) => Paint) = c) {
    const mean = (k: number) => at.reduce((n, p) => n + p[k], 0) / at.length, m: Point = [(s0 + s1) / 2, mean(0), mean(1)]; for (const s of [s0, s1]) this.face(at.map(([d, y]) => [s, d, y]), c, m);
    at.forEach((a, i) => { const b = at[(i + 1) % at.length]; this.face([[s0, a[0], a[1]], [s1, a[0], a[1]], [s1, b[0], b[1]], [s0, b[0], b[1]]], typeof sides === 'function' ? sides(i) : sides, m); });
  }
  /** Round and upright: rings of [radius, height]. */
  round(s: number, d: number, rings: number[][], n: number, c: Paint) {
    const at = ([r, y]: number[], k: number): Point => [s + r * Math.cos(k / n * 2 * Math.PI), d + r * Math.sin(k / n * 2 * Math.PI), y];
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < n; k++) this.face([at(rings[i - 1], k), at(rings[i - 1], k + 1), at(rings[i], k + 1), at(rings[i], k)], c, [s, d, Math.min(rings[i][1], rings[i - 1][1]) - (rings[i][0] < rings[i - 1][0] ? 1 : 0)]);
  }
  /** A straight round bar between two points. */
  bar(a: Point, b: Point, r: number, c: Paint, n = 6) {
    const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), t = q.clone().sub(p).normalize(), u = new THREE.Vector3(Math.abs(t.x) < 0.9 ? 1 : 0, Math.abs(t.x) < 0.9 ? 0 : 1, 0).cross(t).normalize(), w = t.clone().cross(u);
    const at = (o: THREE.Vector3, k: number): Point => { const e = o.clone().addScaledVector(u, r * Math.cos(k / n * 2 * Math.PI)).addScaledVector(w, r * Math.sin(k / n * 2 * Math.PI)); return [e.x, e.y, e.z]; };
    for (let k = 0; k < n; k++) this.face([at(p, k), at(q, k), at(q, k + 1), at(p, k + 1)], c, a);
  }
}

export class TrimbachStation implements Layer {
  readonly group = new THREE.Group();
  private own: { dispose(): void }[] = [];
  private words: THREE.MeshStandardMaterial | null = null; private plain: THREE.MeshStandardMaterial | null = null; private panes: THREE.MeshStandardMaterial | null = null;

  constructor(private world: World, private lampGlow: THREE.MeshStandardMaterial) { this.group.name = 'trimbach-station'; }

  detach(t: Tile) { if (t.i !== SQUARE[0] || t.j !== SQUARE[1]) return; this.group.clear(); for (const g of this.own) g.dispose(); this.own = []; }

  *attach(t: Tile): Generator<void> {
    if (t.i !== SQUARE[0] || t.j !== SQUARE[1] || !rails) return;
    const main = new Shapes(), fine = new Shapes(), glow = new Shapes(), glass = new Shapes(), pace = new Pace();
    this.platform(main, fine); yield* pace.rest(); this.crossing(main); this.house(main, fine); yield* pace.rest();
    this.shelter(main, fine, glow, glass); this.lamps(main, fine, glow); yield* pace.rest(); this.things(main, fine); yield* pace.rest();
    const g = this.done(main), middle = g.boundingSphere!.center, reach = g.boundingSphere!.radius; this.add(g, this.solid(), true); yield* pace.rest();
    if (!glow.empty) this.add(this.done(glow), this.lampGlow, false);
    if (device.kind === 'safe') return;
    this.panes ??= less(new THREE.MeshStandardMaterial({ color: 0xa9bcc0, transparent: true, opacity: 0.28, roughness: 0.12, depthWrite: false, side: THREE.DoubleSide }));
    this.add(this.done(glass), this.panes, false);
    const small = new THREE.Group(), lod = new THREE.LOD(), mesh = new THREE.Mesh(this.done(fine), this.solid()); mesh.receiveShadow = true; small.add(mesh, this.lettering(), ...this.clock());
    small.position.copy(middle).negate(); lod.position.copy(middle); lod.addLevel(small, 0); lod.addLevel(new THREE.Object3D(), NEAR + reach); this.group.add(lod);
  }

  private done(s: Shapes) { const g = s.mesh.build(); g.deleteAttribute('cell'); g.computeBoundingSphere(); this.own.push(g); return g; }
  private add(g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean) {
    if (device.kind === 'safe' && m !== this.lampGlow) { const tint = g.getAttribute('tint') as THREE.BufferAttribute, out = new Float32Array(tint.count * 3), c = new THREE.Color(); for (let i = 0; i < tint.count; i++) c.setRGB(tint.getX(i), tint.getY(i), tint.getZ(i), THREE.SRGBColorSpace).multiplyScalar(tint.getW(i)).toArray(out, i * 3); g.setAttribute('color', new THREE.BufferAttribute(out, 3)); }
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = shadow; mesh.receiveShadow = device.kind !== 'safe'; mesh.matrixAutoUpdate = false; this.group.add(mesh);
  }
  private solid() { return device.kind === 'safe' ? this.plain ??= new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, side: THREE.DoubleSide }) : solidMaterial(); }

  private platform(m: Shapes, f: Shapes) {
    const cuts = [...new Set([...P.edge.map(e => e[0]), ...P.house.map(e => e[0]), 39.8, ...Array.from({ length: 33 }, (_, i) => 9 + i * 3)])].filter(s => s >= P.from && s <= P.to).sort((a, b) => a - b), tar = dry(TAR), pale = dry(PALE);
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1], cuts[i]], wide = back((a + b) / 2), strip = (d0: number, d1: number, c: Paint, k = m, up = 0) => k.face([[a, d0, deck(a, d0) + up], [b, d0, deck(b, d0) + up], [b, d1, deck(b, d1) + up], [a, d1, deck(a, d1) + up]], c);
      strip(P.front, 1.72, a < 13 ? tar : pale); strip(1.72, 2.4, tar); strip(2.4, wide, tar);
      strip(2.05, 2.35, dry(paint(0xb4b4ae, Skin.Stone)), m, 0.012); for (let k = 0; k < 6; k++) strip(2.055 + k * 0.05, 2.085 + k * 0.05, dry(paint(0xefefe8, Skin.Stone)), f, 0.02);
      const side = (d: number, low: number, c: Paint) => m.face([[a, d, deck(a, d) - low], [b, d, deck(b, d) - low], [b, d, deck(b, d)], [a, d, deck(a, d)]], c, [a, 2.4, deck(a, 2.4)]);
      side(P.front, 0.95, { ...(a < 13 ? TAR : PALE), ao: 0.85 }); side(wide, 0.6, a < 13 ? TAR : PALE);
    }
    for (const [s, w] of [[P.from, back(P.from)], [P.to, 3.5]]) m.face([[s, P.front, deck(s, P.front) - 0.5], [s, w, deck(s, w) - 0.5], [s, w, deck(s, w)], [s, P.front, deck(s, P.front)]], s < 13 ? TAR : PALE, [50, 2.4, deck(50, 2.4)]);
    m.face([[39.8, 3.5, deck(39.8, 3.5) - 0.6], [39.8, 4.5, deck(39.8, 4.5) - 0.6], [39.8, 4.5, deck(39.8, 4.5)], [39.8, 3.5, deck(39.8, 3.5)]], PALE, [30, 4, deck(30, 4)]);
    // Kerb stones between track and asphalt where the platform begins, and the bend of the white line to the street.
    for (let s = 7.5; s < 13.9; s += 1.1) m.box(s, s + 1.06, 1.24, 1.44, top(s) - 0.35, top(s + 0.5) + 0.03, PALE);
    const bend: number[][] = [[5.6, 2.2], [4.1, 2.45], [3.2, 3], [2.4, 3.7]], ground = (s: number, d: number) => this.world.terrain(OX + UX * s + RX * d, OZ + UZ * s + RZ * d);
    const stripe = (pts: number[][], y: (s: number, d: number) => number) => {
      for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], at = (p: number[], o: number, up: number): Point => { const s = p[0] + n[0] * o, d = p[1] + n[1] * o; return [s, d, y(s, d) + up]; };
        m.face([at(a, -0.15, 0.025), at(b, -0.15, 0.025), at(b, 0.15, 0.025), at(a, 0.15, 0.025)], dry(paint(0xb4b4ae, Skin.Stone))); for (let k = 0; k < 6; k++) { const o = -0.145 + k * 0.05; f.face([at(a, o, 0.034), at(b, o, 0.034), at(b, o + 0.03, 0.034), at(a, o + 0.03, 0.034)], dry(paint(0xefefe8, Skin.Stone))); } }
    };
    stripe([[7, 2.2], ...bend], ground); stripe([[30.4, 2.4], [30.4, 4.4]], deck);
  }

  /** Rubber plates between the rails. */
  private crossing(m: Shapes) {
    const n = 9, w = (X.to - X.from) / n, y = (s: number) => top(s) - 0.004;
    for (let i = 0; i < n; i++) { const a = X.from + i * w + 0.012, b = a + w - 0.024; for (const [d0, d1] of [[-X.half, X.half]]) { m.face([[a, d0, y(a)], [b, d0, y(b)], [b, d1, y(b)], [a, d1, y(a)]], dry(RUBBER)); for (const s of [a, b]) m.face([[s, d0, y(s) - 0.2], [s, d1, y(s) - 0.2], [s, d1, y(s)], [s, d0, y(s)]], dry(paint(0x1d1e20)), [(a + b) / 2, 0, y(a)]); } }
  }

  private house(m: Shapes, f: Shapes) {
    const [s0, s1] = H.s, [d0, d1] = H.d, y0 = top(9), foot = y0 - 0.5, base = y0 + 0.64, fl = floor(), S0 = 8.3, S1 = 18.8, RIDGE = [5.35, y0 + 3.9], EAVE = [3.2, y0 + 3], REAR = [8.5, y0 + 2.58], thick = 0.2;
    const under = (d: number) => (d < RIDGE[0] ? RIDGE[1] - (RIDGE[0] - d) * (RIDGE[1] - EAVE[1]) / (RIDGE[0] - EAVE[0]) : RIDGE[1] - (d - RIDGE[0]) * (RIDGE[1] - REAR[1]) / (REAR[0] - RIDGE[0])) - thick;
    // Walls in two colours: the grey base ends at one height all around the house.
    const wall = (a: number, b: number, e: number, g: number, low: number, high: number, c = CREAM) => { if (low < base) m.box(a, b, e, g, low, Math.min(base, high), c === CREAM ? BASE : c); if (high > base) m.box(a, b, e, g, Math.max(low, base), high, c); };
    const front = under(d0) + 0.02, rear = under(d1) + 0.02, door = y0 + 0.21 + 2.24, inner = paint(0xdccfab, Skin.Plaster, 0.72);
    wall(s0, DOOR[0], d0, d0 + WALL, foot, front); wall(DOOR[1], s1, d0, d0 + WALL, foot, front); wall(DOOR[0], DOOR[1], d0, d0 + WALL, door, front);
    const W = [14.3, 17.3, fl + 0.95, fl + 2.05]; wall(s0, W[0], d1 - WALL, d1, foot, rear); wall(W[1], s1, d1 - WALL, d1, foot, rear); wall(W[0], W[1], d1 - WALL, d1, foot, W[2]); wall(W[0], W[1], d1 - WALL, d1, W[3], rear);
    for (const a of [s0, s1 - WALL]) { m.box(a, a + WALL, d0, d1, foot, base, BASE); m.prism([[d0, base], [d1, base], [d1, rear], [RIDGE[0], RIDGE[1] - thick + 0.02], [d0, front]], a, a + WALL, CREAM); }
    m.prism([[d0 + 0.02, fl - 0.1], [d1 - 0.02, fl - 0.1], [d1 - 0.02, rear], [RIDGE[0], RIDGE[1] - thick], [d0 + 0.02, front]], H.room, H.room + 0.18, inner);
    m.box(H.room + 0.18, s1 - WALL, d0 - 0.02, d1 - WALL, fl - 0.5, fl, PALE, dry(paint(0x8b8882, Skin.Stone, 0.8)));
    // Leaning pillars: flush at the foot, half a metre in front below the eaves.
    for (const s of [s0, 13.65, 17.75]) m.prism([[d0 + 0.02, foot + 0.5], [d0 - 0.02, foot + 0.5], [d0 - 0.06, base], [4, under(4) + 0.02], [d0 + 0.02, front]], s, s + 0.32, CREAM), m.box(s - 0.004, s + 0.324, d0 - 0.062, d0, foot, base, BASE);
    // Roof: tiles above, planks below, boards at the gables, and purlins that come out of the walls.
    const skew = (a: number[], b: number[], up: number, c: Paint) => m.face([[S0, a[0], a[1] + up], [S1, a[0], a[1] + up], [S1, b[0], b[1] + up], [S0, b[0], b[1] + up]], c, [13, 5.35, EAVE[1] - 3 + (up < 0 ? 9 : 0)]), planks = paint(0x9a6335, Skin.Paint, 0.62);
    skew(EAVE, RIDGE, 0, TILES); skew(RIDGE, REAR, 0, TILES); skew(EAVE, RIDGE, -thick, planks); skew(RIDGE, REAR, -thick, planks);
    for (const e of [EAVE, REAR]) m.face([[S0, e[0], e[1] - thick], [S1, e[0], e[1] - thick], [S1, e[0], e[1]], [S0, e[0], e[1]]], GUTTER, [13, 5.35, EAVE[1]]);
    for (const s of [S0, S1]) for (const [a, b] of [[EAVE, RIDGE], [RIDGE, REAR]]) m.prism([[a[0], a[1] - thick - 0.06], [b[0], b[1] - thick - 0.06], [b[0], b[1] - 0.03], [a[0], a[1] - 0.03]], s === S0 ? s - 0.03 : s, s === S0 ? s : s + 0.03, BEAM);
    for (const d of [3.95, RIDGE[0], 7.75]) { const y = under(d) + (d === RIDGE[0] ? -0.03 : 0.02); m.box(S0 + 0.06, S1 - 0.06, d - 0.08, d + 0.08, y - 0.24, y, BEAM); }
    m.prism([[RIDGE[0] - 0.13, RIDGE[1] - 0.03], [RIDGE[0] - 0.06, RIDGE[1] + 0.06], [RIDGE[0] + 0.06, RIDGE[1] + 0.06], [RIDGE[0] + 0.13, RIDGE[1] - 0.03]], S0 - 0.02, S1 + 0.02, paint(0x7a5548));
    // Gutter and its pipe.
    m.prism([[3.06, EAVE[1] - 0.06], [3.08, EAVE[1] - 0.16], [3.18, EAVE[1] - 0.16], [3.2, EAVE[1] - 0.06]], S0, S1, GUTTER);
    m.bar([9.3, 3.13, EAVE[1] - 0.15], [9.3, 4.4, EAVE[1] - 0.5], 0.045, GUTTER); m.bar([9.3, 4.4, EAVE[1] - 0.45], [9.3, 4.4, top(9.3)], 0.045, GUTTER);
    // Window over the slope with its posts, bench with back, frame of the door.
    const w = d1 - WALL / 2; for (const s of [W[0], (W[0] + W[1]) / 2 - 0.06, W[1] - 0.12]) f.box(s, s + 0.12, w - 0.06, w + 0.06, W[2], W[3], WOOD); for (const y of [W[2], W[3] - 0.1]) f.box(W[0], W[1], w - 0.07, w + 0.07, y, y + 0.1, WOOD);
    const seat = dry(paint(0xa9713c)), e = d1 - WALL; m.box(14, 17.5, e - 0.5, e - 0.06, fl + 0.42, fl + 0.48, seat); m.box(14, 17.5, e - 0.05, e - 0.01, fl + 0.62, fl + 0.9, seat); for (const s of [14.2, 15.7, 17.2]) f.box(s, s + 0.08, e - 0.45, e - 0.05, fl, fl + 0.42, WOOD);
    // On the gable towards the crossing: two vents, a switch box, and the creeper.
    for (const y of [0.95, 1.42]) { f.box(s0 - 0.03, s0, 4.62, 4.86, y0 + y - 0.13, y0 + y + 0.13, LIGHT); for (let k = 0; k < 3; k++) f.box(s0 - 0.05, s0 - 0.03, 4.64, 4.84, y0 + y - 0.1 + k * 0.08, y0 + y - 0.07 + k * 0.08, paint(0x8f959a)); }
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 420; i++) {
      const d = 5.5 + 2.2 * Math.sqrt(rnd()), y = under(d) - 0.04 - rnd() ** 1.7 * (0.35 + (d - 5.5) * 0.75), r = 0.03 + rnd() * 0.035, a = rnd() * 6, s = s0 - 0.015 - rnd() * 0.05, c = paint([0x7d4a30, 0x6b3f2a, 0x4f5a30, 0x5f5a30][Math.floor(rnd() * 4)], Skin.Paint);
      f.face([0, 1, 2, 3].map((k): Point => [s - (k & 1) * 0.03, d + r * Math.cos(a + k * 1.57), y + r * Math.sin(a + k * 1.57)]), c, [13, d, y]);
    }
  }

  private shelter(m: Shapes, f: Shapes, glow: Shapes, glass: Shapes) {
    const [a, b] = G.s, [c, d] = G.d, y = top((a + b) / 2), fl = (s: number) => deck(s, 4), high = y + 2.7, post = (s: number, e: number) => m.box(s - 0.05, s + 0.05, e - 0.05, e + 0.05, fl(s) - 0.4, high, DARK);
    m.box(a - 0.3, b + 0.3, c - 0.4, d + 0.2, high, high + 0.2, LIGHT, paint(0xb9bfc0)); m.face([[a - 0.3, c, fl(a - 0.3)], [b, c, fl(b)], [b, d, fl(b)], [a - 0.3, d, fl(a - 0.3)]], dry(TAR)); const mid: Point = [(a + b) / 2, 5.8, y];
    for (const s of [a, b]) m.face([[s, c, fl(s) - 0.6], [s, d, fl(s) - 0.6], [s, d, fl(s)], [s, c, fl(s)]], PALE, mid); m.face([[a, d, fl(a) - 0.6], [b, d, fl(b) - 0.6], [b, d, fl(b)], [a, d, fl(a)]], PALE, mid);
    for (const s of [a + 0.05, (a + b) / 2, b - 0.05]) for (const e of [c + 0.1, d - 0.05]) post(s, e);
    for (const z of [0.12, 2.05]) { m.box(a, b, d - 0.07, d - 0.03, fl(b) + z, fl(b) + z + 0.05, DARK); m.box(b - 0.07, b - 0.03, c + 1, d, fl(b) + z, fl(b) + z + 0.05, DARK); }
    glass.face([[a, d - 0.05, fl(b) + 0.15], [b, d - 0.05, fl(b) + 0.15], [b, d - 0.05, fl(b) + 2.05], [a, d - 0.05, fl(b) + 2.05]], LIGHT, mid); glass.face([[b - 0.05, c + 1, fl(b) + 0.15], [b - 0.05, d, fl(b) + 0.15], [b - 0.05, d, fl(b) + 2.05], [b - 0.05, c + 1, fl(b) + 2.05]], LIGHT, mid);
    glow.box(34.4, 38, 5.75, 5.9, high - 0.07, high - 0.01, WHITE);
    const y1 = fl(37); m.box(34.2, 38.4, d - 0.55, d - 0.15, y1 + 0.42, y1 + 0.47, dry(paint(0x8a5a34))); for (const s of [34.5, 38]) f.box(s, s + 0.06, d - 0.5, d - 0.2, fl(s) - 0.05, y1 + 0.42, DARK);
  }

  private lamps(m: Shapes, f: Shapes, glow: Shapes) {
    for (const [s, d] of plan.lamps) {
      const y = top(s), foot = deck(s, 3.5) - 0.7; m.round(s, d, [[0.075, foot], [0.055, y + 5]], 7, STEEL); m.round(s, d, [[0.05, y + 4.98], [0.4, y + 5.42]], 12, STEEL);
      glow.round(s, d, [[0.39, y + 5.425], [0.33, y + 5.5], [0.001, y + 5.52]], 12, WHITE);
    }
    const { s, d, h, r } = CLOCK, y = top(s) + h, n = 24, at = (k: number, q: number, w: number): Point => [w, d + q * Math.sin(k / n * 2 * Math.PI), y + q * Math.cos(k / n * 2 * Math.PI)];
    m.bar([s, d + r - 0.02, y], [s, plan.lamps[0][1], y], 0.035, STEEL);
    for (let k = 0; k < n; k++) m.face([at(k, r, s - 0.08), at(k + 1, r, s - 0.08), at(k + 1, r, s + 0.08), at(k, r, s + 0.08)], STEEL, [s, d, y]);
    for (const e of [-1, 1]) { m.face(Array.from({ length: n }, (_, k) => at(k, r - 0.01, s + e * 0.075)), paint(0xf4f4ef, Skin.Smooth), [s, d, y]); for (let k = 0; k < 12; k++) { const a = k / 6 * Math.PI, w = k % 3 ? 0.009 : 0.016, q = (o: number, l: number): Point => [s + e * 0.079, d + Math.sin(a) * l + Math.cos(a) * o, y + Math.cos(a) * l - Math.sin(a) * o]; f.face([q(-w, 0.24), q(w, 0.24), q(w, 0.31), q(-w, 0.31)], paint(0x17181a), [s, d, y]); } }
    f.box(s - 0.03, s + 0.03, 3.45, 3.72, deck(s, 3.5) + 0.9, deck(s, 3.5) + 2.1, WHITE);
  }

  private things(m: Shapes, f: Shapes) {
    const ground = (s: number, d: number) => this.world.terrain(OX + UX * s + RX * d, OZ + UZ * s + RZ * d);
    // Information board: a bow of steel pipe, a blue head, sheets without lettering.
    { const y = top(7.4), [a, b, d] = [6.87, 7.95, 4.84], bow: Point[] = [[a, d, ground(a, d) - 0.1], [a, d, y + 2.62], [a + 0.13, d, y + 2.75], [b - 0.13, d, y + 2.75], [b, d, y + 2.62], [b, d, ground(b, d) - 0.1]]; for (let i = 1; i < bow.length; i++) m.bar(bow[i - 1], bow[i], 0.032, STEEL);
      m.box(a + 0.04, b - 0.04, d - 0.03, d + 0.03, y + 2.36, y + 2.7, BLUE); m.box(a + 0.04, b - 0.04, d - 0.04, d + 0.04, y + 0.75, y + 2.2, BLUE);
      const sheet = (s0: number, s1: number, y0: number, y1: number, c: number) => f.box(s0, s1, d - 0.05, d - 0.04, y + y0, y + y1, paint(c)); f.box(b - 0.3, b - 0.1, d - 0.045, d - 0.03, y + 2.43, y + 2.63, WHITE);
      sheet(7.45, 7.84, 1.48, 2.12, 0xb9d3de); sheet(6.97, 7.36, 1.5, 1.98, 0xd3dfd6); sheet(7.43, 7.86, 0.8, 1.4, 0xe3c22c); sheet(6.96, 7.39, 0.8, 1.4, 0xc83a33); for (let k = 0; k < 6; k++) f.box(7.02, 7.33, d - 0.056, d - 0.05, y + 0.9 + k * 0.07, y + 0.915 + k * 0.07, paint(0xead9d5)); for (let k = 0; k < 7; k++) f.box(7.49, 7.8, d - 0.056, d - 0.05, y + 0.87 + k * 0.07, y + 0.882 + k * 0.07, paint(0x8a7a2a)); }
    // Sign post with a street sign, a brown arrow to the track and a small white one.
    { const s = 4.66, d = 5, y = top(s); m.bar([s, d, ground(s, d) - 0.2], [s, d, y + 1.67], 0.03, STEEL); m.box(s - 0.045, s - 0.033, 4.54, 5.31, y + 1.49, y + 1.65, BLUE); const arrow = (p: number[][], c: Paint) => m.prism(p.map(([e, h]) => [e, y + h]), s - 0.045, s - 0.033, c); arrow([[4, 1.375], [4.08, 1.3], [4.94, 1.3], [4.94, 1.45], [4.08, 1.45]], BROWN); arrow([[4.77, 1.265], [4.83, 1.21], [5.12, 1.21], [5.18, 1.265], [5.12, 1.32], [4.83, 1.32]], WHITE); }
    { const [s, d] = [9.85, 4.1], y = deck(s, d); m.round(s, d, [[0.275, y - 0.05], [0.275, y + 1.05], [0.25, y + 1.07], [0.001, y + 1.07]], 16, { ...STEEL, color: 0xb6babc }); f.box(s - 0.17, s + 0.13, d - 0.285, d - 0.2, y + 0.8, y + 0.95, paint(0x202224)); }
    { const [s, d] = [10.7, -3.8], y = ground(s, d); m.round(s, d, [[0.15, y - 0.1], [0.15, y + 0.06], [0.1, y + 0.08], [0.1, y + 0.42], [0.14, y + 0.44], [0.14, y + 0.56]], 10, paint(0x9a9c9a)); m.round(s, d, [[0.14, y + 0.56], [0.13, y + 0.66], [0.06, y + 0.72], [0.001, y + 0.73]], 10, paint(0xd8b62e)); f.bar([s - 0.2, d, y + 0.48], [s + 0.2, d, y + 0.48], 0.05, paint(0x9a9c9a)); }
    // White bench and green bin between house and shelter.
    { const [a, b, d] = [BENCH[0], BENCH[1], BENCH[2]], y = Math.max(ground(a, d), ground(b, d)); for (let k = 0; k < 4; k++) m.box(a, b, d + 0.02 + k * 0.11, d + 0.1 + k * 0.11, y + 0.42, y + 0.45, WHITE); for (let k = 0; k < 3; k++) m.box(a, b, d + 0.46 + k * 0.03, d + 0.49 + k * 0.03, y + 0.52 + k * 0.12, y + 0.61 + k * 0.12, WHITE); for (const s of [a + 0.2, b - 0.26]) { m.box(s, s + 0.06, d + 0.05, d + 0.45, y - 0.2, y + 0.42, WHITE); f.box(s, s + 0.06, d + 0.45, d + 0.5, y + 0.4, y + 0.85, WHITE); } }
    { const [s, d] = [27.2, 5.3], y = ground(s, d); m.bar([s, d, y - 0.2], [s, d, y + 0.9], 0.03, STEEL); m.box(s - 0.2, s + 0.2, d - 0.2, d + 0.15, y + 0.42, y + 0.92, GREEN); m.box(s - 0.22, s + 0.22, d - 0.22, d + 0.17, y + 1, y + 1.05, GREEN); f.box(s - 0.02, s + 0.02, d + 0.1, d + 0.14, y + 0.9, y + 1, GREEN); }
  }

  /** The two hands on both faces. */
  private clock() {
    const { s, d, h } = CLOCK, y = top(s) + h, black = this.black ??= less(new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.6 })), out: THREE.Object3D[] = [];
    for (const e of [-1, 1]) { // the face towards the crossing has the slope to its right
      const g = new THREE.Group(); g.position.set(...v3([s + e * 0.085, d, y])); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-e * RX, 0, -e * RZ), new THREE.Vector3(0, 1, 0), new THREE.Vector3(e * UX, 0, e * UZ)));
      const hand = (l: number, w: number, o: number, i: 0 | 1) => { const q = new THREE.PlaneGeometry(w, l + 0.07).translate(0, l / 2 - 0.035, o); this.own.push(q); const x = new THREE.Mesh(q, black); followTime(x, i); g.add(x); };
      hand(0.17, 0.036, 0, 0); hand(0.27, 0.026, 0.004, 1); out.push(g);
    }
    return out;
  }
  private black: THREE.MeshStandardMaterial | null = null;

  /** Names of the two paths, on both sides of their signs. */
  private lettering() {
    if (!this.words) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 200; const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1b3f98'; g.fillRect(0, 0, 512, 100); g.fillStyle = '#a8552c'; g.fillRect(0, 100, 512, 100); g.fillStyle = '#fff';
      g.font = '600 66px "Helvetica Neue", Arial, sans-serif'; g.fillText('Panoramaweg', 256, 52, 470); g.font = 'italic 600 70px Georgia, "Times New Roman", serif'; g.fillText('Bahnlehrpfad', 256, 150, 460);
      const map = once(new THREE.CanvasTexture(c)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; this.words = less(new THREE.MeshStandardMaterial({ map, roughness: 0.6, side: THREE.DoubleSide }));
    }
    const pos: number[] = [], uv: number[] = [], nor: number[] = [], s = 4.66, y = top(s);
    for (const [d0, d1, y0, y1, v0, v1] of [[4.545, 5.305, 1.495, 1.645, 0.51, 1], [4.09, 4.93, 1.31, 1.44, 0.01, 0.49]]) for (const e of [-1, 1]) {
      const o = s + (e < 0 ? -0.0465 : -0.0315), [l, r] = e < 0 ? [d0, d1] : [d1, d0];
      for (const [d, h, u, v] of [[l, y0, 0, v0], [r, y0, 1, v0], [r, y1, 1, v1], [l, y0, 0, v0], [r, y1, 1, v1], [l, y1, 0, v1]]) { pos.push(...v3([o, d, y + h])); uv.push(u, v); nor.push(e * UX, 0, e * UZ); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); this.own.push(g);
    const mesh = new THREE.Mesh(g, this.words); mesh.receiveShadow = true; return mesh;
  }
}
