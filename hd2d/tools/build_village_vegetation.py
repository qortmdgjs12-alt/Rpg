#!/usr/bin/env python3
"""달빛 마을 식생 GLB (alder_tree.glb, hedgerow.glb) 알파 카드 클러스터 빌더.

ASSET_CONTRACT_village-slice.md §4 (바운딩 박스 ±5%, 원점·바닥 Y=0 유지, 재질 이름·수 유지) 및
ART_DIRECTION.md §3.3 (alphaTest: 0.5 알파 카드 클러스터, 명도<=40%, 채도<=35%)을 준수한다.
기존 alder_tree.glb의 줄기(alder_tree__oak)와 hedgerow.glb의 꽃(hedgerow__primrose)은
원본 지오메트리·재질을 그대로 보존하고, 둥근 덩어리 수관·덤불 메시만 알파 카드로 교체한다.

사용:
  python3 hd2d/tools/make_village_textures.py
  python3 hd2d/tools/build_village_vegetation.py
  python3 hd2d/tools/glb_audit.py assets/hd2d/moonlit-village/models assets/hd2d/models/fountain_moon.glb assets/hd2d/models/guild_hall.glb --compare hd2d/tools/baselines/village-glb-v484.json
"""
import io
import json
import math
import os
import random
import struct
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MODELS_DIR = os.path.join(ROOT, 'assets', 'hd2d', 'moonlit-village', 'models')
TEX_DIR = os.path.join(ROOT, 'assets', 'hd2d', 'moonlit-village', 'tex')


def read_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, ver, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and ver == 2, f'Not GLB2: {path}'
    jlen, jtype = struct.unpack_from('<II', data, 12)
    j = json.loads(data[20:20 + jlen].decode('utf-8'))
    boff = 20 + jlen
    blen, btype = struct.unpack_from('<II', data, boff)
    blob = data[boff + 8:boff + 8 + blen]
    return j, blob


def extract_accessor_bytes(j, blob, acc_idx):
    acc = j['accessors'][acc_idx]
    bv = j['bufferViews'][acc['bufferView']]
    comp_sz = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[acc['componentType']]
    ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]
    stride = bv.get('byteStride', comp_sz * ncomp)
    start = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    out = bytearray()
    elem = comp_sz * ncomp
    for i in range(acc['count']):
        p = start + i * stride
        out.extend(blob[p:p + elem])
    return bytes(out), acc


def extract_primitive(j, blob, node_name):
    """원본 GLB에서 지정 노드의 첫 프리미티브(pos/nor/uv/indices)를 그대로 추출한다."""
    node = next(n for n in j['nodes'] if n.get('name') == node_name)
    prim = j['meshes'][node['mesh']]['primitives'][0]
    pos_b, pos_a = extract_accessor_bytes(j, blob, prim['attributes']['POSITION'])
    nor_b, nor_a = extract_accessor_bytes(j, blob, prim['attributes']['NORMAL'])
    uv_b, uv_a = (None, None)
    if 'TEXCOORD_0' in prim['attributes']:
        uv_b, uv_a = extract_accessor_bytes(j, blob, prim['attributes']['TEXCOORD_0'])
    idx_b, idx_a = extract_accessor_bytes(j, blob, prim['indices'])
    return {
        'pos': pos_b, 'pos_count': pos_a['count'], 'pos_min': pos_a['min'], 'pos_max': pos_a['max'],
        'nor': nor_b, 'nor_count': nor_a['count'],
        'uv': uv_b, 'uv_count': uv_a['count'] if uv_a else 0,
        'idx': idx_b, 'idx_count': idx_a['count'], 'idx_type': idx_a['componentType'],
    }


def extract_image(j, blob, img_idx):
    im = j['images'][img_idx]
    bv = j['bufferViews'][im['bufferView']]
    off = bv.get('byteOffset', 0)
    return blob[off:off + bv['byteLength']], im.get('mimeType', 'image/jpeg'), im.get('name', f'img_{img_idx}')


def load_png_bytes(webp_path):
    im = Image.open(webp_path).convert('RGBA')
    buf = io.BytesIO()
    im.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


def normalize(v):
    l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    return (v[0] / l, v[1] / l, v[2] / l) if l > 1e-6 else (0.0, 1.0, 0.0)


