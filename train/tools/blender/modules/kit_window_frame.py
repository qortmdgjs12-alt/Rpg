"""독립 모듈 1: 창틀·창유리 (kit_window_frame).

노드명 계약: window_frame_1..6, window_glass_1..6 (피벗: 창 하단 중앙 z=-half_w).
"""


def build_window_modules(spec: dict, h: dict) -> list:
    import bmesh

    inter = spec["interior"]
    half_w = inter["width"] * 0.5
    win_w = inter["window"]["width"]
    win_h = inter["window"]["height"]
    sill_y = inter["window"]["sillY"]
    win_top = sill_y + win_h
    ft = 0.06
    fd = 0.14
    zf = -half_w - 0.04

    objs = []
    for idx, bx in enumerate(inter["windowBaysX"], start=1):
        bm_f = bmesh.new()
        # 하단·상단·좌·우 황동 프레임(0) + 마호가니 외부 트림(1)
        h["add_box"](bm_f, bx, sill_y + ft * 0.5, zf, win_w, ft, fd, mat_idx=0)
        h["add_box"](bm_f, bx, win_top - ft * 0.5, zf, win_w, ft, fd, mat_idx=0)
        h["add_box"](bm_f, bx - win_w * 0.5 + ft * 0.5, sill_y + win_h * 0.5, zf, ft, win_h, fd, mat_idx=0)
        h["add_box"](bm_f, bx + win_w * 0.5 - ft * 0.5, sill_y + win_h * 0.5, zf, ft, win_h, fd, mat_idx=0)
        objs.append(
            h["finalize_object"](
                f"window_frame_{idx}",
                bm_f,
                ["mat_brass", "mat_wood_floor"],
                pivot_game=(bx, sill_y, -half_w),
                module_slot="kit_window_frame",
            )
        )

        bm_g = bmesh.new()
        h["add_box"](bm_g, bx, sill_y + win_h * 0.5, -half_w - 0.08, win_w - ft * 2, win_h - ft * 2, 0.02, mat_idx=0)
        objs.append(
            h["finalize_object"](
                f"window_glass_{idx}",
                bm_g,
                ["mat_glass"],
                pivot_game=(bx, sill_y, -half_w),
                module_slot="kit_window_frame",
            )
        )
    return objs
