/** The cloud through which one falls or rises: a layer of the page right above the canvas, below the start page and all dialogs. Only
 * `opacity` and `transform` change, so it costs no picture. Its two layers of puffs are painted once (and again for another colour), from
 * soft radial gradients; the look of #cloud is at the end of src/style.css. */
const { min, max } = Math;
const smooth = (a: number, b: number, x: number) => { const s = min(1, max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };

/** Lit from above, in shadow below: both a little off the colour of the cloud, so that it has a body and is no veil. */
const LIGHT = 'color-mix(in srgb, var(--cloud, #fff) 90%, #fff)', SHADE = 'color-mix(in srgb, var(--cloud, #fff) 80%, #5d7391)';
/** One soft round of `w` by `h` at a place of the screen, moved by dx, dy; all in `U`, so that upright and wide screens get puffs of a like size. */
const U = '(.5vmin + .5vmax)';
const soft = (color: string, w: number, h: number, x: number, y: number, dx: number, dy: number) =>
  `radial-gradient(calc(${w.toFixed(1)} * ${U}) calc(${h.toFixed(1)} * ${U}) at calc(${x.toFixed(1)}% + ${dx.toFixed(1)} * ${U}) calc(${y.toFixed(1)}% + ${dy.toFixed(1)} * ${U}), ${color} 0 18%, color-mix(in srgb, ${color} 75%, transparent) 40%, color-mix(in srgb, ${color} 34%, transparent) 57%, color-mix(in srgb, ${color} 9%, transparent) 68%, transparent 75%)`;

/** Heaps of puffs, one in each field of a grid: lumpy on top, flat below, no two alike; always the same from the same seed. */
function heaps(seed: number, across: number, down: number, size: number): string {
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, all: string[] = [];
  for (let i = 0; i < across * down; i++) {
    const x = (i % across + 0.15 + 0.7 * rand()) / across * 100, y = (Math.floor(i / across) + 0.15 + 0.7 * rand()) / down * 100, R = size * (0.7 + 0.6 * rand());
    // Close together, so that they grow into one another and none stands there as a round of its own.
    for (let k = 0; k < 11; k++) {
      const at = (k + rand()) / 5.5 - 1, r = R * (0.3 + 0.5 * rand()) * (1.2 - 0.5 * at * at), dx = at * R * 1.25, dy = -(1 - at * at) * R * (0.1 + 0.75 * rand());
      // The first of a list lies on top.
      all.push(soft(LIGHT, r * 1.1, r * 0.85, x, y, dx, dy - r * 0.25), soft(SHADE, r * 1.55, r, x, y, dx, dy + r * 0.2));
    }
    // Torn out sideways below it: no heap ends in a clean line.
    for (let k = 0; k < 2; k++) all.push(soft(SHADE, R * (1.8 + rand()), R * (0.45 + 0.3 * rand()), x, y, (k - 0.5 + rand() - 0.5) * R * 2.2, R * (rand() - 0.2) * 0.6));
  }
  return all.join(',');
}

let layer: HTMLDivElement | undefined;
/** The one layer of the page: the one that is there, or a new one, not yet in the page. */
function find(): HTMLDivElement {
  const there = document.getElementById('cloud') as HTMLDivElement | null;
  if (there) return layer = there;
  if (!layer) {
    layer = document.createElement('div'); layer.id = 'cloud'; layer.setAttribute('aria-hidden', 'true'); layer.style.display = 'none';
    layer.innerHTML = '<i></i><i></i><b></b>';
    // Far off many small heaps, close by few large ones.
    const [far, close] = layer.children as HTMLCollectionOf<HTMLElement>;
    far.style.backgroundImage = heaps(11, 4, 4, 8.5); close.style.backgroundImage = heaps(5, 3, 3, 12.5);
  }
  return layer;
}
function put(): HTMLDivElement {
  const el = find();
  if (!el.isConnected) document.getElementById('view')!.after(el);
  return el;
}

export class Cloud {
  /** Makes the layer right after #view, or takes the one that is there. */
  constructor() { put(); }
  /** 0: clear, 1: nothing of the canvas is seen. `near`: how far one is in it, 1 to 4; puffs grow with it. */
  set(much: number, near = 1 + 2 * much) {
    const el = put(), [far, close, plain] = el.children as HTMLCollectionOf<HTMLElement>, puffs = String(smooth(0, 0.6, much));
    el.style.display = much > 0 ? '' : 'none';
    far.style.opacity = close.style.opacity = puffs; plain.style.opacity = String(smooth(0.4, 1, much));
    far.style.transform = `scale(${1 + 0.3 * (near - 1)})`; close.style.transform = `scale(${1 + 1.1 * (near - 1)})`;
  }
  /** CSS colour; white without a call. */
  tint(color: string) { find().style.setProperty('--cloud', color); }
  /** Takes the layer out of the page. A later `set` puts it back. */
  gone() { find().remove(); }
}
