/**
 * Shape and movement of a crow: one geometry for near and one for far, moved in the vertex shader. Metres; the bird looks along +z, its feet stand at the origin.
 * The body is modelled lying flat with the hips at the origin, as in flight; standing it is tilted up. Wings and tail exist twice, folded and spread.
 */
import * as THREE from 'three';

const enum Part { Body, Head, Jaw, Wing, Tail, Leg }
const enum Ink { Feather, Bill, Eye, Leg, Quill }
type Vec = [number, number, number];

/** Hips above the feet, pivot of the neck, shoulder and hinge of the bill. */
const HIP = 0.142, NECK: Vec = [0, 0.018, 0.118], SHOULDER: Vec = [0.04, 0.026, 0.078], HINGE: Vec = [0, 0.036, 0.206];
/** Outline of the body from tail to forehead: z, middle, half width, half height. */
const RINGS = [[-0.135, 0.004, 0.007, 0.005], [-0.112, 0.002, 0.021, 0.018], [-0.075, -0.002, 0.036, 0.034], [-0.03, -0.006, 0.05, 0.05], [0.02, -0.007, 0.057, 0.058], [0.065, 0, 0.054, 0.055], [0.1, 0.011, 0.041, 0.044],
  [0.13, 0.024, 0.0325, 0.036], [0.157, 0.036, 0.029, 0.031], [0.18, 0.043, 0.0275, 0.0285], [0.2, 0.0445, 0.0225, 0.0235], [0.214, 0.042, 0.0145, 0.0165], [0.221, 0.0405, 0.0095, 0.012]];
const UPPER = [[0.2, 0.0425, 0.011, 0.014], [0.221, 0.0425, 0.0092, 0.0112], [0.243, 0.0405, 0.0072, 0.0092], [0.262, 0.0362, 0.0046, 0.0066], [0.2765, 0.0295, 0.0014, 0.0022]];
const LOWER = [[0.2, 0.037, 0.0095, 0.007], [0.222, 0.0345, 0.008, 0.0062], [0.244, 0.0328, 0.0058, 0.0048], [0.27, 0.0292, 0.0012, 0.0014]];

const clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
/** Value of a column of RINGS at z. */
const at = (z: number, k: number) => { let i = 0; while (i < RINGS.length - 2 && RINGS[i + 1][0] < z) i++; const a = RINGS[i], b = RINGS[i + 1]; return mix(a[k], b[k], clamp((z - a[0]) / (b[0] - a[0]), 0, 1)); };

