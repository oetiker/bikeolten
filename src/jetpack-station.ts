/**
 * Where the jetpacks hang: two docks on the north gable of the Zementi. An invention, built as if by the town's works department: steel frame bolted to the
 * bricks between the two columns of windows, a clamp for each pack, a small roof with light, a landing square on the yard.
 * Drawn with the house (`station` in src/churches.ts); packs and lamps are meshes of their own (`stationExtras`), whose state outlives the tile.
 *
 * FOR THE FLIGHT: DOCKS, SQUARE, `setDock`, `dockState`; the places hold whether the tile is loaded or not.
 */
import * as THREE from 'three';
import { device } from './device';
import { Skin, flat, type Paint, type V3 } from './facade';
import type { Step } from './churches';
import { JETPACK, jetpackGeometry, jetpackMaterial } from './jetpack';
import { less } from './snow';
import { type Builder, type P2, paint, side } from './town-buildings';
import { G, HALF, HEADING, MIDDLE, NE, NW, SOCK, WIDE, at } from './zementi-plan';

/** Metres from the middle of the station to each dock; from the wall to the origin of the pack that hangs there. */
const APART = 1.15, HANG = 0.56;
/** Asphalt before the wall; the slab of the station lies a hand's breadth above. */
const FLOOR = G + 0.05;

export interface Dock {
  /** Origin of the hanging pack (see src/jetpack.ts); it looks to `heading`, away from the wall: rotation.y of its mesh. */
  x: number; y: number; z: number; heading: number;
  /** Where the middle of a person stands who wears the pack while it is still clamped; one step before it. */
  feet: { x: number; y: number; z: number }; front: { x: number; y: number; z: number };
}
/** Two docks; 0 is the western one, the right one for somebody who looks at the wall. */
export const DOCKS: readonly Dock[] = [-1, 1].map(e => {
  const t = MIDDLE + e * APART, p = at(t, HANG), f = at(t, HANG + JETPACK.back), q = at(t, HANG + 1.1);
  return { x: p[0], y: FLOOR + JETPACK.height, z: p[1], heading: HEADING, feet: { x: f[0], y: FLOOR, z: f[1] }, front: { x: q[0], y: FLOOR, z: q[1] } };
});
const SQUARE_OUT = 4.35;
/** Landing square: middle, height, half its side, heading of the side away from the wall. */
export const SQUARE = { x: at(MIDDLE, SQUARE_OUT)[0], y: G + 0.03, z: at(MIDDLE, SQUARE_OUT)[1], half: 1.8, heading: HEADING };

