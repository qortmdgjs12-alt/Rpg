"""Build the Moonlit Village GLBs. Run with Blender 4.3+, see the asset README."""

import math
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from kit import MATERIALS, Prop, material, tri_count

ROOT = HERE.parents[2]
OUTPUT = ROOT / 'assets/hd2d/moonlit-village/models'

# Display-space albedo, roughness, UV repeat distance, pattern.
PALETTE = {
    'oak': ('765038', .88, 1.2, 'wood'),
    'ash_stone': ('83807f', .97, 1.8, 'masonry'),
    'limestone': ('a39a8b', .92, .9, 'stone'),
    'parchment_plaster': ('c9b288', .95, 1.6, 'stone'),
    'sage_plaster': ('9da68e', .95, 1.6, 'stone'),
    'rose_plaster': ('b38c7d', .95, 1.6, 'stone'),
    'indigo_slate': ('536881', .82, .9, 'tile'),
    'teal_slate': ('587c78', .84, .9, 'tile'),
    'wine_slate': ('855865', .87, .9, 'tile'),
    'soot_slate': ('565367', .88, .9, 'tile'),
    'ironwork': ('454455', .64, .7, 'stone'),
    'brasswork': ('bc9356', .62, .6, None),
    'amber_glass': ('e6a45c', .58, .6, None),
    'embers': ('df642b', .82, .6, None),
    'loam': ('554439', 1, .8, 'stone'),
    'pine_dark': ('385b53', .93, 1.1, 'foliage'),
    'pine_light': ('618474', .91, 1.1, 'foliage'),
    'leaf': ('597448', .88, .7, 'foliage'),
    'lavender': ('b087cc', .92, .5, None),
    'primrose': ('e9b671', .92, .5, None),
}


def prepare_materials(directory):
    for index, (name, (hex_color, roughness, repeat, pattern)) in enumerate(PALETTE.items()):
        color = np.array([int(hex_color[i:i+2], 16) / 255 for i in (0, 2, 4)])
        linear = ((color + .055) / 1.055) ** 2.4
        metallic = .4 if name in ('ironwork', 'brasswork') else 0
        MATERIALS[name] = (tuple(linear), roughness, metallic, repeat)
        mat = material(name)
        mat.name = 'MAT_' + name
        nodes = mat.node_tree.nodes
        bsdf = nodes['Principled BSDF']
        if name in ('amber_glass', 'embers'):
            bsdf.inputs['Emission Color'].default_value = (*linear, 1)
            bsdf.inputs['Emission Strength'].default_value = 1.4 if name == 'amber_glass' else 2.5
        if pattern:
            texture = nodes.new('ShaderNodeTexImage')
            texture.image = make_texture(directory, name, color, pattern, index)
            mat.node_tree.links.new(texture.outputs['Color'], bsdf.inputs['Base Color'])


def make_texture(directory, name, color, pattern, seed):
    size = 128
    y, x = np.mgrid[:size, :size] / size
    rng = np.random.default_rng(seed)
    pi2 = 2 * math.pi
    broad = np.sin(pi2 * (3*x + y)) * np.cos(pi2 * (2*y - x))
    grit = rng.normal(0, .034, x.shape) + .055 * broad + .035 * np.sin(pi2 * (11*x + 7*y))
    if pattern == 'wood':
        grit += .11 * np.sin(pi2 * (13*x + .35 * np.sin(pi2*y)))
        grit += .052 * np.sin(pi2 * (39*x + .5 * np.cos(pi2*2*y)))
    if pattern == 'masonry':
        row = np.floor(y * 6).astype(int)
        u, v = (4*x + (row % 2) * .5) % 1, y * 6 % 1
        seam = np.minimum.reduce([u, 1-u, v*.64, (1-v)*.64])
        grit += rng.uniform(-.11, .11, (6, 4))[row, np.floor((4*x + (row % 2)*.5) % 4).astype(int)]
        grit += np.where(seam < .027, -.27, np.where(seam < .064, .09, 0))
    if pattern == 'tile':
        u, v = (3*x + .5*(np.floor(3*y) % 2)) % 1, 3*y % 1
        grit += np.where(np.minimum(u, 1-u) < .045, -.18, 0)
        grit += np.where(v < .10, -.16, .11 * (1-v))
    if pattern == 'foliage':
        grit += .13 * np.sin(pi2 * (9*x - 12*y)) * np.cos(pi2 * (4*x + 6*y))
    rgb = np.clip(color[None, None, :] * (1 + grit[..., None]), 0, 1)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., :3] = rgb
    image = bpy.data.images.new(name, width=size, height=size, alpha=False)
    image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw = str(directory / (name + '.jpg'))
    image.file_format = 'JPEG'
    image.save()
    return bpy.data.images.load(image.filepath_raw, check_existing=False)