/** `at`, `open`: folded and spread; `info`: part, share of the movement, ink, brightness; `uv`: across and along the feathers. */
class Mould {
  private at: number[] = []; private open: number[] = []; private info: number[] = []; private uv: number[] = []; private index: number[] = [];
  point(a: Vec, b: Vec, part: Part, share: number, ink: Ink, shade = 1, u = 0, v = 0) { this.at.push(...a); this.open.push(...b); this.info.push(part, share, ink, shade); this.uv.push(u, v); return this.at.length / 3 - 1; }
  quad(a: number, b: number, c: number, d: number) { this.index.push(a, b, c, a, c, d); }
  /** A round body through rings; the neck bends gradually. */
  loft(rings: number[][], n: number, part: Part, ink: Ink, below = 0) {
    let last: number[] = [];
    rings.forEach(([z, y, w, h], i) => {
      const row: number[] = []; for (let k = 0; k <= n; k++) {
        const a = k / n * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), p: Vec = [s * w, y + (c < 0 && below ? c * h * below : c * h), z], bend = part === Part.Body ? smooth(z, 0.075, 0.15) : 1;
        row.push(this.point(p, p, bend > 0 && part === Part.Body ? Part.Head : part, bend, ink, 0.8 + 0.2 * c, k / n, z * 10));
      }
      if (i) for (let k = 0; k < n; k++) this.quad(last[k], row[k], row[k + 1], last[k + 1]); last = row;
    });
  }
  /** A thin sheet of rows of points, folded and spread. */
  sheet(rows: { a: Vec; b: Vec; u: number; v: number }[][], part: Part, ink: Ink, flip: boolean) {
    const id = rows.map(r => r.map(p => this.point(p.a, p.b, part, 1, ink, 1, p.u, p.v)));
    for (let i = 1; i < id.length; i++) for (let k = 1; k < id[i].length; k++) if (flip) this.quad(id[i - 1][k - 1], id[i][k - 1], id[i][k], id[i - 1][k]); else this.quad(id[i - 1][k - 1], id[i - 1][k], id[i][k], id[i][k - 1]);
  }
  build(): THREE.InstancedBufferGeometry {
    const normals = (p: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(this.index); g.computeVertexNormals(); return g.getAttribute('normal') as THREE.BufferAttribute; };
    const g = new THREE.InstancedBufferGeometry(), four = (a: ArrayLike<number>) => { const n = a.length / 3, out = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = a[i * 3 + k]; return out; };
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('spread', new THREE.Float32BufferAttribute(this.open, 3));
    const pack = (a: ArrayLike<number>) => { const f = four(a), out = new Int8Array(f.length); for (let i = 0; i < f.length; i++) out[i] = Math.round(f[i] * 127); return new THREE.BufferAttribute(out, 4, true); };
    g.setAttribute('normal', pack(normals(this.at).array)); g.setAttribute('normal2', pack(normals(this.open).array));
    g.setAttribute('info', new THREE.Float32BufferAttribute(this.info, 4)); g.setAttribute('plume', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); return g;
  }
}

/** The spread wing: distance from the shoulder, front and rear edge. */
const ARM = [[0, 0.004, -0.15], [0.055, 0.012, -0.152], [0.115, 0.026, -0.158], [0.17, 0.036, -0.152], [0.215, 0.026, -0.14], [0.25, 0.01, -0.122]];
/** Tips of the outer flight feathers from the front to the rear, from the shoulder; and where they lie when folded. */
const FINGERS = [[0.375, 0.05, 0.015], [0.415, 0.022, 0.013], [0.43, -0.018, 0.0125], [0.42, -0.06, 0.012], [0.39, -0.1, 0.013], [0.345, -0.13, 0.014]];

function wing(m: Mould, side: 1 | -1, fine: boolean) {
  const [sx, sy, sz] = SHOULDER, spans = fine ? [0, 1, 2, 3, 4, 5] : [0, 3, 5], chords = fine ? [0, 0.3, 0.62, 1] : [0, 1];
  // Folded it lies on the flank like a shell: from the back down to the thigh, from the bend of the wing to the rump.
  const rows = spans.map(i => chords.map(c => {
    const [s, front, rear] = ARM[i], t = i / 5, z = mix(0.092 - 0.02 * Math.abs(t - 0.45), -0.125 + 0.05 * t * t, c), turn = mix(1.42, -0.42, t * (0.72 + 0.28 * c)), r = 1.09 + 0.05 * Math.sin(Math.PI * c);
    const a: Vec = [side * Math.max(0.014, at(z, 2)) * Math.cos(turn) * r, at(z, 1) + Math.max(0.016, at(z, 3)) * Math.sin(turn) * r + 0.002, z];
    return { a, b: [side * (sx + s), sy + 0.013 * Math.sin(Math.PI * Math.min(1, c * 1.3)) - 0.01 * c, sz + mix(front, rear, c)] as Vec, u: s * 10, v: c };
  }));
  m.sheet(rows, Part.Wing, Ink.Feather, side > 0);
  const [, front, rear] = ARM[5], list = fine ? FINGERS : [FINGERS[1], FINGERS[3], FINGERS[5]], n = list.length;
  list.forEach(([out, z1, wide], k) => {
    // Feathers overlap where they begin and stand apart at the tip.
    const z0 = mix(front - 0.014, rear + 0.02, k / (n - 1)), dx = out - 0.2, dz = z1 - z0, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, w = (fine ? 1 : 1.7) * wide, low = k * 0.0016;
    const row = (t: number, broad: number, u: number) => [-1, 1].map(e => {
      const bend = 0.012 * t * t, back = mix(-0.035, -0.262 + 0.009 * k, t), up = mix(0.028, 0.017, t) - low, fold: Vec = [side * (mix(0.036, 0.011, t) + 0.0012 * k), up + e * mix(0.013, 0.006, t) * (0.6 + 0.4 * broad), back];
      return { a: fold, b: [side * (sx + 0.2 + dx * t + nx * e * w * broad), sy - 0.006 + bend - low, sz + z0 + dz * t + nz * e * w * broad] as Vec, u: 3 + k + e * 0.5, v: u };
    });
    m.sheet((fine ? [row(0, 1.5, 0), row(0.45, 1.25, 0.4), row(0.86, 0.85, 0.8), row(1, 0.3, 1)] : [row(0, 1.4, 0), row(1, 0.6, 1)]), Part.Wing, Ink.Quill, side < 0);
  });
}

