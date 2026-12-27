/**
 * The left bank below the old town, between the mouth of the Dünnern and the Alte Brücke: quay wall with railing and stairs, rubble at the
 * water, shrubs, birches, the weeping beech at the bridge head, the poplar beside the bathing house; boulders on the right bank.
 * Places and sizes are measured in one photo from the right bank against the surveyed ground (about 1 m); kinds of plants are read by eye.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { device } from './device';
import { Strips, random } from './kit';
import type { World } from './world';

type V = [x: number, y: number, z: number];
/** The shore from south to north, at the water. */
const SHORE: [number, number][] = [[-32.8, 144], [-24.9, 141.9], [-18.4, 140], [-14.3, 137.8], [-11.2, 135.5], [-9.4, 132.9], [-7.1, 130.4], [-5.1, 127.9], [-3.1, 125.5], [-1.5, 122.9], [-0.2, 120.2], [0.8, 117.2], [1.8, 114.3], [3.9, 111.9], [4.7, 108.8], [5.7, 105.6], [6.8, 102.5], [8, 99.4]];
/** Metres along the shore where the wall begins, where the stairs leave its top and where they reach the water. */
const WALL = 0, HEAD = 25.5, FOOT = 38.5;
const WATER = 388.65, TOP = 391.6;
const color = (hex: number) => new THREE.Color(hex);

export class Riverside {
  readonly group = new THREE.Group();
  private readonly rnd = random(41);
  private readonly pos: number[] = []; private readonly nor: number[] = []; private readonly col: number[] = [];

