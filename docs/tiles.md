# World files in tiles

`tools/build_world.py` computes the world in one piece and `tools/tiles.py` cuts it at the very end, so that there are no seams to mend. The game loads
`public/world/town.bin` once, `public/world/t/<i>_<j>.bin` around the rider, and without waiting for them `public/world/hills.bin` with the hills around and
`public/world/far.bin` with the town as it looks from afar.

**Grid.** A tile is 256 x 256 m, `i = floor(x / 256)`, `j = floor(z / 256)`, x east and z south of ORIGIN as everywhere. Its corner is (256 i, 256 j), its centre
C = (256 i + 128, 256 j + 128). The box of the world need not be a multiple of 256: outside it a tile is filled (heights from the nearest cell, solid 1, masks 0),
nothing is drawn there and `blocked` is true.

**Container** (both kinds of file): gzip of `u4 n`, `n` bytes of JSON (UTF-8, padded with spaces so that 4 + n is a multiple of 4), then the arrays, each starting at
a multiple of 4. `head.arrays[name] = [offset after the JSON, count, 'u1' | 'u2' | 'i2']`, little endian. A web server may already have unpacked it: check 1f 8b.

**town.bin**: head = the fields of the former city.json (`base`, `step`, `mask`, `back`, `roads`, `rails`, `bridges`, `decks`, `tunnels`, `finds`, `castle`; all absolute
coordinates) without `objects`, `signs`, `buildings`, plus
- `box: [minX, minZ, maxX, maxZ]` of the world, `core: [minX, minZ, maxX, maxZ]` the area of the first version (-856, -728, 784, 816)
- `first: [[i, j], ...]`: tiles under and within 45 m of the houses with detailed fronts and of the marked buildings (`special`). The game builds these once, for the whole town, so it
  needs their tiles before the start wherever it begins. A new front or marked building far out costs 60 to 180 kB a tile there
- `tile: 256`, `tiles: [[i, j], ...]` all that exist, `houses`: number of houses
- `far: {x0, z0, cols, rows, step: 16}`: coarse surface over the box, samples at cell centres; array `farHeight` u2 in cm above base, coded like `height` of a tile
- `lists: 2` and array `lists` u1: every list of eight numbers or more in the head is taken out and stands there; in its place is the text `~count/stride/scale`, in the order of the JSON.
  Whole numbers (value x scale), each column of the stride by itself, as differences of differences, sign in the lowest bit, seven bits a byte, the lowest first. Read by src/lists.ts
  and `lengthen` in tools/tiles.py; both give exactly the numbers that went in. A town.bin without `lists` (with `backHeight` and `backColor` in it) is still read.
- `map: {file, step, names, under}`, and where the world reaches beyond the communes `border` (as surveyed) and `edge` (where the bike stops: 10 m further, more where a street
  runs along the border), rings [x, z, ...]: added by `tools/town_map.py`, which also writes `map.webp`. All are optional: without them the box is the edge and the map is
  painted from the loaded tiles.

- arrays `rim` (i2) and `rimAt` (u2): for every tile, in the order of `tiles`, the kerbs of its neighbours within 9 m of it, coded like `kerb` below and in the tile's own coordinates; `rimAt` is the number
  of points of each tile. A pavement reaches over the border of a tile, and its neighbour may come later. Made by `kerb_rims` in `tools/tiles.py`, also with every packing anew. Without them pavements end at the border.

**hills.bin**: arrays `backHeight` (n x n, coded like `height`), `backColor`. **To pack an older or changed world anew:** `.venv/bin/python tools/tiles.py <world folder>` (seconds; tiles stay as they are).
Other tools read and write both files with `read_town` and `write_town`.

**far.bin** (tools/far.py, also on its own: `far.py <world folder>` makes it anew from the finished files, 40 s): head = `x0`, `z0`, `cols`, `rows` (grid of 8 m over the extent
of `far`), `width`, `height` (picture of 4 m), `ox`, `oz`, `squares`, `houses`. Bits are packed row by row, lowest bit first. The game starts without waiting for it and also runs without it.
| array | type | content |
|---|---|---|
| `farAerial` | u1 | WebP at 4 m: the finished colour of the ground (mixtures of src/ground.ts, streets, decks, water painted in), not a photo; blurred and dark below woods |
| `water` | u1 | bits at 4 m, for the gloss |
| `wood`, `wild` | u1 | bits at 8 m: closed wood of the world; trees beyond the communes, guessed from dark green in the aerial image |
| `tall` | u1 | mean height of the wood in m, squares of 64 m |
| `tree`, `treeIs` | u1 | bits at 8 m: a single tree, the highest there; for each of them in this order height class (0-3: 7, 11, 15, 19 m) + 4 x + 16 z, x and z in 2 m within the square |
| `houseCount` | u1 | houses in each square of 128 m from `ox`, `oz`, `squares` in a row; the arrays below follow this order |
| `houseX`, `houseZ`, `houseL`, `houseW`, `houseTurn` | u1 | middle in 0.5 m within the square, half length and half width in 0.25 m, angle in 1/256 of 180 degrees |
| `houseEaves`, `houseRise`, `houseKind` | u1 | eaves in 0.25 m above `World.coarse`, ridge in 0.125 m above the eaves, 0 flat, 1 gable, 2 hip, 3 gable across, + 4 a neighbour's house that no tile has |
| `houseWall`, `houseRoof` | u2 | colours as 5-6-5 bits, only for houses without the 4; the others borrow one |

