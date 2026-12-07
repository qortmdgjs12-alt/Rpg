# Night Express prop_sconce_1 — run: python build_sconce_v001.py [outdir]
import bpy, bmesh, math, sys, os, json
from mathutils import Vector
OUT = sys.argv[-1] if len(sys.argv) > 1 and os.path.isdir(sys.argv[-1]) else os.path.dirname(os.path.abspath(__file__))
V = bpy.app.version
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
for _m in ():pass

def mat(name, rgb, metal=0.0, rough=0.5, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    lin = lambda h: [((c/255)/12.92 if c/255 <= .04045 else (((c/255)+.055)/1.055)**2.4) for c in h]
    b.inputs['Base Color'].default_value = (*lin(rgb), 1)
    b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1); b.inputs['Emission Strength'].default_value = 1.0
    else:
        b.inputs['Emission Strength'].default_value = 0.0
    return m
brass = mat('mat_brass', (0xb8, 0x8a, 0x3e), 1.0, 0.38)
warm = mat('mat_emissive_warm', (0xff, 0xb1, 0x5e), 0.0, 0.6, emit=(0xff, 0xb1, 0x5e))

# Coordinates: Blender Z-up, wall plane y=0, protrusion toward -Y (-> +Z game after export_yup). Origin = wall contact centre.
def new_obj(name, bm, m):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(m); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

def bevel(o, w, seg=2):
    md = o.modifiers.new('bev', 'BEVEL'); md.width = w; md.segments = seg; md.limit_method = 'ANGLE'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='bev')

# 1 back plate: pointed-oval (vesica-ish) plate, 0.10 wide x 0.28 tall x 0.016 thick, bevelled
bm = bmesh.new(); N = 16
pts = []
for i in range(N):
    t = 2*math.pi*i/N
    pts.append((0.05*math.cos(t)*(1-0.12*math.cos(2*t)), 0.14*math.sin(t)))
vs0 = [bm.verts.new((x, 0.0, z)) for x, z in pts]
f = bm.faces.new(vs0)
r = bmesh.ops.extrude_face_region(bm, geom=[f])
vs1 = [v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]
bmesh.ops.translate(bm, verts=vs1, vec=(0, -0.016, 0))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
plate = new_obj('plate', bm, brass); bevel(plate, 0.0035, 1)

