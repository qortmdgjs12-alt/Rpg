"""Bake the Moonshade Forest terrain GLB and world-space layout data."""
import json
import math
import tempfile
import sys
from pathlib import Path
from random import Random

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_moonshade_kit import OUT, export, make_materials
from kit import material

BOUNDARY = [-31, -30, 30, 25]  # Xmin, Zmin, Xmax, Zmax
CELL = .5
# X, Y (water surface), Z, half width. Consecutive 3D points describe both falls.
STREAM = [
    (17.7,6.46,-28.9,1.48), (16.4,6.40,-22.0,1.37), (15.1,6.34,-17.35,1.23),
    (14.9,6.28,-15.1,1.32), (14.80,5.23,-14.76,1.32),
    (14.72,2.40,-14.18,1.43), (14.54,1.16,-13.37,2.03),
    (13.2,1.08,-10.47,2.38), (12.4,1.04,-7.7,2.00),
    (9.6,.98,-3.9,1.56), (8.1,.94,-.25,1.38),
    (5.2,.88,1.85,1.46), (3.65,.87,2.63,1.51), (3.23,.43,2.92,1.62),
    (.40,.41,4.36,1.70),(-5.1,.38,5.95,1.78),(-11.8,.36,7.23,1.89),
    (-17.6,.34,6.69,1.74),(-23.7,.31,7.46,1.64),(-31.0,.26,10.0,1.53),
]
DISTRICTS = {
    'entrance': {'label':'숲 입구', 'bounds':[-20,11,-3,24], 'focus':[-11.8,16.1], 'priority':10},
    'creek': {'label':'달빛 개울', 'bounds':[-24,2,7,12], 'focus':[-11.8,7.2], 'priority':20},
    'heartwood': {'label':'고대 수목 지대', 'bounds':[-22,-10,8,4], 'focus':[-8.7,-4.5], 'priority':10},
    'cliff': {'label':'폭포 절벽', 'bounds':[8,-21,26,5], 'focus':[15,-13], 'priority':20},
    'cave': {'label':'숨겨진 동굴', 'bounds':[12,10,26,22], 'focus':[18.4,16.8], 'priority':20},
    'ruins': {'label':'고대 유적', 'bounds':[-23,-22,3,-10], 'focus':[-11,-16.7], 'priority':15},
    'sanctum': {'label':'숲 최심부', 'bounds':[4,-29,18,-19], 'focus':[10,-24.4], 'priority':25},
}
# Route nodes are junctions or POIs. Each path joins the node coordinates exactly.
NODES = {
    'town-link':(-12.1,23.3), 'waypost':(-12.25,16.48), 'bridge-south':(-11.8,10.40),
    'bridge-north':(-11.8,4.06), 'grove-fork':(-10.25,-1.25), 'cliff-foot':(8.0,6.22),
    'cliff-overlook':(22.7,-9.6), 'upper-shelf':(19.6,-18.6), 'temple-front':(10.0,-24.2),
    'rim-bridge-east':(19.58,-21.2), 'rim-bridge-west':(13.32,-21.2),
    'cave-mouth':(18.4,17.5), 'cave-cache':(18.96,15.73),
    'ruins-gate':(-10.2,-12.0), 'arena-center':(-11.0,-16.7), 'north-saddle':(1.6,-19.4),
}
# Endpoints are prepended/appended below. Routes carry metres and no camera-engine settings.
ROUTES = [
    ('town-link','waypost',2.9,'dirt',[(-13.15,20.53),(-12.80,18.70)]),
    ('waypost','bridge-south',2.7,'dirt',[(-11.16,14.18),(-11.32,12.78)]),
    ('bridge-south','bridge-north',2.70,'bridge',[]),
    ('bridge-north','grove-fork',2.68,'dirt',[(-11.10,2.80),(-10.56,.76)]),
    ('grove-fork','ruins-gate',2.85,'dirt',[(-12.9,-4.58),(-12.45,-8.42)]),
    ('ruins-gate','arena-center',3.04,'stone',[(-10.32,-14.22)]),
    ('arena-center','north-saddle',2.65,'stone',[(-6.6,-17.71),(-1.6,-18.15)]),
    ('north-saddle','temple-front',2.34,'dirt',[(3.6,-21.10),(6.1,-22.62)]),
    ('bridge-south','cliff-foot',2.21,'dirt',[(-7.1,11.05),(-1.42,10.4),(4.8,8.40)]),
    ('cliff-foot','cliff-overlook',1.78,'dirt',[(13.4,4.5),(17.1,2.57),(22.10,-1.84),(22.5,-5.4)]),
    ('cliff-overlook','upper-shelf',1.75,'dirt',[(22.5,-12.26),(22.5,-15.45),(21.40,-17.78)]),
    ('upper-shelf','rim-bridge-east',1.95,'stone',[(20.2,-19.85)]),
    ('rim-bridge-east','rim-bridge-west',2.45,'bridge',[]),
    ('rim-bridge-west','temple-front',1.95,'stone',[(12.8,-22.85)]),
    ('cliff-foot','cave-mouth',1.58,'dirt',[(10.8,8.23),(12.4,11.5),(14.65,14.55)]),
    ('cave-mouth','cave-cache',1.77,'dirt',[(18.73,16.55)]),
]
STAIRS = [(22.50,-3.95,0),(22.50,-13.80,0)]
ARENAS = [
    {'id':'grove-hunt','centerXZ':[-7.25,-5.55],'radii':[5.6,3.4],'role':'hunt'},
    {'id':'blackfang-rakan','centerXZ':[-11,-16.7],'radii':[6.3,4.0],'role':'miniboss-reserved','reservedFor':'검은 송곳니 라칸'},
    {'id':'cave-elite','centerXZ':[22.15,16.68],'radii':[2.40,1.90],'role':'elite-reserved'},
]


