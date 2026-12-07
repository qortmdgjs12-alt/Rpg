"""High-poly (bake source) detail for prop_sofa_1: tufting, piping, nailheads, buttons.
Pure numpy.  Colours/roughness/metal are written per vertex and baked by EMIT passes.
"""
import math
import numpy as np
from sofa_geo import vertex_normals, smoothstep

def srgb2lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

VELVET = srgb2lin((62, 12, 29))           # deep burgundy, lifted a little by sheen in the shader
BRASS = srgb2lin((196, 148, 66))
rng = np.random.default_rng(7)
_LAT = rng.random((24, 24, 24))

def noise3(P, freq):
    """trilinear value noise in [0,1]; freq = per-axis frequency (cycles / metre)."""
    q = P * np.asarray(freq, float) + 100.0
    i = np.floor(q).astype(int); f = q - i
    f = f * f * (3 - 2 * f)
    i0 = i % 24; i1 = (i + 1) % 24
    def g(a, b, c): return _LAT[a[:, 0] if False else a, b, c]
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                ix = (i1 if dx else i0)[:, 0]; iy = (i1 if dy else i0)[:, 1]; iz = (i1 if dz else i0)[:, 2]
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * _LAT[ix, iy, iz]
    return out

def fbm(P, freq, oct=3):
    a, s, t = 0.5, 1.0, 0
    for _ in range(oct):
        t = t + a * noise3(P, np.asarray(freq) * s); a *= 0.5; s *= 2.03
    return t / 0.875

# ----------------------------------------------------------------------------- tufting
TA, TB, TZ0 = 0.145, 0.095, 0.545            # diamond half-width, half-height, first button row z
BUTTONS = [(i * TA, TZ0 + j * TB) for j in range(3) for i in range(-6, 7)
           if (i + j) % 2 == 0 and abs(i * TA) < 0.60]

def tuft_field(x, z):
    p = x / TA + (z - TZ0) / TB
    q = x / TA - (z - TZ0) / TB
    dp = np.abs(((p + 1) % 2) - 1); dq = np.abs(((q + 1) % 2) - 1)
    dc = np.minimum(dp, dq)
    k = 1 / math.sqrt(1 / TA ** 2 + 1 / TB ** 2)
    dist = dc * k
    h = 0.0175 * np.sin(dc * math.pi / 2) ** 0.85 - 0.0070 * np.exp(-(dist / 0.0042) ** 2)
    ao = 1 - 0.55 * np.exp(-(dist / 0.0075) ** 2)
    rmin = np.full_like(x, 9.0)
    for (bx, bz) in BUTTONS:
        rmin = np.minimum(rmin, np.hypot(x - bx, z - bz))
    h += -0.021 * np.exp(-(rmin / 0.022) ** 2) + 0.0165 * np.exp(-(rmin / 0.0105) ** 2)
    ao *= 1 - 0.40 * np.exp(-(rmin / 0.017) ** 2)
    tint = 1 + 0.30 * np.exp(-(rmin / 0.0105) ** 2)       # covered button: pile lies differently, reads lighter
    return h, ao, tint

