#!/usr/bin/env python3
"""고해상도 아틀라스 → 도트풍 아틀라스 (옵션 C).

  python3 -I train/tools/sprites/pixelize.py --in A.png B.png --scale 0.6 --colors 32 --out-dir DIR

- 배율(--scale)로 줄인 뒤 알파를 이진화(반투명 없음)하고, 시트 전체가 공유하는 팔레트(--colors)로 양자화한다.
- 알파 이진화 전에 가장자리 색을 안쪽으로 번지게(premultiplied 평균) 해서 테두리 색 오염을 막는다.
- --contrast/--saturation: 양자화 전 색 보정(어두운 갑옷이 뭉개지는 것 방지). --meta: 원본 아틀라스 JSON을 배율만큼 줄인 메타도 출력.
- 결과 셀 크기는 원본 셀 × scale. 게임에서는 최근접 필터로 확대해 쓴다.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


def shrink(img, scale):
    w, h = img.size
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    a = np.asarray(img, dtype=np.float32)
    alpha = a[..., 3:4] / 255.0
    pm = np.concatenate([a[..., :3] * alpha, a[..., 3:4]], axis=-1)  # premultiplied
    im = Image.fromarray(pm.astype(np.uint8), 'RGBA').resize((nw, nh), Image.BOX)
    p = np.asarray(im, dtype=np.float32)
    al = p[..., 3:4] / 255.0
    rgb = np.where(al > 0.01, p[..., :3] / np.maximum(al, 1e-3), 0)
    return np.clip(rgb, 0, 255), (al[..., 0] >= 0.5)


def grade(rgb, contrast, saturation):
    if contrast == 1.0 and saturation == 1.0:
        return rgb
    lum = (rgb @ np.array([0.299, 0.587, 0.114]))[..., None]
    rgb = lum + (rgb - lum) * saturation
    rgb = (rgb - 110.0) * contrast + 110.0
    return np.clip(rgb, 0, 255)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='inputs', nargs='+', required=True)
    ap.add_argument('--scale', type=float, default=0.6)
    ap.add_argument('--colors', type=int, default=32)
    ap.add_argument('--contrast', type=float, default=1.0, help='양자화 전 대비(1.0=그대로)')
    ap.add_argument('--saturation', type=float, default=1.0, help='양자화 전 채도(1.0=그대로)')
    ap.add_argument('--meta', help='원본 아틀라스 JSON(배율을 곱한 메타를 같이 출력)')
    ap.add_argument('--out-dir', required=True)
    args = ap.parse_args()
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    shrunk = []
    for path in args.inputs:
        rgb, mask = shrink(Image.open(path).convert('RGBA'), args.scale)
        rgb = grade(rgb, args.contrast, args.saturation)
        shrunk.append((path, rgb, mask))
    # 공유 팔레트: 모든 시트의 불투명 픽셀로 학습
    samples = np.concatenate([rgb[mask] for _, rgb, mask in shrunk]).astype(np.uint8)
    side = int(np.ceil(np.sqrt(len(samples))))
    pad = np.zeros((side * side, 3), np.uint8)
    pad[:len(samples)] = samples
    pal_img = Image.fromarray(pad.reshape(side, side, 3), 'RGB').quantize(colors=args.colors, method=Image.MEDIANCUT, dither=Image.NONE)
    for path, rgb, mask in shrunk:
        q = Image.fromarray(rgb.astype(np.uint8), 'RGB').quantize(palette=pal_img, dither=Image.NONE).convert('RGB')
        arr = np.dstack([np.asarray(q), (mask * 255).astype(np.uint8)])
        Image.fromarray(arr, 'RGBA').save(out / (Path(path).stem + '_px.png'), optimize=True)
        print('ok', Path(path).name, '->', arr.shape[1], 'x', arr.shape[0])

    if args.meta:
        write_meta(Path(args.meta), out, args.scale)


def write_meta(meta_path, out, k):
    import json
    m = json.loads(meta_path.read_text(encoding='utf-8'))
    m['pixelized'] = {'scale': k, 'note': '도트 축소판. 최근접 필터로 확대해 사용'}
    m['cell'] = [round(m['cell'][0] * k), round(m['cell'][1] * k)]
    m['pivot'] = [round(m['pivot'][0] * k), round(m['pivot'][1] * k)]
    for sheet in m['sheets'].values():
        sheet['image'] = Path(sheet['image']).stem + '_px.png'
        sheet['size'] = [round(sheet['size'][0] * k), round(sheet['size'][1] * k)]
        sheet['cell'] = m['cell']
        for f in sheet['frames']:
            if f.get('empty'):
                continue
            f['rect'] = [round(v * k) for v in f['rect']]
            f['pivot'] = list(m['pivot'])
            f['bbox'] = [round(v * k) for v in f['bbox']]
            f['bodyHeightPx'] = round(f['bodyHeightPx'] * k)
            f['bodyTopPx'] = round(f['bodyTopPx'] * k)
            for key in ('srcFeet', 'droppedSpecks', 'touchesEdge'):
                f.pop(key, None)
    (out / (meta_path.stem.replace('.atlas', '') + '_px.atlas.json')).write_text(json.dumps(m, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