def mix(a,b,t):
    return a+(b-a)*t


def smooth(a,b,x):
    t=max(0,min(1,(x-a)/(b-a)))
    return t*t*(3-2*t)


def interpolate_stream(x,z):
    best = (float('inf'),0,0)
    for (a,y,b,w),(c,yy,d,ww) in zip(STREAM,STREAM[1:]):
        dx,dz=c-a,d-b
        t=max(0,min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)))
        dist=(x-a-t*dx)**2+(z-b-t*dz)**2
        if dist<best[0]:
            best=(dist,mix(y,yy,t),mix(w,ww,t))
    return math.sqrt(best[0]),best[1],best[2]


def height(x,z):
    y=.83+.18*math.sin(x*.37+z*.19)+.145*math.cos(z*.49-x*.11)
    y+=.61*smooth(1,11,-z)
    y+=2.31*smooth(7.9,13.65,-z)
    y+=2.74*smooth(17,24,-z)
    # East cliff is a separate, asymmetric high shelf with a steep front cut.
    east=smooth(5,12,x)*(1-smooth(23.8,29,x))
    y+=east*(1.45*smooth(-.5,9,-z)+2.63*smooth(12.75,15.36,-z)-2.24*smooth(18.0,24.1,-z))
    hill=smooth(8.2,1.7,math.hypot(x-24.1,(z-17.2)*.78))
    y+=hill*.96
    for cx,cz,rx,rz,target in [(-11,-16.7,6.5,4.10,3.82),(-7.25,-5.55,5.76,3.62,1.41),(22.15,16.68,2.75,2.22,1.43)]:
        r=math.hypot((x-cx)/rx,(z-cz)/rz)
        y=mix(target,y,smooth(.78,1.26,r))
    if -15.55 < z < -11.94:
        # Cut a constant grade through the eastern shelf for the two short stair flights.
        stair_y=mix(4.6023,7.5739,(-11.94-z)/3.61)
        y=mix(y,stair_y,1-smooth(1.12,2.0,abs(x-22.5)))
    dist,water,w=interpolate_stream(x,z)
    bank=max(y,water+.30)
    if dist<w*1.65:
        y=mix(water-.63,bank,smooth(.65,1.26,dist/w))
        y=mix(y,bank,smooth(1.26,1.65,dist/w))
    return y


def xyz(point, offset=0):
    x,z=point
    return [round(x,4),round(height(x,z)+offset,4),round(z,4)]


