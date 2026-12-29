/**
 * Before the Stadthalle: terrace with bent steps, beds, tubs, flagpoles, globe lamps, sign, and the fountain of two concrete horns that curve towards each other
 * over a dome in a pool. Places are in src/stadthalle-plan.ts. The water runs except in winter (a guess), and so do the flowers.
 */
import * as THREE from 'three';
import type { Step } from './churches';
import { device } from './device';
import { type Paint, Skin, type V3, flat } from './facade';
import { paving } from './hospital-grounds';
import { random } from './kit';
import { current, onSeason } from './season';
import { less } from './snow';
import { addStand } from './stands';
import { ASPHALT, BORDER, BOULDERS, FLOOR, FOUNTAIN, HEDGE, LAMPS, LOWER, PATCHES, POLES, POOL, PROPS, RISERS, ROSES, ROWS, SETTS, SIGN, SMALL, STAND, STONES, TALL, TERRACE, TUBS, UPPER, at, inside, mound, reach } from './stadthalle-plan';
import { type Builder, type P2, paint, side, span } from './town-buildings';

const { sin, cos, hypot, max, min, PI } = Math, PAVED = paint(0x8a857d, Skin.Plaster), STEP = paint(0xc4c0b6, Skin.Stone), RISER = paint(0x8f8b83, Skin.Stone, 0.8), KERB = paint(0xb5b0a6, Skin.Stone), EARTH = paint(0x5a4b3a, Skin.Stone), PALE = [0xd8d3c8, 0xc6c0b4, 0xe2ded4].map(c => paint(c, Skin.Stone)),
  SETT = paint(0x908d87, Skin.Stone), SMOOTH = paint(0xa5a29b, Skin.Stone), BASIN = paint(0x6b5f45, Skin.Stone), DOME = paint(0x6f655d, Skin.Stone), WHITE = paint(0xe4e6e6, Skin.Paint), STEEL = paint(0x9aa1a3, Skin.Metal), BLUE = paint(0x1f3f86, Skin.Paint), YELLOW = paint(0xe8b928, Skin.Paint), TAR = paint(0x5c5b59, Skin.Plaster);

/** A face that looks up, whichever way its corners run: one that looks down would throw stripes of shadow on itself. */
export const lay = (b: Builder, q: V3[], p: Paint, m = b.main) => b.face(flat(q)[1] < 0 ? [...q].reverse() : q, p, m);

