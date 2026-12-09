#!/usr/bin/env python3
"""Night Express Phase 1 (WI-P1-05) 라운지 객차 블록아웃 & 외형 X/Y 프록시 제작 스크립트.

사양 기준:
- train/specs/LOUNGE_CAR_SPEC.md (9096b04)
- train/specs/CAPTURE_SPEC.md (F2 = (-1.05, -0.6), C1~C8 카메라 매트릭스)
- docs/train/ASSET_SPEC_TRAIN.md

실행 방법 (Windows / Linux 공식 Blender CLI):
  blender --background --python train/tools/blender/build_lounge_blockout.py -- --out-dir assets/train/cars

순수 Python 치수/노드/통로/충돌/가림 사전 검증 (Blender 없이 실행 가능):
  python3 train/tools/blender/build_lounge_blockout.py --validate-only

생성 대상 GLB (Blender 실행 시):
  1. assets/train/cars/lounge_blockout.glb
  2. assets/train/cars/car_exterior_X_BLOCKOUT.glb
  3. assets/train/cars/car_exterior_Y_BLOCKOUT.glb

독립 모듈 구조 (train/tools/blender/modules/):
  - kit_window_frame      : 창틀·창유리
  - kit_wall_panel        : 벽면 패널·절개벽·연결문
  - kit_ceiling_molding   : 아치형 천장·코니스 몰딩
  - prop_velvet_sofa      : 벨벳 소파·안락의자·오토만
  - prop_brass_chandelier : 황동 샹들리에·바 펜던트·벽등

모든 블록아웃 노드에는 glTF extras {"final": false}가 부여된다.
"""

from __future__ import annotations

import argparse
from collections import deque
import json
import math
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from modules import arch_y  # noqa: E402

SPEC_PATH = SCRIPT_DIR / "lounge_blockout_spec.json"


def load_spec(path: Path = SPEC_PATH) -> dict:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def hex_to_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    h = hex_color.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0

    def to_lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (to_lin(r), to_lin(g), to_lin(b), alpha)


def prop_aabb(p: dict) -> tuple[float, float, float, float, float, float]:
    """소품의 (x_min, x_max, y_min, y_max, z_min, z_max) 3D AABB."""
    px, py, pz = p["pos"]
    if "diameter" in p:
        sx = sz = p["diameter"]
        sy = p["height"]
    else:
        sx, sy, sz = p["size"]
    return (
        px - sx * 0.5,
        px + sx * 0.5,
        py,
        py + sy,
        pz - sz * 0.5,
        pz + sz * 0.5,
    )


def aabb_intersects_3d(a: tuple[float, ...], b: tuple[float, ...], eps: float = 1e-4) -> bool:
    return (
        a[0] < b[1] - eps and a[1] > b[0] + eps
        and a[2] < b[3] - eps and a[3] > b[2] + eps
        and a[4] < b[5] - eps and a[5] > b[4] + eps
    )


def circle_hits_prop_xz(cx: float, cz: float, radius: float, p: dict) -> bool:
    px, _, pz = p["pos"]
    if "diameter" in p:
        return math.hypot(cx - px, cz - pz) < (p["diameter"] * 0.5 + radius - 1e-4)
    sx, _, sz = p["size"]
    qx = max(px - sx * 0.5, min(cx, px + sx * 0.5))
    qz = max(pz - sz * 0.5, min(cz, pz + sz * 0.5))
    return math.hypot(cx - qx, cz - qz) < (radius - 1e-4)