def routes():
    return [{'from':a,'to':b,'width':w,'surface':kind,
             'centerline':[xyz(p,0) for p in [NODES[a],*middle,NODES[b]]]}
            for a,b,w,kind,middle in ROUTES]


def catmull(points, subdivisions=9):
    for i in range(len(points)-1):
        a,b,c,d=points[max(0,i-1)],points[i],points[i+1],points[min(len(points)-1,i+2)]
        for j in range(subdivisions):
            t=j/subdivisions
            yield tuple(.5*(2*w+(-v+x)*t+(2*v-5*w+4*x-y)*t*t+(-v+3*w-3*x+y)*t**3)
                        for v,w,x,y in zip(a,b,c,d))
    yield points[-1]


def mesh(name, vertices, faces, mat, uv=None, colors=None):
    data=bpy.data.meshes.new(name)
    data.from_pydata([(x,-z,y) for x,y,z in vertices],[],faces)
    data.update()
    obj=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(material(mat))
    if uv is not None:
        layer=data.uv_layers.new()
        for loop in data.loops:
            layer.data[loop.index].uv=uv[loop.vertex_index]
    if colors is not None:
        layer=data.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        for i,color in enumerate(colors):
            layer.data[i].color=(*color,1)
    for poly in data.polygons:
        poly.use_smooth=True
    return obj


def strip(name, centers, widths, mat, project=False, roughness=0):
    vertices, faces, uv = [], [], []
    length=0.
    for i,(x,y,z) in enumerate(centers):
        a,b=centers[max(0,i-1)],centers[min(len(centers)-1,i+1)]
        dx,dz=b[0]-a[0],b[2]-a[2]
        norm=math.hypot(dx,dz)
        if i:
            length+=math.dist(centers[i-1],centers[i])
        for j,u in enumerate((-1,-.56,0,.56,1)):
            lateral=widths[i]*u*(1+roughness*math.sin(i*.84+j*.34))
            xx,zz=x+dz*lateral/norm,z-dx*lateral/norm
            yy=height(xx,zz)+.047+roughness*.09 if project else y
            vertices.append((xx,yy,zz))
            uv.append((.5+u*.5,length/2.6))
        if i:
            for j in range(4):
                a0=(i-1)*5+j
                faces.append((a0,a0+5,a0+6,a0+1))
    return mesh(name,vertices,faces,mat,uv)


def build_ground():
    x0,z0,x1,z1=BOUNDARY
    xs=[x0+CELL*i for i in range(round((x1-x0)/CELL)+1)]
    zs=[z0+CELL*i for i in range(round((z1-z0)/CELL)+1)]
    verts,faces,uv,colors,heights=[],[],[],[],[]
    for j,z in enumerate(zs):
        row=[]
        for i,x in enumerate(xs):
            y=round(height(x,z),4)
            row.append(y)
            verts.append((x,y,z))
            uv.append((x/3.4,z/3.4))
            wet,w,ww=interpolate_stream(x,z)
            if wet<ww:
                color=(.56,.72,.77)
            else:
                t=.58+.23*math.sin(x*.49+z*.38)+.13*math.sin(x*1.22-z*1.1)+.053*math.cos((x+z)*5.4)
                # Keep the tint inside glTF's normalized vertex-color range.
                color=(.69+.27*t,.76+.23*t,.64+.26*t)
            colors.append(color)
            if i<len(xs)-1 and j<len(zs)-1:
                k=len(xs)*j+i
                faces.append((k,k+len(xs),k+len(xs)+1,k+1))
        heights.append(row)
    ground=mesh('Forest soil and staggered terrain shelves',verts,faces,'earth',uv,colors)
    perimeter=[*verts[:len(xs)],*[verts[j*len(xs)+len(xs)-1] for j in range(1,len(zs))],
               *verts[-2:-len(xs)-1:-1],*[verts[j*len(xs)] for j in range(len(zs)-2,0,-1)]]
    bottom=[(x,-1.12,z) for x,y,z in perimeter]
    n=len(perimeter)
    skirt=mesh('Terrain cutaway rim',[*perimeter,*bottom],[(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)],
               'slate_dark',[(x/2.4,(y+z*.58)/2.4) for x,y,z in [*perimeter,*bottom]])
    payload={'origin':[x0,z0],'cellSize':CELL,'columns':len(xs),'rows':len(zs),'samples':heights}
    # Compact rows keep the heightfield easy to consume without a binary parser.
    f=OUT/'heightfield.json'
    lines=[json.dumps(row,separators=(',',':')) for row in heights]
    f.write_text(json.dumps({k:v for k,v in payload.items() if k!='samples'})[:-1]+', "samples": [\n'+',\n'.join(lines)+'\n]}\n')
    return [ground,skirt]


