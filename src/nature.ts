import * as THREE from 'three';
import { model, piece } from './kit';
import { CONIFER, LIME_TREE, PLANE_TREE, SHRUB, STREET_TREE, plantDepth, plantMaterial, plants, shapes } from './plants';
import type { World } from './world';

const CELL = 260;
/** Up to DETAIL metres trees come from a small set that follows the rider, up to CLOSE metres with all branches and leaves. */
const DETAIL = 90, CLOSE = 28, FAR = 220, STEP = 3;
const hash = (x: number, z: number, k: number) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };

/** Every tree has its own green; now and then a copper beech stands in a garden. */
function tint(c: THREE.Color, kind: number, a: number, b: number, rare: number) {
  if (kind === LIME_TREE && rare < 0.025) return c.setRGB(1.05, 0.42, 0.5);
  const l = 0.86 + a * 0.32, warm = (b - 0.5) * 0.26;
  return kind === CONIFER ? c.setRGB(l * (0.95 + warm), l, l * (1.05 - warm)) : c.setRGB(l * (1.02 + warm), l, l * (0.95 - warm));
}

interface Block { x: number; z: number; r: number; kind: number; mesh: THREE.InstancedMesh; matrix: Float32Array; color: Float32Array }

export class Nature {
  readonly group = new THREE.Group();
  private blocks: Block[] = [];
  private close: THREE.InstancedMesh[] = []; private near: THREE.InstancedMesh[] = [];
  private middle: THREE.BufferGeometry[]; private far: THREE.BufferGeometry[];