/** ready: green; away: red, the pack is out; busy: yellow, clamps open or close; off: dark, for blinking. */
export type Lamp = 'ready' | 'busy' | 'away' | 'off';
const COLOR: Record<Lamp, number> = { ready: 0x2fe06a, busy: 0xffb52e, away: 0xff3b30, off: 0x3a2a14 };
interface State { pack: boolean; lamp: Lamp }
const state: State[] = [{ pack: true, lamp: 'ready' }, { pack: true, lamp: 'ready' }], live: { pack: THREE.Mesh; lamp: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = [];
export const dockState = (i: number): Readonly<State> => state[i];
/** Shows or hides the pack of a dock and sets its lamp, which follows the pack if it is not named. Works while the tile is not loaded, too. */
export function setDock(i: number, pack: boolean, lamp: Lamp = pack ? 'ready' : 'away') { state[i] = { pack, lamp }; apply(i); }
const apply = (i: number) => { const l = live[i]; if (l) { l.pack.visible = state[i].pack; l.lamp.material.color.setHex(COLOR[state[i].lamp]); } };

/** Material of the street lamps, bright at night; without it (tests) the light stays off. */
let street: THREE.MeshStandardMaterial | undefined;
export const lightStation = (m: THREE.MeshStandardMaterial) => { street = m; };

const NORTH = side(NE, NW, G), MID = WIDE - MIDDLE, STEEL = paint(0x8f979a, Skin.Metal), GALV = paint(0xb0b6b8, Skin.Metal), RED = paint(0xb4262c, Skin.Paint), DARK = paint(0x2f3437, Skin.Smooth), BLACK = paint(0x1d1e20, Skin.Paint), YELLOW = paint(0xe9b51d, Skin.Paint), WHITE = paint(0xeeece6, Skin.Paint), CONCRETE = paint(0xb1aea6, Skin.Stone), PLATE = paint(0xc4c8c6, Skin.Smooth), GREY = paint(0x62666a, Skin.Plaster), RUBBER = paint(0x222325, Skin.Plaster), HOSE = paint(0xd9701f, Skin.Smooth), GLASS = paint(0xa9bcc0, Skin.Smooth);

/** Frame, back plates, clamps, hoses, roof. s: metres from the middle, to the west; v: above the asphalt; d: out from the wall. */
const frame: Step = b => {
  const m = b.main, f = NORTH, x = (s: number) => MID + s, box = (s0: number, s1: number, v0: number, v1: number, d0: number, d1: number, p: Paint, open = '', fine = false) => (fine ? b.fine : m).box(f, x(s0), x(s1), v0, v1, d0, d1, p, open);
  const P = (s: number, v: number, d: number): V3 => f.at(x(s), v, d);
  box(-HALF + 0.05, HALF - 0.05, -0.2, 0.05, 0, 1.55, { ...CONCRETE, skin: CONCRETE.skin + 16 }, 'b');
  // Uprights with foot plates and bolts, rails across.
  const posts = [-1.72, -0.62, 0.62, 1.72];
  for (const s of posts) { box(s - 0.045, s + 0.045, 0.05, 2.86, 0.06, 0.15, STEEL, 'b'); for (const v of [0.45, 1.6, 2.7]) { box(s - 0.09, s + 0.09, v - 0.09, v + 0.09, 0, 0.06, GALV, '', true); for (const [a, c] of [[-0.06, -0.06], [0.06, 0.06], [-0.06, 0.06], [0.06, -0.06]]) box(s + a - 0.012, s + a + 0.012, v + c - 0.012, v + c + 0.012, 0.06, 0.085, DARK, '', true); } }
  for (const v of [0.78, 2.12, 2.78]) box(-1.9, 1.9, v - 0.045, v + 0.045, 0.15, 0.21, STEEL);
  for (const e of [-APART, APART]) {
    // Back plate with an edge of warning, padded cradle below the tanks, two clamps that reach round them.
    box(e - 0.42, e + 0.42, 0.62, 2.06, 0.2, 0.235, PLATE); for (const [a, c] of [[-0.42, -0.36], [0.36, 0.42]]) for (let i = 0; i < 12; i++) { const v = 0.62 + i * 0.12, up = 0.06; b.fine.quad(f, [x(e + a), v, 0.238], [x(e + c), v + up, 0.238], [x(e + c), v + up + 0.06, 0.238], [x(e + a), v + 0.06, 0.238], YELLOW); }
    for (const [a, c] of [[-0.42, -0.36], [0.36, 0.42]]) b.fine.quad(f, [x(e + a), 0.62, 0.2365], [x(e + c), 0.62, 0.2365], [x(e + c), 2.06, 0.2365], [x(e + a), 2.06, 0.2365], BLACK);
    const y = FLOOR + JETPACK.height - G; for (const k of [-0.128, 0.128]) { box(e + k - 0.07, e + k + 0.07, y - 0.72, y - 0.66, 0.235, HANG - 0.07, GALV); box(e + k - 0.085, e + k + 0.085, y - 0.66, y - 0.645, 0.25, HANG - 0.06, RUBBER, 'b'); }
    for (const k of [-1, 1]) for (const v of [y - 0.47, y + 0.0]) { const q: V3[] = [[0.03, 0.235], [0.225, 0.3], [0.235, 0.43], [0.19, 0.475]].map(([a, d]) => P(e + k * a, v, d)); for (let i = 1; i < q.length; i++) m.beam(q[i - 1], q[i], 0.03, 0.055, [0, 1, 0], YELLOW); m.beam(P(e + k * 0.215, v, 0.36), P(e + k * 0.215, v, 0.45), 0.012, 0.075, [0, 1, 0], RUBBER); b.fine.box(f, x(e + k * 0.225 - 0.02), x(e + k * 0.225 + 0.02), v - 0.045, v + 0.045, 0.28, 0.32, BLACK); }
    // Filling hose from the pipe on the wall to the valve on top.
    b.fine.pipe([P(e - 0.5, 1.0, 0.17), P(e - 0.53, 1.25, 0.27), P(e - 0.47, 1.62, 0.3), P(e - 0.34, 1.86, 0.31), P(e - 0.2, 1.83, 0.36), P(e - 0.128, y + 0.16, HANG - 0.142)], 0.02, HOSE, 6); box(e - 0.56, e - 0.44, 0.88, 1.06, 0.12, 0.2, RED, '', true);
    // Box of the lamp above.
    box(e - 0.13, e + 0.13, 2.2, 2.46, 0.2, 0.3, GALV); box(e - 0.1, e + 0.1, 2.23, 2.43, 0.3, 0.31, BLACK, '', true);
  }
  b.fine.pipe([P(-1.95, 0.2, 0.1), P(-1.95, 0.96, 0.1), P(1.6, 0.96, 0.1)], 0.024, HOSE, 6); // main pipe
  // Roof: light glass on brackets, red edge like the entrance of the house, a strip of light below.
  const w = 2.1, hi = 3.12, lo = 2.94, out = 1.5; const top = [P(-w, hi, 0.03), P(w, hi, 0.03), P(w, lo, out), P(-w, lo, out)]; if (flat(top)[1] < 0) top.reverse(); m.face(top, flat(top), GLASS); m.face([...top].reverse().map(([a, y, c]): V3 => [a, y - 0.03, c]), flat([...top].reverse()), { ...GLASS, ao: 0.8 });
  box(-w - 0.03, w + 0.03, lo - 0.1, lo + 0.05, out, out + 0.05, RED); for (const s of [-w - 0.03, w]) { const q = [P(s, hi - 0.12, 0), P(s, lo - 0.1, out), P(s, lo + 0.05, out), P(s, hi + 0.03, 0)], o = q.map(([a, y, c]): V3 => [a + f.r[0] * 0.03, y, c + f.r[1] * 0.03]); m.face(q, [-f.r[0], 0, -f.r[1]], RED); m.face([...o].reverse(), [f.r[0], 0, f.r[1]], RED); }
  for (const s of posts) { m.beam(P(s, hi - 0.07, 0.1), P(s, lo - 0.06, out - 0.02), 0.05, 0.06, [0, 1, 0], STEEL); b.fine.pipe([P(s, 2.45, 0.12), P(s, 2.98, 1.0)], 0.016, STEEL, 5); }
  box(-1.7, 1.7, 2.86, 2.9, 0.86, 0.98, GALV);
};

/** Swept: 16 more than the skin, and no snow lies there (src/facade.ts). */
const swept = (p: Paint): Paint => ({ ...p, skin: p.skin + 16 });
/** Quad on the ground, in metres along the gable and out from the wall. */
const lie = (b: Builder, at4: P2[], up: number, p: Paint, m = b.main) => { const q = at4.map(([t, o]): V3 => { const [x, z] = at(t, o); return [x, G + up, z]; }); if (flat(q)[1] < 0) q.reverse(); m.face(q, [0, 1, 0], swept(p)); };
/** Landing square: dark, a border striped yellow and black, a white ring with the mark of a pack; footprints before each dock. */
const square: Step = b => {
  const h = SQUARE.half, n = h - 0.28, c = SQUARE_OUT, M = MIDDLE, put = (q: P2[], up: number, p: Paint, m = b.main) => lie(b, q.map(([a, o]): P2 => [M + a, c + o]), up, p, m);
  const edge: V3[] = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([a, o]) => { const [x, z] = at(M + a, c + o); return [x, G + 0.03, z]; }); for (let i = 0; i < 4; i++) { const p = edge[i], q = edge[(i + 1) % 4], w: V3[] = [[p[0], G - 0.15, p[2]], [q[0], G - 0.15, q[2]], q, p]; b.main.face(w, flat(w), BLACK); }
  put([[-h, -h], [h, -h], [h, h], [-h, h]], 0.03, BLACK); put([[-n, -n], [n, -n], [n, n], [-n, n]], 0.034, GREY);
  // Stripes at 45 degrees, cut at the edges of the border.
  const k = 9, step = 2 * h / k, wide = h - n; for (let i = 0; i < k; i++) { const a = -h + i * step, z = Math.min(a + step / 2, h); for (const turn of [0, 1, 2, 3]) { const q: P2[] = [[a, -h], [z, -h], [Math.min(z + wide, h), -n], [Math.min(a + wide, h), -n]]; put(q.map(([s, o]): P2 => turn === 0 ? [s, o] : turn === 1 ? [-o, s] : turn === 2 ? [-s, -o] : [o, -s]), 0.037, YELLOW); } }
  const N = 40, ring = (r0: number, r1: number, up: number, p: Paint) => { for (let i = 0; i < N; i++) { const [a, z] = [i, i + 1].map(j => j / N * 2 * Math.PI); put([[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1], [Math.cos(z) * r1, Math.sin(z) * r1], [Math.cos(z) * r0, Math.sin(z) * r0]], up, p); } }; ring(1.02, 1.17, 0.039, WHITE);
  for (const e of [-1, 1]) { const x0 = e * 0.3; put([[x0 - 0.16, -0.42], [x0 + 0.16, -0.42], [x0 + 0.16, 0.4], [x0 + 0.08, 0.52], [x0 - 0.08, 0.52], [x0 - 0.16, 0.4]].map(([a, o]): P2 => [a, -o]), 0.039, WHITE); put([[x0 - 0.12, 0.5], [x0 + 0.12, 0.5], [x0, 0.78]], 0.039, YELLOW); }  put([[-0.14, -0.12], [0.14, -0.12], [0.14, 0.12], [-0.14, 0.12]], 0.039, WHITE);
  for (const e of [-APART, APART]) for (const k2 of [-1, 1]) { const s = M + e + k2 * 0.11, o = HANG + JETPACK.back + 0.03; lie(b, [[s - 0.05, o - 0.13], [s + 0.05, o - 0.13], [s + 0.055, o + 0.1], [s + 0.02, o + 0.16], [s - 0.03, o + 0.16], [s - 0.055, o + 0.1]], 0.054, YELLOW, b.fine); }
};
/** Windsock on a white pole: rings of red and white, filled by a light wind from the west. */
const sock: Step = b => {
  const [x, z] = at(...SOCK), m = b.main, top = G + 4.6, n = 10, bands = 5, long = 1.7, lean = 0.42;
  b.lathe(x, z, [[0.16, G - 0.05], [0.16, G + 0.1], [0.045, G + 0.14], [0.035, top + 0.12], [0, top + 0.15]], 8, WHITE, 0, true);
  const ring = (k: number): V3[] => { const u = k / bands, d = 0.12 + u * long, r = 0.24 - 0.12 * u, y = top - 0.2 - u * long * lean * (0.7 + 0.5 * u); return Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return [x + d + Math.sin(a) * r * 0.35, y + Math.sin(a) * r, z + Math.cos(a) * r]; }); };
  for (let k = 0; k < bands; k++) { const p = ring(k), q = ring(k + 1); for (let i = 0; i < n; i++) { const j = (i + 1) % n, w = [p[i], q[i], q[j], p[j]], o = flat(w); m.face(w, o, k % 2 ? WHITE : RED); } }
  for (const i of [0, 5]) { const [a, y, c] = ring(0)[i]; b.fine.beam([x, y, z], [a, y, c], 0.02, 0.02, [0, 1, 0], STEEL); }
};
export const station: Step[] = [frame, square, sock];

