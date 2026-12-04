"""달그림자 숲 v3 프리팹 — 동굴 입구 · 유적 기둥 · 달의 제단 · 신전 문턱 · 돌계단 · 달빛버섯 · 수정 · 울타리 · 표지판.

1단계 프리팹과 같은 이름·원점·크기(그리고 terrain.js 발자국)를 지켜 게임 충돌·상호작용이 그대로 맞게 한다.
과장된 콘셉트가 아니라 게임 카메라 거리에서 실루엣이 읽히는 정도의 디테일: 베벨 석재 블록, 깨진 단면, 이끼·덩굴 카드, 은은한 발광.
"""
import math
from random import Random

import bpy
import kit
import moonshade_v2 as v2
from mathutils import Vector
from moonshade_fm import FMesh, bark_tube, card, curve_points, lerp, norm, unit_random

def make_materials():
    M = v2.make_materials(); T = lambda n: v2.TEX / n
    M['ruin'] = v2.make_material('ruin', T('rock_lichen_diff.webp'), T('rock_lichen_nor.webp'), .9, nstr=1.3)
    M['crystal'] = v2.make_material('crystal', None, None, .12, color=(.16, .42, .52, 1), emission=((.3, .82, .95, 1), .22))
    M['lumen'] = v2.make_material('lumen', None, None, .45, color=(.30, .62, .58, 1), emission=((.38, .92, .82, 1), .2))
    M['stem'] = v2.make_material('stem', None, None, .7, color=(.78, .8, .7, 1))
    M['cave_dark'] = v2.make_material('cave_dark', T('rock_diff.webp'), None, .95)
    for k, (col, tile, key) in {'ruin_m': ((.5, .5, .48), 1.4, 'ruin'), 'crystal_m': ((.3, .7, .85), 1.0, 'crystal'), 'lumen_m': ((.5, .9, .85), 1.0, 'lumen'),
                                'stem_m': ((.78, .8, .7), 1.0, 'stem')}.items():
        kit.MATERIALS[k] = (col, .8, 0, tile); kit._mat_cache[k] = M[key]
    return M

def mossy(fm, rng, pts, size=(.35, .7), tint=(.5, .66, .42, 1)):
    for p in pts:
        card(fm, 'foliage', Vector(p), norm(Vector((rng.uniform(-1, 1), 0, rng.uniform(-1, 1)))), Vector((0, 1, 0)), 14, rng.uniform(*size), 1.0, tint, nrm=Vector((0, 1, 0)))

def vines(fm, rng, top, n, length=(1.0, 2.0), spread=1.0, face=(0, 0, 1)):
    f = Vector(face)
    for _ in range(n):
        L = rng.uniform(*length); base = Vector(top) + Vector((rng.uniform(-spread, spread), 0, 0)) - Vector((0, L, 0)) + f * .04
        card(fm, 'foliage', base, Vector((0, 1, 0)), f, 13, L, .7, (.85, .98, .82, 1), nrm=norm(f + Vector((0, .5, 0))))

def ferns(fm, rng, pts):
    for p in pts:
        for i in range(5):
            a = i * 1.25 + rng.uniform(-.3, .3); up = norm(Vector((math.cos(a), rng.uniform(.6, 1.1), math.sin(a))))
            card(fm, 'foliage', Vector(p), up, Vector((-math.sin(a), 0, math.cos(a))).cross(up), 8 + i % 2, rng.uniform(.7, 1.1), 1.0, (.9, 1, .88, 1), nrm=norm(up * .5 + Vector((0, 1, 0))), bend=.45, segs=2)

def broken_cap(p, pos, r, rng):
    """깨진 단면: 위가 들쭉날쭉한 납작 덩어리"""
    p.blob(r, pos=pos, mat='ruin_m', scale=(1, .32, 1), jitter=.35, subdiv=1)

