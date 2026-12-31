/** Fetches and unpacks the files of public/world beside the page (format: docs/tiles.md). Everything is handed over, nothing copied. */
import { TILE, type House, type Tile } from './tile';

/** `patience`: seconds after which the request is given up, its connection freed. */
export interface Order { id: number; url: string; town: boolean; patience?: number;
  /** Without the pictures of the ground, but with the packed file. */
  lean?: boolean;
  /** Large pictures with one point for `shrink` x `shrink`. */
  shrink?: number;
  /** Only what the drawing needs out of a file that is here already, one pixel for `coarse` x `coarse`. */
  file?: ArrayBuffer; coarse?: number;
  /** Only a picture to unpack that is here already. */
  blob?: Blob; options?: ImageBitmapOptions }
/** What only the drawing needs: walls and roofs. Phones have it as long as a tile is being built. */
export const SHAPES = ['wallPos', 'wallInfo', 'wallId', 'roofPos', 'roofId'] as const;
/** Pictures of the ground, three planes of the masks in each, and the walls and roofs. */
export type Pictures = Pick<Tile, 'maskA' | 'maskB' | 'aerial' | typeof SHAPES[number]>;
export type Arrays = Record<string, Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Int16Array<ArrayBuffer>>;
export interface TownFile { head: unknown; arrays: Arrays; aerial: ImageBitmap | null }
export type Answer = { id: number; bytes: number; tile?: Tile; town?: TownFile; pictures?: Pictures; bitmap?: ImageBitmap; error?: string };

interface Head { far?: { cols: number }; lists?: number; width?: number; height?: number;  arrays: Record<string, [offset: number, count: number, type: 'u1' | 'u2' | 'i2']>; i: number; j: number; buildings: House[]; objects: Tile['objects']; signs: Tile['signs'] }

const RIM = 8, MASK = 2 * TILE + 2 * RIM, GRID = TILE / 2 + 3;

async function get(url: string, patience?: number) {
  const r = await fetch(url, patience ? { signal: AbortSignal.timeout(patience * 1000) } : undefined);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.arrayBuffer();
}

/** `only`: names of the arrays that are wanted. */
async function unpack(file: ArrayBuffer, only?: string[]) {
  const first = new Uint8Array(file, 0, 2);
  // A server may already have unpacked it.
  const raw = first[0] === 0x1f && first[1] === 0x8b ? await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : file;
  const n = new DataView(raw).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))) as Head, arrays: Arrays = {};
  for (const [name, [offset, count, type]] of Object.entries(head.arrays)) if (!only || only.includes(name)) { // each in a buffer of its own, so that it can be handed over and freed by itself
    const at = 4 + n + offset, part = raw.slice(at, at + count * (type === 'u1' ? 1 : 2));
    arrays[name] = type === 'u1' ? new Uint8Array(part) : type === 'u2' ? new Uint16Array(part) : new Int16Array(part);
  }
  return { head, arrays, bytes: file.byteLength };
}

