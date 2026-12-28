/**
 * The Kantonsspital: entrance building with its far overhang, long ward block, low blocks by the river, two pavilions in the garden, the white
 * tower block and the car park with solar panels on its roof. Outlines and heights come from swissBUILDINGS3D; storeys, bays, panels, rings on
 * the roof and the overhang were measured in one aerial photo whose camera was solved against the survey (dev/photo, letter h), the entrance was
 * read by eye from a photo at eye level, and so was the name over the doors, the only lettering. Guessed, because no photo shows them: all fronts towards the north, the west side of the tower block,
 * the depth of the lobby, the decks of the car park behind the first posts.
 */
import * as THREE from 'three';
import { once } from './device';
import { type Paint, type V3, Mesher, Skin } from './facade';
import { grounds } from './hospital-grounds';
import { type Builder, type Model, type P2, rect, side, span, top } from './town-buildings';
import type { World } from './world';

/** Own copy: this file and town-buildings.ts import each other, so nothing of it can be used while the modules load. */
const paint = (color: number, skin = Skin.Plaster, ao = 1): Paint => ({ color, skin, ao });

const GREEN = [paint(0x567c79, Skin.Smooth), paint(0x4e7371, Skin.Smooth), paint(0x5e8580, Skin.Smooth)], FIN = paint(0xa9b6b6, Skin.Smooth), LEDGE = paint(0xdcdfdd, Skin.Smooth), PALE = paint(0xc3c8c8, Skin.Smooth),
  DARK = paint(0x1d2323, Skin.Paint), PLANTED = paint(0x6b6749, Skin.Stone), GRAVEL = paint(0x7b6257, Skin.Stone), RING = paint(0xe4e0d6, Skin.Paint), WHITE = paint(0xe9e8e3), CONCRETE = paint(0xb9b7b0, Skin.Stone), STEEL = paint(0xb7bcbd, Skin.Metal),
  UNDER = paint(0x2b3533, Skin.Smooth, 0.8), BLIND = paint(0xa8acb3, Skin.Smooth);

/** Rows of a front from the top down: heights above sea of the window bands, metres per bay, share of glass in a bay, start and end of the glass along the front. */
interface Rows { bands: P2[]; bay: number; glass: number; from?: number[]; to?: number; ledge?: number; panel?: number; /** Light strip instead of panels beside the windows. */ strip?: boolean }

/** A front of green panels between a and b with bands of windows; everything lies flat in the wall but the ledges and fins. */
function front(b: Builder, a: P2, c: P2, low: number, high: number, r: Rows) {
  const f = side(a, c, 0), l = span(a, c), { main, fine } = b, step = r.panel ?? 1.33, end = r.to ?? l - 0.7;
  const green = (s0: number, s1: number, v0: number, v1: number) => { if (v1 - v0 > 0.05 && s1 - s0 > 0.05) main.quad(f, [s0, v0, 0], [s1, v0, 0], [s1, v1, 0], [s0, v1, 0], GREEN[Math.round(v0 * 3 + s0) % 3]); };
  const bands = r.bands.filter(([v0]) => v0 > low - 0.5); let top = high;
  bands.forEach(([v0, v1], i) => {
    const s0 = r.from?.[i] ?? 0.7, n = Math.max(1, Math.round((end - s0) / r.bay)), w = (end - s0) / n;
    green(0, l, v1, top); if (r.strip) main.box(f, 0, s0, v0 - 0.4, v1, 0, 0.1, LEDGE); else green(0, s0, v0, v1); green(end, l, v0, v1);
    for (let k = 0; k < n; k++) {
      const p = s0 + k * w, q = p + w * (1 - r.glass);
      main.quad(f, [p, v0, 0], [q, v0, 0], [q, v1, 0], [p, v1, 0], PALE);
      // About every third blind is down, as on the photo.
      if ((k * 7 + i * 5 + Math.round(l)) % 11 < 4) main.quad(f, [q, v0, -0.04], [p + w, v0, -0.04], [p + w, v1, -0.04], [q, v1, -0.04], BLIND);
      else b.pane(f, rect(q, p + w, v0, v1), -0.04, { room: [w, v1 - v0 + 1, 5, 1.6] });
    }
    main.box(f, s0, end, v0 - (r.ledge ?? 0.12), v0, 0, 0.14, LEDGE);
    top = v0;
  });
  green(0, l, low, top);
  main.box(f, 0, l, high - 0.22, high + 0.12, -0.3, 0.12, LEDGE);
  for (let s = 0; s <= l + 0.01; s += l / Math.max(1, Math.round(l / step))) { // the light metal fins between the panels, broken by the bands
    let v = high - 0.22;
    bands.forEach(([v0, v1], i) => { const s0 = r.from?.[i] ?? 0.7; if ((r.strip || s >= s0) && s <= end) { fine.box(f, s - 0.035, s + 0.035, v1, v, 0, 0.08, FIN, 'tb'); v = v0 - (r.ledge ?? 0.12); } });
    if (v > low) fine.box(f, s - 0.035, s + 0.035, low, v, 0, 0.08, FIN, 'tb');
  }
}