def window(p, x, y, z, w=.74, h=.94, shutters=True):
    p.box((w+.16, h+.14, .13), (x, y, z), mat='oak')
    p.box((w, h, .055), (x, y, z+.079), mat='amber_glass', bevel=0)
    p.box((.055, h, .045), (x, y, z+.12), mat='oak', bevel=0)
    p.box((w, .055, .045), (x, y+.05, z+.12), mat='oak', bevel=0)
    p.box((w+.32, .13, .28), (x, y-h/2-.06, z+.085), mat='limestone')
    if shutters:
        for side in (-1, 1):
            px = x + side*(w/2+.19)
            p.box((.30, h+.03, .09), (px, y, z+.06), rot=(0, side*12, 0), mat='oak')
            for dy in (-.29, .29):
                p.box((.28, .055, .05), (px, y+dy, z+.117), mat='ironwork', bevel=0)


def doorway(p, x, z, w=1.02, h=1.94):
    surround = h + .105
    p.box((w+.22, surround, .22), (x, surround/2, z), mat='limestone')
    p.box((w, h, .17), (x, h/2, z+.13), mat='oak')
    for i in range(1, 5):
        px = x + w*(i/5-.5)
        p.box((.018, h-.09, .018), (px, h/2, z+.222), mat='ironwork', bevel=0)
    for y in (.46, 1.48):
        p.box((w*.92, .09, .05), (x, y, z+.239), mat='ironwork')
    p.torus(.065, .014, (x+w*.29, .97, z+.26), axis='z', mat='brasswork', segs=9, rsegs=4)
    p.box((w+.33, .13, .53), (x, .065, z+.22), mat='limestone')


def roof(p, w, d, eaves, rise, mat):
    w += .62
    run = (d+.69)/2
    angle = math.degrees(math.atan2(rise, run))
    for side in (-1, 1):
        p.box((w, .14, math.hypot(run, rise)), (0, eaves+rise/2, side*run/2),
              rot=(side*angle, 0, 0), mat=mat)
        # Stepped courses give the eaves and gable a real tile silhouette.
        for row in range(7):
            f = (row+.47)/7
            y = eaves + rise*f + .085
            z = side*run*(1-f)
            p.box((w+.035, .076, math.hypot(run, rise)/7+.08), (0, y, z),
                  rot=(side*angle, 0, 0), mat=mat, bevel=0)
        for x in (-w/2, w/2):
            p.bar((x, eaves-.025, side*run), (x, eaves+rise+.08, 0), .17, .17, 'oak')
        p.box((w+.045, .17, .14), (0, eaves-.045, side*run), mat='oak')
    for i in range(math.ceil(w/.38)):
        width = w/math.ceil(w/.38)
        p.cyl(.12, width+.023, (-w/2+(i+.5)*width, eaves+rise+.09, 0),
              axis='x', mat=mat, segs=7, smooth=False)


def chimney(p, x, z, height, wide=.63):
    p.box((wide, 1.47, wide*.83), (x, height-.74, z), mat='ash_stone')
    for y, s in ((height-.33, 1.12), (height, 1.26)):
        p.box((wide*s, .16, wide*s*.85), (x, y, z), mat='limestone')
    p.box((wide*.49, .03, wide*.38), (x, height+.087, z), mat='ironwork', bevel=0)


def signed_board(p, icon, x=0, y=1.5, z=0):
    p.box((.91, .72, .105), (x, y, z), mat='oak', bevel=.035)
    for k in (-1, 1):
        p.box((.82, .035, .025), (x, y+k*.29, z+.062), mat='brasswork', bevel=0)
    if icon == 'anvil':
        emblem = [(-.32,.14),(.31,.14),(.19,.02),(.07,0),(.11,-.13),(.22,-.14),(.22,-.2),
                   (-.22,-.2),(-.22,-.14),(-.11,-.13),(-.1,0),(-.25,.05)]
    elif icon == 'shop':
        emblem = [(-.28,-.16),(.26,-.16),(.32,.02),(.18,.15),(.09,.22),(-.08,.22),(-.16,.14),(-.31,.02)]
    else:
        # Offset arcs form a crescent with a distinct opening.
        outer = [(.25*math.cos(math.radians(a)), .25*math.sin(math.radians(a))) for a in range(58, 314, 15)]
        inner = [(.11+.16*math.cos(math.radians(a)), .24*math.sin(math.radians(a))) for a in range(305, 48, -15)]
        emblem = outer + inner
    p.prism(emblem, .025, (x, y, z+.066), mat='brasswork', bevel=0)
    if icon == 'shop':
        p.box((.44, .04, .024), (x, y+.045, z+.083), mat='oak', bevel=0)
    for dx in (-.32, .32):
        p.tube((x+dx, y+.36, z), (x+dx, y+.57, z), .018, 'ironwork', segs=5)