/** Asphalt of the forecourt, terrace, steps, beds, poles, sign. */
const forecourt: Step = b => {
  const { main, fine } = b, flat = (ring: P2[], y: number, p = PAVED) => { const v = ring.map(q => new THREE.Vector2(...q)); for (const t of THREE.ShapeUtils.triangulateShape(v, [])) { const q = t.map((i): V3 => [ring[i][0], y, ring[i][1]]); lay(b, q, p); } };
  flat(FLOOR, TERRACE);
  const line = (k: number) => LOWER.map(([x, z], i): P2 => [x + (UPPER[i][0] - x) * k / (RISERS - 1), z + (UPPER[i][1] - z) * k / (RISERS - 1)]), rise = (TERRACE - ASPHALT) / RISERS;
  for (let k = 0; k < RISERS; k++) for (let i = 1; i < LOWER.length; i++) {
    const [a, c] = [line(k)[i - 1], line(k)[i]], f = side(a, c, 0), l = span(a, c), y = ASPHALT + rise * (k + 1); main.quad(f, [0, y - rise - (k ? 0 : 0.3), 0], [l, y - rise - (k ? 0 : 0.3), 0], [l, y, 0], [0, y, 0], RISER);
    const [e, g] = k < RISERS - 1 ? [line(k + 1)[i - 1], line(k + 1)[i]] : [UPPER[i - 1], UPPER[i]].map((q): P2 => { const m = [-267.5, 816]; const d = hypot(q[0] - m[0], q[1] - m[1]); return [q[0] + (m[0] - q[0]) / d * 0.35, q[1] + (m[1] - q[1]) / d * 0.35]; });
    const h = y + (k === RISERS - 1 ? 0.008 : 0); lay(b, [[a[0], h, a[1]], [c[0], h, c[1]], [g[0], h, g[1]], [e[0], h, e[1]]], STEP);
  }
  // Low walls: the edge of the terrace towards the conifers, the tubs.
  const wall = (p: P2, q: P2, wide: number, y0: number, y1: number, c = KERB) => main.box(side(p, q, 0), 0, span(p, q), y0, y1, -wide / 2, wide / 2, c); wall([-274.8, 814], [-276.6, 815.8], 0.3, 417.5, 419); wall([-276.6, 815.8], [-275.2, 817.8], 0.3, 417.5, 419);
  for (const [x, z] of TUBS) { const f = side([x, z], [x + 0.84, z + 0.54], 0); main.box(f, -0.85, 0.85, 417.6, 419, -0.85, 0.85, KERB); main.box(f, -0.7, 0.7, 418.9, 419.02, -0.7, 0.7, EARTH); }
  const bed = ([u0, u1, v0, v1]: number[], high: number, p = EARTH) => { const g = (u: number, v: number) => b.ground(...at(u, v)); for (let u = u0; u < u1 - 0.01; u += (u1 - u0) / 8) { const e = u + (u1 - u0) / 8, q = ([[u, v0], [e, v0], [e, v1], [u, v1]] as P2[]).map(([s, d]): V3 => [at(s, d)[0], g(s, d) + high, at(s, d)[1]]); lay(b, q, p); }
    if (p === EARTH) { const c = ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as P2[]).map(q => at(...q)); c.forEach((q, i) => { const r = c[(i + 1) % 4], n = Math.ceil(span(q, r) / 3); for (let k = 0; k < n; k++) { const m = (t: number): P2 => [q[0] + (r[0] - q[0]) * t / n, q[1] + (r[1] - q[1]) * t / n], y = b.foot(m(k), m(k + 1)); wall(m(k), m(k + 1), 0.14, y - 0.2, y + 0.24); } }); } };
  bed(ROSES, 0.12); bed(BORDER, 0.1); bed(STONES, 0.05, PALE[1]);
  const rnd = random(11);
  for (const p of PATCHES) paving(b, p, EARTH, 0.03);
  for (const [x, z, r] of BOULDERS) boulder(b, x, z, r, rnd);
  for (const [x, z] of POLES) { const y = b.ground(x, z); b.lathe(x, z, [[0.07, y - 0.1], [0.045, y + 9], [0, y + 9.04]], 8, WHITE, 0, true); }
  for (const [x, z, y] of LAMPS) b.lathe(x, z, [[0.06, y - 0.5], [0.045, y + 2.05], [0, y + 2.06]], 7, STEEL, 0, true);
  // Direction sign: two blue boards, arrows only.
  const [p, q] = SIGN, f = side(p, q, 418), l = span(p, q); for (const s of [0, l]) fine.box(f, s - 0.03, s + 0.03, -0.4, 1.45, -0.03, 0.03, STEEL);
  for (const [v, turn] of [[1.03, 1], [0.6, -1]]) { main.box(f, 0.04, l - 0.04, v, v + 0.38, -0.03, 0.03, BLUE); const m = l / 2 - turn * 0.45, y = v + 0.19, a = (x: number, h: number): P2 => [m + x * turn, y + h], arrow = [a(-0.16, 0), a(0, -0.12), a(0, -0.035), a(0.16, -0.035), a(0.16, 0.035), a(0, 0.035), a(0, 0.12)]; b.plate(f, turn > 0 ? arrow : [...arrow].reverse(), 0.035, YELLOW, fine); }
};

/** A block of limestone as it comes from the quarry: long, low, no two sides alike, pale on top. */
function boulder(b: Builder, x: number, z: number, r: number, rnd: () => number) {
  const n = 9, turn = rnd() * PI, y = b.ground(x, z), wide = 0.62 + rnd() * 0.2, high = 0.5 + rnd() * 0.16, lean = (rnd() - 0.5) * 0.5, out = Array.from({ length: n }, () => 0.82 + rnd() * 0.34);
  const rings = ([[1.02, -0.25], [1.1, 0.3], [0.98, 0.68], [0.68, 0.96]] as const).map(([k, h], j) => out.map((q, i): V3 => {
    const a = (i + (rnd() - 0.5) * 0.55) / n * 2 * PI, w = r * k * (q + (rnd() - 0.5) * 0.16), s = cos(a) * w * 1.25, d = sin(a) * w * wide; return [x + s * cos(turn) + d * sin(turn), y + r * high * h * (j ? 0.86 + rnd() * 0.28 + lean * cos(a) : 1), z - s * sin(turn) + d * cos(turn)]; }));
  const tint = (k: number) => ({ ...PALE[Math.floor(rnd() * 3)], ao: k }), top: V3 = [x, y + r * high * 0.98, z];
  // Out of the middle, and in triangles, so that every side breaks once more.
  const tri = (p: V3, q: V3, s: V3, k: number) => { const m = flat([p, q, s]), o = [p, q, s].reduce((e, c) => e + (c[0] - x) * m[0] + (c[2] - z) * m[2] + (c[1] - y) * m[1], 0); b.face(o < 0 ? [p, s, q] : [p, q, s], tint(k)); };
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < n; i++) { const e = (i + 1) % n, [p, q, s, t] = [rings[j - 1][i], rings[j - 1][e], rings[j][e], rings[j][i]], k = [0, 0.72, 0.9, 1][j]; if ((i + j) % 2) { tri(p, q, s, k); tri(p, s, t, k); } else { tri(p, q, t, k); tri(q, s, t, k); } }
  for (let i = 0; i < n; i++) tri(rings[3][i], rings[3][(i + 1) % n], top, 1);
}

