"""HD-2D v4.6.0 대장간 모델링 도구 (Blender / bpy, 헤드리스).

게임 좌표계(미터, X 오른쪽, Y 위, Z 카메라 쪽)로 형상을 쌓고, 마지막에 Blender 좌표로 바꿔 GLB 로 내보낸다.
 - 소품마다 루트 Empty(노드 이름 = 소품 이름), 재질마다 메시 1개(재질 이름은 게임 쪽 공용 재질 라이브러리가 이름으로 교체한다)
 - UV 는 월드 크기 기준 박스 투영(텍셀 밀도 일정) + 나뭇결 방향. 원통은 둘레 UV, 통나무 단면은 방사 UV
 - 모든 모서리에 작은 베벨(빛받는 하이라이트 선), 손으로 만든 느낌의 정점 흔들림(jitter)
"""
import bpy, bmesh, math, random, hashlib
from contextlib import contextmanager
from mathutils import Vector, Matrix, Euler

# 게임(x,y,z) → Blender(x,-z,y). 행렬식 +1 이라 면 방향(와인딩)이 유지된다.
G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

# 재질: 이름 → (기본색, 거칠기, 금속성, 텍스처 1회 반복 길이[m])
MATERIALS = {
    'wood_beam': ((.36, .27, .2), .85, 0, 1.8), 'wood_furn': ((.5, .36, .24), .7, 0, 1.5),
    'bark': ((.3, .22, .15), .95, 0, 1.4), 'endgrain': ((.55, .42, .28), .9, 0, 1.0),
    'iron': ((.18, .18, .2), .55, .8, 1.4), 'steel': ((.7, .72, .78), .28, .95, 1.2), 'brass': ((.78, .6, .28), .35, .85, 1.0),
    'leather': ((.33, .21, .13), .8, 0, .9), 'burlap': ((.55, .45, .3), 1, 0, .8),
    'cloth_red': ((.45, .08, .07), .95, 0, .9), 'cloth_blue': ((.12, .2, .38), .95, 0, .9), 'paper': ((.8, .74, .58), 1, 0, 1.0),
    'firebrick': ((.6, .48, .3), .9, 0, 2.0), 'stone': ((.5, .46, .42), .92, 0, 2.0), 'sand': ((.62, .55, .42), .95, 0, 1.6),
    'coal': ((.05, .045, .045), .85, 0, 1.0), 'coal_hot': ((.05, .04, .04), .8, 0, 1.0), 'hot_metal': ((1, .4, .1), 1, 0, 1.0),
    'fur': ((.36, .33, .3), 1, 0, 1.0), 'glass': ((.4, .6, 1), .1, 0, 1.0), 'ceramic': ((.45, .3, .2), .6, 0, 1.0), 'water': ((.03, .04, .06), .05, .2, 1.0),
}
_mat_cache = {}
def material(name):
    if name not in _mat_cache:
        c, r, m, _ = MATERIALS[name]
        mt = bpy.data.materials.new(name); mt.use_nodes = True
        b = mt.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m
        _mat_cache[name] = mt
    return _mat_cache[name]

def rotm(rot):
    return Euler(tuple(math.radians(a) for a in rot), 'XYZ').to_matrix().to_4x4()
