/**
 * The houses and trees of far.bin as plain numbers, one array for every property (format: tools/far.py). Nothing here draws, and nothing is
 * imported: src/far-houses.ts builds the far view from it, and node reads the file with the same code.
 */
export interface FarHead { x0: number; z0: number; cols: number; rows: number; ox: number; oz: number; squares: number; houses: number; width: number; height: number }
/** As TownFile of src/tile-worker.ts hands it over; only read here. */
export interface FarFile { head: unknown; arrays: Record<string, ArrayLike<number>> }

export interface Houses {
  n: number;
  /** Middle, in world metres. */
  x: Float32Array; z: Float32Array;
  /** Half the length along the ridge and half the width across it, metres. The ridge of kind 3 runs across the longer side: there `long` < `wide`. */
  long: Float32Array; wide: Float32Array;
  /** Direction of the ridge in radians, counterclockwise as on the map (z points south). */
  turn: Float32Array;
  /** Metres of the eaves above the coarse ground (World.coarse), and of the ridge above the eaves: 0 for a flat roof. */
  eaves: Float32Array; rise: Float32Array;
  /** 0 flat, 1 gable, 2 hip, 3 gable across. */
  kind: Uint8Array;
  /** 1: a house of the neighbours, outside the communes. */
  beyond: Uint8Array;
  /** Colours as RGB565. Stored for the houses of the communes only; the neighbours get those of some house in them. */
  wall: Uint16Array; roof: Uint16Array;
}

const SQUARE = 128, CELL = 8; // metres: squares of the list of houses, cells of the trees

/** All houses in the order of the file, square by square. */
export function houses({ head, arrays: a }: FarFile): Houses {
  const { ox, oz, squares, houses: n } = head as FarHead, own = a.houseWall.length;
  const out: Houses = {
    n, x: new Float32Array(n), z: new Float32Array(n), long: new Float32Array(n), wide: new Float32Array(n), turn: new Float32Array(n),
    eaves: new Float32Array(n), rise: new Float32Array(n), kind: new Uint8Array(n), beyond: new Uint8Array(n), wall: new Uint16Array(n), roof: new Uint16Array(n),
  };
  for (let q = 0, k = 0, mine = 0; q < a.houseCount.length; q++) for (let left = a.houseCount[q]; left; left--, k++) {
    const kind = a.houseKind[k] & 3, beyond = a.houseKind[k] >> 2 & 1, across = kind === 3, l = a.houseL[k] / 4, w = a.houseW[k] / 4;
    out.x[k] = ox + q % squares * SQUARE + a.houseX[k] / 2; out.z[k] = oz + Math.floor(q / squares) * SQUARE + a.houseZ[k] / 2;
    out.long[k] = across ? w : l; out.wide[k] = across ? l : w;
    // Stored in 256ths of half a turn.
    out.turn[k] = (a.houseTurn[k] / 256 + (across ? 0.5 : 0)) * Math.PI;
    out.eaves[k] = a.houseEaves[k] / 4; out.rise[k] = kind ? a.houseRise[k] / 8 : 0; out.kind[k] = kind; out.beyond[k] = beyond;
    const colour = beyond ? (k * 7919 + 13) % own : mine++;
    out.wall[k] = a.houseWall[colour]; out.roof[k] = a.houseRoof[colour];
  }
  return out;
}

/** Any number from 0 to 1, always the same for a cell. */
const chance = (r: number, c: number, salt: number) => {
  let v = Math.imul(r, 0x27d4eb2d) ^ Math.imul(c, 0x165667b1) ^ Math.imul(salt, 0x2c1b3c6d);
  v = Math.imul(v ^ v >>> 15, 0x2c1b3c6d); v = Math.imul(v ^ v >>> 12, 0x297a2d39);
  return ((v ^ v >>> 15) >>> 0) / 4294967296;
};

/**
 * Trees of the communes: every single tree, and one of `every` cells of wood (each `every`th, row by row; `Infinity`: none). `x`, `z`: world metres;
 * `high`: metres from the ground to the top. The woods of the neighbours are left out.
 */
export function trees(file: FarFile, every: number): Trees {
  const work = treesInPieces(file, every); for (;;) { const { done, value } = work.next(); if (done) return value; }
}
export interface Trees { x: Float32Array; z: Float32Array; high: Float32Array }
/** The same with a break after every 64 rows, for whoever has pictures to draw meanwhile. */
export function* treesInPieces({ head, arrays: a }: FarFile, every: number): Generator<void, Trees> {
  const { x0, z0, cols, rows } = head as FarHead, wide = Math.ceil(cols / 8), x: number[] = [], z: number[] = [], high: number[] = [];
  const bit = (b: ArrayLike<number>, r: number, c: number) => b[r * wide + (c >> 3)] >> (c & 7) & 1;
  for (let r = 0, single = 0, cell = 0; r < rows; r++) { if (r && r % 64 === 0) yield; for (let c = 0; c < cols; c++) {
    if (bit(a.tree, r, c)) { // its place in the cell to 2 m, one of four heights
      const k = a.treeIs[single++];
      x.push(x0 + c * CELL + (k >> 2 & 3) * 2 + 1); z.push(z0 + r * CELL + (k >> 4 & 3) * 2 + 1); high.push(7 + (k & 3) * 4);
    } else if (bit(a.wood, r, c) && ++cell % every === 0) { // anywhere in the cell, about as high as the wood around it (squares of 64 m)
      x.push(x0 + (c + chance(r, c, 1)) * CELL); z.push(z0 + (r + chance(r, c, 2)) * CELL);
      high.push((a.tall[(r >> 3) * wide + (c >> 3)] || 15) * (0.72 + chance(r, c, 3) * 0.45));
    }
  } }
  return { x: Float32Array.from(x), z: Float32Array.from(z), high: Float32Array.from(high) };
}
