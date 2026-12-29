/**
 * Small parts of the hand-made buildings (bars, gutters, letters) far from the rider. An LOD draws them near only, but their corners, some 5 MB, would lie in memory all over the
 * town. Here they are kept deflated, about a fifth of it, unpacked before one comes near enough to see them, and taken away behind the rider. Nothing changes in the picture.
 * What comes and goes with its tile (src/churches.ts, src/trimbach-station.ts) does not belong here.
 */
import * as THREE from 'three';

/** Metres before the distance at which an LOD shows its small parts: from here they are unpacked, and beyond the second taken away. */
const COME = 180, GO = 320, SMALL = 1e5;
type Store = THREE.BufferAttribute | THREE.InterleavedBuffer;
interface Part { mesh: THREE.Mesh; geometry: THREE.BufferGeometry; from: THREE.LOD; reach: number; stores: { store: Store; kind: new (b: ArrayBuffer) => THREE.TypedArray; packed?: Uint8Array }[]; state: 'here' | 'gone' | 'busy' }

const through = async (data: BufferSource, stream: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());

export class FineParts {
  private parts: Part[] = []; private empty = new THREE.BufferGeometry(); private next = 0;

  /** Collects them before the first picture, while the corners are still there. */
  constructor(scene: THREE.Object3D, tileBound: THREE.Object3D) {
    if (typeof CompressionStream === 'undefined') return;
    this.empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3)); this.empty.boundingSphere = new THREE.Sphere();
    scene.traverse(from => {
      if (!(from instanceof THREE.LOD) || from.levels.length < 2 || from.parent === tileBound || from.parent?.name === 'churches') return;
      from.levels[0].object.traverse(mesh => {
        if (!(mesh instanceof THREE.Mesh) || mesh instanceof THREE.InstancedMesh) return;
        const geometry = mesh.geometry as THREE.BufferGeometry, all = new Set<Store>();
        for (const a of [geometry.index, ...Object.values(geometry.attributes)]) if (a) all.add(a instanceof THREE.InterleavedBufferAttribute ? a.data : a as THREE.BufferAttribute);
        if ([...all].reduce((n, s) => n + s.array.byteLength, 0) < SMALL || this.parts.some(p => p.geometry === geometry)) return;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        this.parts.push({ mesh, geometry, from, reach: from.levels[1].distance, stores: [...all].map(store => ({ store, kind: store.array.constructor as Part['stores'][0]['kind'] })), state: 'here' });
      });
    });
  }

  /** Packs them all once; to be called before anything is drawn, as the corners are given away after the upload. `x`, `z`: where the ride begins. */
  pack(x: number, z: number) {
    for (const p of this.parts) {
      const far = this.distance(p, x, z) > p.reach + COME, own = p.stores.map(s => far ? s.store.array : s.store.array.slice()); p.state = 'busy'; if (far) this.take(p);
      void Promise.all(p.stores.map(async (s, i) => { s.packed = await through(own[i] as Uint8Array<ArrayBuffer>, new CompressionStream('deflate-raw')); })).then(() => { p.state = far ? 'gone' : 'here'; }, () => { if (far) { p.stores.forEach((s, i) => { s.store.array = own[i]; }); p.mesh.geometry = p.geometry; } });
    }
  }

  update(x: number, z: number) {
    if (!this.parts.length) return;
    const p = this.parts[this.next = (this.next + 1) % this.parts.length], d = this.distance(p, x, z) - p.reach;
    if (p.state === 'here' && d > GO) { this.take(p); p.state = 'gone'; }
    else if (p.state === 'gone' && d < COME) {
      p.state = 'busy';
      void Promise.all(p.stores.map(s => through(s.packed! as Uint8Array<ArrayBuffer>, new DecompressionStream('deflate-raw')))).then(all => {
        p.stores.forEach((s, i) => { s.store.array = new s.kind(all[i].buffer as ArrayBuffer); }); p.mesh.geometry = p.geometry; p.state = 'here';
      }, () => { p.state = 'gone'; });
    }
  }

  private distance(p: Part, x: number, z: number) { return Math.hypot(p.from.position.x - x, p.from.position.z - z); }
  private take(p: Part) { p.mesh.geometry = this.empty; p.geometry.dispose(); for (const s of p.stores) s.store.array = new s.kind(new ArrayBuffer(0)); }
}
