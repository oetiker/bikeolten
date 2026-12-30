import { LAMPLIGHT } from './hammer';
import * as THREE from 'three';
import { EYE, HEAD_AT, J, LEG_X, PART, REST, SHOULDER_X, SLOT, append, coarsen, done, empty, geometry, jobs } from './figure';
import { random } from './kit';
import { CLOTH, FLESH, FLUFF, UNDERSKIN } from './matter';
import { less } from './snow';

/**
 * Draws the people whose shapes come from figure.ts. What differs between two people - pose, build, clothes, colours - stands in
 * one row of a small float texture, written by people.ts. Each mesh only holds a list of the rows it has to draw.
 */
export { J, PART };

/** Texels per person; see `write` in people.ts. */
export const ROW = 16;

type Parts = Map<number, THREE.InstancedBufferGeometry>;
export interface Shapes { near: Parts; middle: Parts; far: Parts }
/**
 * Every garment is a mesh of its own, fine, coarse or very coarse, so that nobody pays for clothes that are not worn.
 * The browser gets a breath after every piece: the work fills the time in which the graphics card compiles its shaders.
 */
export async function shapes(): Promise<Shapes> {
  const body = [empty(), empty(), empty()], parts: Parts[] = [new Map(), new Map(), new Map()]; let busy = 0, points = 0, last = 0;
  await new Promise(f => setTimeout(f)); // not in the task of whoever asks
  for (const job of jobs()) {
    const start = performance.now(), { part, mesh, cells } = job(), coarse = empty(), far = empty(); coarsen(mesh, cells[0], coarse); if (cells[1] < 1) coarsen(coarse, cells[1], far);
    [mesh, coarse, far].forEach((m, i) => { if (!m.points) return; if (part) parts[i].set(part, geometry(m)); else append(m, body[i]); }); points += mesh.points; last += far.points;
    busy += performance.now() - start; await new Promise(f => setTimeout(f));
  }
  const start = performance.now(); body.forEach((m, i) => parts[i].set(0, geometry(m))); const all = { near: parts[0], middle: parts[1], far: parts[2] }; done(); busy += performance.now() - start;
  if (import.meta.env.DEV) console.log('people: shapes', Math.round(busy), 'ms in slices, points', points, last);
  return all;
}
/** Stands in until the shapes are ready. */
export const nobody = () => geometry(empty());

const f = (v: number) => v.toFixed(5);
const [EX, EY, EZ] = EYE;