/** Paving, rim, basin and dome in rings round the middle of the fountain. */
const basin: Step = b => {
  const n = device.kind === 'full' ? 72 : 48, { x: cx, y: W, z: cz, dome, high } = FOUNTAIN, rings: { r: number; y: number }[][] = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * 2 * PI, dx = cos(a), dz = -sin(a), pool = reach(POOL, dx, dz), out = max(reach(SETTS, dx, dz), pool + 0.6), rim = min(pool + 1.15, out - 0.15), g = (r: number) => mound(cx + dx * r, cz + dz * r), d = (r: number) => W - 0.05 + high * max(0, 1 - (r / dome) ** 2) ** 0.8;
    rings.push([{ r: 0.01, y: d(0) }, ...[0.3, 0.55, 0.75, 0.9, 1].map(k => ({ r: dome * k, y: d(dome * k) })), { r: dome + 0.02, y: W - 0.18 }, { r: max(dome + 0.05, pool - 0.1), y: W - 0.18 }, { r: pool, y: W - 0.05 }, { r: pool + 0.4, y: g(pool + 0.4) - 0.03 }, { r: rim, y: g(rim) }, { r: (rim + out) / 2, y: g((rim + out) / 2) }, { r: out, y: g(out) }, { r: out + 0.02, y: g(out) - 0.5 }]);
  }
  const at3 = (i: number, k: number): V3 => { const a = i / n * 2 * PI, q = rings[i % n][k]; return [cx + q.r * cos(a), q.y, cz - q.r * sin(a)]; }, tone = [DOME, DOME, DOME, DOME, DOME, BASIN, BASIN, BASIN, SMOOTH, SMOOTH, SETT, SETT, KERB];
  for (let i = 0; i < n; i++) for (let k = 0; k < tone.length; k++) lay(b, [at3(i, k + 1), at3(i + 1, k + 1), at3(i + 1, k), at3(i, k)], tone[k]);
  // Joints of the small paving stones, as thin dark lines near by.
  const dark = paint(0x6f6a62, Skin.Stone); if (device.kind === 'full') for (let i = 0; i < n; i++) for (const t of [0.12, 0.28, 0.44, 0.6, 0.76, 0.92]) { const p = (j: number, e: number): V3 => { const a = j / n * 2 * PI, q = rings[j % n], r0 = q[10].r, r = r0 + (q[12].r - r0) * t + e, x = cx + r * cos(a), z = cz - r * sin(a); return [x, mound(x, z) + 0.012, z]; }; lay(b, [p(i, 0.025), p(i + 1, 0.025), p(i + 1, 0), p(i, 0)], dark, b.fine); }
};

