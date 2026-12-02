"""소품 미리보기 렌더 (Cycles CPU, 평면 색) — 형태 확인용. 사용: python preview.py <출력폴더> <소품…>"""
import sys, os, math, bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit, props_forge, props_store
out = sys.argv[1]; names = sys.argv[2:]
os.makedirs(out, exist_ok=True)
B = {}
for n in ('anvil_set', 'forge', 'bellows', 'quench_tub', 'workbench', 'grindstone'): B[n] = getattr(props_forge, n)
B.update(props_store.BUILDERS)
def setup():
    kit._mat_cache.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24; sc.cycles.use_denoising = False
    sc.render.resolution_x = 720; sc.render.resolution_y = 720
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.32, .34, .4, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.1; sc.world = w
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.2; so = bpy.data.objects.new('sun', sun); so.rotation_euler = (math.radians(50), 0, math.radians(-35)); sc.collection.objects.link(so)
    fl = bpy.data.lights.new('fill', 'SUN'); fl.energy = 1.0; fl.color = (1, .7, .5); fo = bpy.data.objects.new('fill', fl); fo.rotation_euler = (math.radians(70), 0, math.radians(140)); sc.collection.objects.link(fo)
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, -0.001)); bpy.context.object.data.materials.append(kit.material('stone'))
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    return sc, co
for n in names:
    sc, co = setup()
    pr = B[n](); root = pr.build(None, sc.collection)
    pts = []
    for o in sc.objects:
        if o.type == 'MESH' and o.name.startswith(n) or (o.parent and o.type == 'MESH' and o.name.split('__')[0] in (n,)):
            pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    pts = [p for p in pts if p.z > -.5] or [Vector((0, 0, 0))]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))); mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = (mn + mx) / 2; size = max((mx - mn).length * .62, .6)
    for view, (el, az) in {'front': (30, 0), 'side': (28, 55)}.items():
        d = Vector((math.sin(math.radians(az)) * math.cos(math.radians(el)), -math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))))
        co.location = c + d * 10; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); co.data.ortho_scale = size * 2
        sc.render.filepath = os.path.join(out, f'{n}_{view}.png'); bpy.ops.render.render(write_still=True)
    print('rendered', n)
