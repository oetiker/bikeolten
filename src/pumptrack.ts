/** The surface of the pumptrack as src/ground.ts draws it: one fine mesh, and in the shader asphalt, gravel, grass and paint from the picture of distances. Plan and heights are in src/pumptrack-plan.ts. */
import * as THREE from 'three';
import { device } from './device';
import { box, model, piece, random, tube } from './kit';
import { EAVES, FENCE, FRAME, NEAR, PARASOLS, RAMP, REACH, SEATS, STONES, TABLES, TUB, YOUNG, field, rideOn, spline, surfaceMesh } from './pumptrack-plan';
import { less } from './snow';
import type { Tile } from './tile';

/** The mesh, measured from the middle of its tile. */
export function trackGeometry(tile: Tile): THREE.BufferGeometry {
  const { points, index } = surfaceMesh(), pos = new Float32Array(points.length * 3), nor = new Int8Array(points.length * 4), lean: [number, number] = [0, 0], g = new THREE.BufferGeometry();
  points.forEach(([x, z], i) => { const y = spline(x, z, lean), l = 127 / Math.hypot(lean[0], 1, lean[1]); pos.set([x - tile.cx, y, z - tile.cz], i * 3); nor.set([-lean[0] * l, l, -lean[1] * l], i * 4); });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setIndex(new THREE.BufferAttribute(points.length > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1)); return g;
}

/** Uniforms of the variant TRACK of the ground's shader. */
export const trackPlan = { trackMap: { value: null as THREE.Texture | null } };
/** Paints the picture of distances; it goes with the tile. */
export function openPlan() {
  const f = field(device.kind === 'full' ? 0.125 : 0.16), t = new THREE.DataTexture(f.data, f.width, f.height); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; trackPlan.trackMap.value = t; return t;
}
export function closePlan() { trackPlan.trackMap.value?.dispose(); trackPlan.trackMap.value = null; }

const [x, z, w, h] = FRAME.map(v => v.toFixed(1));
/** Which surface: takes the place of what the masks of the tile say. */
export const TRACK_KIND = /* glsl */`
  vec2 where_ = (p - vec2(${x}, ${z})) / vec2(${w}, ${h}); vec4 plan_ = textureGrad(trackMap, where_, dpx / vec2(${w}, ${h}), dpy / vec2(${w}, ${h}));
  vec2 inside = (plan_.rg - .5) * ${(2 * REACH).toFixed(1)}; float soft = max(px * .7, .008), rag = (noise(p * 5.) - .5) * .22 + (noise(p * 17.) - .5) * .12;
  float tarred = smoothstep(-soft, soft, inside.x), gritty = (1. - tarred) * smoothstep(-.06 - soft, .06 + soft, inside.y + rag);
  a = vec3(tarred, 0., 1. - max(tarred, gritty)); b = vec3(0.); raw = tarred;`;
/** What the grass, the asphalt and the gravel look like there. */
export const TRACK_COLOUR = /* glsl */`
  // Along the asphalt the earth is bare, on steep sides the grass is dry.
  float steep = 1. - normalize(vN).y, bare = smoothstep(-.42, -.1, inside.x + rag * 1.6) * (1. - tarred) * (1. - gritty), dry = smoothstep(-1.5, -.2, inside.x + rag * 2.5) * smoothstep(.02, .16, steep + n2 * .06);
  col = mix(col, vec3(.21, .185, .095) * (1. + n1 * .6 * fine + n2 * .5 * mid), dry * .55 * a.b * snowless);
  col = mix(col, vec3(.27, .225, .165) * (1. + n1 * .5 * fine + n2 * .3 * mid), bare * .85);
  col *= 1. - .45 * smoothstep(-.07, -.01, inside.x) * (1. - tarred) * fine; // the asphalt is a hand thick
  col = mix(col, vec3(.56, .53, .47) * (1. + n1 * .22 * fine + n2 * .1 * mid + n3 * .12), gritty);
  // Dust gathers in the hollows and along the edges, tyres keep the middle dark.
  float dust = (1. - smoothstep(0., .9, inside.x + n2 * .9)) * .3 + smoothstep(.55, .85, noise(p * .7 + 9.)) * .16;
  col = mix(col, vec3(.225, .222, .216), dust * tarred * mid);
  float line = (plan_.b * ${NEAR.toFixed(1)}), hue = texelFetch(trackMap, ivec2(where_ * vec2(textureSize(trackMap, 0))), 0).a * 2.55;
  float painted = tarred * (1. - smoothstep(.115 - soft, .115 + soft, line)) * (1. - .35 * smoothstep(.6, .8, noise(p * 11.)) * fine);
  if (px > .12) painted *= .23 / max(.23, px * 1.2);
  col = mix(col, hue > 1.5 ? vec3(.72, .5, .07) : hue > .5 ? vec3(.58, .07, .065) : vec3(.78), painted);
  rough = mix(rough, 1., gritty);`;

