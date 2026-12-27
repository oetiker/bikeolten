import * as THREE from 'three';
import { Pace, model, piece } from './kit';
import { CONIFER, LIME_TREE, plantDepth, plantMaterial, plants, shapes } from './plants';
import type { Layer, Tile } from './tile';
import { show } from './tiles';
import type { World } from './world';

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

export class Nature implements Layer {
  readonly group = new THREE.Group();
  private blocks = new Map<Tile, Block[]>();
  /** Tiles came or went: the sets around the rider have to be filled again. */
  private stale = false;
  private close: THREE.InstancedMesh[] = []; private near: THREE.InstancedMesh[] = [];
  private middle: THREE.BufferGeometry[]; private far: THREE.BufferGeometry[];
  private material = plantMaterial(DETAIL); private depth = plantDepth(DETAIL);

  constructor(private world: World) {
    const all = shapes(), detail = plantMaterial(0), detailDepth = plantDepth(0);
    // A margin for the way the camera goes between two refills.
    this.middle = all.map(cut => cut(DETAIL - STEP * 2)); this.far = all.map(cut => cut(FAR - 10));
    const follow = (kind: number, beyond: number, room: number) => {
      const mesh = new THREE.InstancedMesh(all[kind](beyond), detail, room);
      mesh.setColorAt(0, new THREE.Color()); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.customDepthMaterial = detailDepth; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh);
      return mesh;
    };
    this.close = all.map((_, k) => follow(k, 0, 150)); this.near = all.map((_, k) => follow(k, CLOSE - STEP * 2, 900));
    plants.centre.value.set(1e6, 0, 0);
    this.group.add(this.castle(world));
  }

  /** One block per kind of tree. */
  *attach(tile: Tile): Generator<void> {
    const { trees: t, treeKind } = tile, pace = new Pace(), made: Block[] = [], totals = this.middle.map(() => 0), { base } = this.world.data; this.blocks.set(tile, made);
    for (const kind of treeKind) totals[kind]++;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), at = new THREE.Vector3(), size = new THREE.Vector3();
    for (let kind = 0; kind < totals.length; kind++) if (totals[kind]) {
      const mesh = new THREE.InstancedMesh(this.middle[kind], this.material, totals[kind]);
      for (let i = 0, n = 0; i < treeKind.length; i++) if (treeKind[i] === kind) {
        // Size, turn and green follow from the place in the town.
        const x = (t[i * 4] + tile.cx * 20) / 20, y = base + t[i * 4 + 1] / 20, z = (t[i * 4 + 2] + tile.cz * 20) / 20, h = t[i * 4 + 3] / 100, wide = h * (0.85 + hash(x, z, 1) * 0.4);
        m.compose(at.set(x, y - 0.1, z), q.setFromAxisAngle(up, hash(x, z, 2) * 6.283), size.set(wide, h, wide));
        tint(c, kind, hash(x, z, 3), hash(x, z, 4), hash(x, z, 5));
        mesh.setMatrixAt(n, m); mesh.setColorAt(n, c);
        if (!(++n & 127)) yield* pace.rest();
      }
      mesh.customDepthMaterial = this.depth; mesh.receiveShadow = true; mesh.computeBoundingSphere();
      const { center, radius } = mesh.boundingSphere!;
      made.push({ x: center.x, z: center.z, r: radius, kind, mesh, matrix: mesh.instanceMatrix.array as Float32Array, color: mesh.instanceColor!.array as Float32Array });
      this.group.add(mesh); show(mesh); this.stale = true;
      yield* pace.rest();
    }
  }

  detach(tile: Tile) {
    for (const { mesh } of this.blocks.get(tile) ?? []) { this.group.remove(mesh); mesh.dispose(); }
    this.blocks.delete(tile); this.stale = true;
  }

  /** Collects the trees around the camera for the two detailed levels. */
  private refill(at: THREE.Vector3) {
    const count = this.close.map(() => [0, 0]);
    for (const list of this.blocks.values()) for (const b of list) {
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
    if (this.stale || plants.centre.value.distanceTo(camera) > STEP) { this.stale = false; plants.centre.value.copy(camera); this.refill(camera); }
    for (const list of this.blocks.values()) for (const b of list) {
      const d = Math.max(0, Math.hypot(b.x - camera.x, b.z - camera.z) - b.r);
      b.mesh.geometry = (d > FAR ? this.far : this.middle)[b.kind]; b.mesh.castShadow = d < 140;
    }
  }
}