def building(name, w, d, h, rise, plaster, tiles, kind):
    p = Prop(name)
    front = d/2
    base = 1.35 if kind == 'smithy' else .76
    p.box((w, base, d), (0, base/2, 0), mat='ash_stone')
    p.box((w-.09, h-base, d-.09), (0, (h+base)/2, 0), mat=plaster)
    p.box((w+.1, .16, d+.1), (0, base+.02, 0), mat='limestone')
    for side in (-1, 1):
        for x in (-w/2+.06, w/2-.06):
            p.box((.20, h-.24, .22), (x, h/2+.12, side*front), mat='oak')
            for row in range(3):
                p.box((.34, .23, .26), (x, .125+row*.24, side*(front+.025)), mat='limestone')
        p.box((w+.04, .20, .18), (0, h-.085, side*front), mat='oak')
        p.box((w-.17, .17, .17), (0, h*.53, side*front), mat='oak')
        for x in (-w*.29, w*.29):
            p.box((.13, h*.48, .165), (x, h*.765, side*front), mat='oak')
        for x in (-w/2, w/2):
            p.bar((x, h*.78, side*(front+.08)), (x*.76, h-.21, side*(front+.08)), .105, .10, 'oak')
    for side in (-1, 1):
        x = side*(w/2-.05)
        p.prism([(-front, h-.05), (front, h-.05), (0, h+rise-.03)], .15,
                (x, 0, 0), rot=(0, side*90, 0), mat=plaster, bevel=0)
        for z in (-d*.28, d*.28):
            p.box((.13, h-base, .15), (x, (h+base)/2, z), mat='oak')
        p.box((.15, .16, d+.07), (x, h-.09, 0), mat='oak')
        for z in (-front, front):
            p.bar((x, h, z), (x, h+rise-.02, 0), .13, .12, 'oak')
        p.bar((x, h, 0), (x, h+rise-.03, 0), .14, .14, 'oak')
        with p.at((x, 0, 0), rot=(0, side*90, 0)):
            window(p, 0, max(1.97, h*.61), .09, .68, .83)
            window(p, 0, h+rise*.35, .09, .39, .52, shutters=False)

    roof(p, w, d, h, rise, tiles)
    door_x = {'home': -.56, 'smithy': -.95, 'shop': -1.45, 'inn': 0}[kind]
    doorway(p, door_x, front+.03)
    if kind == 'home':
        window(p, .94, 1.75, front+.045)
        window(p, 0, h-.49, front+.045, .49, .57, shutters=False)
        chimney(p, -w*.30, -d*.25, h+rise+.22)
        return p
    if kind == 'inn':
        # Jetty, balcony floor and balustrade, with doubled upper casements.
        width = w-.64
        p.box((width, .22, .99), (0, 2.48, front+.39), mat='oak')
        for x in (-width/2+.17, width/2-.17):
            p.bar((x, 1.92, front+.08), (x, 2.40, front+.69), .14, .14, 'oak')
        for i in range(11):
            p.box((.073, .62, .081), (width*(i/10-.5), 2.88, front+.84), mat='oak', bevel=0)
        p.box((width+.13, .11, .15), (0, 3.22, front+.84), mat='oak')
        for x in (-w*.28, w*.28):
            window(p, x, 1.56, front+.045)
        for x in (-w*.26, 0, w*.26):
            window(p, x, 3.44, front+.05, .63, 1, shutters=False)
        chimney(p, -w*.32, -d*.20, h+rise+.31)
        chimney(p, w*.31, -d*.21, h+rise+.11)
        sign_x, sign_y = w*.42, 3.06
    else:
        # Covered work/sales bay with an exposed timber frame.
        canopy_x = w*.17
        canopy_w = w*.53
        cap_y = 2.57 if kind == 'shop' else 2.37
        p.box((canopy_w+.24, .15, 1.41), (canopy_x, cap_y, front+.59),
              rot=(15, 0, 0), mat=tiles)
        for i in range(4):
            p.box((canopy_w+.26, .08, .41), (canopy_x, cap_y+.10-i*.085, front+.10+i*.33),
                  rot=(15, 0, 0), mat=tiles, bevel=0)
        for x in (canopy_x-canopy_w/2+.06, canopy_x+canopy_w/2-.06):
            p.box((.16, cap_y-.04, .17), (x, (cap_y-.04)/2, front+1.12), mat='oak')
            p.bar((x, cap_y-.48, front+1.12), (x, cap_y+.02, front+.52), .094, .094, 'oak')
        if kind == 'shop':
            window(p, canopy_x, 1.46, front+.065, 1.31, .9, shutters=False)
            p.box((1.63,.19,.56), (canopy_x,.94,front+.28), mat='oak')
            for i in range(3):
                p.cyl(.105, .22+i*.035, (canopy_x+(i-1)*.38, 1.13+i*.02, front+.32),
                      mat='limestone', segs=8, smooth=False)
            chimney(p, -w*.3, -d*.24, h+rise+.12)
        else:
            p.box((1.48, 1.07, .34), (canopy_x, .54, front+.19), mat='ash_stone')
            p.prism([(-.48,0),(.48,0),(.48,.36),(.34,.55),(0,.63),(-.34,.55),(-.48,.36)],
                    .052, (canopy_x,.26,front+.38), mat='ironwork', bevel=.01)
            p.box((.68,.14,.10), (canopy_x,.41,front+.416), mat='embers', bevel=.02)
            p.box((1.00,.20,.31), (canopy_x,.97,front+.39), mat='limestone')
            chimney(p, w*.24, -.36, h+rise+.64, wide=.91)
        sign_x, sign_y = -w*.39, 2.73
    p.bar((sign_x, sign_y+.55, front), (sign_x, sign_y+.55, front+.83), .083, .092, 'ironwork')
    signed_board(p, {'smithy':'anvil', 'shop':'shop', 'inn':'moon'}[kind], sign_x, sign_y, front+.70)
    return p


