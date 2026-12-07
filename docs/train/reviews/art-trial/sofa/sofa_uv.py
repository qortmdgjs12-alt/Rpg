"""Island packing for UV0 (material atlases) and UV1 (lightmap).  Pure numpy."""
import numpy as np


def pack_islands(rects, W, H, pad, lo=20.0, hi=6000.0):
    """rects: [(w_m, h_m)].  Shelf-pack at the largest px/metre that fits.  Returns (scale, [(x,y)])."""
    n = len(rects)

    def attempt(s, key):
        order = sorted(range(n), key=key)
        x = y = rowh = 0.0
        pos = [None] * n
        for k in order:
            w = rects[k][0] * s + 2 * pad
            h = rects[k][1] * s + 2 * pad
            if w > W or h > H:
                return None
            if x + w > W:
                x, y, rowh = 0.0, y + rowh, 0.0
            if y + h > H:
                return None
            pos[k] = (x + pad, y + pad)
            x += w
            rowh = max(rowh, h)
        return pos

    keys = [lambda k: -rects[k][1], lambda k: -rects[k][0], lambda k: -(rects[k][0] * rects[k][1])]
    best = (0, None)
    for key in keys:
        a, b = lo, hi
        ok = None
        for _ in range(40):
            m = (a + b) / 2
            p = attempt(m, key)
            if p is None:
                b = m
            else:
                a, ok = m, p
        if ok is not None and a > best[0]:
            best = (a, ok)
    return best


def layout(islands, W, H, pad):
    """islands: list of dict(uv=(T,3,2) metres). Writes isl['uv_out'] normalised 0..1, returns px/m."""
    rects, mins = [], []
    for isl in islands:
        u = isl['uv'].reshape(-1, 2)
        mn, mx = u.min(0), u.max(0)
        mins.append(mn)
        rects.append((float(mx[0] - mn[0]), float(mx[1] - mn[1])))
    s, pos = pack_islands(rects, W, H, pad)
    for isl, mn, p in zip(islands, mins, pos):
        isl['uv_out'] = ((isl['uv'] - mn) * s + np.array(p)) / np.array([W, H])
    return s


def tri_overlap_fraction(uv_tris, size=2048):
    """Rasterise triangles at size^2 and return (overlapped_pixels, covered_pixels).
    A pixel counts as overlapped if its centre lies inside two or more triangles
    (shared edges give zero-area contacts, so they never count)."""
    cnt = np.zeros((size, size), np.int16)
    P = uv_tris * size
    for t in P:
        x0, x1 = int(np.floor(t[:, 0].min())), int(np.ceil(t[:, 0].max()))
        y0, y1 = int(np.floor(t[:, 1].min())), int(np.ceil(t[:, 1].max()))
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a, b, c = t
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
        l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
        l3 = 1 - l1 - l2
        inside = (l1 > 1e-6) & (l2 > 1e-6) & (l3 > 1e-6)
        cnt[y0:y1 + 1, x0:x1 + 1] += inside
    return int((cnt > 1).sum()), int((cnt > 0).sum())
