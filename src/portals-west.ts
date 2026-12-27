import * as THREE from 'three';
import { device } from './device';
import type { Strips } from './kit';
import { grain } from './surface';
import type { Tunnel } from './tunnels';

/**
 * The western tunnel mouths. South-west mouth of the Rötzmattunterführung: sizes measured in a photo whose camera was solved from the survey.
 * Its north-east mouth: the same vault, the face is guessed, the railing seen from the road above. West mouth of the Hausmatt tunnel: guessed after the east one.
 */
type P3 = number[];
const RING = 0.75, STONES = 29, SLAB = 0.3, OUT = 0.35, COPING = 0.57;
const FACE = new THREE.Color(0xa89b8b), STONE = new THREE.Color(0x7d7b76), MORTAR = new THREE.Color(0xb8b3a8), LEDGE = new THREE.Color(0x9b958a), WALL = new THREE.Color(0x827c73), IRON = new THREE.Color(0x4d3a30), DARK = new THREE.Color(0x26282a), WIRE = new THREE.Color(0x8b9092);
const LIGHT = new THREE.Color(0xb3b0a8), UNDER = new THREE.Color(0x918e87);

/** Quads with a share of black weathering for each. */
class Masonry {
  private pos: number[] = []; private col: number[] = []; private soil: number[] = [];
  constructor(private ox: number, private oz: number) {}
  quad(a: P3, b: P3, c: P3, d: P3, color: THREE.Color, soil = 0) { for (const v of [a, b, c, a, c, d]) { this.pos.push(v[0] - this.ox, v[1], v[2] - this.oz); this.col.push(color.r, color.g, color.b); this.soil.push(soil); } }
  /** A bar with a square section between two points. */
  bar(a: P3, b: P3, r: number, color: THREE.Color) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = (Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).cross(d).normalize(), v = d.clone().cross(u);
    const at = (p: P3, i: number) => { const s = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4]; return [p[0] + (u.x * s[0] + v.x * s[1]) * r, p[1] + (u.y * s[0] + v.y * s[1]) * r, p[2] + (u.z * s[0] + v.z * s[1]) * r]; };
    for (let i = 0; i < 4; i++) this.quad(at(a, i), at(a, i + 1), at(b, i + 1), at(b, i), color);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    ([['position', this.pos, 3], ['color', this.col, 3], ['soil', this.soil, 1]] as const).forEach(([k, a, n]) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)));
    g.computeVertexNormals(); return g;
  }
}

