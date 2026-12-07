"""독립 모듈 3: 아치형 천장 및 코니스 몰딩 (kit_ceiling_molding).

노드명 계약: ceiling.
안쪽(-Y) 단면 법선으로 구성하여 38~48° 카메라가 위쪽에서 내려다볼 때
백페이스 컬링으로 내부 시야를 가리지 않고, 18~22° 낮은 피치에서는 아치 천장이 온전히 보인다.
"""

from . import arch_y


def build_ceiling_molding_module(spec: dict, h: dict):
    import bmesh

    inter = spec["interior"]
    L = inter["length"]
    W = inter["width"]
    half_l = L * 0.5
    half_w = W * 0.5
    wall_h = inter["wallHeight"]
    apex_h = inter["ceilingApex"]

    bm = bmesh.new()
    arch_divs = 18
    x_divs = 10
    c_grid = []
    for ix in range(x_divs + 1):
        x = -half_l + (L * ix) / x_divs
        row = []
        for iz in range(arch_divs + 1):
            z = -half_w + (W * iz) / arch_divs
            y = arch_y(z, W, wall_h, apex_h)
            row.append(bm.verts.new((x, y, z)))
        c_grid.append(row)

    # 안쪽(-Y)을 향하는 와인딩 유지 (recalc_normals=False로 단면 방향 보존)
    for ix in range(x_divs):
        for iz in range(arch_divs):
            f = bm.faces.new((c_grid[ix][iz], c_grid[ix + 1][iz], c_grid[ix + 1][iz + 1], c_grid[ix][iz + 1]))
            f.material_index = 0

    # 먼 벽(z=-half_w) 상시 코니스 몰딩(마호가니 1 + 황동 선 2)
    h["add_box"](bm, 0.0, wall_h - 0.06, -half_w + 0.06, L, 0.12, 0.12, mat_idx=1)
    h["add_box"](bm, 0.0, wall_h - 0.13, -half_w + 0.05, L, 0.03, 0.06, mat_idx=2)

    return h["finalize_object"](
        "ceiling",
        bm,
        ["mat_ceiling", "mat_wood_floor", "mat_brass"],
        module_slot="kit_ceiling_molding",
        recalc_normals=False,
    )
