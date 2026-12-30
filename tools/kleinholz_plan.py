"""Plan of the grounds of the school Kleinholz: outlines of lawns, gravel, water, hedges and walls from the official survey, and the finished height of
the ground, written to src/kleinholz.json. The terrain model is older than the school and shows its building site, so between the ways around, which are
right, and the level paving at the house the ground is laid smoothly.

    .venv/bin/python tools/kleinholz_plan.py
"""
import json, sqlite3
from pathlib import Path
import numpy as np, rasterio
from shapely import wkb, union_all, transform
from shapely.geometry import Point, Polygon

ROOT = Path(__file__).resolve().parent.parent
RAW, X, Z = ROOT / 'data/raw', 2635200, 1244500
LEVEL, COURT = 418.05, 418.15  # paving at the house, sports court
# One point in each piece of the survey that belongs to the grounds.
LAWNS = [(-150, 880), (-128.5, 895), (-167, 915), (-145, 930), (-150, 945), (-155, 976), (-185, 955), (-228, 950)]
HEDGES = [(-134, 970), (-215, 965.3), (-129, 925)]
GRAVEL = dict(climb=(-157, 903), swing=(-182, 971))
# What the survey does not have as one piece: paving, the strip of gravel at the gymnasium, the court and the asphalt beside it.
SLAB = [(-197.5, 909.9), (-192.3, 901.67), (-190.78, 902.6), (-177.73, 882.04), (-161.94, 857.07), (-156.5, 857.54), (-174.31, 885.82), (-186.96, 905.77), (-155.05, 926.0), (-157.7, 932.99), (-166.33, 946.62), (-172.9, 944.48), (-164.32, 930.91)]
NORTH_WEST = [(-224.1, 886.7), (-220.8, 885.8), (-210.4, 892.4), (-212.4, 895.5), (-208.8, 897.8), (-212.7, 904), (-216.35, 901.66), (-222.9, 912.06), (-219.3, 914.4), (-221.9, 918.5), (-225.5, 916.2), (-230.4, 923.95), (-234.7, 925), (-213.5, 893.5)]
COURT_AT = [(-293.5, 914.3), (-282.0, 896.2), (-258.9, 910.9), (-270.4, 929.0)]
SITE = [(-156.5, 857.5), (-140.4, 865.4), (-128.5, 873), (-124, 876.4), (-126, 909), (-129.5, 911), (-134.4, 953), (-133, 992), (-150, 992), (-168, 988), (-186.5, 984), (-246, 947), (-270, 932), (-293.5, 914.3), (-282, 896.2),
        (-258.9, 910.9), (-235, 926), (-206.4, 958), (-197.4, 909.8), (-192.6, 902.2), (-165.8, 859.8), (-162, 857)]


def survey():
    c = sqlite3.connect(f'file:{RAW}/survey-2581/2581.ch.so.agi.av.mopublic.gpkg?mode=ro', uri=True); out = []
    for t in ('bodenbedeckung', 'einzelobjekt_flaeche'):
        col = c.execute('select column_name from gpkg_geometry_columns where table_name=?', (t,)).fetchone()[0]; names = [k[1] for k in c.execute(f'pragma table_info("{t}")')]; g = names.index(col)
        for r in c.execute(f'select * from "{t}"'):
            if not r[g]: continue
            s = wkb.loads(r[g][8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[r[g][3] >> 1 & 7]:]); q = s.centroid
            if -400 < q.x - X < 0 and 800 < Z - q.y < 1100: out.append(([v for v in r if isinstance(v, str)], transform(s, lambda p: np.c_[p[:, 0] - X, Z - p[:, 1]])))
    return out


def ring(s, fine=0.04):
    s = max(getattr(s, 'geoms', [s]), key=lambda p: p.area).simplify(fine); return [round(v, 2) for p in list(s.exterior.coords)[:-1] for v in p]


