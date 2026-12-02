"""달그림자 숲 대표 구역 전/후 프리뷰 (Blender Cycles) — 게임처럼 낮은 사선 카메라 + 귀왕 스프라이트(실제 시트 프레임, 2.4 m).

사용: python preview_moonshade_v2.py <출력폴더> <before|after> <bridge|heartwood> [--samples 64] [--res 1366 768] [--draft]
 before: Codex 1단계 forest-kit.glb + forest-terrain.glb      after: v2 키트 + v2 지형(스플랫 지면 셰이더) + 식생 밀도 보강
"""
import json, math, sys
from pathlib import Path
from random import Random

import bpy
from mathutils import Matrix, Vector
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import moonshade_v2 as v2
from build_moonshade_terrain import height, interpolate_stream, routes, catmull
from build_moonshade_v2_terrain import poly_distance, noise2

OUT = v2.OUT; TEXD = v2.TEX
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
outdir = Path(args[0]); mode = args[1]; view = args[2]
samples = int(args[args.index('--samples') + 1]) if '--samples' in args else 64
res = (int(args[args.index('--res') + 1]), int(args[args.index('--res') + 2])) if '--res' in args else (1366, 768)
draft = '--draft' in args
outdir.mkdir(parents=True, exist_ok=True)
P = lambda xyz: Vector((xyz[0], -xyz[2], xyz[1]))

VIEWS = {   # 게임 카메라와 같은 낮은 사선: 카메라 위치, 주시점, 가로 화각(도), 귀왕 위치(x,z)
    'bridge': dict(cam=(-6.0, 12.0, 30.0), look=(-11.4, 1.5, 6.4), fov=30, hero=(-11.6, 12.6)),
    'heartwood': dict(cam=(-15.5, 5.6, 13.5), look=(-6.6, 6.0, -8.0), fov=44, hero=(-9.4, -3.0)),
}[view]

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def library(glb):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb)); bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before]; roots = [o for o in new if o.parent is None]; store = {}
    for r in roots:
        store[r.name] = [(o.data, r.matrix_world.inverted() @ o.matrix_world) for o in r.children_recursive if o.type == 'MESH']
    for r in roots:
        for o in [*r.children_recursive, r]: bpy.data.objects.remove(o, do_unlink=True)
    return store

