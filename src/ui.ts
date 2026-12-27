import * as THREE from 'three';
import { TILE, type Tile } from './tile';
import type { World } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const LAND = '#e6e4d4';
const STORE = 'velo-olten-funde';
const KEYS: [string, string][] = [['W / ↑', 'treten'], ['S / ↓', 'bremsen, rückwärts'], ['A D / ← →', 'lenken'], ['Umschalt', 'aus dem Sattel, schneller'], ['Leertaste', 'hüpfen'],
  ['B', 'klingeln'], ['V', 'Ansicht wechseln'], ['Q', 'Blick zurück'], ['R', 'zurück auf die Strasse'], ['T', 'Tageszeit'], ['N', 'Oltner Nebel'], ['M', 'Karte'], ['H', 'Anzeigen ausblenden'], ['X', 'Ton aus / ein']];

export class Ui {
  readonly found = new Set<string>();
  /** The map; places that were not loaded yet show only their streets. */
  private atlas: HTMLCanvasElement; private scale: number;
  private toastTimer = 0;
  private bubbles: { el: HTMLElement; at: THREE.Vector3; left: number }[] = [];
  private mini = $<HTMLCanvasElement>('mini').getContext('2d')!;

  constructor(private world: World) {
    try { for (const n of JSON.parse(localStorage.getItem(STORE) ?? '[]')) this.found.add(String(n)); } catch { /* a broken entry just means starting over */ }
    this.scale = Math.max(world.maxX - world.minX, world.maxZ - world.minZ) > 2500 ? 1 / 3 : 1;
    this.atlas = this.drawMap(); for (const t of world.loaded) this.paint(t);
    const keys = $('keys');
    for (const [k, t] of KEYS) { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = t; d.append(a, b); keys.append(d); }
    for (const b of document.querySelectorAll<HTMLElement>('[data-close]')) b.onclick = () => b.closest('dialog')!.close();
    this.count();
  }

  private drawMap(): HTMLCanvasElement {
    const w = this.world, c = document.createElement('canvas');
    c.width = Math.ceil((w.maxX - w.minX) * this.scale); c.height = Math.ceil((w.maxZ - w.minZ) * this.scale);
    const g = c.getContext('2d')!;
    g.scale(this.scale, this.scale); g.translate(-w.minX, -w.minZ); g.lineCap = g.lineJoin = 'round';
    const line = (p: number[], width: number, color: string) => { g.beginPath(); for (let i = 0; i < p.length; i += 3) g.lineTo(p[i], p[i + 2]); g.lineWidth = width; g.strokeStyle = color; g.stroke(); };
    for (const r of w.data.rails) line(r.p, 1.5, '#8a8580');
    for (const r of w.data.roads) if (r.t) { g.lineCap = 'butt'; g.setLineDash([5, 4]); line(r.p, r.w * 0.7, '#6f7880'); g.setLineDash([]); g.lineCap = 'round'; } // tunnels grey and dashed
    else line(r.p, Math.max(2, r.w), ['primary', 'secondary'].includes(r.k) ? '#f3cf7a' : r.k === 'pedestrian' ? '#f3d9cf' : '#fff');
    return c;
  }