# ---------------------------------------------------------------- 유적 기둥 (발자국 1.27×1.19, 높이 ~2.3)
def ruined_column():
    p = kit.Prop('ruined_column', seed=301); fm = FMesh('ruined_column_parts'); rng = Random(301)
    p.box((1.15, .2, 1.08), pos=(0, .1, 0), mat='ruin_m', bevel=.035, jitter=.012)
    p.box((.92, .18, .86), pos=(0, .29, 0), mat='ruin_m', bevel=.03, jitter=.01)
    H = 1.95
    path = [(0, .36, 0), (0, .9, .0), (0.01, 1.4, 0), (.02, H, .01)]
    bark_tube(fm, 'ruin', path, [.33, .315, .3, .29], 16, tile=1.4, flute=.06, lobes=12, rng=rng, cap_end=False)
    p.box((.78, .1, .78), pos=(0, .4, 0), mat='ruin_m', bevel=.02)                       # 기둥 받침 띠
    broken_cap(p, (0.02, H, 0.01), .34, rng)
    p.box((.36, .3, .3), pos=(.12, H + .16, -.05), rot=(12, 20, 18), mat='ruin_m', bevel=.03, jitter=.03)   # 남은 조각
    bark_tube(fm, 'ruin', [(.45, .22, .5), (1.0, .2, .2)], [.24, .23], 12, tile=1.2, flute=.06, lobes=12, rng=rng, cap_end=False)   # 쓰러진 기둥 토막
    for q in range(5): p.blob(rng.uniform(.06, .13), pos=(rng.uniform(-.7, .9), .05, rng.uniform(-.6, .65)), mat='ruin_m', jitter=.35)
    mossy(fm, rng, [(.2, .42, .2), (-.3, .3, -.3), (.05, H + .1, 0), (.7, .32, .45)])
    vines(fm, rng, (0, H - .05, .32), 3, (.7, 1.4), .2)
    root = p.build(None, None); fm.build(root, bpy.context.scene.collection, MATS)
    return root

# ---------------------------------------------------------------- 달의 제단 (발자국 3.19×2.28)
def lunar_altar():
    p = kit.Prop('lunar_altar', seed=311); fm = FMesh('lunar_altar_parts'); rng = Random(311)
    for i, (w, h, d, y) in enumerate(((3.05, .28, 2.15, .14), (2.35, .26, 1.6, .41))):   # 2단 단
        n = 4 if i == 0 else 3
        for k in range(n):   # 블록을 이어 붙여 줄눈과 어긋남이 보이게
            bw = w / n
            p.box((bw - .03, h, d), pos=(-w / 2 + bw * (k + .5), y, rng.uniform(-.02, .02)), rot=(0, rng.uniform(-1.5, 1.5), 0), mat='ruin_m', bevel=.03, jitter=.01)
    p.box((1.45, .72, .78), pos=(0, .9, -.18), mat='ruin_m', bevel=.04, jitter=.01)
    p.box((1.72, .14, .95), pos=(0, 1.32, -.18), mat='ruin_m', bevel=.03)
    pts = [(math.cos(math.radians(a)) * .3, math.sin(math.radians(a)) * .3) for a in range(-80, 81, 16)] + [(math.cos(math.radians(a)) * .23 - .13, math.sin(math.radians(a)) * .23) for a in range(80, -81, -16)]
    p.prism(pts, .012, pos=(0, 1.395, -.18), mat='lumen_m', plane='xz', bevel=0)          # 상판의 초승달 상감 (은은한 발광)
    p.torus(.42, .012, pos=(0, 1.395, -.18), axis='y', mat='lumen_m', segs=28, rsegs=4)
    p.box((.9, .5, .04), pos=(0, .95, .23), mat='ruin_m', bevel=.01)                      # 앞면 비문 판
    for k in range(5): p.box((.08, .05, .015), pos=(-.3 + k * .15, .95 + (k % 2) * .08, .26), mat='lumen_m', bevel=0)
    for sx, hh in ((-1, 1.25), (1, .75)):                                                 # 뒤 모서리 부러진 작은 기둥
        bark_tube(fm, 'ruin', [(sx * 1.25, .5, -.6), (sx * 1.25, .5 + hh, -.6)], [.17, .155], 12, tile=1.0, flute=.06, lobes=10, rng=rng, cap_end=False)
        broken_cap(p, (sx * 1.25, .5 + hh, -.6), .17, rng)
    p.lathe([(0, 0), (.16, 0), (.2, .07), (.19, .09)], pos=(.55, 1.39, -.15), mat='iron_band', segs=12)   # 공물 그릇
    p.box((.12, .2, .12), pos=(-.6, 1.49, -.1), mat='stem_m', bevel=.01); p.box((.05, .06, .05), pos=(-.6, 1.62, -.1), mat='glow_m', bevel=0)   # 초
    mossy(fm, rng, [(-1.1, .3, .7), (1.0, .3, .8), (.2, .56, .55), (-.7, 1.4, -.4), (1.3, .3, -.8)])
    vines(fm, rng, (1.25, 1.2, -.42), 2, (.5, .9), .1)
    root = p.build(None, None); fm.build(root, bpy.context.scene.collection, MATS)
    return root