def xf(pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    S = Matrix.Diagonal((*scale, 1)) if not isinstance(scale, (int, float)) else Matrix.Diagonal((scale, scale, scale, 1))
    return Matrix.Translation(pos) @ rotm(rot) @ S

AX = {'x': 0, 'y': 1, 'z': 2}
class Prop:
    """한 소품(또는 그 움직이는 자식 부분). 좌표는 소품 로컬(게임 좌표계)."""
    def __init__(self, name, pivot=(0, 0, 0), seed=None):
        self.name = name; self.pivot = Vector(pivot); self.bms = {}; self.kids = []; self.anchors = []
        self._base = Matrix.Identity(4)
        self.rng = random.Random(seed if seed is not None else int(hashlib.md5(name.encode()).hexdigest()[:8], 16))
    # ---------------------------------------------------------------- 내부
    def _bm(self, mat):
        if mat not in self.bms:
            b = bmesh.new(); b.faces.layers.int.new('grain'); b.faces.layers.int.new('mode'); b.faces.layers.float_vector.new('uvc'); self.bms[mat] = b
        return self.bms[mat]
    def child(self, name, pivot=(0, 0, 0)):
        k = Prop(name, pivot); self.kids.append(k); return k
    def anchor(self, name, pos): self.anchors.append((name, Vector(pos)))
    @contextmanager
    def at(self, pos=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
        """이 블록 안에서 만드는 모든 형상에 그룹 변환(이동·회전·균등 배율)을 곱한다 (소품 부품을 따로 짜서 걸 때)."""
        old = self._base; self._base = old @ xf(pos, rot, scale)
        try: yield self
        finally: self._base = old
    def _emit(self, tmp, mat, grain='y', mode=0, uvc=(0, 0, 0)):
        """tmp bmesh → 소품 bmesh (재질별). mode 0 박스 투영, 1 원통 둘레(축 grain), 2 방사 단면(축 grain, 중심 uvc)"""
        if self._base != Matrix.Identity(4):
            bmesh.ops.transform(tmp, matrix=self._base, verts=list(tmp.verts))
            if mode in (1, 2): mode = 0
        bm = self._bm(mat); gl = bm.faces.layers.int.get('grain'); ml = bm.faces.layers.int.get('mode'); cl = bm.faces.layers.float_vector.get('uvc')
        vm = {}
        for f in tmp.faces:
            vs = []
            for v in f.verts:
                if v not in vm: vm[v] = bm.verts.new(v.co)
                vs.append(vm[v])
            try: nf = bm.faces.new(vs)
            except ValueError: continue
            nf.smooth = f.smooth; nf[gl] = AX.get(grain, 1) if isinstance(grain, str) else grain; nf[ml] = mode; nf[cl] = uvc
        tmp.free()
    def _jit(self, bm, amt):
        if amt:
            for v in bm.verts: v.co += Vector((self.rng.uniform(-amt, amt), self.rng.uniform(-amt, amt), self.rng.uniform(-amt, amt)))
    def _bevel(self, bm, bevel):
        if bevel and bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, offset_type='OFFSET', segments=1, affect='EDGES', clamp_overlap=True)
    # ---------------------------------------------------------------- 기본 도형
    def box(self, size, pos=(0, 0, 0), rot=(0, 0, 0), mat='wood_furn', bevel=.012, grain='y', jitter=0, taper=None, smooth=False):
        """size=(w,h,d) 중심 기준. taper=(sx,sz): 윗면 크기 비율"""
        tmp = bmesh.new(); bmesh.ops.create_cube(tmp, size=1.0)
        for v in tmp.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
            if taper and v.co.y > 0: v.co.x *= taper[0]; v.co.z *= taper[1]
        mn = min(size)
        bevel = 0 if mn < .045 else min(bevel, mn * .2)       # 작은 부품은 베벨 생략(삼각형 절약)
        self._jit(tmp, jitter); self._bevel(tmp, bevel)
        bmesh.ops.transform(tmp, matrix=xf(pos, rot), verts=list(tmp.verts))
        self._emit(tmp, mat, grain); return self
    def cyl(self, r, h, pos=(0, 0, 0), axis='y', mat='iron', segs=12, r2=None, bevel=0, cap=True, cap_mat=None, rot=(0, 0, 0), jitter=0, smooth=True, grain=None):
        """원통/원뿔대. pos = 중심. axis 방향으로 h. 둘레 UV(원통), cap_mat 이면 단면은 방사 UV"""
        r2 = r if r2 is None else r2
        tmp = bmesh.new(); bmesh.ops.create_cone(tmp, cap_ends=cap, cap_tris=False, segments=segs, radius1=r, radius2=r2, depth=h)  # Z 축
        if jitter: self._jit(tmp, jitter)
        self._bevel(tmp, bevel)
        ax = {'z': Matrix.Identity(4), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X'), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y')}[axis]
        bmesh.ops.transform(tmp, matrix=ax, verts=list(tmp.verts))
        bmesh.ops.transform(tmp, matrix=xf(pos, rot), verts=list(tmp.verts))
        tmp.normal_update()
        side, caps = bmesh.new(), bmesh.new()
        ca = rotm(rot).to_3x3() @ {'y': Vector((0, 1, 0)), 'x': Vector((1, 0, 0)), 'z': Vector((0, 0, 1))}[axis]
        for f in list(tmp.faces):
            is_cap = abs(f.normal.dot(ca)) > .93 and len(f.verts) == segs
            tgt = caps if (cap_mat and is_cap) else side
            vm = [tgt.verts.new(v.co) for v in f.verts]
            nf = tgt.faces.new(vm); nf.smooth = smooth and tgt is side and not is_cap
        tmp.free()
        uvmode = 1 if tuple(rot) == (0, 0, 0) else 0
        self._emit(side, mat, axis if grain is None else grain, uvmode, (*pos,))
        if cap_mat: self._emit(caps, cap_mat, axis, 2 if uvmode else 0, (*pos,))
        else: caps.free()
        return self
    def lathe(self, profile, pos=(0, 0, 0), axis='y', mat='iron', segs=16, rot=(0, 0, 0), jitter=0, smooth=True, close=False, cap_mat=None):
        """profile=[(반지름, 높이), ...] 아래→위. r=0 인 점은 중심점(캡)."""
        tmp = bmesh.new(); rings = []
        for (r, y) in profile:
            if r <= 1e-5: rings.append([tmp.verts.new((0, y, 0))])
            else: rings.append([tmp.verts.new((r * math.cos(2 * math.pi * i / segs), y, -r * math.sin(2 * math.pi * i / segs))) for i in range(segs)])
        for a, b in zip(rings, rings[1:]):
            for i in range(segs):
                j = (i + 1) % segs
                if len(a) == 1: vs = [a[0], b[j], b[i]]
                elif len(b) == 1: vs = [a[i], a[j], b[0]]
                else: vs = [a[i], a[j], b[j], b[i]]
                try: f = tmp.faces.new(vs); f.smooth = smooth
                except ValueError: pass
        if jitter: self._jit(tmp, jitter)
        bmesh.ops.transform(tmp, matrix=xf(pos, rot) @ {'y': Matrix.Identity(4), 'x': Matrix.Rotation(-math.pi / 2, 4, 'Z'), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}[axis], verts=list(tmp.verts))
        self._emit(tmp, mat, axis, 1, (*pos,)); return self
    def prism(self, pts, depth, pos=(0, 0, 0), rot=(0, 0, 0), mat='iron', plane='xy', bevel=.008, grain=None, center=True, jitter=0):
        """2D 윤곽(pts, 반시계) 압출. plane 'xy': 윤곽은 XY, 두께는 Z / 'xz': 윤곽은 XZ(위에서 본), 두께는 Y / 'yz'."""
        tmp = bmesh.new(); h = depth / 2 if center else 0
        def P(p, d): return {'xy': (p[0], p[1], d), 'xz': (p[0], d, -p[1]), 'yz': (d, p[0], p[1])}[plane]
        a = [tmp.verts.new(P(p, -h)) for p in pts]; b = [tmp.verts.new(P(p, -h + depth)) for p in pts]
        n = len(pts)
        try: tmp.faces.new(a[::-1]); tmp.faces.new(b)
        except ValueError: pass
        for i in range(n):
            j = (i + 1) % n
            try: tmp.faces.new([a[i], a[j], b[j], b[i]])
            except ValueError: pass
        bmesh.ops.recalc_face_normals(tmp, faces=list(tmp.faces))
        self._jit(tmp, jitter); self._bevel(tmp, bevel)
        bmesh.ops.transform(tmp, matrix=xf(pos, rot), verts=list(tmp.verts))
        self._emit(tmp, mat, grain or ('y' if plane == 'xy' else 'x')); return self
    def loft(self, rings, mat='leather', close_top=False, close_bottom=False, smooth=False, pos=(0, 0, 0), rot=(0, 0, 0), grain='y'):
        """rings=[ [ (x,y,z),... ], ... ] 같은 점 수의 고리를 이어 붙인다(바깥이 반시계)."""
        tmp = bmesh.new(); R = [[tmp.verts.new(p) for p in ring] for ring in rings]; n = len(R[0])
        for a, b in zip(R, R[1:]):
            for i in range(n):
                j = (i + 1) % n
                f = tmp.faces.new([a[i], a[j], b[j], b[i]]); f.smooth = smooth
        if close_top:
            try: tmp.faces.new(R[-1])
            except ValueError: pass
        if close_bottom:
            try: tmp.faces.new(R[0][::-1])
            except ValueError: pass
        bmesh.ops.transform(tmp, matrix=xf(pos, rot), verts=list(tmp.verts))
        self._emit(tmp, mat, grain); return self
    def blob(self, r, pos=(0, 0, 0), mat='coal', scale=(1, 1, 1), rot=(0, 0, 0), jitter=.2, subdiv=1, flat=True):
        """덩어리(석탄·자루·돌). 20면체를 흔들어 만든다."""
        tmp = bmesh.new(); bmesh.ops.create_icosphere(tmp, subdivisions=subdiv, radius=r)
        for v in tmp.verts:
            k = 1 + self.rng.uniform(-jitter, jitter); v.co = Vector((v.co.x * scale[0] * k, v.co.y * scale[1] * k, v.co.z * scale[2] * k))
        for f in tmp.faces: f.smooth = not flat
        bmesh.ops.transform(tmp, matrix=xf(pos, rot), verts=list(tmp.verts))
        self._emit(tmp, mat, 'y'); return self
    def tube(self, p0, p1, r, mat='iron', segs=8, r2=None, cap=True, bevel=0):
        """두 점 사이의 원통"""
        a, b = Vector(p0), Vector(p1); d = b - a; L = d.length
        if L < 1e-6: return self
        q = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_euler('XYZ')
        return self.cyl(r, L, pos=(a + b) / 2, axis='y', mat=mat, segs=segs, r2=r2, cap=cap, rot=tuple(math.degrees(t) for t in q), bevel=bevel, grain='y')
    def bar(self, p0, p1, w, d=None, mat='wood_beam', bevel=.01, jitter=0):
        """두 점 사이의 각재(단면 w×d). 방향에 맞춰 회전, 나뭇결은 길이 방향"""
        a, b = Vector(p0), Vector(p1); dv = b - a; L = dv.length; d = w if d is None else d
        if L < 1e-6: return self
        rq = Vector((1, 0, 0)).rotation_difference(dv.normalized()); e = rq.to_euler('XYZ')
        return self.box((L, w, d), pos=(a + b) / 2, rot=tuple(math.degrees(t) for t in e), mat=mat, bevel=bevel, grain='x', jitter=jitter)
    def torus(self, R, r, pos=(0, 0, 0), axis='y', mat='iron', segs=20, rsegs=6, rot=(0, 0, 0)):
        tmp = bmesh.new(); rings = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            rings.append([tmp.verts.new(((R + r * math.cos(t)) * math.cos(a), r * math.sin(t), (R + r * math.cos(t)) * math.sin(a))) for t in [2 * math.pi * k / rsegs for k in range(rsegs)]])
        for i in range(segs):
            A, B = rings[i], rings[(i + 1) % segs]
            for k in range(rsegs):
                f = tmp.faces.new([A[k], B[k], B[(k + 1) % rsegs], A[(k + 1) % rsegs]]); f.smooth = True
        bmesh.ops.recalc_face_normals(tmp, faces=list(tmp.faces))
        bmesh.ops.transform(tmp, matrix=xf(pos, rot) @ {'y': Matrix.Identity(4), 'x': Matrix.Rotation(-math.pi / 2, 4, 'Z'), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}[axis], verts=list(tmp.verts))
        self._emit(tmp, mat, 'y'); return self
    def rivets(self, pts, r=.025, mat='iron', normal=(0, 0, 1), segs=6):
        """리벳(작은 반구) — pts 위치에 normal 방향으로 돌출"""
        n = Vector(normal).normalized(); q = Vector((0, 0, 1)).rotation_difference(n)
        for p in pts:
            tmp = bmesh.new(); bmesh.ops.create_cone(tmp, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r * .55, depth=r * .8)
            bot = [f for f in tmp.faces if f.normal.z < -.9]
            bmesh.ops.delete(tmp, geom=bot, context='FACES_ONLY')
            bmesh.ops.transform(tmp, matrix=Matrix.Translation(Vector(p) + n * r * .3) @ q.to_matrix().to_4x4(), verts=list(tmp.verts))
            self._emit(tmp, mat, 'y')
        return self
    def cloth(self, w, h, pos=(0, 0, 0), rot=(0, 0, 0), mat='cloth_red', nx=6, ny=8, wave=.03, sag=0, freq=3.0, seedoff=0):
        """늘어진 천(세로 h, 가로 w). XY 평면, 앞면 +Z. wave: 주름 진폭, sag: 아래로 갈수록 휘는 양"""
        tmp = bmesh.new(); V = []
        for j in range(ny + 1):
            row = []
            for i in range(nx + 1):
                u, v = i / nx - .5, j / ny
                z = math.sin((u * freq + seedoff) * math.pi * 2) * wave * (.4 + v) + sag * v * v
                row.append(tmp.verts.new((u * w, -v * h, z)))
            V.append(row)
        for j in range(ny):
            for i in range(nx):
                f = tmp.faces.new([V[j][i], V[j + 1][i], V[j + 1][i + 1], V[j][i + 1]]); f.smooth = True
        bmesh.ops.transform(tmp, matrix=xf(pos, rot), verts=list(tmp.verts))
        self._emit(tmp, mat, 'y'); return self
    # ---------------------------------------------------------------- 마무리
    def _uv(self, bm, mat):
        tile = MATERIALS[mat][3]
        uvl = bm.loops.layers.uv.new('UVMap'); gl = bm.faces.layers.int.get('grain'); ml = bm.faces.layers.int.get('mode'); cl = bm.faces.layers.float_vector.get('uvc')
        off = Vector((self.rng.random(), self.rng.random()))
        bm.normal_update()
        for f in bm.faces:
            mode = f[ml]; g = f[gl]
            if mode == 1:      # 원통 둘레: u = 각도 길이, v = 축 방향 길이
                c = Vector(f[cl]); ax = g
                t = [(0, 2) if ax == 1 else (1, 2) if ax == 0 else (0, 1)][0]
                ang = [math.atan2(l.vert.co[t[1]] - c[t[1]], l.vert.co[t[0]] - c[t[0]]) for l in f.loops]
                m0 = ang[0]; ang = [a - 2 * math.pi * round((a - m0) / (2 * math.pi)) for a in ang]
                for l, a in zip(f.loops, ang):
                    r = math.hypot(l.vert.co[t[0]] - c[t[0]], l.vert.co[t[1]] - c[t[1]])
                    l[uvl].uv = (a * max(r, .05) / tile + off.x, l.vert.co[ax] / tile + off.y)
                continue
            if mode == 2:      # 방사 단면: 중심이 (.5,.5)
                c = Vector(f[cl]); ax = g; t = (0, 2) if ax == 1 else (1, 2) if ax == 0 else (0, 1)
                for l in f.loops: l[uvl].uv = (.5 + (l.vert.co[t[0]] - c[t[0]]) / tile * .55, .5 + (l.vert.co[t[1]] - c[t[1]]) / tile * .55)
                continue
            n = f.normal; a = max(range(3), key=lambda i: abs(n[i]))
            axes = [i for i in range(3) if i != a]
            if g in axes: tv = g; tu = [i for i in axes if i != g][0]
            else: tu, tv = {1: (0, 2), 0: (2, 1), 2: (0, 1)}[a]
            for l in f.loops:
                co = l.vert.co; l[uvl].uv = (co[tu] / tile + off.x, co[tv] / tile + off.y)
    def build(self, parent_obj=None, coll=None):
        coll = coll or bpy.context.scene.collection
        root = bpy.data.objects.new(self.name, None); root.empty_display_type = 'PLAIN_AXES'; coll.objects.link(root)
        if parent_obj is not None: root.parent = parent_obj
        root.location = (G2B @ self.pivot) if True else self.pivot
        for mat, bm in self.bms.items():
            if not bm.faces: bm.free(); continue
            self._uv(bm, mat)
            bm.normal_update()
            bmesh.ops.transform(bm, matrix=G2B, verts=list(bm.verts))   # 게임 → Blender
            me = bpy.data.meshes.new(self.name + '__' + mat)
            bm.to_mesh(me); bm.free(); me.materials.append(material(mat))
            ob = bpy.data.objects.new(self.name + '__' + mat, me); coll.objects.link(ob); ob.parent = root
        for (nm, p) in self.anchors:
            e = bpy.data.objects.new(nm, None); coll.objects.link(e); e.parent = root; e.location = G2B @ p
        for k in self.kids: k.build(root, coll)
        return root

def tri_count(prop):
    n = sum(sum(len(f.verts) - 2 for f in bm.faces) for bm in prop.bms.values())
    return n + sum(tri_count(k) for k in prop.kids)

def export_glb(path, props):
    bpy.ops.wm.read_factory_settings(use_empty=True) if False else None
    coll = bpy.context.scene.collection
    for p in props: p.build(None, coll)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_image_format='NONE', export_yup=True,
                              export_texcoords=True, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
                              export_animations=False, export_extras=False, use_selection=True)
