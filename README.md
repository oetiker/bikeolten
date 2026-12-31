# Velo Olten

Ride a bike through all of Olten and Trimbach in the browser, up to the borders of the two communes (about 5 x 8 km): station, Bahnhofbrücke, Alte Brücke, old town, the slopes of the Hauenstein, the Säli and the south-west.
Inspired by <https://bikearoundnyc.com>; no code or assets were taken from it.

- 654 km of streets and paths, with the real hills, houses, bridges and the river, on a computer or a phone.
- Four times of the day, four seasons, snow and the fog of Olten, switched while riding.
- Cars, trains, cyclists and people on foot, who obey the traffic lights.
- Off the bike with E: walk, run, and take any bike from the stands of the town.
- A jetpack station on the north wall of the Zementi schoolhouse: five minutes over the town, then the pack flies home by itself and docks (`src/jetpack-flight.ts`; heights of the roofs in `src/roofs.ts`).
- 43 golden firs to find, a map, and signs with the names of the streets.
- Three bounces in a row on the trampolines of the Säli school lead up through the clouds until the Earth is a small ball, and back (`src/rocket.ts`, loaded only at the first bounce; picture of the Earth: NASA Blue Marble).
- Fireworks over the Aare, church bells and a golden bike for whoever finds the last fir (`src/finale.ts`, loaded only then).

    pnpm install
    pnpm dev        # development server
    pnpm build      # static site in dist/, can be hosted anywhere

How long the start takes, step by step, is measured by [tools/start/](tools/start/README.md).

The generated city (`public/world/`) is ready to use. To rebuild it from the open geodata:

    uv venv .venv && uv pip install --python .venv/bin/python numpy shapely pyproj pyogrio rasterio
    tools/fetch.sh                                  # swisstopo and survey files, about 91 MB
    .venv/bin/python tools/fetch_backdrop.py        # hills around the town
    .venv/bin/python tools/build_world.py

`tools/build_textures.py` packs the surface textures into `public/textures/` (2.2 MB); its header lists the four files to download.

`data/raw/osm/*.json` comes from hand-run Overpass queries and is not refetched by the scripts.

The world comes in tiles of 256 m: `public/world/town.bin` once, `public/world/t/` around the rider; [docs/tiles.md](docs/tiles.md) describes the files.
`far.bin` holds the town as it looks from afar (houses as boxes, trees, a computed picture of the ground); `tools/far.py <folder>` makes it anew by itself.
`tools/check_tiles.py` compares them with an older world. The published world is all of Olten and Trimbach: `build_world.py --area whole --out public/world`
(6 minutes, 7.6 GB of memory; run `tools/markings.py` afterwards). Without `--area` only the middle of Olten, the area of the first version, is built, which is quicker for trying things out; `?world=<folder>` opens such a folder in the development server.
On phones the small parts of hand-made buildings far away lie packed in memory (`src/fine.ts`) and come back before one is near enough to see them.
`tools/town_map.py <folder>` is its last step and also runs alone: picture for the map, names of districts, border of the two communes.

## Streets and bridges

The shapes of carriageways, pavements, traffic islands and bridges come from the official survey, names, directions and connections from
OpenStreetMap. `build_world.py` puts the two together:

- `tools/survey.py` loads the survey and makes a deck of every bridge: outline, height profile, edges that end on land or in the air.
- `tools/centre.py` moves every OpenStreetMap line to the middle of the surveyed street, at most 4 m, and measures the width at each point.
- `tools/kerbs.py` finds the kerbs, lowered where a zebra or a line crosses, on traffic islands only for zebras and footways. `src/pavement.ts` raises the pavement behind them, 10 cm at a full kerb and 2 cm at a lowered one, for the picture and for everybody who stands or rides there; behind the pavement the ground runs out to its surveyed height between 4 and 8 m from the kerb.
- `tools/parking.py` lays parking bays into the outlines of OpenStreetMap and the ground the survey calls "Parkplatz"; about 70 % of them hold a car, which is solid. The single bay, whether it is taken, and the car in it are made up (fixed by the place), only the outlines are real. `src/bays.ts` reads them, `src/parking.ts` draws the cars with the shapes of `src/cars.ts`, and the lines.
- The houses keep the ground they were built on (`house_ground()`), so that streets can move without moving a front.
- `RAMPS` in `build_world.py` lists bridges whose end the terrain model blurs, with the height read by hand.

## Road tunnels