# ---------------------------------------------------------------- 신전 문턱 (기둥 ±2.06, 1.30×1.55, 높이 4.1, 아치 정상 ~5.9)
def temple_threshold():
    p = kit.Prop('temple_threshold', seed=321); fm = FMesh('temple_threshold_parts'); rng = Random(321)
    for sx in (-1, 1):
        x = sx * 2.06
        p.box((1.5, .38, 1.6), pos=(x, .19, 0), mat='ruin_m', bevel=.04, jitter=.012)
        p.box((1.22, .26, 1.34), pos=(x, .51, 0), mat='ruin_m', bevel=.035)
        h0 = .64
        for k in range(5):                                                                 # 쌓은 기둥 돌 (조금씩 어긋남)
            hh = .62
            p.box((1.0 + rng.uniform(-.03, .03), hh - .02, 1.08 + rng.uniform(-.03, .03)), pos=(x + rng.uniform(-.02, .02), h0 + hh * (k + .5), rng.uniform(-.02, .02)),
                  rot=(0, rng.uniform(-2, 2), 0), mat='ruin_m', bevel=.035, jitter=.012)
        top = h0 + 5 * .62
        p.box((1.08, .08, 1.16), pos=(x, h0 + 1.55, 0), mat='ruin_m', bevel=.01)          # 새긴 띠
        p.box((1.42, .32, 1.44), pos=(x, top + .16, 0), mat='ruin_m', bevel=.04)           # 주두
        mossy(fm, rng, [(x, top + .34, 0), (x + .4, .4, .5)], (.5, .8))
        p.box((.9, 1.1, .5), pos=(sx * 3.3, .55, -.2), rot=(0, sx * 6, sx * 4), mat='ruin_m', bevel=.04, jitter=.02)   # 이어지던 벽의 남은 부분
        broken_cap(p, (sx * 3.3, 1.1, -.2), .45, rng)
    # 아치: 쐐기돌 11개 중 하나는 빠져 바닥에 떨어져 있다
    spring = .64 + 5 * .62 + .32; R = 2.06; n = 11
    for k in range(n):
        if k == 8:
            p.box((.62, .5, 1.0), pos=(1.0, .25, 1.25), rot=(18, 40, 70), mat='ruin_m', bevel=.04, jitter=.02); continue
        a = math.pi * (k + .5) / n
        p.box((.66, .56, 1.0), pos=(-math.cos(a) * R, spring + math.sin(a) * R * .82, 0), rot=(0, 0, math.degrees(a) - 90), mat='ruin_m', bevel=.035, jitter=.012)
    p.prism([(math.cos(math.radians(t)) * .26, math.sin(math.radians(t)) * .26) for t in range(-80, 81, 16)] + [(math.cos(math.radians(t)) * .2 - .11, math.sin(math.radians(t)) * .2) for t in range(80, -81, -16)],
            .03, pos=(0, spring + R * .82, .52), mat='lumen_m', bevel=0)                    # 쐐기돌의 초승달 문장
    for k in range(2):                                                                     # 문턱 앞 낮은 계단 2단
        p.box((4.2 - k * .5, .14, .55), pos=(0, .07 + k * .14, .95 - k * .45), mat='ruin_m', bevel=.03, jitter=.012)
    for q in range(8): p.blob(rng.uniform(.08, .2), pos=(rng.uniform(-3.4, 3.4), .06, rng.uniform(.4, 1.3)), mat='ruin_m', jitter=.35)
    vines(fm, rng, (0, spring + R * .78, .5), 5, (1.0, 2.4), 1.6)
    vines(fm, rng, (-2.06, spring, .56), 2, (1.4, 2.6), .3)
    ferns(fm, rng, [(-2.9, .02, .9), (2.8, .02, .8)])
    root = p.build(None, None); fm.build(root, bpy.context.scene.collection, MATS)
    return root

