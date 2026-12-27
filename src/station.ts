/**
 * The railway station: the two barrel vaults of the train shed, the roofs of the platforms, main and northern building, the bike parking.
 * Outlines and heights: swissBUILDINGS3D. Window axes, colours, ribs and waves: two aerial photos whose cameras were solved against the survey.
 * Guessed, because no photo shows them: posts and trusses below the roofs, all fronts towards the tracks of the shed, ground floors.
 * Nothing here is solid: what stops a rider comes from the world, as before.
 */
import * as THREE from 'three';
import { type Paint, type V3, Skin, flat, glassMaterial, solidMaterial } from './facade';
import { light } from './glass';
import { type Hole, type Model, type P2, Builder, arch, paint, rect, round, side, span } from './town-buildings';
import type { World } from './world';

/** Metres from the camera, counted from the edge of the station, within which posts, glazing bars and roof lights are drawn. */
const NEAR = 240;
/** Lowest height above sea of a platform; the beds of the tracks lie lower. Posts only stand on platforms. */
const PLATFORM = 396.7;

const enum Kind { Plain, Ribs, Lantern, Under, Wave }

/** Surfaces of metal and glazing. `at`: metres along and across, kind; `tint.a`: share of the warm light from below at night. */
class Sheets {
  private pos: number[] = []; private nor: number[] = []; private tint: number[] = []; private at: number[] = []; private index: number[] = [];
  /** Corners in any order of turning: `n`, one for all or one each, says which side is the outside. */
  face(p: V3[], n: V3 | V3[], at: P2[], kind: Kind, color: number, glow = 0) {
    const first = this.pos.length / 3, each = Array.isArray(n[0]), turn = flat(p), out = (each ? n[0] : n) as V3, back = turn[0] * out[0] + turn[1] * out[1] + turn[2] * out[2] < 0;
    p.forEach((q, i) => {
      this.pos.push(...q); this.nor.push(...(each ? (n as V3[])[i] : n as V3)); this.at.push(...at[i], kind);
      this.tint.push(color >> 16, color >> 8 & 255, color & 255, Math.round(glow * 255));
    });
    for (let i = 2; i < p.length; i++) this.index.push(first, first + i - (back ? 0 : 1), first + i - (back ? 1 : 0));
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(this.tint), 4, true)); g.setAttribute('at', new THREE.Float32BufferAttribute(this.at, 3));
    g.setIndex(this.index);
    return g;
  }
}

/** What reads as metal from afar: seams that fade out before they flicker, glazing with some lit fields, warm undersides at night. */
function sheetMaterial(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.night = light.night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint; attribute vec3 at; varying vec4 vTint; varying vec2 vAt; flat varying float vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint; vAt = at.xy; vKind = at.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vTint; varying vec2 vAt; flat varying float vKind; uniform float night; vec3 glow = vec3(0.);
        float chance(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        /** A dark line of width w every d metres; nothing where a pixel is wider than a fifth of the gap. */
        float line(float x, float d, float w) { float px = fwidth(x), k = (.5 - abs(fract(x / d) - .5)) * d; return (1. - smoothstep(w * .5, w * .5 + px, k)) * (1. - smoothstep(.12, .45, px / d)); }`)
      .replace('#include <color_fragment>', /* glsl */`
        int kind = int(vKind + .5); vec3 col = pow(vTint.rgb, vec3(2.2)); const vec3 WARM = vec3(1., .62, .25);
        if (kind == ${Kind.Ribs}) { col *= .95 + .1 * chance(vec2(floor(vAt.x / 3.6), floor(vAt.y / 3.))); col *= 1. - .3 * line(vAt.x, .6, .07) - .3 * line(vAt.x, 9.25, .3); glow = WARM * vTint.a; }
        else if (kind == ${Kind.Lantern}) {
          col *= 1. - .4 * line(vAt.x, 1.2, .1) - .35 * line(vAt.y, 1.25, .08);
          glow = WARM * (.05 + .3 * step(.62, chance(vec2(floor(vAt.x / 4.8), 3.)))) * smoothstep(3.8, .4, vAt.y) * vTint.a;
        } else if (kind == ${Kind.Under}) { float beam = line(vAt.x, 4.62, .28); col *= 1. - .45 * beam - .2 * line(vAt.x, .6, .06); glow = WARM * vTint.a * (1. - .5 * beam) * (.3 + .9 * exp(-pow((fract(vAt.x / 4.62) - .5) * 3.4, 2.))); }
        else if (kind == ${Kind.Wave}) {
          col *= 1. - .16 * line(vAt.x, .25, .1) - .3 * line(vAt.x, 3., .1);
          vec2 cell = floor(vec2(vAt.x / 5., vAt.y)), k = vec2((fract(vAt.x / 5.) - .5) * 5., (fract(vAt.y) - .5) * 3.);
          glow = WARM * (.16 + 1.5 * step(.6, chance(cell + 7.)) * exp(-dot(k, k) * 1.4)) * vTint.a;
        } else glow = WARM * vTint.a;
        diffuseColor.rgb = col;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow * night;');
  };
  return m;
}

