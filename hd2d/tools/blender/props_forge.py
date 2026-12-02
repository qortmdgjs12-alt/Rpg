"""대장간 핵심 소품: 모루+그루터기, 화로, 풀무, 담금질 수조, 작업대, 숫돌. 좌표는 게임(미터, Y 위, Z 앞)."""
import math
from mathutils import Vector
from kit import Prop

# ---------------------------------------------------------------- 공용 도구 (여러 소품이 가져다 쓴다)
def hammer(p, pos, rot=(0, 0, 0), s=1.0, head='cross'):
    """망치: 손잡이(가구 목재)+머리(주철). 로컬 원점 = 손잡이 끝, 위(+Y)로 자란다."""
    L = .5 * s
    q = Prop('_h');
    p.box((.045 * s, L, .05 * s), pos=(0, L / 2, 0), mat='wood_furn', bevel=.008 * s, grain='y')
    p.box((.17 * s, .07 * s, .07 * s), pos=(0.02 * s, L + .03 * s, 0), mat='iron', bevel=.01 * s)
    if head == 'cross': p.box((.06 * s, .035 * s, .035 * s), pos=(-.1 * s, L + .03 * s, 0), mat='iron', bevel=.006)

def _place(p, fn, pos, rot, *a, **k):
    pass

def tongs(p, pos, length=.9, spread=4.0, rot=(0, 0, 0)):
    """집게: 두 손잡이가 위에서 벌어지고 아래 턱이 문다. 위(+Y) 끝이 걸이."""
    from mathutils import Matrix, Euler
    import kit
    for sgn in (-1, 1):
        a = math.radians(spread) * sgn
        top = Vector((sgn * .05, length, 0)); bot = Vector((-sgn * .004, 0, 0))
        mid = (top + bot) / 2
        d = top - bot
        p.box((.022, d.length, .014), pos=(pos[0] + mid.x, pos[1] + mid.y, pos[2]), rot=(0, 0, math.degrees(math.atan2(-d.x, d.y))), mat='iron', bevel=.004)
        p.box((.03, .1, .016), pos=(pos[0] - sgn * .014, pos[1] + .02, pos[2]), rot=(0, 0, -sgn * 10), mat='iron', bevel=.004)
    p.cyl(.014, .03, pos=(pos[0], pos[1] + length * .3, pos[2]), axis='z', mat='steel', segs=6)

def ingot_stack(p, pos, n=4, mat='steel', rot=0, size=(.26, .07, .12)):
    for i in range(n):
        row, col = divmod(i, 2)
        p.box(size, pos=(pos[0] + (col - .5) * size[0] * 1.04, pos[1] + size[1] / 2 + row * size[1] * .98, pos[2]),
              rot=(0, rot + (i * 7) % 11 - 5, 0), mat=mat, bevel=.01, taper=(.9, .92), grain='x')

# ---------------------------------------------------------------- 모루 + 그루터기
def anvil_set():
    p = Prop('anvil_set')
    # 통나무 그루터기: 뿌리가 퍼진 아래, 나이테 단면
    p.lathe([(.47, 0), (.455, .06), (.40, .17), (.355, .34), (.34, .6), (.345, .82), (.36, .84)], mat='bark', segs=18, jitter=.012)
    p.cyl(.36, .02, pos=(0, .84, 0), mat='bark', cap_mat='endgrain', segs=18, jitter=.004)
    for y, r in ((.17, .405), (.66, .348)):                       # 쇠테
        p.cyl(r, .07, pos=(0, y, 0), mat='iron', segs=18, cap=False, bevel=0)
    # 모루 (런던형): 발 · 허리 · 윗판 · 뿔 · 꼬리. 윗판 중심이 anvil_top (x=0)
    y0 = .85
    p.box((.78, .1, .44), pos=(0, y0 + .05, 0), mat='iron', bevel=.018)                                  # 발
    p.prism([(-.17, .1), (.17, .1), (.13, .34), (-.13, .34)], .3, pos=(0, y0, 0), mat='iron', bevel=.012)  # 허리(가는)
    p.prism([(-.44, .34), (.44, .34), (.46, .52), (-.46, .52)], .4, pos=(0, y0, 0), mat='iron', bevel=.016)  # 몸통
    p.box((.9, .04, .42), pos=(-.01, y0 + .54, 0), mat='steel', bevel=.01)                              # 담금질한 강철 윗판
    p.cyl(.135, .5, pos=(.67, y0 + .395, 0), axis='x', mat='iron', r2=.03, segs=10, bevel=0)             # 뿔
    p.box((.36, .05, .26), pos=(.62, y0 + .53, 0), mat='steel', bevel=.01, taper=(1, .55))               # 뿔 윗면(윤나는)
    p.box((.16, .12, .36), pos=(-.54, y0 + .46, 0), mat='iron', bevel=.012)                              # 꼬리
    p.box((.075, .008, .075), pos=(-.32, y0 + .563, .0), mat='coal', bevel=0)                            # 하디 홀
    p.cyl(.024, .008, pos=(-.14, y0 + .563, .08), mat='coal', segs=8)                                    # 프리첼 홀
    for sx in (-1, 1):                                                                                   # 고정 쇠 서한 (ㄷ자)
        p.box((.08, .045, .54), pos=(sx * .3, y0 + .105, 0), mat='iron', bevel=.01)
        for sz in (-1, 1): p.box((.04, .16, .04), pos=(sx * .3, y0 - .03, sz * .26), mat='iron', bevel=.006)
    p.anchor('anvil_top', (0, y0 + .56, 0))
    return p