/** Old concrete and granite: lines of the boards, pale runs, and where `soil` says so black crusts with a frayed edge and a little rust brown. */
function weathered(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.grainMap = { value: grain() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float soil; varying float vSoil; varying vec3 vP, vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal; vSoil = soil;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSoil; varying vec3 vP, vN; uniform sampler2D grainMap;').replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      if (vSoil > 0.) { vec3 n = normalize(vN); vec2 q = abs(n.y) > .7 ? vP.xz : vec2(dot(vP.xz, normalize(vec2(n.z, -n.x))), vP.y); float px = max(length(fwidth(q)), .001);
        float cloud = texture2D(grainMap, q / 9.7).b, patch_ = texture2D(grainMap, q / vec2(5.3, 3.1) + .37).b, fine = texture2D(grainMap, q / 1.3).a, run = texture2D(grainMap, vec2(q.x / 2.3, q.y / 23.)).b;
        float board = texture2D(grainMap, vec2(q.x / 60., floor(q.y / .32) * .137)).b, speck = texture2D(grainMap, q / .47).a, j = smoothstep(.16 - .006 - px, .16, abs(fract(q.y / .32) - .5) * .32) * smoothstep(.05, .015, px) * step(abs(n.y), .7);
        diffuseColor.rgb *= (.82 + .3 * cloud) * (.86 + .28 * fine) * (.9 + .2 * board) * (1. - .12 * j);
        float black = smoothstep(.07, -.07, .42 * patch_ + .22 * run + .2 * fine + .16 * speck - .5 - (vSoil - .5) * .5);
        vec3 crust = mix(vec3(.05, .048, .044), vec3(.075, .05, .03), smoothstep(.66, .85, cloud) * .6) * (.6 + .5 * fine + .4 * board);
        diffuseColor.rgb = mix(diffuseColor.rgb, crust, black * .86); }`);
  };
  return m;
}

const finish = (m: Masonry, x: number, z: number, material: THREE.Material) => {
  const mesh = new THREE.Mesh(m.build(), material); mesh.position.set(x, 0, z); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.castShadow = mesh.receiveShadow = true; return mesh;
};
const mix = (a: P3, b: P3, k: number) => a.map((v, i) => v + (b[i] - v) * k);
const lift = (p: P3, h: number) => [p[0], p[1] + h, p[2]];

/** Place at a mouth: `a` metres to the right as seen from outside, height above sea, `b` metres into the hill. */
function placer(t: Tunnel, first: boolean) {
  const n = t.s.length, i = first ? 0 : n - 1, k = first ? 1 : n - 2, x = t.p[i * 3], y = t.p[i * 3 + 1], z = t.p[i * 3 + 2], l = Math.hypot(t.p[k * 3] - x, t.p[k * 3 + 2] - z), dx = (t.p[k * 3] - x) / l, dz = (t.p[k * 3 + 2] - z) / l;
  return { x, y, z, half: (t.w[0][i] + t.w[1][i]) / 2, at: (a: number, h: number, b: number): P3 => [x - dz * a + dx * b, h, z + dx * a + dz * b] };
}

/** Both mouths of the underpass with their wing walls. */
export function underpass(t: Tunnel): THREE.Group {
  const group = new THREE.Group(), material = weathered(), plain = device.kind !== 'full', spring = t.level!;
  for (const first of [true, false]) {
    const { x, y, z, half, at } = placer(t, first), m = new Masonry(x, z), foot = y - 0.4;
    const top = first ? 403.17 : t.walls.find(w => w.k === 'head' && Math.hypot(w.p[0] - x, w.p[1] - z) < 9)!.hi[0], under = first ? top - SLAB : top;
    const arc = (r: number, k: number, b: number) => at(-Math.cos(k * Math.PI) * r, spring + Math.sin(k * Math.PI) * r, b);
    // The face: beside the arch, and from its outer edge up.
    const R = half + RING - 0.05, L = [-1, 1].map(e => e * (first ? 7.7 : 6.2));
    m.quad(at(L[0], foot, 0), at(-R, foot, 0), at(-R, under, 0), at(L[0], under, 0), FACE, 0.02); m.quad(at(R, foot, 0), at(L[1], foot, 0), at(L[1], under, 0), at(R, under, 0), FACE, 0.02);
    for (let i = 0, n = 16; i < n; i++) { const [p, q] = [i / n, (i + 1) / n], [a, b] = [p, q].map(k => [-Math.cos(k * Math.PI) * R, spring + Math.sin(k * Math.PI) * R]); m.quad(at(a[0], a[1], 0), at(b[0], b[1], 0), at(b[0], under, 0), at(a[0], under, 0), FACE, 0.02); }
    // Cut stones stand a little out of their pale mortar.
    const tone = new THREE.Color(), stone = (i: number) => tone.copy(STONE).multiplyScalar(0.76 + 0.48 * Math.abs(Math.sin(i * 78.233 + (first ? 0 : 5)) * 43.7 % 1));
    for (let i = 0; i < STONES; i++) {
      const [k, l] = [i / STONES, (i + 1) / STONES], g = 0.0014;
      m.quad(arc(half, k, -0.02), arc(half, l, -0.02), arc(half + RING, l, -0.02), arc(half + RING, k, -0.02), MORTAR, 0.12);
      m.quad(arc(half, k + g, -0.05), arc(half, l - g, -0.05), arc(half + RING, l - g, -0.05), arc(half + RING, k + g, -0.05), stone(i), 0.12);
      m.quad(arc(half, k, -0.05), arc(half, l, -0.05), arc(half, l, 0.01), arc(half, k, 0.01), stone(i), 0.12);
    }
    const count = Math.round((spring - y) / 0.48), high = (spring - y) / count;
    for (const e of [-1, 1]) {
      const a = e * half, b = e * (half + RING); m.quad(at(a, foot, -0.02), at(b, foot, -0.02), at(b, spring, -0.02), at(a, spring, -0.02), MORTAR, 0.12);
      m.quad(at(a, foot, -0.05), at(a, spring, -0.05), at(a, spring, 0.01), at(a, foot, 0.01), STONE, 0.12);
      for (let i = 0; i < count; i++) { const h = y + i * high; m.quad(at(a, i ? h + 0.012 : foot, -0.05), at(b, i ? h + 0.012 : foot, -0.05), at(b, h + high - 0.012, -0.05), at(a, h + high - 0.012, -0.05), stone(40 + i * 2 + e), 0.14); }
    }
    if (first) {
      const box = (a: number, c: number, h0: number, h1: number, b0: number, b1: number, color: THREE.Color, soil: number) => {
        m.quad(at(a, h0, b0), at(c, h0, b0), at(c, h1, b0), at(a, h1, b0), color, soil); m.quad(at(a, h0, b0), at(c, h0, b0), at(c, h0, b1), at(a, h0, b1), color, soil); m.quad(at(a, h1, b0), at(c, h1, b0), at(c, h1, b1), at(a, h1, b1), color, soil);
        for (const e of [a, c]) m.quad(at(e, h0, b0), at(e, h1, b0), at(e, h1, b1), at(e, h0, b1), color, soil);
      };
      box(-7.35, 7.35, under, top, -OUT, 0.6, LEDGE, 0.26);
      for (let k = 0; k < 11; k++) box(-6.17 + k * 1.22, -5.93 + k * 1.22, under - 0.45, under, -OUT + 0.08, 0, LEDGE, 0.2);
      // Two bars on posts, every other post only up to the lower bar; at the left they follow the wall down.
      const rail = (a: number, h: number) => at(a, top + h, -0.2);
      m.bar(rail(-7.95, 1.15), rail(8, 1.15), 0.035, IRON); m.bar(rail(-7.95, 0.68), rail(8, 0.68), 0.028, IRON);
      for (let k = 0; k <= 12; k++) m.bar(rail(-7.3 + k * 1.216, -0.02), rail(-7.3 + k * 1.216, k % 2 ? 0.68 : 1.15), 0.032, IRON);
      for (const a of [-7.95, 8]) m.bar(rail(a, -0.3), rail(a, 1.15), 0.032, IRON);
    }
    group.add(finish(m, x, z, material));
  }

  const { x, z } = placer(t, true), m = new Masonry(x, z), other = placer(t, false);
  /** Railing of bars between heavy posts, along points on the ground. */
  const railing = (line: P3[]) => line.slice(1).forEach((b, i) => {
    const a = line[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / 1.2)); if (l < 0.05) return;
    for (const [h, r] of [[1.05, 0.035], [0.16, 0.018], [0.86, 0.018]]) m.bar(lift(a, h), lift(b, h), r, DARK);
    for (let k = 0; k <= n; k++) m.bar(mix(a, b, k / n), lift(mix(a, b, k / n), 1.05), 0.04, DARK);
    if (!plain) for (let k = 0.15; k < l; k += 0.15) m.bar(lift(mix(a, b, k / l), 0.16), lift(mix(a, b, k / l), 0.92), 0.008, DARK);
  });
  t.walls.filter(w => w.k === 'wing').forEach((w, index) => {
    const n = w.p.length / 2, foot = Array.from({ length: n }, (_, i) => [w.p[i * 2], w.lo[i], w.p[i * 2 + 1]]);
    const outer = foot.map((p, i) => {
      if (w.q) return [w.q[i * 2], w.hi[i], w.q[i * 2 + 1]];
      const a = foot[Math.max(0, i - 1)], b = foot[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [p[0] - (b[2] - a[2]) / l * w.side * w.t, w.hi[i], p[2] + (b[0] - a[0]) / l * w.side * w.t];
    });
    const inner = foot.map((p, i) => { const q = outer[i], l = Math.hypot(p[0] - q[0], p[2] - q[2]), k = w.q ? Math.min(COPING, l * 0.8) / l : 1; return [q[0] + (p[0] - q[0]) * k, q[1], q[2] + (p[2] - q[2]) * k]; });
    const step = w.q && index < 2 ? 2 : 1;
    for (let i = 0; i + 1 < n; i += step) {
      const j = Math.min(n - 1, i + step);
      m.quad(foot[i], foot[j], inner[j], inner[i], WALL, index < 2 ? 0.72 : 0.6); m.quad(inner[i], inner[j], outer[j], outer[i], LEDGE, 0.26);
      m.quad(outer[i], outer[j], lift(outer[j], -0.8), lift(outer[i], -0.8), LEDGE, 0.26);
    }
    const e = n - 1, low = [outer[e][0], foot[e][1], outer[e][2]]; m.quad(foot[e], low, outer[e], inner[e], WALL, 0.6);
    if (index < 2) { // a wire fence on the grass behind the coping
      const line = outer.map((q, i) => { const p = foot[i], l = Math.hypot(p[0] - q[0], p[2] - q[2]); return [q[0] - (p[0] - q[0]) / l * 0.12, q[1], q[2] - (p[2] - q[2]) / l * 0.12]; }), posts: P3[] = [];
      for (let i = 0; i < n; i += 3) posts.push(line[i]); posts.push(line[e]);
      posts.forEach((p, i) => { m.bar(lift(p, -0.5), lift(p, 1.45), 0.025, WIRE); if (i) for (const h of plain ? [1.4] : [0.1, 0.35, 0.6, 0.85, 1.1, 1.4]) m.bar(lift(posts[i - 1], h), lift(p, h), 0.005, WIRE); });
      if (!index) for (const h of [1.15, 0.68]) m.bar(lift(placer(t, true).at(-7.95, 403.17, -0.2), h), lift(line[3], h), 0.03, IRON);
    } else if (index < 4) {
      const line = outer.map((q, i) => mix(q, inner[i], 0.5)).filter((_, i) => w.hi[i] - w.lo[i] > 2); if (line.length > 1) railing(line);
    }
  });
  const edge = t.walls.filter(w => w.k === 'wing').slice(2, 4), high = edge[0].hi[0];
  railing([other.at(6.2, high, 0.3), other.at(-6.2, high, 0.3)]);
  group.add(finish(m, x, z, material));
  return group;
}

/**
 * West mouth of the Hausmatt tunnel, GUESSED: folded from flat planes like the east one, only simpler. On each wall of the cutting a beam rises to a ridge
 * above the mouth, the two shifted against each other; between them a slanting front and a roof that falls back to the hill. All of it stands above riding height.
 */
export function foldedMouth(t: Tunnel, s: Strips) {
  const { x, y, z, at } = placer(t, false), lip = y + t.h + 0.12, ridge = 401.9, ends: { front: P3; back: P3 }[] = [];
  for (const [reach, w] of t.walls.filter(w => w.k === 'wing').slice(0, 2).map((w, i) => [i ? 9.5 : 14, w] as const)) {
    const n = w.p.length / 2, at_ = (i: number, o: number) => { const j = Math.min(n - 1, i + 1), h = j - 1, dx = w.p[j * 2] - w.p[h * 2], dz = w.p[j * 2 + 1] - w.p[h * 2 + 1], l = Math.hypot(dx, dz); return [w.p[i * 2] - dz / l * w.side * o, w.p[i * 2 + 1] + dx / l * w.side * o]; };
    const line: { a: number[]; b: number[]; low: number; top: number }[] = []; let run = 0;
    for (let i = 0; i < n && run < reach; i++) {
      if (i) run += Math.hypot(w.p[i * 2] - w.p[i * 2 - 2], w.p[i * 2 + 1] - w.p[i * 2 - 1]);
      const low = w.hi[i] + 0.1; line.push({ a: at_(i, -0.1), b: at_(i, w.t + 0.1), low, top: low + (ridge - low) * Math.max(0, 1 - run / reach) + 0.12 });
    }
    line.slice(1).forEach((q, i) => {
      const p = line[i], v = (e: number[], h: number) => [e[0], h, e[1]];
      s.quad(v(p.a, p.low), v(q.a, q.low), v(q.a, q.top), v(p.a, p.top), LIGHT); s.quad(v(q.b, q.low), v(p.b, p.low), v(p.b, p.top), v(q.b, q.top), LIGHT); s.quad(v(p.a, p.top), v(q.a, q.top), v(q.b, q.top), v(p.b, p.top), LIGHT);
    });
    const p = line[0]; ends.push({ front: [p.a[0], p.top, p.a[1]], back: [p.b[0], p.top, p.b[1]] });
  }
  // The front leans back from a lip before the mouth up to the ridge; behind it the roof goes down into the hill.
  const W = Math.max(...ends.map(e => Math.hypot(e.front[0] - x, e.front[2] - z))) + 0.05, side = ends.map(e => e.back);
  s.quad(at(-W, lip, -1.7), at(W, lip, -1.7), at(W, ridge + 0.1, 0), at(-W, ridge + 0.1, 0), LIGHT);
  s.quad(at(-W, lip, 0.05), at(W, lip, 0.05), at(W, lip, -1.7), at(-W, lip, -1.7), UNDER);
  const w = Math.max(...side.map(b => Math.hypot(b[0] - x, b[2] - z)));
  s.quad(at(-w, ridge + 0.1, 0), at(w, ridge + 0.1, 0), at(w, 398.9, 6), at(-w, 398.9, 6), LIGHT);
  for (const e of [-w, w]) s.quad(at(e, 398.6, 0), at(e, ridge + 0.1, 0), at(e, 398.9, 6), at(e, 398.6, 6), LIGHT);
}
