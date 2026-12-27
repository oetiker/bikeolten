/**
 * The Frohheim school: the long old building with three curved gables on a base of rough stone, and the low white wings of a later time beside it.
 * Outlines, heights and roofs come from swissBUILDINGS3D. Rows, fields and the curves of the gables were measured in one aerial photo from the
 * south-east whose camera was solved against the survey (dev/photo/elevation.py): the main front, the north-east side of the old building and
 * the street side of the wings. Guessed, because no photo shows them: the back, the south-west side, the wings towards the court.
 */
import { type V3, Frame, Skin } from './facade';
import { type Builder, type Hole, type Model, type P2, type Tri, paint, rect, side, span, top, within } from './town-buildings';

/** Height above sea from which the fronts count; the left end of the main front on the map; its direction and the way out of it. */
const Y = 416.5, A: P2 = [-439.0, -279.4], R: P2 = [0.8541, -0.5201], N: P2 = [0.5201, 0.8541], LONG = 46.39, WING = 8.72;
const at = (s: number, d: number): P2 => [A[0] + R[0] * s + N[0] * d, A[1] + R[1] * s + N[1] * d];

/** Half of a gable from the outside to the top: [metres from its middle, height above sea]. */
const SMALL: P2[] = [[4.36, 433], [4.2, 433.9], [3.5, 434.5], [2.9, 435.1], [2.55, 435.9], [2.2, 436.6], [1.5, 436.95], [1.25, 437.6], [1, 438.3], [0.7, 438.9], [0.35, 439.3]];
const LARGE: P2[] = [[4.75, 432.4], [4.75, 433.8], [4.3, 434.8], [3.5, 435.7], [3.1, 436.2], [2.9, 436.9], [2.3, 437.7], [1.9, 438.6], [1.6, 439.4], [1.1, 440.1], [0.5, 440.5]];
/** Sill and head of the three rows of the old building, of the gable windows, and of the rows of the wings. */
const ROWS: P2[] = [[421, 424], [425, 428.1], [429.2, 432]], LOW: P2[] = [[414.3, 417.1], [418.3, 421], [422.2, 424.6]];

/** Opening with a flat curved head. */
const bow = (s: number, half: number, v0: number, v1: number, rise: number, n = 6): P2[] =>
  [[s - half, v0], [s + half, v0], ...Array.from({ length: n + 1 }, (_, i): P2 => { const t = 1 - 2 * i / n; return [s + half * t, v1 - rise * t * t]; })];
const mirrored = (c: number, half: P2[]): P2[] => [...half.map(([h, y]): P2 => [c + h, y - Y]), ...half.slice().reverse().map(([h, y]): P2 => [c - h, y - Y])];

