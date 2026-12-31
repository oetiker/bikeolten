import * as THREE from 'three';
import type { Box, World } from './world';
import { onSwitch, press, touching } from './input';
import type { Offer, State } from './character';
import { golden } from './gold';
import { Atlas, type View } from './map';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const STORE = 'velo-olten-funde';
/** The firs found on earlier visits, by their numbers. */
export function foundBefore(): Set<string> { try { return new Set((JSON.parse(localStorage.getItem(STORE) ?? '[]') as unknown[]).map(String)); } catch { return new Set(); /* a broken entry just means starting over */ } }
const JETPACK: [string, string] = ['Jetpack', 'hängt an der Nordwand des Zementi-Schulhauses, dort zu Fuss hingehen. 5 Minuten Flug über Olten und Trimbach, dann bringt er dich von selber zurück'];
const KEYS: [string, string][] = [['W / ↑', 'treten'], ['S / ↓', 'bremsen, rückwärts'], ['A D / ← →', 'lenken'], ['Umschalt', 'aus dem Sattel, schneller'], ['Leertaste', 'hüpfen'], ['E', 'absteigen, Velo oder Jetpack nehmen'], JETPACK,
  ['B', 'klingeln'], ['V', 'Ansicht wechseln'], ['Q', 'Blick zurück'], ['R', 'zurück auf die Strasse'], ['T', 'Tageszeit'], ['J', 'Jahreszeit'], ['F', 'Schnee'], ['N', 'Oltner Nebel'], ['M', 'Karte'], ['H', 'Anzeigen ausblenden'], ['X', 'Ton aus / ein']];
/** On foot the same keys do other things. */
const FOOT: Record<string, string> = { 'W / ↑': 'gehen', 'S / ↓': 'anhalten, rückwärts gehen', 'A D / ← →': 'drehen', Umschalt: 'rennen', Links: 'Daumen auflegen und ziehen. Nach vorne: gehen, ganz bis an den Rand: rennen. Zur Seite: drehen. Nach hinten: anhalten, dann rückwärts gehen', B: 'klingeln, nur auf dem Velo', '🔔': 'klingeln, nur auf dem Velo' };
/** In the air. */
const AIR: Record<string, string> = { 'W / ↑': 'vorwärts', 'S / ↓': 'bremsen, dann sinken', 'A D / ← →': 'lenken', Umschalt: 'schneller', Leertaste: 'halten: steigen', E: 'heimfliegen', Links: 'nach vorne: vorwärts, ganz bis an den Rand: schneller. Zur Seite: lenken. Nach hinten: bremsen', Hopp: 'nach oben: abheben und steigen. Nach unten: sinken und landen', Absteigen: 'jederzeit: der Jetpack fliegt dich zum Zementi-Schulhaus zurück', B: 'klingeln, nur auf dem Velo', '🔔': 'klingeln, nur auf dem Velo' };
const SKY: Record<string, string> = { Hopp: 'Rechts', Absteigen: 'Heimfliegen' };
const TOUCH: [string, string][] = [['Links', 'Daumen auflegen und ziehen. Nach vorne: treten, ganz bis an den Rand: aus dem Sattel, schneller. Zur Seite: lenken. Nach hinten: bremsen, im Stand rückwärts'],
  ['Hopp', 'hüpfen'], ['Absteigen', 'im Stand: weiter zu Fuss. «Velo nehmen» erscheint bei jedem Velo und Veloständer'], JETPACK, ['🔔', 'klingeln'], ['Karte', 'antippen öffnet sie gross'], ['☰', 'Ansicht, Blick zurück, Tageszeit, Jahreszeit, Schnee, Nebel, Ton, zurück auf die Strasse, Anzeigen weg']];

/** What the action key would do now, as a picture on its button. */
const DOES: Record<string, string> = { Absteigen: '🚶', 'Velo nehmen': '🚲', 'Jetpack nehmen': '🚀', Abheben: '🚀', Weiterfliegen: '🚀', Heimfliegen: '🏠', 'Jetpack zurückgeben': '🏠' };

export class Ui {
  readonly found = foundBefore();
  readonly atlas: Atlas; private heading = 0;
  private toastTimer = 0; private freeTimer = 0;
  private bubbles: { el: HTMLElement; at: THREE.Vector3; left: number }[] = [];
  private mini = $<HTMLCanvasElement>('mini').getContext('2d')!;

