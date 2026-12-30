/**
 * Paint at the junctions with lights: stop lines, lanes, arrows, names of places, surfaces for bicycles. What lies where comes from markings.json
 * (tools/markings.py); street.ts puts it into the same mesh as its zebras, so it comes and goes with the tile and lies under the snow like them.
 */
import * as THREE from 'three';
import { zigzags } from './bus-stops-plan';
import DATA from './markings.json';
import { TILE, type Tile } from './tile';

const { abs, ceil, cos, floor, hypot, max, min, PI, sin } = Math;
type Point = [x: number, z: number];
/** Four corners, as `Strips.quad` takes them, and the colour. */
export type Quad = (corners: Point[], color: THREE.Color) => void;

const PAINT = [0xe4e4de, 0xf0b400, 0xb8433c].map(c => new THREE.Color(c)), ROAD = new THREE.Color(0x4a4a4d);
/** Letters as strokes in a box of 0..1, y up; `|` lifts the pen. */
const LETTERS: Record<string, string> = {
  A: '0,0 .5,1 1,0|.2,.36 .8,.36', B: '0,0 0,1 .65,1 .9,.88 .9,.64 .65,.53 0,.53|.65,.53 1,.4 1,.13 .7,0 0,0', G: '1,.8 .78,1 .3,1 0,.75 0,.25 .3,0 .8,0 1,.15 1,.45 .6,.45', H: '0,0 0,1|1,0 1,1|0,.5 1,.5', I: '.5,0 .5,1',
  O: '.3,0 0,.25 0,.75 .3,1 .7,1 1,.75 1,.25 .7,0 .3,0', P: '0,0 0,1 .7,1 1,.87 1,.62 .7,.48 0,.48', R: '0,0 0,1 .7,1 1,.87 1,.62 .7,.5 0,.5|.55,.5 1,0', S: '1,.84 .75,1 .25,1 0,.85 0,.65 .25,.54 .75,.46 1,.35 1,.15 .75,0 .25,0 0,.16', T: '0,1 1,1|.5,1 .5,0', U: '0,1 0,.22 .28,0 .72,0 1,.22 1,1',
};
/** The bicycle, 1.7 m long, seen from the side: metres across and ahead. */
const BIKE = [...[-.48, .48].map(c => Array.from({ length: 11 }, (_, i) => `${(c + .3 * cos(i / 5 * PI)).toFixed(2)},${(.3 + .3 * sin(i / 5 * PI)).toFixed(2)}`).join(' ')), '-.48,.3 -.22,.85 .3,.85 0,.3 -.48,.3', '0,.3 -.26,.95 -.4,.95 -.14,.95', '.48,.3 .26,1 .45,1.03'].join('|');
const pen = (text: string) => text.split('|').map(l => l.split(' ').map(p => p.split(',').map(Number) as Point));

/** Whether the ordinary line of a street is left out at a place: within a junction (`all`, also those of the cycle lanes) or where its lanes are painted. */
export function covered(x: number, z: number, all: boolean): boolean {
  if (DATA.holes.some(([a, b, r]) => abs(a - x) < r && hypot(a - x, b - z) < r)) return true;
  return (DATA.clear as number[][]).some(([a, b, dx, dz, long, right, left, whole]) => { const u = (a - x) * dx + (b - z) * dz; if (u < -3 || u > (all && !whole ? 2 : long)) return false; const v = (z - b) * dx - (x - a) * dz; return all && !whole ? abs(v) < right + 1 : v > min(-1, left) - long * 0.12 && v < right + 1; });
}