def ground(site, level):
    """Heights on the samples of the tiles, every 2 m at odd coordinates."""
    x0, z0, cols, rows = -299, 853, 89, 72; xs, zs = x0 + 2 * np.arange(cols), z0 + 2 * np.arange(rows); h = np.zeros((rows, cols))
    for f in ('terrain-2634-1243', 'terrain-2635-1243'):
        p = RAW / f; p = next(p.glob('*.tif')) if p.is_dir() else p
        with rasterio.open(p) as d:
            a, t = d.read(1), ~d.transform
            for r, z in enumerate(zs):
                for c, x in enumerate(xs):
                    i, j = (int(np.floor(v)) for v in t * (x + X, Z - z))
                    if 0 <= i < d.width and 0 <= j < d.height: h[r, c] = a[j, i]
    free = np.zeros(h.shape, bool)
    for r, z in enumerate(zs):
        for c, x in enumerate(xs):
            p = Point(x, z); free[r, c] = site.contains(p)
            for s, y in level:
                if s.distance(p) < 1.5: h[r, c], free[r, c] = y, False; site_in[r, c] = True
    keep = h.copy(); h[free] = LEVEL
    for _ in range(4000):
        m = h.copy(); m[1:-1, 1:-1] = (h[:-2, 1:-1] + h[2:, 1:-1] + h[1:-1, :-2] + h[1:-1, 2:]) / 4; h = np.where(free, m, keep)
    return [x0, z0, cols, rows], h, free


site_in = np.zeros((72, 89), bool)
if __name__ == '__main__':
    all_ = survey(); at = lambda p, *kinds: next(s for n, s in all_ if s.contains(Point(p)) and (not kinds or n[0] in kinds or any(k in n for k in kinds)))
    soft = ('Gartenanlage',); out = {}
    out['lawns'] = [ring(at(p, *soft)) for p in LAWNS]; out['hedges'] = [ring(at(p, 'Hecke')) for p in HEDGES]
    out['gravel'] = [ring(at(p, 'uebrige_befestigte')) for p in GRAVEL.values()]; out['pond'] = ring(at((-168.5, 979), 'stehendes Gewaesser'), 0.08)
    house = at((-200, 930), 'Gebaeude'); basin = next(s for n, s in all_ if 'Brunnen' in n and s.centroid.x > -180 and s.centroid.x < -150)
    out['basin'] = [round(v, 2) for p in list(basin.minimum_rotated_rectangle.exterior.coords)[:4] for v in p]
    walls = [s for n, s in all_ if 'Mauer' in n and Polygon(SITE).buffer(3).contains(s)]; out['walls'] = [ring(s, 0.02) for s in walls]
    out['slab'] = [v for p in SLAB for v in p]; out['side'] = [v for p in NORTH_WEST for v in p]
    # Paths: what is left between lawns, gravel, water, walls and paving east and south of the house.
    soft_ = union_all([s.buffer(0.02) for n, s in all_ if n[0] in ('Gartenanlage', 'Hecke', 'stehendes Gewaesser', 'Gebaeude', 'Parkplatz', 'Strasse_Weg', 'Trottoir') or 'uebrige_befestigte' in n and s.area < 400 or 'Mauer' in n or 'Gartenanlage' in n or 'Hecke' in n or 'Gebaeude' in n or 'stehendes Gewaesser' in n])
    rest = Polygon(SITE).buffer(0).difference(union_all([soft_, Polygon(SLAB)])).buffer(-0.25).buffer(0.25)
    out['paths'] = [ring(s, 0.05) for s in rest.geoms if s.area > 5 and s.centroid.x > -190]; print('paths', [(round(s.area), len(s.interiors), round(s.centroid.x), round(s.centroid.y)) for s in rest.geoms if s.area > 2])
    slab, court = Polygon(SLAB), Polygon(COURT_AT); site = union_all([Polygon(SITE).buffer(0), slab, court])
    shape, h, free = ground(site, [(slab, LEVEL), (Polygon(NORTH_WEST), LEVEL), (house, LEVEL), (court, COURT)]); known = free | site_in
    low = 417.0; q = np.where(known, np.clip(np.round((h - low) * 50), 0, 200).astype(int), -1)
    out['ground'] = dict(at=shape, low=low, unit=0.02, h=''.join(' ' if v < 0 else chr(35 + v) if v < 57 else chr(36 + v) if v < 90 else chr(0xa1 + v) for v in q.ravel()))
    (ROOT / 'src/kleinholz.json').write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False)); print({k: len(v) for k, v in out.items()}, 'heights', h[known].min().round(2), h[known].max().round(2))