/** Flat roof below a low parapet. */
function lid(b: Builder, ring: P2[], y: number, p: Paint) {
  const tri = THREE.ShapeUtils.triangulateShape(ring.map(q => new THREE.Vector2(q[0], q[1])), []);
  for (const t of tri) { const q = t.map(i => [ring[i][0], y, ring[i][1]] as V3), up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) > 0; b.main.face(up ? q : [q[0], q[2], q[1]], [0, 1, 0], p); }
}
/** Plain box on a roof: a hall for machines. */
function hall(b: Builder, ring: P2[], y0: number, y1: number, wall: Paint, roof: Paint) {
  ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length], f = side(a, c, 0); b.main.quad(f, [0, y0, 0], [span(a, c), y0, 0], [span(a, c), y1, 0], [0, y1, 0], wall); });
  lid(b, ring, y1 - 0.15, roof);
}
const down = (top: number, pitch: number, n: number, high: number, first: number): P2[] => Array.from({ length: n }, (_, i) => [top - first - high - i * pitch, top - first - i * pitch]);

// --- entrance building ----------------------------------------------------------------------

/** South-west corner; metres along the south side and away from it to the north. */
const A: P2 = [-52.1, -704.2], RX = 0.9903, RZ = 0.1391, at = (s: number, d: number): P2 => [A[0] + RX * s + RZ * d, A[1] + RZ * s - RX * d];
const LONG = 68.6, DEEP = 16.15, STEP = 7, BACK = 24.6, TOP = 413.7, UNDERSIDE = 405.6, OPEN = 13.2, GLASS = 12.3;
/** White rings on the roof: middle (metres along, metres north) and radius. */
const RINGS: [number, number, number][] = [[3.9, 6.2, 4.2], [12.1, 21.8, 4.3], [15.7, 16.6, 2.6], [16.8, 8.7, 6.2], [23.4, 22.8, 4.6], [31.6, 21.8, 2.7], [39.4, 19.9, 4.0], [23.1, 4.6, 2.5], [29.8, 9.1, 3.5], [34.6, 9.9, 2.2], [46.4, 13.8, 2.0], [43.0, 5.0, 4.2], [54.4, 9.1, 2.6], [53.9, 18.4, 6], [62.3, 6.6, 4.2]];

