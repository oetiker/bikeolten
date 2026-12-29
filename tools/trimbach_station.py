"""Ground of the station of Trimbach: level crossing up to the top of the rails, and the terrain below the platform that src/trimbach-station.ts draws.

Called by tools/build_world.py for the whole area. Numbers come from src/trimbach-plan.json, which the game reads too. The game draws the rails 0.24 m above the line of
the track, the terrain model has the street at the height of that line: here the whole place comes up by that much and falls off to the old ground within REACH.
"""
import json
import os

import numpy as np
from shapely.geometry import Polygon

PLAN = json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "trimbach-plan.json")))
O, U, R = (np.array(PLAN[k], float) for k in ("origin", "along", "right"))
P, UP, REACH = PLAN["platform"], PLAN["rail"] - 0.03, 7.0  # the street ends 3 cm below the top of the rails

LAND = 2.7  # metres from the track from which on the samples of the ground lie at the height of the platform


def places(x, z):
    """Station coordinates (s, d) of points of the game."""
    return (x - O[0]) * U[0] + (z - O[1]) * U[1], (x - O[0]) * R[0] + (z - O[1]) * R[1]


def track(rails):
    """Height of the track by s, from the finished lines [x, y, z, ...] of town.bin."""
    q = np.concatenate([np.reshape(r["p"], (-1, 3)) for r in rails])
    s, d = places(q[:, 0], q[:, 2])
    on = (np.abs(d) < 0.8) & (s > -60) & (s < 160)
    if on.sum() < 5:
        return None
    order = np.argsort(s[on])
    return lambda v: np.interp(v, s[on][order], q[on, 1][order])


def deck(s, d, level):
    """Top of the platform; nan beside it."""
    edge, house = (np.interp(s, *np.transpose(P[k])) for k in ("edge", "house"))
    back = np.where(s <= 39.8, 4.5, 3.5)
    h = level(s) + PLAN["rail"] + edge + (house - edge) * np.clip((d - 2.4) / 2.1, 0, 1)
    return np.where((s >= P["from"]) & (s <= P["to"]) & (d >= P["front"]) & (d <= back), h, np.nan)


def fade(t):
    t = np.clip(1 - t, 0, 1)
    return t * t * (3 - 2 * t)


def ground(dem, x0, z0, step, rails):
    """`dem` with sample (r, c) at x0 + (c + .5) * step, z0 + (r + .5) * step in the game."""
    level = track(rails)
    if level is None:
        return dem
    c0, r0 = int((O[0] - 125 - x0) / step), int((O[1] - 35 - z0) / step)
    out = dem.copy()
    r, c = np.mgrid[max(r0, 0):min(r0 + 60, dem.shape[0]), max(c0, 0):min(c0 + 80, dem.shape[1])]
    if not r.size:
        return dem
    s, d = places(x0 + (c + 0.5) * step, z0 + (r + 0.5) * step)
    old, line = dem[r, c].astype(float), level(s)
    # Distance to the crossing, and to the platform with house and shelter.
    cross = np.hypot(np.maximum(np.maximum(-7.5 - s, s - 6.5), 0), np.maximum(np.maximum(-2.2 - d, d - 9), 0))
    area = np.hypot(np.maximum(np.maximum(3 - s, s - 107), 0), np.maximum(np.maximum(1.5 - d, d - 8), 0))
    bed = (np.abs(d) < 1.3) & ((s > 8.2) | (s < -8.5))
    lift = np.where(bed, 0, np.maximum(fade(cross / REACH), np.where(d > 1.3, fade(area / REACH), 0)))
    # Behind the end of the platform the ground beside the track rises gently instead of in a step.
    lift = np.where((d > 1.3) & (s > P["to"] - 1), lift * np.clip((d - 1.3) / 2.5, 0, 1), lift)
    new = old + UP * lift
    flat = (s > -7.5) & (s < 8.2) & (np.abs(d) < 2.2)
    new[flat] = line[flat] + UP
    top = deck(s, np.clip(d, P["front"], np.where(s <= 39.8, 4.5, 3.5)), level)
    along = np.isfinite(top)
    front, behind = along & (d > 1.3) & (d < LAND) & (s > 8.5), along & (d >= LAND) & (d < 9)
    # Where the platform is still level with the rails, street and ground reach up to the kerb stones.
    new[front] = np.where(s[front] < 13, top[front] - 0.04, line[front])
    # Level below the floors of waiting house and shelter, and a sample further, so that the slope behind does not come in.
    hall = along & (d >= LAND) & (d < 9.6) & (s > 6) & (s < 21) | along & (d >= LAND) & (d < 9.2) & (s > 30) & (s < 42)
    new[behind] = np.maximum(new[behind], top[behind] - 0.04)
    new[hall] = top[hall] - 0.06
    out[r, c] = new
    print("station of Trimbach:", int((np.abs(new - old) > 0.005).sum()), "cells changed, most", round(float(np.abs(new - old).max()), 2), "m")
    return out


def paving(road, rail, east, north):
    """Asphalt up to the end of the rubber plates: the survey leaves a wedge of ballast there. `east`, `north`: the point (0, 0) of the game."""
    corners = [O + s * U + d * R for s, d in ((2, -1.6), (PLAN["crossing"]["to"] + 0.1, -1.6), (PLAN["crossing"]["to"] + 0.1, 1.6), (2, 1.6))]
    wedge = Polygon([(east + x, north - z) for x, z in corners])
    return road.union(wedge), rail.difference(wedge)


def lift(roads, rails):
    """Ways over the platform get its height."""
    level, n = track(rails), 0
    if level is None:
        return
    for road in roads:
        p = np.reshape(road["p"], (-1, 3)).copy()
        s, d = places(p[:, 0], p[:, 2])
        h = deck(s, d, level)
        on = np.isfinite(h)
        if on.any():
            p[on, 1] = h[on]
            road["p"], n = np.round(p, 3).ravel().tolist(), n + int(on.sum())
    print("station of Trimbach:", n, "points of ways on the platform")
