#!/usr/bin/env python3
"""Night Express 고품질 3D 에셋 시험 제작 — 고급 벨벳 소파 (prop_velvet_sofa_trial).

시험 제작 브랜치: feature/train-art-antigravity-trial
규격 및 예산:
  - 크기: 1.60 × 0.90 × 0.90 m (X 폭 × Z 깊이 × Y 높이, ±2% 이내)
  - 원점: 바닥 중심 (0, 0, 0), 최소 Y = 0.000 m, 정면 +Z
  - 삼각형 예산: ≤ 1,400 tris (LOUNGE_CAR_SPEC §3 시험값)
  - UV0: 재질/텍스처용 (결/기모 방향 정렬, HD-2D 픽셀 PBR 텍스처 매핑)
  - UV1: 라이트맵용 (비겹침 패킹, [0, 1]^2 내부, 패딩 확보, 겹침 0건 수학 검증)
  - 디자인: 클래식 야행열차 2인 버건디 벨벳 소파
    (9버튼 다이아몬드 터프팅 곡면 등받이, 2분할 크라운 곡면 쿠션, 롤드 벨벳 팔걸이,
     카멜백 마호가니 프레임·선반 가공 다리·스크롤 전면 장식, 황동 사보·몰딩·로제트·버튼·네일헤드)

실행 방법 (Windows / Linux 공식 Blender CLI):
  blender --background --python train/tools/blender/trial/build_velvet_sofa_trial.py -- \\
    --out assets/train/trial/prop_velvet_sofa/prop_velvet_sofa_trial.glb \\
    --tex-dir assets/train/trial/prop_velvet_sofa/tex

순수 Python 치수·삼각형·법선·UV0/UV1 비겹침 검증 (Blender 없이 실행 가능):
  python3 train/tools/blender/trial/build_velvet_sofa_trial.py --validate-only
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent

MAT_VELVET = 0
MAT_MAHOGANY = 1
MAT_BRASS = 2
MAT_NAMES = ["mat_velvet", "mat_mahogany", "mat_brass"]


def v_sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def v_cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def v_dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def v_len(a):
    return math.sqrt(v_dot(a, a))


def v_norm(a):
    l = v_len(a)
    if l < 1e-9:
        return (0.0, 1.0, 0.0)
    return (a[0] / l, a[1] / l, a[2] / l)


def box_uv0(p, n, scale: float) -> tuple[float, float]:
    """재질 결 방향을 고려한 월드 스케일 박스 투영 UV0."""
    ax, ay, az = abs(n[0]), abs(n[1]), abs(n[2])
    if ay >= ax and ay >= az:
        return (p[0] * scale, p[2] * scale)
    if az >= ax:
        return (p[0] * scale, p[1] * scale)
    return (p[2] * scale, p[1] * scale)


class SofaMeshIR:
    """Blender bmesh 및 순수 Python 검증이 공유하는 결정론적 메시 중간 표현(게임 좌표 Y-up, +Z 정면)."""

    def __init__(self) -> None:
        self.verts: list[tuple[float, float, float]] = []
        # 각 면: {"verts": (i0,i1,i2,...), "mat": int, "part": str, "smooth": bool, "uv0": [(u,v),...]}
        self.faces: list[dict] = []

    def add_vert(self, x: float, y: float, z: float) -> int:
        self.verts.append((float(x), float(y), float(z)))
        return len(self.verts) - 1

    def add_face(
        self,
        idxs: tuple[int, ...],
        mat: int,
        part: str,
        smooth: bool = False,
        uv0: list[tuple[float, float]] | None = None,
        uv_scale: float = 1.6,
    ) -> None:
        if len(idxs) < 3:
            return
        # 퇴화 삼각형 방지
        p0, p1, p2 = self.verts[idxs[0]], self.verts[idxs[1]], self.verts[idxs[2]]
        n_raw = v_cross(v_sub(p1, p0), v_sub(p2, p0))
        if v_len(n_raw) < 1e-9 and len(idxs) == 3:
            return
        n = v_norm(n_raw)
        if uv0 is None:
            uv0 = [box_uv0(self.verts[i], n, uv_scale) for i in idxs]
        self.faces.append({
            "verts": tuple(idxs),
            "mat": mat,
            "part": part,
            "smooth": smooth,
            "uv0": list(uv0),
            "uv1": [],
        })

    def add_quad(self, a: int, b: int, c: int, d: int, mat: int, part: str, smooth: bool = False, uv0=None, uv_scale: float = 1.6):
        self.add_face((a, b, c, d), mat, part, smooth=smooth, uv0=uv0, uv_scale=uv_scale)

    def add_tri(self, a: int, b: int, c: int, mat: int, part: str, smooth: bool = False, uv0=None, uv_scale: float = 1.6):
        self.add_face((a, b, c), mat, part, smooth=smooth, uv0=uv0, uv_scale=uv_scale)

    def add_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        mat: int,
        part: str,
        uv_scale: float = 1.6,
        omit_bottom: bool = False,
    ) -> None:
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        v = [
            self.add_vert(cx - hx, cy - hy, cz - hz),  # 0: L B Back
            self.add_vert(cx + hx, cy - hy, cz - hz),  # 1: R B Back
            self.add_vert(cx + hx, cy - hy, cz + hz),  # 2: R B Front
            self.add_vert(cx - hx, cy - hy, cz + hz),  # 3: L B Front
            self.add_vert(cx - hx, cy + hy, cz - hz),  # 4: L T Back
            self.add_vert(cx + hx, cy + hy, cz - hz),  # 5: R T Back
            self.add_vert(cx + hx, cy + hy, cz + hz),  # 6: R T Front
            self.add_vert(cx - hx, cy + hy, cz + hz),  # 7: L T Front
        ]
        # 모든 면 외향 반시계(CCW) 와인딩
        self.add_quad(v[3], v[2], v[6], v[7], mat, part, uv_scale=uv_scale)  # +Z front
        self.add_quad(v[1], v[0], v[4], v[5], mat, part, uv_scale=uv_scale)  # -Z back
        self.add_quad(v[0], v[3], v[7], v[4], mat, part, uv_scale=uv_scale)  # -X left
        self.add_quad(v[2], v[1], v[5], v[6], mat, part, uv_scale=uv_scale)  # +X right
        self.add_quad(v[7], v[6], v[5], v[4], mat, part, uv_scale=uv_scale)  # +Y top
        if not omit_bottom:
            self.add_quad(v[0], v[1], v[2], v[3], mat, part, uv_scale=uv_scale)  # -Y bottom

    def add_lathe_column(
        self,
        cx: float,
        cz: float,
        rings: list[tuple[float, float, float, float]],
        segs: int,
        ring_mats: list[int],
        part: str,
        cap_bottom: bool = True,
        cap_top: bool = False,
        smooth: bool = True,
        uv_scale: float = 2.0,
    ) -> None:
        """rings: [(y, rx, rz, offset_x, offset_z)] 또는 [(y, r, ox, oz)] 선반 가공 기둥."""
        ring_verts = []
        for y, r, ox, oz in rings:
            rv = []
            for i in range(segs):
                a = (2.0 * math.pi * i) / segs
                rv.append(self.add_vert(cx + ox + math.cos(a) * r, y, cz + oz + math.sin(a) * r))
            ring_verts.append(rv)

        for r_idx in range(len(rings) - 1):
            r0 = ring_verts[r_idx]
            r1 = ring_verts[r_idx + 1]
            y0, y1 = rings[r_idx][0], rings[r_idx + 1][0]
            mat = ring_mats[r_idx]
            for i in range(segs):
                ni = (i + 1) % segs
                u0 = (i / segs) * uv_scale
                u1 = ((i + 1) / segs) * uv_scale
                v0 = y0 * uv_scale
                v1 = y1 * uv_scale
                # 외향 법선: Y-up, +X=cos, +Z=sin -> (r0[ni], r0[i], r1[i], r1[ni])
                self.add_quad(r0[ni], r0[i], r1[i], r1[ni], mat, part, smooth=smooth, uv0=[(u1, v0), (u0, v0), (u0, v1), (u1, v1)])

        if cap_bottom:
            b0 = ring_verts[0]
            # -Y 방향 외향 와인딩
            for i in range(1, segs - 1):
                self.add_tri(b0[0], b0[i], b0[i + 1], ring_mats[0], part, smooth=False, uv_scale=uv_scale)
        if cap_top:
            t0 = ring_verts[-1]
            for i in range(1, segs - 1):
                self.add_tri(t0[0], t0[i + 1], t0[i], ring_mats[-1], part, smooth=False, uv_scale=uv_scale)

    def add_octa_medallion(
        self,
        cx: float,
        cy: float,
        cz: float,
        rx: float,
        ry: float,
        depth: float,
        mat: int,
        part: str,
        segs: int = 6,
        tilt_x_deg: float = 0.0,
    ) -> None:
        """전면(+Z)을 향하는 베벨 황동 메달리온/버튼(다각형 돔)."""
        rad = math.radians(tilt_x_deg)
        ct, st = math.cos(rad), math.sin(rad)

        def rot_pt(lx: float, ly: float, lz: float) -> tuple[float, float, float]:
            ry2 = ly * ct - lz * st
            rz2 = ly * st + lz * ct
            return (cx + lx, cy + ry2, cz + rz2)

        rim = []
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs + math.pi / segs
            rim.append(self.add_vert(*rot_pt(math.cos(a) * rx, math.sin(a) * ry, 0.0)))
        tip = self.add_vert(*rot_pt(0.0, 0.0, depth))

        for i in range(segs):
            ni = (i + 1) % segs
            self.add_tri(rim[i], rim[ni], tip, mat, part, smooth=True, uv_scale=4.0)

    def assign_non_overlapping_uv1(self, margin: float = 0.0035) -> dict:
        """모든 면을 면적 비례 2D 패치로 투영해 [0.01, 0.99]^2 라이트맵 아틀라스에 겹침 없이 선반 패킹한다."""
        patches = []
        for f_idx, f in enumerate(self.faces):
            pts = [self.verts[i] for i in f["verts"]]
            p0 = pts[0]
            # 면 평면 기저(T, B) 구성
            n = (0.0, 0.0, 0.0)
            for k in range(1, len(pts) - 1):
                c = v_cross(v_sub(pts[k], p0), v_sub(pts[k + 1], p0))
                n = (n[0] + c[0], n[1] + c[1], n[2] + c[2])
            n = v_norm(n)
            ref = (0.0, 1.0, 0.0) if abs(n[1]) < 0.9 else (1.0, 0.0, 0.0)
            t = v_norm(v_cross(ref, n))
            b = v_cross(n, t)
            proj = [(v_dot(v_sub(p, p0), t), v_dot(v_sub(p, p0), b)) for p in pts]
            min_u = min(u for u, _ in proj)
            max_u = max(u for u, _ in proj)
            min_v = min(v for _, v in proj)
            max_v = max(v for _, v in proj)
            w = max(1e-4, max_u - min_u)
            h = max(1e-4, max_v - min_v)
            # 폭 >= 높이 방향 정렬로 선반 패킹 효율 극대화
            if h > w:
                proj = [(v, -u) for u, v in proj]
                min_u = min(u for u, _ in proj)
                max_u = max(u for u, _ in proj)
                min_v = min(v for _, v in proj)
                max_v = max(v for _, v in proj)
                w = max(1e-4, max_u - min_u)
                h = max(1e-4, max_v - min_v)
            local = [(u - min_u, v - min_v) for u, v in proj]
            patches.append({"f_idx": f_idx, "w": w, "h": h, "local": local})

        # 높이 내림차순 정렬 후 이진 탐색으로 최적 스케일 S 찾기
        patches.sort(key=lambda item: (-item["h"], -item["w"]))

        def try_pack(scale: float):
            usable = 0.98
            x, y = 0.01, 0.01
            row_h = 0.0
            placed = []
            for p in patches:
                pw = p["w"] * scale
                ph = p["h"] * scale
                if pw > usable or ph > usable:
                    return None
                if x + pw > 0.99:
                    x = 0.01
                    y += row_h + margin
                    row_h = 0.0
                if y + ph > 0.99:
                    return None
                placed.append((p["f_idx"], x, y, scale, p["local"]))
                x += pw + margin
                if ph > row_h:
                    row_h = ph
            return placed

        lo, hi = 0.01, 1.5
        best = None
        for _ in range(28):
            mid = (lo + hi) * 0.5
            res = try_pack(mid)
            if res is not None:
                best = res
                lo = mid
            else:
                hi = mid

        if best is None:
            raise RuntimeError("UV1 라이트맵 패킹 실패")

        used_area = 0.0
        for f_idx, ox, oy, scale, local in best:
            uv1 = [(ox + u * scale, oy + v * scale) for u, v in local]
            self.faces[f_idx]["uv1"] = uv1
            # 다각형 면적 합산
            a = 0.0
            for k in range(len(uv1)):
                u0, v0 = uv1[k]
                u1, v1 = uv1[(k + 1) % len(uv1)]
                a += u0 * v1 - u1 * v0
            used_area += abs(a) * 0.5

        return {
            "scale": round(lo, 4),
            "margin": margin,
            "patch_count": len(best),
            "atlas_fill_ratio": round(used_area, 4),
        }


def camelback_y(x: float) -> float:
    """카멜백(아치형) 등받이 상단 마호가니 프레임 곡선: 중앙 y=0.900m -> 양끝(±0.71m) y=0.815m."""
    t = min(1.0, abs(x) / 0.71)
    # 부드러운 벨형 곡선 (중앙 강조 + 어깨 완화)
    return 0.900 - 0.085 * (t * t * (1.35 - 0.35 * t * t))


def build_velvet_sofa_ir() -> tuple[SofaMeshIR, dict]:
    """1.60 × 0.90 × 0.90 m, ≤ 1,400 tris 고급 버건디 벨벳 야행열차 소파 지오메트리 생성."""
    ir = SofaMeshIR()

    # =========================================================================
    # 1. 마호가니 선반 가공 다리 4개 + 황동 사보(페룰) — y = 0.000..0.165
    # =========================================================================
    leg_specs = [
        ("leg_fl", -0.685, +0.345, -0.015, +0.015),
        ("leg_fr", +0.685, +0.345, +0.015, +0.015),
        ("leg_bl", -0.685, -0.345, -0.015, -0.015),
        ("leg_br", +0.685, -0.345, +0.015, -0.015),
    ]
    for pname, lx, lz, splay_x, splay_z in leg_specs:
        # 4링(바닥 황동 0.000 -> 황동 칼라 0.055 -> 마호가니 배 0.115 -> 상단 0.165)
        rings = [
            (0.000, 0.022, splay_x, splay_z),
            (0.055, 0.030, splay_x * 0.65, splay_z * 0.65),
            (0.115, 0.043, splay_x * 0.25, splay_z * 0.25),
            (0.165, 0.039, 0.0, 0.0),
        ]
        ir.add_lathe_column(
            lx,
            lz,
            rings,
            segs=6,
            ring_mats=[MAT_BRASS, MAT_MAHOGANY, MAT_MAHOGANY],
            part=pname,
            cap_bottom=True,
            cap_top=False,
            smooth=True,
            uv_scale=2.4,
        )

    # =========================================================================
    # 2. 마호가니 하부 에이프런 프레임 + 황동 몰딩 + 중앙 황동 문장 플레이트
    # =========================================================================
    # 본체 에이프런 (베벨 2단: 하단 좁은 스텝 + 상단 주 프레임)
    ir.add_box(0.0, 0.173, 0.0, 1.48, 0.034, 0.80, MAT_MAHOGANY, "mahogany_apron", uv_scale=1.5)
    ir.add_box(0.0, 0.218, 0.0, 1.52, 0.056, 0.83, MAT_MAHOGANY, "mahogany_apron", uv_scale=1.5)
    # 전면 & 좌우 황동 인레이 몰딩 띠
    ir.add_box(0.0, 0.186, +0.418, 1.50, 0.018, 0.016, MAT_BRASS, "brass_apron_trim", uv_scale=3.0)
    for side in (-1.0, 1.0):
        ir.add_box(side * 0.764, 0.186, 0.0, 0.016, 0.018, 0.81, MAT_BRASS, "brass_apron_trim", uv_scale=3.0)
    # 전면 중앙 황동 에스커천(문장 장식)
    ir.add_octa_medallion(0.0, 0.206, 0.421, rx=0.078, ry=0.030, depth=0.018, mat=MAT_BRASS, part="brass_escutcheon", segs=6)

    # =========================================================================
    # 3. 2분할 곡면 버건디 벨벳 좌석 쿠션 (x = ±0.008..±0.635, y = 0.242..0.468)
    # =========================================================================
    # 각 쿠션: X 방향 6개 단면(양끝 라운드 + 중앙 크라운) × YZ 폐곡선 8점(불노즈 전면 + 둥근 상단)
    yz_profile = [
        # (z_norm in [0..1], y_norm in [0..1]) — 반시계 방향 폐루프 (우측 +X에서 봤을 때)
        (0.02, 0.00),  # 0: 뒤 바닥
        (0.92, 0.00),  # 1: 앞 바닥
        (1.00, 0.34),  # 2: 전면 하부 불노즈
        (0.99, 0.74),  # 3: 전면 상부 불노즈 (파이핑 엣지)
        (0.84, 0.96),  # 4: 앞쪽 상단 크라운
        (0.45, 1.00),  # 5: 중앙 최고점 크라운
        (0.06, 0.90),  # 6: 뒤쪽 상단 (등받이 쪽으로 자연스럽게 내려감)
        (0.00, 0.44),  # 7: 뒤 중간
    ]
    z_min_c, z_max_c = -0.220, +0.442
    y_bot_c, y_top_c = 0.242, 0.466

    for cname, x0, x1 in (("cushion_l", -0.635, -0.007), ("cushion_r", +0.007, +0.635)):
        # 5개 X 단면 (양끝 살짝 둥글게 수축 -> 봉제선 볼륨감)
        x_fracs = [0.00, 0.14, 0.50, 0.86, 1.00]
        rings = []
        for xf in x_fracs:
            x_val = x0 + (x1 - x0) * xf
            # 끝단 수축(edge_pinch) + 중앙 크라운 돔(center_puff)
            edge_dist = min(xf, 1.0 - xf)
            pinch = 1.0 if edge_dist > 0.05 else 0.86
            crown_boost = math.sin(xf * math.pi) * 0.024
            ring = []
            for zn, yn in yz_profile:
                # 양끝단에서 높이·깊이를 미세하게 안으로 감아 자연스러운 베벨 쿠션 실루엣 형성
                y_local = y_bot_c + (y_top_c - y_bot_c) * (yn * pinch) + (crown_boost if yn > 0.7 else 0.0)
                z_mid = (z_min_c + z_max_c) * 0.5
                z_local = z_mid + ((z_min_c + (z_max_c - z_min_c) * zn) - z_mid) * (0.96 + 0.04 * pinch)
                ring.append(ir.add_vert(x_val, y_local, z_local))
            rings.append(ring)

        n_prof = len(yz_profile)
        for ix in range(len(rings) - 1):
            r0, r1 = rings[ix], rings[ix + 1]
            u0 = x_fracs[ix] * 1.15
            u1 = x_fracs[ix + 1] * 1.15
            for ip in range(n_prof):
                nip = (ip + 1) % n_prof
                v0 = (ip / n_prof) * 1.6
                v1 = ((ip + 1) / n_prof) * 1.6
                # 외향 법선: +X 진행, YZ 시계/반시계 확인 -> (r0[ip], r1[ip], r1[nip], r0[nip])
                ir.add_quad(
                    r0[ip], r1[ip], r1[nip], r0[nip],
                    MAT_VELVET, cname, smooth=True,
                    uv0=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
                )
        # 좌(-X) / 우(+X) 캡
        rl = rings[0]
        rr = rings[-1]
        for k in range(1, n_prof - 1):
            ir.add_tri(rl[0], rl[k], rl[k + 1], MAT_VELVET, cname, smooth=True, uv_scale=1.8)
            ir.add_tri(rr[0], rr[k + 1], rr[k], MAT_VELVET, cname, smooth=True, uv_scale=1.8)

    # =========================================================================
    # 4. 곡면 카멜백 + 9버튼 다이아몬드 터프팅 버건디 벨벳 등받이
    # =========================================================================
    # 전면 11×5 격자: 9개 깊은 터프팅 딤플(하단 5 + 상단 4) + 다이아몬드 쿠션 볼록
    nx_b, ny_b = 10, 4  # 11x5 정점 -> 40 quads = 80 tris
    tuft_nodes = {
        (1, 1), (3, 1), (5, 1), (7, 1), (9, 1),  # 하단 5버튼
        (2, 3), (4, 3), (6, 3), (8, 3),          # 상단 4버튼
    }
    puff_nodes = {
        (2, 2), (4, 2), (6, 2), (8, 2),
        (3, 2), (5, 2), (7, 2),
        (2, 1), (4, 1), (6, 1), (8, 1),
        (3, 3), (5, 3), (7, 3),
    }

    front_grid = []
    back_grid = []
    tuft_positions = []

    for iy in range(ny_b + 1):
        vf = iy / ny_b
        f_row = []
        b_row = []
        for ix in range(nx_b + 1):
            uf = ix / nx_b
            x = -0.655 + 1.310 * uf
            y_top_inner = camelback_y(x) - 0.036  # 마호가니 크라운 레일 바로 아래 밀착
            y_bot_inner = 0.405
            y = y_bot_inner + (y_top_inner - y_bot_inner) * vf

            # 인체공학적 후방 기울기(~13°) + 요추 곡률 + 좌우 윙 미세 감싸기
            z_base = -0.195 - 0.132 * vf + 0.022 * math.sin(vf * math.pi)
            wing_curve = 0.018 * ((uf - 0.5) * 2.0) ** 2
            z_f = z_base + wing_curve

            if (ix, iy) in tuft_nodes:
                z_f -= 0.056  # 깊은 다이아몬드 버튼 딤플
                tuft_positions.append((x, y, z_f))
            elif (ix, iy) in puff_nodes:
                z_f += 0.028  # 볼록한 다이아몬드 벨벳 쿠션
            elif iy == ny_b:
                z_f -= 0.024  # 상단 베벨 라운드

            # 후면(마호가니 크라운과 이어지는 완만한 등판)
            z_b = -0.375 - 0.055 * vf

            f_row.append(ir.add_vert(x, y, z_f))
            b_row.append(ir.add_vert(x, y, z_b))
        front_grid.append(f_row)
        back_grid.append(b_row)

    # 등받이 전면 (+Z 외향)
    for iy in range(ny_b):
        for ix in range(nx_b):
            u0, u1 = (ix / nx_b) * 2.2, ((ix + 1) / nx_b) * 2.2
            v0, v1 = (iy / ny_b) * 0.9, ((iy + 1) / ny_b) * 0.9
            ir.add_quad(
                front_grid[iy][ix],
                front_grid[iy][ix + 1],
                front_grid[iy + 1][ix + 1],
                front_grid[iy + 1][ix],
                MAT_VELVET,
                "tufted_backrest",
                smooth=True,
                uv0=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
            )

    # 등받이 후면 (-Z 외향, 마호가니 뒷판 — 에이프런 y=0.235까지 밀착 마감)
    rear_bot = [ir.add_vert(-0.655 + 1.310 * (ix / nx_b), 0.235, -0.375) for ix in range(nx_b + 1)]
    for ix in range(0, nx_b, 2):
        ir.add_quad(
            rear_bot[ix + 2],
            rear_bot[ix],
            back_grid[0][ix],
            back_grid[0][ix + 2],
            MAT_MAHOGANY,
            "backrest_rear_panel",
            smooth=False,
            uv_scale=1.4,
        )
    for iy in range(0, ny_b, 2):
        for ix in range(0, nx_b, 2):
            ir.add_quad(
                back_grid[iy][ix + 2],
                back_grid[iy][ix],
                back_grid[iy + 2][ix],
                back_grid[iy + 2][ix + 2],
                MAT_MAHOGANY,
                "backrest_rear_panel",
                smooth=False,
                uv_scale=1.4,
            )

    # 등받이 상단 연결 베벨 & 좌우 마감
    for ix in range(nx_b):
        ir.add_quad(
            front_grid[ny_b][ix],
            front_grid[ny_b][ix + 1],
            back_grid[ny_b][ix + 1],
            back_grid[ny_b][ix],
            MAT_VELVET,
            "tufted_backrest",
            smooth=True,
            uv_scale=1.8,
        )
    for iy in range(ny_b):
        # 좌측(-X) & 우측(+X)
        ir.add_quad(
            back_grid[iy][0],
            front_grid[iy][0],
            front_grid[iy + 1][0],
            back_grid[iy + 1][0],
            MAT_VELVET,
            "tufted_backrest",
            smooth=True,
            uv_scale=1.8,
        )
        ir.add_quad(
            front_grid[iy][nx_b],
            back_grid[iy][nx_b],
            back_grid[iy + 1][nx_b],
            front_grid[iy + 1][nx_b],
            MAT_VELVET,
            "tufted_backrest",
            smooth=True,
            uv_scale=1.8,
        )

    # 9개 터프팅 황동 버튼 (각 딤플 내부에 13° 상향 틸트로 안착)
    for bx, by, bz in tuft_positions:
        ir.add_octa_medallion(
            bx, by, bz + 0.005,
            rx=0.020, ry=0.020, depth=0.015,
            mat=MAT_BRASS, part="tuft_buttons", segs=6, tilt_x_deg=-13.0,
        )

    # =========================================================================
    # 5. 조각된 마호가니 카멜백 크라운 레일 + 후면 지주 + 황동 크라운 장식
    # =========================================================================
    # 카멜백 상단 마호가니 몰딩(정확히 중앙 y=0.900m, 후면 z=-0.450m)
    crown_xs = [-0.710 + (1.420 * i) / 10 for i in range(11)]
    crown_prof = [
        (-0.044, +0.042),
        (-0.008, +0.036),
        (0.000, +0.006),
        (-0.010, -0.032),
        (-0.052, -0.032),
    ]
    crown_rings = []
    for cx in crown_xs:
        yt = camelback_y(cx)
        z_center = -0.418
        crown_rings.append([ir.add_vert(cx, yt + dy, z_center + dz) for dy, dz in crown_prof])

    n_cp = len(crown_prof)
    for ix in range(len(crown_rings) - 1):
        r0, r1 = crown_rings[ix], crown_rings[ix + 1]
        for ip in range(n_cp):
            nip = (ip + 1) % n_cp
            ir.add_quad(r0[ip], r1[ip], r1[nip], r0[nip], MAT_MAHOGANY, "mahogany_crown_rail", smooth=False, uv_scale=1.8)
    for k in range(1, n_cp - 1):
        ir.add_tri(crown_rings[0][0], crown_rings[0][k], crown_rings[0][k + 1], MAT_MAHOGANY, "mahogany_crown_rail", uv_scale=1.8)
        ir.add_tri(crown_rings[-1][0], crown_rings[-1][k + 1], crown_rings[-1][k], MAT_MAHOGANY, "mahogany_crown_rail", uv_scale=1.8)

    # 좌우 후면 마호가니 수직 지주(어깨~에이프런 연결) + 측면 하단 마호가니 사이드 레일
    for side in (-1.0, 1.0):
        px = side * 0.688
        ir.add_box(px, 0.515, -0.410, 0.056, 0.59, 0.068, MAT_MAHOGANY, "mahogany_back_stiles", uv_scale=1.6, omit_bottom=True)
        ir.add_octa_medallion(side * 0.688, 0.798, -0.374, rx=0.028, ry=0.028, depth=0.014, mat=MAT_BRASS, part="brass_crown_ornaments", segs=4)

    # 중앙 상단 황동 크라운 엠블럼
    ir.add_octa_medallion(0.0, 0.876, -0.382, rx=0.088, ry=0.022, depth=0.016, mat=MAT_BRASS, part="brass_crown_ornaments", segs=6)

    # =========================================================================
    # 6. 롤드/스크롤 버건디 벨벳 팔걸이 + 마호가니 전면 스크롤 장식 + 황동 로제트·네일헤드
    # =========================================================================
    # +Z 정면에서 봤을 때 반시계(CCW) 폐곡선: 볼록한 롤드 볼스터(정확히 최외곽 x = ±0.800m)
    arm_profile_right = [
        (0.628, 0.244),  # 0: 안쪽 하단
        (0.752, 0.244),  # 1: 바깥 하단
        (0.778, 0.435),  # 2: 바깥 허리 곡선
        (0.800, 0.552),  # 3: 롤드 볼스터 최외곽 (정확히 x = +0.800!)
        (0.788, 0.635),  # 4: 롤드 상단 외측
        (0.720, 0.674),  # 5: 롤드 상단 정점
        (0.646, 0.652),  # 6: 롤드 상단 내측
        (0.618, 0.578),  # 7: 안쪽 말림 정점
        (0.626, 0.455),  # 8: 안쪽 벽면
    ]
    z_arm_stations = [(-0.378, 0.024), (-0.120, 0.012), (+0.180, 0.002), (+0.406, -0.006)]

    for side, aname in ((-1.0, "arm_velvet_l"), (+1.0, "arm_velvet_r")):
        # 좌측(-1)은 X 반전 후 순서를 뒤집어 +Z 정면 기준 CCW 유지
        prof = [(side * x, y) for (x, y) in arm_profile_right]
        if side < 0:
            prof = list(reversed(prof))
        n_ap = len(prof)

        a_rings = []
        for z_val, y_slope in z_arm_stations:
            z_pinch = 0.985 if z_val > 0.35 else 1.0
            ring = []
            for x_p, y_p in prof:
                y_adj = y_p + (y_slope if y_p > 0.48 else 0.0)
                x_adj = x_p * z_pinch if abs(x_p) > 0.78 else x_p
                ring.append(ir.add_vert(x_adj, y_adj, z_val))
            a_rings.append(ring)

        for iz in range(len(a_rings) - 1):
            r0, r1 = a_rings[iz], a_rings[iz + 1]
            v0 = iz * 0.55
            v1 = (iz + 1) * 0.55
            for ip in range(n_ap):
                nip = (ip + 1) % n_ap
                u0 = (ip / n_ap) * 1.6
                u1 = ((ip + 1) / n_ap) * 1.6
                # prof가 +Z 정면에서 CCW, z0 -> z1이 +Z 방향 -> 외향 법선은 (r0[ip], r0[nip], r1[nip], r1[ip])!
                ir.add_quad(
                    r0[ip], r0[nip], r1[nip], r1[ip],
                    MAT_VELVET, aname, smooth=True,
                    uv0=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
                )

        # 앞(+Z) / 뒤(-Z) 캡 (CCW -> +Z, CW -> -Z)
        rf = a_rings[-1]
        rb = a_rings[0]
        for k in range(1, n_ap - 1):
            ir.add_tri(rf[0], rf[k], rf[k + 1], MAT_VELVET, aname, smooth=False, uv_scale=1.8)
            ir.add_tri(rb[0], rb[k + 1], rb[k], MAT_VELVET, aname, smooth=False, uv_scale=1.8)

        # 곡면 마호가니 전면 팔걸이 스크롤 페이시아 (z = +0.406..+0.440)
        fascia_pts = [
            (0.662, 0.244),
            (0.748, 0.244),
            (0.774, 0.435),
            (0.786, 0.550),
            (0.764, 0.628),
            (0.714, 0.650),
            (0.660, 0.620),
            (0.644, 0.525),
        ]
        fp = [(side * x, y) for (x, y) in fascia_pts]
        if side < 0:
            fp = list(reversed(fp))
        n_fp = len(fp)
        f_back = [ir.add_vert(x, y, 0.404) for (x, y) in fp]
        cx_f = sum(x for x, _ in fp) / n_fp
        cy_f = sum(y for _, y in fp) / n_fp
        f_front = [ir.add_vert(cx_f + (x - cx_f) * 0.88, cy_f + (y - cy_f) * 0.92, 0.440) for (x, y) in fp]

        for ip in range(n_fp):
            nip = (ip + 1) % n_fp
            # 외향 법선: (f_back[ip], f_back[nip], f_front[nip], f_front[ip])!
            ir.add_quad(f_back[ip], f_back[nip], f_front[nip], f_front[ip], MAT_MAHOGANY, "mahogany_arm_fascia", smooth=False, uv_scale=2.0)
        for k in range(1, n_fp - 1):
            ir.add_tri(f_front[0], f_front[k], f_front[k + 1], MAT_MAHOGANY, "mahogany_arm_fascia", smooth=False, uv_scale=2.0)
            ir.add_tri(f_back[0], f_back[k + 1], f_back[k], MAT_MAHOGANY, "mahogany_arm_fascia", smooth=False, uv_scale=2.0)

        # 전면 황동 스크롤 로제트 메달리온 + 3개 황동 네일헤드 스터드 (정확히 z_max <= +0.450!)
        ir.add_octa_medallion(side * 0.714, 0.562, 0.436, rx=0.038, ry=0.038, depth=0.014, mat=MAT_BRASS, part="brass_arm_rosettes", segs=6)
        for sx, sy in ((0.730, 0.445), (0.716, 0.365), (0.704, 0.295)):
            ir.add_octa_medallion(side * sx, sy, 0.438, rx=0.012, ry=0.012, depth=0.010, mat=MAT_BRASS, part="brass_nailheads", segs=4)

    uv1_info = ir.assign_non_overlapping_uv1(margin=0.0035)
    return ir, uv1_info


# =============================================================================
# 순수 Python 정밀 검증 (치수 · 삼각형 예산 · UV0/UV1 · UV1 비겹침 2D 교차 검사)
# =============================================================================

def _tri_2d_area(a, b, c) -> float:
    return 0.5 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))


def _seg_strict_intersect(a, b, c, d, eps=1e-7) -> bool:
    def orient(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    o1 = orient(a, b, c)
    o2 = orient(a, b, d)
    o3 = orient(c, d, a)
    o4 = orient(c, d, b)
    return ((o1 > eps and o2 < -eps) or (o1 < -eps and o2 > eps)) and ((o3 > eps and o4 < -eps) or (o3 < -eps and o4 > eps))


def _pt_strict_in_tri(p, a, b, c, eps=1e-7) -> bool:
    s1 = _tri_2d_area(a, b, p)
    s2 = _tri_2d_area(b, c, p)
    s3 = _tri_2d_area(c, a, p)
    return (s1 > eps and s2 > eps and s3 > eps) or (s1 < -eps and s2 < -eps and s3 < -eps)


def _tris_2d_overlap(t1, t2) -> bool:
    for i in range(3):
        a, b = t1[i], t1[(i + 1) % 3]
        for j in range(3):
            c, d = t2[j], t2[(j + 1) % 3]
            if _seg_strict_intersect(a, b, c, d):
                return True
    for p in t1:
        if _pt_strict_in_tri(p, t2[0], t2[1], t2[2]):
            return True
    for p in t2:
        if _pt_strict_in_tri(p, t1[0], t1[1], t1[2]):
            return True
    # 중심점 포함 검사
    c1 = ((t1[0][0] + t1[1][0] + t1[2][0]) / 3.0, (t1[0][1] + t1[1][1] + t1[2][1]) / 3.0)
    c2 = ((t2[0][0] + t2[1][0] + t2[2][0]) / 3.0, (t2[0][1] + t2[1][1] + t2[2][1]) / 3.0)
    return _pt_strict_in_tri(c1, t2[0], t2[1], t2[2]) or _pt_strict_in_tri(c2, t1[0], t1[1], t1[2])


def validate_sofa_ir(ir: SofaMeshIR, uv1_info: dict) -> tuple[list[str], dict]:
    errors: list[str] = []

    xs = [v[0] for v in ir.verts]
    ys = [v[1] for v in ir.verts]
    zs = [v[2] for v in ir.verts]
    size_x = max(xs) - min(xs)
    size_y = max(ys) - min(ys)
    size_z = max(zs) - min(zs)
    cx = (min(xs) + max(xs)) * 0.5
    cz = (min(zs) + max(zs)) * 0.5

    # 1) 치수 검증 (±2%)
    for axis, val, target in (("X", size_x, 1.60), ("Y", size_y, 0.90), ("Z", size_z, 0.90)):
        if abs(val - target) / target > 0.02:
            errors.append(f"크기 {axis}={val:.4f}m (목표 {target:.2f}m ±2% 초과)")
    if abs(min(ys)) > 0.002:
        errors.append(f"최소 Y={min(ys):.4f}m (0.000m이어야 함)")
    if math.hypot(cx, cz) > 0.01:
        errors.append(f"바닥 중심 오프셋 ({cx:.4f}, {cz:.4f}) > 0.01m")

    # 2) 삼각형 수 및 파트/재질별 집계
    total_tris = 0
    tris_by_mat = {name: 0 for name in MAT_NAMES}
    tris_by_part: dict[str, int] = {}
    uv1_tris_with_bbox = []
    uv1_out_of_bounds = 0
    uv0_missing = 0

    for f_idx, f in enumerate(ir.faces):
        n = len(f["verts"])
        nt = n - 2
        total_tris += nt
        mname = MAT_NAMES[f["mat"]]
        tris_by_mat[mname] += nt
        tris_by_part[f["part"]] = tris_by_part.get(f["part"], 0) + nt

        if len(f["uv0"]) != n:
            uv0_missing += 1
        for u, v in f["uv1"]:
            if u < -1e-6 or u > 1.0 + 1e-6 or v < -1e-6 or v > 1.0 + 1e-6:
                uv1_out_of_bounds += 1

        # 면 단위 패치별 삼각형 수집 (같은 면 내부 분할은 인접 공유이므로 타 면과의 겹침을 전수 검사)
        uv1 = f["uv1"]
        for k in range(1, n - 1):
            tri = (uv1[0], uv1[k], uv1[k + 1])
            bu0 = min(tri[0][0], tri[1][0], tri[2][0])
            bu1 = max(tri[0][0], tri[1][0], tri[2][0])
            bv0 = min(tri[0][1], tri[1][1], tri[2][1])
            bv1 = max(tri[0][1], tri[1][1], tri[2][1])
            uv1_tris_with_bbox.append((f_idx, bu0, bu1, bv0, bv1, tri))

    if total_tris > 1400:
        errors.append(f"삼각형 예산 초과: {total_tris} > 1,400 tris")
    if uv0_missing > 0:
        errors.append(f"UV0 누락 면: {uv0_missing}")
    if uv1_out_of_bounds > 0:
        errors.append(f"UV1 [0,1] 범위 이탈 정점: {uv1_out_of_bounds}")

    # 3) UV1 비겹침 2D 전수 교차 검사 (서로 다른 패치 간)
    uv1_overlaps = 0
    cnt = len(uv1_tris_with_bbox)
    for i in range(cnt):
        fi, a0, a1, b0, b1, t1 = uv1_tris_with_bbox[i]
        for j in range(i + 1, cnt):
            fj, c0, c1, d0, d1, t2 = uv1_tris_with_bbox[j]
            if fi == fj:
                continue
            if a1 <= c0 or c1 <= a0 or b1 <= d0 or d1 <= b0:
                continue
            if _tris_2d_overlap(t1, t2):
                uv1_overlaps += 1

    if uv1_overlaps > 0:
        errors.append(f"UV1 라이트맵 겹침 삼각형 쌍 발견: {uv1_overlaps}")

    # 4) 닫힌 파트별 부호 부피(Signed Volume > 0) 검사로 외향 와인딩 보증
    closed_parts = ("arm_velvet_l", "arm_velvet_r", "cushion_l", "cushion_r", "mahogany_crown_rail", "mahogany_arm_fascia", "mahogany_apron")
    part_volumes: dict[str, float] = {p: 0.0 for p in closed_parts}
    for f in ir.faces:
        pname = f["part"]
        if pname not in part_volumes:
            continue
        idxs = f["verts"]
        v0 = ir.verts[idxs[0]]
        for k in range(1, len(idxs) - 1):
            v1 = ir.verts[idxs[k]]
            v2 = ir.verts[idxs[k + 1]]
            part_volumes[pname] += v_dot(v0, v_cross(v1, v2)) / 6.0
    inverted_parts = [p for p, vol in part_volumes.items() if vol <= 0.0]
    if inverted_parts:
        errors.append(f"법선 반전(음의 부피) 닫힌 파트 발견: {inverted_parts}")

    report = {
        "asset_id": "prop_velvet_sofa_trial",
        "final": False,
        "trial": True,
        "bbox_m": {
            "size_xyz": [round(size_x, 4), round(size_y, 4), round(size_z, 4)],
            "min_xyz": [round(min(xs), 4), round(min(ys), 4), round(min(zs), 4)],
            "max_xyz": [round(max(xs), 4), round(max(ys), 4), round(max(zs), 4)],
            "center_xz": [round(cx, 4), round(cz, 4)],
        },
        "vertices": len(ir.verts),
        "faces": len(ir.faces),
        "triangles": total_tris,
        "triangle_budget": 1400,
        "budget_headroom": 1400 - total_tris,
        "triangles_by_material": tris_by_mat,
        "triangles_by_part": tris_by_part,
        "outward_winding_verified": len(inverted_parts) == 0,
        "uv0_present": uv0_missing == 0,
        "uv1_lightmap": {
            **uv1_info,
            "out_of_bounds_verts": uv1_out_of_bounds,
            "overlapping_tri_pairs": uv1_overlaps,
        },
    }
    return errors, report


def export_preview_json(ir: SofaMeshIR, report: dict, out_path: Path) -> None:
    """Three.js 시험 뷰어(preview_velvet_sofa_trial.html)용 동일 지오메트리 JSON 내보내기."""
    # 삼각형화된 비공유 버퍼를 재질별로 묶어 내보냄 (정확히 동일한 정점·UV0·UV1·스무딩)
    by_mat = {m: {"positions": [], "uv0": [], "uv1": [], "smooth": []} for m in range(len(MAT_NAMES))}
    for f in ir.faces:
        idxs = f["verts"]
        uv0 = f["uv0"]
        uv1 = f["uv1"]
        bucket = by_mat[f["mat"]]
        for k in range(1, len(idxs) - 1):
            for idx_local in (0, k, k + 1):
                p = ir.verts[idxs[idx_local]]
                bucket["positions"].extend([round(p[0], 5), round(p[1], 5), round(p[2], 5)])
                bucket["uv0"].extend([round(uv0[idx_local][0], 5), round(uv0[idx_local][1], 5)])
                bucket["uv1"].extend([round(uv1[idx_local][0], 5), round(uv1[idx_local][1], 5)])
            bucket["smooth"].append(1 if f["smooth"] else 0)

    payload = {
        "meta": report,
        "materials": MAT_NAMES,
        "groups": {MAT_NAMES[m]: by_mat[m] for m in range(len(MAT_NAMES))},
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    print(f"[OK] Preview geometry JSON saved: {out_path} ({out_path.stat().st_size // 1024} KB)")


# =============================================================================
# Blender (bpy) GLB 내보내기 — Windows / Linux 공식 Blender CLI 전용
# =============================================================================

def _run_blender_export(ir: SofaMeshIR, out_glb: Path, tex_dir: Path) -> None:
    import bpy
    import bmesh
    from mathutils import Matrix

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0

    # 게임 좌표(x, y, z) -> Blender(x, -z, y) (det=+1, 와인딩 유지)
    G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))

    def load_img(fname: str, colorspace: str = "sRGB"):
        p = tex_dir / fname
        if not p.exists():
            return None
        img = bpy.data.images.load(str(p.resolve()))
        try:
            img.colorspace_settings.name = colorspace
        except Exception:
            pass
        return img

    def wire_tex(nodes, links, fname: str, dst_input, colorspace: str = "sRGB", closest: bool = True, as_normal: bool = False):
        img = load_img(fname, colorspace)
        if img is None:
            return
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        if closest:
            tex.interpolation = "Closest"  # HD-2D 픽셀 질감 유지
        if as_normal:
            nmap = nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 0.65
            links.new(tex.outputs["Color"], nmap.inputs["Color"])
            links.new(nmap.outputs["Normal"], dst_input)
        else:
            links.new(tex.outputs["Color"], dst_input)

    def make_material(name: str, base_rgba, rough: float, metal: float, tex_cfg: dict, sheen: float = 0.0):
        mt = bpy.data.materials.new(name=name)
        mt.use_nodes = True
        mt.use_backface_culling = True
        nt = mt.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = base_rgba
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if sheen > 0.0 and "Sheen Weight" in bsdf.inputs:
            bsdf.inputs["Sheen Weight"].default_value = sheen
            if "Sheen Roughness" in bsdf.inputs:
                bsdf.inputs["Sheen Roughness"].default_value = 0.45
            if "Sheen Tint" in bsdf.inputs:
                st_in = bsdf.inputs["Sheen Tint"]
                if hasattr(st_in.default_value, "__len__") and len(st_in.default_value) == 4:
                    st_in.default_value = (0.66, 0.16, 0.24, 1.0)
                else:
                    st_in.default_value = 0.5

        if "albedo" in tex_cfg:
            wire_tex(nt.nodes, nt.links, tex_cfg["albedo"], bsdf.inputs["Base Color"], "sRGB", closest=True)
        if "roughness" in tex_cfg:
            wire_tex(nt.nodes, nt.links, tex_cfg["roughness"], bsdf.inputs["Roughness"], "Non-Color", closest=True)
        if "metalness" in tex_cfg:
            wire_tex(nt.nodes, nt.links, tex_cfg["metalness"], bsdf.inputs["Metallic"], "Non-Color", closest=True)
        if "normal" in tex_cfg:
            wire_tex(nt.nodes, nt.links, tex_cfg["normal"], bsdf.inputs["Normal"], "Non-Color", closest=True, as_normal=True)
        return mt

    mats = [
        make_material(
            "mat_velvet", (0.147, 0.013, 0.024, 1.0), 0.88, 0.0,
            {"albedo": "velvet_burgundy_albedo.png", "roughness": "velvet_burgundy_roughness.png", "normal": "velvet_burgundy_normal.png"},
            sheen=0.85,
        ),
        make_material(
            "mat_mahogany", (0.068, 0.023, 0.009, 1.0), 0.38, 0.0,
            {"albedo": "mahogany_wood_albedo.png", "roughness": "mahogany_wood_roughness.png", "normal": "mahogany_wood_normal.png"},
        ),
        make_material(
            "mat_brass", (0.479, 0.254, 0.048, 1.0), 0.28, 0.90,
            {"albedo": "brass_antique_albedo.png", "roughness": "brass_antique_roughness.png", "metalness": "brass_antique_metalness.png"},
        ),
    ]

    bm = bmesh.new()
    uv0_layer = bm.loops.layers.uv.new("UVMap")
    uv1_layer = bm.loops.layers.uv.new("UVMap_Lightmap")

    bverts = [bm.verts.new(v) for v in ir.verts]
    bm.verts.ensure_lookup_table()

    for f in ir.faces:
        vs = [bverts[i] for i in f["verts"]]
        try:
            bf = bm.faces.new(vs)
        except ValueError:
            continue
        bf.material_index = f["mat"]
        bf.smooth = f["smooth"]
        for loop, uv0, uv1 in zip(bf.loops, f["uv0"], f["uv1"]):
            loop[uv0_layer].uv = uv0
            loop[uv1_layer].uv = uv1

    # 게임 Y-up -> Blender Z-up 변환 (명시적 외향 와인딩 유지)
    bmesh.ops.transform(bm, matrix=G2B, verts=bm.verts)

    mesh = bpy.data.meshes.new("prop_sofa")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("prop_sofa", mesh)
    for mt in mats:
        obj.data.materials.append(mt)
    obj["trial"] = True
    obj["final"] = False
    obj["module_slot"] = "prop_velvet_sofa"
    bpy.context.scene.collection.objects.link(obj)

    out_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_yup=True,
        export_extras=True,
        export_apply=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"[OK] Exported trial GLB: {out_glb}")


def parse_args():
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    ap = argparse.ArgumentParser(description="고급 벨벳 소파(prop_sofa) 시험 제작·검증 스크립트")
    ap.add_argument("--out", type=Path, default=Path("assets/train/trial/prop_velvet_sofa/prop_velvet_sofa_trial.glb"))
    ap.add_argument("--tex-dir", type=Path, default=Path("assets/train/trial/prop_velvet_sofa/tex"))
    ap.add_argument("--validate-only", action="store_true", help="Blender 없이 치수·삼각형·UV0/UV1 비겹침 검증만 수행")
    ap.add_argument("--export-preview-json", type=Path, default=None, help="Three.js 시험 뷰어용 메시 JSON 출력 경로")
    return ap.parse_args(argv)


def main():
    args = parse_args()
    ir, uv1_info = build_velvet_sofa_ir()
    errors, report = validate_sofa_ir(ir, uv1_info)

    print("=== 고급 벨벳 소파 시험 제작 검증 (prop_velvet_sofa_trial) ===")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    for e in errors:
        print("오류:", e)

    if errors:
        sys.exit(1)

    if args.export_preview_json:
        export_preview_json(ir, report, args.export_preview_json)

    if args.validate_only:
        print("결과: 치수·예산·UV0/UV1 비겹침 검증 통과 (Blender 미실행 — GLB 미생성)")
        return

    try:
        import bpy  # noqa: F401
    except ImportError:
        print(
            "안내: bpy 모듈이 없어 GLB를 생성할 수 없습니다. 공식 Blender에서 실행하세요:\n"
            f"  blender --background --python train/tools/blender/trial/build_velvet_sofa_trial.py -- --out {args.out} --tex-dir {args.tex_dir}",
            file=sys.stderr,
        )
        sys.exit(2)

    _run_blender_export(ir, args.out, args.tex_dir)


if __name__ == "__main__":
    main()