/** The sign, painted: a person who takes off, "Jetpack", "5 Minuten". */
function board(): THREE.CanvasTexture {
  const W = 512, H = 384, k = Math.max(0.5, device.paint), c = document.createElement('canvas'); c.width = W * k; c.height = H * k; const g = c.getContext('2d')!; g.scale(k, k);
  g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, W, H); g.fillStyle = '#b4262c'; g.fillRect(0, 0, 190, H); g.strokeStyle = '#b4262c'; g.lineWidth = 12; g.strokeRect(6, 6, W - 12, H - 12);
  g.fillStyle = g.strokeStyle = '#f8f6f0'; g.lineCap = g.lineJoin = 'round';
  const line = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  g.beginPath(); g.arc(104, 88, 22, 0, 7); g.fill(); line(36, 104, 136, 104, 196); line(15, 114, 132, 146, 164, 164, 144); line(18, 98, 206, 88, 252, 70, 284); line(18, 112, 206, 122, 250, 112, 288); line(24, 60, 134, 60, 200); line(8, 60, 122, 60, 112, 86, 112);
  g.fillStyle = '#e9b51d'; g.beginPath(); g.moveTo(46, 218); g.lineTo(74, 218); g.lineTo(60, 282); g.fill(); g.fillStyle = '#f8f6f0'; line(7, 40, 318, 164, 318); line(7, 56, 336, 148, 336);
  g.fillStyle = '#23272a'; g.textBaseline = 'alphabetic'; g.font = '700 74px "Helvetica Neue", Helvetica, Arial, sans-serif'; g.fillText('Jetpack', 214, 168, 272); g.fillStyle = '#b4262c'; g.fillRect(214, 198, 268, 7); g.fillStyle = '#23272a'; g.font = '500 55px "Helvetica Neue", Helvetica, Arial, sans-serif'; g.fillText('5 Minuten', 214, 274, 272);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