const POSE = /* glsl */`
uniform highp sampler2D folk; attribute vec4 joint, limb, kind, mark; attribute float who;
vec4 row(int i){ return texelFetch(folk, ivec2(i, int(who + .5)), 0); }
vec3 sw(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, p.y * c + p.z * s, p.z * c - p.y * s); } // a hanging limb swings forward
vec3 ro(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.y * c + p.x * s, p.z); } // a hanging limb swings to +x
vec3 tw(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); } // forward turns to +x
/** Turn around an axis whose length is the angle. */
vec3 turn(vec3 p, vec3 r){ float a = length(r); if (a < 1e-5) return p; vec3 k = r / a; float c = cos(a), s = sin(a); return p * c + cross(k, p) * s + k * dot(k, p) * (1. - c); }
float hump(float x, float s){ x /= s; return exp(-x * x); }
vec4 build; vec4 trait; float reach_, stance_;
/** Bends the one modelled head into many: women, children, the old, and no two alike. */
vec3 headform(vec3 p){
  vec3 r = p - vec3(${HEAD_AT.map(f).join(', ')}); float side = r.x < 0. ? -1. : 1., ax = abs(r.x), fem = build.y, kid = build.z, old = build.w, front = smoothstep(.02, .1, r.z);
  float low = smoothstep(.18, .118, r.y) * smoothstep(.0, .06, r.y), chin = hump(r.y - .105, .022) * front, up = smoothstep(.18, .27, r.y);
  float nose = hump(ax, .015) * hump(r.y - .172, .024) * smoothstep(.13, .158, r.z), alar = hump(ax - .011, .007) * hump(r.y - .164, .009) * smoothstep(.13, .15, r.z);
  float cheek = hump(ax - .042, .024) * hump(r.y - .158, .026) * front, brow = hump(ax - .024, .03) * hump(r.y - .2165, .012) * smoothstep(.11, .14, r.z);
  vec2 e = vec2(ax - ${f(EX)}, r.y - ${f(EY)}); float eye = exp(-dot(e, e) / .00056) * front;
  vec3 o = r;
  o.x += side * ax * low * (trait.x * .13 - fem * .085 - kid * .03 + max(build.x, 0.) * 2.2) + side * cheek * (kid * .005 - old * .003 + max(build.x, 0.) * .07 + trait.w * .002);
  o.z += cheek * (kid * .002 - old * .003) + nose * (trait.y * .0045 - fem * .0022 - kid * .0095 + old * .0025) - brow * (fem * .0032 + kid * .0042) + chin * (trait.w * .003 - fem * .002 - kid * .007);
  o.x += side * alar * (trait.z * .0024 - fem * .0012 - kid * .002 + old * .001);
  o.y += -nose * (trait.y * .002 + old * .003 - kid * .006 - fem * .001) + eye * e.y * (kid * .3 + fem * .09) - cheek * old * .002;
  o.x += side * eye * e.x * (kid * .22 + fem * .05);
  if (o.y < .2) o.y = .2 - (.2 - o.y) * mix(1., 1. - kid * .17 + trait.w * .035 - fem * .025, smoothstep(.0, .07, r.y)); // children have a small face under a large skull
  o.y += up * (trait.z * .003 + kid * .004); o.xz = vec2(0., .05) + (o.xz - vec2(0., .05)) * (1. + up * kid * .035);
  return o + vec3(${HEAD_AT.map(f).join(', ')});
}
/** The build: broad or narrow, fat or thin, female or male, on top of the same clothes. */
vec3 shape(vec3 p){
  float fat = build.x, fem = build.y, kid = build.z, old = build.w, side = p.x < 0. ? -1. : 1., y = p.y, head = joint.y;
  if (head > .001) { vec3 q = headform(p), n = p; float k = 1. - fem * .13 - kid * .2 + max(fat, 0.) * 1.6 - old * .04; n.xz = vec2(0., -.004) + (n.xz - vec2(0., -.004)) * k; q = mix(n, q, smoothstep(1.52, 1.56, y)); if (y > 1.5 || head > .5) return q; p = mix(p, q, smoothstep(1.46, 1.5, y)); }
  float neck = smoothstep(1.45, 1.5, y), body = 1. - neck, belly = hump(y - 1.07, .15), hips = hump(y - .9, .13), waist = hump(y - 1.13, .085), chest = hump(y - 1.36, .1), front = smoothstep(-.03, .09, p.z), back = 1. - front;
  vec3 t = p;
  t.x *= 1. + body * (fat * (2.6 + 2. * belly) + fem * (.055 * hips - .075 * waist - .075 * chest) - kid * (.09 * chest + .02) - old * .04 * chest) - neck * (fem * .1 + kid * .16);
  t.z *= 1. + body * (fat * (2.2 + (1. + 6. * front) * belly) + fem * (.09 * hips * back - .05 * waist) - kid * .04) - neck * (fem * .1 + kid * .16);
  float ax = abs(p.x); t.z += body * smoothstep(.0, .08, p.z) * (fem * .03 * hump(ax - .072, .052) * hump(y - 1.285, .058) + old * .012 * belly - fem * .008 * hump(y - 1.36, .05)) + body * back * old * .012 * hump(y - 1.38, .1);
  t.y -= body * fem * .006 * hump(ax - .072, .06) * hump(y - 1.27, .06) * front;
  if (joint.z > .001) { // arms get thicker around their bone and move out with the shoulders
    vec3 S = vec3(side * ${f(SHOULDER_X)}, ${f(J.shoulder)}, 0.), a = vec3(side * ${f(Math.sin(REST))}, ${f(-Math.cos(REST))}, 0.), q = p - S; float l = dot(q, a); vec3 o = q - a * l;
    float hand = smoothstep(.5, .56, l), k = 1. + mix(fat * 5. - fem * .13 - kid * .1 - old * .05, max(fat, 0.) * 2. - fem * .1 - kid * .02, hand);
    t = mix(t, S + a * l + o * k + vec3(side * reach_, 0., 0.), smoothstep(.0, .75, joint.z));
  }
  if (limb.x > .001 && y < 1. && int(kind.x + .5) < 16) {
    vec2 c = vec2(side * ${f(LEG_X)}, 0.); float k = 1. + (fat * 3.4 + fem * .05 * smoothstep(.45, .8, y) - kid * .1 - old * .05) * smoothstep(.05, .3, y);
    t = mix(t, vec3(c + (p.xz - c) * k + vec2(side * stance_, 0.), y).xzy, smoothstep(.1, .8, limb.x));
  }
  return t;
}
bool worn(int part){ vec4 r = row(15); return part <= 20 ? ((int(r.x) >> (part - 1)) & 1) == 1 : ((int(r.y) >> (part - 21)) & 1) == 1; }
/** Elbow, twist and shoulder; the arm is spread at rest. */
void arm(inout vec3 p, inout vec3 n, float side, vec4 shoulder, vec2 twist, float curl, float wElbow, float wShoulder, float wFinger){
  vec3 S = vec3(side * (${f(SHOULDER_X)} + reach_), ${f(J.shoulder)}, 0.), E = vec3(0., ${f(-J.upperArm)}, 0.), q = ro(p - S, -side * ${f(REST)}), m = ro(n, -side * ${f(REST)}); float l = -q.y;
  if (wFinger > 0.) { vec3 K = vec3(0., -.625, 0.); float a = -side * curl * wFinger; q = K + ro(q - K, a); m = ro(m, a); }
  float t = -side * twist.y * smoothstep(.33, .53, l); q = tw(q, t); m = tw(m, t);
  float b = shoulder.w * wElbow; q = E + sw(q - E, b); m = sw(m, b);
  t = -side * twist.x * smoothstep(.02, .27, l) * wShoulder; q = tw(q, t); m = tw(m, t);
  q = turn(ro(q, side * ${f(REST)}), shoulder.xyz * wShoulder); m = turn(ro(m, side * ${f(REST)}), shoulder.xyz * wShoulder); p = S + q; n = m;
}
void pose(inout vec3 p, inout vec3 n){
  int code = int(kind.x + .5), mode = code >> 4, slot = code & 15, part = int(kind.y + .5); vec4 place = row(0), hip = row(1);
  if ((part > 0 && !worn(part)) || (part == 0 && joint.z > .9 && (p.x > 0. ? row(10).x : row(10).y) < 0.)) { p = vec3(0., -1e3, 0.); return; } // not worn, or a hand in a pocket
  build = row(9); trait = row(14); vec4 more = row(10); reach_ = max(build.x, 0.) * .55 - build.y * .013 - build.z * .02 - build.w * .008; stance_ = max(build.x, 0.) * .32; float hem = row(11).x;
  float side = p.x < 0. ? -1. : 1.; vec3 spine = joint.x * vec3(1.);
  if (mode < 2) {
    if (mode == 1 && p.y < .9 && (part == ${PART.coat} || part == ${PART.skirt})) p.y = .9 + (p.y - .9) * hem;
    if (slot == ${SLOT.top} || slot == ${SLOT.bottom}) p += n * kind.w * more.w * .012;
    float hat = row(2).w;
    if (slot == ${SLOT.hair} && hat > 0.) { float lift = smoothstep(.0, .02, p.y - ${f(HEAD_AT[1])} - hat - .06 * smoothstep(.06, -.08, p.z)); p -= n * lift * .03; } // pressed down under a hat
    if (limb.z < .5) { // everything but shoes
      #ifdef DEPTH_ONLY
      p = shape(p);
      #else
      vec3 a = normalize(abs(n.y) < .9 ? cross(n, vec3(0., 1., 0.)) : cross(n, vec3(1., 0., 0.))), b = cross(n, a), q = shape(p); const float e = .004;
      n = normalize(cross(shape(p + a * e) - q, shape(p + b * e) - q)); p = q;
      #endif
    } else p.x += side * stance_;
    if (joint.z > 0.) { bool left = side > 0.; vec4 tws = row(6); arm(p, n, side, left ? row(4) : row(5), left ? tws.xy : tws.zw, left ? more.x : more.y, joint.w, joint.z, limb.w); }
    if (limb.x > 0.) {
      vec4 L = row(7), R = row(8);
      if (mode == 1) { // coat and skirt: the front follows the leading leg, the back the trailing one
        float a = mix(R.x, L.x, smoothstep(-.12, .12, p.x)), front = smoothstep(-.09, .09, p.z), knee = max(L.z, R.z);
        a = mix(min(a, mix(a, min(L.x, R.x), .7)) - knee * .22 * smoothstep(.62, .3, p.y), max(a, mix(a, max(L.x, R.x), .7)), front);
        vec3 H = vec3(0., ${f(J.hip)}, 0.); a *= limb.x * .92; p = H + sw(p - H, a); n = sw(n, a); p.z += limb.x * front * .05 * max(0., max(L.x, R.x));
      } else {
        vec4 l = side > 0. ? L : R; l.y = side * L.y - hip.x * ${f(1 / (J.thigh + J.shin))}; float toes = side * R.y; float x = side * (${f(LEG_X)} + stance_); vec3 A = vec3(x, ${f(J.ankle)}, 0.), K = vec3(x, ${f(J.knee)}, 0.), H = vec3(x, ${f(J.hip)}, 0.);
        if (limb.z > .5 && toes > 0.) { vec3 B = vec3(x, .012, .125); toes *= smoothstep(.1, .15, p.z); p = B + sw(p - B, toes); n = sw(n, toes); } // the shoe bends at the ball
        p = A + sw(p - A, l.w * limb.z); p = K + sw(p - K, -l.z * limb.y); n = sw(sw(n, l.w * limb.z), -l.z * limb.y);
        p = H + ro(sw(p - H, l.x * limb.x), l.y * limb.x); n = ro(sw(n, l.x * limb.x), l.y * limb.x); p.y += side * hip.z * ${f(LEG_X)} * limb.x;
      }
    }
  } else if (mode < 4) { // from the right hand
    vec3 h0 = vec3(-.23, ${f(J.hand - 0.03)}, .02), h = vec3(-(${f(SHOULDER_X + Math.sin(REST) * 0.63)}) - reach_, ${f(J.shoulder - Math.cos(REST) * 0.63)}, .02), m = vec3(0., 0., 1.); arm(h, m, -1., row(5), row(6).zw, 0., 1., 1., 0.);
    p -= h0; if (mode == 3) { p = sw(p, more.z); n = sw(n, more.z); } p += h; spine = vec3(1.);
  }
  if (mode < 4) {
    if (joint.y > 0.) { vec4 h = row(3); vec3 N = vec3(0., 1.535, -.012); p = N + turn(p - N, h.xyz * joint.y) * mix(1., h.w, joint.y); n = turn(n, h.xyz * joint.y); }
    vec3 C = vec3(0., 1., 0.), s = row(2).xyz * spine; p = C + turn(p - C, s); n = turn(n, s);
    if (limb.x < 1. || mode == 1) { vec3 H = vec3(0., ${f(J.hip)}, 0.); float a = hip.z * (mode == 1 ? 1. : 1. - limb.x); p = H + ro(p - H, a); n = ro(n, a); }
    p.xy += hip.xy;
  }
  p = tw(p * hip.w, place.w) + place.xyz; n = tw(n, place.w);
}`;

