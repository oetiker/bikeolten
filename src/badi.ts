/**
 * The public bath: pools, paving, diving tower, slides, masts, parasols, palms, bamboo and jetty. Places and heights are in src/badi-plan.ts.
 * In the deep pools the bike goes under and comes back at the rim; through the shallow ones one rides with spray, and outside the summer they are empty.
 */
import * as THREE from 'three';
import { BAMBOO, CONCRETE, DIVE, ISLAND, LEVEL, MASTS, PARASOLS, PAVING, PLAZA, POOLS, POSTS, SHALLOW, STAIRS, SWIM, TOWER, TUBS, TURN, WADE, WATER, at, bath } from './badi-plan';
import type { Body } from './character';
import { device } from './device';
import { box, model, piece, random, tube } from './kit';
import { current, onSeason } from './season';
import { less } from './snow';

type P2 = [number, number]; type P3 = [number, number, number];
const { sin, cos, hypot, min, max, PI } = Math, CONCRETE_COLOUR = 0xb3aa9c, WHITE = 0xe9ecec, STEEL = 0x9aa3a6, BLUE = 0x1f82cf;
/** Slides from the top down: x, height, z of the middle, read from the picture. */
const RED: P3[] = [[-13.4, 7.6, 279.1], [-10, 7.2, 281.9], [-8.6, 6.9, 285.1], [-9.6, 6.6, 288.3], [-14.3, 6.1, 288.9], [-17.3, 5.8, 286.4], [-20.9, 5.4, 287.4], [-22.5, 5.1, 290.4], [-20.2, 4.8, 292.6], [-16.8, 4.5, 292.6], [-14.9, 4.3, 290.4], [-16.1, 4, 287.5], [-19.7, 3.6, 286], [-23.2, 3.3, 286], [-23.1, 3, 283.2], [-20.8, 2.7, 280.5], [-16.6, 2.3, 279.7], [-14.6, 2.1, 281.9], [-16.9, 1.7, 284.4], [-20.6, 1.3, 284.4], [-22, 0.9, 281.4], [-21.3, 0.5, 277]];
const GREEN: P3[] = [[-24, 6, 279.7], [-23.6, 5.4, 282.2], [-24.3, 4.8, 285.2], [-23.4, 4, 288.3], [-20.5, 3.3, 290.1], [-17.7, 2.5, 292.1], [-17.8, 2.1, 294.3], [-19.8, 1.6, 295.5], [-22, 1, 294.9], [-23.4, 0.5, 292.9]];
const OPEN: P3[] = [[-27, 5.2, 279.7], [-30.3, 4.8, 280.5], [-33, 4.4, 282.9], [-33.7, 4, 286.6], [-32.1, 3.6, 290.2], [-29.7, 3.2, 293.2], [-26.5, 2.9, 293.5], [-23.9, 2.5, 291.4], [-23.6, 2, 287.2], [-24.2, 1.5, 282.3], [-26.9, 1.1, 280.6], [-29, 0.7, 276.4], [-29.8, 0.4, 273.4]];

