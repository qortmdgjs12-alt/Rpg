"""달그림자 숲 v3 프리팹 → assets/hd2d/moonshade-forest/forest-kit-v3.glb  (사용: python build_moonshade_v3_kit.py [--only a,b] [--out 경로])"""
import json, sys
from pathlib import Path
import bpy
sys.path.insert(0, str(Path(__file__).resolve().parent))
import moonshade_v2 as v2, moonshade_v3 as v3
from build_moonshade_v2_kit import patch_glb, fix_alpha

def tris(root):
    n = 0
    for o in [root, *root.children_recursive]:
        if o.type == 'MESH': n += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return n

def main():
    arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    only = set(arg('--only', '').split(',')) - {''}; out = Path(arg('--out', v2.OUT / 'forest-kit-v3.glb'))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    v3.MATS.update(v3.make_materials()); roots, report = [], {}
    for name, fn in v3.PREFABS.items():
        if only and name not in only: continue
        r = fn(); roots.append(r); report[name] = tris(r); print(name, report[name], 'tris', flush=True)
    bpy.ops.object.select_all(action='DESELECT')
    for r in roots:
        for o in [r, *r.children_recursive]: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True, export_image_format='WEBP', export_animations=False, export_vertex_color='ACTIVE',
                              export_cameras=False, export_lights=False, export_extras=False, export_yup=True)
    patch_glb(out, fix_alpha)
    json.dump(report, open(out.with_suffix('.report.json'), 'w'), indent=1)
    print('exported', out, out.stat().st_size)

if __name__ == '__main__': main()