def check_nav_and_corridors(spec: dict) -> dict:
    """X 단면별 실제 통로 폭, 원탁 주변 통과성, 0.5m 내비 격자 BFS 도달성 검증."""
    inter = spec["interior"]
    nav = inter["nav"]
    half_l = inter["length"] * 0.5
    half_w = inter["width"] * 0.5
    hero_r = nav["heroRadius"]
    step = nav["gridStep"]
    colliders = [p for p in spec["props"] if p.get("collision")]

    # 1) X 슬라이스별 실제 가용 통로 폭 (z in [-half_w, +half_w], 충돌체 제외 최대 연속 폭)
    def free_corridor_at_x(x_val: float) -> tuple[float, float, float]:
        blocked = []
        for p in colliders:
            x0, x1, _, _, z0, z1 = prop_aabb(p)
            if x0 <= x_val <= x1:
                blocked.append((z0, z1))
        blocked.sort()
        merged = []
        for s, e in blocked:
            if merged and s <= merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], e))
            else:
                merged.append((s, e))
        cur = -half_w
        best = (0.0, cur, cur)
        for s, e in merged:
            if s - cur > best[0]:
                best = (s - cur, cur, s)
            cur = max(cur, e)
        if half_w - cur > best[0]:
            best = (half_w - cur, cur, half_w)
        return best

    bar_slices = [free_corridor_at_x(x / 10.0) for x in range(-80, -19)]
    bar_min_actual = min(bar_slices, key=lambda t: t[0])

    table_slices = [free_corridor_at_x(x / 10.0) for x in range(-5, 6)]
    table_min_actual = min(table_slices, key=lambda t: t[0])

    # 사양서 §2/§3.2 기준: 바 카운터 앞면(z=-1.00) ~ 가까운 쪽 띠 경계(z=+1.35) = 2.35m
    bar_counter = next(p for p in colliders if p["id"] == "prop_barcounter")
    bc_z_front = prop_aabb(bar_counter)[5]
    stool_z_front = max(prop_aabb(p)[5] for p in colliders if p["id"].startswith("prop_stool_"))
    bar_counter_to_near_band = nav["nearBandZ"] - bc_z_front
    stool_to_near_band = nav["nearBandZ"] - stool_z_front

    # 원탁 주변 실제 여유 거리
    table = next(p for p in colliders if p["id"] == "prop_table_round")
    t_aabb = prop_aabb(table)
    ott1 = next(p for p in colliders if p["id"] == "prop_ottoman_1")
    o1_aabb = prop_aabb(ott1)
    sofa1 = next(p for p in colliders if p["id"] == "prop_sofa_1")
    s1_aabb = prop_aabb(sofa1)
    # 원탁 중심(0, -0.6) ~ 오토만1 최근접 모서리(-1.05, +1.65)
    diag_table_ottoman = math.hypot(o1_aabb[1] - table["pos"][0], o1_aabb[4] - table["pos"][2]) - table["diameter"] * 0.5
    table_front_to_ottoman_zline = o1_aabb[4] - t_aabb[5]
    table_back_to_sofa = t_aabb[4] - s1_aabb[5]

    # 2) 0.5m 내비 격자 BFS (스폰 -> 퇴장 및 모든 캡처 프레임 지점 도달 가능 확인)
    nx = int(round(inter["length"] / step))
    nz = int(round(inter["width"] / step))

    def cell_xy(ix: int, iz: int) -> tuple[float, float]:
        return (-half_l + (ix + 0.5) * step, -half_w + (iz + 0.5) * step)

    def is_walkable(x: float, z: float) -> bool:
        if abs(x) > half_l - hero_r or abs(z) > half_w - hero_r:
            return False
        return not any(circle_hits_prop_xz(x, z, hero_r, p) for p in colliders)

    walk_grid = [[is_walkable(*cell_xy(ix, iz)) for iz in range(nz)] for ix in range(nx)]

    def to_cell(x: float, z: float) -> tuple[int, int]:
        ix = max(0, min(nx - 1, int((x + half_l) / step)))
        iz = max(0, min(nz - 1, int((z + half_w) / step)))
        return ix, iz

    sx, sz = nav["spawn"]
    start_cell = to_cell(sx, sz)
    visited = set()
    if walk_grid[start_cell[0]][start_cell[1]]:
        q = deque([start_cell])
        visited.add(start_cell)
        while q:
            cx, cz = q.popleft()
            for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx2, nz2 = cx + dx, cz + dz
                if 0 <= nx2 < nx and 0 <= nz2 < nz and walk_grid[nx2][nz2] and (nx2, nz2) not in visited:
                    visited.add((nx2, nz2))
                    q.append((nx2, nz2))

    # 원탁 앞쪽 직선 통로 (x=-1.5..+1.5, z=+0.75) 연속 통과 가능 여부
    table_pass_ok = all(is_walkable(x / 10.0, 0.75) for x in range(-15, 16))
    # 원탁 앞쪽 F1 라인 (x=-1.5..+1.5, z=+0.30) 연속 통과 가능 여부
    f1_line_pass_ok = all(is_walkable(x / 10.0, 0.30) for x in range(-15, 16))

    frame_checks = {}
    for fid, fcfg in spec["captureFrames"].items():
        fx, _, fz = fcfg["heroPos"]
        hits = [p["id"] for p in colliders if circle_hits_prop_xz(fx, fz, hero_r, p)]
        cell = to_cell(fx, fz)
        frame_checks[fid] = {
            "pos": [fx, fz],
            "collides_with": hits,
            "reachable_from_spawn": cell in visited,
        }

    exit_cell = to_cell(nav["exitX"], 0.0)
    return {
        "bar_counter_to_near_band_m": round(bar_counter_to_near_band, 2),
        "bar_stool_to_near_band_m": round(stool_to_near_band, 2),
        "bar_zone_actual_walkable_m": round(bar_min_actual[0], 2),
        "bar_zone_walkable_z_range": [round(bar_min_actual[1], 2), round(bar_min_actual[2], 2)],
        "table_zone_actual_walkable_m": round(table_min_actual[0], 2),
        "table_front_to_ottoman_zline_m": round(table_front_to_ottoman_zline, 2),
        "table_to_ottoman_diagonal_m": round(diag_table_ottoman, 2),
        "table_back_to_sofa_gap_m": round(table_back_to_sofa, 2),
        "table_front_passage_clear": table_pass_ok and f1_line_pass_ok,
        "spawn_to_exit_reachable": exit_cell in visited,
        "reachable_nav_cells": len(visited),
        "capture_frame_checks": frame_checks,
    }