/** A horn as one skin over its cross-sections: smooth along it, sharp at its four edges. Colours: dark smooth sides, lighter rough ends. */
function horn(stations: number[][], down: number, light: number, flank: number): THREE.BufferGeometry {
  const first = stations[0].map((v, i) => i % 3 === 1 ? v - down : v), all = [first, ...stations], pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], FINE = 5, corner = (k: number) => new THREE.CatmullRomCurve3(all.map(s => new THREE.Vector3(s[k * 3], s[k * 3 + 1], s[k * 3 + 2])));
  const n = (all.length - 1) * FINE, line = [0, 1, 2, 3].map(k => { const c = corner(k); return Array.from({ length: n + 1 }, (_, i) => c.getPoint(i / n)); }), a = new THREE.Vector3(), e = new THREE.Vector3(), c = new THREE.Color();
  const put = (p: THREE.Vector3, m: THREE.Vector3, color: number, shade: number) => { pos.push(p.x, p.y, p.z); nor.push(m.x, m.y, m.z); c.set(color).multiplyScalar(shade); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  const mid = (i: number) => line.reduce((s, l) => s.add(l[i]), new THREE.Vector3()).multiplyScalar(0.25), TONE = [light, 0x7d7069, 0x877566, flank], ACROSS = 4, rnd = random(5), streak = Array.from({ length: 4 * (ACROSS + 1) }, () => 0.86 + rnd() * 0.26);
  for (let k = 0; k < 4; k++) {
    const p = line[k], q = line[(k + 1) % 4], start = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      a.subVectors(p[min(n, i + 1)], p[max(0, i - 1)]); e.subVectors(q[i], p[i]); const m = new THREE.Vector3().crossVectors(a, e).normalize(), o = p[i].clone().add(q[i]).multiplyScalar(0.5).sub(mid(i)); if (m.dot(o) < 0) m.negate();
      for (let j = 0; j <= ACROSS; j++) put(p[i].clone().lerp(q[i], j / ACROSS), m, TONE[k], streak[k * 5 + j] * (0.8 + 0.25 * min(1, i / n * 1.6)));
      if (i) for (let j = 0; j < ACROSS; j++) { const s = start + (i - 1) * (ACROSS + 1) + j, t = s + ACROSS + 1; idx.push(s, s + 1, t + 1, s, t + 1, t); }
    }
  }
  const end = line.map(l => l[n]), m = new THREE.Vector3().crossVectors(end[1].clone().sub(end[0]), end[3].clone().sub(end[0])).normalize(); if (m.dot(end[0].clone().sub(line[0][n - 4])) < 0) m.negate(); const s = end.map(p => put(p, m, 0xb3a59b, 1)); idx.push(s[0], s[1], s[2], s[0], s[2], s[3]);
  const g = new THREE.BufferGeometry(); for (const [name, v] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); return g;
}

// --- what is not one of the plain meshes ----------------------------------------------------

const seasonal = new Set<THREE.Object3D>(), show = () => { const on = current().season !== 'winter'; for (const o of seasonal) o.visible = on; }; let listening = false;
let globe: THREE.Material = new THREE.MeshBasicMaterial({ color: 0xf4f2ea });
/** The material of the street lamps, which knows the hour. */
export const lightHall = (m: THREE.Material) => { globe = m; };
let kit: { stone: THREE.Material; leaf: THREE.Material; rock: THREE.Material; petal: THREE.Material; water: THREE.Material; drops: THREE.MeshBasicMaterial; time: { value: number } } | undefined;
function materials() {
  if (kit) return kit; const time = { value: 0 }, stone = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), 0.2), drops = new THREE.MeshBasicMaterial({ color: 0xf2f8fb, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide });
  // Weathering: fine grain and dark streaks that run down.
  stone.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHorn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHorn = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vHorn; float hornHash(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float hornNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hornHash(i), hornHash(i + vec3(1, 0, 0)), f.x), mix(hornHash(i + vec3(0, 1, 0)), hornHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hornHash(i + vec3(0, 0, 1)), hornHash(i + vec3(1, 0, 1)), f.x), mix(hornHash(i + vec3(0, 1, 1)), hornHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 hp = vHorn + 40.; float px = length(fwidth(vHorn)), wide = hornNoise(hp * vec3(5., .9, 5.)), spot = hornNoise(hp * 2.1), grain = mix(hornNoise(hp * 34.), .5, smoothstep(.01, .05, px));
      diffuseColor.rgb *= mix(.66, 1.24, wide) * mix(.86, 1.12, spot) * mix(.84, 1.16, grain); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, .95, .95), smoothstep(.5, .8, spot));`);
  };
  // Each strand flies from the small horn to the tall one, or falls from there: a ribbon between two moments of its way, turned to the eye.
  drops.onBeforeCompile = s => {
    s.uniforms.flow = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 from; attribute vec4 way; uniform float flow; varying float vStrand; vec3 fly(float t) { return from + way.xyz * t - vec3(0., 4.9 * t * t, 0.); }')
      .replace('#include <project_vertex>', `float t = fract(way.w + flow / 1.1) * 1.1; vStrand = position.y;
        vec4 mvPosition = modelViewMatrix * vec4(fly(t), 1.), tail = modelViewMatrix * vec4(fly(max(0., t - .05 - .06 * fract(way.w * 57.))), 1.); vec2 run = mvPosition.xy - tail.xy; run /= max(length(run), 1e-4);
        mvPosition = mix(mvPosition, tail, position.y); mvPosition.xy += vec2(-run.y, run.x) * position.x * max(.006, -mvPosition.z * .0006); gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vStrand;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= smoothstep(0., .25, vStrand) * (1. - vStrand * vStrand);');
  };
  return kit = { stone, drops, time, rock: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), leaf: less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 0.4), petal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), water: new THREE.MeshStandardMaterial({ color: 0x3d4a45, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82 }) };
}