/** Everything whose smallest corner, half a metre further in, lies in this tile: from there no piece reaches beyond the rim of the heights. */
export function* painted(tile: Tile, quad: Quad): Generator<void> {
  const near = (x: number, z: number) => abs(x - tile.cx) < TILE / 2 + 60 && abs(z - tile.cz) < TILE / 2 + 60;
  let color = PAINT[0], n = 0;
  /** Worn: every piece of paint a little differently. */
  const hue = (c: number, x: number, z: number) => { const v = sin(x * 12.99 + z * 78.23) * 43758.55; color = PAINT[c].clone().lerp(ROAD, 0.05 + 0.17 * (v - floor(v))); };
  const put = (c: Point[]) => { const x = floor((min(...c.map(p => p[0])) + 0.5) / TILE), z = floor((min(...c.map(p => p[1])) + 0.5) / TILE); if (x === tile.i && z === tile.j) quad(c, color); };
  /** A line with mitred corners, in pieces of 2 m at most, so that it follows the ground. */
  const stroke = (p: Point[], width: number, dash = 0, gap = 0) => {
    const closed = hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.01, last = p.length - 1, unit = (i: number): Point => { const a = p[i], b = p[i + 1], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const rim = p.map((q, i): [Point, Point] => { const u = unit(i ? i - 1 : closed ? last - 1 : 0), v = unit(i < last ? i : closed ? 0 : last - 1), x = u[0] + v[0], z = u[1] + v[1], k = width / max(0.7, x * x + z * z); return [[q[0] - z * k, q[1] + x * k], [q[0] + z * k, q[1] - x * k]]; });
    const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; let done = 0;
    for (let i = 0; i < last; i++) {
      const l = hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]), piece = (from: number, to: number) => { const m = ceil((to - from) / 2 - 1e-6); for (let j = 0; j < m; j++) { const a = (from + (to - from) * j / m) / l, b = (from + (to - from) * (j + 1) / m) / l; put([mix(rim[i][0], rim[i + 1][0], a), mix(rim[i][0], rim[i + 1][0], b), mix(rim[i][1], rim[i + 1][1], b), mix(rim[i][1], rim[i + 1][1], a)]); } };
      if (!dash) piece(0, l); else for (let s = floor(done / (dash + gap)) * (dash + gap); s < done + l; s += dash + gap) { const a = max(0, s - done), b = min(l, s + dash - done); if (b - a > 0.02) piece(a, b); }
      done += l;
    }
  };
  /** From metres to the right of a place and ahead of it. */
  const frame = (x: number, z: number, heading: number) => { const s = sin(heading * PI / 180), c = cos(heading * PI / 180); return ([u, v]: Point): Point => [x - c * u + s * v, z + s * u + c * v]; };

  for (const [c, width, dash, gap, ...p] of [...DATA.lines, ...zigzags.map(p => [1, 0.12, 0, 0, ...p])]) if (near(p[0], p[1])) { hue(c, p[0], p[1]); const pts: Point[] = []; for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]); stroke(pts, width, dash, gap); yield; }
  for (const [turns, x, z, heading] of DATA.arrows as [string, number, number, number][]) if (near(x, z)) {
    hue(0, x, z); const at = frame(x, z, heading), line = (w: number, ...p: Point[]) => stroke(p.map(at), w);
    // A shaft of 4 m; the tips are open, long in the direction of travel.
    const both = turns.length > 1; line(0.16, [0, -2], [0, turns.includes('t') ? 2 : 0.9]);
    if (turns.includes('t')) { line(0.17, [-0.42, 0.75], [0, 2.1], [0.42, 0.75]); }
    for (const [k, s] of [['l', -1], ['r', 1]] as const) if (turns.includes(k)) { const y = both ? -0.9 : 0.9; line(0.17, [0, y - 0.05], [s * 0.85, y + 0.75]); line(0.17, [s * 0.3, y + 0.95], [s * 0.95, y + 0.85], [s * 0.75, y - 0.2]); }
    yield;
  }
  for (const [text, x, z, heading, width, length] of DATA.names as [string, number, number, number, number, number][]) if (near(x, z)) {
    hue(0, x, z); const at = frame(x, z, heading), size = (c: string) => c === 'I' ? 0.25 : 1, all = [...text].reduce((s, c) => s + size(c), 0) + 0.38 * (text.length - 1), k = width / all; let u = -width / 2;
    for (const c of text) { const w = size(c) * k; for (const l of pen(LETTERS[c])) stroke(l.map(([a, b]) => at([u + a * w, (b - 0.5) * length])), 0.36 * k); u += w + 0.38 * k; yield; }
  }
  for (const [x, z, heading] of DATA.bikes) if (near(x, z)) { hue(1, x, z); const at = frame(x, z, heading); for (const l of pen(BIKE)) stroke(l.map(([a, b]) => at([a, b * 1.3 - 0.6])), 0.05); if (++n % 4 === 0) yield; }
}
