"""독립 모듈 4: 벨벳 소파·안락의자·오토만 (prop_velvet_sofa).

노드명 계약: prop_sofa_1, prop_sofa_2, prop_armchair, prop_ottoman_1..3.
피벗: 바닥 중심 (y=0), 정면 +Z.
"""


def build_velvet_seating_prop(p: dict, h: dict):
    import bmesh

    px, py, pz = p["pos"]
    sx, sy, sz = p["size"]
    kind = p["kind"]
    bm = bmesh.new()

    if kind in ("sofa", "armchair"):
        # mat_idx 0 = mat_velvet, mat_idx 1 = mat_wood_floor (팔걸이·프레임)
        h["add_box"](bm, px, py + 0.225, pz + 0.08, sx, 0.45, sz - 0.16, mat_idx=0)
        h["add_box"](bm, px, py + sy * 0.5, pz - sz * 0.5 + 0.14, sx, sy, 0.28, mat_idx=0)
        h["add_box"](bm, px - sx * 0.5 + 0.09, py + 0.34, pz, 0.18, 0.68, sz, mat_idx=1)
        h["add_box"](bm, px + sx * 0.5 - 0.09, py + 0.34, pz, 0.18, 0.68, sz, mat_idx=1)
        mat_list = [p["material"], p.get("accent", "mat_wood_floor")]
    else:
        # ottoman: 벨벳 쿠션(0) + 하단 황동 트림(1) — 높이 0.45m (<= 0.55m 가림 규칙 준수)
        h["add_box"](bm, px, py + 0.05, pz, sx * 0.94, 0.10, sz * 0.94, mat_idx=1)
        h["add_box"](bm, px, py + 0.10 + (sy - 0.10) * 0.5, pz, sx, sy - 0.10, sz, mat_idx=0)
        mat_list = [p["material"], p.get("accent", "mat_brass")]

    return h["finalize_object"](
        p["id"],
        bm,
        mat_list,
        pivot_game=(px, py, pz),
        module_slot="prop_velvet_sofa",
    )
