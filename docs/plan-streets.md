# Accurate streets for Velo Olten: findings (27.12.2026) and plan

Source of shapes: official cadastral survey, canton Solothurn, open ("Freie Nutzung"), no registration.
- Olten, 10.2 MB: https://files.geo.so.ch/ch.so.agi.av.mopublic/aktuell/2581.ch.so.agi.av.mopublic.gpkg.zip
- Trimbach (north edge), 5.9 MB: https://files.geo.so.ch/ch.so.agi.av.mopublic/aktuell/2500.ch.so.agi.av.mopublic.gpkg.zip
Deck heights: swissSURFACE3D raster 0.5 m, tiles 2635-1244 and 2635-1243, 12.6-15.2 MB each:
  https://data.geo.admin.ch/ch.swisstopo.swisssurface3d-raster/swisssurface3d-raster_2023_{T}/swisssurface3d-raster_2023_{T}_0.5_2056_5728.tif
Credit: "Amtliche Vermessung: Amt für Geoinformation Kanton Solothurn" with link; swisstopo as today.
Fallback without any download: osm.json holds man_made=bridge outlines (Bahnhofbrücke 2553 m², Alte Brücke 673 m²).

Measured: Bahnhofbrücke one polygon 2505 m², 23.8 m wide (24.5 at the west end): pavement 4.3 south, carriageway 14.2, pavement 5.3 north,
2 piers 20.9 x 1.2 m, 1 m walls along the long edges; deck rises 396.3 -> 396.9 mid-span -> 396.5. Alte Brücke 696 m², 7.8 m wide, 5 piers; the
raster shows its roof, so take the deck from its ends. In the box: Strasse_Weg 206 areas, Trottoir 189, Verkehrsinsel 98, uebrige_befestigte
1757, 25 bridges, 32 piers. Field names from the published model, not yet seen in the file (mopublic_bodenbedeckung, art_txt, geometrie).

Order: 1 loader (fetch.sh, clip to box). 2 bridges as records: outline, surface parts, piers, height profile along the axis; OSM lines no longer
make decks. 3 world.ts deck()/addDeck by polygon and profile; street.ts bridges() from outline, railings at outer edges only, none where a road
goes on. 4 ground masks from land cover (OSM surface=sett still decides cobbles). 5 kerbs as thin strips along the border road/pavement, not in
the collision. 6 OSM lines stay for names and routing, shifted into the shapes, with real local widths. 7 later: stairs, walls, fountains.
Risks: bike.free() blocks steps over 0.45 m, so overlap deck and terrain by 1-2 m and level the whole end edge; do not add the 851 walls to the
collision; rail over road needs a list of decks per place. Test: robot and unreachable before/after, ride both edges of every deck and every end.