let stuff: { sign: THREE.MeshStandardMaterial; glow: THREE.MeshBasicMaterial } | undefined;
/** Fades towards its rim, for the light that falls on wall and ground. */
function materials() {
  if (stuff) return stuff;
  const glow = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true, toneMapped: true });
  const sign = less(new THREE.MeshStandardMaterial({ map: board(), roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0 })); sign.emissiveMap = sign.map;
  return stuff = { glow, sign };
}

/** Packs, lamps, sign and light: meshes beside those of the house. Their geometry goes with the tile; the materials stay. */
export function stationExtras(): THREE.Object3D[] {
  const { sign, glow } = materials(), g = jetpackGeometry(device.kind !== 'full'), out: THREE.Object3D[] = [], f = NORTH, facing = Math.atan2(f.n[0], f.n[1]); live.length = 0;
  const place = <T extends THREE.Object3D>(o: T, s: number, v: number, d: number) => { o.position.set(...f.at(MID + s, v, d)); o.rotation.y = facing; out.push(o); return o; };
  DOCKS.forEach((d, i) => {
    const pack = new THREE.Mesh(i ? g.clone() : g, jetpackMaterial()); pack.position.set(d.x, d.y, d.z); pack.rotation.y = d.heading; pack.castShadow = pack.receiveShadow = true; pack.name = `jetpack-${i}`; out.push(pack);
    // Dock 0 is the western one: s counts to the west.
    const lamp = place(new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial()), i ? -APART : APART, 2.33, 0.31); live[i] = { pack, lamp }; apply(i);
  });
  const plate = place(new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.765), sign), 0, 1.72, 0.245); plate.receiveShadow = true;
  const tube = street && place(new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.03, 0.08), street), 0, 2.85, 0.92); if (tube) tube.name = 'station-light';
  // What the strip lights: a patch on the wall and one on the ground, only drawn at night.
  const soft = new THREE.BufferGeometry(), pos: number[] = [], col: number[] = [], index: number[] = [], sheet = (p: (u: number, v: number) => V3, bright: (u: number, v: number) => number) => { const n = 12, first = pos.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { pos.push(...p(i / n * 2 - 1, j / n)); const c = bright(i / n * 2 - 1, j / n); col.push(c, c, c); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = first + j * (n + 1) + i; index.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); } }, fall = (u: number) => Math.max(0, 1 - u * u) ** 1.5;
  sheet((u, v) => f.at(MID + u * 2.6, 0.02 + v * 2.95, 0.02), (u, v) => fall(u) * 0.55 * Math.sin(Math.min(1, v + 0.25) * Math.PI * 0.5) * (v < 1 ? 1 : 0)); sheet((u, v) => f.at(MID + u * 3.6, 0.062, 5.6 * v), (u, v) => fall(u) * (1 - v) ** 1.3 * 0.6);
  soft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); soft.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); soft.setIndex(index); const light = new THREE.Mesh(soft, glow); glow.side = THREE.DoubleSide; light.renderOrder = 3; out.push(light);
  plate.onBeforeRender = () => { const dark = Math.min(1, (street?.emissiveIntensity ?? 0) / 4); sign.emissiveIntensity = dark * 0.75; glow.opacity = dark * 0.5; jetpackMaterial().color.setScalar(1 + dark * 2.5); }; // the strip lights the packs, too
  return out;
}
/** The tile is gone: nothing left to switch. */
export function freeStation(list: THREE.Object3D[]) { if (live[0] && list.includes(live[0].pack)) { for (const l of live) l.lamp.material.dispose(); live.length = 0; } }
