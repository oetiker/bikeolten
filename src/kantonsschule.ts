/**
 * The Kantonsschule on the Hardwald: stepped volumes of exposed concrete, bands of windows between projecting beams, terraces and wide outdoor stairs.
 * Outlines and heights: src/school-terrace.ts. Rows, fields, stairs and colours were measured in two photos whose cameras were solved against the survey.
 * Guessed, because no photo shows them: the fronts to the north-west, the walls of the inner court, which blinds are down.
 */
import * as THREE from 'three';
import { type Paint, type V3, Frame, Mesher, Panes, Skin, flat, glassMaterial, solidMaterial } from './facade';
import { type Volume, APRON, GATE, LEVEL, VOLUMES } from './school-terrace';
import type { World } from './world';

type P2 = [number, number];
/** Height of a storey, and metres from the edge of the building within which small parts are drawn. */
const STOREY = 3.72, NEAR = 260;
/** Directions of the building on the map: towards the red court and along it to the south-west. */
const EAST: P2 = [0.839, 0.544], NORTH: P2 = [0.544, -0.839], SOUTH: P2 = [-0.544, 0.839];
const tone = (color: number, ao = 1, skin = Skin.Plaster): Paint => ({ color, skin, ao });
const CONCRETE = tone(0xc9c4b8), BEAM = tone(0xd2cdc1), SHADE = tone(0xb3aea3, 0.8), PAVING = tone(0xcdc8bc, 1, Skin.Stone), ROOF = tone(0x8f918c, 1, Skin.Stone), STAIR = tone(0xe2dfd6), RISER = tone(0xc4c0b6), DARK = tone(0x34363a, 1, Skin.Paint);
const BLINDS = [tone(0xe4e4e0, 1, Skin.Paint), tone(0xd6d8d8, 1, Skin.Paint), tone(0xaab4bd, 1, Skin.Paint)], STEEL = tone(0x9a9d9e, 1, Skin.Metal), RED = tone(0x5c1615, 1, Skin.Paint), LINE = tone(0xe9e6e0, 1, Skin.Paint);

/** What the photos show along single edges, found by the middle of the edge: fields as [metres, windows?]; `tall`: one hall two storeys high; `open`: a passage on pillars below. */
const PLANS: { at: P2; fields?: [number, boolean][]; tall?: boolean; open?: boolean }[] = [
  { at: [583.6, -478.9], fields: [[0.7, false], [7.5, true], [7.7, true], [5.3, false], [7.2, true], [1, false]] },
  { at: [540.3, -483.9], fields: [[9.5, false]] }, { at: [571.6, -469.1], fields: [[9.6, false]] }, { at: [587.6, -493.9], fields: [[9.5, false]] },
  { at: [556.4, -409.7], fields: [[9.8, false]] },
  { at: [614.3, -476.1], fields: [[4.5, true], [8.3, true], [4.1, true], [7.9, true], [8.2, true], [8, true], [4.3, true], [4.9, true]], tall: true },
  { at: [590.4, -444.6], open: true },
];
/** Middle of the upper edge, upper and lower height, direction, length, width. */
const STAIRS: [P2, number, number, P2, number, number][] = [
  [[570.5, -401.9], 443.9, 440.2, EAST, 10.5, 6.6], [[578, -413.5], 443.9, 440.2, EAST, 10.5, 7], [[578.4, -434.7], 447.55, 443.9, SOUTH, 10.5, 6], [[599.4, -421.5], 440.2, 436.3, NORTH, 8.5, 7.6],
  [[575.7, -383.4], 440.2, 436.15, SOUTH, 8.5, 5.6], [[548.6, -457.3], 451.25, 447.55, EAST, 9.5, 4.4], [[596, -458.7], 447.55, 443.9, NORTH, 8.5, 2.6], [[599.5, -455.8], 443.9, 436.4, SOUTH, 13, 2],
];

