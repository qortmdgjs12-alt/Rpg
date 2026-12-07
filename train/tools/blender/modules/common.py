"""Blender 모듈 빌더 공통 지오메트리·재질 헬퍼 (게임 좌표계 Y-up -> Blender Z-up)."""

from __future__ import annotations

import math


def make_builder_helpers(mats: dict):
    import bpy
    import bmesh
    from mathutils import Matrix, Vector

    G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

    def add_box(bm, cx: float, cy: float, cz: float, sx: float, sy: float, sz: float, mat_idx: int = 0):
        ret = bmesh.ops.create_cube(bm, size=1.0)
        verts = ret["verts"]
        xform = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.transform(bm, matrix=xform, verts=verts)
        vset = set(verts)
        for f in bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx

    def add_cyl(
        bm,
        cx: float,
        cy: float,
        cz: float,
        radius: float,
        height: float,
        segs: int = 16,
        axis: str = "Y",
        mat_idx: int = 0,
    ):
        ret = bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=radius,
            radius2=radius,
            depth=height,
        )
        verts = ret["verts"]
        if axis == "Y":
            rot = Matrix.Rotation(math.radians(90.0), 4, "X")
        elif axis == "X":
            rot = Matrix.Rotation(math.radians(90.0), 4, "Y")
        else:
            rot = Matrix.Identity(4)
        xform = Matrix.Translation((cx, cy, cz)) @ rot
        bmesh.ops.transform(bm, matrix=xform, verts=verts)
        vset = set(verts)
        for f in bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx

    def add_ring(
        bm,
        cx: float,
        cy: float,
        cz: float,
        major_r: float,
        minor_r: float,
        major_segs: int = 20,
        minor_segs: int = 8,
        mat_idx: int = 0,
    ):
        """수평면(XZ) 원환체(샹들리에 링 프록시) 생성 — Three.js TorusGeometry와 1:1 일치."""
        rings = []
        for i in range(major_segs):
            theta = (2.0 * math.pi * i) / major_segs
            ct, st = math.cos(theta), math.sin(theta)
            ring = []
            for j in range(minor_segs):
                phi = (2.0 * math.pi * j) / minor_segs
                cp, sp = math.cos(phi), math.sin(phi)
                rr = major_r + minor_r * cp
                ring.append(bm.verts.new((cx + rr * ct, cy + minor_r * sp, cz + rr * st)))
            rings.append(ring)
        for i in range(major_segs):
            ni = (i + 1) % major_segs
            for j in range(minor_segs):
                nj = (j + 1) % minor_segs
                f = bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
                f.material_index = mat_idx

    def finalize_object(
        name: str,
        bm,
        mat_names: list[str] | str,
        pivot_game=(0.0, 0.0, 0.0),
        module_slot: str | None = None,
        recalc_normals: bool = True,
    ):
        px, py, pz = pivot_game
        if px != 0.0 or py != 0.0 or pz != 0.0:
            bmesh.ops.transform(bm, matrix=Matrix.Translation((-px, -py, -pz)), verts=bm.verts)
        bmesh.ops.transform(bm, matrix=G2B, verts=bm.verts)
        if recalc_normals:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

        # UV0(트림/타일) + UV1(라이트맵 예약 채널)
        uv0 = bm.loops.layers.uv.new("UVMap")
        uv1 = bm.loops.layers.uv.new("UVMap_Lightmap")
        for f in bm.faces:
            for loop in f.loops:
                co = loop.vert.co
                loop[uv0].uv = (co.x * 0.5, co.y * 0.5)
                loop[uv1].uv = (co.x * 0.05 + 0.5, co.y * 0.05 + 0.5)

        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()

        obj = bpy.data.objects.new(name, mesh)
        names = [mat_names] if isinstance(mat_names, str) else list(mat_names)
        for mn in names:
            if mn in mats:
                obj.data.materials.append(mats[mn])
        obj.location = G2B @ Vector((px, py, pz))
        obj["final"] = False
        if module_slot:
            obj["module_slot"] = module_slot
        bpy.context.scene.collection.objects.link(obj)
        return obj

    return {
        "add_box": add_box,
        "add_cyl": add_cyl,
        "add_ring": add_ring,
        "finalize_object": finalize_object,
    }
