# The wait before the ride: the town grows out of its map

Status: approved by Tobias, 30 December 2026. His idea. Built after the map in the headset.

## Why
The game takes long to load and that is boring. Measured on 30 December on a fast Mac, headless Chrome: 7.5 s at the first visit, 4 s when the files are in the cache. Phones and the Quest were not measured and are probably slower. About 3 s of the first visit are the download. The rest is building, and for 2.4 to 2.5 s of it the page stands completely still.

## What one sees
1. The map of Olten and Trimbach lies flat like a tabletop, seen from high above, and turns slowly. Title, text and button stand over it as today.
2. Houses grow out of the map in a wave that starts at the Bahnhofbrücke (or at `?x=&z=`) and runs outwards. Trees follow, then the golden beams of the firs.
3. The wave follows the real progress. It replaces the white bar, and there is no made-up waiting.
4. "Losfahren" can be pressed from the first picture on. Whoever presses early reads "Gleich geht es los", and the dive starts by itself as soon as the town is ready.
5. The dive: the camera falls towards the bike, passes a thin cloud, and behind it lies the real town. The rest is the flight of today. Without a press the camera goes on circling over the finished town, as it does now.

## Goals
- First picture of the map at most 0.5 s after the program has arrived.
- No standstill longer than 100 ms on the Mac until the button is ready, so the movement is smooth.
- "Ready" comes no later than today, at either visit; the easy speed-ups below should make it earlier.
- The game after the dive is the same as before, to the pixel.

## Not goals
No game or quiz while waiting. No sound before the press, browsers forbid it. No new data files. The headset gets nothing of its own: the page on the Quest shows the same prologue, and "3D-Brille starten" comes when the town is ready.

It would be a failure if the show made the wait longer, or stuttered on an iPhone.

## Approaches
- **A, chosen by Tobias: real 3D.** Map as a tabletop, houses rise, dive to the bike. Most work, because the building of the game has to be cut into pieces. Most effect.
- B, flat: the drawn map fills with coloured houses and fades into the flight of today. Less work, light on phones, little effect.
- C, only faster. Helps, but the rest of the wait stays boring. Its easy parts go into A.

## How
- **`src/prologue.ts`**, a scene of its own drawn by the same renderer, thrown away after the dive: the map `map.webp` (0.26 MB) on a plane; houses and trees from `far.bin` (0.41 MB) in very simple materials, height by a wave in the shader; beams at the places of the firs. Both files are fetched today anyway, but only later; now they come first, and the textures of the streets after them.
- **Why a cloud**: the table and the real town look different. The change from one scene to the other happens inside the white, with the same camera on both sides.
- **Cutting the standstill**: `main()` builds one part, lets a picture through, builds the next. Five parts are too long in one piece and need cuts inside, measured today: facades 0.6 s, `Life` 0.5 s, first picture 0.5 s, `Bike` 0.45 s, `Nature` 0.25 s. The generators with a time budget in `src/tiles.ts` and `src/far.ts` are the pattern.
- **Easy speed-ups**: the five textures (2.2 MB of JPEG) as WebP, if no difference is seen side by side; whatever is not needed for the first picture of the ride is built after "ready".
- **Weak devices**: level `safe`, and whoever asks for less motion, get the map with standing houses and a fade, without wave, turning and dive. If the prologue fails for any reason, the cover of today appears and loading goes on.

## Checks
- Times of all steps and the longest standstill, before and after, in turns: Mac, and an imitated phone with slowed processor and line; first and second visit.
- Pictures of every stage by day, wide and upright, looked at by eye.
- Early press, late press, no press, press with a real touch; `?x=&z=`; `?vr`; `?q=safe`; less motion; a file that arrives late or never.
- `tools/headset/normal.mjs`: the game afterwards is the same as before.
- Memory after the dive as before: nothing of the prologue stays.
- Then on the real iPhone and the Quest, by Tobias.

## Calls made without asking
The turning is slow, about two degrees a second. The wave starts at the bike's place. The map is shown by day and in summer colours. Returning visitors see the same, only shorter.