Two tunnels can be ridden: Hausmatt (Gäustrasse, 419 m) and the Rötzmatt underpass below the railway (49 m).
`tools/tunnels.py` cuts the portals and the walled street between them into the terrain, `src/tunnels.ts` draws them and holds floor, walls and darkness.
Plan, widths and portals are surveyed. The east mouth of Hausmatt with the bridge (`src/portals.ts`) and the south-west mouth of Rötzmatt (`src/portals-west.ts`) are measured from photos. Guessed: the other two mouths, and as constants at the top of `tools/tunnels.py` clear height and vault of Hausmatt.
Also invented: the floor between the portals, lamps, signs, colours, and a wall that closes a yard entrance at (-347,431).

## Real façades

`tools/facades.json` describes real fronts by swisstopo building id: colours, storeys, `bay` (metres per window axis), `window` (glass width), ground floor
(`windows`, `shop`, `arches`). `fronts` overrides single walls of a building, matched by width. Buildings without an entry keep an invented look.
`build_world.py` reads the file.

Blocks of Olten SüdWest have a `ground` that stands for the whole front, drawn in the wall shader (`banded` in `src/buildings.ts`), without `detail`: `bands` (white bands, French windows with railings,
one passage per house lined in the colour `base`), `calm` (groups of windows, no French ones), both also with `-glazed` (tall glass at the ground), and `single` (rows of single windows; `base` is the wall of the sides
to the south-east and north-west). Storeys are 2.72 m, counted from the eaves; `shutter` is the colour of the blinds. Flat roofs of these houses are planted.

`tools/suedwest.py` lays out what stands round these blocks and the old gravel pit behind them: asphalt forecourts, boulders (they stop the bike), young trees with stakes, lamps with two
spotlights, "30" on the road, skylights and collectors, all in the lists of the tiles; their shapes are in `src/suedwest.ts`. `pit` there turns the aerial image of the pit from May into pale gravel and
dry grass; `tools/build_world.py`, `tools/far.py` and the picture of the hills all go through it, so that near and far agree. Which boulder or skylight stands where is invented.

`"detail": true` builds a house as real geometry (`src/facade.ts`): recessed windows, sills, shutters, shop fronts, eaves, gutters. So far that is
126 houses in the old town and around Hübelistrasse, Klosterplatz and Konradstrasse. Optional keys: `joinery`, `door`, `soffit` (colours), `height` (of the windows, metres), `rail` (iron rails),
`plan` (ground floor from left to right with widths, e.g. `"passage:3.3 shop:5.1"`; also `window`, `door`, `arch`, `archdoor`, `blank`),
`parts` (several houses behind one wall).

To look at more streets (needs a Mapillary token in `.env`):

    .venv/bin/python tools/fetch_mapillary.py
    .venv/bin/python tools/facade_views.py plan     # also: fetch, sheets

## Landmarks

`src/landmarks.ts` draws the Alte Brücke (all but its roof) and the Stadtturm piece by piece. Outline, deck, piers and roof of the bridge and the main heights of the tower are
surveyed, the rest is read from photos. The river view everybody knows: `velo.look([80.2, 159.7, 1.6], [-5.3, 107.8, -2.1], 53)`.

The fronts of the old town towards the river are measured in one photo from the right bank: `windows` in `tools/facades.json` lists them one by one, `balconies`, `roof` and `open` belong to them
(see `Detail` in `src/world.ts`; `open` gives windows to a wall that the build takes for a party wall). `src/riverside.ts` draws quay wall, stairs, plants and boulders at the bank: for the eye only.

Buildings that the format cannot describe have a file of their own: `src/landmarks.ts` (Alte Brücke, Stadtturm), `src/town-buildings.ts` (Stadthaus,
churches, silo), `src/castle.ts` (Säli-Schlössli), `src/frohheim.ts` (Frohheim school), `src/kantonsschule.ts` with its rideable terrace in `src/school-terrace.ts`, `src/portals.ts` and `src/portals-west.ts` (tunnel mouths), `src/riverside.ts` (quay at the old
town),
`src/riverfront.ts`, `src/riversouth.ts` and `src/riverbend.ts` (terraces, balconies, tower and rock on the river side of the old town, north and south of the Alte Brücke; drawing tools in `src/front-kit.ts`), `src/toulouse.ts` (the bronze cat in the Zielempgasse), `src/station.ts` (train shed, platform roofs, main and northern building, canopy, bike parking), `src/hospital.ts`, `src/hospital-old.ts` and `src/hospital-grounds.ts` (Kantonsspital: entrance, wards, pavilions, tower block, car park; the old main building; forecourt, parked cars and hedges), `src/laendiweg.ts` (promenade below the Bahnhofquai: wall, paving, railings, beds, underpass)
with its plan `src/laendiweg-plan.json`, which `tools/quay.py` reads as well to give the ground there two levels with an upright wall. `tools/colours.json` holds roof colours measured in aerial photos of the user, also for houses that `tools/facades.json` describes without `roof`; the photos themselves are not shipped.

