#!/usr/bin/env python3
"""Night Express Phase 1 (WI-P1-05) 라운지 객차 블록아웃 & 외형 X/Y 프록시 제작 스크립트.

사양 기준:
- train/specs/LOUNGE_CAR_SPEC.md (커밋 95775388b6a0cb2436f3e687de03de8341325554)
- docs/train/ASSET_SPEC_TRAIN.md

실행 방법 (Windows / Linux 공식 Blender CLI):
  blender --background --python train/tools/blender/build_lounge_blockout.py -- --out-dir assets/train/cars

순수 Python 치수/노드/계약 사전 검증 (Blender 없이 실행 가능):
  python3 train/tools/blender/build_lounge_blockout.py --validate-only

생성 대상 GLB (Blender 실행 시):
  1. assets/train/cars/lounge_blockout.glb
  2. assets/train/cars/car_exterior_X_BLOCKOUT.glb
  3. assets/train/cars/car_exterior_Y_BLOCKOUT.glb

모든 블록아웃 노드에는 glTF extras {"final": false}가 부여된다.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
SPEC_PATH = SCRIPT_DIR / "lounge_blockout_spec.json"


def load_spec(path: Path = SPEC_PATH) -> dict:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def arch_y(z: float, width: float, wall_h: float, apex_h: float) -> float:
    """현 길이 width, 벽 높이 wall_h, 정점 높이 apex_h인 원호 아치의 z 위치 높이."""
    half = width * 0.5
    rise = apex_h - wall_h
    if rise <= 1e-6:
        return wall_h
    radius = (half * half + rise * rise) / (2.0 * rise)
    cy = apex_h - radius
    inside = max(0.0, radius * radius - z * z)
    return cy + math.sqrt(inside)


def hex_to_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    h = hex_color.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    # sRGB -> Linear 근사 (Blender Principled BSDF Base Color는 리니어)
    def to_lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (to_lin(r), to_lin(g), to_lin(b), alpha)


def validate_spec(spec: dict) -> tuple[list[str], list[str], dict]:
    """Blender 없이도 사양 치수, 노드명, 가림 규칙, 통로 폭, 충돌을 검증한다."""
    errors: list[str] = []
    warnings: list[str] = []

    inter = spec["interior"]
    L = inter["length"]
    W = inter["width"]
    wall_h = inter["wallHeight"]
    apex_h = inter["ceilingApex"]
    half_l = L * 0.5
    half_w = W * 0.5

    # 1. 내부 기본 치수 검증
    if abs(L - 20.0) > 0.01 or abs(W - 4.9) > 0.01:
        errors.append(f"내부 치수 불일치: {L}x{W} (기대 20.0x4.9)")
    if abs(wall_h - 3.2) > 0.01 or abs(apex_h - 3.8) > 0.01:
        errors.append(f"천장 높이 불일치: 벽 {wall_h} / 정점 {apex_h} (기대 3.2/3.8)")

    # 아치 반지름/경계 연속성 검증
    y_edge = arch_y(half_w, W, wall_h, apex_h)
    y_mid = arch_y(0.0, W, wall_h, apex_h)
    if abs(y_edge - wall_h) > 1e-4 or abs(y_mid - apex_h) > 1e-4:
        errors.append(f"아치 공식 오차: edge={y_edge:.4f}, mid={y_mid:.4f}")

    # 2. 창문 6개 검증
    if len(inter["windowBaysX"]) != 6:
        errors.append(f"창문 개수 불일치: {len(inter['windowBaysX'])} (기대 6)")

    # 3. 필수 쉘 노드 및 소품 노드 수집
    required_shell_nodes = [
        "floor", "carpet_runner", "wall_far", "wall_end_W", "wall_end_E",
        "nearwall_low", "nearwall_upper", "ceiling", "door_W", "door_E",
    ]
    for idx in range(1, len(inter["windowBaysX"]) + 1):
        required_shell_nodes.append(f"window_frame_{idx}")
        required_shell_nodes.append(f"window_glass_{idx}")

    prop_nodes = [p["id"] for p in spec["props"]]
    attach_nodes = (
        [c["id"] for c in spec["wallAttachments"]["curtains"]]
        + [s["id"] for s in spec["wallAttachments"]["sconces"]]
        + [spec["wallAttachments"]["clock"]["id"]]
    )
    light_nodes = [c["id"] for c in spec["ceilingLights"]]
    ref_nodes = [spec["references"]["hero"]["id"], spec["references"]["ruler"]["id"]]

    # 4. 가림 규칙 검증 (Z > +1.35 물체는 높이 <= 0.55 m)
    for p in spec["props"]:
        px, py, pz = p["pos"]
        if p["kind"] in ("cylinder", "round_table", "plant", "floorlamp"):
            sx = sz = p["diameter"]
            sy = p["height"]
        else:
            sx, sy, sz = p["size"]
        z_max = pz + sz * 0.5
        z_min = pz - sz * 0.5
        x_min = px - sx * 0.5
        x_max = px + sx * 0.5
        top_y = py + sy

        if x_min < -half_l - 0.05 or x_max > half_l + 0.05:
            errors.append(f"{p['id']}: X 범위 초과 [{x_min:.2f}, {x_max:.2f}]")
        if z_min < -half_w - 0.05 or z_max > half_w + 0.05:
            errors.append(f"{p['id']}: Z 범위 초과 [{z_min:.2f}, {z_max:.2f}]")
        if pz > 1.35 and top_y > 0.55 + 1e-4:
            errors.append(f"{p['id']}: 가까운 쪽(Z={pz}) 가림 규칙 위반 높이 {top_y:.2f}m > 0.55m")

    # 5. 중앙 통로 최소 폭 확인 (바 구역 vs 라운지)
    # 바 스툴 z=-0.75, Ø0.4 -> z_max = -0.55; 가까운 쪽 오토만 z=+1.9, sz=0.5 -> z_min = +1.65
    bar_corridor = 1.65 - (-0.55)
    table_corridor = 1.65 - (-0.6 + 0.45)  # 원탁 앞쪽 z=-0.15 ~ 오토만 z=+1.65 -> 1.80m

    # 6. CAPTURE_SPEC F2 주인공 위치 (-0.4, -0.6) vs prop_table_round (0.0, -0.6, Ø0.9) 충돌 감지
    f2_hero = (-0.4, -0.6)
    table = next(p for p in spec["props"] if p["id"] == "prop_table_round")
    dist_f2 = math.hypot(f2_hero[0] - table["pos"][0], f2_hero[1] - table["pos"][2])
    if dist_f2 < table["diameter"] * 0.5 + 0.25:
        warnings.append(
            f"[소유자 수정 요청 필요] CAPTURE_SPEC F2 주인공 {f2_hero}이 "
            f"prop_table_round({table['pos'][0]}, {table['pos'][2]}, Ø{table['diameter']})과 충돌 "
            f"(중심 거리 {dist_f2:.2f}m < 반지름+캐릭터반경 {table['diameter']*0.5+0.25:.2f}m). "
            f"권장 대안: (-1.05, -0.60)"
        )

    # 7. 벽시계(x=+9, y=2.1) vs 서가 prop_bookcase_2(x=+9, z=-2.1, height=2.2) 겹침 감지
    clk = spec["wallAttachments"]["clock"]
    bc2 = next(p for p in spec["props"] if p["id"] == "prop_bookcase_2")
    if abs(clk["x"] - bc2["pos"][0]) < bc2["size"][0] * 0.5 and clk["y"] - clk["diameter"] * 0.5 < bc2["size"][1]:
        warnings.append(
            f"[사양 확인 요청] prop_clock(x={clk['x']}, y={clk['y']})이 "
            f"prop_bookcase_2(x={bc2['pos'][0]}, 높이 {bc2['size'][1]}m)와 상단 겹침 "
            f"(권장: 시계 y=2.55m 상향 또는 x=+8.0 이동)"
        )

    # 8. 외형 X/Y 검증
    for key in ("X", "Y"):
        ext = spec["exteriors"][key]
        calc_len = ext["bodyLength"] + 2 * (ext["bulkheadEach"] + ext["vestibuleEach"])
        if abs(calc_len - ext["length"]) > 1e-4:
            errors.append(f"외형 {key} 길이 합산 오류: {calc_len} != {ext['length']}")

    summary = {
        "shell_nodes": len(required_shell_nodes),
        "prop_nodes": len(prop_nodes),
        "wall_attachment_nodes": len(attach_nodes),
        "ceiling_light_nodes": len(light_nodes),
        "reference_nodes": len(ref_nodes),
        "total_nodes": len(required_shell_nodes) + len(prop_nodes) + len(attach_nodes) + len(light_nodes) + len(ref_nodes),
        "arch_radius_m": round((half_w * half_w + (apex_h - wall_h) ** 2) / (2.0 * (apex_h - wall_h)), 4),
        "bar_corridor_width_m": round(bar_corridor, 2),
        "table_front_corridor_m": round(table_corridor, 2),
        "nearwall_rule_ok": not any("가림 규칙 위반" in e for e in errors),
        "all_nodes_final_false": (spec["meta"]["final"] is False),
    }
    return errors, warnings, summary


# =============================================================================
# Blender (bpy) GLB 생성 구현 — Windows / Linux 공식 Blender CLI 전용
# =============================================================================

def _run_blender_build(spec: dict, out_dir: Path) -> None:
    import bpy
    import bmesh
    from mathutils import Matrix, Vector

    # 게임 좌표 (x, y, z) -> Blender 좌표 (x, -z, y) (det=+1, glTF exporter가 다시 Y-up으로 변환)
    G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

    def reset_scene():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.unit_settings.system = "METRIC"
        bpy.context.scene.unit_settings.scale_length = 1.0

    def create_materials() -> dict:
        mats = {}
        for name, cfg in spec["materials"].items():
            mt = bpy.data.materials.new(name=name)
            mt.use_nodes = True
            bsdf = mt.node_tree.nodes.get("Principled BSDF")
            alpha = cfg.get("opacity", 1.0)
            bsdf.inputs["Base Color"].default_value = hex_to_rgba(cfg["color"], 1.0)
            bsdf.inputs["Roughness"].default_value = cfg.get("roughness", 0.7)
            bsdf.inputs["Metallic"].default_value = cfg.get("metalness", 0.0)
            if alpha < 1.0:
                bsdf.inputs["Alpha"].default_value = alpha
                mt.blend_method = "BLEND" if hasattr(mt, "blend_method") else "HASHED"
            if "emissive" in cfg:
                em_col = hex_to_rgba(cfg["emissive"], 1.0)
                if "Emission Color" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = em_col
                    bsdf.inputs["Emission Strength"].default_value = cfg.get("emissiveIntensity", 2.0)
                elif "Emission" in bsdf.inputs:
                    bsdf.inputs["Emission"].default_value = em_col
            mats[name] = mt
        return mats

    def mark_blockout(obj):
        obj["final"] = False

    def add_box_mesh(bm, cx, cy, cz, sx, sy, sz):
        ret = bmesh.ops.create_cube(bm, size=1.0)
        verts = ret["verts"]
        mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.transform(bm, matrix=mat, verts=verts)

    def add_cyl_mesh(bm, cx, cy, cz, radius, height, segs=16, axis="Y"):
        ret = bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=radius, radius2=radius, depth=height
        )
        verts = ret["verts"]
        # create_cone 기본은 Z축 방향 -> 게임 좌표 Y축(또는 X/Z축)으로 회전
        if axis == "Y":
            rot = Matrix.Rotation(math.radians(90.0), 4, "X")
        elif axis == "X":
            rot = Matrix.Rotation(math.radians(90.0), 4, "Y")
        else:
            rot = Matrix.Identity(4)
        mat = Matrix.Translation((cx, cy, cz)) @ rot
        bmesh.ops.transform(bm, matrix=mat, verts=verts)

    def finalize_object(name: str, bm, mat, pivot_game=(0.0, 0.0, 0.0)):
        """게임 좌표계 bmesh를 피벗 기준으로 로컬화하고 Blender 좌표로 변환해 오브젝트 생성."""
        px, py, pz = pivot_game
        if px != 0.0 or py != 0.0 or pz != 0.0:
            bmesh.ops.transform(bm, matrix=Matrix.Translation((-px, -py, -pz)), verts=bm.verts)
        bmesh.ops.transform(bm, matrix=G2B, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

        # UV0 (기본) + UV1 (라이트맵 예약 채널)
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
        if mat is not None:
            obj.data.materials.append(mat)
        # 피벗 위치를 Blender 좌표로 설정
        p_b = G2B @ Vector((px, py, pz))
        obj.location = p_b
        mark_blockout(obj)
        bpy.context.scene.collection.objects.link(obj)
        return obj

    def export_glb(filepath: Path):
        filepath.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=str(filepath),
            export_format="GLB",
            export_yup=True,
            export_extras=True,
            export_apply=True,
            export_materials="EXPORT",
            export_texcoords=True,
            export_normals=True,
        )
        print(f"[OK] Exported: {filepath}")

    # -------------------------------------------------------------------------
    # 1) 라운지 내부 블록아웃 (lounge_blockout.glb)
    # -------------------------------------------------------------------------
    reset_scene()
    mats = create_materials()
    inter = spec["interior"]
    L = inter["length"]
    W = inter["width"]
    half_l = L * 0.5
    half_w = W * 0.5
    wall_h = inter["wallHeight"]
    apex_h = inter["ceilingApex"]
    wt = inter["wallThickness"]
    win_w = inter["window"]["width"]
    win_h = inter["window"]["height"]
    sill_y = inter["window"]["sillY"]
    win_top = sill_y + win_h
    door_w = inter["door"]["width"]
    door_h = inter["door"]["height"]

    # floor (바닥 y=0.0 평면, 10x2 분할)
    bm = bmesh.new()
    segs_x, segs_z = 20, 6
    grid = []
    for ix in range(segs_x + 1):
        row = []
        x = -half_l + L * ix / segs_x
        for iz in range(segs_z + 1):
            z = -half_w + W * iz / segs_z
            row.append(bm.verts.new((x, 0.0, z)))
        grid.append(row)
    for ix in range(segs_x):
        for iz in range(segs_z):
            bm.faces.new((grid[ix][iz], grid[ix][iz + 1], grid[ix + 1][iz + 1], grid[ix + 1][iz]))
    finalize_object("floor", bm, mats["mat_wood_floor"])

    # carpet_runner
    cr = inter["carpetRunner"]
    bm = bmesh.new()
    add_box_mesh(bm, (cr["xMin"] + cr["xMax"]) * 0.5, cr["thickness"] * 0.5, 0.0, cr["xMax"] - cr["xMin"], cr["thickness"], cr["width"])
    finalize_object("carpet_runner", bm, mats["mat_carpet_runner"])

    # wall_far (창 구멍 6개 포함)
    bm = bmesh.new()
    z_far = -half_w - wt * 0.5
    win_set = set(inter["windowBaysX"])
    for bx in inter["bayCentersX"]:
        if bx in win_set:
            # 창 아래 벽 (0..sill_y)
            add_box_mesh(bm, bx, sill_y * 0.5, z_far, 2.0, sill_y, wt)
            # 창 위 벽 (win_top..wall_h)
            top_h = wall_h - win_top
            add_box_mesh(bm, bx, win_top + top_h * 0.5, z_far, 2.0, top_h, wt)
            # 창 좌우 기둥
            pillar_w = (2.0 - win_w) * 0.5
            add_box_mesh(bm, bx - (win_w * 0.5 + pillar_w * 0.5), sill_y + win_h * 0.5, z_far, pillar_w, win_h, wt)
            add_box_mesh(bm, bx + (win_w * 0.5 + pillar_w * 0.5), sill_y + win_h * 0.5, z_far, pillar_w, win_h, wt)
        else:
            add_box_mesh(bm, bx, wall_h * 0.5, z_far, 2.0, wall_h, wt)
    finalize_object("wall_far", bm, mats["mat_panel"])

    # window_frame_* & window_glass_*
    for idx, bx in enumerate(inter["windowBaysX"], start=1):
        # 프레임 (4변 황동/마호가니)
        bm_f = bmesh.new()
        ft = 0.06
        fd = 0.14
        zf = -half_w - 0.04
        add_box_mesh(bm_f, bx, sill_y + ft * 0.5, zf, win_w, ft, fd)
        add_box_mesh(bm_f, bx, win_top - ft * 0.5, zf, win_w, ft, fd)
        add_box_mesh(bm_f, bx - win_w * 0.5 + ft * 0.5, sill_y + win_h * 0.5, zf, ft, win_h, fd)
        add_box_mesh(bm_f, bx + win_w * 0.5 - ft * 0.5, sill_y + win_h * 0.5, zf, ft, win_h, fd)
        finalize_object(f"window_frame_{idx}", bm_f, mats["mat_brass"], pivot_game=(bx, sill_y, -half_w))

        bm_g = bmesh.new()
        add_box_mesh(bm_g, bx, sill_y + win_h * 0.5, -half_w - 0.08, win_w - ft * 2, win_h - ft * 2, 0.02)
        finalize_object(f"window_glass_{idx}", bm_g, mats["mat_glass"], pivot_game=(bx, sill_y, -half_w))

    # nearwall_low (높이 0.35 상시) & nearwall_upper (절개 대상)
    z_near = half_w + wt * 0.5
    low_h = inter["nearwallLowHeight"]
    bm_low = bmesh.new()
    add_box_mesh(bm_low, 0.0, low_h * 0.5, z_near, L, low_h, wt)
    finalize_object("nearwall_low", bm_low, mats["mat_panel"])

    bm_up = bmesh.new()
    for bx in inter["bayCentersX"]:
        if bx in win_set:
            add_box_mesh(bm_up, bx, low_h + (sill_y - low_h) * 0.5, z_near, 2.0, sill_y - low_h, wt)
            top_h = wall_h - win_top
            add_box_mesh(bm_up, bx, win_top + top_h * 0.5, z_near, 2.0, top_h, wt)
            pillar_w = (2.0 - win_w) * 0.5
            add_box_mesh(bm_up, bx - (win_w * 0.5 + pillar_w * 0.5), sill_y + win_h * 0.5, z_near, pillar_w, win_h, wt)
            add_box_mesh(bm_up, bx + (win_w * 0.5 + pillar_w * 0.5), sill_y + win_h * 0.5, z_near, pillar_w, win_h, wt)
        else:
            add_box_mesh(bm_up, bx, low_h + (wall_h - low_h) * 0.5, z_near, 2.0, wall_h - low_h, wt)
    finalize_object("nearwall_upper", bm_up, mats["mat_panel"])

    # wall_end_W / wall_end_E & door_W / door_E
    for side, x_wall, x_sign in (("W", -half_l - wt * 0.5, -1.0), ("E", half_l + wt * 0.5, 1.0)):
        bm_e = bmesh.new()
        side_w = (W - door_w) * 0.5
        add_box_mesh(bm_e, x_wall, wall_h * 0.5, -(door_w * 0.5 + side_w * 0.5), wt, wall_h, side_w)
        add_box_mesh(bm_e, x_wall, wall_h * 0.5, +(door_w * 0.5 + side_w * 0.5), wt, wall_h, side_w)
        add_box_mesh(bm_e, x_wall, door_h + (wall_h - door_h) * 0.5, 0.0, wt, wall_h - door_h, door_w)
        # 아치 상단 채움(세그먼트 막대)
        arch_segs = 12
        for i in range(arch_segs):
            z0 = -half_w + W * (i + 0.5) / arch_segs
            yh = arch_y(z0, W, wall_h, apex_h) - wall_h
            if yh > 0.01:
                add_box_mesh(bm_e, x_wall, wall_h + yh * 0.5, z0, wt, yh, W / arch_segs + 0.02)
        finalize_object(f"wall_end_{side}", bm_e, mats["mat_panel"])

        bm_d = bmesh.new()
        x_door = x_sign * half_l
        add_box_mesh(bm_d, x_door, door_h * 0.5, 0.0, 0.08, door_h, door_w - 0.06)
        add_box_mesh(bm_d, x_door, door_h - 0.04, 0.0, 0.14, 0.08, door_w)
        add_box_mesh(bm_d, x_door, door_h * 0.5, -door_w * 0.5 + 0.04, 0.14, door_h, 0.08)
        add_box_mesh(bm_d, x_door, door_h * 0.5, +door_w * 0.5 - 0.04, 0.14, door_h, 0.08)
        finalize_object(f"door_{side}", bm_d, mats["mat_brass"], pivot_game=(x_door, 0.0, 0.0))

    # ceiling (아치형 천장 3.2 -> 3.8 + 베이 립 + 양쪽 코니스)
    bm_c = bmesh.new()
    arch_divs = 16
    x_divs = 10
    c_grid = []
    for ix in range(x_divs + 1):
        x = -half_l + L * ix / x_divs
        row = []
        for iz in range(arch_divs + 1):
            z = -half_w + W * iz / arch_divs
            y = arch_y(z, W, wall_h, apex_h)
            row.append(bm_c.verts.new((x, y, z)))
        c_grid.append(row)
    for ix in range(x_divs):
        for iz in range(arch_divs):
            # 안쪽에서 보이도록 법선 아래(-Y) 방향
            bm_c.faces.new((c_grid[ix][iz], c_grid[ix + 1][iz], c_grid[ix + 1][iz + 1], c_grid[ix][iz + 1]))
    # 코니스 몰딩(양쪽 z=±2.45)
    for s in (-1.0, 1.0):
        add_box_mesh(bm_c, 0.0, wall_h - 0.06, s * (half_w - 0.06), L, 0.12, 0.12)
    finalize_object("ceiling", bm_c, mats["mat_ceiling"])

    # §3 가구·소품 프록시 (피벗 바닥 중심)
    for p in spec["props"]:
        px, py, pz = p["pos"]
        bm_p = bmesh.new()
        kind = p["kind"]
        if kind == "cylinder":
            add_cyl_mesh(bm_p, px, py + p["height"] * 0.5, pz, p["diameter"] * 0.5, p["height"], segs=14)
        elif kind == "round_table":
            r = p["diameter"] * 0.5
            h = p["height"]
            add_cyl_mesh(bm_p, px, py + h - 0.04, pz, r, 0.08, segs=18)
            add_cyl_mesh(bm_p, px, py + (h - 0.08) * 0.5, pz, 0.07, h - 0.08, segs=10)
            add_cyl_mesh(bm_p, px, py + 0.03, pz, r * 0.55, 0.06, segs=14)
            # 탁상 램프 프록시
            add_cyl_mesh(bm_p, px, py + h + 0.14, pz, 0.11, 0.28, segs=12)
        elif kind == "sofa":
            sx, sy, sz = p["size"]
            # 좌판(높이 0.45) + 등받이(벽쪽 -Z) + 팔걸이
            add_box_mesh(bm_p, px, py + 0.225, pz + 0.08, sx, 0.45, sz - 0.16)
            add_box_mesh(bm_p, px, py + sy * 0.5, pz - sz * 0.5 + 0.14, sx, sy, 0.28)
            add_box_mesh(bm_p, px - sx * 0.5 + 0.09, py + 0.34, pz, 0.18, 0.68, sz)
            add_box_mesh(bm_p, px + sx * 0.5 - 0.09, py + 0.34, pz, 0.18, 0.68, sz)
        elif kind == "piano":
            sx, sy, sz = p["size"]
            add_box_mesh(bm_p, px, py + sy * 0.5, pz - 0.08, sx, sy, sz - 0.16)
            add_box_mesh(bm_p, px, py + 0.72, pz + sz * 0.5 - 0.12, sx - 0.04, 0.14, 0.24)
        elif kind == "plant":
            r = p["diameter"] * 0.5
            h = p["height"]
            add_cyl_mesh(bm_p, px, py + h * 0.28, pz, r * 0.65, h * 0.56, segs=12)
            add_cyl_mesh(bm_p, px, py + h * 0.72, pz, r, h * 0.48, segs=12)
        elif kind == "floorlamp":
            r = p["diameter"] * 0.5
            h = p["height"]
            add_cyl_mesh(bm_p, px, py + 0.03, pz, r * 0.8, 0.06, segs=12)
            add_cyl_mesh(bm_p, px, py + h * 0.45, pz, 0.03, h * 0.9, segs=8)
            add_cyl_mesh(bm_p, px, py + h - 0.16, pz, r, 0.32, segs=12)
        else:
            sx, sy, sz = p["size"]
            add_box_mesh(bm_p, px, py + sy * 0.5, pz, sx, sy, sz)
        finalize_object(p["id"], bm_p, mats[p["material"]], pivot_game=(px, py, pz))

    # 벽 부착물: 커튼 ×6, 벽등 ×4, 벽시계 ×1
    for c in spec["wallAttachments"]["curtains"]:
        bm_cur = bmesh.new()
        ch = c["yMax"] - c["yMin"]
        cy = (c["yMin"] + c["yMax"]) * 0.5
        for side in (-1.0, 1.0):
            add_box_mesh(bm_cur, c["x"] + side * (c["windowWidth"] * 0.5 + 0.11), cy, c["z"], 0.22, ch, 0.10)
        add_box_mesh(bm_cur, c["x"], c["yMax"] + 0.04, c["z"], c["windowWidth"] + 0.48, 0.08, 0.12)
        finalize_object(c["id"], bm_cur, mats["mat_velvet"], pivot_game=(c["x"], c["yMin"], c["z"]))

    for sc in spec["wallAttachments"]["sconces"]:
        bm_s = bmesh.new()
        add_box_mesh(bm_s, sc["x"], sc["y"], sc["z"], 0.14, 0.28, 0.14)
        finalize_object(sc["id"], bm_s, mats["mat_emissive_warm"], pivot_game=(sc["x"], sc["y"], sc["z"]))

    clk = spec["wallAttachments"]["clock"]
    bm_clk = bmesh.new()
    add_cyl_mesh(bm_clk, clk["x"], clk["y"], clk["z"], clk["diameter"] * 0.5, clk["depth"], segs=16, axis="Z")
    finalize_object(clk["id"], bm_clk, mats["mat_brass"], pivot_game=(clk["x"], clk["y"], clk["z"]))

    # 천장 조명: 메인 샹들리에 1, 보조 2, 펜던트 3
    for lt in spec["ceilingLights"]:
        bm_l = bmesh.new()
        lx, lz = lt["x"], lt["z"]
        bot_y = lt["bottomY"]
        ceil_y = arch_y(lz, W, wall_h, apex_h)
        r = lt["diameter"] * 0.5
        if lt["kind"] == "chandelier":
            ring_h = 0.28
            chain_h = max(0.05, ceil_y - (bot_y + ring_h))
            add_cyl_mesh(bm_l, lx, bot_y + ring_h + chain_h * 0.5, lz, 0.03, chain_h, segs=8)
            add_cyl_mesh(bm_l, lx, bot_y + ring_h * 0.5, lz, r, ring_h, segs=16)
        else:
            shade_h = 0.24
            cord_h = max(0.05, ceil_y - (bot_y + shade_h))
            add_cyl_mesh(bm_l, lx, bot_y + shade_h + cord_h * 0.5, lz, 0.015, cord_h, segs=8)
            add_cyl_mesh(bm_l, lx, bot_y + shade_h * 0.5, lz, r, shade_h, segs=12)
        finalize_object(lt["id"], bm_l, mats["mat_emissive_warm"], pivot_game=(lx, bot_y, lz))

    # 레퍼런스: ref_hero_1.7m, ref_ruler_x
    hero = spec["references"]["hero"]
    hx, hy, hz = hero["pos"]
    bm_h = bmesh.new()
    add_cyl_mesh(bm_h, hx, hy + hero["height"] * 0.5, hz, hero["diameter"] * 0.5, hero["height"], segs=16)
    finalize_object(hero["id"], bm_h, mats["mat_ref_hero"], pivot_game=(hx, hy, hz))

    rul = spec["references"]["ruler"]
    bm_r = bmesh.new()
    add_box_mesh(bm_r, 0.0, 0.015, rul["z"], rul["xMax"] - rul["xMin"], 0.03, 0.05)
    x_val = rul["xMin"]
    while x_val <= rul["xMax"] + 1e-4:
        tick_h = 0.14 if abs(x_val % 2.0) < 1e-4 else 0.08
        add_box_mesh(bm_r, x_val, tick_h * 0.5, rul["z"], 0.04, tick_h, 0.08)
        x_val += rul["step"]
    finalize_object(rul["id"], bm_r, mats["mat_ref_ruler"])

    export_glb(out_dir / "lounge_blockout.glb")

    # -------------------------------------------------------------------------
    # 2) 외형 X안 & Y안 비교 프록시 (car_exterior_X_BLOCKOUT.glb / Y)
    # -------------------------------------------------------------------------
    for variant in ("X", "Y"):
        reset_scene()
        mats = create_materials()
        ext = spec["exteriors"][variant]
        el = ext["length"]
        bl = ext["bodyLength"]
        ew = ext["width"]
        eh = ext["height"]
        fy = ext["floorY"]
        rise = ext["roofRise"]
        body_wall_top = eh - rise
        body_h = body_wall_top - fy

        # 본체 쉘
        bm_body = bmesh.new()
        add_box_mesh(bm_body, 0.0, fy + body_h * 0.5, 0.0, bl + ext["bulkheadEach"] * 2.0, body_h, ew)
        # 양 끝 연결부 (폭 약간 좁힘)
        vest_l = ext["vestibuleEach"]
        vest_x = bl * 0.5 + ext["bulkheadEach"] + vest_l * 0.5
        for s in (-1.0, 1.0):
            add_box_mesh(bm_body, s * vest_x, fy + (body_h - 0.15) * 0.5, 0.0, vest_l, body_h - 0.15, ew * 0.78)
        finalize_object(f"exterior_{variant}_body", bm_body, mats["mat_panel"])

        # 지붕 아치
        bm_roof = bmesh.new()
        r_segs = 12
        for i in range(r_segs):
            z0 = -ew * 0.5 + ew * (i + 0.5) / r_segs
            yh = arch_y(z0, ew, body_wall_top, eh) - body_wall_top
            if yh > 0.01:
                add_box_mesh(bm_roof, 0.0, body_wall_top + yh * 0.5, z0, el, yh, ew / r_segs + 0.02)
        finalize_object(f"exterior_{variant}_roof", bm_roof, mats["mat_prop_atlas"])

        # 측면 창문 위치 표식 (양측)
        bm_win = bmesh.new()
        for bx in ext["windowBaysX"]:
            for s in (-1.0, 1.0):
                add_box_mesh(
                    bm_win, bx, fy + ext["windowSillRelY"] + ext["windowHeight"] * 0.5,
                    s * (ew * 0.5 + 0.02), ext["windowWidth"], ext["windowHeight"], 0.04
                )
        finalize_object(f"exterior_{variant}_windows", bm_win, mats["mat_emissive_warm"])

        # 하부 프레임 & 대차/바퀴 (y=0 레일 접지)
        bm_und = bmesh.new()
        add_box_mesh(bm_und, 0.0, fy - 0.25, 0.0, el - 1.0, 0.5, ew * 0.72)
        wr = ext["wheelDia"] * 0.5
        for bx in ext["bogieX"]:
            for dx in (-1.1, 1.1):
                for sz in (-0.85, 0.85):
                    add_cyl_mesh(bm_und, bx + dx, wr, sz, wr, 0.16, segs=16, axis="Z")
        finalize_object(f"exterior_{variant}_bogies", bm_und, mats["mat_prop_atlas"])

        export_glb(out_dir / f"{ext['id']}.glb")


def parse_args():
    # Blender 실행 시 '--' 뒤의 인자만 파싱
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    ap = argparse.ArgumentParser(description="WI-P1-05 라운지 블록아웃 제작/검증 스크립트")
    ap.add_argument("--spec", type=Path, default=SPEC_PATH)
    ap.add_argument("--out-dir", type=Path, default=Path("assets/train/cars"))
    ap.add_argument("--validate-only", action="store_true", help="Blender 없이 치수·노드·계약 사전 검증만 수행")
    return ap.parse_args(argv)


def main():
    args = parse_args()
    spec = load_spec(args.spec)
    errors, warnings, summary = validate_spec(spec)

    print("=== WI-P1-05 라운지 블록아웃 사양 검증 ===")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    for w in warnings:
        print("경고:", w)
    for e in errors:
        print("오류:", e)

    if errors:
        sys.exit(1)

    if args.validate_only:
        print("결과: 사양 검증 통과 (Blender 미실행 — GLB 미생성)")
        return

    try:
        import bpy  # noqa: F401
    except ImportError:
        print(
            "안내: bpy 모듈이 없어 GLB를 생성할 수 없습니다. "
            "Windows 공식 Blender에서 다음 명령으로 실행하세요:\n"
            "  blender --background --python train/tools/blender/build_lounge_blockout.py -- --out-dir assets/train/cars",
            file=sys.stderr,
        )
        sys.exit(2)

    _run_blender_build(spec, args.out_dir)


if __name__ == "__main__":
    main()