# ---------------------------------------------------------------- 화로
def forge():
    p = Prop('forge')
    p.box((3.3, .14, 2.15), pos=(0, .07, 0), mat='stone', bevel=.025)                                   # 석재 기단
    p.box((3.08, .98, 1.98), pos=(0, .63, .0), mat='firebrick', bevel=.025)                              # 화덕 본체
    p.box((3.22, .1, 2.1), pos=(0, 1.17, 0), mat='stone', bevel=.02)                                     # 상판
    # 화덕 앞 재받이 구멍: 돌 아치
    cx, cz = 0, 1.0
    p.prism([(-.4, 0), (.4, 0), (.4, .26), (.3, .46), (.0, .55), (-.3, .46), (-.4, .26)], .06, pos=(cx, .17, cz + .015), mat='coal', plane='xy', bevel=0)
    for sx in (-1, 1):
        for k in range(3): p.box((.17, .17, .2), pos=(sx * .52, .27 + k * .17, cz + .02), mat='stone', bevel=.015, jitter=.006)
    n = 9
    for k in range(n):                                                                                  # 아치 쐐기돌
        a = math.pi * (k + .5) / n; r = .56
        p.box((.15, .2, .2), pos=(cx - math.cos(a) * r, .46 + math.sin(a) * r * .95, cz + .02), rot=(0, 0, math.degrees(a) - 90), mat='stone', bevel=.012, jitter=.005)
    # 화실(화덕 상판 위 얕은 벽)
    pot_y = 1.22
    p.box((2.5, .2, .2), pos=(0, pot_y + .1, .7), mat='firebrick', bevel=.015, jitter=.004)
    p.box((2.5, .2, .2), pos=(0, pot_y + .1, -.6), mat='firebrick', bevel=.015, jitter=.004)
    for sx in (-1, 1): p.box((.2, .2, 1.3), pos=(sx * 1.15, pot_y + .1, .05), mat='firebrick', bevel=.015, jitter=.004)
    p.box((2.3, .05, 1.3), pos=(0, pot_y + .02, .05), mat='coal', bevel=0)                               # 화실 바닥 (재)
    # 굴뚝 몸체 (뒷벽 쪽 벽돌 기둥) + 쇠 후드
    p.box((2.9, 3.4, .66), pos=(0, 2.9, -.67), mat='firebrick', bevel=.03, jitter=.004)
    hx = [1.5, 1.0, .55]; hz = [.98, .62, .38]; hy = [3.0, 3.85, 4.6]; zc = [-.0, -.32, -.62]
    rings = [[(x, y, zc[i] + z) for (x, z) in ((hx[i], hz[i]), (hx[i], -hz[i]), (-hx[i], -hz[i]), (-hx[i], hz[i]))] for i, (y, hx_, hz_) in enumerate(zip(hy, hx, hz))]
    p.loft(rings, mat='iron', grain='y')
    p.loft([[(x * 1.03, y, zc[0] + z * 1.03) for (x, y, z) in [(1.5, 2.91, .98), (1.5, 2.91, -.98), (-1.5, 2.91, -.98), (-1.5, 2.91, .98)]],
            [(x * 1.03, y, zc[0] + z * 1.03) for (x, y, z) in [(1.5, 3.17, .98), (1.5, 3.17, -.98), (-1.5, 3.17, -.98), (-1.5, 3.17, .98)]]],
           mat='steel', grain='x')                                                                      # 후드 아랫단 쇠띠(밝게 닳은 모서리)
    # 후드 이음띠 + 리벳 (앞면 3줄, 양옆 1줄)
    n = Vector((0, .625, .78))
    def seam(a, b, w=.1):
        p.bar(a, b, w, .035, mat='iron', bevel=.006)
        L = (Vector(b) - Vector(a)); cnt = max(2, int(L.length / .3))
        p.rivets([Vector(a) + L * (i + .5) / cnt + n * .02 for i in range(cnt)], r=.032, mat='iron', normal=n, segs=4)
    for t in (-.55, 0, .55):
        seam((t * 2.0, 3.17, .99), (t * 1.1, 3.8, .3))
    # (위 선은 후드 앞면 경사에 맞춘 근사: 앞면 아랫단 z≈.98, 윗단 z≈-.32+.62=.30)
    p.rivets([(x, 3.04, .985 + .02) for x in [i * .27 - 1.35 for i in range(11)]], r=.03, mat='steel', normal=(0, 0, 1), segs=4)
    # 후드 걸이 쇠막대 + 도구
    p.bar((-1.45, 2.78, .93), (1.45, 2.78, .93), .045, .045, mat='iron', bevel=.006)
    for x in (-1.45, 1.45): p.bar((x, 2.95, .93), (x, 2.7, .93), .05, .05, mat='iron')
    for x, L in ((-1.15, 1.1), (-.8, .95), (.78, 1.0)): tongs(p, (x, 2.78 - L, .93), L)
    p.tube((-.45, 2.78, .93), (-.45, 1.7, .95), .018, mat='iron', segs=6)                                 # 부지깽이
    p.box((.05, .06, .05), pos=(-.45, 1.68, .95), mat='iron', bevel=.005)
    p.box((.2, .015, .24), pos=(.35, 1.78, .95), rot=(-8, 0, 0), mat='iron', bevel=.004)                  # 삽
    p.tube((.35, 2.78, .93), (.35, 1.9, .97), .02, mat='wood_beam', segs=6)
    # 앞 쇠 테두리
    p.box((3.3, .06, .08), pos=(0, 1.235, 1.03), mat='iron', bevel=.01)
    for x in (-1.6, 1.6): p.box((.08, .06, 2.1), pos=(x, 1.235, 0), mat='iron', bevel=.01)
    # 석탄: 화실 안 산 모양 더미(발광) + 가장자리 검은 덩어리 + 상판 위 흩어진 조각
    rng = p.rng
    for i in range(48):
        a = rng.uniform(0, 2 * math.pi); d = math.sqrt(rng.uniform(0, 1))
        x, z = math.cos(a) * d * .95, .05 + math.sin(a) * d * .5
        h = .26 * (1 - d * d * .85) + rng.uniform(-.02, .03)
        p.blob(rng.uniform(.075, .125), pos=(x, pot_y + .06 + h, z), mat='coal_hot', scale=(1, .8, .9), rot=(rng.uniform(0, 90), rng.uniform(0, 90), 0), jitter=.28)
    for i in range(26):
        a = rng.uniform(0, 2 * math.pi); d = rng.uniform(.82, 1.0)
        p.blob(rng.uniform(.07, .12), pos=(math.cos(a) * d * 1.02, pot_y + .1 + rng.uniform(0, .07), .05 + math.sin(a) * d * .55), mat='coal', scale=(1, .85, .9), rot=(rng.uniform(0, 90), rng.uniform(0, 90), 0), jitter=.3)
    for (x, z) in ((-1.3, .8), (1.3, .75), (-1.25, -.6), (1.0, .72), (-1.4, .3)):
        p.blob(rng.uniform(.05, .08), pos=(x, 1.25, z), mat='coal', scale=(1, .8, 1), jitter=.3)
    # 달군 쇠막대 2개가 숯에 꽂혀 있다
    p.tube((-.95, pot_y + .3, .55), (-.1, pot_y + .26, -.1), .03, mat='hot_metal', segs=6)
    p.tube((.8, pot_y + .34, .75), (.05, pot_y + .25, .0), .028, mat='hot_metal', segs=6)
    # 풀무 관이 들어오는 송풍구
    p.cyl(.07, .3, pos=(1.12, pot_y + .17, -.08), axis='x', mat='iron', segs=10, bevel=0)
    p.cyl(.095, .05, pos=(1.0, pot_y + .17, -.08), axis='x', mat='steel', segs=10)
    p.anchor('forge_fire', (0, pot_y + .3, .05)); p.anchor('forge_pipe', (1.15, pot_y + .17, -.08))
    return p

