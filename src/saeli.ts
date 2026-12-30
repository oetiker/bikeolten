/** The picture of the playground of the Saelischulhaus: its ground as src/ground.ts draws it, wood and steel in one mesh, ropes and nets in another, the sails. Places and heights are in src/saeli-plan.ts. */
import * as THREE from 'three';
import { device } from './device';
import { random } from './kit';
import { curve } from './pumptrack-plan';
import { BENCHES, DECKS, DOTS, HAMMOCKS, JUMP, JUMPS, LOGS, MAST, NET, NETS, POSTS, ROPES, SAILS, SWAYS } from './saeli-numbers';
import { FRAME, REACH, WALL, WALL_TOP, playFloor, playMesh, playPicture } from './saeli-plan';
import { current, onSeason } from './season';
import { less } from './snow';
import type { Tile } from './tile';

type P3 = [x: number, y: number, z: number];
const { sin, cos, hypot, max, min, sqrt, PI } = Math;

/** The mesh of the ground, measured from the middle of its tile. */
export function playGeometry(tile: Tile): THREE.BufferGeometry {
  const { points, index } = playMesh(device.kind === 'full' ? 4 : 3), pos = new Float32Array(points.length * 3), g = new THREE.BufferGeometry();
  points.forEach(([x, y, z], i) => pos.set([x - tile.cx, y, z - tile.cz], i * 3));
  const high = (x: number, z: number, y: number) => playFloor(x, z) ?? y, nor = new Int8Array(points.length * 4);
  points.forEach(([x, y, z], i) => { const e = 0.2, a = high(x - e, z, y) - high(x + e, z, y), b = high(x, z - e, y) - high(x, z + e, y), l = 127 / hypot(a, 2 * e, b); nor.set([a * l, 2 * e * l, b * l], i * 4); });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1)); return g;
}

/** Uniforms of the variant PLAY of the ground's shader. */
export const playPlan = { playMap: { value: null as THREE.Texture | null } };
let picture: ReturnType<typeof playPicture> | undefined;
export function openPlay(): THREE.Texture {
  const f = picture ??= playPicture(0.2), t = new THREE.DataTexture(f.data, f.width, f.height); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return playPlan.playMap.value = t;
}
export function closePlay() { playPlan.playMap.value?.dispose(); playPlan.playMap.value = null; }

const f = (v: number) => v.toFixed(3), [X, Z, W, H] = FRAME.map(v => v.toFixed(1)), circles = DOTS.flatMap(([r, list]) => list.map(([x, z]) => [x, z, r])), feet = POSTS.filter((_, i) => i < 21 || i > 36);
const array = (name: string, list: number[][]) => `const vec3 ${name}[${list.length}] = vec3[](${list.map(v => `vec3(${v.map(f).join(',')})`).join(',')});`;
export const PLAY_PARS = `uniform sampler2D playMap; ${array('DOT', circles)} ${array('JUMP', JUMPS.map(([x, z]) => [x, z, JUMP]))} ${array('FOOT', feet.map(([x, z]) => [x, z, 0.3]))}
  float nearest(vec2 p, vec3 c){ return c.z - length(p - c.xy); }`;
/** Which surface: grass and path as the masks of the tile say, over them the areas. */
export const PLAY_KIND = /* glsl */`
  vec2 where_ = (p - vec2(${X}, ${Z})) / vec2(${W}, ${H}); vec4 far_ = (textureGrad(playMap, where_, dpx / vec2(${W}, ${H}), dpy / vec2(${W}, ${H})) - .5) * ${(2 * REACH).toFixed(1)};
  float soft = max(px * .7, .008), rag = (noise(p * 5.) - .5) * .3 + (noise(p * 17.) - .5) * .14, rim = max(far_.r, max(far_.g, far_.b));
  float chips = smoothstep(-soft - .05, soft + .05, far_.r + rag * .35), hill = smoothstep(-soft, soft, far_.g), sunny = smoothstep(-soft, soft, far_.b), laid = max(chips, max(hill, sunny));
  photo = mix(photo, vec3(.17, .235, .1), smoothstep(-1.5, -.6, rim)); a *= 1. - laid; b *= 1. - laid; raw = 0.;`;
