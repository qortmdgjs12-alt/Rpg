"""달그림자 숲 v2 — 재질과 프리팹 빌더 (대표 구역: 달빛 개울 · 목조 다리 · 거대 고목).

기존 forest-kit.glb 의 프리팹 이름·원점·크기를 그대로 두고, 내용만 다시 만든다:
 - 종이 조각 잎 → 잎 카드 클럼프(알파 컷아웃 아틀라스 + 노멀 전이 + 깊이 AO 정점색 + 불투명 코어 덩어리)
 - 원통 줄기 → 껍질 텍스처(CC0 PBR) · 세로 골 · 버트레스 · 갈라지는 가지 · 이끼
 - 납작한 풀/양치 → 카드 식생, 바위 → 층 진 암석(이끼 정점색), 다리 → 휜 판자 · 통나무 보 · 밧줄 난간
"""
import math
import sys
from pathlib import Path
from random import Random

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kit
from moonshade_fm import FMesh, bark_tube, card, clump, core_shell, curve_points, lerp, norm, sstep, unit_random, CELL

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'assets/hd2d/moonshade-forest'
TEX = OUT / 'tex'
TEX_SM = ROOT / 'assets/hd2d/v460/tex'

# ---------------------------------------------------------------- 재질
_img = {}
def image(path, srgb=True):
    key = (str(path), srgb)
    if key not in _img:
        im = bpy.data.images.load(str(path), check_existing=True); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; _img[key] = im
    return _img[key]

def make_material(name, diff=None, nor=None, rough=.85, color=(1, 1, 1, 1), vcol=True, alpha=False, double=False, nstr=1.0, emission=None,
                  metallic=0.0, blend=False, tint=None, sss=0.0):
    m = bpy.data.materials.new('MS2_' + name); m.use_nodes = True
    nt = m.node_tree; nodes, links = nt.nodes, nt.links; b = nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metallic
    b.inputs['Base Color'].default_value = color
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (.4, .6, .25)
    src = None
    if diff:
        t = nodes.new('ShaderNodeTexImage'); t.image = image(diff); t.interpolation = 'Linear'; src = t.outputs['Color']
        if alpha: links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if vcol:
        v = nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Color'
        if src is not None:
            mx = nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
            links.new(src, mx.inputs[6]); links.new(v.outputs['Color'], mx.inputs[7]); src = mx.outputs[2]
        else:
            mx = nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
            mx.inputs[6].default_value = color; links.new(v.outputs['Color'], mx.inputs[7]); src = mx.outputs[2]
        if blend:   # 정점 알파로 가장자리를 흐린다
            mul = nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
            if alpha: links.new(t.outputs['Alpha'], mul.inputs[0])
            else: mul.inputs[0].default_value = 1
            links.new(v.outputs['Alpha'], mul.inputs[1]); links.new(mul.outputs[0], b.inputs['Alpha'])
    if src is not None: links.new(src, b.inputs['Base Color'])
    if nor:
        nt_ = nodes.new('ShaderNodeTexImage'); nt_.image = image(nor, False)
        nm = nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
        links.new(nt_.outputs['Color'], nm.inputs['Color']); links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emission: b.inputs['Emission Color'].default_value = emission[0]; b.inputs['Emission Strength'].default_value = emission[1]
    m.use_backface_culling = not double
    if alpha or blend: m.surface_render_method = 'DITHERED'
    return m