def stone_arch():
    p = Prop('stone_arch')
    inner, thick, spring = 1.42, .43, 2.22
    for side in (-1, 1):
        x = side*(inner+thick/2)
        p.box((.83,.20,1.10), (x,.10,0), mat='limestone')
        for row in range(6):
            w = thick + .10 + .07*(row%2)
            p.box((w,.326,.72), (x,.36+row*.334,0), mat='ash_stone',
                  bevel=.025, jitter=.008)
        p.box((.67,.17,.87), (x,spring-.055,0), mat='limestone')
    for i in range(13):
        a, b = math.pi*(i+.025)/13, math.pi*(i+.975)/13
        outer = inner + thick + (.14 if i == 6 else 0)
        points = [(r*math.cos(t), r*math.sin(t)) for r,t in ((inner,a),(outer,a),(outer,b),(inner,b))]
        p.prism(points, .81 if i%2 else .87, (0,spring,0),
                mat='limestone' if i in (0,6,12) else 'ash_stone', bevel=.018)
    for x in (-1.65, 1.65):
        p.box((.12,.28,.14), (x,2.05,.51), mat='ironwork')
        p.box((.17,.22,.16), (x,2.17,.59), mat='amber_glass')
        p.cyl(.14,.12, (x,2.34,.59), mat='ironwork', segs=6, r2=.05)
    return p


def timber_fence():
    p = Prop('timber_fence')
    for x in (-1.45,0,1.45):
        p.box((.18,1.15,.19), (x,.575,0), mat='oak', bevel=.025)
        p.box((.19,.12,.19), (x,1.17,0), mat='oak', taper=(.27,.27))
        p.box((.24,.16,.24), (x,.08,0), mat='ash_stone')
    for y in (.38,.83):
        p.box((2.91,.105,.11), (0,y,.04), mat='oak')
    for x in (-.72,.72):
        p.bar((x-.64,.38,.08), (x+.64,.83,.08), .09, .05, 'oak')
    p.rivets([(x,y,.109) for x in (-1.45,0,1.45) for y in (.38,.83)], mat='ironwork')
    return p


