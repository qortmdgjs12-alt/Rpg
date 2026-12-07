"""Night Express 라운지 객차 독립 모듈 패키지 (Blender bpy 공용).

향후 Batch 2 고품질 제작 시 블록아웃 프록시를 개별 모듈 단위로 교체할 수 있도록
5대 핵심 에셋군을 독립 모듈로 분리한다:
  1. kit_window_frame      — 창틀·창유리
  2. kit_wall_panel        — 벽면 패널(징두리+다마스크, 절개벽)
  3. kit_ceiling_molding   — 아치형 천장·베이 립·코니스 몰딩
  4. prop_velvet_sofa      — 벨벳 소파·안락의자·오토만
  5. prop_brass_chandelier — 황동 샹들리에·바 펜던트·벽등
"""

import math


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