# ---------------------------------------------------------------- 풀무
def bellows():
    p = Prop('bellows')
    plan = [(.5, -.33), (.5, .33), (-.1, .31), (-.55, .07), (-.55, -.07), (-.1, -.31)]   # (x, -z)
    for x in (-.38, .38):                                                                      # 받침 다리
        for z in (-.22, .22): p.box((.09, .55, .09), pos=(x, .275, z), mat='wood_beam', bevel=.012, jitter=.004)
    for z in (-.22, .22): p.bar((-.38, .22, z), (.38, .22, z), .07, .07, mat='wood_beam')
    p.prism(plan, .07, pos=(0, .59, 0), plane='xz', mat='wood_furn', bevel=.012, grain='x')   # 아래 판
    body = p.child('bellows_body', pivot=(0, .625, 0))
    zplan = [(x, -z) for (x, z) in plan]                                                      # 위에서 본 (x, z) 반시계
    rings = []
    for k in range(7):
        s = 1.0 if k % 2 == 0 else .93
        rings.append([(x * s * .97, .015 + k * .045, -z * s * .97) for (x, z) in plan])
    body.loft(rings, mat='leather', smooth=False, grain='y')
    for k in (1, 3, 5): body.loft([[(x * 1.0, .015 + k * .045 - .006, -z * 1.0) for (x, z) in plan], [(x * 1.0, .015 + k * .045 + .006, -z * 1.0) for (x, z) in plan]], mat='iron')   # 쇠 보강띠
    body.prism(plan, .07, pos=(0, .35, 0), plane='xz', mat='wood_furn', bevel=.012, grain='x')   # 위 판
    body.bar((.45, .35, 0), (.72, 1.05, 0), .07, .08, mat='wood_furn')                           # 손잡이
    body.cyl(.04, .2, pos=(.72, 1.05, 0), axis='z', mat='leather', segs=8)
    body.cyl(.026, .6, pos=(.46, .33, 0), axis='z', mat='iron', segs=8)
    # 노즐 + 관: 화로 송풍구까지
    p.tube((-.52, .62, 0), (-.78, .7, .06), .055, mat='iron', r2=.045, segs=8)
    pts = [(-.78, .7, .06), (-1.0, 1.0, .2), (-1.1, 1.22, .28)]
    for a, b in zip(pts, pts[1:]): p.tube(a, b, .045, mat='iron', segs=8)
    for q in pts[1:]: p.cyl(.062, .05, pos=q, axis='y', mat='steel', segs=8)
    p.anchor('pipe_end', pts[-1])
    return p

