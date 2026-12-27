#!/usr/bin/env bash
# Fetch the open geodata for the Olten starter area (about 290 MB).
# Each download gets its own directory; existing files are kept.
set -euo pipefail
raw="$(cd "$(dirname "$0")/.." && pwd)/data/raw"
base=https://data.geo.admin.ch
get() { # subdir url
  local out="$raw/$1/$(basename "$2")"
  [ -s "$out" ] && return 0
  mkdir -p "$raw/$1"
  curl -fsS --retry 3 -m 300 -o "$out.part" "$2" && mv "$out.part" "$out"
}
pids=()
for s in 1088-42 1088-44; do
  n=swissbuildings3d_3_0_2024_$s
  get "buildings-$s" "$base/ch.swisstopo.swissbuildings3d_3_0/$n/${n}_2056_5728.gdb.zip" & pids+=($!)
done
for e in 2634 2635; do for n in 1243 1244 1245; do
  t=$e-$n
  get "terrain-$t" "$base/ch.swisstopo.swissalti3d/swissalti3d_2025_$t/swissalti3d_2025_${t}_2_2056_5728.tif" & pids+=($!)
  get "image-$t" "$base/ch.swisstopo.swissimage-dop10/swissimage-dop10_2024_$t/swissimage-dop10_2024_${t}_2_2056.tif" & pids+=($!)
done; done
# Heights of the bridge decks: the surface model, where there are bridges (the last fourteen squares are for the whole area)
for t in 2635-1243 2635-1244 2632-1246 2633-1240 2633-1246 2634-1240 2634-1241 2634-1244 2635-1245 2635-1246 2636-1246 \
  2633-1243 2633-1244 2634-1245 2634-1246 2636-1245; do
  get "surface-$t" "$base/ch.swisstopo.swisssurface3d-raster/swisssurface3d-raster_2023_$t/swisssurface3d-raster_2023_${t}_0.5_2056_5728.tif" & pids+=($!)
done
# Shapes of streets, pavements and bridges: official survey of the canton of Solothurn, Olten (2581) and Trimbach (2500)
for c in 2581 2500; do
  get "survey-$c" "https://files.geo.so.ch/ch.so.agi.av.mopublic/aktuell/$c.ch.so.agi.av.mopublic.gpkg.zip" & pids+=($!)
done
for p in "${pids[@]}"; do wait "$p"; done
for c in 2581 2500; do
  ls "$raw/survey-$c"/*.gpkg >/dev/null 2>&1 || unzip -q -d "$raw/survey-$c" "$raw/survey-$c/$c.ch.so.agi.av.mopublic.gpkg.zip"
done