/** What the areas look like. */
export const PLAY_COLOUR = /* glsl */`
  float bare = max(smoothstep(-.42, -.12, rim + rag * 1.5), smoothstep(-.3, .35, far_.a + rag * 1.6) * .8) * (1. - laid) * (1. - a.g);
  col = mix(col, vec3(.23, .165, .11) * (1. + n1 * .6 * fine + n2 * .4 * mid), bare * .9);
  col *= 1. - .4 * smoothstep(-.09, -.01, max(far_.g, far_.b)) * (1. - laid) * fine; // the rubber is a hand thick
  if (chips > .002) { // shreds of wood, each lying its own way
    vec2 q = p * 11.; vec2 c = floor(q); float turn_ = hash(c) * 6.283, tone = hash(c + 31.); vec2 o = fract(q) - .5, d = vec2(cos(turn_), sin(turn_)); float shred = smoothstep(.2, .1, abs(dot(o, vec2(-d.y, d.x)))) * smoothstep(.5, .4, abs(dot(o, d)));
    vec3 wood = vec3(.64, .44, .26) * (1. + n2 * .3 * mid + n3 * .25); wood *= mix(1., mix(.72, .8 + tone * .6, shred), fine);
    col = mix(col, wood, chips); }
  float grain = 1. + (noise(p * 70.) - .5) * .3 * fine + n1 * .05 * fine;
  if (hill > .002) { float worn = noise(p * .55 + 3.) * .7 + noise(p * 2.1) * .3; vec3 ochre = mix(vec3(.70, .43, .115), vec3(.78, .54, .22), smoothstep(.35, .8, worn)); float ring = 0., foot_ = 0.;
    for (int i = 0; i < ${feet.length}; i++) { float e = nearest(p, FOOT[i]); ring = max(ring, smoothstep(-soft - .02, soft + .02, e)); foot_ = max(foot_, smoothstep(.0, .22, e)); }
    ochre = mix(ochre, vec3(.64, .35, .05), ring * .7) * (1. - .2 * foot_); col = mix(col, ochre * grain, hill); }
  if (sunny > .002) { vec3 y_ = vec3(.87, .59, .035) * (1. + n2 * .07 * mid + n3 * .08) * grain; float dot_ = 0., jump = -9.;
    for (int i = 0; i < ${circles.length}; i++) dot_ = max(dot_, smoothstep(-soft, soft, nearest(p, DOT[i])));
    for (int i = 0; i < ${JUMPS.length}; i++) jump = max(jump, nearest(p, JUMP[i]));
    y_ = mix(y_, vec3(.19, .195, .205) * grain, dot_); y_ = mix(y_, vec3(.13, .135, .145), smoothstep(-soft, soft, jump)); // dark lip, black mat with its weave
    float mat_ = smoothstep(-soft, soft, jump - .1); vec2 weave = abs(fract(p * 22.) - .5); y_ = mix(y_, vec3(.016, .017, .02) * (1. + .9 * smoothstep(.36, .46, max(weave.x, weave.y)) * fine), mat_); y_ *= 1. - .6 * smoothstep(.06, .0, abs(jump - .1)) * fine;
    col = mix(col, y_, sunny); }
  rough = mix(rough, .92, laid);`;