def build_water():
    centers=list(catmull([p[:3] for p in STREAM],6))
    widths=[interpolate_stream(x,z)[2]*1.16 for x,y,z in centers]
    objects=[strip('Meandering creek and waterfall sheets',centers,widths,'creek')]
    for label,start,end in [('Cliff waterfall',3,6),('Creek cascade',12,13)]:
        band=centers[start*6:end*6+1]
        crest=[(x,y+.028,z+.065) for x,y,z in band]
        objects.append(strip(label,crest,[w*.91 for w in widths[start*6:end*6+1]],'fall_water'))
    # Bright flow threads are genuine geometry suspended on the falling sheets.
    foamverts,faces=[],[]
    rng=Random(32)
    for start,end,count in [(18,42,28),(58,80,16)]:
        for i in range(count):
            k=rng.randrange(start,min(end,len(centers)-2))
            a,b=centers[k],centers[k+1]
            dx,dz=b[0]-a[0],b[2]-a[2]
            norm=max(.001,math.hypot(dx,dz))
            u=(dz/norm,0,-dx/norm)
            offset=rng.uniform(-.85,.85)*widths[k]
            stretch=rng.uniform(.30,.86)
            half=rng.uniform(.015,.053)
            base=len(foamverts)
            for point,side in [(a,-1),(a,1),(tuple(mix(x,y,stretch) for x,y in zip(a,b)),1),(tuple(mix(x,y,stretch) for x,y in zip(a,b)),-1)]:
                foamverts.append((point[0]+u[0]*(offset+side*half),point[1]+.043,point[2]+u[2]*(offset+side*half)+.014))
            faces.append(tuple(range(base,base+4)))
    objects.append(mesh('Falls surface foam',foamverts,faces,'water_foam'))
    return objects


def build_paths(route_data):
    objects=[]
    for route in route_data:
        kind=route['surface']
        if kind=='bridge':
            continue
        centers=list(catmull(route['centerline']))
        widths=[route['width']*.5]*len(centers)
        objects.append(strip(route['from']+'--'+route['to'],centers,widths,
                      'trail' if kind=='dirt' else 'slate',project=True,roughness=.11))
    return objects


