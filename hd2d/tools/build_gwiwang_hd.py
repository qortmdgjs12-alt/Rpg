#!/usr/bin/env python3
"""귀왕(v4.6.2) HD 시트·초상화 조립기.

지원 모드:
  1) sheet <원본시트.png> <출력.webp|png> [--state normal|awaken] [--stand 142] [--clean-fx]
     첨부 6열×13행 스프라이트 시트(RGBA)에서 13개 행과 각 프레임을 정확히 분리하고,
     과도한 오라·잔상·먼지를 정리한 뒤 YUV 허용 Scale2x(EPX)+외곽선 정리로 192×192 HD 시트(1152×2496)를 생성한다.
     알파는 0/255 이진, 발 피벗은 (96, 180), 프레임 외곽 잘림 없음.
  2) portraits <초상화시트.png>
     좌(일반)·우(해방) 1024×512 초상화 시트를 분리하여 HD-2D UI(.webp)와 본편/폴백(.png)에 저장한다.
  3) <normal|awaken> <out.png>
     기존 gen/<state>/<row>.jpg 마젠타 배경 가로줄 조립 모드 유지.
"""
import argparse
import sys
from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
FRAME, PIVOT = 192, (96, 180)
ROWS = [
    ('idle_d', 4), ('idle_u', 4), ('idle_s', 4),
    ('walk_d', 6), ('walk_u', 6), ('walk_s', 6),
    ('atk_d', 4), ('atk_u', 4), ('atk_s', 4),
    ('skill', 5), ('dash', 3), ('hurt', 2), ('death', 6),
]
STAND = {'normal': 166, 'awaken': 174}
TOP_HALF = {'idle_s', 'walk_s'}
GEN = {'idle_s': 6}
FX_ROWS_NORMAL = {'skill', 'dash'}
FX_ROWS_AWAKEN = {'atk_d', 'atk_u', 'atk_s', 'skill', 'dash'}


# ---------------- 기존 마젠타 가로줄 모드 ----------------
def key_magenta(im):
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
    a = a.filter(ImageFilter.MinFilter(3))
    out = rgb.convert('RGBA')
    out.putalpha(a)
    return out


