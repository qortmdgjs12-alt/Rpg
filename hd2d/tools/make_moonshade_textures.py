#!/usr/bin/env python3
"""달그림자 숲 v2 텍스처: Poly Haven CC0 PBR 을 달빛 팔레트로 보정 + 잎 카드 아틀라스·자작 껍질·물 노멀·안개 절차 생성.

사용: python3 make_moonshade_textures.py <Poly Haven 원본 폴더> [출력 폴더]
 원본 폴더: `<id>_Diffuse.jpg`, `<id>_nor_gl.(jpg|png)`, `<id>_arm.(jpg|png)` (Poly Haven 1k, CC0)
 출력: assets/hd2d/moonshade-forest/tex/  (확산 512, 노멀 512/256, 잎 아틀라스 1024 RGBA)
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'hd2d', 'moonshade-forest', 'tex')
os.makedirs(out, exist_ok=True)
R = np.random.default_rng(6001)

def find(id_, kind):
    for e in ('jpg', 'png', 'webp'):
        p = os.path.join(src, f'{id_}_{kind}.{e}')
        if os.path.exists(p): return Image.open(p)
def save(a, name, q=86):
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(out, name + '.webp'), 'WEBP', quality=q, method=6)
def grade(img, target, size=512, blend=.9, contrast=1.1, sat=1.0, lift=.03):
    a = np.asarray(img.convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 255
    gain = (np.array(target, np.float32) / np.maximum(a.reshape(-1, 3).mean(0), 1e-3)) ** blend
    a = a * gain; lum = a.mean(2, keepdims=True); a = lum + (a - lum) * sat
    m = a.reshape(-1, 3).mean(0); a = (a - m) * contrast + m
    return np.clip(lift + np.clip(a, 0, 1) * (1 - lift), 0, 1)

# (이름, 원본, 목표 평균색, 옵션, 노멀 크기)
SPEC = [
    ('grass', 'forest_leaves_02', (.20, .31, .15), dict(contrast=1.25, sat=1.1), 256),
    ('soil', 'forest_ground_04', (.21, .16, .115), dict(contrast=1.2, sat=.9), 256),
    ('path', 'brown_mud_dry', (.40, .31, .21), dict(contrast=1.15, sat=.9), 256),
    ('litter', 'forest_leaves_03', (.19, .15, .09), dict(contrast=1.35, sat=1.0), 256),
    ('gravel', 'river_small_rocks', (.34, .35, .34), dict(contrast=1.2, sat=.7), 256),
    ('rock', 'quarry_wall', (.34, .35, .36), dict(contrast=1.3, sat=.7), 512),
    ('rock_moss', 'mossy_rock', (.30, .40, .26), dict(contrast=1.2, sat=1.05), 512),
    ('rock_lichen', 'lichen_rock', (.37, .36, .32), dict(contrast=.95, sat=.55), 512),
    ('bark_oak', 'bark_brown_02', (.36, .30, .23), dict(contrast=1.3, sat=1.0), 512),
    ('bark_heart', 'bark_willow', (.33, .24, .17), dict(contrast=1.35, sat=1.1), 512),
    ('bark_pine', 'pine_bark', (.36, .23, .16), dict(contrast=1.25, sat=1.0), 512),
]
for name, id_, target, opt, nsz in SPEC:
    d = find(id_, 'Diffuse')
    if d is None: print('원본 없음', id_); continue
    save(grade(d, target, **opt), name + '_diff')
    n = find(id_, 'nor_gl')
    if n is not None: save(np.asarray(n.convert('RGB').resize((nsz, nsz), Image.LANCZOS), np.float32) / 255, name + '_nor', 80)

# ------------------------------------------------------------------ 잎 카드 아틀라스 (4×4, 칸 256, 2배 슈퍼샘플)
S = 2; C = 256 * S
def rot(p, a, o):
    c, s = math.cos(a), math.sin(a); return (o[0] + p[0] * c - p[1] * s, o[1] + p[0] * s + p[1] * c)
def shade(c, k): return tuple(int(max(0, min(255, v * k))) for v in c[:3])
def leaf(d, o, ang, L, W, col, lobes=0, rib=True, serr=False):
    """o 에서 ang 방향으로 길이 L, 폭 W 의 잎. col = 기본 RGB. 가장자리 어둡게, 안쪽 밝게, 잎맥."""
    n = 18; left, right = [], []
    for i in range(n + 1):
        t = i / n
        w = W * (math.sin(math.pi * t ** .78) ** .8) * (1 - .18 * t)
        if lobes: w *= .84 + .16 * abs(math.sin(lobes * math.pi * t * 1.0 + .6))
        left.append((t * L, -w / 2)); right.append((t * L, w / 2))
    poly = [rot(p, ang, o) for p in left + right[::-1]]
    d.polygon(poly, fill=shade(col, .62) + (255,))
    inner = [rot((p[0] * .94 + L * .03, p[1] * .68), ang, o) for p in left + right[::-1]]
    d.polygon(inner, fill=col + (255,))
    hi = [rot((p[0] * .8 + L * .1, p[1] * .34 - W * .08), ang, o) for p in left + right[::-1]]
    d.polygon(hi, fill=shade(col, 1.22) + (255,))
    if rib:
        d.line([rot((L * .02, 0), ang, o), rot((L * .92, 0), ang, o)], fill=shade(col, 1.35) + (255,), width=max(1, int(W * .07)))
        for k in range(1, 5):
            t = k / 5.5
            for sgn in (-1, 1):
                d.line([rot((t * L, 0), ang, o), rot((t * L + L * .14, sgn * W * .32), ang, o)], fill=shade(col, .8) + (255,), width=max(1, int(W * .04)))
def twig(d, a, b, w): d.line([a, b], fill=(58, 42, 30, 255), width=max(1, int(w)))
PAL = {'deep': (62, 128, 86), 'mid': (90, 158, 84), 'gold': (150, 172, 78), 'cool': (84, 152, 104)}
def broadleaf(img, cell, pal, lobes=0, narrow=1.0, seed=0, n_twigs=10, size=1.0):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(img); ox, oy = (cell % 4) * C, (cell // 4) * C
    base = (ox + C * .5, oy + C * .97)
    layers = []
    for tw in range(n_twigs):
        a0 = -math.pi / 2 + r.uniform(-.7, .7); length = C * r.uniform(.5, .82)
        pts = [(base[0] + math.cos(a0 + (i / 6) ** 2 * r.uniform(-.5, .5)) * length * i / 6, base[1] + math.sin(a0) * length * i / 6) for i in range(7)]
        for p, q in zip(pts, pts[1:]): twig(d, p, q, 3 * S)
        for k in range(1, 7):
            p = pts[k]
            for side in (-1, 1):
                if r.random() < .22: continue
                ang = a0 + side * r.uniform(.6, 1.15)
                L = C * r.uniform(.12, .2) * size * (1 - .2 * k / 7); W = L * r.uniform(.6, .82) / narrow
                col = tuple(int(v * r.uniform(.84, 1.16)) for v in pal)
                dist = math.hypot(p[0] - base[0], p[1] - base[1]) / C
                layers.append((dist, p, ang, L, W, shade(col, .8 + .45 * dist)))
        tip = pts[-1]
        layers.append((1, tip, a0, C * .15 * size, C * .1 * size / narrow, shade(pal, 1.12)))
    for dist, p, ang, L, W, col in sorted(layers, key=lambda x: x[0]): leaf(d, p, ang, L, W, col, lobes)
def willow(img, cell, pal, seed):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(img); ox, oy = (cell % 4) * C, (cell // 4) * C
    for k in range(7):
        x0 = ox + C * (.12 + .76 * k / 6) + r.uniform(-8, 8); y0 = oy + C * .03
        pts = [(x0 + math.sin(i * .9 + k) * C * .03, y0 + C * .94 * (i / 14)) for i in range(15)]
        for p, q in zip(pts, pts[1:]): twig(d, p, q, 1.6 * S)
        for i, p in enumerate(pts[1:], 1):
            for side in (-1, 1):
                L = C * r.uniform(.09, .15) * (1 - .3 * i / 14); leaf(d, p, math.pi / 2 + side * r.uniform(.5, 1.0), L, L * .26, shade(pal, r.uniform(.8, 1.2) * (.8 + .4 * i / 14)), rib=False)
def spray(img, cell, kind, seed):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(img); ox, oy = (cell % 4) * C, (cell // 4) * C
    base = (ox + C * .5, oy + C * .98)
    if kind == 'cedar':      # 납작한 비늘잎 가지
        pts = [(base[0] + math.sin(i * .4) * 10, base[1] - C * .94 * i / 12) for i in range(13)]
        for p, q in zip(pts, pts[1:]): twig(d, p, q, 2.5 * S)
        for i, p in enumerate(pts[1:], 1):
            for side in (-1, 1):
                for j in range(2):
                    L = C * (.30 - .02 * i) * r.uniform(.8, 1.1); ang = -math.pi / 2 + side * r.uniform(.7, 1.1) + .35 * side
                    q = (p[0] + math.cos(ang) * L, p[1] + math.sin(ang) * L + L * .25)
                    d.line([p, q], fill=(52, 38, 28, 255), width=int(1.5 * S))
                    for t in np.linspace(.2, 1, 7):
                        c = (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
                        leaf(d, c, ang + r.uniform(-.4, .4), C * .09, C * .035, shade((44, 96, 78), r.uniform(.8, 1.25)), rib=False)
    else:                    # pine: 긴 바늘 다발
        for k in range(10):
            p = (base[0] + r.uniform(-.28, .28) * C * .6, base[1] - C * r.uniform(0, .6))
            for j in range(26):
                ang = -math.pi / 2 + r.uniform(-1.05, 1.05); L = C * r.uniform(.22, .38)
                q = (p[0] + math.cos(ang) * L, p[1] + math.sin(ang) * L)
                d.line([p, q], fill=shade((74, 128, 82), r.uniform(.7, 1.25)) + (255,), width=int(1.4 * S))
def fern(img, cell, pal, seed):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(img); ox, oy = (cell % 4) * C, (cell // 4) * C
    base = (ox + C * .5, oy + C * .98)
    for f in range(2 if cell != 8 else 3):
        a0 = -math.pi / 2 + (f - .5) * .55 + r.uniform(-.1, .1); pts = []
        for i in range(13): t = i / 12; pts.append((base[0] + math.cos(a0) * C * .7 * t + (t ** 2) * C * .28 * math.sin(a0 + 1.5) * .8, base[1] + math.sin(a0) * C * .85 * t + (t ** 2) * C * .2))
        for p, q in zip(pts, pts[1:]): twig(d, p, q, 2.2 * S)
        for i, p in enumerate(pts[1:], 1):
            t = i / 12; L = C * .24 * (1 - t ** 1.2) * .9 + C * .02
            tang = math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])
            for side in (-1, 1): leaf(d, p, tang + side * 1.15, L, L * .3, shade(pal, r.uniform(.85, 1.2) * (.8 + .4 * t)), rib=False)
def grass(img, cell, seed, kind):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(img); ox, oy = (cell % 4) * C, (cell // 4) * C
    for b in range(26 if kind == 'blades' else 14):
        x0 = ox + C * r.uniform(.15, .85); y0 = oy + C * .98; h = C * r.uniform(.4, .95) * (1 if kind == 'blades' else .6); lean = r.uniform(-.35, .35) * C * .5; w = C * r.uniform(.022, .045)
        n = 10; L, Rr = [], []
        for i in range(n + 1):
            t = i / n; cx = x0 + lean * t * t; cy = y0 - h * t; ww = w * (1 - t) ** .8
            L.append((cx - ww, cy)); Rr.append((cx + ww, cy))
        g = r.uniform(.75, 1.2)
        d.polygon(L + Rr[::-1], fill=shade((62, 112, 58), g) + (255,))
        d.polygon([(p[0] * .5 + (x0 + lean * ((y0 - p[1]) / h) ** 2) * .5, p[1]) for p in L + Rr[::-1]], fill=shade((120, 160, 70), g) + (255,))
        if kind != 'blades' and b % 2 == 0:   # 클로버/잎
            leaf(d, (x0 + lean, y0 - h), r.uniform(-2.6, -.5), C * .1, C * .08, shade((70, 130, 70), g))
def flowers(img, cell, seed):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(img); ox, oy = (cell % 4) * C, (cell // 4) * C
    cols = [(150, 128, 214), (235, 230, 240), (236, 200, 96), (190, 110, 170)]
    for f in range(7):
        x0 = ox + C * r.uniform(.12, .88); y0 = oy + C * .98; h = C * r.uniform(.4, .8); lean = r.uniform(-.2, .2) * C
        pts = [(x0 + lean * (i / 8) ** 2, y0 - h * i / 8) for i in range(9)]
        for p, q in zip(pts, pts[1:]): twig(d, p, q, 2 * S)
        for k in (2, 4): leaf(d, pts[k], -math.pi / 2 + r.choice([-1, 1]) * .9, C * .13, C * .05, (70, 120, 64), rib=False)
        cx, cy = pts[-1]; col = cols[f % 4]; pr = C * r.uniform(.04, .06)
        for k in range(6 if f % 4 != 3 else 8):
            a = k * math.tau / (6 if f % 4 != 3 else 8)
            leaf(d, (cx, cy), a, pr * 1.5, pr, shade(col, r.uniform(.9, 1.15)), rib=False)
        d.ellipse([cx - pr * .5, cy - pr * .5, cx + pr * .5, cy + pr * .5], fill=(240, 200, 90, 255))
def vine(img, cell, seed):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(img); ox, oy = (cell % 4) * C, (cell // 4) * C
    for k in range(3):
        x0 = ox + C * (.2 + .3 * k); pts = [(x0 + math.sin(i * .7 + k) * C * .05, oy + C * .02 + C * .95 * i / 16) for i in range(17)]
        for p, q in zip(pts, pts[1:]): twig(d, p, q, 1.8 * S)
        for i, p in enumerate(pts[2:], 2):
            if r.random() < .8: leaf(d, p, r.uniform(0, math.pi), C * r.uniform(.07, .12), C * r.uniform(.06, .1), shade((60, 116, 66), r.uniform(.8, 1.25)))
def noise(n, scale, seed):
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
    a = np.real(np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).standard_normal((n, n))) / (1 + (np.sqrt(f) * n / scale) ** 2) ** 1.4))
    return (a - a.min()) / (a.max() - a.min() + 1e-9)
def blob(img, cell, kind, seed):   # 이끼 덩이 / 안개 퍼프
    ox, oy = (cell % 4) * C, (cell // 4) * C
    yy, xx = np.mgrid[0:C, 0:C] / C; rr = np.hypot(xx - .5, yy - .5) * 2
    nz = noise(C, 22 if kind == 'moss' else 60, seed)
    if kind == 'moss':
        a = np.clip((1 - rr * 1.05 + (nz - .5) * .9) * 4, 0, 1); fine = noise(C, 6, seed + 1)
        col = np.stack([60 + 50 * fine, 100 + 56 * fine, 52 + 30 * fine], 2) * (.8 + .35 * nz[..., None])
    else:
        a = np.clip(1 - rr, 0, 1) ** 1.6 * np.clip(.55 + nz * .9, 0, 1) * .8; col = np.ones((C, C, 3)) * np.array([205, 226, 238])
    px = np.dstack([np.clip(col, 0, 255), a * 255]).astype(np.uint8)
    img.paste(Image.fromarray(px, 'RGBA'), (ox, oy))
atlas = Image.new('RGBA', (4 * C, 4 * C), (0, 0, 0, 0))
broadleaf(atlas, 0, PAL['deep'], lobes=3, seed=1); broadleaf(atlas, 1, PAL['mid'], lobes=3, seed=2); broadleaf(atlas, 2, PAL['gold'], lobes=3, seed=3)
broadleaf(atlas, 3, PAL['cool'], lobes=0, narrow=1.7, seed=4, n_twigs=5, size=.8)
willow(atlas, 4, (84, 138, 84), 5); willow(atlas, 5, (112, 150, 78), 6)
spray(atlas, 6, 'cedar', 7); spray(atlas, 7, 'pine', 8)
fern(atlas, 8, (66, 122, 70), 9); fern(atlas, 9, (88, 136, 66), 10)
grass(atlas, 10, 11, 'blades'); grass(atlas, 11, 12, 'clover')
flowers(atlas, 12, 13); vine(atlas, 13, 14); blob(atlas, 14, 'moss', 15); blob(atlas, 15, 'mist', 16)
atlas = atlas.resize((1024, 1024), Image.LANCZOS)
# 투명 영역의 RGB 를 주변 불투명 색의 평균으로 채운다: 밉맵·선형 필터가 투명 검정과 섞여 가장자리·먼 풀이 검게 뜨는 것을 막는다
a = np.asarray(atlas).astype(np.float32); alpha = a[..., 3:] / 255
def blur(x, r): return np.asarray(Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32)
num = np.dstack([blur(a[..., c] * alpha[..., 0], 18) for c in range(3)]); den = blur(alpha[..., 0] * 255, 18)[..., None] / 255 + 1e-4
fill = num / den
a[..., :3] = np.where(alpha > .02, a[..., :3], fill)
Image.fromarray(np.dstack([a[..., :3], a[..., 3:]]).astype(np.uint8), 'RGBA').save(os.path.join(out, 'leaf_atlas.webp'), 'WEBP', quality=88, method=6, alpha_quality=100)

# ------------------------------------------------------------------ 자작 껍질(희고 검은 가로 무늬), 물 잔물결 노멀, 폭포 거품
N = 512; v, u = np.mgrid[:N, :N] / N
base = .72 + .12 * (noise(N, 40, 21) - .5) + .05 * (noise(N, 8, 22) - .5)
bands = np.clip(np.sin((v * 22 + noise(N, 30, 23) * 3) * math.pi) * 3 - 1.2, 0, 1) * (noise(N, 90, 24) > .45)
lent = (noise(N, 14, 25) > .72).astype(float) * .5
col = base[..., None] * np.array([.78, .76, .70]) * (1 - .78 * np.clip(bands + lent, 0, 1))[..., None]
save(col, 'birch_diff')
h = noise(256, 20, 31) * .6 + noise(256, 8, 32) * .3 + noise(256, 3, 33) * .1
gx, gy = np.gradient(h); nrm = np.dstack([-gx * 18, -gy * 18, np.ones_like(h)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
save(nrm * .5 + .5, 'water_nor', 82)
f = noise(256, 10, 41); foam = np.clip((f - .55) * 5, 0, 1) * np.clip(noise(256, 4, 42) * 1.6, 0, 1)
save(np.dstack([np.ones((256, 256)) * .9, np.ones((256, 256)) * .96, np.ones((256, 256)) * 1.0]) * (.6 + .4 * foam[..., None]), 'foam_diff', 80)
print('완료 →', os.path.abspath(out))

# ------------------------------------------------------------------ v3: 폭포 줄무늬(RGBA) — 세로로 흐르는 물줄기 + 흰 거품 띠, 알파는 줄기 사이가 옅다 (v 방향으로 흘려 애니메이션)
FW, FH = 256, 512
fy, fx = np.mgrid[0:FH, 0:FW] / np.array([FH, FW])[:, None, None]
col_noise = noise(256, 6, 51)[np.newaxis, :, :][:, 0, :]  # 가로 방향 1D 노이즈
streak = np.tile(np.asarray(Image.fromarray((noise(256, 5, 52) * 255).astype(np.uint8)).resize((FW, 1), Image.LANCZOS), np.float32)[None, :, 0] / 255, (FH, 1))
fine = np.asarray(Image.fromarray((noise(256, 3, 53) * 255).astype(np.uint8)).resize((FW, FH), Image.BICUBIC), np.float32) / 255
flow = np.asarray(Image.fromarray((noise(256, 9, 54) * 255).astype(np.uint8)).resize((FW, FH), Image.BICUBIC), np.float32) / 255
s = np.clip(streak * .8 + fine * .35 + (flow - .5) * .3, 0, 1)
foam = np.clip((s - .62) * 3.2, 0, 1)
rgb = np.stack([.55 + .45 * foam, .74 + .26 * foam, .80 + .2 * foam], 2) * (.75 + .25 * s[..., None])
alpha = np.clip(.42 + .5 * s + .3 * foam, 0, 1)
Image.fromarray((np.dstack([np.clip(rgb, 0, 1), alpha]) * 255).astype(np.uint8), 'RGBA').save(os.path.join(out, 'falls_diff.webp'), 'WEBP', quality=86, method=6, alpha_quality=95)
# 거품(알파 포함) 다시 저장: 물보라·소용돌이 카드와 강둑 띠가 같이 쓴다
f = noise(256, 10, 41); f2 = noise(256, 4, 42)
fa = np.clip((f - .42) * 3.0, 0, 1) * np.clip(f2 * 1.7, 0, 1)
Image.fromarray((np.dstack([np.ones((256, 256, 3)) * np.array([.9, .96, 1.0]), fa[..., None]]) * 255).astype(np.uint8), 'RGBA').save(os.path.join(out, 'foam_diff.webp'), 'WEBP', quality=84, method=6, alpha_quality=95)
print('v3 폭포·거품 텍스처 완료')
