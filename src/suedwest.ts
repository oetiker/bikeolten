/**
 * What stands round the blocks of Olten SüdWest and on their roofs, as shapes for the pools of src/street.ts. tools/suedwest.py decides where: `boulder` (with a size), `stake` beside a
 * young tree, `spotlamp`, `speed30`, `seam`, `dome` and `collector` in the lists of the tiles. What it looks like was read from two photos.
 */
import * as THREE from 'three';
import { box, model, piece, random, tube } from './kit';
import { less } from './snow';

type Make<P> = (shape: THREE.BufferGeometry, shadow: boolean, material?: THREE.Material) => P;

/** Pale limestone, about 1 m across at size 1, flat faces, half as high as wide and a little in the ground. */
function boulder(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.62, 1), at = g.getAttribute('position'), pushed = new Map<string, number>(), next = random(30), v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i); const key = `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.z.toFixed(2)}`;
    if (!pushed.has(key)) pushed.set(key, 0.8 + next() * 0.38);
    v.multiplyScalar(pushed.get(key)!); at.setXYZ(i, v.x * 1.12, Math.max(-0.12, v.y * 0.86 + 0.24), v.z * 0.86);
  }
  const out = piece(g, 0xcfc6b2); out.computeVertexNormals(); return out;
}

/** A figure on the asphalt, 1.5 m high; its top points to +z, the right of the reader is -x. */
function thirty(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], arc = (x: number, y: number, rx: number, ry: number, from: number, to: number) => {
    const n = 12, wide = 0.15, p: number[] = [], w = (a: number, r: number) => [-(x + Math.cos(a) * (rx - r)), 0, y + Math.sin(a) * (ry - r)];
    for (let i = 0; i < n; i++) { const a = from + (to - from) * i / n, b = from + (to - from) * (i + 1) / n; p.push(...w(a, 0), ...w(b, 0), ...w(b, wide), ...w(a, 0), ...w(b, wide), ...w(a, wide)); }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); parts.push(piece(g, 0xe4e4de));
  };
  arc(-0.42, 1.11, 0.33, 0.39, -Math.PI / 2, Math.PI * 0.86); arc(-0.42, 0.42, 0.36, 0.42, -Math.PI * 0.86, Math.PI / 2); arc(0.42, 0.75, 0.36, 0.75, 0, Math.PI * 2);
  return model(...parts).translate(0, 0.03, -0.75);
}

export function quarter<P>(pool: Make<P>, glow: THREE.Material): Record<string, P[]> {
  const steel = 0x3d4244, wood = 0xa58a66, white = 0xe9ebe9;
  const paint = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const glass = less(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }));
  const spot = (y: number, z: number, turn: number) => piece(tube(0.13, 0.1, 0.24, 8), steel, 0, y, z, turn);
  return {
    boulder: [pool(boulder(), true)],
    // Two posts with a bar, as they hold a tree of the first years.
    stake: [pool(model(piece(tube(0.035, 0.04, 2), wood, -0.42, 1), piece(tube(0.035, 0.04, 2), wood, 0.42, 1), piece(box(0.9, 0.08, 0.04), wood, 0, 1.85), piece(box(0.9, 0.05, 0.03), 0x4b4238, 0, 1.6)), false)],
    // 7.4 m high, one light low over the street and one a hand higher towards the houses.
    spotlamp: [pool(model(piece(tube(0.045, 0.075, 7.4, 6), steel, 0, 3.7), piece(box(0.05, 0.05, 0.3), steel, 0, 7.05, 0.14), piece(box(0.05, 0.05, 0.3), steel, 0, 7.3, -0.14), spot(6.98, 0.34, -0.45), spot(7.26, -0.34, 0.45)), true),
      pool(model(piece(tube(0.11, 0.11, 0.03, 8), 0xffffff, 0, 6.86, 0.4, -0.45), piece(tube(0.11, 0.11, 0.03, 8), 0xffffff, 0, 7.14, -0.4, 0.45)), false, glow)],
    speed30: [pool(thirty(), false, paint)],
    seam: [pool(piece(new THREE.PlaneGeometry(3.02, 0.14).rotateX(-Math.PI / 2), 0xaaa79e, 0, 0.03), false, paint)],
    // Skylight, and beside it the hood of the ventilation.
    dome: [pool(model(piece(box(1.7, 0.3, 1.7), white, 0, 0.15), piece(new THREE.CylinderGeometry(0.45, 1.15, 0.28, 4).rotateY(Math.PI / 4), 0xf4f6f6, 0, 0.44), piece(box(0.9, 0.55, 0.6), 0xc9cdcd, 2.3, 0.28, 0.3), piece(tube(0.12, 0.12, 0.8), 0xb4b9ba, 3.2, 0.4, -0.3)), true)],
    // Dark glass in a frame, tilted to the south side of its row.
    collector: [pool(model(piece(box(4.02, 0.08, 1.5), 0x18222f, 0, 0.72, 0, 0.62), piece(box(4.02, 0.05, 0.06), 0x8d9497, 0, 1.17, -0.6), piece(box(0.06, 1.1, 0.06), 0x8d9497, -1.9, 0.55, -0.6), piece(box(0.06, 1.1, 0.06), 0x8d9497, 1.9, 0.55, -0.6)), true, glass)],
  };
}