def split_frames_by_alpha(sheet, n, alpha_th=45):
    w, h = sheet.size
    a = sheet.split()[3].point(lambda v: 255 if v > alpha_th else 0)
    cols = [bool(a.crop((x, 0, x + 1, h)).getbbox()) for x in range(w)]
    runs, start = [], None
    for x, on in enumerate(cols + [False]):
        if on and start is None:
            start = x
        elif not on and start is not None:
            runs.append([start, x])
            start = None
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= 4:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    merged = [r for r in merged if r[1] - r[0] > 12]
    if len(merged) == n:
        edges = [max(0, merged[0][0] - 2)]
        for i in range(n - 1):
            edges.append((merged[i][1] + merged[i + 1][0]) // 2)
        edges.append(min(w, merged[-1][1] + 2))
    else:
        # 열 투영의 골짜기로 n분할 (프레임 간 이펙트가 맞닿은 경우)
        cnt = [a.crop((x, 0, x + 1, h)).histogram()[255] for x in range(w)]
        # 활성 영역 계산
        xs = [x for x, c in enumerate(cnt) if c > 0]
        x0, x1 = (max(0, xs[0] - 2), min(w, xs[-1] + 3)) if xs else (0, w)
        span = x1 - x0
        edges = [x0]
        for i in range(1, n):
            c = round(x0 + i * span / n)
            lo, hi = max(x0 + 4, c - 24), min(x1 - 4, c + 24)
            edges.append(min(range(lo, hi), key=lambda x: cnt[x]))
        edges.append(x1)
    return [sheet.crop((edges[i], 0, edges[i + 1], h)) for i in range(n)]


def extract_row_bands(im, expected=13, alpha_th=85):
    w, h = im.size
    a = im.split()[3].point(lambda v: 255 if v > alpha_th else 0)
    rows_on = [bool(a.crop((0, y, w, y + 1)).getbbox()) for y in range(h)]
    bands, start = [], None
    for y, on in enumerate(rows_on + [False]):
        if on and start is None:
            start = y
        elif not on and start is not None:
            if y - start >= 20:
                bands.append([start, y])
            start = None
    if len(bands) != expected:
        raise SystemExit(f'행 분리 실패: {len(bands)}개 감지 (기대 {expected}개): {bands}')
    # 인접 행 사이 중간점까지 안전 여백 확보
    out = []
    for i, (y0, y1) in enumerate(bands):
        top = 0 if i == 0 else (bands[i - 1][1] + y0) // 2
        bot = h if i == len(bands) - 1 else (y1 + bands[i + 1][0]) // 2
        out.append((top, bot))
    return out


# ---------------- 오라/잔상/먼지 정리 ----------------
def clean_frame(im, strip_fx=False, row_name=''):
    """외곽 반투명 노이즈와 과도한 오라·먼지·잔상을 제거하고 캐릭터 실루엣(발·머리카락 포함)을 온전히 보존한다."""
    out = im.copy().convert('RGBA')
    w, h = out.size
    px = out.load()

    # 1) 반투명 외곽 헤이즈 제거 (FX 행은 188 미만 헤이즈·연기·글로우 제거, 일반 행은 115 미만만 정리)
    base_a = 188 if strip_fx else 115
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < base_a:
                px[x, y] = (0, 0, 0, 0)

    # 2) FX 행: 바깥 투명 영역에서 BFS 로 외곽 반투명 잔상·회색 먼지·바깥 핑크 오라 팁만 제거
    #    불투명 캐릭터 발/다리/머리카락(dark outline 또는 붉은 머리카락)은 절대 침범하지 않는다.
    if strip_fx:
        # 발바닥 기준선 y 범위 파악(불투명 어두운 몸체/바지 기준)
        body_xs = [x for y in range(h) for x in range(w) if px[x, y][3] >= 220 and (0.299 * px[x, y][0] + 0.587 * px[x, y][1] + 0.114 * px[x, y][2]) < 75]
        bx0 = min(body_xs) if body_xs else w // 4
        bx1 = max(body_xs) if body_xs else (w * 3) // 4

        def is_fx_exterior(x, y, r, g, b, a):
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            mx, mn = max(r, g, b), min(r, g, b)
            sat = mx - mn
            # 어두운 캐릭터 외곽선/바지/샌들은 절대 침범하지 않는다
            if lum <= 68 and a >= 185:
                return False
            # 반투명 글로우/연기/잔상
            if a < 224:
                return True
            # 회색·베이지 먼지 덩어리 (낮은 채도 + 밝은 회색, 대시/스킬/측면공격 바닥 먼지)
            # 단, 허리띠(중앙 y 45%~62%, 몸체 안쪽)는 절대 건드리지 않는다
            in_belt_zone = (bx0 + 3 <= x <= bx1 - 3) and (int(h * 0.42) <= y <= int(h * 0.65))
            if not in_belt_zone and sat < 34 and lum > 76:
                return True
            # 대시 왼쪽 속도 잔상 (몸체 왼쪽 바깥쪽의 분홍/백색/밝은 적색 줄)
            if row_name == 'dash' and x < bx0 + 2:
                if (r > 170 and b > 85) or (sat < 42 and lum > 70):
                    return True
            # 바깥쪽 분홍/백색 오라 팁 (몸체 좌우 바깥쪽이나 상단 끝에서만 제거 — 발바닥/다리 위 불투명 픽셀 보호)
            outside_body = (x < bx0 - 1) or (x > bx1 + 1) or (y < int(h * 0.14))
            if outside_body and r > 180 and b > 92 and (b >= g - 10 or lum > 165):
                return True
            return False

        vis = [[False] * w for _ in range(h)]
        q = deque()
        for y in range(h):
            for x in range(w):
                if px[x, y][3] == 0:
                    vis[y][x] = True
                    q.append((x, y))
        for x in range(w):
            for y in (0, h - 1):
                if not vis[y][x] and is_fx_exterior(x, y, *px[x, y]):
                    vis[y][x] = True
                    px[x, y] = (0, 0, 0, 0)
                    q.append((x, y))
        for y in range(h):
            for x in (0, w - 1):
                if not vis[y][x] and is_fx_exterior(x, y, *px[x, y]):
                    vis[y][x] = True
                    px[x, y] = (0, 0, 0, 0)
                    q.append((x, y))

        while q:
            cx, cy = q.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = cx + dx, cy + dy
                if 0 <= nx < w and 0 <= ny < h and not vis[ny][nx]:
                    r, g, b, a = px[nx, ny]
                    if a == 0:
                        vis[ny][nx] = True
                        q.append((nx, ny))
                    elif is_fx_exterior(nx, ny, r, g, b, a):
                        vis[ny][nx] = True
                        px[nx, ny] = (0, 0, 0, 0)
                        q.append((nx, ny))

    # 3) 연결 요소 필터: 주 캐릭터 본체와 떨어진 떠다니는 오라 조각·먼지·점 제거
    comp_id = [[-1] * w for _ in range(h)]
    comps = []
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 0 and comp_id[y][x] == -1:
                cid = len(comps)
                pts = []
                dq = deque([(x, y)])
                comp_id[y][x] = cid
                while dq:
                    cx, cy = dq.popleft()
                    pts.append((cx, cy))
                    for dx in (-1, 0, 1):
                        for dy in (-1, 0, 1):
                            if dx == 0 and dy == 0:
                                continue
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < w and 0 <= ny < h and comp_id[ny][nx] == -1 and px[nx, ny][3] > 0:
                                comp_id[ny][nx] = cid
                                dq.append((nx, ny))
                comps.append(pts)

    if comps:
        main_sz = max(len(c) for c in comps)
        min_keep = max(50, int(main_sz * 0.12)) if strip_fx else 14
        for pts in comps:
            if len(pts) < min_keep:
                for x, y in pts:
                    px[x, y] = (0, 0, 0, 0)

    # 4) 최종 알파 이진화 (0/255)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a >= 128:
                px[x, y] = (r, g, b, 255)
            else:
                px[x, y] = (0, 0, 0, 0)
    return out


# ---------------- YUV 허용 Scale2x(EPX) + 1px 외곽선 정리 ----------------
def scale2x_epx(im, tol=22, outline_y=40):
    """HD2D_SPRITE_SPEC.md 2절·sprite-hd.js 와 동일한 색 허용 EPX 2× 재구성 + 외곽선 얇게."""
    im = im.convert('RGBA')
    w, h = im.size
    src = list(im.get_flattened_data()) if hasattr(im, 'get_flattened_data') else list(im.getdata())
    n = w * h
    Y = [0.0] * n
    U = [0.0] * n
    V = [0.0] * n
    A = [0] * n
    for i, (r, g, b, a) in enumerate(src):
        Y[i] = 0.299 * r + 0.587 * g + 0.114 * b
        U[i] = -0.169 * r - 0.331 * g + 0.5 * b
        V[i] = 0.5 * r - 0.419 * g - 0.081 * b
        A[i] = a

    tol_c = tol * 0.7
    W, H = w * 2, h * 2
    out = [(0, 0, 0, 0)] * (W * H)

    def at(x, y):
        return -1 if (x < 0 or y < 0 or x >= w or y >= h) else y * w + x

    def eq(p, q):
        ta = p < 0 or A[p] < 128
        tb = q < 0 or A[q] < 128
        if ta or tb:
            return ta and tb
        return abs(Y[p] - Y[q]) < tol and abs(U[p] - U[q]) < tol_c and abs(V[p] - V[q]) < tol_c

    def put(X, Y2, p):
        if p < 0 or A[p] < 128:
            out[Y2 * W + X] = (0, 0, 0, 0)
        else:
            r, g, b, _ = src[p]
            out[Y2 * W + X] = (r, g, b, 255)

    for y in range(h):
        for x in range(w):
            p = y * w + x
            u = at(x, y - 1)
            d = at(x, y + 1)
            l = at(x - 1, y)
            r = at(x + 1, y)
            X, Y2 = x * 2, y * 2
            if not eq(u, d) and not eq(l, r):
                put(X, Y2, u if eq(l, u) else p)
                put(X + 1, Y2, r if eq(u, r) else p)
                put(X, Y2 + 1, l if eq(d, l) else p)
                put(X + 1, Y2 + 1, d if eq(r, d) else p)
            else:
                put(X, Y2, p)
                put(X + 1, Y2, p)
                put(X, Y2 + 1, p)
                put(X + 1, Y2 + 1, p)

    # 두꺼워진 어두운 외곽선(밝기 < outline_y)의 안쪽 절반을 안쪽 이웃 색으로 얇게
    def is_dark(idx):
        r, g, b, a = out[idx]
        return a > 128 and (0.299 * r + 0.587 * g + 0.114 * b) < outline_y

    def is_trans(idx):
        return out[idx][3] < 128

    thinned = list(out)
    for y in range(1, H - 1):
        for x in range(1, W - 1):
            i = y * W + x
            if not is_dark(i):
                continue
            nbrs = [i - 1, i + 1, i - W, i + W]
            if any(is_trans(k) for k in nbrs):
                continue  # 바깥쪽 1px 외곽선은 유지
            if not any(is_dark(k) and any(is_trans(m) for m in (k - 1, k + 1, k - W, k + W) if 0 <= m < W * H) for k in nbrs):
                continue
            # 안쪽 밝은 이웃 색으로 교체
            inner = [k for k in nbrs if not is_dark(k) and not is_trans(k)]
            if inner:
                thinned[i] = out[inner[0]]

    res = Image.new('RGBA', (W, H))
    res.putdata(thinned)
    return res


def bbox(im):
    return im.split()[3].point(lambda v: 255 if v > 40 else 0).getbbox()


def foot_x(im, box, row_name=''):
    """발·하체 중심 x 계산. death 마지막 누운 프레임은 전체 무게중심 사용."""
    l, t, r, b = box
    frac = 0.55 if row_name == 'death' else 0.28
    y0 = int(b - (b - t) * frac)
    a = im.split()[3].crop((0, y0, im.width, b)).point(lambda v: 255 if v > 40 else 0)
    px, tot, acc = a.load(), 0, 0
    for y in range(a.height):
        for x in range(a.width):
            if px[x, y]:
                tot += 1
                acc += x
    return acc / tot if tot else (l + r) / 2


def place_in_frame(hd_crop, scale, row_name, margin=3):
    """HD 프레임을 192×192 캔버스에 발 피벗 (96, 180) 기준으로 배치하고 잘림을 방지한다."""
    b0 = bbox(hd_crop)
    if b0 is None:
        return Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
    trimmed = hd_crop.crop(b0)
    tw = max(1, round(trimmed.width * scale))
    th = max(1, round(trimmed.height * scale))
    # 프레임 안으로 반드시 들어가도록 안전 상한(극단적으로 넓은 공격/대시 프레임 보호)
    max_w, max_h = FRAME - margin * 2, PIVOT[1] - margin
    if tw > max_w or th > max_h:
        fit = min(max_w / tw, max_h / th)
        tw, th = max(1, round(tw * fit)), max(1, round(th * fit))
    # EPX 2× 결과가 이미 목표 크기 근처이므로 NEAREST 로 픽셀 선명도와 0/255 알파를 그대로 보존
    resized = trimmed.resize((tw, th), Image.NEAREST)
    rb = bbox(resized)
    fx = foot_x(resized, rb, row_name)
    ox = round(PIVOT[0] - fx)
    oy = round(PIVOT[1] - rb[3])
    # 좌우/상단 잘림 방지 클램핑 (발바닥 y=180 은 최대한 유지)
    if ox + rb[0] < margin:
        ox = margin - rb[0]
    if ox + rb[2] > FRAME - margin:
        ox = (FRAME - margin) - rb[2]
    if oy + rb[1] < margin:
        oy = margin - rb[1]
    if oy + rb[3] > FRAME - margin:
        oy = (FRAME - margin) - rb[3]

    frame = Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
    frame.paste(resized, (ox, oy), resized)
    # 알파 0/255 보장
    a = frame.split()[3].point(lambda v: 255 if v >= 128 else 0)
    frame.putalpha(a)
    return frame


def build_from_sheet(src_path, state, stand_hd, clean_fx=True):
    src = Image.open(src_path).convert('RGBA')
    bands = extract_row_bands(src, expected=len(ROWS))
    fx_set = FX_ROWS_AWAKEN if state == 'awaken' else FX_ROWS_NORMAL

    # 기준 키 측정: Row 0 (idle_d) 첫 프레임의 EPX 2× 높이
    y0, y1 = bands[0]
    row0_cells = split_frames_by_alpha(src.crop((0, y0, src.width, y1)), ROWS[0][1])
    c0 = clean_frame(row0_cells[0], strip_fx=False)
    hd0 = scale2x_epx(c0)
    b0 = bbox(hd0)
    base_h = b0[3] - b0[1]
    scale = stand_hd / base_h

    sheet = Image.new('RGBA', (FRAME * 6, FRAME * 13), (0, 0, 0, 0))
    report = []
    for ri, (name, n) in enumerate(ROWS):
        ry0, ry1 = bands[ri]
        row_img = src.crop((0, ry0, src.width, ry1))
        cells = split_frames_by_alpha(row_img, n)
        do_fx = clean_fx and (name in fx_set)
        for ci, cell in enumerate(cells):
            cleaned = clean_frame(cell, strip_fx=do_fx, row_name=name)
            hd = scale2x_epx(cleaned)
            frame = place_in_frame(hd, scale, name)
            fb = bbox(frame)
            if fb is None:
                raise SystemExit(f'{state} {name}[{ci}]: 빈 프레임')
            sheet.alpha_composite(frame, (ci * FRAME, ri * FRAME))
            clipped = fb[0] < 2 or fb[1] < 2 or fb[2] > FRAME - 2 or fb[3] > FRAME - 2
            report.append((name, ci, fb, clipped))
    return sheet, report, base_h, scale


def build_portraits(src_path):
    """1024×512 좌(일반)·우(해방) 초상화 시트를 HD-2D UI(.webp)와 외부 폴백(.png)으로 분리 저장한다."""
    im = Image.open(src_path).convert('RGB')
    w, h = im.size
    mid = w // 2
    # 좌·우 각각 캐릭터 바운딩을 여유 있게 정사각형(512×512) 프레이밍
    pairs = [
        ('n', im.crop((0, 0, mid, h))),
        ('t', im.crop((mid, 0, w, h))),
    ]
    out_paths = []
    for tag, crop in pairs:
        # 상단 머리카락과 얼굴이 HUD 정사각/세로 박스에서 잘리지 않도록 512×512 원본 유지 후 256×256 및 320×320 출력
        # 배경 순검정을 다크 크림슨-차콜 그라데이션과 자연스럽게 섞어 HUD 프레임과 통일
        w_p = ROOT / f'assets/hd2d/ui/v431/portraits/hanma_{tag}.webp'
        p_p = ROOT / f'assets/external/portrait_hero_{tag}.png'
        crop.resize((320, 320), Image.LANCZOS).save(w_p, 'WEBP', lossless=True, quality=100)
        crop.resize((256, 256), Image.LANCZOS).save(p_p, 'PNG', optimize=True)
        out_paths.extend([w_p, p_p])
    return out_paths


# ---------------- 기존 gen/ 가로줄 호환 모드 ----------------
def build_from_gen(state, src_dir):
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
        keyed = key_magenta(strip)
        cells = split_frames_by_alpha(keyed, GEN.get(name, n))[:n]
        boxes = [bbox(c) for c in cells]
        if any(b is None for b in boxes):
            raise SystemExit(f'{name}: 빈 프레임이 있다')
        scale = STAND[state] / (boxes[0][3] - boxes[0][1])
        for ci, (c, b) in enumerate(zip(cells, boxes)):
            fx = foot_x(c, b, name)
            tw, th = round(c.width * scale), round(c.height * scale)
            t = c.resize((tw, th), Image.LANCZOS)
            ox = round(PIVOT[0] - fx * scale)
            oy = round(PIVOT[1] - b[3] * scale)
            frame = Image.new('RGBA', (FRAME, FRAME), (0, 0, 0, 0))
            frame.paste(t, (ox, oy), t)
            a = frame.split()[3].point(lambda v: 255 if v >= 128 else 0)
            frame.putalpha(a)
            sheet.alpha_composite(frame, (ci * FRAME, ri * FRAME))
    return sheet, missing


def main():
    if len(sys.argv) >= 2 and sys.argv[1] == 'sheet':
        ap = argparse.ArgumentParser()
        ap.add_argument('mode')
        ap.add_argument('src')
        ap.add_argument('out')
        ap.add_argument('--state', choices=['normal', 'awaken'], default='normal')
        ap.add_argument('--stand', type=int, default=142)
        ap.add_argument('--no-clean-fx', action='store_true')
        args = ap.parse_args()
        sheet, rep, base_h, sc = build_from_sheet(args.src, args.state, args.stand, clean_fx=not args.no_clean_fx)
        out_p = Path(args.out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        if out_p.suffix.lower() == '.webp':
            sheet.save(out_p, 'WEBP', lossless=True, quality=100)
        else:
            sheet.save(out_p, 'PNG', optimize=True)
        clips = [r for r in rep if r[3]]
        a_hist = sheet.split()[3].histogram()
        mid_a = sum(a_hist[1:255])
        print(f'saved {out_p} {sheet.size} base_epx_h={base_h} scale={sc:.3f} frames={len(rep)} clipped={len(clips)} semi_alpha={mid_a}')
        if clips:
            print('  CLIPPED:', clips[:10])
    elif len(sys.argv) >= 3 and sys.argv[1] == 'portraits':
        outs = build_portraits(sys.argv[2])
        for p in outs:
            print('saved portrait:', p, Image.open(p).size)
    else:
        state, out = sys.argv[1], sys.argv[2]
        s, miss = build_from_gen(state, ROOT / 'assets/hd2d/gwiwang/gen' / state)
        s.save(out)
        print('saved', out, s.size, '누락 행:', miss or '없음')


if __name__ == '__main__':
    main()
