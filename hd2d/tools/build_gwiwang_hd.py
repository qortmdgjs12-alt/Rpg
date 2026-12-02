#!/usr/bin/env python3
"""귀왕(v4.6.2) HD 시트 조립기.

입력  : assets/hd2d/gwiwang/gen/<state>/<row>.jpg  (마젠타 #FF00FF 배경 위 가로 1줄 애니메이션, 이미지 생성 결과)
출력  : 1152×2496 (6열 × 13행, 프레임 192×192, 발 기준점 (96,180)) RGBA 시트. 알파는 0/255.
사용  : python3 hd2d/tools/build_gwiwang_hd.py normal out.png     (없는 행은 투명으로 남기고 목록을 출력한다)

원본 시트(gwiwang_v421_base*.png) 행 구성과 프레임 수는 assets/manifest.json 의 hero 그리드와 같다.
단순 확대나 색 변경이 아니라 생성된 프레임을 키잉·정렬·축소만 한다.
"""
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FRAME, PIVOT = 192, (96, 180)
ROWS = [('idle_d', 4), ('idle_u', 4), ('idle_s', 4), ('walk_d', 6), ('walk_u', 6), ('walk_s', 6), ('atk_d', 4), ('atk_u', 4),
        ('atk_s', 4), ('skill', 5), ('dash', 3), ('hurt', 2), ('death', 6)]
# 서 있는 키(머리 끝 ~ 발바닥, HD px). 원본 시트 v4.2.1: 일반 83×2, 해방 87×2 — 월드 크기를 그대로 유지한다.
STAND = {'normal': 166, 'awaken': 174}
# 생성 이미지에 줄이 둘 나온 행(위 줄만 사용)
TOP_HALF = {'idle_s', 'walk_s'}
# 생성된 프레임 수가 시트 프레임 수와 다른 행(앞쪽 프레임만 사용)
GEN = {'idle_s': 6}


def key(im):
    """마젠타 배경 제거 + 가장자리 마젠타 번짐 제거. 붉은 머리카락(B 낮음)·피부는 보존."""
    rgb = im.convert('RGB')
    px = rgb.load()
    w, h = rgb.size
    a = Image.new('L', (w, h), 255)
    ap = a.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if r - g > 70 and b - g > 70 and abs(r - b) < 90:
                ap[x, y] = 0
    # 1px 침식으로 JPEG 가장자리 번짐 제거
    from PIL import ImageFilter
    a = a.filter(ImageFilter.MinFilter(3))
    out = rgb.convert('RGBA')
    out.putalpha(a)
    return out


def split_frames(sheet, n):
    """알파 열 투영의 빈 틈으로 n 개 프레임을 나눈다. 틈이 n-1 개가 아니면 같은 폭으로 자른다."""
    w, h = sheet.size
    a = sheet.split()[3].point(lambda v: 255 if v > 40 else 0)
    cols = [bool(a.crop((x, 0, x + 1, h)).getbbox()) for x in range(w)]
    runs, start = [], None
    for x, on in enumerate(cols + [False]):
        if on and start is None:
            start = x
        elif not on and start is not None:
            runs.append([start, x])
            start = None
    merged = []
    for r in runs:  # 12px 이하 틈(머리카락 가닥·잔여 픽셀)은 같은 프레임으로 본다
        if merged and r[0] - merged[-1][1] <= 12:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    merged = [r for r in merged if r[1] - r[0] > 20]
    if len(merged) == n:
        edges = [0] + [(merged[i][1] + merged[i + 1][0]) // 2 for i in range(n - 1)] + [w]
    else:
        # 같은 폭 경계 ±60px 안에서 알파가 가장 적은 열(골짜기)로 자른다
        cnt = [a.crop((x, 0, x + 1, h)).histogram()[255] for x in range(w)]
        edges = [0]
        for i in range(1, n):
            c = round(i * w / n)
            edges.append(min(range(max(c - 60, 0), min(c + 60, w)), key=lambda x: cnt[x]))
        edges.append(w)
        print(f'  알림: 틈 {len(merged)}개 ≠ {n} → 골짜기 분할 {edges}')
    return [sheet.crop((edges[i], 0, edges[i + 1], h)) for i in range(n)]


def bbox(im):
    return im.split()[3].point(lambda v: 255 if v > 40 else 0).getbbox()


def foot_x(im, box):
    """아래쪽 35% 의 알파 질량 중심 x — 팔·머리카락이 뻗어도 흔들리지 않는다."""
    l, t, r, b = box
    y0 = int(b - (b - t) * .35)
    a = im.split()[3].crop((0, y0, im.width, b)).point(lambda v: 255 if v > 40 else 0)
    px, tot, acc = a.load(), 0, 0
    for y in range(a.height):
        for x in range(a.width):
            if px[x, y]:
                tot += 1
                acc += x
    return acc / tot if tot else (l + r) / 2


def build(state, src_dir):
    sheet = Image.new('RGBA', (FRAME * 6, FRAME * 13), (0, 0, 0, 0))
    missing = []
    for ri, (name, n) in enumerate(ROWS):
        f = Path(src_dir) / (name + '.jpg')
        if not f.exists():
            missing.append(name)
            continue
        strip = Image.open(f)
        if name in TOP_HALF:
            strip = strip.crop((0, 0, strip.width, strip.height // 2))
        keyed = key(strip)
        cells = split_frames(keyed, GEN.get(name, n))[:n]
        boxes = [bbox(c) for c in cells]
        if any(b is None for b in boxes):
            raise SystemExit(f'{name}: 빈 프레임이 있다')
        # 첫 프레임은 서 있는 자세 → 행 전체 배율 기준
        scale = STAND[state] / (boxes[0][3] - boxes[0][1])
        for ci, (c, b) in enumerate(zip(cells, boxes)):
            fx = foot_x(c, b)
            tw, th = round(c.width * scale), round(c.height * scale)
            t = c.resize((tw, th), Image.LANCZOS)
            ox = round(PIVOT[0] - fx * scale)
            oy = round(PIVOT[1] - b[3] * scale)
            frame = Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
            frame.paste(t, (ox, oy), t)
            a = frame.split()[3].point(lambda v: 255 if v >= 128 else 0)  # 알파 이진화
            frame.putalpha(a)
            sheet.alpha_composite(frame, (ci * FRAME, ri * FRAME))
    return sheet, missing


if __name__ == '__main__':
    state, out = sys.argv[1], sys.argv[2]
    s, miss = build(state, ROOT / 'assets/hd2d/gwiwang/gen' / state)
    s.save(out)
    print('saved', out, s.size, '누락 행:', miss or '없음')