/** One plant or stone, drawn many times: x, y, z, size, and where it matters height and colour. */
interface Spot { at: V3; size: number; high?: number; color?: number }
/** A shape at many places in one mesh, each turned at random. */
function many(shape: THREE.BufferGeometry, m: THREE.Material, spots: Spot[], rnd: () => number): THREE.InstancedMesh {
  const o = new THREE.InstancedMesh(shape, m, spots.length), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), t = new THREE.Matrix4(), c = new THREE.Color(), { x, y, z } = FOUNTAIN;
  spots.forEach((s, i) => { o.setMatrixAt(i, t.compose(new THREE.Vector3(s.at[0] - x, s.at[1] - y, s.at[2] - z), q.setFromAxisAngle(up, rnd() * 2 * PI), new THREE.Vector3(s.size, s.high ?? s.size, s.size))); if (s.color !== undefined) o.setColorAt(i, c.set(s.color)); });
  o.receiveShadow = true; o.computeBoundingSphere(); return o;
}
/** Small faces with colours, corner after corner; `n` says how the light falls on them. */
class Bits {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private index: number[] = []; private c = new THREE.Color();
  /** Front side up: the light of a leaf turns with the side that is seen. */
  add(p: V3[], n: V3, color: number, k = 1) { if (flat(p)[1] < 0) p.reverse(); const first = this.pos.length / 3; this.c.set(color).multiplyScalar(k); for (const q of p) { this.pos.push(...q); this.nor.push(...n); this.col.push(this.c.r, this.c.g, this.c.b); } for (let i = 2; i < p.length; i++) this.index.push(first, first + i - 1, first + i); }
  build() { const g = new THREE.BufferGeometry(), bytes = (v: number[], k: number) => v.map(e => Math.round(max(-1, min(1, e)) * k)); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(bytes(this.nor, 127)), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(bytes(this.col, 255)), 3, true)); g.setIndex(this.index); return g; }
}
/** Leaves of one plant, a metre high and wide: pointed, small, all round a loose bush. */
function foliage(leaves: number, long: number): THREE.BufferGeometry {
  const rnd = random(41), b = new Bits();
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.4 + rnd(), h = 0.02 + 0.98 * (i + rnd()) / leaves, r = 0.5 * Math.sqrt(1 - (h - 0.35) ** 2 * 1.6) * (0.55 + 0.45 * rnd()), tip = long * (0.75 + rnd() * 0.5), rise = 0.55 - rnd() * 0.8, x = cos(a) * r, z = sin(a) * r, e = a + (rnd() - 0.5) * 1.8, dx = cos(e) * tip, dz = sin(e) * tip, w = 0.36;
    b.add([[x, h, z], [x + dx * 0.5 - dz * w, h + tip * rise * 0.7, z + dz * 0.5 + dx * w], [x + dx, h + tip * rise, z + dz], [x + dx * 0.5 + dz * w, h + tip * rise * 0.7, z + dz * 0.5 - dx * w]], [cos(a) * 0.5, 0.8, sin(a) * 0.5], [0x4c6a34, 0x5d7d3e, 0x3f5c2e, 0x6a8746][i % 4], 0.45 + 0.6 * h);
  }
  return b.build();
}
/** Blossoms of one plant, white, coloured with the plant: five petals in a shallow cup. */
function blossoms(count: number, wide: number): THREE.BufferGeometry {
  const rnd = random(43), b = new Bits();
  for (let i = 0; i < count; i++) { const a = i * 2.4 + rnd(), r = 0.5 * Math.sqrt((i + 0.5) / count), h = 0.98 - r * r * 1.3 + rnd() * 0.16, x = cos(a) * r, z = sin(a) * r, tx = cos(a) * r * 0.9, tz = sin(a) * r * 0.9, w = wide * (0.75 + rnd() * 0.5), k = 0.78 + rnd() * 0.22; b.add(Array.from({ length: 5 }, (_, j): V3 => { const e = j * 1.2566 + a, u = cos(e) * w, v = sin(e) * w * 0.9; return [x + u, h - u * tx - v * tz, z + v]; }), [tx, 0.8, tz], 0xffffff, k); }
  return b.build();
}

