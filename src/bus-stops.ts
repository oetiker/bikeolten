/**
 * Bus stops: posts with a sign, the name and a timetable, and shelters of steel and glass. One shape for each tile with one picture for all, one for the glass, one for
 * the lamps. No company is named and no logo shown; the bus on the sign is drawn here. Places: src/bus-stops-plan.ts.
 */
import * as THREE from 'three';
import { Kind, OVER, ROOF, benchHalf, columns, nameAt, shelters, stops } from './bus-stops-plan';
import { device, once } from './device';
import { Pace } from './kit';
import { less } from './snow';
import { TILE, type Layer, type Tile } from './tile';
import { show } from './tiles';
import type { World } from './world';

const { ceil, cos, floor, max, min, sin } = Math;
const BLUE = 0x17559c, STEEL = 0x4a5054, LIGHT = 0xd3d7d7, WOOD = 0x9a6b42, WHITE = 0xffffff, BIN = 0x5c6366;

// ---- One picture: the names in four columns, below them the bus, a timetable and a white spot for everything that has only a colour.
const names = [...new Set(stops.map(s => s[0]))].sort(), ROWS = ceil(names.length / 4), WIDE = 256, HIGH = 60, FOOT = 124, ALL = ROWS * HIGH + FOOT;
/** Left, top, width, height in points. */
type Cell = [number, number, number, number];
const cellOf = (name: string): Cell => { const i = names.indexOf(name); return [i % 4 * WIDE, floor(i / 4) * HIGH, WIDE, HIGH]; };
const BUS: Cell = [2, ROWS * HIGH + 2, 120, 120], TABLE: Cell = [130, ROWS * HIGH + 2, 88, 120], SPOT: Cell = [250, ROWS * HIGH + 50, 0, 0];

/** Painted in ordinary memory (`willReadFrequently`): on the graphics card the canvas itself cost phones 25 MB and at times 150. */
function picture(): THREE.CanvasTexture {
  const k = max(0.75, device.paint), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = 1024 * k; c.height = ALL * k; g.scale(k, k);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, ALL); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#14171a';
  const line = (text: string, x: number, y: number, size: number) => { g.font = `600 ${size}px "Helvetica Neue", Arial, sans-serif`; const fit = min(1, (WIDE - 14) / g.measureText(text).width); g.save(); g.translate(x, y); g.scale(fit, max(fit, 0.8)); g.fillText(text, 0, 0); g.restore(); };
  for (const name of names) {
    const [x, y] = cellOf(name), cut = name.lastIndexOf(' ');
    if (cut > 0 && name.length > 11) { line(name.slice(0, cut), x + WIDE / 2, y + 17, 29); line(name.slice(cut + 1), x + WIDE / 2, y + 45, 29); } else line(name, x + WIDE / 2, y + 32, 46);
  }
  // A bus from the front, white on blue.
  const [x, y, w, h] = BUS, round = (a: number, b: number, l: number, m: number, r: number, color: string) => { g.fillStyle = color; g.beginPath(); g.roundRect(x + a, y + b, l, m, r); g.fill(); }, blue = '#17559c';
  g.fillStyle = blue; g.fillRect(x - 2, y - 2, w + 4, h + 4); round(24, 12, 72, 84, 12, '#fff'); round(30, 92, 14, 18, 4, '#fff'); round(76, 92, 14, 18, 4, '#fff'); round(12, 36, 8, 22, 3, '#fff'); round(100, 36, 8, 22, 3, '#fff');
  round(40, 18, 40, 9, 2, blue); round(31, 32, 58, 34, 4, blue); round(31, 76, 12, 10, 5, blue); round(77, 76, 12, 10, 5, blue);
  // Columns of times, too small to be read.
  const [a, b, l] = TABLE; g.fillStyle = '#f7f7f2'; g.fillRect(a, b, l, TABLE[3]); g.fillStyle = blue; g.fillRect(a, b, l, 15); g.fillStyle = '#555b60';
  for (let r = 0; r < 15; r++) for (let q = 0; q < 9; q++) if (q < 2 || (r * 7 + q * 5) % 11 < 8) g.fillRect(a + 6 + q * 9, b + 22 + r * 6.3, q ? 6 : 5, q ? 2 : 3.4);
  const t = once(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---- Shapes: boxes and boards in the frame of a thing, front along +z, as `rotation.y` turns it.
class Shape {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; index: number[] = []; private x = 0; private y = 0; private z = 0; private c = 1; private s = 0; private tint = new THREE.Color();
  constructor(private ox: number, private oz: number) {}
  stand(x: number, y: number, z: number, angle: number) { this.x = x - this.ox; this.y = y; this.z = z - this.oz; this.c = cos(angle); this.s = sin(angle); }
  /** Four corners, counter-clockwise from the front, from the left below. */
  face(p: number[][], n: number[], color: number, [l, t, w, h]: Cell = SPOT) {
    const { c, s } = this, first = this.pos.length / 3; this.tint.setHex(color);
    p.forEach(([u, v, d], i) => {
      this.pos.push(this.x + c * u + s * d, this.y + v, this.z - s * u + c * d); this.nor.push(c * n[0] + s * n[2], n[1], c * n[2] - s * n[0]);
      this.uv.push((l + (i === 1 || i === 2 ? w : 0)) / 1024, 1 - (t + (i < 2 ? h : 0)) / ALL); this.col.push(this.tint.r, this.tint.g, this.tint.b);
    });
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  /** Middle and size. `dry`: below a roof. Snow lies on whatever looks up, so its top looks a little to the front. */
  box(u: number, v: number, d: number, w: number, h: number, t: number, color: number, dry = false) {
    const [a, b, e, f, g, i] = [u - w / 2, u + w / 2, v - h / 2, v + h / 2, d - t / 2, d + t / 2];
    this.face([[a, e, i], [b, e, i], [b, f, i], [a, f, i]], [0, 0, 1], color); this.face([[b, e, g], [a, e, g], [a, f, g], [b, f, g]], [0, 0, -1], color);
    this.face([[b, e, i], [b, e, g], [b, f, g], [b, f, i]], [1, 0, 0], color); this.face([[a, e, g], [a, e, i], [a, f, i], [a, f, g]], [-1, 0, 0], color);
    this.face([[a, f, i], [b, f, i], [b, f, g], [a, f, g]], dry ? [0, 0.45, 0.893] : [0, 1, 0], color); this.face([[a, e, g], [b, e, g], [b, e, i], [a, e, i]], [0, -1, 0], color);
  }
  /** A picture on both sides of a board across the view, `t` thick. */
  both(u: number, v: number, w: number, h: number, t: number, cell: Cell, d = 0) {
    const a = u - w / 2, b = u + w / 2, e = v - h / 2, f = v + h / 2, i = d + t / 2 + 0.004, g = d - t / 2 - 0.004;
    this.face([[a, e, i], [b, e, i], [b, f, i], [a, f, i]], [0, 0, 1], WHITE, cell); this.face([[b, e, g], [a, e, g], [a, f, g], [b, f, g]], [0, 0, -1], WHITE, cell);
  }
  build(plain = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setIndex(new THREE.Uint16BufferAttribute(this.index, 1)); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor.flatMap((v, i) => i % 3 === 2 ? [v, 0] : [v]), v => Math.round(v * 127)), 4, true));
    if (!plain) { g.setAttribute('uv', new THREE.BufferAttribute(Uint16Array.from(this.uv, v => Math.round(v * 65535)), 2, true)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.col.flatMap((v, i) => i % 3 === 2 ? [v, 1] : [v]), v => Math.round(v * 255)), 4, true)); }
    return g;
  }
}

