"""Make the shared Moonshade Forest asset library in Blender 4.3+."""
import json
import math
import tempfile
import sys
from pathlib import Path
from random import Random

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kit import MATERIALS, Prop, material, tri_count

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'assets/hd2d/moonshade-forest'
# sRGB swatches, metres per UV tile, patterned finish, roughness and optional emission.
PALETTE = {
    'bark': ('69503c', .86, 'bark', .92, 0),
    'silver_bark': ('aaa68d', .90, 'birch', .88, 0),
    'endgrain': ('b08d5f', .78, 'wood', .88, 0),
    'timber': ('785d43', 1.28, 'wood', .86, 0),
    'leaf_deep': ('3d6956', .57, 'leaf', .86, 0),
    'leaf_gold': ('78964f', .48, 'leaf', .88, 0),
    'leaf_cool': ('4f826c', .53, 'leaf', .84, 0),
    'fern_green': ('6f9554', .44, 'leaf', .88, 0),
    'moss': ('687e4d', .73, 'moss', .98, 0),
    'slate': ('758080', 1.17, 'slate', .95, 0),
    'slate_dark': ('4e6365', 1.19, 'slate', .95, 0),
    'carved_stone': ('a2a395', 1.37, 'slate', .88, 0),
    'iron_band': ('53565d', .82, None, .63, 0),
    'bronze_trim': ('a98b55', .62, None, .39, 0),
    'lavender': ('a695c9', .42, None, .83, 0),
    'pollen': ('e6c975', .36, None, .87, 0),
    'mushroom_stem': ('cad4b4', .35, None, .82, 0),
    'lumen_cap': ('79d5bb', .48, None, .61, .68),
    'lumen_rune': ('71cccf', .37, None, .36, .55),
    'crystal_teal': ('559fba', .38, None, .25, .32),
    'crystal_rim': ('9ddcd8', .41, None, .26, .41),
    'lantern_glass': ('ffc371', .43, None, .40, 1.7),
    'creek': ('518e8a', 2.8, 'water', .31, 0),
    'water_foam': ('b7ded0', .85, None, .47, .36),
    'fall_water': ('84bac3', 2.8, 'water', .33, .16),
    'earth': ('667658', 3.3, 'moss', .99, 0),
    'trail': ('9e8863', 2.8, 'silt', .95, 0),
}


