"""독립 모듈 5: 황동 샹들리에·바 펜던트·벽등 (prop_brass_chandelier).

노드명 계약:
  - prop_chandelier_main (Ø1.2m, 바닥면 y=2.7m, 촛불 12개)
  - prop_chandelier_small_1, prop_chandelier_small_2 (Ø0.7m, 바닥면 y=2.6m, 촛불 6개)
  - prop_pendant_1..3 (Ø0.28m, 바닥면 y=2.0m)
  - prop_sconce_1..4 (솔리드 베이 중앙 y=1.9m)
"""

import math
from . import arch_y


def build_ceiling_light_modules(spec: dict, h: dict) -> list:
    import bmesh

    inter = spec["interior"]
    W = inter["width"]
    wall_h = inter["wallHeight"]
    apex_h = inter["ceilingApex"]

    objs = []
    for lt in spec["ceilingLights"]:
        bm = bmesh.new()
        lx, lz = lt["x"], lt["z"]
        bot_y = lt["bottomY"]
        ceil_y = arch_y(lz, W, wall_h, apex_h)
        r = lt["diameter"] * 0.5

        if lt["kind"] == "chandelier":
            ring_h = 0.26
            chain_h = max(0.05, ceil_y - (bot_y + ring_h))
            # mat_idx 0 = mat_brass, mat_idx 1 = mat_emissive_warm
            h["add_cyl"](bm, lx, bot_y + ring_h + chain_h * 0.5, lz, 0.03, chain_h, segs=8, mat_idx=0)
            h["add_ring"](bm, lx, bot_y + ring_h * 0.5, lz, r * 0.85, 0.045, major_segs=20, minor_segs=8, mat_idx=0)
            bulbs = lt.get("bulbs", 6)
            for i in range(bulbs):
                ang = (2.0 * math.pi * i) / bulbs
                bx = lx + math.cos(ang) * r * 0.85
                bz = lz + math.sin(ang) * r * 0.85
                h["add_cyl"](bm, bx, bot_y + ring_h * 0.72, bz, 0.04, 0.14, segs=8, mat_idx=1)
        else:
            shade_h = 0.22
            cord_h = max(0.05, ceil_y - (bot_y + shade_h))
            h["add_cyl"](bm, lx, bot_y + shade_h + cord_h * 0.5, lz, 0.015, cord_h, segs=8, mat_idx=0)
            h["add_cyl"](bm, lx, bot_y + shade_h * 0.5, lz, r, shade_h, segs=12, mat_idx=1)

        objs.append(
            h["finalize_object"](
                lt["id"],
                bm,
                ["mat_brass", "mat_emissive_warm"],
                pivot_game=(lx, bot_y, lz),
                module_slot="prop_brass_chandelier",
            )
        )
    return objs


def build_sconce_modules(spec: dict, h: dict) -> list:
    import bmesh

    objs = []
    for sc in spec["wallAttachments"]["sconces"]:
        bm = bmesh.new()
        sx, sy, sz = sc["x"], sc["y"], sc["z"]
        # mat_idx 0 = mat_brass, mat_idx 1 = mat_emissive_warm
        h["add_box"](bm, sx, sy - 0.04, sz - 0.04, 0.08, 0.22, 0.06, mat_idx=0)
        h["add_box"](bm, sx, sy + 0.04, sz + 0.03, 0.12, 0.18, 0.10, mat_idx=1)
        objs.append(
            h["finalize_object"](
                sc["id"],
                bm,
                ["mat_brass", "mat_emissive_warm"],
                pivot_game=(sx, sy, sz),
                module_slot="prop_brass_chandelier",
            )
        )
    return objs