export function entrance(b: Builder) {
  const { main, fine } = b, g = b.ground(-55, -712) - 0.4;
  const rows: P2[] = [[410.75, 412.4], [407.5, 409.15], [404.35, 406], [400.9, 402.95]];
  // South side: the two upper rows run out over the overhang, below it the wall begins at 13.2 m.
  front(b, at(0, 0), at(LONG, 0), UNDERSIDE, TOP, { bands: rows.slice(0, 2), bay: 2.63, glass: 0.62, from: [1.1, 9.9] });
  front(b, at(OPEN, 0), at(LONG, 0), 397, UNDERSIDE, { bands: rows.slice(2), bay: 2.63, glass: 0.62, from: [5.5, 5.5] });
  // Front to the west: twelve panels and one long dark window band.
  const f = side(at(0, DEEP), at(0, 0), 0), W = DEEP / 12, band = [W, DEEP - W * 1.05];
  for (const [s0, s1, v0, v1, k] of [[0, DEEP, UNDERSIDE, 407.4, 0], [0, band[0], 407.4, 409.2, 1], [band[1], DEEP, 407.4, 409.2, 1], [0, DEEP, 409.2, 410.7, 2], [0, DEEP, 410.7, TOP, 0]]) main.quad(f, [s0, v0, 0], [s1, v0, 0], [s1, v1, 0], [s0, v1, 0], GREEN[k]);
  for (let i = 0; i < 4; i++) { const w = (band[1] - band[0]) / 4; b.pane(f, rect(band[0] + i * w + 0.05, band[0] + (i + 1) * w - 0.05, 407.45, 409.15), -0.25, { room: [8, 3, 6, 1] }); }
  main.box(f, band[0], band[1], 409.15, 409.4, -0.25, 0.12, FIN); main.box(f, band[0], band[1], 407.3, 407.45, -0.25, 0.1, FIN);
  for (let i = 0; i <= 12; i++) { const s = i * W; for (const [v0, v1] of i > 0 && i < 12 ? [[UNDERSIDE, 407.3], [409.4, TOP - 0.22]] : [[UNDERSIDE, TOP - 0.22]]) fine.box(f, s - 0.04, s + 0.04, v0, v1, 0, 0.1, FIN, 'tb'); }
  for (const v of [410.7]) fine.box(f, 0, DEEP, v - 0.02, v + 0.02, 0, 0.05, FIN);
  main.box(f, 0, DEEP, TOP - 0.22, TOP + 0.12, -0.3, 0.14, LEDGE); main.box(f, 0, DEEP, UNDERSIDE - 0.1, UNDERSIDE + 0.12, -0.2, 0.12, LEDGE);
  // Shoulder, back, and the underside of the overhang.
  front(b, at(STEP, DEEP), at(0, DEEP), UNDERSIDE, TOP, { bands: [], bay: 2.6, glass: 0.6 });
  front(b, at(LONG - 6, BACK), at(STEP, BACK), 399, TOP, { bands: rows, bay: 2.63, glass: 0.62 });
  front(b, at(STEP, BACK), at(STEP, GLASS), g, UNDERSIDE, { bands: [], bay: 2.6, glass: 0.6 });
  front(b, at(STEP, BACK), at(STEP, DEEP), UNDERSIDE, TOP, { bands: [], bay: 2.6, glass: 0.6 });
  const under = [at(0, 0), at(OPEN, 0), at(OPEN, DEEP), at(0, DEEP)].map(([x, z]): V3 => [x, UNDERSIDE, z]); main.face(under, [0, -1, 0], UNDER);
  // The lobby behind the glass: only its frame is drawn, the room and its lamps shine through (`hospitalLights`).
  const lobby = side(at(STEP, GLASS), at(STEP, 0), 0), flank = side(at(STEP, 0.3), at(OPEN, 0.3), 0), end = side(at(OPEN, 0.3), at(OPEN, 0), 0);
  main.quad(end, [0, g, 0], [0.3, g, 0], [0.3, UNDERSIDE, 0], [0, UNDERSIDE, 0], GREEN[0]);
  for (const [w, l, n] of [[lobby, GLASS, 6], [flank, OPEN - STEP, 3]] as const) {
    for (let i = 0; i <= n; i++) main.box(w, i * l / n - 0.05, i * l / n + 0.05, g, UNDERSIDE, -0.12, 0.05, DARK, 'tb');
    for (const v of [402.95, 404.3]) main.box(w, 0, l, v - 0.05, v + 0.05, -0.1, 0.04, DARK, 'lr');
  }
  for (let i = 0; i < 3; i++) b.pane(flank, rect(0.05 + i * 2.05, 2 + i * 2.05, g + 0.3, UNDERSIDE), -0.1, { room: [6, 6, 6, 1] });
  // Light portal with the sliding doors.
  const y = b.ground(at(5, 6)[0], at(5, 6)[1]);
  for (const [s0, s1, v0, v1] of [[1.6, 2, y - 0.3, y + 2.95], [8, 8.4, y - 0.3, y + 2.95], [1.6, 8.4, y + 2.95, y + 3.3]]) main.box(lobby, s0, s1, v0, v1, -0.1, 0.75, LEDGE);
  for (let i = 0; i < 4; i++) b.pane(lobby, rect(2 + i * 1.5 + 0.04, 3.5 + i * 1.5 - 0.04, y, y + 2.95), 0.1, { room: [7, 4, 6, 1.2] });
  // Roof with its white rings, and the skylight.
  lid(b, [at(0, 0), at(LONG, 0), at(LONG, 16), at(LONG - 6, BACK), at(STEP, BACK), at(STEP, DEEP), at(0, DEEP)], TOP - 0.35, GRAVEL);
  for (const [s, d, r] of RINGS) for (const [r0, r1] of [[r * 0.86, r], [r * 0.46, r * 0.6], [0, r * 0.1]]) {
    const n = 22, p = (k: number, q: number): V3 => { const [x, z] = at(s + q * Math.cos(k / n * 2 * Math.PI), d + q * Math.sin(k / n * 2 * Math.PI)); return [x, TOP - 0.14, z]; };
    if (!r0) { main.face(Array.from({ length: 8 }, (_, k) => p(k * n / 8, r1)), [0, 1, 0], RING); continue; }
    for (let k = 0; k < n; k++) main.face([p(k, r0), p(k, r1), p(k + 1, r1), p(k + 1, r0)], [0, 1, 0], RING);
  }
  hall(b, [at(28, 13.5), at(44, 13.5), at(44, 17), at(28, 17)], TOP - 0.4, TOP + 0.55, LEDGE, LEDGE);
  grounds(b);
}

