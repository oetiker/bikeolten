/**
 * Toulouse, "Der König von Olten": bronze cat with a golden crown on a pillar of green stone, on the Kaplaneiplatz at the end of the Zielempgasse.
 * Place from OpenStreetMap (node 5986957030), confirmed by a photo; proportions of cat, pillar and lettering measured in the photo. No texture: the letters are cut as geometry.
 */
import * as THREE from 'three';
import { device } from './device';
import { GRAIN } from './matter';
import { type Field, type Look, type Vec, blend, bone, both, carve, cast, dress, egg, join, melt, sweep } from './sculpt';
import type { Tile } from './tile';
import { TILE } from './tile';
import type { World } from './world';

/** Middle of the pillar; the cat looks along `turn`, across the square to the lane. */
export const STATUE = { x: -14.14, z: 78.08, turn: 2.036 };
/** Side of the pillar and its height above the paving, metres. */
const SIDE = 0.4, HEIGHT = 1.35;
/** What the shader draws; a share of 0.4 more keeps the snow off, as from the face. */
const KIND = { plain: 0, fur: 1, stone: 2 }, BARE = 0.4;

const BITS = TILE * 2;
/** The pillar is solid for the bike. */
export function guardStatue(t: Tile) {
  const { x, z } = STATUE; if (x < t.x0 - 1 || x > t.x0 + TILE + 1 || z < t.z0 - 1 || z > t.z0 + TILE + 1) return;
  for (let r = 0; r < BITS; r++) for (let c = 0; c < BITS; c++) if (Math.hypot(t.x0 + (c + 0.5) / 2 - x, t.z0 + (r + 0.5) / 2 - z) < 0.5) t.solid[r * (BITS / 8) + (c >> 3)] |= 1 << (c & 7);
}

/* ---- The cat. Metres, paws on y = 0, looking along +z, its left at +x. ---- */
const BRONZE: Look = { color: 0x31271f, rough: 0.35, metal: 0.55, kind: KIND.fur };
const HEAD: Vec = [0, 0.503, 0.052], TURN = 0.2, NOD = -0.09, BIG = 1.13; // the head is turned a little to the cat's left and slightly raised; BIG: its scale
const toHead = (x: number, y: number, z: number): Vec => {
  const a = (x - HEAD[0]) / BIG, b = (y - HEAD[1]) / BIG, c = (z - HEAD[2]) / BIG, u = a * Math.cos(TURN) - c * Math.sin(TURN), w = c * Math.cos(TURN) + a * Math.sin(TURN);
  return [u, b * Math.cos(NOD) + w * Math.sin(NOD), w * Math.cos(NOD) - b * Math.sin(NOD)];
};
const headMatrix = new THREE.Matrix4().makeTranslation(...HEAD).multiply(new THREE.Matrix4().makeRotationY(TURN)).multiply(new THREE.Matrix4().makeRotationX(NOD)).scale(new THREE.Vector3(BIG, BIG, BIG));

const TAIL: [number, number, number, number][] = [[0.02, 0.05, -0.135, 0.034], [0.085, 0.036, -0.15, 0.033], [0.14, 0.032, -0.095, 0.032], [0.155, 0.032, -0.02, 0.031], [0.135, 0.034, 0.055, 0.03], [0.09, 0.044, 0.108, 0.029], [0.03, 0.052, 0.128, 0.028], [-0.035, 0.051, 0.123, 0.026], [-0.08, 0.04, 0.088, 0.022], [-0.1, 0.028, 0.04, 0.016]];
const tail = blend(0.012, ...TAIL.slice(1).map((b, i) => bone(TAIL[i].slice(0, 3) as Vec, TAIL[i][3], b.slice(0, 3) as Vec, b[3])));