/** A post: sign and name look to those who come along the street, the timetable to the pavement. The front is the way of the bus. */
function post(s: Shape, name: string) {
  s.box(0, 0.94, 0, 0.07, 2.7, 0.07, STEEL); s.box(0, 2.64, 0, 0.84, 0.72, 0.045, BLUE);
  s.both(0, 2.8, 0.4, 0.4, 0.045, BUS); s.both(0, 2.435, 0.8, 0.8 * HIGH / WIDE + 0.03, 0.045, cellOf(name));
}
function timetable(s: Shape) { s.box(0, 1.35, 0, 0.5, 0.68, 0.075, STEEL); s.both(0, 1.35, 0.44, 0.6, 0.075, TABLE); }

/** Shelter or only its glass: back at -deep / 2. */
function shelter(s: Shape, glass: Shape, lamp: Shape, long: number, deep: number, kind: Kind, name: string) {
  const back = 0.05 - deep / 2, front = deep / 2 - 0.08, bays = max(2, Math.round(long / 1.35)), top = ROOF - 0.14, own = kind !== Kind.Screen, high = own ? top : 2.1, side = deep * 0.75;
  for (let i = 0; i <= bays; i++) {
    const u = (i / bays - 0.5) * (long - 0.07), foot = own ? 0.4 : 1.2; s.box(u, (high - foot) / 2, back, 0.06, high + foot, 0.06, STEEL, true);
    if (i < bays) { const w = long / bays - 0.08, m = u + (long - 0.07) / bays / 2; glass.face([[m - w / 2, 0.14, back], [m + w / 2, 0.14, back], [m + w / 2, 2.08, back], [m - w / 2, 2.08, back]], [0, 0, 1], WHITE); }
  }
  for (const y of [0.11, 2.1]) s.box(0, y, back, long - 0.02, 0.05, 0.05, STEEL, true);
  if (own) {
    s.box(0, ROOF - 0.05, 0, long + OVER * 2, 0.1, deep + OVER * 2, LIGHT); s.box(0, top - 0.03, front, long, 0.1, 0.07, STEEL, true);
    for (const e of [-1, 1]) {
      const u = e * (long / 2 - 0.035); s.box(u, (top - 0.4) / 2, front, 0.07, top + 0.4, 0.07, STEEL, true); s.box(u, top - 0.03, 0, 0.06, 0.08, deep - 0.1, STEEL, true);
      if (kind !== Kind.Shelter) continue;
      glass.face([[u, 0.14, back], [u, 0.14, back + side], [u, 2.08, back + side], [u, 2.08, back]], [-1, 0, 0], WHITE); s.box(u, 1.05, back + side, 0.05, 2.1, 0.05, STEEL, true);
    }
    // The name on the edge of the roof.
    const w = min(1.05, long - 0.6), h = w * HIGH / WIDE, d = deep / 2 + OVER + 0.02; s.box(0, ROOF - 0.05, d, w + 0.06, h + 0.05, 0.03, BLUE); s.both(0, ROOF - 0.05, w, h, 0.03, cellOf(name), d);
  }
  const half = benchHalf(long); for (const d of [0.13, 0.27, 0.41]) s.box(0, 0.46, back + d, half * 2, 0.04, 0.11, WOOD, true);
  for (const e of [-1, 1]) s.box(e * half * 0.75, 0.1, back + 0.26, 0.06, 0.7, 0.36, STEEL, true);
  s.box(long / 2 - 0.36, 0.52, back + 0.24, 0.3, 0.62, 0.28, BIN, true); s.box(long / 2 - 0.36, 0.1, back + 0.24, 0.07, 0.5, 0.07, STEEL, true);
  s.box(0.42 - long / 2, 1.42, back + 0.06, 0.56, 0.76, 0.05, STEEL, true); s.both(0.42 - long / 2, 1.42, 0.5, 0.68, 0.05, TABLE, back + 0.06);
  if (own) lamp.box(0, top - 0.05, 0, min(2.4, long * 0.6), 0.05, 0.09, WHITE);
}

