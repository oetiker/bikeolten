/** The boards of the headset mode, canvas pictures in the world: the small one above the handlebar, as high as what stands on it, growing upwards; and the menu, as large as a tray, with the map of the town, the settings and the ray that points at them. */
import * as THREE from 'three';
import { Grip, LIMITS, RATIO, around, moved, part, place, whole, zoomed, type At, type Section } from './chart';
import { MAP, PAPER, hit, layout, type Cell, type Choices, type Page } from './choices';
import { dead, type Hand } from './sticks';
import type { Chart } from './types';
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
  return { ink: canvas.getContext('2d')!, paper, material: new THREE.MeshBasicMaterial({ map: paper, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }) };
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
const INK = { paper: 'rgba(16, 33, 42, 0.94)', cell: '#2f4c5a', chosen: '#ffc93c', dark: '#14242b', label: '#fff', area: '#a9cbd8', leave: '#b3202a', land: '#e9e6d5' };
/** The map is drawn on a sheet that is larger than its window by a quarter on each side, so that drag and zoom only shift and stretch what is there: drawing it takes longer than a picture may. */
const SHEET = { w: MAP.w * 1.5, h: Math.round(MAP.h * 1.5) };
/** When it is drawn anew: after so many seconds of rest, when the sheet is at its end, or when it is stretched by more than this; but never within `gap` seconds. */
const ANEW = { rest: 0.15, stretch: 1.6, gap: 0.25 };

/** At night the map lights up half as much: so large and pale it would dazzle eyes that are used to the dark. */
const DIM = 0.5;
/** Whether two sections look different. */
const differ = (a: Section, b: Section) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) * a.scale > 1e-3 || Math.abs(a.scale / b.scale - 1) > 1e-6;

/** Map, settings and help on a large board that stands still before the rider. Its group belongs into the rig: there it keeps its place while the view still turns after the bike. */
export class Menu {
  readonly group = new THREE.Group(); readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly ray: THREE.Mesh; readonly dot = new THREE.Group(); readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** What stands there, for tests. */
  text = '';
  opened = false; page: Page = 'map';
  /** What the window of the map shows, and its surface: a part of a larger picture. */
  section: Section = { x: 0, z: 0, scale: LIMITS.near }; readonly map: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Slow drawings of the map, and the longest one in ms, for tests: only the time of the script, the graphics card does its part with the next picture. */
  drawn = 0; slowest = 0;
  private pen: CanvasRenderingContext2D; private sheet: THREE.CanvasTexture; private laid = this.section; private stale = false; private rest = 0; private since = 0; // `laid`: the section as it was drawn, seconds since it changed, seconds since it was drawn
  private grip = new Grip(); private at: At | null = null; private own = new THREE.Vector2(); // where the ray points in the window of the map; where the rider was when it was centred
  private ink: CanvasRenderingContext2D; private cells: Cell[] = []; private under: Cell | null = null; private shown = '';

