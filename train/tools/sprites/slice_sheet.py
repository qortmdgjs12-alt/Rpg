#!/usr/bin/env python3
"""마젠타 배경 스프라이트 시트 → 알파 아틀라스 + 프레임 메타데이터.

사용:
  python3 train/tools/sprites/slice_sheet.py --config train/tools/sprites/ironhorse_king.sheets.json

하는 일 (프레임 단위, 모든 프레임에 같은 배율):
  1. 마젠타(#FF00FF) 크로마키 → 알파 (가장자리는 마젠타 성분을 역산해 분홍 테두리 제거)
  2. 셀 안에서 몸과 이어진(근처의) 덩어리만 남김 → 생성기 워터마크(반짝이 아이콘) 같은 떨어진 잡티 제거
  3. 발 기준선(feet y)과 발 중심(feet x)을 측정해 모든 프레임의 피벗을 같은 자리에 정렬
  4. 균일 셀 아틀라스 PNG와 JSON(프레임 사각형, 피벗, 측정값) 출력

배율은 바꾸지 않는다. 보스 키를 맞추는 것은 엔진의 spriteHeightM 설정 몫이다.
의존성: Pillow, numpy (scipy/cv2 불필요).
"""
import argparse
import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image


def key_magenta(rgb):
    """RGB(H,W,3 float) → (rgb 복원, alpha 0..1)."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    m = np.clip(np.minimum(r, b) - g, 0, 255)
    alpha = 1.0 - m / 255.0
    # 배경 노이즈(압축 잡음) 제거, 거의 불투명한 픽셀은 완전 불투명으로
    alpha = np.where(alpha < 0.06, 0.0, alpha)
    alpha = np.where(alpha > 0.94, 1.0, alpha)
    a = np.maximum(alpha, 1e-3)[..., None]
    mag = np.array([255.0, 0.0, 255.0])
    out = (rgb - (1.0 - a) * mag) / a
    out = np.clip(out, 0, 255)
    # 배경보다 살짝 밝은 분홍(생성기 반짝이 워터마크 등): 역산 후에도 분홍이 강한 반투명 픽셀은 배경으로 본다
    resid = np.clip(np.minimum(out[..., 0], out[..., 2]) - out[..., 1], 0, 255)
    alpha = np.where((alpha < 1.0) & (resid > 70), 0.0, alpha)
    # 남은 분홍기 억제: 반투명 가장자리에서 R,B가 G보다 과하면 낮춤
    edge = (alpha > 0) & (alpha < 1)
    spill = np.clip(np.minimum(out[..., 0], out[..., 2]) - out[..., 1], 0, 255)
    for ch in (0, 2):
        out[..., ch] = np.where(edge, out[..., ch] - spill * 0.5, out[..., ch])
    return np.clip(out, 0, 255), alpha


def keep_main_blob(alpha, grow=14, step=4):
    """가장 큰 덩어리 + 그 주변(grow px) 덩어리만 남기는 마스크."""
    h, w = alpha.shape
    small = (alpha[::step, ::step] > 0.5)
    sh, sw = small.shape
    lab = np.zeros((sh, sw), np.int32)
    areas = [0]
    n = 0
    for y in range(sh):
        for x in range(sw):
            if small[y, x] and lab[y, x] == 0:
                n += 1
                q = deque([(y, x)])
                lab[y, x] = n
                cnt = 0
                while q:
                    cy, cx = q.popleft()
                    cnt += 1
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < sh and 0 <= nx < sw and small[ny, nx] and lab[ny, nx] == 0:
                                lab[ny, nx] = n
                                q.append((ny, nx))
                areas.append(cnt)
    if n == 0:
        return np.zeros((h, w), bool), 0
    main = int(np.argmax(areas[1:]) + 1)
    keep = {main}
    ys, xs = np.nonzero(lab == main)
    pad = max(1, grow // step) * 2
    y0, y1, x0, x1 = ys.min() - pad, ys.max() + pad, xs.min() - pad, xs.max() + pad
    removed = 0
    for k in range(1, n + 1):
        if k == main:
            continue
        kys, kxs = np.nonzero(lab == k)
        # 작은 조각(증기·파편)은 몸 상자 근처면 유지, 멀리 떨어진 것은 잡티로 판단
        if areas[k] <= 4 and not (kxs.min() >= x0 and kxs.max() <= x1 and kys.min() >= y0 and kys.max() <= y1):
            removed += 1
            continue
        near = kxs.max() >= x0 and kxs.min() <= x1 and kys.max() >= y0 and kys.min() <= y1
        if near:
            keep.add(k)
        else:
            removed += 1
    mask_small = np.isin(lab, list(keep))
    mask = np.kron(mask_small, np.ones((step, step), bool))[:h, :w]
    # 다시 확장(가장자리 반투명 픽셀 보존)
    k = grow
    pad_m = np.pad(mask, k)
    grown = np.zeros_like(mask)
    for dy in range(0, 2 * k + 1, 2):
        for dx in range(0, 2 * k + 1, 2):
            grown |= pad_m[dy:dy + h, dx:dx + w]
    return grown, removed


def measure_feet(alpha, min_run=24):
    """발 기준선: 불투명 픽셀이 min_run개 이상인 가장 아래 행. 발 중심 x: 그 위 8% 높이 구간의 무게중심."""
    solid = alpha > 0.5
    rows = solid.sum(axis=1)
    ys = np.nonzero(rows >= min_run)[0]
    if len(ys) == 0:
        return None
    feet_y = int(ys.max())
    top = int(np.nonzero(rows > 0)[0].min())
    band = max(8, int((feet_y - top) * 0.08))
    sub = solid[max(0, feet_y - band):feet_y + 1]
    xs = np.nonzero(sub.any(axis=0))[0]
    cols = np.nonzero(sub)[1]
    feet_x = float(cols.mean()) if len(cols) else float(xs.mean())
    return feet_y, feet_x, top


def process_sheet(spec, root, out_dir, cell_w, cell_h, pivot):
    src = Image.open(root / spec['src']).convert('RGB')
    arr = np.asarray(src, dtype=np.float32)
    H, W = arr.shape[:2]
    cols, rows = spec['grid']
    names = spec['frames']
    assert len(names) == cols * rows, 'frame name count != grid'
    ys = [round(i * H / rows) for i in range(rows + 1)]
    xs = [round(i * W / cols) for i in range(cols + 1)]
    atlas = Image.new('RGBA', (cols * cell_w, rows * cell_h), (0, 0, 0, 0))
    frames = []
    for idx, name in enumerate(names):
        r, c = divmod(idx, cols)
        cell = arr[ys[r]:ys[r + 1], xs[c]:xs[c + 1]]
        rgb, alpha = key_magenta(cell)
        for rect in spec.get('mask_rects', {}).get(name, []):
            x0, y0, x1, y1 = rect
            alpha[y0:y1, x0:x1] = 0
        for rect in spec.get('soft_rects', {}).get(name, []):
            # 반투명(알파<0.6) 픽셀만 지움: 불투명 몸체와 겹친 워터마크 잔상 제거용
            x0, y0, x1, y1 = rect
            sub = alpha[y0:y1, x0:x1]
            sub[sub < 0.6] = 0.0
        mask, removed = keep_main_blob(alpha)
        alpha = np.where(mask, alpha, 0.0)
        feet = measure_feet(alpha)
        if feet is None:
            frames.append({'name': name, 'empty': True})
            continue
        feet_y, feet_x, top = feet
        ch, cw = alpha.shape
        # 피벗 정렬: feet(x,y) → (pivot.x, pivot.y) in 셀
        dx = int(round(pivot[0] - feet_x))
        dy = int(round(pivot[1] - feet_y))
        rgba = np.dstack([rgb, alpha * 255.0]).astype(np.uint8)
        tile = Image.new('RGBA', (cell_w, cell_h), (0, 0, 0, 0))
        tile.paste(Image.fromarray(rgba, 'RGBA'), (dx, dy))
        ta = np.asarray(tile)[..., 3]
        clipped = bool(ta[0].any() or ta[-1].any() or ta[:, 0].any() or ta[:, -1].any())
        atlas.paste(tile, (c * cell_w, r * cell_h))
        nz = np.nonzero(ta > 8)
        frames.append({
            'name': name,
            'rect': [c * cell_w, r * cell_h, cell_w, cell_h],
            'pivot': list(pivot),
            'bodyTopPx': int(pivot[1] - (feet_y - top)),
            'bodyHeightPx': int(feet_y - top),
            'bbox': [int(nz[1].min()), int(nz[0].min()), int(nz[1].max()) + 1, int(nz[0].max()) + 1],
            'srcFeet': [round(feet_x, 1), feet_y],
            'droppedSpecks': removed,
            'touchesEdge': clipped,
        })
    out_name = spec['out']
    atlas.save(out_dir / out_name, optimize=True)
    return {'image': out_name, 'size': list(atlas.size), 'cell': [cell_w, cell_h], 'frames': frames}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--config', required=True)
    args = ap.parse_args()
    cfg_path = Path(args.config)
    cfg = json.loads(cfg_path.read_text(encoding='utf-8'))
    root = Path(cfg.get('root', '.'))
    out_dir = Path(cfg['outDir'])
    out_dir.mkdir(parents=True, exist_ok=True)
    result = {
        'id': cfg['id'],
        'note': cfg.get('note', ''),
        'cell': cfg['cell'],
        'pivot': cfg['pivot'],
        'sheets': {},
    }
    for key, spec in cfg['sheets'].items():
        result['sheets'][key] = process_sheet(spec, root, out_dir, cfg['cell'][0], cfg['cell'][1], cfg['pivot'])
    (out_dir / cfg['metaOut']).write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    bad = [f['name'] for s in result['sheets'].values() for f in s['frames'] if f.get('touchesEdge') or f.get('empty')]
    print('ok', cfg['id'], 'frames=%d' % sum(len(s['frames']) for s in result['sheets'].values()))
    if bad:
        print('WARN 셀 가장자리에 닿거나 비어 있음:', ', '.join(bad))
        return 0
    return 0


if __name__ == '__main__':
    sys.exit(main())
