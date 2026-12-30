/** The boards of the headset mode, canvas pictures in the world. Here the small one above the handlebar: it is as high as what stands on it, and grows upwards. */
import * as THREE from 'three';
import type { Line } from './words';

/** Metres and canvas pixels of its width: seen from the saddle 30 degrees, about one canvas pixel for each one of the headset (25 a degree). */
const WIDE = 0.62, PIXELS = 768, HIGH = 640;
const PAD = 22, ROOM = PIXELS - 2 * PAD, LEADING = 1.25;
/** A line that is a little too wide is made smaller, down to this share; beyond that it is broken. */
const SHRINK = 0.8;
const TONES: Record<Line['tone'], string> = { plain: '#fff', gold: '#ffc93c', warn: '#ff8a80' };

export class Board {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** What stands there, row by row, for tests. */
  text = '';
  private ink: CanvasRenderingContext2D; private shown = '';

  constructor() {
    const canvas = document.createElement('canvas'); canvas.width = PIXELS; canvas.height = HIGH; this.ink = canvas.getContext('2d')!;
    const paper = new THREE.CanvasTexture(canvas); paper.colorSpace = THREE.SRGBColorSpace; paper.generateMipmaps = false; paper.minFilter = THREE.LinearFilter;
    // Its place is that of the lower edge. Over everything but the covers of the view, or a wall before the bike would hide what to do about it.
    const high = WIDE * HIGH / PIXELS;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, high).translate(0, high / 2, 0), new THREE.MeshBasicMaterial({ map: paper, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 997; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  /** Draws only what differs from the last time. */
  show(lines: Line[]) {
    const key = JSON.stringify(lines); if (key === this.shown) return; this.shown = key;
    const c = this.ink, font = (size: number) => { c.font = `600 ${size}px system-ui, sans-serif`; }, width = (text: string) => c.measureText(text).width;
    const rows = lines.flatMap(line => {
      if (!line.text) return []; // a way without a name
      font(line.size); if (width(line.text) * SHRINK <= ROOM) return [line];
      const parts = ['']; for (const word of line.text.split(' ')) { const last = parts[parts.length - 1]; if (last && width(`${last} ${word}`) > ROOM) parts.push(word); else parts[parts.length - 1] = last ? `${last} ${word}` : word; }
      return parts.map(text => ({ ...line, text }));
    });
    this.text = rows.map(r => r.text).join('\n');
    // Smaller all together, should there ever be more than fits.
    const k = Math.min(1, (HIGH - 2 * PAD) / rows.reduce((sum, r) => sum + r.size * LEADING, 0));
    const sized = rows.map(r => { font(r.size * k); const w = width(r.text), size = r.size * k * Math.min(1, ROOM / w); return { ...r, size, wide: Math.min(w, ROOM), high: r.size * k * LEADING }; });
    const wide = Math.max(...sized.map(r => r.wide)) + 2 * PAD, high = sized.reduce((sum, r) => sum + r.high, 2 * PAD);
    c.clearRect(0, 0, PIXELS, HIGH); c.fillStyle = 'rgba(16, 33, 42, 0.84)'; c.beginPath(); c.roundRect((PIXELS - wide) / 2, HIGH - high, wide, high, PAD); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle'; let y = HIGH - high + PAD;
    for (const r of sized) { font(r.size); c.fillStyle = TONES[r.tone]; c.fillText(r.text, PIXELS / 2, y + r.high / 2); y += r.high; }
    this.mesh.material.map!.needsUpdate = true;
  }
}