def make_materials():
    T = lambda n: TEX / n
    M = {}
    M['bark_oak'] = make_material('bark_oak', T('bark_oak_diff.webp'), T('bark_oak_nor.webp'), .93, nstr=1.4)
    M['bark_heart'] = make_material('bark_heart', T('bark_heart_diff.webp'), T('bark_heart_nor.webp'), .95, nstr=1.6)
    M['bark_pine'] = make_material('bark_pine', T('bark_pine_diff.webp'), T('bark_pine_nor.webp'), .92, nstr=1.3)
    M['birch'] = make_material('birch', T('birch_diff.webp'), None, .85)
    M['rock'] = make_material('rock', T('rock_diff.webp'), T('rock_nor.webp'), .92, nstr=1.4)
    M['foliage'] = make_material('foliage', T('leaf_atlas.webp'), None, .62, alpha=True, double=True, sss=.08)
    M['leaf_core'] = make_material('leaf_core', None, None, .9, color=(.05, .13, .08, 1))
    M['timber'] = make_material('timber', TEX_SM / 'wood_furn_diff.webp', TEX_SM / 'wood_furn_nor.webp', .85, nstr=1.0)
    M['timber_dark'] = make_material('timber_dark', TEX_SM / 'wood_beam_diff.webp', TEX_SM / 'wood_beam_nor.webp', .9, nstr=1.0)
    M['rope'] = make_material('rope', TEX_SM / 'burlap_diff.webp', TEX_SM / 'burlap_nor.webp', .95, color=(.9, .78, .55, 1), vcol=False)
    M['iron'] = make_material('iron', None, None, .55, color=(.09, .09, .1, 1), vcol=False, metallic=.8)
    M['endgrain'] = make_material('endgrain', TEX_SM / 'endgrain_diff.webp', None, .9, vcol=False)
    M['glow'] = make_material('glow', None, None, .4, color=(1, .7, .35, 1), vcol=False, emission=((1, .62, .25, 1), 6.0))
    M['water'] = make_material('water', None, T('water_nor.webp'), .04, color=(.07, .24, .27, 1), vcol=True, blend=True, nstr=.7)
    M['foam'] = make_material('foam', T('foam_diff.webp'), None, .55, vcol=True, blend=True, alpha=True)
    M['mist'] = make_material('mist', T('leaf_atlas.webp'), None, 1, vcol=True, alpha=True, blend=True, double=True)
    # 목수일은 kit.Prop 으로 만든다 — 이름 → (색, 거칠기, 금속, 텍스처 반복 m)와 재질 캐시를 우리 재질로 바꿔 둔다
    for k, (col, tile) in {'timber': ((.5, .36, .24), 1.5), 'timber_dark': ((.36, .27, .2), 1.8), 'iron_band': ((.09, .09, .1), 1.4), 'rope_m': ((.55, .45, .3), .8),
                           'glow_m': ((1, .7, .35), 1.0), 'rock_m': ((.4, .4, .4), 1.6)}.items():
        kit.MATERIALS[k] = (col, .8, 0, tile)
    kit._mat_cache.update({'timber': M['timber'], 'timber_dark': M['timber_dark'], 'iron_band': M['iron'], 'rope_m': M['rope'], 'glow_m': M['glow'], 'rock_m': M['rock']})
    return M

FOLIAGE_OAK = (0, 0, 1, 1, 2); FOLIAGE_GOLD = (2, 1, 0, 0)
HUES = [(1.0, 1.06, 1.0), (1.08, 1.1, .92), (.94, 1.06, 1.06), (1.1, 1.12, .9)]