  constructor(private world: World, root: string) {
    this.atlas = new Atlas(world, root);
    this.keys(); onSwitch(() => { this.keys(); this.menu(false); });
    for (const b of document.querySelectorAll<HTMLElement>('[data-close]')) b.onclick = () => b.closest('dialog')!.close();
    press($('menu'), () => { if (document.body.classList.contains('bare')) document.body.classList.remove('bare'); else this.menu(!!$('more').hidden); });
    addEventListener('pointerdown', e => { if (!(e.target as Element).closest('#more, #menu')) this.menu(false); });
    this.count();
  }

  private keys() {
    $('keys').replaceChildren(...(touching() ? TOUCH : KEYS).map(([k, t]) => this.air ? [SKY[k] ?? k, AIR[k] ?? t] : this.foot ? [k, FOOT[k] ?? t] : [k, t]).map(([k, t]) => { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = t; d.append(a, b); return d; }));
  }

  private foot = false; private air = false; private idle = 0; private shown = ''; private can = 'Absteigen';
  /** Texts and buttons for riding or for walking. */
  state(s: State) {
    this.foot = s !== 'ride'; this.air = s === 'fly'; document.body.classList.toggle('fly', this.air); this.idle = 0; document.body.classList.toggle('foot', this.foot); this.keys();
    $('ways').textContent = this.air ? 'So fliegst du' : this.foot ? 'So gehst du' : 'So fährst du';
  }

  /** What the action key does here, as a button for the thumb or a hint with the key. Riding it shows up only when the bike stands or nearly so, with keys after a while. */
  offer(o: Offer | null, riding: boolean, speed: number, dt: number) {
    const can = o?.text ?? ''; if (can !== this.can) { this.can = can; const b = $<HTMLButtonElement>('step'); b.disabled = !can; if (can) { b.textContent = DOES[can] ?? '👉'; b.title = `${can} (E)`; } }
    const slow = Math.abs(speed) < (this.idle > 0 ? 2.4 : 1.2); this.idle = riding && !slow ? 0 : this.idle + dt; const text = o && (!riding || slow && (touching() ? this.idle > 0.15 : this.idle > 2.5 && this.idle < 9)) ? o.text : '';
    if (text === this.shown) return; this.shown = text; $('act').hidden = $('offer').hidden = !text; if (text) { $('act').textContent = text; $('offerText').textContent = text; }
  }

  private second = '';
  /** Clock of the jetpack in seconds, below 0 without one, and metres above the ground. */
  flight(left: number, height: number, auto: boolean) {
    const s = Math.ceil(left), text = left < 0 ? '' : auto && s < 300 ? 'Heimflug' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, high = height > 1 ? `${Math.round(height)} m hoch` : '', all = text + high; if (all === this.second) return; this.second = all;
    document.body.classList.toggle('pack', !!text); $('clock').hidden = !text; $('clock').classList.toggle('late', s <= 60); $('clock').classList.toggle('last', s <= 10); $('time').textContent = text; $('high').textContent = high;
  }

  /** The small functions of the touch controls. */
  menu(open: boolean) { $('more').hidden = !open; $('menu').setAttribute('aria-expanded', String(open)); }

  /** Touch: a button for the way out as long as the bike is stuck, and a little longer. */
  stuck() {
    this.toast('Festgefahren?', touching() ? '' : 'Mit R geht es zurück auf die Strasse.', 2); if (!touching()) return;
    $('free').hidden = false; clearTimeout(this.freeTimer); this.freeTimer = window.setTimeout(() => { $('free').hidden = true; }, 4000);
  }

  private marks(g: CanvasRenderingContext2D, size: number) {
    for (const [name, , x, , z] of this.world.data.finds) {
      g.beginPath(); g.arc(x, z, size, 0, 7); g.fillStyle = this.found.has(name) ? '#3b7d4f' : '#e9b22d'; g.fill();
      g.lineWidth = size / 4; g.strokeStyle = '#1d292d'; g.stroke();
    }
  }

  /** Golden firs found, and all there are. */
  get firs(): [found: number, all: number] { const all = this.world.data.finds.length; return [all - this.open(), all]; }
  private count() { $('count').textContent = `🌲 ${this.firs.join(' / ')}`; }

