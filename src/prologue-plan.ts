/** Places and measures of the table of src/prologue.ts that are in files which come too late for it. Nothing here draws; tools/start/test/prologue-plan.test.mjs compares it with those files. */

/** Corner of map.webp with the smallest x and z, and metres a pixel of the picture in full size; as `box` in town.bin. */
export const MAP = { x: -3816, z: -3976, step: 2 };
/** Sides of that picture, pixels. */
export const WIDE = 2896, HIGH = 4242;

/** A block with a roof: middle, half the length along the ridge and half the width, degrees counterclockwise; metres above the ground: foot, eaves, and the ridge above the eaves; colours of walls and roof. */
export type Block = [x: number, z: number, long: number, wide: number, turn: number, foot: number, eaves: number, rise: number, wall: number, roof: number];

const STONE = 0xd8d1c0, ROAD = 0xf4f0e4, TRACK = 0xb7afa2;
/** Bridges over the Aare, which the map leaves out: decks of town.bin about as high above the water as they are. The covered one is the Alte Brücke. */
export const BRIDGES: Block[] = [
  [93.2, -186.1, 55.7, 12, -6.9, 6.2, 8.6, 0, STONE, ROAD],
  [54.5, 101.6, 48.1, 3.8, -16.9, 4.6, 6.6, 0, STONE, ROAD], [46.3, 100.4, 42.4, 5.2, -16.9, 6.6, 9, 4.7, 0x9b7d5c, 0xa9674a],
  [95.9, 408.2, 72.6, 5.3, 39.7, 8, 10.4, 0, STONE, TRACK], [89.2, 439.3, 46.7, 2.9, 28, 4.4, 6, 0, STONE, ROAD],
  [108, 532.1, 49.5, 8.3, 8.7, 4.8, 6.8, 0, STONE, ROAD],
  [207.3, -869.8, 48.9, 4.7, -13.9, 6.8, 9, 0, STONE, ROAD],
  [813.8, -1867.7, 58.4, 2.6, 139.4, 9.6, 12, 0, STONE, TRACK], [926.6, -1978.3, 82.9, 5.2, 104.1, 9.6, 12, 0, STONE, TRACK], [1107.3, -1961.8, 52.2, 7, 17.1, 4.6, 7, 0, STONE, ROAD],
];

/**
 * Churches whose tiles are often not loaded at the start, as one or two blocks. The tiles have the real shape, which is taken as soon as the
 * building with this name is in one of them.
 */
export const CHURCHES: Record<string, Block[]> = {
  'church-marien': [[685.1, 259.2, 22, 8.9, 56, 0, 14.4, 1, 0xf0efea, 0x8a847a]],
  'church-marien-tower': [[672, 239.2, 2.4, 2.4, 157, 0, 41, 0, 0xf0efea, 0x8a847a]],
  'church-frieden': [[764.5, 368.5, 15.9, 7, 165, 0, 8, 9, 0xdde2da, 0x6f5f56], [752.2, 366.2, 3.4, 3.4, 133, 0, 45, 0, 0xdde2da, 0x6f5f56]],
  'church-mauritius': [[-705.5, -1443.8, 18.5, 6.5, 62, 0, 9.5, 7, 0xd6cec3, 0x8a6a56], [-714, -1434.4, 3.1, 3.1, 64, 0, 22, 5, 0xd6cec3, 0x8a6a56]],
  'church-reformed': [[-207.9, -1375.9, 17.7, 10.4, 72, 0, 5, 7, 0xefeae0, 0x9c6248], [-217.9, -1367.4, 3.1, 3.1, 72, 0, 25, 1, 0xefeae0, 0x9c6248]],
};