def place(kit, asset, xyz, scale=1.0, yaw=0.0):
    sx, sy, sz = [scale] * 3 if isinstance(scale, (int, float)) else scale
    t = Matrix.Translation(P(xyz)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((sx, sz, sy, 1))
    g = bpy.data.objects.new(asset, None); bpy.context.scene.collection.objects.link(g); g.matrix_world = t
    for data, local in kit[asset]:
        o = bpy.data.objects.new(asset + ' part', data); bpy.context.scene.collection.objects.link(o); o.parent = g; o.matrix_basis = local
    return g

def ground_material():
    """Blender 프리뷰용 5겹 스플랫: 풀(+흙 얼룩) → 낙엽 → 자갈 → 길 → 암석. 같은 규칙이 hd2d/js/forest-ground.js 에 있다."""
    m = bpy.data.materials.new('MS2_ground_splat'); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; N.clear()
    out = N.new('ShaderNodeOutputMaterial'); b = N.new('ShaderNodeBsdfPrincipled'); L.new(b.outputs[0], out.inputs[0]); b.inputs['Roughness'].default_value = .95
    uv = N.new('ShaderNodeTexCoord')
    def tex(name, scale, rot=0.0, off=(0, 0), srgb=True):
        t = N.new('ShaderNodeTexImage'); t.image = v2.image(TEXD / name, srgb); mp = N.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (scale, scale, 1); mp.inputs['Rotation'].default_value = (0, 0, rot); mp.inputs['Location'].default_value = (off[0], off[1], 0)
        L.new(uv.outputs['UV'], mp.inputs['Vector']); L.new(mp.outputs[0], t.inputs['Vector']); return t.outputs['Color']
    def noise(scale, w=0.0):
        n = N.new('ShaderNodeTexNoise'); n.noise_dimensions = '4D'; n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 4; n.inputs['W'].default_value = w
        L.new(uv.outputs['Object'], n.inputs['Vector']); return n.outputs['Fac']
    def mix(a, b_, f):
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(a, x.inputs[6]); L.new(b_, x.inputs[7]); L.new(f, x.inputs['Factor']); return x.outputs[2]
    def ramp(f, lo, hi):
        r = N.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = lo; r.inputs['From Max'].default_value = hi; L.new(f, r.inputs['Value']); r.clamp = True; return r.outputs[0]
    def mul(a, b_):
        x = N.new('ShaderNodeMath'); x.operation = 'MULTIPLY'; L.new(a, x.inputs[0]); L.new(b_, x.inputs[1]); return x.outputs[0]
    def anti(name, s):   # 반복 제거: 두 배율·회전의 같은 텍스처를 노이즈로 섞는다
        return mix(tex(name, s), tex(name, s * .37, .7, (.31, .17)), ramp(noise(.25), .35, .65))
    grass = anti('grass_diff.webp', 1.0)
    soil = anti('soil_diff.webp', 1.05)
    c = mix(grass, soil, ramp(noise(.35, 3.0), .55, .8))   # 풀밭 사이 흙 얼룩
    at = N.new('ShaderNodeAttribute'); at.attribute_name = '_SPLAT'; at.attribute_type = 'GEOMETRY'
    sep = N.new('ShaderNodeSeparateColor'); L.new(at.outputs['Color'], sep.inputs[0])
    lit_w = mul(sep.outputs[2], ramp(noise(.9, 5.0), .25, .6))
    c = mix(c, anti('litter_diff.webp', 1.45), lit_w)
    c = mix(c, tex('gravel_diff.webp', 1.45), ramp(sep.outputs[1], .1, .8))
    c = mix(c, anti('path_diff.webp', 1.23), ramp(sep.outputs[0], .25, .7))
    c = mix(c, tex('rock_diff.webp', 1.6), ramp(at.outputs['Alpha'], .15, .6))
    cv = N.new('ShaderNodeVertexColor'); cv.layer_name = 'Color'
    f = N.new('ShaderNodeMix'); f.data_type = 'RGBA'; f.blend_type = 'MULTIPLY'; f.inputs['Factor'].default_value = 1; L.new(c, f.inputs[6]); L.new(cv.outputs['Color'], f.inputs[7]); L.new(f.outputs[2], b.inputs['Base Color'])
    nt_ = N.new('ShaderNodeTexImage'); nt_.image = v2.image(TEXD / 'grass_nor.webp', False); nm = N.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = .7
    L.new(uv.outputs['UV'], nt_.inputs['Vector']); L.new(nt_.outputs['Color'], nm.inputs['Color']); L.new(nm.outputs[0], b.inputs['Normal'])
    return m

def scatter(rng):
    """식생 밀도 보강(대표 구역): 길·물·급경사를 피해 풀 · 양치 · 야생화 · 덤불 · 바위 · 통나무 · 배경 수목을 얹는다. layout 의 placements 와 같은 형식."""
    road = [([(p[0], p[2]) for p in catmull([tuple(q) for q in r['centerline']], 6)], r['width']) for r in routes() if r['surface'] != 'bridge']
    lay = json.load(open(OUT / 'layout.json')); trees = [(p['position'][0], p['position'][2]) for p in lay['placements'] if p['asset'] in ('oak_canopy', 'silver_birch', 'moon_cedar', 'stream_willow', 'ridge_pine', 'ancient_heartwood')]
    items = []
    def ok(x, z, pad=0.0, water_pad=1.25):
        wet, wy, ww = interpolate_stream(x, z)
        if wet < ww * water_pad + pad: return False
        for pts, w in road:
            if poly_distance(x, z, pts) < w * .5 + .25 + pad: return False
        h = height(x, z); s = math.hypot(height(x + .5, z) - height(x - .5, z), height(x, z + .5) - height(x, z - .5)) / 1.0
        return s < .75
    def add(asset, x, z, s=1.0, yaw=None, y=None):
        items.append({'asset': asset, 'position': [round(x, 3), round(height(x, z) if y is None else y, 3), round(z, 3)], 'yaw': round(rng.uniform(-math.pi, math.pi) if yaw is None else yaw, 3), 'scale': [round(s, 3)] * 3})
    X0, X1, Z0, Z1 = -30, 9, -15, 24
    def sample(n, fn, tries=40):
        got = 0
        for _ in range(n * tries):
            x, z = rng.uniform(X0, X1), rng.uniform(Z0, Z1)
            if fn(x, z): got += 1
            if got >= n: break
    near_tree = lambda x, z: min((math.hypot(x - tx, z - tz) for tx, tz in trees), default=99)
    stream_d = lambda x, z: interpolate_stream(x, z)[0] - interpolate_stream(x, z)[2]
    sample(560, lambda x, z: ok(x, z) and rng.random() < .55 + .3 * (noise2(x, z, 9) > 0) and (add('meadow_grass', x, z, rng.uniform(.8, 1.5)) or True))
    sample(150, lambda x, z: ok(x, z) and (near_tree(x, z) < 6 or stream_d(x, z) < 4) and (add('fern_cluster', x, z, rng.uniform(.8, 1.5)) or True))
    sample(120, lambda x, z: ok(x, z) and noise2(x, z, 4) > -.1 and (add('wildflowers', x, z, rng.uniform(.9, 1.5)) or True))
    sample(16, lambda x, z: ok(x, z, .6) and (add('bramble_shrub', x, z, rng.uniform(.9, 1.5)) or True))
    sample(16, lambda x, z: ok(x, z, .6, 1.0) and (add('mossy_boulders', x, z, rng.uniform(.9, 1.7)) or True))
    sample(3, lambda x, z: ok(x, z, 1.0) and (add('fallen_log', x, z, rng.uniform(.9, 1.2)) or True))
    # 배경·측면 수목 (길에서 떨어진 곳) — 전경·중경·후경의 켜를 만든다
    kinds = ['oak_canopy', 'oak_canopy', 'silver_birch', 'moon_cedar', 'moon_cedar', 'stream_willow', 'ridge_pine']
    def tree_ok(x, z):
        if not ok(x, z, 1.4, 1.8): return False
        if any(math.hypot(x - tx, z - tz) < 4.2 for tx, tz in trees): return False
        if -15 < x < -2 and 2 < z < 18: return False   # 개울·다리가 한눈에 보이게 시야 통로를 비운다
        if any(math.hypot(x - it['position'][0], z - it['position'][2]) < 3.4 for it in items if it['asset'] in kinds): return False
        return True
    sample(26, lambda x, z: tree_ok(x, z) and (add(rng.choice(kinds), x, z, rng.uniform(.85, 1.25)) or True), 200)
    return items

def lights_and_world(sc, hero_xz):
    w = bpy.data.worlds.new('w'); w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.20, .30, .50, 1); bg.inputs[1].default_value = 1.2; sc.world = w
    moon = bpy.data.lights.new('moon', 'SUN'); moon.energy = 3.8; moon.color = (.58, .72, 1.0); moon.angle = math.radians(2.5)
    mo = bpy.data.objects.new('moon', moon); mo.rotation_euler = (math.radians(55), 0, math.radians(35)); sc.collection.objects.link(mo)
    fill = bpy.data.lights.new('rim', 'SUN'); fill.energy = .55; fill.color = (.5, .6, 1); fo = bpy.data.objects.new('rim', fill); fo.rotation_euler = (math.radians(75), 0, math.radians(-120)); sc.collection.objects.link(fo)
    fill2 = bpy.data.lights.new('fill2', 'SUN'); fill2.energy = .9; fill2.color = (.66, .76, 1.0); fill2.use_shadow = False; f2 = bpy.data.objects.new('fill2', fill2)
    f2.rotation_euler = (math.radians(62), 0, math.radians(180)); sc.collection.objects.link(f2)   # 그림자 없는 부드러운 채움광(숲 속이 새까맣게 죽지 않게)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 16 if draft else samples; sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 5; sc.cycles.diffuse_bounces = 3; sc.cycles.transmission_bounces = 4; sc.cycles.transparent_max_bounces = 16
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100 if not draft else 50
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .7