/** Collects triangles with their own normals and colours. */
class Heap {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  face(p: P3[], n: P3[], c: number[][]) { for (const i of p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { this.pos.push(...p[i]); this.nor.push(...n[i]); this.col.push(...c[i]); } }
  flat(p: P3[], c: number[]) { const [a, b, d] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; this.face(p, p.map(() => n), p.map(() => c)); }
  /** A round piece of wood along a line of points: radius at its foot and top, `cut`: how far the top is slanted, and to which side. */
  round(line: P3[], r0: number, r1: number, sides: number, color: number[], top: number[], cut = 0, to = 0, grain = 0, rnd = () => 0.5) {
    const n = line.length, streak = Array.from({ length: sides }, () => 1 + (rnd() - 0.5) * grain), wide = Array.from({ length: sides }, () => 1 + (rnd() - 0.5) * grain * 0.3), rings: P3[][] = [], out: P3[] = Array.from({ length: sides }, (_, k): P3 => [cos(k / sides * 2 * PI), 0, sin(k / sides * 2 * PI)]);
    line.forEach(([x, y, z], i) => { const r = r0 + (r1 - r0) * i / (n - 1); rings.push(out.map((o, k): P3 => [x + o[0] * r * wide[k], y + (i === n - 1 ? cut * cos(k / sides * 2 * PI - to) * r1 : 0), z + o[2] * r * wide[k]])); });
    const tone = (k: number, i: number) => color.map(v => v * streak[k] * (i ? 1 : 0.72));
    for (let i = 0; i + 1 < n; i++) for (let k = 0; k < sides; k++) { const l = (k + 1) % sides; this.face([rings[i][k], rings[i + 1][k], rings[i + 1][l], rings[i][l]], [out[k], out[k], out[l], out[l]], [tone(k, i), tone(k, i + 1), tone(l, i + 1), tone(l, i)]); }
    const last = rings[n - 1]; for (let k = 1; k + 1 < sides; k++) this.flat([last[0], last[k + 1], last[k]], top);
  }
  /** A straight bar between two points, also a lying one. */
  bar(a: P3, b: P3, r: number, sides: number, color: number[]) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 1, 0).cross(d); if (u.length() < 0.01) u.set(1, 0, 0); u.normalize(); const v = d.clone().cross(u);
    const o = Array.from({ length: sides }, (_, k): P3 => { const s = sin(k / sides * 2 * PI), c = cos(k / sides * 2 * PI); return [u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s]; }), at = (p: P3, n: P3): P3 => [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
    for (let k = 0; k < sides; k++) { const l = (k + 1) % sides; this.face([at(a, o[k]), at(a, o[l]), at(b, o[l]), at(b, o[k])], [o[k], o[l], o[l], o[k]], [color, color, color, color]); }
    for (let k = 1; k + 1 < sides; k++) { this.flat([at(a, o[0]), at(a, o[k + 1]), at(a, o[k])], color); this.flat([at(b, o[0]), at(b, o[k]), at(b, o[k + 1])], color); }
  }
  /** A box standing on y0: middle, half length along (dx, dz), half width across. */
  box(x: number, y0: number, y1: number, z: number, dx: number, dz: number, along: number, across: number, color: number[]) {
    const c = (s: number, t: number, y: number): P3 => [x + dx * s * along - dz * t * across, y, z + dz * s * along + dx * t * across], o = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    o.forEach(([s, t], i) => { const [u, v] = o[(i + 1) % 4]; this.flat([c(u, v, y0), c(s, t, y0), c(s, t, y1), c(u, v, y1)], color); }); this.flat([c(-1, 1, y1), c(1, 1, y1), c(1, -1, y1), c(-1, -1, y1)], color); this.flat([c(-1, -1, y0), c(1, -1, y0), c(1, 1, y0), c(-1, 1, y0)], color);
  }
  build(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); return g; }
}

