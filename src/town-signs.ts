/**
 * The signs with the name of the town where its streets reach the border of the game, and where Olten and Trimbach meet. The form follows the Swiss rules
 * (Signalisationsverordnung, article 50, signals 4.27 to 4.30): white on blue on main roads, black on white elsewhere; the front has the name of the place, the
 * back the next one above and one further on with its distance; where two places touch, both sides show the beginning of a place. Real signs stand where the
 * houses begin; these stand at the border, on the right-hand side for those who come in. Places and names: tools/town_signs.py.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { once } from './device';
import { type Layer, type Tile, TILE } from './tile';
import list from './town-signs.json';
import type { World } from './world';

/** Back: the neighbour begins here, or [next place, one further on, kilometres], or not known. */
type Sign = [x: number, z: number, angle: number, main: number, name: string, below: string, back: string | [string, string, number] | null];
const SIGNS = list as unknown as Sign[];
const WIDE = 1.2, HIGH = 0.72, LOW = 1.45, POST = 0.65; // metres; the posts hold the board at its two sides
const PX = 512, PY = 307, STRIP = 26, BITS = TILE * 2; // one picture: front, back, a strip of steel

function picture([, , , main, name, below, back]: Sign): THREE.CanvasTexture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = PX; c.height = PY * 2 + STRIP;
  const paper = main ? '#0b57a4' : '#f4f4f1', ink = main ? '#f7f7f5' : '#16171a';
  const text = (t: string, y: number, size: number, room = PX - 56) => { g.font = `600 ${size}px "Helvetica Neue", Arial, sans-serif`; const w = g.measureText(t).width, k = Math.min(1, room / w); g.save(); g.translate(PX / 2, y); g.scale(Math.max(k, 0.72), 1); if (k < 0.72) g.font = `600 ${size * k / 0.72}px "Helvetica Neue", Arial, sans-serif`; g.fillText(t, 0, 0); g.restore(); };
  const board = (y: number) => { g.fillStyle = main ? '#f7f7f5' : '#16171a'; g.fillRect(0, y, PX, PY); g.fillStyle = paper; g.fillRect(6, y + 6, PX - 12, PY - 12); g.fillStyle = ink; };
  const start = (y: number, title: string, second: string) => { board(y); text(title, y + (second ? 128 : PY / 2 + 6), second ? 124 : 132); if (second) text(second, y + 240, 74); };
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#a5aaac'; g.fillRect(0, 0, PX, c.height);
  start(0, name, below);
  if (typeof back === 'string') start(PY, back, '');
  else if (back) { board(PY); text(back[0], PY + 45, 58); g.fillRect(6, PY + 78, PX - 12, 22); text(back[1], PY + (back[2] ? 162 : 200), 96); if (back[2]) text(`${back[2]} km`, PY + 256, 62); }
  const t = once(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Board and posts as one shape in one picture; the front looks along +z. */
let shape: THREE.BufferGeometry | undefined;
function form(): THREE.BufferGeometry {
  if (shape) return shape;
  const all = PY * 2 + STRIP, steel = STRIP / 2 / all, one = (g: THREE.BufferGeometry, uv: (i: number, u: number, v: number) => [number, number]) => { const a = g.getAttribute('uv'); for (let i = 0; i < a.count; i++) a.setXY(i, ...uv(i, a.getX(i), a.getY(i))); return g; };
  // The sides of a box come in fours of corners: right, left, top, bottom, front, back.
  const board = one(new THREE.BoxGeometry(WIDE, HIGH, 0.03), (i, u, v) => i >> 2 === 4 ? [u, 1 - PY / all * (1 - v)] : i >> 2 === 5 ? [u, 1 - PY / all * (2 - v)] : [0.5, steel]).translate(0, LOW + HIGH / 2, 0);
  const posts = [-1, 1].map(s => one(new THREE.CylinderGeometry(0.035, 0.035, LOW + HIGH + 0.75, 8), () => [0.5, steel]).translate(s * POST, (LOW + HIGH + 0.05 - 0.7) / 2, 0));
  return shape = mergeGeometries([board, ...posts]);
}

export class TownSigns implements Layer {
  readonly group = new THREE.Group();
  private made = new Map<Tile, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>();
  constructor(private world: World) {}

  *attach(tile: Tile): Generator<void> {
    for (const sign of SIGNS) {
      const [x, z, angle] = sign; if (Math.floor(x / TILE) !== tile.i || Math.floor(z / TILE) !== tile.j) continue;
      const mesh = new THREE.Mesh(form(), new THREE.MeshStandardMaterial({ map: picture(sign), roughness: 0.55 }));
      mesh.position.set(x, this.world.deck(x, z) ?? this.world.terrain(x, z), z); mesh.rotation.y = angle; mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh);
      (this.made.get(tile) ?? this.made.set(tile, []).get(tile)!).push(mesh);
      // One stops at the posts.
      for (const s of [-POST, POST]) { const c = Math.floor((x + Math.cos(angle) * s - tile.x0) * 2), r = Math.floor((z - Math.sin(angle) * s - tile.z0) * 2); if (c >= 0 && r >= 0 && c < BITS && r < BITS) tile.solid[r * (BITS / 8) + (c >> 3)] |= 1 << (c & 7); }
      yield;
    }
  }

  detach(tile: Tile) {
    for (const m of this.made.get(tile) ?? []) { this.group.remove(m); m.material.map!.dispose(); m.material.dispose(); }
    this.made.delete(tile);
  }
}
