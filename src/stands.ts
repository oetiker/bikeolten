/**
 * The bicycles in the stands of the town. Where a stand is comes with the tiles (`rack`, from OpenStreetMap); which places are taken, by bikes of which colour, is drawn by lot, the
 * same every time. Every bike is one of its own, so that somebody on foot can take one: its place stays empty. All bikes of the surroundings are two calls, near ones with more detail.
 */
import * as THREE from 'three';
import { device } from './device';
import { box, model, piece, tube } from './kit';
import type { World } from './world';

/** Colours of the frames; the player's bike gets the one of the bike that was taken. */
const COLORS = [0xb0382e, 0x2f5f8a, 0x3e7a4d, 0xd9d4c8, 0x3a3d42, 0xc98a1f, 0x5d8f95, 0x7a4a6b];
/** Bikes to a stand, metres between them; metres up to which stands are drawn, and bikes in detail. */
const ROW = 5, GAP = 0.62, SEEN = 260, CLOSE = device.kind === 'phone' ? 16 : 28;
/** Metres from the frame of a bike within which it can be taken. */
const GRASP = 1.6;

export interface Spot { x: number; y: number; z: number; turn: number; color: number; take: () => void }
interface Bicycle { x: number; y: number; z: number; turn: number; lean: number; color: number; key: string }

/** Always the same number, 0 to 1, for a place. */
const lot = (x: number, z: number, k: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

/** Stands that are not in the tiles. */
const own: number[][] = [];
/**
 * A stand built by hand in the code gets bikes that can be taken: the middle of a row of five (3.1 m) on the ground, and the direction the bikes point to, 0 along x, PI / 2 along z.
 * A longer stand is several rows, 3.1 m apart. With `rails` false only the bikes are drawn, where the stand has holders of its own. May be called at any time, once for each row.
 */
export function addStand(x: number, y: number, z: number, angle: number, rails = true) { own.push([x, y, z, angle, rails ? 1 : 0]); }

export class Stands {
  readonly group = new THREE.Group();
  private near: THREE.InstancedMesh; private far: THREE.InstancedMesh; private rails: THREE.InstancedMesh;
  private all: Bicycle[] = []; private racks: number[][] = []; private taken = new Set<string>(); private at = { x: 1e9, z: 1e9, tiles: -1, own: 0 }; private wait = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); private c = new THREE.Color();

  constructor(private world: World) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), make = (g: THREE.BufferGeometry, room: number, tint: boolean) => {
      const o = new THREE.InstancedMesh(g, material, room); o.count = 0; o.visible = false; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (tint) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3).fill(1), 3); this.group.add(o); return o;
    };
    this.near = make(detailed(), 90, true); this.far = make(simple(), 260, true); this.rails = make(holder(), 60, true);
  }

  /** `x`, `z`: where the player is. */
  update(dt: number, x: number, z: number) {
    const { at, world } = this; if ((this.wait -= dt) > 0 && at.x < 1e8) return; this.wait = 0.3;
    if (Math.hypot(x - at.x, z - at.z) < 5 && at.tiles === world.loaded.size && at.own === own.length) return;
    at.x = x; at.z = z; at.tiles = world.loaded.size; at.own = own.length; this.all = []; this.racks = []; let n = 0;
    const racks = [...own]; for (const t of world.loaded) racks.push(...t.objects.rack ?? []);
    for (const [rx, ry, rz, a, rails = 1] of racks) {
      if (Math.hypot(rx - x, rz - z) > SEEN || !world.ready(rx, rz)) continue; if (Math.hypot(rx - x, rz - z) < 16) this.racks.push([rx, rz]); const c = Math.cos(a), s = Math.sin(a), turn = Math.atan2(c, s), full = 0.55 + 0.4 * lot(rx, rz, 0), sure = Math.floor(lot(rx, rz, 1) * ROW);
      if (rails && n < this.rails.instanceMatrix.count) this.rails.setMatrixAt(n++, this.m.compose(this.p.set(rx, ry, rz), this.q.setFromEuler(this.e.set(0, turn, 0)), this.one));
      for (let i = 0; i < ROW; i++) {
        const key = `${rx} ${rz} ${i}`, d = (i - (ROW - 1) / 2) * GAP, along = (lot(rx, rz, 20 + i) - 0.5) * 0.1; if (this.taken.has(key) || i !== sure && lot(rx, rz, 2 + i) > full) continue;
        const bx = rx - s * d + c * along, bz = rz + c * d + s * along, round = lot(rx, rz, 30 + i) < 0.14 ? Math.PI : 0, h = world.surface(bx, bz, ry + 0.3);
        this.all.push({ x: bx, y: Math.abs(h - ry) < 0.6 ? h : ry, z: bz, turn: turn + round + (lot(rx, rz, 40 + i) - 0.5) * 0.12, lean: (lot(rx, rz, 50 + i) - 0.5) * 0.1, color: COLORS[Math.floor(lot(rx, rz, 60 + i) * COLORS.length)], key });
      }
    }
    this.rails.count = n; this.rails.visible = n > 0; this.rails.instanceMatrix.needsUpdate = true; this.fill(x, z);
  }

  /** Whether a point is in a stand: low enough for the camera to look over it. */
  over(x: number, z: number) { return this.racks.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 3.8); }

  private fill(x: number, z: number) {
    const { near, far } = this; near.count = far.count = 0;
    for (const b of this.all) {
      const o = Math.hypot(b.x - x, b.z - z) < CLOSE && near.count < near.instanceMatrix.count ? near : far; if (o.count >= o.instanceMatrix.count) continue;
      o.setMatrixAt(o.count, this.m.compose(this.p.set(b.x, b.y, b.z), this.q.setFromEuler(this.e.set(0, b.turn, b.lean)), this.one)); o.setColorAt(o.count++, this.c.setHex(b.color));
    }
    for (const o of [near, far]) { o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true; }
  }

  /** The bike in a stand that somebody at a place can take hold of. */
  nearest(p: { x: number; y: number; z: number }): Spot | null {
    let best = GRASP, hit: Bicycle | null = null;
    for (const b of this.all) {
      if (Math.abs(b.x - p.x) > 3 || Math.abs(b.z - p.z) > 3 || Math.abs(b.y - p.y) > 1.2) continue; const s = Math.sin(b.turn), c = Math.cos(b.turn), l = Math.max(-0.65, Math.min(0.65, (p.x - b.x) * s + (p.z - b.z) * c)), d = Math.hypot(p.x - b.x - s * l, p.z - b.z - c * l);
      if (d < best) { best = d; hit = b; }
    }
    if (!hit) return null; const b = hit; return { x: b.x, y: b.y, z: b.z, turn: b.turn, color: b.color, take: () => { this.taken.add(b.key); this.all = this.all.filter(o => o !== b); this.fill(this.at.x, this.at.z); } };
  }
}