/** Ropes: ribbons that turn to the eye, never thinner than a pixel; what is thinner grows paler instead, so that nothing flickers. */
class Cords {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private rope: number[] = []; private index: number[] = [];
  line(p: P3[], half: number, color: number[]) {
    p.forEach((q, i) => { const a = p[max(0, i - 1)], b = p[min(p.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, k = this.pos.length / 3; for (const s of [-1, 1]) { this.pos.push(...q); this.nor.push((b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l); this.col.push(...color); this.rope.push(s, half); } if (i) this.index.push(k - 2, k - 1, k, k, k - 1, k + 1); });
  }
  build(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('rope', new THREE.Float32BufferAttribute(this.rope, 2)); g.setIndex(this.index); return g; }
}

const rgb = (hex: number): number[] => new THREE.Color(hex).toArray(), WOOD = [0xd2ae7c, 0xc6a273, 0xcbaf86, 0xbb9c74, 0xd0b48a].map(rgb), CUT = rgb(0xe2c9a0), STEEL = rgb(0xa9afb2), CONCRETE = rgb(0xa3a39c), PLANK = rgb(0xa98d68), NATURAL = rgb(0xd3c6a8), BLUE = rgb(0x1f6fb5);
const shade = (c: number[], f: number) => c.map(v => v * f);
const ground = (x: number, z: number, y = 0) => playFloor(x, z) ?? y, mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Everything that stands there: wood and steel, ropes, sails. `land`: height of the ground beside the own surface. */
export function playThings(tile: Tile, land: (x: number, z: number) => number): THREE.Mesh[] {
  const wood = new Heap(), cords = new Cords(), sails = new Heap(), rnd = random(48), at = (x: number, z: number) => ground(x, z, land(x, z)), tint = (k: number, s = 0.16) => { const f = 1 - s / 2 + rnd() * s; return WOOD[k % WOOD.length].map(v => v * f); };
  // Posts with a slight bend; `on` finds the place of a knot.
  const bends = POSTS.map(() => [rnd() - 0.5, rnd() - 0.5]), spine = (k: number, t: number): P3 => { const [x, z, u, y, w] = POSTS[k], low = at(x, z), h = y - low, b = sin(t * PI) * h * 0.07; return [x + (u - x) * t + bends[k][0] * b, low + h * t, z + (w - z) * t + bends[k][1] * b]; };
  POSTS.forEach((p, k) => { const h = p[3] - at(p[0], p[1]), r = 0.072 + min(0.045, h * 0.009), line = [0, 0.25, 0.5, 0.75, 1].map(t => spine(k, t)); line[0][1] -= 0.15; wood.round(line, r * 1.12, r * 0.86, 9, tint(k), CUT, 0.8 + rnd() * 1.1, rnd() * 6.28, 0.2, rnd); });
  LOGS.forEach(([x, z, h, a, b], k) => { const y = at(x, z), r = 0.095 + rnd() * 0.04; wood.round([[x, y - 0.1, z], [x + a, y + h, z + b]], r, r * 0.95, 8, tint(k, 0.3), shade(CUT, 0.72 + rnd() * 0.28), 0.04 + rnd() * 0.2, rnd() * 6.28, 0.2, rnd); });
  // Ropes hang in a curve.
  const hang = (a: P3, b: P3, sag: number, half: number, color: number[], n = 8) => { const l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); cords.line(Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = mix(a, b, t); p[1] -= 4 * t * (1 - t) * sag * l; return p; }), half, color); };
  for (const [a, s, b, t, sag, blue] of ROPES) hang(spine(a, s), spine(b, t), sag, 0.011, blue ? BLUE : NATURAL);
  // Nets between three knots: edges drawn in, the middle hanging, meshes of about 14 cm.
  for (const [blue, a, s, b, t, c, u] of NETS) {
    const p = [spine(a, s), spine(b, t), spine(c, u)], mid = mix(mix(p[0], p[1], 0.5), p[2], 1 / 3), side = hypot(p[0][0] - p[1][0], p[0][1] - p[1][1], p[0][2] - p[1][2]), color = blue ? BLUE : NATURAL;
    const point = (i: number, j: number): P3 => { const k = 1 - i - j, q = 1 - (i * i + j * j + k * k), v = [0, 1, 2].map(e => p[0][e] * i + p[1][e] * j + p[2][e] * k) as P3, m = mix(v, mid, q * 0.22); m[1] -= 27 * i * j * k * 0.08 * side + q * 0.1 * side; return m; };
    const n = Math.round(max(side, hypot(p[2][0] - p[0][0], p[2][2] - p[0][2])) / 0.14), run = (at: (t: number) => P3, m: number, w: number) => cords.line(Array.from({ length: m + 1 }, (_, i) => at(i / m)), w, color);
    for (let i = 1; i < n; i++) { const s = i / n, m = max(2, Math.round((1 - s) * 8)); run(t => point(s, (1 - s) * t), m, 0.005); run(t => point((1 - s) * t, s), m, 0.005); }
    run(t => point(t, 1 - t), 10, 0.012); run(t => point(t, 0), 10, 0.012); run(t => point(0, t), 10, 0.012);
  }
  // Sails: triangles with hollow edges, a little below the tops of their posts.
  for (const list of SAILS) {
    const p = list.map(k => { const q = spine(k, 1); q[1] -= 0.18; return q; }), c = mix(mix(p[0], p[1], 0.5), p[2], 1 / 3), n = 8, white = rgb(0xf4f2ea), own = p.map((q, i) => { const out = [q[0] - c[0], q[2] - c[2]], l = hypot(...out) || 1; q[0] -= out[0] / l * 0.35; q[2] -= out[1] / l * 0.35; cords.line([spine(list[i], 0.94), q], 0.012, STEEL); return q; });
    const point = (i: number, j: number): P3 => { const a = i / n, b = j / n, d = 1 - a - b, q = 1 - (a * a + b * b + d * d); return mix([0, 1, 2].map(e => own[0][e] * a + own[1][e] * b + own[2][e] * d) as P3, c, q * 0.42 * (1 - 9 * a * b * d)); };
    for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) { sails.flat([point(i, j), point(i + 1, j), point(i, j + 1)], white); if (i + j < n - 1) sails.flat([point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)], white); }
  }
  // Low platforms: planks cut along the outline, a dark row of logs below.
  for (const [ring, turn, h] of DECKS) {
    const p = curve(ring.flat(), true, 3), mx = p.reduce((s, q) => s + q[0], 0) / p.length, mz = p.reduce((s, q) => s + q[1], 0) / p.length, y = at(mx, mz) + h, dx = cos(turn), dz = sin(turn), local = p.map(([x, z]) => [(x - mx) * dx + (z - mz) * dz, (z - mz) * dx - (x - mx) * dz]), lo = min(...local.map(q => q[1])), hi = max(...local.map(q => q[1]));
    for (let v = lo + 0.08; v < hi; v += 0.155) { const cuts: number[] = []; local.forEach(([a, b], i) => { const [c, d] = local[(i + 1) % local.length]; if (b > v !== d > v) cuts.push(a + (c - a) * (v - b) / (d - b)); }); cuts.sort((a, b) => a - b); for (let i = 0; i + 1 < cuts.length; i += 2) { const u = (cuts[i] + cuts[i + 1]) / 2, l = (cuts[i + 1] - cuts[i]) / 2, tone = 0.82 + rnd() * 0.3; if (l > 0.08) wood.box(mx + u * dx - v * dz, y - 0.05, y, mz + u * dz + v * dx, dx, dz, l, 0.07, PLANK.map(q => q * tone)); } }
    p.forEach(([x, z], i) => { if (i % 2) return; const q: P3 = [mx + (x - mx) * 0.9, y - 0.05, mz + (z - mz) * 0.9]; wood.round([[q[0], at(q[0], q[2]) - 0.1, q[2]], q], 0.09, 0.09, 6, tint(i).map(v => v * 0.6), CUT); });
  }
  // Benches: a seat of planks on two logs, the back a half disc of planks.
  for (const [x, z, a] of BENCHES) {
    const y = at(x, z), dx = cos(a), dz = sin(a), put = (u: number, v: number, y0: number, y1: number, l: number, w: number, c: number[]) => wood.box(x + u * dx + v * sin(a), y + y0, y + y1, z + u * dz - v * cos(a), dx, dz, l, w, c); // v: forwards
    for (const v of [0.02, 0.17, 0.32]) put(0, v, 0.4, 0.45, 0.9, 0.068, PLANK.map(q => q * (0.9 + rnd() * 0.2))); for (const u of [-0.6, 0.6]) put(u, 0.17, -0.1, 0.4, 0.12, 0.2, tint(1).map(q => q * 0.8));
    for (let i = 0; i < 6; i++) put(0, -0.12 - i * 0.02, 0.42 + i * 0.13, 0.54 + i * 0.13, 0.98 * sqrt(1 - ((i + 0.3) / 6.2) ** 2), 0.03, PLANK.map(q => q * (0.9 + rnd() * 0.25)));
  }
  // Hammocks of net between two short posts.
  for (const [x0, z0, x1, z1, blue] of HAMMOCKS) {
    const l = hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / l, nz = (x1 - x0) / l, ends = [[x0, z0, -1], [x1, z1, 1]].map(([x, z, s]): P3 => { const y = at(x, z), top: P3 = [x + nz * s * 0.12, y + 1.05, z - nx * s * 0.12]; wood.round([[x, y - 0.1, z], top], 0.08, 0.07, 7, tint(2), CUT, 0.4, 1, 0.2, rnd); return [top[0], y + 0.95, top[2]]; });
    const point = (t: number, s: number): P3 => { const p = mix(ends[0], ends[1], t), w = 0.5 * s * min(1, sin(t * PI) * 1.8 + 0.12); p[1] -= 4 * t * (1 - t) * 0.42 - w * w * 0.5; p[0] += nx * w; p[2] += nz * w; return p; }, color = blue ? BLUE : NATURAL;
    for (let i = 0; i <= 8; i++) cords.line(Array.from({ length: 11 }, (_, k) => point(k / 10, i / 4 - 1)), i % 8 ? 0.006 : 0.012, color); for (let k = 1; k < 13; k++) cords.line([-1, -0.33, 0.33, 1].map(s => point(k / 13, s)), 0.006, color);
  }
  // Pairs of leaning posts with a plank hanging between them.
  for (const [x0, z0, x1, z1] of SWAYS) {
    const l = hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / l, dz = (z1 - z0) / l, tops = [[x0, z0, -1], [x1, z1, 1]].map(([x, z, s], k): P3 => { const y = at(x, z), top: P3 = [x + dx * s * 0.45, y + 2.3, z + dz * s * 0.45]; wood.round([[x, y - 0.1, z], [x + dx * s * 0.2, y + 1.2, z + dz * s * 0.2], top], 0.11, 0.09, 8, tint(k), CUT, 1, k * 2, 0.2, rnd); return top; });
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, y = at(mx, mz), half = max(0.35, l / 2 - 0.25); wood.box(mx, y + 0.42, y + 0.48, mz, dx, dz, half, 0.12, PLANK);
    for (const [k, s] of [[0, -1], [1, 1]] as const) for (const w of [-0.1, 0.1]) cords.line([mix([x0 + (x1 - x0) * k, y, z0 + (z1 - z0) * k], tops[k], 0.9), [mx + dx * s * half - dz * w, y + 0.46, mz + dz * s * half + dx * w]], 0.011, NATURAL);
  }
  // Ball net towards the lawn, floodlight on the wall.
  { const [[ax, az], [bx, bz]] = NET, n = 10, foot = (t: number): P3 => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, at(x, z), z]; }, up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]], grey = rgb(0x5d6668), l = hypot(bx - ax, bz - az);
    for (let i = 0; i <= n; i++) { const p = foot(i / n); wood.bar(up(p, -0.2), up(p, 5.6), 0.04, 6, STEEL); }
    for (let h = 0.05; h < 5.6; h += 0.275) cords.line(Array.from({ length: n + 1 }, (_, i) => up(foot(i / n), h)), h < 0.1 || h > 5.4 ? 0.006 : 0.0016, grey); for (let i = 0, m = Math.round(l / 0.275); i <= m; i++) { const p = foot(i / m); cords.line([up(p, 0.05), up(p, 5.55)], 0.0016, grey); } }
  { const [x, z] = MAST, y = at(x, z), top: P3 = [x, y + 13, z]; wood.round([[x, y - 0.2, z], [x, y + 6, z], top], 0.13, 0.065, 9, STEEL, STEEL); wood.box(x, y + 12.9, y + 13, z, 0.76, -0.65, 0.65, 0.05, STEEL); for (const s of [-0.42, 0.42]) wood.box(x + 0.76 * s - 0.1, y + 13, y + 13.42, z - 0.65 * s - 0.12, 0.76, -0.65, 0.27, 0.12, rgb(0x70777a)); }
  // Concrete wall below the school ground; the bank behind it is planted up to its coping.
  WALL.forEach(([ax, az], i) => { if (!i) return; const [bx, bz] = WALL[i - 1], l = hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, n = Math.ceil(l / 2.4); // behind the wall: dz, -dx turned to the south-east
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; wood.box(ax + (bx - ax) * t, WALL_TOP - 3.6, WALL_TOP, az + (bz - az) * t, dx, dz, l / n / 2 - 0.012, 0.15, shade(CONCRETE, 0.93 + rnd() * 0.12)); }
    wood.box((ax + bx) / 2, WALL_TOP - 3.6, WALL_TOP - 0.03, (az + bz) / 2, dx, dz, l / 2, 0.13, shade(CONCRETE, 0.5)); });
  { const [, [ax, az], [bx, bz]] = WALL, l = hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l, y = WALL_TOP - 0.12, w = 2.7; wood.flat([[ax, y, az], [ax + nx * w, y + 0.06, az + nz * w], [bx + nx * w, y + 0.06, bz + nz * w], [bx, y, bz]], rgb(0x5f8146)); }
  const own = [new THREE.Mesh(wood.build(), woodPaint), new THREE.Mesh(cords.build(), cordPaint), new THREE.Mesh(sails.build(), sailPaint)]; own.forEach((m, i) => { m.geometry.translate(-tile.cx, 0, -tile.cz); m.castShadow = i !== 1; }); own[2].name = SAIL; own[2].visible = current().season !== 'winter'; return own;
}

