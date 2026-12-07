"""독립 모듈 2: 벽면 패널 및 절개벽 (kit_wall_panel).

노드명 계약: wall_far, nearwall_low (0.35m 상시), nearwall_upper (절개 대상), wall_end_W, wall_end_E, door_W, door_E.
Three.js 프리뷰와 동일하게 하단 징두리 마호가니(0.9m) + 상단 녹청 다마스크 패널 구조를 유지한다.
"""

from . import arch_y


def build_wall_panel_modules(spec: dict, h: dict) -> list:
    import bmesh

    inter = spec["interior"]
    L = inter["length"]
    W = inter["width"]
    half_l = L * 0.5
    half_w = W * 0.5
    wall_h = inter["wallHeight"]
    apex_h = inter["ceilingApex"]
    wt = inter["wallThickness"]
    wain_h = inter.get("wainscotHeight", 0.9)
    low_h = inter["nearwallLowHeight"]
    win_w = inter["window"]["width"]
    win_h = inter["window"]["height"]
    sill_y = inter["window"]["sillY"]
    win_top = sill_y + win_h
    door_w = inter["door"]["width"]
    door_h = inter["door"]["height"]
    win_set = set(inter["windowBaysX"])

    objs = []

    # 1) 먼 벽 (wall_far): mat_idx 0 = mat_panel, mat_idx 1 = mat_wood_floor (징두리)
    bm_far = bmesh.new()
    z_far = -half_w - wt * 0.5
    for bx in inter["bayCentersX"]:
        if bx in win_set:
            h["add_box"](bm_far, bx, sill_y * 0.5, z_far, 2.0, sill_y, wt, mat_idx=1)
            top_h = wall_h - win_top
            h["add_box"](bm_far, bx, win_top + top_h * 0.5, z_far, 2.0, top_h, wt, mat_idx=0)
            pw = (2.0 - win_w) * 0.5
            h["add_box"](bm_far, bx - (win_w * 0.5 + pw * 0.5), sill_y + win_h * 0.5, z_far, pw, win_h, wt, mat_idx=0)
            h["add_box"](bm_far, bx + (win_w * 0.5 + pw * 0.5), sill_y + win_h * 0.5, z_far, pw, win_h, wt, mat_idx=0)
        else:
            h["add_box"](bm_far, bx, wain_h * 0.5, z_far, 2.0, wain_h, wt, mat_idx=1)
            h["add_box"](bm_far, bx, wain_h + (wall_h - wain_h) * 0.5, z_far, 2.0, wall_h - wain_h, wt, mat_idx=0)
    objs.append(
        h["finalize_object"]("wall_far", bm_far, ["mat_panel", "mat_wood_floor"], module_slot="kit_wall_panel")
    )

    # 2) 가까운 벽 하단 (nearwall_low, 0.35m 상시)
    z_near = half_w + wt * 0.5
    bm_low = bmesh.new()
    h["add_box"](bm_low, 0.0, low_h * 0.5, z_near, L, low_h, wt, mat_idx=0)
    objs.append(
        h["finalize_object"]("nearwall_low", bm_low, ["mat_wood_floor"], module_slot="kit_wall_panel")
    )

    # 3) 가까운 벽 상단 (nearwall_upper, 절개 대상 — 가까운 쪽 코니스 포함)
    bm_up = bmesh.new()
    for bx in inter["bayCentersX"]:
        if bx in win_set:
            h["add_box"](bm_up, bx, low_h + (sill_y - low_h) * 0.5, z_near, 2.0, sill_y - low_h, wt, mat_idx=1)
            top_h = wall_h - win_top
            h["add_box"](bm_up, bx, win_top + top_h * 0.5, z_near, 2.0, top_h, wt, mat_idx=0)
            pw = (2.0 - win_w) * 0.5
            h["add_box"](bm_up, bx - (win_w * 0.5 + pw * 0.5), sill_y + win_h * 0.5, z_near, pw, win_h, wt, mat_idx=0)
            h["add_box"](bm_up, bx + (win_w * 0.5 + pw * 0.5), sill_y + win_h * 0.5, z_near, pw, win_h, wt, mat_idx=0)
        else:
            h["add_box"](bm_up, bx, low_h + (wain_h - low_h) * 0.5, z_near, 2.0, wain_h - low_h, wt, mat_idx=1)
            h["add_box"](bm_up, bx, wain_h + (wall_h - wain_h) * 0.5, z_near, 2.0, wall_h - wain_h, wt, mat_idx=0)
    # 가까운 쪽 코니스 몰딩(절개 시 함께 숨김)
    h["add_box"](bm_up, 0.0, wall_h - 0.06, half_w + 0.055, L, 0.12, 0.12, mat_idx=1)
    objs.append(
        h["finalize_object"]("nearwall_upper", bm_up, ["mat_panel", "mat_wood_floor"], module_slot="kit_wall_panel")
    )

    # 4) 양 끝 벽(wall_end_W/E) & 연결문(door_W/E)
    for side, x_wall, x_sign in (("W", -half_l - wt * 0.5, -1.0), ("E", half_l + wt * 0.5, 1.0)):
        bm_e = bmesh.new()
        side_w = (W - door_w) * 0.5
        h["add_box"](bm_e, x_wall, wall_h * 0.5, -(door_w * 0.5 + side_w * 0.5), wt, wall_h, side_w, mat_idx=0)
        h["add_box"](bm_e, x_wall, wall_h * 0.5, +(door_w * 0.5 + side_w * 0.5), wt, wall_h, side_w, mat_idx=0)
        h["add_box"](bm_e, x_wall, door_h + (wall_h - door_h) * 0.5, 0.0, wt, wall_h - door_h, door_w, mat_idx=0)
        arch_segs = 12
        for i in range(arch_segs):
            z0 = -half_w + W * (i + 0.5) / arch_segs
            yh = arch_y(z0, W, wall_h, apex_h) - wall_h
            if yh > 0.01:
                h["add_box"](bm_e, x_wall, wall_h + yh * 0.5, z0, wt, yh, W / arch_segs + 0.02, mat_idx=0)
        objs.append(
            h["finalize_object"](f"wall_end_{side}", bm_e, ["mat_panel"], module_slot="kit_wall_panel")
        )

        bm_d = bmesh.new()
        x_door = x_sign * half_l
        h["add_box"](bm_d, x_door, door_h * 0.5, 0.0, 0.08, door_h, door_w - 0.08, mat_idx=0)
        h["add_box"](bm_d, x_door, door_h - 0.04, 0.0, 0.14, 0.08, door_w, mat_idx=1)
        h["add_box"](bm_d, x_door, door_h * 0.5, -door_w * 0.5 + 0.04, 0.14, door_h, 0.08, mat_idx=1)
        h["add_box"](bm_d, x_door, door_h * 0.5, +door_w * 0.5 - 0.04, 0.14, door_h, 0.08, mat_idx=1)
        objs.append(
            h["finalize_object"](
                f"door_{side}",
                bm_d,
                ["mat_wood_floor", "mat_brass"],
                pivot_game=(x_door, 0.0, 0.0),
                module_slot="kit_wall_panel",
            )
        )

    return objs