# ---------------------------------------------------------------- 담금질 수조 (쇠테 목재 수조)
def quench_tub():
    p = Prop('quench_tub')
    L, W_, H = 1.7, 1.12, .78
    for x in (-.4, .4): p.box((.11, .09, L + .2), pos=(x, .045, 0), mat='wood_beam', bevel=.01)           # 받침 보
    p.box((W_ - .12, .06, L - .12), pos=(0, .12, 0), mat='wood_beam', bevel=.005)                          # 바닥
    n = 5; ph = (H - .09) / n
    for i in range(n):                                                                                     # 판자 쌓기(길이/폭 변형)
        y = .09 + ph * (i + .5)
        for sx in (-1, 1): p.box((.075, ph * .96, L), pos=(sx * (W_ / 2 - .04), y, 0), mat='wood_beam', bevel=.008, jitter=.004, grain='z')
        for sz in (-1, 1): p.box((W_ - .15, ph * .96, .075), pos=(0, y, sz * (L / 2 - .04)), mat='wood_beam', bevel=.008, jitter=.004, grain='x')
    for z in (-.58, 0, .58):                                                                               # 쇠띠(옆면) + 리벳
        for sx in (-1, 1):
            p.box((.025, H - .02, .1), pos=(sx * (W_ / 2 + .003), .09 + (H - .09) / 2, z), mat='iron', bevel=.006)
            p.rivets([(sx * (W_ / 2 + .016), y, z) for y in (.2, .45, .68)], r=.022, mat='iron', normal=(sx, 0, 0), segs=4)
    for sz in (-1, 1): p.box((W_ + .06, .035, .12), pos=(0, H - .05, sz * (L / 2 + .003)), mat='iron', bevel=.006)
    for sx in (-1, 1): p.box((.12, .045, L + .06), pos=(sx * (W_ / 2), H, 0), mat='iron', bevel=.008)
    for sz in (-1, 1): p.box((W_ - .1, .045, .12), pos=(0, H, sz * (L / 2)), mat='iron', bevel=.008)
    for sz in (-1, 1): p.torus(.07, .014, pos=(0, H - .25, sz * (L / 2 + .06)), axis='z', mat='iron', segs=12, rsegs=4)
    p.anchor('water', (0, H - .09, 0))
    return p

