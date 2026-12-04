"""달그림자 숲 v3 지형(맵 전체) → assets/hd2d/moonshade-forest/forest-terrain-v3.glb

높이·물길·길 중심선은 1단계 build_moonshade_terrain 의 height()/STREAM/routes() 를 그대로 쓴다(heightfield.json·충돌과 일치).
 - ground: 맵 전체 0.5 m 격자. `_SPLAT` = 길(R)·자갈(G)·낙엽(B)·암석(A), 나머지 풀. `COLOR_0` = 거시 색 변화·골짜기 어둡게.
   돌길(stone)은 자갈+흙 가중치로 틈을 만들고, 그 위에 실제 포석(paving) 메시를 얹는다.
 - paving: 돌길을 따라 불규칙한 포석(약간씩 기울고 높이가 다르며 틈에 흙·이끼가 보인다).
 - water / foam / mist: 물길 전체. 깊이·가장자리 알파, 양 둑 거품.
 - falls: 높은 폭포·작은 폭포 구간에 흐르는 줄무늬 시트 2겹(속도 다름, 런타임이 UV 를 흘린다) + 낙하점 물보라 카드 + 물안개.
"""
import json, math, sys
from pathlib import Path
from random import Random

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import moonshade_v2 as v2
from moonshade_fm import FMesh, lerp, sstep
from build_moonshade_terrain import height, interpolate_stream, STREAM, catmull, routes, BOUNDARY
from build_moonshade_v2_terrain import poly_distance, noise2, tree_sources
from build_moonshade_v2_kit import patch_glb, fix_alpha

CELL, TILE = .5, 3.2
FALLS = [(3, 6), (12, 13)]   # STREAM 인덱스 구간 (layout.watercourses.falls 와 같다)

def stone_routes():
    return [([(p[0], p[2]) for p in catmull([tuple(q) for q in r['centerline']], 8)], r['width']) for r in routes() if r['surface'] == 'stone']

def ground():
    x0, z0, x1, z1 = BOUNDARY
    xs = [x0 + CELL * i for i in range(round((x1 - x0) / CELL) + 1)]; zs = [z0 + CELL * j for j in range(round((z1 - z0) / CELL) + 1)]
    dirt = [([(p[0], p[2]) for p in catmull([tuple(q) for q in r['centerline']], 8)], r['width']) for r in routes() if r['surface'] == 'dirt']
    stone = stone_routes(); trees = tree_sources()
    H = {(i, j): height(x, z) for j, z in enumerate(zs) for i, x in enumerate(xs)}
    fm = FMesh('ground'); verts, uvs, cols, spl = [], [], [], []
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            y = H[(i, j)]
            hx = H.get((i + 1, j), y) - H.get((i - 1, j), y); hz = H.get((i, j + 1), y) - H.get((i, j - 1), y)
            slope = math.hypot(hx, hz) / (2 * CELL)
            wet, wy, ww = interpolate_stream(x, z)
            n1, n2 = noise2(x, z, 1), noise2(x * 2.3, z * 2.3, 5)
            d_dirt = min((max(0, poly_distance(x, z, pts) - w * .5) for pts, w in dirt), default=9)
            d_stone = min((max(0, poly_distance(x, z, pts) - w * .5) for pts, w in stone), default=9)
            path = sstep(.85, -.05, d_dirt + n2 * .22)
            paved = sstep(.6, -.1, d_stone + n2 * .15)
            gravel = max(sstep(ww * 1.55, ww * .98, wet + n1 * .3) * (1 - path * .5), paved * .55)
            tl = sum(math.exp(-(math.hypot(x - tx, z - tz) / r) ** 2) for tx, tz, r in trees)
            litter = sstep(.2, .85, min(1.0, tl) * (.7 + .5 * n1 + .3 * n2)) * (1 - path) * (1 - gravel)
            rock = max(sstep(.55, 1.05, slope + n2 * .12) * (1 - path * .6), paved * .25)
            path = max(path, paved * .45)
            macro = .93 + .12 * n1 + .05 * n2
            valley = 1 - .1 * sstep(.4, 1.2, slope)                      # 급경사·절벽 아래는 조금 어둡게
            verts.append((x, y, z)); uvs.append((x / TILE, z / TILE)); cols.append((macro * valley, macro * valley, macro * .98 * valley, 1)); spl.append((path, gravel, litter, rock))
    nx = len(xs); faces = []
    for j in range(len(zs) - 1):
        for i in range(nx - 1):
            k = j * nx + i; faces.append((k, k + nx, k + nx + 1, k + 1))
    fm.add('ground', verts, faces, uvs, cols, None); fm.g['ground']['splat'] = spl
    return fm