/**
 * The same soft noise as GRAIN in matter.ts, but its chances are looked up instead of worked out: eight neighbours lie in two
 * texels. They are mixed here and not by the texture unit, whose coarse steps would show in the folds.
 */
const GRAIN = /* glsl */`
uniform highp sampler3D chance;
float grain3(vec3 p){ vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); ivec3 c = ivec3(i) & 31; vec4 m = mix(texelFetch(chance, c, 0), texelFetch(chance, ivec3(c.xy, (c.z + 1) & 31), 0), f.z); m.xy = mix(m.xz, m.yw, f.x); return mix(m.x, m.y, f.y); }`;
function chances(): THREE.Data3DTexture {
  const n = 32, r = random(11), one = Uint8Array.from({ length: n ** 3 }, () => r() * 256), all = new Uint8Array(n ** 3 * 4);
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let q = 0; q < 4; q++) all[i++] = one[(z * n + (y + (q >> 1)) % n) * n + (x + (q & 1)) % n];
  const t = new THREE.Data3DTexture(all, n, n, n); t.needsUpdate = true; return t;
}

const PAINT = /* glsl */`
flat varying vec3 vInk, vInk2, vInk3; flat varying ivec4 vWhat; flat varying vec4 vTrait, vMood; varying vec3 vRest; varying vec4 vMark; varying float vShade;
${GRAIN}${CLOTH}${FLESH}
float line_(float d, float w, float aa){ return 1. - smoothstep(w, w + aa, abs(d)); }
float spot(vec2 d, vec2 s){ d /= s; return exp(-dot(d, d)); }
bool has(int part){ return part <= 20 ? ((vWhat.z >> (part - 1)) & 1) == 1 : ((vWhat.w >> (part - 21)) & 1) == 1; }`;