def check_pitch_occlusions(spec: dict) -> list[dict]:
    """카메라 피치 5종(18°, 22°, 38°, 43°, 48°)별 천장·창문·샹들리에·가구 가림 수치 분석."""
    inter = spec["interior"]
    half_w = inter["width"] * 0.5
    wall_h = inter["wallHeight"]
    sill_y = inter["window"]["sillY"]
    win_top = sill_y + inter["window"]["height"]
    main_chand_bot = next(c["bottomY"] for c in spec["ceilingLights"] if c["id"] == "prop_chandelier_main")
    f2_z = spec["captureFrames"]["F2"]["heroPos"][2]
    ottoman_top = 0.45
    ottoman_z_back = 1.9 - 0.25  # +1.65

    rows = []
    for pitch in (18, 22, 38, 43, 48):
        t = math.tan(math.radians(pitch))
        # 1) 주인공 머리(z=0.3, y=1.7) 시선이 z=+2.45(가까운 천장 모서리)에서 지나는 높이
        hero_head_at_near = 1.7 + (half_w - 0.3) * t
        # 2) 먼 창 상단(z=-2.45, y=2.1) 시선이 z=0(메인 샹들리에)에서 지나는 높이
        win_top_at_chand = win_top + half_w * t
        # 3) 주인공 발(z=0.3, y=0.0) 시선이 z=+1.65(가까운 오토만 뒷면)에서 지나는 높이
        hero_foot_at_ottoman = (ottoman_z_back - 0.3) * t
        # 4) 주인공 머리(z=0.3, y=1.7) 시선이 z=0(샹들리에) 뒤편에서 간섭되는지 (샹들리에는 주인공 뒤쪽 z=0이므로
        #    카메라(+Z)에서 주인공(z=+0.3)을 볼 때 샹들리에(z=0)는 주인공 뒤에 위치 -> 주인공을 가리지 않음.
        #    단 주인공이 z=-0.6(F2) 등 z<0에 있을 때 샹들리에가 앞쪽에 위치할 수 있음)
        f2_head_at_chand = 1.7 - f2_z * t
        rows.append({
            "pitch_deg": pitch,
            "nearwall_upper_must_hide": True,
            "ceiling_backface_cull_required": hero_head_at_near > wall_h,
            "hero_head_ray_at_near_edge_y": round(hero_head_at_near, 2),
            "window_top_ray_at_chandelier_y": round(win_top_at_chand, 2),
            "chandelier_crosses_window_top": win_top_at_chand < (main_chand_bot + 0.26),
            "f2_hero_head_ray_at_chandelier_y": round(f2_head_at_chand, 2),
            "chandelier_occludes_f2_hero": f2_head_at_chand > main_chand_bot,
            "hero_foot_ray_at_ottoman_y": round(hero_foot_at_ottoman, 2),
            "ottoman_clips_hero_feet_if_aligned_x": hero_foot_at_ottoman < ottoman_top,
        })
    return rows