/** The same model with small numbers for directions and colours: 20 instead of 36 bytes a corner. */
function pack(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('normal').array, c = g.getAttribute('color').array, m = n.length / 3, a = new Int8Array(m * 4), b = new Uint8Array(m * 4);
  for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) { a[i * 4 + k] = Math.round(n[i * 3 + k] * 127); b[i * 4 + k] = Math.round(min(1, Math.sqrt(c[i * 3 + k])) * 255); }
  g.setAttribute('normal', new THREE.BufferAttribute(a, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(b, 4, true)); return g;
}
/** Colours come as square roots, so that dark ones keep their steps. */
const roots = (m: THREE.MeshStandardMaterial, more = (_: THREE.WebGLProgramParametersWithUniforms) => {}) => { m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= vColor.rgb;'); more(s); }; return m; };

class Shape {
  parts: THREE.BufferGeometry[] = [];
  add(...g: THREE.BufferGeometry[]) { this.parts.push(...g); }
  /** A box square to the big pool. */
  block(u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, color: number) { const [x, z] = at((u0 + u1) / 2, (v0 + v1) / 2); this.add(piece(box(u1 - u0, y1 - y0, v1 - v0), color, x, (y0 + y1) / 2, z, 0, TURN)); }
  bar(a: P3, b: P3, r: number, color: number, n = 5) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = tube(r, r, d.length(), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    this.add(piece(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
  }
  /** Railing along points: hand rail, two thin bars, posts. */
  rail(p: P3[], color = 0xd9dddd, high = 0.95) {
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]], up = (q: P3, h: number): P3 => [q[0], q[1] + h, q[2]], n = max(1, Math.round(hypot(b[0] - a[0], b[2] - a[2]) / 1.8));
      for (const h of [high, high * 0.6, high * 0.3]) this.bar(up(a, h), up(b, h), h === high ? 0.03 : 0.015, color, 4);
      for (let k = 0; k <= n; k++) { const q: P3 = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, a[2] + (b[2] - a[2]) * k / n]; this.bar(q, up(q, high), 0.02, color, 4); }
    }
  }
  /** Triangles or quads [corner, ...], one colour, normal from the corners. */
  faces(list: P3[][], color: number) {
    const pos: number[] = []; for (const f of list) for (let k = 1; k + 1 < f.length; k++) pos.push(...f[0], ...f[k], ...f[k + 1]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); this.add(piece(g, color));
  }
  /** A flat area with holes, looking up. */
  flat(ring: P2[], holes: P2[][], y: number, color: number) {
    const v = (p: P2[], hole: boolean) => { const q = p.map(([x, z]) => new THREE.Vector2(x, -z)); return THREE.ShapeUtils.isClockWise(q) === hole ? q : q.reverse(); }, a = v(ring, false), h = holes.map(p => v(p, true)), all = [a, ...h].flat();
    this.faces(THREE.ShapeUtils.triangulateShape(a, h).map(t => t.map((i): P3 => [all[i].x, y, -all[i].y])), color);
  }
  /** Upright band along a closed line; `side` 1 looks out of it, -1 into it. */
  wall(ring: P2[], y0: number, y1: number, color: number) { this.faces(ring.map(([x, z], i) => { const [a, b] = ring[(i + 1) % ring.length]; return [[x, y0, z], [a, y0, b], [a, y1, b], [x, y1, z]]; }), color); }
  /** Flat strip round a closed line, `wide` metres outwards. */
  rim(ring: P2[], wide: number, y: number, color: number) {
    const n = ring.length, area = ring.reduce((s, [x, z], i) => { const [a, b] = ring[(i + 1) % n]; return s + x * b - a * z; }, 0), way = area > 0 ? 1 : -1;
    const out = ring.map(([x, z], i): P2 => { const [a, b] = ring[(i + n - 1) % n], [c, d] = ring[(i + 1) % n], l = hypot(x - a, z - b), m = hypot(c - x, d - z), nx = ((z - b) / l + (d - z) / m) * way, nz = -((x - a) / l + (c - x) / m) * way, k = 2 * wide / max(0.8, nx * nx + nz * nz); return [x + nx * k, z + nz * k]; });
    this.faces(ring.map((_, i) => { const j = (i + 1) % n; return [[ring[i][0], y, ring[i][1]], [out[i][0], y, out[i][1]], [out[j][0], y, out[j][1]], [ring[j][0], y, ring[j][1]]].slice()[way > 0 ? 'reverse' : 'slice']() as P3[]; }), color);
  }
  done() { return pack(model(...this.parts)); }
}

function slides(s: Shape) {
  const tint = (stops: number[], t: number) => { const u = t * (stops.length - 1), i = min(stops.length - 2, Math.floor(u)); return new THREE.Color(stops[i]).lerp(new THREE.Color(stops[i + 1]), THREE.MathUtils.smoothstep(u - i, 0.35, 0.65)); };
  const sweep = (line: P3[], stops: number[], steps: number, profile: P2[], closed: boolean) => {
    const c = new THREE.CatmullRomCurve3(line.map(p => new THREE.Vector3(...p)), false, 'centripetal'), pos: number[] = [], nor: number[] = [], col: number[] = [], index: number[] = [], m = profile.length, side = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i <= steps; i++) {
      const p = c.getPointAt(i / steps); c.getTangentAt(i / steps, d); side.set(d.z, 0, -d.x).normalize(); up.crossVectors(d, side);
      const t = tint(stops, i / steps), joint = closed && i % 4 === 0 ? 0.72 : 1;
      profile.forEach(([a, b]) => { pos.push(p.x + side.x * a + up.x * b, p.y + up.y * b, p.z + side.z * a + up.z * b); const l = hypot(a, b) || 1, k = closed ? 1 : -1; nor.push(k * (side.x * a + up.x * b) / l, k * up.y * b / l, k * (side.z * a + up.z * b) / l); col.push(t.r * joint, t.g * joint, t.b * joint); });
      if (i) for (let k = 0; k + 1 < m + (closed ? 1 : 0); k++) { const a = (i - 1) * m + k, b = (i - 1) * m + (k + 1) % m; index.push(a, a + m, b, b, a + m, b + m); }
    }
    const g = new THREE.BufferGeometry(); for (const [name, v] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(v, 3)); g.setIndex(index); s.add(g.toNonIndexed());
    return c;
  };
  const n = device.kind === 'safe' ? 6 : 9, ring = (r: number): P2[] => Array.from({ length: n }, (_, i) => [r * sin(i / n * 2 * PI), r * cos(i / n * 2 * PI)]), fine = device.kind === 'full' ? 1 : 0.7;
  sweep(RED, [0xc8141c, 0xd0201a, 0xea5a12, 0xf07a12, 0xf5a400, 0xf7b800, 0xf7b800], Math.round(110 * fine), ring(0.55), true);
  sweep(GREEN, [0x0f6b48, 0x178a4c, 0x2f9d3f], Math.round(44 * fine), ring(0.48), true);
  sweep(OPEN, [0x4aa8dc, 0x5bb4e4, 0x4aa8dc], Math.round(60 * fine), [[-0.95, 0.42], [-0.8, 0.05], [-0.45, -0.14], [0, -0.18], [0.45, -0.14], [0.8, 0.05], [0.95, 0.42]], false);
  sweep(OPEN.map(([x, y, z]): P3 => [x, y, z]), [0xd23a2a, 0xe8742a, 0xe8b02a], Math.round(60 * fine), [[-0.98, 0.3], [-1.02, 0.52], [-0.94, 0.52]], false);
  // Every post carries the tubes that pass near it.
  for (const [x, z] of POSTS) { let top = 1.5; for (const [px, py, pz] of [...RED, ...GREEN, ...OPEN]) if (hypot(px - x, pz - z) < 2.6 && py > top) { top = py; s.bar([x, py - 0.3, z], [px, py - 0.5, pz], 0.09, 0x596066); } s.bar([x, -SHALLOW, z], [x, top + 0.7, z], 0.2, 0x596066, 8); }
}