function leg(m: Mould, side: 1 | -1, fine: boolean) {
  const x = side * 0.024, foot = x * 1.25, n = fine ? 7 : 3, line = [[HIP - 0.012, x, 0.004, 0.024], [0.1, x, -0.006, 0.017], [0.072, x, -0.016, 0.0065], [0.066, x, -0.018, 0.0042], [0.036, mix(x, foot, 0.5), -0.008, 0.0036], [0.006, foot, 0, 0.0042]];
  let last: number[] = [];
  line.forEach(([y, lx, z, r], i) => {
    const row: number[] = []; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, p: Vec = [lx + Math.sin(a) * r, y, z + Math.cos(a) * r * (i < 2 ? 1.35 : 1)]; row.push(m.point(p, p, Part.Leg, side, i < 3 ? Ink.Feather : Ink.Leg, i < 3 ? 0.7 : 1, 0, 0)); }
    if (i) for (let k = 0; k < n; k++) m.quad(last[k], last[k + 1], row[k + 1], row[k]); last = row;
  });
  if (!fine) return;
  for (const [a, long] of [[-0.42, 0.034], [0, 0.042], [0.42, 0.034], [Math.PI, 0.026]]) {
    const dx = Math.sin(a), dz = Math.cos(a), w = 0.0034, p = (l: number, e: number, y: number): Vec => [foot + dx * l + dz * e, y, dz * l - dx * e], q = (v: Vec) => m.point(v, v, Part.Leg, side, Ink.Leg);
    const b = [q(p(0, -w, 0.003)), q(p(0, 0, 0.0085)), q(p(0, w, 0.003))], c = [q(p(long * 0.75, -w * 0.8, 0.0015)), q(p(long * 0.75, 0, 0.006)), q(p(long * 0.75, w * 0.8, 0.0015))], d = q(p(long, 0, 0.0005));
    for (const k of [0, 1]) { m.quad(b[k], c[k], c[k + 1], b[k + 1]); m.quad(c[k], d, d, c[k + 1]); }
  }
}

