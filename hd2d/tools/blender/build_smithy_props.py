"""v4.6.0 대장간 소품 GLB 빌드.  사용: python build_smithy_props.py <출력.glb> [소품 이름 …]
(bpy 모듈이 필요하다: `pip install bpy`. 헤드리스로 돌아간다.)"""
import sys, os, bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit, props_forge
bpy.ops.wm.read_factory_settings(use_empty=True)
out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else sys.argv[1]
only = set(sys.argv[2:]) if '--' not in sys.argv else set(sys.argv[sys.argv.index('--') + 2:])
BUILDERS = {}
for mod in (props_forge,):
    for n in dir(mod):
        if n in ('anvil_set', 'forge', 'bellows', 'quench_tub', 'workbench', 'grindstone'): BUILDERS[n] = getattr(mod, n)
try:
    import props_store
    BUILDERS.update(props_store.BUILDERS)
except ImportError: pass
props = []
for name, fn in BUILDERS.items():
    if only and name not in only: continue
    pr = fn(); props.append(pr); print(f'{name}: {kit.tri_count(pr)} tris')
kit.export_glb(out, props)
print('exported', out, os.path.getsize(out), 'bytes')