  /** 2: that was the last one of all, 1: the last one of the first round. */
  collect(name: string, text: string): number {
    this.found.add(name); this.save(); this.count();
    const open = this.open(), first = this.open(false), tour = this.world.data.finds.find(f => f[0] === name)?.[5];
    if (!open) this.toast(name, 'Das war die letzte goldene Tanne. Olten und Trimbach gehören dir! ' + (golden() ? 'Dein Velo bleibt golden.' : 'Dafür wird dein Velo golden, für immer.'), 8);
    else if (!first && !tour) this.toast(name, `Die Stadtrunde ist komplett, Olten gehört dir! Auf der grossen Runde ${open > 1 ? `warten noch ${open} Tannen` : 'wartet noch eine Tanne'}.`, 8);
    else this.toast(name, text, 5.5);
    return !open ? 2 : !first && !tour ? 1 : 0;
  }
  /** Finds still to be made: of the first round (false), of the great tour (true), or of both. Stored names that no longer exist do not count. */
  open(tour?: boolean) { return this.world.data.finds.filter(f => !this.found.has(f[0]) && (tour === undefined || !!f[5] === tour)).length; }
  reset() { this.found.clear(); this.save(); this.count(); }
  private save() { try { localStorage.setItem(STORE, JSON.stringify([...this.found])); } catch { /* private mode: finds last for this visit */ } }

