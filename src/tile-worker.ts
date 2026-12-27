/** Fetches and unpacks the files of public/world beside the page (format: docs/tiles.md). Everything is handed over, nothing copied. */
import { TILE, type House, type Tile } from './tile';

/** `patience`: seconds after which the request is given up, its connection freed. */
export interface Order { id: number; url: string; town: boolean; patience?: number;
  /** Without the pictures of the ground, but with the packed file. */
  lean?: boolean;
  /** Only the pictures of the ground out of a file that is here already, one pixel for `coarse` x `coarse`. */
  file?: ArrayBuffer; coarse?: number }
/** Pictures of the ground, three planes of the masks in each. */
export type Pictures = Pick<Tile, 'maskA' | 'maskB' | 'aerial'>;
export type Arrays = Record<string, Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Int16Array<ArrayBuffer>>;
export interface TownFile { head: unknown; arrays: Arrays; aerial: ImageBitmap | null }
export type Answer = { id: number; bytes: number; tile?: Tile; town?: TownFile; pictures?: Pictures; error?: string };

interface Head { arrays: Record<string, [offset: number, count: number, type: 'u1' | 'u2' | 'i2']>; i: number; j: number; buildings: House[]; objects: Tile['objects']; signs: Tile['signs'] }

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

const picture = (file: Uint8Array<ArrayBuffer> | undefined) => file?.length ? createImageBitmap(new Blob([file], { type: file[0] === 0xff ? 'image/jpeg' : 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }) : null;

/** Heights are stored as differences of differences. */
function heights(d: Uint16Array) {
  for (let i = GRID; i < d.length; i++) d[i] += d[i - GRID];
  for (let i = 0; i < d.length; i++) if (i % GRID) d[i] += d[i - 1];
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
  const road = new Uint8Array(4 * TILE * TILE), wet = new Uint8Array(TILE * TILE);
  for (let r = 0; r < 2 * TILE; r++) for (let c = 0; c < 2 * TILE; c++) road[r * 2 * TILE + c] = masks[(r + RIM) * MASK + c + RIM] > 127 ? 1 : 0;
  const mean = (k: number) => masks[k] + masks[k + 1] + masks[k + MASK] + masks[k + MASK + 1] + 2 >> 2; // as a picture drawn at half its size
  for (let r = 0; r < TILE; r++) for (let c = 0; c < TILE; c++) { const k = (2 * r + RIM) * MASK + 2 * c + RIM; wet[r * TILE + c] = (mean(5 * plane + k) > 140 ? 1 : 0) | (mean(4 * plane + k) > 128 ? 2 : 0); }
  const x0 = i * TILE, z0 = j * TILE, rest = arrays as unknown as Pick<Tile, 'height' | 'solid' | 'houseId' | 'wallPos' | 'wallInfo' | 'wallId' | 'roofPos' | 'roofId' | 'trees' | 'treeKind' | 'kerb'>;
  return { bytes, tile: {
    i, j, x0, z0, cx: x0 + TILE / 2, cz: z0 + TILE / 2, buildings, objects, signs, road, wet, maskA: lean ? null : weave(masks, 0), maskB: lean ? null : weave(masks, 3), aerial: lean ? null : await picture(arrays.aerial as Uint8Array<ArrayBuffer>), file: lean ? file : null,
    height: rest.height, solid: rest.solid, houseId: rest.houseId, wallPos: rest.wallPos, wallInfo: rest.wallInfo, wallId: rest.wallId, roofPos: rest.roofPos, roofId: rest.roofId, trees: rest.trees, treeKind: rest.treeKind, kerb: rest.kerb,
  } };
}

async function pictures(file: ArrayBuffer, coarse: number): Promise<{ pictures: Pictures; bytes: number }> {
  const { arrays } = await unpack(file, ['masks', 'aerial']), masks = arrays.masks as Uint8Array;
  return { bytes: 0, pictures: { maskA: weave(masks, 0, coarse), maskB: weave(masks, 3, coarse), aerial: await picture(arrays.aerial as Uint8Array<ArrayBuffer>) } };
}

async function town(url: string): Promise<{ town: TownFile; bytes: number }> {
  const { head, arrays, bytes } = await unpack(await get(url)), aerial = await picture(arrays.farAerial as Uint8Array<ArrayBuffer> | undefined);
  delete arrays.farAerial;
  return { town: { head, arrays, aerial }, bytes };
}

self.onmessage = async (e: MessageEvent<Order>) => {
  const { id, url, patience, file, coarse, lean } = e.data;
  let answer: Answer;
  try { answer = { id, ...await (file ? pictures(file, coarse ?? 1) : e.data.town ? town(url) : tile(url, patience, lean)) }; } catch (error) { answer = { id, bytes: 0, error: String(error) }; }
  const all: Transferable[] = [], collect = (o: object) => { for (const v of Object.values(o)) if (ArrayBuffer.isView(v)) all.push(v.buffer as ArrayBuffer); else if (v instanceof ArrayBuffer) all.push(v); else if (v instanceof ImageBitmap) all.push(v); };
  if (answer.tile) collect(answer.tile);
  if (answer.pictures) collect(answer.pictures);
  if (answer.town) { collect(answer.town); collect(answer.town.arrays); }
  (self as unknown as { postMessage(m: Answer, t: Transferable[]): void }).postMessage(answer, all);
};
