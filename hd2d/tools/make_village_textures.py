#!/usr/bin/env python3
"""달빛 마을 광장 슬라이스용 절차 텍스처 생성기 (표준 라이브러리 + Pillow).

ART_DIRECTION.md §2(목표 밀도 32 texel/m 시험값, 재질당 20~30색) 및
§3.3 재질 알베도 상한(명도·채도 제한, 순수 알베도 — 푸른 그림자·주황 조명 미포함)을 따른다.

생성 파일 (출력 폴더: assets/hd2d/moonlit-village/tex/):
  - village_cobble_diff.webp / _nor.webp  (석재 보행로·광장, 128² / 4 m = 32 texel/m)
  - village_flag_diff.webp   / _nor.webp  (판석 골목·계단길, 128² / 4 m = 32 texel/m)
  - village_dirt_diff.webp   / _nor.webp  (비포장 흙길·전환대, 128² / 4 m = 32 texel/m)
  - village_grass_diff.webp  / _nor.webp  (어두운 야간 잔디, 128² / 4 m = 32 texel/m)
  - village_moss_diff.webp                (이끼·습지 가장자리, 128² / 4 m = 32 texel/m)
  - village_leaf_card.webp                (알파 카드 수관/덤불 잎 클러스터, 256² RGBA)
  - village_leaf_dark.webp                (GLB MAT_pine_dark 용 알파 카드, 256² RGBA)
  - village_leaf_light.webp               (GLB MAT_pine_light 용 알파 카드, 256² RGBA)

사용: python3 hd2d/tools/make_village_textures.py [출력 폴더]
"""
import colorsys
import math
import os
import random
import sys
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(__file__), '..', '..', 'assets', 'hd2d', 'moonlit-village', 'tex'
)


def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else hi if v > hi else v