/** What stands all year, and the floors and rims, which throw no shadow. */
function build(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const s = new Shape(), low = new Shape(), rnd = random(7), dark = 0x8f877b;
  for (const [a, b, c, d, y, h] of CONCRETE) s.block(a, b, c, d, y, h, CONCRETE_COLOUR);
  // Pools: rims, walls and the white floors of the shallow ones.
  for (const { kind, ring } of POOLS) { const deep = kind !== WADE; low.rim(ring, deep ? 0.32 : 0.38, 0.012, deep ? 0xd8dcda : BLUE); s.wall(ring, deep ? -0.9 : -SHALLOW, 0.012, deep ? 0x9fc4c8 : 0xf0f2f1); if (!deep) low.flat(ring, [], -SHALLOW, 0xf0f2f1); }
  // Starting blocks, ladders, railings and the stairs of the diving tower.
  for (let i = 0; i < 8; i++) { const u = (i + 0.5) * 2.77; s.block(u - 0.25, u + 0.25, -0.75, -0.2, 0, 0.55, 0xdfe3e3); s.block(u - 0.27, u + 0.27, -0.8, -0.1, 0.55, 0.62, 0x2b7fae); }
  const q = (u: number, y: number, v: number): P3 => { const [x, z] = at(u, v); return [x, y, z]; };
  for (const [u, v, w] of [[22.2, 3, 1], [22.2, 47, 1], [0, 47, -1], [-6.1, 41, 1], [-27.2, 41, -1]]) for (const e of [-0.3, 0.3]) { s.bar(q(u - w * 0.1, -0.5, v + e), q(u - w * 0.1, 0.8, v + e), 0.025, 0xcfd6d8); s.bar(q(u - w * 0.1, 0.8, v + e), q(u + w * 0.5, 0, v + e), 0.025, 0xcfd6d8); }
  s.rail([q(-21.9, 1.1, 56.9), q(-10.9, 1.1, 56.9)]); s.rail([q(-22, 0, 58.4), q(-9.6, 0, 58.4)]);
  s.rail([q(-17.9, 6.35, 50.4), q(-17.9, 6.35, 56.1), q(-15.7, 6.35, 56.1), q(-15.7, 6.35, 50.4)]);
  for (let i = 0; i < 11; i++) { s.block(-18.6 - i * 0.3, -18.3 - i * 0.3, 56, 56.9, 1.1, 3.65 - i * 0.23, dark); s.block(-15.1 + i * 0.3, -14.8 + i * 0.3, 56, 56.9, 1.1, 3.25 - i * 0.19, dark); }
  s.bar(q(-16.2, 3.4, 56.6), q(-16.2, 7.2, 56.4), 0.03, 0xd9dddd); s.bar(q(-17.4, 3.4, 56.6), q(-17.4, 7.2, 56.4), 0.03, 0xd9dddd); for (let y = 1.5; y < 6.2; y += 0.35) s.bar(q(-17.4, y, 56.6), q(-16.2, y, 56.6), 0.02, 0xd9dddd, 4);
  // Slide tower with its curved stairs, and the bridge to the red tube, yellow turning red.
  const [tx, tz] = TOWER; s.add(piece(box(3, 5.6, 3), CONCRETE_COLOUR, tx, 2.6, tz, 0, TURN), piece(box(3.6, 0.25, 3.6), dark, tx, 5.5, tz, 0, TURN), piece(box(0.35, 3.2, 5), CONCRETE_COLOUR, tx + 5.4, 1.4, tz + 0.6, 0, PI / 2 + TURN));
  for (const { x, z, turn, top } of STAIRS) s.add(piece(box(1.7, top + 0.21, 0.62), CONCRETE_COLOUR, x, (top - 0.21) / 2, z, 0, turn));
  const edge = STAIRS.filter((_, i) => i % 3 === 0 || i === 17); for (const e of [-0.8, 0.8]) s.rail(edge.map(({ x, z, turn, top }): P3 => [x + e * cos(turn), top, z - e * sin(turn)]));
  s.rail([[tx - 1.7, 5.6, tz + 1.2], [tx - 1.6, 5.6, tz - 1.7], [tx + 1.7, 5.6, tz - 1.9]]);
  const from: P3 = [tx + 1.6, 5.6, tz + 0.3], to: P3 = [-14.2, 6.8, 278.9]; for (let i = 0; i < 20; i++) { const t = (i + 0.5) / 20, c = new THREE.Color(0xf2b600).lerp(new THREE.Color(0xc8141c), THREE.MathUtils.smoothstep(t, 0.3, 0.8)); s.add(piece(box(0.52, 0.12, 1), c.getHex(), from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t)); }
  for (const e of [-0.5, 0.5]) s.rail([[from[0], from[1], from[2] + e], [to[0], to[1], to[2] + e]], 0xd9dddd); s.bar([-14.6, -0.1, 278.9], [-14.6, 6.7, 278.9], 0.16, 0x596066, 8);
  s.add(piece(box(1.3, 1.5, 1.3), 0xc8141c, -13.6, 7.6, 279), piece(box(1.2, 1.5, 1.2), 0x0f6b48, tx + 1.3, 6.3, tz + 1.6)); s.rail([[tx + 0.5, 5.6, tz + 1.7], [tx - 0.4, 5.6, tz + 1.8]]);
  slides(s);
  // Palm in its round tub, palms in square ones.
  const palm = (x: number, y: number, z: number, high: number) => {
    s.add(piece(tube(0.1, 0.16, high, 7), 0x6b543c, x, y + high / 2, z));
    const leaves: P3[][] = []; for (let i = 0; i < 26; i++) { const a = i * 2.4 + rnd(), l = 0.8 + rnd() * 0.45, rise = 0.95 - i * 0.045, w = 0.11, p = (t: number, e: number): P3 => [x + sin(a) * l * t + cos(a) * e, y + high + l * (rise * t - t * t * 0.55), z + cos(a) * l * t - sin(a) * e]; leaves.push([p(0, -0.04), p(0.55, -w), p(0.55, 0)], [p(0, 0.04), p(0.55, 0), p(0.55, w)], [p(0.55, -w), p(1.1, 0), p(0.55, 0)], [p(0.55, w), p(0.55, 0), p(1.1, 0)]); }
    s.faces(leaves, 0x5f8c3c);
  };
  s.add(piece(tube(1.35, 1.35, 1.1, 18), CONCRETE_COLOUR, ISLAND[0], 0.55, ISLAND[1]), piece(tube(1.15, 1.15, 0.05, 14), 0x5a4a38, ISLAND[0], 1.11, ISLAND[1])); palm(ISLAND[0], 1.1, ISLAND[1], 1.7);
  for (const [x, z] of TUBS) { s.add(piece(box(0.9, 0.75, 0.9), 0xcfc8ba, x, 0.37, z, 0, TURN)); palm(x, 0.75, z, 1.5); }
  // Bamboo: canes and many narrow leaves.
  const few = { full: 1, phone: 0.6, safe: 0.3 }[device.kind];
  for (const [a, b, c, d] of BAMBOO) for (let u = a + 1.2; u < b - 2.4; u += 1.3) s.block(u, u + 1.35, c + 1, d - 1, 0, 1.45 + 0.55 * sin(u * 1.7) * cos(u * 0.6), 0x2c4420);
  BAMBOO.forEach(([a, b, c, d]) => [0x5f8a35, 0x7a9c3d, 0x46702b].forEach(green => {
    const leaves: P3[][] = []; for (let i = 0; i < 1100 * few; i++) { const u = a + 0.2 + rnd() * (b - a - 0.4), v = c + 0.2 + rnd() * (d - c - 0.4), y = 0.1 + rnd() ** 0.75 * (2.4 + 0.7 * sin(u * 1.7) * cos(u * 0.6)), t = rnd() * 6.28, l = (0.15 + rnd() * 0.2) / Math.sqrt(few), [x, z] = at(u, v), dx = sin(t) * l, dz = cos(t) * l, h = l * (0.5 + rnd() * 0.7); leaves.push([[x - dx, y, z - dz], [x + dz * 0.4, y + h, z - dx * 0.4], [x + dx, y + h * 0.4, z + dz], [x - dz * 0.3, y - h * 0.4, z + dx * 0.3]]); }
    s.faces(leaves, green);
  }));
  // Masts; their lamps are drawn apart.
  for (const [x, z] of MASTS) { s.add(piece(box(0.6, 0.7, 0.6), CONCRETE_COLOUR, x, 0.35, z, 0, TURN), piece(tube(0.07, 0.13, 13, 7), STEEL, x, 7.1, z), piece(box(1.5, 0.08, 0.1), STEEL, x, 13.5, z, 0, TURN)); }
  const [cx, cz] = MASTS[0]; s.add(piece(tube(0.45, 0.45, 0.2, 18), WHITE, cx, 4.6, cz, PI / 2, 0, 0), piece(box(0.05, 0.32, 0.24), 0x20262a, cx, 4.72, cz), piece(box(0.24, 0.05, 0.24), 0x20262a, cx + 0.1, 4.6, cz));
  // Sun terrace on the low house: folded blue panels and the white edge; railing along the terrace of the long house.
  const deck = 394.32 - LEVEL, west = (t: number): P2 => [-80.6 + 3.8 * t, 240.8 + 47 * t], east = (t: number): P2 => [-73.6 + 4.1 * t, 238.4 + 49.6 * t];
  const glass: P3[][] = []; for (let i = 0; i < 30; i++) { const a = west(i / 30), b = west((i + 1) / 30), e = i % 2 ? 0.8 : 0, f = i % 2 ? 0 : 0.8; glass.push([[a[0] + e, deck + 0.15, a[1]], [b[0] + f, deck + 0.15, b[1]], [b[0] + f, deck + 1.9, b[1]], [a[0] + e, deck + 1.9, a[1]]]); } s.faces(glass, 0x8cc3dc);
  s.rail([[east(0)[0], deck, east(0)[1]], [east(1)[0], deck, east(1)[1]]], WHITE); s.rail([[-75, 394.05 - LEVEL, 189.9], [-20, 394.05 - LEVEL, 184.7]], WHITE);
  // Jetty with dark posts in the river.
  const jetty = 389.35 - LEVEL; s.add(piece(box(8.2, 0.14, 2), 0x6b6156, 6, jetty, 286.35, 0, TURN)); for (const [x, z] of [[2.6, 285.5], [5.4, 285.2], [9.2, 284.9], [9.4, 287.1], [5.6, 287.5]]) s.bar([x, jetty - 2, z], [x, jetty + 2.1, z], 0.14, 0x2e2b28, 8); s.rail([[2.4, jetty, 287.6], [9.8, jetty, 286.9]], 0x6f7779);
  return [s.done(), low.done()];
}

