# Velo Olten: plan for the whole of Olten + Trimbach

Marks: [m] = measured from the raw data or today's files, [e] = estimate. I did not run the game, so there are no measured frame or start times here.

## 0. Findings that decide the design
- **Small in data.** 412 tiles of 256 m touch the area plus a 120 m rim. Houses inside the border have 221k wall + 109k roof triangles, only about 2.2 times today's 100k + 48k [m].
- **Large in trees.** 8.29 km² of forest at today's 6.5 m spacing is 196,000 trees (18,436 trees in all today) [m].
- **Positions.** float32 is off by at most 0.5 mm at 4.4 km, so no moving origin is needed. Keep vertices tile-local (`mesh.position` = tile centre; three.js multiplies matrices in double precision).
  - In buildings.ts use `vEye = position*.05 + (modelMatrix[3].xyz - cameraPosition)` and take `fwidth` from vEye.
- **Ground noise breaks.** `hash()` in ground.ts gives 1118 distinct values at 100 m, 26 at 860 m, 4 at 2 km and 2 at 4 km [m]. Replace it with an integer hash (uvec2). The same sin/fract pattern in other shaders needs a look.
- **Number ranges.** i2 at 0.05 m reaches only ±1638 m, but x goes to -3694 and z to +4388, so houses and trees must be tile-local. BASE = 380 is too high: lowest terrain is 378.56 m [m], u2 would wrap. Use 370.
- **Bad record.** Building {70D2A4B5-27F9-4DE4-8713-B1A452600695} is 2597 m long [m]: split or drop it. The next largest is 308 m, which fits tile-local i2 (±1638 m).
- **Streets agent.** At 00:34 it had changed build_world.py and added tools/survey.py, no TS yet. Two things there do not scale:
  - `cover()` rasters the whole box at 0.125 m; the area would be about 3 billion pixels. Make it per tile, with an STRtree.
  - `below()`, `find_decks()` and the `opened` loop test every way against every deck (105 bridges x 26,700 ways): use an STRtree.
  - Deck heights are measured only in the 2 km² with a surface raster; elsewhere they are straight between the ends. Fetch more only for km² with large bridges (13-15 MB each).
- **Cyclists agent.** `Ways` calls `world.blocked` every 0.8 m along all streets at start and compares all ends with all nodes. Over 336 km with missing tiles this fails (see 5).

## 1. Tiles and files
**Tile 256 m**, index i = floor(x/256), j = floor(z/256), today's origin. 400 m would give 182 tiles, but 2.4 times the upload per tile, too much for 5 ms; 200 m gives 648 files.

One file per tile, `world/t/<i>_<j>.bin`: one gzip blob (existing 1f8b check stays) = JSON head + arrays:

| Part | Content | KB gz |
|---|---|---|
| height | 131² u2 in cm (2 m grid, 1 cell rim), difference-coded | 16 [m] |
| ground | 528² x 6 channels (0.5 m, 8 px rim), raw instead of PNG | 8.5 [m, survey only], 15-28 [e, with paths and green from the air] |
| solid | 512² bits | 1, old town 4-7 [m] |
| aerial | 2 m JPEG | 5 [m] |
| houses | today's arrays, tile-local, own ids + `buildings` list | 12 B per wall, 7 B per roof triangle [m] |
| trees | x, y, z, height, kind (kind decided in Python) | 6.8 B each [m] |
| rest | lamps, signs, zebras, kerbs, markings, area kind, skirt depth | 1-5 [e] |

Per tile [e]: old town / centre 120-150 KB (44 tiles have > 60 houses, 28-101 KB of houses), suburb 50-75 KB, forest 30-40 KB. **Total about 20 MB** (heights 6.5, ground 4-9, houses 4.3, aerial 2.1, trees 1.6).