def paving():
    """돌길 포석: 줄마다 2~4장, 모서리를 흔든 사각 판을 살짝 띄우고 기울인다."""
    fm = FMesh('paving'); rng = Random(303)
    for pts, w in stone_routes():
        L = [0.0]
        for a, b in zip(pts, pts[1:]): L.append(L[-1] + math.dist(a, b))
        def at(s):
            for k in range(len(pts) - 1):
                if L[k + 1] >= s:
                    t = (s - L[k]) / max(1e-6, L[k + 1] - L[k]); a, b = pts[k], pts[k + 1]
                    d = Vector((b[0] - a[0], 0, b[1] - a[1])).normalized()
                    return Vector((lerp(a[0], b[0], t), 0, lerp(a[1], b[1], t))), d
            a, b = pts[-2], pts[-1]; return Vector((b[0], 0, b[1])), Vector((b[0] - a[0], 0, b[1] - a[1])).normalized()
        s = .2
        while s < L[-1] - .2:
            row = rng.uniform(.45, .7); c, d = at(s + row / 2); side = Vector((-d.z, 0, d.x))
            n = rng.choice((2, 3, 3, 4)); cuts = sorted(rng.uniform(-.35, .35) for _ in range(n - 1))
            edges = [-.5] + [(k + 1) / n - .5 + cuts[k] / n for k in range(n - 1)] + [.5]
            for k in range(n):
                if rng.random() < .08: continue                           # 빠진 돌
                u0, u1 = edges[k] * w * .92 + .035, edges[k + 1] * w * .92 - .035
                v0, v1 = -row / 2 + .035, row / 2 - .035
                corners = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                tilt = Vector((rng.uniform(-.03, .03), 0, rng.uniform(-.03, .03))); lift = rng.uniform(.02, .06)
                top, bot = [], []
                for (u, v) in corners:
                    u += rng.uniform(-.04, .04); v += rng.uniform(-.04, .04)
                    p = c + side * u + d * v; y = height(p.x, p.z)
                    top.append((p.x, y + lift + tilt.x * u + tilt.z * v, p.z)); bot.append((p.x, y - .04, p.z))
                shade = rng.uniform(.78, 1.08); mossy = sstep(.0, 1.0, noise2(c.x, c.z, 7)) * .35
                col = (shade * (1 - mossy * .4), shade * (1 + mossy * .05), shade * (1 - mossy * .5), 1)
                vs = top + bot; uvs = [(p[0] / 1.6, p[2] / 1.6) for p in vs]
                fs = [(0, 1, 2, 3), (4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3)]
                fm.add('rock', vs, fs, uvs, [col] * 8, None)
            s += row
    return fm