/** Slots, patterns and ages arrive as numbers; the colour of every thread is made here. */
const COLOR = /* glsl */`
  vec3 ink = vInk, r = vRest; int slot = vWhat.x, part = vWhat.y, style = int(vMood.z + .5), pattern = style & 7; float seed = vMood.w, age = vMood.x;
  float relief = 0., gloss = .9, px = max(length(fwidth(r)), 1e-5), near_ = 1. - smoothstep(.003, .01, px), aa = px, ax = abs(r.x); bool cloth = false, flesh = false;
  if (slot == ${SLOT.face} || slot == ${SLOT.skin}) {
    flesh = true; gloss = .56; ink *= vec3(.97, .9, .85); vec3 q = r; q.y -= ${f(HEAD_AT[1])}; q.z -= ${f(HEAD_AT[2])};
    if (slot == ${SLOT.skin}) {
      float u = vMark.y; relief = flesh_(r, .5, 9., px, ink); // knuckles and finger tips are redder
      if (part == 0) { ink *= mix(vec3(1.), vec3(1.04, .88, .84), .6 * hump(u - .087, .012) + .5 * hump(u - .13, .01) + .5 * smoothstep(.155, .175, u)); relief += -.0006 * near_ * hump(fract((u - .086) / .04) - .5, .08) * step(.1, u); }
    } else {
      relief = flesh_(r, 0., 9., px, ink); float X = ax * 100., Y = q.y * 100., a = aa * 100., front = smoothstep(.085, .115, q.z), tone = dot(ink, vec3(.3, .6, .1)); vec3 red = mix(vec3(1.04, .84, .8), vec3(1.02, .9, .88), smoothstep(.35, .1, tone));
      ink *= mix(vec3(1.), red, front * (.75 * spot(vec2(X - 4.1, Y - 16.4), vec2(1.9, 1.5)) + .7 * spot(vec2(X, Y - 16.6), vec2(1.2, .9))) + .45 * vMark.w);
      ink *= 1. - (.1 + .1 * age) * front * spot(vec2(X - 2.9, Y - 18.7), vec2(1.7, .7)); // under the eyes
      // Hair shadow on the scalp, so that no bald rim shows at the edge of the hair.
      float az = atan(ax, q.z - .055), hl = az < .95 ? 26.9 - 2.2 * smoothstep(.5, .95, az) : az < 1.2 ? mix(24.7, 18.2, smoothstep(.95, 1.2, az)) : az < 2. ? 20.8 : mix(20., 13.6, smoothstep(2., 2.6, az));
      float root = grain3(vec3(r.xz * 520., r.y * 160.)); if (!has(${PART.ring})) ink = mix(ink, vInk2 * .55, smoothstep(-.5, .9, Y - hl + (root - .5) * 1.4) * .9 * (1. - vMark.w));
      if (front > 0.) {
        if (has(${PART.beard})) {
          float top_ = X < 2.4 ? 15.6 - X * .2 : 15.1 + (X - 2.4) * .95, b = smoothstep(-.3, .8, top_ - Y + (root - .5) * 1.2) * smoothstep(.55, 1.05, length(vec2(X / 2.3, (Y - 13.55) / 1.)) + (root - .5) * .35) * smoothstep(8.2, 9.2, Y);
          ink = mix(ink, vInk2 * (.6 + .6 * grain3(vec3(r.xy * 480., 3.))), b * (seed < .4 ? .45 : .85)); relief += .0006 * root * b * near_; gloss = mix(gloss, .8, b);
        }
        // Lips.
        float s = Y - 13.66 - .03 * X * X, w = 1. - smoothstep(2., 2.45, X), up = .62 * (1. - X * X / 5.6) - .14 * exp(-X * X * 6.), low = .86 * sqrt(max(0., 1. - X * X / 5.4));
        float lips = w * smoothstep(-low - a, -low + .12 + a, s) * (1. - smoothstep(up - .1 - a, up + a, s));
        ink = mix(ink, ink * mix(vec3(.93, .62, .6), vec3(.95, .55, .58), max(0., vTrait.x)), lips * (.55 + .3 * max(0., vTrait.x))); gloss = mix(gloss, .42, lips); ink *= 1. - .55 * w * line_(s, .03, a + .07);
        ink *= 1. - .5 * spot(vec2(X - .62, Y - 16.), vec2(.3, .2));
        // Lash line, crease of the lid, brows.
        float ex = X - ${f(EX * 100)}, lash = Y - 20.24 + .14 * (ex + .2) * (ex + .2); ink *= 1. - .78 * line_(lash, .05, a + .06) * step(abs(ex), 1.35);
        ink *= 1. - .28 * line_(lash - .42, .03, a + .12) * smoothstep(1.5, 1.1, abs(ex)); ink *= 1. - .3 * line_(Y - 19.42 - .16 * ex * ex, .03, a + .08) * step(abs(ex), 1.2);
        float bx = X - 3.3, by = Y - 21.95 - vTrait.w * .15 + .1 * bx * bx - .1 * bx, thick = (has(${PART.brows}) ? .36 : .2) * smoothstep(2.1, .6, abs(bx + .3));
        ink = mix(ink, vInk2 * .7, smoothstep(thick + .16 + a, thick - .06, abs(by) + (root - .5) * .25) * smoothstep(2.15, 1.6, abs(bx)) * .8);
        if (age > .3) { // years
          float f_ = age * near_; relief -= .0006 * f_ * line_(X - 2.05 - (16.4 - Y) * .42, .06, .22 + a) * smoothstep(12.6, 13.6, Y) * smoothstep(16.8, 15.8, Y);
          ink *= 1. - .2 * f_ * line_(X - 2.05 - (16.4 - Y) * .42, .04, .2 + a) * smoothstep(12.6, 13.6, Y) * smoothstep(16.8, 15.8, Y);
          ink *= 1. - .13 * f_ * line_(fract(Y * .8 + .1 * sin(X)) - .5, .03, .14 + a) * smoothstep(23., 23.6, Y) * smoothstep(4.4, 3., X); ink *= 1. - .16 * f_ * line_(fract(Y * 1.6 + X * .3) - .5, .04, .2 + a) * smoothstep(4.6, 5., X) * smoothstep(6., 5.2, X) * smoothstep(1.4, .5, abs(Y - 19.8));
        }
      }
    }
  } else if (slot == ${SLOT.eye}) {
    vec3 d = normalize(vec3(ax, r.y, r.z) - vec3(${f(EX)}, ${f(HEAD_AT[1] + EY)}, ${f(HEAD_AT[2] + EZ)})); vec2 g = d.xy - vec2((r.x < 0. ? -1. : 1.) * vTrait.y - .03, vTrait.z - .02); float l = length(g), e = max(fwidth(l), .02);
    vec3 iris = seed < .45 ? vec3(.055, .028, .014) : seed < .7 ? vec3(.1, .16, .21) : vec3(.1, .11, .05); if (dot(vInk, vec3(.33)) < .16) iris = vec3(.03, .016, .01);
    ink = mix(iris * (.6 + 1.1 * smoothstep(.22, .48, l)), vec3(.5, .46, .43) - vec3(0., .09, .09) * smoothstep(.55, .85, abs(d.x)), smoothstep(.46, .46 + e, l)); ink *= smoothstep(.2, .2 + e, l) * .97 + .03; ink *= mix(.35, 1., smoothstep(.42, .0, d.y));
    gloss = .32; if (vMood.y > .5) { ink = vInk * vec3(.85, .74, .68); gloss = .6; }
  } else if (slot == ${SLOT.hair}) {
    // Strands run away from the crown; a few lighter ones, dark between the locks.
    bool wild = part == ${PART.curly}; vec3 d = vec3(normalize(vMark.xy + 1e-5), vMark.z); vec3 q = wild ? r * 210. : vec3(d.x * 34., d.y * 34., d.z * 15.); if (part == ${PART.bun} || part == ${PART.tail}) if (r.z < -.105) q = vec3(r.x * 380., r.y * 30., r.z * 380.);
    float a = grain3(q * vec3(4.2, 4.2, 1.)), b = grain3(q * vec3(1.3, 1.3, .8) + 4.), c = grain3(q * vec3(.42, .42, .6) + 9.);
    ink *= mix(1., .45 + .5 * a + .45 * b + .25 * c, near_ * .8 + .2) * (.75 + .35 * vShade); ink += ink * .5 * step(.78, a) * near_; relief = near_ * (.0009 * a + .0022 * b + .003 * c); gloss = .5;
  } else if (slot == ${SLOT.top}) {
    cloth = true; float seam = vMark.x * 10., v = vMark.y, t = vMark.z; bool sleeve = t > -.5, front = r.z > .02 && !sleeve, collar = vMark.w > 3.5; vec3 g = vec3(r.x, r.y + r.x * .6, r.z);
    float f1 = front ? 1. : 0.;
    if (part == ${PART.jumper}) { // knitted: ribs at the edges, rows of stitches between them
      float rib = max(smoothstep(.94, .93, v) * (sleeve ? 0. : 1.), sleeve ? smoothstep(.475, .485, t) : 0.), a = sleeve ? atan(r.z, dot(r.xy - vec2(sign(r.x) * ${f(SHOULDER_X)}, ${f(J.shoulder)}), vec2(sign(r.x) * ${f(Math.cos(REST))}, ${f(Math.sin(REST))}))) * .055 : atan(r.x, r.z) * .15;
      relief = cloth_(g, .55, 9., px, ink); if (pattern == 1) ink = mix(ink, vInk2, smoothstep(-aa, aa, abs(fract(v / .07) - .5) * .07 - .0195) * (1. - rib)); if (pattern == 4) ink = mix(ink, vInk2, smoothstep(1.2 - aa, 1.2 + aa, v) * (1. - smoothstep(1.3 - aa, 1.3 + aa, v)));
      float fine = 1. - smoothstep(.0006, .0022, px); relief += near_ * rib * .0016 * sin(a * 900.) + fine * (1. - rib) * .0007 * (sin(a * 1500. + 2. * sin(v * 1300.)) + .6 * sin(v * 1300.)); ink *= 1. - .14 * near_ * rib * (1. - sin(a * 900.)) * .5; gloss = .95;
    } else if (part == ${PART.puffer}) {
      relief = cloth_(g, .35, seam, px, ink); float b = fract(v / .058), e = min(b, 1. - b); relief += .0035 * grain3(vec3(r.x * 60., v * 18., r.z * 60.)) * (1. - smoothstep(.0, .35, e)); ink *= .72 + .28 * smoothstep(0., .13, e); gloss = .48;
      ink *= 1. - near_ * f1 * .6 * line_(r.x, .0022, aa); if (collar) ink *= .95;
    } else if (part == ${PART.coat}) { // wool; a V with what is worn below, lapels, buttons, pockets
      relief = cloth_(g, .45, seam, px, ink); float w = max(0., (r.y - 1.18) * .24), in_ = f1 * (1. - smoothstep(w - aa, w + aa, ax)) * step(.0005, w); ink *= .9 + .2 * grain3(r * 420.) * near_;
      float lap = w + .045 * smoothstep(1.17, 1.3, r.y); if (r.y > 1.17) { ink *= 1. - .4 * near_ * f1 * line_(ax - lap, .0012, aa + .002) * (1. - in_); ink *= 1. - .4 * near_ * f1 * line_(r.y - 1.385 + (ax - w) * .5, .001, aa) * step(ax, lap); }
      if (r.y < 1.18) { ink *= 1. - .5 * near_ * f1 * line_(r.x - .022, .001, aa + .001); for (int i = 0; i < 3; i++) { float d = length(vec2(r.x + .012, r.y - 1.13 + float(i) * .11)); if (front) { ink = mix(ink, ink * .28, (1. - smoothstep(.0095, .0095 + aa, d)) * near_); } } }
      ink *= 1. - .4 * near_ * f1 * line_(r.y - .985 + (ax - .1) * .15, .002, aa) * smoothstep(.055, .06, ax) * smoothstep(.15, .145, ax); if (r.z < -.02 && r.y < .86) ink *= 1. - .5 * near_ * line_(r.x, .0015, aa);
      if (in_ > 0.) { vec3 u = vInk2; float rl = cloth_(g, .3, 9., px, u); if (style > 15) u *= 1. - .35 * line_(r.x, .0012, aa); ink = mix(ink, u * mix(.55, 1., smoothstep(0., .02, w - ax)), in_); relief = mix(relief, rl, in_); } gloss = .96;
    } else {
      relief = cloth_(g, part == ${PART.jacket} || collar ? .8 : .5, seam, px, ink);
      if (part == ${PART.tee}) {
        if (pattern == 1) ink = mix(ink, vInk2, smoothstep(-aa, aa, abs(fract(v / .045) - .5) * .045 - .0135)); if (pattern == 4 && front) { vec2 c = vec2(r.x, r.y - 1.29) / .055; ink = mix(ink, vInk2, (1. - smoothstep(1., 1. + aa * 18., length(c))) * step(.25, abs(fract(c.y * 1.6 + c.x * .7) - .5) + .1)); }
        ink *= 1. - .3 * near_ * (line_(sleeve ? t - .185 : v - .9, .0008, aa)); ink *= 1. - .25 * near_ * line_(length(vec3(r.x, (r.y - 1.5) * .9, r.z + .012)) - .082, .001, aa);
      } else if (!collar) { // jacket: zip in a placket, slanted pockets, yoke, hem and cuffs
        ink *= 1. - f1 * near_ * (.3 * line_(ax - .017, .0008, aa) + .75 * line_(r.x, .0026, aa)); if (front && ax < .004) { ink = mix(ink, vec3(.3), near_ * .6 * step(.5, fract(r.y / .006)) * (1. - smoothstep(.001, .003, px))); gloss = .4; } relief += f1 * .0012 * (1. - smoothstep(.015, .018, ax));
        float pk = abs((r.x < 0. ? -1. : 1.) * r.x - .118 + (r.y - 1.) * .32); ink *= 1. - .6 * f1 * near_ * (1. - smoothstep(.0022, .0022 + aa, pk)) * step(abs(r.y - .99), .07); relief += f1 * .0014 * (1. - smoothstep(.006, .008, pk)) * step(abs(r.y - .99), .078);
        float edge_ = sleeve ? t - .492 : .9 - v; ink *= 1. - .35 * near_ * line_(edge_, .0009, aa); ink *= mix(1., .9, smoothstep(-aa, aa, edge_)); ink *= 1. - .3 * near_ * line_(r.y - 1.345 + ax * .1, .0009, aa) * (sleeve ? 0. : 1.); if (pattern == 3) { ink = mix(ink, vInk2, smoothstep(1.345 - aa, 1.345 + aa, r.y + ax * .1)); }
        gloss = .78;
      } else if (part == ${PART.shirt}) { ink = vInk2 * .97; }
    }
    if (!sleeve && r.y > 1.02 && !collar) { // straps lie on the cloth
      if (has(${PART.backpack}) && r.z > -.09) { float d = abs(ax - .104 + (r.y - 1.2) * .05), s = (1. - smoothstep(.019, .019 + aa, d)) * smoothstep(1.1, 1.11, r.y); ink = mix(ink, vInk3 * .6 * (1. - .3 * line_(d - .015, .0008, aa)), s); relief += .004 * (1. - smoothstep(.017, .021, d)) * smoothstep(1.1, 1.11, r.y); }
      if (has(${PART.bag})) { float d = abs((r.x + .1) * .84 + (r.y - 1.44) * .54), s = 1. - smoothstep(.014, .014 + aa, d); ink = mix(ink, vInk3 * .55, s); relief += .003 * (1. - smoothstep(.012, .016, d)); }
    }
  } else if (slot == ${SLOT.bottom}) {
    cloth = true; bool denim = seed > .45 && part != ${PART.skirt}; relief = cloth_(r, part == ${PART.skirt} ? .3 : .75, part == ${PART.skirt} ? 9. : (r.y > .97 ? 9. : vMark.x * 10.), px, ink); gloss = .93;
    if (part == ${PART.skirt} && pattern > 2) { vec2 c = abs(fract(vec2(atan(r.x, r.z) * 2.86, r.y / .075)) - .5); ink = mix(ink, vInk2, .4 * step(.32, c.x) + .4 * step(.32, c.y)); }
    if (denim) { ink *= .92 + .34 * smoothstep(.0, .07, r.z) * spot(vec2(ax - .09, r.y - .66), vec2(.05, .17)) + .16 * spot(vec2(ax - .09, r.y - .49), vec2(.05, .05)); ink *= .9 + .2 * grain3(vec3(r.x * 700., r.y * 90., r.z * 700.)) * near_; }
    if (part != ${PART.skirt}) { ink *= 1. - .35 * near_ * line_(ax - .09 - (r.y - .9) * .4, .0012, aa) * step(.02, r.z) * step(.88, r.y); ink *= 1. - .3 * near_ * line_(r.y - vMark.w - (part == ${PART.shorts} ? .525 : .075), .0008, aa); if (r.z < -.03) { vec2 b = abs(vec2(ax - .085, r.y - .915)) - vec2(.05, .055); ink *= 1. - .35 * near_ * line_(max(b.x, b.y), .001, aa); } }
  } else if (slot == ${SLOT.tights}) { if (style > 15) { flesh = true; gloss = .6; ink *= vec3(.97, .9, .85); relief = flesh_(r, 0., 9., px, ink); } else { cloth = true; relief = cloth_(r, .12, 9., px, ink); gloss = .8; } if (r.y < .16 && style > 15) { cloth = true; ink = vInk2 * .8; relief = .0008 * sin(atan(r.x - sign(r.x) * .088, r.z) * 40.) * near_; } }
  else if (slot == ${SLOT.shoe}) {
    float y = vMark.y, z = vMark.z, X = vMark.w; bool sport = part == ${PART.sneaker}; float s = sport ? .0275 : .0225; gloss = sport ? .75 : .42; relief = .0004 * grain3(r * 260.) * near_;
    if (sport) { vec3 b = vInk2; float toe = smoothstep(.15 - aa, .15 + aa, z + y * .4); ink = mix(ink, ink * .72, toe); float side_ = line_(z - .045 - (y - .03) * .8, .006, aa) + line_(z - .07 - (y - .03) * .8, .006, aa); ink = mix(ink, b, clamp(side_, 0., 1.) * step(.022, abs(X)) * step(.033, y) * step(y, .075) * .85);
      if (abs(X) < .02 && z > .02 && z < .115 && y > .045) { ink = mix(ink, ink * .5, near_); if (fract((z + y) / .0135) < .42) { ink = mix(ink, vec3(.7), near_); relief += .0015; } } }
    else { ink *= 1. - .4 * near_ * line_(z - .098 + X * X * 14., .0008, aa); if (abs(X) < .014 && z > .012 && z < .078 && y > .05 && fract(z / .013) < .35) { ink *= .4; } ink *= .85 + .25 * grain3(r * 60.); }
    ink = mix(ink, sport ? vec3(.6, .58, .54) : vec3(.025, .02, .018), 1. - smoothstep(s, s + aa, y)); if (y < s) { gloss = .85; ink *= 1. - .4 * near_ * line_(y - .012, .0008, aa); }
  } else if (slot == ${SLOT.accent}) {
    cloth = true; float a = vMark.w; if (part == ${PART.beanie}) { float rib = sin(a * 46.); relief = near_ * .0017 * rib + .002 * grain3(r * 60.); ink *= .86 + .14 * mix(1., .5 + .5 * rib, near_); }
    else if (part == ${PART.cap}) { relief = cloth_(r, .12, 9., px, ink); ink *= 1. - .35 * near_ * line_(fract(a / 1.0472 + .5) - .5, .003, aa * 12.) * step(${f(HEAD_AT[1] + 0.238)}, r.y); if (r.z > .07 && r.y < ${f(HEAD_AT[1] + 0.262)}) ink *= .93; }
    else if (part == ${PART.hat}) { relief = .0012 * grain3(r * 240.) * near_; ink *= .86 + .22 * grain3(r * 320.); float y = vMark.y; ink = mix(ink, vInk2 * .35, smoothstep(.258, .258 + aa, y) * (1. - smoothstep(.284, .284 + aa, y))); }
    else if (part == ${PART.veil}) relief = cloth_(r, .5, 9., px, ink); else { relief = cloth_(r * 1.4, .6, 9., px, ink) + .0009 * sin(r.y * 700. + 3. * sin(r.x * 700.)) * (1. - smoothstep(.0008, .003, px)); if (seed > .6) ink = mix(ink, vInk2, step(.5, fract((r.y + r.x * .3) / .055)) * .75); }
  } else if (slot == ${SLOT.bag}) { cloth = true; relief = cloth_(r, part == ${PART.bag} || part == ${PART.pram} ? .12 : .45, vMark.x > 5. ? 9. : abs(vMark.x) * 10., px, ink); gloss = .7; }
  else if (slot == ${SLOT.dark}) { gloss = .35; if (part == ${PART.phone}) gloss = .15; }
  else { gloss = .3; ink = vec3(.4); }
  diffuseColor.rgb = ink * mix(1., vShade, slot == ${SLOT.face} ? .75 : .9);`;