/** What shines in the lobby by day and night: back wall, ceiling and the cube lamps, some of them outside below the overhang. */
export function hospitalLights(): THREE.Mesh {
  const m = new Mesher(), f = side(at(STEP, GLASS), at(STEP, 0), 0), tone = (c: number): Paint => ({ color: c, skin: 0 }), wall = tone(0x2f2817), g = 398.5;
  m.quad(f, [0, g, -5], [GLASS, g, -5], [GLASS, UNDERSIDE, -5], [0, UNDERSIDE, -5], wall);
  for (const s of [0, GLASS]) m.quad(f, [s, g, -5], [s, g, -0.2], [s, UNDERSIDE, -0.2], [s, UNDERSIDE, -5], tone(0x231e12));
  m.quad(f, [0, UNDERSIDE - 0.05, -5], [GLASS, UNDERSIDE - 0.05, -5], [GLASS, UNDERSIDE - 0.05, -0.2], [0, UNDERSIDE - 0.05, -0.2], tone(0x16140e));
  m.quad(f, [0, 400.02, -5], [GLASS, 400.02, -5], [GLASS, 400.02, -0.2], [0, 400.02, -0.2], tone(0x2a2721));
  for (let i = 0; i < 46; i++) { const s = 0.5 + (i * 7.31) % (GLASS - 1), d = -0.7 - (i * 2.77) % 3.8, v = 402.3 + (i * 1.13) % 2.7, r = 0.13 + (i % 3) * 0.03; m.box(f, s - r, s + r, v, v + 2 * r, d - r, d + r, tone(i % 4 ? 0xffe07a : 0xffd25a)); }
  for (let i = 0; i < 8; i++) { const s = 0.8 + (i * 4.9) % (GLASS + 2), d = 0.9 + (i * 2.3) % 5; m.box(f, s - 0.2, s + 0.2, UNDERSIDE - 0.75 - (i % 3) * 0.15, UNDERSIDE - 0.35 - (i % 3) * 0.15, d - 0.2, d + 0.2, tone(0xc9c7bd)); }
  // Tubes of light on the ceilings of the car park, seen through the gaps of its glass.
  for (const [a, c] of [[[-96.8, -608.1], [-151.5, -615.7]], [[-104.6, -551.8], [-96.8, -608.1]]] as [P2, P2][]) { const e = side(a, c, 0), l = span(a, c); for (const y of [403.9, 406.78, 409.75]) for (let s = 3; s < l; s += 5.2) m.box(e, s - 0.6, s + 0.6, y - 1.38, y - 1.3, -0.5, -0.4, tone(0xf4ead0)); }
  const geometry = m.build(), tint = geometry.getAttribute('tint') as THREE.BufferAttribute, out = new Float32Array(tint.count * 3), c = new THREE.Color();
  for (let i = 0; i < tint.count; i++) c.setRGB(tint.getX(i), tint.getY(i), tint.getZ(i), THREE.SRGBColorSpace).toArray(out, i * 3);
  for (const name of ['tint', 'cell', 'skin']) geometry.deleteAttribute(name);
  geometry.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

/** The name on the glass over the doors: plain light letters, 4.1 m long, flush with the right end of the portal. */
export function hospitalName(world: World): THREE.Mesh {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 176; g.font = '600 168px "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.fillText('Kantonsspital', 12, 132, 1000);
  const map = once(new THREE.CanvasTexture(c)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const f = side(at(STEP, GLASS), at(STEP, 0), 0), v = world.terrain(...at(5, 6)) + 3.42, geometry = new THREE.BufferGeometry(), q = [f.at(4.2, v, 0.12), f.at(8.4, v, 0.12), f.at(8.4, v + 0.722, 0.12), f.at(4.2, v + 0.722, 0.12)];
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(q.flat(), 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, color: 0xd8dcda, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
}

// --- ward block and the low blocks ------------------------------------------------------------

export function ward(b: Builder) {
  const south = down(421.1, 3.38, 7, 1.55, 2.35), wide = { bay: 3, glass: 0.66, ledge: 0.3 };
  // Southern part: seven storeys, light ledges below the windows.
  front(b, [14.7, -627.8], [27.3, -626.1], 393, 421.1, { bands: south, ...wide, from: Array(7).fill(9.2), ledge: 0.4, strip: true });
  front(b, [27.4, -627.6], [32.6, -627], 393, 421.1, { bands: south, bay: 1.6, glass: 0.8, ledge: 0.5, from: Array(7).fill(0.5) });
  front(b, [24.5, -698.6], [14.7, -627.8], 393, 421.1, { bands: south, ...wide });
  front(b, [32.6, -627], [44.5, -713.2], 393, 421.1, { bands: south, ...wide });
  lid(b, [[14.7, -627.8], [27.3, -626.1], [32.6, -627], [44.5, -713.2], [24.5, -698.6]], 420.8, PLANTED);
  hall(b, [[24.7, -637.3], [32.9, -636.2], [37.2, -667.8], [29, -668.9]], 420.8, 423.6, LEDGE, PLANTED);
  // Helicopter pad.
  const pad = side([27.6, -676.2], [36.6, -675], 421.05), red = paint(0xb8383a, Skin.Paint), white = paint(0xe8e6e2, Skin.Paint), tile = (s0: number, s1: number, d0: number, d1: number, p: Paint, v: number) => b.main.quad(pad, [s0, v, d1], [s1, v, d1], [s1, v, d0], [s0, v, d0], p);
  tile(-0.6, 9.6, -9.4, 0.6, CONCRETE, 0); tile(0, 9, -8.8, 0, white, 0.18); tile(3, 6, -8.8, 0, red, 0.36); tile(0, 9, -5.9, -2.9, red, 0.36);
  // Northern part and the link between both.
  const north = down(423.5, 3.38, 7, 1.55, 2.35);
  front(b, [24.8, -773.1], [14.7, -699.9], 393, 423.5, { bands: north, ...wide });
  front(b, [43.4, -705.1], [42.4, -768.3], 393, 423.5, { bands: north, ...wide });
  front(b, [42.4, -768.3], [24.8, -773.1], 393, 423.5, { bands: north, ...wide });
  front(b, [14.7, -699.9], [24.5, -698.5], 393, 423.5, { bands: north, bay: 2, glass: 0.7 });
  lid(b, [[24.8, -773.1], [14.7, -699.9], [24.5, -698.5], [43.4, -705.1], [42.4, -768.3]], 423.2, GRAVEL);
  hall(b, [[25.5, -714.8], [31.9, -713.9], [40.7, -764.2], [32.4, -765.4]], 423.2, 426.4, LEDGE, GRAVEL);
  hall(b, [[24.4, -698.5], [42.1, -696.1], [43.4, -705.1], [25.7, -707.5]], 420.8, 424.4, GREEN[1], CONCRETE); hall(b, [[33.7, -706.1], [42.3, -704.9], [43, -710], [34.4, -711.2]], 423, 426.1, GREEN[1], CONCRETE);
  // Low blocks: one with machines on its roof, the higher one mostly closed towards the top.
  const low: P2[] = [[403.9, 405.5], [400.4, 402], [396.9, 398.5]], tall: P2[] = [[404.6, 406.1], [401.2, 402.7], [397.8, 399.3]];
  front(b, [48.2, -635.3], [58.6, -633.8], 392, 407.7, { bands: low, ...wide }); front(b, [59.9, -720.2], [48.2, -635.3], 392, 407.7, { bands: low, ...wide }); front(b, [70.3, -718.7], [59.9, -720.2], 392, 407.7, { bands: low, ...wide });
  lid(b, [[48.2, -635.3], [58.6, -633.8], [70.3, -718.7], [59.9, -720.2]], 407.4, PLANTED);
  front(b, [58.1, -639.2], [74.5, -636.9], 392, 412, { bands: tall, ...wide, ledge: 1 }); front(b, [74.5, -636.9], [84.2, -707.7], 392, 412, { bands: tall, ...wide }); front(b, [84.2, -707.7], [67.8, -710], 392, 412, { bands: tall, ...wide }); front(b, [67.8, -710], [58.1, -639.2], 407, 412, { bands: [], ...wide });
  lid(b, [[58.1, -639.2], [74.5, -636.9], [84.2, -707.7], [67.8, -710]], 411.7, PLANTED);
  const cool = side([53.6, -652], [61.6, -711], 407.5); for (let i = 0; i < 2; i++) b.main.box(cool, 8 + i * 17, 21 + i * 17, 0.5, 2.1, -1.6, 1.6, LEDGE);
  // One storey between wards and entrance.
  hall(b, [[4.5, -721], [13.2, -720.1], [23.5, -763.6], [10.6, -765.4]], 393, 400.5, DARK, CONCRETE);
}

/**
 * The wards for device `safe`: walls with plain bands of windows. The tiles cannot draw them there, because the survey has the long walls of the southern part 9 m
 * inside its roof: seen from the air the roof would hang in the open.
 */
export function wardLight(b: Builder, model: Model) {
  const south = down(421.1, 3.38, 7, 1.55, 2.35), north = down(423.5, 3.38, 7, 1.55, 2.35), low: P2[] = [[403.9, 405.5], [400.4, 402], [396.9, 398.5]], tall: P2[] = [[404.6, 406.1], [401.2, 402.7], [397.8, 399.3]];
  const parts: [P2[], number, P2[]][] = [[[[24.5, -698.6], [14.7, -627.8], [27.3, -626.1], [32.6, -627], [44.5, -713.2]], 421.1, south], [[[43.4, -705.1], [42.4, -768.3], [24.8, -773.1], [14.7, -699.9], [24.5, -698.5]], 423.5, north],
    [[[70.3, -718.7], [59.9, -720.2], [48.2, -635.3], [58.6, -633.8]], 407.7, low], [[[58.1, -639.2], [74.5, -636.9], [84.2, -707.7], [67.8, -710]], 412, tall]];
  for (const [line, high, bands] of parts) for (let i = 1; i < line.length; i++) {
    const f = side(line[i - 1], line[i], 0), l = span(line[i - 1], line[i]); b.main.quad(f, [0, 392, 0], [l, 392, 0], [l, high, 0], [0, high, 0], GREEN[1]);
    for (const [v0, v1] of bands) { b.pane(f, rect(0.6, l - 0.6, v0, v1), 0.05); b.main.quad(f, [0.6, v0 - 0.4, 0.05], [l - 0.6, v0 - 0.4, 0.05], [l - 0.6, v0, 0.05], [0.6, v0, 0.05], LEDGE); }
  }
  b.keep(model.walls, LEDGE, t => top(t) > 412.5 && Math.min(t[0][1], t[1][1], t[2][1]) > 400); b.keep(model.roofs, PLANTED, () => true);
}

/** The link between the wards and the low blocks, with round roof lights. */
export function link(b: Builder) {
  const bands: P2[] = [[403.4, 405], [400, 401.6], [396.6, 398.2]], ring: P2[] = [[39.4, -685.2], [54.8, -683.1], [59.2, -714.9], [43.8, -717]];
  front(b, ring[0], ring[1], 392, 406.8, { bands, bay: 2.8, glass: 0.7, ledge: 0.3 }); front(b, ring[2], ring[3], 392, 406.8, { bands, bay: 2.8, glass: 0.7, ledge: 0.3 });
  lid(b, ring, 406.5, PLANTED);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) b.lathe(44 + k * 3.7 + i * 0.6, -688.5 - i * 4.4 + k * 0.5, [[0.75, 406.4], [0.75, 407], [0, 407.15]], 10, LEDGE);
}

/** Green pavilion with two storeys above a basement, and the low black one with a wide roof. */
export function pavilion(b: Builder) {
  const c: P2[] = [[-86.5, -643.4], [-45.4, -637.9], [-43.1, -655.7], [-84.2, -661.2]], bands: P2[] = [[403.9, 405.65], [400.6, 402.2]], rows = { bands, bay: 3.12, glass: 0.8 };
  const g = Math.min(b.foot(c[0], c[1]), b.foot(c[2], c[3])) - 0.5;
  front(b, c[0], c[1], g, 407.3, rows); front(b, c[1], c[2], g, 407.3, { bands: [], bay: 3, glass: 0.8 }); front(b, c[2], c[3], g, 407.3, rows); front(b, c[3], c[0], g, 407.3, { bands: [], bay: 3, glass: 0.8 });
  const f = side(c[0], c[1], 0); for (let i = 0; i < 12; i++) { const s = 1.2 + i * 3.3; b.pane(f, rect(s, s + 2.3, 397.75, 398.7), 0.03, {}); b.main.box(f, s - 0.7, s - 0.1, 397.5, 398.8, 0, 0.1, LEDGE); }
  lid(b, c, 407, GRAVEL); hall(b, [[-56.5, -647.3], [-49.6, -646.3], [-48.6, -653.7], [-55.5, -654.6]], 407, 409.7, PALE, PLANTED); hall(b, [[-95.2, -649.5], [-85.9, -648.3], [-84.8, -656.3], [-94.1, -657.5]], 396, 404.5, GREEN[1], CONCRETE);
}

export function blackPavilion(b: Builder) {
  const ring: P2[] = [[-37.9, -654.3], [-14.2, -651.4], [-10, -686.1], [-18.4, -687.1], [-17.8, -692.3], [-33.9, -694.2]];
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], f = side(a, c, 0), l = span(a, c), n = Math.max(1, Math.round(l / 2.4)), g = b.foot(a, c) - 0.4;
    b.main.quad(f, [0, g, -0.5], [l, g, -0.5], [l, 403, -0.5], [0, 403, -0.5], DARK);
    for (let k = 0; k < n; k++) b.pane(f, rect(k * l / n + 0.06, (k + 1) * l / n - 0.06, g + 0.5, 402.9), -0.45, { room: [6, 4, 7, 1] });
    b.main.box(f, 0, l, 403, 404.4, -0.6, 0, paint(0x5d6466, Skin.Smooth)); b.main.box(f, 0, l, 404.4, 404.6, -0.35, 0.08, LEDGE);
  });
  lid(b, ring, 404.2, PLANTED); hall(b, [[-28.5, -665.7], [-20.3, -664.6], [-18.4, -678.7], [-26.6, -679.8]], 404.1, 406.2, LEDGE, GRAVEL);
}

