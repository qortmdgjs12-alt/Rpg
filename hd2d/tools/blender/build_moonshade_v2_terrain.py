"""달그림자 숲 v2 지형(대표 구역 창) → assets/hd2d/moonshade-forest/forest-terrain-v2-creek.glb

기존 build_moonshade_terrain.height()/STREAM/routes() 를 그대로 써서 높이·물길·길 중심선을 보존하고, 표면만 새로 입힌다.
 - 지면: 0.5 m 격자. UV = 월드 좌표/3.2 (풀 텍스처 한 번 = 3.2 m). `_SPLAT`(RGBA, 점 속성) = 길(R)·자갈(G)·낙엽(B)·암석(A) 가중치, 나머지는 풀.
   `COLOR_0` = 거시 색 변화(밝고 어두운 얼룩)와 골짜기 AO — 가중치가 아니라서 일반 뷰어에서도 색이 깨지지 않는다.
   GLB 의 기본 재질은 풀 텍스처 한 장(폴백). 5겹 스플랫 혼합은 hd2d/js/forest-ground.js 와 Blender 프리뷰가 같은 규칙으로 한다.
 - 개울: 깊이·가장자리 알파가 있는 물 띠 + 강둑 거품 띠 + 물안개 십자 카드.
"""
import json, math, sys
from pathlib import Path
from random import Random

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import moonshade_v2 as v2
from moonshade_fm import FMesh, lerp, sstep, card
from build_moonshade_terrain import height, interpolate_stream, STREAM, catmull, routes
from build_moonshade_v2_kit import export

WINDOW = [-31, -16, 9, 25]       # Xmin, Zmin, Xmax, Zmax
CELL = .5
TILE = 3.2

def noise2(x, z, seed=0):
    return (math.sin(x * .31 + seed) * math.sin(z * .27 - seed * .7) + .6 * math.sin(x * .83 - z * .71 + seed * 1.3) + .35 * math.sin((x + z) * 1.9 + seed * 2.1)) / 1.95

def poly_distance(px, pz, pts):
    best = 1e9
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        dx, dz = bx - ax, bz - az; L2 = dx * dx + dz * dz
        t = 0 if L2 == 0 else max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / L2))
        d = math.hypot(px - ax - t * dx, pz - az - t * dz)
        if d < best: best = d
    return best

def tree_sources():
    lay = json.load(open(v2.OUT / 'layout.json')); R = {'ancient_heartwood': 6.0, 'oak_canopy': 3.2, 'silver_birch': 2.4, 'moon_cedar': 3.0, 'stream_willow': 3.0, 'ridge_pine': 2.8}
    return [(p['position'][0], p['position'][2], R[p['asset']] * p['scale'][0]) for p in lay['placements'] if p['asset'] in R]

def ground():
    x0, z0, x1, z1 = WINDOW
    xs = [x0 + CELL * i for i in range(round((x1 - x0) / CELL) + 1)]; zs = [z0 + CELL * j for j in range(round((z1 - z0) / CELL) + 1)]
    road = [([(p[0], p[2]) for p in catmull([tuple(q) for q in r['centerline']], 8)], r['width']) for r in routes() if r['surface'] != 'bridge']
    trees = tree_sources(); fm = FMesh('ground'); verts, uvs, cols, spl = [], [], [], []; H = {}
    for z in zs:
        for x in xs: H[(round(x, 2), round(z, 2))] = height(x, z)
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            y = H[(round(x, 2), round(z, 2))]
            hx = H.get((round(x + CELL, 2), round(z, 2)), y) - H.get((round(x - CELL, 2), round(z, 2)), y); hz = H.get((round(x, 2), round(z + CELL, 2)), y) - H.get((round(x, 2), round(z - CELL, 2)), y)
            slope = math.hypot(hx, hz) / (2 * CELL)
            wet, wy, ww = interpolate_stream(x, z)
            n1, n2 = noise2(x, z, 1), noise2(x * 2.3, z * 2.3, 5)
            dist_path = min((max(0, poly_distance(x, z, pts) - w * .5) for pts, w in road if poly_distance(x, z, pts) < w * .5 + 3), default=9)
            path = sstep(.85, -.05, dist_path + n2 * .22)
            gravel = sstep(ww * 1.55, ww * .98, wet + n1 * .3) * (1 - path * .5)
            tl = sum(math.exp(-(math.hypot(x - tx, z - tz) / r) ** 2) for tx, tz, r in trees)
            litter = sstep(.2, .85, min(1.0, tl) * (.7 + .5 * n1 + .3 * n2)) * (1 - path) * (1 - gravel)
            rock = sstep(.5, 1.0, slope + n2 * .12) * (1 - path * .6)
            macro = .93 + .12 * n1 + .05 * n2; ao = 1 - .22 * sstep(0, .5, wet / max(ww, .1) if wet < ww * 1.3 else 9) * 0
            verts.append((x, y, z)); uvs.append((x / TILE, z / TILE)); cols.append((macro, macro, macro * .98, 1)); spl.append((path, gravel, litter, rock))
    nx = len(xs); faces = []
    for j in range(len(zs) - 1):
        for i in range(nx - 1):
            k = j * nx + i; faces.append((k, k + nx, k + nx + 1, k + 1))
    fm.add('ground', verts, faces, uvs, cols, None); fm.g['ground']['splat'] = spl
    return fm

