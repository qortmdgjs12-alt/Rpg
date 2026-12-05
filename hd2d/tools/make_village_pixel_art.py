#!/usr/bin/env python3
"""달빛 마을 v2 Round 2 — 상용 HD-2D 픽셀 통일 텍스처 생성기 (표준 라이브러리 + Pillow).

- 픽셀 밀도: 지면 64x64 / 2 m = 32 texel/m, 건축·소품 32x32 / 1 m = 32 texel/m (주인공 스프라이트 ~32~34 px/m과 1:1 통일)
- 모든 텍스처 무손실 WebP(lossless=True) 저장 + 런타임 NearestFilter(mag/min, generateMipmaps=false) 강제
- 안티앨리어싱/블러 제거: 1px 단위 명도 차·줄눈·균열·이끼·하이라이트로 플라스틱 단색 면 완전 제거
"""
import math
import os
import random
import sys
from PIL import Image

OUT_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(__file__), '..', '..', 'assets', 'hd2d', 'moonlit-village', 'tex'
)

BAYER4 = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)


def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else hi if v > hi else v


def hex_rgb(h):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def scale_rgb(c, k):
    return (
        int(clamp(c[0] * k, 0, 255)),
        int(clamp(c[1] * k, 0, 255)),
        int(clamp(c[2] * k, 0, 255)),
    )


def height_to_normal(h, strength=2.4):
    """심리스 픽셀 높이장 [0..1] → 선명한 픽셀 탄젠트 노멀맵."""
    n = len(h)
    img = Image.new('RGB', (n, n))
    px = img.load()
    for y in range(n):
        ym, yp = (y - 1) % n, (y + 1) % n
        for x in range(n):
            xm, xp = (x - 1) % n, (x + 1) % n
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


def save_lossless(img, name):
    os.makedirs(OUT_DIR, exist_ok=True)
    p = os.path.join(OUT_DIR, name)
    img.save(p, 'WEBP', lossless=True, quality=100, method=6)
    kb = os.path.getsize(p) / 1024.0
    print(f'  {name:<28} {img.size[0]:>3}x{img.size[1]:<3} {img.mode:<4} {kb:5.1f} KB')