def texture(path, color, kind, seed):
    """Periodic grain plus fine pigment variation. GLBs require only the baked JPEG."""
    n = 256
    v, u = np.mgrid[:n, :n] / n
    tau = math.tau
    rng = np.random.default_rng(seed)
    coarse = np.sin(tau*(3*u+2*v)) * np.sin(tau*(2*u-3*v))
    fine = rng.normal(0, .042, u.shape) + .073*coarse + .046*np.cos(tau*(17*u+13*v))
    if kind in ('wood', 'bark'):
        t = (u*13 + .27*np.sin(tau*v) + .14*np.sin(tau*(2*v+u))) % 1
        ridge = .18*np.cos(tau*t) + .08*np.sin(tau*(u*41+.3*np.cos(tau*v)))
        fine += ridge - .27*(t < .065)*(kind == 'bark')
    if kind == 'birch':
        cells_u, cells_v = (u*6).astype(int), (v*17).astype(int)
        scars = rng.random((17, 6))[cells_v, cells_u]
        fine -= .38 * (scars < .35) * ((v*17 % 1) < .12 + .22*scars)
        fine += .07*np.cos(tau*v*17)
    if kind == 'leaf':
        vein = .09*np.sin(tau*(15*u + 7*v)) + .08*np.sin(tau*(18*u - 11*v))
        fine += vein + .11 * np.sin(tau*(9*u+8*v)) * np.cos(tau*(6*u-19*v))
    if kind == 'slate':
        band = (v*7 + .34*np.sin(tau*(u*2+v))) % 1
        fine += .092*np.cos(tau*band) - .21*(band < .065)
        fine += .065*np.sin(tau*(19*u+11*v))
    if kind in ('moss', 'silt'):
        fine += .14*np.sin(tau*(19*u+14*v))*np.cos(tau*(15*u-31*v))
        fine += .09*np.cos(tau*(47*u+25*v))
    if kind == 'water':
        flow = np.sin(tau*(v*10 + .53*np.sin(tau*(u*3+v*2))))
        fine = .03*coarse + .085*flow + .18*(flow > .91)*np.maximum(0, np.sin(tau*(u*18+v*3)))
    rgba = np.ones((n, n, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(color * (1+fine[...,None]), 0, 1)
    img = bpy.data.images.new(path.stem, width=n, height=n, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(path)
    img.file_format = 'JPEG'
    img.save()
    bpy.data.images.remove(img)
    return bpy.data.images.load(str(path))


def make_materials(directory, names=PALETTE):
    for i, (name, spec) in enumerate(PALETTE.items()):
        if name not in names:
            continue
        hex_color, tile, pattern, roughness, emissive = spec
        rgb = np.array([int(hex_color[j:j+2], 16)/255 for j in (0, 2, 4)])
        linear = ((rgb+.055)/1.055)**2.4
        MATERIALS[name] = (tuple(linear), roughness, .55 if name in ('iron_band', 'bronze_trim') else .0, tile)
        mat = material(name)
        mat.name = 'MS_' + name
        nodes = mat.node_tree.nodes
        bsdf = nodes['Principled BSDF']
        if pattern:
            node = nodes.new('ShaderNodeTexImage')
            node.image = texture(directory / (name+'.jpg'), rgb, pattern, 394+i)
            mat.node_tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
        if emissive:
            bsdf.inputs['Emission Color'].default_value = (*linear, 1)
            bsdf.inputs['Emission Strength'].default_value = emissive
        if name.startswith('leaf_') or name == 'fern_green':
            bsdf.inputs['Subsurface Weight'].default_value = .045


def stem(p, path, mat='bark', sides=10, ridges=.14):
    """Tapered, fluted tubes along a curve, with a transported cross-section."""
    rings = []
    rot = p.rng.uniform(0, math.tau)
    for i, (pos, radius) in enumerate(path):
        v = Vector(pos)
        tangent = Vector(path[min(i+1, len(path)-1)][0]) - Vector(path[max(i-1, 0)][0])
        tangent.normalize()
        axis = Vector((0, 0, 1)) if abs(tangent.z) < .9 else Vector((1, 0, 0))
        u = tangent.cross(axis).normalized()
        w = tangent.cross(u).normalized()
        circle = []
        for k in range(sides):
            angle = rot + k*math.tau/sides
            variation = 1 + ridges*(math.sin(k*2.17)+.48*math.sin(i*.73+k*3.17))
            circle.append(v + radius*variation*(u*math.cos(angle)+w*math.sin(angle)))
        rings.append(circle)
    p.loft(rings, mat, close_top=True, close_bottom=True, smooth=True)


class Spray:
    """Detached opaque leaves and a bent midrib. One BMesh per foliage material."""
    def __init__(self, prop):
        self.prop = prop
        self.meshes = {}

    def leaf(self, center, heading, length, width, rise, mat):
        bm = self.meshes.get(mat)
        if bm is None:
            bm = self.meshes[mat] = bmesh.new()
        center, heading = Vector(center), Vector(heading).normalized()
        side = heading.cross(Vector((0, 1, 0)))
        if side.length < .12:
            side = heading.cross(Vector((0, 0, 1)))
        side.normalize()
        lift = heading.cross(side).normalized()
        if lift.y < 0:
            lift.negate()
        coords = [center-heading*length*.54, center-heading*length*.11-side*width*.53,
                  center+heading*length*.28-side*width*.31, center+heading*length*.55,
                  center+heading*length*.22+side*width*.44, center-heading*length*.16+side*width*.48]
        coords.append(center+lift*rise)
        verts = [bm.verts.new(co) for co in coords]
        for a in range(6):
            face = bm.faces.new((verts[6], verts[(a+1)%6], verts[a]))
            face.smooth = True

    def finish(self):
        for mat, bm in self.meshes.items():
            self.prop._emit(bm, mat)


def cloud(p, leaves, center, footprint, count, leaf_length, shades, droop=0):
    rng = p.rng
    for _ in range(count):
        t, angle = math.sqrt(rng.random()), rng.random()*math.tau
        x, y, z = center
        rx, ry, rz = footprint
        dy = rng.uniform(-1, 1)*ry*(1-.45*t)
        pos = (x+t*rx*math.cos(angle), y+dy-droop*t, z+t*rz*math.sin(angle))
        heading = (math.cos(angle+rng.uniform(-1, 1)), rng.uniform(-.65, .54)-droop*.21, math.sin(angle))
        length = leaf_length*rng.uniform(.58, 1.46)
        color = shades[1] if dy > ry*.18 and rng.random() > .31 else shades[0]
        leaves.leaf(pos, heading, length, length*rng.uniform(.36,.71), length*.072, color)


def tree(name, height, radius, spread, levels, shades=('leaf_deep','leaf_gold'),
         habit='oak', ancient=False, bark='bark'):
    p = Prop(name)
    rng = p.rng
    trunks = [(0,0,0),(.21,height*.28,-.12),(-.23,height*.60,.22),(.31,height*.86,.04),(.54,height,-.19)]
    if habit == 'cedar':
        trunks = [(0,0,0),(.05,height*.31,0),(-.12,height*.65,.03),(.08,height*.89,.03),(.24,height,0)]
    if ancient:
        trunks = [(0,0,0),(.34,height*.24,.18),(-.61,height*.56,.24),(-.18,height*.82,-.44),(.74,height,-.62)]
    stem(p, list(zip(trunks,[radius*1.38,radius*.94,radius*.63,radius*.32,.052])), bark, 14 if ancient else 10)
    for j in range(8 if ancient else 5):
        a = (j + rng.uniform(-.21,.21))*math.tau/(8 if ancient else 5)
        length = radius*rng.uniform(2.8,4.8)
        dx, dz = math.cos(a), math.sin(a)
        stem(p, [((dx*radius*.54, radius*.62, dz*radius*.54), radius*.48),
                 ((dx*length*.43, radius*.29, dz*length*.47), radius*.36),
                 ((dx*length*.80, radius*.10, dz*length*.83), radius*.18),
                 ((dx*length,.047,dz*length),.028)], bark, 7)
        p.blob(radius*.44, (dx*radius*.77,.18*radius,dz*radius*.83), 'moss', scale=(1,.41,1.35), subdiv=1)
    foliage = Spray(p)
    for i, (level, count, reach) in enumerate(levels):
        for j in range(count):
            a = i*1.94 + j*math.tau/count + rng.uniform(-.30,.30)
            dx,dz = math.cos(a),math.sin(a)
            extent = spread*reach*rng.uniform(.77,1.13)
            y = height*level+rng.uniform(-.22,.22)
            tip = (extent*dx, y+(extent*.32 if habit in ('oak','birch') else extent*.08), extent*dz)
            stem(p, [((.04,y-height*.13,.04), radius*(.42 if ancient else .31)),
                     ((extent*.39*dx,y-.08,extent*.42*dz),radius*.22),
                     ((extent*.77*dx,y+.12,extent*.8*dz),radius*.105),
                     (tip,.017 if not ancient else .041)], bark, 7)
            if habit == 'cedar':
                footprint = (spread*.32, .34+height*.029, spread*.35)
            elif habit == 'pine':
                footprint = (spread*.42, height*.079, spread*.41)
            elif habit == 'willow':
                footprint = (spread*.29,height*.155,spread*.33)
            else:
                footprint = (spread*.35,height*.112,spread*.35)
            for offset in (-.19,.24):
                cx,cy,cz = tip
                mid = (cx - dx*extent*.18-dz*extent*offset,cy + (.15 if offset>0 else 0),cz-dz*extent*.18+dx*extent*offset)
                cloud(p,foliage,mid,footprint,44 if ancient else 31 if habit=='cedar' else 34,spread*(.53 if habit=='cedar' else .43),shades,
                      height*.120 if habit=='willow' else .12)
            if habit != 'cedar' and j % 2 == 0:
                arm = (tip[0]-dz*.48, tip[1]+height*.12, tip[2]+dx*.48)
                stem(p, [((tip[0]*.65,y,tip[2]*.65),radius*.19),(arm,.023)], bark, 6)
                cloud(p,foliage,arm,tuple(d*.64 for d in footprint),16,spread*.47,shades)
    cloud(p,foliage,trunks[-1],(spread*.43,height*.13,spread*.43),66,spread*.50,shades)
    if ancient:
        for j in range(7):
            a = j*math.tau/7+.2
            dx,dz=math.cos(a),math.sin(a)
            stem(p, [((dx*radius*.62,3.1,dz*radius*.60),radius*.40),
                     ((dx*radius*1.34,1.32,dz*radius*1.28),radius*.48),
                     ((dx*radius*2.7,.5,dz*radius*2.55),radius*.29),
                     ((dx*radius*4.6,.06,dz*radius*4.7),.053)],'bark',9)
        p.anchor('trunk_center', (0,0,0))
    foliage.finish()
    return p


def roots():
    p = Prop('exposed_roots')
    for i in range(5):
        z = (i-2)*.37
        stem(p,[((-1.54,.18,z*.7),.24),((-.65,.51,z),.32),((.26,.44,z*1.30+.17),.19),
                ((1.02,.17,z*1.52),.112),((1.87,.04,z*1.58),.025)],sides=8)
        p.blob(.38,(-.81,.41,z),'moss',scale=(1.57,.31,.64),subdiv=1)
    return p


def understory(name):
    p = Prop(name)
    leaves = Spray(p)
    rng = p.rng
    if name == 'fern_cluster':
        for i in range(11):
            a = (i+rng.random()*.58)*math.tau/11
            dx,dz=math.cos(a),math.sin(a)
            h,r=rng.uniform(.33,.74),rng.uniform(.41,.82)
            for j in range(1,8):
                t=j/8
                y=h*math.sin(t*2.27)
                for side in (-1,1):
                    leaves.leaf((r*t*dx,y,r*t*dz),(dx*.53-dz*side,.12,dz*.53+dx*side),
                                .35*(1-t*.81),.115*(1-t*.75),.019,'fern_green' if i%3 else 'leaf_gold')
            stem(p,[((0,.02,0),.016),((r*.35*dx,h*.80,r*.35*dz),.012),((r*dx,h*.735,r*dz),.008)],'fern_green',5)
    elif name == 'wildflowers':
        for i in range(19):
            x,z,h=rng.uniform(-.49,.49),rng.uniform(-.33,.33),rng.uniform(.19,.57)
            stem(p,[((x,0,z),.009),((x+.043,h,z+.027),.006)],'fern_green',5)
            for a in range(5):
                t=a*math.tau/5
                leaves.leaf((x+.043+.052*math.cos(t),h,z+.027+.052*math.sin(t)),
                            (math.cos(t),.17,math.sin(t)),.112,.071,.015,'lavender' if i%3 else 'pollen')
            leaves.leaf((x+.043,h+.014,z+.027),(1,.09,0),.050,.041,.010,'pollen')
            leaves.leaf((x+.02,h*.45,z),(-1,.47,.32),.19,.075,.015,'fern_green')
    elif name == 'meadow_grass':
        for _ in range(46):
            x,z=rng.uniform(-.48,.48),rng.uniform(-.46,.46)
            h,w=rng.uniform(.16,.46),rng.uniform(.025,.070)
            leaves.leaf((x,h*.49,z),(rng.uniform(-.4,.4),1,rng.uniform(-.5,.5)),h,w,.033,
                        rng.choice(('leaf_gold','fern_green','leaf_deep')))
    else:
        for i in range(8):
            a = rng.random()*math.tau
            x,z = math.cos(a)*rng.uniform(.22,.77),math.sin(a)*rng.uniform(.26,.70)
            y = rng.uniform(.29,.70)
            stem(p,[((0,.035,0),.028),((x*.55,y*.72,z*.5),.018),((x,y,z),.01)],sides=5)
            cloud(p,leaves,(x,y,z),(.36,.25,.33),26,.48,('leaf_deep','leaf_gold'))
    leaves.finish()
    return p


def rock(p, x, y, z, w, h, d, moss=.5, mat='slate'):
    rng = p.rng
    p.blob(1,(x,y+h*.44,z),mat,scale=(w*.53,h*.57,d*.54),jitter=.21,subdiv=2)
    if moss:
        for i in range(5):
            dx,dz=rng.uniform(-.31,.31)*w,rng.uniform(-.30,.30)*d
            sy=h*.92-.34*h*math.hypot(dx/w,dz/d)
            p.blob(1,(x+dx,y+sy,z+dz),'moss',scale=(w*.24,moss*.125+h*.061,d*.26),jitter=.19,subdiv=1)


def boulders():
    p=Prop('mossy_boulders')
    rock(p,-.42,0,-.05,1.92,.97,1.37,.8)
    rock(p,.62,.03,.21,1.15,.60,.88,.5,'slate_dark')
    rock(p,-.97,.015,.55,.52,.34,.56,.3)
    return p


def cliff():
    p=Prop('cliff_strata')
    rng=p.rng
    # Broken bedding planes, protruding faces and green seams.
    for row in range(4):
        y=.30+row*.69
        for col in range(4):
            x=(col-1.50)*1.17+(row%2-.5)*.39
            if (row,col) in ((3,0),(2,3)):
                continue
            w,h,d=rng.uniform(1.26,1.75),rng.uniform(.68,.93),rng.uniform(1.48,2.43)
            outline=[(-.49,-.34),(.14,-.48),(.47,-.32),(.49,.15),(.14,.49),(-.38,.42),(-.56,.10)]
            rings=[[(x+u*w*f,y+dy,z*d*f+dz) for u,z in reversed(outline)]
                   for f,dy,dz in ((.93,-h*.53,0),(1.07,-h*.19,.17),(.95,h*.37,.12),(.78,h*.52,0))]
            p.loft(rings,'slate' if (row+col)%3 else 'slate_dark',close_top=True,close_bottom=True)
            if (row+col)%2:
                p.blob(1,(x+.14,y+h*.28,d*.47),'moss',scale=(w*.47,.11,d*.17),jitter=.28,subdiv=1)
    return p


def steps():
    p=Prop('stone_steps')
    for i in range(7):
        y=.127+i*.246
        z=1.46-i*.49
        for j in range(3):
            x=(j-1)*.91+(i%2)*.033
            h=y+.127
            p.box((.93,h,.50),(x,h*.5,z),rot=(0,(j-1)*1.3,0),mat='slate',bevel=.047,jitter=.022)
            if (i+j)%3==0:
                p.blob(1,(x+.29,h-.023,z+.19),'moss',scale=(.30,.054,.20),subdiv=1)
    p.anchor('lower_approach',(0,0,1.86))
    p.anchor('upper_approach',(0,1.73,-1.75))
    return p


def bridge():
    p=Prop('footbridge')
    z0,z1=-2.95,2.95
    arch=lambda z:.13+.24*math.cos(z/2.95*math.pi/2)
    for i in range(23):
        z=z0+(i+.5)*(z1-z0)/23
        y=arch(z)
        p.box((2.83+p.rng.uniform(-.065,.08),.13,.255),(0,y-.06,z),rot=(p.rng.uniform(-2,2),0,0),
              mat='timber' if i%6 else 'endgrain',bevel=.022,jitter=.013,grain='x')
    for side in (-1,1):
        x=side*1.31
        posts=[-2.8,-1.50,-.07,1.36,2.8]
        for z in posts:
            y=arch(z)
            p.box((.17,1.14,.19),(x,y+.45,z),mat='timber',bevel=.028,taper=(.78,.87))
            p.torus(.122,.016,(x,y+.72,z),mat='bronze_trim',segs=9,rsegs=4)
        for a,b in zip(posts,posts[1:]):
            for d in (.70,.37):
                p.bar((x,arch(a)+d,a),(x,arch(b)+d,b),.10,.10,'timber')
        p.bar((x*.72,.05,-2.93),(x*.72,.14,.01),.18,.22,'timber')
        p.bar((x*.72,.14,.01),(x*.72,.05,2.93),.18,.22,'timber')
    for z in (-2.38,2.39):
        for x in (-.96,.96):
            rock(p,x,0,z,.66,.46,.57,.26)
    p.anchor('south_entry',(0,0,3.06))
    p.anchor('north_entry',(0,0,-3.06))
    return p


def lantern(p,x,y,z,scale=1):
    with p.at((x,y,z),scale=scale):
        p.cyl(.165,.17,(0,.16,0),mat='lantern_glass',segs=7,smooth=False)
        p.cyl(.21,.054,(0,.052,0),mat='iron_band',segs=7)
        p.cyl(.24,.115,(0,.287,0),mat='bronze_trim',segs=7,r2=.065,smooth=False)
        for j in range(6):
            a=j*math.tau/6
            xx,zz=.17*math.cos(a),.17*math.sin(a)
            p.bar((xx,.063,zz),(xx,.253,zz),.027,.027,'iron_band',bevel=0)


def fence():
    p=Prop('timber_fence')
    for x in (-1.50,0,1.50):
        stem(p,[((x,0,0),.14),((x+.02,.66,.02),.117),((x-.01,1.10,0),.092)],'timber',7)
    for x in (-.74,.74):
        for y in (.41,.79):
            p.bar((x-.74,y-.034,-.025),(x+.72,y+.036,.045),.133,.142,'timber',jitter=.02)
    return p


def sign():
    p=Prop('old_waypost')
    stem(p,[((-.28,0,0),.16),((-.32,1.20,.04),.13),((-.38,2.35,-.04),.091)],'timber')
    p.prism([(-.77,-.17),(.36,-.17),(.66,.04),(.37,.22),(-.77,.20)],.11,(.04,1.69,.08),
            mat='timber',bevel=.023,jitter=.018)
    for x,y in [(-.44,1.66),(-.11,1.67),(.20,1.64)]:
        p.bar((x-.065,y-.07,.151),(x+.04,y+.08,.151),.017,.014,'bronze_trim',bevel=0)
        p.bar((x+.04,y+.08,.151),(x+.10,y+.015,.151),.017,.014,'bronze_trim',bevel=0)
    p.bar((-.37,2.10,0),(.49,2.11,.01),.10,.11,'timber')
    p.torus(.11,.018,(.4,1.94,.024),axis='z',mat='iron_band',segs=9,rsegs=4)
    lantern(p,.4,1.50,.015,.78)
    return p


def glowing_mushrooms():
    p=Prop('lumen_mushrooms')
    rng=p.rng
    for i in range(9):
        x,z=rng.uniform(-.52,.52),rng.uniform(-.46,.46)
        h,r=rng.uniform(.16,.56),rng.uniform(.12,.28)
        stem(p,[((x,0,z),r*.22),((x+.023,h*.61,z),r*.15),((x+.063,h,z+.019),r*.17)],'mushroom_stem',7)
        p.lathe([(0,h-.045),(r*.42,h-.04),(r*.93,h-.011),(r,h+.018),(r*.84,h+.076),(r*.54,h+.134),(0,h+.162)],
                (x+.063,0,z+.019),mat='lumen_cap',segs=11,jitter=.012,smooth=True)
        for j in range(3):
            a=j*math.tau/3+i
            p.blob(r*.10,(x+.063+r*.52*math.cos(a),h+.112,z+.019+r*.52*math.sin(a)),
                   'mushroom_stem',scale=(1,.34,1),subdiv=1)
    rock(p,.18,0,.59,.78,.28,.45,.2,'slate_dark')
    return p


def crystal_cluster():
    p=Prop('crystal_cluster')
    rock(p,0,0,0,1.48,.40,1.18,.12,'slate_dark')
    for x,z,h,r,rz in [(0,.04,1.42,.27,-10),(.42,.13,.86,.19,-24),(-.37,.19,.94,.18,23),
                       (.17,-.33,1.10,.18,-12),(-.47,-.19,.62,.16,29),(.55,-.22,.56,.12,-31)]:
        p.lathe([(0,0),(r,0),(r,h*.70),(r*.62,h*.91),(0,h)],(x,.18,z),
                mat='crystal_teal' if h<1.3 else 'crystal_rim',segs=6,smooth=False,rot=(7,16,rz))
        p.box((r*.17,h*.53,.019),(x+.09,.19+h*.43,z+r*.60),rot=(4,23,rz),mat='crystal_rim',bevel=0)
    return p


def vines(p,x,y,z,length,side):
    rng=p.rng
    for i in range(4):
        dx=(i-1.5)*.21
        coords=[(x+dx+math.sin(j*.88+i)*.13,y-length*j/8,z+.20+math.sin(j*.58+i)*.06) for j in range(9)]
        stem(p,[(co,.019+.018*(1-j/9)) for j,co in enumerate(coords)],'moss',5)
    leaf=Spray(p)
    for _ in range(39):
        d=rng.random()
        x1=x+math.sin(d*19+side)*.31+rng.uniform(-.41,.41)
        leaf.leaf((x1,y-length*d,z+.26),(rng.choice((-1,1)), -.42, .31),
                  rng.uniform(.25,.46),.17,.031,rng.choice(('leaf_gold','leaf_deep')))
    leaf.finish()


def cave():
    p=Prop('vine_cave_entry')
    for side in (-1,1):
        rock(p,side*2.27,0,-.24,1.95,1.44,2.40,.38,'slate_dark')
        rock(p,side*2.04,1.16,-.06,1.70,1.66,2.07,.40)
        rock(p,side*1.59,2.42,-.19,1.46,1.20,2.30,.37)
        rock(p,side*2.95,0,.55,1.68,.77,1.02,.48)
    rock(p,.20,3.11,-.21,4.02,1.16,2.52,.64,'slate_dark')
    rock(p,-.38,3.79,-.62,2.62,.97,1.54,.34)
    vines(p,-1.66,3.51,1.06,2.07,-1)
    vines(p,1.77,3.44,1.12,2.26,1)
    p.anchor('cave_threshold',(0,0,1.15))
    return p


def ruined_column():
    p=Prop('ruined_column')
    p.box((1.29,.23,1.21),(0,.117,0),mat='carved_stone',bevel=.06,jitter=.033)
    p.box((1.08,.19,1.02),(0,.32,0),rot=(0,5,0),mat='slate',bevel=.043)
    p.lathe([(0,.37),(.55,.37),(.52,.47),(.39,.63),(.405,.73),(.34,2.06),(.31,2.24),(0,2.25)],
            pos=(.025,0,.03),mat='carved_stone',segs=12,rot=(2,0,-5),jitter=.041,smooth=False)
    rock(p,.62,0,.31,.68,.32,.63,.41)
    rock(p,-.30,2.03,-.029,.90,.30,.79,.40,'slate_dark')
    p.torus(.486,.038,(.04,.568,0),mat='slate_dark',segs=12,rsegs=4)
    return p


def altar():
    p=Prop('lunar_altar')
    for y,w,d,h,m in [(0,3.25,2.32,.20,'slate_dark'),(.20,2.76,1.97,.22,'carved_stone'),
                      (.42,2.19,1.54,.68,'slate'),(1.10,2.61,1.78,.22,'carved_stone')]:
        p.box((w,h,d),(0,y+h/2,0),mat=m,bevel=.070,jitter=.024)
    p.prism([(-.41,-.22),(.50,-.22),(.55,.41),(-.12,.49),(-.45,.22)],.30,(0,1.60,-.61),mat='slate_dark',bevel=.055)
    for k in range(16):
        a,b=(k+.10)*math.tau/18,(k+.9)*math.tau/18
        p.bar((.270*math.cos(a),1.60+.27*math.sin(a),-.444),(.27*math.cos(b),1.60+.27*math.sin(b),-.444),
              .024,.020,'lumen_rune',bevel=0)
    p.bar((0,1.37,-.40),(0,1.84,-.40),.021,.021,'lumen_rune',bevel=0)
    for x in (-1.21,1.24):
        p.blob(1,(x,.56,.72),'moss',scale=(.37,.18,.27),subdiv=2)
    return p


def temple():
    p=Prop('temple_threshold')
    for y,w,d,h in [(.0,6.65,2.4,.20),(.20,6.06,2.09,.24),(.44,5.74,1.66,.24)]:
        p.box((w,h,d),(0,y+h*.5,.14),mat='slate' if y==0 else 'carved_stone',bevel=.060,jitter=.027)
    for side in (-1,1):
        x=side*2.01
        for i in range(6):
            y=.68+i*.49
            p.box((1.02+(i%2)*.15,.475,1.29),(x,y+.245,-.06),rot=(0,side*(i%3-1)*2.2,0),
                  mat='slate' if i%3 else 'carved_stone',bevel=.052,jitter=.025)
        p.box((1.30,.20,1.39),(x,3.63,-.055),mat='carved_stone',bevel=.044)
        vines(p,x+side*.22,4.38,.78,2.34,side)
        for z in (.56,-.52):
            rock(p,side*2.93,0,z,1.52,.87,.97,.56)
    for i in range(13):
        a,b=math.pi*(i+.015)/13,math.pi*(i+.985)/13
        outer=2.02+(.16 if i==6 else .02)
        points=[(r*math.cos(t),r*math.sin(t)) for r,t in ((1.48,a),(outer,a),(outer,b),(1.48,b))]
        p.prism(points,1.24,(0,3.74,-.14),mat='carved_stone' if i in (2,6,10) else 'slate',bevel=.039,jitter=.019)
    for side in (-1,1):
        x=side*2.02
        for i in range(3):
            yy=1.82+i*.39
            p.prism([(-.08,0),(0,-.11),(.08,0),(0,.10)],.026,(x,yy,.637),mat='lumen_rune',bevel=0)
    p.anchor('temple_threshold',(0,.67,-.25))
    return p


def fallen_log():
    p=Prop('fallen_log')
    path=[((-2.06,.45,.22),.49),((-1.29,.53,.18),.55),((-.23,.45,-.09),.43),
          ((1.02,.48,.28),.38),((2.0,.51,.48),.32)]
    stem(p,path,'bark',13,.21)
    p.cyl(.345,.027,(2.015,.52,.49),axis='x',mat='endgrain',segs=13)
    for k in range(3):
        p.torus(.17+k*.048,.014,(2.031,.52,.49),axis='x',mat='timber',segs=15,rsegs=4)
    for x,z,y in [(-1.4,-.4,1.14),(.32,.04,1.03),(-.47,.84,.60)]:
        end=(x+.42,y,z)
        stem(p,[((x,.49,.18),.18),(end,.068)],sides=7)
    for x in (-1.66,-1.05,-.47,.24,.74,1.26):
        p.blob(1,(x,.91,.30),'moss',scale=(.44,.078,.27),subdiv=2)
    return p


def chest():
    p=Prop('ironbound_chest')
    p.box((1.25,.60,.77),(0,.304,0),mat='timber',bevel=.046)
    rings=[]
    for x in (-.66,.66):
        rings.append([(x,.604+math.sin(a)*.246,.416*math.cos(a)) for a in
                      [i*math.pi/8 for i in range(9)]]+[(x,.578,-.417),(x,.578,.417)])
    p.loft([list(reversed(ring)) for ring in rings],'endgrain',close_top=True,close_bottom=True)
    for x in (-.47,.47):
        p.box((.113,.57,.813),(x,.339,0),mat='iron_band',bevel=.015)
        for i in range(8):
            a,b=i*math.pi/8,(i+1)*math.pi/8
            p.bar((x,.607+math.sin(a)*.252,.425*math.cos(a)),
                  (x,.607+math.sin(b)*.252,.425*math.cos(b)),.031,.113,'iron_band',bevel=.007)
        for y in (.12,.31,.52):
            p.blob(.028,(x,y,.422),'bronze_trim',subdiv=1)
    p.box((.23,.257,.064),(0,.44,.421),mat='bronze_trim',bevel=.018)
    p.box((.055,.098,.019),(0,.447,.462),mat='iron_band',bevel=.007)
    return p


def assets():
    yield tree('oak_canopy',7.1,.53,2.38,[(.59,4,.91),(.77,3,.86),(.92,2,.56)])
    yield tree('silver_birch',7.8,.30,1.76,[(.58,3,.80),(.73,4,.83),(.88,3,.61),(.96,2,.47)],
               habit='birch',shades=('leaf_cool','leaf_gold'),bark='silver_bark')
    yield tree('moon_cedar',8.8,.40,2.31,[(.46,5,1),(.63,4,.81),(.78,5,.65),(.91,4,.47),(.99,2,.27)],
               habit='cedar',shades=('leaf_deep','leaf_cool'))
    yield tree('stream_willow',6.6,.45,2.46,[(.65,5,.91),(.85,4,.79),(.96,2,.63)],
               habit='willow',shades=('leaf_cool','leaf_gold'))
    yield tree('ridge_pine',8.25,.41,2.58,[(.62,3,.73),(.84,4,.98),(.94,3,.67)],habit='pine')
    yield tree('ancient_heartwood',12.25,1.31,4.51,[(.58,4,.76),(.75,4,.94),(.91,4,.76),(.98,3,.65)],ancient=True)
    yield roots()
    for name in ('fern_cluster','wildflowers','meadow_grass','bramble_shrub'):
        yield understory(name)
    for build in (boulders,cliff,steps,bridge,fence,sign,glowing_mushrooms,crystal_cluster,cave,
                  ruined_column,altar,temple,fallen_log,chest):
        yield build()


def export(path, roots, vertex_colors='MATERIAL'):
    bpy.ops.object.select_all(action='DESELECT')
    for root in roots:
        for obj in [root, *root.children_recursive]:
            obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format='GLB', use_selection=True,
        export_image_format='JPEG', export_jpeg_quality=86, export_animations=False,
        export_vertex_color=vertex_colors,
        export_cameras=False, export_lights=False, export_extras=False, export_yup=True,
    )


def main():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    OUT.mkdir(parents=True, exist_ok=True)
    names = set(PALETTE) - {'earth','trail','creek','water_foam','fall_water'}
    roots, inventory = [], {}
    with tempfile.TemporaryDirectory(prefix='moonshade-kit-') as temp:
        make_materials(Path(temp), names)
        for prop in assets():
            tris, count = tri_count(prop), len(prop.bms)
            assert 0 < tris <= (14000 if prop.name == 'ancient_heartwood' else 9500), (prop.name,tris)
            assert count <= 7, (prop.name,count)
            root = prop.build()
            roots.append(root)
            for obj in root.children:
                if obj.type == 'MESH' and not any(n.type=='TEX_IMAGE' for n in obj.data.materials[0].node_tree.nodes):
                    obj.data.uv_layers.remove(obj.data.uv_layers.active)
            bpy.context.view_layer.update()
            box = [obj.matrix_world@Vector(c) for obj in root.children if obj.type=='MESH' for c in obj.bound_box]
            game_box = [(v.x, v.z, -v.y) for v in box]
            inventory[prop.name] = {'triangles': tris, 'materials': count,
                'bounds': [[round(f(v[i] for v in game_box),3) for i in range(3)] for f in (min,max)]}
            print(f'{prop.name}: {tris} triangles across {count} materials', flush=True)
        export(OUT/'forest-kit.glb', roots)
        (OUT/'kit-inventory.json').write_text(json.dumps(inventory, indent=2)+'\n')


if __name__ == '__main__':
    main()