# ---------------------------------------------------------------- 작업대
def workbench():
    p = Prop('workbench')
    TOP = 1.3
    for i, z in enumerate((-.36, 0, .36)):
        p.box((2.3, .11, .345), pos=(p.rng.uniform(-.01, .01), TOP - .055 + (i % 2) * .004, z), mat='wood_furn', bevel=.012, grain='x', jitter=.003)
    for x in (-1.04, 1.04):
        for z in (-.38, .38): p.box((.17, TOP - .1, .17), pos=(x, (TOP - .1) / 2, z), mat='wood_beam', bevel=.015, jitter=.004)
    p.box((2.0, .15, .07), pos=(0, 1.12, .4), mat='wood_beam', bevel=.01, grain='x'); p.box((2.0, .15, .07), pos=(0, 1.12, -.4), mat='wood_beam', bevel=.01, grain='x')
    for x in (-1.04, 1.04): p.box((.07, .15, .7), pos=(x, 1.12, 0), mat='wood_beam', bevel=.01, grain='z')
    for z in (-.38, .38): p.box((2.0, .1, .09), pos=(0, .36, z), mat='wood_beam', bevel=.01, grain='x')
    for x in (-1.04, 1.04): p.box((.09, .1, .7), pos=(x, .36, 0), mat='wood_beam', bevel=.01, grain='z')
    for i, z in enumerate((-.24, 0, .24)): p.box((2.0, .05, .22), pos=(0, .43, z), mat='wood_furn', bevel=.008, grain='x')
    # 아래 선반 위: 상자, 쇠막대 묶음, 공구 말이
    p.box((.62, .34, .46), pos=(-.55, .62, 0), mat='wood_beam', bevel=.012, grain='x')
    p.box((.64, .04, .48), pos=(-.55, .8, 0), mat='wood_furn', bevel=.008)
    for i in range(5): p.tube((.25, .5 + (i % 2) * .03, -.12 + i * .06), (.95, .5 + (i % 2) * .03, -.12 + i * .06 + .02), .022, mat='iron', segs=6)
    p.cyl(.07, .45, pos=(.55, .52, .22), axis='x', mat='leather', segs=10, rot=(0, 15, 0))
    # 바이스 (앞 왼쪽 모서리): 고정 턱 + 움직이는 턱 + 나사 + 손잡이
    vx, vz = -.82, .5
    p.box((.2, .22, .16), pos=(vx, TOP + .11, vz - .02), mat='iron', bevel=.012)
    p.box((.18, .14, .1), pos=(vx, TOP + .14, vz + .13), mat='iron', bevel=.012)
    p.box((.22, .05, .24), pos=(vx, TOP + .02, vz - .05), mat='iron', bevel=.01)
    p.cyl(.028, .55, pos=(vx, TOP + .1, vz + .3), axis='z', mat='steel', segs=8)
    p.cyl(.02, .42, pos=(vx, TOP + .1, vz + .58), axis='x', mat='iron', segs=8)
    for s in (-1, 1): p.blob(.035, pos=(vx + s * .21, TOP + .1, vz + .58), mat='iron', jitter=.02, flat=False, subdiv=1)
    p.box((.035, .6, .1), pos=(vx, TOP + .62, vz - .02), mat='steel', bevel=.006, taper=(1, .9))        # 바이스에 물린 검날(갈던 중)
    p.box((.2, .04, .05), pos=(vx, TOP + .4, vz - .02), mat='iron', bevel=.006)
    # 뒤 걸이대: 기둥 2 + 가로대, 공구
    for x in (-1.0, 1.0): p.box((.09, .75, .09), pos=(x, TOP + .375, -.42), mat='wood_beam', bevel=.012)
    p.box((2.2, .08, .08), pos=(0, TOP + .74, -.42), mat='wood_beam', bevel=.012, grain='x')
    for x, s in ((-.6, 1.0), (-.3, .9), (.2, 1.1)):
        p.box((.012, .1, .012), pos=(x, TOP + .64, -.35), mat='iron'); hammer_hang(p, (x, TOP + .6, -.35), s)
    tongs(p, (.62, TOP + .72 - .75, -.35), .75)
    for x in (.85, .95): p.box((.03, .5, .012), pos=(x, TOP + .45, -.35), mat='iron', bevel=.004)
    # 상판 위 미완성 검(날, 코등이, 손잡이), 도면, 숫돌, 기름병, 머그
    p.box((.8, .028, .09), pos=(.2, TOP + .016, .08), rot=(0, 10, 0), mat='steel', bevel=.006, taper=(1, .9), grain='x')
    p.box((.12, .018, .05), pos=(-.28, TOP + .016, .0), rot=(0, 10, 0), mat='iron', bevel=.004)
    p.box((.24, .03, .035), pos=(-.45, TOP + .024, .24), rot=(0, 14, 0), mat='iron', bevel=.006)
    p.cyl(.02, .3, pos=(-.7, TOP + .02, .02), axis='x', mat='wood_furn', segs=8, rot=(0, -10, 0))
    p.blob(.035, pos=(-.88, TOP + .035, -.02), mat='brass', jitter=.03, flat=False)
    p.box((.62, .006, .42), pos=(.7, TOP + .004, .05), rot=(0, -14, 0), mat='paper', bevel=0)
    for i, (dz, L) in enumerate(((-.12, .38), (-.04, .3), (.04, .34), (.12, .22))):
        p.box((L, .003, .008), pos=(.7 - L * .05, TOP + .009, .05 + dz), rot=(0, -14, 0), mat='coal', bevel=0)
    p.box((.22, .045, .07), pos=(-.2, TOP + .024, -.22), rot=(0, 6, 0), mat='sand', bevel=.008)
    p.lathe([(0, 0), (.05, 0), (.06, .06), (.04, .1), (.025, .13), (.03, .15)], pos=(.15, TOP, -.25), mat='ceramic', segs=10)
    p.lathe([(0, 0), (.06, 0), (.065, .15), (.06, .16)], pos=(1.0, TOP, -.15), mat='iron', segs=10)
    p.anchor('bench_top', (0, TOP, 0))
    return p