export function frohheim(b: Builder, model: Model) {
  const white = paint(0xdcd8ce), trim = paint(0xa89d8e, Skin.Stone), base = paint(0x9b9081, Skin.Stone), slate = paint(0x4b4f56, Skin.Stone), dormer = paint(0x5c6066, Skin.Paint), { main, fine } = b;
  const row = (i: number): P2 => [ROWS[i][0] - Y, ROWS[i][1] - Y], glass = (bars: number, rows = 2) => ({ bars, rows });
  /** A front of the old building between two points of its plan, white above the stone base. */
  const wall = (a: P2, c: P2, head: P2[], holes: Hole[], d = 0) => {
    const f = side(a, c, Y), low = b.foot(a, c) - Y - 0.6;
    b.wall(f, [[head[head.length - 1][0], 4.2], [head[0][0], 4.2], ...head], holes, d, white, 16); // from the base up
    b.wall(f, rect(head[head.length - 1][0], head[0][0], low, 4.2), low < 1 ? cellar(head[head.length - 1][0], head[0][0]) : [], d + 0.12, base, 99);
    main.box(f, head[head.length - 1][0], head[0][0], 4.05, 4.3, d, d + 0.22, trim);
    return f;
  };
  /** Low arched windows in the base. */
  const cellar = (s0: number, s1: number): Hole[] => { const n = Math.max(1, Math.round((s1 - s0) / 2.9)), w = (s1 - s0) / n; return Array.from({ length: n }, (_, i): Hole => ({ at: bow(s0 + (i + 0.5) * w, 0.8, 1.2, 3.1, 0.35), deep: 0.35, glass: glass(2, 1) })); };
  /** The part of a gable above the roof has a back and a coping. */
  const parapet = (f: Frame, c: number, half: P2[], d: number) => {
    const o = mirrored(c, half); b.plate(f, o.slice().reverse(), d - 0.4, white);
    for (let i = 0; i < o.length - 1; i++) { const p = o[i], q = o[i + 1]; main.quad(f, [p[0], p[1], d + 0.1], [p[0], p[1], d - 0.42], [q[0], q[1], d - 0.42], [q[0], q[1], d + 0.1], trim); }
  };

  // --- main front: two gabled ends and the long middle between them, set back a little
  const front = side(A, at(LONG, 0), Y);
  for (const s0 of [0, LONG - WING]) {
    const c = s0 + WING / 2, small: Hole[] = [
      { at: rect(c - 1.85, c + 1.85, ...row(0)), deep: 0.35, glass: glass(4) }, { at: rect(c - 1.85, c + 1.85, ...row(1)), deep: 0.35, glass: glass(4) },
      { at: bow(c, 2.05, ...row(2), 1.1, 10), deep: 0.35, glass: glass(4) }, { at: rect(c - 1.05, c + 1.05, 16.6, 19), deep: 0.3, glass: glass(3) }, { at: rect(c - 0.22, c + 0.22, 20.2, 21.1), deep: 0.25, back: paint(0x33363a, Skin.Paint) }];
    wall(A, at(LONG, 0), mirrored(c, SMALL), small, 0.12); parapet(front, c, SMALL, 0.12);
    main.box(front, c - 1.25, c + 1.25, 19.05, 19.25, 0.12, 0.3, trim);
    // Rough corner stones, by turns long and short.
    for (const [e, way] of [[s0, 1], [s0 + WING, -1]]) for (let i = 0; i < 17; i++) { const l = i % 2 ? 0.45 : 0.8, v = 4.35 + i * 0.72; fine.box(front, Math.min(e, e + way * l), Math.max(e, e + way * l), v, v + 0.64, 0.12, 0.17, trim); }
  }
  const M = -0.6, m0 = WING, m1 = LONG - WING, mid = (m0 + m1) / 2, bays = [mid - 9.5, mid, mid + 9.5], holes: Hole[] = [];
  for (const c of bays) for (let i = 0; i < 3; i++) for (const k of [-1, 0, 1]) {
    const s = c + k * 2.68, [v0, v1] = row(i); holes.push({ at: i < 2 ? rect(s - 1.25, s + 1.25, v0, v1) : bow(s, 1.25, v0, v1, 0.7), deep: 0.4, glass: glass(3) });
  }
  wall(A, at(LONG, 0), [[m1, 16.05], [m0, 16.05]], holes, M);
  for (const c of [mid - 4.75, mid + 4.75]) for (const e of [-0.5, 0.5]) main.box(front, c + e - 0.24, c + e + 0.24, 4.3, 15.7, M, M + 0.3, white);
  for (const c of bays) for (const v of [7.75, 11.9]) main.box(front, c - 4.1, c + 4.1, v, v + 0.55, M, M + 0.14, white);
  main.box(front, m0, m1, 15.7, 16.05, M, M + 0.5, white);
  // The middle gable.
  b.wall(front, mirrored(mid, LARGE), [{ at: rect(mid - 2.3, mid + 2.3, 16.75, 18.75), deep: 0.35, glass: glass(6) }, { at: bow(mid, 0.95, 20.7, 22, 0.7), deep: 0.3, glass: glass(2, 1) }], M + 0.12, white, 24);
  parapet(front, mid, LARGE, M + 0.12); main.box(front, mid - 2.5, mid + 2.5, 18.8, 19.05, M + 0.12, M + 0.34, trim);

  // --- the other sides of the old building
  const plain = (a: P2, c: P2, n: number, rows: number[], half: number, head = 17.1) => {
    const l = span(a, c); wall(a, c, [[l, head], [0, head]], rows.flatMap(i => Array.from({ length: n }, (_, k): Hole => ({ at: rect((k + 0.5) * l / n - half, (k + 0.5) * l / n + half, ...row(i)), deep: 0.35, glass: glass(half > 1.5 ? 4 : 2) }))));
  };
  plain(at(LONG, 0), at(LONG, -16.16), 3, [1, 2], 2); plain(at(0, -16.7), at(0, 0), 3, [0, 1, 2], 2);
  const back = (s0: number, d0: number, s1: number, d1: number, n: number, head = 16) => plain(at(s0, d0), at(s1, d1), n, [0, 1, 2], 0.75, head);
  back(LONG, -16.16, m1, -16.16, 3, 16.9); back(WING, -16.7, 0, -16.7, 3, 16.9); back(m1, -14.2, 31.65, -14.2, 2); back(14.9, -14.2, WING, -14.2, 2); back(31.65, -14.2, 31.65, -22.2, 2); back(14.9, -22.2, 14.9, -14.2, 2);
  b.wall(side(at(m1, -16.16), at(m1, -14.2), Y), rect(0, 1.96, 0, 16.5), [], 0, white); b.wall(side(at(WING, -14.2), at(WING, -16.7), Y), rect(0, 2.5, 0, 16.5), [], 0, white);
  { const a = at(31.65, -22.2), c = at(14.9, -22.2), l = span(a, c); wall(a, c, [[l, 16], [l / 2 + 4.6, 17.6], [l / 2, 22.95], [l / 2 - 4.6, 17.6], [0, 16]], [0, 1, 2].flatMap(i => [-5.4, -1.8, 1.8, 5.4].map((k): Hole => ({ at: rect(l / 2 + k - 0.9, l / 2 + k + 0.9, ...row(i)), deep: 0.35, glass: glass(2) })))); }

  // --- roof of the model, dormers
  const old = (t: Tri) => top(t) > 426.5; b.keep(model.roofs, slate, old);
  for (const c of [13.25, 33]) {
    b.wall(front, rect(c - 4.05, c + 4.05, 16, 18.8), [-2.7, 0, 2.7].map((k): Hole => ({ at: rect(c + k - 0.75, c + k + 0.75, 17.1, 18.5), deep: 0.2, glass: glass(2, 1) })), -0.68, dormer, 99);
    for (const e of [-4.05, 4.05]) { const p = (d: number, v: number): V3 => front.at(c + e, v, d), q = [p(-0.7, 16), p(-0.7, 18.8), p(-3.6, 20), p(-3.6, 16)]; b.face(e < 0 ? q : q.reverse(), slate); }
  }
  for (const [s0, s1, f] of [[43.9, 46.8, side(at(46.8, -3.6), at(46.8, -12.4), Y)], [-0.4, 2.5, side(at(-0.4, -12.4), at(-0.4, -3.6), Y)]] as [number, number, Frame][]) {
    main.box(front, s0, s1, 16, 19.75, -12.4, -3.6, slate, 'lr');
    b.wall(f, rect(0, 8.8, 16.6, 19.75), [0, 1, 2, 3, 4].map((i): Hole => ({ at: rect(0.75 + i * 1.5, 2.05 + i * 1.5, 17.5, 19.3), deep: 0.2, glass: glass(2) })), 0.02, dormer, 99);
  }

  // --- the low wings: a white frame of posts and floors, glass between them
  const frame = paint(0xe2e0d9), body = paint(0xcfccc3), done: [P2, P2][] = [];
  const ribbon = (a: P2, c: P2, head: number, rows: P2[], step = 4.7) => {
    const l = span(a, c), G = b.foot(a, c), f = side(a, c, G), n = Math.max(1, Math.round(l / step)), w = l / n; done.push([a, c]);
    b.wall(f, rect(0, l, -1, head - G), rows.filter(r => r[1] > G + 1.2).flatMap(([lo, hi]) => Array.from({ length: n }, (_, i): Hole => ({ at: rect(i * w + 0.24, (i + 1) * w - 0.24, Math.max(lo - G, 0.1), hi - G), deep: 0.45, glass: glass(4, 1) }))), 0.06, frame, head - G);
    main.box(f, -0.1, l + 0.1, head - G - 0.3, head - G + 0.12, -0.3, 0.3, frame);
  };
  const line: P2[] = [[-399.4, -304.4], [-385.7, -312.9], [-371.8, -321.6], [-364.1, -327.2], [-357.5, -332.5], [-352.7, -337]];
  for (let i = 1; i < line.length; i++) ribbon(line[i - 1], line[i], 425.45, LOW);
  const lowest: P2[] = [[415.2, 418], [419.4, 422.7]];
  ribbon([-354.8, -338.8], [-337.8, -356.8], 423.55, lowest); ribbon([-337.8, -356.8], [-347.6, -366], 423.55, []); ribbon([-347.6, -366], [-363.5, -348.2], 423.55, lowest);
  ribbon([-395.7, -344.9], [-409, -366.8], 422.55, [[417.6, 421.8]], 4.3); ribbon([-422.2, -358.8], [-398.4, -319.7], 422.55, [[418.8, 421.8]], 4.3); ribbon([-374.9, -334.7], [-399, -319.6], 425.3, [LOW[2]]);
  const grit = paint(0xa9a89f, Skin.Stone), brown = paint(0x82796f, Skin.Stone);
  b.keep(model.roofs, grit, t => !old(t) && top(t) > 424.5); b.keep(model.roofs, brown, t => top(t) <= 424.5);
  const plan: [P2, P2][] = [[at(0, 0), at(LONG, 0)], [at(LONG, 0), at(LONG, -16.16)], [at(0, -16.7), at(0, 0)], [at(0, M), at(LONG, M)]];
  b.keep(model.walls, body, t => !old(t) && !within(t, done) && !within(t, plan));
}