def lanterns(sc):
    n = 0
    for o in list(sc.objects):
        if o.type == 'MESH' and any(('glow' in (m.name if m else '')) for m in o.data.materials):
            p = o.matrix_world.translation
            l = bpy.data.lights.new('lamp', 'POINT'); l.energy = 260; l.color = (1, .62, .3); l.shadow_soft_size = .15
            lo = bpy.data.objects.new('lamp', l); lo.location = p + Vector((0, 0, .1)); sc.collection.objects.link(lo); n += 1
    return n

def mist_volume(sc):
    for (cx, cy, cz, sx, sy, sz, dens) in ((-11, 0.9, 8.0, 30, 1.8, 7, .028), (-4, 3.0, 4, 60, 8, 60, .004)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=P((cx, cy, cz))); cube = bpy.context.object; cube.scale = (sx, sz, sy)
        m = bpy.data.materials.new('mist'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); v = nt.nodes.new('ShaderNodeVolumePrincipled')
        v.inputs['Color'].default_value = (.6, .78, .95, 1); v.inputs['Density'].default_value = dens; v.inputs['Anisotropy'].default_value = .45; nt.links.new(v.outputs[0], out.inputs['Volume'])
        cube.data.materials.append(m); cube.display_type = 'WIRE'; cube.visible_shadow = False

