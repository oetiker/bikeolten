# Handover of the first streets agent (its workspace W = ws-streets)

STATUS: NOT FINISHED, DO NOT MERGE. The data half of steps 1 and 2 runs. The game half (`src/`) is not started. I stopped because a context-check hook asked me to find a stopping point and hand back. I still have the context, so SendMessage can resume me.
W = /private/tmp/claude-501/s/284467289254/scratchpad/ws-streets. The new `W/public/world` does not fit the unchanged `src/`: surveyed bridges would be missing. The old world is in `W/dev/world-base`. My server and tab are closed.

FILES
- New `W/tools/survey.py`: survey loader (Olten and Trimbach), 0.5 m surface heights, class `Deck` (outline, height profile, cross slope, edges sorted into land / open / hillside, over or under test), `strips()` (triangles that follow the profile).
- Changed `W/tools/build_world.py`: `find_decks`, `flooded`, `settle` (terrain levelled at whole deck ends), `lift` with over/under, all masks from the survey at 4x4 subsamples, `deck_out`. Not yet: kerbs, shifted lines, local widths, zebra widths.
- `src/` and `facades.json` are identical to the originals. README, index.html and fetch.sh are untouched.
- `W/dev/` is helpers only, do not merge: `plot.py` (survey map), `dbg.py` (terrain against deck edges), `compare.py` (house data old/new), `shots.js` (29 named views), `views.sh`, own vite config. Start: `node_modules/.bin/vite --config dev/vite.config.ts --port 5208 --strictPort --host 127.0.0.1`, then `await import('/dev/shots.js'); await all('after')` in the console.

MEASURED
- Before pictures: 29 in `W/shots/before_*.jpg`, six of them `before_bahnhof_*`. No after pictures.
- Robot baseline: 1232 streets, 71.6 km, 6 troubles: (570,-447) stuck, (151,535) splash, (266,100) stuck, (-27,277) and (-26,277) splash, (248,-245) stuck.
- 16 decks. Bahnhofbrücke: one deck, 2504 m2, 396.5 / 396.9 / 396.5, 2 piers, open only on the two 99 m sides. Alte Brücke: 395.2 to 394.4, taken from its ends, 5 piers. Leberngasse, Solothurnerstrasse, Gheidweg, Hammerallee and one unnamed deck at (-544,99) also take heights from their ends (no surface model there, or a guess).
- The terrain already has the bridges cut out and holds the real level in underpasses. Unterführungsstrasse (39 m, tagged as tunnel) and its footway are now open below the railway deck; not ridden yet.
- The surface model shows pavements 10-15 cm above the carriageway on the Bahnhofbrücke and no solid parapet, so a railing fits.
- Houses: `buildings`, wallPos, wallId, roofPos, roofId and solid are the same. NOT the same: wallInfo differs in 549 of 299070 vertices; the foot moves over 10 cm on 10 houses, up to 1.99 m (eaves unchanged), because terrain near bridge ends changed. `signs` differ too (cause not checked, probably height). Fix: keep the old levelling and ramps as a separate terrain just for the houses.
- Build time 25 s (you quoted about 14 s). city.json 0.84 to 0.99 MB, ground-a.png 1.11 to 1.34 MB, ground-b.png 0.13 to 0.15 MB, city.bin same.

NOT TESTED: nothing of the new world was opened in the game. No robot, unreachable, edge ride, frame time, night, or traffic check on it. Masks were not looked at.
WEAK: Rail deck (240,528) has only one land edge (26 m), rail deck over the Aare one (11 m), Gheidweg one (7 m); check with `dbg.py`. Gäustrasse's west end runs into the hillside, as in the old game (the tunnel there is not modelled).

NEXT, in order
1. world.ts: type `Deck` and `data.decks`. Fields: k kind, n name, o [x,z,dx,dz], s start, step, h profile, x cross slope, ring (outline incl. 2.6 m over land), top [[kind, triangles x,z]], open, land, rim, thick, piers, roof (from-to along the deck, alte only). Kinds 0 road, 1 pavement, 2 island, 3 rail bed, 4 cobbles, 5 yard. Height = profile at s + x * t. Sign: Python has t = north*dir_e - east*dir_n; with local z = -north and dz = -dir_n this is t = -(rz*dx - rx*dz). Test point in polygon; include rail decks. Names lookup needs the Alte Brücke from `decks`.
2. ground.ts: draw deck tops with the ground shader, kind as vertex attribute instead of mask, so there is no seam. Sharpen road, paved, rail and cobble masks by pixel size (`fwidth`), keep the soft edge for green.
3. street.ts: `bridges()` only for the 4 old-style ones left in `bridges`; from `decks`: sides, underside, piers from the terrain, railing along `open`. Alte Brücke: keep the timber code, planks inside `roof`.
4. Kerbs in build_world.py: borders between road and pavement or island, 6 cm, sloping back, lowered at crossings and driveways; in city.bin.
5. Shift OSM lines to the middle of the surveyed cross-section, smoothed over shared nodes, at most 4 m; width per point; zebras kerb to kerb, split at islands. In life.ts only the `lane` line and the walkers' `side` need the local width.
6. `velo.decks()` in robot.ts for deck edges, ends and kerb lines; then robot, unreachable, frame time, after pictures day and night, README, credits, fetch.sh.
MERGE: nothing yet. Later: `tools/survey.py`, `tools/build_world.py`, the src files above and a rebuilt `public/world` have to go in together.