  /** Hears every note as well, for whoever does not see the page. */
  onToast: ((title: string, text: string, seconds: number) => void) | null = null;
  toast(title: string, text: string, seconds = 3) {
    this.onToast?.(title, text, seconds);
    const t = $('toast'), b = document.createElement('b'); b.textContent = title;
    t.replaceChildren(b, text); t.classList.add('on');
    clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => t.classList.remove('on'), seconds * 1000);
  }

  bubble(text: string, at: THREE.Vector3) {
    const el = document.createElement('span'); el.textContent = text; $('bubbles').append(el);
    this.bubbles.push({ el, at, left: 2.2 });
  }

  openHelp() {
    for (const [id, tour] of [['finds', false], ['tour', true]] as const) {
      const of = this.world.data.finds.filter(f => !!f[5] === tour); $(id + 'Count').textContent = `${of.length - this.open(tour)} / ${of.length}`;
      $(id).replaceChildren(...of.map(([n]) => { const li = document.createElement('li'); li.textContent = (this.found.has(n) ? '🌲 ' : '') + n; if (!this.found.has(n)) li.className = 'open'; return li; }));
    }
    $<HTMLDialogElement>('help').showModal(); if (touching()) $('help').scrollTop = 0;
  }

  /** Takes a message away before its time. */
  hush() { this.onToast?.('', '', 0); clearTimeout(this.toastTimer); $('toast').classList.remove('on'); }

  /** The map with golden firs, bike, names and the player at `p`, for the page and the headset. `keep`: more rectangles that names leave free, in pixels. */
  drawMap(g: CanvasRenderingContext2D, v: View, p: THREE.Vector3, keep: Box[] = []) {
    this.atlas.draw(g, v);
    const { x, z, width: W, height: H, ratio } = v, at = (a: number, b: number): [number, number] => [(a - x) * v.scale + W / 2, (b - z) * v.scale + H / 2], size = (v.scale / ratio < 0.25 ? 5 : 7) * ratio, taken: Box[] = [...keep];
    for (const [, , a, , b] of this.world.data.finds) { const [u, q] = at(a, b); taken.push([u - size, q - size, u + size, q + size]); }
    const [u, q] = at(p.x, p.z), r = 15 * ratio; taken.push([u - r, q - r, u + r, q + r]);
    g.setTransform(v.scale, 0, 0, v.scale, W / 2 - x * v.scale, H / 2 - z * v.scale); this.marks(g, size / v.scale); this.wheels(g, size * 1.1 / v.scale);
    this.atlas.label(g, v, taken);
    g.setTransform(ratio * 0.8, 0, 0, ratio * 0.8, u, q); g.rotate(Math.PI - this.heading); this.pointer(g);
  }

  /** The large map: drag, wheel or two fingers move it, a click jumps there. */
  openMap(p: THREE.Vector3, jump: (x: number, z: number) => void) {
    const c = $<HTMLCanvasElement>('big'), g = c.getContext('2d')!, w = this.world, d = $<HTMLDialogElement>('map'), touch = touching(); c.setAttribute('aria-label', touch ? 'Karte: Tippen bringt dich hin' : 'Karte: Pfeiltasten verschieben, Plus und Minus vergrössern und verkleinern, Enter bringt dich zum Kreuz in der Mitte');
    $('mapHint').textContent = touch ? 'Tippen bringt dich hin. Ziehen verschiebt, zwei Finger vergrössern.' : 'Klick auf die Karte, und du stehst dort. Ziehen verschiebt, das Mausrad vergrössert.';
    d.showModal(); c.focus();
    // All in pixels of the page; only the canvas itself is finer.
    let x = p.x, z = p.z, scale = 1, waiting = false, cross = false;
    const wide = () => c.clientWidth, high = () => c.clientHeight, whole = () => Math.min(wide() / (w.maxX - w.minX), high() / (w.maxZ - w.minZ)), most = 4;
    const draw = () => {
      waiting = false; if (!d.open) return;
      const ratio = Math.min(devicePixelRatio, 2), W = Math.round(wide() * ratio), H = Math.round(high() * ratio); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const v: View = { x, z, scale: scale * ratio, width: W, height: H, ratio };
      const bar = [2000, 1000, 500, 200, 100, 50].find(m => m * scale < 110) ?? 50, foot = H - 14 * ratio;
      this.drawMap(g, v, p, [[0, H - 40 * ratio, bar * v.scale + 28 * ratio, H]]); // the scale bar stays free
      g.setTransform(ratio, 0, 0, ratio, 0, 0); g.lineCap = 'butt'; g.lineWidth = 2; g.strokeStyle = g.fillStyle = '#1d292d'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = '600 12px "Avenir Next", "Segoe UI", system-ui, sans-serif';
      const y = foot / ratio; g.beginPath(); g.moveTo(14, y - 5); g.lineTo(14, y); g.lineTo(14 + bar * scale, y); g.lineTo(14 + bar * scale, y - 5); g.stroke(); g.fillText(bar >= 1000 ? `${bar / 1000} km` : `${bar} m`, 18, y - 6);
      if (cross) { g.lineWidth = 2.5; g.strokeStyle = '#c4252d'; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(wide() / 2 + a * 5, high() / 2 + b * 5); g.lineTo(wide() / 2 + a * 17, high() / 2 + b * 17); } g.stroke(); }
    };
    const later = () => { if (!waiting) { waiting = true; requestAnimationFrame(draw); } };
    const keep = () => {
      scale = Math.min(most, Math.max(Math.min(whole(), 0.2), scale)); // the map stays in the window
      const a = wide() / 2 / scale, b = high() / 2 / scale, hold = (v: number, lo: number, hi: number, half: number) => hi - lo < 2 * half ? (lo + hi) / 2 : Math.min(hi - half, Math.max(lo + half, v));
      x = hold(x, w.minX, w.maxX, a); z = hold(z, w.minZ, w.maxZ, b); later();
    };
    /** Nearer or further, with the place at (u, v) staying where it is. */
    const zoom = (by: number, u = wide() / 2, v = high() / 2) => {
      const next = Math.min(most, Math.max(Math.min(whole(), 0.2), scale * by)), f = 1 / scale - 1 / next;
      x += (u - wide() / 2) * f; z += (v - high() / 2) * f; scale = next; keep();
    };
    const me = () => { x = p.x; z = p.z; scale = Math.max(scale, 0.8); keep(); };
    // All of it where the names can still be read, otherwise the surroundings.
    scale = whole() < 0.08 ? 0.22 : whole(); keep(); draw();
    this.atlas.show(later);
    const go = (u: number, v: number) => { const a = x + (u - wide() / 2) / scale, b = z + (v - high() / 2) / scale; d.close(); jump(a, b); }; // closed it has no size
    const fingers = new Map<number, [number, number]>(); let moved = 0;
    const spot = (e: MouseEvent): [number, number] => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.ontouchstart = e => e.preventDefault(); // no late click on what lies under the closed map
    c.onpointerdown = e => { if (e.button) return; c.setPointerCapture(e.pointerId); if (!fingers.size) moved = 0; else moved = 99; fingers.set(e.pointerId, spot(e)); };
    c.onpointermove = e => {
      const old = fingers.get(e.pointerId); if (!old) return;
      const now = spot(e), other = [...fingers].find(([id]) => id !== e.pointerId)?.[1]; moved = Math.max(moved, Math.hypot(now[0] - old[0], now[1] - old[1]));
      if (moved < (touch ? 10 : 5)) return; // a click with an unsteady hand; the way so far is made up for below
      fingers.set(e.pointerId, now); cross = false; c.classList.add('drag');
      if (other) zoom(Math.max(0.5, Math.min(2, Math.hypot(now[0] - other[0], now[1] - other[1]) / Math.max(20, Math.hypot(old[0] - other[0], old[1] - other[1])))), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
      const share = other ? 0.5 : 1; x -= (now[0] - old[0]) / scale * share; z -= (now[1] - old[1]) / scale * share; keep();
    };
    c.onpointerup = e => { const had = fingers.delete(e.pointerId); if (!fingers.size) c.classList.remove('drag'); if (had && !fingers.size && moved < (touch ? 10 : 5)) go(...spot(e)); };
    c.onpointercancel = e => { fingers.delete(e.pointerId); moved = 99; c.classList.remove('drag'); };
    c.onwheel = e => { e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 20 : e.deltaY)) * (e.ctrlKey ? 0.012 : 0.004)), ...spot(e)); };
    for (const b of document.querySelectorAll<HTMLElement>('[data-zoom]')) b.onclick = () => { if (b.dataset.zoom === 'me') me(); else zoom(b.dataset.zoom === 'in' ? 1.7 : 1 / 1.7); };
    d.onkeydown = e => {
      if (e.code === 'KeyM' && !e.repeat) { d.close(); return; }
      const step = 70 / scale, way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.code];
      if (way) { cross = true; x += way[0] * step; z += way[1] * step; keep(); }
      else if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4);
      else if (e.code === 'Enter' && e.target === c) go(wide() / 2, high() / 2);
      else return;
      e.preventDefault();
    };
    const watch = new ResizeObserver(() => { if (d.open) keep(); }); watch.observe(c);
    d.onclose = () => { watch.disconnect(); this.atlas.hide(); };
  }

  /** Where the own bike stands while its owner walks. */
  private bike: THREE.Vector3 | null = null;
  private wheels(g: CanvasRenderingContext2D, size: number) {
    if (!this.bike) return; const { x, z } = this.bike; g.strokeStyle = '#fff'; g.lineWidth = size * 0.9; g.lineCap = 'round';
    for (const color of ['#fff', '#c4252d']) { g.strokeStyle = color; g.beginPath(); for (const s of [-0.8, 0.8]) { g.moveTo(x + s * size + size * 0.55, z); g.arc(x + s * size, z, size * 0.55, 0, 7); } g.stroke(); g.lineWidth = size * 0.35; }
  }

  /** The rider seen from above, upwards. */
  private pointer(g: CanvasRenderingContext2D) {
    g.beginPath(); g.moveTo(0, -20); g.lineTo(13, 14); g.lineTo(0, 7); g.lineTo(-13, 14); g.closePath();
    g.lineJoin = 'miter'; g.fillStyle = '#c4252d'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
  }

  update(dt: number, p: THREE.Vector3, heading: number, speed: number, camera: THREE.PerspectiveCamera, bike: THREE.Vector3 | null = null) {
    this.bike = bike;
    $('speed').textContent = String(Math.round(Math.abs(speed) * 3.6));
    const street = this.world.street(p.x, p.z, p.y), s = $('street'); if (s.textContent !== street) s.textContent = street;
    let best = Infinity, next: World['data']['finds'][number] | null = null;
    for (const f of this.world.data.finds) { const d = Math.hypot(f[2] - p.x, f[4] - p.z); if (!this.found.has(f[0]) && d < best) { best = d; next = f; } }
    $('hint').style.visibility = next ? 'visible' : 'hidden';
    if (next) {
      const a = Math.atan2(next[2] - p.x, next[4] - p.z) - heading;
      $('arrow').style.transform = `rotate(${-a * 180 / Math.PI - 90}deg)`;
      $('hintText').textContent = next[0]; $('hintWay').textContent = best < 995 ? `${Math.round(best / 5) * 5} m` : `${(best / 1000).toFixed(1).replace('.', ',')} km`;
    }
    this.heading = heading;
    const g = this.mini, k = 1.15, turn = heading + Math.PI, s0 = Math.sin(turn), c0 = Math.cos(turn);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#cfd3c6'; g.fillRect(0, 0, 360, 360);
    g.translate(180, 180); g.scale(k, k); g.rotate(turn); g.translate(-p.x, -p.z);
    this.atlas.around(g, p.x, p.z, 160); this.marks(g, 9); this.wheels(g, 9);
    // Names stay upright.
    g.setTransform(1, 0, 0, 1, 0, 0); g.font = '600 21px "Avenir Next", "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#f7f3e8e0'; g.fillStyle = '#465a3f';
    for (const [name, kind, x, z] of this.world.data.map?.names ?? []) {
      const dx = (x - p.x) * k, dz = (z - p.z) * k, u = dx * c0 - dz * s0, q = dx * s0 + dz * c0; if (kind === 'town' || Math.hypot(u, q) > 130) continue;
      g.strokeText(name, 180 + u, 180 + q); g.fillText(name, 180 + u, 180 + q);
    }
    g.setTransform(1, 0, 0, 1, 180, 180); this.pointer(g);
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
