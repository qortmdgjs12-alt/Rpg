#!/usr/bin/env python3
"""capture.cjs 결과 비교 — 기준 GLB 대비 변형의 소파 영역 픽셀 차이와 비교 보드(PNG)를 만든다 (Claude Code 소유).

  python3 -I train/tools/review/prop-compare/image-diff.py <renders_dir> <기준태그> <태그2> [<태그3> ...] \
      [--shots game_1080_pitch43,closeup_arm] [--board out.png] [--json out.json] [--crop-scale 2]

지표(소파 바운딩 박스 + 패딩 안, 같은 프레임 같은 조명):
  MAE      채널 평균 절대차(0~255)      PSNR  dB (높을수록 같음, 소프트웨어 렌더 결정적이므로 동일 입력이면 ∞)
  >16 %    |Δ|가 16 초과인 픽셀 비율      ΔL    평균 밝기 차(+ = 변형이 더 밝음)   ΔRGB 평균 색 차
이 수치는 '기준 대비 변화량'이지 미적 품질 점수가 아니다. 보드를 사람이(ChatGPT·사용자) 눈으로 본다.
"""
import argparse
import json
import os

import numpy as np
from PIL import Image, ImageDraw


def box_of(stat, pad, W, H):
    b = stat['sofaBox']
    x0, y0 = max(0, int(b['x'] - pad)), max(0, int(b['y'] - pad))
    x1, y1 = min(W, int(b['x'] + b['w'] + pad)), min(H, int(b['y'] + b['h'] + pad))
    return x0, y0, x1, y1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir')
    ap.add_argument('tags', nargs='+')
    ap.add_argument('--shots', default='game_1080_pitch43,game_1080_pitch22,game_768_pitch43,orbit_threequarter,closeup_arm')
    ap.add_argument('--board')
    ap.add_argument('--json')
    ap.add_argument('--crop-scale', type=float, default=2.0)
    a = ap.parse_args()
    stats = json.load(open(os.path.join(a.dir, 'stats.json')))
    base = a.tags[0]
    shots = a.shots.split(',')
    result = {}
    for shot in shots:
        st = stats[base][shot]
        W, H = st['W'], st['H']
        # 근접 샷은 박스가 화면을 넘으므로 전체 프레임을 쓴다.
        full = shot.startswith('closeup') or shot.startswith('orbit')
        x0, y0, x1, y1 = (0, 0, W, H) if full else box_of(st, 24, W, H)
        ref = np.asarray(Image.open(os.path.join(a.dir, f'{base}__{shot}.png')).convert('RGB'), dtype=np.float32)[y0:y1, x0:x1]
        for tag in a.tags[1:]:
            img = np.asarray(Image.open(os.path.join(a.dir, f'{tag}__{shot}.png')).convert('RGB'), dtype=np.float32)[y0:y1, x0:x1]
            d = img - ref
            mse = float((d ** 2).mean())
            lum = lambda x: (0.2126 * x[..., 0] + 0.7152 * x[..., 1] + 0.0722 * x[..., 2])
            result.setdefault(tag, {})[shot] = {
                'mae': round(float(np.abs(d).mean()), 3),
                'psnr_db': None if mse == 0 else round(10 * np.log10(255 ** 2 / mse), 2),
                'pct_gt16': round(float((np.abs(d).max(axis=-1) > 16).mean() * 100), 2),
                'dL': round(float((lum(img) - lum(ref)).mean()), 3),
                'dRGB': [round(float(v), 3) for v in d.reshape(-1, 3).mean(axis=0)],
                'region': [x0, y0, x1, y1],
            }
    print('shot'.ljust(22), 'tag'.ljust(18), 'MAE   PSNR   >16%   ΔL')
    for tag, per in result.items():
        for shot, r in per.items():
            print(shot.ljust(22), tag.ljust(18), f"{r['mae']:5.2f} {str(r['psnr_db']).rjust(6)} {r['pct_gt16']:6.2f} {r['dL']:+6.2f}")
    if a.json:
        json.dump(result, open(a.json, 'w'), indent=1)
    if a.board:
        s = a.crop_scale
        rows = []
        for shot in shots[:2] + shots[-1:]:
            st = stats[base][shot]
            W, H = st['W'], st['H']
            full = shot.startswith('closeup') or shot.startswith('orbit')
            x0, y0, x1, y1 = (int(W * .2), int(H * .15), int(W * .85), int(H * .85)) if full else box_of(st, 24, W, H)
            tiles = []
            for tag in a.tags:
                im = Image.open(os.path.join(a.dir, f'{tag}__{shot}.png')).convert('RGB').crop((x0, y0, x1, y1))
                im = im.resize((int(im.width * s), int(im.height * s)), Image.NEAREST if not full else Image.LANCZOS)
                tile = Image.new('RGB', (im.width, im.height + 22), (12, 20, 26))
                tile.paste(im, (0, 22))
                ImageDraw.Draw(tile).text((6, 5), f'{tag} · {shot}', fill=(230, 210, 170))
                tiles.append(tile)
            row = Image.new('RGB', (sum(t.width for t in tiles) + 4 * (len(tiles) - 1), max(t.height for t in tiles)), (0, 0, 0))
            x = 0
            for t in tiles:
                row.paste(t, (x, 0)); x += t.width + 4
            rows.append(row)
        board = Image.new('RGB', (max(r.width for r in rows), sum(r.height for r in rows) + 4 * (len(rows) - 1)), (0, 0, 0))
        y = 0
        for r in rows:
            board.paste(r, (0, y)); y += r.height + 4
        board.save(a.board, optimize=True)
        print('board', a.board, board.size)


if __name__ == '__main__':
    main()