const HUMP = 'float hump(float x, float s){ x /= s; return exp(-x * x); }';

export function materials(folk: THREE.DataTexture): { show: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const show = less(new THREE.MeshStandardMaterial({ roughness: 0.9 })), depth = new THREE.MeshDepthMaterial(), uniform = { value: folk }, chance = chances();
  show.onBeforeCompile = s => {
    s.uniforms.folk = uniform; s.uniforms.chance = { value: chance };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${POSE} flat varying vec3 vInk, vInk2, vInk3; flat varying ivec4 vWhat; flat varying vec4 vTrait, vMood; varying vec3 vRest; varying vec4 vMark; varying float vShade;
      vec3 ink_(float f){ int c = int(f + .5); return pow(vec3(c >> 16, (c >> 8) & 255, c & 255) / 255., vec3(2.2)); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        vec3 at_ = position, objectNormal = normal; vRest = position; vShade = kind.z; vMark = mark; pose(at_, objectNormal);
        int slot = int(kind.x + .5) & 15, part_ = int(kind.y + .5); vec4 A = row(12), B = row(13), M = row(11), G = row(3); vec4 bits = row(15);
        vInk = ink_(slot == ${SLOT.skin} || slot == ${SLOT.face} || slot == ${SLOT.eye} ? A.x : slot == ${SLOT.hair} ? A.y : slot == ${SLOT.top} ? A.z : slot == ${SLOT.bottom} ? A.w : slot == ${SLOT.shoe} ? B.x : slot == ${SLOT.accent} ? B.y : slot == ${SLOT.bag} ? B.z : slot == ${SLOT.tights} ? bits.z : 1315860.);
        vInk2 = ink_(slot == ${SLOT.face} ? A.y : B.w); vInk3 = ink_(B.z);
        vWhat = ivec4(slot, part_, int(bits.x + .5), int(bits.y + .5));
        vTrait = vec4(build.y, bits.w, M.w, trait.w); vMood = vec4(build.w, step(100., M.z), M.y, fract(M.z));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = at_;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HUMP + PAINT)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gloss;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        { // Folds and seams tilt the normal, as with a bump map, but from the height computed above.
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), a = cross(dy, normal), b = cross(normal, dx); float det = dot(dx, a) * faceDirection;
          // Limited, because the height jumps at seams and edges and would glitter there.
          float hx = clamp(dFdx(relief), -.6 * length(dx), .6 * length(dx)), hy = clamp(dFdy(relief), -.6 * length(dy), .6 * length(dy));
          normal = normalize(abs(det) * normal - sign(det) * (hx * a + hy * b) * near_);
        }`)
      // Lamps that are off and lamps behind the surface light nothing, but three would still work out their gloss.
      .replace('#include <lights_fragment_begin>', `
        #undef RE_Direct
        #define RE_Direct(light, at, n, v, c, m, r) if ((light).visible && dot(n, (light).direction) > 0.) RE_Direct_Physical(light, at, n, v, c, m, r)
        #include <lights_fragment_begin>`)
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        float edge = 1. - saturate(dot(normal, normalize(vViewPosition)));
        if (cloth) { ${FLUFF} } if (flesh) { ${UNDERSKIN} }
        ${LAMPLIGHT}`);
  };
  depth.onBeforeCompile = s => {
    s.uniforms.folk = uniform;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n#define DEPTH_ONLY\n' + POSE).replace('#include <begin_vertex>', 'vec3 transformed = position, turned_ = normal; pose(transformed, turned_);');
  };
  return { show, depth };
}
