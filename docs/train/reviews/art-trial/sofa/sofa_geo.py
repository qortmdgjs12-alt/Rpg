"""Night Express prop_sofa_1 — pure-numpy geometry (no bpy).

One ring-grid definition per part drives BOTH the low-poly game mesh and the dense
"high-poly" bake source (a chord-length cubic-Hermite surface that passes exactly
through the low-poly vertices), so the baked normal map corrects shading instead of
fighting a different shape.

Blender frame (Z-up): +X width, front of the sofa = -Y, back = +Y, floor z = 0, pivot at
floor centre.  glTF export (+Y up) turns Blender -Y into game +Z, i.e. front = +Z.
"""
import math
import numpy as np

# ----------------------------------------------------------------------------- helpers
def _hermite_axis0(P, closed, ks):
    """Densify P (n, ...,3) along axis 0.  ks[i] = subdivisions of segment i->i+1."""
    n = P.shape[0]
    eps = 1e-12
    if closed:
        Pp, Pm = np.roll(P, -1, 0), np.roll(P, 1, 0)
        L = np.linalg.norm(Pp - P, axis=-1, keepdims=True)
        d = (Pp - Pm) / (np.roll(L, 1, 0) + L + eps)
        nseg = n
    else:
        L = np.linalg.norm(P[1:] - P[:-1], axis=-1, keepdims=True)
        d = np.empty_like(P)
        d[1:-1] = (P[2:] - P[:-2]) / (L[:-1] + L[1:] + eps)
        d[0] = (P[1] - P[0]) / (L[0] + eps)
        d[-1] = (P[-1] - P[-2]) / (L[-1] + eps)
        nseg = n - 1
    out = []
    for i in range(nseg):
        k = int(ks[i]); j = (i + 1) % n
        t = (np.arange(k) / k).reshape((k,) + (1,) * (P.ndim - 1))
        h00 = 2 * t**3 - 3 * t**2 + 1; h10 = t**3 - 2 * t**2 + t
        h01 = -2 * t**3 + 3 * t**2;    h11 = t**3 - t**2
        out.append(h00 * P[i] + h10 * (d[i] * L[i]) + h01 * P[j] + h11 * (d[j] * L[i]))
    if not closed:
        out.append(P[-1:][None][0])
    return np.concatenate(out, 0)


def dense_grid(rings, closed_ring, closed_sweep, spacing):
    """rings (R,N,3) -> dense (R',N',3) following the same cubic surface."""
    R, N, _ = rings.shape
    def ks_for(arr, axis, closed):
        # arr rings indexed [R,N,3]; segment lengths along `axis`, max over the other axis
        a = np.moveaxis(arr, axis, 0)
        b = np.roll(a, -1, 0) if closed else a[1:]
        a = a if closed else a[:-1]
        L = np.linalg.norm(b - a, axis=-1)
        L = L.reshape(L.shape[0], -1).max(1)
        return np.maximum(2, np.ceil(L / spacing)).astype(int)
    kr = ks_for(rings, 1, closed_ring)
    A = _hermite_axis0(np.swapaxes(rings, 0, 1), closed_ring, kr)
    A = np.swapaxes(A, 0, 1)
    ks = ks_for(A, 0, closed_sweep)
    D = _hermite_axis0(A, closed_sweep, ks)
    return D, np.concatenate([[0], np.cumsum(ks)]), np.concatenate([[0], np.cumsum(kr)])


def grid_tris(R, N, closed_ring, closed_sweep, off=0):
    """Index triangles for a (R,N) grid whose vertex id = off + j*N + i."""
    Rq = R if closed_sweep else R - 1
    Nq = N if closed_ring else N - 1
    j, i = np.meshgrid(np.arange(Rq), np.arange(Nq), indexing='ij')
    j2, i2 = (j + 1) % R, (i + 1) % N
    a, b, c, d = j * N + i, j * N + i2, j2 * N + i2, j2 * N + i
    t1 = np.stack([a, b, c], -1).reshape(-1, 3)
    t2 = np.stack([a, c, d], -1).reshape(-1, 3)
    return off + np.concatenate([t1, t2], 0)


def tri_normals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    return n


def vertex_normals(V, T):
    fn = tri_normals(V, T)
    vn = np.zeros_like(V)
    for k in range(3):
        np.add.at(vn, T[:, k], fn)
    return vn / (np.linalg.norm(vn, axis=1, keepdims=True) + 1e-12)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def arc(cx, cz, r, a0, a1, n):
    ph = np.radians(np.linspace(a0, a1, n))
    return np.stack([cx + r * np.cos(ph), cz + r * np.sin(ph)], -1)