/** Pebbles along the glass front, as large as a head. */
function pebbles(b: Builder, m: THREE.Material): THREE.InstancedMesh {
  const rnd = random(11), g = new Bits(), ring = (k: number, h: number) => Array.from({ length: 6 }, (_, i): V3 => { const a = (i + rnd() * 0.5) / 6 * 2 * PI, w = k * (0.8 + rnd() * 0.4); return [cos(a) * w, h * (0.85 + rnd() * 0.3), sin(a) * w]; }), low = ring(1, -0.3), mid = ring(0.95, 0.42), top = ring(0.5, 0.8);
  for (const [p, q] of [[low, mid], [mid, top]]) p.forEach((_, i) => { const e = (i + 1) % 6, f: V3[] = [p[i], p[e], q[e], q[i]], n = flat(f); g.add(f, n[1] < 0 ? [-n[0], -n[1], -n[2]] : n, 0xffffff, p === low ? 0.8 : 1); }); g.add(top, [0, 1, 0], 0xffffff);
  const spots = Array.from({ length: device.kind === 'full' ? 260 : 130 }, (): Spot => { const [x, z] = at(STONES[0] + rnd() * (STONES[1] - STONES[0]), STONES[2] + 0.1 + rnd() * 1.4), size = 0.12 + rnd() * 0.16; return { at: [x, b.ground(x, z) + 0.05, z], size, high: size * (0.8 + rnd() * 0.4), color: PALE[Math.floor(rnd() * 3)].color }; });
  return many(g.build(), m, spots, rnd);
}

/** What grows in the beds, and the hedge: leaves that stay, flowers that are gone in winter. */
function flowers(b: Builder, m: ReturnType<typeof materials>): { leaves: THREE.InstancedMesh; blooms: THREE.InstancedMesh } {
  const rnd = random(23), full = device.kind === 'full', few = full ? 1 : 0.55, grow = full ? 1 : 1.3, leaf: Spot[] = [], bloom: Spot[] = [];
  const plant = (ring: P2[], y: (x: number, z: number) => number, colors: number[], high: number, dense: number, share = 0.6) => {
    const x0 = min(...ring.map(p => p[0])), x1 = max(...ring.map(p => p[0])), z0 = min(...ring.map(p => p[1])), z1 = max(...ring.map(p => p[1])), n = (x1 - x0) * (z1 - z0) * dense * few;
    for (let i = 0; i < n; i++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0); if (!inside(ring, x, z)) continue; const at: V3 = [x, y(x, z), z], h = high * (0.75 + rnd() * 0.4), size = 0.5 * grow * (0.8 + rnd() * 0.4); leaf.push({ at, size, high: h }); if (rnd() < share) bloom.push({ at, size, high: h * 1.05, color: colors[Math.floor(rnd() * colors.length)] }); }
  };
  const ring = ([u0, u1, v0, v1]: number[]) => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], ground = (x: number, z: number) => b.ground(x, z) + 0.06, RED = [0xd0243c, 0xe0365a, 0xc41f30, 0xb81a3a], WHITES = [0xf3f1ea, 0xfaf8f4, 0xf0d4da], VIOLET = [0x5a4aa8, 0x6d58b8, 0x9a7fc0];
  plant(ring([ROSES[0], ROSES[0] + 1.6, ROSES[2], ROSES[3]]), ground, RED, 0.4, 24, 0.9); plant(ring([ROSES[0] + 1.6, ROSES[1], ROSES[2], ROSES[3]]), ground, WHITES, 0.6, 20, 0.9); plant(ring(BORDER), ground, WHITES, 0.5, 17, 0.7);
  plant(PATCHES[0], ground, RED, 0.4, 34, 0.95); plant(PATCHES[1], ground, [...RED, ...VIOLET], 0.45, 30, 0.9); plant(PATCHES[2], ground, [...VIOLET, RED[0]], 0.5, 30, 0.9);
  for (const [x, z] of TUBS) plant([[x - 0.75, z], [x, z - 0.75], [x + 0.75, z], [x, z + 0.75]], () => 419, RED, 0.42, 40, 0.95);
  // The hedge behind the bicycle stand: twigs over a dark core.
  const [p, q] = HEDGE, l = span(p, q), nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l; for (let s = 0.1; s < l; s += full ? 0.42 : 0.62) for (const [d, h] of [[0, 1.45], [0.42, 0.05], [0.42, 0.65], [0.42, 1.15], [-0.42, 0.05], [-0.42, 0.65], [-0.42, 1.15]]) { const e = s + rnd() * 0.3, x = p[0] + (q[0] - p[0]) * e / l + nx * d, z = p[1] + (q[1] - p[1]) * e / l + nz * d; leaf.push({ at: [x, b.ground(x, z) + h, z], size: 0.95, high: 0.62 + rnd() * 0.15 }); }
  return { leaves: many(foliage(full ? 34 : 20, full ? 0.27 : 0.36), m.leaf, leaf, rnd), blooms: many(blossoms(full ? 13 : 9, full ? 0.09 : 0.11), m.petal, bloom, rnd) };
}