# ---------------------------------------------------------------- 돌계단 (z +1.86 → −1.76 으로 1.755 m 오름. 배치 배율이 높이·길이를 맞춘다)
def stone_steps():
    p = kit.Prop('stone_steps', seed=331); fm = FMesh('stone_steps_parts'); rng = Random(331)
    N = 7; z0, z1, H = 1.86, -1.76, 1.755
    for k in range(N):
        y = (k + 1) * H / N; za, zb = z0 + (z1 - z0) * k / N, z0 + (z1 - z0) * (k + 1) / N
        cuts = sorted(rng.uniform(-.5, .5) for _ in range(rng.choice((1, 2)))); edges = [-1.3] + cuts + [1.3]
        for a, b in zip(edges, edges[1:]):
            p.box((b - a - .04, y + .1, abs(zb - za) + .06), pos=((a + b) / 2, (y - .1) / 2, (za + zb) / 2 + .02),
                  rot=(rng.uniform(-1.2, 1.2), rng.uniform(-1.5, 1.5), rng.uniform(-1.2, 1.2)), mat='ruin_m', bevel=.035, jitter=.012)
        if k % 2 == 0: mossy(fm, rng, [(rng.choice((-1.1, 1.1)), y + .02, (za + zb) / 2)], (.3, .55))
    v2.rock_pile('x', [(-1.55, 1.2, .5, .6, .6, 2, .3), (1.6, .9, .55, .7, .6, 2, 1.1), (-1.6, -1.0, .5, 1.0, .5, 2, 2.0, 1.0), (1.55, -1.2, .5, 1.1, .55, 3, .7, 1.0)], 333, moss=.8, mat='ruin', fm=fm)
    root = p.build(None, None); fm.build(root, bpy.context.scene.collection, MATS)
    return root

# ---------------------------------------------------------------- 달빛버섯 (퀘스트 채집 대상과 같은 프리팹)
def lumen_mushrooms():
    p = kit.Prop('lumen_mushrooms', seed=341); fm = FMesh('lumen_mushrooms_parts'); rng = Random(341)
    spots = [(0, 0, .55), (.28, .15, .4), (-.25, .2, .34), (.12, -.3, .3), (-.42, -.18, .24), (.45, -.2, .2), (-.1, .45, .22), (.55, .42, .16)]
    for x, z, h in spots:
        lean = rng.uniform(-6, 6)
        with p.at((x, 0, z), (lean, rng.uniform(0, 360), lean * .7)):
            p.lathe([(0, 0), (.045 * h / .4 + .012, 0), (.03 * h / .4 + .01, h * .85), (.038 * h / .4 + .01, h)], mat='stem_m', segs=8)
            r = .16 * h / .4 + .03
            p.lathe([(r * .25, h * .95), (r, h * .98), (r * 1.02, h * 1.04), (r * .8, h * 1.16), (r * .4, h * 1.24), (0, h * 1.26)], mat='lumen_m', segs=12)
    mossy(fm, rng, [(0, .02, 0), (-.3, .02, .3), (.35, .02, -.25)], (.4, .7))
    root = p.build(None, None); fm.build(root, bpy.context.scene.collection, MATS)
    return root

