/**
 * The volumes of the Kantonsschule on the Hardwald, its terraces and wide outdoor stairs, all of which one can ride on. The survey shows the large terrace
 * level with the ground at its northern corner; stairs lead to the others. Outlines and `top` (parapets) come from swissBUILDINGS3D, `floor` from the surface raster.
 */
export interface Volume { top: number; floor: number; ring: number[]; hole?: number[] }

export const VOLUMES: Volume[] = [
  { top: 436.1, floor: 436.15, ring: [590.2, -385.1, 602.5, -403.5, 595.7, -408.1, 578.7, -381.7, 568.7, -388.2, 562.5, -378.9, 563, -378.6, 562.5, -377.8, 575.5, -369, 587.5, -386.9] },
  { top: 439.6, floor: 439.6, ring: [524.9, -436.2, 514.4, -442.9, 508, -433.1, 525.9, -421.6, 527.5, -424.2, 520.2, -428.9] },
  { top: 440.8, floor: 440.2, ring: [573.9, -421.5, 580.4, -417.3, 567.3, -396.9, 560, -401.6, 555.8, -395.1, 567.4, -387.5, 568, -388.4, 579.4, -381, 603.8, -418.7, 592.3, -426.1, 593.6, -428, 585.2, -433.5, 584.6, -432.5, 582.1, -434.1, 583, -433.2, 582.3, -432.1, 581.2, -432.8] },
  { top: 444.3, floor: 443.9, ring: [628, -497.1, 603, -513.3, 598.6, -506.4, 598.9, -506.3, 600.8, -509.4, 612.9, -501.5, 588.4, -463.6, 598.4, -457.1, 598.1, -456.6, 600.7, -454.9] },
  { top: 444.8, floor: 443.9, ring: [565.9, -424.8, 567.5, -423.8, 560.4, -412.9, 559, -413.8, 554.5, -406.8, 550.8, -409.2, 550, -408, 567.2, -396.8, 580.5, -417.3, 574, -421.5, 581.3, -432.9, 574.2, -437.5] },
  { top: 448.2, floor: 447.55, ring: [551.7, -462, 546.6, -454, 539.4, -458.7, 540, -459.7, 539.1, -460.4, 529.3, -445.4, 530.4, -444.8, 536.1, -453.6, 543.1, -449.1, 543.6, -449.9, 557.7, -440.8, 553.5, -434.4, 560.2, -430.1, 559.5, -428.9, 566.1, -424.6, 574.2, -437.3, 582.3, -432.1, 598.5, -457.2, 588.4, -463.6, 613, -501.6, 600.6, -509.6, 599.1, -507.2, 572.7, -524.3, 561.4, -506.9, 567.4, -503, 569.7, -506.5, 584.1, -497.2, 583.5, -496.4, 591.6, -491.2, 575.6, -466.5, 561.1, -475.7, 552.1, -461.7], hole: [550.8, -459, 552.5, -461.7, 553.5, -460.9, 561.2, -472, 560.1, -472.6, 561.4, -474.9, 577.2, -465, 575.4, -462.5, 574.2, -463.2, 565.5, -449.8, 564, -450.7, 564.6, -451.8, 557.2, -456.7, 556.3, -455.5] },
  { top: 451.8, floor: 451.25, ring: [518.1, -500.3, 513, -492.5, 511.8, -493.3, 504.8, -482.5, 512.9, -477.3, 512.2, -476.2, 546.6, -454, 551.7, -461.9, 552.8, -461.1, 560.1, -472.4, 559.1, -473, 557.8, -471, 544.3, -479.8, 540.1, -473.2, 525.9, -482.4, 530.9, -490.2, 529.3, -491.2, 529.8, -491.9, 525.3, -494.8, 525.7, -495.4] },
  { top: 455.6, floor: 454.95, ring: [540.8, -508.9, 529.3, -491.2, 530.8, -490.1, 525.8, -482.4, 540, -473.1, 544.3, -479.8, 543.7, -480.2, 544.4, -481.3, 536.4, -486.4, 548, -504.3] },
  { top: 455.6, floor: 454.95, ring: [519, -429.5, 527.1, -424.2, 526.5, -423.2, 553.8, -405.6, 559, -413.8, 560.4, -412.7, 567.7, -424, 559.5, -428.9, 560.2, -430.1, 553.6, -434.4, 557.8, -440.8, 543.6, -449.9, 543.1, -449.2, 535.1, -454.4] },
  { top: 458.6, floor: 458.6, ring: [547, -443.6, 540.8, -434, 547.8, -429.5, 554, -439.1] },
  { top: 470.7, floor: 469.75, ring: [560.6, -505.9, 552.3, -511.2, 536.3, -486.5, 544.3, -481.3, 543.6, -480.2, 557.9, -470.9, 560.3, -474.8, 566.9, -470.5, 567.6, -471.7, 575.6, -466.4, 591.6, -491.3, 583.6, -496.4, 584.1, -497.2, 569.6, -506.6, 567.4, -503, 561.3, -507] },
  { top: 474, floor: 473.4, ring: [547.9, -487, 562.2, -477.7, 565.5, -482.8, 573.4, -477.7, 580.4, -488.5, 558.1, -502.9] },
];