def hex_rgb(h):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def lerp_rgb(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def scale_rgb(c, k):
    return tuple(int(clamp(c[i] * k, 0, 255)) for i in range(3))


def wrap_idx(v, n):
    return v % n


def tile_value_noise(n, freq, seed):
    """심리스 타일링 2D 값 노이즈 [0..1]."""
    rng = random.Random(seed)
    grid = [[rng.random() for _ in range(freq)] for _ in range(freq)]
    out = [[0.0] * n for _ in range(n)]
    for y in range(n):
        fy = (y / n) * freq
        y0 = int(fy) % freq
        y1 = (y0 + 1) % freq
        ty = fy - int(fy)
        ty = ty * ty * (3.0 - 2.0 * ty)
        for x in range(n):
            fx = (x / n) * freq
            x0 = int(fx) % freq
            x1 = (x0 + 1) % freq
            tx = fx - int(fx)
            tx = tx * tx * (3.0 - 2.0 * tx)
            v00 = grid[y0][x0]
            v10 = grid[y0][x1]
            v01 = grid[y1][x0]
            v11 = grid[y1][x1]
            out[y][x] = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty
    return out


def fbm_tile(n, freqs, seed):
    acc = [[0.0] * n for _ in range(n)]
    wsum = 0.0
    for idx, (f, w) in enumerate(freqs):
        layer = tile_value_noise(n, f, seed + idx * 97)
        for y in range(n):
            row_a = acc[y]
            row_l = layer[y]
            for x in range(n):
                row_a[x] += row_l[x] * w
        wsum += w
    inv = 1.0 / max(wsum, 1e-6)
    return [[acc[y][x] * inv for x in range(n)] for y in range(n)]


def height_to_normal(h, strength=2.6):
    """심리스 높이장 [0..1] → OpenGL 탄젠트 노멀맵(RGB)."""
    n = len(h)
    img = Image.new('RGB', (n, n))
    px = img.load()
    for y in range(n):
        ym = (y - 1) % n
        yp = (y + 1) % n
        for x in range(n):
            xm = (x - 1) % n
            xp = (x + 1) % n
            dx = (h[y][xp] - h[y][xm]) * strength
            dy = (h[yp][x] - h[ym][x]) * strength
            nx, ny, nz = -dx, dy, 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            px[x, y] = (
                int(clamp((nx * inv * 0.5 + 0.5) * 255, 0, 255)),
                int(clamp((ny * inv * 0.5 + 0.5) * 255, 0, 255)),
                int(clamp((nz * inv * 0.5 + 0.5) * 255, 0, 255)),
            )
    return img


def quantize_palette(img, colors=24):
    """재질당 20~30색 제한 (ART_DIRECTION.md §2 시험값)."""
    q = img.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return q.convert('RGB')


def measure_hsv_stats(img):
    """sRGB 이미지의 평균 RGB, 평균 HSV V/S, 최대 V/S 측정."""
    rgb = img.convert('RGB')
    data = list(rgb.getdata())
    n = len(data)
    sr = sg = sb = sv = ss = 0.0
    max_v = max_s = 0.0
    for r, g, b in data:
        rf, gf, bf = r / 255.0, g / 255.0, b / 255.0
        _, s, v = colorsys.rgb_to_hsv(rf, gf, bf)
        sr += rf
        sg += gf
        sb += bf
        sv += v
        ss += s
        if v > max_v:
            max_v = v
        if s > max_s:
            max_s = s
    mr, mg, mb = sr / n, sg / n, sb / n
    _, avg_s_col, avg_v_col = colorsys.rgb_to_hsv(mr, mg, mb)
    hex_avg = '#{:02X}{:02X}{:02X}'.format(int(mr * 255 + 0.5), int(mg * 255 + 0.5), int(mb * 255 + 0.5))
    return dict(hex=hex_avg, mean_v=sv / n, mean_s=ss / n, avg_v=avg_v_col, avg_s=avg_s_col, max_v=max_v, max_s=max_s)


def save_webp(img, path, quality=92, lossless=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if lossless:
        img.save(path, 'WEBP', lossless=True, quality=100, method=6)
    else:
        img.save(path, 'WEBP', quality=quality, method=6)


# ------------------------------------------------------------------ 1. 석재 보행로 (Cobble)
def make_cobble(n=128):
    """ART_DIRECTION §3.3 석재(보행로·광장): 대표 #7C828B (#656B74~#899099), 줄눈 #333840, 모서리 #9BA2AC."""
    rng = random.Random(4101)
    mortar = hex_rgb('#333840')
    moss_col = hex_rgb('#2E4735')
    stone_tones = [
        hex_rgb('#686E77'),
        hex_rgb('#737982'),
        hex_rgb('#7C828B'),
        hex_rgb('#828891'),
        hex_rgb('#888F98'),
    ]
    edge_hi = hex_rgb('#989FA9')
    grain = fbm_tile(n, [(8, 0.5), (16, 0.3), (32, 0.2)], 4102)
    moss_n = fbm_tile(n, [(4, 0.6), (12, 0.4)], 4103)

    # 8행 × 불규칙 너비의 심리스 타일링 조약돌
    rows = 8
    row_h = n / rows
    stones = []
    for r in range(rows):
        y0 = r * row_h
        y1 = (r + 1) * row_h
        count = rng.choice([6, 7])
        widths = [rng.uniform(0.78, 1.25) for _ in range(count)]
        s_sum = sum(widths)
        widths = [w / s_sum * n for w in widths]
        offset = (r % 2) * (n / (count * 2)) + rng.uniform(-3.0, 3.0)
        x = offset
        for w in widths:
            tone = rng.choice(stone_tones)
            tint = rng.uniform(0.95, 1.04)
            stones.append((x, y0, w, row_h, scale_rgb(tone, tint), rng.uniform(0.68, 0.92)))
            x += w

    img = Image.new('RGB', (n, n), mortar)
    px = img.load()
    hmap = [[0.08] * n for _ in range(n)]

    # 돌별 거리장(둥근 직사각 코블)으로 깔끔한 1~2 texel 줄눈·상단 모서리 하이라이트 생성
    for sx, sy, sw, sh, col, h_peak in stones:
        cx = sx + sw * 0.5
        cy = sy + sh * 0.5
        rx = max(3.0, sw * 0.5 - 1.15)
        ry = max(3.0, sh * 0.5 - 1.15)
        corner = min(rx, ry) * 0.42
        ix0 = int(math.floor(sx - 2))
        ix1 = int(math.ceil(sx + sw + 2))
        iy0 = int(math.floor(sy - 2))
        iy1 = int(math.ceil(sy + sh + 2))
        for iy in range(iy0, iy1 + 1):
            dy = iy + 0.5 - cy
            py = iy % n
            for ix in range(ix0, ix1 + 1):
                dx = ix + 0.5 - cx
                qx = max(abs(dx) - (rx - corner), 0.0)
                qy = max(abs(dy) - (ry - corner), 0.0)
                dist = math.hypot(qx, qy) - corner
                if dist >= 0.0:
                    continue
                px_x = ix % n
                depth = clamp(-dist / 2.2, 0.0, 1.0)
                g = (grain[py][px_x] - 0.5) * 0.14
                # 상단 1~2 texel 모서리 하이라이트 (#9BA2AC) + 하단 미세 그림자
                if dy < -ry + 2.1 and depth > 0.25:
                    c = lerp_rgb(col, edge_hi, 0.62)
                elif dy > ry - 1.8:
                    c = scale_rgb(col, 0.84)
                else:
                    c = scale_rgb(col, 0.93 + 0.11 * depth + g)
                px[px_x, py] = c
                hmap[py][px_x] = clamp(0.28 + 0.68 * (depth ** 0.65) * h_peak + g * 0.25, 0.0, 1.0)

    # 줄눈 틈새에 아주 절제된 이끼(5% 이하)
    for y in range(n):
        for x in range(n):
            if hmap[y][x] < 0.22 and moss_n[y][x] > 0.68:
                px[x, y] = lerp_rgb(px[x, y], moss_col, 0.68)
                hmap[y][x] = 0.20

    img = quantize_palette(img, 24)
    nor = height_to_normal(hmap, 3.2)
    return img, nor


# ------------------------------------------------------------------ 2. 판석 골목 (Flagstone)
def make_flagstone(n=128):
    """골목·상층 계단길 판석: 보행로와 같은 석재 계통(#737982, V<=58%, S<=14%), 큰 직사각 블록."""
    rng = random.Random(4201)
    mortar = hex_rgb('#31363E')
    moss_col = hex_rgb('#2D4534')
    tones = [
        hex_rgb('#646A73'),
        hex_rgb('#6E747E'),
        hex_rgb('#767C86'),
        hex_rgb('#7F858F'),
    ]
    edge_hi = hex_rgb('#9299A3')
    grain = fbm_tile(n, [(6, 0.5), (16, 0.3), (32, 0.2)], 4202)
    moss_n = fbm_tile(n, [(4, 0.6), (10, 0.4)], 4203)

    rows = 4
    row_h = n / rows
    img = Image.new('RGB', (n, n), mortar)
    px = img.load()
    hmap = [[0.06] * n for _ in range(n)]

    for r in range(rows):
        y0 = r * row_h
        count = 4 if r % 2 == 0 else 3
        widths = [rng.uniform(0.82, 1.18) for _ in range(count)]
        s_sum = sum(widths)
        widths = [w / s_sum * n for w in widths]
        x = (r % 2) * 14.0
        for w in widths:
            col = scale_rgb(rng.choice(tones), rng.uniform(0.95, 1.04))
            cx, cy = x + w * 0.5, y0 + row_h * 0.5
            rx, ry = w * 0.5 - 1.35, row_h * 0.5 - 1.35
            for iy in range(int(y0), int(y0 + row_h) + 1):
                dy = iy + 0.5 - cy
                py = iy % n
                if abs(dy) > ry:
                    continue
                for ix in range(int(x - 1), int(x + w + 2)):
                    dx = ix + 0.5 - cx
                    if abs(dx) > rx:
                        continue
                    px_x = ix % n
                    edge = min(rx - abs(dx), ry - abs(dy))
                    bevel = clamp(edge / 2.6, 0.0, 1.0)
                    g = (grain[py][px_x] - 0.5) * 0.14
                    if dy < -ry + 2.0 and bevel > 0.25:
                        c = lerp_rgb(col, edge_hi, 0.55)
                    elif dy > ry - 1.8:
                        c = scale_rgb(col, 0.85)
                    else:
                        c = scale_rgb(col, 0.94 + 0.09 * bevel + g)
                    px[px_x, py] = c
                    hmap[py][px_x] = clamp(0.25 + 0.7 * bevel + g * 0.2, 0.0, 1.0)
            x += w

    for y in range(n):
        for x in range(n):
            if hmap[y][x] < 0.20 and moss_n[y][x] > 0.64:
                px[x, y] = lerp_rgb(px[x, y], moss_col, 0.72)
                hmap[y][x] = 0.18

    img = quantize_palette(img, 22)
    nor = height_to_normal(hmap, 3.0)
    return img, nor


# ------------------------------------------------------------------ 3. 흙길·자갈 전환대 (Dirt)
def make_dirt(n=128):
    """ART_DIRECTION §3.3 흙길: 대표 #736253 (#5E5044~#877463, V<=54%, S<=28%)."""
    rng = random.Random(4301)
    c_dark = hex_rgb('#5D4F43')
    c_mid = hex_rgb('#736253')
    c_light = hex_rgb('#857261')
    pebble_a = hex_rgb('#6B6D72')
    pebble_b = hex_rgb('#7C7B79')

    n_macro = fbm_tile(n, [(4, 0.55), (8, 0.30), (16, 0.15)], 4302)
    n_micro = fbm_tile(n, [(16, 0.5), (32, 0.35), (64, 0.15)], 4303)

    img = Image.new('RGB', (n, n))
    px = img.load()
    hmap = [[0.5] * n for _ in range(n)]

    for y in range(n):
        for x in range(n):
            m = n_macro[y][x]
            f = n_micro[y][x]
            t = clamp(m * 0.68 + f * 0.32, 0.0, 1.0)
            if t < 0.5:
                c = lerp_rgb(c_dark, c_mid, t * 2.0)
            else:
                c = lerp_rgb(c_mid, c_light, (t - 0.5) * 2.0)
            px[x, y] = c
            hmap[y][x] = clamp(0.35 + t * 0.45, 0.0, 1.0)

    # 작은 자갈 알갱이 분포 (전환대 질감)
    for _ in range(95):
        cx = rng.uniform(0, n)
        cy = rng.uniform(0, n)
        rx = rng.uniform(1.1, 2.5)
        ry = rng.uniform(0.9, 2.0)
        pcol = pebble_a if rng.random() < 0.55 else pebble_b
        for dy in range(-3, 4):
            for dx in range(-3, 4):
                d = (dx / rx) ** 2 + (dy / ry) ** 2
                if d <= 1.0:
                    xx = int(cx + dx) % n
                    yy = int(cy + dy) % n
                    k = 1.08 if dy < 0 else 0.88
                    px[xx, yy] = scale_rgb(pcol, k)
                    hmap[yy][xx] = clamp(0.62 + (1.0 - d) * 0.32, 0.0, 1.0)

    img = quantize_palette(img, 24)
    nor = height_to_normal(hmap, 2.2)
    return img, nor


# ------------------------------------------------------------------ 4. 야간 잔디 (Grass)
def make_grass(n=128):
    """ART_DIRECTION §3.3 잔디·이끼·식생: 대표 #37503B (#283D2D~#4A664C, V<=40%, S<=35%)."""
    rng = random.Random(4401)
    c_deep = hex_rgb('#283C2C')
    c_mid = hex_rgb('#354E39')
    c_tip = hex_rgb('#466248')
    c_earth = hex_rgb('#3C382F')

    n_macro = fbm_tile(n, [(4, 0.55), (8, 0.3), (16, 0.15)], 4402)
    n_blade = fbm_tile(n, [(16, 0.45), (32, 0.35), (64, 0.2)], 4403)

    img = Image.new('RGB', (n, n))
    px = img.load()
    hmap = [[0.45] * n for _ in range(n)]

    for y in range(n):
        for x in range(n):
            m = n_macro[y][x]
            b = n_blade[y][x]
            t = clamp(m * 0.58 + b * 0.42, 0.0, 1.0)
            if t < 0.48:
                c = lerp_rgb(c_deep, c_mid, t / 0.48)
            else:
                c = lerp_rgb(c_mid, c_tip, (t - 0.48) / 0.52)
            # 미세한 흙 비침
            if m < 0.24:
                c = lerp_rgb(c, c_earth, (0.24 - m) / 0.24 * 0.42)
            px[x, y] = c
            hmap[y][x] = clamp(0.28 + t * 0.52, 0.0, 1.0)

    # 손으로 찍은 듯한 2~4 texel 풀 다발(픽셀 밀도감)
    for _ in range(280):
        bx = rng.randrange(n)
        by = rng.randrange(n)
        bright = rng.random() > 0.42
        col = c_tip if bright else c_deep
        for step in range(rng.choice([2, 3])):
            xx = (bx + (step if rng.random() < 0.35 else 0)) % n
            yy = (by - step) % n
            px[xx, yy] = scale_rgb(col, 1.03 if step == 2 and bright else 0.96)
            hmap[yy][xx] = clamp(hmap[yy][xx] + (0.14 if bright else -0.10), 0.0, 1.0)

    img = quantize_palette(img, 24)
    nor = height_to_normal(hmap, 1.9)
    return img, nor


# ------------------------------------------------------------------ 5. 이끼·습지 가장자리 (Moss)
def make_moss(n=128):
    """어두운 이끼·나무 밑 습기 패치 (#24392A~#3A543E, V<=35%, S<=35%)."""
    c_deep = hex_rgb('#213426')
    c_mid = hex_rgb('#2D4533')
    c_soft = hex_rgb('#3C5740')
    c_soil = hex_rgb('#39332B')
    m = fbm_tile(n, [(4, 0.5), (12, 0.32), (28, 0.18)], 4501)
    f = fbm_tile(n, [(20, 0.55), (48, 0.45)], 4502)

    img = Image.new('RGB', (n, n))
    px = img.load()
    for y in range(n):
        for x in range(n):
            t = clamp(m[y][x] * 0.65 + f[y][x] * 0.35, 0.0, 1.0)
            c = lerp_rgb(c_deep, c_mid, t * 2.0) if t < 0.5 else lerp_rgb(c_mid, c_soft, (t - 0.5) * 2.0)
            if m[y][x] < 0.28:
                c = lerp_rgb(c, c_soil, (0.28 - m[y][x]) / 0.28 * 0.35)
            px[x, y] = c
    return quantize_palette(img, 20)


# ------------------------------------------------------------------ 6. 알파 카드 잎 클러스터 (RGBA)
def alpha_bleed(rgba_img, radius=10):
    """투명 영역의 RGB를 인접 불투명 잎 색으로 채워 밉맵·선형 필터 시 검정 테두리를 방지한다."""
    w, h = rgba_img.size
    r_ch, g_ch, b_ch, a_ch = rgba_img.split()
    # 불투명 픽셀만 남긴 뒤 블러로 주변 확산
    src = rgba_img.load()
    bg = Image.new('RGB', (w, h), (44, 66, 48))
    bpx = bg.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a > 32:
                bpx[x, y] = (r, g, b)
    blurred = bg.filter(ImageFilter.GaussianBlur(radius))
    blpx = blurred.load()
    out = Image.new('RGBA', (w, h))
    opx = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a > 20:
                opx[x, y] = (r, g, b, a)
            else:
                br, bgc, bb = blpx[x, y]
                opx[x, y] = (br, bgc, bb, a)
    return out


def make_leaf_card(size=256, palette=None, seed=4601, dense=True):
    """alphaTest: 0.5 기준의 선명한 나뭇잎 다발 알파 카드 (ART_DIRECTION §3.3 V<=40%, S<=35%)."""
    if palette is None:
        palette = (hex_rgb('#24382A'), hex_rgb('#334D38'), hex_rgb('#46634A'))
    c_dark, c_mid, c_hi = palette
    twig_col = hex_rgb('#4A3A2E')

    ss = size * 2
    canvas = Image.new('RGBA', (ss, ss), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    rng = random.Random(seed)
    cx, cy = ss * 0.5, ss * 0.52

    # 중심 가지
    twigs = 9 if dense else 7
    leaves = []
    for k in range(twigs):
        ang = (k / twigs) * math.tau + rng.uniform(-0.22, 0.22)
        dist_max = ss * rng.uniform(0.28, 0.40)
        x1 = cx + math.cos(ang) * dist_max
        y1 = cy + math.sin(ang) * dist_max
        draw.line([(cx, cy), (x1, y1)], fill=twig_col + (255,), width=max(3, ss // 85))

        # 가지 따라 잎 클러스터 배치 (뒤→앞 깊이순)
        steps = 6 if dense else 5
        for s in range(1, steps + 1):
            t = s / steps
            px = cx + (x1 - cx) * t + rng.uniform(-12, 12)
            py = cy + (y1 - cy) * t + rng.uniform(-12, 12)
            for side in (-1, 1):
                la = ang + side * rng.uniform(0.45, 1.05)
                L = ss * rng.uniform(0.11, 0.17) * (1.12 - 0.35 * t)
                W = L * rng.uniform(0.56, 0.78)
                shade_k = 0.80 + 0.30 * t + rng.uniform(-0.08, 0.08)
                base_c = c_dark if t < 0.38 else (c_mid if t < 0.76 else c_hi)
                leaves.append((t + rng.uniform(-0.08, 0.08), px, py, la, L, W, scale_rgb(base_c, shade_k)))
        # 가지 끝 잎
        leaves.append((1.05, x1, y1, ang, ss * 0.13, ss * 0.09, scale_rgb(c_hi, rng.uniform(0.95, 1.05))))

    # 중앙 채움 잎 (카드 가운데가 텅 비지 않게)
    for _ in range(16 if dense else 10):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0, ss * 0.18)
        px = cx + math.cos(ang) * rad
        py = cy + math.sin(ang) * rad
        L = ss * rng.uniform(0.11, 0.16)
        W = L * rng.uniform(0.62, 0.80)
        leaves.append((0.45 + rng.uniform(-0.15, 0.25), px, py, ang, L, W, scale_rgb(c_mid, rng.uniform(0.84, 1.06))))

    def draw_leaf(ox, oy, ang, L, W, col):
        ca, sa = math.cos(ang), math.sin(ang)
        pts_l, pts_r = [], []
        nseg = 8
        for i in range(nseg + 1):
            t = i / nseg
            w = W * (math.sin(math.pi * (t ** 0.82)) ** 0.78)
            lx, ly = t * L, -w * 0.5
            rx, ry = t * L, w * 0.5
            pts_l.append((ox + lx * ca - ly * sa, oy + lx * sa + ly * ca))
            pts_r.append((ox + rx * ca - ry * sa, oy + rx * sa + ry * ca))
        poly = pts_l + pts_r[::-1]
        draw.polygon(poly, fill=scale_rgb(col, 0.78) + (255,))
        # 안쪽 밝은 면
        in_l, in_r = [], []
        for i in range(nseg + 1):
            t = i / nseg
            w = W * 0.65 * (math.sin(math.pi * (t ** 0.82)) ** 0.78)
            lx, ly = (0.06 + t * 0.88) * L, -w * 0.5
            rx, ry = (0.06 + t * 0.88) * L, w * 0.5
            in_l.append((ox + lx * ca - ly * sa, oy + lx * sa + ly * ca))
            in_r.append((ox + rx * ca - ry * sa, oy + rx * sa + ry * ca))
        draw.polygon(in_l + in_r[::-1], fill=col + (255,))
        # 중앙 잎맥 하이라이트
        x_end = ox + L * 0.82 * ca
        y_end = oy + L * 0.82 * sa
        draw.line([(ox + L * 0.08 * ca, oy + L * 0.08 * sa), (x_end, y_end)],
                  fill=scale_rgb(col, 1.18) + (255,), width=max(1, int(W * 0.08)))

    for _, ox, oy, ang, L, W, col in sorted(leaves, key=lambda it: it[0]):
        draw_leaf(ox, oy, ang, L, W, col)

    img = canvas.resize((size, size), Image.Resampling.LANCZOS)
    return alpha_bleed(img, radius=8)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    cobble_d, cobble_n = make_cobble(128)
    flag_d, flag_n = make_flagstone(128)
    dirt_d, dirt_n = make_dirt(128)
    grass_d, grass_n = make_grass(128)
    moss_d = make_moss(128)

    leaf_card = make_leaf_card(256, (hex_rgb('#253A2B'), hex_rgb('#354E3A'), hex_rgb('#46634B')), seed=4601, dense=True)
    leaf_dark = make_leaf_card(256, (hex_rgb('#203326'), hex_rgb('#2D4432'), hex_rgb('#3C5640')), seed=4607, dense=True)
    leaf_light = make_leaf_card(256, (hex_rgb('#2E4633'), hex_rgb('#3D5841'), hex_rgb('#4D6A50')), seed=4613, dense=True)

    outputs = [
        ('village_cobble_diff.webp', cobble_d, True, (0.60, 0.14)),
        ('village_cobble_nor.webp', cobble_n, False, None),
        ('village_flag_diff.webp', flag_d, True, (0.60, 0.14)),
        ('village_flag_nor.webp', flag_n, False, None),
        ('village_dirt_diff.webp', dirt_d, True, (0.54, 0.28)),
        ('village_dirt_nor.webp', dirt_n, False, None),
        ('village_grass_diff.webp', grass_d, True, (0.40, 0.35)),
        ('village_grass_nor.webp', grass_n, False, None),
        ('village_moss_diff.webp', moss_d, True, (0.40, 0.35)),
        ('village_leaf_card.webp', leaf_card, True, None),
        ('village_leaf_dark.webp', leaf_dark, True, None),
        ('village_leaf_light.webp', leaf_light, True, None),
    ]

    print(f'출력 폴더: {os.path.abspath(OUT_DIR)}')
    for fname, im, lossless, caps in outputs:
        p = os.path.join(OUT_DIR, fname)
        save_webp(im, p, quality=90, lossless=lossless)
        kb = os.path.getsize(p) / 1024.0
        if caps is not None:
            st = measure_hsv_stats(im)
            ok_v = st['avg_v'] <= caps[0] + 0.005
            ok_s = st['avg_s'] <= caps[1] + 0.005
            flag = 'OK' if (ok_v and ok_s) else 'CAP_WARN'
            print(f'  {fname:<26} {im.size[0]}x{im.size[1]}  {kb:5.1f} KB  avg={st["hex"]}  '
                  f'V={st["avg_v"]*100:4.1f}% (max {st["max_v"]*100:4.1f}%, cap {caps[0]*100:.0f}%)  '
                  f'S={st["avg_s"]*100:4.1f}% (cap {caps[1]*100:.0f}%)  [{flag}]')
        else:
            print(f'  {fname:<26} {im.size[0]}x{im.size[1]}  {kb:5.1f} KB')


if __name__ == '__main__':
    main()
