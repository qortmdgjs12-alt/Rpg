"""대장간 응대·보관 구역 소품: 선반(2 변형), 갑옷 거치대(완성/수리), 무기 진열벽, 주문 카운터, 대기 벤치, 통 3종, 상자, 장작·숯, 창, 벽 장식."""
import math
from mathutils import Vector
from kit import Prop
from props_forge import tongs, hammer_hang, ingot_stack

def dome(r, h, n=7, y0=0):
    return [(r * math.cos(math.pi / 2 * i / n), y0 + h * math.sin(math.pi / 2 * i / n)) for i in range(n + 1)][::-1][::-1]

# ---------------------------------------------------------------- 작은 소품 (선반·작업대 위)
def helmet(p, pos, ry=0, s=1.0):
    with p.at(pos, (0, ry, 0), s):
        p.lathe([(0, 0), (.09, 0), (.11, .04), (.118, .1), (.108, .17), (.07, .22), (0, .245)], mat='steel', segs=14)
        p.cyl(.125, .018, pos=(0, .012, 0), mat='iron', segs=14)
        p.box((.15, .02, .012), pos=(0, .12, .112), mat='coal', bevel=0)
        p.box((.012, .09, .02), pos=(0, .2, .02), mat='iron', bevel=.003)

def jar(p, pos, h=.2, r=.06, lid=True, mat='ceramic'):
    p.lathe([(0, 0), (r * .8, 0), (r, h * .35), (r * .95, h * .75), (r * .6, h * .92), (r * .62, h)], pos=pos, mat=mat, segs=10)
    if lid: p.cyl(r * .66, .025, pos=(pos[0], pos[1] + h + .01, pos[2]), mat='iron', segs=10)

def bottle(p, pos, h=.24, r=.04, mat='ceramic'):
    p.lathe([(0, 0), (r, 0), (r * 1.02, h * .5), (r * .55, h * .72), (r * .3, h * .82), (r * .32, h)], pos=pos, mat=mat, segs=8)

def leather_roll(p, pos, L=.3, r=.045, rot=(0, 0, 0)):
    p.cyl(r, L, pos=pos, axis='x', mat='leather', segs=10, rot=rot, cap_mat='leather')
    p.cyl(r * 1.02, .012, pos=(pos[0] - L * .25, pos[1], pos[2]), axis='x', mat='brass', segs=10, rot=rot)

def scroll(p, pos, L=.28, r=.022, rot=(0, 0, 0)):
    p.cyl(r, L, pos=pos, axis='x', mat='paper', segs=8, rot=rot, cap_mat='paper')
    p.cyl(r * .5, L + .04, pos=pos, axis='x', mat='wood_furn', segs=6, rot=rot)

def book(p, pos, ry=0, size=(.2, .05, .27), mat='leather'):
    with p.at(pos, (0, ry, 0)):
        p.box(size, pos=(0, size[1] / 2, 0), mat=mat, bevel=.006)
        p.box((size[0] * .96, size[1] * .72, size[2] * .96), pos=(.008, size[1] / 2, .004), mat='paper', bevel=0)

def candlestick(p, pos, h=.2):
    p.lathe([(0, 0), (.06, 0), (.05, .02), (.02, .05), (.018, h * .7), (.03, h * .75), (.03, h * .8), (.02, h * .82)], pos=pos, mat='brass', segs=10)
    p.cyl(.014, .08, pos=(pos[0], pos[1] + h * .82 + .04, pos[2]), mat='paper', segs=6)

def horseshoe_rod(p, pos, n=5):
    p.tube((pos[0] - .17, pos[1], pos[2]), (pos[0] + .17, pos[1], pos[2]), .008, mat='iron', segs=5)
    for i in range(n):
        x = pos[0] - .13 + i * .065
        p.torus(.036, .008, pos=(x, pos[1] - .035, pos[2]), axis='z', mat='iron', segs=12, rsegs=5)

def sack(p, pos, r=.24, ry=0, open_=False, mat='burlap'):
    with p.at(pos, (0, ry, 0)):
        p.blob(r, pos=(0, r * .85, 0), mat=mat, scale=(1, 1.1, .85), jitter=.08, flat=False, subdiv=2)
        p.cyl(r * .45, r * .3, pos=(0, r * 1.85, 0), mat=mat, r2=r * .3, segs=8)
        if open_:
            for i in range(6): p.blob(.05, pos=(math.cos(i * 1.2) * r * .22, r * 1.95, math.sin(i * 1.2) * r * .22), mat='coal', jitter=.3)
        else: p.cyl(r * .36, .02, pos=(0, r * 1.68, 0), mat='leather', segs=8)

def crate(p, pos, size=(.8, .6, .6), ry=0, open_=False, mat='wood_beam', items=None):
    w, h, d = size
    with p.at(pos, (0, ry, 0)):
        for sx in (-1, 1):
            for sz in (-1, 1): p.box((.07, h, .07), pos=(sx * (w / 2 - .035), h / 2, sz * (d / 2 - .035)), mat='wood_furn', bevel=.01)
        n = 3
        for i in range(n):
            y = h * (i + .5) / n
            for sz in (-1, 1): p.box((w - .1, h / n * .86, .035), pos=(0, y, sz * d / 2), mat=mat, bevel=.008, grain='x', jitter=.003)
            for sx in (-1, 1): p.box((.035, h / n * .86, d - .1), pos=(sx * w / 2, y, 0), mat=mat, bevel=.008, grain='z', jitter=.003)
        if open_:
            p.box((w - .12, .04, d - .12), pos=(0, h * .5, 0), mat='coal', bevel=0)
            for i in range(4): p.tube((-w * .3 + i * .12, h * .78 + (i % 2) * .03, -d * .1), (w * .3 - i * .05, h * .82, d * .1 + i * .02), .022, mat='iron', segs=6)
        else:
            p.box((w + .04, .045, d + .04), pos=(0, h + .02, 0), mat='wood_furn', bevel=.008)
            for sx in (-1, 1): p.box((.06, .05, d + .05), pos=(sx * w * .3, h + .055, 0), mat='wood_beam', bevel=.008)

