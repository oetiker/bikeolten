# Checks of the rocket from the trampoline

The flight (`src/rocket.ts`, `src/rocket-path.ts`, `src/rocket-cloud.ts`, `src/space.ts`) is checked in a headless Chrome whose clock the scripts drive by hand, so most of it does not depend on the speed of the computer.
Whether it feels right only the running film or the game itself shows.

Start a development server of its own and leave it running, then run the scripts from the root of the checkout. A second server on the same checkout needs a cache of its own (`cacheDir`).

    node node_modules/vite/bin/vite.js --config tools/headset/vite.config.mjs --port 5720
    export BASE=http://127.0.0.1:5720/ PORT=5820

| | proves |
| --- | --- |
| `node --test tools/rocket/test/*.test.mjs` | the timeline without a browser: town and Earth change only in the closed cloud, everything seen shrinks all the way up and grows all the way down, skips, long steps; and the row of bounces |
| `LIMIT=700 node tools/rocket/flight.mjs [part ...]` | the flight in the game with real keys and fingers; last line `ALL OK`. Part `mist`: fog, front lamp and the shadow on the mat are as before after the flight, looked at in most other parts too. Part `fail`: the picture missing, late or refused once, the page hidden, turned, or its graphics memory taken away, also while the rocket is being made |
| `node tools/rocket/look.mjs <what>` | a sheet of 18 stages (`tag`, `nacht`, `abend`, `winter`, `nebel`, `fuss`, `augen`, `handy` ...), to be looked at; with seconds (`2.1,9.7`) those in full size |
| `node tools/rocket/look.mjs time [phone]` | what a picture costs during the rise against the opening flight at 500 m; at most a fifth more |
| `node tools/rocket/look.mjs play [phone]` | a flight by the real clock: no standstill of 50 ms while it is fetched, no new shaders at the start and at the landing by night |
| `node tools/rocket/look.mjs memory` | five flights: from the second one on as many textures, shaders, elements and tiles as after the one before, and every new mesh is one of the town that was seen for the first time, by name (the first flight draws houses and shadows nobody has looked at) |
| `LIMIT=280 node tools/rocket/film.mjs <name> [key=value ...]` | a film of the flight, in slow motion too |
| `node tools/rocket/movement.mjs <film> up=1.7-4.2 down=9.6-11.6` | in the finished film: the clouds never move the wrong way, and nothing flashes up through them |
| `node tools/rocket/space.mjs`, `cloud.mjs` | the Earth by itself; the cloud of `src/cloud.ts` over the page, which the rocket does not use |

`time` and `play` need the computer for themselves. Films need ffmpeg.

| Variable | Meaning | Default |
| --- | --- | --- |
| `BASE` | address of the development server | `http://127.0.0.1:5640/` |
| `PORT` | debugging port of the headless Chrome | 5790, 5820 |
| `LIMIT` | seconds after which a script gives up | 110 |
| `OUT` | folder for pictures, films and the profile of the browser | `data/raw/work/rocket/`, ignored by git |
