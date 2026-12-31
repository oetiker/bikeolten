# Test bench for the headset mode

The headset mode is checked in a headless Chrome with a stand-in for the headset. It proves that the program does what it should: what is drawn where, what the buttons do, what is loaded. **How fast it runs and how the stomach feels can only be judged on a real headset.** The frame rates it prints are made up by the steps of the script.

## The stand-in

`stand-in.js` is put into the page before the game loads. It answers as `navigator.xr`, draws the two views side by side on the canvas of the page (840 x 880 each, the angles of a Quest 3, about) and draws a picture only when told to. The scripts steer it through `window.XR`, in metres and degrees, forward is -z:

| | |
| --- | --- |
| `XR.step(n, dt)` | draws n pictures, dt seconds apart (1/72) |
| `XR.head` | `{ x, y, z, yaw, pitch, roll }` |
| `XR.left`, `XR.right` | the gamepads: `buttons`, `axes` |
| `XR.left.pose`, `XR.right.pose` | `{ x, y, z, yaw, pitch }` of the controller in the space of the session, as `frame.getPose(source.targetRaySpace, …)` gives it; `null`: lost for the moment |
| `XR.sources('left', 'right', 'hands')` | only the named ones remain; `'hands'` are two sources without gamepad; `XR.sources()` leaves none |
| `XR.hide(state)` | sets `visibilityState` and fires `visibilitychange`; `'hidden'` draws no pictures, `'visible-blurred'` does |
| `XR.fail`, `XR.lost`, `XR.supported` | a refused session, no pose of the head, a browser without headset |

After every 36 pictures `XR.step` reads one pixel back, which waits for them. Without that the graphics process of Chrome gives up now and then after some hundred, the picture is lost and the session over: whatever is checked then looks like a game that takes no buttons any more. When a check fails in a way nobody understands, ask `velo.renderer.getContext().isContextLost()` first.

It does not fire `inputsourceschange`, so `renderer.xr.getController()` of three.js learns of no controller.

## Running

Start a server of its own on port 5640 and leave it running. `--configLoader native` writes nothing into `node_modules`, and the cache is in `data/raw/work/vite-bench`.

    node_modules/.bin/vite --config tools/headset/vite.config.mjs --configLoader native
    node tools/headset/trial.mjs          # the first trial (?vr=alt) from start to end; last line: ALL OK
    node tools/headset/hooks.mjs          # what the game offers to the new mode, and ?vr; last line: ALL OK
    node tools/headset/door.mjs           # the button into the glasses while the game loads, and after 'Losfahren' was pressed too early; last line: ALL OK
    node tools/headset/sets.mjs           # one set of shaders before the button works, the other one afterwards: programs linked and when, levels while only one is there, the page after it; last line: ALL OK. sets.mjs plain: only this part, also rich, middle, none
    node tools/headset/ride.mjs           # the new mode in the headset, a little over 3 minutes; last line: ALL OK. ride.mjs view levels: only these parts
    node tools/headset/board.mjs          # the small board: texts, notes, lessons, stuck; pictures board-*.jpg; last line: ALL OK
    node tools/headset/map.mjs            # the map that B opens: ways, jump, drag and zoom, what is kept and given back, times of drawing; pictures map-*.jpg, map-sheet-*.jpg as sharp as in the headset; three browsers side by side, half a minute; last line: ALL OK. map.mjs jump hand: only these parts
    node tools/headset/menu.mjs           # the settings, worked by ray: every cell, ways in and out, what is remembered; pictures menu-*.jpg; three browsers side by side, under a minute; last line: ALL OK. menu.mjs ways: only this part
    node tools/headset/pace.mjs           # the level finds itself, the way out of the menu, the show of the last fir; what is kept of the level, and a lost picture (WEBGL_lose_context); pictures pace-*; 4 minutes, so LIMIT=280; last line: ALL OK. pace.mjs lost: only this part, the rest is `level`
    node tools/headset/detect.mjs         # who is offered the glasses; prints what the page shows, to be read
    node tools/headset/normal.mjs base    # the game without headset, before a change
    node tools/headset/normal.mjs new     # after it: compares with base; new slices.ts /map.webp: requests that contain one of these may differ

| Variable | Meaning | Default |
| --- | --- | --- |
| `BASE` | address of the game, a development server (the scripts use `window.velo`) | `http://127.0.0.1:5640/`, the server above |
| `OUT` | folder for pictures (`shots/`), stored results and the profile of the browser | `data/raw/work/headset/`, ignored by git |
| `CHROME` | the program | Google Chrome on macOS |
| `LIMIT` | seconds after which a script gives up | 110 |
| `DEBUG_PORT` | debugging port of the browser, for scripts that name none of their own; a script stops when its port is taken | 5729 |

Run one script at a time: they share the profile and the debugging port. Only the parts of `map.mjs` and `menu.mjs` have their own. `localStorage` of `BASE` is cleared at the start of every run.

Pictures of the canvas (`eyes`) show dark dots around distant pale trees that are not in the game: the smoothed edges of leaves are half transparent in the canvas. `gl.readPixels` gives the true colours.

`map.mjs look` prints two times for every slow drawing of the map: what the script takes to note it, and the whole picture until its pixels can be read, because the graphics card draws the canvas only then. On the headset both take several times as long. Wait for the pictures before (`gl.readPixels`) when measuring, or their backlog is counted too.

`chrome.mjs` is what the scripts share: `chrome(port)` starts the browser and gives `go`, `run`, `until`, `sleep`, `shot`, `eyes` (the canvas right after a picture), `send`, `stop` and `seen` (requests and errors of the page), and `first`, which waits for the very first moment in which the button of the headset can be pressed. Whatever does not work yet then is a fault of the game: its first pictures are dark, and in the dark no choice of the menu is taken. At that moment there is only one set of shaders, so half of the levels; whoever checks all of them waits for `both` after it.

## The normal game must stay as it is

`normal.mjs` seeds `Math.random`, drives the animation frames by hand and takes pictures from three fixed cameras. `new` prints the requests that only one of the two made, the differences in `velo.info()` and the share of pixels of which one colour differs by more than 8 of 255. Its last line is `SAME`, or `DIFFERS` with exit code 1: a request more or less, another number, more than 0.01 % of the pixels of a picture, or an error on the page. `base` notes the commit of the game it was taken from. Parts of addresses behind `new` name requests that may be there in only one of the two, for example a new file of the program; they are printed as `allowed`, everything else still has to be the same.

Noise, measured by comparing the same code with itself, several runs on one computer: no request differs, `velo.info()` is the same, 0.000 % of the pixels differ, once 0.001 %. So any larger difference deserves a look. `base` and `new` have to come from the same computer and browser.