  constructor(world: World) {
    const t = world.array('trees') as Int16Array, bins = new Map<string, number[][]>(), count = t.length / 4;
    // The file lists mapped trees and rows first, then the woods (the only ones above 13 m), then trees seen from the air.
    let woods = 0; while (woods < count && Math.abs(t[woods * 4 + 3]) <= 1310) woods++;
    for (let i = 0; i < count; i++) {
      const x = t[i * 4] / 20, z = t[i * 4 + 2] / 20, h = Math.abs(t[i * 4 + 3]) / 100, kind = this.kind(world, x, z, h, t[i * 4 + 3] < 0, i < woods);
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)},${kind}`;
      (bins.get(key) ?? bins.set(key, []).get(key)!).push([x, world.data.base + t[i * 4 + 1] / 20, z, h]);
    }
    const all = shapes(), far = plantMaterial(DETAIL), farDepth = plantDepth(DETAIL), detail = plantMaterial(0), detailDepth = plantDepth(0);
    // A margin for the way the camera goes between two refills.
    this.middle = all.map(cut => cut(DETAIL - STEP * 2)); this.far = all.map(cut => cut(FAR - 10));
    const totals = all.map(() => 0);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const [key, list] of bins) {
      const kind = Number(key.split(',')[2]), mesh = new THREE.InstancedMesh(this.middle[kind], far, list.length);
      totals[kind] += list.length;
      list.forEach(([x, y, z, h], i) => {
        const wide = h * (0.85 + hash(x, z, 1) * 0.4);
        m.compose(new THREE.Vector3(x, y - 0.1, z), q.setFromAxisAngle(up, hash(x, z, 2) * 6.283), new THREE.Vector3(wide, h, wide));
        tint(c, kind, hash(x, z, 3), hash(x, z, 4), hash(x, z, 5));
        mesh.setMatrixAt(i, m); mesh.setColorAt(i, c);
      });
      mesh.customDepthMaterial = farDepth; mesh.receiveShadow = true; mesh.computeBoundingSphere(); this.group.add(mesh);
      const { center, radius } = mesh.boundingSphere!;
      this.blocks.push({ x: center.x, z: center.z, r: radius, kind, mesh, matrix: mesh.instanceMatrix.array as Float32Array, color: mesh.instanceColor!.array as Float32Array });
    }
    const follow = (kind: number, beyond: number, room: number) => {
      const mesh = new THREE.InstancedMesh(all[kind](beyond), detail, Math.max(1, Math.min(room, totals[kind])));
      mesh.setColorAt(0, c); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.customDepthMaterial = detailDepth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh);
      return mesh;
    };
    this.close = all.map((_, k) => follow(k, 0, 150)); this.near = all.map((_, k) => follow(k, CLOSE - STEP * 2, 900));
    plants.centre.value.set(1e6, 0, 0);
    this.group.add(this.castle(world));
  }

  private kind(world: World, x: number, z: number, h: number, needles: boolean, planted: boolean): number {
    if (needles) return CONIFER;
    const own = hash(x, z, 6);
    // A wide crown would stand in the rooms of a house next to it.
    const wall = [0, 1, 2, 3, 4, 5, 6, 7].some(i => world.blocked(x + Math.cos(i * 0.785) * h * 0.27, z + Math.sin(i * 0.785) * h * 0.27));
    if (planted) { // rows and squares were planted with one kind
      const row = hash(Math.floor(x / 85), Math.floor(z / 85), 7);
      return wall || row < 0.3 ? STREET_TREE : row < 0.68 ? LIME_TREE : PLANE_TREE;
    }
    if (h < 5.6 ? own < 0.75 : h < 7 && own < 0.25) return SHRUB;
    return wall || hash(x, z, 8) < 0.36 ? STREET_TREE : hash(x, z, 9) < 0.68 ? LIME_TREE : PLANE_TREE;
  }

  /** Collects the trees around the camera for the two detailed levels. */
  private refill(at: THREE.Vector3) {
    const count = this.close.map(() => [0, 0]);
    for (const b of this.blocks) {
      if (Math.hypot(b.x - at.x, b.z - at.z) > b.r + DETAIL) continue;
      for (let i = 0; i < b.mesh.count; i++) {
        const m = b.matrix, k = i * 16, d = Math.hypot(m[k + 12] - at.x, m[k + 13] + m[k + 5] * 0.6 - at.y, m[k + 14] - at.z);
        if (d >= DETAIL) continue;
        const level = d < CLOSE ? 0 : 1, mesh = (level ? this.near : this.close)[b.kind], n = count[b.kind][level];
        if (n >= mesh.instanceMatrix.count) continue;
        mesh.instanceMatrix.array.set(m.subarray(k, k + 16), n * 16); mesh.instanceColor!.array.set(b.color.subarray(i * 3, i * 3 + 3), n * 3);
        count[b.kind][level]++;
      }
    }
    count.forEach((n, kind) => [this.close[kind], this.near[kind]].forEach((mesh, level) => {
      mesh.count = n[level]; mesh.visible = n[level] > 0;
      for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) { a.clearUpdateRanges(); a.addUpdateRange(0, n[level] * a.itemSize); a.needsUpdate = true; }
    }));
  }

  /** Sälischlössli on its rock, the landmark on the skyline to the south. */
  private castle(world: World): THREE.Object3D {
    const [x, z] = world.data.castle, b = world.data.back, h = world.array('backHeight');
    let top = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++)
      top = Math.max(top, h[Math.floor((z - b.z0) / b.step + j) * b.n + Math.floor((x - b.x0) / b.step + i)]);
    const wall = 0xcfc4ae, roof = 0x7d4636;
    const g = model(piece(new THREE.BoxGeometry(34, 14, 15), wall, 0, 5), piece(new THREE.BoxGeometry(12, 24, 12), wall, -17, 9),
      piece(new THREE.CylinderGeometry(4.5, 4.5, 28, 10), wall, 17, 11), piece(new THREE.ConeGeometry(5.6, 10, 10), roof, 17, 30),
      piece(new THREE.ConeGeometry(9.5, 9, 4), roof, -17, 25.5, 0, 0, Math.PI / 4), piece(new THREE.CylinderGeometry(0.5, 11, 7, 4), roof, 2, 15.4, 0, 0, Math.PI / 4));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }));
    mesh.position.set(x, top, z);
    return mesh;
  }

  update(camera: THREE.Vector3, dt: number) {
    plants.eye.value.copy(camera); plants.clock.value += dt;
    if (plants.centre.value.distanceTo(camera) > STEP) { plants.centre.value.copy(camera); this.refill(camera); }
    for (const b of this.blocks) {
      const d = Math.max(0, Math.hypot(b.x - camera.x, b.z - camera.z) - b.r);
      b.mesh.geometry = (d > FAR ? this.far : this.middle)[b.kind]; b.mesh.castShadow = d < 140;
    }
  }
}