def fireflies(sc, rng):
    glow = bpy.data.materials.new('ff'); glow.use_nodes = True; nt = glow.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (1, .8, .3, 1); em.inputs['Strength'].default_value = 30; nt.links.new(em.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1); base = bpy.context.object; me = base.data; me.materials.append(glow); bpy.data.objects.remove(base, do_unlink=True)
    for _ in range(70):
        x, z = rng.uniform(-18, -4), rng.uniform(-4, 22); y = height(x, z) + rng.uniform(.5, 2.4)
        o = bpy.data.objects.new('ff', me); sc.collection.objects.link(o); o.location = P((x, y, z)); s = rng.uniform(.02, .045); o.scale = (s, s, s); o.visible_shadow = False

def hero(sc, cam_loc):
    sheet = Image.open(ROOT_ASSETS / 'sprites-hd/gwiwang_v421_base.webp').convert('RGBA').crop((0, 192, 192, 384))   # 뒷모습(북쪽을 향해 걷는 자세)
    p = outdir / 'hero_frame.png'; sheet.save(p)
    x, z = VIEWS['hero']; y = height(x, z); ang = math.atan2(cam_loc.x - P((x, y, z)).x, -(cam_loc.y - P((x, y, z)).y))
    bpy.ops.mesh.primitive_plane_add(size=1); pl = bpy.context.object; pl.name = 'hero billboard'
    W = 192 / 2 / 34   # 2배 HD 프레임 = 원본 96 px = 2.82 m
    pl.scale = (W, W, 1); pl.rotation_euler = (math.pi / 2, 0, 0)
    pl.location = P((x, y + W / 2 - (192 - 180) / 192 * W, z))
    pl.rotation_euler = (math.pi / 2, 0, -ang + math.pi) if False else (math.pi / 2, 0, math.atan2(cam_loc.y - pl.location.y, cam_loc.x - pl.location.x) - math.pi / 2)
    m = bpy.data.materials.new('hero'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(p)); t.interpolation = 'Closest'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color']); nt.links.new(t.outputs['Alpha'], b.inputs['Alpha']); nt.links.new(t.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = .5; b.inputs['Roughness'].default_value = 1
    pl.data.materials.append(m); m.surface_render_method = 'DITHERED'