# ---------------------------------------------------------------- 수정 덩어리
def crystal_cluster():
    p = kit.Prop('crystal_cluster', seed=351); fm = FMesh('crystal_cluster_parts'); rng = Random(351)
    v2.rock_pile('x', [(0, 0, .65, .4, .5, 2, .4), (.45, .15, .35, .25, .3, 1, 1.2)], 353, moss=.6, fm=fm)
    for i, (x, z, h, tx, tz) in enumerate(((0, 0, 1.45, 4, 2), (.3, .1, 1.0, -14, 18), (-.32, .08, .95, 10, -16), (.12, -.28, .7, 20, 8), (-.15, .3, .62, -18, -6), (.55, -.1, .5, -8, 26), (-.55, -.2, .45, 22, -20))):
        with p.at((x, .25, z), (tx, rng.uniform(0, 60), tz)):
            r = .1 + h * .07
            p.lathe([(0, -.1), (r, -.05), (r, h * .78), (0, h)], mat='crystal_m', segs=6, smooth=False)
    root = p.build(None, None); fm.build(root, bpy.context.scene.collection, MATS)
    return root

# ---------------------------------------------------------------- 동굴 입구 (좌우 바위 ±2.35, 가운데 열림, 높이 ~4.7)
def vine_cave_entry():
    fm = FMesh('vine_cave_entry'); rng = Random(361)
    specs = [(-2.45, -.1, 1.05, 1.3, 1.0, 3, .3), (-2.25, -.2, .85, 1.2, .85, 3, 1.2, 1.15), (-3.1, .3, .6, .8, .6, 2, 2.0),
             (2.4, -.1, 1.1, 1.35, 1.0, 3, .9), (2.2, -.25, .9, 1.25, .85, 3, .2, 1.2), (3.15, .25, .62, .75, .6, 2, 1.7),
             (-.9, -.35, 1.2, .55, .9, 2, .5, 2.55), (.8, -.3, 1.25, .6, .9, 2, 1.4, 2.6), (0, -.55, .95, .5, .8, 2, 2.3, 3.05)]   # 좌·우 바위 덩이와 이마돌
    v2.rock_pile('x', specs, 363, moss=.95, fm=fm)
    # 입구 안쪽: 안으로 들어갈수록 어두워지는 굴 (안쪽을 향한 반원 통)
    verts, uvs, cols, faces = [], [], [], []; n, m = 10, 5
    for j in range(m + 1):
        z = -.2 - j * .45; dark = max(0.0, 1 - j / m * 1.15)
        for i in range(n + 1):
            a = math.pi * i / n; r = 1.45 - j * .08 + rng.uniform(-.06, .06)
            verts.append((-math.cos(a) * r, math.sin(a) * r * 1.55 - .05, z)); uvs.append((i / n * 2.4, z / 1.6)); cols.append((dark * .6, dark * .62, dark * .66, 1))
    for j in range(m):
        for i in range(n):
            a = j * (n + 1) + i; faces.append((a, a + n + 1, a + n + 2, a + 1))
    fm.add('cave_dark', verts, faces, uvs, cols, None)
    fm.add('cave_dark', [(-1.6, -.05, -2.45), (1.6, -.05, -2.45), (1.6, 2.4, -2.45), (-1.6, 2.4, -2.45)], [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)], [(0, 0, 0, 1)] * 4, None)
    # 굴 안의 수정·버섯이 희미하게 빛난다, 입구 위 늘어진 덩굴, 바위를 타고 내려오는 뿌리, 고사리
    root_pts = [((-1.8, 3.2, .3), (-.4, -1, .3)), ((1.6, 3.3, .2), (.5, -1, .4)), ((0, 3.5, .1), (.1, -1, .6))]
    for (st, d) in root_pts:
        pts = curve_points(st, d, 2.2, 6, rng, bend=.6, wobble=.3)
        bark_tube(fm, 'bark_heart', pts, [.09 * (1 - i / 7) + .015 for i in range(7)], 6, tile=.8, flute=.05, rng=rng)
    vines(fm, rng, (0, 2.95, .55), 7, (.9, 2.1), 1.3)
    ferns(fm, rng, [(-1.4, .02, .9), (1.5, .02, .95), (-3.2, .02, .7)])
    root = bpy_root('vine_cave_entry'); fm.build(root, bpy.context.scene.collection, MATS)
    for (x, z, h) in ((-.6, -1.2, .5), (.5, -1.5, .4), (.0, -1.9, .35)):
        k = kit.Prop('cave_crystal_%d' % len(root.children), seed=int(abs(x * 100)) + 5)
        k.lathe([(0, -.05), (.09, 0), (.09, h * .75), (0, h)], pos=(x, 0, z), mat='crystal_m', segs=6, smooth=False)
        k.build(root, None)
    return root

