"""Minimal bpy/bmesh/mathutils stand-in (Claude Code owned) so Antigravity's build_lounge_blockout.py geometry logic can be executed WITHOUT Blender.

It emulates only the API subset that script uses and dumps the resulting objects as JSON ('*.emul.json') at every
export_scene.gltf call.  It is NOT Blender: the glTF exporter, triangulation, normal recalculation of open sheets
and material conversion are not reproduced.  Use it to check the script's geometry/transform logic only.
"""
import json, math, sys, types, runpy
from pathlib import Path


class V:
    def __init__(s, c): s.x, s.y, s.z = (float(c[0]), float(c[1]), float(c[2]))
    def __iter__(s): return iter((s.x, s.y, s.z))
    def __matmul__(s, o): return s
    def tup(s): return (s.x, s.y, s.z)


def _mm(a, b): return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


class M:
    def __init__(s, rows): s.m = [list(map(float, r)) for r in rows]
    def __matmul__(s, o):
        if isinstance(o, M): return M(_mm(s.m, o.m))
        x, y, z = tuple(o)
        r = [s.m[i][0] * x + s.m[i][1] * y + s.m[i][2] * z + s.m[i][3] for i in range(3)]
        return V(r)
    @staticmethod
    def Translation(t): return M([[1, 0, 0, t[0]], [0, 1, 0, t[1]], [0, 0, 1, t[2]], [0, 0, 0, 1]])
    @staticmethod
    def Diagonal(d): return M([[d[0], 0, 0, 0], [0, d[1], 0, 0], [0, 0, d[2], 0], [0, 0, 0, d[3]]])
    @staticmethod
    def Identity(n=4): return M([[1 if i == j else 0 for j in range(4)] for i in range(4)])
    @staticmethod
    def Rotation(a, size, axis):
        c, s_ = math.cos(a), math.sin(a)
        if axis == 'X': r = [[1, 0, 0, 0], [0, c, -s_, 0], [0, s_, c, 0], [0, 0, 0, 1]]
        elif axis == 'Y': r = [[c, 0, s_, 0], [0, 1, 0, 0], [-s_, 0, c, 0], [0, 0, 0, 1]]
        else: r = [[c, -s_, 0, 0], [s_, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
        return M(r)
    def __init_subclass__(c): pass
    def __call__(s, *a): return s


class Loop:
    def __init__(s, vert): s.vert = vert; s.d = {}
    def __getitem__(s, k): return s.d.setdefault(k, types.SimpleNamespace(uv=(0, 0)))


class Face:
    def __init__(s, verts): s.verts = list(verts); s.loops = [Loop(v) for v in verts]


class Vert:
    def __init__(s, co): s.co = V(co)


class _Coll(list):
    def new(s, co_or_verts):
        raise NotImplementedError


class BM:
    def __init__(s):
        s.verts = types.SimpleNamespace(_l=[], new=lambda co: s._nv(co), __iter__=None)
        s.faces = types.SimpleNamespace(_l=[], new=lambda vs: s._nf(vs))
        s.layers = types.SimpleNamespace(uv=types.SimpleNamespace(new=lambda n: n))
        s.loops = types.SimpleNamespace(layers=s.layers)
        s.uvnames = []
    def _nv(s, co): v = Vert(co); s.verts._l.append(v); return v
    def _nf(s, vs): f = Face(vs); s.faces._l.append(f); return f
    def free(s): pass
    def to_mesh(s, mesh):
        idx = {id(v): i for i, v in enumerate(s.verts._l)}
        mesh.vertices = [v.co.tup() for v in s.verts._l]
        mesh.polygons = [[idx[id(v)] for v in f.verts] for f in s.faces._l]
        mesh.uv = sorted({k for f in s.faces._l for l in f.loops for k in l.d})


class _Iter:
    pass


def _patch_iter(bm):
    # make bm.verts / bm.faces iterable like Blender's
    for name in ('verts', 'faces'):
        ns = getattr(bm, name)
        cls = type('C', (), {'__iter__': lambda self: iter(self._l), '__len__': lambda self: len(self._l)})
        o = cls(); o._l = ns._l; o.new = ns.new
        setattr(bm, name, o)
    return bm


def _new_bm(): return _patch_iter(BM())


class ops:
    @staticmethod
    def create_cube(bm, size=1.0):
        h = size / 2
        vs = [bm._nv(c) for c in [(-h, -h, -h), (h, -h, -h), (h, h, -h), (-h, h, -h), (-h, -h, h), (h, -h, h), (h, h, h), (-h, h, h)]]
        for q in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 4, 7, 3), (1, 2, 6, 5), (0, 1, 5, 4), (3, 7, 6, 2)]:
            bm._nf([vs[i] for i in q])
        return {'verts': vs}
    @staticmethod
    def create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=1.0, radius2=1.0, depth=1.0):
        lo = [bm._nv((radius1 * math.cos(2 * math.pi * i / segments), radius1 * math.sin(2 * math.pi * i / segments), -depth / 2)) for i in range(segments)]
        hi = [bm._nv((radius2 * math.cos(2 * math.pi * i / segments), radius2 * math.sin(2 * math.pi * i / segments), depth / 2)) for i in range(segments)]
        for i in range(segments):
            j = (i + 1) % segments
            bm._nf([lo[i], lo[j], hi[j], hi[i]])
        if cap_ends:
            bm._nf(list(reversed(lo))); bm._nf(hi)
        return {'verts': lo + hi}
    @staticmethod
    def transform(bm, matrix=None, verts=None):
        for v in verts: v.co = matrix @ v.co
    @staticmethod
    def recalc_face_normals(bm, faces=None):
        # Closed components: orient outward (what Blender does). Open sheets: keep authored winding (Blender's heuristic is NOT emulated).
        parent = {}
        def find(a):
            while parent.setdefault(a, a) != a: parent[a] = parent[parent[a]]; a = parent[a]
            return a
        for f in bm.faces:
            for v in f.verts: find(id(v)); parent[find(id(v))] = find(id(f.verts[0]))
        comps = {}
        for f in bm.faces: comps.setdefault(find(id(f.verts[0])), []).append(f)
        for fs in comps.values():
            edges = {}
            for f in fs:
                n = len(f.verts)
                for i in range(n):
                    e = frozenset((id(f.verts[i]), id(f.verts[(i + 1) % n])))
                    edges[e] = edges.get(e, 0) + 1
            if not all(c == 2 for c in edges.values()): continue
            pts = {id(v): v.co.tup() for f in fs for v in f.verts}
            c = [sum(p[a] for p in pts.values()) / len(pts) for a in range(3)]
            for f in fs:
                a, b, d = (f.verts[0].co.tup(), f.verts[1].co.tup(), f.verts[2].co.tup())
                e1 = [b[i] - a[i] for i in range(3)]; e2 = [d[i] - a[i] for i in range(3)]
                n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
                if sum(n[i] * (a[i] - c[i]) for i in range(3)) < 0:
                    f.verts.reverse(); f.loops.reverse()


