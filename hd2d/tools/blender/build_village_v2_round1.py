"""Build detachable village kit modules and two unplaced assembly studies."""
import math
from pathlib import Path

from kit import Prop
from build_moonlit_village import doorway, roof, chimney

OUT = Path(__file__).resolve().parents[3] / 'assets/hd2d/moonlit-village/v2-round1'


def wall(p, kind):
    base = 'ash_stone' if kind == 'stone' else 'plaster'
    p.box((2,3.2,.23),(0,1.6,0),mat=base)
    p.box((2,.22,.27),(0,.11,0),mat='limestone')
    if kind == 'timber':
        for x in [-.92,.92]:
            p.box((.16,3.2,.31),(x,1.6,0),mat='oak')
        for y in [.36,1.85,3.1]:
            p.box((1.78,.13,.31),(0,y,0),mat='oak')
        p.box((.13,1.32,.32),(0,1.06,0),mat='oak')
        for side in [-1,1]:
            p.bar((side*.82,1.93,.13),(side*.15,3.06,.13),.13,.10,'oak')
    else:
        for row in range(7):
            for side in [-1,1]:
                w = .22 + .12*((row + (side>0)) % 2)
                p.box((w,.19,.28),(side*(1-w/2),.32+row*.44,0),mat='limestone')


def window(p, kind):
    w,h = (2,3) if kind == 'gothic' else (1,1.4)
    half = w/2-.09
    spring = h*(.65 if kind == 'gothic' else .72)
    if kind == 'gothic':
        # Two circular arcs meet at a pointed crown; neither arc crosses the mullion.
        crown = []
        for i in range(13):
            x = half*math.cos(i*math.pi/12)
            lift = math.sqrt(max(0, 4-(abs(x)/half+1)**2)) / math.sqrt(3)
            crown.append((x, spring+(h-spring-.08)*lift))
    elif kind == 'arch':
        crown = [(half*math.cos(i*math.pi/12), spring+(h-spring-.08)*math.sin(i*math.pi/12))
                 for i in range(13)]
    else:
        crown = [(half,h-.08),(-half,h-.08)]
    outline = [(-half,.09),(half,.09),*crown]
    pane = 'amber_glass' if kind in ('lit','gothic') else 'ironwork'
    p.prism(outline,.065,mat=pane)
    for a,b in zip(outline,outline[1:]+outline[:1]):
        p.bar((*a,.036),(*b,.036),.085,.13,'limestone')
    for x in ([0] if w==1 else [-.43,0,.43]):
        p.bar((x,.10,.058),(x,h-.11-abs(x)*.5,.058),.045,.06,'oak')
    for y in [h*.33,h*.64]:
        p.box((w-.14,.055,.065),(0,y,.06),mat='oak')
    p.box((w,.09,.22),(0,.045,.025),mat='limestone')


