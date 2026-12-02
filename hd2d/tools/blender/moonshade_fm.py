"""달그림자 숲 v2 지오메트리 도구 (Blender bpy).

FMesh: 재질별로 (정점, 면, UV, 정점색, 사용자 노멀)을 모아 두었다가 Blender 메시로 만든다. 좌표는 게임 좌표계(Y 위).
 - bark_tube: 껍질 UV(둘레×길이)·세로 골(fluting)·뿌리 버트레스를 갖는 분기 가능한 줄기/가지/뿌리
 - clump: 잎 카드 클럼프 — 카드 아틀라스의 한 칸을 구면 껍질에 흩뿌리고, 노멀을 수관 중심에서 바깥으로 옮겨(normal transfer)
   종이 조각이 아니라 부드러운 덩어리로 보이게 한다. 정점색 = 깊이에 따른 AO 명암 + 덩어리별 색조
"""
import math
from random import Random

import bpy
import numpy as np
from mathutils import Vector

def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a) if b != a else 0.0)); return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t
def norm(v):
    v = Vector(v); return v.normalized() if v.length > 1e-9 else Vector((0, 1, 0))
def unit_random(rng):
    while True:
        v = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
        if 0.01 < v.length_squared <= 1: return v.normalized()

class FMesh:
    def __init__(self, name):
        self.name = name; self.g = {}
    def _grp(self, mat):
        return self.g.setdefault(mat, {'v': [], 'f': [], 'uv': [], 'c': [], 'n': []})
    def add(self, mat, verts, faces, uvs, cols=None, nrms=None):
        g = self._grp(mat); o = len(g['v'])
        g['v'] += [tuple(v) for v in verts]; g['uv'] += [tuple(u) for u in uvs]
        g['c'] += list(cols) if cols is not None else [(1, 1, 1, 1)] * len(verts)
        g['n'] += [tuple(n) for n in nrms] if nrms is not None else [None] * len(verts)
        g['f'] += [tuple(i + o for i in f) for f in faces]
    def tris(self):
        return sum(len(g['f']) * (1 if len(g['f'][0]) == 3 else 2) for g in self.g.values() if g['f'])
    def build(self, parent, collection, materials):
        """게임 좌표 → Blender 좌표. 소품마다 재질별 메시 1개."""
        for mat, g in self.g.items():
            if not g['f']: continue
            me = bpy.data.meshes.new(f'{self.name}__{mat}')
            me.from_pydata([(x, -z, y) for x, y, z in g['v']], [], g['f']); me.update()
            uv = me.uv_layers.new(name='UVMap')
            for loop in me.loops: uv.data[loop.index].uv = g['uv'][loop.vertex_index]
            ca = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
            for i, c in enumerate(g['c']): ca.data[i].color = c
            for p in me.polygons: p.use_smooth = True
            if any(n is not None for n in g['n']):
                ns = []
                for i, n in enumerate(g['n']):
                    if n is None: n = (0, 1, 0)
                    ns.append((n[0], -n[2], n[1]))
                me.normals_split_custom_set_from_vertices(ns)
            me.materials.append(materials[mat])
            ob = bpy.data.objects.new(f'{self.name}__{mat}', me); collection.objects.link(ob); ob.parent = parent

# ---------------------------------------------------------------- 줄기/가지/뿌리
def frames(path):
    """평행 이동 프레임 (접선, u, w)"""
    out = []; prev_u = None
    for i, p in enumerate(path):
        a = Vector(path[max(i - 1, 0)]); b = Vector(path[min(i + 1, len(path) - 1)])
        t = (b - a).normalized()
        if prev_u is None:
            ax = Vector((0, 1, 0)) if abs(t.y) < .9 else Vector((1, 0, 0)); u = t.cross(ax).normalized()
        else:
            u = (prev_u - t * prev_u.dot(t)).normalized()
        w = t.cross(u).normalized(); out.append((t, u, w)); prev_u = u
    return out