class _Node:
    def __init__(s): s.default_value = None


class _Inputs(dict):
    def __getitem__(s, k): return s.setdefault(k, _Node())


class _Mat:
    def __init__(s, name):
        s.name = name; s.use_nodes = False; s.blend_method = 'OPAQUE'
        bsdf = types.SimpleNamespace(inputs=_Inputs())
        s.node_tree = types.SimpleNamespace(nodes=types.SimpleNamespace(get=lambda n: bsdf))


class _Obj:
    def __init__(s, name, mesh):
        s.name = name; s.data = mesh; s.location = V((0, 0, 0)); s.props = {}
        s.data.materials = types.SimpleNamespace(append=lambda m: s.data.__dict__.setdefault('matnames', []).append(m.name))
    def __setitem__(s, k, v): s.props[k] = v


class _Mesh:
    def __init__(s, name): s.name = name; s.vertices = []; s.polygons = []; s.uv = []


_scene_objs = []


def _export(filepath=None, **kw):
    out = {'objects': []}
    for o in _scene_objs:
        out['objects'].append({'name': o.name, 'location': o.location.tup(), 'props': o.props, 'vertices': o.data.vertices, 'polygons': o.data.polygons,
                               'uv': o.data.uv, 'materials': o.data.__dict__.get('matnames', [])})
    p = Path(str(filepath)).with_suffix('.emul.json')
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out))
    print('[emul] wrote', p, len(out['objects']), 'objects')


def install():
    bpy = types.ModuleType('bpy')
    scene = types.SimpleNamespace(unit_settings=types.SimpleNamespace(system=None, scale_length=None),
                                  collection=types.SimpleNamespace(objects=types.SimpleNamespace(link=lambda o: _scene_objs.append(o))))
    bpy.context = types.SimpleNamespace(scene=scene)
    bpy.data = types.SimpleNamespace(materials=types.SimpleNamespace(new=lambda name: _Mat(name)),
                                     meshes=types.SimpleNamespace(new=lambda name: _Mesh(name)),
                                     objects=types.SimpleNamespace(new=lambda name, mesh: _Obj(name, mesh)))
    bpy.ops = types.SimpleNamespace(wm=types.SimpleNamespace(read_factory_settings=lambda use_empty=True: _scene_objs.clear()),
                                    export_scene=types.SimpleNamespace(gltf=_export))
    bmesh = types.ModuleType('bmesh'); bmesh.new = _new_bm; bmesh.ops = ops
    mu = types.ModuleType('mathutils'); mu.Matrix = M; mu.Vector = V
    sys.modules.update({'bpy': bpy, 'bmesh': bmesh, 'mathutils': mu})


if __name__ == '__main__':
    script, out_dir = sys.argv[1], sys.argv[2]
    install()
    sys.path.insert(0, str(Path(script).parent))
    mod = runpy.run_path(script, run_name='emulated')
    spec = mod['load_spec'](Path(script).parent / 'lounge_blockout_spec.json')
    mod['_run_blender_build'](spec, Path(out_dir))