def build_alpha_card_mesh(cards, center, target_min, target_max, seed=101):
    """교차·기울어진 알파 카드 쿼드 묶음을 생성하고 목표 바운딩 박스에 정확히 맞춘다.

    각 카드는 중심 기준 바깥쪽 구면 노멀(부드러운 수관 셰이딩)을 갖는다.
    """
    rng = random.Random(seed)
    positions = []
    normals = []
    uvs = []
    indices = []

    for cx, cy, cz, w, h, yaw, pitch, roll in cards:
        cyaw, syaw = math.cos(yaw), math.sin(yaw)
        cp, sp = math.cos(pitch), math.sin(pitch)
        cr, sr = math.cos(roll), math.sin(roll)

        # 회전 행렬 R = Ry(yaw) * Rx(pitch) * Rz(roll)
        def xform(lx, ly, lz):
            # Rz
            x1 = lx * cr - ly * sr
            y1 = lx * sr + ly * cr
            z1 = lz
            # Rx
            x2 = x1
            y2 = y1 * cp - z1 * sp
            z2 = y1 * sp + z1 * cp
            # Ry
            x3 = x2 * cyaw + z2 * syaw
            y3 = y2
            z3 = -x2 * syaw + z2 * cyaw
            return (cx + x3, cy + y3, cz + z3)

        # 살짝 구부러진 2-삼각형(중간 접힘 없는 깔끔한 쿼드) + UV 무작위 좌우 반전
        flip_u = rng.choice([0, 1])
        hw, hh = w * 0.5, h * 0.5
        corners = [
            (-hw, -hh, 0.0, 1.0 - flip_u, 1.0),
            (hw, -hh, 0.0, float(flip_u), 1.0),
            (hw, hh, 0.0, float(flip_u), 0.0),
            (-hw, hh, 0.0, 1.0 - flip_u, 0.0),
        ]
        base = len(positions)
        for lx, ly, lz, u, v in corners:
            wx, wy, wz = xform(lx, ly, lz)
            positions.append([wx, wy, wz])
            # 수관 중심에서 바깥쪽 + 위쪽 편향 부드러운 노멀 (숲 v3 softFoliage 규격)
            nx = wx - center[0]
            ny = (wy - center[1]) * 1.15 + 0.42
            nz = wz - center[2]
            normals.append(list(normalize((nx, ny, nz))))
            uvs.append([u, v])
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    # 정확한 바운딩 박스 보정 (ASSET_CONTRACT §4 ±5% 이내 보장)
    xs = [p[0] for p in positions]
    ys = [p[1] for p in positions]
    zs = [p[2] for p in positions]
    cur_min = [min(xs), min(ys), min(zs)]
    cur_max = [max(xs), max(ys), max(zs)]
    for p in positions:
        for ax in range(3):
            span = max(cur_max[ax] - cur_min[ax], 1e-5)
            t = (p[ax] - cur_min[ax]) / span
            p[ax] = target_min[ax] + t * (target_max[ax] - target_min[ax])

    pos_b = b''.join(struct.pack('<3f', *p) for p in positions)
    nor_b = b''.join(struct.pack('<3f', *n) for n in normals)
    uv_b = b''.join(struct.pack('<2f', *u) for u in uvs)
    idx_b = b''.join(struct.pack('<H', i) for i in indices)

    return {
        'pos': pos_b, 'pos_count': len(positions),
        'pos_min': [round(v, 5) for v in target_min], 'pos_max': [round(v, 5) for v in target_max],
        'nor': nor_b, 'nor_count': len(normals),
        'uv': uv_b, 'uv_count': len(uvs),
        'idx': idx_b, 'idx_count': len(indices), 'idx_type': 5123,
    }


def generate_cloud_cards(lobes, count_per_lobe, card_size_range, seed):
    """여러 로브(타원체 클러스터)를 감싸는 입체 알파 카드 목록 생성."""
    rng = random.Random(seed)
    cards = []
    for lx, ly, lz, rx, ry, rz in lobes:
        for k in range(count_per_lobe):
            # 구면 균일 분포(피보나치 + 약간의 지터)
            u = (k + 0.5) / count_per_lobe
            theta = math.acos(1.0 - 2.0 * u) + rng.uniform(-0.18, 0.18)
            phi = k * 2.3999632 + rng.uniform(-0.25, 0.25)
            rad = rng.uniform(0.55, 0.96)
            dx = math.sin(theta) * math.cos(phi)
            dy = math.cos(theta)
            dz = math.sin(theta) * math.sin(phi)
            cx = lx + dx * rx * rad
            cy = ly + dy * ry * rad
            cz = lz + dz * rz * rad
            sz = rng.uniform(*card_size_range)
            w = sz * rng.uniform(0.92, 1.18)
            h = sz * rng.uniform(0.88, 1.12)
            # 카메라/사방에서 고르게 보이도록 다양한 각도 + 교차쌍
            yaw = math.atan2(dx, dz) + rng.uniform(-0.75, 0.75)
            pitch = rng.uniform(-0.62, 0.62)
            roll = rng.uniform(-0.45, 0.45)
            cards.append((cx, cy, cz, w, h, yaw, pitch, roll))
    return cards


