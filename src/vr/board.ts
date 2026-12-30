/** The boards of the headset mode, canvas pictures in the world: the small one above the handlebar, as high as what stands on it, growing upwards; and the menu, as large as a tray, with the ray that points at it. */
import * as THREE from 'three';
import { PAPER, hit, layout, type Cell, type Choices } from './choices';
import type { Line } from './words';

/** Metres and canvas pixels of its width: seen from the saddle 30 degrees, about one canvas pixel for each one of the headset (25 a degree). */
const WIDE = 0.62, PIXELS = 768, HIGH = 640;
const PAD = 22, ROOM = PIXELS - 2 * PAD, LEADING = 1.25;
/** A line that is a little too wide is made smaller, down to this share; beyond that it is broken. */
const SHRINK = 0.8;
const TONES: Record<Line['tone'], string> = { plain: '#fff', gold: '#ffc93c', warn: '#ff8a80' };

/** A canvas as the surface of a board. Over everything but the covers of the view, or a wall before the bike would hide what to do about it. */
function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const paper = new THREE.CanvasTexture(canvas); paper.colorSpace = THREE.SRGBColorSpace; paper.generateMipmaps = false; paper.minFilter = THREE.LinearFilter;
  return { ink: canvas.getContext('2d')!, material: new THREE.MeshBasicMaterial({ map: paper, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }) };
}

export class Board {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** What stands there, row by row, for tests. */
  text = '';
  private ink: CanvasRenderingContext2D; private shown = '';

  constructor() {
    const { ink, material } = sheet(PIXELS, HIGH), high = WIDE * HIGH / PIXELS; this.ink = ink;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, high).translate(0, high / 2, 0), material); // its place is that of the lower edge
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

/** The menu: metres of its width, and where it stands from the eye. Seen from there it is 45 degrees wide, a little more than one canvas pixel for each one of the headset. */
const TRAY = { wide: 0.95, ahead: 1.15, below: 0.25 };
/** Metres of the ray where it meets nothing. */
const REACH = 1.6;
const INK = { paper: 'rgba(16, 33, 42, 0.94)', cell: '#2f4c5a', chosen: '#ffc93c', dark: '#14242b', label: '#fff', area: '#a9cbd8', leave: '#b3202a' };

/** The settings and the help on a large board that stands still before the rider. Its group belongs into the rig: there it keeps its place while the view still turns after the bike. */
export class Menu {
  readonly group = new THREE.Group(); readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly ray: THREE.Mesh; readonly dot = new THREE.Group(); readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** What stands there, for tests. */
  text = '';
  opened = false;
  private ink: CanvasRenderingContext2D; private page: 'choices' | 'help' = 'choices'; private cells: Cell[] = []; private under: Cell | null = null; private shown = '';

