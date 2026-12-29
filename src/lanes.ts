/**
 * The painted lanes before the junctions with lights, and which of them a car takes for its turn. They come from markings.json (tools/markings.py),
 * so a car drives where the arrows are. Approaches with a single lane are not in the list: there everybody keeps to the right as anywhere else.
 */
import DATA from './markings.json';

const { abs, atan2, cos, floor, hypot, max, min, PI } = Math;
/** One lane: the turns it is for (letters l, t, r; nothing: any), how far its stop line lies before that of the approach, and its middle, a point every 3 m from the stop line backwards. */
export interface Track { turns: string; back: number; p: number[] }
/** An approach: the point of its stop line as in signals.json, the direction of travel, the middle of the junction and how far it reaches. */
export interface Approach { x: number; z: number; dx: number; dz: number; cx: number; cz: number; r: number; long: number; tracks: Track[]; turn: number }
/** The lane a car has chosen: `s` is where its way comes to the stop line and `out` where it has left the junction, metres along the streets; `rank`: 0 for the leftmost of `of` lanes for the same turn. */
export interface Guide { at: Approach; track: number; turn: string; s: number; out: number; rank: number; of: number }

const STEP = 3;
export const approaches: Approach[] = (DATA.lanes as [number, number, number, number, number, number, number, [string, number, number[]][]][]).map(([x, z, dx, dz, cx, cz, r, l]) =>
  ({ x, z, dx, dz, cx, cz, r, long: (l[0][2].length / 2 - 1) * STEP, tracks: l.map(([turns, back, p]) => ({ turns, back, p })), turn: 0 }));

/** Which way one turns: left, straight on or right, from the direction before and after the junction. */
export function turning(ax: number, az: number, bx: number, bz: number) { const a = atan2(ax * bz - az * bx, ax * bx + az * bz) * 180 / PI; return a < -45 ? 'l' : a > 45 ? 'r' : 't'; }

/** The lanes one may take for a turn; null where the arrows know no such turn. */
export function fitting(a: Approach, turn: string): number[] | null { const l = a.tracks.map((_, k) => k).filter(k => a.tracks[k].turns.includes(turn)); if (l.length) return l; return a.tracks.some(t => !t.turns) ? [turn === 'l' ? 0 : a.tracks.length - 1] : null; }
/** Picks one of them; two lanes for the same turn are taken in turns. Without a fitting one it is the outermost on that side. */
export function pick(a: Approach, turn: string): { track: number; rank: number; of: number } {
  const l = fitting(a, turn) ?? [turn === 'l' ? 0 : a.tracks.length - 1], free = turn === 't' && a.tracks.every(t => !t.turns) ? a.tracks.map((_, k) => k) : l, rank = a.turn++ % free.length; return { track: free[rank], rank, of: free.length };
}

/** The middle of a lane so many metres before the stop line. */
export function middle(t: Track, d: number, out: { x: number; z: number }) { const n = t.p.length / 2, i = min(n - 2, max(0, floor(d / STEP))), k = min(1, max(0, d / STEP - i)), p = t.p; out.x = p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * k; out.z = p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * k; }
export const smooth = (t: number) => (1 - cos(PI * min(1, max(0, t)))) / 2;

/** The approach whose stop line lies between two points of the streets, and at which part of the way. */
export function entering(ax: number, az: number, bx: number, bz: number): { at: Approach; k: number } | null {
  for (const a of approaches) {
    if (abs(a.x - ax) > 400 || abs(a.z - az) > 400) continue; const u = (ax - a.x) * a.dx + (az - a.z) * a.dz, v = (bx - a.x) * a.dx + (bz - a.z) * a.dz; if (u >= 0 || v < 0) continue;
    const k = -u / (v - u), x = ax + (bx - ax) * k, z = az + (bz - az) * k; if (hypot(x - a.x, z - a.z) < 4.5 && v - u > 0.8 * hypot(bx - ax, bz - az)) return { at: a, k };
  }
  return null;
}