export type P2 = [number, number];
/** Directions of the building on the map: towards the red court and along it. */
export const EAST: P2 = [0.839, 0.544], NORTH: P2 = [0.544, -0.839], SOUTH: P2 = [-0.544, 0.839];
/** Middle of the upper edge, upper and lower height, direction, length, width. */
export const STAIRS: [P2, number, number, P2, number, number][] = [
  [[570.5, -401.9], 443.9, 440.2, EAST, 10.5, 6.6], [[578, -413.5], 443.9, 440.2, EAST, 10.5, 7], [[578.4, -434.7], 447.55, 443.9, SOUTH, 10.5, 6], [[599.4, -421.5], 440.2, 436.3, NORTH, 8.5, 7.6],
  [[575.7, -383.4], 440.2, 436.15, SOUTH, 8.5, 5.6], [[548.6, -457.3], 451.25, 447.55, EAST, 9.5, 4.4], [[596, -458.7], 447.55, 443.9, NORTH, 8.5, 2.6], [[599.5, -455.8], 443.9, 436.4, SOUTH, 13, 2],
];
/** The steps of a flight begin and end 0.4 m within its length. Its side walls are SIDE thick and stand beside the width. */
export const FLIGHT = (y0: number, y1: number, run: number) => { const steps = Math.round((y0 - y1) / 0.17); return { steps, up: (y0 - y1) / steps, deep: (run - 0.8) / steps }; }, SIDE = 0.35;
/** How far the side walls run on beyond the foot: at the broad flight a footway passes there. */
export const TAIL = (wide: number) => wide > 7.5 ? -0.15 : 0.9;
/** Corners of the three steel frames on the roof of the hall, 5.2 m long to the north and 4 m deep. */
export const FRAMES: P2[] = [[610.5, -479.4], [615.8, -487.2], [621, -495]];

/** Height of the large terrace, the corner where it meets the ground, and how far the way in reaches from there. */
export const LEVEL = 447.55, GATE = [572.7, -524.2, 4.6];
/** The ground of the world, 2 m from sample to sample, falls into a dip along the wall; the survey shows it level around this corner. */
export const APRON = 3.4;
/** How far the middle of a wheel keeps from walls and parapets on a terrace, and beside them on the ground. */
const RIM = 1, OUTSIDE = 0.4;
/** How far above or below a floor somebody is still on it: a hop goes 0.8 m high. */
const UNDER = 1.2, OVER = 3;