def timber_steps():
    p = Prop('timber_steps')
    for i in range(5):
        y, z = .16+i*.22, .83-i*.39
        for dz in (-.092,.092):
            p.box((1.82,.12,.184), (0,y,z+dz), mat='oak')
    for x in (-.75,.75):
        p.bar((x,.09,.98), (x,.99,-.81), .19, .18, 'oak')
        p.box((.25,.16,.29), (x,.08,.94), mat='ash_stone')
        p.box((.17,.89,.18), (x,.445,.81), mat='oak')
        p.box((.17,1.92,.18), (x,.96,-.78), mat='oak')
        p.bar((x,.85,.85), (x,1.87,-.82), .12, .11, 'oak')
    return p


def flowerbed():
    p = Prop('flowerbed')
    p.box((1.65,.17,.81), (0,.085,0), mat='loam')
    for z in (-.41,.41):
        for i in range(6):
            p.box((.28,.22,.18), ((i-2.5)*.282,.11,z), rot=(0,p.rng.uniform(-4,4),0),
                  mat='limestone', bevel=.022)
    for x in (-.83,.83):
        p.box((.17,.22,.67), (x,.11,0), mat='ash_stone')
    for i in range(17):
        x,z = p.rng.uniform(-.72,.72), p.rng.uniform(-.3,.3)
        h = p.rng.uniform(.18,.42)
        p.tube((x,.15,z),(x+.05,h+.12,z),.014,'leaf',segs=5,cap=False)
        p.blob(.082, (x-.025,h*.54+.15,z), 'leaf', scale=(.93,.48,.56), subdiv=1)
        for a in range(5):
            angle = a*math.tau/5
            p.blob(.047,(x+.05+.053*math.cos(angle),h+.12,z+.053*math.sin(angle)),
                   'lavender' if i%3 else 'primrose', scale=(1,.47,1),subdiv=1)
        p.blob(.037,(x+.05,h+.143,z),'primrose',scale=(1,.52,1),subdiv=1)
    return p


def alder_tree():
    p = Prop('alder_tree')
    p.lathe([(0,0),(.34,0),(.26,.37),(.18,1.38),(.12,2.61),(.055,4.0),(0,4.01)],
            mat='oak', segs=9, jitter=.012)
    for i in range(6):
        a = i*math.tau/6
        p.tube((0,.29,0),(.58*math.cos(a),.036,.58*math.sin(a)),.102,'oak',segs=6,r2=.022)
        end = (1.05*math.cos(a), 2.8+.26*(i%3), 1.02*math.sin(a))
        p.tube((0,1.72+.055*i,0),end,.113,'oak',segs=7,r2=.029)
        p.blob(.88,end,'pine_dark',scale=(1.12,.82,1.08),jitter=.18,subdiv=2)
        p.blob(.67,(end[0]*1.12,end[1]+.49,end[2]*1.10),'pine_light',
               scale=(1.12,.94,1.06),jitter=.16,subdiv=2)
    p.blob(1.09,(0,3.69,0),'pine_dark',scale=(1.12,1.05,1.02),subdiv=2)
    p.blob(.835,(.2,4.23,-.12),'pine_light',scale=(1.09,.97,1.16),subdiv=2)
    return p


def hedgerow():
    p = Prop('hedgerow')
    for x,y,z,r in [(-.65,.45,.04,.52),(-.13,.59,-.06,.63),(.55,.43,.10,.54),(.84,.31,-.23,.38)]:
        p.blob(r,(x,y,z),'pine_dark',scale=(1,.86,.92),subdiv=2)
        p.blob(r*.72,(x+.14,y+.24,z-.14),'pine_light',scale=(1,.81,.93),subdiv=2)
        for i in range(4):
            p.blob(.048,(x+p.rng.uniform(-.29,.29),y+p.rng.uniform(.10,.29),z+r*.74),
                   'primrose',jitter=.05,subdiv=1)
    return p


def streetlamp():
    p = Prop('streetlamp')
    p.box((.52,.16,.52), (0,.08,0), mat='limestone')
    p.lathe([(0,.15),(.18,.15),(.17,.38),(.088,.51),(.062,2.50),(.12,2.59),(0,2.59)],
            mat='ironwork',segs=10)
    p.lathe([(.29,2.48),(.31,2.52),(.40,3.09),(.35,3.12)],mat='amber_glass',segs=6,smooth=False)
    for i in range(6):
        a = i*math.tau/6
        p.bar((.301*math.cos(a),2.49,.301*math.sin(a)),(.395*math.cos(a),3.13,.395*math.sin(a)),
              .048,.049,'ironwork')
    p.cyl(.30,.12,(0,2.49,0),mat='ironwork',segs=6)
    p.cyl(.49,.21,(0,3.18,0),mat='ironwork',segs=6,r2=.24,smooth=False)
    p.cyl(.22,.16,(0,3.35,0),mat='ironwork',segs=6,r2=.07)
    p.blob(.083,(0,3.48,0),'brasswork',subdiv=1)
    return p