const inside = (p: number[], x: number, z: number) => {
  let odd = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
  return odd;
};
const pairs = (r: number[]): P2[] => Array.from({ length: r.length / 2 }, (_, i) => [r[2 * i], r[2 * i + 1]]);
/** The front from a to b, a on the left as seen from outside; heights count from sea level. */
const side = (a: P2, b: P2): Frame => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (b[0] - a[0]) / l, z = (b[1] - a[1]) / l; return new Frame([a[0], 0, a[1]], [x, z], [-z, x]); };

export function kantonsschule(world: World): THREE.Group {
  const main = new Mesher(), fine = new Mesher(), panes = new Panes(), group = new THREE.Group(); let seed = 5;
  const chance = () => Math.abs(Math.sin(++seed * 91.7) * 4375.85) % 1;
  const quad = (f: Frame, s0: number, s1: number, v0: number, v1: number, d: number, p: Paint, m = main) => m.quad(f, [s0, v0, d], [s1, v0, d], [s1, v1, d], [s0, v1, d], p);
  /** The highest volume at a point; undefined where the open ground is. */
  const at = (x: number, z: number): Volume | undefined => { let best: Volume | undefined; for (const v of VOLUMES) if (inside(v.ring, x, z) && !(v.hole && inside(v.hole, x, z)) && (!best || v.floor > best.floor)) best = v; return best; };
  const pane = (f: Frame, s0: number, s1: number, v0: number, v1: number, d: number) => {
    const hx = (s1 - s0) / 2, hy = (v1 - v0) / 2;
    panes.add(f, [[s0, v0], [s1, v0], [s1, v1], [s0, v1]], d, [s0 + hx, v0 + hy, hx, hy], [2 * hx + 0.6, 3.2, 6, hy + 0.8], (seed += 1.37) % 97, 0, 22);
  };

  /** One storey of windows between two pillars. Blinds are down in about half of them. */
  const field = (f: Frame, s0: number, s1: number, v0: number, v1: number, tall: boolean) => {
    const n = Math.max(1, Math.round((s1 - s0) / 2)), w = (s1 - s0) / n, d = -0.5, blind = chance() < (tall ? 0.8 : 0.5) ? BLINDS[Math.floor(chance() * 3)] : null, sill = Math.min(v1 - 0.8, v0 + (blind ? 0.3 : 0.75));
    if (blind) { quad(f, s0, s1, sill + 0.35, v1, d, blind); quad(f, s0, s1, v0, sill + 0.35, d - 0.02, DARK); }
    else { quad(f, s0, s1, v0, sill, d, BLINDS[0]); pane(f, s0, s1, sill, v1, d); }
    for (let i = 1; i < n; i++) fine.box(f, s0 + i * w - 0.04, s0 + i * w + 0.04, v0, v1, d, d + 0.08, blind ? STEEL : DARK, 'tb');
  };

  /** A front from s0 to s1 between the roof below (or the ground) and the terrace on top. */
  const front = (f: Frame, s0: number, s1: number, low: number, ground: number, v: Volume, plan: (typeof PLANS)[number] | undefined, whole: boolean) => {
    if (v.top === 458.6) { quad(f, s0, s1, low, v.floor, 0.05, BLINDS[0]); return; } // white box with the machines
    const w = s1 - s0, edge = v.floor - 0.7, court = low === ground;
    if (w < 2.6 || edge - low < 2 || whole && plan?.fields?.length === 1) { quad(f, s0, s1, low, edge, 0, CONCRETE); return; }
    const fields = plan?.fields && whole ? plan.fields : Array.from({ length: Math.max(1, Math.round((w - 1) / 6)) }, (_, __, n = Math.max(1, Math.round((w - 1) / 6))): [number, boolean] => [w / n, true]);
    const scale = w / fields.reduce((a, q) => a + q[0], 0), high = plan?.tall ? 2 * STOREY : STOREY, tops: number[] = [];
    for (let y = v.floor; y - high > low - 1.2; y -= high) tops.push(y);
    const last = v.floor - tops.length * high; let s = s0;
    for (const [k, [m, open]] of fields.entries()) {
      const a = s, b = s += m * scale;
      if (!open) { quad(f, a, b, low, edge, 0, CONCRETE); main.quad(f, [a, low, -0.5], [a, low, 0], [a, edge, 0], [a, edge, -0.5], SHADE); main.quad(f, [b, low, 0], [b, low, -0.5], [b, edge, -0.5], [b, edge, 0], SHADE); continue; }
      const passage = plan?.open ? 1 : 99;
      for (const [r, y] of tops.entries()) {
        if (r >= passage) { if (r === passage) { quad(f, a, b, low, y, -4.5, tone(0x6f6c66, 0.55)); main.quad(f, [a, y - 0.1, -4.5], [b, y - 0.1, -4.5], [b, y - 0.1, 0], [a, y - 0.1, 0], tone(0x8c887f, 0.6)); } continue; }
        const v0 = Math.max(y - high, low), v1 = y - 0.62;
        if (v1 - v0 < 1.6) quad(f, a, b, low, v1, -0.5, CONCRETE);
        else if (plan?.tall) { const mid = v0 + (v1 - v0) * 0.42; field(f, a + 0.3, b - 0.3, v0, mid - 0.25, true); field(f, a + 0.3, b - 0.3, mid + 0.25, v1, true); main.box(f, a + 0.3, b - 0.3, mid - 0.25, mid + 0.25, -0.5, -0.4, DARK, 'lr'); }
        else field(f, a + 0.25, b - 0.25, v0, v1, false);
      }
      if (last > low + 0.05 && !plan?.open) quad(f, a, b, low, last, -0.5, CONCRETE);
      // Pillars with the doubled heads of the beams; the first one of the next field is the last one of this.
      for (const x of k ? [b] : [a, b]) {
        const p0 = Math.max(s0, x - 0.3), p1 = Math.min(s1, x + 0.3); main.box(f, p0, p1, low, edge, plan?.open ? -0.6 : -0.5, 0.1, BEAM, 'tb');
        for (const y of tops) for (const c of [x - 0.36, x + 0.1]) if (c > s0 - 0.01 && c + 0.26 < s1 + 0.01) fine.box(f, c, c + 0.26, y - 0.95, y - 0.6, 0.1, 0.46, BEAM);
      }
    }
    for (const [r, y] of tops.entries()) if (r) main.box(f, s0, s1, y - 0.62, y - 0.02, -0.5, 0.36, BEAM);
    if (court && !plan?.open) quad(f, s0, s1, low, ground + 0.15, -0.48, SHADE);
  };

  for (const v of VOLUMES) {
    const roof = v.top > 455, planted = v.top < 440, holes = v.hole ? [v.hole] : [];
    // Floor, also below the higher volumes that stand on it.
    const all = [v.ring, ...holes].map(pairs), v2 = all.map(r => r.map(q => new THREE.Vector2(q[0], q[1]))), points = all.flat();
    for (const t of THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1))) {
      const p = t.map((i): V3 => [points[i][0], v.floor, points[i][1]]), q = flat(p)[1] < 0 ? [p[0], p[2], p[1]] : p; main.face(q, [0, 1, 0], roof ? ROOF : planted ? SHADE : PAVING);
    }
    for (const ring of all) ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], prev = ring[(i + ring.length - 1) % ring.length], next = ring[(i + 2) % ring.length], f = side(a, b), length = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(length / 0.5));
      const turn = (p: P2, q: P2, r: P2) => (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) < 0, m = f.at(length / 2, 0, 0), plan = PLANS.find(p => Math.hypot(p.at[0] - m[0], p.at[1] - m[2]) < 1.6);
      const beside = Array.from({ length: n }, (_, k) => { const p = f.at((k + 0.5) / n * length, 0, 0.6); return at(p[0], p[2]); });
      for (let k = 0; k < n;) {
        let e = k; while (e < n && beside[e] === beside[k]) e++;
        const s0 = k / n * length, s1 = e / n * length, other = beside[k]; k = e;
        if (other && other.floor >= v.floor - 0.4) continue;
        const ground = Math.min(...Array.from({ length: 9 }, (_, q) => { const p = f.at(s0 + (s1 - s0) * q / 8, 0, 0.8); return world.terrain(p[0], p[2]); })), low = other ? other.floor : ground - 0.4;
        if (low < v.floor - 0.75) front(f, s0, s1, low, ground, v, plan, s1 - s0 > length - 1.6);
        // Parapet as a broad band, interrupted by the stairs and by the way in from the north.
        const band = Math.min(v.floor + 1.3, v.top + 0.45), gaps = STAIRS.filter(q => Math.abs(q[1] - v.floor) < 0.1).map(q => { const x = q[0][0] - a[0], z = q[0][1] - a[1]; return Math.abs(x * f.n[0] + z * f.n[1]) < 1 ? [x * f.r[0] + z * f.r[1] - q[5] / 2, x * f.r[0] + z * f.r[1] + q[5] / 2] : [0, 0]; });
        if (v.hole) { const x = GATE[0] - a[0], z = GATE[1] - a[1]; if (Math.abs(x * f.n[0] + z * f.n[1]) < 0.5) gaps.push([x * f.r[0] + z * f.r[1] - GATE[2], x * f.r[0] + z * f.r[1] + GATE[2]]); }
        let from = s0 < 0.01 && turn(prev, a, b) ? s0 - 0.36 : s0; const to = s1 > length - 0.01 && turn(a, b, next) ? s1 + 0.36 : s1;
        for (const [g0, g1] of [...gaps.filter(g => g[1] > s0 && g[0] < s1 && g[1] > g[0]).sort((p, q) => p[0] - q[0]), [to, to]]) {
          if (g0 > from + 0.05) { main.box(f, from, g0, v.floor - 0.7, band, 0, 0.36, BEAM); main.box(f, from, g0, v.floor - 0.1, band, -0.3, 0, BEAM, 'bf'); quad(side(b, a), length - g0, length - from, v.floor, band, 0.3, SHADE); }
          if (g1 > g0) main.box(f, Math.max(g0, s0), Math.min(g1, s1), v.floor - 0.7, v.floor, 0, 0.12, BEAM);
          from = Math.max(from, g1);
        }
      }
    });
  }

  main.face(Array.from({ length: 12 }, (_, i): V3 => [GATE[0] + APRON * Math.cos(i / 6 * Math.PI), LEVEL - 0.01, GATE[1] - APRON * Math.sin(i / 6 * Math.PI)]), [0, 1, 0], PAVING);
  for (const [[x, z], y0, y1, dir, run, wide] of STAIRS) {
    const n: P2 = [-dir[1], dir[0]], a: P2 = [x + n[0] * wide / 2, z + n[1] * wide / 2], f = side(a, [a[0] + dir[0], a[1] + dir[1]]), steps = Math.round((y0 - y1) / 0.17), up = (y0 - y1) / steps, flightRun = run - 0.8, deep = flightRun / steps;
    for (let i = 0; i < steps; i++) {
      const s = 0.4 + i * deep, y = y0 - i * up;
      main.quad(f, [s, y - up, 0], [s, y - up, -wide], [s, y, -wide], [s, y, 0], RISER); main.quad(f, [s, y - up, 0], [s + deep, y - up, 0], [s + deep, y - up, -wide], [s, y - up, -wide], STAIR);
    }
    main.quad(f, [-0.4, y0, 0], [0.4, y0, 0], [0.4, y0, -wide], [-0.4, y0, -wide], STAIR);
    // Folded side walls: level at the head, along the flight, level at the foot.
    const at_: P2[] = [[-0.3, y0 - 0.7], [0.5, y0 - 0.7], [run - 0.9, y1 - 0.05], [run + 0.9, y1 - 0.05], [run + 0.9, y1 + 0.85], [run - 0.3, y1 + 0.95], [0.9, y0 + 1], [-0.3, y0 + 1]], tri = THREE.ShapeUtils.triangulateShape(at_.map(q => new THREE.Vector2(q[0], q[1])), []);
    for (const d of [0, -wide - 0.35]) {
      main.sheet(f, at_, tri, d + 0.35, STAIR, 1e4); const back = new Frame(f.at(0, 0, d), [-f.r[0], -f.r[1]], [-f.n[0], -f.n[1]]);
      main.sheet(back, at_.map(q => [-q[0], q[1]]), tri.map(t => [t[0], t[2], t[1]]), 0, STAIR, 1e4);
      at_.forEach((p, i) => { const q = at_[(i + 1) % at_.length]; main.quad(f, [p[0], p[1], d + 0.35], [p[0], p[1], d], [q[0], q[1], d], [q[0], q[1], d + 0.35], STAIR); });
    }
  }

  // The white box on the roof of the west block is a volume of its own. On the hall three steel frames give shade.
  for (const [x, z] of [[610.5, -479.4], [615.8, -487.2], [621, -495]] as P2[]) {
    const f = side([x - 2.6 * NORTH[0] - 2 * EAST[0], z - 2.6 * NORTH[1] - 2 * EAST[1]], [x, z]), fr = new Frame(f.o, NORTH, EAST), y = 443.9;
    for (const s of [0, 5.2]) for (const d of [0, 4]) fine.box(fr, s - 0.05, s + 0.05, y, y + 2.7, d - 0.05, d + 0.05, STEEL);
    for (let i = 0; i <= 13; i++) fine.box(fr, i * 0.4 - 0.05, i * 0.4 + 0.05, y + 2.7, y + 2.8, -0.05, 4.05, STEEL);
  }
  return finish(world, group, main, fine, panes);
}