const inside = (p: number[], x: number, z: number) => {
  let odd = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
  return odd;
};
const beside = (x: number, z: number) => x < 503 || x > 630 || z < -529 || z > -366;
/** Floor of the highest volume at a point, or null on open ground. */
function storey(x: number, z: number): number | null {
  let best: number | null = null;
  for (const v of VOLUMES) if ((best === null || v.floor > best) && inside(v.ring, x, z) && !(v.hole && inside(v.hole, x, z))) best = v.floor;
  return best ?? (Math.hypot(x - GATE[0], z - GATE[1]) < APRON ? LEVEL : null);
}

/** `gap`: how far beside the right wall, seen downwards, one is still held off: the long flight leaves a slit before the building that would only catch wheels. */
interface Flight { x: number; z: number; dx: number; dz: number; top: number; foot: number; run: number; half: number; deep: number; gap: number; end: number }
const FLIGHTS = STAIRS.map(([[x, z], top, foot, [dx, dz], run, wide]): Flight => ({ x, z, dx, dz, top, foot, run, half: wide / 2, deep: FLIGHT(top, foot, run).deep, gap: run > 12 ? 1.2 : 0.3, end: run + TAIL(wide) }));
/** Height for wheels on a flight, `s` metres from its upper edge: along the edges of the steps, 3 cm lower, because wheels sink in a little between them. */
const ramp = (f: Flight, s: number) => { const t = (s - 0.4) / (f.run - 0.8); return f.top + (f.foot - f.top) * Math.min(1, Math.max(0, t)) - (t > 0 && t < 1 ? 0.03 : 0); };
/** Device `safe` shows the school as plain boxes without stairs: there one rides on the large terrace only. */
let drawn = false;
export function openStairs() { drawn = true; walls = undefined; }
/** The flight at a point with its walls and the space below, and how far along and beside its middle the point lies. */
const found = { f: FLIGHTS[0], s: 0, d: 0 };
function flight(x: number, z: number, wall = false): boolean {
  if (!drawn) return false;
  for (const f of FLIGHTS) {
    const rx = x - f.x, rz = z - f.z, s = rx * f.dx + rz * f.dz, q = rz * f.dx - rx * f.dz, d = Math.abs(q);
    if (s > -0.4 && s < f.end && d < f.half + SIDE + (!wall ? 0 : q > 0 ? f.gap : 0.3)) { found.f = f; found.s = s; found.d = d; return true; }
  }
  return false;
}

/** Height of a terrace or flight at a point that is not above `limit`, or null. */
export function terrace(x: number, z: number, limit = Infinity): number | null {
  if (beside(x, z)) return null;
  if (flight(x, z) && found.s < found.f.run - 0.4) { const h = ramp(found.f, found.s); if (h <= limit) return h; }
  const h = storey(x, z); return h !== null && h <= limit ? h : null;
}

/** Direction down a flight that somebody at height y rides on, or null elsewhere. */
export function stair(x: number, z: number, y: number): P2 | null {
  if (beside(x, z) || !flight(x, z)) return null;
  const { f, s } = found; return s > -0.4 && s < f.run && Math.abs(ramp(f, s) - y) < 0.6 ? [f.dx, f.dz] : null;
}

/** Where a wheel of radius `r` touches when it rolls over the steps of a flight, or null elsewhere: a little less rough than in truth. */
export function tread(x: number, z: number, y: number, r: number): number | null {
  if (beside(x, z) || !flight(x, z)) return null;
  const { f, s } = found, h = ramp(f, s); if (s > f.run || Math.abs(h - y) > 1) return null;
  const up = f.deep * (f.top - f.foot) / (f.run - 0.8), k = Math.floor((s - 0.4) / f.deep), n = Math.round((f.run - 0.8) / f.deep);
  let on = f.top - Math.min(n, Math.max(0, k + 1)) * up;
  for (let i = Math.max(0, k - 1); i <= Math.min(n - 1, k + 1); i++) { const t = s - 0.4 - i * f.deep; if (Math.abs(t) < r) on = Math.max(on, f.top - i * up + Math.sqrt(r * r - t * t) - r); }
  return h + (on - h) * 0.7;
}