# ---------------------------------------------------------------- 나무
def tree(name, P, seed):
    rng = Random(seed); fm = FMesh(name)
    H, R0 = P['height'], P['radius']; bark = P['bark']; sides = P.get('sides', 18)
    lt = H * P['trunk_frac']
    lean = Vector(P.get('lean', (0, 1, 0)))
    raw = curve_points((0, -.12, 0), lean, lt, 44, rng, bend=P.get('bend', .5), wobble=P.get('wobble', .25), up_bias=.12)
    idx = sorted(set(int(round(43 * (i / 17) ** 1.55)) for i in range(18)) | {43})
    path = [raw[i] for i in idx]; ts = [i / 43 for i in idx]
    radii = [R0 * (1 - P.get('taper', .55) * t) ** 1.05 + .05 for t in ts]
    nb = P.get('buttress', 6); fl = P.get('flare', 1.1); ph = rng.uniform(0, 6.28)
    def buttress(a, i, t):
        h = t * lt; return 1 + fl * math.exp(-h / (R0 * 1.4 + .4)) * (.5 + .5 * math.cos(nb * a + ph + h * .35))
    bark_tube(fm, bark, path, radii, sides, tile=P.get('btile', 1.6), flute=P.get('flute', .07), lobes=nb + 2, rng=rng, buttress=buttress, rough=.035)
    # 뿌리 (줄기 아래에서 바깥으로 뻗어 땅속으로)
    for j in range(P.get('roots', 5)):
        a = ph + (j + rng.uniform(-.25, .25)) * 2 * math.pi / P.get('roots', 5)
        d0 = Vector((math.cos(a), -.18, math.sin(a))); st = Vector((math.cos(a) * R0 * .55, R0 * .75 + .2, math.sin(a) * R0 * .55))
        L = R0 * rng.uniform(2.2, 3.4) * P.get('root_len', 1)
        pts = curve_points(st, d0 + Vector((0, .1, 0)), L, 9, rng, bend=.6, wobble=.3)
        pts = [(x, max(-.28, y - (i / 9) ** 1.6 * (st.y + .12)), z) for i, (x, y, z) in enumerate(pts)]
        rr = [R0 * .52 * (1 - i / 9) ** .62 + .04 for i in range(10)]
        bark_tube(fm, bark, pts, rr, 9, tile=1.3, flute=.1, lobes=4, rng=rng)
        if j % 2 == 0:   # 뿌리 위 이끼 덩이
            for q in (2, 4, 6):
                x, y, z = pts[q]; sz = rng.uniform(.6, 1.2) * (1 - q / 12) * P.get('moss', 1)
                card(fm, 'foliage', Vector((x, y + rr[q] * .7, z)) - Vector((rng.uniform(-1, 1), 0, rng.uniform(-1, 1))) * sz * .3, norm((rng.uniform(-1, 1), .0, rng.uniform(-1, 1))), Vector((0, 1, 0)), 14, sz, 1.0,
                     (.5, .66, .42, 1), nrm=Vector((0, 1, 0)))
    # 가지: 줄기 위쪽에서 시작해 재귀로 갈라진다
    tips = []; mids = []
    def grow(p0, d0, length, r0, depth):
        steps = 6 if depth == 0 else 4
        pts = curve_points(p0, d0, length, steps, rng, bend=.55, gravity=P.get('droop', .2) * (depth + 1) * .5, wobble=.3, up_bias=P.get('up', .25) * (1 if depth == 0 else .5))
        rr = [max(.022, r0 * (1 - i / steps * .86) ** 1.0) for i in range(steps + 1)]
        bark_tube(fm, bark, pts, rr, 10 if depth == 0 else 6, tile=1.4, flute=.05, lobes=5, rng=rng, cap_end=True)
        mids.append(Vector(pts[steps // 2 + 1])); tips.append(Vector(pts[-1]))
        if depth < P.get('depth', 2):
            for c in range(P.get('children', 3) if depth == 0 else 2):
                k = rng.randrange(steps // 2, steps)
                a = rng.uniform(0, 6.28); dv = norm(Vector((math.cos(a), rng.uniform(.0, .6), math.sin(a))) * .9 + norm(Vector(pts[k + 1 if k + 1 <= steps else k]) - Vector(pts[k - 1])) * 1.0)
                grow(pts[k], dv, length * rng.uniform(.5, .72), rr[k] * .62, depth + 1)
    n_main = P.get('limbs', 7); top = path[-1]
    for j in range(n_main):
        a = j * 2.39996 + rng.uniform(-.3, .3)
        k = len(path) - 1 - (j % 4)
        y_t = lerp(.55, 1.0, j / max(1, n_main - 1))
        base = Vector(path[max(k, int(len(path) * .64))])
        elev = rng.uniform(.55, 1.25) if P.get('habit', 'oak') != 'pine' else rng.uniform(.0, .35)
        d0 = norm(Vector((math.cos(a), elev, math.sin(a))))
        grow(base, d0, P['spread'] * rng.uniform(.62, 1.0), radii[max(k, int(len(path) * .64))] * .6, 0)
    # 수관 중심·반경 (노멀 전이와 AO 용)
    pts_all = tips + mids or [Vector(path[-1])]; cx = sum(v.x for v in pts_all) / len(pts_all); cz = sum(v.z for v in pts_all) / len(pts_all)
    ys = [v.y for v in pts_all]; cy = (min(ys) + max(ys)) / 2
    crown_c = Vector((cx, cy, cz)); crown_r = (max(abs(v.x - cx) for v in pts_all) + P['clump'], (max(ys) - min(ys)) / 2 + P['clump'], max(abs(v.z - cz) for v in pts_all) + P['clump'])
    habit = P.get('habit', 'oak')
    cells = P['cells']
    if habit in ('oak', 'birch', 'pine'):
        for i in range(P.get('shell', 14)):   # 실루엣을 채우는 바깥 덩어리 (가지 끝만으로는 수관이 성기다)
            d = unit_random(rng); d.y = abs(d.y) * .9 + .1
            pos = crown_c + Vector((d.x * crown_r[0] * .72, d.y * crown_r[1] * .85 - crown_r[1] * .0, d.z * crown_r[2] * .72))
            clump(fm, 'foliage', pos, P['clump'] * .95, P['cards'], cells, P['card_size'], crown_c, crown_r, rng, HUES[i % 4], droop=P.get('card_droop', 0), up_bias=.4, flatten=.78)
        centers = tips + (mids if P.get('mids') else []) + [Vector(top) + Vector((0, 1.0, 0))]
        for i, c in enumerate(centers):
            hue = HUES[i % 4]
            clump(fm, 'foliage', c + Vector((0, P['clump'] * .35, 0)), P['clump'], P['cards'], cells, P['card_size'], crown_c, crown_r, rng, hue, droop=P.get('card_droop', 0), up_bias=.35, flatten=.78)
            if i % 3 == 0: core_shell(fm, 'leaf_core', c + Vector((0, P['clump'] * .1, 0)), (P['clump'] * .6, P['clump'] * .4, P['clump'] * .6), rng, hue, 1, .25, crown_c, crown_r)
    if habit == 'willow':
        for i, c in enumerate(tips):
            clump(fm, 'foliage', c + Vector((0, .5, 0)), P['clump'], P['cards'], cells, P['card_size'], crown_c, crown_r, rng, HUES[i % 4], droop=.0, up_bias=.45, flatten=.6)
            if i % 3 == 0: core_shell(fm, 'leaf_core', c, (P['clump'] * .7, P['clump'] * .4, P['clump'] * .7), rng, HUES[i % 4], 1, .2, crown_c, crown_r)
            for s in range(P.get('strands', 4)):   # 늘어진 가지(버들)
                a = rng.uniform(0, 6.28); r = rng.uniform(.2, P['clump'] * 1.1); L = rng.uniform(1.8, 3.2)
                b = c + Vector((math.cos(a) * r, -.1, math.sin(a) * r)) - Vector((0, L, 0))
                pn = norm(Vector((math.cos(a + 1.57), 0, math.sin(a + 1.57))))
                card(fm, 'foliage', b, Vector((0, 1, 0)), pn, 4 + (s % 2), L, .55, (lerp(.7, 1, rng.random()), lerp(.78, 1.05, rng.random()), .7, 1), nrm=norm(Vector((math.cos(a), .3, math.sin(a)))))
    if habit == 'cedar':
        T = P.get('tiers', 13)
        for t in range(T):
            f = t / (T - 1); y = lerp(P['crown_y0'], H * .98, f); reach = P['spread'] * (1 - f) ** .85 * .95 + .35
            n = int(lerp(11, 5, f))
            for k in range(n):
                a = k * 2 * math.pi / n + t * .8 + rng.uniform(-.2, .2)
                up = norm(Vector((math.cos(a), -.3 + .15 * f, math.sin(a))))
                base = Vector((math.cos(a) * .15, y, math.sin(a) * .15))
                n0 = norm(Vector((rng.uniform(-.3, .3), 1, rng.uniform(-.3, .3))))
                n0 = norm(n0 - up * n0.dot(up))
                ao = lerp(.62, 1.12, f) * rng.uniform(.9, 1.08)
                for sc, ao2 in ((1.0, 1.0), (.62, .82)):
                    card(fm, 'foliage', base + up * reach * (1 - sc) * .1, up, n0, 6, reach * 1.35 * sc, 1.0, (ao * ao2 * .95, ao * ao2, ao * ao2 * .98, 1), nrm=norm(up * .5 + Vector((0, .75, 0))))
        core_shell(fm, 'leaf_core', Vector((0, H * .46, 0)), (P['spread'] * .26, H * .36, P['spread'] * .26), rng, (.9, 1, .95), 2, .12, Vector((0, H * .5, 0)), (P['spread'], H * .5, P['spread']))
    if P.get('vines'):   # 고목: 가지에서 늘어진 덩굴
        for c in tips[::2]:
            a = rng.uniform(0, 6.28); L = rng.uniform(2.0, 4.2)
            card(fm, 'foliage', c - Vector((0, L, 0)), Vector((0, 1, 0)), Vector((math.cos(a), 0, math.sin(a))), 13, L, .8, (.9, 1.02, .85, 1), nrm=Vector((0, .6, 0)))
    return fm

TREES = {
    'oak_canopy': (dict(height=8.5, radius=.46, trunk_frac=.58, spread=2.0, clump=1.3, cards=15, card_size=(1.3, 1.9), cells=FOLIAGE_OAK, bark='bark_oak', limbs=7, depth=2, droop=.25, buttress=5, flare=.8, roots=5), 11),
    'silver_birch': (dict(height=9.1, radius=.26, trunk_frac=.6, spread=1.5, clump=1.0, cards=12, card_size=(1.1, 1.7), cells=(3, 3, 2), bark='birch', limbs=8, depth=2, droop=.05, up=.55, buttress=3, flare=.35, roots=3, lean=(.06, 1, .03), btile=1.2, flute=.025, taper=.7, habit='birch'), 23),
    'moon_cedar': (dict(height=10.2, radius=.5, trunk_frac=1.0, spread=3.5, clump=1, cards=1, card_size=(1, 1), cells=(6,), bark='bark_pine', limbs=0, depth=0, buttress=4, flare=.7, roots=4, taper=.8, habit='cedar', crown_y0=2.2, tiers=14, bend=.15, wobble=.08), 37),
    'stream_willow': (dict(height=7.9, radius=.5, trunk_frac=.45, spread=2.6, clump=1.2, cards=10, card_size=(1.1, 1.7), cells=(3, 3, 1), bark='bark_heart', limbs=6, depth=2, droop=.5, up=.1, buttress=4, flare=.9, roots=5, lean=(.32, 1, .1), habit='willow', strands=3, bend=.7, wobble=.4), 47),
    'ridge_pine': (dict(height=9.6, radius=.42, trunk_frac=.84, spread=2.6, clump=1.15, cards=14, card_size=(1.3, 2.0), cells=(7, 7, 7), bark='bark_pine', limbs=9, depth=1, droop=.0, up=.0, buttress=4, flare=.8, roots=4, habit='pine', taper=.7, bend=.25, children=2), 53),
    'ancient_heartwood': (dict(height=15.4, radius=1.45, trunk_frac=.66, spread=4.0, clump=2.1, cards=22, card_size=(1.8, 3.0), cells=FOLIAGE_OAK, bark='bark_heart', limbs=9, depth=2, droop=.3, buttress=7, flare=1.35, roots=8, root_len=1.6, vines=True, children=3, sides=26, btile=2.2, flute=.09, moss=1.6, bend=.35, taper=.5), 61),
}

# ---------------------------------------------------------------- 지피 식생 / 뿌리 / 통나무 / 바위
def plant_fern():
    fm = FMesh('fern_cluster'); rng = Random(71)
    for i in range(14):
        a = i * 2 * math.pi / 14 + rng.uniform(-.2, .2); up = norm(Vector((math.cos(a), rng.uniform(.55, 1.2), math.sin(a))))
        s = rng.uniform(1.15, 1.8); ao = rng.uniform(.85, 1.08)
        card(fm, 'foliage', Vector((0, .02, 0)), up, norm(up.cross(Vector((0, 1, 0))).cross(up) + Vector((0, 0, 0)) if False else Vector((-math.sin(a), 0, math.cos(a))).cross(up)), 8 + (i % 2), s, 1.0,
             (ao * .95, ao, ao * .92, 1), nrm=norm(up * .5 + Vector((0, 1, 0))), bend=.5, segs=3)
    return fm

def plant_grass():
    fm = FMesh('meadow_grass'); rng = Random(73)
    for i in range(9):
        a = i * math.pi / 4.5 + rng.uniform(-.2, .2)
        up = norm(Vector((rng.uniform(-.12, .12), 1, rng.uniform(-.12, .12)))); n0 = Vector((math.cos(a), 0, math.sin(a)))
        s = rng.uniform(.5, .85); ao = rng.uniform(.88, 1.1)
        card(fm, 'foliage', Vector((math.cos(a + 1.5) * .09, 0, math.sin(a + 1.5) * .09)), up, n0, 10 if i % 3 else 11, s, 1.15, (ao, ao, ao * .94, 1), nrm=Vector((0, 1, 0)))
    return fm

def plant_flowers():
    fm = FMesh('wildflowers'); rng = Random(79)
    for i in range(5):
        a = i * 1.26 + rng.uniform(-.2, .2); up = norm(Vector((rng.uniform(-.2, .2), 1, rng.uniform(-.2, .2)))); n0 = Vector((math.cos(a), 0, math.sin(a)))
        card(fm, 'foliage', Vector((rng.uniform(-.18, .18), 0, rng.uniform(-.18, .18))), up, n0, 12, rng.uniform(.5, .8), 1.0, (1.05, 1.05, 1.05, 1), nrm=Vector((0, 1, 0)))
    for i in range(4):
        a = i * 1.57 + .4; card(fm, 'foliage', Vector((math.cos(a) * .12, 0, math.sin(a) * .12)), Vector((0, 1, 0)), Vector((math.cos(a), 0, math.sin(a))), 10, rng.uniform(.4, .6), 1.0, (.95, .95, .9, 1), nrm=Vector((0, 1, 0)))
    return fm

def plant_bramble():
    fm = FMesh('bramble_shrub'); rng = Random(83)
    pts_all = []
    for i in range(9):
        a = i * 2 * math.pi / 9 + rng.uniform(-.2, .2)
        pts = curve_points((math.cos(a) * .1, .02, math.sin(a) * .1), (math.cos(a) * .8, 1.1, math.sin(a) * .8), rng.uniform(.9, 1.5), 6, rng, bend=.8, gravity=.9, wobble=.4)
        bark_tube(fm, 'bark_heart', pts, [.035 * (1 - j / 7) + .008 for j in range(7)], 6, tile=.7, flute=.0, rng=rng)
        pts_all += [Vector(p) for p in pts[2:]]
    for p in pts_all:
        a = rng.uniform(0, 6.28); up = norm(Vector((math.cos(a), rng.uniform(.1, .9), math.sin(a)))); ao = rng.uniform(.75, 1.08)
        card(fm, 'foliage', p, up, norm(up.cross(unit_random(rng))), (0, 1)[rng.random() < .5], rng.uniform(.4, .65), 1.0, (ao, ao, ao * .9, 1), nrm=norm(up + Vector((0, .6, 0))))
    return fm

def exposed_roots():
    fm = FMesh('exposed_roots'); rng = Random(89)
    for j in range(4):
        a = j * 1.6 + rng.uniform(-.2, .2); pts = curve_points((0, -.1, 0), (math.cos(a), .45, math.sin(a)), rng.uniform(1.4, 1.9), 8, rng, bend=.7, wobble=.35)
        pts = [(x, max(-.15, y - (i / 8) ** 1.8 * .9), z) for i, (x, y, z) in enumerate(pts)]
        bark_tube(fm, 'bark_heart', pts, [.2 * (1 - i / 8) ** .9 + .03 for i in range(9)], 9, tile=1.0, flute=.08, rng=rng)
        x, y, z = pts[3]; card(fm, 'foliage', Vector((x, y + .1, z)), norm(Vector((math.cos(a + 1), 0, math.sin(a + 1)))), Vector((0, 1, 0)), 14, .6, 1.0, (.5, .66, .42, 1), nrm=Vector((0, 1, 0)))
    return fm

def fallen_log():
    fm = FMesh('fallen_log'); rng = Random(97)
    pts = [(x, .42 + .03 * math.sin(x * 1.3), .0) for x in np.linspace(-1.9, 1.9, 9)]
    bark_tube(fm, 'bark_oak', [(float(x), y, z) for x, y, z in pts], [.46 - .03 * abs(i - 4) * .1 + rng.uniform(-.012, .012) for i in range(9)], 14, tile=1.4, flute=.07, rng=rng, cap_end=False)
    for sgn, x in ((-1, -1.9), (1, 1.9)):   # 잘린 단면
        n = 14; vs = [(x, .42 + .03 * math.sin(x * 1.3), 0)]; uv = [(.5, .5)]; fs = []
        for k in range(n + 1):
            a = k * 2 * math.pi / n; vs.append((x, .42 + .03 * math.sin(x * 1.3) + math.cos(a) * .44, math.sin(a) * .44)); uv.append((.5 + math.cos(a) * .5, .5 + math.sin(a) * .5))
        for k in range(n): fs.append((0, k + 1, k + 2) if sgn > 0 else (0, k + 2, k + 1))
        fm.add('endgrain', vs, fs, uv, [(1, 1, 1, 1)] * len(vs), [(sgn, 0, 0)] * len(vs))
    for x in (-1.3, -.4, .6, 1.4):
        card(fm, 'foliage', Vector((x, .88, rng.uniform(-.15, .15))), norm((rng.uniform(-1, 1), 0, rng.uniform(-1, 1))), Vector((0, 1, 0)), 14, rng.uniform(.5, .85), 1.0, (.5, .68, .42, 1), nrm=Vector((0, 1, 0)))
    return fm

def rock_pile(name, specs, seed, moss=.7, tile=1.5, mat='rock', fm=None):
    """자연스러운 암석: 한 덩어리를 잡고 높이를 지층 단차로 깎고(층 사이 어두운 균열), 윗면은 이끼 정점색 + 이끼 카드."""
    fm = fm or FMesh(name); rng = Random(seed)
    for spec in specs:
        (x, z, w, h, d, layers, yaw), y_off = spec[:7], (spec[7] if len(spec) > 7 else 0.0)
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3 if w > 1.1 else 2, radius=1.0)
        ph = rng.uniform(0, 6.28); k_st = max(2, layers) * 1.15
        for v in bm.verts:
            n = (math.sin(v.co.x * 3.1 + ph) + math.sin(v.co.z * 2.7 + ph * 1.3) + .7 * math.sin((v.co.x + v.co.y * 2) * 5.3 + ph) + .4 * math.sin(v.co.z * 9 + v.co.x * 7)) / 3.1
            k = 1 + .26 * n
            y0 = v.co.y * (.55 if v.co.y > 0 else .35)
            t = (y0 + .55) * k_st; fl = math.floor(t); fr = t - fl
            ys = (fl + sstep(.2, .8, fr)) / k_st - .55                    # 층마다 계단 모양으로 눌린다
            ledge = 1 + .07 * (fr - .5) * (1 if v.co.y > -.3 else 0)          # 층 가장자리가 튀어나옴
            v.co = Vector((v.co.x * w * k * ledge, ys * h * 1.6, v.co.z * d * k * ledge))
        cy, sn = math.cos(yaw), math.sin(yaw)
        verts, faces, uvs, cols, nr = [], [], [], [], []
        for f in bm.faces:
            pts = [Vector((v.co.x * cy - v.co.z * sn, v.co.y + h * .5 - .1 + y_off, v.co.x * sn + v.co.z * cy)) + Vector((x, 0, z)) for v in f.verts]
            fn = norm((pts[1] - pts[0]).cross(pts[2] - pts[0]))
            ax = max(range(3), key=lambda i: abs(fn[i])); a_, b_ = {0: (2, 1), 1: (0, 2), 2: (0, 1)}[ax]; base = len(verts)
            for p in pts:
                verts.append(tuple(p)); uvs.append((p[a_] / tile, p[b_] / tile))
                m = sstep(.5, .92, fn.y) * moss; crev = sstep(.0, .18, abs((p.y * k_st / (h * 1.6) + .55 * k_st) % 1 - .12)) * .25 + .75; dirt = sstep(.5, -.1, p.y) * .3
                c = crev * (1 - dirt)
                cols.append((lerp(1, .5, m) * c, lerp(1, .98, m) * c, lerp(1, .42, m) * c, 1)); nr.append(tuple(fn))
            faces.append((base, base + 1, base + 2))
        bm.free(); fm.add(mat, verts, faces, uvs, cols, nr)
        for q in range(int(2 + moss * 3)):
            a = rng.uniform(0, 6.28); r = rng.uniform(0, w * .55)
            card(fm, 'foliage', Vector((x + math.cos(a) * r, h * .8 + y_off, z + math.sin(a) * r)), norm(Vector((rng.uniform(-1, 1), 0, rng.uniform(-1, 1)))), Vector((0, 1, 0)), 14, rng.uniform(.4, .8) * w * .5, 1.0, (.5, .66, .42, 1), nrm=Vector((0, 1, 0)))
    return fm

def boulders():
    return rock_pile('mossy_boulders', [(-.45, .0, .85, .75, .75, 3, .3), (.7, .2, .6, .5, .55, 2, 1.1), (.0, -.7, .4, .35, .4, 2, 2.0)], 101)

def cliff_strata():
    return rock_pile('cliff_strata', [(-1.3, 0, 1.2, 1.1, 1.0, 4, .1), (.9, -.2, 1.35, 1.5, 1.0, 5, .5), (.1, .8, .9, .8, .7, 3, 1.3)], 107, moss=.55, tile=1.8)

# ---------------------------------------------------------------- 다리 (kit.Prop 의 베벨 박스 + 통나무 보 + 밧줄 난간)
def footbridge(parent, collection, materials):
    p = kit.Prop('footbridge', seed=131); rng = p.rng
    z0, z1 = -2.95, 2.95; arch = lambda z: .13 + .24 * math.cos(z / 2.95 * math.pi / 2)
    n = 22
    for i in range(n):                                               # 판자: 길이·두께·기울기·색이 제각각, 이음새 틈
        z = z0 + (i + .5) * (z1 - z0) / n; y = arch(z)
        p.box((2.78 + rng.uniform(-.1, .1), .1 + rng.uniform(0, .03), .245 + rng.uniform(-.02, .02)), pos=(rng.uniform(-.03, .03), y - .05, z),
              rot=(rng.uniform(-2.5, 2.5), rng.uniform(-1.4, 1.4), rng.uniform(-1.5, 1.5)), mat='timber' if i % 5 else 'timber_dark', bevel=.02, jitter=.011, grain='x')
    fm = FMesh('footbridge_logs'); r2 = Random(133)
    for side in (-1, 1):
        x = side * 1.2
        pts = [(x, .02 + .25 * math.cos(z / 2.95 * math.pi / 2) - .14, z) for z in np.linspace(-3.05, 3.05, 9)]
        bark_tube(fm, 'bark_oak', pts, [.15 + r2.uniform(-.01, .01) for _ in pts], 10, tile=1.2, flute=.07, rng=r2, cap_end=False)   # 통나무 보
        posts = [-2.7, -1.35, 0.0, 1.35, 2.7]
        for z in posts:
            y = arch(z)
            pp = [(x * 1.07, y - .05, z), (x * 1.07, y + .55, z + r2.uniform(-.01, .01)), (x * 1.07, y + 1.1, z)]
            bark_tube(fm, 'bark_oak', pp, [.1, .092, .075], 8, tile=.9, flute=.05, rng=r2)
            p.torus(.085, .018, (x * 1.07, y + .62, z), mat='iron_band', segs=10, rsegs=4)
        for lvl, dy in ((0.95, .0), (0.58, .0)):                      # 밧줄 난간: 처지는 곡선
            for a_, b_ in zip(posts, posts[1:]):
                pts = [(x * 1.07, arch(a_ + (b_ - a_) * t) + lvl - .1 * math.sin(math.pi * t) - .0, a_ + (b_ - a_) * t) for t in np.linspace(0, 1, 6)]
                bark_tube(fm, 'rope', pts, [.022] * 6, 6, tile=.35, flute=.0, rng=r2, cap_end=False)
        for z in (-2.7, 2.7):                                         # 등불 걸이 + 등 (다리 안쪽으로)
            y = arch(z); sg = 1 if z > 0 else -1
            p.box((.05, .05, .32), (x * 1.07, y + 1.06, z - sg * .16), mat='iron_band', bevel=0)
            p.box((.16, .22, .16), (x * 1.07, y + .88, z - sg * .3), mat='glow_m', bevel=.02)
    root = p.build(parent, collection); fm.build(root, collection, materials)
    # 다리 옆 암석 받침
    rk = rock_pile('footbridge_stones', [(-1.1, -2.9, .55, .4, .5, 2, .4), (1.15, -2.95, .5, .36, .48, 2, 1.2), (-1.12, 2.92, .55, .4, .5, 2, 2.0), (1.1, 2.95, .5, .36, .48, 2, .3)], 137, moss=.5)
    rk.build(root, collection, materials)
    return root

PREFABS = {**{k: (lambda k=k: tree(k, *TREES[k])) for k in TREES}, 'fern_cluster': plant_fern, 'meadow_grass': plant_grass, 'wildflowers': plant_flowers, 'bramble_shrub': plant_bramble,
           'exposed_roots': exposed_roots, 'fallen_log': fallen_log, 'mossy_boulders': boulders, 'cliff_strata': cliff_strata}