const trunk = blend(0.05, bone([0, 0.125, -0.052], 0.112, [0, 0.3, 0.005], 0.084), egg([0, 0.285, 0.03], [0.076, 0.095, 0.068]), bone([0, 0.32, 0.01], 0.079, [0, 0.47, 0.028], 0.06));
const haunch = both(egg([0.072, 0.092, -0.037], [0.054, 0.093, 0.104], -0.25)), shoulder = both(egg([0.055, 0.245, 0.032], [0.036, 0.074, 0.05]));
const legs = both(blend(0.012, bone([0.043, 0.225, 0.055], 0.04, [0.038, 0.04, 0.088], 0.029), egg([0.038, 0.021, 0.116], [0.031, 0.0225, 0.044])));
const body: Field = (x, y, z) => {
  let d = melt(melt(trunk(x, y, z), haunch(x, y, z), 0.022), shoulder(x, y, z), 0.03);
  d = melt(d, legs(x, y, z), 0.018);
  return Math.max(melt(d, tail(x, y, z), 0.006), -y); // flat below, where it sits on the stone
};

const skull = blend(0.028, egg([0, 0.008, 0], [0.061, 0.053, 0.062]), both(egg([0.03, -0.017, 0.022], [0.032, 0.031, 0.036])), egg([0, -0.004, 0.043], [0.026, 0.028, 0.034]));
const muzzle = blend(0.01, both(egg([0.0125, -0.0215, 0.069], [0.0165, 0.0135, 0.0165])), egg([0, -0.034, 0.061], [0.014, 0.011, 0.015]), bone([0, 0.012, 0.055], 0.0115, [0, -0.0085, 0.079], 0.0085));
const nose = egg([0, -0.0085, 0.0865], [0.0085, 0.006, 0.006]), brow = both(egg([0.028, 0.0205, 0.044], [0.019, 0.007, 0.011], 0.4)), socket = both(egg([0.0275, 0.0055, 0.064], [0.0122, 0.0068, 0.0085]));
const root = both(egg([0.036, 0.036, -0.005], [0.028, 0.02, 0.016]));
const headField: Field = (x, y, z) => {
  const [a, b, c] = toHead(x, y, z); let d = melt(skull(a, b, c), muzzle(a, b, c), 0.016);
  d = carve(melt(d, brow(a, b, c), 0.012), socket(a, b, c), 0.007); return melt(melt(d, nose(a, b, c), 0.003), root(a, b, c), 0.014);
};
const cat: Field = (x, y, z) => y > 0.6 ? headField(x, y, z) : melt(body(x, y, z), headField(x, y, z), 0.035);

const RUBBED = new THREE.Color(0x7c634a), DEEP = new THREE.Color(0x241a13), smooth = THREE.MathUtils.smoothstep;
/** Where hands and light have polished the bronze it is lighter. */
const wear = (x: number, y: number, z: number, c: THREE.Color, f: number[]) => {
  const chest = smooth(z, 0.055, 0.095) * smooth(y, 0.1, 0.3) * (1 - smooth(y, 0.36, 0.42)), [a, b, e] = toHead(x, y, z), face = y > 0.44 ? smooth(e, 0.035, 0.085) * 0.55 + smooth(b, 0.05, 0.1) * 0.15 : 0;
  c.lerp(DEEP, 0.35 * (1 - smooth(y, 0.02, 0.14))).lerp(RUBBED, Math.min(0.75, chest * 0.42 + face)); f[3] = 0.55 + chest * 0.45; if (y > 0.44) f[2] += BARE * smooth(e, 0.02, 0.045);
  if (y > 0.44 && nose(a, b, e) < 0.0025) c.lerp(DEEP, 0.3);
};
/** The coordinates of the fur run along the hairs in y: down the body, along the tail, from the nose backwards on the head. */
function comb(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), at = g.getAttribute('grainAt');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < 0.09 && tail(x, y, z) < 0.004) at.setXYZ(i, y, Math.atan2(x, z) * 0.14, Math.hypot(x, z)); else if (y > 0.44) { const [a, b, c] = toHead(x, y, z); at.setXYZ(i, a, b * 0.6 - c * 0.8, b * 0.8 + c * 0.6); }
  }
  return g;
}