def water():
    fm = FMesh('creek'); c = list(catmull([p[:3] for p in STREAM], 6))
    widths = [interpolate_stream(p[0], p[2])[2] * 1.18 for p in c]
    U = (-1, -.82, -.45, 0, .45, .82, 1); verts, uvs, cols, faces = [], [], [], []; length = 0.0
    falls_idx = set()
    for a, b in FALLS: falls_idx |= set(range(a * 6, b * 6 + 1))
    for i, (x, y, z) in enumerate(c):
        a, b = c[max(0, i - 1)], c[min(len(c) - 1, i + 1)]; dx, dz = b[0] - a[0], b[2] - a[2]; nrm = math.hypot(dx, dz) or 1
        if i: length += math.dist(c[i - 1], c[i])
        steep = i in falls_idx
        for u in U:
            e = abs(u); depth = 1 - sstep(.35, 1.0, e)
            col = (lerp(.7, .26, depth), lerp(1.0, .62, depth), lerp(.98, .7, depth)); al = lerp(.35, .9, sstep(1.0, .45, e)) * (.55 if steep else 1)
            verts.append((x + dz / nrm * widths[i] * u, y + .012, z - dx / nrm * widths[i] * u)); uvs.append((u * widths[i] / 3.0, length / 3.0)); cols.append((*col, al))
        if i:
            for k in range(len(U) - 1):
                p0 = (i - 1) * len(U) + k; faces.append((p0, p0 + len(U), p0 + len(U) + 1, p0 + 1))
    fm.add('water', verts, faces, uvs, cols, None)
    for side in (-1, 1):                                                # 강둑 거품
        verts, uvs, cols, faces = [], [], [], []; length = 0.0
        for i, (x, y, z) in enumerate(c):
            a, b = c[max(0, i - 1)], c[min(len(c) - 1, i + 1)]; dx, dz = b[0] - a[0], b[2] - a[2]; nrm = math.hypot(dx, dz) or 1
            if i: length += math.dist(c[i - 1], c[i])
            wob = .12 * math.sin(i * .9 + side)
            for u, al in ((-1, 0), (0, .85), (1, 0)):
                off = side * (widths[i] * (.92 + wob) + u * .22)
                verts.append((x + dz / nrm * off, y + .02, z - dx / nrm * off)); uvs.append((u * .5 + .5, length / 1.6)); cols.append((1, 1, 1, al))
            if i:
                for k in range(2):
                    p0 = (i - 1) * 3 + k; faces.append((p0, p0 + 3, p0 + 4, p0 + 1))
        fm.add('foam', verts, faces, uvs, cols, None)
    rng = Random(7)                                                     # 물안개 (물길 위 드문드문)
    for i in range(0, len(c), 7):
        if i in falls_idx: continue
        x, y, z = c[i]
        for q in range(2):
            a = rng.uniform(0, 3.14) + q * 1.57; s = rng.uniform(4.0, 6.0); side = Vector((math.cos(a), 0, math.sin(a)))
            base = Vector((x + rng.uniform(-.8, .8), y + .1, z + rng.uniform(-.8, .8)))
            vs = [tuple(base - side * s / 2), tuple(base + side * s / 2), tuple(base + side * s / 2 + Vector((0, s * .42, 0))), tuple(base - side * s / 2 + Vector((0, s * .42, 0)))]
            fm.add('mist', vs, [(0, 1, 2, 3)], [(.75, 0), (1, 0), (1, .25), (.75, .25)], [(1, 1, 1, 0), (1, 1, 1, 0), (1, 1, 1, .22), (1, 1, 1, .22)])
    return fm, c, widths