def bucket(p, pos, r=.17, h=.3, content=None):
    p.lathe([(0, 0), (r * .8, 0), (r, h), (r * 1.02, h * 1.02)], pos=pos, mat='wood_furn', segs=12)
    for y in (.05, h * .78): p.cyl(r * (.82 + .2 * y / h) + .006, .028, pos=(pos[0], pos[1] + y, pos[2]), mat='iron', segs=12, cap=False)
    p.torus(r * .9, .008, pos=(pos[0], pos[1] + h * 1.1, pos[2]), axis='x', mat='iron', segs=14, rsegs=4, rot=(0, 0, 0))
    if content == 'coal':
        for i in range(8): p.blob(.05, pos=(pos[0] + math.cos(i) * r * .5, pos[1] + h * .96, pos[2] + math.sin(i) * r * .5), mat='coal', jitter=.3)

def mug(p, pos, h=.15, r=.06):
    p.lathe([(0, 0), (r, 0), (r * 1.04, h)], pos=pos, mat='iron', segs=10)
    p.torus(.045, .011, pos=(pos[0] + r + .02, pos[1] + h * .55, pos[2]), axis='z', mat='iron', segs=10, rsegs=5)

def blade_poly(L, w, tip=.18):
    return [(-w / 2, 0), (w / 2, 0), (w / 2 * .92, L - tip), (0, L), (-w / 2 * .92, L - tip)]

def sword(p, pos=(0, 0, 0), rot=(0, 0, 0), L=.9, w=.075, guard=.26, grip=.2, s=1.0, mat='steel', pommel='brass', grip_mat='leather'):
    """원점 = 코등이, 칼끝이 +Y. 칼날 넓은 면이 ±Z 를 본다."""
    with p.at(pos, rot, s):
        p.prism(blade_poly(L, w), .018, pos=(0, 0, 0), mat=mat, bevel=.004, plane='xy', grain='y')
        p.box((.012, L * .86, .024), pos=(0, L * .45, 0), mat='iron', bevel=.003)
        p.box((guard, .035, .045), pos=(0, -.012, 0), mat='iron', bevel=.008)
        p.cyl(.017, grip, pos=(0, -grip / 2 - .02, 0), mat=grip_mat, segs=8)
        p.blob(.032, pos=(0, -grip - .045, 0), mat=pommel, jitter=.02, flat=False)

def spear(p, pos=(0, 0, 0), rot=(0, 0, 0), L=2.3, s=1.0):
    with p.at(pos, rot, s):
        p.cyl(.02, L, pos=(0, L / 2, 0), mat='wood_furn', segs=8)
        p.prism([(-.04, 0), (.04, 0), (.026, .16), (0, .3), (-.026, .16)], .014, pos=(0, L, 0), mat='steel', bevel=.003)
        p.cyl(.03, .08, pos=(0, L - .02, 0), mat='iron', segs=8)

def axe(p, pos=(0, 0, 0), rot=(0, 0, 0), L=.9, s=1.0, double=False):
    with p.at(pos, rot, s):
        p.cyl(.02, L, pos=(0, L / 2, 0), mat='wood_furn', segs=8)
        h = [(0, 0), (.08, -.015), (.18, -.09), (.19, .12), (.08, .075), (0, .06)]
        p.prism(h, .02, pos=(0, L - .12, 0), mat='steel', bevel=.004)
        if double: p.prism([(-x, y) for x, y in h][::-1], .02, pos=(0, L - .12, 0), mat='steel', bevel=.004)
        else: p.box((.06, .1, .05), pos=(-.03, L - .1, 0), mat='iron', bevel=.008)

def round_shield(p, pos=(0, 0, 0), rot=(0, 0, 0), r=.5, paint='cloth_blue', emblem='moon'):
    """원점 = 방패 중심, 앞면이 +Z"""
    with p.at(pos, rot):
        p.lathe([(0, 0), (r * .98, -.02), (r, .02), (r * .93, .035)], pos=(0, 0, 0), axis='z', mat='wood_furn', segs=24)
        p.lathe([(0, .0), (r * .93, .03), (r * .6, .05), (r * .3, .075), (0, .085)], axis='z', mat=paint, segs=24)
        p.torus(r * .97, .018, pos=(0, 0, .03), axis='z', mat='iron', segs=28, rsegs=5)
        p.lathe([(0, .09), (.075, .08), (.085, .06), (.06, .09), (.03, .125), (0, .13)], axis='z', mat='steel', segs=14)
        for k in range(8):
            a = k * math.pi / 4
            p.box((.012, r * .5, .01), pos=(math.cos(a) * r * .62, math.sin(a) * r * .62, .052), rot=(0, 0, math.degrees(a) + 90), mat='iron', bevel=0) if False else None
        p.rivets([(math.cos(a) * r * .74, math.sin(a) * r * .74, .05) for a in [k * math.pi / 5 for k in range(10)]], r=.016, mat='brass', normal=(0, 0, 1), segs=4)
        if emblem == 'moon':   # 초승달
            pts = []
            for i in range(11): a = math.radians(-70 + i * 14); pts.append((math.cos(a) * .17, math.sin(a) * .17))
            for i in range(11): a = math.radians(70 - i * 14); pts.append((math.cos(a) * .17 - .075 + math.sin(a) * 0, math.sin(a) * .15))
            p.prism(pts, .012, pos=(.0, .0, .115), mat='brass', bevel=.002, plane='xy', center=False)
        else:                  # 늑대 머리 윤곽
            wolf = [(0, -.2), (.1, -.12), (.17, -.02), (.2, .17), (.1, .1), (.06, .22), (0, .1), (-.06, .22), (-.1, .1), (-.2, .17), (-.17, -.02), (-.1, -.12)]
            p.prism([(x * .85, y * .85) for x, y in wolf], .012, pos=(0, 0, .115), mat='steel', bevel=.002, plane='xy', center=False)