def validate_spec(spec: dict) -> tuple[list[str], list[str], dict]:
    """Blender 없이도 사양 치수, 노드명, 가림 규칙, 통로 폭, 충돌, 피치 가림을 검증한다."""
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

    y_edge = arch_y(half_w, W, wall_h, apex_h)
    y_mid = arch_y(0.0, W, wall_h, apex_h)
    if abs(y_edge - wall_h) > 1e-4 or abs(y_mid - apex_h) > 1e-4:
        errors.append(f"아치 공식 오차: edge={y_edge:.4f}, mid={y_mid:.4f}")

    # 2. 창문 6개 & 천장 조명 6개 검증
    if len(inter["windowBaysX"]) != 6:
        errors.append(f"창문 개수 불일치: {len(inter['windowBaysX'])} (기대 6)")
    if len(spec["ceilingLights"]) != 6:
        errors.append(f"천장 조명 프록시 개수 불일치: {len(spec['ceilingLights'])} (기대 6)")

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

    # 4. 가림 규칙 및 경계 검증
    for p in spec["props"]:
        x0, x1, y0, y1, z0, z1 = prop_aabb(p)
        if x0 < -half_l - 0.05 or x1 > half_l + 0.05:
            errors.append(f"{p['id']}: X 범위 초과 [{x0:.2f}, {x1:.2f}]")
        if z0 < -half_w - 0.05 or z1 > half_w + 0.05:
            errors.append(f"{p['id']}: Z 범위 초과 [{z0:.2f}, {z1:.2f}]")
        if p["pos"][2] > 1.35 and y1 > 0.55 + 1e-4:
            errors.append(f"{p['id']}: 가까운 쪽(Z={p['pos'][2]}) 가림 규칙 위반 높이 {y1:.2f}m > 0.55m")

    # 5. 통로 폭 & 원탁 주변 충돌 & 내비 BFS 검증
    nav_report = check_nav_and_corridors(spec)
    if not nav_report["spawn_to_exit_reachable"]:
        errors.append("스폰(-8.8, 0.0) -> 퇴장(+9.4, 0.0) 내비 경로 단절")
    if not nav_report["table_front_passage_clear"]:
        errors.append("중앙 원탁 앞 통로 이동 불가")
    if abs(nav_report["bar_counter_to_near_band_m"] - 2.35) > 0.01:
        errors.append(f"바 구역 사양 통로 폭 불일치: {nav_report['bar_counter_to_near_band_m']}m (기대 2.35m)")
    for fid, fchk in nav_report["capture_frame_checks"].items():
        if fchk["collides_with"]:
            errors.append(f"캡처 프레임 {fid}({fchk['pos']}) 충돌: {fchk['collides_with']}")

    # 6. 벽시계(prop_clock) vs 후미 서가(prop_bookcase_2): 3D 물리 간섭 vs 시각 가림 구분 검증
    clk = spec["wallAttachments"]["clock"]
    clk_r = clk["diameter"] * 0.5
    clk_aabb = (
        clk["x"] - clk_r,
        clk["x"] + clk_r,
        clk["y"] - clk_r,
        clk["y"] + clk_r,
        clk["z"] - clk["depth"] * 0.5,
        clk["z"] + clk["depth"] * 0.5,
    )
    bc2 = next(p for p in spec["props"] if p["id"] == "prop_bookcase_2")
    bc2_aabb = prop_aabb(bc2)
    clock_3d_intersect = aabb_intersects_3d(clk_aabb, bc2_aabb)
    if clock_3d_intersect:
        errors.append("prop_clock과 prop_bookcase_2가 3D 메시 관통함")
    elif clk_aabb[2] < bc2_aabb[3] and abs(clk["x"] - bc2["pos"][0]) < bc2["size"][0] * 0.5:
        warnings.append(
            f"[Claude 사양 준수·시각 가림 추적 REQ-002] prop_clock(x={clk['x']}, y={clk['y']}, z={clk['z']})은 "
            f"wall_far 밀착으로 prop_bookcase_2(z={bc2_aabb[4]:.3f}..{bc2_aabb[5]:.3f})와 3D 물리 간섭 없음"
            f"(Z 간격 {bc2_aabb[4] - clk_aabb[5]:.3f}m). 단, +Z 시야에서 서가(높이 {bc2['size'][1]}m) 뒤로 가려지므로 "
            f"사양 확정 후 일괄 반영 예정."
        )

    # 7. 벽등(prop_sconce_2) vs 주류 장식장(prop_cabinet_drinks) 물리 간섭 확인 (경고 추적)
    cab = next(p for p in spec["props"] if p["id"] == "prop_cabinet_drinks")
    cab_aabb = prop_aabb(cab)
    for sc in spec["wallAttachments"]["sconces"]:
        sc_aabb = (sc["x"] - 0.06, sc["x"] + 0.06, sc["y"] - 0.15, sc["y"] + 0.13, sc["z"] - 0.07, sc["z"] + 0.08)
        if aabb_intersects_3d(sc_aabb, cab_aabb):
            warnings.append(
                f"[Claude 사양 확인 요청 REQ-002b] {sc['id']}(x={sc['x']}, y={sc['y']})이 "
                f"prop_cabinet_drinks(높이 {cab['size'][1]}m, z={cab_aabb[4]:.2f}..{cab_aabb[5]:.2f})와 겹침"
            )

    # 8. 외형 X/Y 검증
    for key in ("X", "Y"):
        ext = spec["exteriors"][key]
        calc_len = ext["bodyLength"] + 2 * (ext["bulkheadEach"] + ext["vestibuleEach"])
        if abs(calc_len - ext["length"]) > 1e-4:
            errors.append(f"외형 {key} 길이 합산 오류: {calc_len} != {ext['length']}")

    pitch_report = check_pitch_occlusions(spec)

    summary = {
        "spec_commit": spec["meta"]["specCommit"],
        "shell_nodes": len(required_shell_nodes),
        "prop_nodes": len(prop_nodes),
        "wall_attachment_nodes": len(attach_nodes),
        "ceiling_light_nodes": len(light_nodes),
        "reference_nodes": len(ref_nodes),
        "total_nodes": len(required_shell_nodes) + len(prop_nodes) + len(attach_nodes) + len(light_nodes) + len(ref_nodes),
        "independent_modules": list(spec["moduleSlots"].values()),
        "arch_radius_m": round((half_w * half_w + (apex_h - wall_h) ** 2) / (2.0 * (apex_h - wall_h)), 4),
        "clock_bookcase_3d_intersect": clock_3d_intersect,
        "nearwall_rule_ok": not any("가림 규칙 위반" in e for e in errors),
        "all_nodes_final_false": (spec["meta"]["final"] is False),
        "navigation_and_corridors": nav_report,
        "pitch_occlusion_analysis": pitch_report,
    }
    return errors, warnings, summary