  constructor(private world: World) {
    const s = new Strips();
    this.quay(s); this.plants(s); this.tower(s);
    const solid = new THREE.Mesh(s.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const leaves = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
    solid.castShadow = solid.receiveShadow = leaves.castShadow = leaves.receiveShadow = true;
    this.group.add(solid, leaves, this.stones());
  }

  /**
   * Windows of the round tower at the corner of the old town: its wall is made of pieces too narrow for a window of src/facade.ts. The one to the north-east and the
   * upper one to the south-east are read in a photo from the air; the two below that are a guess.
   */
  private tower(s: Strips) {
    const stone = color(0xd8c8ae), white = color(0xe6e3da), glass = color(0x1d2226), wood = color(0x8d5a4c);
    for (const [x, z, y, nx, nz, half, tall, leaf] of [[23.42, 15.2, 401.6, 0.55, -0.835, 0.45, 0.68, 0.42], [24.72, 20.8, 404, 0.86, 0.51, 0.36, 0.68, 0], [24.72, 20.8, 401, 0.86, 0.51, 0.36, 0.68, 0], [24.72, 20.8, 398, 0.86, 0.51, 0.36, 0.6, 0]]) {
      const box = (c: number, low: number, high: number, wide: number, deep: number, paint: THREE.Color) => s.box(x - nz * c, y + low, y + high, z + nx * c, nx, nz, deep, wide, paint);
      box(0, -tall - 0.12, tall + 0.12, half + 0.12, 0.1, stone); box(0, -tall, tall, half, 0.12, white); box(0, -tall - 0.2, -tall - 0.1, half + 0.18, 0.18, stone);
      for (const c of [-1, 1]) { box(c * half * 0.5, -tall + 0.06, tall * 0.28, half * 0.5 - 0.05, 0.13, glass); box(c * half * 0.5, tall * 0.28 + 0.06, tall - 0.06, half * 0.5 - 0.05, 0.13, glass); if (leaf) box(c * (half + 0.12 + leaf / 2), -tall, tall, leaf / 2, 0.16, wood); }
    }
  }

  /** Point `t` metres along the shore, moved `inland` metres away from the water. */
  private at(t: number, inland = 0): [x: number, z: number] {
    for (let i = 1; ; i++) {
      const [ax, az] = SHORE[i - 1], [bx, bz] = SHORE[i], l = Math.hypot(bx - ax, bz - az);
      if (t > l && i < SHORE.length - 1) { t -= l; continue; }
      const dx = (bx - ax) / l, dz = (bz - az) / l;
      return [ax + dx * t + dz * inland, az + dz * t - dx * inland];
    }
  }

  private quay(s: Strips) {
    const stone = [0xa59b88, 0x8f8674, 0xb3a994, 0x7e7768].map(color), cap = color(0xbdb5a4), iron = color(0x8d9294), path = color(0xa8a294), top = (t: number) => t < HEAD ? TOP : Math.max(WATER + 0.25, TOP - (t - HEAD) / (FOOT - HEAD) * (TOP - WATER - 0.25));
    const p = (t: number, d: number, y: number): V => { const [x, z] = this.at(t, d); return [x, y, z]; };
    // Courses of ashlar with uneven joints, leaning a little against the bank.
    for (let y = WATER - 1.2, row = 0; y < TOP; y += 0.42, row++) for (let t = WALL - (row % 2) * 0.4; t < FOOT; ) {
      const e = Math.min(FOOT, t + 0.7 + this.rnd() * 0.7), a = Math.max(WALL, t), lean = (v: number) => -1 + (v - WATER) * 0.1, u0 = Math.min(y + 0.4, top(a)), u1 = Math.min(y + 0.4, top(e));
      if (e > a && (u0 > y || u1 > y)) s.quad(p(a, lean(y), y), p(e, lean(y), y), p(e, lean(u1), Math.max(y, u1)), p(a, lean(u0), Math.max(y, u0)), stone[Math.floor(this.rnd() * 4)].clone().multiplyScalar(0.85 + this.rnd() * 0.25));
      t = e + 0.02;
    }
    for (let t = WALL; t < FOOT; t += 1) {
      const e = Math.min(FOOT, t + 1), a = top(t), b = top(e);
      s.quad(p(t, -0.8, a), p(e, -0.8, b), p(e, 1.25, b), p(t, 1.25, a), cap); s.quad(p(t, -0.8, a - 0.18), p(e, -0.8, b - 0.18), p(e, -0.8, b), p(t, -0.8, a), cap);
      // Behind the wall the ground of the survey still climbs: a strip of path closes the gap.
      if (e <= HEAD) s.quad(p(t, 1.25, a), p(e, 1.25, b), p(e, 3.6, this.ground(e, 3.6) + 0.03), p(t, 3.6, this.ground(t, 3.6) + 0.03), path);
    }
    // Steps on the falling part, on the side of the bank.
    const n = 17, long = (FOOT - HEAD) / n;
    for (let i = 0; i < n; i++) {
      const a = HEAD + i * long, e = a + long, y = top(a) - 0.05, low = top(e) - 0.05;
      s.quad(p(a, 1.2, y), p(e, 1.2, y), p(e, 2.7, y), p(a, 2.7, y), cap); s.quad(p(e, 1.2, low), p(e, 2.7, low), p(e, 2.7, y), p(e, 1.2, y), stone[1]); s.quad(p(a, 2.7, y - 2), p(e, 2.7, y - 2), p(e, 2.7, y), p(a, 2.7, y), stone[1]);
    }
    const rail = (from: number, to: number, d: number) => {
      const bar = (t: number, e: number, y0: number, y1: number, h: number) => { s.quad(p(t, d, y0), p(e, d, y1), p(e, d, y1 + h), p(t, d, y0 + h), iron); s.quad(p(t, d - 0.02, y0 + h), p(e, d - 0.02, y1 + h), p(e, d + 0.03, y1 + h), p(t, d + 0.03, y0 + h), iron); };
      for (let t = from; t < to; t += 0.2) { const wide = Math.round((t - from) / 0.2) % 10 ? 0.014 : 0.05; bar(t, t + wide, top(t), top(t), 1); }
      for (let t = from; t < to; t += 1) { const e = Math.min(to, t + 1); bar(t, e, top(t) + 1, top(e) + 1, 0.05); bar(t, e, top(t) + 0.12, top(e) + 0.12, 0.03); }
    };
    rail(WALL, FOOT - 0.3, -0.5); rail(HEAD, FOOT - 0.3, 2.75);
  }
  private ground(t: number, inland: number) { const [x, z] = this.at(t, inland); return this.world.terrain(x, z); }

  /** One leaf cluster: a small square, lit as if it lay on the outside of the crown. */
  private leaf(x: number, y: number, z: number, n: THREE.Vector3, size: number, c: THREE.Color, hang = 1) {
    const a = this.rnd() * Math.PI, u = [Math.cos(a) * size, (this.rnd() - 0.5) * size, Math.sin(a) * size], v = [-u[2] * 0.4, size * hang, u[0] * 0.4], k = 0.75 + this.rnd() * 0.45;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { this.pos.push(x + (u[0] * i + v[0] * j) / 2, y + (u[1] * i + v[1] * j) / 2, z + (u[2] * i + v[2] * j) / 2); this.nor.push(n.x, n.y, n.z); this.col.push(c.r * k, c.g * k, c.b * k); }
  }
  /** Leaves in an ellipsoid, denser at its outside. */
  private crown(x: number, y: number, z: number, r: number, high: number, count: number, size: number, hex: number, second = hex) {
    const n = new THREE.Vector3(), a = color(hex), b = color(second);
    for (let i = 0; i < count * (device.paint < 1 ? 0.5 : 1); i++) {
      n.set(this.rnd() * 2 - 1, this.rnd() * 2 - 1, this.rnd() * 2 - 1).normalize(); const k = 0.55 + 0.45 * Math.sqrt(this.rnd()), bump = 0.85 + 0.2 * Math.sin(n.x * 5 + n.y * 7) * Math.cos(n.z * 6);
      this.leaf(x + n.x * r * k * bump, y + n.y * high * k * bump, z + n.z * r * k * bump, n.clone().setY(n.y + 0.35).normalize(), size, a.clone().lerp(b, this.rnd()));
    }
  }
  private trunk(s: Strips, x: number, z: number, y: number, h: number, r: number, hex: number) {
    const c = color(hex); for (let i = 0; i < 6; i++) { const [a, b] = [i, i + 1].map(k => k / 6 * 2 * Math.PI); s.quad([x + Math.cos(b) * r, y - 0.3, z + Math.sin(b) * r], [x + Math.cos(a) * r, y - 0.3, z + Math.sin(a) * r], [x + Math.cos(a) * r * 0.4, y + h, z + Math.sin(a) * r * 0.4], [x + Math.cos(b) * r * 0.4, y + h, z + Math.sin(b) * r * 0.4], c); }
  }

  private plants(s: Strips) {
    const { world, rnd } = this, free = (x: number, z: number) => !world.inWater(x, z) && !world.blocked(x, z);
    const birch = (x: number, z: number, h: number, r: number) => {
      if (!free(x, z)) return; const y = world.terrain(x, z);
      this.trunk(s, x, z, y, h * 0.93, 0.17, 0xd9d6cd); for (const [k, w, f] of [[0.4, 1, 0.16], [0.58, 0.9, 0.17], [0.76, 0.6, 0.17]]) this.crown(x + (rnd() - 0.5) * 0.5, y + h * k, z + (rnd() - 0.5) * 0.5, r * w, h * f, 650, 0.32, 0x8a9a48, 0xb39a45);
    };
    birch(-14.9, 128.8, 13, 2.6); birch(-6.2, 116.6, 9, 2); birch(-3.2, 112.4, 10, 2.2);
    // Poplar and the broad tree beside the bathing house.
    for (const [x, z, h, r, a, b] of [[-39.5, 158.5, 26, 2.7, 0x5f7a3a, 0x7d8c45], [-41, 152.5, 17, 5.5, 0x8b8a3c, 0xb0843c]] as const) if (free(x, z)) {
      const y = world.terrain(x, z); this.trunk(s, x, z, y, h * 0.75, 0.42, 0x5d5347); this.crown(x, y + h * 0.56, z, r, h * 0.44, 3400, 0.5, a, b);
    }
    // Weeping beech at the bridge head: curtains of twigs over a dome.
    { const [x, z] = this.at(61, 4.5), y = world.terrain(x, z), dark = color(0x5f3b30), light = color(0x86543a), n = new THREE.Vector3();
      this.trunk(s, x, z, y, 5.2, 0.3, 0x5d5347);
      for (let i = 0; i < (device.paint < 1 ? 300 : 560); i++) {
        const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * 4.1, up = 5.9 - d * d * 0.16 + Math.sin(a * 5) * 0.3, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, end = Math.max(world.terrain(px, pz) - y + 0.3 + rnd() * 0.8, up - 4.8);
        n.set(Math.cos(a), 0.45, Math.sin(a)).normalize(); for (let v = up; v > end; v -= 0.55) this.leaf(px, y + v, pz, n, 0.3, dark.clone().lerp(light, rnd()), 2);
      } }
    // Shrubs on the slope between the stairs and the bridge.
    for (let t = HEAD + 3; t < 58; t += 1.1) for (const d of [3.4, 5.6, 7.6]) {
      if (rnd() < 0.3) continue; const [x, z] = this.at(t + rnd(), d + rnd()), r = 0.6 + rnd() * 0.7; if (!free(x, z)) continue;
      const kind = [[0x5c7038, 0x7b8545], [0x8c5a32, 0xa9713c], [0x6b6a3a, 0x8f7a42], [0x9a4630, 0xb05c38]][Math.floor(rnd() ** 1.4 * 4)]; this.crown(x, world.terrain(x, z) + r * 0.6, z, r, r * 0.75, 110, 0.28, kind[0], kind[1]);
    }
  }

  /** Rubble along the water and the boulders where the photographer stood. */
  private stones(): THREE.Object3D {
    const { rnd } = this, list: [number, number, number, number][] = [[77.7, 388.6, 156.4, 0.42], [77, 388.55, 155.3, 0.38], [78.2, 388.65, 155.6, 0.45], [78.9, 388.75, 155.9, 0.4], [76.4, 388.5, 156.9, 0.25], [78.8, 388.7, 154.4, 0.5], [80, 388.9, 154.2, 0.45]];
    for (let t = FOOT - 3; t < 64; t += 0.45) { const [x, z] = this.at(t, 0.1 + rnd() * 1.5); list.push([x, Math.max(WATER, this.world.terrain(x, z)) - 0.02, z, 0.16 + rnd() ** 2 * 0.42]); }
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('uv').deleteAttribute('normal')), a = g.getAttribute('position'), v = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); v.multiplyScalar(0.86 + 0.13 * Math.sin(v.x * 3.1 + 1) * Math.cos(v.y * 3.7) + 0.09 * Math.sin(v.z * 5.3 + v.x * 2)); a.setXYZ(i, v.x, v.y * 0.72, v.z); }
    g.computeVertexNormals();
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xb4ac9b, roughness: 0.95 }), list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    list.forEach(([x, y, z, r], i) => { m.compose(v.set(x, y, z), q.setFromEuler(e.set(rnd() * 0.5, rnd() * 6, rnd() * 0.5)), new THREE.Vector3(r * (1 + rnd() * 0.5), r, r)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, color(0xffffff).multiplyScalar(0.7 + rnd() * 0.35)); });
    mesh.castShadow = mesh.receiveShadow = true; return mesh;
  }
}
