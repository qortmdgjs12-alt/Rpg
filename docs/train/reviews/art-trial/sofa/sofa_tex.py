"""Procedural PBR sets for the mahogany and brass atlases + image helpers.  numpy + Pillow.
All arrays are 'v-up' (row 0 = v 0); save_png() flips for file output."""
import numpy as np
from PIL import Image


def fbm2(h, w, fy, fx, octaves=4, seed=0):
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32); amp, tot = 1.0, 0.0
    for o in range(octaves):
        gy, gx = max(2, int(fy * 2 ** o)), max(2, int(fx * 2 ** o))
        g = rng.random((gy, gx)).astype(np.float32)
        im = Image.fromarray(g, 'F').resize((w, h), Image.BICUBIC)
        out += amp * np.asarray(im); tot += amp; amp *= 0.5
    return out / tot


def height_to_normal(hmap, strength):
    gy, gx = np.gradient(hmap)
    n = np.stack([-gx * strength, -gy * strength, np.ones_like(hmap)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def lin2srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def srgb2lin(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save_png(path, arr01, mode=None):
    a = np.clip(np.round(np.asarray(arr01) * 255), 0, 255).astype(np.uint8)[::-1]
    Image.fromarray(a, mode).save(path, optimize=True)


def save_jpg(path, arr01, q=92):
    a = np.clip(np.round(np.asarray(arr01) * 255), 0, 255).astype(np.uint8)[::-1]
    Image.fromarray(a, 'RGB').save(path, quality=q, subsampling=0, optimize=True)


def mahogany(W=1024, H=128, seed=11):
    """French-polished mahogany; grain runs along +u (image x)."""
    size = (H, W)
    y = np.linspace(0, 1, H)[:, None]; x = np.linspace(0, 1, W)[None, :]
    warp = fbm2(H, W, 3, 4, 3, seed)
    ringp = np.sin((y * 3.2 + 1.1 * warp + 0.05 * np.sin(x * 9 + y * 3)) * 2 * np.pi)
    streak = fbm2(H, W, 40, 6, 3, seed + 1)
    pores = fbm2(H, W, 100, 160, 2, seed + 2)
    t = np.clip(0.50 + 0.20 * ringp + 0.55 * (streak - 0.5) + 0.25 * (pores - 0.5), 0, 1)
    dark = np.array([46, 15, 9]) / 255; mid = np.array([98, 40, 22]) / 255; lite = np.array([142, 66, 36]) / 255
    c = np.where(t[..., None] < 0.5, dark + (mid - dark) * (t[..., None] * 2), mid + (lite - mid) * ((t[..., None] - 0.5) * 2))
    c *= (0.94 + 0.12 * fbm2(H, W, 3, 10, 2, seed + 3))[..., None]
    rough = np.clip(0.42 + 0.14 * (streak - 0.5) + 0.12 * (pores - 0.5) + 0.04 * ringp, 0.2, 0.7)
    height = 0.6 * pores + 0.4 * streak + 0.03 * ringp
    normal = height_to_normal(height, 1.6)
    return dict(base=c, rough=rough, metal=np.zeros_like(rough), normal=normal)


def brass(W=1024, H=64, seed=21):
    """Brushed, slightly worn brass; brushing along +u."""
    brushed = fbm2(H, W, 60, 6, 3, seed)
    patina = fbm2(H, W, 3, 12, 3, seed + 1)
    scratch = fbm2(H, W, 90, 4, 2, seed + 2)
    base = np.array([190, 142, 62]) / 255
    c = base[None, None, :] * (0.90 + 0.16 * (brushed - 0.5) * 2 + 0.10 * (patina - 0.5))[..., None]
    c = c * (1 - 0.12 * np.clip(scratch - 0.55, 0, 1) * 4)[..., None]
    c[..., 2] *= (1 - 0.18 * np.clip(patina - 0.55, 0, 1) * 3)
    rough = np.clip(0.34 + 0.12 * (brushed - 0.5) + 0.12 * (patina - 0.5), 0.2, 0.6)
    normal = height_to_normal(0.7 * brushed + 0.3 * scratch, 0.9)
    return dict(base=c, rough=rough, metal=np.full_like(rough, 1.0), normal=normal)


def dilate(arr, mask, n):
    arr = arr.copy(); m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(arr); cnt = np.zeros(m.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                sm = np.roll(m, (dy, dx), (0, 1)); sa = np.roll(arr, (dy, dx), (0, 1))
                acc += sa * sm[..., None]; cnt += sm
        new = (~m) & (cnt > 0)
        arr[new] = acc[new] / cnt[new][:, None]
        m = m | new
    return arr, m