# ----------------------------------------------------------------------------- primitives
def tube(path, normals, radius, sides=6, closed=True, color=None, rough=0.85, metal=0.0):
    M = len(path)
    t = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12
    b = np.cross(t, normals); b /= np.linalg.norm(b, axis=1, keepdims=True) + 1e-12
    n = np.cross(b, t)
    ang = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    ring = (np.cos(ang)[None, :, None] * n[:, None, :] + np.sin(ang)[None, :, None] * b[:, None, :]) * radius
    V = (path[:, None, :] + ring - normals[:, None, :] * radius * 0.15).reshape(-1, 3)
    j, i = np.meshgrid(np.arange(M if closed else M - 1), np.arange(sides), indexing='ij')
    j2, i2 = (j + 1) % M, (i + 1) % sides
    a, b_, c, d = j * sides + i, j * sides + i2, j2 * sides + i2, j2 * sides + i
    T = np.concatenate([np.stack([a, b_, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    # outward = away from tube axis; ring order (n,b) is CCW around t -> ensure by test
    ctr = path.repeat(sides, 0)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if (fn * (V[T].mean(1) - ctr[T[:, 0]])).sum() < 0:
        T = T[:, ::-1]
    return V, T

def dome_template(nu=10, nv=4, hfrac=0.55):
    """unit hemisphere-ish cap about +Z (radius 1, height hfrac)."""
    V = [(0, 0, hfrac)]
    for r in range(1, nv + 1):
        phi = (r / nv) * (math.pi / 2)
        for k in range(nu):
            a = 2 * math.pi * k / nu
            V.append((math.sin(phi) * math.cos(a), math.sin(phi) * math.sin(a), math.cos(phi) * hfrac))
    V = np.array(V); T = []
    for k in range(nu):
        T.append((0, 1 + k, 1 + (k + 1) % nu))
    for r in range(1, nv):
        for k in range(nu):
            a, b = 1 + (r - 1) * nu + k, 1 + (r - 1) * nu + (k + 1) % nu
            c, d = 1 + r * nu + (k + 1) % nu, 1 + r * nu + k
            T += [(a, d, c), (a, c, b)]
    return V, np.array(T)

def place_domes(points, normals, radius, hfrac=0.55, nu=10, nv=4):
    V0, T0 = dome_template(nu, nv, hfrac)
    Vs, Ts = [], []
    for n_i, (p, n) in enumerate(zip(points, normals)):
        n = n / np.linalg.norm(n)
        ref = np.array([0, 0, 1.0]) if abs(n[2]) < 0.9 else np.array([1.0, 0, 0])
        e1 = np.cross(n, ref); e1 /= np.linalg.norm(e1); e2 = np.cross(n, e1)
        R = np.stack([e1, e2, n], 1)              # columns
        Vs.append(p + (V0 * radius) @ R.T - n * radius * 0.12)
        Ts.append(T0 + n_i * len(V0))
    return np.concatenate(Vs), np.concatenate(Ts)

def resample_polyline(P, N, spacing, closed=False, lo=None):
    seg = np.linalg.norm(np.diff(P, axis=0, append=P[:1]) if closed else np.diff(P, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    total = s[-1]
    n = max(2, int(round(total / spacing)))
    t = np.arange(n if closed else n + 1) * (total / n)
    Pc = np.concatenate([P, P[:1]]) if closed else P
    Nc = np.concatenate([N, N[:1]]) if closed else N
    out = np.stack([np.interp(t, s, Pc[:, k]) for k in range(3)], 1)
    outn = np.stack([np.interp(t, s, Nc[:, k]) for k in range(3)], 1)
    return out, outn / np.linalg.norm(outn, axis=1, keepdims=True)

def merge(meshes):
    V, T, C, R, M, off = [], [], [], [], [], 0
    for (v, t, c, r, m) in meshes:
        V.append(v); T.append(t + off); C.append(c); R.append(r); M.append(m); off += len(v)
    return np.concatenate(V), np.concatenate(T), np.concatenate(C), np.concatenate(R), np.concatenate(M)

def const_attr(n, col, rough, metal):
    return (np.tile(np.append(col, 1.0), (n, 1)), np.full(n, rough), np.full(n, metal))

# ----------------------------------------------------------------------------- per part
def velvet_attrs(P, N, ao, tint=None, nap_dir=(1.0, 1.0, 5.0)):
    """base colour with nap streaks + AO baked, roughness, metal."""
    nz = fbm(P, (np.array(nap_dir) * 3.0), 3)                  # pile lean streaks
    nz2 = fbm(P + 7.3, (22, 22, 22), 2)                        # fine mottling
    tone = 1.0 + 0.16 * (nz - 0.5) + 0.07 * (nz2 - 0.5)
    ao_c = 0.35 + 0.65 * ao
    if tint is not None:
        tone = tone * tint
    col = VELVET[None, :] * (tone * ao_c)[:, None]
    col = np.concatenate([col, np.ones((len(P), 1))], 1)
    rough = 0.82 + 0.12 * (nz2 - 0.5) + 0.05 * (1 - ao)
    return col, np.clip(rough, 0.6, 0.98), np.zeros(len(P))

def micro_wrinkle(P, N, amp=0.0011):
    return N * (amp * (fbm(P, (9, 9, 9), 3) - 0.5) * 2)[:, None]

def line_of_grid(D, Rd, Nd, row=None, col=None):
    if row is not None:
        return D.reshape(Rd, Nd, 3)[row]
    return D.reshape(Rd, Nd, 3)[:, col]

def build_high(part, lowV=None):
    """-> list of (V, T, col(N,4), rough(N), metal(N)) in Blender coordinates."""
    name = part.name
    V, T = part.dense()
    Rd, Nd = part.dense_shape
    N = vertex_normals(V, T)
    P = V.copy()
    ao = np.ones(len(V))
    tint = None
    extras = []
    nrow = Rd * Nd
    if name == 'back':
        h, a, tn = tuft_field(V[:, 0], V[:, 2])
        m = smoothstep(0.55, 0.9, -N[:, 1]) * smoothstep(0.455, 0.52, V[:, 2]) * (1 - smoothstep(0.80, 0.86, V[:, 2])) \
            * (1 - smoothstep(0.70, 0.77, np.abs(V[:, 0])))
        P = V + N * (h * m)[:, None]
        ao = 1 - m * (1 - a)
        tint = 1 + m * (tn - 1)
    elif name.startswith('arm'):
        side = 1 if name.endswith('R') else -1
        if 0 in part.cap_range or 1 in part.cap_range:
            lo, hi = part.cap_range[1]
            cidx = np.arange(lo, hi)
            C = V[hi - 1]
            rel = V[cidx] - C
            r = np.linalg.norm(rel, axis=1)
            th = np.arctan2(rel[:, 2], rel[:, 0] * side)
            cn = np.array([0, -1.0, 0])
            pleat = 0.0026 * np.cos(12 * th) * smoothstep(0.015, 0.05, r) * (1 - smoothstep(0.12, 0.16, r))
            dimple = -0.0105 * np.exp(-(r / 0.024) ** 2)
            P[cidx] = V[cidx] + cn * (pleat + dimple)[:, None]
            ao[cidx] = (1 - 0.5 * np.exp(-(r / 0.03) ** 2)) * (1 - 0.35 * (np.abs(np.cos(12 * th)) ** 6) * smoothstep(0.02, 0.06, r))
            # brass button at the scroll centre
            cp = C + cn * 0.0
            dv, dt = place_domes([cp + cn * 0.004], [cn], 0.0155, 0.62, 12, 5)
            extras.append((dv, dt) + const_attr(len(dv), BRASS, 0.30, 0.92))
        # piping around the scroll face + nailheads on the border
        grid = P[:nrow].reshape(Rd, Nd, 3)
        gn = N[:nrow].reshape(Rd, Nd, 3)
        r_pipe = part.row_idx[3]
        pp = grid[r_pipe]; pn = gn[r_pipe]
        keep = pp[:, 2] > 0.20
        # open arc over the visible part of the profile ring
        idx = np.where(keep)[0]
        pv, pt = tube(pp[idx], pn[idx], 0.0058, 6, closed=False)
        extras.append((pv, pt) + const_attr(len(pv), VELVET * 1.12, 0.78, 0.0))
        r_nail = part.row_idx[2] + 6
        npth, nnrm = grid[r_nail][idx], gn[r_nail][idx]
        pts, nrm = resample_polyline(npth, nnrm, 0.0285, closed=False)
        dv, dt = place_domes(pts, nrm, 0.0072, 0.6, 8, 3)
        extras.append((dv, dt) + const_attr(len(dv), BRASS, 0.34, 0.9))
    elif name.startswith('cushion'):
        grid = P[:nrow].reshape(Rd, Nd, 3); gn = N[:nrow].reshape(Rd, Nd, 3)
        for ri, rad in ((1, 0.0052), (3, 0.0056)):
            pv, pt = tube(grid[part.row_idx[ri]], gn[part.row_idx[ri]], rad, 6, closed=True)
            extras.append((pv, pt) + const_attr(len(pv), VELVET * 1.1, 0.8, 0.0))
        # top crown: gentle button-less tuck lines are left to micro wrinkles
    elif name == 'deck':
        grid = P[:nrow].reshape(Rd, Nd, 3); gn = N[:nrow].reshape(Rd, Nd, 3)
        # nailhead row on the front face just above the rail
        c0 = part.col_idx[0]; c1 = part.col_idx[1]
        zt = 0.200
        pts, nrm = [], []
        for r in range(Rd):
            col = grid[r, c0:c1 + 1]
            k = np.argmin(np.abs(col[:, 2] - zt))
            pts.append(col[k]); nrm.append(gn[r, c0:c1 + 1][k])
        pts, nrm = np.array(pts), np.array(nrm)
        pts, nrm = resample_polyline(pts, nrm, 0.0285, closed=False)
        dv, dt = place_domes(pts, nrm, 0.0072, 0.6, 8, 3)
        extras.append((dv, dt) + const_attr(len(dv), BRASS, 0.34, 0.9))
    # soft pillow irregularity everywhere on velvet (mm scale)
    P = P + micro_wrinkle(P, N)
    col, rough, metal = velvet_attrs(P, N, ao, tint)
    meshes = [(P, T, col, rough, metal)] + extras
    return meshes