def rounded_rect(hx, hy, rc, cx=0.0, cy=0.0):
    """20-point CCW rounded rectangle: 4 edge midpoints + 4 corners x 4 points (30 deg steps)."""
    pts = [(hx, 0.0)]
    for (sx, sy, a0, mid) in [(1, 1, 0, (0.0, hy)), (-1, 1, 90, (-hx, 0.0)),
                              (-1, -1, 180, (0.0, -hy)), (1, -1, 270, None)]:
        for a in (a0, a0 + 30, a0 + 60, a0 + 90):
            pts.append((sx * (hx - rc) + rc * math.cos(math.radians(a)),
                        sy * (hy - rc) + rc * math.sin(math.radians(a))))
        if mid is not None:
            pts.append(mid)
    P = np.array(pts)
    P[:, 0] += cx; P[:, 1] += cy
    return P


# ----------------------------------------------------------------------------- loft
class Loft:
    def __init__(self, name, mat, rings, closed_ring=True, closed_sweep=False,
                 cap0=None, cap1=None, col_w=None, row_w=None, grain='ring',
                 hidden_ring=None, spacing=0.0035, tags=()):
        self.name, self.mat = name, mat
        self.rings = np.asarray(rings, float)
        self.closed_ring, self.closed_sweep = closed_ring, closed_sweep
        self.cap0, self.cap1 = cap0, cap1            # dict(center=(3,), dome=float, rings=int) | None
        R, N, _ = self.rings.shape
        nseg = N if closed_ring else N - 1
        self.col_w = np.ones(nseg) if col_w is None else np.asarray(col_w, float)
        nrow = R if closed_sweep else R - 1
        self.row_w = np.ones(nrow) if row_w is None else np.asarray(row_w, float)
        self.grain = grain                            # 'ring' | 'sweep': which axis is island u
        self.spacing = spacing
        self.tags = tags
        self._orient()

    # outward orientation: +1 if (ring x sweep) faces away from the part centroid
    def _orient(self):
        V, T, *_ = self.low_raw()
        n = tri_normals(V, T)
        c = V[T].mean(1) - V.mean(0)
        s = np.sign((n * c).sum(1).sum())
        self.flip = s < 0

    # ---- low-poly --------------------------------------------------------------
    def low_raw(self):
        R, N, _ = self.rings.shape
        V = [self.rings.reshape(-1, 3)]
        T = [grid_tris(R, N, self.closed_ring, self.closed_sweep)]
        caps = []
        for which, cap in ((0, self.cap0), (1, self.cap1)):
            if cap is None:
                continue
            ring = self.rings[0] if which == 0 else self.rings[-1]
            vid = sum(len(v) for v in V)
            V.append(np.asarray(cap['center'], float)[None])
            base = 0 if which == 0 else (R - 1) * N
            idx = np.arange(N)
            tri = np.stack([base + idx, base + (idx + 1) % N, np.full(N, vid)], -1)
            T.append(tri if which == 1 else tri[:, ::-1])
            caps.append((which, vid))
        return np.concatenate(V, 0), np.concatenate(T, 0), caps

    def low(self, weighted=True):
        """-> V (Nv,3), T (Nt,3), uv (Nt,3,2) island-local metres, isl (Nt,) local island ids."""
        R, N, _ = self.rings.shape
        V, T, caps = self.low_raw()
        Rr = R
        # per-ring cumulative lengths along ring (weighted), centred
        ringP = self.rings
        segs = np.linalg.norm(np.roll(ringP, -1, 1) - ringP, axis=-1)  # (R,N) (closed)
        if not self.closed_ring:
            segs = segs[:, :-1]
        col_w = self.col_w if weighted else np.ones_like(self.col_w)
        row_w = self.row_w if weighted else np.ones_like(self.row_w)
        segs = segs * col_w[None, :]
        U = np.concatenate([np.zeros((R, 1)), np.cumsum(segs, 1)], 1)           # (R, N+1)
        Ucen = (U.max() - U[:, -1:]) / 2.0
        U = U + Ucen
        rowd = np.linalg.norm(ringP[1:] - ringP[:-1], axis=-1).mean(1) if not self.closed_sweep \
            else np.linalg.norm(np.roll(ringP, -1, 0) - ringP, axis=-1).mean(1)
        rowd = rowd * row_w
        Vv = np.concatenate([[0], np.cumsum(rowd)])                               # (R+1) (closed_sweep) or R
        # triangle uv from grid ids
        Rq = R if self.closed_sweep else R - 1
        Nq = N if self.closed_ring else N - 1
        j, i = np.meshgrid(np.arange(Rq), np.arange(Nq), indexing='ij')
        def uvof(jj, ii):
            return np.stack([U[jj % R, ii], Vv[jj]], -1)     # ii may reach N (seam), jj may reach R
        a, b, c, d = uvof(j, i), uvof(j, i + 1), uvof(j + 1, i + 1), uvof(j + 1, i)
        t1 = np.stack([a, b, c], 2).reshape(-1, 3, 2)
        t2 = np.stack([a, c, d], 2).reshape(-1, 3, 2)
        uv = np.concatenate([t1, t2], 0)
        isl = np.zeros(len(uv), int)
        T_main = grid_tris(R, N, self.closed_ring, self.closed_sweep)
        assert len(T_main) == len(uv)
        # swap axes when grain runs along the sweep (u := sweep)
        if self.grain == 'sweep':
            uv = uv[..., ::-1].copy()
        uvs, isls = [uv], [isl]
        k = 1
        for (which, vid) in caps:
            ring = ringP[0] if which == 0 else ringP[-1]
            c = V[vid]
            _, _, vt = np.linalg.svd(ring - ring.mean(0))
            e1, e2 = vt[0], vt[1]
            pts = np.concatenate([ring, c[None]], 0) - c
            p2 = np.stack([pts @ e1, pts @ e2], -1)
            idx = np.arange(N)
            tri = np.stack([idx, (idx + 1) % N, np.full(N, N)], -1)
            if which == 0:
                tri = tri[:, ::-1]
            uvs.append(p2[tri]); isls.append(np.full(N, k)); k += 1
        uv = np.concatenate(uvs, 0); isl = np.concatenate(isls, 0)
        if self.flip:
            T = T[:, ::-1].copy()
            uv = uv[:, ::-1].copy()
        return V, T, uv, isl

    # ---- dense (bake source) ------------------------------------------------------
    def dense(self):
        D, self.row_idx, self.col_idx = dense_grid(self.rings, self.closed_ring, self.closed_sweep, self.spacing)
        Rd, Nd, _ = D.shape
        self.dense_shape = (Rd, Nd)
        self.cap_range = {}
        Vs = [D.reshape(-1, 3)]
        Ts = [grid_tris(Rd, Nd, self.closed_ring, self.closed_sweep)]
        for which, cap in ((0, self.cap0), (1, self.cap1)):
            if cap is None:
                continue
            ringd = D[0] if which == 0 else D[-1]
            c = np.asarray(cap['center'], float)
            nrad = cap.get('rings', 10)
            e = ringd - c
            nrm = np.cross(e[:-1], e[1:]).sum(0); nrm /= np.linalg.norm(nrm) + 1e-12
            # outward direction of the cap = from the part towards the cap centre
            nrm = nrm * np.sign(np.dot(nrm, c - self.rings.reshape(-1, 3).mean(0)))
            vid0 = sum(len(v) for v in Vs)
            rows = []
            for r in range(1, nrad):
                t = r / nrad
                dome = cap.get('dome', 0.0) * (1 - (1 - t) ** 2) if 'dome_abs' not in cap else 0
                P = ringd * (1 - t) + c * t
                # dome relative to straight cone: push along nrm
                base = cap.get('dome', 0.0)
                P = P + nrm * base * (np.sin(t * math.pi / 2) - t)
                rows.append(P)
            rows = np.stack(rows, 0) if rows else np.zeros((0, Nd, 3))
            Vs.append(rows.reshape(-1, 3))
            Vs.append(c[None])
            self.cap_range[which] = (vid0, vid0 + rows.shape[0] * Nd + 1)
            cid = vid0 + rows.shape[0] * Nd
            # strips: ring -> row0 -> ... -> row_{n-2} -> centre
            chain = [np.arange(Nd) + ((0 if which == 0 else (Rd - 1) * Nd))]
            for r in range(rows.shape[0]):
                chain.append(vid0 + r * Nd + np.arange(Nd))
            tris = []
            for a, b in zip(chain[:-1], chain[1:]):
                a2, b2 = np.roll(a, -1), np.roll(b, -1)
                tris += [np.stack([a, a2, b2], -1), np.stack([a, b2, b], -1)]
            last = chain[-1]
            tris.append(np.stack([last, np.roll(last, -1), np.full(Nd, cid)], -1))
            tc = np.concatenate(tris, 0)
            Ts.append(tc if which == 1 else tc[:, ::-1])
        V = np.concatenate(Vs, 0); T = np.concatenate(Ts, 0)
        if self.flip:
            T = T[:, ::-1].copy()
        return V, T