# =============================================================================
# Blender (bpy) GLB 생성 구현 — Windows / Linux 공식 Blender CLI 전용
# =============================================================================

def _run_blender_build(spec: dict, out_dir: Path) -> None:
    import bpy
    import bmesh
    from modules.common import make_builder_helpers
    from modules.kit_window_frame import build_window_modules
    from modules.kit_wall_panel import build_wall_panel_modules
    from modules.kit_ceiling_molding import build_ceiling_molding_module
    from modules.prop_velvet_sofa import build_velvet_seating_prop
    from modules.prop_brass_chandelier import build_ceiling_light_modules, build_sconce_modules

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
            # 단면 천장 백페이스 컬링을 위해 glTF doubleSided=False 유지 (유리만 양면)
            mt.use_backface_culling = (alpha >= 1.0)
            if alpha < 1.0:
                bsdf.inputs["Alpha"].default_value = alpha
                if hasattr(mt, "blend_method"):
                    mt.blend_method = "BLEND"
            if "emissive" in cfg:
                em_col = hex_to_rgba(cfg["emissive"], 1.0)
                if "Emission Color" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = em_col
                    bsdf.inputs["Emission Strength"].default_value = cfg.get("emissiveIntensity", 2.0)
                elif "Emission" in bsdf.inputs:
                    bsdf.inputs["Emission"].default_value = em_col
            mats[name] = mt
        return mats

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
    # 1) 라운지 내부 블록아웃 (lounge_blockout.glb) — 5대 독립 모듈 결합
    # -------------------------------------------------------------------------
    reset_scene()
    mats = create_materials()
    h = make_builder_helpers(mats)
    inter = spec["interior"]
    L = inter["length"]
    W = inter["width"]
    half_l = L * 0.5
    half_w = W * 0.5

    # 바닥 (floor): 열린 시트이므로 +Y 법선 와인딩을 보존(recalc_normals=False, AG-6)
    bm_floor = bmesh.new()
    segs_x, segs_z = 20, 6
    grid = []
    for ix in range(segs_x + 1):
        row = []
        x = -half_l + (L * ix) / segs_x
        for iz in range(segs_z + 1):
            z = -half_w + (W * iz) / segs_z
            row.append(bm_floor.verts.new((x, 0.0, z)))
        grid.append(row)
    for ix in range(segs_x):
        for iz in range(segs_z):
            bm_floor.faces.new((grid[ix][iz], grid[ix][iz + 1], grid[ix + 1][iz + 1], grid[ix + 1][iz]))
    h["finalize_object"]("floor", bm_floor, ["mat_wood_floor"], recalc_normals=False)

    # 카펫 러너 (carpet_runner: 버건디 본체 + 황동 테두리 선 — Three.js 프리뷰와 1:1 동일)
    cr = inter["carpetRunner"]
    bm_cr = bmesh.new()
    cr_cx = (cr["xMin"] + cr["xMax"]) * 0.5
    cr_len = cr["xMax"] - cr["xMin"]
    h["add_box"](bm_cr, cr_cx, cr["thickness"] * 0.5, 0.0, cr_len, cr["thickness"], cr["width"], mat_idx=0)
    for s in (-1.0, 1.0):
        h["add_box"](bm_cr, cr_cx, cr["thickness"] + 0.002, s * (cr["width"] * 0.5 - 0.04), cr_len, 0.004, 0.04, mat_idx=1)
    h["finalize_object"]("carpet_runner", bm_cr, ["mat_carpet_runner", "mat_brass"])

    # 독립 모듈 1·2·3: 벽면 패널/절개벽/연결문, 창틀/창유리, 아치형 천장/코니스
    build_wall_panel_modules(spec, h)
    build_window_modules(spec, h)
    build_ceiling_molding_module(spec, h)

    # §3 가구·소품 프록시 (벨벳 소파군은 독립 모듈 4 호출)
    for p in spec["props"]:
        if p.get("module") == "prop_velvet_sofa":
            build_velvet_seating_prop(p, h)
            continue

        px, py, pz = p["pos"]
        bm_p = bmesh.new()
        kind = p["kind"]
        main_m = p["material"]
        acc_m = p.get("accent", main_m)

        if kind == "stool":
            h["add_cyl"](bm_p, px, py + p["height"] * 0.42, pz, p["diameter"] * 0.18, p["height"] * 0.84, segs=12, mat_idx=1)
            h["add_cyl"](bm_p, px, py + p["height"] - 0.06, pz, p["diameter"] * 0.5, 0.12, segs=16, mat_idx=0)
            h["finalize_object"](p["id"], bm_p, [main_m, acc_m], pivot_game=(px, py, pz))
        elif kind == "barcounter":
            sx, sy, sz = p["size"]
            # 상판(3.6×0.7) 아래 본체를 0.06m 들여 황동 발걸이가 0.70m 풋프린트 안에 수납되도록 구성
            h["add_box"](bm_p, px, py + (sy - 0.05) * 0.5, pz - 0.03, sx - 0.02, sy - 0.05, sz - 0.06, mat_idx=0)
            h["add_box"](bm_p, px, py + sy - 0.025, pz, sx, 0.05, sz, mat_idx=1)
            h["add_box"](bm_p, px, py + 0.15, pz + sz * 0.5 - 0.02, sx - 0.2, 0.04, 0.04, mat_idx=1)
            h["finalize_object"](p["id"], bm_p, [main_m, acc_m], pivot_game=(px, py, pz))
        elif kind == "round_table":
            r = p["diameter"] * 0.5
            ht = p["height"]
            h["add_cyl"](bm_p, px, py + ht - 0.04, pz, r, 0.08, segs=18, mat_idx=0)
            h["add_cyl"](bm_p, px, py + (ht - 0.08) * 0.5, pz, 0.06, ht - 0.08, segs=10, mat_idx=1)
            h["add_cyl"](bm_p, px, py + 0.03, pz, r * 0.5, 0.06, segs=14, mat_idx=1)
            h["add_cyl"](bm_p, px, py + ht + 0.14, pz, 0.10, 0.26, segs=12, mat_idx=2)
            h["finalize_object"](p["id"], bm_p, [main_m, "mat_brass", acc_m], pivot_game=(px, py, pz))
        elif kind == "piano":
            sx, sy, sz = p["size"]
            h["add_box"](bm_p, px, py + sy * 0.5, pz - 0.08, sx, sy, sz - 0.16, mat_idx=0)
            h["add_box"](bm_p, px, py + 0.72, pz + sz * 0.5 - 0.12, sx - 0.04, 0.12, 0.24, mat_idx=1)
            h["finalize_object"](p["id"], bm_p, [main_m, acc_m], pivot_game=(px, py, pz))
        elif kind == "plant":
            r = p["diameter"] * 0.5
            ht = p["height"]
            h["add_cyl"](bm_p, px, py + ht * 0.28, pz, r * 0.65, ht * 0.56, segs=12, mat_idx=1)
            h["add_cyl"](bm_p, px, py + ht * 0.72, pz, r, ht * 0.48, segs=12, mat_idx=0)
            h["finalize_object"](p["id"], bm_p, [main_m, acc_m], pivot_game=(px, py, pz))
        elif kind == "floorlamp":
            r = p["diameter"] * 0.5
            ht = p["height"]
            h["add_cyl"](bm_p, px, py + 0.03, pz, r * 0.8, 0.06, segs=12, mat_idx=0)
            h["add_cyl"](bm_p, px, py + ht * 0.45, pz, 0.028, ht * 0.9, segs=8, mat_idx=0)
            h["add_cyl"](bm_p, px, py + ht - 0.16, pz, r, 0.32, segs=12, mat_idx=1)
            h["finalize_object"](p["id"], bm_p, [main_m, acc_m], pivot_game=(px, py, pz))
        else:
            sx, sy, sz = p["size"]
            h["add_box"](bm_p, px, py + sy * 0.5, pz, sx, sy, sz, mat_idx=0)
            h["finalize_object"](p["id"], bm_p, [main_m], pivot_game=(px, py, pz))

    # 벽 부착물: 커튼 ×6, 벽시계 ×1
    for c in spec["wallAttachments"]["curtains"]:
        bm_cur = bmesh.new()
        ch = c["yMax"] - c["yMin"]
        cy = (c["yMin"] + c["yMax"]) * 0.5
        for side in (-1.0, 1.0):
            h["add_box"](bm_cur, c["x"] + side * (c["windowWidth"] * 0.5 + 0.11), cy, c["z"], 0.22, ch, 0.10, mat_idx=0)
        h["add_box"](bm_cur, c["x"], c["yMax"] + 0.04, c["z"], c["windowWidth"] + 0.48, 0.07, 0.10, mat_idx=1)
        h["finalize_object"](c["id"], bm_cur, ["mat_velvet", "mat_brass"], pivot_game=(c["x"], c["yMin"], c["z"]))

    clk = spec["wallAttachments"]["clock"]
    bm_clk = bmesh.new()
    h["add_cyl"](bm_clk, clk["x"], clk["y"], clk["z"], clk["diameter"] * 0.5, clk["depth"], segs=16, axis="Z", mat_idx=0)
    h["finalize_object"](clk["id"], bm_clk, ["mat_brass"], pivot_game=(clk["x"], clk["y"], clk["z"]))

    # 독립 모듈 5: 천장 조명(메인 샹들리에 1, 보조 2, 펜던트 3) & 벽등 ×4
    build_ceiling_light_modules(spec, h)
    build_sconce_modules(spec, h)

    # 레퍼런스: ref_hero_1.7m, ref_ruler_x
    hero = spec["references"]["hero"]
    hx, hy, hz = hero["pos"]
    bm_h = bmesh.new()
    h["add_cyl"](bm_h, hx, hy + hero["height"] * 0.5, hz, hero["diameter"] * 0.5, hero["height"], segs=16, mat_idx=0)
    h["add_box"](bm_h, hx, hy + hero["height"] - 0.25, hz + hero["diameter"] * 0.48, 0.22, 0.10, 0.08, mat_idx=1)
    h["finalize_object"](hero["id"], bm_h, ["mat_ref_hero", "mat_emissive_warm"], pivot_game=(hx, hy, hz))

    rul = spec["references"]["ruler"]
    bm_r = bmesh.new()
    h["add_box"](bm_r, 0.0, 0.015, rul["z"], rul["xMax"] - rul["xMin"], 0.03, 0.05, mat_idx=0)
    x_val = rul["xMin"]
    while x_val <= rul["xMax"] + 1e-4:
        tick_h = 0.14 if abs(x_val % 2.0) < 1e-4 else 0.08
        h["add_box"](bm_r, x_val, tick_h * 0.5, rul["z"], 0.04, tick_h, 0.08, mat_idx=0)
        x_val += rul["step"]
    h["finalize_object"](rul["id"], bm_r, ["mat_ref_ruler"])

    export_glb(out_dir / "lounge_blockout.glb")

    # -------------------------------------------------------------------------
    # 2) 외형 X안 & Y안 비교 프록시 (car_exterior_X_BLOCKOUT.glb / Y)
    # -------------------------------------------------------------------------
    for variant in ("X", "Y"):
        reset_scene()
        mats = create_materials()
        h = make_builder_helpers(mats)
        ext = spec["exteriors"][variant]
        el = ext["length"]
        bl = ext["bodyLength"]
        ew = ext["width"]
        eh = ext["height"]
        fy = ext["floorY"]
        rise = ext["roofRise"]
        body_wall_top = eh - rise
        body_h = body_wall_top - fy

        bm_body = bmesh.new()
        h["add_box"](bm_body, 0.0, fy + body_h * 0.5, 0.0, bl + ext["bulkheadEach"] * 2.0, body_h, ew, mat_idx=0)
        vest_l = ext["vestibuleEach"]
        vest_x = bl * 0.5 + ext["bulkheadEach"] + vest_l * 0.5
        for s in (-1.0, 1.0):
            h["add_box"](bm_body, s * vest_x, fy + (body_h - 0.15) * 0.5, 0.0, vest_l, body_h - 0.15, ew * 0.78, mat_idx=1)
        h["finalize_object"](f"exterior_{variant}_body", bm_body, ["mat_panel", "mat_prop_atlas"])

        bm_roof = bmesh.new()
        bm_roof_panel = bmesh.new()
        main_roof_len = bl + ext["bulkheadEach"] * 2.0
        half_main_roof = main_roof_len * 0.5
        panel_half_x = 3.0  # 중앙 파괴 가능 지붕 패널 구간 x ∈ [-3.0, +3.0] (WP-4 §1-3, 컷신 s3)
        flank_len = half_main_roof - panel_half_x
        flank_cx = panel_half_x + flank_len * 0.5
        r_segs = 12
        for i in range(r_segs):
            z0 = -ew * 0.5 + ew * (i + 0.5) / r_segs
            yh = arch_y(z0, ew, body_wall_top, eh) - body_wall_top
            if yh > 0.01:
                # 좌·우 고정 지붕 구간
                for s in (-1.0, 1.0):
                    h["add_box"](bm_roof, s * flank_cx, body_wall_top + yh * 0.5, z0, flank_len, yh, ew / r_segs + 0.02, mat_idx=0)
                # 중앙 파괴 가능 패널 별도 노드 `roof_panel`
                h["add_box"](bm_roof_panel, 0.0, body_wall_top + yh * 0.5, z0, panel_half_x * 2.0, yh, ew / r_segs + 0.02, mat_idx=0)
        # 양 끝 연결부 상단 지붕은 연결부 폭(ew * 0.78)에 맞춤 (AG-8)
        vest_roof_w = ew * 0.78
        vest_roof_h = max(0.18, rise * 0.65)
        for s in (-1.0, 1.0):
            h["add_box"](bm_roof, s * vest_x, body_wall_top - 0.15 + vest_roof_h * 0.5, 0.0, vest_l, vest_roof_h, vest_roof_w, mat_idx=0)
        h["finalize_object"](f"exterior_{variant}_roof", bm_roof, ["mat_prop_atlas"])
        h["finalize_object"]("roof_panel", bm_roof_panel, ["mat_prop_atlas"], pivot_game=(0.0, body_wall_top, 0.0))

        bm_win = bmesh.new()
        for bx in ext["windowBaysX"]:
            for s in (-1.0, 1.0):
                h["add_box"](
                    bm_win, bx, fy + ext["windowSillRelY"] + ext["windowHeight"] * 0.5,
                    s * (ew * 0.5 + 0.02), ext["windowWidth"], ext["windowHeight"], 0.04, mat_idx=0
                )
        h["finalize_object"](f"exterior_{variant}_windows", bm_win, ["mat_emissive_warm"])

        bm_und = bmesh.new()
        h["add_box"](bm_und, 0.0, fy - 0.25, 0.0, el - 1.0, 0.5, ew * 0.72, mat_idx=0)
        wr = ext["wheelDia"] * 0.5
        for bx in ext["bogieX"]:
            for dx in (-1.1, 1.1):
                for sz in (-0.85, 0.85):
                    h["add_cyl"](bm_und, bx + dx, wr, sz, wr, 0.16, segs=16, axis="Z", mat_idx=1)
        h["finalize_object"](f"exterior_{variant}_bogies", bm_und, ["mat_prop_atlas", "mat_brass"])

        export_glb(out_dir / f"{ext['id']}.glb")


def parse_args():
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    ap = argparse.ArgumentParser(description="WI-P1-05 라운지 블록아웃 제작/검증 스크립트")
    ap.add_argument("--spec", type=Path, default=SPEC_PATH)
    ap.add_argument("--out-dir", type=Path, default=Path("assets/train/cars"))
    ap.add_argument("--validate-only", action="store_true", help="Blender 없이 치수·노드·통로·충돌·가림 사전 검증만 수행")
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
