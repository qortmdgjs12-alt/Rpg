#!/usr/bin/env python3
"""GLB 규격 측정·검증 도구 (표준 라이브러리만 사용).

GLB의 노드 변환을 반영한 바운딩 박스(크기·최소값·중심 오프셋), 삼각형 수, 재질 수, 이미지 수, 파일 크기를 잰다.
ASSET_CONTRACT_village-slice.md 의 '교체 규칙'(바운딩 박스 ±5 %, 원점 유지, 재질 수 한도)을 교체 전후로 점검할 때 쓴다.

사용법 (저장소 루트에서):
  python3 hd2d/tools/glb_audit.py assets/hd2d/moonlit-village/models            # 표로 출력
  python3 hd2d/tools/glb_audit.py <폴더|파일.glb ...> --json out.json            # 측정값 저장 (기준선 만들기)
  python3 hd2d/tools/glb_audit.py <폴더> --compare hd2d/tools/baselines/village-glb-v484.json [--tol 0.05] [--max-mats 9]
--compare 는 기준선과 달라진 항목을 보고하고, 계약 위반(바운딩 박스 허용오차 초과, 원점 이동, 최소 Y≠0, 재질 수 초과, 모델 누락)이 있으면 종료 코드 1로 끝난다.
삼각형 수 증가는 경고만 한다(예산은 ART_DIRECTION.md §6, 시험 기준). 이 도구는 GLB를 읽기만 한다.
"""
import argparse, glob, json, math, os, struct, sys


def read_gltf_json(path):
    with open(path, 'rb') as f:
        head = f.read(20)
        if head[:4] != b'glTF':
            raise ValueError('GLB 아님: ' + path)
        length = struct.unpack('<I', head[12:16])[0]
        return json.loads(f.read(length))


def node_matrix(n):
    if 'matrix' in n:
        m = n['matrix']  # glTF 는 열 우선
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    sx, sy, sz = n.get('scale', [1, 1, 1])
    tx, ty, tz = n.get('translation', [0, 0, 0])
    r = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return [[r[0][0] * sx, r[0][1] * sy, r[0][2] * sz, tx],
            [r[1][0] * sx, r[1][1] * sy, r[1][2] * sz, ty],
            [r[2][0] * sx, r[2][1] * sy, r[2][2] * sz, tz],
            [0, 0, 0, 1]]


def mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def audit(path):
    j = read_gltf_json(path)
    lo, hi, tris = [math.inf] * 3, [-math.inf] * 3, 0

    def walk(i, parent):
        nonlocal lo, hi, tris
        n = j['nodes'][i]
        m = mul(parent, node_matrix(n))
        if 'mesh' in n:
            for prim in j['meshes'][n['mesh']]['primitives']:
                acc = j['accessors'][prim['attributes']['POSITION']]
                for cx in (acc['min'][0], acc['max'][0]):
                    for cy in (acc['min'][1], acc['max'][1]):
                        for cz in (acc['min'][2], acc['max'][2]):
                            p = [sum(m[r][k] * v for k, v in enumerate((cx, cy, cz, 1))) for r in range(3)]
                            lo = [min(a, b) for a, b in zip(lo, p)]
                            hi = [max(a, b) for a, b in zip(hi, p)]
                count = j['accessors'][prim['indices']]['count'] if 'indices' in prim else acc['count']
                tris += count // 3
        for c in n.get('children', []):
            walk(c, m)

    ident = [[1 if r == c else 0 for c in range(4)] for r in range(4)]
    for root in j['scenes'][j.get('scene', 0)]['nodes']:
        walk(root, ident)
    r2 = lambda v: round(v, 3)
    return {
        'size': [r2(h - l) for h, l in zip(hi, lo)], 'min': [r2(v) for v in lo],
        'center_xz': [r2((lo[0] + hi[0]) / 2), r2((lo[2] + hi[2]) / 2)],
        'tris': tris, 'materials': len(j.get('materials', [])), 'images': len(j.get('images', [])),
        'material_names': [m.get('name') for m in j.get('materials', [])],
        'bytes': os.path.getsize(path),
    }


def collect(paths):
    files = []
    for p in paths:
        files += sorted(glob.glob(os.path.join(p, '*.glb'))) if os.path.isdir(p) else [p]
    return {os.path.splitext(os.path.basename(f))[0]: audit(f) for f in files}


def compare(now, base, tol, max_mats):
    fail, warn = [], []
    for k, b in base.items():
        if k not in now:
            fail.append(f'{k}: 모델 누락'); continue
        a = now[k]
        for axis, (x, y) in zip('XYZ', zip(a['size'], b['size'])):
            if y > 0 and abs(x - y) / y > tol:
                fail.append(f'{k}: 크기 {axis} {y:.2f} → {x:.2f} m (허용 ±{tol * 100:.0f}%)')
        shift = math.dist(a['center_xz'], b['center_xz'])
        if shift > 0.05:
            fail.append(f'{k}: 중심 오프셋 이동 {shift:.2f} m {b["center_xz"]} → {a["center_xz"]} (원점·문 위치 점검)')
        if abs(a['min'][1]) > 0.02:
            fail.append(f'{k}: 최소 Y {a["min"][1]} (바닥이 0이어야 함)')
        if a['materials'] > max_mats:
            fail.append(f'{k}: 재질 {a["materials"]}개 (> {max_mats})')
        if a['tris'] > b['tris'] * 1.25:
            warn.append(f'{k}: 삼각형 {b["tris"]} → {a["tris"]} (+{(a["tris"] / b["tris"] - 1) * 100:.0f}%, 예산 확인)')
    for k in now:
        if k not in base:
            warn.append(f'{k}: 기준선에 없는 신규 모델 (등록·계약 확인)')
    return fail, warn


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('paths', nargs='+')
    ap.add_argument('--json'); ap.add_argument('--compare')
    ap.add_argument('--tol', type=float, default=0.05); ap.add_argument('--max-mats', type=int, default=9)
    args = ap.parse_args()
    now = collect(args.paths)
    print(f'{"id":<18}{"크기 X×Y×Z (m)":<24}{"중심 XZ":<16}{"삼각형":>8}{"재질":>5}{"이미지":>5}{"KB":>7}')
    for k, a in now.items():
        print(f'{k:<18}{a["size"][0]:.2f}×{a["size"][1]:.2f}×{a["size"][2]:.2f}'.ljust(42)
              + f'({a["center_xz"][0]:.2f},{a["center_xz"][1]:.2f})'.ljust(16)
              + f'{a["tris"]:>8}{a["materials"]:>5}{a["images"]:>5}{a["bytes"] // 1024:>7}')
    if args.json:
        with open(args.json, 'w', encoding='utf-8') as f:
            json.dump(now, f, ensure_ascii=False, indent=1, sort_keys=True)
        print('저장:', args.json)
    if args.compare:
        with open(args.compare, encoding='utf-8') as f:
            base = json.load(f)
        fail, warn = compare(now, base, args.tol, args.max_mats)
        for w in warn: print('경고:', w)
        for x in fail: print('위반:', x)
        print('결과:', '계약 위반 없음' if not fail else f'위반 {len(fail)}건')
        sys.exit(1 if fail else 0)


if __name__ == '__main__':
    main()