`tools/hospital_solid.json` and `tools/hospital_trees.json` tell the build where cars, blocks and hedges stop the bike and where the young trees stand; they belong to `src/hospital-grounds.ts` and change together with it.

## Churches

`src/churches.ts` draws churches outside the centre that come and go with their tile, so they cost nothing elsewhere: Friedenskirche with its parish house (`src/church-frieden.ts`), Marienkirche (`src/church-marien.ts`) and Pauluskirche with its
rideable terrace floor and bell frame (`src/church-paulus.ts`). The two churches of Trimbach are drawn there too (see Trimbach below). Outline and heights are surveyed, the rest is read from photos;
the sides no photo shows are guessed. `tools/churches_solid.json` tells the build what is open below a roof and what stops the bike; it changes together with these files. `src/church-roofs.ts` keeps the camera below low roofs and opens the forecourts on the device `safe`, which does not draw what stands there.
The Friedenskirche reaches 9 m over the edge of the first version; `OVER_EDGE` in `build_world.py` keeps it in a world of the middle alone.

`src/clock.ts` has one time for each of the four times of the day (08:36, 13:18, 19:12, 22:48); all clocks with moving hands ask there: Stadtturm, tower of the station, churches.

## Town signs

`src/town-signs.ts` puts signs with the name of the town where streets reach the border of the communes and where Olten and Trimbach meet, in the form of the Swiss rules (white on blue on main roads,
black on white elsewhere). Places and names are in `src/town-signs.json`, written by `tools/town_signs.py <folder of the whole world>`; its table lists the crossings.
Thirty stand in the whole area. The names come from OpenStreetMap, the spots beside the roadway are found by rule, not surveyed.

## Trimbach

`src/trimbach-station.ts` draws the railway station (platform, waiting house, shelter, clock, crossing) and closes the edge of the platform for the bike; `src/trimbach-plan.json` holds its sizes, read from a photo and the
official survey, and `tools/trimbach_station.py` gives them to the build (ground, street, masks). `src/churches.ts` draws the reformed church and St. Mauritius; they come with their tile, further away far.bin shows nave and tower.
In a world of the middle of Olten alone nothing of this is drawn.

## Bus stops

`tools/bus_stops.py` (80 s, no world build) writes `src/bus-stops.json`: 120 stops with post, name and direction, 47 shelters and glass screens, 52 yellow zigzag lines.
Places and names come from OpenStreetMap, shelters from the outlines of the survey ("Unterstand"); four have only a tag and stand in the usual size at the back of the pavement.
The zigzag lines were seen in the aerial image of 10 cm and measured there; 14 at small streets beyond that image are guessed. The word BUS is not with them in the image, only on bus lanes.
`--list` prints every stop with source or guess, `--look <folder>` draws the result over the image. `src/bus-stops-plan.ts` makes posts, panes and benches solid and gives the
roofs to the jetpack, `src/bus-stops.ts` draws one shape for each tile with one picture for all names, `src/markings.ts` paints the lines. Sign and form of the shelters are our own; no company is named.

## Finds

`FINDS` in `tools/build_world.py` is the first round (23 golden firs in Olten, two of them added below the list), `TOUR` the great tour (20 more, up to the Froburg, the Born and the bend of the Aare in the south).
Those of the tour carry a 1 as sixth value in `town.bin`; the help window lists both rounds, and each has its own message at the end (`collect` in `src/ui.ts`).
The browser remembers finds by name (`velo-olten-funde` in the local storage): a find that gets a new name is lost to everybody who has it. New ones can be added at any time.
A text says only what the map data or a published source supports, or what one sees there.

## Traffic lights

`src/signals.ts` runs the lights: cars, cyclists and people on foot obey them, whoever plays gets a friendly remark for riding over red. `src/signals.json`, written by
`tools/signals.py` from `data/raw/osm/area.json`, holds the installations (stop lines, crossings, green times); no world build is needed. Places come from OpenStreetMap, the times are invented,
arms and arrow plates at City-Kreuzung and Postkreuzung follow photographs. The state follows from the clock of the game alone. The posts find the kerb themselves.

