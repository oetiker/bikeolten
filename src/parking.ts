/** Parked cars and the lines of their bays; places from tools/parking.py, shapes and pictures from src/cars.ts. They come and go with the tiles. */
import * as THREE from 'three';
import { HALF, bays, type Bay } from './bays';
import { PAINTS, models, shade } from './cars';
import { device } from './device';
import { Pace } from './kit';
import { less } from './snow';
import type { Layer, Tile } from './tile';
import { show } from './tiles';
import type { World } from './world';

/** Metres up to which the three forms of a car are drawn: with everything (3 MB of memory for all types, so not on phones), plainer, coarse. Beyond THIN only every other one: a car that is not drawn still stands in the way, so never near. */
const [NEAR, MIDDLE, FAR, THIN] = { full: [9, 42, 420, 230], phone: [0, 26, 240, 130], safe: [0, 16, 130, 60] }[device.kind];
const ROOM = device.kind === 'full' ? [24, 120, 500] : [12, 60, 260], SHADED = device.kind === 'full' ? 90 : 55;
const STEP = 0.7, TURN = 0.05; // the choice is made anew when the camera has moved so many metres or turned so far

/** The cars of a tile: 16 numbers of the matrix for each, and what else is needed to draw it. */
interface Lot { at: Float32Array; cars: Bay[]; seed: Uint16Array; steer: Float32Array }
const COLORS = PAINTS.map(p => new THREE.Color(p[0]));
interface Kind { meshes: THREE.InstancedMesh[]; paint: THREE.InstancedBufferAttribute[]; state: THREE.InstancedBufferAttribute[] }

/** The same number between 0 and 1 for the same place, always. */
const chance = (b: Bay, what: number) => { const v = Math.sin(b.x * 12.9898 + b.z * 78.233 + what * 37.719) * 43758.5453; return v - Math.floor(v); };