export class BusStops implements Layer {
  readonly group = new THREE.Group(); private made = new Map<Tile, THREE.Mesh[]>();
  private material?: THREE.MeshStandardMaterial; private glass?: THREE.MeshStandardMaterial;
  constructor(private world: World, private lampGlow: THREE.Material) {}

  *attach(tile: Tile): Generator<void> {
    const pace = new Pace(), here = (x: number, z: number) => floor(x / TILE) === tile.i && floor(z / TILE) === tile.j, { world } = this;
    const s = new Shape(tile.cx, tile.cz), glass = new Shape(tile.cx, tile.cz), lamp = new Shape(tile.cx, tile.cz), ground = (x: number, z: number) => world.surface(x, z, world.terrain(x, z) + 0.5);
    for (const [name, x, z, heading] of stops) if (here(x, z)) { const y = ground(x, z); s.stand(x, y, z, heading); post(s, name); s.stand(x, y, z, heading - Math.PI / 2); timetable(s); yield* pace.rest(); }
    for (const [x, z, angle, long, deep, kind] of shelters) if (here(x, z)) {
      // Behind the pavement at the station the bank falls to the river: glass and bench there stand as high as the pavement before them.
      const y = kind === Kind.Screen ? max(ground(x, z), ground(x + sin(angle) * 1.9, z + cos(angle) * 1.9)) : ground(x, z); for (const p of [s, glass, lamp]) p.stand(x, y, z, angle);
      shelter(s, glass, lamp, long, deep, kind, nameAt(x, z)); yield* pace.rest(); }
    for (const [x, z, top] of columns) if (here(x, z)) { const y = ground(x, z) - 0.4; s.stand(x, y, z, 0); s.box(0, (top - y) / 2, 0, 0.16, top - y, 0.16, STEEL); }
    if (!s.pos.length) return;
    this.material ??= new THREE.MeshStandardMaterial({ map: picture(), vertexColors: true, roughness: 0.55 });
    this.glass ??= less(new THREE.MeshStandardMaterial({ color: 0xa9c0c2, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }), 0);
    const list: THREE.Mesh[] = []; this.made.set(tile, list);
    const add = (shape: Shape, material: THREE.Material, solid: boolean) => {
      if (!shape.pos.length) return; const m = new THREE.Mesh(shape.build(!solid), material); m.position.set(tile.cx, 0, tile.cz); m.updateMatrix(); m.matrixAutoUpdate = false; m.castShadow = solid; m.receiveShadow = solid; this.group.add(m); list.push(m); show(m);
    };
    add(s, this.material, true); add(glass, this.glass, false); add(lamp, this.lampGlow, false);
  }

  detach(tile: Tile) { for (const m of this.made.get(tile) ?? []) { this.group.remove(m); m.geometry.dispose(); } this.made.delete(tile); }
}