/** Jets from the small horn to the inner side of the tall one, and the water that falls from there. */
function spray(): THREE.BufferGeometry {
  const rnd = random(31), pos: number[] = [], way: number[] = [], tip = SMALL[SMALL.length - 1], from: V3 = [(tip[6] + tip[9]) / 2, tip[10] + 0.05, (tip[8] + tip[11]) / 2], n = device.kind === 'full' ? 700 : 380, T = 1.1;
  for (let i = 0; i < n; i++) {
    const k = 2 + Math.floor(rnd() * 6), s = TALL[k], f = 0.15 + rnd() * 0.7, to: V3 = [s[6] * f + s[9] * (1 - f), s[7] * f + s[10] * (1 - f) - 0.05, s[8] * f + s[11] * (1 - f)], w = () => (rnd() - 0.5) * 0.12;
    if (i % 3 === 0) { pos.push(...from); way.push((to[0] - from[0]) / T + w(), (to[1] - from[1]) / T + 4.9 * T + w(), (to[2] - from[2]) / T + w(), rnd()); }
    else { pos.push(...to); way.push((rnd() - 0.3) * -1.1, (rnd() - 0.6) * 0.8, (rnd() - 0.5) * 1.1, rnd()); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; g.setAttribute('from', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3)); g.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(way), 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-1.5, 2, 0), 6); return g;
}

/** Meshes beside the plain ones; src/churches.ts adds them and frees their geometry with the tile. */
export function hallExtras(b: Builder): THREE.Object3D[] {
  const m = materials(), { x, y, z, dome } = FOUNTAIN, place = <T extends THREE.Object3D>(o: T) => { o.position.set(x, y, z); return o; }, shade = (o: THREE.Mesh) => { o.castShadow = o.receiveShadow = true; return o; };
  const horns = [shade(place(new THREE.Mesh(horn(TALL, 0.5, 0x82766e, 0x74635b), m.stone))), shade(place(new THREE.Mesh(horn(SMALL, 0.4, 0x94908b, 0x786c66), m.stone)))];
  const n = 48, ring: number[] = [], index: number[] = []; for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, r = reach(POOL, cos(a), -sin(a)); ring.push((dome - 0.1) * cos(a), 0, -(dome - 0.1) * sin(a), r * cos(a), 0, -r * sin(a)); const j = (i + 1) % n; index.push(i * 2, i * 2 + 1, j * 2 + 1, i * 2, j * 2 + 1, j * 2); }
  const sheet = new THREE.BufferGeometry(); sheet.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3)); sheet.setIndex(index); sheet.computeVertexNormals();
  const water = place(new THREE.Mesh(sheet, m.water)), drops = place(new THREE.Mesh(spray(), m.drops)); drops.onBeforeRender = () => { m.time.value = performance.now() / 1000 % 1100; m.drops.color.set(0xf2f8fb).multiplyScalar(1 - 0.8 * min(1, ((globe as THREE.MeshStandardMaterial).emissiveIntensity ?? 0) / 4)); };
  const { leaves, blooms } = flowers(b, m), near = place(new THREE.LOD()), beds = new THREE.Group(); beds.add(leaves, blooms, pebbles(b, m.rock)); near.addLevel(beds, 0); near.addLevel(new THREE.Object3D(), device.kind === 'full' ? 220 : 110);
  const balls = place(many(new THREE.SphereGeometry(1, 14, 10), globe, LAMPS.map(([a, c, g]) => ({ at: [a, g + 2.24, c], size: 0.21 })), random(1))); balls.receiveShadow = false;
  for (const o of [water, drops, blooms]) seasonal.add(o); show(); if (!listening) { listening = true; onSeason(show); }
  return [...horns, water, drops, near, balls];
}
/** The meshes of a tile are gone. */
export const freeHall = (list: THREE.Object3D[]) => { for (const o of list) o.traverse(m => { seasonal.delete(m); if (m instanceof THREE.InstancedMesh) m.dispose(); }); };