def write_glb(path, root_name, parts, materials, images):
    """표준 glTF 2.0 바이너리(.glb) 조립."""
    bin_data = bytearray()
    buffer_views = []
    accessors = []
    gltf_images = []
    gltf_textures = []
    gltf_meshes = []
    gltf_nodes = []

    def add_bv(raw, target=None):
        while len(bin_data) % 4 != 0:
            bin_data.append(0)
        off = len(bin_data)
        bin_data.extend(raw)
        bv = {'buffer': 0, 'byteOffset': off, 'byteLength': len(raw)}
        if target is not None:
            bv['target'] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    for im_bytes, mime, name in images:
        bv_idx = add_bv(im_bytes)
        im_idx = len(gltf_images)
        gltf_images.append({'bufferView': bv_idx, 'mimeType': mime, 'name': name})
        gltf_textures.append({'source': im_idx, 'sampler': 0})

    for part_name, geo, mat_idx in parts:
        bv_pos = add_bv(geo['pos'], 34962)
        acc_pos = len(accessors)
        accessors.append({
            'bufferView': bv_pos, 'componentType': 5126, 'count': geo['pos_count'], 'type': 'VEC3',
            'min': geo['pos_min'], 'max': geo['pos_max'],
        })
        bv_nor = add_bv(geo['nor'], 34962)
        acc_nor = len(accessors)
        accessors.append({
            'bufferView': bv_nor, 'componentType': 5126, 'count': geo['nor_count'], 'type': 'VEC3',
        })
        attrs = {'POSITION': acc_pos, 'NORMAL': acc_nor}
        if geo.get('uv') is not None:
            bv_uv = add_bv(geo['uv'], 34962)
            acc_uv = len(accessors)
            accessors.append({
                'bufferView': bv_uv, 'componentType': 5126, 'count': geo['uv_count'], 'type': 'VEC2',
            })
            attrs['TEXCOORD_0'] = acc_uv
        bv_idx = add_bv(geo['idx'], 34963)
        acc_idx = len(accessors)
        accessors.append({
            'bufferView': bv_idx, 'componentType': geo['idx_type'], 'count': geo['idx_count'], 'type': 'SCALAR',
        })
        mesh_idx = len(gltf_meshes)
        gltf_meshes.append({
            'name': part_name,
            'primitives': [{
                'attributes': attrs,
                'indices': acc_idx,
                'material': mat_idx,
            }],
        })
        gltf_nodes.append({'name': part_name, 'mesh': mesh_idx})

    root_idx = len(gltf_nodes)
    gltf_nodes.append({'name': root_name, 'children': list(range(root_idx))})

    while len(bin_data) % 4 != 0:
        bin_data.append(0)

    gltf = {
        'asset': {'version': '2.0', 'generator': 'build_village_vegetation.py'},
        'scene': 0,
        'scenes': [{'name': 'Scene', 'nodes': [root_idx]}],
        'nodes': gltf_nodes,
        'meshes': gltf_meshes,
        'materials': materials,
        'textures': gltf_textures,
        'images': gltf_images,
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
        'accessors': accessors,
        'bufferViews': buffer_views,
        'buffers': [{'byteLength': len(bin_data)}],
    }

    j_bytes = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    while len(j_bytes) % 4 != 0:
        j_bytes += b' '

    total_len = 12 + 8 + len(j_bytes) + 8 + len(bin_data)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total_len))
        f.write(struct.pack('<II', len(j_bytes), 0x4E4F534A))
        f.write(j_bytes)
        f.write(struct.pack('<II', len(bin_data), 0x004E4942))
        f.write(bin_data)