export class Parking implements Layer {
  readonly group = new THREE.Group();
  private lots = new Map<Tile, Lot>(); private lines = new Map<Tile, THREE.Mesh[]>(); private kinds: Kind[]; private below: THREE.InstancedMesh; private size: THREE.InstancedBufferAttribute;
  private eye = new THREE.Vector3(1e9, 0, 0); private look = new THREE.Vector3(); private stale = true; private view = new THREE.Frustum(); private m = new THREE.Matrix4(); private ball = new THREE.Sphere(); private to = new THREE.Vector3();
  /** White, and blue for a blue zone. Without normals: `flatShading` finds them. */
  private paint = [0xdcdcd6, 0x2c62ae].map(color => less(new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide })));

  constructor(private world: World) {
    this.kinds = models().slice(0, HALF.length).map(model => {
      const look = model.look(true), k: Kind = { meshes: [], paint: [], state: [] };
      ROOM.forEach((room, d) => {
        const g = model.geometry(d), mesh = new THREE.InstancedMesh(g, look, room), own = (name: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
        k.paint.push(own('paint')); k.state.push(own('state')); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; k.meshes.push(mesh); this.group.add(mesh);
      });
      return k;
    });
    const room = ROOM[1] * 2; this.size = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2); this.size.setUsage(THREE.DynamicDrawUsage);
    this.below = shade(room, this.size); this.below.count = 0; this.group.add(this.below);
  }

  *attach(tile: Tile): Generator<void> {
    const pace = new Pace(), all = bays(tile); if (!all.length) return;
    // Heights only from this tile and its rim: the neighbour may not be there yet.
    const inside = (v: number, from: number) => Math.min(from + 258.8, Math.max(from - 0.9, v)), { world } = this;
    const height = (x: number, z: number) => { const u = inside(x, tile.x0), v = inside(z, tile.z0); return world.surface(u, v, world.terrain(u, v) + 0.5); };
    const cars = all.filter(b => b.taken), lot: Lot = { at: new Float32Array(cars.length * 16), cars, seed: Uint16Array.from(cars, b => Math.floor(chance(b, 1) * 900) + 1), steer: Float32Array.from(cars, b => chance(b, 2) < 0.3 ? (chance(b, 3) - 0.5) * 0.7 : 0) };
    for (let i = 0; i < cars.length; i++) { this.stand(cars[i], height).toArray(lot.at, i * 16); yield* pace.rest(); }
    this.lots.set(tile, lot); this.stale = true; yield* pace.rest();
    const made: THREE.Mesh[] = []; this.lines.set(tile, made);
    for (const blue of [false, true]) {
      const pos: number[] = []; yield* this.markings(all.filter(b => b.blue === blue), tile, pos, height, pace); if (!pos.length) continue;
      const index: number[] = []; for (let i = 0; i < pos.length / 3; i += 4) index.push(i, i + 1, i + 2, i, i + 2, i + 3);
      const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(index), this.paint[+blue]);
      mesh.receiveShadow = true; mesh.position.set(tile.cx, 0, tile.cz); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; made.push(mesh); this.group.add(mesh); show(mesh);
    }
  }

  detach(tile: Tile) {
    for (const mesh of this.lines.get(tile) ?? []) { this.group.remove(mesh); mesh.geometry.dispose(); }
    this.lines.delete(tile); this.lots.delete(tile); this.stale = true;
  }

  /** Where a car stands, on its four wheels. */
  private stand(b: Bay, height: (x: number, z: number) => number): THREE.Matrix4 {
    const s = Math.sin(b.heading), c = Math.cos(b.heading), at = (a: number, l: number) => height(b.x + s * a + c * l, b.z + c * a - s * l);
    const [ff, fr, bf, br] = [at(1.3, 0.7), at(1.3, -0.7), at(-1.3, 0.7), at(-1.3, -0.7)];
    const front = new THREE.Vector3(s * 2.6, (ff + fr - bf - br) / 2, c * 2.6).normalize(), left = new THREE.Vector3(c * 1.4, (ff + bf - fr - br) / 2, -s * 1.4), up = front.clone().cross(left).normalize(); left.crossVectors(up, front);
    return new THREE.Matrix4().makeBasis(left, up, front).setPosition(b.x, (ff + fr + bf + br) / 4, b.z);
  }

  /** Lines between the bays, four corners each, measured from the middle of the tile. Neighbours share theirs. */
  private *markings(all: Bay[], tile: Tile, pos: number[], height: (x: number, z: number) => number, pace: Pace): Generator<void> {
    const done = new Set<string>();
    for (const b of all) {
      const sin = Math.sin(b.heading), cos = Math.cos(b.heading), long = b.along ? 2.9 : 2.5, wide = b.along ? 1.05 : 1.25, at = (a: number, l: number) => [b.x + sin * a + cos * l, b.z + cos * a - sin * l];
      const line = (a: number, l: number, a2: number, l2: number) => {
        const [x, z] = at((a + a2) / 2, (l + l2) / 2), keys = [0, 0.5].flatMap(u => [0, 0.5].map(v => `${u}${v} ${Math.floor(x + u)} ${Math.floor(z + v)} ${Math.abs(a - a2) > 1}`)); if (keys.some(k => done.has(k)) || !this.world.asphalt(x, z)) return; for (const k of keys) done.add(k);
        const n = Math.ceil(Math.hypot(a2 - a, l2 - l) / 2.6), p = (k: number, side: number) => { const lengthwise = a !== a2, [u, v] = at(a + (a2 - a) * k / n + (lengthwise ? 0 : side), l + (l2 - l) * k / n + (lengthwise ? side : 0)); pos.push(u - tile.cx, height(u, v) + 0.03, v - tile.cz); };
        for (let k = 0; k < n; k++) { p(k, 0.05); p(k + 1, 0.05); p(k + 1, -0.05); p(k, -0.05); }
      };
      line(-long, wide, long, wide); line(-long, -wide, long, -wide); if (b.along) { line(long, -wide, long, wide); line(-long, -wide, -long, wide); }
      yield* pace.rest();
    }
  }

  update(camera: THREE.Camera) {
    camera.updateMatrixWorld(); const { eye, look } = this, e = camera.matrixWorld.elements;
    if (!this.stale && Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z) < STEP && look.distanceTo(this.to.set(-e[8], -e[9], -e[10])) < TURN) return;
    this.stale = false; eye.set(e[12], e[13], e[14]); look.set(-e[8], -e[9], -e[10]);
    this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let shaded = 0; for (const k of this.kinds) for (const mesh of k.meshes) mesh.count = 0;
    for (const { at, cars, seed, steer } of this.lots.values()) for (let i = 0; i < cars.length; i++) {
      const c = cars[i], o = i * 16, y = at[o + 13], d = Math.hypot(c.x - eye.x, y - eye.y, c.z - eye.z); if (d > FAR || (d > THIN && seed[i] & 1)) continue;
      this.ball.center.set(c.x, y, c.z); this.ball.radius = 4 + d * 0.06; if (d > 40 && !this.view.intersectsSphere(this.ball)) continue; // nearer ones may still cast a shadow into the picture
      const k = this.kinds[c.shape]; let l = d < NEAR ? 0 : d < MIDDLE ? 1 : 2; while (l < 3 && k.meshes[l].count >= ROOM[l]) l++; if (l > 2) continue;
      const n = k.meshes[l].count++, matrix = at.subarray(o, o + 16), { r, g, b } = COLORS[c.paint]; (k.meshes[l].instanceMatrix.array as Float32Array).set(matrix, n * 16); k.paint[l].setXYZW(n, r, g, b, PAINTS[c.paint][1]); k.state[l].setXYZW(n, steer[i], seed[i] % 6, 0, seed[i]);
      if (d < SHADED && shaded < this.size.count) { (this.below.instanceMatrix.array as Float32Array).set(matrix, shaded * 16); this.size.setXY(shaded++, HALF[c.shape][1], HALF[c.shape][0]); }
    }
    for (const k of this.kinds) k.meshes.forEach((mesh, l) => { mesh.visible = mesh.count > 0; if (mesh.count) for (const a of [mesh.instanceMatrix, k.paint[l], k.state[l]]) { a.clearUpdateRanges(); a.addUpdateRange(0, mesh.count * a.itemSize); a.needsUpdate = true; } });
    this.below.count = shaded; this.below.visible = shaded > 0; this.below.instanceMatrix.needsUpdate = this.size.needsUpdate = true;
  }
}