/** The sails hang from spring to autumn; Ground hands them over when it has put them up. */
const SAIL = 'saeli-sails', hung = new Set<THREE.Mesh>();
export function hangSails(m: THREE.Mesh, from: string) { if (from === SAIL) { hung.add(m); m.receiveShadow = false; m.visible = current().season !== 'winter'; } }
export function takeSails(m: THREE.Mesh) { hung.delete(m); }
onSeason(s => { for (const m of hung) m.visible = s !== 'winter'; });

const woodPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
// Grain along the trunks, with a few dark cracks; seen from close by only.
woodPaint.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vGrain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = vec4(position, abs(normal.y));');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vGrain;').replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
    float grainy_ = (1. - smoothstep(.004, .03, length(fwidth(vGrain.xyz)))) * (1. - smoothstep(.3, .6, vGrain.w)) * step(.05, vColor.r - vColor.b); // wood, not steel or concrete
    if (grainy_ > 0.) { float a_ = snowNoise(vec2((vGrain.x - vGrain.z * 1.3) * 55., vGrain.y * 2.6)), b_ = snowNoise(vec2((vGrain.x + vGrain.z * .8) * 21. + 7., vGrain.y * .8)); diffuseColor.rgb *= 1. + grainy_ * ((a_ - .5) * .3 - .45 * smoothstep(.8, .92, b_)); }`);
};
const sailPaint = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
// Light shines through the cloth: seen from below it is nearly as bright as from above.
sailPaint.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (dot(normal, viewMatrix[1].xyz) < 0.) { normal = -normal; diffuseColor.rgb *= .86; }'); };
const lines = { value: 900 }, size = new THREE.Vector2();
const cordPaint = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
cordPaint.onBeforeCompile = s => {
  s.uniforms.lines = lines;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rope; uniform float lines; varying float vThin;').replace('#include <project_vertex>', /* glsl */`
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.); vec3 along_ = (modelViewMatrix * vec4(normal, 0.)).xyz, wide_ = cross(along_, mvPosition.xyz); wide_ /= max(length(wide_), 1e-4);
    float least_ = -mvPosition.z * 1.3 / (projectionMatrix[1][1] * lines), half_ = max(rope.y, least_); vThin = clamp(rope.y / max(least_, 1e-5), 0., 1.);
    mvPosition.xyz += wide_ * rope.x * half_; gl_Position = projectionMatrix * mvPosition; vNormal = normalize(normalize(-mvPosition.xyz) + viewMatrix[1].xyz * .9);`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vThin;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
};
/** Tells the ropes how many lines the picture has. */
export function measure(renderer: THREE.WebGLRenderer) { const t = renderer.getRenderTarget(); lines.value = t ? t.height : renderer.getDrawingBufferSize(size).y; }