# 2 boss disc + moulding rings via lathe helper
def lathe(name, prof, seg, m, cx=0, cy=0, flute=0, flute_amp=0.0):
    """prof: [(radius, z)] bottom->top; rotate about vertical axis at (cx,cy)."""
    bm = bmesh.new(); rings = []
    for (rad, z) in prof:
        row = []
        for k in range(seg):
            a = 2*math.pi*k/seg
            rr = rad*(1 + flute_amp*math.cos(flute*a)) if flute else rad
            row.append(bm.verts.new((cx + rr*math.cos(a), cy + rr*math.sin(a), z)))
        rings.append(row)
    for j in range(len(rings)-1):
        for k in range(seg):
            bm.faces.new((rings[j][k], rings[j][(k+1) % seg], rings[j+1][(k+1) % seg], rings[j+1][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm, m)

CY = -0.072     # shade axis distance from wall
ZB, ZT = -0.030, 0.118
# boss on plate where arm attaches (disc with ogee profile, axis along Y -> build as lathe then rotate)
bm = bmesh.new()
prof = [(0.026,0),(0.026,-0.004),(0.019,-0.010),(0.012,-0.015),(0.0,-0.016)]
rings = []
for (rad, d) in prof:
    row = []
    for k in range(12):
        a = 2*math.pi*k/12
        row.append(bm.verts.new((rad*math.cos(a), d, -0.085 + rad*math.sin(a))))
    rings.append(row)
for j in range(len(rings)-1):
    for k in range(12):
        bm.faces.new((rings[j][k], rings[j][(k+1) % 12], rings[j+1][(k+1) % 12], rings[j+1][k]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); boss = new_obj('boss', bm, brass)

# cup (holder) under shade: flared brass cup with rings
cup = lathe('cup', [(0.010,-0.050),(0.012,-0.044),(0.026,-0.038),(0.034,-0.034),(0.036,-0.030),(0.030,-0.028)], 16, brass, 0, CY)
# bead ring mouldings
def ring(name, z, R, r, cy=CY):
    bm = bmesh.new(); S, T = 14, 4
    rows = []
    for i in range(S):
        a = 2*math.pi*i/S; row = []
        for j in range(T):
            b = 2*math.pi*j/T
            rad = R + r*math.cos(b)
            row.append(bm.verts.new((rad*math.cos(a), cy + rad*math.sin(a), z + r*math.sin(b))))
        rows.append(row)
    for i in range(S):
        for j in range(T):
            bm.faces.new((rows[i][j], rows[(i+1) % S][j], rows[(i+1) % S][(j+1) % T], rows[i][(j+1) % T]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm, brass)
ring_b = ring('ring_b', ZB + 0.002, 0.033, 0.0030)
ring_t = ring('ring_t', ZT + 0.001, 0.047, 0.0030)
ring_m = ring('ring_m', ZT - 0.012, 0.050, 0.0022)   # slim collar below the top rim
# tiny finial/candle stub inside = nothing visible; skip

# 3 fluted frosted shade (tulip profile), 12 flutes, 24 segs, hollow with thickness cap-less top
prof = [(0.030,ZB),(0.040,ZB+0.014),(0.053,ZB+0.040),(0.061,ZB+0.068),(0.059,ZB+0.092),(0.053,ZB+0.112),(0.047,ZB+0.1485)]
shade = lathe('shade', prof, 24, warm, 0, CY, flute=12, flute_amp=0.04)

# 4 swept arm: bezier with bevel from boss to cup
cu = bpy.data.curves.new('arm', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.0075; cu.bevel_resolution = 0; cu.resolution_u = 5
cu.use_fill_caps = True
sp = cu.splines.new('BEZIER'); sp.bezier_points.add(2)
P = [((0, -0.014, -0.085), (0, -0.014+0.0, -0.085-0.0), (0, -0.040, -0.085)),
     ((0, -0.050, -0.092), (0, -0.034, -0.100), (0, -0.064, -0.084)),
     ((0, CY, -0.050), (0, CY, -0.062), (0, CY, -0.044))]
for bp, (co, hl, hr) in zip(sp.bezier_points, P):
    bp.co = co; bp.handle_left = hl; bp.handle_right = hr; bp.handle_left_type = bp.handle_right_type = 'FREE'
arm = bpy.data.objects.new('arm', cu); sc.collection.objects.link(arm); cu.materials.append(brass)
# lower decorative scroll: second smaller curl
cu2 = bpy.data.curves.new('arm2', 'CURVE'); cu2.dimensions = '3D'; cu2.bevel_depth = 0.0035; cu2.bevel_resolution = 0; cu2.resolution_u = 5; cu2.use_fill_caps = True
sp2 = cu2.splines.new('BEZIER'); sp2.bezier_points.add(2)
P2 = [((0, -0.016, -0.060), (0, -0.016, -0.066), (0, -0.016, -0.054)),
      ((0, -0.040, -0.058), (0, -0.032, -0.074), (0, -0.048, -0.046)),
      ((0, -0.060, -0.048), (0, -0.058, -0.060), (0, -0.062, -0.040))]
for bp, (co, hl, hr) in zip(sp2.bezier_points, P2):
    bp.co = co; bp.handle_left = hl; bp.handle_right = hr; bp.handle_left_type = bp.handle_right_type = 'FREE'
arm2 = bpy.data.objects.new('arm2', cu2); sc.collection.objects.link(arm2); cu2.materials.append(brass)

# convert curves to meshes, join
bpy.ops.object.select_all(action='DESELECT')
for o in (arm, arm2):
    o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.convert(target='MESH')
bpy.ops.object.select_all(action='DESELECT')
parts = [plate, boss, cup, ring_b, ring_t, ring_m, shade, arm, arm2]
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = shade
bpy.ops.object.join()
ob = bpy.context.active_object; ob.name = 'prop_sconce_1'; ob.data.name = 'prop_sconce_1'
# material slot order: brass, warm; remove duplicates
me = ob.data
slots = {}
for i, m in enumerate(me.materials): slots.setdefault(m.name, i)
order = ['mat_brass', 'mat_emissive_warm']
remap = {i: order.index(m.name) for i, m in enumerate(me.materials)}
for p in me.polygons: p.material_index = remap[p.material_index]
newidx = [p.material_index for p in me.polygons]
me.materials.clear(); me.materials.append(brass); me.materials.append(warm)
for p, i in zip(me.polygons, newidx): p.material_index = i; p.use_smooth = True
# auto-smooth-like: sharp edges via normals split angle (4.1+ no autosmooth flag)
if V >= (4, 1):
    try: bpy.ops.object.shade_auto_smooth(angle=math.radians(50))
    except Exception: pass
ob['final'] = False

# triangulate-count check
bm = bmesh.new(); bm.from_mesh(me); tris = sum(len(f.verts)-2 for f in bm.faces); bm.free()

# UVs: UV0 smart project (non-overlap), UV1 lightmap pack-style separate unwrap
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
me.uv_layers.new(name='UVMap') if 'UVMap' not in me.uv_layers else None
me.uv_layers.active_index = 0
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
bpy.ops.object.mode_set(mode='OBJECT')
l1 = me.uv_layers.new(name='UV1'); me.uv_layers.active_index = 1
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(45), island_margin=0.01)
bpy.ops.object.mode_set(mode='OBJECT')
me.uv_layers.active_index = 0

xs = [v.co for v in me.vertices]
bb = [max(c[a] for c in xs) - min(c[a] for c in xs) for a in range(3)]
print(json.dumps({'tris': tris, 'bbox_blender_xyz': bb, 'bmin': [min(c[a] for c in xs) for a in range(3)], 'bmax': [max(c[a] for c in xs) for a in range(3)], 'blender': V}))

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'sconce_v002.blend'))
kw = dict(filepath=os.path.join(OUT, 'prop_sconce_1.glb'), export_format='GLB', use_selection=True, export_yup=True, export_extras=True, export_apply=True, export_cameras=False, export_lights=False)
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
bpy.ops.export_scene.gltf(**kw)

# ---- preview ----
wall = bpy.data.meshes.new('wall'); wb = bmesh.new()
bmesh.ops.create_grid(wb, x_segments=1, y_segments=1, size=0.4); wb.to_mesh(wall)
wo = bpy.data.objects.new('wall', wall); sc.collection.objects.link(wo)
wo.rotation_euler = (math.pi/2, 0, 0); wo.location = (0, 0.0005, 0)
wm = bpy.data.materials.new('wallm'); wm.use_nodes = True
wm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.012, 0.04, 0.036, 1); wm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.7
wo.data.materials.append(wm)
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.04, 0.06, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6; sc.world = w
def lamp(kind, loc, energy, rgb, size=0.1):
    l = bpy.data.lights.new(kind, 'AREA'); l.energy = energy; l.color = rgb; l.size = size
    o = bpy.data.objects.new(kind, l); o.location = loc; sc.collection.objects.link(o)
    d = Vector((0, -0.07, 0.02)) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
lamp('key', (0.5, -0.8, 0.5), 25, (0.7, 0.8, 1.0), 0.4)
lamp('warm', (-0.3, -0.5, 0.0), 6, (1.0, 0.7, 0.4), 0.3)
cam = bpy.data.cameras.new('c'); cam.lens = 85
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co)
co.location = (0.45, -0.85, 0.20); co.rotation_euler = (Vector((0, -0.07, 0.01)) - Vector(co.location)).to_track_quat('-Z', 'Y').to_euler()
sc.camera = co
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 48
try: sc.cycles.use_denoising = False
except Exception: pass
sc.render.resolution_x = sc.render.resolution_y = 512
sc.render.filepath = os.path.join(OUT, 'sconce_preview.png')
try: sc.view_settings.view_transform = 'AgX'
except Exception: pass
bpy.ops.render.render(write_still=True)
print('done')