# ----------------------------------------------------------------------------- sofa definition
BACK_C = np.array([0.30, 0.55])


def back_part():
    front = [(0.150, 0.31), (0.156, 0.46), (0.180, 0.59), (0.215, 0.70)]
    roll = arc(0.345, 0.795, 0.105, 180, 0, 9)
    rear = [(0.45, 0.50), (0.45, 0.17), (0.30, 0.165)]
    prof = np.array(front + [tuple(p) for p in roll] + rear)         # (y,z) 14 pts
    xs = [(-0.800, 0.90), (-0.775, 0.975), (-0.730, 1.0), (0.730, 1.0), (0.775, 0.975), (0.800, 0.90)]
    rings = []
    for x, s in xs:
        p = BACK_C + (prof - BACK_C) * s
        rings.append(np.stack([np.full(len(p), x), p[:, 0], p[:, 1]], -1))
    N = len(prof)
    col_w = np.ones(N)
    col_w[0:10] = 1.0                     # front face + roll front/top: full density
    col_w[10:12] = 0.55
    col_w[12:] = 0.30                     # rear, bottom: hidden
    cap0 = dict(center=(-0.80, *(BACK_C)), dome=0.0, rings=2)
    cap1 = dict(center=(0.80, *(BACK_C)), dome=0.0, rings=2)
    return Loft('back', 'velvet', rings, True, False, cap0, cap1, col_w=col_w,
                row_w=np.array([0.35, 0.6, 1, 0.6, 0.35]), spacing=0.0042)


