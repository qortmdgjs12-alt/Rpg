#!/usr/bin/env python3
"""GLB 경량화 변형 생성기 — 예산 시나리오를 '실제 파일'로 만들어 측정·렌더 비교하기 위한 도구 (Claude Code 소유).

입력 GLB를 읽기 전용으로 열고, 텍스처 축소·재질 확장 제거·슬롯 삭제를 적용한 새 GLB를 쓴다.
원본은 수정하지 않는다. 지오메트리(BIN의 정점·인덱스)는 바이트 그대로 보존한다.

  python3 -I train/tools/review/glb-variant.py in.glb out.glb \
      --resize sofa_velvet_basecolor=512x512 --resize sofa_velvet_normal=512x512 \
      --strip-ext KHR_materials_sheen,KHR_materials_specular \
      --drop-slot mat_velvet.metallicRoughnessTexture --set mat_velvet.roughnessFactor=0.9

옵션
  --resize <이미지이름>=<W>x<H>   LANCZOS 축소. 이름에 'normal'이 들어 있으면 축소 후 벡터를 재정규화한다.
  --strip-ext a,b                 재질 확장과 extensionsUsed에서 제거 (예: sheen → Physical 대신 Standard)
  --drop-slot <재질>.<슬롯>       baseColorTexture|metallicRoughnessTexture|normalTexture|occlusionTexture|emissiveTexture
                                  (<재질>에 '*' 허용). 더 이상 쓰이지 않는 텍스처·이미지는 파일에서 제거된다.
  --set <재질>.<키>=<수>          roughnessFactor|metallicFactor 설정 (ORM 슬롯을 지울 때 상수로 대체)
  --report                        변경 요약과 ORM 통계(G/B 평균·표준편차)를 출력

의존성: Pillow, numpy. 이 도구는 측정용이며 최종 게임 에셋 파이프라인이 아니다(KTX2/Meshopt 미적용).
"""
import argparse
import fnmatch
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

SLOTS = ('baseColorTexture', 'metallicRoughnessTexture', 'normalTexture', 'occlusionTexture', 'emissiveTexture')


def read_glb(path):
    data = open(path, 'rb').read()
    magic, _ver, _length = struct.unpack_from('<4sII', data, 0)
    if magic != b'glTF':
        raise SystemExit('GLB가 아님: ' + path)
    off, doc, binchunk = 12, None, b''
    while off < len(data):
        ln, ty = struct.unpack_from('<II', data, off)
        chunk = data[off + 8:off + 8 + ln]
        if ty == 0x4E4F534A:
            doc = json.loads(chunk.decode('utf8'))
        elif ty == 0x004E4942:
            binchunk = chunk
        off += 8 + ln
    return doc, binchunk


def write_glb(path, doc, binchunk):
    js = json.dumps(doc, separators=(',', ':')).encode('utf8')
    js += b' ' * (-len(js) % 4)
    binchunk += b'\0' * (-len(binchunk) % 4)
    total = 12 + 8 + len(js) + 8 + len(binchunk)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(binchunk), 0x004E4942) + binchunk)


def resize_image(img, size, is_normal):
    if img.size == size:
        return img
    if is_normal:
        a = np.asarray(img.convert('RGB'), dtype=np.float32) / 127.5 - 1.0
        chans = [Image.fromarray(a[..., c], mode='F').resize(size, Image.LANCZOS) for c in range(3)]
        v = np.stack([np.asarray(c) for c in chans], axis=-1)
        v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
        return Image.fromarray(np.clip((v + 1.0) * 127.5 + 0.5, 0, 255).astype(np.uint8), 'RGB')
    return img.resize(size, Image.LANCZOS)