def prop_mesh(name):
    p=Prop(name)
    if name.startswith('wall_'):
        wall(p,name[5:])
    elif name.startswith('window_'):
        window(p,name[7:])
    elif name.startswith('door_'):
        w = 1 if name=='door_home' else 1.38
        doorway(p,0,0,w,2.05)
        if name=='door_shop':
            p.box((w+.16,.26,.14),(0,2.21,.08),mat='oak')
            for x in [-.46,-.23,0,.23,.46]:
                p.box((.14,.15,.035),(x,2.21,.17),mat='amber_glass')
    elif name=='roof_gable':
        roof(p,4.38,4.31,.18,2.5,'slate')
        for x in [-1.96,1.96]:
            p.prism([(0,-2),(.65,-2),(2.65,0),(.65,2),(0,2)],.12,(x,0,0),mat='plaster',plane='yz')
    elif name=='roof_corner':
        p.loft([[(-1,0,-1),(1,0,-1),(1,0,1),(-1,0,1)],
                [(-.11,1,-.11),(.11,1,-.11),(.11,1,.11),(-.11,1,.11)]],'slate',True,True)
        for x in [-1,1]:
            for z in [-1,1]:
                p.bar((x,0,z),(0,1.09,0),.12,.10,'slate')
        for step in range(1,5):
            r=1-step*.18
            for side in [-1,1]:
                p.bar((-r,step*.18,side*r),(r,step*.18,side*r),.05,.06,'slate')
                p.bar((side*r,step*.18,-r),(side*r,step*.18,r),.05,.06,'slate')
    elif name=='dormer':
        p.box((1.15,.92,.96),(0,.46,0),mat='plaster')
        roof(p,.84,.83,.90,.76,'slate')
        p.box((.68,.61,.06),(0,.48,.51),mat='amber_glass')
        for x in [-.35,0,.35]:
            p.box((.055,.72,.08),(x,.48,.55),mat='oak')
    elif name=='chimney':
        p.box((.84,2.4,.72),(0,1.2,0),mat='ash_stone')
        chimney(p,0,0,3.2,.88)
        for y in [.35,1.3,2.05]:
            p.box((.94,.14,.81),(0,y,0),mat='limestone')
    elif name=='balcony':
        for i in range(9):
            p.box((.215,.12,1),((i-4)*.22,.30,0),mat='oak')
        for x in [-.90,.90]:
            p.bar((x,.02,-.46),(x,.26,.4),.12,.12,'oak')
            p.box((.12,.99,.12),(x,.80,.43),mat='oak')
        for i in range(7):
            p.box((.064,.76,.065),((i-3)*.24,.77,.43),mat='oak')
        p.box((2,.11,.14),(0,1.2,.43),mat='oak')
    elif name=='awning':
        p.cloth(2,1.25,(0,.66,-.58),rot=(-70,0,0),mat='linen',nx=16,ny=8,wave=.027)
        for x in [-.93,.93]:
            p.bar((x,.04,-.5),(x,.30,.52),.07,.07,'oak')
        p.cloth(2,.22,(0,.24,.58),mat='linen',nx=16,ny=3,wave=.015)
    elif name=='weapon_rack':
        # The 5.5 m interior weapon_wall has 5,300 tris. Use its blade profile
        # for a detachable two-metre street rack that fits the outdoor prop budget.
        from props_store import blade_poly
        for x in [-.82,.82]:
            p.box((.14,1.32,.14),(x,.66,-.13),mat='oak')
            p.box((.24,.12,.52),(x,.06,0),mat='oak')
        for y in [.22,.90]:
            p.box((2,.14,.13),(0,y,-.08),mat='oak')
        for x,length,tilt in [(-.52,1.07,-8),(.08,1.32,4),(.55,1.12,9)]:
            with p.at((x,.51,.02),(0,0,tilt)):
                p.prism(blade_poly(length,.105),.035,mat='ironwork',bevel=.004)
                p.box((.32,.045,.07),(0,-.02,0),mat='ironwork')
                p.cyl(.034,.24,(0,-.16,0),mat='oak',segs=8)
                p.blob(.060,(0,-.30,0),'ironwork',subdiv=1)
    elif name=='campfire_logs':
        # Same split-log construction as smithy firewood, stacked crosswise for a fire.
        for layer in range(4):
            for side in (-1,1):
                dx = side * (.26 - layer*.025)
                p.cyl(.10,1.06-layer*.07,(dx if layer%2==0 else 0,.10+layer*.156,
                                          dx if layer%2 else 0),axis='x' if layer%2 else 'z',
                      mat='hide',cap_mat='oak',segs=12,jitter=.005,smooth=False)
    elif name=='horse':
        horse(p)
    elif name=='skull_sign':
        p.box((.92,.83,.09),(0,.53,0),mat='oak')
        p.blob(.29,(0,.61,.08),'limestone',scale=(1,1,.53),subdiv=2,jitter=.04)
        p.box((.32,.16,.14),(0,.37,.11),mat='limestone')
        for x in [-.13,.13]:
            p.blob(.078,(x,.62,.202),'ironwork',scale=(1,.8,.28),subdiv=2,jitter=0)
            p.torus(.065,.014,(x*2.3,1,.01),axis='z',mat='ironwork',segs=10,rsegs=5)
        p.box((1.1,.07,.13),(0,1.09,0),mat='ironwork')
    elif name in ('torch','brazier'):
        y = 2.18 if name=='torch' else .72
        r = .15 if name=='torch' else .46
        p.cyl(r*.9,y,(0,y/2,0),mat='oak' if name=='torch' else 'ironwork',segs=10,r2=r*.48)
        p.lathe([(r*.38,y),(r*1.2,y+.27),(r*1.22,y+.33),(r,y+.34),(r*.50,y+.12)],
                mat='ironwork',segs=14)
        for i in range(7):
            a = i*math.tau/7
            p.blob(r*.38,(r*.62*math.cos(a),y+.28,r*.62*math.sin(a)),'embers',subdiv=2)
        p.lathe([(r*1.1,0),(r*1.1,.09),(r*.76,.17)],mat='limestone',segs=12)
    elif name=='noticeboard':
        for x in [-.83,.83]:
            p.box((.15,2,.15),(x,1,0),mat='oak')
        for i in range(5):
            p.box((1.7,.16,.10),(0,.98+i*.17,0),mat='oak')
        p.box((2,.12,.42),(0,1.98,0),mat='slate',rot=(8,0,0))
        for x,y,r in [(-.43,1.45,-6),(.05,1.22,4),(.49,1.5,-3)]:
            p.box((.30,.36,.015),(x,y,.072),rot=(0,0,r),mat='paper')
            p.rivets([(x,y+.13,.086)],mat='ironwork')
    return p


def horse(p):
    # Silhouette faces +Z. Separate fetlocks, muzzle, mane, ears and hooves.
    p.blob(.74,(0,1.29,0),'hide',scale=(.55,.63,1.25),subdiv=2,jitter=.025)
    p.blob(.53,(0,1.73,.51),'hide',scale=(.52,1.04,.55),rot=(23,0,0),subdiv=2,jitter=.02)
    p.blob(.35,(0,2.03,.80),'hide',scale=(.60,.79,1.04),rot=(15,0,0),subdiv=2,jitter=.016)
    p.blob(.23,(0,1.93,1.06),'hide',scale=(.78,.72,1),subdiv=2,jitter=.02)
    for side in [-1,1]:
        p.tube((side*.12,2.2,.68),(side*.16,2.45,.72),.07,'hide',r2=.012)
        p.blob(.038,(side*.186,2.08,.86),'ironwork',subdiv=2,jitter=0)
        for z,shift in [(-.49,-.09),(.49,.10)]:
            knee=(side*.24,.54,z+shift)
            p.tube((side*.22,1.29,z),knee,.13,'hide',r2=.075)
            p.tube(knee,(side*.25,.11,z),.075,'hide',r2=.06)
            p.cyl(.095,.14,(side*.25,.07,z+.02),mat='ironwork',segs=8)
    for i in range(5):
        p.blob(.15,(0,1.68+i*.11,.28+i*.08),'ironwork',scale=(.55,1.25,1),subdiv=1)
    p.tube((0,1.53,-.73),(.10,.58,-1),.12,'ironwork',r2=.045)


if __name__ == '__main__':
    from village_v2_export import build
    build(OUT, prop_mesh)