**Tile**: head = `i`, `j`, `buildings` [[wall, roof, style, front, look?], ...] of this tile, `objects` {kind: [[x, y, z, ...], ...]} and `signs` in absolute coordinates. `parking`: [x, 0, z, heading, code], see `tools/parking.py`.
| array | type | content |
|---|---|---|
| `height` | u2 | 131 x 131, cm above base. Sample (r, c) sits at x = 256 i + (c - 1 + 0.5) * 2, z likewise: one cell of the neighbours before, two behind. Coded: first `d = h - left neighbour`, then `d - d above`, modulo 65536; the reader sums up |
| `masks` | u1 | 6 planes of 528 x 528 at 0.5 m, 8 pixels of rim on every side: road, paved, green (former ground-a.png), ballast, sett, water (ground-b.png) |
| `solid` | u1 | 512 x 512 bits, 64 bytes a row, lowest bit first |
| `aerial` | u1 | JPEG 136 x 136 at 2 m, 4 pixels of rim |
| `houseId` | u2 | number of each house of `buildings` in the whole town. Colours and shutters depend on it, `look[7].of` refers to it |
| `wallPos` | i2 | x, y, z in 0.05 m; x and z from C, y above base |
| `wallInfo` | u2 | as before, 4 per corner |
| `wallId` | u2 | index into this tile's `buildings`, bit 15 as before |
| `roofPos`, `roofId` | i2, u2 | likewise |
| `trees` | i2 | x, y, z in 0.05 m from C / base, height in cm (without the sign) |
| `treeKind` | u1 | kind as in src/plants.ts, decided by the rules that were in src/nature.ts `kind()` |
| `kerb` | i2 | x, z in 1/32 m from C, height in cm above base (this one read without a sign: up to 655 m), lift in mm; + 1000 starts a line, + 2000 is a point of a neighbour tile that is needed for the angle only: no kerb from or to it. Lines are split at the tile border |

A house belongs to the tile of the middle of its corners' bounding box, a tree, lamp or sign to the tile of its point. Order inside a tile is the order of the whole town.

## In the game
- `World` (src/world.ts) keeps its questions `terrain, deck, surface, blocked, inWater, cobbled, street, nearestRoad, inside, level` with absolute coordinates. Where no tile is
  loaded: terrain from `far`, `blocked` true. New: `asphalt(x, z)`, `ready(x, z)`, `tile(x, z)`. `inside` asks for the box, `rideable` for the border too (src/border.ts).
- Raised pavements: `World.pave` gives every tile that comes a `Pavement` (src/pavement.ts), a second sheet over the grid of heights whose edge is the kerb line itself, and lifts lamps, trees, signs and the like that
  stand on it. `terrain`, `deck` and `surface` contain it; `surveyed` does not; `raise` and `kerbstep` say how much it is.
- `Tile` (src/tile.ts) is the unpacked file: typed arrays, `cx`, `cz` (= C), `x0`, `z0` (corner).
- `Tiles` (src/tiles.ts) fetches (src/tile-worker.ts unpacks), decides what is needed, and hands every tile to the layers:

```ts
/** A part of the picture that comes and goes with the tiles. */
export interface Layer {
  /** Builds the part for one tile. Yields after every piece of about 2 ms; the loader goes on in the next frame. */
  attach(tile: Tile): Generator<void>;
  /** Takes it away and frees the graphics memory. Also called when `attach` was not finished. */
  detach(tile: Tile): void;
}
```
- Before the start: the tiles of `first` are loaded, those within 330 m of the starting place (`safe`: 200 m) also drawn. Everything else up to 600 m comes while the start page is shown
  and while riding, at most about 4 ms a frame. No tile stays for good: beyond 800 m (phones 680 m) it goes, also in the old town,
  whose fronts remain.
- Phones keep of a tile what the questions need, and the packed file. Masks, picture from the air, walls and roofs are unpacked from it anew every time the tile is built (`Fetcher.pictures`) and freed as
  soon as they are on the graphics card. They take the picture of far.bin with one point for 2 x 2 (level `safe`: 4 x 4) when it has more than a million points.
- Whatever stands in a constructor next to a listener stays for ever (the listener keeps its scope): lists for building belong into a function of their own, see `Ways.listen`.
- `arrive` (second list of `Tiles`): what looks once at every tile that comes, drawn or not (streets for the traffic, bridges that waited for their other end).
- Files that do not come: at the start each one is asked for four times (after 0.5, 1.5 and 4 s), then the start button says that Olten cannot be loaded. While riding a request is given up after 20 s
  and asked again after 1, 3 and then every 9 s; the bike stops softly before ground that is missing. hills.bin and far.bin are asked for until they come.