`src/markings.ts` paints the junctions with lights: stop lines, lanes, arrows, names of places, red surfaces for bicycles. `src/markings.json` is written by `.venv/bin/python tools/markings.py`
from `src/signals.json` and the finished world (a few seconds, no world build). Run it after `tools/signals.py`, and whenever streets, kerbs or zebras of the world change.

## Link below the station Hammer

The Stadtteilverbindung Hammer is still being built in reality; the game shows it finished. `src/hammer-plan.json` holds the numbers read from plans and pictures of the project, `tools/hammer.py` gives them to the
build (ground, bridges, streets, collision), `src/hammer.ts` answers where floor, walls, ceiling and light are, `src/hammer-look.ts` draws it. Both sides read the same file, so that what one sees is what one rides on.
Guessed: clear height, depth of the dip, the ground behind the bridge over the Gäustrasse. The stairs to the platforms are scenery.

## Seasons and snow

The game starts with the season chosen last, at first with that of the calendar; keys J and F or the menu change season and snow. `src/season.ts` holds the season as shared uniforms, `?season=winter&snow=1` sets the start. `src/snow.ts` adds snow to every `MeshStandardMaterial` in one place, by the normal;
`less(material, share)` gives a material less or none (what moves, road markings, rails). The ground lays its own snow by its surfaces, and none below roofs and bridges: `shelter()` in `src/ground.ts`
draws those into the unused fourth channel of the masks. For things that stand below a roof `ROOFED` in `src/snow.ts` lists the few places by hand.
Lower sun, winter mist and the light of a snowy day are the tables `YEAR` and `WHITE` in `src/sky.ts`.

## Crows

`src/crows.ts` gives every tile places where crows look for food, sit or sleep, found by rule (open ground, ridges, lamps, bins, railings, branches), and one small pool of birds that
belongs to the places around the rider. They fly up before the bike and at the bell; in the evening a flock gathers over the trees where it sleeps. `src/crow-shape.ts` draws them.

## Quality levels

2 draws everything, 1 leaves out the soft shading in corners and has coarser shadows, 0 also the rooms behind the windows.
The game starts at 2 and steps down by itself, then lowers the resolution, when the graphics card cannot keep up. `?q=0`, `1` or `2` sets the start.

## Checks

In the console of the development server:

- `await velo.robot()` rides every street with the real physics and lists where it gets stuck.
- `velo.look([x, z, height], [x, z, height])` looks from a fixed spot, `velo.look()` returns to the bike; `velo.quality(0..2)` sets the level.
- `await velo.leaks()` renders the old town from all streets and lists walls that are seen from their inside.
- Key I shows and copies a link to the spot where the bike stands, to point out faults.
- `await velo.unreachable()` loads all tiles and lists finds that cannot be reached from the current position.
- [tools/rocket](tools/rocket/README.md) flies the rocket from the trampoline in a headless Chrome: every stage in pictures, the direction of its movement, times, and what happens when something fails.

## Data

- Buildings, terrain, heights of bridges, aerial images: © swisstopo
- Shapes of streets, pavements and bridges: [Amtliche Vermessung Kanton Solothurn](https://geo.so.ch), Amt für Geoinformation, as of December 2026, open use
- Names and lines of streets, trees, places: © OpenStreetMap contributors, ODbL 1.0
- Fronts of the old town and the streets around it: read by eye from Mapillary street photos (CC BY-SA); the photos themselves are not shipped
- Textures of cobbles, roof tiles, plaster and asphalt: ambientCG.com, CC0 1.0
- The Earth from above: Blue Marble Next Generation, NASA Earth Observatory
- Invented: the inside of the road tunnels, all other façades and wall colours, people, traffic. Shop signs show only the trade, never a business name.

## Headset

`src/vr/` rides through the town in a headset (WebXR): sticks to ride and look around, B for the settings, detail by the speed of the headset. Getting off and flying are still to come. The browser of the Meta Quest gets it by itself, `?flat` switches it off there. Elsewhere the start page offers it when glasses are connected, `?vr` asks for it. Nobody else loads it. `?vr=alt` is the first trial (`src/headset.ts`), kept to compare. Tests: `tools/headset/`.

## Licence

The code is under the [MIT licence](LICENSE). It does not cover the geodata and textures in `public/`, nor the façade
descriptions read from Mapillary photos in `tools/facades.json`: these stay under the terms of their sources, listed under Data.
