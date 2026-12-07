#!/usr/bin/env python3
"""Independent measurement of prop_sofa_1.glb (reads the GLB only, no bpy).

    python3 measure_sofa.py [prop_sofa_1.glb] [--json metrics.json]

Reports triangle counts, bounding box, file/texture sizes, UV0 / UV1 overlap (pixel-exact
rasterisation at 2048^2: a pixel counts as overlapped when its centre lies inside >=2 triangles),
UV coverage and texel-density consistency.
"""
import json, os, struct, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from sofa_uv import tri_overlap_fraction

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def load(path):
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    off = 20 + jl + 8
    return j, b[off:], len(b)


def acc(j, bin_, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    n, dt = NC[a['type']], CT[a['componentType']]
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', n * np.dtype(dt).itemsize)
    cnt = a['count']
    if stride == n * np.dtype(dt).itemsize:
        arr = np.frombuffer(bin_, dt, cnt * n, base).reshape(cnt, n)
    else:
        arr = np.stack([np.frombuffer(bin_, dt, n, base + k * stride) for k in range(cnt)])
    return arr.astype(np.float64) if dt == np.float32 else arr


def png_size(data):
    return struct.unpack('>II', data[16:24])


def main():
    argv = sys.argv[1:]
    jpath = None
    if '--json' in argv:
        k = argv.index('--json'); jpath = argv[k + 1]; del argv[k:k + 2]
    path = argv[0] if argv else os.path.join(HERE, 'prop_sofa_1.glb')
    j, bin_, fsize = load(path)
    out = {'file': os.path.basename(path), 'file_bytes': fsize, 'nodes': [n['name'] for n in j['nodes']],
           'node_extras': j['nodes'][0].get('extras'), 'materials': [], 'primitives': []}
    mn = np.full(3, 1e9); mx = np.full(3, -1e9); total = 0
    uv0_all, uv1_all = {}, []
    dens = {}
    for pi, p in enumerate(j['meshes'][0]['primitives']):
        A = p['attributes']
        pos = acc(j, bin_, A['POSITION']); idx = acc(j, bin_, p['indices']).ravel().astype(int)
        uv0 = acc(j, bin_, A['TEXCOORD_0']); uv1 = acc(j, bin_, A['TEXCOORD_1'])
        mat = j['materials'][p['material']]['name']
        T = idx.reshape(-1, 3); total += len(T)
        mn = np.minimum(mn, pos.min(0)); mx = np.maximum(mx, pos.max(0))
        t0 = uv0[T]; t1 = uv1[T]
        uv0_all[mat] = t0; uv1_all.append(t1)
        # texel density of UV0: px per metre = sqrt(uvArea_px / area3d)
        P = pos[T]
        a3 = 0.5 * np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
        e1, e2 = t0[:, 1] - t0[:, 0], t0[:, 2] - t0[:, 0]
        auv = 0.5 * np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
        out['primitives'].append({'material': mat, 'tris': len(T), 'verts': len(pos),
                                  'attributes': sorted(A), 'uv0_range': [float(uv0.min()), float(uv0.max())],
                                  'uv1_range': [float(uv1.min()), float(uv1.max())]})
        dens[mat] = (np.sqrt(auv / np.maximum(a3, 1e-12)), a3)
    out['tris_total'] = total
    out['bbox_min'] = [round(float(v), 4) for v in mn]; out['bbox_max'] = [round(float(v), 4) for v in mx]
    out['size_xyz_m'] = [round(float(v), 4) for v in (mx - mn)]
    out['spec_size_xyz_m'] = [1.6, 0.9, 0.9]   # LOUNGE_CAR_SPEC §3: x 1.6, z 0.9 (depth), y 0.9 (height); glTF here is X,Y,Z = width,height,depth
    out['size_vs_spec_pct'] = [round(100 * (a - s) / s, 2) for a, s in zip(out['size_xyz_m'], [1.6, 0.9, 0.9])]
    # image sizes / texture memory
    imgs = []
    mem = 0
    for im in j['images']:
        bv = j['bufferViews'][im['bufferView']]
        data = bin_[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
        w, h = png_size(data); imgs.append({'name': im['name'], 'size': [w, h], 'png_bytes': bv['byteLength']})
        mem += w * h * 4 * 4 // 3
    out['images'] = imgs; out['gpu_texture_bytes_rgba8_mips'] = mem
    for m in j['materials']:
        out['materials'].append({'name': m['name'], 'doubleSided': m.get('doubleSided', False),
                                 'extensions': sorted(m.get('extensions', {})),
                                 'occlusion_texCoord': m.get('occlusionTexture', {}).get('texCoord', 0)})
    # UV overlap
    S = 2048
    uv0r = {}
    for mat, t in uv0_all.items():
        ov, cov = tri_overlap_fraction(t, S)
        uv0r[mat] = {'overlap_px': ov, 'covered_px': cov, 'coverage_pct': round(100 * cov / S / S, 1)}
    allt1 = np.concatenate(uv1_all)
    ov1, cov1 = tri_overlap_fraction(allt1, S)
    out['uv0'] = uv0r
    out['uv1'] = {'overlap_px': ov1, 'covered_px': cov1, 'coverage_pct': round(100 * cov1 / S / S, 1),
                  'outside_0_1': bool((allt1.min() < 0) or (allt1.max() > 1))}
    # texel density consistency (UV0, area-weighted percentiles) in px per metre at the atlas size
    atlas = {'mat_velvet': 1024 * 1024, 'mat_mahogany': 1024 * 128, 'mat_brass': 1024 * 64}
    dd = {}
    for mat, (d, a3) in dens.items():
        px = d * np.sqrt(atlas[mat])
        o = np.argsort(px); c = np.cumsum(a3[o]) / a3.sum()
        q = lambda f: float(px[o][np.searchsorted(c, f)])
        dd[mat] = {'p5': round(q(0.05)), 'median': round(q(0.5)), 'p95': round(q(0.95))}
    out['uv0_texel_density_px_per_m'] = dd
    out['uv1_texel_density_px_per_m_at_512'] = None
    print(json.dumps(out, indent=1, ensure_ascii=False))
    if jpath:
        json.dump(out, open(jpath, 'w'), indent=1, ensure_ascii=False)


if __name__ == '__main__':
    main()
