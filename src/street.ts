import * as THREE from 'three';
import { Strips, box, model, piece, tube } from './kit';
import type { World } from './world';

const paint = (hex: number) => new THREE.Color(hex);

/** Points along a polyline at a fixed spacing: [x, y, z, dx, dz]. */
export function walk(p: number[], spacing: number, start = 0): number[][] {
  const out: number[][] = [];
  let next = start, done = 0;
  for (let i = 0; i + 5 < p.length; i += 3) {
    const dx = p[i + 3] - p[i], dy = p[i + 4] - p[i + 1], dz = p[i + 5] - p[i + 2], l = Math.hypot(dx, dz) || 1e-6;
    for (; next <= done + l; next += spacing) {
      const t = (next - done) / l;
      out.push([p[i] + dx * t, p[i + 1] + dy * t, p[i + 2] + dz * t, dx / l, dz / l]);
    }
    done += l;
  }
  return out;
}

export class Street {
  readonly group = new THREE.Group();
  readonly lampGlow = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc26b, emissiveIntensity: 0 });

  constructor(world: World) {
    this.markings(world);
    this.rails(world);
    this.bridges(world);
    this.objects(world);
    this.signs(world);
  }

  private mesh(g: THREE.BufferGeometry, shadow: boolean, options: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh {
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...options }));
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private markings(world: World) {
    const s = new Strips(), white = paint(0xe4e4de), yellow = paint(0xf0b400);
    const at = (x: number, z: number, y: number) => [x, world.surface(x, z, y + 0.5) + 0.035, z];
    const dash = (q: number[], shift: number, len: number, half: number, color: THREE.Color) => {
      const [x, y, z, dx, dz] = q, cx = x - dz * shift, cz = z + dx * shift;
      const c = (a: number, b: number) => at(cx + dx * a - dz * b, cz + dz * a + dx * b, y);
      s.quad(c(0, half), c(len, half), c(len, -half), c(0, -half), color);
    };
    for (const r of world.data.roads) {
      if (!['primary', 'secondary', 'tertiary'].includes(r.k)) continue;
      if (!r.o && r.l !== 1) for (const q of walk(r.p, 6, 1)) dash(q, 0, 3, 0.075, white);
      if (r.c) for (const side of [-1, 1]) for (const q of walk(r.p, 2.4, 1)) dash(q, side * (r.w / 2 - 1.5), 1.2, 0.06, yellow);
    }
    for (const [x, y, z, a, w] of world.data.objects.zebra ?? []) {
      const dx = Math.cos(a), dz = Math.sin(a);
      for (let t = -w / 2 + 0.5; t < w / 2 - 0.2; t += 1) dash([x - dx * 1.7, y, z - dz * 1.7, dx, dz], t, 3.4, 0.25, yellow);
    }
    this.mesh(s.build(), false, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  }

  private rails(world: World) {
    const steel = new Strips(), grey = paint(0x8d8a86), sleepers: number[][] = [], masts: number[][] = [];
    for (const r of world.data.rails) {
      for (const side of [-0.75, 0.75]) steel.ribbon(r.p, 0.045, side, 0.24, grey, 0.14);
      sleepers.push(...walk(r.p, 1.2, 0.3));
      if (r.m) masts.push(...walk(r.p, 55, 20));
    }
    this.mesh(steel.build(), false, { metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide });
    this.instances(piece(box(0.24, 0.12, 2.5), 0x6f655a), sleepers.map(q => [q[0], q[1] + 0.05, q[2], Math.atan2(q[4], q[3])]), false);
    const mast = model(piece(box(0.18, 7, 0.18), 0x7e8a86, 0, 3.5, 2.6), piece(box(0.08, 0.08, 2.9), 0x7e8a86, 0, 6.1, 1.3));
    this.instances(mast, masts.filter(q => !world.blocked(q[0] - q[4] * 2.6, q[2] + q[3] * 2.6)).map(q => [q[0], q[1], q[2], Math.atan2(q[4], q[3])]), true);
    const wire = new Strips();
    for (const r of world.data.rails) if (r.m) wire.ribbon(r.p, 0.015, 0, 5.6, paint(0x30302e), 0.03);
    this.mesh(wire.build(), false, { side: THREE.DoubleSide });
  }

  private bridges(world: World) {
    const s = new Strips();
    for (const b of world.data.bridges) {
      const old = b.k === 'alte', rail = b.k === 'rail', road = ['primary', 'secondary', 'tertiary', 'residential', 'living_street'].includes(b.k);
      const deck = paint(old ? 0x8a6a48 : rail ? 0x6d6862 : road ? 0x4b4c50 : 0x8d8b86), side = paint(old ? 0x6b4a2f : 0x9a9790);
      const total = walk(b.p, 1).length;
      s.ribbon(b.p, b.w / 2, 0, -0.02, deck, old ? 0.5 : 0.7);
      if (old) {
        // Planks, parapets and the timber frame that carries the historic roof.
        for (const [x, y, z, dx, dz] of walk(b.p, 0.5)) s.box(x, y - 0.02, y + 0.004, z, dx, dz, 0.02, b.w / 2, paint(0x5b4029));
        for (const e of [-1, 1]) {
          for (const [x, y, z, dx, dz] of walk(b.p, 0.42)) s.box(x - dz * e * (b.w / 2 - 0.15), y, y + 1.12, z + dx * e * (b.w / 2 - 0.15), dx, dz, 0.18, 0.03, side);
          for (const [x, y, z, dx, dz] of walk(b.p, 3.6, 4)) if (world.deck(x + dx * 3, z + dz * 3) !== null)
            s.box(x - dz * e * (b.w / 2 - 0.3), y, y + 3.1, z + dx * e * (b.w / 2 - 0.3), dx, dz, 0.13, 0.13, side);
        }
      } else for (const e of [-1, 1]) {
        const off = e * (b.w / 2 - 0.12);
        if (road) s.ribbon(b.p, 0.85, e * (b.w / 2 - 0.85), 0.03, paint(0xa19f99));
        s.ribbon(b.p, 0.04, off, 1.08, paint(0x59646a), 0.06);
        s.ribbon(b.p, 0.02, off, 0.6, paint(0x59646a), 0.03);
        for (const [x, y, z, dx, dz] of walk(b.p, 2)) s.box(x - dz * off, y, y + 1.05, z + dx * off, dx, dz, 0.03, 0.03, paint(0x59646a));
      }
      for (const [x, y, z, dx, dz] of walk(b.p, total > 40 ? total / Math.round(total / 24) : 1e6, total / Math.max(2, Math.round(total / 24)))) {
        const t = world.terrain(x, z);
        if (y - t > 2.5) s.box(x, t - 2, y - 0.4, z, dx, dz, 0.9, b.w / 2 - 0.4, paint(0x9c978c));
      }
    }
    this.mesh(s.build(), true, { side: THREE.DoubleSide });
  }

  private instances(g: THREE.BufferGeometry, places: number[][], shadow: boolean, material?: THREE.Material) {
    if (!places.length) return;
    const mesh = new THREE.InstancedMesh(g, material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), places.length);
    const m = new THREE.Matrix4();
    places.forEach(([x, y, z, a], i) => mesh.setMatrixAt(i, m.makeRotationY(-a).setPosition(x, y, z)));
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  private objects(world: World) {
    const o = world.data.objects, get = (k: string) => o[k] ?? [];
    this.instances(model(piece(tube(0.05, 0.09, 6), 0x59605f, 0, 3), piece(box(0.12, 0.1, 0.9), 0x59605f, 0, 6, 0.35)), get('lamp'), true);
    this.instances(new THREE.BoxGeometry(0.22, 0.08, 0.5).translate(0, 5.93, 0.6), get('lamp'), false, this.lampGlow);
    this.instances(model(piece(box(1.7, 0.06, 0.45), 0x8b5a35, 0, 0.45), piece(box(1.7, 0.4, 0.05), 0x8b5a35, 0, 0.75, -0.24, -0.15),
      piece(box(0.06, 0.45, 0.4), 0x3c4042, -0.7, 0.22), piece(box(0.06, 0.45, 0.4), 0x3c4042, 0.7, 0.22)), get('bench'), true);
    this.instances(model(piece(tube(1.5, 1.4, 0.8, 8), 0xb9b2a2, 0, 0.4), piece(tube(1.3, 1.3, 0.05, 16), 0x3f6f74, 0, 0.8), piece(tube(0.18, 0.28, 2.4, 8), 0xb9b2a2, 0, 1.2),
      piece(new THREE.SphereGeometry(0.28, 10, 8), 0xc8a24a, 0, 2.55), piece(box(1, 0.05, 0.05), 0x6a5a3a, 0, 1.7)), get('fountain'), true);
    this.instances(model(piece(tube(0.22, 0.2, 0.9), 0x4d5357, 0, 0.45), piece(tube(0.24, 0.24, 0.06), 0x2e3336, 0, 0.92)), get('bin'), true);
    this.instances(model(piece(box(0.55, 0.75, 0.4), 0xf2c200, 0, 1.15), piece(box(0.1, 0.8, 0.1), 0x555555, 0, 0.4)), get('post'), true);
    this.instances(model(piece(tube(0.04, 0.04, 2.7), 0x70777a, 0, 1.35), piece(box(0.06, 0.5, 0.5), 0x2c5aa0, 0, 2.6)), get('bus'), true);
    this.instances(model(piece(tube(0.06, 0.06, 3), 0x4a4f52, 0, 1.5), piece(box(0.25, 0.85, 0.28), 0x1c1f21, 0, 2.8),
      piece(new THREE.SphereGeometry(0.09, 8, 6), 0x30ff70, 0.12, 2.52)), get('signal'), true);
    const wheel = (x: number, z: number) => piece(new THREE.TorusGeometry(0.33, 0.025, 5, 14), 0x1d1d1d, x, 0.35, z);
    const parked: THREE.BufferGeometry[] = [];
    [0xb0382e, 0x2f5f8a, 0x3e7a4d, 0xd9d4c8, 0x333333].forEach((c, i) => {
      const z = (i - 2) * 0.62;
      parked.push(wheel(-0.52, z), wheel(0.52, z), piece(box(0.75, 0.04, 0.04), c, 0, 0.78, z), piece(box(0.6, 0.04, 0.04), c, 0.05, 0.55, z, 0, 0, 0.75),
        piece(box(0.05, 0.55, 0.04), c, -0.22, 0.62, z), piece(box(0.22, 0.05, 0.12), 0x222222, -0.24, 0.95, z), piece(box(0.05, 0.05, 0.5), 0x333333, 0.42, 1, z));
    });
    this.instances(model(...parked), get('rack'), true);
  }

  private signs(world: World) {
    const colors = ['#7a2e25', '#1f4a3a', '#26384f', '#5a3d22', '#3d3d3d', '#6b5a1e', '#4d2a4a'];
    const by = new Map<string, number[][]>();
    for (const [trade, x, y, z, a] of world.data.signs) (by.get(trade) ?? by.set(trade, []).get(trade)!).push([x, y + 3.05, z, -a]);
    let i = 0;
    for (const [trade, places] of by) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 112;
      const g = c.getContext('2d')!;
      g.fillStyle = colors[i++ % colors.length]; g.fillRect(0, 0, 512, 112);
      g.strokeStyle = '#ffffff55'; g.lineWidth = 4; g.strokeRect(8, 8, 496, 96);
      g.fillStyle = '#f6ecd6'; g.font = '600 58px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(trade, 256, 60, 470);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      this.instances(new THREE.BoxGeometry(2.7, 0.59, 0.1), places, false, new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
    }
  }
}