def falls(c, widths):
    """폭포 시트 2겹(앞으로 조금씩 띄움) + 낙하점 물보라 카드 + 크게 피어오르는 물안개."""
    fm = FMesh('falls'); rng = Random(11)
    for a, b in FALLS:
        rows = list(range(a * 6 - 1, b * 6 + 2)); length = 0.0
        for layer, (off, wmul, speed) in enumerate(((.06, .94, 1.0), (.12, .8, 1.6))):
            verts, uvs, cols, faces = [], [], [], []; length = 0.0
            for n, i in enumerate(rows):
                x, y, z = c[i]; pa, pb = c[max(0, i - 1)], c[min(len(c) - 1, i + 1)]; dx, dz = pb[0] - pa[0], pb[2] - pa[2]; nrm = math.hypot(dx, dz) or 1
                if n: length += math.dist(c[rows[n - 1]], c[i])
                fwd = Vector((dx, 0, dz)).normalized()
                for u in (-1, -.5, 0, .5, 1):
                    edge = 1 - abs(u) ** 3
                    verts.append((x + dz / nrm * widths[i] * wmul * u + fwd.x * off, y + off * .6, z - dx / nrm * widths[i] * wmul * u + fwd.z * off))
                    uvs.append(((u * .5 + .5) * widths[i] * wmul / 2.2 + layer * .37, length / (2.4 * speed))); cols.append((1, 1, 1, edge * (.85 if layer == 0 else .55)))
                if n:
                    for k in range(4):
                        p0 = (n - 1) * 5 + k; faces.append((p0, p0 + 5, p0 + 6, p0 + 1))
            fm.add('falls' if layer == 0 else 'falls_fast', verts, faces, uvs, cols, None)
        # 낙하점: 아래쪽 끝 주변에 물보라(거품 텍스처) 십자 카드와 수면 거품 원판, 큰 안개
        x, y, z = c[b * 6 + 1]; w = widths[b * 6 + 1]
        for k in range(10):
            ang = k * .63 + rng.uniform(-.2, .2); r = rng.uniform(.2, w * .9); s = rng.uniform(.9, 1.8)
            p = Vector((x + math.cos(ang) * r, y, z + math.sin(ang) * r)); side = Vector((math.cos(ang + 1.57), 0, math.sin(ang + 1.57)))
            vs = [tuple(p - side * s / 2), tuple(p + side * s / 2), tuple(p + side * s / 2 + Vector((0, s * .8, 0))), tuple(p - side * s / 2 + Vector((0, s * .8, 0)))]
            fm.add('foam', vs, [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)], [(1, 1, 1, .0), (1, 1, 1, .0), (1, 1, 1, .7), (1, 1, 1, .7)])
        n = 16; vs = [(x, y + .03, z)] + [(x + math.cos(t) * w * 1.25, y + .03, z + math.sin(t) * w * 1.25) for t in [k * 2 * math.pi / n for k in range(n)]]
        fm.add('foam', vs, [(0, k + 1, (k + 1) % n + 1) for k in range(n)], [(.5, .5)] + [(.5 + math.cos(k * 2 * math.pi / n) * .5, .5 + math.sin(k * 2 * math.pi / n) * .5) for k in range(n)], [(1, 1, 1, .85)] + [(1, 1, 1, 0)] * n)
        top = c[a * 6][1]; drop = max(.5, top - y)
        for k in range(5):
            ang = k * 1.26; s = rng.uniform(3.5, 5.5) * min(1.6, .6 + drop / 3); side = Vector((math.cos(ang), 0, math.sin(ang)))
            base = Vector((x + rng.uniform(-.6, .6), y - .1, z + rng.uniform(-.6, .6)))
            vs = [tuple(base - side * s / 2), tuple(base + side * s / 2), tuple(base + side * s / 2 + Vector((0, s * .7, 0))), tuple(base - side * s / 2 + Vector((0, s * .7, 0)))]
            fm.add('mist', vs, [(0, 1, 2, 3)], [(.75, 0), (1, 0), (1, .25), (.75, .25)], [(1, 1, 1, .1), (1, 1, 1, .1), (1, 1, 1, .45), (1, 1, 1, .45)])
    return fm

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M = v2.make_materials()
    M['ground'] = v2.make_material('ground', v2.TEX / 'grass_diff.webp', v2.TEX / 'grass_nor.webp', .95, nstr=.8)
    M['falls'] = v2.make_material('falls', v2.TEX / 'falls_diff.webp', None, .1, vcol=True, alpha=True, blend=True, double=True)
    M['falls_fast'] = v2.make_material('falls_fast', v2.TEX / 'falls_diff.webp', None, .1, vcol=True, alpha=True, blend=True, double=True)
    coll = bpy.context.scene.collection; roots = []
    g = ground(); pv = paving(); w, c, widths = water(); fl = falls(c, widths)
    for fm in (g, pv, w, fl):
        root = bpy.data.objects.new(fm.name, None); coll.objects.link(root); roots.append(root); fm.build(root, coll, M)
    for ob in roots[0].children:
        if ob.name.endswith('__ground'):
            at = ob.data.color_attributes.new(name='_SPLAT', type='FLOAT_COLOR', domain='POINT')
            for i, s in enumerate(g.g['ground']['splat']): at.data[i].color = (*s,)
            ob.data.color_attributes.active_color = ob.data.color_attributes['Color']
    out = v2.OUT / 'forest-terrain-v3.glb'
    bpy.ops.object.select_all(action='DESELECT')
    for r in roots:
        for o in [r, *r.children_recursive]: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True, export_image_format='WEBP', export_animations=False, export_vertex_color='ACTIVE',
                              export_attributes=True, export_cameras=False, export_lights=False, export_extras=False, export_yup=True)
    def fix(js):
        fix_alpha(js)
        for m in js.get('materials', []):
            if m['name'] in ('MS2_falls', 'MS2_falls_fast'): m['alphaMode'] = 'BLEND'; m['doubleSided'] = True
    patch_glb(out, fix)
    print('ground', g.tris(), 'paving', pv.tris(), 'water', w.tris(), 'falls', fl.tris(), 'exported', out, out.stat().st_size)

if __name__ == '__main__': main()