def placements(route_data):
    items=[]
    rng=Random(14721)
    def add(asset,x,z,s=1,y=None,yaw=None):
        pos=xyz((x,z))
        if y is not None:
            pos[1]=round(y,4)
        vec=[s,s,s] if isinstance(s,(int,float)) else list(s)
        items.append({'asset':asset,'position':pos,'yaw':round(rng.uniform(-math.pi,math.pi) if yaw is None else yaw,4),
                      'scale':[round(v,4) for v in vec]})
    add('footbridge',-11.8,7.23,.99,.73,0)
    add('footbridge',16.45,-21.2,(.95,1,1.02),8.46,math.pi/2)
    add('old_waypost',-14.62,16.25,1.10,yaw=-.27)
    add('old_waypost',-9.05,10.56,.73,yaw=-.11)
    add('old_waypost',8.36,10.0,.76,yaw=.43)
    add('old_waypost',7.4,-23.06,.86,yaw=.08)
    for x,z,ry in [(-15.9,19.3,1.37),(-16.18,16.24,1.72),(-9.8,19.62,1.84),(-14.15,11.2,1.15),(-9.0,8.7,1.1),
                   (21.25,-9.44,1.79),(20.7,-11.92,1.31),(12.6,-24.64,1.16)]:
        add('timber_fence',x,z,1,yaw=ry)
    # The cliff is open on the right where the switchback climbs.
    for x,z,y,s,r in [(9.75,-13.9,1.2,(1.03,1.22,1.15),.08),(9.4,-14.92,3.7,(1.04,.94,1.02),-.12),
                      (19.15,-14.48,1.24,(1.14,1.35,1.15),-.12),(18.42,-15.42,3.95,(.96,.78,1.32),.31),
                      (11.34,-10.72,.78,(.60,.66,.83),.30),(16.7,-11.28,.72,(.66,.63,.90),-.19),
                      (24,-16.9,3.31,(.83,1.30,.89),.28),(12.35,-18.2,4.1,(.87,.89,1.2),-.27),
                      (-16.89,-11.02,1.78,(.83,.56,.71),-.29),(-21.58,-12.42,1.68,(.82,.76,1.24),.25)]:
        add('cliff_strata',x,z,s,y,r)
    stairs=[]
    for x,z,yaw in STAIRS:
        low=(x,z+1.86)
        high=(x,z-1.75)
        lo,hi=height(*low),height(*high)
        rise=max(.39,hi-lo)
        flights=2 if rise>2 else 1
        for i in range(flights):
            z0=mix(low[1],high[1],i/flights)
            add('stone_steps',x,z0-1.86/flights,(.77,rise/(1.73*flights),1/flights),lo+i*rise/flights,yaw)
        stairs.append({'asset':'stone_steps','lower':xyz(low),'upper':xyz(high),'ascentVector':[0,0,-1],
                       'verticalRise':round(rise,3),'flights':flights,'width':2.06})
    add('vine_cave_entry',18.86,15.77,1.16,yaw=-.20)
    for x,z,s in [(20.3,13.27,1.12),(23.1,14.9,1.04),(20.60,12.1,.68)]:
        add('cliff_strata',x,z,(s,.59*s,s),y=height(x,z)-.12,yaw=-.25)
    add('ironbound_chest',19.53,15.12,.91,yaw=-.36)
    add('exposed_roots',16.32,16.09,.79,yaw=-.7)
    for x,z,s in [(16.28,16.34,1.25),(20.1,17.46,1.06),(22.77,18.72,1.05),
                  (10.6,-10.86,.65),(17.1,-10.73,.86),(2.71,4.0,.67)]:
        add('lumen_mushrooms',x,z,s)
    for x,z,s in [(17.8,16.42,1.03),(20.48,15.92,1.1),(22.89,16.8,.65),(17.05,-9.3,1.10),(11.53,-13.46,.55)]:
        add('crystal_cluster',x,z,s)
    add('lunar_altar',-11.13,-20.32,1.12,yaw=.10)
    for x,z,s in [(-16.89,-14.55,1),(-17.95,-18.45,.9),(-14.5,-21.14,1.31),(-7.56,-21.20,1.12),
                  (-5.91,-18.75,1.03),(-5.48,-15.08,.83),(-14.2,-12.93,.83),(-7.43,-12.84,.96)]:
        add('ruined_column',x,z,s)
    add('temple_threshold',10.0,-26.50,1.21,yaw=.06)
    add('ancient_heartwood',4.37,-26.82,1.12,yaw=.58)
    add('ancient_heartwood',-6.10,-8.72,1.03,yaw=-.43)
    add('exposed_roots',-2.55,-9.23,1.13,yaw=-.24)
    add('exposed_roots',1.6,-25.17,1.47,yaw=-.47)
    for x,z,s in [(-17.68,1.53,.9),(-18.98,10.81,.71),(1.6,-2.9,.89),(16.27,6.99,.92),(5.49,-20.6,.69)]:
        add('fallen_log',x,z,s)
    # Anchor trees keep clearing silhouettes free of trunks and readable from the showcase camera.
    trees=[
        ('stream_willow',-17.26,4.36,.74),('stream_willow',-5.3,8.41,.78),('stream_willow',3.20,6.00,.82),
        ('oak_canopy',-20.98,14.86,.78),('oak_canopy',-9.61,22.10,.75),('oak_canopy',-17.3,-3.8,1.01),
        ('oak_canopy',-21.37,-8.7,1.06),('ridge_pine',-21.9,-17.6,.97),
        ('silver_birch',-14.1,12.71,.63),('silver_birch',-13.2,-8.15,.84),
        ('moon_cedar',-16.8,-23.96,1.08),('ridge_pine',-6.47,-25.00,.99),
        ('moon_cedar',3.19,-27.9,.78),('moon_cedar',23.25,-20.38,.90),
        ('ridge_pine',25.86,-8.8,.78),('ridge_pine',27.56,6.94,.89),
        ('silver_birch',14.14,11.81,.61),('oak_canopy',24.67,18.31,.72),
        ('stream_willow',-23.84,8.91,.77),('silver_birch',-17.6,19.98,.79),
    ]
    for asset,x,z,s in trees:
        add(asset,x,z,s)
    routepoints=[[(p[0],p[2]) for p in r['centerline']] for r in route_data if r['surface']!='bridge']
    def path_distance(x,z):
        near=float('inf')
        for lane in routepoints:
            for (a,b),(c,d) in zip(lane,lane[1:]):
                dx,dz=c-a,d-b
                t=max(0,min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)))
                near=min(near,math.hypot(x-a-dx*t,z-b-dz*t))
        return near
    def kept_clear(x,z,margin):
        stream,_,width=interpolate_stream(x,z)
        if stream<width+margin or path_distance(x,z)<margin:
            return False
        return all(math.hypot((x-b['centerXZ'][0])/(b['radii'][0]+margin),
                              (z-b['centerXZ'][1])/(b['radii'][1]+margin))>1 for b in ARENAS)
    for i in range(47):
        # Mostly perimeter silhouettes, with deliberate vertical variation.
        side=i%4
        if side<2:
            x,z=(-28+rng.uniform(-1.1,2.1) if side==0 else 27+rng.uniform(-2.0,1.4),rng.uniform(-26,22))
        elif side==2:
            x,z=(rng.uniform(-28,28),-26.75+rng.uniform(-1.8,1.1))
        else:
            x,z=(rng.uniform(-26,24),rng.uniform(-8.0,10.7))
        if not kept_clear(x,z,3.0) or any(math.hypot(x-p['position'][0],z-p['position'][2])<2.4
                    for p in items if p['asset'] in ('temple_threshold','vine_cave_entry','ancient_heartwood','oak_canopy',
                        'stream_willow','moon_cedar','silver_birch','ridge_pine','cliff_strata')):
            continue
        add(rng.choice(('moon_cedar','ridge_pine','oak_canopy','silver_birch')),x,z,rng.uniform(.61,.94))
    # Rich banks and shaded skirt. Most foliage is small, spatially separated repeats.
    for i in range(590):
        if i<238:
            k=rng.randrange(8,len(STREAM)-1)
            a,b=STREAM[k],STREAM[k+1]
            t=rng.uniform(.04,.98)
            nx,nz=b[2]-a[2],-(b[0]-a[0])
            length=max(.001,math.hypot(nx,nz))
            off=(a[3]+rng.uniform(.17,1.94))*rng.choice((-1,1))
            x,z=mix(a[0],b[0],t)+nx*off/length,mix(a[2],b[2],t)+nz*off/length
        else:
            x,z=rng.uniform(-28,28),rng.uniform(-26,23.8)
        asset=rng.choices(('fern_cluster','meadow_grass','wildflowers','bramble_shrub','mossy_boulders'),
                          (.31,.34,.16,.10,.09))[0]
        margin=1.65 if asset in ('bramble_shrub','mossy_boulders') else 1.37
        if not kept_clear(x,z,margin) or abs(x)>29.5 or z<-28 or math.hypot(x-19,z-16)<2.1:
            continue
        if asset=='meadow_grass' and i%2==0:
            s=rng.uniform(.48,.88)
        else:
            s=rng.uniform(.51,1.17)
        add(asset,x,z,s)
    patches=[(-21.5,15.9,3.8),(-7.7,17.5,3.4),(.4,14.8,4.6),(11.3,19.7,3.8),
             (-18.7,-1.1,4.1),(2.5,-7.9,3.1),(20.9,-1.1,2.5),(-19.8,-23.2,3.2)]
    for cx,cz,r in patches:
        for _ in range(22):
            x,z=cx+rng.uniform(-r,r),cz+rng.uniform(-r*.66,r*.66)
            if kept_clear(x,z,1.16):
                add(rng.choice(('meadow_grass','meadow_grass','wildflowers','fern_cluster')),x,z,rng.uniform(.58,.92))
    for x,z in [(-12,8.98),(-13.9,14.8),(-8.93,3.64),(-19.4,6.1),(1.34,3.23),(8.6,-4.34),
                (10.2,-9.6),(16.4,-10.3),(22.7,-10.9),(7.3,-24.2),(-15.3,-19.35),(14.1,15.65)]:
        add('fern_cluster',x,z,.88)
    for x,z,s in [(-15.8,5.07,1.3),(-20.3,8.5,.96),(-5.9,4.22,1.05),(3.2,5.38,1.1),
                   (9.35,-9.7,1.0),(16.3,-10.8,1.50),(16.15,15.7,1.00),(-17.96,-15.1,.7)]:
        add('mossy_boulders',x,z,s)
    return items,stairs


