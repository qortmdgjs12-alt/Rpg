"""GLB 프리팹 미리보기(Cycles CPU, 달빛 조명). 사용: python preview_assets.py <glb> <출력폴더> <이름…> [--size 720] [--samples 40]"""
import sys, math, os
from pathlib import Path
import bpy
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
glb, out = args[0], Path(args[1]); names = [a for a in args[2:] if not a.startswith('--')]
size = int(args[args.index('--size') + 1]) if '--size' in args else 720
samples = int(args[args.index('--samples') + 1]) if '--samples' in args else 40
elev = float(args[args.index('--elev') + 1]) if '--elev' in args else 24
hide = '--hide' in args
out.mkdir(parents=True, exist_ok=True)
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    sc = bpy.context.scene
    roots = [o for o in sc.objects if o.parent is None and o.type == 'EMPTY']
    keep = [r for r in roots if r.name.startswith(name)]
    for r in roots:
        if r not in keep:
            for o in [*r.children_recursive, r]: bpy.data.objects.remove(o, do_unlink=True)
    if hide:
        for o in list(sc.objects):
            if o.type == 'MESH' and any(k in o.name for k in ('foliage', 'leaf_core')): bpy.data.objects.remove(o, do_unlink=True)
    for m in bpy.data.materials:   # 잎은 빛이 투과해 속이 새까맣지 않다 — 프리뷰에서만 약한 자체 발광으로 투과광을 흉내
        if m.use_nodes and 'foliage' in m.name:
            b = m.node_tree.nodes['Principled BSDF']; src = b.inputs['Base Color'].links[0].from_socket if b.inputs['Base Color'].links else None
            if src: m.node_tree.links.new(src, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = .3
    pts = [o.matrix_world @ Vector(c) for o in sc.objects if o.type == 'MESH' for c in o.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))); mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = (mn + mx) / 2; ext = (mx - mn)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(c.x, c.y, 0)); g = bpy.context.object
    gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .2, .09, 1); gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1; g.data.materials.append(gm)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.25, .36, .55, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55; sc.world = w
    moon = bpy.data.lights.new('moon', 'SUN'); moon.energy = 3.4; moon.color = (.7, .8, 1); mo = bpy.data.objects.new('moon', moon); mo.rotation_euler = (math.radians(52), 0, math.radians(-40)); sc.collection.objects.link(mo)
    warm = bpy.data.lights.new('warm', 'SUN'); warm.energy = 1.0; warm.color = (1, .72, .45); wo = bpy.data.objects.new('warm', warm); wo.rotation_euler = (math.radians(70), 0, math.radians(150)); sc.collection.objects.link(wo)
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    d = Vector((math.sin(math.radians(25)) * math.cos(math.radians(elev)), -math.cos(math.radians(25)) * math.cos(math.radians(elev)), math.sin(math.radians(elev))))
    co.location = c + d * 60; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); cam.ortho_scale = max(ext.x, ext.z, ext.y * 1.1) * 1.25
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = size; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.filepath = str(out / f'{name}.png'); bpy.ops.render.render(write_still=True); print('rendered', name, flush=True)