  /** Puts water and houses of a tile below the streets of the map. */
  paint(t: Tile) {
    const w = this.world, size = TILE * this.scale, img = new ImageData(TILE, TILE), data = new Uint32Array(img.data.buffer), c = document.createElement('canvas'), g = this.atlas.getContext('2d')!;
    for (let z = 0; z < TILE; z++) for (let x = 0; x < TILE; x++) {
      const k = z * TILE + x, solid = t.solid[(2 * z + 1) * TILE / 4 + (2 * x + 1 >> 3)] >> (2 * x + 1 & 7) & 1;
      data[k] = t.wet[k] & 1 ? 0xffc8b078 : solid ? 0xff96acbc : 0xffd4e4e6;
    }
    c.width = c.height = TILE; c.getContext('2d')!.putImageData(img, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.drawImage(c, (t.x0 - w.minX) * this.scale, (t.z0 - w.minZ) * this.scale, size, size); g.restore();
  }

  private marks(g: CanvasRenderingContext2D, size: number) {
    for (const [name, , x, , z] of this.world.data.finds) {
      g.beginPath(); g.arc(x, z, size, 0, 7); g.fillStyle = this.found.has(name) ? '#3b7d4f' : '#e9b22d'; g.fill();
      g.lineWidth = size / 4; g.strokeStyle = '#1d292d'; g.stroke();
    }
  }

  private count() { $('count').textContent = `🌲 ${this.found.size} / ${this.world.data.finds.length}`; }

  collect(name: string, text: string) {
    this.found.add(name); this.save(); this.count();
    const all = this.found.size === this.world.data.finds.length;
    this.toast(name, all ? 'Das war die letzte goldene Tanne. Olten gehört dir!' : text, 5.5);
  }
  reset() { this.found.clear(); this.save(); this.count(); }
  private save() { try { localStorage.setItem(STORE, JSON.stringify([...this.found])); } catch { /* private mode: finds last for this visit */ } }

  toast(title: string, text: string, seconds = 3) {
    const t = $('toast'), b = document.createElement('b'); b.textContent = title;
    t.replaceChildren(b, text); t.classList.add('on');
    clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
  }

  bubble(text: string, at: THREE.Vector3) {
    const el = document.createElement('span'); el.textContent = text; $('bubbles').append(el);
    this.bubbles.push({ el, at, left: 2.2 });
  }

  openHelp() {
    $('finds').replaceChildren(...this.world.data.finds.map(([n]) => { const li = document.createElement('li'); li.textContent = (this.found.has(n) ? '🌲 ' : '') + n; if (!this.found.has(n)) li.className = 'open'; return li; }));
    $<HTMLDialogElement>('help').showModal();
  }

  openMap(p: THREE.Vector3, jump: (x: number, z: number) => void) {
    const c = $<HTMLCanvasElement>('big'), g = c.getContext('2d')!, w = this.world, d = $<HTMLDialogElement>('map');
    c.width = this.atlas.width; c.height = this.atlas.height;
    const k = c.width / 1640 / this.scale; // marks stay as large as on the map of the old town
    g.fillStyle = LAND; g.fillRect(0, 0, c.width, c.height); g.drawImage(this.atlas, 0, 0); g.scale(this.scale, this.scale); g.translate(-w.minX, -w.minZ); this.marks(g, 11 * k);
    g.beginPath(); g.arc(p.x, p.z, 13 * k, 0, 7); g.fillStyle = '#c4252d'; g.fill(); g.lineWidth = 4 * k; g.strokeStyle = '#fff'; g.stroke();
    c.onclick = e => { const r = c.getBoundingClientRect(); d.close(); jump(w.minX + (e.clientX - r.left) / r.width * c.width / this.scale, w.minZ + (e.clientY - r.top) / r.height * c.height / this.scale); };
    d.showModal();
  }

  update(dt: number, p: THREE.Vector3, heading: number, speed: number, camera: THREE.PerspectiveCamera) {
    $('speed').textContent = String(Math.round(Math.abs(speed) * 3.6));
    const street = this.world.street(p.x, p.z, p.y), s = $('street'); if (s.textContent !== street) s.textContent = street;
    let best = Infinity, next: World['data']['finds'][number] | null = null;
    for (const f of this.world.data.finds) { const d = Math.hypot(f[2] - p.x, f[4] - p.z); if (!this.found.has(f[0]) && d < best) { best = d; next = f; } }
    $('hint').style.visibility = next ? 'visible' : 'hidden';
    if (next) {
      const a = Math.atan2(next[2] - p.x, next[4] - p.z) - heading;
      $('arrow').style.transform = `rotate(${-a * 180 / Math.PI - 90}deg)`;
      $('hintText').textContent = `${next[0]} · ${Math.round(best / 5) * 5} m`;
    }
    const g = this.mini, k = 1.15;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#dfe3d6'; g.fillRect(0, 0, 360, 360);
    g.translate(180, 180); g.scale(k, k); g.rotate(heading + Math.PI); g.translate(-p.x, -p.z);
    g.fillStyle = LAND; g.fillRect(this.world.minX, this.world.minZ, this.world.maxX - this.world.minX, this.world.maxZ - this.world.minZ); g.drawImage(this.atlas, this.world.minX, this.world.minZ, this.atlas.width / this.scale, this.atlas.height / this.scale); this.marks(g, 9);
    g.setTransform(1, 0, 0, 1, 180, 180); g.beginPath(); g.moveTo(0, -20); g.lineTo(13, 14); g.lineTo(0, 7); g.lineTo(-13, 14); g.closePath();
    g.fillStyle = '#c4252d'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
    const v = new THREE.Vector3();
    this.bubbles = this.bubbles.filter(b => {
      b.left -= dt; v.copy(b.at).project(camera);
      if (b.left <= 0) { b.el.remove(); return false; }
      b.el.style.display = v.z < 1 ? '' : 'none';
      b.el.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px, ${(1 - v.y) / 2 * innerHeight}px) translate(-50%, -100%)`;
      return true;
    });
  }
}