  /** `now`: all settings as they are, `me`: where the rider is. */
  constructor(private now: () => Choices, private chart: Chart, private me: () => THREE.Vector3) {
    const { ink, material } = sheet(PAPER.w, PAPER.h), over = { transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }, { group, dot } = this; this.ink = ink;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(TRAY.wide, TRAY.wide * PAPER.h / PAPER.w), material);
    const unit = TRAY.wide / PAPER.w, own = sheet(1, 1); this.pen = own.ink; this.sheet = own.paper; this.map = new THREE.Mesh(new THREE.PlaneGeometry(MAP.w * unit, MAP.h * unit), own.material);
    this.map.position.set((MAP.x + (MAP.w - PAPER.w) / 2) * unit, ((PAPER.h - MAP.h) / 2 - MAP.y) * unit, 0); this.mesh.add(this.map);
    // Light and frame of the cell the ray points at lie over the picture: drawing the canvas anew for every cell on the way would stop the headset.
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({ ...over, uniforms: { size: { value: new THREE.Vector2() } },
      vertexShader: 'uniform vec2 size; varying vec2 at; void main(){ at = position.xy * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec2 size; varying vec2 at; void main(){ vec2 q = abs(at) - size * .5 + 12.; float d = length(max(q, 0.)) - 12., soft = fwidth(d); gl_FragColor = vec4(1., 1., 1., (1. - smoothstep(-soft, 0., d)) * mix(.16, 1., smoothstep(-5. - soft, -5., d))); }' }));
    this.ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ ...over, color: '#fff', opacity: 0.75 }));
    for (const [size, color] of [[0.0085, INK.dark], [0.006, '#fff']] as const) dot.add(new THREE.Mesh(new THREE.CircleGeometry(size, 24), new THREE.MeshBasicMaterial({ ...over, color })));
    [this.mesh, this.map, this.glow, this.ray, ...dot.children].forEach((o, i) => { o.renderOrder = 997.1 + i / 10; o.frustumCulled = false; }); group.add(this.mesh, this.glow, this.ray, dot); group.visible = false;
  }

  /** What the first drawing of the map would take longer for, hills, lines and names, while nobody wears the glasses yet: on a scrap, at a scale that shows street names. */
  prepare() { const { ink } = sheet(16, 16), { x, z } = this.me(); this.chart.draw(ink, { x, z, scale: LIMITS.most, width: 16, height: 16, ratio: RATIO }); }

  /** Before the eye, where the head looks now but level, turned to the eye; with the map around the rider. Once more: it comes along to there, as it is. */
  open(rig: THREE.Object3D, view: THREE.Camera) {
    const { mesh, group } = this, inside = rig.matrixWorld.clone().invert(), eye = view.getWorldPosition(new THREE.Vector3()).applyMatrix4(inside);
    // From what is on the right of the eye, which is certain also for a head that looks straight down.
    const { x, z } = new THREE.Vector3().setFromMatrixColumn(view.matrixWorld, 0).transformDirection(inside);
    mesh.position.set(z, 0, -x).setLength(TRAY.ahead).add(eye); mesh.position.y -= TRAY.below; mesh.rotation.set(-Math.atan(TRAY.below / TRAY.ahead), Math.atan2(-z, x), 0, 'YXZ');
    if (!this.opened) { this.page = 'map'; this.home(); this.hush(); this.size(SHEET.w, SHEET.h); this.chart.show(() => { this.stale = true; }); this.stale = true; this.since = Infinity; this.paint(0); }
    this.opened = group.visible = true; this.point(null);
  }
  /** The picture of the town and the sheet of the map take much memory: both are given back. */
  close() { this.opened = this.group.visible = false; this.under = this.at = null; this.chart.hide(); this.size(1, 1); }
  /** The trigger as it is held now was not meant for the map. */
  hush() { this.grip.drop(); }

  // ---------- The map ----------
  private home() { const { x, z } = this.me(); this.own.set(x, z); this.show(around(x, z, this.chart.box, MAP)); }
  private show(s: Section) { if (differ(s, this.section)) this.rest = 0; this.section = s; }
  /** Another size needs a new texture on the graphics card. */
  private size(w: number, h: number) { const { canvas } = this.pen; canvas.width = w; canvas.height = h; this.sheet.dispose(); this.sheet.needsUpdate = true; }

  /** In every picture while the menu is open. The hand that points moves the map with the trigger and brings it nearer with the stick; returned is the place to jump to. */
  work(hand: Hand | null, dt: number): [x: number, z: number] | null {
    if (this.page !== 'map') return null;
    const { at, chart: { box } } = this, { x, z } = this.me(); if (Math.hypot(x - this.own.x, z - this.own.y) > 1) { this.home(); this.hush(); this.stale = true; this.since = 0; } // opened while the town at the end of a jump was still being fetched; drawn a little later, when the arrow has turned as well
    if (!hand) this.hush(); // not `update`: that would take it for a trigger let go
    else {
      const { drag, jump } = this.grip.update(hand.trigger, at), near = hand.trigger ? 0 : dead(-hand.y); if (jump) return place(this.section, ...jump, MAP); // no zoom while the trigger is held: it would move the place that the pull aims at
      if (drag) this.show(moved(this.section, ...drag, box, MAP)); if (near) this.show(zoomed(this.section, near, dt, ...(at ?? [MAP.w / 2, MAP.h / 2] as At), box, MAP));
    }
    this.paint(dt); return null;
  }

  /** Shifts the sheet to the section, and draws it anew where that is not enough. */
  private paint(dt: number) {
    const { section, sheet, pen } = this, { w: width, h: height } = SHEET; this.rest += dt; this.since += dt;
    const p = part(section, this.laid, MAP, SHEET), stretch = section.scale / this.laid.scale, over = Math.min(p.x, p.y, 1 - p.x - p.w, 1 - p.y - p.h) < -1e-6 || Math.max(stretch, 1 / stretch) > ANEW.stretch;
    if (this.since >= ANEW.gap && (this.stale || over || this.rest >= ANEW.rest && differ(section, this.laid))) {
      const start = performance.now(); this.chart.draw(pen, { ...section, width, height, ratio: RATIO });
      pen.setTransform(1, 0, 0, 1, 0, 0); pen.strokeStyle = INK.land; pen.lineWidth = 4; pen.strokeRect(0, 0, width, height); // what lies beyond the sheet repeats its edge: plain land, no streaks
      sheet.needsUpdate = true; this.laid = section; this.stale = false; this.since = 0; this.drawn++; this.slowest = Math.max(this.slowest, performance.now() - start); this.paint(0); return;
    }
    sheet.repeat.set(p.w, p.h); sheet.offset.set(p.x, 1 - p.y - p.h);
  }

  // ---------- Ray and cells ----------
  /** Where a controller points, in the world; null: none does. */
  point(ray: THREE.Ray | null) {
    this.draw(); this.at = null; const { mesh, group, dot, glow } = this, { width, height } = mesh.geometry.parameters; this.under = null; this.ray.visible = !!ray; dot.visible = glow.visible = false; if (!ray) return;
    group.updateWorldMatrix(true, true); const { origin, direction } = ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert()), far = direction.z < 0 ? -origin.z / direction.z : -1, x = origin.x + direction.x * far, y = origin.y + direction.y * far, on = far > 0 && Math.abs(x) <= width / 2 && Math.abs(y) <= height / 2;
    const own = ray.clone().applyMatrix4(group.matrixWorld.clone().invert()); this.ray.position.copy(own.origin); this.ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), own.direction); this.ray.scale.z = on ? far : REACH; if (!on) return;
    const put = (o: THREE.Object3D, x: number, y: number) => { o.position.set(x, y, 0).applyMatrix4(mesh.matrix); o.quaternion.copy(mesh.quaternion); }, cell = hit(this.cells, x / width + 0.5, 0.5 - y / height), unit = width / PAPER.w;
    const u = (x + width / 2) / unit - MAP.x, v = (height / 2 - y) / unit - MAP.y; if (this.page === 'map' && u >= 0 && v >= 0 && u <= MAP.w && v <= MAP.h) this.at = [u, v];
    put(dot, x, y); dot.visible = true; if (!cell?.set && !cell?.deed) return; this.under = cell; glow.visible = true;
    put(glow, (cell.x + cell.w / 2) * unit - width / 2, height / 2 - (cell.y + cell.h / 2) * unit); glow.scale.set(cell.w * unit, cell.h * unit, 1); glow.material.uniforms.size.value.set(cell.w, cell.h);
  }

  /** The cell that is lit; the pages turn by themselves, and the map goes where its cells say. */
  choose(): Cell | null {
    const cell = this.under, deed = cell?.deed;
    if (deed === 'help') this.page = 'help'; if (deed === 'back' || deed === 'settings') this.page = 'choices'; if (deed === 'map') { this.page = 'map'; this.hush(); }
    if (deed === 'me') this.home(); if (deed === 'whole') this.show(whole(this.chart.box, MAP)); return cell;
  }

  /** Draws only what differs from the last time. */
  private draw() {
    const now = this.now(), key = this.page + JSON.stringify(now); if (key === this.shown) return; this.shown = key;
    this.map.visible = this.page === 'map'; this.map.material.color.setScalar(now.hour === 'Nacht' ? DIM : 1); const c = this.ink, cells = this.cells = layout(now, this.page); this.text = cells.map(o => o.text).join('\n');
    c.clearRect(0, 0, PAPER.w, PAPER.h); c.fillStyle = INK.paper; c.beginPath(); c.roundRect(0, 0, PAPER.w, PAPER.h, 20); c.fill(); c.font = '600 36px system-ui, sans-serif'; c.textBaseline = 'middle';
    for (const { x, y, w, h, text, on, set, deed } of cells) {
      const button = set || deed, area = this.page === 'choices' && !button && x < 100; if (button) { c.fillStyle = on ? INK.chosen : deed === 'leave' ? INK.leave : INK.cell; c.beginPath(); c.roundRect(x, y, w, h, 12); c.fill(); }
      if (area && y > 80) { c.fillStyle = INK.cell; c.fillRect(x, y - 5, PAPER.w - 2 * x, 3); }
      c.fillStyle = on ? INK.dark : area ? INK.area : INK.label; c.textAlign = button ? 'center' : 'left'; c.fillText(text, button ? x + w / 2 : x + 8, y + h / 2 + 2, w - 16);
    }
    this.mesh.material.map!.needsUpdate = true;
  }
}