const SPLASH = { full: 260, phone: 140, safe: 60 }[device.kind];

export class Badi {
  readonly group = new THREE.Group();
  /** Seconds the bike is still below the water; the game leaves it alone so long. */
  under = 0;
  private shallow: THREE.Mesh; private open: THREE.Mesh; private folded: THREE.Mesh; private swimmers: THREE.InstancedMesh;
  private drops: THREE.InstancedMesh; private drop = Array.from({ length: SPLASH }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, r: 0 })); private next = 0; private wet = 0;
  private time = { value: 0 }; private back = { x: 0, z: 0, heading: 0 }; private m = new THREE.Matrix4(); private live = 0;

  constructor(private glow: THREE.Material) {
    const { group } = this; group.position.y = LEVEL;
    const solid = roots(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
    const [stands, lies] = build(), main = new THREE.Mesh(stands, solid), floor = new THREE.Mesh(lies, solid); main.castShadow = main.receiveShadow = floor.receiveShadow = true;
    // Paving of large light slabs with dark joints, square to the big pool. Snow is trodden there, as on the pavements.
    const p = new Shape(); PAVING.forEach((ring, i) => { p.flat(ring, POOLS.filter(q => (q.ring[0][1] > 305) === (i === 1)).map(q => q.ring), 0, CONCRETE_COLOUR); p.wall(ring, -0.8, 0, CONCRETE_COLOUR); });
    const paving = new THREE.Mesh(p.done(), less(roots(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = mat2(.9951, .0992, -.0992, .9951) * (position.xz - vec2(-42.84, 204.72));');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP; float slab(vec2 p){ return fract(sin(dot(floor(p), vec2(12.99, 78.23))) * 4375.5); }`).replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q_ = vP / vec2(2.2, 1.95), e_ = abs(fract(q_) - .5) * vec2(2.2, 1.95), w_ = fwidth(vP); vec2 j_ = smoothstep(vec2(1.1, .975) - .035 - w_, vec2(1.1, .975) - .015, e_);
        float dirt_ = slab(vP * 9.) * .06 + sin(vP.x * .9) * sin(vP.y * .7 + vP.x * .3) * .05;
        diffuseColor.rgb *= (.9 + .12 * slab(q_) + dirt_) * (1. - .62 * max(j_.x, j_.y) / (1. + 5. * max(w_.x, w_.y)));`);
    }), 0.8)); paving.receiveShadow = true;
    // Deep water shows floor, lanes and walls of its pool by following the bent ray down; nothing is drawn below it.
    const water = (kinds: number[], clear: boolean) => {
      const pos: number[] = [], kind: number[] = [], nor: number[] = [];
      for (const { kind: k, ring } of POOLS) if (kinds.includes(k)) { const v = ring.map(([x, z]) => new THREE.Vector2(x, -z)); if (THREE.ShapeUtils.isClockWise(v)) v.reverse(); for (const t of THREE.ShapeUtils.triangulateShape(v, [])) for (const i of t) { pos.push(v[i].x, -WATER, -v[i].y); nor.push(0, 1, 0); kind.push(k); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
      const m = less(new THREE.MeshStandardMaterial({ roughness: 0.08, transparent: clear, opacity: clear ? 0.5 : 1, depthWrite: !clear }));
      m.onBeforeCompile = s => {
        s.uniforms.time = this.time;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind; varying float vKind; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vP = (modelMatrix * vec4(position, 1.)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying float vKind; varying vec3 vP; uniform float time; vec2 wave = vec2(0.);
          vec2 swell(vec2 p){ return vec2(sin(p.x * 2.1 + p.y * 1.3 + time * 1.3) + sin(p.x * 4.7 - p.y * 3.1 + time * 2.1) * .6, sin(p.y * 2.4 - p.x * 1.1 + time * 1.1) + sin(p.y * 5.3 + p.x * 3.7 + time * 1.9) * .6); }
          float web(vec2 p){ p += swell(p * .7) * .22; return pow(1. - abs(sin(p.x * 2.2 + sin(p.y * 1.7))) * abs(cos(p.y * 2.3 + sin(p.x * 1.9))), 6.); }`)
          .replace('#include <color_fragment>', `
          vec2 at_ = mat2(.9951, .0992, -.0992, .9951) * (vP.xz - vec2(-42.84, 204.72)); float far_ = length(fwidth(at_)); wave = swell(vP.xz) * .012 * (1. - smoothstep(.05, .6, far_));
          vec3 d_ = normalize(vP - cameraPosition); d_ = refract(d_, normalize(vec3(wave.x * 2., 1., wave.y * 2.)), .75); vec2 dir_ = mat2(.9951, .0992, -.0992, .9951) * d_.xz;
          ${clear ? `diffuseColor.rgb = vec3(.05, .52, .62) * (1. + .5 * web(vP.xz * 1.1) * (1. - smoothstep(.02, .3, far_)));` : `
          bool swim_ = vKind < 2.5; vec4 pool_ = swim_ ? vec4(0., 0., 22.2, 51.2) : vec4(-27.2, 38., -6.1, 51.2); float deep_ = swim_ ? 1.9 : 3.8, run_ = deep_ / max(.05, -d_.y);
          vec2 to_ = (mix(pool_.xy, pool_.zw, step(0., dir_)) - at_) / (sign(dir_) * max(abs(dir_), 1e-4)); to_ = (mix(pool_.xy, pool_.zw, step(0., dir_)) - at_) / mix(vec2(-1.), vec2(1.), step(0., dir_)) / max(abs(dir_), 1e-4);
          float wall_ = max(0., min(to_.x, to_.y)), way_ = min(run_, wall_); vec2 hit_ = at_ + dir_ * way_; bool floor_ = run_ < wall_;
          vec3 bed_ = swim_ ? vec3(.10, .66, .74) : vec3(.03, .44, .54);
          if (swim_) { float lane_ = abs(fract(hit_.x / 2.775) - .5) * 2.775, f_ = fwidth(at_.x) + .02, on_ = 1. - smoothstep(.13 - f_ * .5, .13 + f_, lane_); on_ *= step(2., hit_.y) * step(hit_.y, 49.2); on_ = max(on_, (1. - smoothstep(.45, .47 + f_, lane_)) * (step(2., hit_.y) * step(hit_.y, 2.26) + step(48.94, hit_.y) * step(hit_.y, 49.2)));
            bed_ = mix(bed_, vec3(.02, .07, .12), on_ * (floor_ ? .85 : 0.) * min(1., .45 / f_)); }
          bed_ *= floor_ ? 1. + .55 * web(hit_ * .8) * (1. - smoothstep(.02, .4, far_)) : .72;
          diffuseColor.rgb = mix(swim_ ? vec3(.03, .33, .40) : vec3(.008, .17, .25), bed_, exp(-way_ * vec3(.42, .13, .10)));`}`)
          .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular *= .55;')
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(wave.x, 0., wave.y, 0.)).xyz);');
      };
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; return mesh;
    };
    this.shallow = water([WADE], true); group.add(main, floor, paving, water([SWIM, DIVE], false), this.shallow);

    // Parasols: open in summer, folded and pale for the rest of the year. Loungers and towels only in summer.
    const open = new Shape(), folded = new Shape(), rnd = random(3); for (const [x, z, color] of PARASOLS) {
      open.add(piece(tube(0.05, 0.05, 3, 6), WHITE, x, 1.5, z)); const n = 8, tip: P3 = [x, 3.35, z], q = (i: number, r: number, y: number): P3 => [x + r * sin(i / n * 2 * PI), y, z + r * cos(i / n * 2 * PI)];
      open.faces(Array.from({ length: n }, (_, i) => [q(i, 2.6, 2.6), q(i + 1, 2.6, 2.6), tip]), color); open.faces(Array.from({ length: n }, (_, i) => [q(i, 2.6, 2.38), q(i + 1, 2.6, 2.38), q(i + 1, 2.6, 2.6), q(i, 2.6, 2.6)]), color);
      folded.add(piece(tube(0.05, 0.05, 1.2, 6), STEEL, x, 0.6, z), piece(tube(0.05, 0.2, 2.2, 8), 0xdcdcd4, x, 1.9, z), piece(tube(0.3, 0.35, 0.12, 10), dark(), x, 0.06, z));
    }
    const towels = [0x2f6fb0, 0xd05a3a, 0xe0c040, 0x3f9a80, 0xc04070, 0xe8e4da], skin = [0xc99a78, 0x8a5f43, 0xe0b896];
    for (let i = 0; i < 16; i++) { const [x, z]: P2 = i < 7 ? at(-1.2 - rnd() * 1.6, 12 + i * 3.1) : [-62 + rnd() * 26, 296 + rnd() * 24], y = 0.02, a = rnd() * 6.28, bath_ = towels[i % 6]; if (bath(x, z) > PLAZA) continue;
      const lie = (g: THREE.BufferGeometry, c: number, dx: number, h: number, dz: number) => open.add(piece(g, c, x + dx * cos(a) + dz * sin(a), y + h, z - dx * sin(a) + dz * cos(a), 0, a));
      lie(box(0.8, 0.02, 1.9), bath_, 0, 0.02, 0); if (i % 3) { const s = skin[i % 3]; lie(new THREE.SphereGeometry(0.11, 7, 5), s, 0, 0.14, -0.72); lie(box(0.36, 0.17, 0.52), s, 0, 0.12, -0.33); lie(box(0.34, 0.17, 0.26), towels[(i + 2) % 6], 0, 0.12, 0.05); lie(box(0.13, 0.12, 0.75), s, -0.09, 0.1, 0.52); lie(box(0.13, 0.12, 0.75), s, 0.09, 0.1, 0.52); } }
    for (let i = 0; i < 5; i++) { const x = -78.4 + i * 0.35, z = 246 + i * 6, y = 394.32 - LEVEL; open.add(piece(box(1.8, 0.08, 0.65), towels[i % 4], x, y + 0.35, z), piece(box(0.7, 0.08, 0.65), towels[i % 4], x - 1.1, y + 0.55, z, 0, 0, -0.6)); }
    this.open = new THREE.Mesh(open.done(), solid); this.folded = new THREE.Mesh(folded.done(), solid); this.open.castShadow = this.folded.castShadow = true;
    const swimmer = new Shape(); swimmer.add(piece(new THREE.SphereGeometry(0.12, 8, 6), 0xffffff, 0, 0.06, 0), piece(new THREE.SphereGeometry(0.2, 8, 5).scale(1.1, 0.45, 1.6), 0xc99a78, 0, -0.03, -0.32), piece(box(0.08, 0.06, 0.6), 0xc99a78, 0.24, 0.02, 0.25, 0.25));
    this.swimmers = new THREE.InstancedMesh(swimmer.done(), solid, 7); this.swimmers.frustumCulled = false; this.swimmers.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 7; i++) this.swimmers.setColorAt(i, new THREE.Color([0xb06040, 0x7a4a30, 0xffffff, 0x5a4a40][i % 4]));
    // Lamps of the masts shine like those of the streets.
    const heads = model(...MASTS.flatMap(([x, z]) => [-0.55, 0.55].map(e => piece(box(0.4, 0.16, 0.3), 0xffffff, x + e, 13.4, z, 0, TURN)))); const lamps = new THREE.Mesh(heads, this.glow);
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), less(new THREE.MeshStandardMaterial({ color: 0xd8f2f4, roughness: 0.2, transparent: true, opacity: 0.8 })), SPLASH); this.drops.frustumCulled = false; this.drops.visible = false; this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(this.open, this.folded, this.swimmers, lamps, this.drops);
    const dress = () => { const summer = current().season === 'summer', snow = current().snow; this.shallow.visible = summer; this.open.visible = this.swimmers.visible = summer && !snow; this.folded.visible = !this.open.visible; }; dress(); onSeason(dress);
  }

  /** The bike has fallen into a deep pool: true when it is one of the bath's. It goes under and is put back by `update`. */
  dive(bike: Body): boolean {
    const { x, z } = bike.position, kind = bath(x, z); if (kind !== SWIM && kind !== DIVE) return false; if (this.under > 0) return true;
    this.under = 1.5; const fast = Math.abs(bike.speed), dx = sin(bike.heading) * bike.speed, dz = cos(bike.heading) * bike.speed;
    for (let i = 0; i < SPLASH; i++) { const a = i * 2.4, r = 0.3 + Math.random() * 0.6, up = 2.5 + Math.random() ** 1.5 * (4 + fast * 0.4), out = (0.4 + Math.random() * 1.6) * (7 / (up + 2)); this.spray(x + sin(a) * r, -WATER, z + cos(a) * r, sin(a) * out + dx * 0.25, up, cos(a) * out + dz * 0.25, 0.015 + Math.random() ** 2 * 0.055); }
    // Back to the nearest free place on the rim, looking along the pool's side.
    let best = Infinity; for (let a = 0; a < 48; a++) for (let d = 0.5; d < min(best, 30); d += 0.25) { const px = x + sin(a * PI / 24) * d, pz = z + cos(a * PI / 24) * d; if (this.dry(px, pz)) { best = d; this.back = { x: px, z: pz, heading: a * PI / 24 }; break; } }
    let turn = TURN; const side = Math.abs(sin(this.back.heading - turn)) > 0.7; if (!side) turn += PI / 2; if (cos(turn - bike.heading) < 0) turn += PI; this.back.heading = turn; return true;
  }
  private free = (_x: number, _z: number) => true;
  /** The game tells where walls are. */
  walls(blocked: (x: number, z: number) => boolean) { this.free = (x, z) => !blocked(x, z); }
  private dry(x: number, z: number) { for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (bath(x + a * 0.9, z + b * 0.9) !== PLAZA || !this.free(x + a * 0.7, z + b * 0.7)) return false; return true; }
  private spray(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number) { Object.assign(this.drop[this.next++ % SPLASH], { x, y, z, vx, vy, vz, r }); this.live = 2.5; }

  /** `riding` false: the game stands still. Returns 'out' when the bike is back on the rim, 'wade' now and then while it rides through shallow water. */
  update(dt: number, bike: Body, eye: THREE.Vector3): 'out' | 'wade' | null {
    const { position: p } = bike, d = hypot(eye.x + 35, eye.z - 250), near = d < (device.near ? device.far : 1300); let says: 'out' | 'wade' | null = null;
    this.group.visible = near; if (!near) return null;
    this.time.value += dt;
    if (this.under > 0) {
      this.under -= dt; const t = 1.5 - this.under; p.y = LEVEL - DEEPER * min(1, t * 1.6) ** 0.7 + 0.12 * sin(t * 7) * min(1, t); p.x += sin(bike.heading) * bike.speed * dt * 0.5; p.z += cos(bike.heading) * bike.speed * dt * 0.5; bike.speed *= Math.exp(-3 * dt);
      if (bath(p.x, p.z) !== SWIM && bath(p.x, p.z) !== DIVE) { p.x -= sin(bike.heading) * bike.speed * dt * 0.5; p.z -= cos(bike.heading) * bike.speed * dt * 0.5; bike.speed = 0; }
      bike.group.position.copy(p); bike.group.rotation.x = 0.35 * min(1, t * 2); if (Math.random() < dt * 14) this.spray(p.x, -WATER, p.z, Math.random() - 0.5, 1.2, Math.random() - 0.5, 0.04);
      if (this.under <= 0) { this.under = 0; bike.group.rotation.x = 0; bike.place(this.back.x, LEVEL, this.back.z, this.back.heading); for (let i = 0; i < 30; i++) this.spray(p.x + (Math.random() - 0.5), 0.4 + Math.random(), p.z + (Math.random() - 0.5), Math.random() - 0.5, 0.4, Math.random() - 0.5, 0.02 + Math.random() * 0.02); says = 'out'; }
    } else if (this.shallow.visible && !bike.airborne && bath(p.x, p.z) === WADE && dt > 0) {
      const fast = Math.abs(bike.speed); bike.speed *= Math.exp(-0.75 * dt); this.wet += dt * fast * 9;
      for (; this.wet > 1; this.wet--) { const e = Math.random() < 0.5 ? 1 : -1, l = Math.random() < 0.5 ? 0.5 : -0.55, s = sin(bike.heading), c = cos(bike.heading); this.spray(p.x + s * l + c * e * 0.08, -WATER, p.z + c * l - s * e * 0.08, s * bike.speed * 0.45 + c * e * (0.5 + Math.random() * fast * 0.25), 0.8 + Math.random() * fast * 0.45, c * bike.speed * 0.45 - s * e * (0.5 + Math.random() * fast * 0.25), 0.015 + Math.random() * 0.035); }
      if (fast > 0.8 && Math.random() < dt * 3) says = 'wade';
    }
    if (this.swimmers.visible) { for (let i = 0; i < 7; i++) { const long = 47, t = this.time.value * (0.55 + i * 0.07) + i * 17, k = t % (2 * long), down = k < long, [x, z] = at((i + 1) * 2.775 + (down ? 0.6 : -0.6) - 1.39, 2 + (down ? k : 2 * long - k)); this.m.makeRotationY(TURN + (down ? 0 : PI)).setPosition(x, -WATER + 0.03 * sin(t * 4), z); this.swimmers.setMatrixAt(i, this.m); } this.swimmers.instanceMatrix.needsUpdate = true; }
    if (this.drops.visible = this.live > 0) {
      this.live -= dt; this.drop.forEach((q, i) => { if (q.y > -90) { q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < -0.3) q.y = -99; } const s = q.y < -90 ? 0 : q.r; this.m.makeScale(s, s * (1.2 + Math.abs(q.vy) * 0.25), s).setPosition(q.x, q.y, q.z); this.drops.setMatrixAt(i, this.m); }); this.drops.instanceMatrix.needsUpdate = true;
    }
    return says;
  }
}
const DEEPER = 0.95; function dark() { return 0x7d776d; }
