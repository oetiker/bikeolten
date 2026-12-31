/** `?info`: what this device draws, what it takes, and how the last start or ride ended. Everything stays on the device. Also says what happened when the picture is lost. */
import * as THREE from 'three';
import { broken, crash, device, onTrace, restart, trace, type Kind, type Trace } from './device';

const NAMES: Record<Kind, string> = { full: 'voll', phone: 'Telefon', safe: 'einfach' }, MB = 1e6;
export type Groups = [name: string, megabytes: number][];

/** Rough count in MB: vertex data and pictures as they lie on the graphics card. */
export function estimate(groups: [string, THREE.Object3D][], renderer: THREE.WebGLRenderer, sun: { width: number; height: number } | null, arrays: number): Groups {
  const seen = new Set<object>(), out: Groups = [], corners = new Map<string, number>(); let pictures = 0;
  const texture = (t: unknown) => {
    if (!(t instanceof THREE.Texture) || seen.has(t)) return; seen.add(t);
    const i = t.image as { width?: number; height?: number; depth?: number } | null, p = renderer.properties.get(t) as { size?: number }; if (!i) return;
    const size = (i.width ?? 0) * (i.height ?? 0) * (i.depth ?? 1); p.size = Math.max(p.size ?? 0, size); // emptied canvases have no size any more
    pictures += p.size * (t.type === THREE.FloatType ? 16 : t.format === THREE.RedFormat ? 1 : 4) * (t.generateMipmaps ? 4 / 3 : 1);
  };
  const attribute = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined) => {
    if (!a) return 0; const b = a instanceof THREE.InterleavedBufferAttribute ? a.data : a; if (seen.has(b)) return 0; seen.add(b);
    return b.count * (b instanceof THREE.InterleavedBuffer ? b.stride : b.itemSize) * b.array.BYTES_PER_ELEMENT;
  };
  for (const [name, top] of groups) { let sum = 0; top.traverse(o => {
    const { geometry: g, material: m, instanceMatrix, instanceColor } = o as THREE.InstancedMesh;
    if (g && !seen.has(g)) { seen.add(g); sum += attribute(g.index); for (const a of Object.values(g.attributes)) sum += attribute(a as THREE.BufferAttribute); }
    sum += attribute(instanceMatrix) + attribute(instanceColor);
    for (const one of m ? [m].flat() : []) if (!seen.has(one)) { seen.add(one); for (const v of Object.values(one)) texture(v); for (const u of Object.values((renderer.properties.get(one) as { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {})) texture(u?.value); }
  }); corners.set(name, sum); }
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()), px = s.x * s.y;
  for (const [name, bytes] of corners) if (bytes > MB / 10) out.push([name, bytes / MB]);
  // Screen: smoothed four times with depth, and up to three pictures on their way to the display; with the targets of src/post.ts also their results.
  out.push(['Bilder', pictures / MB], ['Schatten', sun ? sun.width * sun.height * 5 / MB : 0], ['Bildschirm', px * (32 + 12 + (device.direct ? 0 : 12)) / MB], ['Weltdaten', arrays / MB]);
  return out;
}

const text = (t: Trace) => [`${new Date(t.when).toLocaleString('de-CH')}, Stufe ${NAMES[t.kind] ?? t.kind}${t.q ? ` (q=${t.q})` : ''}`, `Letzter Schritt: ${t.step}`, t.riding ? `Gefahren: ${t.riding} s, bei ${t.place}` : 'Nicht losgefahren', t.note, ...t.errors.map(e => 'Fehler: ' + e)].filter(Boolean).join('\n');
const button = (label: string, act: () => void) => { const b = document.createElement('button'); b.textContent = label; b.onclick = e => { e.stopPropagation(); act(); b.blur(); }; return b; };

/** The panel; `now` gives the lines about memory and speed. */
export function panel(now: () => string) {
  const box = document.createElement('div'), pre = document.createElement('pre'), row = document.createElement('p'); box.id = 'info'; box.append(pre, row); document.body.append(box);
  // Where the start spent its time, in seconds from the call of the page: on a headset there are no other tools to see it with.
  const times = () => trace.steps.slice(0, trace.steps.findIndex(s => s[1] === 'ready') + 1 || undefined).filter(s => !s[1].startsWith('tile ')).map(([ms, what]) => `${what} ${(ms / 1000).toFixed(1)}`).join(', ');
  const words = () => `Stufe: ${NAMES[device.kind]}, ${trace.screen}\nSchritt: ${trace.step}\nStart: ${times()}${trace.errors.map(e => '\nFehler: ' + e).join('')}\n${now()}\n\nLetzter Abbruch:\n${crash ? text(crash) : 'keiner'}`;
  const draw = () => { pre.textContent = words(); }; onTrace(draw); draw(); setInterval(draw, 1000);
  row.append(button('Kopieren', () => { void navigator.clipboard?.writeText(`${words()}\n\n${trace.agent}\n${JSON.stringify(crash ?? trace)}`).catch(() => {}); }), button('Kleiner', () => box.classList.toggle('small')),
    ...(['phone', 'safe'] as const).filter(k => k !== device.kind).map(k => button(`Stufe ${NAMES[k]}`, () => restart(k))));
}

/** On the start page after a start or a ride that was cut off. */
export function told() {
  if (!broken) return;
  const p = document.createElement('p'); p.id = 'told'; p.append(`Beim letzten Mal wurde das Spiel unterbrochen. Es startet jetzt in der Stufe «${NAMES[device.kind]}», die weniger Speicher braucht. `);
  if (device.kind !== 'full') p.append(button('Wieder normale Stufe', () => restart(null)));
  document.getElementById('cover')!.append(p);
}

/** What the headset mode says instead when the picture went during a session: its words, and a link in place of the button when there is no point in trying again. Null: as without glasses. */
type Farewell = () => { words: string; link: HTMLAnchorElement | null } | null;
let farewell: Farewell = () => null;
export const onLost = (f: Farewell) => { farewell = f; };

/** The browser has taken the graphics memory away. `again` goes on at the same place. */
export function lost(again: (level: Kind | null) => void) {
  if (document.getElementById('lost')) return;
  const d = document.createElement('dialog'); d.id = 'lost'; d.addEventListener('cancel', e => e.preventDefault());
  const h = document.createElement('h2'), p = document.createElement('p'), row = document.createElement('p'); h.textContent = 'Das Bild ist weg';
  const own = farewell(), simpler = button(device.kind === 'safe' ? 'Weiterfahren' : 'Einfacher weiterfahren', () => again(device.kind === 'full' ? 'phone' : 'safe'));
  p.textContent = own?.words ?? 'Dein Gerät hat dem Spiel den Grafikspeicher weggenommen. Mit weniger Einzelheiten geht es am selben Ort weiter, deine Funde bleiben erhalten.';
  if (own) row.append(own.link ?? simpler); else row.append(simpler, ' ', button('Gleich nochmals', () => again(device.kind)));
  d.append(h, p, row); document.body.append(d); d.showModal();
}
