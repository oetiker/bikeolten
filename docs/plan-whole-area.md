# Velo Olten: plan for the whole of Olten + Trimbach

State 27 December 2026, after the first milestone. The first version of this plan (packages A-I, estimates) is replaced; the file format is in [tiles.md](tiles.md).

## 1. Reached
- **Build:** `build_world.py` computes everything in one piece and `tiles.py` cuts it at the end, so there are no seams to mend. The per-tile build of the old plan was not needed.
- **Loading:** `World` answers from tiles, workers unpack, `Tiles` decides and feeds the layers in pieces (`Layer.attach` is a generator, 4 ms a frame).
- **Today's area runs on tiles** with the same answers, pictures and frame time as before (numbers in data/raw/work/handover-area.md).
- **The whole area exists as a rough build** (`--area whole`): 412 tiles, today's area built first and taken over, so that house numbers and colours stay.

## 2. Decisions that hold
- Tile 256 m. Today's area is the `core`: loaded before the start, never dropped. Others load below 600 m, go beyond 800 m.
- Positions relative to the tile's centre; no moving origin.
- Core first, with its own random draws; the rest after it.
- Draw calls decide the frame time, not triangles (100 calls are about 0.5 ms). Merge what is small or far.
- Life, ways, people stay in the core until package G.

## 3. Budgets
| | Budget | Now |
|---|---|---|
| Start, bytes | 7.9 MB or less | core 7.9; whole 9.5, because town.bin grows from 0.8 to 2.4 MB |
| All files | 30 MB, none above 1 MB except town.bin | 27.9 MB, largest tile 184 kB |
| Frame, Bahnhofbrücke / Hauptgasse | as today + 0.3 ms | +0.1 / +0.2 |
| Work on tiles | 4 ms a frame, no frame over 33 ms | longest step 8.9 ms (street), longest frame while attaching 30 ms |
| Memory of the build | 16 GB, 5 minutes | 7.6 GB, 150 s |

## 4. Next packages
Every package gets a fresh copy of the project as workspace, docs/tiles.md, `?world=<folder>` with the whole area and the scripts `dev/m-*` of ws-area.
Common test: `check_tiles.py` and `m-equal` show today's area unchanged, `m-bench` within the budget.

**B2 Bridges and ground outside today's area** (tools/build_world.py, survey.py, centre.py; new tools/bridges.py for what is new). Most important: without it the area is not rideable.
- Missing or broken: Industriestrasse over the Aare (200,-871) is two halves with a gap; Trimbacherstrasse (1220,-1989) and the footbridge (1185,-1991) end in the river; motorway (-1301,4146);
  footbridge over the tracks (476,-770); no deck at (-2367,-2378), (1198,-1293), (-432,-1297). Eight long decks were set level by guess.
- With the surface rasters (section 6, point 2) take heights as in the core, otherwise by hand as in `RAMPS`.
- Two short road tunnels: Tannwaldstrasse 52 m (1195,-1108), Industriestrasse 28 m (1002,-1616): try as decks above an open street before using tools/tunnels.py.
- The 80 troubles of the robot (dev/results/whole-robot.json), 247 m of street in water, kerb seam at the core's edge, trees on paths (-1720,4400), kerbs above 697 m (i2 limit).
- Test: robot over 359 km without splash and with no more than 10 explained troubles.

**D2 Far view** (new src/far-houses.ts, src/far.ts; the arrays for it in tools/tiles.py): beyond the loaded tiles stand no houses and no trees, with straight edges.
- All houses outside the loaded tiles as instanced boxes with a roof (one draw call, about 20 bytes each); forest as a raised canopy surface with the colour of the aerial image; both fade with the tiles
  through the lookup texture that far.ts has already.
- Water and streets in the far picture; test from (60 m above) five hills, and no visible jump when a tile comes.

**F Forest** (nature.ts, plants.ts): 12 ms at two forest spots, 10.3 million triangles at most on the ride. Own shape for forest trees, fewer triangles beyond 45 m. Test: densest tile (1653 trees), under 5 million triangles.
  Look at evening and shadows too. Not urgent: the frame time is fine on this computer, weaker ones were not measured.

**G Life around the rider** (life.ts, ways.ts, cyclists.ts, people.ts, lane.ts): now only in the core. Everything in a ring of 250-550 m, places from a hash of the street, the same pools (70 cars, 4 buses,
  about 260 people, 26 cyclists), density by street class, nothing appears in view below 250 m, only where `world.ready`. `Ways` tests every street at the start: for the whole area per tile, in pieces.
  Trains on all lines. The old town must stay as lively as now.

**H Border and map** (ui.ts, bike.ts, new border.ts, index.html): distance to the real border instead of the box, soft braking 25 m before it, "Hier hört unser Olten auf" without "Festgefahren?" after it;
  the outside is not to be drawn as a house on the map; houses, water and streets of the whole area on the map from one small picture made by the build; the toast "Olten wird nachgeladen" ends with the jump.

**C2 Start and memory** (tiles.ts, tile-worker.ts, world.ts, town part of tools/tiles.py): town.bin 2.4 MB -> under 1.2 (streets and rails as differences of whole numbers, hills after the start), start again at 7.9 MB
  or less. Then, after G, only about 12 tiles before the start and the core dropped like the others (now up to 93 tiles, 341 textures, heap up to 1.3 GB). Street steps under 4 ms. Two frames over 200 ms at
  (71,639) and (-599,-1349), without tile work, once each: find the cause or show that it came from outside.

**I Finds and tuning**: finds in Trimbach, Olten Süd and on the heights; README, fetch.sh for all sheets; round of pictures by district; phone.

## 5. Order
1. At the same time: **B2, D2, G, H** (no common files except tools/tiles.py, which B2 leaves to D2, and main.ts, one line each).
2. Then at the same time: **C2** (needs G and D2), **F** (independent, may start earlier when an agent is free).
3. **I**, then the whole area goes into `public/world`.

Publishable in between: every state with today's area. The whole area can be published after step 1 with the core as it is, 1.6 MB more at the start.

## 6. Risks
1. Forest: 359,000 trees, up to 1653 in a tile and 600 within 90 m. Biggest risk for the frame time.
2. Deck heights without surface rasters are straight lines between the ends. Wanted from swisstopo: swissSURFACE3D raster 2634-1244, 2636-1246, 2635-1245, 2635-1246 (54 MB); useful: 2634-1240, 2633-1240,
   2632-1246, 2633-1246, 2634-1241 (72 MB).
3. The survey ends at the border, so the rim has streets and water from OpenStreetMap only.
4. Steep paths: 3.5 km over 30 %, 3.6 km of car streets over 15 %. The bike climbs, but expect findings of the robot.
5. Every change of the build must keep today's area: run `tools/check_tiles.py` with the present world as reference before each merge.

## 7. Can be dropped without harm
Boundary stones, joggers, motorway traffic, sinking of the forest canopy, minimap from tiles.