**Global `world/town.bin`, about 1.4 MB** [e] (today's world folder: 5.4 MB):
- Streets: 4320 lines, 105,651 points at 4 m = 248 KB [m] (simplified to 0.2 m: 37,077 points, 156 KB). Flags per point: free, inside, in water, open for bikes.
- Coarse surface 16 m, 541 x 384: 119 KB [m]; error median 0.18 m, p95 1.4, p99 3.2, max 29 (quarry). Forest height as a second layer.
- Aerial 8 m, 177 KB [m] (4 m = 713 KB [m], after the start); ground channels at 4 m, about 200 KB [e].
- All houses as boxes with a roof, 20 B each, about 120 KB [e]; rails (94 km) as ready-joined train paths; all decks; border (563 points at 0.5 m [m]); names, finds, tile list; backdrop 420 KB [m].
- No global fine collision grid: far traffic follows street lines and needs none.

## 2. What is drawn where
| Distance | Ground | Houses | Trees |
|---|---|---|---|
| 0-90 m | 2 m mesh, tile picture | full; detailed ones from facade.ts | today's near sets |
| 90-300 m | 2 m to 200 m, then 8 m | full | 84-150 triangles each |
| 300-500 m | 8 m, blending to the global picture at 420-500 m | full | single trees 60-72 triangles; forest = canopy surface |
| > 500 m | 16 m surface, same shader with global pictures | instanced boxes, 1 draw call, ~107k triangles [e] | canopy on the 16 m surface |
| > 300 m behind the border | today's 40 m backdrop | - | - |

- **Rule against popping:** every change fades by distance in the shader, and tiles load outside the fade radius. A late tile fades in over 0.5 s (dither).
- **Forest is the main frame-time risk.** Within 90 m there are 563 trees (max 601), within 300 m 4156 (max 6605) [m]; Hagberg today has 278 and 2377. A near lime has 2114 triangles, so 563 of them are about 1 million, times the shadow passes. Forest trees need their own shapes (bare trunk, high crown, <= 500 triangles beyond 28 m), full detail only to 45 m. Limit: 800k tree triangles in the picture.
- **Canopy** (8 m grid from the forest mask, 16-20 m high) sinks at 320-260 m while the trees grow.
- **Draw calls:** walls and roofs are single unculled meshes today. Per tile: 4 ground patches, 1 wall, 1 roof, 1 street, 1 canopy; about 10 of 30 tiles are in view = 80 calls [e]. Lamps, benches, sleepers, masts and signs go into global instance pools refilled every 30 m, not per tile.
- **Memory:** pool of 48 slots with fixed textures (reuse, no new materials): 3 MB of masks per tile, about 145 MB full (today 108 MB [e]); geometry <= 1.5 MB per tile.

## 3. Loading
- **Radii:** load < 600 m (max 30 tiles, 128k house triangles [m]), drop > 800 m (max 48 [m]).
- **Order:** the 3x3 around the bike, then distance minus 6 s of travel along the heading, then view direction. The bike reaches about 18-20 m/s downhill [e], so 100 m of margin is 5 s.
- **Worker** `tile-worker.ts` (Vite `new Worker(new URL(...), import.meta.url)`, works in any folder): fetch, unzip, decode, normals, house attributes, `roofPlanes`, canopy, 256² map picture; result transferred. 4 requests at once.
- **Main thread:** a queue with 3 ms per frame and one kind of work per frame (texture A, texture B, ground, houses, rest). Typed arrays instead of ImageBitmap; `texSubImage2D` into the pool.
- **Before the start button:** town.bin + 12 tiles (260 m around the start and the old town: 728 houses, 57k triangles, 595 KB of houses [m]), about 1.3 MB; together 2.7 MB [e] instead of 5.4. Then compile, 1 frame, button. The rest of the ring, the 4 m aerial and the big map follow behind the title.
- **Facades** needs exactly tiles i -2..0, j -1..0 [m]. They are merged into one absolute array set (range fits near the origin), so facade.ts and facades.json stay as they are. Beyond 700 m the group is hidden and the boxes are drawn.
- **Jump:** `nearestRoad` answers from the global flags; veil 0.3 s, wait for the 3x3, place the bike, lift the veil. After 8 s: message, bike stays where it was.
- **Failed tile:** retry after 1, 3, 9 s; the far surface stays visible.

## 4. World with missing tiles (signatures stay)
- `terrain`: tile, else 16 m surface, else backdrop. `deck`: always (decks global). `surface`: from both.
- `blocked`: tile bit; tile missing or outside = true, as today outside the box. The bike stops softly there with "Olten wird nachgeladen".
- `inWater`, `cobbled`: tile, else 4 m picture. New: `ready(x, z)`, `whenReady(x, z, r)`, `loadAll('core')` for the checks (412 tiles x about 130 KB = 53 MB of heights, solid, water).
- `nearestRoad`, `street`: number grid of 32 m over the global streets instead of string keys; no tile needed.
- `inside(x, z, margin)`: signed distance to the border polygon (64 m grid of its segments).
- `data.objects`, `data.signs`: per tile. `minX..maxZ`: box of the area.

**Border.** 144 street crossings [m]. Details run 120 m past it (terrain missing on 0.07 km² of a 150 m rim [m]: fill from the backdrop), then the 16 m surface, then the hills.
- Stop line 15 m behind the border: 4 of the 5 way stretches that leave and return stay within 10 m [m].
- From 25 m before it the bike is braked gently, then "Hier hört unser Olten auf" with the neighbour's name. No wall, no fence.
- Boundary stones from layer `hoheitsgrenzpunkt` (979 points, some marked "Stein" [m]), signs on the larger streets. Neighbour names are not in the data: look them up, do not guess.

## 5. Life
- Everything lives in a ring around the rider: appears at 250-450 m or out of view, leaves beyond 550 m; people 60-200 m. Visible places are never used below 250 m.
- **Deterministic:** each street edge has places from hash(edge number, place); the same ride gives the same traffic. No Math.random, no clock.
- **Pools stay:** 70 cars, 4 buses, about 260 people, 26 cyclists. Density per 100 m of way [e, to be tuned]: old town 8 people, centre 3, suburb 0.8, field 0.15, forest 0.05 (walkers, joggers). Cars by street class; none on tracks.
- Cars take their pitch from the street line, not from `surface`. People and cyclists only where `ready`.
- `Ways`: "open for bikes" and the joined ends come from Python; pruning dead ends runs on the loaded surroundings, rebuilt every 200 m in the worker.
- **Trains:** paths joined in Python (39 km of main line [m]), always simulated, drawn < 1500 m, hidden in tunnels (Hauenstein); running length + binary search instead of a scan.
- Swans only on loaded water. The 1.5 km of motorway [m] is drawn but closed to bikes.

## 6. Work packages
**Step 0:** merge ws-streets, ws-bikers and ws-people2 first; all touch files below.

**Step 1 = smallest useful step: the whole area in simple form.** Two agents after fixing `tile.ts` (format + types) together:
- **A Builder** (tools/build_world.py, new tools/tiles.py, survey.py `cover`): box from the border, heights and levelling global, masks per tile, STRtrees, vectorised trees, writes town.bin + tiles. Test: `tools/check_tiles.py`: neighbours agree on shared heights to 1 cm; every house in exactly one tile; all facades.json ids found; old-town heights and solid equal to today's build; sizes within the table.
- **B World** (world.ts split into town.ts, tile.ts, tiles.ts; main.ts): ring loading on the main thread with today's Ground/Buildings/Street/Nature per tile, plus the 16 m surface. Accepted for now: hitches, no far houses, no canopy. Test: robot and unreachable give today's result in the old box; ride from Olten Süd to Trimbach without a stop.
  - Contract for all others: `interface Layer { build(data): Parts /* worker, no DOM */; attach(tile, parts); detach(tile); update(camera, dt) }`. After this only B edits main.ts.

**Step 2, in parallel (each owns its files):**

| | Files | Test |
|---|---|---|
| C Loader | tile-worker.ts, tiles.ts | scripted ride at 20 m/s over 5 km: no frame spends > 5 ms on tiles, 3x3 always ready; start time and bytes <= today |
| D Ground | ground.ts, far.ts | noise hash has > 1000 values at 4 km; pictures before/after a tile change differ < 2 %; no gaps at tile edges from 8 views |
| E Houses | buildings.ts, far-houses.ts, street.ts (pools) | old town looks as today (picture comparison); no flicker in front of a window at 4 km; `leaks()` no worse |
| F Forest | nature.ts, plants.ts | densest forest spot (601 trees in 90 m): < 800k tree triangles and 60 fps |
| G Life | life.ts, ways.ts, cyclists.ts, people.ts | same ride twice = same positions; nothing appears in view < 250 m |
| H Map, border | ui.ts, border.ts, bike.ts (`inside`), index.html | jump to 20 places incl. the far corners; all 144 crossings end softly |
| I Checks | robot.ts, leaks.ts, bench | robot by districts (336 km [m] in slices), unreachable on 45 M cells with typed arrays; list of remaining faults |

- E and the streets agent both use street.ts: E starts after that merge. I starts with B so that the others can measure.
- UI map: one 3 m/px picture (1850 x 2750, 20 MB) drawn in the worker after the start; minimap from 256² tile pictures at 1 m/px over it. Today's 1 m/px canvas would need about 180 MB.

**Step 3:** new finds in Trimbach and on the heights, one tuning round for density and fades, README, fetch.sh for all sheets.

## 7. Risks and what could be dropped
1. Forest frame time (biggest). Way out: 9 m spacing beyond 45 m, canopy from 200 m.
2. Frame reserve in the old town: per-tile culling should help, boxes and canopy cost; measure after step 1, before C-H.
3. Steep ground: 5.4 km of paths and 1.4 km of tracks are steeper than 25 % [m]. The bike always climbs at 1.8 m/s, but steps > 0.45 m block it; expect robot faults there.
4. Guessed deck heights outside the two surface rasters; robot over all 105 bridges.
5. Building the world will take minutes instead of seconds; add a switch for single tiles.
6. HTTP/1.1 hosts: 12 tiles + textures at 6 connections. If the start suffers, pack the 12 into one start.bin.
7. All houses outside the old town keep invented fronts.

Can be dropped without harm: canopy sinking (hard change at 320 m in fog), boundary stones, minimap from tiles (use the 3 m picture), 4 m aerial, joggers, motorway, train tunnels.