# ---------------------------------------------------------------- 선반 (2 변형)
def shelf_unit(variant='a'):
    p = Prop('shelf_' + variant, seed=11 if variant == 'a' else 29)
    Wd, D, Hh = 1.5, .52, 1.9
    levels = [.14, .72, 1.3, 1.88]
    for sx in (-1, 1):
        for sz in (-1, 1): p.box((.08, Hh, .08), pos=(sx * (Wd / 2 - .04), Hh / 2, sz * (D / 2 - .04)), mat='wood_beam', bevel=.012, jitter=.003)
    for i, y in enumerate(levels):
        p.box((Wd, .055, D), pos=(0, y, 0), mat='wood_furn', bevel=.01, grain='x', jitter=.002)
        p.box((Wd - .08, .06, .03), pos=(0, y - .05, D / 2 - .03), mat='wood_beam', bevel=.006)
    p.bar((-Wd / 2 + .05, .2, -D / 2 + .05), (Wd / 2 - .05, 1.15, -D / 2 + .05), .06, .03, mat='wood_beam')
    p.bar((Wd / 2 - .05, .2, -D / 2 + .05), (-Wd / 2 + .05, 1.15, -D / 2 + .05), .06, .03, mat='wood_beam')
    t = lambda i: levels[i] + .03
    if variant == 'a':
        crate(p, (-.4, t(0) , 0), (.56, .34, .38), ry=3)
        sack(p, (.38, t(0), .0), r=.2, ry=20)
        ingot_stack(p, (-.45, t(1), .0), 4, 'steel'); ingot_stack(p, (-.1, t(1), -.02), 6, 'iron', rot=8); ingot_stack(p, (.3, t(1), .02), 3, 'brass')
        horseshoe_rod(p, (.52, t(1) + .3, .18))
        for i in range(3): leather_roll(p, (-.42 + (i % 2) * .03, t(2) + .045 + (i // 2) * .09 * 0, -.1 + i * .1), .32 - i * .03, .045)
        for i in range(4): jar(p, (.0 + i * .13, t(2), -.05 + (i % 2) * .08), .15 + (i % 2) * .05, .05)
        book(p, (.5, t(2), .1), 18); book(p, (.5, t(2) + .052, .1), -6, (.18, .04, .25), 'cloth_red')
        helmet(p, (-.45, t(3), 0), 25); candlestick(p, (-.05, t(3), .1)); book(p, (.1, t(3), -.05), 10, (.22, .06, .3))
        scroll(p, (.45, t(3) + .022, .08), .3, rot=(0, 20, 0)); scroll(p, (.45, t(3) + .066, .12), .28, rot=(0, 5, 0))
    else:
        for i in range(5): p.tube((-.55, t(0) + .03 + (i % 2) * .05, -.1 + i * .05), (.05, t(0) + .03 + (i % 2) * .05, -.1 + i * .05 + .01), .024, mat='iron', segs=6)
        bucket(p, (.38, t(0), .0), .17, .28, 'coal')
        helmet(p, (-.42, t(1), .0), -20); helmet(p, (-.12, t(1), .05), 15, .9); crate(p, (.35, t(1), 0), (.42, .22, .32), ry=-6)
        for i in range(5): bottle(p, (-.5 + i * .09, t(2), .0 + (i % 2) * .08), .2 + (i % 3) * .04)
        ingot_stack(p, (.1, t(2), 0), 5, 'steel', rot=-5); sack(p, (.45, t(2), .0), r=.14, ry=-30)
        for i in range(3): scroll(p, (-.4, t(3) + .022 + i * .042, .0 + i * .03), .34, rot=(0, 12 * i, 0))
        p.cyl(.07, .02, pos=(0, t(3) + .01, 0), mat='brass', segs=12); candlestick(p, (.35, t(3), -.05), .22); jar(p, (-.05, t(3), .1), .2, .06); book(p, (.55, t(3), .08), -12)
    return p

# ---------------------------------------------------------------- 갑옷 거치대
def _ring(rx, rz, y, n=20, ridge=0.0, cx=0, cz=0):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x, z = rx * math.cos(t), -rz * math.sin(t)
        if z > 0: z *= 1 + ridge * math.exp(-(x / (rx * .35 + 1e-6)) ** 2)
        pts.append((x + cx, y, z + cz))
    return pts

def armor_stand(variant='a'):
    p = Prop('armor_' + variant, seed=5 if variant == 'a' else 9)
    rep = variant == 'b'
    # 목재 거치대: 원형 받침 + 쇠 기둥 + 어깨 가로대
    p.lathe([(0, 0), (.36, 0), (.36, .05), (.3, .09), (.06, .12), (.045, .2), (0, .2)], mat='wood_beam', segs=16)
    p.cyl(.04, 1.45, pos=(0, .85, 0), mat='iron', segs=10)
    p.box((1.0, .07, .07), pos=(0, 1.66, 0), mat='wood_beam', bevel=.01, grain='x')
    p.cyl(.03, .5, pos=(0, 1.9, 0), mat='wood_beam', segs=8)
    # 누빔 속옷(천)
    p.loft([_ring(.26, .17, 1.0), _ring(.3, .19, 1.3), _ring(.28, .18, 1.6)], mat='cloth_blue', close_top=True)
    # 흉갑(가운데 능선) + 허리띠 + 허리 판(겹침)
    rings = [_ring(.24, .17, 1.04, 22, .1), _ring(.3, .2, 1.22, 22, .16), _ring(.34, .22, 1.42, 22, .18), _ring(.31, .2, 1.58, 22, .12), _ring(.14, .1, 1.72, 22, .0)]
    p.loft(rings, mat='steel', close_top=False, smooth=True)
    if rep:
        for i in range(12):   # 수리 중: 찌그러진 곳(움푹 들어간 판)
            a = p.rng.uniform(0, 6.28); p.blob(.05, pos=(math.cos(a) * .17, 1.3 + p.rng.uniform(-.1, .15), .23), mat='iron', scale=(1, 1, .3), jitter=.2)
    p.loft([_ring(.26, .18, 1.02), _ring(.265, .185, 1.1)], mat='leather')
    p.box((.08, .07, .02), pos=(0, 1.06, .2), mat='brass', bevel=.006)
    for k, (y0, s0) in enumerate(((1.0, 1.0), (.88, 1.08), (.76, 1.16))):
        p.loft([_ring(.27 * s0, .19 * s0, y0 + .14), _ring(.3 * s0, .21 * s0, y0 - .02)], mat='steel')
    p.rivets([(math.cos(a) * .3, 1.3, -math.sin(a) * .21 + .0) for a in [-math.pi / 2 + .5 * i for i in range(-3, 4)] if True], r=.014, mat='brass', normal=(0, 0, 1), segs=4)
    # 어깨(3겹)·팔
    sides = (-1,) if rep else (-1, 1)
    for sx in sides:
        for k in range(3):
            with p.at((sx * (.34 + k * .035), 1.68 - k * .075, 0), (0, 0, -sx * (26 + k * 6))):
                p.lathe([(0, 0), (.17 - k * .015, 0), (.19 - k * .015, -.03), (0, .09 - k * .005)][::1] if False else [(0, .09), (.09, .075), (.16, .03), (.19, -.03)], mat='steel', segs=12)
        p.cyl(.056, .34, pos=(sx * .47, 1.32, 0), mat='steel', segs=10, rot=(0, 0, sx * 6))
        p.blob(.075, pos=(sx * .5, 1.12, 0), mat='steel', jitter=.05, flat=False)
        p.cyl(.05, .3, pos=(sx * .53, .93, 0), mat='steel', r2=.04, segs=10, rot=(0, 0, sx * 6))
        p.box((.1, .12, .06), pos=(sx * .55, .74, .0), mat='iron', bevel=.012)
        p.cyl(.06, .15, pos=(sx * .46, 1.55, 0), mat='cloth_blue', segs=8)
    if rep:   # 오른팔이 없는 거치대: 목재 팔걸이만 보인다
        p.cyl(.05, .3, pos=(.46, 1.5, 0), mat='cloth_blue', segs=8)
    # 목 보호대 + 투구(수리 중에는 없음, 별도 올려둠)
    p.cyl(.13, .09, pos=(0, 1.76, 0), mat='steel', segs=12, r2=.11)
    if not rep:
        with p.at((0, 1.8, 0)):
            p.lathe([(0, 0), (.115, 0), (.135, .05), (.14, .13), (.125, .22), (.08, .29), (0, .32)], mat='steel', segs=16)
            p.box((.2, .02, .03), pos=(0, .15, .13), mat='coal', bevel=0); p.box((.012, .13, .03), pos=(0, .2, .125), mat='iron', bevel=.003)
            p.cyl(.15, .02, pos=(0, .02, 0), mat='iron', segs=16)
            p.cone = None
            p.cyl(.03, .26, pos=(0, .42, -.04), mat='cloth_red', r2=.005, segs=6, rot=(-20, 0, 0))
            p.cloth(.14, .3, pos=(0, .38, -.12), rot=(0, 0, 0), mat='cloth_red', nx=2, ny=4, wave=.02, sag=-.08)
    else:
        p.cloth(.5, .5, pos=(0, 1.5, -.2), mat='cloth_red', nx=4, ny=4, wave=.03)   # 수리 천 덮개
        for i in range(4): p.box((.34, .018, .26), pos=(.66 + .0, .02 + i * .02, .35), rot=(0, i * 17, 0), mat='steel', bevel=.004)   # 바닥의 갑옷 조각 더미
        p.box((.07, .3, .07), pos=(-.62, .16, .3), rot=(0, 0, 70), mat='wood_furn', bevel=.01)
        p.box((.14, .1, .1), pos=(-.78, .09, .3), mat='iron', bevel=.012)   # 두드리는 망치
    return p

# ---------------------------------------------------------------- 무기 진열벽 (오른쪽 벽). 원점 = 바닥, +x 쪽이 벽. 길이는 z (-2.7 … 2.7)
def weapon_wall():
    p = Prop('weapon_wall', seed=21)
    X = .42
    p.box((.08, 2.6, 5.4), pos=(X, 1.5, 0), mat='wood_beam', bevel=.012, grain='y', jitter=.002)
    for y in (.5, 1.5, 2.5): p.box((.07, .13, 5.5), pos=(X - .07, y, 0), mat='wood_furn', bevel=.01, grain='z')
    for z in (-2.7, -.95, .95, 2.7): p.box((.13, 2.8, .13), pos=(X - .04, 1.4, z), mat='wood_beam', bevel=.015, jitter=.003)
    p.box((.6, .08, 1.8), pos=(.1, .36, .0), mat='wood_furn', bevel=.012, grain='z')                          # 낮은 선반(기존 CC0 무기를 눕혀 올린다)
    for z in (-.85, .85): p.box((.06, .36, .1), pos=(.3, .18, z), mat='wood_beam', bevel=.01)
    # 북쪽: 바닥 거치대 + 긴 무기
    p.box((.5, .16, 1.55), pos=(-.05, .08, -1.85), mat='wood_beam', bevel=.015)
    p.box((.1, .5, 1.55), pos=(.2, .4, -1.85), mat='wood_beam', bevel=.012)
    sword(p, (-.05, .14, -2.35), (0, 90, 8), L=1.5, w=.1, guard=.5, grip=.34, s=1.0)
    spear(p, (-.05, .14, -1.85), (0, 0, 4), L=2.5)
    sword(p, (-.05, .14, -1.45), (0, 90, 5), L=1.25, w=.08, guard=.4, grip=.28, s=1.0)
    axe(p, (.0, .14, -1.1), (0, 90, -4), L=1.5, s=1.0, double=True)
    # 가운데: 대표 상품 — 붉은 천 위의 검, 양옆 걸이
    p.cloth(1.25, 1.9, pos=(X - .06, 2.65, 0), rot=(0, 90, 0), mat='cloth_red', nx=6, ny=8, wave=.025, sag=.02)
    for y in (2.67, .78): p.cyl(.03, 1.4, pos=(X - .075, y, 0), axis='z', mat='brass', segs=8)
    for z in (-.7, .7): p.blob(.045, pos=(X - .075, 2.67, z), mat='brass', jitter=.02, flat=False)
    sword(p, (X - .13, 1.68, .0), (0, 90, 90), L=1.0, w=.095, guard=.34, grip=.26, s=1.0, mat='steel')
    for z in (-.35, .35): p.box((.05, .05, .05), pos=(X - .1, 1.66, z), mat='brass', bevel=.008)
    for z, rz, L in ((-.62, 8, .85), (.62, -9, .75)): sword(p, (X - .1, 1.35, z), (0, 90, rz), L=L, w=.07, guard=.24, grip=.18)
    # 남쪽: 방패 3 + 도끼 통
    round_shield(p, (X - .06, 1.85, 1.55), (0, -90, 0), r=.52, paint='cloth_blue', emblem='moon')
    round_shield(p, (X - .06, 2.05, 2.35), (0, -90, 0), r=.46, paint='cloth_red', emblem='wolf')
    round_shield(p, (X - .06, 1.1, 2.0), (0, -90, 0), r=.4, paint='cloth_blue', emblem='wolf')
    p.lathe([(0, 0), (.34, 0), (.39, .3), (.37, .7), (.35, .7)], pos=(-.15, 0, 1.55), mat='wood_beam', segs=14)
    for y in (.12, .5): p.cyl(.37 - .08 * (y > .4), .05, pos=(-.15, y, 1.55), mat='iron', segs=14, cap=False)
    for i, (dx, dz, rot) in enumerate(((.0, -.1, 8), (.1, .05, -12), (-.08, .08, 6))):
        axe(p, (-.15 + dx, .6, 1.55 + dz), (rot, 0, 5 * (i - 1)), L=.9 + i * .1, s=1.0)
    p.rivets([(X - .1, y, z) for y in (.5, 1.5, 2.5) for z in (-2.5, -1.3, 0, 1.3, 2.5)], r=.02, mat='iron', normal=(-1, 0, 0), segs=4)
    return p

# ---------------------------------------------------------------- 주문 카운터
def counter():
    p = Prop('counter', seed=33)
    Wd, D, Hh = 2.5, .72, 1.12
    for sx in (-1, 1): p.box((.1, Hh, D - .06), pos=(sx * (Wd / 2 - .05), Hh / 2, 0), mat='wood_beam', bevel=.012, grain='z')
    p.box((Wd - .1, .1, D - .1), pos=(0, .1, 0), mat='wood_beam', bevel=.01)
    for i in range(6):
        p.box((.38, Hh - .2, .045), pos=(-Wd / 2 + .3 + i * .39, (Hh - .1) / 2 + .02, D / 2 - .03), mat='wood_furn', bevel=.008, grain='y', jitter=.003)
    p.box((Wd - .1, .09, .05), pos=(0, Hh - .1, D / 2 - .03), mat='wood_beam', bevel=.008)
    for x in (-.85, .0, .85): p.box((.1, Hh - .1, .06), pos=(x, Hh / 2, D / 2 - .01), mat='wood_beam', bevel=.01)
    p.box((Wd - .1, 1.1, .05), pos=(0, .7, -D / 2 + .05), mat='wood_beam', bevel=.008)
    p.box((Wd + .16, .1, D + .18), pos=(0, Hh + .02, .02), mat='wood_furn', bevel=.015, grain='x', jitter=.003)
    p.box((Wd + .18, .04, .04), pos=(0, Hh + .08, D / 2 + .1), mat='brass', bevel=.006)
    top = Hh + .07
    # 장부(펼친 책) · 깃펜 · 잉크
    with p.at((-.75, top, .0), (0, 10, 0)):
        p.box((.34, .035, .3), pos=(0, .018, 0), mat='leather', bevel=.006)
        p.box((.15, .028, .27), pos=(-.08, .04, 0), mat='paper', bevel=0, rot=(0, 0, 2)); p.box((.15, .028, .27), pos=(.08, .04, 0), mat='paper', bevel=0, rot=(0, 0, -2))
        p.box((.008, .01, .2), pos=(.0, .06, 0), mat='cloth_red', bevel=0)
    jar(p, (-.38, top, -.16), .08, .035, lid=False, mat='iron'); p.tube((-.38, top + .06, -.16), (-.28, top + .22, -.24), .005, mat='paper', segs=4)
    # 저울(받침 · 가로대 · 접시 2 · 사슬)
    sx = .0
    p.cyl(.05, .03, pos=(sx, top + .015, -.05), mat='brass', segs=10); p.cyl(.015, .42, pos=(sx, top + .24, -.05), mat='brass', segs=8)
    p.bar((sx - .32, top + .44, -.05), (sx + .32, top + .44, -.05), .02, .02, mat='brass'); p.blob(.025, pos=(sx, top + .46, -.05), mat='brass', jitter=.01, flat=False)
    for e in (-1, 1):
        px = sx + e * .31
        for dz in (-.07, .07, 0): p.tube((px, top + .44, -.05), (px + dz * .6, top + .13, -.05 + dz), .0035, mat='iron', segs=4)
        p.lathe([(0, 0), (.09, .0), (.1, .02)], pos=(px, top + .1, -.05), mat='brass', segs=14)
        if e > 0:
            for i in range(3): p.cyl(.03, .012, pos=(px + (i - 1) * .015, top + .115 + i * .012, -.05), mat='brass', segs=10)
        else: p.box((.07, .05, .07), pos=(px, top + .13, -.05), mat='iron', bevel=.008)
    # 동전 접시 + 동전, 견본 단검 2
    p.lathe([(0, 0), (.1, 0), (.14, .04)], pos=(.62, top, .05), mat='brass', segs=14)
    for i in range(7): p.cyl(.03, .008, pos=(.62 + math.cos(i * 1.1) * .045, top + .014 + (i % 3) * .008, .05 + math.sin(i * 1.1) * .045), mat='brass', segs=10, rot=(8 * i % 15, 0, 6 * i % 12))
    p.box((.5, .015, .3), pos=(.85, top + .008, -.1), rot=(0, -8, 0), mat='cloth_red', bevel=0)
    sword(p, (.7, top + .02, -.1), (90, 62, 0), L=.38, w=.04, guard=.12, grip=.09)
    sword(p, (.98, top + .02, -.12), (90, 74, 0), L=.32, w=.035, guard=.1, grip=.08)
    for i in range(3): p.box((.22, .006, .3), pos=(1.0, top + .006 + i * .007, .15), rot=(0, 6 * i, 0), mat='paper', bevel=0)
    p.anchor('counter_top', (0, top, 0))
    return p

# ---------------------------------------------------------------- 대기 벤치
def bench_wait():
    p = Prop('bench_wait', seed=3)
    L, D, Hh = 1.7, .5, .68
    for i, z in enumerate((-.12, .12)): p.box((L, .07, .23), pos=(0, Hh, z), mat='wood_furn', bevel=.012, grain='x', jitter=.003)
    for sx in (-1, 1):
        for sz in (-1, 1): p.bar((sx * (L / 2 - .12), .02, sz * .2), (sx * (L / 2 - .1), Hh - .03, sz * .13), .08, .08, mat='wood_beam')
        p.box((.07, .07, .4), pos=(sx * (L / 2 - .11), Hh - .1, 0), mat='wood_beam', bevel=.01, grain='z')
    p.box((L - .3, .06, .06), pos=(0, .25, 0), mat='wood_beam', bevel=.01, grain='x')
    return p

# ---------------------------------------------------------------- 통 3종
def barrel(kind='water'):
    p = Prop('barrel_' + kind, seed={'water': 41, 'coal': 43, 'lid': 47}[kind])
    H = {'water': .95, 'coal': 1.05, 'lid': 1.2}[kind]; R = .42
    prof = [(R * .88, 0), (R * .98, H * .22), (R * 1.04, H * .5), (R * .98, H * .78), (R * .88, H)]
    p.lathe(prof, mat='wood_beam', segs=16, jitter=.004)
    for y, r in ((.08, .89), (.25 * H, .985), (.5 * H, 1.045), (.75 * H, .985), (H - .08, .89)):
        p.cyl(R * r + .012, .045, pos=(0, y, 0), mat='iron', segs=16, cap=False)
    p.cyl(R * .86, .05, pos=(0, H - .025, 0), mat='wood_furn', segs=20, cap_mat='wood_furn') if kind != 'water' else None
    if kind == 'water':
        p.cyl(R * .84, .01, pos=(0, H - .13, 0), mat='water', segs=20); p.torus(.18, .008, pos=(R * .98, H * .62, 0), axis='x', mat='iron', segs=10, rsegs=4)
    elif kind == 'coal':
        for i in range(34): p.blob(.065, pos=(p.rng.uniform(-.28, .28), H - .02 + p.rng.uniform(0, .07), p.rng.uniform(-.28, .28)), mat='coal', jitter=.3)
        p.cyl(R * .86, .03, pos=(0, H - .09, 0), mat='coal', segs=20)
    else:
        p.cyl(R * .6, .03, pos=(0, H + .01, 0), mat='wood_furn', segs=16); p.torus(.1, .014, pos=(0, H + .05, 0), axis='y', mat='iron', segs=12, rsegs=4)
    return p

def crate_props():
    a = Prop('crate_open'); crate(a, (0, 0, 0), (.9, .6, .68), open_=True)
    b = Prop('crate_closed'); crate(b, (0, 0, 0), (.78, .62, .6))
    c = Prop('crate_small'); crate(c, (0, 0, 0), (.6, .46, .48))
    return a, b, c

# ---------------------------------------------------------------- 장작 쌓기 / 숯 자루 / 석탄통 / 가죽
def firewood():
    p = Prop('firewood', seed=51)
    rows = [(0, 7), (1, 6), (2, 5), (3, 4)]
    for r_, n in rows:
        for i in range(n):
            x = -.52 + (i + (.5 if r_ % 2 else 0)) * .155 + (r_ % 2) * .0; y = .085 + r_ * .15
            R_ = .075 + p.rng.uniform(-.012, .01)
            p.cyl(R_, .95 + p.rng.uniform(-.1, .05), pos=(x, y, 0), axis='z', mat='bark', cap_mat='endgrain', segs=9, jitter=.004)
    p.box((.03, .5, .04), pos=(-.62, .3, .0), mat='wood_beam'); p.box((.03, .5, .04), pos=(.62, .3, .0), mat='wood_beam')
    return p

def charcoal_group():
    p = Prop('charcoal_group', seed=55)
    sack(p, (-.2, 0, 0), r=.19, ry=15, open_=True); sack(p, (.2, 0, -.08), r=.17, ry=-30)
    for i in range(10): p.blob(.04, pos=(-.0 + p.rng.uniform(-.2, .3), .035, .25 + p.rng.uniform(0, .2)), mat='coal', jitter=.3)
    return p

def coal_scuttle():
    p = Prop('coal_scuttle', seed=57)
    p.lathe([(0, 0), (.14, 0), (.19, .26), (.2, .28)], mat='iron', segs=12)
    p.torus(.2, .012, pos=(0, .28, 0), axis='y', mat='iron', segs=14, rsegs=4)
    p.tube((-.2, .28, 0), (0, .5, 0), .01, mat='iron', segs=5); p.tube((0, .5, 0), (.2, .28, 0), .01, mat='iron', segs=5)
    for i in range(9): p.blob(.05, pos=(math.cos(i * 1.3) * .1, .29 + (i % 3) * .02, math.sin(i * 1.3) * .1), mat='coal', jitter=.3)
    return p

def pelt():
    """회색 늑대 가죽: 들쭉날쭉한 윤곽의 납작한 가죽 + 다리·꼬리 + 머리(귀·주둥이)"""
    p = Prop('pelt', seed=59)
    n = 26
    def outline(sc, y, jit):
        pts = []
        for i in range(n):
            t = 2 * math.pi * i / n; x, z = math.cos(t), -math.sin(t)
            r = 1 + .13 * math.sin(t * 5 + 1) + p.rng.uniform(-jit, jit)
            if abs(math.sin(t)) > .55: r *= 1.1 + .22 * (abs(math.cos(t * 2)))           # 네 다리 쪽이 퍼진다
            pts.append((x * .62 * r * sc, y, z * .36 * r * sc))
        return pts
    p.loft([outline(1.0, .004, .04), outline(.96, .03, .02), outline(.82, .042, .0)], mat='fur', close_top=True, smooth=False)
    p.loft([[(.52 + (.5 * (1 - k) if False else 0) + x * .0, y, z) for (x, y, z) in [(.5, .004, -.07), (.5, .004, .07), (.95, .004, .035), (.95, .004, -.035)]] for k, y in ((0, 0),)] + [[(x, .03, z) for (x, y, z) in [(.5, 0, -.06), (.5, 0, .06), (.9, 0, .03), (.9, 0, -.03)]]], mat='fur') if False else None
    p.blob(.1, pos=(-.78, .035, 0), mat='fur', scale=(1.6, .6, .6), jitter=.05, flat=False, subdiv=2)           # 꼬리
    p.blob(.16, pos=(.82, .06, 0), mat='fur', scale=(1.05, .75, .8), jitter=.05, flat=False, subdiv=2)          # 머리
    p.blob(.085, pos=(.98, .045, 0), mat='fur', scale=(1.3, .7, .75), jitter=.05, flat=False)                   # 주둥이
    p.blob(.03, pos=(1.05, .06, 0), mat='coal', jitter=.05, flat=False)
    for sz in (-1, 1): p.cyl(.03, .07, pos=(.8, .12, sz * .1), mat='fur', r2=.005, segs=5, rot=(0, 0, 0))     # 귀
    return p

# ---------------------------------------------------------------- 창 (두꺼운 목재 틀 + 납 격자) — 앞면 +Z, 원점 = 창틀 아래 중앙
def window_arch():
    p = Prop('window_arch', seed=61)
    Wd, Hr, R = 1.24, 1.2, .62
    p.box((.2, Hr + .24, .2), pos=(-Wd / 2 - .1, Hr / 2, 0), mat='wood_beam', bevel=.015); p.box((.2, Hr + .24, .2), pos=(Wd / 2 + .1, Hr / 2, 0), mat='wood_beam', bevel=.015)
    n = 9
    for k in range(n):
        a = math.pi * (k + .5) / n
        p.box((.22, .2, .2), pos=(-math.cos(a) * (R + .1), Hr + math.sin(a) * (R + .1), 0), rot=(0, 0, math.degrees(a) - 90), mat='wood_beam', bevel=.012)
    p.box((Wd + .5, .12, .3), pos=(0, -.08, .06), mat='stone', bevel=.015)
    pts = [(-R, 0), (R, 0), (R, Hr)] + [(math.cos(a) * R, Hr + math.sin(a) * R) for a in [math.radians(i * 15) for i in range(1, 12)]] + [(-R, Hr)]
    p.prism(pts, .012, pos=(0, 0, .0), mat='glass', bevel=0, plane='xy')
    for c in range(-5, 6):   # 납 격자(마름모)
        p.bar((-R + c * .21, 0, .018), (R + c * .21, 1.24, .018), .018, .018, mat='iron', bevel=0) if False else None
    for i in range(-3, 4):
        for sgn in (1, -1):
            x0 = i * .24
            a, b = (x0 - sgn * .62, 0), (x0 + sgn * .62, 1.24)
            # 사각형(±R 폭, 0~Hr) 안으로 자른다
            def clip(a, b):
                (x1, y1), (x2, y2) = a, b; t0, t1 = 0, 1
                for p_, q_ in ((-(x2 - x1), x1 + R), (x2 - x1, R - x1), (-(y2 - y1), y1), (y2 - y1, Hr - y1)):
                    if abs(p_) < 1e-9:
                        if q_ < 0: return None
                    else:
                        t = q_ / p_
                        if p_ < 0: t0 = max(t0, t)
                        else: t1 = min(t1, t)
                if t0 >= t1: return None
                return (x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0), (x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1)
            c = clip(a, b)
            if c and math.dist(c[0], c[1]) > .1: p.bar((c[0][0], c[0][1], .02), (c[1][0], c[1][1], .02), .016, .014, mat='iron', bevel=0)
    for x in (-.31, 0, .31): p.box((.03, R, .035), pos=(x, Hr + R * .5 + .0, .02), mat='iron', bevel=0) if abs(x) < .4 else None
    p.bar((-R, Hr, .025), (R, Hr, .025), .035, .03, mat='iron', bevel=.003)
    return p

# ---------------------------------------------------------------- 벽 장식
def sign_smithy():
    p = Prop('sign_smithy', seed=71)
    p.box((1.05, .55, .07), pos=(0, 0, 0), mat='wood_furn', bevel=.015, grain='x')
    for y in (-.27, .27): p.box((1.1, .05, .09), pos=(0, y, 0), mat='iron', bevel=.008)
    p.rivets([(x, y, .045) for x in (-.5, .5) for y in (-.27, .27)], r=.02, mat='brass', normal=(0, 0, 1), segs=4)
    # 모루 + 망치 부조 (우리 세계관: 바르크의 인장)
    p.prism([(-.3, -.12), (.15, -.12), (.12, -.02), (.28, -.03), (.12, .03), (.14, .08), (-.32, .08), (-.22, -.0), (-.24, -.06)], .03, pos=(-.08, -.02, .05), mat='iron', bevel=.004, center=False)
    p.box((.04, .26, .03), pos=(.2, .1, .06), rot=(0, 0, -35), mat='wood_beam', bevel=.004); p.box((.12, .06, .04), pos=(.12, .2, .06), rot=(0, 0, -35), mat='steel', bevel=.004)
    return p

def banner_moon():
    p = Prop('banner_moon', seed=73)
    p.cyl(.025, 1.15, pos=(0, 0, 0), axis='x', mat='wood_beam', segs=8)
    for sx in (-1, 1): p.blob(.04, pos=(sx * .58, 0, 0), mat='brass', jitter=.02, flat=False)
    p.cloth(.95, 1.9, pos=(0, -.03, .02), mat='cloth_blue', nx=5, ny=8, wave=.025, sag=.03, freq=2.2)
    pts = [(math.cos(math.radians(a)) * .22, math.sin(math.radians(a)) * .22) for a in range(-80, 81, 16)] + [(math.cos(math.radians(a)) * .17 - .1, math.sin(math.radians(a)) * .17) for a in range(80, -81, -16)]
    p.prism(pts, .012, pos=(.0, -.5, .06), mat='brass', bevel=.002, center=False)
    wolf = [(0, -.2), (.1, -.12), (.17, -.02), (.2, .17), (.1, .1), (.06, .22), (0, .1), (-.06, .22), (-.1, .1), (-.2, .17), (-.17, -.02), (-.1, -.12)]
    p.prism([(x * .85, y * .85 - 1.0) for x, y in wolf], .012, pos=(0, 0, .06), mat='steel', bevel=.002, center=False)
    for i in range(5): p.box((.03, .08, .01), pos=(-.4 + i * .2, -1.97, .03), mat='brass', bevel=0)
    return p

def tool_board():
    p = Prop('tool_board', seed=77)
    p.box((2.0, .95, .06), pos=(0, 0, 0), mat='wood_beam', bevel=.012, grain='x')
    for y in (-.4, .4): p.box((2.06, .06, .08), pos=(0, y, .01), mat='wood_furn', bevel=.01)
    for x, s in ((-.78, 1), (-.52, .9), (-.28, 1.1)):
        p.box((.012, .08, .04), pos=(x, .25, .05), mat='iron');
        with p.at((x, .26, .06), (0, 0, 180)): hammer(p, (0, 0, 0), s=s * .85) if False else None
        hammer_hang(p, (x, .3, .07), s * .85)
    tongs(p, (.1, -.45 + .0, .06), .75); tongs(p, (.38, -.44, .06), .6)
    for i in range(3): p.box((.03, .42 - i * .05, .012), pos=(.7 + i * .1, -.05, .05), mat='steel', bevel=.003, rot=(0, 0, 3 * i))
    p.box((.4, .04, .015), pos=(.85, .35, .05), mat='steel', bevel=.004)
    return p

def herbs():
    p = Prop('herbs', seed=79)
    for i, x in enumerate((-.14, 0, .14)):
        p.tube((x, 0, 0), (x, -.1, 0), .004, mat='leather', segs=4)
        p.lathe([(0, 0), (.04, -.03), (.06, -.12), (.045, -.24), (0, -.3)], pos=(x, -.1, 0), mat='burlap', segs=7, jitter=.012)
    p.bar((-.2, 0, 0), (.2, 0, 0), .02, .02, mat='wood_beam')
    return p

def post_brace():
    p = Prop('post_brace', seed=81)
    p.bar((0, 0, 0), (.9, .9, 0), .17, .22, mat='wood_beam', bevel=.015, jitter=.003)
    p.box((.2, .05, .26), pos=(.05, .05, 0), mat='iron', bevel=.006, rot=(0, 0, 45)); p.box((.2, .05, .26), pos=(.85, .85, 0), mat='iron', bevel=.006, rot=(0, 0, 45))
    p.rivets([(.0 + .05 * i, .05 + .05 * i, .135) for i in (-1, 1)], r=.02, mat='iron', normal=(0, 0, 1), segs=4)
    return p

def scrap_pile():
    p = Prop('scrap_pile', seed=83)
    for i in range(9):
        p.box((p.rng.uniform(.12, .3), .018, p.rng.uniform(.05, .12)), pos=(p.rng.uniform(-.2, .2), .01 + (i // 3) * .02, p.rng.uniform(-.15, .15)), rot=(0, p.rng.uniform(0, 180), p.rng.uniform(-8, 8)), mat='iron', bevel=.004)
    for i in range(3): p.tube((-.2, .04 + i * .015, .12 - i * .06), (.25, .045 + i * .015, .1 - i * .05 + .05), .014, mat='iron', segs=5)
    return p

def iron_bundle():
    p = Prop('iron_bundle', seed=85)
    for i in range(7):
        a = i * 2 * math.pi / 7
        p.tube((math.cos(a) * .035, 0, math.sin(a) * .035), (math.cos(a) * .045, 1.0, math.sin(a) * .045 + .03), .018, mat='iron', segs=6)
    p.cyl(.07, .06, pos=(0, .5, 0), mat='leather', segs=10, cap=False); p.cyl(.07, .06, pos=(0, .85, 0), mat='leather', segs=10, cap=False)
    return p

def ingot_pile():
    p = Prop('ingot_pile', seed=87)
    ingot_stack(p, (0, 0, 0), 6, 'iron', rot=5, size=(.32, .08, .15)); ingot_stack(p, (.45, 0, .06), 4, 'steel', rot=-8, size=(.28, .075, .13))
    return p

def stool_work():
    p = Prop('stool_work', seed=89)
    p.cyl(.22, .07, pos=(0, .62, 0), mat='wood_furn', segs=14, cap_mat='endgrain')
    for k in range(3):
        a = k * 2.094; p.bar((math.cos(a) * .17, .6, math.sin(a) * .17), (math.cos(a) * .27, .02, math.sin(a) * .27), .055, .055, mat='wood_beam')
    return p

BUILDERS = {}
def _reg():
    BUILDERS['shelf_a'] = lambda: shelf_unit('a'); BUILDERS['shelf_b'] = lambda: shelf_unit('b')
    BUILDERS['armor_a'] = lambda: armor_stand('a'); BUILDERS['armor_b'] = lambda: armor_stand('b')
    for n in ('weapon_wall', 'counter', 'bench_wait', 'firewood', 'charcoal_group', 'coal_scuttle', 'pelt', 'window_arch', 'sign_smithy', 'banner_moon', 'tool_board', 'herbs', 'post_brace', 'scrap_pile', 'iron_bundle', 'ingot_pile', 'stool_work'):
        BUILDERS[n] = globals()[n]
    for k in ('water', 'coal', 'lid'): BUILDERS['barrel_' + k] = (lambda k=k: barrel(k))
    for i, n in enumerate(('crate_open', 'crate_closed', 'crate_small')): BUILDERS[n] = (lambda i=i: crate_props()[i])
_reg()
