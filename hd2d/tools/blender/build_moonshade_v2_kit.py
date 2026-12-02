"""달그림자 숲 v2 키트(대표 구역) 빌드 → assets/hd2d/moonshade-forest/forest-kit-v2.glb
사용: python build_moonshade_v2_kit.py [--only 이름,이름] [--out 경로]   (bpy 필요)"""
import json, struct, sys
from pathlib import Path
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import moonshade_v2 as v2

def patch_glb(path, fn):
    data = Path(path).read_bytes()
    magic, ver, total = struct.unpack('<4sII', data[:12]); off = 12; chunks = []
    while off < total:
        ln, ty = struct.unpack('<II', data[off:off + 8]); chunks.append([ty, data[off + 8:off + 8 + ln]]); off += 8 + ln
    js = json.loads(chunks[0][1]); fn(js)
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); chunks[0][1] = j
    out = b''.join(struct.pack('<II', len(c), t) + c for t, c in chunks)
    Path(path).write_bytes(struct.pack('<4sII', magic, ver, 12 + len(out)) + out)

def fix_alpha(js):
    for m in js.get('materials', []):
        if m['name'] in ('MS2_foliage',): m['alphaMode'] = 'MASK'; m['alphaCutoff'] = .42; m['doubleSided'] = True
        if m['name'] in ('MS2_mist', 'MS2_foam', 'MS2_water'): m['alphaMode'] = 'BLEND'; m['doubleSided'] = True

def export(path, roots):
    bpy.ops.object.select_all(action='DESELECT')
    for r in roots:
        for o in [r, *r.children_recursive]: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_image_format='WEBP',
                              export_animations=False, export_vertex_color='ACTIVE', export_cameras=False, export_lights=False, export_extras=False, export_yup=True)
    patch_glb(path, fix_alpha)

def main():
    arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    only = set(arg('--only', '').split(',')) - {''}
    out = Path(arg('--out', v2.OUT / 'forest-kit-v2.glb'))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M = v2.make_materials(); coll = bpy.context.scene.collection; roots = []; report = {}
    for name, fn in v2.PREFABS.items():
        if only and name not in only: continue
        fm = fn(); root = bpy.data.objects.new(name, None); coll.objects.link(root); fm.build(root, coll, M); roots.append(root)
        report[name] = {'triangles': fm.tris(), 'materials': len([g for g in fm.g.values() if g['f']])}
        print(f'{name}: {fm.tris()} tris', {k: len(g['f']) * (1 if len(g['f'][0]) == 3 else 2) for k, g in fm.g.items() if g['f']}, flush=True)
    if not only or 'footbridge' in only:
        r = v2.footbridge(None, coll, M); roots.append(r)
    export(out, roots)
    print('exported', out, out.stat().st_size)
    json.dump(report, open(out.with_suffix('.report.json'), 'w'), indent=1)

if __name__ == '__main__': main()