/** Asphalt of the forecourt where the world has bare ground. */
const asphalt: Step = b => paving(b, [[-252.6, 790.5], [-246.4, 795.9], [-250.3, 798.6], [-252.6, 799], [-254.1, 798.1], [-261.6, 809.2], [-264.9, 806.8], [-271, 808], [-273.9, 812.2], [-276.6, 809], [-276.2, 805.7], [-270, 804.7], [-267.5, 803.7], [-265.4, 801.3], [-262.4, 797.1], [-260.1, 792.9], [-264, 791.7], [-262, 788.5]], TAR, 0.045);
const path: Step = b => { const q = ([[-1.7, -4.6], [11.6, -4.6], [12.6, -3.2], [12.6, -1.75], [11.1, -1.75], [11.1, -3.15], [2.6, -3.15], [2.6, -1.8], [0.4, -1.8], [-1, -2.6]] as P2[]).map(p => at(...p)); paving(b, q, TAR, 0.05); };
/** Bicycle stand: ribbed white roof on slim posts, open all round, a hedge behind it. */
const bicycles: Step = b => {
  const { road, long, deep, under } = STAND, f = side(...road, 0), { main } = b, n = 40, w = long / n, lo = under + 0.09, hi = lo + 0.07, shade = paint(0x8d9293, Skin.Paint, 0.55);
  for (let i = 0; i < n; i++) for (const [a, y, c, z] of [[0, lo, 0.42, lo], [0.42, lo, 0.54, hi], [0.54, hi, 0.88, hi], [0.88, hi, 1, lo]]) main.quad(f, [(i + a) * w, y, 0], [(i + c) * w, z, 0], [(i + c) * w, z, -deep], [(i + a) * w, y, -deep], WHITE);
  main.quad(f, [0, under, -deep], [long, under, -deep], [long, under, 0], [0, under, 0], shade);
  const [g, h] = [f.at(0, 0, -deep), f.at(long, 0, -deep)], p2 = (v: V3): P2 => [v[0], v[2]], edge = ([a, c]: [P2, P2]) => main.box(side(a, c, 0), -0.03, span(a, c) + 0.03, under - 0.06, hi + 0.03, -0.05, 0.05, WHITE); edge(road); edge([road[1], p2(h)]); edge([p2(h), p2(g)]); edge([p2(g), road[0]]);
  for (const [s, d] of PROPS) { const q = f.at(s, 0, -d), y = b.ground(q[0], q[2]); main.box(f, s - 0.05, s + 0.05, y - 0.2, under, -d - 0.05, -d + 0.05, STEEL, 'tb'); main.quad(f, [s + 0.05, y - 0.2, -d - 0.05], [s - 0.05, y - 0.2, -d - 0.05], [s - 0.05, under, -d - 0.05], [s + 0.05, under, -d - 0.05], STEEL); }
  const core = paint(0x2c3d1f, Skin.Stone, 0.7), y = b.foot(...HEDGE); for (const [a, c] of [HEDGE, [HEDGE[1], HEDGE[0]]] as [P2, P2][]) main.box(side(a, c, 0), 0, span(a, c), y - 0.2, y + 1.75, 0, 0.4, core, 'b');
};
if (device.kind !== 'safe') for (let i = 0; i < ROWS.count; i++) {
  const [[ax, az], [bx, bz]] = STAND.road, ex = (bx - ax) / STAND.long, ez = (bz - az) / STAND.long, s = ROWS.first + i * ROWS.step; addStand(ax + ex * s + ez * ROWS.back, ROWS.ground + s * ROWS.rise, az + ez * s - ex * ROWS.back, Math.atan2(-ex, ez));
}
export const grounds: Step[] = [forecourt, basin, asphalt, path, bicycles];