def water():
    fm = FMesh('creek'); c = list(catmull([p[:3] for p in STREAM], 6)); x0, z0, x1, z1 = WINDOW
    keep = [(i, p) for i, p in enumerate(c) if x0 - 2 <= p[0] <= x1 + 2 and z0 - 4 <= p[2] <= z1 + 2]
    pts = [p for _, p in keep]; widths = [interpolate_stream(p[0], p[2])[2] * 1.18 for p in pts]
    U = (-1, -.82, -.45, 0, .45, .82, 1); verts, uvs, cols, faces = [], [], [], []; length = 0.0
    for i, (x, y, z) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]; dx, dz = b[0] - a[0], b[2] - a[2]; nrm = math.hypot(dx, dz) or 1
        if i: length += math.dist(pts[i - 1], pts[i])
        for u in U:
            xx = x + dz / nrm * widths[i] * u; zz = z - dx / nrm * widths[i] * u
            e = abs(u); depth = 1 - sstep(.35, 1.0, e)
            col = (lerp(.7, .26, depth), lerp(1.0, .62, depth), lerp(.98, .7, depth)); al = lerp(.35, .9, sstep(1.0, .45, e))
            verts.append((xx, y + .012, zz)); uvs.append((u * widths[i] / 3.0, length / 3.0)); cols.append((*col, al))
        if i:
            for k in range(len(U) - 1):
                p0 = (i - 1) * len(U) + k; faces.append((p0, p0 + len(U), p0 + len(U) + 1, p0 + 1))
    fm.add('water', verts, faces, uvs, cols, None)
    # 강둑 거품 띠: 양 둑을 따라 좁은 띠, 알파는 가운데가 가장 진함
    for side in (-1, 1):
        verts, uvs, cols, faces = [], [], [], []; length = 0.0
        for i, (x, y, z) in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]; dx, dz = b[0] - a[0], b[2] - a[2]; nrm = math.hypot(dx, dz) or 1
            if i: length += math.dist(pts[i - 1], pts[i])
            wob = .12 * math.sin(i * .9 + side)
            for u, al in ((-1, 0), (0, .85), (1, 0)):
                off = side * (widths[i] * (.92 + wob) + u * .22)
                verts.append((x + dz / nrm * off, y + .02, z - dx / nrm * off)); uvs.append((u * .5 + .5, length / 1.6)); cols.append((1, 1, 1, al))
            if i:
                for k in range(2):
                    p0 = (i - 1) * 3 + k; faces.append((p0, p0 + 3, p0 + 4, p0 + 1))
        fm.add('foam', verts, faces, uvs, cols, None)
    # 물안개: 십자 카드를 물길 위에 드문드문
    rng = Random(7)
    for i in range(0, len(pts), 7):
        x, y, z = pts[i]
        for q in range(2):
            a = rng.uniform(0, 3.14) + q * 1.57; s = rng.uniform(4.0, 6.0)
            side = Vector((math.cos(a), 0, math.sin(a)))
            base = Vector((x + rng.uniform(-.8, .8), y + .1, z + rng.uniform(-.8, .8)))
            verts = [tuple(base - side * s / 2), tuple(base + side * s / 2), tuple(base + side * s / 2 + Vector((0, s * .42, 0))), tuple(base - side * s / 2 + Vector((0, s * .42, 0)))]
            u0, v0, uw = .75, 0, .25
            fm.add('mist', verts, [(0, 1, 2, 3)], [(u0, v0), (u0 + uw, v0), (u0 + uw, v0 + uw), (u0, v0 + uw)], [(1, 1, 1, .0), (1, 1, 1, .0), (1, 1, 1, .22), (1, 1, 1, .22)])
    return fm, pts

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M = v2.make_materials()
    M['ground'] = v2.make_material('ground', v2.TEX / 'grass_diff.webp', v2.TEX / 'grass_nor.webp', .95, nstr=.8)
    coll = bpy.context.scene.collection; roots = []
    g = ground(); w, centre = water()
    for fm in (g, w):
        root = bpy.data.objects.new(fm.name, None); coll.objects.link(root); roots.append(root)
        fm.build(root, coll, M)
    # 지면 메시에 _SPLAT 점 속성 추가
    for root in roots:
        for ob in root.children:
            if ob.name.endswith('__ground'):
                spl = g.g['ground']['splat']; me = ob.data
                at = me.color_attributes.new(name='_SPLAT', type='FLOAT_COLOR', domain='POINT')
                for i, s in enumerate(spl): at.data[i].color = (*s,)
    out = v2.OUT / 'forest-terrain-v2-creek.glb'
    bpy.ops.object.select_all(action='DESELECT')
    for r in roots:
        for o in [r, *r.children_recursive]: o.select_set(True)
    from build_moonshade_v2_kit import patch_glb, fix_alpha
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True, export_image_format='WEBP', export_animations=False, export_vertex_color='ACTIVE', export_attributes=True,
                              export_cameras=False, export_lights=False, export_extras=False, export_yup=True)
    patch_glb(out, fix_alpha)
    print('ground tris', g.tris(), 'water tris', w.tris(), 'exported', out, out.stat().st_size)

if __name__ == '__main__': main()