# ------------------------------------------------------------------ 1. 픽셀 조약돌 (64x64 / 2m = 32 texel/m)
def make_pixel_cobble(n=64):
    rng = random.Random(7101)
    mortar = hex_rgb('#252a34')
    mortar_hi = hex_rgb('#313744')
    moss_dark = hex_rgb('#223829')
    moss_mid = hex_rgb('#2f4c36')
    tones = [
        hex_rgb('#585f6b'),
        hex_rgb('#636a76'),
        hex_rgb('#6d7481'),
        hex_rgb('#767d8a'),
        hex_rgb('#7e8693'),
        hex_rgb('#6b6a6c'),  # 미세한 따뜻한 석재 편차
        hex_rgb('#505763'),  # 마모된 어두운 돌
    ]
    img = Image.new('RGB', (n, n), mortar)
    px = img.load()
    h = [[0.08] * n for _ in range(n)]

    # 6행 불규칙 조약돌 (행 높이 10~11px, 돌 너비 10~15px → 1px 줄눈·1px 상단 하이라이트·균열)
    row_ys = [0, 11, 22, 32, 43, 54, 64]
    for r in range(len(row_ys) - 1):
        y0, y1 = row_ys[r], row_ys[r + 1]
        rh = y1 - y0
        # 행별 5개 돌
        ws = [rng.randint(10, 15) for _ in range(5)]
        diff = n - sum(ws)
        ws[0] += diff
        ox = (r % 2) * rng.randint(4, 7)
        x_cur = ox
        for w in ws:
            col = rng.choice(tones)
            hi = scale_rgb(col, 1.24)
            sh = scale_rgb(col, 0.74)
            cracked = rng.random() < 0.28
            crack_x = rng.randint(3, max(3, w - 4))
            stone_h = rng.uniform(0.68, 0.94)
            for dy in range(1, rh - 1):
                py = (y0 + dy) % n
                for dx in range(1, w - 1):
                    # 모서리 1px 깎아 둥근 픽셀 조약돌 실루엣 형성
                    if (dy == 1 or dy == rh - 2) and (dx == 1 or dx == w - 2):
                        px[(x_cur + dx) % n, py] = mortar_hi
                        h[py][(x_cur + dx) % n] = 0.16
                        continue
                    px_x = (x_cur + dx) % n
                    if dy == 1 or (dx == 1 and dy < rh - 3):
                        c = hi
                        hv = stone_h * 0.92
                    elif dy == rh - 2 or dx == w - 2:
                        c = sh
                        hv = stone_h * 0.62
                    else:
                        # 픽셀 단위 돌 결 노이즈
                        grain = ((px_x * 13 + py * 29 + r * 7) % 11) - 5
                        c = scale_rgb(col, 1.0 + grain * 0.014)
                        hv = stone_h + grain * 0.012
                    if cracked and abs(dx - crack_x - (dy // 3)) <= 0 and 2 <= dy <= rh - 3:
                        c = mortar
                        hv = 0.20
                    px[px_x, py] = c
                    h[py][px_x] = clamp(hv, 0.05, 1.0)
            x_cur += w

    # 줄눈 모서리 미세 픽셀 이끼 (절제된 6%)
    for _ in range(28):
        mx, my = rng.randrange(n), rng.randrange(n)
        if h[my][mx] < 0.22:
            px[mx, my] = moss_mid if rng.random() < 0.5 else moss_dark
            if h[my][(mx + 1) % n] < 0.22:
                px[(mx + 1) % n, my] = moss_dark
    return img, height_to_normal(h, 2.8)


# ------------------------------------------------------------------ 2. 픽셀 판석 (64x64 / 2m = 32 texel/m)
def make_pixel_flagstone(n=64):
    rng = random.Random(7201)
    mortar = hex_rgb('#242933')
    tones = [hex_rgb('#5a606c'), hex_rgb('#656c78'), hex_rgb('#707784'), hex_rgb('#7a818f')]
    img = Image.new('RGB', (n, n), mortar)
    px = img.load()
    h = [[0.06] * n for _ in range(n)]
    row_ys = [0, 16, 32, 48, 64]
    for r in range(4):
        y0, y1 = row_ys[r], row_ys[r + 1]
        ws = [22, 20, 22] if r % 2 == 0 else [16, 26, 22]
        x_cur = (r % 2) * 8
        for w in ws:
            col = rng.choice(tones)
            hi = scale_rgb(col, 1.20)
            sh = scale_rgb(col, 0.76)
            sh_h = rng.uniform(0.72, 0.92)
            for dy in range(1, y1 - y0 - 1):
                py = (y0 + dy) % n
                for dx in range(1, w - 1):
                    px_x = (x_cur + dx) % n
                    if dy == 1 or dx == 1:
                        c, hv = hi, sh_h * 0.92
                    elif dy == y1 - y0 - 2 or dx == w - 2:
                        c, hv = sh, sh_h * 0.65
                    else:
                        g = ((px_x * 17 + py * 31) % 9) - 4
                        c, hv = scale_rgb(col, 1.0 + g * 0.015), sh_h + g * 0.01
                    px[px_x, py] = c
                    h[py][px_x] = clamp(hv)
            # 대각선 픽셀 균열
            if rng.random() < 0.45:
                cx = x_cur + rng.randint(5, w - 6)
                cy = y0 + rng.randint(3, 7)
                for step in range(rng.randint(4, 8)):
                    px[(cx + step // 2) % n, (cy + step) % n] = mortar
                    h[(cy + step) % n][(cx + step // 2) % n] = 0.14
            x_cur += w
    return img, height_to_normal(h, 2.5)


# ------------------------------------------------------------------ 3. 픽셀 흙·자갈 (64x64 / 2m = 32 texel/m)
def make_pixel_dirt(n=64):
    rng = random.Random(7301)
    pal = [hex_rgb('#463a31'), hex_rgb('#53453a'), hex_rgb('#615144'), hex_rgb('#6e5d4e'), hex_rgb('#7a6857')]
    peb = [hex_rgb('#7d828c'), hex_rgb('#646972'), hex_rgb('#8c8172')]
    img = Image.new('RGB', (n, n), pal[2])
    px = img.load()
    h = [[0.45] * n for _ in range(n)]
    # 저주파 패치 + Bayer 디더로 픽셀 단위 거칠기 부여
    patch = [[rng.random() for _ in range(8)] for _ in range(8)]
    for y in range(n):
        for x in range(n):
            v = patch[(y // 8) % 8][(x // 8) % 8] * 0.55 + rng.random() * 0.45
            b = BAYER4[y & 3][x & 3] / 16.0
            idx = int(clamp(v * 3.6 + (b - 0.5) * 1.1, 0, len(pal) - 1))
            px[x, y] = pal[idx]
            h[y][x] = 0.30 + idx * 0.12
    # 선명한 1~2px 자갈 알갱이
    for _ in range(55):
        gx, gy = rng.randrange(n), rng.randrange(n)
        c = rng.choice(peb)
        px[gx, gy] = c
        h[gy][gx] = 0.85
        if rng.random() < 0.45:
            px[(gx + 1) % n, gy] = scale_rgb(c, 0.78)
            h[gy][(gx + 1) % n] = 0.65
    return img, height_to_normal(h, 2.0)


# ------------------------------------------------------------------ 4. 픽셀 야간 잔디 (64x64 / 2m = 32 texel/m)
def make_pixel_grass(n=64):
    rng = random.Random(7401)
    pal = [hex_rgb('#1e3124'), hex_rgb('#263d2c'), hex_rgb('#2f4a34'), hex_rgb('#39583e'), hex_rgb('#466749')]
    img = Image.new('RGB', (n, n), pal[1])
    px = img.load()
    h = [[0.35] * n for _ in range(n)]
    patch = [[rng.random() for _ in range(8)] for _ in range(8)]
    for y in range(n):
        for x in range(n):
            v = patch[(y // 8) % 8][(x // 8) % 8] * 0.5 + rng.random() * 0.5
            b = BAYER4[y & 3][x & 3] / 16.0
            idx = int(clamp(v * 2.8 + (b - 0.5) * 0.9, 0, 3))
            px[x, y] = pal[idx]
            h[y][x] = 0.28 + idx * 0.10
    # 손으로 찍은 듯한 V자형 픽셀 풀잎 다발
    for _ in range(72):
        bx, by = rng.randrange(n), rng.randrange(n)
        px[bx, by] = pal[0]
        px[(bx - 1) % n, (by - 1) % n] = pal[3]
        px[(bx + 1) % n, (by - 1) % n] = pal[3]
        px[bx, (by - 1) % n] = pal[2]
        if rng.random() < 0.55:
            px[(bx - 1) % n, (by - 2) % n] = pal[4]
        if rng.random() < 0.45:
            px[(bx + 1) % n, (by - 2) % n] = pal[4]
        h[by][bx] = 0.25
        h[(by - 1) % n][(bx - 1) % n] = 0.72
        h[(by - 1) % n][(bx + 1) % n] = 0.72
    # 아주 드문 1px 야간 들꽃 점
    for _ in range(8):
        fx, fy = rng.randrange(n), rng.randrange(n)
        px[fx, fy] = hex_rgb('#8e85b8') if rng.random() < 0.6 else hex_rgb('#b8a45c')
    return img, height_to_normal(h, 2.2)


# ------------------------------------------------------------------ 5. 픽셀 이끼 (64x64 / 2m = 32 texel/m)
def make_pixel_moss(n=64):
    rng = random.Random(7501)
    pal = [hex_rgb('#1a2c20'), hex_rgb('#233a29'), hex_rgb('#2e4a34'), hex_rgb('#3a5c3f')]
    img = Image.new('RGB', (n, n), pal[1])
    px = img.load()
    for y in range(n):
        for x in range(n):
            b = BAYER4[y & 3][x & 3] / 16.0
            idx = int(clamp(rng.random() * 2.8 + (b - 0.5) * 1.1, 0, len(pal) - 1))
            px[x, y] = pal[idx]
    return img


# ------------------------------------------------------------------ 6. 픽셀 석조 벽 (32x32 / 1m = 32 texel/m)
def make_pixel_stone_wall(n=32):
    rng = random.Random(7601)
    mortar = hex_rgb('#272b34')
    tones = [hex_rgb('#5f6571'), hex_rgb('#6c727f'), hex_rgb('#767d8a'), hex_rgb('#818896'), hex_rgb('#555b66')]
    img = Image.new('RGB', (n, n), mortar)
    px = img.load()
    h = [[0.08] * n for _ in range(n)]
    rows = [(0, 8), (8, 16), (16, 24), (24, 32)]
    for r, (y0, y1) in enumerate(rows):
        ws = [11, 10, 11] if r % 2 == 0 else [8, 13, 11]
        x_cur = (r % 2) * 5
        for w in ws:
            col = rng.choice(tones)
            hi = scale_rgb(col, 1.22)
            sh = scale_rgb(col, 0.74)
            bh = rng.uniform(0.70, 0.94)
            for dy in range(1, y1 - y0 - 1):
                py = (y0 + dy) % n
                for dx in range(1, w - 1):
                    px_x = (x_cur + dx) % n
                    if dy == 1:
                        c, hv = hi, bh * 0.94
                    elif dy == y1 - y0 - 2 or dx == w - 2:
                        c, hv = sh, bh * 0.62
                    else:
                        g = ((px_x * 11 + py * 19 + r * 5) % 7) - 3
                        c, hv = scale_rgb(col, 1.0 + g * 0.022), bh + g * 0.015
                    px[px_x, py] = c
                    h[py][px_x] = clamp(hv)
            x_cur += w
    # 하단/줄눈 미세 이끼 점
    for _ in range(9):
        mx, my = rng.randrange(n), rng.randrange(n)
        if h[my][mx] < 0.20:
            px[mx, my] = hex_rgb('#2b4532')
    return img, height_to_normal(h, 2.8)


# ------------------------------------------------------------------ 7. 픽셀 회반죽 벽 (32x32 / 1m = 32 texel/m)
def make_pixel_plaster(n=32):
    rng = random.Random(7701)
    pal = [hex_rgb('#8c8376'), hex_rgb('#988f81'), hex_rgb('#a49b8c'), hex_rgb('#afa697')]
    img = Image.new('RGB', (n, n), pal[2])
    px = img.load()
    h = [[0.50] * n for _ in range(n)]
    # 거친 회반죽 흙손 질감 + Bayer 픽셀 디더 + 미세 금
    patch = [[rng.random() for _ in range(4)] for _ in range(4)]
    for y in range(n):
        for x in range(n):
            v = patch[(y // 8) % 4][(x // 8) % 4] * 0.55 + rng.random() * 0.45
            b = BAYER4[y & 3][x & 3] / 16.0
            idx = int(clamp(v * 3.1 + (b - 0.5) * 1.1, 0, len(pal) - 1))
            px[x, y] = pal[idx]
            h[y][x] = 0.38 + idx * 0.10
    # 미세한 픽셀 균열 1줄
    cx, cy = 11, 6
    for i in range(9):
        px[(cx + (i // 3)) % n, (cy + i) % n] = hex_rgb('#686056')
        h[(cy + i) % n][(cx + (i // 3)) % n] = 0.18
    return img, height_to_normal(h, 1.8)


# ------------------------------------------------------------------ 8. 픽셀 참나무 목재 (32x32 / 1m = 32 texel/m)
def make_pixel_wood(n=32):
    rng = random.Random(7801)
    seam = hex_rgb('#241710')
    tones = [hex_rgb('#5a3e2b'), hex_rgb('#674832'), hex_rgb('#73523a'), hex_rgb('#513726')]
    img = Image.new('RGB', (n, n), seam)
    px = img.load()
    h = [[0.10] * n for _ in range(n)]
    # 4개의 8px 나무 판자
    for i in range(4):
        x0 = i * 8
        base = tones[i % len(tones)]
        for y in range(n):
            for dx in range(1, 8):
                x = x0 + dx
                if dx == 1:
                    c, hv = scale_rgb(base, 1.18), 0.78
                elif dx == 7:
                    c, hv = scale_rgb(base, 0.76), 0.58
                else:
                    grain = math.sin((y + i * 7) * 0.55 + dx * 1.1)
                    k = 1.0 + (0.09 if grain > 0.35 else (-0.09 if grain < -0.35 else 0.0))
                    c, hv = scale_rgb(base, k), 0.68 + grain * 0.08
                px[x, y] = c
                h[y][x] = clamp(hv)
        # 판자 가로 이음새 + 1px 못 머리
        cut = (i * 9 + 5) % n
        for dx in range(8):
            px[x0 + dx, cut] = seam
            h[cut][x0 + dx] = 0.12
        px[x0 + 2, (cut + 2) % n] = hex_rgb('#322a26')
        px[x0 + 6, (cut + 2) % n] = hex_rgb('#322a26')
    return img, height_to_normal(h, 2.4)


# ------------------------------------------------------------------ 9. 픽셀 기와/슬레이트 지붕 (32x32 / 1m = 32 texel/m)
def make_pixel_roof(n=32):
    rng = random.Random(7901)
    under = hex_rgb('#1d2433')
    tones = [hex_rgb('#46536b'), hex_rgb('#505e78'), hex_rgb('#3d495f'), hex_rgb('#5a6882')]
    img = Image.new('RGB', (n, n), under)
    px = img.load()
    h = [[0.12] * n for _ in range(n)]
    # 4단 엇갈린 슬레이트 기와 (8x8px)
    for r in range(4):
        y0 = r * 8
        ox = (r % 2) * 4
        for col_i in range(4):
            x0 = (col_i * 8 + ox) % n
            c0 = rng.choice(tones)
            hi = scale_rgb(c0, 1.20)
            sh = scale_rgb(c0, 0.75)
            for dy in range(7):
                py = (y0 + dy) % n
                for dx in range(1, 8):
                    px_x = (x0 + dx) % n
                    if dy == 0:
                        c, hv = hi, 0.55
                    elif dy == 6:
                        c, hv = sh, 0.92
                    else:
                        g = ((px_x * 7 + py * 13) % 5) - 2
                        c, hv = scale_rgb(c0, 1.0 + g * 0.025), 0.55 + dy * 0.06
                    px[px_x, py] = c
                    h[py][px_x] = clamp(hv)
            # 기와 틈새 이끼 1~2px
            if rng.random() < 0.25:
                px[(x0 + 1) % n, (y0 + 6) % n] = hex_rgb('#2b4634')
    return img, height_to_normal(h, 3.0)


# ------------------------------------------------------------------ 10. 픽셀 격자 발광 창문 (32x32)
def make_pixel_window(n=32):
    frame = hex_rgb('#231812')
    frame_hi = hex_rgb('#3b281e')
    curtain = hex_rgb('#6e3a20')
    img = Image.new('RGB', (n, n), frame)
    px = img.load()
    for y in range(n):
        for x in range(n):
            # 바깥 2px 목재 창틀 + 십자/격자 창살
            if x < 2 or x >= n - 2 or y < 2 or y >= n - 2:
                px[x, y] = frame_hi if (x == 1 or y == 1) and x < n - 1 and y < n - 1 else frame
                continue
            if x in (15, 16) or y in (15, 16) or x == 8 or x == 23 or y == 8 or y == 23:
                px[x, y] = frame if (x in (15, 16) or y in (15, 16)) else frame_hi
                continue
            # 따뜻한 실내 등불 그라데이션 (중앙 밝고 바깥쪽으로 어두운 호박색)
            dx = (x - 15.5) / 13.5
            dy = (y - 16.5) / 13.5
            d = math.hypot(dx, dy)
            b = BAYER4[y & 3][x & 3] / 16.0
            v = clamp(1.0 - d * 0.72 + (b - 0.5) * 0.14, 0.0, 1.0)
            if v > 0.74:
                c = hex_rgb('#ffe6a6')
            elif v > 0.48:
                c = hex_rgb('#f2b45a')
            elif v > 0.24:
                c = hex_rgb('#c87930')
            else:
                c = hex_rgb('#8c4c1e')
            # 상단 모서리 실내 커튼 실루엣
            if y < 9 and (x < 6 - (y - 2) // 2 or x > n - 7 + (y - 2) // 2):
                c = curtain
            px[x, y] = c
    return img


# ------------------------------------------------------------------ 11. 픽셀 연석 (32x32)
def make_pixel_curb(n=32):
    mortar = hex_rgb('#252a33')
    tones = [hex_rgb('#6d7480'), hex_rgb('#79808c'), hex_rgb('#636a76')]
    img = Image.new('RGB', (n, n), mortar)
    px = img.load()
    for bx in (0, 16):
        c0 = tones[(bx // 16) % len(tones)]
        for y in range(1, n - 1):
            for dx in range(1, 15):
                if y <= 3:
                    c = scale_rgb(c0, 1.22)
                elif y >= n - 4:
                    c = scale_rgb(c0, 0.72)
                else:
                    g = ((bx + dx) * 9 + y * 13) % 5 - 2
                    c = scale_rgb(c0, 1.0 + g * 0.025)
                px[bx + dx, y] = c
    return img


# ------------------------------------------------------------------ 12. 2D 픽셀 빌보드 소품 카드들 (32x32 RGBA)
def make_px_grass_tuft(n=32):
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    c_bot = hex_rgb('#1d3023') + (255,)
    c_mid = hex_rgb('#2f4c34') + (255,)
    c_hi = hex_rgb('#486b4a') + (255,)
    c_tip = hex_rgb('#5f835d') + (255,)
    # 9개의 날렵한 픽셀 풀잎 (하단 y=31 기준, 좌우로 벌어지는 아치)
    blades = [
        (7, 13, -0.35), (10, 17, -0.22), (13, 20, -0.10), (15, 23, -0.02),
        (17, 22, 0.06), (20, 18, 0.18), (23, 15, 0.30), (26, 11, 0.40), (5, 10, -0.42),
    ]
    for bx, bh, lean in blades:
        for i in range(bh):
            t = i / max(1, bh - 1)
            x = int(round(bx + lean * (t * t) * bh))
            y = n - 1 - i
            if 0 <= x < n and 0 <= y < n:
                col = c_bot if t < 0.25 else (c_mid if t < 0.62 else (c_hi if t < 0.88 else c_tip))
                px[x, y] = col
                if t < 0.45 and x + 1 < n:
                    px[x + 1, y] = c_bot if t < 0.2 else c_mid
    return img


def make_px_weed_flower(n=32):
    img = make_px_grass_tuft(n)
    px = img.load()
    # 보랏빛 달맞이꽃 + 노란 들꽃 픽셀 꽃송이
    blooms = [
        (10, 13, hex_rgb('#9b8ed0'), hex_rgb('#d8d0f8')),
        (17, 9, hex_rgb('#a89ae0'), hex_rgb('#eee8ff')),
        (23, 15, hex_rgb('#cfa852'), hex_rgb('#f5dfa0')),
        (13, 17, hex_rgb('#b49ce0'), hex_rgb('#e8dcff')),
    ]
    for fx, fy, c1, c2 in blooms:
        for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
            if 0 <= fx + dx < n and 0 <= fy + dy < n:
                px[fx + dx, fy + dy] = c1 + (255,)
        px[fx, fy] = c2 + (255,)
    return img


def make_px_pebbles_leaves(n=32):
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    # 작은 돌멩이 3개 + 낙엽 5장 (바닥 붙임용)
    stones = [(7, 26, 4, 3, '#68707c'), (16, 28, 5, 3, '#585f6b'), (24, 27, 3, 2, '#78808e')]
    for sx, sy, sw, sh, hx in stones:
        c0 = hex_rgb(hx)
        for dy in range(sh):
            for dx in range(sw):
                if (dx == 0 or dx == sw - 1) and dy == 0:
                    continue
                px[sx + dx, sy + dy] = (scale_rgb(c0, 1.22 if dy == 0 else (0.78 if dy == sh - 1 else 1.0))) + (255,)
    leaves = [(5, 22, '#7d5232'), (12, 24, '#8f623a'), (20, 23, '#69442a'), (27, 25, '#865a34'), (14, 20, '#5a6e44')]
    for lx, ly, hx in leaves:
        c0 = hex_rgb(hx)
        px[lx, ly] = c0 + (255,)
        px[min(n - 1, lx + 1), ly] = scale_rgb(c0, 1.18) + (255,)
        px[lx, min(n - 1, ly + 1)] = scale_rgb(c0, 0.78) + (255,)
    return img


def make_px_ivy_vine(n=32):
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    c_stem = hex_rgb('#1d3022') + (255,)
    c_dark = hex_rgb('#253e2b') + (255,)
    c_mid = hex_rgb('#35563b') + (255,)
    c_hi = hex_rgb('#4a704e') + (255,)
    # 위에서 아래로 늘어지는 4줄기 픽셀 담쟁이덩굴
    vines = [(6, 22, 0.5), (13, 29, -0.4), (21, 26, 0.35), (27, 19, -0.5)]
    for vx, vlen, sway in vines:
        for y in range(vlen):
            x = int(round(vx + math.sin(y * 0.45) * 1.4 + sway * (y / 8.0)))
            if 1 <= x < n - 1:
                px[x, y] = c_stem
                if y % 3 == 1:
                    side = -1 if (y // 3) % 2 == 0 else 1
                    px[x + side, y] = c_mid
                    px[x + side, min(n - 1, y + 1)] = c_dark
                    if 0 <= x + side * 2 < n:
                        px[x + side * 2, y] = c_hi
    # 상단 덩굴 띠
    for x in range(2, n - 2):
        px[x, 0] = c_dark
        px[x, 1] = c_mid if x % 2 == 0 else c_dark
        if x % 3 != 0:
            px[x, 2] = c_hi if x % 2 else c_mid
    return img


def make_px_water_splash(n=32):
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    c1 = hex_rgb('#7da8c4') + (210,)
    c2 = hex_rgb('#b2d4e8') + (235,)
    c3 = hex_rgb('#e6f5ff') + (255,)
    # 분수 물보라 픽셀 스프라이트 (중앙 분출 + 좌우 물방울 아크)
    for x in range(13, 19):
        for y in range(24, 31):
            px[x, y] = c2 if (x + y) % 2 == 0 else c1
    for x in range(14, 18):
        for y in range(17, 25):
            px[x, y] = c3 if x in (15, 16) else c2
    drops = [
        (11, 20, c2), (20, 20, c2), (9, 23, c1), (22, 23, c1),
        (7, 27, c2), (24, 27, c2), (10, 14, c3), (21, 14, c3),
        (13, 11, c3), (18, 11, c3), (15, 8, c3), (16, 13, c2),
        (6, 18, c1), (25, 18, c1), (12, 26, c3), (19, 26, c3),
    ]
    for dx, dy, c in drops:
        px[dx, dy] = c
    return img


def make_px_moss_decal(n=32):
    rng = random.Random(8101)
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    pal = [hex_rgb('#1d3022'), hex_rgb('#28422e'), hex_rgb('#36573b')]
    for y in range(n):
        for x in range(n):
            d = math.hypot((x - 15.5) / 14.0, (y - 15.5) / 14.0)
            wob = math.sin(x * 0.55) * 0.14 + math.cos(y * 0.62) * 0.14
            b = BAYER4[y & 3][x & 3] / 16.0
            if d + wob < 0.72 + (b - 0.5) * 0.35:
                c = pal[int(clamp((1.0 - d) * 2.4 + (rng.random() - 0.5) * 0.8, 0, 2))]
                px[x, y] = c + (225,)
    return img


def make_px_leaf_card(n=64):
    """NearestFilter 픽셀 아트 수관 알파 카드 (64x64 RGBA)."""
    rng = random.Random(8201)
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    pal = [hex_rgb('#1d3022'), hex_rgb('#28402e'), hex_rgb('#35533a'), hex_rgb('#456749')]
    cx, cy = n / 2.0, n / 2.0
    # 38개의 작은 4x4~6x6 픽셀 잎 뭉치 클러스터
    for _ in range(44):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0, n * 0.36)
        lx = int(round(cx + math.cos(ang) * rad))
        ly = int(round(cy + math.sin(ang) * rad))
        rw, rh = rng.randint(3, 5), rng.randint(3, 5)
        shade_i = 0 if ly > cy + 8 else (3 if ly < cy - 6 else rng.choice([1, 2]))
        c = pal[shade_i]
        c_hi = pal[min(3, shade_i + 1)]
        c_lo = pal[max(0, shade_i - 1)]
        for dy in range(-rh, rh + 1):
            for dx in range(-rw, rw + 1):
                if abs(dx) == rw and abs(dy) == rh:
                    continue
                x, y = lx + dx, ly + dy
                if 1 <= x < n - 1 and 1 <= y < n - 1:
                    col = c_hi if dy == -rh else (c_lo if dy == rh else c)
                    px[x, y] = col + (255,)
    return img


def make_px_cloth(n=32):
    """32x32 픽셀 직조 천 텍스처 (노점 천막·포대·깃발용, 플라스틱 단색 면 제거)."""
    img = Image.new('RGB', (n, n), hex_rgb('#c8c2b8'))
    px = img.load()
    for y in range(n):
        for x in range(n):
            weave = ((x + y) % 2) * 10 - 5
            fold = int(round(math.sin(x / n * math.tau * 2.0) * 14))
            hem = -22 if (y < 2 or y >= n - 2) else 0
            v = int(clamp(205 + weave + fold + hem, 110, 245))
            px[x, y] = (v, int(v * 0.98), int(v * 0.94))
    return img


def make_px_terracotta(n=32):
    """32x32 픽셀 토기 화분 텍스처 (거친 점토 입자 + 상단 림 음영)."""
    rng = random.Random(8301)
    img = Image.new('RGB', (n, n), hex_rgb('#9b5c44'))
    px = img.load()
    for y in range(n):
        for x in range(n):
            b = BAYER4[y & 3][x & 3] / 16.0
            band = 1.15 if y < 4 else (0.78 if y in (4, 5) or y >= n - 3 else 1.0)
            g = 0.92 + rng.random() * 0.16 + (b - 0.5) * 0.08
            px[x, y] = scale_rgb(hex_rgb('#9e5e46'), band * g)
    return img


def make_px_pennant(n=32):
    """32x32 RGBA 픽셀 제비꼬리 깃발/페넌트 알파 카드 (사각 단색 깃발 대체)."""
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    px = img.load()
    for y in range(n):
        # 아래로 갈수록 살짝 좁아지고 하단 중앙이 V자로 파인 제비꼬리 깃발
        inset = int((y / n) * 4)
        notch_h = 8
        for x in range(2 + inset, n - 2 - inset):
            if y >= n - notch_h:
                dist_c = abs(x - (n - 1) / 2.0)
                if dist_c < (y - (n - notch_h)) * 1.15:
                    continue
            edge = (x == 2 + inset or x == n - 3 - inset or y == 0 or y == n - 1)
            weave = ((x + y) % 2) * 12 - 6
            stripe = 18 if (y in (5, 6, n - 10)) else 0
            v = int(clamp((172 if edge else 222) + weave + stripe, 110, 250))
            px[x, y] = (v, v, v, 255)
    return img


def main():
    print(f'Generating Round 2 pixel-art textures -> {os.path.abspath(OUT_DIR)}')
    cob_d, cob_n = make_pixel_cobble(64)
    flg_d, flg_n = make_pixel_flagstone(64)
    drt_d, drt_n = make_pixel_dirt(64)
    grs_d, grs_n = make_pixel_grass(64)
    mos_d = make_pixel_moss(64)

    stw_d, stw_n = make_pixel_stone_wall(32)
    pls_d, pls_n = make_pixel_plaster(32)
    wod_d, wod_n = make_pixel_wood(32)
    rof_d, rof_n = make_pixel_roof(32)
    win_d = make_pixel_window(32)
    crb_d = make_pixel_curb(32)

    tuft = make_px_grass_tuft(32)
    weed = make_px_weed_flower(32)
    pebs = make_px_pebbles_leaves(32)
    ivy = make_px_ivy_vine(32)
    spl = make_px_water_splash(32)
    mdec = make_px_moss_decal(32)
    leaf = make_px_leaf_card(64)
    cloth = make_px_cloth(32)
    terra = make_px_terracotta(32)
    penn = make_px_pennant(32)

    for fname, im in [
        ('village_cobble_diff.webp', cob_d),
        ('village_cobble_nor.webp', cob_n),
        ('village_flag_diff.webp', flg_d),
        ('village_flag_nor.webp', flg_n),
        ('village_dirt_diff.webp', drt_d),
        ('village_dirt_nor.webp', drt_n),
        ('village_grass_diff.webp', grs_d),
        ('village_grass_nor.webp', grs_n),
        ('village_moss_diff.webp', mos_d),
        ('village_leaf_card.webp', leaf),
        ('px_stone_wall_diff.webp', stw_d),
        ('px_stone_wall_nor.webp', stw_n),
        ('px_plaster_diff.webp', pls_d),
        ('px_plaster_nor.webp', pls_n),
        ('px_wood_oak_diff.webp', wod_d),
        ('px_wood_oak_nor.webp', wod_n),
        ('px_roof_slate_diff.webp', rof_d),
        ('px_roof_slate_nor.webp', rof_n),
        ('px_window_pane_diff.webp', win_d),
        ('px_curb_stone_diff.webp', crb_d),
        ('px_cloth_fabric_diff.webp', cloth),
        ('px_terracotta_diff.webp', terra),
        ('px_pennant_flag.webp', penn),
        ('px_grass_tuft.webp', tuft),
        ('px_weed_flower.webp', weed),
        ('px_pebbles_leaves.webp', pebs),
        ('px_ivy_vine.webp', ivy),
        ('px_water_splash.webp', spl),
        ('px_moss_decal.webp', mdec),
    ]:
        save_lossless(im, fname)


if __name__ == '__main__':
    main()
