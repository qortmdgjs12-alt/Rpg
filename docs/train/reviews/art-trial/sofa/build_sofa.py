"""Night Express prop_sofa_1 — headless Blender build (bpy 4.x API; verified on bpy 5.1.2).

    python3 build_sofa.py --stage prepare|bake|assemble|render|all [--work DIR]

prepare : geometry + UV0 (per-material atlas) + UV1 (lightmap) layout          (numpy only)
bake    : high-poly -> low-poly Cycles bakes (normal, albedo+cavity, roughness, metal)
assemble: PBR materials, UV1 AO lightmap, join, glTF export (+ JSON post-process)
render  : Cycles beauty views from the assembled model

Nothing here edits game code.  Output goes next to this script.
"""
import argparse, json, math, os, sys, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sofa_geo as G, sofa_detail as D, sofa_uv as UV, sofa_tex as TX

ap = argparse.ArgumentParser()
ap.add_argument('--stage', default='all')
ap.add_argument('--work', default=os.path.join(HERE, '_work'))
ap.add_argument('--samples', type=int, default=96)
ap.add_argument('--views', default='front,side,threequarter,top43')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
ARGS = ap.parse_args(argv)
WORK = ARGS.work
TEXD = os.path.join(HERE, 'textures'); RNDD = os.path.join(HERE, 'renders')
for d in (WORK, TEXD, RNDD):
    os.makedirs(d, exist_ok=True)
SIZES = {'velvet': (1024, 1024, 8), 'wood': (1024, 128, 6), 'brass': (1024, 64, 4)}   # W, H, padding px
UV1_SIZE, UV1_PAD = 512, 4
T0 = time.time()
def log(*a): print('[%6.1fs]' % (time.time() - T0), *a, flush=True)

# ============================================================================ prepare
def prepare():
    parts = G.build_all()
    recs, isl0, isl1 = [], {'velvet': [], 'wood': [], 'brass': []}, []
    for p in parts:
        V, T, uv0, il = p.low(True)
        _, _, uv1, _ = p.low(False)
        r = dict(part=p, V=V, T=T, uv0=uv0, uv1=uv1, il=il,
                 uv0o=np.zeros_like(uv0), uv1o=np.zeros_like(uv1))
        recs.append(r)
        for k in np.unique(il):
            m = il == k
            isl0[p.mat].append(dict(rec=r, mask=m, uv=uv0[m]))
            isl1.append(dict(rec=r, mask=m, uv=uv1[m]))
    dens = {}
    for mat, lst in isl0.items():
        dens[mat] = UV.layout(lst, *SIZES[mat])
        for it in lst:
            it['rec']['uv0o'][it['mask']] = it['uv_out']
    dens['uv1'] = UV.layout(isl1, UV1_SIZE, UV1_SIZE, UV1_PAD)
    for it in isl1:
        it['rec']['uv1o'][it['mask']] = it['uv_out']
    log('prepare: tris', sum(len(r['T']) for r in recs), 'texel density px/m', {k: round(v) for k, v in dens.items()})
    return recs, dens

# ============================================================================ bpy helpers
def setup_bpy():
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.preferences.addon_enable(module='cycles')
    except Exception as e:
        log('cycles addon:', e)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    return bpy, sc


def mesh_from_np(bpy, name, V, T):
    me = bpy.data.meshes.new(name)
    V = np.asarray(V, np.float32); T = np.asarray(T, np.int32)
    try:
        me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel())
        me.loops.add(len(T) * 3); me.loops.foreach_set('vertex_index', T.ravel())
        me.polygons.add(len(T))
        me.polygons.foreach_set('loop_start', np.arange(len(T), dtype=np.int32) * 3)
        me.polygons.foreach_set('loop_total', np.full(len(T), 3, np.int32))
        me.update(calc_edges=True)
    except Exception:
        me = bpy.data.meshes.new(name)
        me.from_pydata(V.tolist(), [], T.tolist()); me.update()
    return me