/** Light of the lamps below the roofs on the platforms: laid over the ground in the evening and at night. It is only a picture of light, no lamp. */
function pools(world: World, strips: { z0: number; z1: number; at: (z: number) => P2 | null; power: number }[]): THREE.Mesh {
  const pos: number[] = [], power: number[] = [], index: number[] = [], odd = (v: number) => 2 * Math.floor((v - 1) / 2) + 1;
  // Corners stand where the ground has its samples, every 2 m at odd metres, or the ground would come through.
  for (const s of strips) {
    let before = new Map<number, number>();
    for (let z = odd(s.z0); z <= s.z1; z += 2) {
      const x = s.at(z), row = new Map<number, number>(), end = Math.max(0, Math.min(1, (z - s.z0) / 5, (s.z1 - z) / 5));
      if (x) for (let u = odd(x[0]); u < x[1] + 2; u += 2) {
        const across = Math.max(0, 1 - Math.abs((u - (x[0] + x[1]) / 2) / (x[1] - x[0]) * 2)); // 0 at the edges, 1 in the middle
        row.set(u, pos.length / 3); pos.push(u, world.terrain(u, z) + 0.07, z); power.push(Math.min(1, across * 1.5, 0.5 + across / 2) * s.power * end * (0.8 + 0.2 * Math.cos(z * 0.68)));
        const a = row.get(u - 2), b = before.get(u - 2), c = before.get(u); if (a !== undefined && b !== undefined && c !== undefined) index.push(b, a, c, c, a, a + 1); // split like the cells of src/ground.ts
      }
      before = row;
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('power', new THREE.Float32BufferAttribute(power, 1)); g.setIndex(index);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { night: light.night },
    // By day all corners fall together: nothing is drawn.
    vertexShader: 'attribute float power; uniform float night; varying float vPower; void main() { vPower = power * smoothstep(.12, .8, night); gl_Position = night < .13 ? vec4(2., 2., 2., 1.) : projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying float vPower; void main() { gl_FragColor = vec4(vec3(1., .56, .17) * vPower * .36, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 2; return mesh;
}

/** Cross-section of the vaults: metres from the western edge, height above sea. The survey has these corners. */
const WEST: P2[] = [[0, 405.5], [0.3, 406.4], [1.3, 407.2], [2.7, 407.9], [4.6, 408.4], [6.9, 408.7], [9.15, 408.8], [11.5, 408.7], [13.8, 408.4], [15.7, 407.9], [17.1, 407.2], [18, 406.4], [18.2, 406]];
const EAST: P2[] = [[18.2, 406], [19.4, 406.5], [21.3, 407.5], [23.6, 408.3], [26.4, 408.8], [29.3, 409], [32.3, 408.8], [35.2, 408.3], [37.4, 407.5], [39.3, 406.5], [40.5, 405.3], [40.9, 404]];
/** Ridge of the raised strip, half its width, height of its edges and its ridge. */
const LANTERNS = [[9.15, 3.75, 409, 410.2], [29.3, 3.75, 409.1, 410.3]];
/** The shed on the map: south-western corner, direction to the north, across to the east, length, where the raised strips begin and end. */
const SHED = { x: 232.6, z: -87.7, along: [0.1037, -0.9946] as P2, over: [0.9946, 0.1037] as P2, long: 202.5, from: 8.4, to: 194.7 };
const shed = (s: number, q: number): P2 => [SHED.x + SHED.along[0] * s + SHED.over[0] * q, SHED.z + SHED.along[1] * s + SHED.over[1] * q];

const STEEL = 0x3b4043, METAL = 0x7d8489, GREY: Paint = { color: STEEL, skin: Skin.Paint }; // no paint() here: this file and town-buildings.ts load each other

function trainShed(b: Builder, sheets: Sheets) {
  const at = (s: number, q: number, y: number): V3 => { const [x, z] = shed(s, q); return [x, y, z]; };
  const strip = (p: P2[], drop: number, kind: Kind, color: number, s0: number, s1: number, glow: number) => {
    const slope = p.slice(1).map((c, i): P2 => { const u = c[0] - p[i][0], v = c[1] - p[i][1], l = Math.hypot(u, v); return [-v / l, u / l]; });
    const normal = p.map((_, i): V3 => { const a = slope[Math.max(0, i - 1)], c = slope[Math.min(slope.length - 1, i)], n = [a[0] + c[0], a[1] + c[1]], l = Math.hypot(n[0], n[1]) * (drop ? -1 : 1); return [n[0] / l * SHED.over[0], n[1] / l, n[0] / l * SHED.over[1]]; });
    for (let i = 1; i < p.length; i++) {
      const [q0, y0] = p[i - 1], [q1, y1] = p[i], v0 = y0 - drop, v1 = y1 - drop, n = normal;
      sheets.face([at(s0, q0, v0), at(s0, q1, v1), at(s1, q1, v1), at(s1, q0, v0)], [n[i - 1], n[i], n[i], n[i - 1]], [[s0, q0], [s0, q1], [s1, q1], [s1, q0]], kind, color, glow);
    }
  };
  [WEST, EAST].forEach((p, k) => {
    strip(p, 0, Kind.Ribs, METAL, 0, SHED.long, 0); strip(p, 0.45, Kind.Under, 0x7d8081, 0.1, SHED.long - 0.1, 0.1);
    for (const s of [0, SHED.long]) for (let i = 1; i < p.length; i++) // edge of the open ends
      sheets.face([at(s, ...p[i - 1]), at(s, ...p[i]), at(s, p[i][0], p[i][1] - 0.45), at(s, p[i - 1][0], p[i - 1][1] - 0.45)], [SHED.along[0] * (s ? 1 : -1), 0, SHED.along[1] * (s ? 1 : -1)], [[0, 0], [0, 0], [0, 0], [0, 0]], Kind.Plain, 0x74797c);
    const [q, half, low, high] = LANTERNS[k], n = (d: number): V3 => { const l = Math.hypot(high - low, half); return [d * (high - low) / l * SHED.over[0], half / l, d * (high - low) / l * SHED.over[1]]; };
    for (const d of [-1, 1]) {
      const { from: s0, to: s1 } = SHED;
      sheets.face([at(s0, q, high), at(s1, q, high), at(s1, q + d * half, low), at(s0, q + d * half, low)], n(d), [[s0, 0], [s1, 0], [s1, half], [s0, half]], Kind.Lantern, 0x74787a, 1);
      sheets.face([at(s0, q + d * half, low), at(s1, q + d * half, low), at(s1, q + d * half, low - 0.75), at(s0, q + d * half, low - 0.75)], [d * SHED.over[0], 0, d * SHED.over[1]], [[0, 0], [0, 0], [0, 0], [0, 0]], Kind.Plain, 0xd0d3d3);
      for (const s of [s0, s1]) sheets.face([at(s, q, high), at(s, q + d * half, low), at(s, q + d * half, low - 0.75), at(s, q, low - 0.75)], [SHED.along[0] * (s > s0 ? 1 : -1), 0, SHED.along[1] * (s > s0 ? 1 : -1)], [[0, 0], [0, 0], [0, 0], [0, 0]], Kind.Plain, 0x6f7375);
    }
  });
  // Posts under both edges and in the valley between the vaults, moved to the nearest platform; a tie between them carries the vault.
  const height = (q: number) => { const p = q < 18.2 ? WEST : EAST, i = Math.max(1, p.findIndex(c => c[0] >= q)), [a, c] = [p[i - 1], p[i]]; return a[1] + (c[1] - a[1]) * (q - a[0]) / (c[0] - a[0]) - 0.45; };
  for (let s = 4.6; s < SHED.long; s += 9.25) {
    for (const want of [0.5, 18.2, 38]) {
      const q = [0, 0.8, -0.8, 1.6, -1.6, 2.6, -2.6, 3.6, -3.6, -4.8, -6].map(d => want + d).find(v => v > 0.3 && v < 40 && [-0.7, 0, 0.7].every(e => { const [x, z] = shed(s, v + e); return b.world.terrain(x, z) > PLATFORM; }));
      if (q === undefined) continue;
      const [x, z] = shed(s, q); b.fine.pipe([[x, b.world.terrain(x, z) - 0.1, z], [x, height(q) + 0.1, z]], 0.13, GREY, 6);
    }
    for (const [q0, q1] of [[0.4, 17.9], [18.7, 40.3]]) b.fine.beam(at(s, q0, height(q0)), at(s, q1, height(q1)), 0.07, 0.07, [0, 1, 0], GREY);
  }
}

/** A flat roof with its underside, lit by lamps at night, and its edges. */
function slab(sheets: Sheets, tris: Model['roofs'], thick: number, kind: Kind, top: number, edge: number) {
  const edges = new Map<string, [V3, V3, number]>(), key = (p: V3) => p.map(v => Math.round(v * 20)).join();
  for (const t of tris) {
    const at = t.map((p): P2 => [p[2], p[0]]);
    sheets.face(t, [0, 1, 0], at, kind, top); sheets.face(t.map((p): V3 => [p[0], p[1] - thick, p[2]]), [0, -1, 0], at, Kind.Under, 0x4b4742, 0.2);
    for (let i = 0; i < 3; i++) { const p = t[i], q = t[(i + 1) % 3], k = [key(p), key(q)].sort().join('|'), e = edges.get(k); if (e) e[2]++; else edges.set(k, [p, q, 1]); }
  }
  for (const [p, q, n] of edges.values()) if (n === 1) {
    const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, low = (c: V3): V3 => [c[0], c[1] - thick, c[2]];
    sheets.face([p, q, low(q), low(p)], [(q[2] - p[2]) / l, 0, (p[0] - q[0]) / l], [[0, 0], [0, 0], [0, 0], [0, 0]], Kind.Plain, edge);
  }
}

/** Flat roofs on posts, from the outlines of the model. Returns the ends of the roof along an east-west line. */
function platformRoofs(b: Builder, model: Model, sheets: Sheets): (z: number) => P2[] {
  const THICK = 0.32;
  slab(sheets, model.roofs.filter(t => Math.abs(flat(t)[1]) >= 0.7), THICK, Kind.Ribs, 0x868a8c, 0xd2d4d3);
  const across = (z: number): P2[] => {
    const found: P2[] = [];
    for (const t of model.roofs) {
      const x: number[] = [];
      for (let i = 0; i < 3; i++) { const p = t[i], q = t[(i + 1) % 3]; if (p[2] > z !== q[2] > z) x.push(p[0] + (q[0] - p[0]) * (z - p[2]) / (q[2] - p[2])); }
      if (x.length === 2 && t[0][1] > 401.2) found.push([Math.min(...x), Math.max(...x)]);
    }
    found.sort((p, q) => p[0] - q[0]);
    return found.reduce<P2[]>((all, f) => { const last = all[all.length - 1]; if (last && f[0] < last[1] + 0.3) last[1] = Math.max(last[1], f[1]); else all.push([...f]); return all; }, []);
  };
  for (let z = -268, k = 0; z < -119; z += 9, k++) for (const [x0, x1] of across(z)) {
    const x = [0, 0.8, -0.8, 1.6, -1.6].map(d => (x0 + x1) / 2 + d).find(v => [-0.5, 0.5].every(d => b.world.terrain(v + d, z) > PLATFORM)), top = 401.5 - THICK;
    if (x !== undefined) { b.fine.pipe([[x, b.world.terrain(x, z) - 0.1, z], [x, top - 0.2, z]], 0.11, GREY, 6); b.fine.beam([x0 + 0.4, top - 0.12, z], [x1 - 0.4, top - 0.12, z], 0.16, 0.24, [0, 1, 0], GREY); }
    const f = side([(x0 + x1) / 2 - 1, z + 4], [(x0 + x1) / 2 + 1, z + 4], 401.5); // roof light
    if (k % 2) b.fine.box(f, 0.35, 1.65, 0, 0.28, -1.1, 0, paint(0x6d6a66, Skin.Smooth), 'b');
  }
  return across;
}

/** Outline that lies `d` metres further in; corners run with the house on the left as seen from outside. */
function inset(ring: P2[], d: number): P2[] {
  const n = ring.length, line = ring.map((a, i) => { const c = ring[(i + 1) % n], l = span(a, c), u: P2 = [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; return { p: [a[0] + u[1] * d, a[1] - u[0] * d] as P2, u }; });
  return line.map((e, i) => { const f = line[(i + n - 1) % n], k = f.u[0] * e.u[1] - f.u[1] * e.u[0], t = ((e.p[0] - f.p[0]) * e.u[1] - (e.p[1] - f.p[1]) * e.u[0]) / k; return [f.p[0] + f.u[0] * t, f.p[1] + f.u[1] * t]; });
}

/** Fascia and underside of the eaves between the outline of the roof and the walls. */
function eaves(b: Builder, ring: P2[], wall: P2[], y: number, high: number, p: Paint, gap = 0) {
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length, c = ring[j], f = side(a, c, y), w = span(a, c), mix = (p: P2, q: P2, t: number): V3 => [p[0] + (q[0] - p[0]) * t, y - high, p[1] + (q[1] - p[1]) * t];
    // `gap`: half the width of a gable that interrupts the first side in its middle.
    for (const [s, e] of i || !gap ? [[0, 1]] : [[0, 0.5 - gap / w], [0.5 + gap / w, 1]]) {
      b.main.quad(f, [s * w, -high, 0], [e * w, -high, 0], [e * w, 0.02, 0], [s * w, 0.02, 0], p);
      b.face([mix(a, c, s), mix(wall[i], wall[j], s), mix(wall[i], wall[j], e), mix(a, c, e)], { ...p, ao: 0.6 });
    }
  });
}

/** Main building: two white storeys above the low roofs around it, 5 + 3 + 5 axes to the west, a gable with a round clock over the middle. */
function mainBuilding(b: Builder, model: Model) {
  const ring: P2[] = [[227.7, -193.9], [223.5, -149.7], [240.4, -148.1], [244.6, -192.3]], wall = inset(ring, 0.7), Y = 396, E = 409.7, TOP = 413.7, v = (y: number) => y - Y;
  const white = paint(0xefebe0), stone = paint(0xbdb5a8, Skin.Stone), leaf = paint(0x3f4347, Skin.Paint), tiles = paint(0x3d302a, Skin.Roof), wood = paint(0x6a5c50, Skin.Paint), { main, fine } = b;
  /** A window with its frame, and shutters where they do not meet the next one. */
  const window_ = (f: ReturnType<typeof side>, holes: Hole[], s: number, y0: number, y1: number, half: number, d: number, head = false, wings = true) => {
    holes.push({ at: head ? arch(s, half, v(y0), v(y1), 6) : rect(s - half, s + half, v(y0), v(y1)), deep: 0.2, glass: { bars: 2, rows: 3 }, sill: true });
    for (const k of [-1, 1]) {
      if (wings) main.box(f, s + k * (half + 0.4) - 0.28, s + k * (half + 0.4) + 0.28, v(y0), v(y1) - (head ? half * 0.6 : 0), d, d + 0.07, leaf, 'b');
      else fine.box(f, s + k * (half + 0.09) - 0.09, s + k * (half + 0.09) + 0.09, v(y0), v(y1), d, d + 0.05, stone, 'b');
    }
    if (!head) fine.box(f, s - half - 0.1, s + half + 0.1, v(y1), v(y1) + 0.16, d, d + 0.06, stone);
  };
  wall.forEach((a, i) => {
    const c = wall[(i + 1) % 4], f = side(a, c, Y), w = span(a, c), mid = w / 2, holes: Hole[] = [], H = v(E) - 0.25, foot = Math.min(0.5, b.foot(a, c) - Y - 0.3), out: P2[] = rect(0, w, foot, H);
    if (i === 0) { // west, towards the square
      for (const s of [7.3, 10.1, 13, 15.9, 18.7]) for (const k of [-1, 1]) { window_(f, holes, mid + k * s, 406.2, 408.1, 0.52, 0); window_(f, holes, mid + k * s, 403.1, 405, 0.52, 0); }
      for (let k = -6; k <= 6; k++) if (k % 3) holes.push({ at: rect(mid + k * 3.1 - 0.75, mid + k * 3.1 + 0.75, v(397.9), v(399.9)), deep: 0.2, glass: { bars: 2, rows: 2 }, sill: true }); else holes.push({ at: rect(mid + k * 3.1 - 0.9, mid + k * 3.1 + 0.9, v(397.05), v(399.9)), deep: 0.25, glass: { bars: 2, rows: 1 } }); // below the canopy: a guess
      b.wall(f, out, holes, 0, white, H);
      const M = 4.95, D = 0.3, g: Hole[] = [], peak = v(412.05), low = v(402);
      for (const s of [-2.9, 0, 2.9]) { window_(f, g, mid + s, 406.2, 408.1, 0.52, D); window_(f, g, mid + s, 402.9, 405.3, 0.56, D, true); }
      b.wall(f, [[mid - M, low], [mid + M, low], [mid + M, H], [mid, peak], [mid - M, H]], g, D, white, peak);
      for (const k of [-1, 1]) main.quad(f, [mid + k * M, low, 0], [mid + k * M, low, D], [mid + k * M, H, D], [mid + k * M, H, 0], { ...white, ao: 0.8 });
      // Clock: a pale face with plain marks, lit at night through src/station.ts's sheets.
      b.prism(f, round(mid, v(410.05), 0.98), D, D + 0.12, stone, stone, false);
      for (let h = 0; h < 12; h++) { const t = h * Math.PI / 6, r = 0.74, x = mid + r * Math.sin(t), y = v(410.05) + r * Math.cos(t); fine.box(f, x - 0.04, x + 0.04, y - 0.06, y + 0.06, D + 0.2, D + 0.23, leaf); }
      fine.box(f, mid - 0.035, mid + 0.035, v(410.05) - 0.1, v(410.05) + 0.62, D + 0.2, D + 0.25, leaf); fine.box(f, mid - 0.05, mid + 0.42, v(410.05) - 0.04, v(410.05) + 0.04, D + 0.2, D + 0.25, leaf);
      // Roof of the gable, back to where it meets the big one.
      const R = M + 0.75, front = 1.05, up = v(E), hi = up + (TOP - E) / 8.5 * 5.6, back = 0.7 - 5.6, P = (s: number, y: number, d: number) => f.at(s, y, d);
      for (const k of [-1, 1]) {
        const slope = [P(mid + k * R, up, front), P(mid, hi, front), P(mid, hi, back), P(mid + k * R, up, 0.7)]; if (k > 0) slope.reverse(); const n = flat(slope); main.face(n[1] < 0 ? slope.reverse() : slope, n[1] < 0 ? n.map(q => -q) as V3 : n, tiles);
        main.quad(f, [mid + k * R, up - 0.25, front], [mid, hi - 0.25, front], [mid, hi, front], [mid + k * R, up, front], wood);
        main.quad(f, [mid + k * R, up - 0.25, front], [mid, hi - 0.25, front], [mid, hi - 0.25, D], [mid + k * R, up - 0.25, D], { ...wood, ao: 0.6 });
      }
      return;
    }
    if (i === 2) { // east, above and below the vault of the shed: a guess
      for (let s = 3.2; s < w - 2; s += (w - 6.4) / 12) { window_(f, holes, s, 407.55, 408.8, 0.5, 0, false, false); window_(f, holes, s, 398, 400.6, 0.62, 0, true, false); }
    } else for (const [y0, y1] of [[406.2, 408.1], [403.1, 405]]) {
      for (const k of [-1, 1]) { window_(f, holes, mid + k * 4.7, y0, y1, 0.52, 0); window_(f, holes, mid + k * 0.62, y0, y1, 0.48, 0, false, false); }
    }
    b.wall(f, out, holes, 0, white, H);
  });
  eaves(b, ring, wall, E, 0.25, wood, 4.95);
  // Low part to the north with a flat dark roof and the boxes of the ventilation on it.
  const low = 402.9, flatRoof = paint(0x3b3837, Skin.Stone), yard: P2[] = [[230.8, -213.1], [228.8, -193.2], [243.9, -192.3], [246.1, -211.7]];
  b.keep(model.roofs, flatRoof, t => t.every(p => Math.abs(p[1] - low) < 0.1));
  yard.forEach((a, i) => { const c = yard[(i + 1) % 4], f = side(a, c, Y), w = span(a, c); main.quad(f, [0, 0, 0], [w, 0, 0], [w, 5.3, 0], [0, 5.3, 0], white); main.quad(f, [0, 5.3, 0.02], [w, 5.3, 0.02], [w, v(low), 0.02], [0, v(low), 0.02], flatRoof); });
  for (const [x, z, w, h, d] of [[238, -199.5, 1.6, 1.5, 1], [236.2, -202, 0.5, 1, 0.5], [238, -202.2, 0.5, 1, 0.5], [239.8, -202.4, 0.5, 1, 0.5], [241.5, -202.6, 0.5, 0.9, 0.5]]) { const f = side([x - w, z + d], [x + w, z + d], low); fine.box(f, 0, 2 * w, 0, h, -2 * d, 0, paint(0x868887, Skin.Paint)); fine.quad(f, [0, 0, -2 * d], [0, h, -2 * d], [2 * w, h, -2 * d], [2 * w, 0, -2 * d], paint(0x868887, Skin.Paint)); }
  // Hipped roof.
  const [nw, sw, se, ne] = ring.map(([x, z]): V3 => [x, E, z]), end = (p: V3, q: V3, r: V3, s: V3): V3 => { const m = [(p[0] + q[0]) / 2, (p[2] + q[2]) / 2], n = [(r[0] + s[0]) / 2, (r[2] + s[2]) / 2], t = 8.5 / 44.4; return [m[0] + (n[0] - m[0]) * t, TOP, m[1] + (n[1] - m[1]) * t]; };
  const north = end(nw, ne, sw, se), south = end(sw, se, nw, ne);
  // The western slope leaves out what lies in front of the gable.
  const west = side(ring[0], ring[1], E), half = span(ring[0], ring[1]) / 2, on = (s: number, d: number): V3 => west.at(half + s, d * (TOP - E) / 8.45, -d);
  b.face([nw, on(-4.95, 0), on(-4.95, 8.45), north], tiles); b.face([on(4.95, 0), sw, south, on(4.95, 8.45)], tiles); b.face([on(-4.95, 0.55), on(4.95, 0.55), on(4.95, 8.45), on(-4.95, 8.45)], tiles);
  for (const p of [[se, ne, north, south], [sw, se, south], [ne, nw, north]]) b.face(p, tiles);
  for (const [t, d, w] of [[0.24, -1.6, 0.55], [0.78, 1.8, 0.5]]) { // chimneys
    const x = north[0] + (south[0] - north[0]) * t, z = north[2] + (south[2] - north[2]) * t, f = side([x + d - w, z + w], [x + d + w, z + w], 412.4);
    main.box(f, 0, 2 * w, 0, 2.5, -2 * w, 0, paint(0xb9aea2), 'bt'); main.box(f, -0.1, 2 * w + 0.1, 2.5, 2.65, -2 * w - 0.1, 0.1, stone, ''); main.quad(f, [0, 0, -2 * w], [0, 2.5, -2 * w], [2 * w, 2.5, -2 * w], [2 * w, 0, -2 * w], paint(0xb9aea2));
  }
}

/** Long building at the north: white, small windows in twos and threes above, single ones below; ground floor under the dark roof of the platform. */
function northBuilding(b: Builder, model: Model, sheets: Sheets) {
  const ring: P2[] = [[250.1, -301.2], [243.1, -280.8], [235.4, -250.7], [251.2, -249.2], [252.1, -257.2], [256.4, -300.3]], wall = inset(ring, 0.45), Y = 396, E = 408.05, v = (y: number) => y - Y;
  const white = paint(0xece8de), band = paint(0x8d8478, Skin.Stone), wood = paint(0x7b736a, Skin.Paint), { main, fine } = b;
  /** Metres from the corner: upper storey, storey above the roof of the platform. */
  const rows: [number[], number[]][] = [[[6.6, 8.2, 9.8, 13.1, 14.7, 16.3, 19.6], [6.8, 10, 13.3, 16.6, 19.6]], [[1.8, 6.4, 9.6, 11.2, 12.8, 16, 17.6, 19.2, 22.6], [3, 7, 10.3, 13.6, 16.7, 19.7, 22.8, 26, 29]]];
  wall.forEach((a, i) => {
    const c = wall[(i + 1) % wall.length], w = span(a, c); if (w < 1) return;
    const f = side(a, c, Y), holes: Hole[] = [], H = v(E) - 0.2, foot = Math.min(0.5, b.foot(a, c) - Y - 0.3), even = (n: number) => Array.from({ length: n }, (_, k) => (k + 0.5) * w / n);
    const [up, low] = rows[i] ?? (w > 30 ? [even(16), even(11)] : w > 10 ? [even(5), even(4)] : [even(Math.max(1, Math.round(w / 4))), even(Math.max(1, Math.round(w / 4)))]);
    const put = (s: number, half: number, y0: number, y1: number, rows_ = 2) => { if (s < half + 0.4 || s > w - half - 0.4) return; holes.push({ at: rect(s - half, s + half, v(y0), v(y1)), deep: 0.18, glass: { bars: 2, rows: rows_ }, sill: true }); fine.box(f, s - half - 0.1, s + half + 0.1, v(y1), v(y1) + 0.14, 0, 0.05, band); };
    for (const s of up) put(s, 0.44, 405.95, 407.35); for (const s of low) put(s, 0.5, 402.35, 404.2);
    low.forEach((s, k) => { if (k % 3 === 1) holes.push({ at: rect(s - 0.6, s + 0.6, v(397.3), v(399.7)), deep: 0.25, back: paint(0x5a4a3d, Skin.Paint) }); else put(s, 0.6, 398.2, 400.2); });
    b.wall(f, rect(0, w, foot, H), holes, 0, white, H);
    main.box(f, 0, w, v(405.2), v(405.42), 0, 0.09, band, 'lr');
    if (w > 5) for (const s of [0, w - 0.7]) main.box(f, s, s + 0.7, v(401.8), H, 0, 0.07, paint(0xb9b1a5), 'b');
  });
  eaves(b, ring, wall, E + 0.05, 0.25, wood);
  for (const t of model.roofs) { const n = flat(t); if (Math.abs(n[1]) > 0.5) sheets.face(t, n[1] < 0 ? [-n[0], -n[1], -n[2]] : n, t.map((p): P2 => [p[0] * -0.24 + p[2] * 0.97, p[0]]), Kind.Ribs, 0x6e6c6a); }
  for (const [x, z, w, h] of [[247.2, -277.5, 0.5, 2], [248.8, -284.5, 0.4, 1.1]]) { const f = side([x - w, z + w], [x + w, z + w], 408.6); main.box(f, 0, 2 * w, 0, h, -2 * w, 0, paint(0xd9d3c8), 'b'); main.quad(f, [0, 0, -2 * w], [0, h, -2 * w], [2 * w, h, -2 * w], [2 * w, 0, -2 * w], paint(0xd9d3c8)); }
}

/** Edge of the canopy over the first platform towards the tracks, from north to south. The platform below it is open to ride on (`OPEN` in tools/build_world.py). */
const CANOPY: P2[] = [[242, -295.1], [237.8, -282.4], [230.2, -252.6], [226.5, -231], [225.7, -224], [218.2, -151]];
/** Dark flat roof in front of the main and the northern building, on posts, and the wall behind it between the two. Posts, wall and doors are a guess. */
function canopy(b: Builder, model: Model, sheets: Sheets) {
  const THICK = 0.3, Y = 396, TOP = 401.7 - THICK, white = paint(0xe6e0d3), { fine } = b;
  slab(sheets, model.roofs.filter(t => Math.max(t[0][1], t[1][1], t[2][1]) < 403 && Math.abs(flat(t)[1]) > 0.7), THICK, Kind.Plain, 0x47464a, 0x55534f);
  const a: P2 = [235.8, -250.6], c: P2 = [230.8, -213.1], f = side(a, c, Y), w = span(a, c), holes: Hole[] = [];
  for (let i = 0; i < 9; i++) { const s = (i + 0.5) * w / 9; holes.push(i % 3 === 1 ? { at: rect(s - 0.95, s + 0.95, 1.05, 3.5), deep: 0.25, glass: { bars: 2, rows: 1 } } : { at: rect(s - 1.1, s + 1.1, 1.9, 3.5), deep: 0.2, glass: { bars: 3, rows: 1 }, sill: true }); }
  b.wall(f, rect(0, w, 0.5, TOP - Y), holes, 0, white, TOP - Y);
  let next = 1.5;
  CANOPY.slice(1).forEach((q, i) => {
    const p = CANOPY[i], g = side(p, q, 0), l = span(p, q);
    for (; next < l; next += 6.5) {
      const [x, , z] = g.at(next, 0, -0.9), y = b.world.terrain(x, z); if (y < PLATFORM) continue;
      fine.pipe([[x, y - 0.1, z], [x, TOP - 0.2, z]], 0.1, GREY, 6); const e = g.at(next, TOP - 0.12, -0.2), k = g.at(next, TOP - 0.12, -4.6); fine.beam(e, k, 0.14, 0.24, [0, 1, 0], GREY);
    }
    next -= l;
  });
}

/** The dark hut on the low roof between the two, drawn over the model's own box. */
function hut(b: Builder) {
  const wall = inset([[237.1, -244.2], [234.4, -218.4], [243.8, -217.4], [246.5, -243.2]], -0.12), eave = inset(wall, -0.45), dark = paint(0x493d35, Skin.Paint), roof = paint(0x4a4340, Skin.Roof), y = 405.3;
  wall.forEach((a, i) => {
    const c = wall[(i + 1) % 4], f = side(a, c, 401.6), w = span(a, c), holes: Hole[] = [];
    if (i % 2 === 0) for (const s of [0.13, 0.24, 0.35, 0.65, 0.76, 0.87]) holes.push({ at: rect(s * w - 0.4, s * w + 0.4, 1.1, 2.6), deep: 0.12, glass: { bars: 2, rows: 2 } });
    b.wall(f, i % 2 ? [[0, 0], [w, 0], [w, 3.6], [w / 2, 4.6], [0, 3.6]] : rect(0, w, 0, 3.7), holes, 0, dark, 3.6);
  });
  const [nw, sw, se, ne] = eave.map(([x, z]): V3 => [x, y, z]), top = (p: V3, q: V3): V3 => [(p[0] + q[0]) / 2, y + 1.1, (p[2] + q[2]) / 2], n = top(nw, ne), s = top(sw, se);
  b.face([nw, sw, s, n], roof); b.face([se, ne, n, s], roof);
}

/** Bike parking: small vaults of ribbed translucent sheet side by side, in two groups; `u` runs towards the tracks, `w` to the north. */
function bikeRoof(b: Builder, model: Model, sheets: Sheets) {
  const at = (u: number, w: number, y: number): V3 => [189.3 + 0.987 * u + 0.159 * w, y, -309.5 + 0.159 * u - 0.987 * w], PITCH = 2.93, N = 6;
  const wave = (u0: number, u1: number, w: number, y: number, k: number) => {
    const p = Array.from({ length: N + 1 }, (_, i): [number, number, V3] => { const t = i / N * Math.PI, c = Math.cos(t), s = Math.sin(t); return [w + PITCH * (0.5 - 0.485 * c), y + 0.75 * s, [-c * 0.6 * 0.159, s + 0.35, c * 0.6 * 0.987]]; });
    for (let i = 1; i <= N; i++) {
      const [w0, y0, n0] = p[i - 1], [w1, y1, n1] = p[i], v0 = k + (i - 1) / N, v1 = k + i / N - 1e-3;
      sheets.face([at(u0, w0, y0), at(u1, w0, y0), at(u1, w1, y1), at(u0, w1, y1)], [n0, n0, n1, n1], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], Kind.Wave, 0x99948a, 0.75);
    }
    for (const u of [u0, u1]) sheets.face(p.map(q => at(u, q[0], q[1])), [0.987 * (u === u0 ? -1 : 1), 0, 0.159 * (u === u0 ? -1 : 1)], p.map(() => [0, 0] as P2), Kind.Plain, 0xaaa79d, 0.12);
    b.fine.beam(at(u0, w, y - 0.08), at(u1, w, y - 0.08), 0.12, 0.16, [0, 1, 0], GREY);
    for (let u = u0 + 0.5; u < u1; u += (u1 - u0 - 1) / 3 - 1e-3) { const q = at(u, w, y); b.fine.pipe([[q[0], b.world.terrain(q[0], q[2]) - 0.1, q[2]], q], 0.06, GREY, 5); }
  };
  for (let k = 0; k < 9; k++) wave(0, 15.4, -8.8 + k * PITCH, 399.35, k);
  for (let k = 0; k < 10; k++) wave(15.6, 26.6 + k * 0.42, -10.4 + k * PITCH, 400, 20 + k);
  b.keep(model.walls, paint(0x55504a, Skin.Paint), t => Math.min(t[0][1], t[1][1], t[2][1]) < 399.5, p => [p[0], Math.min(p[1], 399.2), p[2]]);
}