ROOT_ASSETS = v2.ROOT / 'assets/hd2d'

def main():
    clear(); sc = bpy.context.scene; rng = Random(2026)
    cam_loc = P(VIEWS['cam'])
    lights_and_world(sc, VIEWS['hero'])
    lay = json.load(open(OUT / 'layout.json'))
    old = library(OUT / 'forest-kit.glb')
    if mode == 'before':
        kit = old; bpy.ops.import_scene.gltf(filepath=str(OUT / 'forest-terrain.glb'))
        items = lay['placements']
    else:
        new = library(OUT / 'forest-kit-v2.glb'); kit = {**old, **new}
        bpy.ops.import_scene.gltf(filepath=str(OUT / 'forest-terrain-v2-creek.glb'))
        for o in bpy.data.objects:
            if o.type == 'MESH' and o.name.endswith('__ground'):
                o.data.materials.clear(); o.data.materials.append(ground_material())
            if o.type == 'MESH' and o.name.endswith('__water'):
                for mt in o.data.materials:
                    b = mt.node_tree.nodes['Principled BSDF']; b.inputs['Transmission Weight'].default_value = .25; b.inputs['IOR'].default_value = 1.33
        extra = scatter(rng)
        (OUT / 'layout-creek-v2-extra.json').write_text(json.dumps({'note': 'v2 대표 구역(달빛 개울) 식생·수목 밀도 보강 배치. layout.json placements 와 같은 형식(미터, yaw 는 +Y 축 라디안).', 'placements': extra}, ensure_ascii=False, separators=(',', ':')))
        items = lay['placements'] + extra
    x0, z0, x1, z1 = -33, -17, 11, 27
    n = 0
    for it in items:
        x, y, z = it['position']
        if not (x0 <= x <= x1 and z0 <= z <= z1): continue
        if it['asset'] not in kit: continue
        tall = it['asset'] in ('oak_canopy', 'silver_birch', 'moon_cedar', 'stream_willow', 'ridge_pine', 'ancient_heartwood')
        cx, cy, cz = VIEWS['cam']; lx, ly, lz = VIEWS['look']; hx, hz = VIEWS['hero']
        # 카메라→주시점 선분 가까이에 선 큰 나무는 시야를 막는다 (캐릭터 앞 3 m 이내의 큰 나무도 제외)
        ux, uz = lx - cx, lz - cz; t = max(0, min(1, ((x - cx) * ux + (z - cz) * uz) / (ux * ux + uz * uz))); dline = math.hypot(x - cx - t * ux, z - cz - t * uz)
        if tall and it['asset'] != 'ancient_heartwood' and (dline < (5.0 if view == 'bridge' else 6.5) and t < .97): continue
        if tall and it['asset'] != 'ancient_heartwood' and math.hypot(x - cx, z - cz) < (9 if view == 'bridge' else 12): continue
        if mode == 'after' and it['asset'] in ('footbridge',) and abs(x + 11.8) > 1: continue
        place(kit, it['asset'], it['position'], it['scale'], it['yaw']); n += 1
    print('placed', n, flush=True)
    lanterns(sc); mist_volume(sc); fireflies(sc, rng); hero(sc, cam_loc)
    cd = bpy.data.cameras.new('cam'); cd.lens_unit = 'FOV'; cd.angle = math.radians(VIEWS['fov']); cd.sensor_fit = 'HORIZONTAL'; co = bpy.data.objects.new('cam', cd); sc.collection.objects.link(co); sc.camera = co
    co.location = cam_loc; co.rotation_euler = (P(VIEWS['look']) - cam_loc).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = str(outdir / f'{view}-{mode}{"-draft" if draft else ""}.png'); bpy.ops.render.render(write_still=True); print('rendered', sc.render.filepath, flush=True)

if __name__ == '__main__': main()