def hammer_hang(p, pos, s=1.0):
    """걸이대에 걸린 망치(머리가 아래)"""
    L = .5 * s
    p.box((.04 * s, L, .045 * s), pos=(pos[0], pos[1] - L / 2 + .04, pos[2]), mat='wood_furn', bevel=.007)
    p.box((.17 * s, .07 * s, .07 * s), pos=(pos[0] + .02 * s, pos[1] - L + .04, pos[2]), mat='iron', bevel=.01)

# ---------------------------------------------------------------- 숫돌 (바퀴는 별도 노드 → 회전)
def grindstone():
    p = Prop('grindstone')
    CY = .95
    for x in (-.32, .32):
        for z in (-.34, .34): p.bar((x, .02, z), (x, CY - .02, 0), .09, .09, mat='wood_beam', bevel=.01)
        p.box((.09, .09, .62), pos=(x, .3, 0), mat='wood_beam', bevel=.01, grain='z')
        p.box((.12, .12, .16), pos=(x, CY, 0), mat='wood_beam', bevel=.012)
    p.cyl(.03, 1.05, pos=(0, CY, 0), axis='x', mat='iron', segs=8)
    # 물받이
    p.box((.72, .05, .4), pos=(0, .28, 0), mat='wood_furn', bevel=.01)
    for sz in (-1, 1): p.box((.72, .13, .04), pos=(0, .35, sz * .18), mat='wood_furn', bevel=.008)
    for sx in (-1, 1): p.box((.04, .13, .36), pos=(sx * .34, .35, 0), mat='wood_furn', bevel=.008)
    p.box((.64, .01, .32), pos=(0, .395, 0), mat='water', bevel=0)
    w = p.child('grind_wheel', pivot=(0, CY, 0))
    w.cyl(.44, .2, axis='x', mat='sand', segs=28, bevel=.012, cap_mat='sand')
    for s in (-1, 1): w.cyl(.07, .02, pos=(s * .11, 0, 0), axis='x', mat='iron', segs=10)
    w.bar((.42, 0, 0), (.5, 0, -.2), .035, .035, mat='iron')
    w.cyl(.025, .14, pos=(.52, -.03, -.22), axis='x', mat='wood_furn', segs=8)
    w.box((.03, .04, .5), pos=(-.1, .13, .0), mat='sand', bevel=0) if False else None
    return p
