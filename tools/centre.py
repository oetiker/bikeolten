"""Move the OpenStreetMap lines into the surveyed streets, and measure how wide the streets are there.

The survey knows where the asphalt lies but nothing about names, directions or connections; OpenStreetMap knows those,
but its lines lie up to a few metres off. So every line is shifted sideways to the middle of the surveyed cross-section.
Crossings are shared points of several lines and are moved only once, so the net stays connected.
"""
import numpy as np

REACH = 14.0  # how far a cross-section looks to each side
FAR = 4.0  # no line moves further than this
STEP = 0.125
CALM = 8.0  # metres over which a shift may change


def points(line, step=4.0):
    """The line's own vertices and points in between, at most `step` apart."""
    c, out = np.array(line.coords)[:, :2], []
    for a, b in zip(c[:-1], c[1:]):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step)))
        out += [a + (b - a) * k / n for k in range(n)]
    return np.array(out + [c[-1]])


def normals(p):
    """Unit vectors to the left of a polyline, at its points."""
    d = np.diff(p, axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    m = np.vstack([d[:1], d[:-1] + d[1:], d[-1:]])
    m /= np.maximum(np.hypot(*m.T), 1e-9)[:, None]
    return np.column_stack([-m[:, 1], m[:, 0]])


OFFSET = np.arange(-REACH, REACH + STEP / 2, STEP)


def section(kinds, p, n):
    """What the survey says along the cross-sections: one row per point, from right to left."""
    at = p[:, None, :] + OFFSET[None, :, None] * n[:, None, :]
    return kinds(at[..., 0], at[..., 1])


def spans(row, gap=0.4):
    """Runs of True as (from, to) in metres; gaps narrower than `gap` are closed."""
    edge = np.flatnonzero(np.diff(np.r_[False, row, False].astype(np.int8)))
    runs = [[OFFSET[a] - STEP / 2, OFFSET[b - 1] + STEP / 2] for a, b in zip(edge[::2], edge[1::2])]
    out = runs[:1]
    for r in runs[1:]:
        if r[0] - out[-1][1] < gap:
            out[-1][1] = r[1]
        else:
            out.append(r)
    return out


def nearest(runs, reach, widest):
    """The run under the line, or the next one beside it, if it is a plausible street."""
    runs = [r for r in runs if max(r[0], -r[1], 0) < reach]
    if not runs:
        return None
    r = min(runs, key=lambda r: (max(r[0], -r[1], 0), abs(r[0] + r[1])))
    return r if r[1] - r[0] < widest and r[0] > -REACH and r[1] < REACH and r[1] - r[0] > 0.8 else None


def measure(line, kinds, codes):
    """Middle (metres to the left), width and trust at every point of a line."""
    rows = section(kinds, line["p"], normals(line["p"]))
    middle, wide = np.zeros(len(rows)), np.full(len(rows), np.nan)
    line["island"] = np.zeros(len(rows), bool)
    for i, row in enumerate(rows):
        road = row == codes["road"]
        if line["foot"]:
            r = nearest(spans(row == codes["pavement"]), 3.0, 8) or nearest(spans(road), 1.5, 6)
        else:
            # An island in the middle belongs to a street with traffic both ways, unless there is room for both beside it.
            r = nearest(spans(road), FAR, 9 if line["yard"] else 2 * REACH)  # a way across a yard is not as wide as the yard
            if not line["oneway"] and not line["yard"] and not (r and r[1] - r[0] > 0.75 * line["usual"]):
                r = nearest(spans(road | (row == codes["island"])), FAR, 2 * REACH) or r
            line["island"][i] = row[len(row) // 2] == codes["island"]
        if r:
            middle[i], wide[i] = (r[0] + r[1]) / 2, r[1] - r[0]
    ok = np.isfinite(wide) & (np.abs(middle) < FAR + 1)
    # Where another street joins, the cross-section opens up: that says nothing about this street.
    usual = np.array([np.percentile(w[np.isfinite(w)], 35) if np.isfinite(w := wide[max(0, i - 6):i + 7]).any() else np.nan for i in range(len(wide))])
    ok &= ~(wide > usual * 1.3 + 0.5)
    k = np.flatnonzero(ok)
    line["w"] = np.interp(np.arange(len(wide)), k, wide[k]) if len(k) else np.full(len(wide), line["usual"])
    if len(k):
        pad = np.pad(line["w"], 1, mode="edge")
        line["w"] = np.median([pad[:-2], pad[1:-1], pad[2:]], axis=0)
    return middle, ok


def centre(lines, kinds, codes, pinned, blocked, known=None):
    """Shift all lines at once. Each line has p, foot, yard, oneway, usual (width); p is replaced, w and island are added.
    Points that would end up inside a house (blocked) stay where they were, and the others follow them.
    `known`: shifts that are fixed beforehand, by the point (rounded to 0.1 m)."""
    index, ids = {}, []
    for line in lines:
        ids.append(np.array([index.setdefault((round(x, 1), round(y, 1)), len(index)) for x, y in line["p"]]))
    n = len(index)
    # Least squares: every measured point pulls to its middle, neighbours want the same shift, and nothing moves without a reason.
    A, rhs, a, b, stiff = np.zeros((n, 2, 2)), np.zeros((n, 2)), [], [], []
    A[:] = np.eye(2) * 0.02
    before = []
    for line, at in zip(lines, ids):
        middle, ok = measure(line, kinds, codes)
        side, hold = normals(line["p"]), pinned(line)
        ok &= ~hold
        np.add.at(A, at[ok], side[ok][:, :, None] * side[ok][:, None, :])
        np.add.at(rhs, at[ok], side[ok] * middle[ok][:, None])
        np.add.at(A, at[hold], np.eye(2) * 50)
        long = np.maximum(np.hypot(*np.diff(line["p"], axis=0).T), 1.0)
        a.append(at[:-1]), b.append(at[1:]), stiff.append((CALM / long) ** 2 * np.minimum(1, long / 4))
        before.append((middle, ok))
    a, b, stiff = np.concatenate(a), np.concatenate(b), np.concatenate(stiff)[:, None]

    fixed = np.array([index[q] for q in known or {} if q in index], int)
    shifts = np.array([v for q, v in (known or {}).items() if q in index]).reshape(-1, 2)
    A[fixed] = np.eye(2) * 500
    rhs[fixed] = 500 * shifts

    def times(x):
        y, d = np.einsum("ijk,ik->ij", A, x), stiff * (x[a] - x[b])
        np.add.at(y, a, d)
        np.add.at(y, b, -d)
        return y

    def solve():
        x, r = np.zeros((n, 2)), rhs.copy()
        q, rr = r.copy(), float((r * r).sum())
        for _ in range(600):  # conjugate gradients
            Aq = times(q)
            k = rr / max(float((q * Aq).sum()), 1e-30)
            x, r = x + k * q, r - k * Aq
            rr, old = float((r * r).sum()), rr
            if rr < 1e-6:
                break
            q = r + q * rr / old
        return x * np.minimum(1, FAR / np.maximum(np.hypot(*x.T), 1e-9))[:, None]

    flat = np.concatenate([line["p"] for line in lines])
    home = np.zeros((n, 2))
    home[np.concatenate(ids)] = flat
    k = np.linspace(0, 1, 11)[None, :, None]
    held = np.zeros(n, bool)
    for _ in range(12):
        x = solve()
        q = home + x
        way = q[a][:, None] * (1 - k) + q[b][:, None] * k
        bad = blocked(way[..., 0], way[..., 1]).any(1)
        new = np.unique(np.r_[a[bad], b[bad]])
        new = np.setdiff1d(new[~held[new]], fixed)
        if not len(new):
            break
        held[new] = True
        A[new] += np.eye(2) * 500
        rhs[new] = 0
    x[fixed] = shifts
    left = []
    for line, at, (middle, ok) in zip(lines, ids, before):
        side = normals(line["p"])
        if not line["foot"]:
            left.append(np.column_stack([middle, middle - (x[at] * side).sum(1)])[ok])
        line["p"] = line["p"] + x[at]
    left = np.abs(np.concatenate(left))
    return dict(points=n, held=int(held.sum()), measured=len(left), before=np.percentile(left[:, 0], [50, 90, 99]).round(2).tolist(),
                after=np.percentile(left[:, 1], [50, 90, 99]).round(2).tolist(), moved=np.percentile(np.hypot(*x.T), [50, 90, 100]).round(2).tolist())


def off_walls(paths, others, blocked, clear=0.95, far=0.8):
    """Moves points of paths that run along a wall away from it (in place) until `clear` metres are free, at most `far`. Points that others
    share stay. Returns how many moved."""
    fixed = {tuple(q) for r in others for q in r["p"].round(1).tolist()}
    p = np.unique(np.concatenate([r["p"].round(1) for r in paths]), axis=0)
    turn = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    around, new = np.column_stack([np.cos(turn), np.sin(turn)]), {}
    ring = np.concatenate([around * k * clear for k in (0.4, 0.7, 1)])
    near = blocked(p[:, :1] + ring[:, 0], p[:, 1:] + ring[:, 1])
    for q, walls in zip(p[near.any(1)], near[near.any(1)]):
        if tuple(q.tolist()) in fixed or blocked(*q):
            continue
        shift = [(walls.sum(), 0, q)]
        for k in (0.2, 0.4, 0.6, far):
            for d in around:
                x = q + d * k
                shift.append((blocked(x[0] + ring[:, 0], x[1] + ring[:, 1]).sum(), k, x))
        best = min(shift, key=lambda s: (s[0], s[1]))
        if best[1]:
            new[tuple(q.tolist())] = best[2] - q
    for r in paths:
        r["p"] = r["p"] + [new.get(tuple(q), (0, 0)) for q in r["p"].round(1).tolist()]
    return len(new)
