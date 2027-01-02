/** One square of the town as it comes from public/world/t; the format is described in docs/tiles.md. */
import type { Pavement } from './pavement';
import type { Look } from './world';

export const TILE = 256;
/** Kind of a shrub and of a tree cut flat in `treeKind`; the same numbers as SHRUB and FLAT_TREE in src/plants.ts, for files that do not draw. */
export const SHRUB_KIND = 4, FLAT_KIND = 5;
/** `special`: name of a building that src/town-buildings.ts draws. */
export type House = [wall: number, roof: number, style: number, front: number, look?: Look | null, special?: string];

/** Unpacked, ready for the main thread. */
export interface Tile {
  i: number; j: number;
  /** Corner with the smallest x and z, and the middle. Houses, trees and kerbs are stored from the middle. */
  x0: number; z0: number; cx: number; cz: number;
  buildings: House[];
  objects: Record<string, number[][]>;
  signs: [trade: string, x: number, y: number, z: number, angle: number][];
  /** 131 x 131, cm above base, one cell of rim before and two behind. */
  height: Uint16Array<ArrayBuffer>;
  /** 512 x 512 bits. */
  solid: Uint8Array<ArrayBuffer>;
  /** 256 x 256, four square metres a byte, the first in the lowest bits: 1 water, 2 cobbles. */
  wet: Uint8Array<ArrayBuffer>;
  /** 512 x 512 bits, set where there is asphalt. */
  road: Uint8Array<ArrayBuffer>;
  /** 528 x 528 RGBA each: road, paved, green, - and ballast, sett, water, -. Freed after the upload. */
  maskA: Uint8Array<ArrayBuffer> | null; maskB: Uint8Array<ArrayBuffer> | null;
  aerial: ImageBitmap | null;
  /** Phones: the file as it came, from which the pictures of the ground are unpacked anew every time the tile is drawn. */
  file: ArrayBuffer | null;
  houseId: Uint16Array<ArrayBuffer>;
  wallPos: Int16Array<ArrayBuffer>; wallInfo: Uint16Array<ArrayBuffer>; wallId: Uint16Array<ArrayBuffer>;
  roofPos: Int16Array<ArrayBuffer>; roofId: Uint16Array<ArrayBuffer>;
  trees: Int16Array<ArrayBuffer>; treeKind: Uint8Array<ArrayBuffer>;
  kerb: Int16Array<ArrayBuffer>;
  /** The raised pavements on the ground and, where there are any, on the decks of bridges: made when the tile comes to the world. */
  pavement?: Pavement; decking?: Pavement;
}

/** A part of the picture that comes and goes with the tiles. */
export interface Layer {
  /** Builds the part for one tile. Yields after every piece of about 2 ms; the loader goes on in the next frame. */
  attach(tile: Tile): Generator<void>;
  /** Takes it away and frees the graphics memory. Also called when `attach` was not finished. */
  detach(tile: Tile): void;
}