/** `fine`: with toes, eyes, single flight feathers and a bill that opens; otherwise about a hundred triangles. */
export function crowShape(fine: boolean): THREE.InstancedBufferGeometry {
  const m = new Mould(), n = fine ? 14 : 5; m.loft(fine ? RINGS : [0, 2, 4, 6, 8, 10, 12].map(i => RINGS[i]), n, Part.Body, Ink.Feather);
  if (fine) { m.loft(UPPER, 8, Part.Head, Ink.Bill, 0.45); m.loft(LOWER, 6, Part.Jaw, Ink.Bill); } else m.loft([UPPER[0], UPPER[2], UPPER[4]], 3, Part.Head, Ink.Bill);
  // Tail: a narrow stack when folded, a rounded fan when spread.
  const across = fine ? [-1, -0.6, -0.2, 0.2, 0.6, 1] : [-1, 0, 1];
  m.sheet([0, 0.5, 1].map(t => across.map(e => { const long = 0.128 + 0.02 * (1 - e * e), turn = e * 0.44, y = 0.006 - 0.005 * Math.abs(e) - 0.01 * t; return { a: [e * mix(0.013, 0.027, t), y, -0.1 - (long + 0.012) * t] as Vec, b: [mix(e * 0.016, Math.sin(turn) * long * 1.12, t), y + 0.002, -0.1 - Math.cos(turn) * long * t] as Vec, u: 3 + e * 2.5, v: t }; })), Part.Tail, Ink.Quill, false);
  for (const side of [1, -1] as const) {
    wing(m, side, fine); leg(m, side, fine);
    if (fine) { const r = 0.0047, c: Vec = [side * 0.0245, 0.0505, 0.193], ring: number[] = []; for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI * 2, p: Vec = [c[0], c[1] + Math.sin(a) * r, c[2] + Math.cos(a) * r]; ring.push(m.point(p, p, Part.Head, 1, Ink.Eye)); }
      const p: Vec = [c[0] + side * 0.0032, c[1], c[2]], top = m.point(p, p, Part.Head, 1, Ink.Eye); for (let k = 0; k < 6; k++) if (side > 0) m.quad(top, ring[k + 1], ring[k], ring[k]); else m.quad(top, ring[k], ring[k + 1], ring[k + 1]); }
  }
  return m.build();
}

const v3 = (v: readonly number[]) => `vec3(${v.map(x => x.toFixed(4)).join(', ')})`;
/**
 * wings: spread 0 to 1, phase of the beat, strength of the beat, tilt of the body (up is positive); head: pitch and yaw against the body, phase and length of the steps;
 * more: legs out 0 to 1, bill open 0 to 1, rook 0 or 1, head drawn in 0 to 1.
 */
const POSE = /* glsl */`
attribute vec3 spread; attribute vec4 normal2, info; attribute vec4 wings, head, more;
vec2 spin(vec2 v, float a){ float s = sin(a), c = cos(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
void pose(inout vec3 p, inout vec3 n){
  int part = int(info.x + .5); float w = info.y;
  if (part == ${Part.Leg}) {
    float up = clamp(p.y / ${HIP.toFixed(3)}, 0., 1.), a = head.z + (w > 0. ? 0. : 3.1416);
    p.z += head.w * sin(a) * (1. - up); p.y += min(1., head.w * 24.) * .022 * max(0., cos(a)) * (1. - up);
    p = mix(vec3(p.x * .5, ${(HIP - 0.01).toFixed(3)}, -.05), p, more.x); return;
  }
  if (part == ${Part.Wing}) {
    float o = wings.x, side = sign(spread.x), beat = wings.z, t = wings.y; vec3 q = spread;
    float out_ = abs(q.x) - ${SHOULDER[0].toFixed(3)}, inner = min(out_, .17), outer = max(out_ - .17, 0.);
    float a = .1 + beat * (.12 + .78 * sin(t)), b = a - .06 + beat * .62 * sin(t - 1.), rise = max(0., cos(t)) * beat; // the hand follows the arm and is drawn in on the way up
    q.x = side * (${SHOULDER[0].toFixed(3)} + cos(a) * inner + cos(b) * outer * (1. - .3 * rise)); q.y += sin(a) * inner + sin(b) * outer; q.z -= outer * .45 * rise;
    vec3 m = normal2.xyz; m.xy = spin(m.xy, side * (outer > 0. ? b : a));
    p = mix(p, q, o); n = normalize(mix(n, m, o));
  } else if (part == ${Part.Tail}) { p = mix(p, spread, wings.x * .85); n = mix(n, normal2.xyz, wings.x); }
  else if (w > 0.) {
    if (part == ${Part.Jaw}) { vec3 h = p - ${v3(HINGE)}; h.zy = spin(h.zy, -.42 * more.y); p = h + ${v3(HINGE)}; w = 1.; }
    p += w * vec3(0., -.012, -.03) * more.w; p.z += w * .017 * sin(head.z * 2. + .6) * min(1., head.w * 24.);
    vec3 h = p - ${v3(NECK)}; h.zy = spin(h.zy, head.x * w); n.zy = spin(n.zy, head.x * w); h.xz = spin(h.xz, -head.y * w); n.xz = spin(n.xz, -head.y * w); p = h + ${v3(NECK)};
  }
  p.zy = spin(p.zy, wings.w); n.zy = spin(n.zy, wings.w);
  p.y += ${HIP.toFixed(3)} - .024 * wings.x * wings.z * sin(wings.y);
}`;