type P3 = [x: number, y: number, z: number];
const { sin, cos, hypot, atan2 } = Math, STEEL = 0x9aa1a5, WOOD = 0x8a6a48, RED = 0xc2181f, PALE = 0xb8b4aa;
/** Everything that stands on the place, in one mesh, and the wires of the fence, which one looks through. */
export function trackThings(tile: Tile): THREE.Mesh[] {
  const parts: THREE.BufferGeometry[] = [], rnd = random(11), add = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { parts.push(piece(g, color, x, y, z, rx, ry, rz)); };
  const bar = (a: P3, b: P3, r: number, color: number, n = 5) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = tube(r, r, d.length(), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); };
  /** Four corners in a plane, seen from both sides. */
  const sheet = (q: P3[], color: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0].flatMap(i => q[i]), 3)); g.computeVertexNormals(); parts.push(piece(g, color)); };
  // Heaps of round stones, thicker in the middle.
  for (const [x, z, r] of STONES) for (let i = 0, n = Math.round(26 + r * 26); i < n; i++) { const d = r * Math.sqrt((i + 0.5) / n), a = i * 2.4 + rnd() * 0.5, s = 0.09 + rnd() * 0.08, px = x + d * sin(a), pz = z + d * cos(a), tone = 0.72 + rnd() * 0.28; add(new THREE.OctahedronGeometry(s), new THREE.Color(0.8 * tone, 0.79 * tone, 0.75 * tone).getHex(), px, spline(px, pz) + 0.02 + 0.1 * (1 - d / r), pz, rnd() * 3, rnd() * 3, rnd() * 3); }
  // Red edge of the two flat roofs, and the glass front towards the place.
  for (const ring of [[[-710, 858.2], [-704.9, 857.6], [-703.2, 873.2], [-708.4, 873.8]], [[-708.1, 875.7], [-702.7, 875.3], [-702.2, 882], [-707.5, 882.4]]]) ring.forEach(([x, z], i) => { const [a, b] = ring[(i + 1) % 4], l = hypot(a - x, b - z); add(box(0.14, 0.42, l + 0.14), RED, (x + a) / 2, EAVES - 0.1, (z + b) / 2, 0, atan2(a - x, b - z)); });
  { const [x, z, a, b] = [-704.75, 859, -703.45, 871.6], turn = atan2(a - x, b - z); add(box(0.08, 1.3, hypot(a - x, b - z)), 0x2c3538, (x + a) / 2, EAVES - 1.35, (z + b) / 2, 0, turn); for (let i = 0; i <= 6; i++) add(box(0.12, 1.36, 0.07), 0xd7dadb, x + (a - x) * i / 6, EAVES - 1.35, z + (b - z) * i / 6, 0, turn); }
  // Two white sails on posts in front of it.
  for (const z of [861.6, 866.4]) { const c: P3[] = [[-703.9, 417.7, z - 2], [-700.4, 417.1, z - 2.1], [-700, 417.7, z + 2], [-703.6, 417.1, z + 2]]; sheet(c, 0xe9e8e3); for (const [x, y, w] of c.slice(1, 3)) bar([x, spline(x, w) - 0.1, w], [x, y + 0.1, w], 0.045, STEEL); }
  for (const [x, z, a] of SEATS) { const y = spline(x, z); add(box(0.42, 0.07, 1.9), WOOD, x, y + 0.45, z, 0, a); for (const e of [-0.75, 0.75]) add(box(0.4, 0.46, 0.14), PALE, x + e * sin(a), y + 0.2, z + e * cos(a), 0, a); }
  TABLES.forEach(([x, z, a], i) => { const y = spline(x, z), wood = [0x4a4038, 0xb08a4a, 0x4a4038][i], put = (w: number, h: number, l: number, u: number, up: number, color: number) => add(box(w, h, l), color, x + u * cos(a), y + up, z - u * sin(a), 0, a); put(0.75, 0.06, 1.9, 0, 0.74, wood); put(0.28, 0.05, 1.9, -0.68, 0.45, wood); put(0.28, 0.05, 1.9, 0.68, 0.45, wood); for (const e of [-0.65, 0.65]) add(box(1.5, 0.08, 0.08), STEEL, x + e * sin(a), y + 0.4, z + e * cos(a), 0, a), add(box(0.1, 0.75, 0.1), STEEL, x + e * sin(a), y + 0.36, z + e * cos(a), 0, a); });
  for (const [x, z] of PARASOLS) { const y = spline(x, z); add(tube(0.25, 0.28, 0.1, 10), 0x55585a, x, y + 0.04, z); bar([x, y, z], [x, y + 2.5, z], 0.025, 0xd8d8d4); add(new THREE.ConeGeometry(1.35, 0.5, 8), RED, x, y + 2.35, z); }
  { const [x, z] = TUB, y = spline(x, z); add(tube(0.7, 0.6, 0.5, 14), 0x6d5a44, x, y + 0.22, z); add(new THREE.IcosahedronGeometry(0.5, 1), 0x4f7a34, x, y + 0.55, z); }
  // Young trees: a stake beside each and a dark mat round its foot.
  for (const [x, z] of YOUNG) { const y = spline(x, z); bar([x + 0.22, y - 0.1, z], [x + 0.22, y + 1.9, z], 0.035, 0xa58a62); bar([x, y + 1.6, z], [x + 0.22, y + 1.6, z], 0.02, 0x3a3a38, 4); add(tube(0.12, 0.2, 0.4, 8), 0x2f3a30, x, y + 0.15, z); }
  // Start ramp: a steel floor in pieces along the same curve the wheels take, platform, stairs on its south side and railings.
  { const { x0, x1, foot, edge, back, top } = RAMP, wide = x1 - x0, mid = (x0 + x1) / 2, n = 10, at = (z: number) => rideOn(mid, z);
    for (let i = 0; i < n; i++) { const a = foot + (edge - foot) * i / n, b = foot + (edge - foot) * (i + 1) / n, l = hypot(b - a, at(b) - at(a)); add(box(wide, 0.05, l + 0.01), STEEL, mid, (at(a) + at(b)) / 2 - 0.03, (a + b) / 2, -atan2(at(b) - at(a), b - a)); }
    add(box(wide + 3, 0.08, back - edge), STEEL, mid + 1.5, top - 0.045, (edge + back) / 2);
    for (const x of [x0, x1, x1 + 3]) for (const z of [edge, back]) bar([x, spline(x, z) - 0.2, z], [x, top + 1.05, z], 0.04, STEEL);
    const rail = (a: P3, b: P3) => { for (const h of [0.35, 0.7, 1.05]) bar([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], h > 1 ? 0.03 : 0.015, STEEL, 4); };
    rail([x0, top, edge], [x0, top, back]); rail([x0, top, back], [x1 + 3, top, back]); rail([x1, top, edge], [x1 + 3, top, edge]); for (const x of [x0 - 0.06, x1 + 0.06]) rail([x, at(foot + 1.2) - 0.1, foot + 1.2], [x, top, edge]);
    for (let i = 0; i < 9; i++) { const y0 = spline(x1 + 4, 854); add(box(0.32, 0.05, 1.2), STEEL, x1 + 3.15 + i * 0.28, top - 0.1 - (top - y0) * (i + 1) / 10, edge + 1.6); } }
  // Fence towards the car park.
  const [[ax, az], [bx, bz]] = FENCE, long = hypot(bx - ax, bz - az), posts = Math.round(long / 3), net: number[] = [], foot = (t: number): P3 => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, spline(x, z), z]; };
  for (let i = 0; i <= posts; i++) { const a = foot(i / posts); bar([a[0], a[1] - 0.2, a[2]], [a[0], a[1] + 4, a[2]], 0.035, STEEL); if (i) { const b = foot((i - 1) / posts), up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]]; for (const h of [0.05, 2, 3.95]) bar(up(a, h), up(b, h), 0.012, STEEL, 3); net.push(...up(a, 0), ...up(b, 0), ...up(b, 3.95), ...up(a, 0), ...up(b, 3.95), ...up(a, 3.95)); } }
  const wires = new THREE.BufferGeometry(); wires.setAttribute('position', new THREE.Float32BufferAttribute(net, 3)); wires.computeVertexNormals();
  return [new THREE.Mesh(model(...parts), solidPaint), new THREE.Mesh(wires, wirePaint)].map((m, i) => { m.geometry.translate(-tile.cx, 0, -tile.cz); m.castShadow = !i; return m; });
}
const solidPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), wirePaint = less(new THREE.MeshStandardMaterial({ color: 0x8d9498, roughness: 0.7, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