def main():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    OUT.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='moonshade-terrain-') as temp:
        make_materials(Path(temp),{'earth','trail','slate','slate_dark','creek','water_foam','fall_water'})
        road=routes()
        # The crossing has explicit deck heights, distinct from the bed in the heightfield.
        crossings = [
            ('bridge-south','bridge-north',[-11.8,1.0963,7.23],2.48),
            ('rim-bridge-east','rim-bridge-west',[16.45,8.83,-21.2],2.35),
        ]
        bridge_data=[]
        for a,b,center,width in crossings:
            crossing=next(r for r in road if r['from']==a and r['to']==b)
            crossing['centerline']=[xyz(NODES[a]),center,xyz(NODES[b])]
            bridge_data.append({'asset':'footbridge','from':a,'to':b,'clearWidth':width,'deck':crossing['centerline']})
        items,stairs=placements(road)
        roots=build_ground()+build_water()+build_paths(road)
        export(OUT/'forest-terrain.glb',roots,vertex_colors='ACTIVE')
    zones=[{'id':key,**spec,'focus':xyz(spec['focus']),
            'focusXZ':spec['focus']} for key,spec in DISTRICTS.items()]
    for arena in ARENAS:
        arena['center']=xyz(arena['centerXZ'])
    data={'format':1,'coordinates':'metres, glTF Y up, +X east, +Z south. Angles are radians about +Y.',
          'boundsXZ':BOUNDARY,'zones':zones,'waypoints':{label:xyz(p) for label,p in NODES.items()},
          'routes':road,'stairs':stairs,
          'bridges':bridge_data,
          'viewpoints':[{'id':'falls-reveal','at':xyz((22.7,-9.6)),'lookAt':[14.8,4.3,-14.6]},
                        {'id':'heartwood-canopy','at':xyz((-11.2,-1.2)),'lookAt':[-6.1,5.6,-8.72]},
                        {'id':'temple-approach','at':xyz((10,-24.2)),'lookAt':[10,9,-26.5]}],
          'reservedEncounters':ARENAS,
          'connections':[{'waypoint':'town-link','to':'moonlit-village','status':'planned'},
                         {'waypoint':'temple-front','to':'fenri-sanctum','status':'planned'}],
          'watercourses':{'centerline':[list(p[:3]) for p in STREAM],'halfWidths':[p[3] for p in STREAM],
                           'falls':[{'id':'high-fall','fromIndex':3,'toIndex':6},
                                    {'id':'creek-cascade','fromIndex':12,'toIndex':13}]},
          'placements':items}
    header={k:v for k,v in data.items() if k!='placements'}
    (OUT/'layout.json').write_text(json.dumps(header,indent=2,ensure_ascii=False)[:-2]+',\n  "placements": [\n'+
          ',\n'.join('    '+json.dumps(item,separators=(',',':')) for item in items)+'\n  ]\n}\n')
    print(f'{len(zones)} zones, {len(road)} routes, {len(items)} shared-mesh placements')


if __name__ == '__main__':
    main()