def arm_part(side=+1):
    inner, outer_low, xc, zc, r = 0.58, 0.766, 0.69, 0.65, 0.11
    pts = [(inner, 0.19), (inner, 0.38), (inner, 0.53)]
    pts += [tuple(p) for p in arc(xc, zc, r, 180, 0, 9)]
    pts += [(0.786, 0.53), (0.772, 0.40), (outer_low, 0.19), (0.68, 0.165)]
    prof = np.array(pts)                                             # (x,z) 14 pts
    C = np.array([0.69, 0.30])
    ys = [(0.17, 1.0), (-0.34, 1.0), (-0.405, 0.985), (-0.430, 0.955), (-0.441, 0.915)]
    rings = []
    for y, s in ys:
        p = C + (prof - C) * s
        rings.append(np.stack([p[:, 0] * side, np.full(len(p), y), p[:, 1]], -1))
    cen = (side * 0.69, -0.450, 0.30 + (0.47 - 0.30) * 0.915)
    N = len(prof)
    col_w = np.ones(N); col_w[12:] = 0.6; col_w[-3:] = 0.35
    return Loft('arm_%s' % ('R' if side > 0 else 'L'), 'velvet', np.array(rings), True, False,
                None, dict(center=cen, dome=0.012, rings=14), col_w=col_w,
                row_w=np.array([0.5, 1, 1, 1]))


def cushion_part(cx):
    hx, hy, rc, cy = 0.285, 0.29, 0.065, -0.14
    levels = [  # z, inset, belly_x, belly_y
        (0.322, 0.014, 0.000, 0.000),
        (0.352, 0.002, 0.006, 0.010),
        (0.400, -0.001, 0.007, 0.013),
        (0.432, 0.010, 0.005, 0.009),
        (0.449, 0.030, 0.003, 0.005),
        (0.460, 0.064, 0.001, 0.002),
    ]
    rings = []
    for z, ins, bx, by in levels:
        p = rounded_rect(hx - ins, hy - ins, rc, 0, 0)
        nrm = p / (np.abs(p).max(1, keepdims=True) + 1e-9)
        # outward belly, strongest at edge midpoints
        fx = np.clip(1 - 0.85 * (p[:, 1] / (hy - ins)) ** 2, 0.15, 1)   # faces on x-edges
        fy = np.clip(1 - 0.85 * (p[:, 0] / (hx - ins)) ** 2, 0.15, 1)
        on_x = np.abs(p[:, 0]) / (hx - ins) > 0.999
        on_y = np.abs(p[:, 1]) / (hy - ins) > 0.999
        p = p.copy()
        p[:, 0] += np.where(on_x, np.sign(p[:, 0]) * bx * fx, 0)
        p[:, 1] += np.where(on_y, np.sign(p[:, 1]) * by * fy, 0)
        rings.append(np.stack([p[:, 0] + cx, p[:, 1] + cy, np.full(len(p), z)], -1))
    cen = (cx, cy, 0.473)
    return Loft('cushion_%s' % ('R' if cx > 0 else 'L'), 'velvet', np.array(rings), True, False,
                None, dict(center=cen, dome=0.012, rings=18), row_w=np.array([0.6, 1, 1, 1, 1]))


