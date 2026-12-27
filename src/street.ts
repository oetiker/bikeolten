import * as THREE from 'three';
import { Strips, box, model, piece, tube } from './kit';
import { away } from './ground';
import type { Deck, Road, World } from './world';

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
    /** Width of a street at the point of its line nearest to (x, z). */
    const local = (r: Road, x: number, z: number) => { let best = Infinity, w = r.w; r.wide.forEach((v, i) => { const d = Math.hypot(r.p[i * 3] - x, r.p[i * 3 + 2] - z); if (d < best) { best = d; w = v; } }); return w; };
    for (const r of world.data.roads) {
      if (r.t || !['primary', 'secondary', 'tertiary'].includes(r.k)) continue; // a tunnel has its own lines
      // No middle line across traffic islands.
      const holes = (r.gaps ?? []).map(([a, b]) => { const part = r.p.slice(Math.max(0, a - 1) * 3, (b + 1) * 3), [x, , z] = part, [u, , v] = part.slice(-3); return [(x + u) / 2, (z + v) / 2, Math.hypot(u - x, v - z) / 2 + 1.5]; });
      if (!r.o && r.l !== 1) for (const q of walk(r.p, 6, 1)) {
        if (holes.some(([x, z, d]) => Math.hypot(q[0] + q[3] * 1.5 - x, q[2] + q[4] * 1.5 - z) < d)) continue;
        let len = 3; while (len > 0 && world.bores.ceiling(q[0] + q[3] * len, q[2] + q[4] * len, q[1] + 0.5) < Infinity) len -= 0.1; // the line ends at the mouth
        if (len > 0.5) dash(q, 0, len, 0.075, white);
      }
      if (r.c) for (const side of [-1, 1]) for (const q of walk(r.p, 2.4, 1)) if (!holes.some(([x, z, d]) => Math.hypot(q[0] - x, q[2] - z) < d)) dash(q, side * (local(r, q[0], q[2]) / 2 - 1.5), 1.2, 0.06, yellow);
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

  /** Handrail, two bars and posts; `off` metres to the right of the line, `foot` above it. */
  private railing(s: Strips, p: number[], off: number, foot = 0) {
    const iron = paint(0x59646a);
    s.ribbon(p, 0.04, off, foot + 1.08, iron, 0.06);
    for (const h of [0.75, 0.42, 0.1]) s.ribbon(p, 0.015, off, foot + h, iron, 0.03);
    for (const [x, y, z, dx, dz] of walk(p, 2, 0.05)) s.box(x - dz * off, y + foot, y + foot + 1.05, z + dx * off, dx, dz, 0.03, 0.03, iron);
  }

  /** Small footbridges and steps that the survey does not have. */
  private bridges(world: World) {
    const s = new Strips();
    for (const b of world.data.bridges) {
      const total = walk(b.p, 1).length;
      s.ribbon(b.p, b.w / 2, 0, -0.02, paint(0x8d8b86), 0.4);
      for (const e of [-1, 1]) this.railing(s, b.p, e * (b.w / 2 - 0.12));
      for (const [x, y, z, dx, dz] of walk(b.p, total > 40 ? total / Math.round(total / 24) : 1e6, total / Math.max(2, Math.round(total / 24)))) {
        const t = world.terrain(x, z);
        if (y - t > 2.5) s.box(x, t - 2, y - 0.4, z, dx, dz, 0.9, b.w / 2 - 0.4, paint(0x9c978c));
      }
    }
    for (const d of world.data.decks) this.body(world, d, s);
    this.mesh(s.build(), true, { side: THREE.DoubleSide });
  }

  /** Everything of a surveyed bridge except its street, which src/ground.ts draws. */
  private body(world: World, d: Deck, s: Strips) {
    const concrete = paint(0x9a9790), shade = paint(0x827f79), stone = paint(0x9c978c), timber = paint(0x6b4a2f);
    const top = (x: number, z: number, y = 0) => [x, world.level(d, x, z) + y, z];
    // Edges in steps of at most 2 m, because the deck is curved.
    const line = (p: number[]) => {
      const out: number[] = [];
      for (let i = 0; i + 3 < p.length; i += 2) {
        const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 2));
        for (let k = i ? 1 : 0; k <= n; k++) out.push(...top(p[i] + (p[i + 2] - p[i]) * k / n, p[i + 1] + (p[i + 3] - p[i + 1]) * k / n));
      }
      return out;
    };
    const along = (x: number, z: number) => (x - d.o[0]) * d.o[2] + (z - d.o[1]) * d.o[3];
    const inside = (x: number, z: number) => d.roof !== null && along(x, z) > d.roof[0] && along(x, z) < d.roof[1];
    for (const [, t] of d.top) for (let i = 0; i < t.length; i += 6) {
      const [a, b, c] = [0, 2, 4].map(k => top(t[i + k], t[i + k + 1], -d.thick));
      s.quad(a, c, b, b, shade);
    }
    const ring = [...d.ring, d.ring[0], d.ring[1]];
    for (let i = 0; i + 3 < ring.length; i += 2) {
      const [ax, az, bx, bz] = ring.slice(i, i + 4);
      if (d.open.some(l => away(l, (ax + bx) / 2, (az + bz) / 2) < 0.3)) continue;
      // On land the side stays well below the street, or the coarse terrain would show it as a line.
      const y = (x: number, z: number) => world.terrain(x, z) > world.level(d, x, z) - 0.15 ? -0.2 : -0.02;
      s.quad(top(ax, az, y(ax, az)), top(bx, bz, y(bx, bz)), top(bx, bz, -d.thick), top(ax, az, -d.thick), concrete);
    }
    // The planks of the Alte Brücke lie 2.6 m over the bank, and the boarding goes with them.
    const longer = (l: number[]) => [0, l.length - 2].flatMap((i, k) => { const u = along(l[i], l[i + 1]), way = Math.sign(u) * 2.4, more = [l[i] + d.o[2] * way, l[i + 1] + d.o[3] * way]; return inside(l[i], l[i + 1]) ? k ? [...l, ...more] : [...more] : k ? l : []; });
    for (const l of d.open.flatMap(l => world.bores.beside(l))) {
      const p = line(d.roof ? longer(l) : l), old = (i: number) => inside(p[i], p[i + 2]);
      for (let i = 0, j; i + 3 < p.length; i = j) { // runs with and without the old timber
        for (j = i + 3; j + 3 < p.length && old(j) === old(i); j += 3);
        const q = p.slice(i, j + 3);
        if (!old(i)) { s.ribbon(q, d.rim / 2, -d.rim / 2, 0.12, concrete, d.thick + 0.12); this.railing(s, q, -d.rim / 2, 0.12); continue; }
        s.ribbon(q, 0.1, -0.1, 0, timber, d.thick);
        for (const [x, y, z, dx, dz] of walk(q, 0.42)) s.box(x + dz * 0.15, y, y + 1.12, z - dx * 0.15, dx, dz, 0.18, 0.03, timber);
        for (const [x, y, z, dx, dz] of walk(q, 3.6, 2)) s.box(x + dz * 0.3, y, y + 3.1, z - dx * 0.3, dx, dz, 0.13, 0.13, timber);
      }
    }
    if (d.roof) {
      // The planks of the Alte Brücke, from edge to edge.
      const across = (u: number) => {
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i + 3 < ring.length; i += 2) {
          const a = along(ring[i], ring[i + 1]) - u, b = along(ring[i + 2], ring[i + 3]) - u;
          if (a > 0 === b > 0) continue;
          const k = a / (a - b), v = (ring[i + 1] + (ring[i + 3] - ring[i + 1]) * k - d.o[1]) * d.o[2] - (ring[i] + (ring[i + 2] - ring[i]) * k - d.o[0]) * d.o[3];
          lo = Math.min(lo, v); hi = Math.max(hi, v);
        }
        return [lo, hi].map(v => [d.o[0] + d.o[2] * u - d.o[3] * v, d.o[1] + d.o[3] * u + d.o[2] * v]);
      };
      const wood = paint(0x8a6a48), gap = paint(0x5b4029), n = Math.round((d.roof[1] - d.roof[0]) / 0.5), step = (d.roof[1] - d.roof[0]) / n;
      for (let i = 0; i < n; i++) {
        const u = d.roof[0] + i * step;
        if (![u + 0.001, u + step].every(q => isFinite(across(q)[0][0]))) continue; // the roof reaches further than the deck
        const cut = ([a, b]: number[][], y: number) => [top(a[0], a[1], y), top(b[0], b[1], y)];
        const [a, b] = cut(across(u + 0.001), 0), [p, q] = cut(across(u + 0.04), 0), [e, f] = cut(across(u + step), 0);
        s.quad(a, b, q, p, gap); s.quad(p, q, f, e, wood);
        const low = ([x, y, z]: number[]) => [x, y - d.thick, z];
        s.quad(low(a), low(e), low(f), low(b), timber);
      }
    }
    for (const p of d.piers) {
      const xz = Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
      const foot = Math.min(...xz.map(v => world.terrain(v.x, v.y))) - 1.5, high = (v: THREE.Vector2) => top(v.x, v.y, 0.05 - d.thick), deep = (v: THREE.Vector2) => [v.x, foot, v.y];
      xz.forEach((v, i) => { const w = xz[(i + 1) % xz.length]; s.quad(high(v), high(w), deep(w), deep(v), stone); });
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(xz, [])) s.quad(high(xz[a]), high(xz[b]), high(xz[c]), high(xz[c]), stone);
    }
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