/** One eye: an almond of pale bronze with an upright pupil, between two lids. `side` 1 is the cat's left. */
function eye(side: number, fine: boolean): THREE.BufferGeometry {
  const across = fine ? 12 : 6, up = fine ? 6 : 4, pos: number[] = [], col: number[] = [], index: number[] = [], iris = new THREE.Color(0xe0c08c), rim = new THREE.Color(0x9a7a4e), slit = new THREE.Color(0x120d0a), c = new THREE.Color();
  const W = 0.0122, H = 0.0078, on = (u: number, v: number): Vec => { // u and v from -1 to 1; the outer corner lies higher and further back
    const x = u * W, y = v * H * (1 - Math.abs(u) ** 2.2) + u * 0.0022; return [side * (0.0275 + x), 0.0055 + y, 0.0602 - x * 0.62 - 16 * x * x - 20 * y * y];
  };
  for (let j = 0; j <= up; j++) for (let i = 0; i <= across; i++) {
    const u = i / across * 2 - 1, v = j / up * 2 - 1, p = on(u, v), r = Math.hypot((u + 0.05) * W, v * H); pos.push(...p);
    c.copy(iris).lerp(rim, smooth(r, 0.004, 0.0085)); if (Math.abs(u + 0.05) < 0.17 * (1 - Math.abs(v) ** 2) + 0.03 && Math.abs(v) < 0.95) c.copy(slit); col.push(c.r, c.g, c.b);
    if (i && j) { const e = j * (across + 1) + i, a = e - across - 2; index.push(...side > 0 ? [a, a + 1, e, a, e, e - 1] : [a, e, a + 1, a, e - 1, e]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  dress(g, { color: 0xffffff, rough: 0.22, metal: 0.25, kind: BARE }); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (!fine) return g;
  const lid = Array.from({ length: 16 }, (_, i): Vec => { const w = i / 16 * Math.PI * 2, [x, y, z] = on(Math.cos(w), Math.sign(Math.sin(w)) * Math.abs(Math.sin(w)) ** 0.8); return [x, y, z + 0.0004]; });
  return join(g, sweep(lid, 0.0014, { color: 0x2e2118, rough: 0.4, metal: 0.5, kind: BARE }, { sides: 5, closed: true }));
}

/** An ear: a leaf of bronze standing in the head, round behind and hollow in front. */
function ear(side: number, fine: boolean): THREE.BufferGeometry {
  const round = fine ? 14 : 8, rows = fine ? 7 : 4, pos: number[] = [], index: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= round; i++) {
    const t = j / rows, w = i / round * Math.PI * 2, r = 0.0265 * (1 - t ** 1.35) ** 0.85 + 0.0011, c = Math.cos(w), q = Math.sin(w), deep = q > 0 ? -0.5 * smooth(t, 0.05, 0.3) * r * q * q + 0.0016 * q : 0.62 * r * q;
    pos.push(side * (0.0315 + 0.0165 * t + c * r), 0.022 + 0.086 * t, -0.004 - 0.007 * t + deep - c * r * 0.3);
    if (i && j) { const e = pos.length / 3 - 1, a = e - round - 2; index.push(...side > 0 ? [a, e, a + 1, a, e - 1, e] : [a, a + 1, e, a, e, e - 1]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals(); return dress(g, BRONZE);
}

/** The crown: a ring that opens like a flower into six points, inside and outside. */
function crown(fine: boolean): THREE.BufferGeometry {
  const POINTS = 6, round = POINTS * (fine ? 6 : 4), rows = fine ? 4 : 3, pos: number[] = [], col: number[] = [], index: number[] = [], gold = new THREE.Color(0xe2a94c), brown = new THREE.Color(0x8a5a26), c = new THREE.Color();
  for (const wall of [0, 1]) for (let j = 0; j <= rows; j++) for (let i = 0; i <= round; i++) {
    const w = i / round * Math.PI * 2, tip = Math.abs((i / round * POINTS % 1) * 2 - 1) ** 1.1, h = 0.046 + 0.037 * tip, y = j / rows * h, r = 0.0235 + 0.0165 * (y / 0.085) ** 1.4 + 0.0012 * Math.cos(i / round * POINTS * Math.PI * 2) - wall * (0.0022 * (1 - j / rows) + 0.0002);
    pos.push(Math.sin(w) * r * 0.88, y, Math.cos(w) * r * 0.88); c.copy(brown).lerp(gold, smooth(y, 0.002, 0.05)).multiplyScalar(wall ? 0.5 : 0.86 + 0.14 * tip); col.push(c.r, c.g, c.b);
    if (i && j) { const e = pos.length / 3 - 1, a = e - round - 2; index.push(...wall ? [a, e, a + 1, a, e - 1, e] : [a, a + 1, e, a, e, e - 1]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  dress(g, { color: 0xffffff, rough: 0.3, metal: 0.6 }); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g.applyMatrix4(new THREE.Matrix4().makeRotationX(-0.12)).translate(0, 0.051, -0.008);
}

function buildCat(coarse: number, fine: number, near: boolean): THREE.BufferGeometry {
  const neck = 0.43, parts = [comb(cast(cat, [-0.18, -0.04, -0.22], [0.22, neck + coarse, 0.19], coarse, BRONZE, wear, 0.03)), comb(cast(cat, [-0.1, neck - coarse * 0.3, -0.07], [0.1, 0.645, 0.18], fine, BRONZE, wear, 0.018))];
  const onHead = [eye(1, near), eye(-1, near), ear(1, near), ear(-1, near), crown(near)];
  if (near) { // mouth and the line below the nose
    const dark: Look = { color: 0x17100c, rough: 0.6, metal: 0.2, kind: BARE }, lip = (s: number): Vec[] => [[0, -0.0235, 0.0835], [s * 0.006, -0.0275, 0.0838], [s * 0.0135, -0.0285, 0.0795], [s * 0.021, -0.0245, 0.071]];
    onHead.push(sweep([[0, -0.0135, 0.0905], [0, -0.0235, 0.084]], 0.0009, dark, { sides: 4 }), sweep(lip(1), 0.001, dark, { sides: 4, steps: 8 }), sweep(lip(-1), 0.001, dark, { sides: 4, steps: 8 }));
  }
  if (near) for (const x of [0.0275, 0.0485]) for (const s of [1, -1]) { // between the toes
    const f = Math.sqrt(1 - ((x - 0.038) / 0.031) ** 2); parts.push(sweep([-0.35, 0.05, 0.4, 0.75].map((w): Vec => [s * x, 0.021 + Math.sin(w) * 0.0225 * f, 0.116 + Math.cos(w) * 0.044 * f]), 0.0011, { color: 0x140f0b, rough: 0.6, metal: 0.2 }, { sides: 4 }));
  }
  for (const g of onHead) parts.push(g.applyMatrix4(headMatrix));
  return join(...parts).translate(0, HEIGHT, 0.022);
}

/* ---- The pillar and its letters. ---- */
type Stroke = [number, number][];
const arc = (x: number, y: number, a: number, b: number, from: number, to: number, n = 16): Stroke => Array.from({ length: n + 1 }, (_, i) => { const w = (from + (to - from) * i / n) * Math.PI / 180; return [x + Math.cos(w) * a, y + Math.sin(w) * b]; });
const O = arc(0.42, 0.5, 0.42, 0.5, 90, 450, 18);
/** Capitals drawn for this stone: width, then strokes; the height is 1. */
const LETTERS: Record<string, [number, ...Stroke[]]> = {
  T: [0.62, [[0, 0.97], [0.62, 0.97]], [[0.31, 0.97], [0.31, 0]]], O: [0.84, O], Ö: [0.84, O, [[0.24, 1.13], [0.24, 1.24]], [[0.6, 1.13], [0.6, 1.24]]],
  U: [0.64, [[0, 1], [0, 0.32], ...arc(0.32, 0.32, 0.32, 0.32, 180, 360, 9), [0.64, 1]]], L: [0.46, [[0, 1], [0, 0.03], [0.46, 0.03]]],
  S: [0.5, [...arc(0.25, 0.755, 0.22, 0.225, 35, 250, 8), ...arc(0.24, 0.265, 0.24, 0.245, 75, -150, 9)]], E: [0.48, [[0.48, 0.97], [0, 0.97], [0, 0.03], [0.48, 0.03]], [[0, 0.52], [0.4, 0.52]]],
  D: [0.72, [[0, 0], [0, 0.98], [0.2, 0.98], ...arc(0.24, 0.5, 0.48, 0.48, 85, -85, 10), [0.2, 0.02], [0, 0.02]]], R: [0.54, [[0, 0], [0, 0.98], [0.22, 0.98], ...arc(0.24, 0.735, 0.24, 0.245, 85, -85, 7), [0, 0.49]], [[0.24, 0.49], [0.54, 0]]],
  K: [0.56, [[0, 1], [0, 0]], [[0.52, 1], [0.02, 0.46]], [[0.16, 0.6], [0.56, 0]]], N: [0.66, [[0, 0], [0, 1], [0.66, 0], [0.66, 1]]], I: [0.02, [[0.01, 1], [0.01, 0]]],
  G: [0.8, [...arc(0.42, 0.5, 0.42, 0.5, 40, 318, 14), [0.76, 0.18], [0.76, 0.46], [0.52, 0.46]]], V: [0.68, [[0, 1], [0.34, 0], [0.68, 1]]],
};
/** Height of the top of a line below the top of the stone, height of the letters, width of the line. */
const LINES: [string, number, number, number, number, number][] = [['TOULOUSE', 0.25, 0.06, 0.352, 0.0054, 0x0b1613], ['DER', 0.327, 0.04, 0.078, 0.0048, 0xe9eee8], ['KÖNIG', 0.383, 0.04, 0.148, 0.0048, 0xe9eee8], ['VON', 0.437, 0.036, 0.09, 0.0048, 0xe9eee8], ['OLTEN', 0.487, 0.046, 0.168, 0.0048, 0xe9eee8]];

/** The words as grooves: two slopes that meet in the depth, drawn a hair in front of the polished face. */
function inscription(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], index: number[] = [], z = SIDE / 2 + 0.0004, c = new THREE.Color();
  for (const [word, down, high, wide, thick, color] of LINES) {
    c.set(color); const set = [...word].map(l => LETTERS[l]), gap = (wide / high - set.reduce((n, l) => n + l[0], 0)) / (set.length - 1); let x = -wide / 2; const foot = HEIGHT - down - high;
    for (const [w, ...strokes] of set) {
      for (const s of strokes) {
        const p = s.map(([a, b]) => [x + a * high, foot + b * high]), n = p.length, ring = Math.hypot(p[0][0] - p[n - 1][0], p[0][1] - p[n - 1][1]) < 1e-6;
        const way = (i: number) => { const a = p[i], b = p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
        for (let i = 0; i < n; i++) {
          const a = i ? way(i - 1) : ring ? way(n - 2) : way(0), b = i < n - 1 ? way(i) : ring ? way(0) : a, l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1, t = [(a[0] + b[0]) / l, (a[1] + b[1]) / l], k = thick / 2 / Math.max(0.35, t[0] * b[0] + t[1] * b[1]), u = -t[1], v = t[0];
          for (const [side, slope] of [[-1, 0.55], [0, 0.55], [0, -0.55], [1, -0.55]]) { pos.push(p[i][0] + u * side * k, p[i][1] + v * side * k, z); nor.push(u * slope, v * slope, 0.835); col.push(c.r, c.g, c.b); }
          if (i) { const e = pos.length / 3 - 4, q = e - 4; for (const o of [0, 2]) index.push(q + o, e + o, q + o + 1, q + o + 1, e + o, e + o + 1); }
        }
      }
      x += (w + gap) * high;
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(index);
  dress(g, { color: 0xffffff, rough: 0.7 }); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

/** The stone with narrow bevels, from below the paving to its top. */
function pillar(letters: boolean): THREE.BufferGeometry {
  const r = SIDE / 2, e = 0.003, foot = -0.25, pos: number[] = [], index: number[] = [], quad = (...p: Vec[]) => { const n = pos.length / 3; for (const q of p) pos.push(...q); index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let k = 0; k < 4; k++) {
    const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k], at = (a: number, y: number, o: number): Vec => [a * c + o * s, y, o * c - a * s];
    quad(at(-r + e, foot, r), at(r - e, foot, r), at(r - e, HEIGHT - e, r), at(-r + e, HEIGHT - e, r));
    quad(at(r - e, foot, r), at(r, foot, r - e), at(r, HEIGHT - e, r - e), at(r - e, HEIGHT - e, r));
    quad(at(-r + e, HEIGHT - e, r), at(r - e, HEIGHT - e, r), at(r - e, HEIGHT, r - e), at(-r + e, HEIGHT, r - e));
  }
  quad([-r + e, HEIGHT, r - e], [r - e, HEIGHT, r - e], [r - e, HEIGHT, -r + e], [-r + e, HEIGHT, -r + e]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  dress(g, { color: 0x9cafa4, rough: 0.28, metal: 0, kind: KIND.stone }); return letters ? join(g, inscription()) : g;
}

/** Bronze, gold, stone and letters in one draw call. Snow comes from src/snow.ts, as on every material. */
function statueMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; attribute vec3 grainAt; varying vec4 vFinish; varying vec3 vGrain;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish; vGrain = grainAt;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vFinish; varying vec3 vGrain; float relief = 0.; ${GRAIN}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        vec3 g = vGrain; float px = length(fwidth(g)), kind = floor(vFinish.z + .5); snowThin = clamp((vFinish.z - kind) * 2.5, 0., 1.);
        if (kind == 1.) { // strokes of the brush in the bronze, along the hairs
          float close = 1. - smoothstep(.0012, .005, px), wave = grain3(g * 34.) - .5;
          float hair = grain3(g * vec3(760., 170., 760.) + wave * 3.), tuft = grain3(g * vec3(330., 95., 330.) + wave * 2.);
          relief = close * (.0007 * hair + .0009 * tuft); float bright = smoothstep(.45, .95, hair * .6 + tuft * .5) * vFinish.w;
          diffuseColor.rgb *= mix(1., .72 + .3 * tuft + .25 * hair, close); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.38, .28, .19), .24 * bright * close);
        } else if (kind == 2.) { // green stone: flakes on the front, upright streaks on the sides, because its layers stand parallel to the front
          float close = 1. - smoothstep(.0015, .006, px); vec3 q = vec3(g.x + g.y * .35, g.y - g.x * .35, g.z);
          float a = grain3(q * vec3(360., 230., 760.)), b = grain3(q * vec3(620., 420., 1300.) + 7.), cloud = grain3(q * vec3(16., 9., 60.));
          diffuseColor.rgb *= .8 + .36 * cloud; vec3 ink = diffuseColor.rgb;
          ink = mix(ink * vec3(.46, .57, .52), ink, smoothstep(.22, .6, a)); ink = mix(ink, vec3(.58, .67, .61), .6 * smoothstep(.62, .88, b * .7 + a * .35));
          diffuseColor.rgb = mix(diffuseColor.rgb * .95, ink, close);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
        if (kind == 1.) { // slope of the relief, as in three's bump map
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec2 dh = vec2(dFdx(relief), dFdy(relief));
          normal = normalize(max(abs(det), 1e-12) * normal - clamp(sign(det) * (dh.x * r1 + dh.y * r2), -.55 * abs(det), .55 * abs(det)));
        }`);
  };
  return m;
}

export class Toulouse {
  readonly group = new THREE.Group();

  constructor(world: World) {
    const { x, z, turn } = STATUE, material = statueMaterial(), lod = new THREE.LOD(), full = device.kind === 'full', name = 'Toulouse';
    const mesh = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; m.name = name; return m; };
    // Three.js chooses by the distance to the eye: the fine cat, a simple one from the lane, nothing from afar.
    lod.addLevel(mesh(join(pillar(true), full ? buildCat(0.0155, 0.0057, true) : buildCat(0.0185, 0.0068, true))), 0);
    lod.addLevel(mesh(join(pillar(false), buildCat(0.024, 0.0115, false))), 13, 0.1);
    lod.addLevel(new THREE.Object3D(), 120, 0.05);
    lod.position.set(x, world.terrain(x, z), z); lod.rotation.y = turn; lod.name = name; this.group.add(lod);
  }
}