def barrel():
    p = Prop('barrel')
    p.lathe([(0,0),(.31,0),(.375,.21),(.393,.46),(.369,.69),(.313,.86),(0,.86)],
            mat='oak',segs=12,smooth=False)
    for y,r in [(.14,.359),(.32,.398),(.61,.394),(.79,.345)]:
        p.lathe([(r-.013,y-.025),(r,y-.024),(r,y+.026),(r-.013,y+.028)],mat='ironwork',segs=12)
    for x in (-.15,0,.15):
        p.box((.015,.012,2*math.sqrt(.295**2-x**2)),(x,.862,0),mat='ironwork',bevel=0)
    return p


def crate():
    p = Prop('crate')
    p.box((.77,.70,.71),(0,.35,0),mat='oak')
    for x in (-.32,.32):
        for z in (-.30,.30):
            p.box((.12,.72,.12),(x,.36,z),mat='oak',bevel=.017)
    for side in (-1,1):
        z = side*.372
        p.bar((-.30,.12,z),(.30,.61,z),.12,.053,'oak')
        for y in (.093,.62):
            p.box((.85,.1,.071),(0,y,z),mat='oak')
        p.rivets([(x,y,z+side*.04) for x in (-.31,.31) for y in (.093,.62)],
                 r=.018,mat='ironwork',normal=(0,0,side))
    for x in (-.24,0,.24):
        p.box((.016,.015,.66),(x,.712,0),mat='ironwork',bevel=0)
    return p


def hanging_sign():
    p = Prop('hanging_sign')
    p.box((.47,.15,.43),(0,.075,0),mat='limestone')
    p.box((.16,2.64,.16),(0,1.32,0),mat='oak')
    p.bar((0,2.52,0),(1.17,2.52,0),.115,.12,'oak')
    p.bar((0,2.07,0),(.48,2.52,0),.09,.085,'oak')
    signed_board(p,'moon',.69,1.94,.035)
    return p


def props():
    return [
        building('timber_house',4.2,3.45,3.24,1.78,'parchment_plaster','indigo_slate','home'),
        building('smithy_exterior',4.95,3.75,3.35,1.57,'parchment_plaster','soot_slate','smithy'),
        building('general_store',5.2,3.55,3.56,1.63,'sage_plaster','teal_slate','shop'),
        building('moon_inn',5.6,4.05,4.54,2.15,'rose_plaster','wine_slate','inn'),
        stone_arch(), timber_fence(), timber_steps(), flowerbed(), alder_tree(),
        hedgerow(), streetlamp(), barrel(), crate(), hanging_sign(),
    ]


def build():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='moonlit-textures-') as directory:
        prepare_materials(Path(directory))
        for prop in props():
            budget = 6500 if prop.name in ('timber_house', 'smithy_exterior', 'general_store', 'moon_inn') else 3400
            triangles = tri_count(prop)
            assert 0 < triangles <= budget, (prop.name, triangles, budget)
            assert len(prop.bms) <= 9, (prop.name, len(prop.bms))
            root = prop.build()
            meshes = list(root.children)
            assert meshes
            bottom = min(v.co.z for mesh in meshes for v in mesh.data.vertices)
            ground = Matrix.Translation((0, 0, -bottom))
            for mesh in meshes:
                data = mesh.data
                assert data.uv_layers.active and len(data.materials) == 1
                if not any(node.type == 'TEX_IMAGE' for node in data.materials[0].node_tree.nodes):
                    data.uv_layers.remove(data.uv_layers.active)
                data.transform(ground)
            bpy.ops.object.select_all(action='DESELECT')
            for obj in [root, *meshes]:
                obj.select_set(True)
            bpy.context.view_layer.objects.active = root
            bpy.ops.export_scene.gltf(
                filepath=str(OUTPUT / (prop.name + '.glb')), export_format='GLB',
                export_image_format='JPEG', export_jpeg_quality=83, use_selection=True,
                export_cameras=False, export_lights=False, export_animations=False,
                export_extras=False, export_yup=True,
            )
            print(f'{prop.name}: {triangles} triangles, {len(meshes)} materials', flush=True)


if __name__ == '__main__':
    build()