/** Builds what the marked houses of the station (names in tools/facades.json) ask for; nothing if none is marked. */
export function station(world: World, models: Map<string, Model>): THREE.Group | null {
  const get = (name: string) => models.get('station-' + name), group = new THREE.Group(), b = new Builder(world), sheets = new Sheets();
  if (![...models.keys()].some(k => k.startsWith('station-'))) return null;
  group.name = 'station';
  const strips: Parameters<typeof pools>[1] = [], roofs = get('roofs'), north = get('north'), bikes = get('bikes');
  if (get('shed')) {
    trainShed(b, sheets);
    for (const q of [18.2, 34]) strips.push({ z0: -286, z1: -90, power: 0.45, at: z => { const [x] = shed((z - SHED.z) / SHED.along[1], q); return [x - 6, x + 6]; } });
  }
  if (roofs) { const across = platformRoofs(b, roofs, sheets); for (const k of [0, 1]) strips.push({ z0: -271, z1: -119, power: 1, at: z => { const a = across(z)[k]; return a ? [a[0] - 1.6, a[1] + 1.6] : null; } }); }
  if (get('main')) { mainBuilding(b, get('main')!); hut(b); }
  const low = get('canopy'); if (low) canopy(b, low, sheets);
  if (north) { northBuilding(b, north, sheets); strips.push({ z0: -300, z1: -92, power: 0.9, at: z => { const x = z < -215 ? 224.8 + (-215 - z) * 0.215 : 218 + Math.max(0, -151 - z) * 0.106; return [x - 3, x + 7]; } }); }
  if (bikes) { bikeRoof(b, bikes, sheets); strips.push({ z0: -331, z1: -302, power: 0.5, at: () => [189, 220] }); }
  if (get('main')) { // face of the clock, which shines at night
    const wall = inset([[227.7, -193.9], [223.5, -149.7], [240.4, -148.1], [244.6, -192.3]], 0.7), f = side(wall[0], wall[1], 0), mid = span(wall[0], wall[1]) / 2;
    sheets.face(round(0, 0, 0.88, 16).map(([s, v]) => f.at(mid + s, 410.05 + v, 0.46)), [f.n[0], 0, f.n[1]], round(0, 0, 0.88, 16), Kind.Plain, 0xf2efe6, 0.9);
  }
  const main = b.main.build(), fine = b.fine.build(), sheet = new THREE.Mesh(sheets.build(), sheetMaterial());
  for (const g of [main, fine]) g.deleteAttribute('cell');
  sheet.castShadow = sheet.receiveShadow = true; group.add(sheet);
  if (main.getAttribute('position').count) {
    const solid = new THREE.Mesh(main, solidMaterial()), glass = new THREE.Mesh(b.panes.build(), glassMaterial());
    solid.castShadow = solid.receiveShadow = glass.receiveShadow = true; group.add(solid, glass);
  }
  if (fine.getAttribute('position').count) {
    fine.computeBoundingSphere();
    const { center, radius } = fine.boundingSphere!, near = new THREE.Mesh(fine, solidMaterial()), lod = new THREE.LOD(); near.receiveShadow = true;
    near.position.copy(center).negate(); lod.position.copy(center); lod.addLevel(near, 0); lod.addLevel(new THREE.Object3D(), NEAR + radius); group.add(lod);
  }
  if (strips.length) group.add(pools(world, strips));
  return group;
}