export function crowMaterials(): { show: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const show = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, side: THREE.DoubleSide }), depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  show.defines = { ...show.defines, SNOW: '0.00' }; // no snow on their backs, see src/snow.ts
  show.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 plume; varying vec2 vPlume; varying float vShade, vFront; flat varying vec2 vInk;${POSE}`)
      .replace('#include <beginnormal_vertex>', 'vec3 at_ = position, objectNormal = normal; vPlume = plume; vInk = vec2(info.z, more.z); vShade = info.w; vFront = info.x < 2.5 && info.x > .5 ? position.z : 0.; pose(at_, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = at_;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlume; varying float vShade, vFront; flat varying vec2 vInk;')
      .replace('#include <color_fragment>', /* glsl */`
        int ink_ = int(vInk.x + .5); float gloss_ = .4, fine_ = 1. - smoothstep(.004, .02, length(fwidth(vPlume)) * .1); vec3 coat_ = vec3(.0105, .011, .013) * vShade;
        if (ink_ == ${Ink.Feather}) { // coverts in rows like scales on the wing, loose feathers on the body
          vec2 q = vPlume * vec2(6., 9.); q.x += .5 * mod(floor(q.y), 2.); vec2 f = fract(q); float rim = smoothstep(.55, 1., length(vec2((f.x - .5) * 1.7, f.y)));
          coat_ *= 1. + fine_ * (.75 * rim - .3); gloss_ += .16 * rim * fine_;
        } else if (ink_ == ${Ink.Quill}) { float f = abs(fract(vPlume.x) - .5) * 2.; coat_ *= 1. + fine_ * (.9 * smoothstep(.75, 1., f) + .6 * smoothstep(.12, .0, f) - .2); gloss_ = .36; }
        else if (ink_ == ${Ink.Bill}) { coat_ = mix(vec3(.013, .013, .015), vec3(.27, .25, .23), vInk.y * smoothstep(.262, .235, vFront)); gloss_ = .3; }
        else if (ink_ == ${Ink.Eye}) { coat_ = vec3(.012, .007, .004); gloss_ = .06; }
        else { coat_ = vec3(.014, .013, .013); gloss_ = .55; }
        if (ink_ == 0) coat_ = mix(coat_, vec3(.3, .28, .26), vInk.y * smoothstep(.197, .212, vFront)); // the bare face of a rook
        diffuseColor.rgb = coat_;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gloss_;')
      // Blue and violet on the feathers where the light grazes them.
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        if (ink_ == ${Ink.Feather} || ink_ == ${Ink.Quill}) { float edge_ = 1. - saturate(dot(normal, normalize(vViewPosition)));
          vec3 sheen_ = mix(vec3(.72, .86, 1.12), vec3(.84, .8, 1.08), edge_); reflectedLight.directSpecular *= sheen_ * .8; reflectedLight.indirectSpecular *= sheen_ * .75; }`);
  };
  depth.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + POSE).replace('#include <begin_vertex>', 'vec3 transformed = position, turned_ = vec3(0., 1., 0.); pose(transformed, turned_);'); };
  return { show, depth };
}