# ---------------------------------------------------------------- 통나무 울타리 · 이정표
def timber_fence():
    fm = FMesh('timber_fence'); rng = Random(371)
    for x in (-1.55, 0.0, 1.55):
        bark_tube(fm, 'bark_oak', [(x, -.05, 0), (x + rng.uniform(-.02, .02), 1.08, rng.uniform(-.02, .02))], [.075, .065], 8, tile=.9, flute=.06, rng=rng)
    p = kit.Prop('timber_fence_rails', seed=373)
    for y in (.45, .86):
        p.box((3.2, .09, .085), pos=(0, y + rng.uniform(-.02, .02), .06), rot=(0, 0, rng.uniform(-1.5, 1.5)), mat='timber', bevel=.015, jitter=.01, grain='x')
        for x in (-1.55, 0, 1.55): p.torus(.07, .012, (x, y, .03), mat='iron_band', segs=8, rsegs=4)
    mossy(fm, rng, [(-1.55, 1.08, 0), (1.0, .9, .06)], (.18, .3))
    root = bpy_root('timber_fence'); fm.build(root, bpy.context.scene.collection, MATS); p.build(root, None)
    return root

def old_waypost():
    fm = FMesh('old_waypost'); rng = Random(381)
    bark_tube(fm, 'bark_oak', [(-.28, -.05, 0), (-.27, 1.2, 0), (-.28, 2.3, .01)], [.1, .09, .085], 8, tile=.9, flute=.06, rng=rng)
    p = kit.Prop('old_waypost_parts', seed=383)
    p.prism([(-.05, -.12), (.6, -.12), (.72, 0), (.6, .12), (-.05, .12)], .05, pos=(-.2, 1.75, .07), mat='timber', bevel=.01)
    p.prism([(.05, -.11), (-.55, -.11), (-.66, 0), (-.55, .11), (.05, .11)][::-1], .05, pos=(-.36, 1.45, .07), rot=(0, 0, -4), mat='timber_dark', bevel=.01)
    p.box((.32, .06, .3), pos=(-.28, 2.32, 0), rot=(0, 0, 4), mat='timber_dark', bevel=.012)
    p.box((.55, .04, .04), pos=(-.02, 2.08, 0), mat='iron_band', bevel=0)
    p.box((.02, .14, .02), pos=(.2, 1.99, 0), mat='iron_band', bevel=0)
    p.box((.16, .2, .16), pos=(.2, 1.82, 0), mat='glow_m', bevel=.015)
    p.box((.2, .03, .2), pos=(.2, 1.93, 0), mat='iron_band', bevel=0); p.box((.2, .03, .2), pos=(.2, 1.71, 0), mat='iron_band', bevel=0)
    mossy(fm, rng, [(-.28, .1, .1)], (.3, .45)); ferns(fm, rng, [(-.1, .02, .25)])
    root = bpy_root('old_waypost'); fm.build(root, bpy.context.scene.collection, MATS); p.build(root, None)
    return root

import bpy
MATS = {}
def bpy_root(name):
    r = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(r); return r

PREFABS = {'ruined_column': ruined_column, 'lunar_altar': lunar_altar, 'temple_threshold': temple_threshold, 'stone_steps': stone_steps,
           'lumen_mushrooms': lumen_mushrooms, 'crystal_cluster': crystal_cluster, 'vine_cave_entry': vine_cave_entry, 'timber_fence': timber_fence, 'old_waypost': old_waypost}