// --- tower block ------------------------------------------------------------------------------

/** White tower block: fourteen storeys of 2.7 m over a set-back ground floor; loggias to the south, stepped bays on the long sides. */
export function tower(b: Builder) {
  const { main } = b, low = 403.9, high = 442.2, N = 14, pitch = (441.3 - low) / N, grey = paint(0xa9b1b0), pale = paint(0xd6d9d8);
  const A: P2 = [-98.4, -739.4], B: P2 = [-84.4, -737.5], f = side(A, B, 0), l = span(A, B), room = { room: [3.4, 2.6, 4, 1.2] as [number, number, number, number] };
  // South: a white grid, four loggias on each storey.
  const m = 0.45, w = (l - m) / 4;
  main.quad(f, [0, low, -1.5], [l, low, -1.5], [l, high, -1.5], [0, high, -1.5], pale);
  for (let i = 0; i <= 4; i++) main.box(f, i * w, i * w + (i % 4 ? 0.22 : m), low, high, -1.5, 0, WHITE, 'tb');
  for (let k = 0; k <= N; k++) main.box(f, 0, l, low + k * pitch - 0.25, low + k * pitch + (k < N ? 0.95 : 0.9), -0.14, 0.01, WHITE);
  for (let k = 0; k < N; k++) { main.quad(f, [0, low + k * pitch, -0.1], [l, low + k * pitch, -0.1], [l, low + k * pitch, -1.5], [0, low + k * pitch, -1.5], pale); for (let i = 0; i < 4; i++) b.pane(f, rect(i * w + 0.35, (i + 1) * w - 0.1, low + k * pitch + 0.15, low + (k + 1) * pitch - 0.4), -1.42, room); }
  // Long sides: closed part, a dark joint, then bays that step back; windows turn with the bays.
  const east: P2[] = [B, [-83.3, -745.5], [-82.4, -745.1], [-80.4, -748.6], [-81.6, -749.4], [-80, -751.9], [-81.1, -752.6], [-79.6, -755], [-80.5, -755.8], [-79.1, -758.4], [-80.1, -759.1], [-78.7, -761.7], [-80.5, -763], [-95.6, -765]];
  const west: P2[] = [[-95.6, -765], [-97.6, -764.3], [-96.8, -761.3], [-98.1, -761], [-97.1, -758.1], [-98.5, -757.9], [-97.4, -754.8], [-98.9, -754.5], [-97.9, -751.5], [-99.4, -751.2], [-97.8, -747.3], A];
  for (const line of [east, west]) for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i], q = line[i + 1], e = side(p, q, 0), s = span(p, q), bay = s > 2.4 && s < 5, north = s > 12;
    main.quad(e, [0, low, 0], [s, low, 0], [s, high, 0], [0, high, 0], bay || north ? pale : s < 2.4 ? WHITE : grey);
    if (bay) for (let k = 0; k < N; k++) {
      const v = low + k * pitch;
      if ((k * 5 + i * 3) % 7 < 2) main.quad(e, [0.3, v + 0.95, 0.03], [s - 0.3, v + 0.95, 0.03], [s - 0.3, v + 2.3, 0.03], [0.3, v + 2.3, 0.03], WHITE); // blind down
      else b.pane(e, rect(0.3, s - 0.3, v + 0.95, v + 2.3), 0.03, room);
      b.fine.box(e, s / 2 - 0.04, s / 2 + 0.04, v + 0.95, v + 2.3, 0.03, 0.07, WHITE, 'tb');
    }
    if (north) for (let k = 0; k < N; k++) for (const c of [3, 7.5, 12]) b.pane(e, rect(c - 0.7, c + 0.7, low + k * pitch + 0.95, low + k * pitch + 2.3), 0.03, room);
  }
  const ring = [A, ...east, ...west.slice(1, -1)], g = Math.min(...ring.map(([x, z]) => b.ground(x, z))) - 0.3;
  lid(b, ring, high - 0.2, CONCRETE);
  main.face([A, B, [-80.5, -763] as P2, [-95.6, -765] as P2].map(([x, z]): V3 => [x, low, z]), [0, -1, 0], pale);
  // Ground floor: set back between white posts.
  const core: P2[] = [[-96.6, -737.9 - 3.5], [-86.6, -736.6 - 3.5], [-83.6, -760.5], [-93.6, -761.8]];
  core.forEach((a, i) => { const c = core[(i + 1) % 4], e = side(a, c, 0), s = span(a, c), n = Math.round(s / 3.2); main.quad(e, [0, g, 0], [s, g, 0], [s, low, 0], [0, low, 0], paint(0x6d7375, Skin.Smooth)); for (let k = 0; k < n; k++) if (k % 3 < 2) b.pane(e, rect(k * s / n + 0.2, (k + 1) * s / n - 0.2, g + 0.6, low - 0.5), 0.04, room); });
  for (const [a, c] of [[A, B], [B, [-80.5, -763]], [[-95.6, -765], A]] as [P2, P2][]) { const e = side(a, c, 0), s = span(a, c), n = Math.round(s / 3.6); for (let k = 0; k <= n; k++) { const t = Math.min(s - 0.45, k * s / n); main.box(e, t, t + 0.4, g, low, -0.9, -0.5, WHITE, 'tb'); } }
  hall(b, [[-94, -745.1], [-87, -744.2], [-84.2, -765.2], [-91.2, -766.1]], high - 0.2, 444.7, pale, CONCRETE);
}