def bark_tube(fm, mat, path, radii, sides=16, tile=1.5, flute=.0, lobes=6, phase=0.0, rough=.06, rng=None, buttress=None,
              tint=(1, 1, 1), ao_base=None, cap_end=True):
    """path: 3D 점 목록, radii: 점마다 반지름. buttress(angle, i, t) -> 반지름 배율. UV: u = 둘레/tile, v = 길이/tile."""
    rng = rng or Random(1); n = len(path); fr = frames(path); verts, uvs, cols, nrm = [], [], [], []
    length = 0.0; circ_tiles = []
    for i, p in enumerate(path):
        if i: length += (Vector(p) - Vector(path[i - 1])).length
        t, u, w = fr[i]; r0 = radii[i]; circ = 2 * math.pi * max(r0, .03)
        tile_u = max(1, round(circ / tile)); circ_tiles.append(tile_u)
        for k in range(sides + 1):
            a = phase + k * 2 * math.pi / sides
            kk = k % sides
            m = 1 + flute * (math.sin(lobes * a + i * .31) * .6 + .4 * math.sin((lobes + 3) * a + i * .77 + 1.3)) + rough * math.sin(kk * 2.7 + i * 1.9)
            if buttress: m *= buttress(a, i, i / (n - 1))
            dirv = u * math.cos(a) + w * math.sin(a)
            pos = Vector(p) + dirv * r0 * m
            verts.append(tuple(pos)); uvs.append((k / sides * tile_u, length / tile))
            nr = (dirv - t * .25 * (radii[min(i + 1, n - 1)] - radii[max(i - 1, 0)]) / max(.05, (Vector(path[min(i + 1, n - 1)]) - Vector(path[max(i - 1, 0)])).length)).normalized()
            nrm.append(tuple(nr))
            ao = 1.0 if ao_base is None else lerp(ao_base, 1.0, sstep(0, 1.6, p[1] - ao_base * 0 - path[0][1]))
            cols.append((tint[0] * ao, tint[1] * ao, tint[2] * ao, 1))
    faces = []
    for i in range(n - 1):
        for k in range(sides):
            a = i * (sides + 1) + k; b = a + 1; c = a + sides + 1; d = c + 1
            faces.append((a, b, d, c))
    # 위쪽 끝을 점으로 닫는다 (가지 끝이 뚫려 보이지 않게)
    if cap_end:
        tip = Vector(path[-1]) + fr[-1][0] * max(.02, radii[-1] * .5); ti = len(verts)
        verts.append(tuple(tip)); uvs.append((0, length / tile)); cols.append((tint[0], tint[1], tint[2], 1)); nrm.append(tuple(fr[-1][0]))
        base = (n - 1) * (sides + 1)
        for k in range(sides): faces.append((base + k, base + k + 1, ti))
    # 회전 방향을 바깥쪽으로 통일 (둘레 증가 방향 × 길이 방향)
    fm.add(mat, verts, faces, uvs, cols, nrm)

def curve_points(start, direction, length, steps, rng, bend=.35, gravity=.0, wobble=.12, up_bias=0.0):
    """부드럽게 휘는 경로. gravity > 0 이면 끝으로 갈수록 아래로 처진다."""
    p = Vector(start); d = norm(direction); pts = [tuple(p)]; step = length / steps
    side = unit_random(rng)
    for i in range(steps):
        t = (i + 1) / steps
        d = norm(d + (side - d * side.dot(d)) * bend * .12 + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * wobble * .15 + Vector((0, up_bias - gravity * t * t, 0)) * .18)
        p = p + d * step; pts.append(tuple(p))
    return pts