function finish(world: World, group: THREE.Group, main: Mesher, fine: Mesher, panes: Panes) {
  // The red court in front (0.94: its outer edge lies on a wall that the ground of the world shows as a slope), laid over the ground with its lines; from afar the aerial picture is enough.
  const c = [[605.6, -443.6], [634.7, -490.6], [666, -469.5], [637, -422.5]] as P2[], n = 12, at = (u: number, w: number, up: number): V3 => {
    const v = w * 0.94, x = (c[0][0] * (1 - u) + c[1][0] * u) * (1 - v) + (c[3][0] * (1 - u) + c[2][0] * u) * v, z = (c[0][1] * (1 - u) + c[1][1] * u) * (1 - v) + (c[3][1] * (1 - u) + c[2][1] * u) * v; return [x, world.terrain(x, z) + up, z];
  };
  const patch = (u0: number, u1: number, v0: number, v1: number, up: number, p: Paint) => { const q = [at(u0, v0, up), at(u0, v1, up), at(u1, v1, up), at(u1, v0, up)], k = flat(q)[1] < 0 ? q.reverse() : q; fine.face(k, [0, 1, 0], p); };
  for (let i = 0; i < 2 * n; i++) for (let j = 0; j < n; j++) patch(i / 2 / n, (i + 1) / 2 / n, j / n, (j + 1) / n, 0.05, RED);
  for (const k of [0.04, 0.5, 0.96]) for (let j = 0; j < n; j++) patch(k - 0.001, k + 0.001, 0.05 + j / n * 0.9, 0.05 + (j + 1) / n * 0.9, 0.09, LINE);
  for (const k of [0.05, 0.95]) for (let j = 0; j < 2 * n; j++) patch(0.04 + j / 2 / n * 0.92, 0.04 + (j + 1) / 2 / n * 0.92, k - 0.0015, k + 0.0015, 0.09, LINE);
  const walls = main.build(), small = fine.build(), mesh = (g: THREE.BufferGeometry, shadow: boolean) => { g.deleteAttribute('cell'); const m = new THREE.Mesh(g, solidMaterial()); m.castShadow = shadow; m.receiveShadow = true; return m; };
  walls.computeBoundingSphere();
  const { center, radius } = walls.boundingSphere!, close = mesh(small, false), lod = new THREE.LOD(), glass = new THREE.Mesh(panes.build(), glassMaterial());
  close.position.copy(center).negate(); lod.position.copy(center); lod.addLevel(close, 0); lod.addLevel(new THREE.Object3D(), NEAR + radius); glass.receiveShadow = true;
  group.name = 'kantonsschule'; group.add(mesh(walls, true), glass, lod);
  return group;
}