const DARK = 0x1b1c1e, GREY = 0x9a9fa3, WHITE = 0xffffff;
type P = [number, number, number];
/** A tube from one point to another, with the frame's paint in white: the colour comes from the instance. */
function bar(a: P, b: P, r: number, color: number, sides = 6) {
  const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), l = way.length(), g = new THREE.CylinderGeometry(r, r, l, sides, 1, r < 0.008).translate(0, l / 2, 0);
  return piece(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())), color, ...a);
}
const both = (f: (s: number) => THREE.BufferGeometry[]) => [...f(1), ...f(-1)];

/** A town bike as from close by; wheels, frame and handlebar have the measures of the player's (src/velo.ts), z ahead. */
function detailed(): THREE.BufferGeometry {
  const wheel = (z: number) => [piece(new THREE.TorusGeometry(0.323, 0.017, 5, 20).rotateY(Math.PI / 2), DARK, 0, 0.34, z), piece(new THREE.TorusGeometry(0.3, 0.009, 4, 20).rotateY(Math.PI / 2), GREY, 0, 0.34, z), bar([-0.05, 0.34, z], [0.05, 0.34, z], 0.017, GREY),
    ...Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return bar([(i % 2 ? 1 : -1) * 0.025, 0.34, z], [0, 0.34 + Math.cos(a) * 0.3, z + Math.sin(a) * 0.3], 0.0016, GREY, 3); }),
    piece(new THREE.CylinderGeometry(0.352, 0.352, 0.045, 12, 1, true, z > 0 ? -1.9 : -2.4, 2.3).rotateZ(Math.PI / 2).rotateY(0), DARK, 0, 0.34, z)];
  const foot: P = [0, 0.295, -0.045], seat: P = [0, 0.8, -0.222], top: P = [0, 0.83, 0.363], low: P = [0, 0.72, 0.397];
  return model(...wheel(-0.52), ...wheel(0.54), bar(foot, seat, 0.015, WHITE), bar(foot, low, 0.018, WHITE), bar(seat, top, 0.0145, WHITE), bar([0, 0.69, 0.406], [0, 0.88, 0.348], 0.02, WHITE, 8),
    ...both(s => [bar([s * 0.018, 0.295, -0.06], [s * 0.058, 0.34, -0.52], 0.009, WHITE, 5), bar([s * 0.014, 0.785, -0.222], [s * 0.058, 0.34, -0.52], 0.008, WHITE, 5), bar([s * 0.045, 0.68, 0.42], [s * 0.054, 0.34, 0.54], 0.011, WHITE, 5),
      bar([s * 0.02, 1.05, 0.4], [s * 0.2, 1.07, 0.375], 0.011, GREY, 5), bar([s * 0.2, 1.07, 0.375], [s * 0.33, 1.07, 0.338], 0.017, DARK, 6), bar([s * 0.055, 0.7, -0.3], [s * 0.055, 0.7, -0.76], 0.006, DARK, 4), bar([s * 0.057, 0.7, -0.62], [s * 0.062, 0.36, -0.52], 0.005, DARK, 4),
      bar([s * 0.065, 0.295, -0.045], [s * 0.07, 0.295 - s * 0.05, -0.045 + s * 0.162], 0.011, GREY, 5), piece(box(0.09, 0.022, 0.08), DARK, s * 0.125, 0.295 - s * 0.05, -0.045 + s * 0.162)]),
    bar([0, 0.88, 0.348], [0, 1.05, 0.4], 0.013, GREY), bar(seat, [0, 0.94, -0.262], 0.013, GREY), piece(new THREE.SphereGeometry(0.5, 9, 6).scale(0.19, 0.075, 0.27), 0x2a1c14, 0, 0.965, -0.29), piece(tube(0.088, 0.088, 0.006, 16), GREY, -0.046, 0.295, -0.045, 0, 0, Math.PI / 2),
    piece(box(0.012, 0.035, 0.5), DARK, -0.055, 0.36, -0.28), piece(box(0.1, 0.014, 0.44), DARK, 0, 0.702, -0.54), piece(box(0.085, 0.03, 0.016), 0x9c1812, 0, 0.68, -0.775), piece(tube(0.03, 0.022, 0.05, 8), GREY, 0, 0.99, 0.45, Math.PI / 2));
}