def encode_png(img):
    buf = io.BytesIO()
    img.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--resize', action='append', default=[])
    ap.add_argument('--strip-ext', default='')
    ap.add_argument('--drop-slot', action='append', default=[])
    ap.add_argument('--set', action='append', default=[], dest='sets')
    ap.add_argument('--report', action='store_true')
    a = ap.parse_args()

    doc, binchunk = read_glb(a.src)
    images = doc.get('images', [])
    names = [im.get('name', f'image_{i}') for i, im in enumerate(images)]
    log = []

    def view_bytes(vi):
        v = doc['bufferViews'][vi]
        o = v.get('byteOffset', 0)
        return binchunk[o:o + v['byteLength']]

    # ORM 통계(상수 대체 판단용)
    if a.report:
        for mi, m in enumerate(doc.get('materials', [])):
            t = (m.get('pbrMetallicRoughness') or {}).get('metallicRoughnessTexture')
            if t is None:
                continue
            src = doc['textures'][t['index']]['source']
            arr = np.asarray(Image.open(io.BytesIO(view_bytes(images[src]['bufferView']))).convert('RGB'), dtype=np.float32) / 255.0
            log.append(f"ORM {m.get('name')}: 거칠기(G) 평균 {arr[..., 1].mean():.3f} σ {arr[..., 1].std():.3f} / 금속(B) 평균 {arr[..., 2].mean():.3f} σ {arr[..., 2].std():.3f}")

    # 1) 확장 제거
    strip = {e for e in a.strip_ext.split(',') if e}
    for m in doc.get('materials', []):
        for e in list(m.get('extensions', {})):
            if e in strip:
                del m['extensions'][e]
                log.append(f"{m.get('name')}: {e} 제거")
        if not m.get('extensions'):
            m.pop('extensions', None)
    if strip and 'extensionsUsed' in doc:
        doc['extensionsUsed'] = [e for e in doc['extensionsUsed'] if e not in strip]
        if not doc['extensionsUsed']:
            del doc['extensionsUsed']

    # 2) 슬롯 삭제·상수 설정
    for spec in a.drop_slot:
        mpat, slot = spec.rsplit('.', 1)
        if slot not in SLOTS:
            raise SystemExit('알 수 없는 슬롯 ' + slot)
        for m in doc.get('materials', []):
            if not fnmatch.fnmatch(m.get('name', ''), mpat):
                continue
            holder = m.get('pbrMetallicRoughness', {}) if slot in ('baseColorTexture', 'metallicRoughnessTexture') else m
            if holder.pop(slot, None) is not None:
                log.append(f"{m.get('name')}.{slot} 삭제")
    for spec in a.sets:
        key, val = spec.split('=')
        mpat, k = key.rsplit('.', 1)
        for m in doc.get('materials', []):
            if fnmatch.fnmatch(m.get('name', ''), mpat):
                m.setdefault('pbrMetallicRoughness', {})[k] = float(val)
                log.append(f"{m.get('name')}.{k} = {val}")

    # 3) 사용 중인 텍스처·이미지만 남기고 재색인
    used_tex = set()
    for m in doc.get('materials', []):
        for slot in SLOTS:
            ref = (m.get('pbrMetallicRoughness', {}) if slot in ('baseColorTexture', 'metallicRoughnessTexture') else m).get(slot)
            if ref is not None:
                used_tex.add(ref['index'])
    tex_map = {old: new for new, old in enumerate(sorted(used_tex))}
    old_textures = doc.get('textures', [])
    used_img = sorted({old_textures[t]['source'] for t in used_tex})
    img_map = {old: new for new, old in enumerate(used_img)}
    for m in doc.get('materials', []):
        for slot in SLOTS:
            ref = (m.get('pbrMetallicRoughness', {}) if slot in ('baseColorTexture', 'metallicRoughnessTexture') else m).get(slot)
            if ref is not None:
                ref['index'] = tex_map[ref['index']]
    new_textures = []
    for t in sorted(used_tex):
        nt = dict(old_textures[t])
        nt['source'] = img_map[nt['source']]
        new_textures.append(nt)
    if new_textures:
        doc['textures'] = new_textures
    else:
        doc.pop('textures', None)
        doc.pop('samplers', None)

    # 4) 이미지 재인코딩 + BIN 재구성 (지오메트리 bufferView는 바이트 그대로)
    resize = {}
    for r in a.resize:
        n, s = r.split('=')
        w, h = s.lower().split('x')
        resize[n] = (int(w), int(h))
    for n in resize:
        if n not in names:
            raise SystemExit('이미지 이름 없음: ' + n)
    image_view_ids = {im['bufferView'] for im in images if 'bufferView' in im}
    keep_views = [i for i in range(len(doc['bufferViews'])) if i not in image_view_ids]
    new_bin = bytearray()
    new_views, view_map = [], {}
    for i in keep_views:
        v = dict(doc['bufferViews'][i])
        raw = view_bytes(i)
        new_bin += b'\0' * (-len(new_bin) % 4)
        v['byteOffset'] = len(new_bin)
        v['byteLength'] = len(raw)
        new_bin += raw
        view_map[i] = len(new_views)
        new_views.append(v)
    for acc in doc.get('accessors', []):
        if 'bufferView' in acc:
            acc['bufferView'] = view_map[acc['bufferView']]
    new_images = []
    for old in used_img:
        im = dict(images[old])
        raw = view_bytes(im['bufferView'])
        pil = Image.open(io.BytesIO(raw))
        pil.load()
        size = resize.get(names[old], pil.size)
        if size != pil.size:
            pil = resize_image(pil, size, 'normal' in names[old].lower())
            log.append(f"{names[old]}: {Image.open(io.BytesIO(raw)).size[0]}×{Image.open(io.BytesIO(raw)).size[1]} → {size[0]}×{size[1]}")
        png = encode_png(pil)
        new_bin += b'\0' * (-len(new_bin) % 4)
        new_views.append({'buffer': 0, 'byteOffset': len(new_bin), 'byteLength': len(png)})
        new_bin += png
        im['bufferView'] = len(new_views) - 1
        im['mimeType'] = 'image/png'
        new_images.append(im)
    if new_images:
        doc['images'] = new_images
    else:
        doc.pop('images', None)
    doc['bufferViews'] = new_views
    doc['buffers'] = [{'byteLength': len(new_bin)}]
    write_glb(a.dst, doc, bytes(new_bin))
    if a.report or log:
        print('\n'.join(log))
    print(f'wrote {a.dst}')


if __name__ == '__main__':
    sys.exit(main())