const picture = (file: Uint8Array<ArrayBuffer> | undefined, width?: number) => file?.length ? createImageBitmap(new Blob([file], { type: file[0] === 0xff ? 'image/jpeg' : 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(width ? { resizeWidth: width, resizeQuality: 'medium' as const } : {}) }) : null;

/** Heights are stored as differences of differences. */
function heights(d: Uint16Array, row = GRID) {
  for (let i = row; i < d.length; i++) d[i] += d[i - row];
  for (let i = 0; i < d.length; i++) if (i % row) d[i] += d[i - 1];
}

/** Three planes side by side as one picture. */
function weave(masks: Uint8Array, first: number, coarse = 1) {
  if (coarse === 2) {
    const side = MASK / 2, out = new Uint8Array(side * side * 4).fill(255);
    for (let p = 0; p < 3; p++) for (let r = 0, o = p; r < side; r++) for (let c = 0; c < side; c++, o += 4) { const k = (first + p) * MASK * MASK + 2 * r * MASK + 2 * c; out[o] = masks[k] + masks[k + 1] + masks[k + MASK] + masks[k + MASK + 1] + 2 >> 2; }
    return out;
  }
  const n = MASK * MASK, out = new Uint32Array(n), a = first * n, b = a + n, c = b + n;
  for (let i = 0; i < n; i++) out[i] = masks[a + i] | masks[b + i] << 8 | masks[c + i] << 16 | 0xff000000;
  return new Uint8Array(out.buffer);
}

async function tile(url: string, patience?: number, lean = false): Promise<{ tile: Tile; bytes: number }> {
  const file = await get(url, patience), { head, arrays, bytes } = await unpack(file), { i, j, buildings, objects, signs } = head, masks = arrays.masks as Uint8Array, plane = MASK * MASK;
  heights(arrays.height as Uint16Array);
  const road = new Uint8Array(TILE * TILE / 2), wet = new Uint8Array(TILE * TILE / 4);
  for (let r = 0; r < 2 * TILE; r++) for (let c = 0; c < 2 * TILE; c++) if (masks[(r + RIM) * MASK + c + RIM] > 127) road[(r * 2 * TILE + c) >> 3] |= 1 << (c & 7);
  const mean = (k: number) => masks[k] + masks[k + 1] + masks[k + MASK] + masks[k + MASK + 1] + 2 >> 2; // as a picture drawn at half its size
  for (let r = 0; r < TILE; r++) for (let c = 0; c < TILE; c++) { const k = (2 * r + RIM) * MASK + 2 * c + RIM; wet[(r * TILE + c) >> 2] |= ((mean(5 * plane + k) > 140 ? 1 : 0) | (mean(4 * plane + k) > 128 ? 2 : 0)) << (c & 3) * 2; }
  const x0 = i * TILE, z0 = j * TILE, rest = arrays as unknown as Pick<Tile, 'height' | 'solid' | 'houseId' | 'wallPos' | 'wallInfo' | 'wallId' | 'roofPos' | 'roofId' | 'trees' | 'treeKind' | 'kerb'>;
  return { bytes, tile: {
    i, j, x0, z0, cx: x0 + TILE / 2, cz: z0 + TILE / 2, buildings, objects, signs, road, wet, maskA: lean ? null : weave(masks, 0), maskB: lean ? null : weave(masks, 3), aerial: lean ? null : await picture(arrays.aerial as Uint8Array<ArrayBuffer>), file: lean ? file : null,
    height: rest.height, solid: rest.solid, houseId: rest.houseId, wallPos: rest.wallPos, wallInfo: rest.wallInfo, wallId: rest.wallId, roofPos: rest.roofPos, roofId: rest.roofId, trees: rest.trees, treeKind: rest.treeKind, kerb: rest.kerb,
  } };
}

async function pictures(file: ArrayBuffer, coarse: number): Promise<{ pictures: Pictures; bytes: number }> {
  const { arrays } = await unpack(file, ['masks', 'aerial', ...SHAPES]), masks = arrays.masks as Uint8Array;
  return { bytes: 0, pictures: { maskA: weave(masks, 0, coarse), maskB: weave(masks, 3, coarse), aerial: await picture(arrays.aerial as Uint8Array<ArrayBuffer>), ...Object.fromEntries(SHAPES.map(k => [k, arrays[k]])) as Pick<Tile, typeof SHAPES[number]> } };
}

/** Pixels of the picture from afar above which phones take it smaller. */
const LARGE = 1e6;

/** The bits for the gloss of the water, one for `f` x `f`, set where half of them are. */
function thin(bits: Uint8Array, width: number, height: number, f: number) {
  const row = Math.ceil(width / 8), w = Math.floor(width / f), h = Math.floor(height / f), wide = Math.ceil(w / 8), out = new Uint8Array(wide * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let n = 0; for (let a = r * f; a < (r + 1) * f; a++) for (let b = c * f; b < (c + 1) * f; b++) n += bits[a * row + (b >> 3)] >> (b & 7) & 1; if (2 * n >= f * f) out[r * wide + (c >> 3)] |= 1 << (c & 7); }
  return out;
}

async function town(url: string, shrink = 1): Promise<{ town: TownFile; bytes: number }> {
  const { head, arrays, bytes } = await unpack(await get(url)), { width = 0, height = 0 } = head, small = shrink > 1 && width * height > LARGE;
  if (small) { arrays.water = thin(arrays.water as Uint8Array, width, height, shrink); head.width = Math.floor(width / shrink); head.height = Math.floor(height / shrink); }
  const aerial = await picture(arrays.farAerial as Uint8Array<ArrayBuffer> | undefined, small ? head.width : undefined);
  delete arrays.farAerial;
  // Since the hills have a file of their own, these are coded like the heights of a tile.
  if (head.lists) heights(arrays.farHeight as Uint16Array, head.far!.cols);
  if (arrays.backHeight && !head.far) heights(arrays.backHeight as Uint16Array, Math.sqrt(arrays.backHeight.length));
  return { town: { head, arrays, aerial }, bytes };
}

self.onmessage = async (e: MessageEvent<Order>) => {
  const { id, url, patience, file, coarse, lean, shrink, blob, options } = e.data;
  let answer: Answer;
  try { answer = { id, ...await (blob ? createImageBitmap(blob, options).then(bitmap => ({ bitmap, bytes: 0 })) : file ? pictures(file, coarse ?? 1) : e.data.town ? town(url, shrink) : tile(url, patience, lean)) }; } catch (error) { answer = { id, bytes: 0, error: String(error) }; }
  const all: Transferable[] = [], collect = (o: object) => { for (const v of Object.values(o)) if (ArrayBuffer.isView(v)) all.push(v.buffer as ArrayBuffer); else if (v instanceof ArrayBuffer) all.push(v); else if (v instanceof ImageBitmap) all.push(v); };
  if (answer.bitmap) all.push(answer.bitmap);
  if (answer.tile) collect(answer.tile);
  if (answer.pictures) collect(answer.pictures);
  if (answer.town) { collect(answer.town); collect(answer.town.arrays); }
  (self as unknown as { postMessage(m: Answer, t: Transferable[]): void }).postMessage(answer, all);
};
