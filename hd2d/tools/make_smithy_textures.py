#!/usr/bin/env python3
"""v4.6.0 대장간 공용 소품 텍스처 생성.

사용법: python3 make_smithy_textures.py <Poly Haven 원본 폴더> [출력 폴더]
 원본 폴더에는 `<id>_Diffuse.jpg`, `<id>_nor_gl.(png|jpg)`, `<id>_arm.(png|jpg)` (Poly Haven 1k, CC0)가 있어야 한다.
 - 사진 스캔을 그대로 쓰지 않는다: 팔레트(목재·주철·가죽·내화벽돌…)에 맞게 채널별로 색을 끌어오고, 그림자를 살리고, 대비를 정리한다.
 - 강철·통나무 단면·석탄 발광 맵은 직접 생성한다.
 - 출력은 확산 512, 노멀 512, ARM 256 (WebP). 소품은 이 한 벌을 모든 GLB 가 공유한다(이름으로 재질 교체).
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageFilter

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'hd2d', 'v460', 'tex')
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(4601)

def load(name, kind):
    for ext in ('jpg', 'png', 'webp'):
        p = os.path.join(src, f'{name}_{kind}.{ext}')
        if os.path.exists(p): return Image.open(p)
    return None

def grade(img, target, size=512, blend=.88, contrast=1.0, sat=1.0, lift=.0, gamma=1.0):
    """채널별 평균을 target 쪽으로 이동(색 통일) + 대비/채도/그림자 들어올림."""
    a = np.asarray(img.convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 255
    mean = a.reshape(-1, 3).mean(0)
    gain = (np.array(target, np.float32) / np.maximum(mean, 1e-3)) ** blend
    a = a * gain
    lum = a.mean(2, keepdims=True)
    a = lum + (a - lum) * sat
    m = a.reshape(-1, 3).mean(0)
    a = (a - m) * contrast + m
    a = np.clip(a, 0, 1) ** gamma
    a = lift + a * (1 - lift)                    # 완전한 검정 방지
    return np.clip(a, 0, 1)

def save(arr, name, q=86):
    Image.fromarray((np.clip(arr, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(out, name + '.webp'), 'WEBP', quality=q, method=6)

def tile_noise(n, scale, octaves=4, seed=0):
    """타일링 가능한 값 노이즈(FFT 필터링)."""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
    spec = np.fft.fft2(r.standard_normal((n, n)))
    k = 1 / (1 + (np.sqrt(f) * n / scale) ** 2) ** 1.4
    a = np.real(np.fft.ifft2(spec * k)); a = (a - a.min()) / (a.max() - a.min() + 1e-9)
    return a

spec = {
    # 이름: (원본, 목표 평균색, 옵션)
    'wood_beam': ('old_planks_02', (.40, .30, .21), dict(contrast=1.12, sat=.85, lift=.03)),
    'wood_furn': ('brown_planks_09', (.53, .38, .245), dict(contrast=1.18, sat=1.1, lift=.03)),
    'bark': ('bark_brown_01', (.36, .27, .18), dict(contrast=1.1, sat=.9, lift=.03)),
    'iron': ('metal_plate_02', (.27, .27, .29), dict(contrast=1.25, sat=.55, lift=.025)),
    'leather': ('brown_leather', (.37, .24, .135), dict(contrast=1.25, sat=1.0, lift=.03)),
    'burlap': ('hessian_230', (.50, .40, .26), dict(contrast=1.15, sat=.95, lift=.03)),
    'firebrick': ('yellow_brick', (.60, .46, .29), dict(contrast=1.2, sat=.95, lift=.035)),
    'sand': ('yellow_plaster', (.52, .46, .34), dict(contrast=1.3, sat=.85, lift=.04)),
    'coal': ('burned_ground_01', (.075, .068, .062), dict(contrast=1.4, sat=.4, lift=.012)),
}
for name, (id_, target, opt) in spec.items():
    d = load(id_, 'Diffuse')
    if d is None: print('원본 없음', id_); continue
    save(grade(d, target, **opt), name + '_diff')
    n = load(id_, 'nor_gl')
    if n is not None and name not in ('coal', 'sand', 'burlap', 'leather'):
        save(np.asarray(n.convert('RGB').resize((512, 512), Image.LANCZOS), np.float32) / 255, name + '_nor', 80)
    elif n is not None:   # 부드러운 면은 노멀을 256 으로
        save(np.asarray(n.convert('RGB').resize((256, 256), Image.LANCZOS), np.float32) / 255, name + '_nor', 80)
    a = load(id_, 'arm')
    if a is not None: save(np.asarray(a.convert('RGB').resize((256, 256), Image.LANCZOS), np.float32) / 255, name + '_arm', 80)

# --- 천: 린넨을 회색조로 (소재 색은 재질에서 곱한다)
l = load('rough_linen', 'Diffuse')
if l is not None:
    a = np.asarray(l.convert('L').resize((512, 512), Image.LANCZOS), np.float32) / 255
    a = np.clip((a - a.mean()) * 1.6 + .62, 0, 1)
    save(np.repeat(a[..., None], 3, 2), 'cloth_diff')
    n = load('rough_linen', 'nor_gl')
    if n is not None: save(np.asarray(n.convert('RGB').resize((256, 256), Image.LANCZOS), np.float32) / 255, 'cloth_nor', 80)

# --- 강철: 결 방향 솔질 + 긁힘 (밝은 하이라이트가 읽히도록)
N = 512
streak = tile_noise(N, 90, seed=1)
fine = rng.standard_normal((N, N)).astype(np.float32)
k = np.ones(41, np.float32) / 41
fine = np.apply_along_axis(lambda r: np.convolve(np.r_[r[-20:], r, r[:20]], k, 'valid'), 1, fine)   # 가로로 늘린 결
fine = (fine - fine.mean()) / (fine.std() + 1e-6)
scr = np.zeros((N, N), np.float32)
for _ in range(120):                                       # 긁힘
    y0, x0 = rng.integers(0, N, 2); L = rng.integers(30, 160); ang = rng.normal(0, .25)
    for t in range(L):
        yy = int(y0 + t * math.sin(ang)) % N; xx = int(x0 + t * math.cos(ang)) % N
        scr[yy, xx] = max(scr[yy, xx], rng.uniform(.3, 1))
scr = np.asarray(Image.fromarray((scr * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.6)), np.float32) / 255
base = .68 + .12 * (streak - .5) + .035 * fine + .22 * scr
save(np.stack([base * .98, base * 1.0, base * 1.06], 2), 'steel_diff')
rough = np.clip(.38 + .1 * (streak - .5) - .06 * fine + .25 * scr, .15, .9)
arm = np.stack([np.ones((N, N)), rough, np.ones((N, N)) * .96], 2)
save(np.asarray(Image.fromarray((arm * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS), np.float32) / 255, 'steel_arm', 85)

# --- 통나무 단면(나이테): 방사 UV (중심 .5,.5)
M = 256; yy, xx = np.mgrid[0:M, 0:M].astype(np.float32); cx = cy = (M - 1) / 2
warp = tile_noise(M, 40, seed=7)
dx, dy = xx - cx, yy - cy; r = np.sqrt(dx * dx + dy * dy) / (M / 2) + (warp - .5) * .12
ring = .5 + .5 * np.sin(r * 38 + np.sin(np.arctan2(dy, dx) * 3) * .6)
ring = ring ** 1.6
col = np.array([.60, .45, .29]) * (1 - ring[..., None]) + np.array([.34, .23, .14]) * ring[..., None]
crack = np.clip(1 - np.abs(np.sin(np.arctan2(dy, dx) * 5 + warp * 6)) * 18 * (r + .1), 0, 1) * (r > .08)
col *= (1 - .45 * crack[..., None]); col *= (1 - .5 * np.clip((r - .86) / .14, 0, 1))[..., None]
save(np.clip(col, 0, 1), 'endgrain_diff')

# --- 석탄 발광: 갈라진 틈이 노랑~주황, 덩어리 중심은 검붉음
H = 256
a = tile_noise(H, 18, seed=11); b = tile_noise(H, 7, seed=12)
heat = np.clip(1 - np.abs(a - .5) * 7.5, 0, 1) ** 2 * (.55 + .8 * b)
heat = np.clip(heat, 0, 1)
ramp = np.stack([np.clip(heat * 2.6, 0, 1), np.clip((heat - .25) * 1.9, 0, 1) ** 1.3, np.clip((heat - .7) * 2.2, 0, 1) ** 2], 2)
save(ramp, 'coal_hot_emi')
print('완료 →', os.path.abspath(out), sorted(os.listdir(out)))