def rebuild_alder_tree():
    path = os.path.join(MODELS_DIR, 'alder_tree.glb')
    j, blob = read_glb(path)
    oak_geo = extract_primitive(j, blob, 'alder_tree__oak')
    oak_img = extract_image(j, blob, 0)
    dark_png = load_png_bytes(os.path.join(TEX_DIR, 'village_leaf_dark.webp'))
    light_png = load_png_bytes(os.path.join(TEX_DIR, 'village_leaf_light.webp'))

    # 수관 하부·내부 어두운 층 (alder_tree__pine_dark)
    dark_lobes = [
        (-0.88, 2.95, -0.25, 0.95, 0.78, 0.85),
        (0.86, 3.05, 0.28, 0.98, 0.76, 0.84),
        (0.05, 2.85, 0.75, 0.95, 0.72, 0.78),
        (0.10, 3.35, -0.78, 0.92, 0.82, 0.78),
        (-0.55, 3.72, 0.35, 0.88, 0.74, 0.80),
        (0.58, 3.85, -0.20, 0.85, 0.78, 0.78),
    ]
    dark_cards = generate_cloud_cards(dark_lobes, 18, (0.95, 1.38), seed=5101)
    dark_geo = build_alpha_card_mesh(
        dark_cards, center=(0.03, 3.45, -0.01),
        target_min=[-2.04, 1.97, -1.80], target_max=[2.11, 4.97, 1.79], seed=5102,
    )

    # 수관 상부·달빛 닿는 윗층 (alder_tree__pine_light)
    light_lobes = [
        (-0.62, 3.92, -0.18, 0.95, 0.74, 0.85),
        (0.65, 4.02, 0.22, 0.92, 0.72, 0.82),
        (0.02, 4.35, 0.05, 1.02, 0.74, 0.90),
        (-0.15, 3.68, 0.78, 0.86, 0.65, 0.75),
        (0.18, 3.82, -0.72, 0.85, 0.68, 0.76),
    ]
    light_cards = generate_cloud_cards(light_lobes, 16, (0.88, 1.28), seed=5103)
    light_geo = build_alpha_card_mesh(
        light_cards, center=(0.02, 3.85, 0.03),
        target_min=[-1.90, 2.65, -1.67], target_max=[1.93, 5.07, 1.76], seed=5104,
    )

    materials = [
        {
            'name': 'MAT_oak',
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 0.86,
            },
        },
        {
            'name': 'MAT_pine_dark',
            'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True,
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index': 1}, 'metallicFactor': 0.0, 'roughnessFactor': 0.92,
            },
        },
        {
            'name': 'MAT_pine_light',
            'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True,
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index': 2}, 'metallicFactor': 0.0, 'roughnessFactor': 0.90,
            },
        },
    ]
    images = [
        oak_img,
        (dark_png, 'image/png', 'pine_dark_leaf_card'),
        (light_png, 'image/png', 'pine_light_leaf_card'),
    ]
    parts = [
        ('alder_tree__oak', oak_geo, 0),
        ('alder_tree__pine_dark', dark_geo, 1),
        ('alder_tree__pine_light', light_geo, 2),
    ]
    write_glb(path, 'alder_tree', parts, materials, images)
    print(f'갱신 완료: alder_tree.glb ({os.path.getsize(path) / 1024:.1f} KB)')


def rebuild_hedgerow():
    path = os.path.join(MODELS_DIR, 'hedgerow.glb')
    j, blob = read_glb(path)
    primrose_geo = extract_primitive(j, blob, 'hedgerow__primrose')
    primrose_mat = j['materials'][2]
    dark_png = load_png_bytes(os.path.join(TEX_DIR, 'village_leaf_dark.webp'))
    light_png = load_png_bytes(os.path.join(TEX_DIR, 'village_leaf_light.webp'))

    # 덤불 본체 어두운 잎 카드 (바닥 Y=0부터 밀착)
    dark_lobes = [
        (-0.74, 0.48, 0.02, 0.52, 0.46, 0.50),
        (0.00, 0.56, 0.04, 0.62, 0.54, 0.56),
        (0.76, 0.46, 0.00, 0.50, 0.44, 0.50),
    ]
    dark_cards = generate_cloud_cards(dark_lobes, 22, (0.48, 0.72), seed=5201)
    dark_geo = build_alpha_card_mesh(
        dark_cards, center=(0.01, 0.52, 0.02),
        target_min=[-1.23, 0.0, -0.64], target_max=[1.24, 1.15, 0.69], seed=5202,
    )

    # 덤불 상단 밝은 잎 카드
    light_lobes = [
        (-0.42, 0.80, -0.14, 0.52, 0.42, 0.44),
        (0.28, 0.84, -0.10, 0.60, 0.44, 0.44),
        (0.84, 0.72, -0.14, 0.44, 0.38, 0.40),
    ]
    light_cards = generate_cloud_cards(light_lobes, 18, (0.44, 0.66), seed=5203)
    light_geo = build_alpha_card_mesh(
        light_cards, center=(0.18, 0.76, -0.14),
        target_min=[-0.88, 0.375, -0.68], target_max=[1.275, 1.255, 0.355], seed=5204,
    )

    materials = [
        {
            'name': 'MAT_pine_dark',
            'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True,
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 0.92,
            },
        },
        {
            'name': 'MAT_pine_light',
            'alphaMode': 'MASK', 'alphaCutoff': 0.5, 'doubleSided': True,
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index': 1}, 'metallicFactor': 0.0, 'roughnessFactor': 0.90,
            },
        },
        primrose_mat,
    ]
    images = [
        (dark_png, 'image/png', 'pine_dark_leaf_card'),
        (light_png, 'image/png', 'pine_light_leaf_card'),
    ]
    parts = [
        ('hedgerow__pine_dark', dark_geo, 0),
        ('hedgerow__pine_light', light_geo, 1),
        ('hedgerow__primrose', primrose_geo, 2),
    ]
    write_glb(path, 'hedgerow', parts, materials, images)
    print(f'갱신 완료: hedgerow.glb ({os.path.getsize(path) / 1024:.1f} KB)')


if __name__ == '__main__':
    rebuild_alder_tree()
    rebuild_hedgerow()