// --- car park -----------------------------------------------------------------------------------

/** Bands between the storeys, measured at eye level (camera p): height above sea of their lower edge. */
const DECKS = [401.05, 403.9, 406.78, 409.75];
const INSIDE = paint(0x23282a, Skin.Paint), MILK = paint(0xc2cdca, Skin.Smooth), VEIL = [paint(0x8d9797, Skin.Smooth), paint(0x858f90, Skin.Smooth), paint(0x949e9c, Skin.Smooth)], BAND = paint(0xe3e5e2, Skin.Smooth);
/** Walls inside that shine through the glass: storey, metres along the front from the north-east corner, colour of the glass before them, colour in the gaps. */
const SHINE: [number, number, number, Paint, Paint][] = [[3, 7, 8.2, paint(0xa9a24a, Skin.Smooth), paint(0xd6bd12)], [2, 7, 8.2, paint(0xb07a5e, Skin.Smooth), paint(0xd9682a)], [1, 3.6, 4.8, paint(0x9a5d60, Skin.Smooth), paint(0xb52a30)], [0, 2.6, 4.8, paint(0x736a80, Skin.Smooth), paint(0x4d2a66)],
  [3, 50.5, 53, paint(0xa9a24a, Skin.Smooth), paint(0xd6bd12)], [2, 50.5, 53, paint(0xb07a5e, Skin.Smooth), paint(0xd9682a)]];