def set_smooth(me, sharp_deg=None):
    import bmesh
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if hasattr(me, 'use_auto_smooth'):           # Blender 4.0 only
        me.use_auto_smooth = True
    if sharp_deg:
        bm = bmesh.new(); bm.from_mesh(me)
        thr = math.radians(sharp_deg)
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thr:
                e.smooth = False
        bm.to_mesh(me); bm.free()


def add_uv(me, name, uv):
    layer = me.uv_layers.new(name=name)
    layer.data.foreach_set('uv', np.asarray(uv, np.float32).reshape(-1, 2).ravel())
    return layer

# ============================================================================ bake
def bake(recs):
    bpy, sc = setup_bpy()
    sc.cycles.samples = 1
    sc.cycles.use_denoising = False
    sc.render.bake.margin = 0
    world = bpy.data.worlds.new('w'); sc.world = world
    coll = bpy.context.scene.collection
    # target image + low material
    N = SIZES['velvet'][0]
    imgs = {}
    for ch in ('mask', 'col', 'rough', 'metal', 'normal'):
        im = bpy.data.images.new('bake_' + ch, N, N, alpha=False, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        im.generated_color = (0, 0, 0, 1)
        imgs[ch] = im
    lowmat = bpy.data.materials.new('bake_low'); lowmat.use_nodes = True
    nt = lowmat.node_tree; texn = nt.nodes.new('ShaderNodeTexImage'); nt.nodes.active = texn
    # high material
    hm = bpy.data.materials.new('hi_emit'); hm.use_nodes = True
    hn = hm.node_tree; hn.nodes.clear()
    attr = hn.nodes.new('ShaderNodeAttribute'); emi = hn.nodes.new('ShaderNodeEmission')
    out = hn.nodes.new('ShaderNodeOutputMaterial')
    hn.links.new(emi.outputs['Emission'], out.inputs['Surface'])
    def channel(ch):
        for l in list(emi.inputs['Color'].links):
            hn.links.remove(l)
        if ch == 'mask':
            emi.inputs['Color'].default_value = (1, 1, 1, 1)
        else:
            attr.attribute_name = ch
            hn.links.new(attr.outputs['Color' if ch == 'col' else 'Fac'], emi.inputs['Color'])

    results = {ch: np.zeros((N, N, 4), np.float32) for ch in imgs}
    masks = np.zeros((N, N), bool)
    for r in recs:
        p = r['part']
        if p.mat != 'velvet':
            continue
        t = time.time()
        # low object (UV0 atlas, UV1 lightmap)
        me = mesh_from_np(bpy, 'lo_' + p.name, r['V'], r['T'])
        set_smooth(me, 55)
        add_uv(me, 'UVMap', r['uv0o']); add_uv(me, 'UV1_lightmap', r['uv1o'])
        me.uv_layers['UVMap'].active = True; me.uv_layers['UVMap'].active_render = True
        me.materials.append(lowmat)
        lo = bpy.data.objects.new('lo_' + p.name, me); coll.objects.link(lo)
        # high objects
        his = []
        for k, (V, T, col, rough, metal) in enumerate(D.build_high(p)):
            hme = mesh_from_np(bpy, 'hi_%s_%d' % (p.name, k), V, T)
            hme.polygons.foreach_set('use_smooth', np.ones(len(hme.polygons), bool))
            a = hme.attributes.new('col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', col.astype(np.float32).ravel())
            a = hme.attributes.new('rough', 'FLOAT', 'POINT'); a.data.foreach_set('value', rough.astype(np.float32))
            a = hme.attributes.new('metal', 'FLOAT', 'POINT'); a.data.foreach_set('value', metal.astype(np.float32))
            hme.materials.append(hm)
            ho = bpy.data.objects.new('hi_%s_%d' % (p.name, k), hme); coll.objects.link(ho); his.append(ho)
        log('bake %s: high objs %d, hi tris %d (%.1fs build)' % (p.name, len(his), sum(len(h.data.polygons) for h in his), time.time() - t))
        for ch in ('mask', 'col', 'rough', 'metal', 'normal'):
            texn.image = imgs[ch]; nt.nodes.active = texn
            bpy.ops.object.select_all(action='DESELECT')
            for h in his:
                h.select_set(True)
            lo.select_set(True); bpy.context.view_layer.objects.active = lo
            kw = dict(use_selected_to_active=True, cage_extrusion=0.03, max_ray_distance=0.07, margin=0,
                      use_clear=False, target='IMAGE_TEXTURES', uv_layer='UVMap')
            if ch == 'normal':
                bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', **kw)
            else:
                channel(ch)
                bpy.ops.object.bake(type='EMIT', **kw)
            log('  baked', ch, '%.1fs' % (time.time() - t))
        # harvest this part's texels now (images are shared; margin=0 so islands never collide)
        for ch in imgs:
            pass
        # remove high data to free memory
        for h in his:
            bpy.data.objects.remove(h, do_unlink=True)
        for m in list(bpy.data.meshes):
            if m.users == 0:
                bpy.data.meshes.remove(m)
    for ch, im in imgs.items():
        arr = np.empty(N * N * 4, np.float32); im.pixels.foreach_get(arr)
        results[ch] = arr.reshape(N, N, 4)
    np.savez_compressed(os.path.join(WORK, 'bake_raw.npz'), **results)
    log('bake done')


def finish_velvet_textures(dens):
    raw = np.load(os.path.join(WORK, 'bake_raw.npz'))
    mask = raw['mask'][..., 0] > 0.5
    log('velvet coverage %.1f%% of atlas' % (100 * mask.mean()))
    PAD = 10
    col, _ = TX.dilate(raw['col'][..., :3], mask, PAD)
    rough, _ = TX.dilate(raw['rough'][..., :1], mask, PAD)
    metal, _ = TX.dilate(raw['metal'][..., :1], mask, PAD)
    nrm, m2 = TX.dilate(raw['normal'][..., :3], mask, PAD)
    # unused texels: average colour (clean mips), flat normal
    avg = col[mask].mean(0)
    col = np.where(m2[..., None], col, avg)
    nrm = np.where(m2[..., None], nrm, np.array([0.5, 0.5, 1.0]))
    v = nrm * 2 - 1; v /= np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9; nrm = v * 0.5 + 0.5
    rough = np.where(m2[..., None], rough, rough[mask].mean())
    metal = np.where(m2[..., None], metal, 0.0)
    TX.save_png(os.path.join(TEXD, 'sofa_velvet_normal.png'), nrm)
    base_srgb = TX.lin2srgb(col)
    TX.save_png(os.path.join(TEXD, 'sofa_velvet_basecolor.png'), base_srgb)
    orm = np.concatenate([np.ones_like(rough), rough, metal], -1)
    TX.save_png(os.path.join(TEXD, 'sofa_velvet_orm.png'), orm)
    TX.save_png(os.path.join(WORK, 'velvet_mask.png'), np.repeat(mask[..., None].astype(float), 3, -1))
    log('velvet textures written')

# ============================================================================ assemble
def write_other_textures():
    for key, fn in (('mahogany', TX.mahogany), ('brass', TX.brass)):
        t = fn(*SIZES['wood' if key == 'mahogany' else 'brass'][:2])
        TX.save_png(os.path.join(TEXD, 'sofa_%s_basecolor.png' % key), t['base'])
        TX.save_png(os.path.join(TEXD, 'sofa_%s_normal.png' % key), t['normal'])
        orm = np.stack([np.ones_like(t['rough']), t['rough'], t['metal']], -1)
        TX.save_png(os.path.join(TEXD, 'sofa_%s_orm.png' % key), orm)


def pbr_material(bpy, name, prefix, sheen=None, ao_img=None, nstrength=1.0, spec=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    def img(node_name, fname, cs):
        n = nt.nodes.new('ShaderNodeTexImage'); n.label = node_name
        n.image = bpy.data.images.load(os.path.join(TEXD, fname), check_existing=True)
        n.image.colorspace_settings.name = cs
        return n
    tb = img('basecolor', prefix + '_basecolor.png', 'sRGB')
    to = img('orm', prefix + '_orm.png', 'Non-Color')
    tn = img('normal', prefix + '_normal.png', 'Non-Color')
    nt.links.new(tb.outputs['Color'], b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstrength
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen['weight']
        b.inputs['Sheen Roughness'].default_value = sheen['rough']
        b.inputs['Sheen Tint'].default_value = sheen['tint']
    if spec is not None:
        b.inputs['Specular IOR Level'].default_value = spec
    return m


def wire_occlusion(bpy, m, ao_img):
    nt = m.node_tree
    grp = bpy.data.node_groups.get('glTF Material Output')
    if grp is None:
        grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        grp.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = grp; g.label = 'glTF Material Output'
    uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UV1_lightmap'
    tex = nt.nodes.get('ao_lightmap') or nt.nodes.new('ShaderNodeTexImage')
    tex.name = 'ao_lightmap'; tex.image = ao_img
    nt.links.new(uvn.outputs['UV'], tex.inputs['Vector'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Red'], g.inputs['Occlusion'])


def build_final_scene(bpy, sc, recs, with_ao_nodes=True):
    coll = sc.collection
    write_other_textures()
    velvet = pbr_material(bpy, 'mat_velvet', 'sofa_velvet',
                          sheen=dict(weight=0.45, rough=0.5, tint=(0.50, 0.13, 0.20, 1)), nstrength=1.0, spec=0.3)
    wood = pbr_material(bpy, 'mat_mahogany', 'sofa_mahogany', nstrength=0.6)
    brass = pbr_material(bpy, 'mat_brass', 'sofa_brass', nstrength=0.4)
    mats = {'velvet': velvet, 'wood': wood, 'brass': brass}
    order = ['velvet', 'wood', 'brass']
    objs = []
    for r in recs:
        p = r['part']
        me = mesh_from_np(bpy, p.name, r['V'], r['T'])
        set_smooth(me, 30 if p.name in ('rail', 'bead') else 55)    # hard moulding edges on the plinth
        add_uv(me, 'UVMap', r['uv0o']); add_uv(me, 'UV1_lightmap', r['uv1o'])
        for k in order:
            me.materials.append(mats[k])
        me.polygons.foreach_set('material_index', np.full(len(r['T']), order.index(p.mat), np.int32))
        ob = bpy.data.objects.new(p.name, me); coll.objects.link(ob); objs.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = 'prop_sofa_1'; ob.data.name = 'prop_sofa_1'
    ob['final'] = False
    ob['status'] = 'art-trial candidate (not approved)'
    return ob, mats


def add_room(bpy, sc):
    """floor + wall behind the sofa (used for the AO lightmap bake and the beauty renders)."""
    fl = bpy.data.meshes.new('floor'); fl.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
    wl = bpy.data.meshes.new('wall'); wl.from_pydata([(-3, 0.56, 0), (3, 0.56, 0), (3, 0.56, 3.2), (-3, 0.56, 3.2)], [], [(0, 3, 2, 1)])
    out = []
    for n, me in (('room_floor', fl), ('room_wall', wl)):
        o = bpy.data.objects.new(n, me); sc.collection.objects.link(o); out.append(o)
    return out



def postprocess_glb(path):
    """Pure-python tweaks the exporter cannot express: single-sided materials, asset metadata."""
    import struct
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    rest = b[20 + jl:]                                   # BIN chunk (header + data), untouched
    for m in j['materials']:
        m['doubleSided'] = False
    j['asset']['extras'] = {'generator': 'build_sofa.py (bpy, Cycles bakes)', 'prop': 'prop_sofa_1',
                            'note': 'art-trial candidate; UV0 = material atlas, UV1 = lightmap (occlusionTexture texCoord 1)'}
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + len(rest)
    open(path, 'wb').write(b[:8] + struct.pack('<I', total) + struct.pack('<I', len(js)) + b'JSON' + js + rest)


def assemble(recs):
    bpy, sc = setup_bpy()
    sc.cycles.samples = 192; sc.cycles.use_denoising = False
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 1.5
    ao_img = bpy.data.images.new('sofa_ao_uv1', UV1_SIZE, UV1_SIZE, alpha=False, float_buffer=True)
    ao_img.colorspace_settings.name = 'Non-Color'
    ob, mats = build_final_scene(bpy, sc, recs)
    room = add_room(bpy, sc)
    # AO lightmap on UV1: a temp image node in every material receives the bake
    for m in mats.values():
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'ao_lightmap'; n.image = ao_img
        m.node_tree.nodes.active = n
    ob.data.uv_layers['UV1_lightmap'].active = True
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='AO', margin=0, use_clear=True, target='IMAGE_TEXTURES', uv_layer='UV1_lightmap')
    ob.data.uv_layers['UVMap'].active = True
    arr = np.empty(UV1_SIZE ** 2 * 4, np.float32); ao_img.pixels.foreach_get(arr)
    arr = arr.reshape(UV1_SIZE, UV1_SIZE, 4)
    # coverage from the UV1 layout itself
    cov = np.zeros((UV1_SIZE, UV1_SIZE), bool)
    for r in recs:
        for t in r['uv1o']:
            pass
    from PIL import Image, ImageDraw
    cim = Image.new('L', (UV1_SIZE, UV1_SIZE), 0); dr = ImageDraw.Draw(cim)
    for r in recs:
        for t in r['uv1o'] * UV1_SIZE:
            dr.polygon([(x, UV1_SIZE - y) for x, y in t], fill=255)
    cov = np.asarray(cim)[::-1] > 0
    ao = arr[..., :1]
    good = cov & (np.abs(arr[..., 0]) > 0) | cov
    ao, m2 = TX.dilate(np.where(cov[..., None], ao, 0), cov, 6)
    ao = np.where(m2[..., None], ao, 1.0)
    # light 3x3 denoise (Monte Carlo noise; islands are padded >= 4 px so bleeding is limited to the padding)
    k = np.array([[1, 2, 1], [2, 4, 2], [1, 2, 1]], np.float32) / 16
    pad = np.pad(ao[..., 0], 1, mode='edge')
    sm = sum(k[i, j] * pad[i:i + UV1_SIZE, j:j + UV1_SIZE] for i in range(3) for j in range(3))
    ao = np.where(cov[..., None], sm[..., None], ao)
    ao_srgbless = np.repeat(np.clip(ao, 0, 1), 3, -1)
    TX.save_png(os.path.join(TEXD, 'sofa_ao_uv1.png'), ao_srgbless)
    log('AO lightmap mean over covered texels: %.3f' % ao[cov].mean())
    # reload as file image and wire into glTF occlusion
    for o in room:
        bpy.data.objects.remove(o, do_unlink=True)
    ao_file = bpy.data.images.load(os.path.join(TEXD, 'sofa_ao_uv1.png'), check_existing=True)
    ao_file.colorspace_settings.name = 'Non-Color'
    for m in mats.values():
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.name.startswith('ao_lightmap')]:
            nt.nodes.remove(n)
        wire_occlusion(bpy, m, ao_file)
    glb = os.path.join(HERE, 'prop_sofa_1.glb')
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    kw = dict(filepath=glb, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
              export_normals=True, export_tangents=True, export_texcoords=True, export_materials='EXPORT',
              export_image_format='AUTO', export_extras=True, export_cameras=False, export_lights=False,
              export_animations=False)
    bpy.ops.export_scene.gltf(**kw)
    postprocess_glb(glb)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'sofa_final.blend'))
    log('exported', glb, os.path.getsize(glb), 'bytes')

# ============================================================================ render
VIEWS = {  # name: (azimuth deg from front (+ = towards +X), elevation deg, distance m, focal mm)
    'front': (0, 10, 5.2, 70), 'side': (90, 10, 5.2, 70),
    'threequarter': (-38, 22, 5.0, 65), 'top43': (0, 43, 5.0, 70),
    'closeup_back': (-12, 14, 2.6, 70), 'closeup_arm': (-48, 12, 2.4, 70),
}

def render(views, samples, res=(1280, 960), suffix=''):
    import bpy
    bpy.ops.wm.open_mainfile(filepath=os.path.join(WORK, 'sofa_final.blend'))
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
    sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'None'; sc.view_settings.exposure = 0.0
    room = add_room(bpy, sc)
    def mat(n, col, rough, metal=0.0):
        m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal; return m
    room[0].data.materials.append(mat('floor', (0.075, 0.032, 0.018), 0.28))
    room[1].data.materials.append(mat('wall', (0.012, 0.045, 0.043), 0.75))
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.022, 0.040, 0.056, 1); bg.inputs['Strength'].default_value = 1.0
    def light(kind, name, loc, rot=None, energy=100, color=(1, 1, 1), size=0.3):
        d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = color
        if kind == 'AREA': d.size = size
        if kind == 'POINT': d.shadow_soft_size = size
        o = bpy.data.objects.new(name, d); o.location = loc
        if rot: o.rotation_euler = rot
        sc.collection.objects.link(o); return o
    # amber practical (chandelier/sconce-like) high at front-left, cool moonlight from the window side (behind-left), faint cool rim
    light('POINT', 'amber', (-1.9, -2.1, 2.5), energy=330, color=(1.0, 0.70, 0.40), size=0.35)
    light('POINT', 'amber2', (2.6, -1.6, 2.3), energy=110, color=(1.0, 0.72, 0.44), size=0.3)
    sun = light('SUN', 'moon', (0, 0, 5), rot=(math.radians(58), 0, math.radians(-25)), energy=0.9, color=(0.55, 0.74, 1.0))
    light('AREA', 'window_fill', (0.4, -2.8, 1.3), rot=(math.radians(90), 0, 0), energy=60, color=(0.45, 0.62, 0.9), size=2.5)
    ob = bpy.data.objects['prop_sofa_1']
    target = bpy.data.objects.new('t', None); sc.collection.objects.link(target); target.location = (0, 0, 0.42)
    cam = bpy.data.cameras.new('cam'); cam.lens_unit = 'MILLIMETERS'
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    c = co.constraints.new('TRACK_TO'); c.target = target; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    cam.sensor_width = 36
    for v in views:
        az, el, dist, f = VIEWS[v]
        cam.lens = f
        a, e = math.radians(az), math.radians(el)
        co.location = (dist * math.sin(a) * math.cos(e), -dist * math.cos(a) * math.cos(e), 0.42 + dist * math.sin(e))
        sc.render.filepath = os.path.join(RNDD, 'blender_%s%s.png' % (v, suffix))
        t = time.time(); bpy.ops.render.render(write_still=True)
        log('rendered', v, '%.0fs' % (time.time() - t))

# ============================================================================ main
if __name__ == '__main__':
    st = ARGS.stage
    recs, dens = prepare()
    if st in ('bake', 'all'):
        bake(recs); finish_velvet_textures(dens)
    if st == 'finish':
        finish_velvet_textures(dens)
    if st in ('assemble', 'all'):
        assemble(recs)
    if st in ('render', 'all'):
        render(ARGS.views.split(','), ARGS.samples)