# ---------------------------------------------------------------- 잎 카드
CELL = lambda i: ((i % 4) * .25 + .005, (3 - i // 4) * .25 + .005, .24)   # (u0, v0, 크기)  — glTF/Blender UV 는 아래가 0
def card(fm, mat, base, up, nrm_dir, cell, size, aspect=1.0, color=(1, 1, 1, 1), roll=0.0, nrm=None, bend=0.0, segs=1, flip=False):
    """base 에서 up 방향으로 size×(size*aspect) 짜리 카드. 아틀라스 cell 의 UV. bend>0 이면 끝이 아래로 휘는 분할 카드(양치식물)."""
    up = norm(up); n0 = norm(nrm_dir); side = up.cross(n0)
    if side.length < 1e-4: side = up.cross(Vector((1, 0, 0)))
    side = side.normalized()
    c, s = math.cos(roll), math.sin(roll); side2 = side * c + n0 * s * 0
    u0, v0, uw = CELL(cell); w = size * aspect * .5
    verts, uvs, faces, nr, cols = [], [], [], [], []
    for j in range(segs + 1):
        t = j / segs
        centre = Vector(base) + up * size * t - Vector((0, 1, 0)) * bend * size * t * t
        for sgn in (-1, 1):
            verts.append(tuple(centre + side2 * w * sgn)); uvs.append((u0 + uw * (.5 + .5 * sgn), v0 + uw * t))
            nr.append(tuple(nrm) if nrm is not None else tuple(n0)); cols.append(color)
    for j in range(segs):
        a = j * 2; faces.append((a, a + 1, a + 3, a + 2))
    if flip: faces = [f[::-1] for f in faces]
    fm.add(mat, verts, faces, uvs, cols, nr)

def clump(fm, mat, center, radius, count, cells, size_range, crown_c, crown_r, rng, hue=(1, 1, 1), droop=0.0, up_bias=.35, ao_range=(.74, 1.14), flatten=1.0, outward=True):
    """center 주변 구(납작 가능)에 카드 count 장. 카드의 줄기 쪽(밑)은 안쪽, 잎 끝은 바깥."""
    cc = Vector(crown_c); crx, cry, crz = crown_r
    for _ in range(count):
        d = unit_random(rng); d.y = d.y * flatten
        pos = Vector(center) + d.normalized() * radius * (rng.uniform(.25, 1) ** .6)
        # 카드 방향: 수관 중심에서 바깥 + 약간 위, 무작위 흔들림
        away = pos - cc; away = Vector((away.x / crx, away.y / cry, away.z / crz))
        out = norm(away * 1.0 + Vector((0, up_bias, 0)) + unit_random(rng) * .55)
        out.y -= droop
        size = rng.uniform(*size_range)
        depth = min(1.0, away.length)
        ao = lerp(ao_range[0], ao_range[1], sstep(.05, 1.0, depth) ** .8) * (.92 + .16 * sstep(-.5, 1.0, away.normalized().y))
        col = (ao * hue[0] * rng.uniform(.93, 1.07), ao * hue[1] * rng.uniform(.93, 1.07), ao * hue[2] * rng.uniform(.93, 1.07), 1)
        # 셰이딩 노멀: 수관 중심에서 바깥으로(부드러운 구 조명) + 위쪽으로 섞기
        nrm = norm(norm(away) * .78 + Vector((0, .42, 0)))
        base = pos - norm(out) * size * .25
        cell = cells[rng.randrange(len(cells))] if isinstance(cells[0], int) else cells
        pn = norm(norm(out).cross(unit_random(rng)))
        card(fm, mat, base, norm(out), pn, cell, size, 1.0, col, nrm=nrm)

def core_shell(fm, mat, center, radii, rng, hue=(1, 1, 1), subdiv=2, bump=.18, crown_c=None, crown_r=None):
    """수관 속을 채우는 어두운 불투명 덩어리 (잎 사이로 하늘이 비치지 않게 깊이를 만든다)."""
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    for v in bm.verts:
        k = 1 + bump * (rng.uniform(-1, 1) * .6 + math.sin(v.co.x * 3 + v.co.y * 2.3) * .4)
        v.co = Vector((v.co.x * radii[0] * k, v.co.y * radii[1] * k, v.co.z * radii[2] * k))
    verts, faces, uvs, cols, nrm = [], [], [], [], []
    for v in bm.verts:
        p = v.co + Vector(center); verts.append(tuple(p)); uvs.append((0.5, 0.5))
        cc = Vector(crown_c or center); away = p - cc
        if crown_r: away = Vector((away.x / crown_r[0], away.y / crown_r[1], away.z / crown_r[2]))
        ao = lerp(.85, 1.1, sstep(.1, 1.0, away.length))
        cols.append((ao * hue[0], ao * hue[1], ao * hue[2], 1)); nrm.append(tuple(norm(v.co)))
    for f in bm.faces: faces.append(tuple(v.index for v in f.verts))
    bm.free(); fm.add(mat, verts, faces, uvs, cols, nrm)
