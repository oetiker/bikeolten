# Headset mode: explore the whole town in 3D

Status: draft for approval, 30 December 2026. Replaces the trial in `src/headset.ts` (WebXR, Meta Quest 3).

## Why

The trial showed that riding through Olten in a headset works. The aim of the real mode, in the words of the user: usable "to explore the town more fully". So visits last half an hour rather than two minutes, and lead anywhere, not along one street.

## Goals

- Everything of the game is open in the headset: riding, getting off, walking, taking a bike from a stand, the jetpack, the golden firs, times of day, seasons, snow, all of Olten and Trimbach.
- Nobody has to ask how to steer or how to get off: what can be done here is written where one looks.
- Comfortable for half an hour, seated.
- A steady 72 pictures a second on a Quest 3.

## Not part of it

A second edition of the game; other people in the same town; hand tracking without controllers; walking about in the room; new places or things in the town; better pictures than on the phone.

## It has failed if

somebody feels sick after ten minutes; the picture stutters in the old town; one has to take the headset off to do something; or the normal game on phone and computer got worse, slower or larger to load.

## Approaches

1. **The same game with a headset mode.** One town, everything new appears in the headset, too. Price: distance has to be thinned out. *Chosen by the user on 30 December.*
2. A light edition of its own: easier to make fast, but everything is built twice. Dropped.
3. Fixed viewpoints to jump between: most comfortable, but one does not move through the town. Dropped.

## How it behaves

Decided by the user: approach 1; the purpose; the Quest gets the mode offered by itself, one tap. Everything below is a proposal of the builder.

### Controls: one stick does it, as on the phone

| | Bike | On foot | Jetpack |
|---|---|---|---|
| Left stick forward | pedal, at the rim sprint | walk, at the rim run | fly, at the rim faster |
| Left stick sideways | steer | walk that way | fly that way |
| Left stick back | brake, then roll back | walk back | brake |
| Right stick sideways | turn the view in steps | turn in steps | turn in steps |
| Right stick up, down | | | climb, sink |
| A | the action offered here: get off, get on, take a bike, put the jetpack on, take off, fly home | same | same |
| B | map and menu | same | same |
| X | bell | | |
| Y | look straight ahead again | same | same |
| Right trigger | hop; in the menu: choose | jump; choose | choose |

- On foot and in the air "forward" is where the head looks. On the bike it is where the bike heads.
- The view and the way one goes are two things on foot and in the air: the stick sets the heading of the walker or the pack, seen from the head, and the view does not turn with it. So the shared code of walking and flying needs no movement sideways of its own.
- With the pack on, right stick up takes off, too, not only A.
- The triggers no longer pedal and brake; the stick is the only way, so there is one thing to learn.
- Whoever holds only hands into the picture reads "Bitte die Controller nehmen". A controller that falls asleep counts as let go: the bike rolls out, the jetpack hovers.

### The board: what one needs to know

A small board above the handlebar; on foot and in the air it hangs at the left hand. It shows the action for A in large letters ("A Absteigen"), the name of the street, speed, golden firs found, in the air the time left. Messages that the page shows as a note appear there for a few seconds. During the first minute it explains the left stick, then A, then B, one after the other, each until it was used once. No numbers about pictures or triangles, except with `?info`.

### Map and menu

From stage 1 on B opens a small menu: turning, darkening of the edge, sound, "Zurück auf die Strasse", "3D-Brille verlassen". In stage 3 it grows into the whole board.

B opens a board as large as a tray in front of the rider, everything stands still meanwhile. It shows the map of the game with the own place and the finds. A ray from the right hand points; the trigger jumps there: the picture goes dark, then one stands on the nearest way. Beside the map: time of day, season, snow, mist, sound, turning in steps or smoothly, darkening of the edge (off, light, strong), help, "3D-Brille verlassen". The choices are remembered.

### Comfort

- The head alone tilts the view, and nothing turns it on foot and in the air but the right stick. On the bike the view turns with the bike, as in the trial, smoothed; who does not like that chooses "Velo dreht in Schritten" in the menu, then the view follows in steps of 30 degrees through a very short dark picture. Horizon always level; no roll, pitch, shaking, change of the opening angle or opening flight.
- Heights change smoothly: kerbs, stairs, landings and hops are damped for the eye.
- The edge darkens with speed and turning, "light" at the start.
- In the air: 30 km/h, at the rim 45 (on the screen 43 and 60), softer getting under way, darkening one step stronger.
- Where the game moves the player by itself, putting on the pack, giving it back and the flight home, the picture is dark. For the flight home the board counts down five seconds first, and A stops it; when the five minutes are up it cannot be stopped.
- Every jump from place to place goes through a short dark picture.

### Body

On the bike: handlebar, arms and legs as in the trial, now with shoes. On foot and in the air: only two hands or gloves at the controllers, no body, because it never fits the real one.

## Speed

- Limits at 72 pictures a second, to be corrected with the numbers of the first ride: 150 draw calls and 1.0 million triangles for each eye in the lightest level, 250 and 1.5 million in the normal one.
- The level is chosen by itself: it starts light, goes up when there is room for ten seconds, comes down after two bad seconds, and does not swing to and fro. No button for it.
- How far one sees: riding and walking never less than 450 m, then haze in the colour of the sky. From the air the town and the hills have to be there up to the horizon, as plain shapes; what is saved there are details near the ground. This is checked with numbers before stage 4 is planned in detail.
- If the first numbers show less than 72 in the light level, making ground, streets and cyclists lighter comes before everything else in stage 1.
- From the trial: fronts of the old town as one mesh per block, no pass for depth only, one camera around both eyes for levels of detail and shadow.
- To be made lighter for the headset: ground, streets, cyclists. Walkers, kerbs, gardens and bus stops are there at every level, perhaps fewer. Tunnels get light at every level, on foot as well; the shaders made before the start include that light.

## The normal game

Loads and shows nothing of this. The headset part stays a file of its own, fetched only for a headset. Changes in shared files are kept small (a pause, headings set from outside, speeds of the pack, light in tunnels) and prove by the same pictures, the same tests and the size of the files that nothing else changed.

## When something goes wrong

Headset off, menu of the Quest or own menu open: the game waits; main.ts gets one switch for that. Session ends: the page is back with "Nochmals starten". Stuck: the board offers "Zurück auf die Strasse" as the action for A. Picture lost: a note on the page and a start one level lighter; after the second time in a row only the flat game is offered. Notes of the page that wait for a click never appear in the headset.

## Order of work

Each stage is published and tried by the user before the next begins. Until then the trial stays what a Quest gets; a stage under test has an address of its own (`?vr=neu`), so visitors never meet half a mode.

1. Riding for real: controls, board, level by itself, comfort.
2. Getting off, walking, bikes from the stands, finds.
3. Map and menu.
4. Jetpack.

Turning the real handlebar with both hands may follow as a fifth stage, if the user wants it.

## Checks

The stand-in for a headset and its scripts (both eyes, controllers, poses) and its scripts come from the trial into the repository (`tools/headset/`), not into the published game. With them, for every stage: all actions by controller alone, horizon level and eye on its place during a ride, a walk and a flight; draw calls and triangles at six places in eight directions; memory after ten starts. Speed and comfort can only be judged on the real headset, by the user, at the end of every stage.

## Left to the builder

Look of board, map and hands; inner structure; how the level measures; how smoothly heights are damped.