def deck_part():
    prof = np.array([(-0.395, 0.170), (-0.398, 0.285), (-0.386, 0.318), (-0.352, 0.330),
                     (0.14, 0.330), (0.14, 0.170)])
    rings = []
    for x, bow in [(-0.585, 0.0), (0.0, 0.014), (0.585, 0.0)]:
        p = prof.copy()
        p[:3, 0] -= bow
        rings.append(np.stack([np.full(len(p), x), p[:, 0], p[:, 1]], -1))
    col_w = np.array([1, 1, 1, 0.4, 0.3, 0.3])
    return Loft('deck', 'velvet', np.array(rings), True, False, None, None, col_w=col_w, spacing=0.006)


def rail_part():
    hx, hy = 0.776, 0.427
    # plan path (CCW viewed from +z), 12 points, chamfered corners
    ch = 0.07
    plan = np.array([(hx, 0), (hx, hy - ch), (hx - ch, hy), (0, hy), (-hx + ch, hy), (-hx, hy - ch),
                     (-hx, 0), (-hx, -hy + ch), (-hx + ch, -hy), (0, -hy), (hx - ch, -hy), (hx, -hy + ch)])
    # open profile: the underside and the inner face are never visible, so they are not modelled
    prof = np.array([(0.012, 0.070), (0.018, 0.083), (0.018, 0.150), (0.006, 0.168), (-0.020, 0.168)])  # (outward d, z)
    # outward unit normals of the plan polygon (per vertex, average of adjacent edges)
    e = np.roll(plan, -1, 0) - plan
    en = np.stack([e[:, 1], -e[:, 0]], -1); en /= np.linalg.norm(en, axis=1, keepdims=True)
    vn = en + np.roll(en, 1, 0); vn /= np.linalg.norm(vn, axis=1, keepdims=True)
    rings = []
    for k in range(len(plan)):
        p = plan[k] + vn[k] * prof[:, 0:1]
        rings.append(np.stack([p[:, 0], p[:, 1], prof[:, 1]], -1))
    return Loft('rail', 'wood', np.array(rings), False, True, grain='sweep', col_w=None), plan, vn


def bead_part(plan, vn):
    prof = np.array([(0.0178, 0.1085), (0.0208, 0.1135), (0.0178, 0.1185)])
    rings = []
    for k in range(len(plan)):
        p = plan[k] + vn[k] * prof[:, 0:1]
        rings.append(np.stack([p[:, 0], p[:, 1], prof[:, 1]], -1))
    return Loft('bead', 'brass', np.array(rings), False, True, grain='sweep')


def foot_parts(cx, cy):
    out = []
    n = 8
    def ringz(z, r):
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        return np.stack([cx + r * np.cos(a), cy + r * np.sin(a), np.full(n, z)], -1)
    wood = [ringz(0.012, 0.028), ringz(0.034, 0.038), ringz(0.055, 0.027), ringz(0.072, 0.031)]
    brass = [ringz(0.000, 0.026), ringz(0.012, 0.028)]
    return (Loft('foot', 'wood', np.array(wood), True, False, grain='sweep', spacing=0.004),
            Loft('ferrule', 'brass', np.array(brass), True, False, grain='sweep', spacing=0.004))


def build_all():
    parts = [back_part(), arm_part(+1), arm_part(-1), deck_part(),
             cushion_part(+0.292), cushion_part(-0.292)]
    rail, plan, vn = rail_part()
    parts += [rail, bead_part(plan, vn)]
    for (fx, fy) in [(0.735, 0.385), (-0.735, 0.385), (0.735, -0.385), (-0.735, -0.385)]:
        w, b = foot_parts(fx, fy)
        w.name = 'foot_%d' % len(parts); b.name = 'ferrule_%d' % len(parts)
        parts += [w, b]
    return parts


if __name__ == '__main__':
    parts = build_all()
    tot = 0
    for p in parts:
        V, T, uv, isl = p.low()
        tot += len(T)
        print('%-14s %-7s tris=%4d flip=%s' % (p.name, p.mat, len(T), p.flip))
    print('TOTAL', tot)
    allv = np.concatenate([p.low()[0] for p in parts])
    print('bbox min', allv.min(0).round(3), 'max', allv.max(0).round(3), 'size', (allv.max(0) - allv.min(0)).round(3))