/** Pieces of wall between two levels: a parapet for those above, a front for those below; `low` is null where the ground is. */
interface Wall { ax: number; az: number; dx: number; dz: number; from: number; to: number; high: number; low: number | null }
let walls: Wall[] | undefined;
function build(): Wall[] {
  const list: Wall[] = [];
  for (const v of VOLUMES) for (const p of v.hole ? [v.ring, v.hole] : [v.ring]) for (let i = 0; i < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[(i + 2) % p.length], bz = p[(i + 3) % p.length], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len, n = Math.max(1, Math.round(len / 0.5));
    // What lies beyond the edge; the outline may run either way round.
    const mx = ax + dx * len / 2, mz = az + dz * len / 2, turn = inside(v.ring, mx - dz * 0.1, mz + dx * 0.1) && !(v.hole && inside(v.hole, mx - dz * 0.1, mz + dx * 0.1)) ? 0.6 : -0.6;
    const next = Array.from({ length: n }, (_, k) => { const m = (k + 0.5) / n * len; return storey(ax + dx * m + dz * turn, az + dz * m - dx * turn); });
    for (let k = 0; k < n;) {
      let e = k; while (e < n && next[e] === next[k]) e++;
      const low = next[k]; let from = k / n * len; const to = e / n * len; k = e;
      if (low !== null && low > v.floor - 0.4) continue; // the higher one brings the wall
      // Openings for the flights that begin at this edge.
      const gaps = !drawn ? [] : FLIGHTS.filter(f => Math.abs(f.top - v.floor) < 0.1 && Math.abs((f.x - ax) * dz - (f.z - az) * dx) < 1 && Math.abs(f.dx * dx + f.dz * dz) < 0.3).map(f => { const m = (f.x - ax) * dx + (f.z - az) * dz; return [m - f.half, m + f.half]; }).filter(g => g[1] > from && g[0] < to).sort((a, b) => a[0] - b[0]);
      for (const [g0, g1] of [...gaps, [to, to]]) { if (g0 > from) list.push({ ax, az, dx, dz, from, to: g0, high: v.floor, low }); from = Math.max(from, g1); }
    }
  }
  return list;
}

/** Whether parapets, walls or the sides of a flight stand there for somebody at height y who is on the terraces and stairs or beside them; null for everybody else. */
export function terraceWall(x: number, z: number, y: number): boolean | null {
  if (y > 458 || beside(x, z)) return null;
  if (flight(x, z, true)) {
    const { f, s, d } = found, h = ramp(f, s);
    if (y > f.foot - 0.6 && y < h + OVER) {
      if (d > f.half - 0.1) return true;
      if (s < f.run - 0.4) return y < h - 0.5; // below the steps
    }
  }
  const floor = storey(x, z); if (floor !== null && (y < floor - UNDER || y > floor + OVER)) return null;
  if (Math.hypot(x - GATE[0], z - GATE[1]) < GATE[2] && y > LEVEL - UNDER) return floor === null ? null : false;
  const reach = floor === null ? OUTSIDE : RIM;
  for (const w of walls ??= build()) {
    if (y > w.high + OVER || y < (w.low ?? w.high) - UNDER) continue;
    const rx = x - w.ax, rz = z - w.az, off = Math.abs(rx * w.dz - rz * w.dx); if (off > reach) continue;
    const m = rx * w.dx + rz * w.dz; if (m > w.from - 0.01 && m < w.to + 0.01) return true;
  }
  if (floor === null) return null;
  // Corners that stand out into a terrace.
  for (const w of walls) if (y < w.high + OVER && y > (w.low ?? w.high) - UNDER && w.from === 0 && Math.hypot(x - w.ax, z - w.az) < reach) return true;
  return false;
}