/** From further away: outlines only. */
function simple(): THREE.BufferGeometry {
  const wheel = (z: number) => piece(new THREE.TorusGeometry(0.325, 0.02, 3, 12).rotateY(Math.PI / 2), DARK, 0, 0.34, z), flat = (a: P, b: P, r: number, c: number) => bar(a, b, r, c, 3);
  return model(wheel(-0.52), wheel(0.54), flat([0, 0.295, -0.045], [0, 0.8, -0.222], 0.02, WHITE), flat([0, 0.295, -0.045], [0, 0.74, 0.39], 0.022, WHITE), flat([0, 0.8, -0.222], [0, 0.83, 0.363], 0.02, WHITE), flat([0, 0.8, -0.222], [0, 0.34, -0.52], 0.016, WHITE), flat([0, 1.05, 0.38], [0, 0.34, 0.54], 0.018, WHITE),
    piece(box(0.6, 0.035, 0.035), DARK, 0, 1.06, 0.37), piece(box(0.16, 0.06, 0.25), DARK, 0, 0.965, -0.29), piece(box(0.1, 0.03, 0.44), DARK, 0, 0.7, -0.54));
}

/** The stand itself, for the front wheels: two rails on the ground and a hoop beside every wheel. */
function holder(): THREE.BufferGeometry {
  const half = ROW * GAP / 2, parts = [bar([-half, 0.03, 0.36], [half, 0.03, 0.36], 0.02, 0x7e8587, 5), bar([-half, 0.03, 0.72], [half, 0.03, 0.72], 0.02, 0x7e8587, 5)];
  for (let i = 0; i < ROW; i++) for (const s of [-0.045, 0.045]) { const x = (i - (ROW - 1) / 2) * GAP + s; parts.push(bar([x, 0.03, 0.36], [x, 0.4, 0.46], 0.009, 0x7e8587, 4), bar([x, 0.4, 0.46], [x, 0.4, 0.62], 0.009, 0x7e8587, 4), bar([x, 0.4, 0.62], [x, 0.03, 0.72], 0.009, 0x7e8587, 4)); }
  return model(...parts);
}