  /** `now`: all settings as they are. */
  constructor(private now: () => Choices) {
    const { ink, material } = sheet(PAPER.w, PAPER.h), over = { transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }, { group, dot } = this; this.ink = ink;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(TRAY.wide, TRAY.wide * PAPER.h / PAPER.w), material);
    // Light and frame of the cell the ray points at lie over the picture: drawing the canvas anew for every cell on the way would stop the headset.
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({ ...over, uniforms: { size: { value: new THREE.Vector2() } },
      vertexShader: 'uniform vec2 size; varying vec2 at; void main(){ at = position.xy * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec2 size; varying vec2 at; void main(){ vec2 q = abs(at) - size * .5 + 12.; float d = length(max(q, 0.)) - 12., soft = fwidth(d); gl_FragColor = vec4(1., 1., 1., (1. - smoothstep(-soft, 0., d)) * mix(.16, 1., smoothstep(-5. - soft, -5., d))); }' }));
    this.ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ ...over, color: '#fff', opacity: 0.75 }));
    for (const [size, color] of [[0.0085, INK.dark], [0.006, '#fff']] as const) dot.add(new THREE.Mesh(new THREE.CircleGeometry(size, 24), new THREE.MeshBasicMaterial({ ...over, color })));
    [this.mesh, this.glow, this.ray, ...dot.children].forEach((o, i) => { o.renderOrder = 997.1 + i / 10; o.frustumCulled = false; }); group.add(this.mesh, this.glow, this.ray, dot); group.visible = false;
  }

  /** Before the eye, where the head looks now but level, turned to the eye. Once more: it comes along to there. */
  open(rig: THREE.Object3D, view: THREE.Camera) {
    const { mesh, group } = this, inside = rig.matrixWorld.clone().invert(), eye = view.getWorldPosition(new THREE.Vector3()).applyMatrix4(inside);
    // From what is on the right of the eye, which is certain also for a head that looks straight down.
    const { x, z } = new THREE.Vector3().setFromMatrixColumn(view.matrixWorld, 0).transformDirection(inside);
    mesh.position.set(z, 0, -x).setLength(TRAY.ahead).add(eye); mesh.position.y -= TRAY.below; mesh.rotation.set(-Math.atan(TRAY.below / TRAY.ahead), Math.atan2(-z, x), 0, 'YXZ');
    this.opened = group.visible = true; this.point(null);
  }
  close() { this.opened = this.group.visible = false; this.page = 'choices'; this.under = null; }

  /** Where a controller points, in the world; null: none does. */
  point(ray: THREE.Ray | null) {
    this.draw(); const { mesh, group, dot, glow } = this, { width, height } = mesh.geometry.parameters; this.under = null; this.ray.visible = !!ray; dot.visible = glow.visible = false; if (!ray) return;
    group.updateWorldMatrix(true, true); const { origin, direction } = ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert()), far = direction.z < 0 ? -origin.z / direction.z : -1, x = origin.x + direction.x * far, y = origin.y + direction.y * far, on = far > 0 && Math.abs(x) <= width / 2 && Math.abs(y) <= height / 2;
    const own = ray.clone().applyMatrix4(group.matrixWorld.clone().invert()); this.ray.position.copy(own.origin); this.ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), own.direction); this.ray.scale.z = on ? far : REACH; if (!on) return;
    const place = (o: THREE.Object3D, x: number, y: number) => { o.position.set(x, y, 0).applyMatrix4(mesh.matrix); o.quaternion.copy(mesh.quaternion); }, cell = hit(this.cells, x / width + 0.5, 0.5 - y / height), unit = width / PAPER.w;
    place(dot, x, y); dot.visible = true; if (!cell?.set && !cell?.deed) return; this.under = cell; glow.visible = true;
    place(glow, (cell.x + cell.w / 2) * unit - width / 2, height / 2 - (cell.y + cell.h / 2) * unit); glow.scale.set(cell.w * unit, cell.h * unit, 1); glow.material.uniforms.size.value.set(cell.w, cell.h);
  }

  /** The cell that is lit; the pages turn by themselves. */
  choose(): Cell | null {
    const cell = this.under; if (cell?.deed === 'help') this.page = 'help'; if (cell?.deed === 'back') this.page = 'choices'; return cell;
  }

  /** Draws only what differs from the last time. */
  private draw() {
    const now = this.now(), key = this.page + JSON.stringify(now); if (key === this.shown) return; this.shown = key;
    const c = this.ink, cells = this.cells = layout(now, this.page); this.text = cells.map(o => o.text).join('\n');
    c.clearRect(0, 0, PAPER.w, PAPER.h); c.fillStyle = INK.paper; c.beginPath(); c.roundRect(0, 0, PAPER.w, PAPER.h, 20); c.fill(); c.font = '600 36px system-ui, sans-serif'; c.textBaseline = 'middle';
    for (const { x, y, w, h, text, on, set, deed } of cells) {
      const button = set || deed, area = this.page === 'choices' && !button && x < 100; if (button) { c.fillStyle = on ? INK.chosen : deed === 'leave' ? INK.leave : INK.cell; c.beginPath(); c.roundRect(x, y, w, h, 12); c.fill(); }
      if (area && y > 80) { c.fillStyle = INK.cell; c.fillRect(x, y - 5, PAPER.w - 2 * x, 3); }
      c.fillStyle = on ? INK.dark : area ? INK.area : INK.label; c.textAlign = button ? 'center' : 'left'; c.fillText(text, button ? x + w / 2 : x + 8, y + h / 2 + 2, w - 16);
    }
    this.mesh.material.map!.needsUpdate = true;
  }
}