/** Four storeys, dark inside, behind upright strips of milky glass with narrow gaps, light bands between them; the whole roof covered with rows of solar panels. */
export function carPark(b: Builder) {
  const c: P2[] = [[-159.4, -559.5], [-104.6, -551.8], [-96.8, -608.1], [-151.5, -615.7]], { main, fine } = b, DOOR: P2 = [4.9, 17.05], HEAD = 402.45;
  c.forEach((a, i) => {
    const e = c[(i + 1) % 4], f = side(a, e, 0), l = span(a, e), north = i === 2, ground = (s: number) => { const p = f.at(s, 0, 0.3); return b.ground(p[0], p[2]); }, low = b.foot(a, e) - 0.3;
    for (let k = 0; k < 4; k++) {
      const v0 = k ? DECKS[k - 1] + 0.14 : low, v1 = DECKS[k], lintel = v1 - 1.2, parts: P2[] = north && k < 2 ? [[0, DOOR[0]], [DOOR[1], l]] : [[0, l]];
      for (const [s0, s1] of parts) {
        const n = Math.round((s1 - s0) / 5.2), w = (s1 - s0) / n;
        main.quad(f, [s0, lintel, 0], [s1, lintel, 0], [s1, v1, 0], [s0, v1, 0], MILK); main.box(f, s0, s1, v1, v1 + 0.14, -0.2, 0.12, BAND);
        for (let j = 0; j < n; j++) { main.box(f, s0 + (j + 0.5) * w - 0.2, s0 + (j + 0.5) * w + 0.2, v0, lintel, -0.6, -0.2, CONCRETE, 'lr'); }
        main.quad(f, [s0, v0, -0.62], [s1, v0, -0.62], [s1, lintel, -0.62], [s0, lintel, -0.62], INSIDE); main.quad(f, [s0, lintel, -0.62], [s1, lintel, -0.62], [s1, lintel, 0], [s0, lintel, 0], INSIDE);
        if (k) main.box(f, s0, s1, v0 + 0.55, v0 + 0.85, -0.15, -0.08, paint(0xb4c0bf, Skin.Smooth)); // crash rail behind the glass
        const m = Math.round((s1 - s0) / 0.37), u = (s1 - s0) / m;
        for (let j = 0; j < m; j++) {
          const s = s0 + j * u, y = k ? v0 : Math.max(low, ground(s) + 0.04), hue = north ? SHINE.find(q => q[0] === k && s >= q[1] && s < q[2]) : undefined; if (lintel - y < 0.15) continue;
          fine.quad(f, [s, y, 0.02], [s + u - 0.07, y, 0.02], [s + u - 0.07, v1, 0.02], [s, v1, 0.02], hue ? hue[3] : VEIL[(j * 7 + k) % 3]); fine.box(f, s, s + u - 0.07, lintel, v1, 0.02, 0.05, MILK, 'lr');
          if (hue) fine.quad(f, [s, y, -0.07], [s + u, y, -0.07], [s + u, lintel, -0.07], [s, lintel, -0.07], hue[4]);
        }
      }
      if (north && k === 1) { main.quad(f, [DOOR[0], HEAD, 0], [DOOR[1], HEAD, 0], [DOOR[1], v1, 0], [DOOR[0], v1, 0], MILK); main.box(f, DOOR[0], DOOR[1], v1, v1 + 0.14, -0.2, 0.12, BAND); for (let j = 0; j < 33; j++) fine.box(f, DOOR[0] + j * 0.37, DOOR[0] + j * 0.37 + 0.3, HEAD, v1, 0, 0.04, MILK, 'lr'); }
    }
    main.box(f, 0, l, 409.89, 410.05, -0.5, 0.14, BAND);
    if (!north) return;
    // Entrance for people: concrete frame, lift, and a wall of blue glass with the pattern of a town seen from above (no lettering).
    const g = b.ground(-107.7, -610) - 0.05, [d0, d1] = DOOR, wall = paint(0xb4b2aa, Skin.Stone), blue = [paint(0x2f93c4, Skin.Smooth), paint(0x1b5c8a, Skin.Smooth), paint(0x144468, Skin.Smooth)], rnd = (k: number) => Math.abs(Math.sin(k * 91.7) * 4375.85) % 1;
    main.quad(f, [d0, g, -3], [d1, g, -3], [d1, HEAD, -3], [d0, HEAD, -3], paint(0xa9a69e, Skin.Stone, 0.75)); main.box(f, d0, d0 + 0.45, g - 0.4, HEAD, -3, 0.45, wall); main.box(f, d1 - 0.35, d1, g - 0.4, HEAD, -3, 0.45, wall);
    main.box(f, d0, d1, HEAD - 0.32, HEAD, -3, 0.45, wall); main.quad(f, [d0, g + 0.06, 0.4], [d1, g + 0.06, 0.4], [d1, g + 0.06, -3], [d0, g + 0.06, -3], paint(0x9c9a94, Skin.Stone, 0.85));
    b.pane(f, rect(7, 8.3, g + 0.1, g + 2.4), -2.95, {}); main.quad(f, [8.6, g + 0.1, 0.05], [12.8, g + 0.1, 0.05], [12.8, HEAD - 0.34, 0.05], [8.6, HEAD - 0.34, 0.05], blue[0]);
    for (let k = 0; k < 70; k++) { const s = 8.7 + rnd(k) * 3.7, v = g + 0.2 + rnd(k + 100) * 2.1, w = 0.09 + rnd(k + 200) * 0.14, h = 0.06 + rnd(k + 300) * 0.1, t = 0.4; fine.quad(f, [s, v, 0.065], [s + w, v + w * t, 0.065], [s + w - h * t, v + w * t + h, 0.065], [s - h * t, v + h, 0.065], blue[1 + k % 2]); }
  });
  lid(b, c, 409.8, paint(0x7c7a70, Skin.Stone));
  const roof = side(c[0], c[1], 409.85), L = span(c[0], c[1]), D = span(c[1], c[2]), panel = paint(0x2a3a55, Skin.Smooth), rows = 30;
  for (let i = 0; i < rows; i++) { const d = -(0.9 + i * (D - 1.8) / rows); main.quad(roof, [0.8, 0.12, d], [L - 0.8, 0.12, d], [L - 0.8, 0.42, d - 1.35], [0.8, 0.42, d - 1.35], panel); for (let s = 4; s < L - 1; s += 3.6) fine.quad(roof, [s, 0.16, d], [s + 0.12, 0.16, d], [s + 0.12, 0.46, d - 1.35], [s, 0.46, d - 1.35], STEEL); }
}
