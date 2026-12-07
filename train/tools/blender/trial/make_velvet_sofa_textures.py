#!/usr/bin/env python3
"""Night Express 고품질 3D 에셋 시험 제작 — 고급 벨벳 소파(prop_sofa) HD-2D 픽셀 PBR 텍스처 생성기.

규격 근거: train/specs/LOUNGE_CAR_SPEC.md §5
- mat_velvet    : 512x512 타일 (깊은 버건디 #6b1d2a 중심, 세로 기모 결, Bayer 4x4 픽셀 디더)
- mat_mahogany  : 512x512 타일 (고급 마호가니 #4a2a18 중심, 곧고 섬세한 나뭇결, 세틴 광택)
- mat_brass     : 256x256 타일 (고색 황동 #b88a3e 중심, 브러시드 메탈 결 + 미세 파티나)

실행:
  python3 train/tools/blender/trial/make_velvet_sofa_textures.py --out-dir assets/train/trial/prop_velvet_sofa/tex
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
from PIL import Image

BAYER4 = (
    (0, 8, 2, 10),
    (12, 4, 14, 6),
    (3, 11, 1, 9),
    (15, 7, 13, 5),
)


def hash2(ix: int, iy: int, seed: int) -> float:
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def tile_value_noise(u: float, v: float, period_x: int, period_y: int, seed: int) -> float:
    x = (u % 1.0) * period_x
    y = (v % 1.0) * period_y
    x0 = int(math.floor(x)) % period_x
    y0 = int(math.floor(y)) % period_y
    x1 = (x0 + 1) % period_x
    y1 = (y0 + 1) % period_y
    fx = x - math.floor(x)
    fy = y - math.floor(y)
    sx = fx * fx * (3.0 - 2.0 * fx)
    sy = fy * fy * (3.0 - 2.0 * fy)
    a = hash2(x0, y0, seed)
    b = hash2(x1, y0, seed)
    c = hash2(x0, y1, seed)
    d = hash2(x1, y1, seed)
    return (a * (1.0 - sx) + b * sx) * (1.0 - sy) + (c * (1.0 - sx) + d * sx) * sy


def clamp_byte(v: float) -> int:
    return max(0, min(255, int(round(v))))


def height_to_normal_image(heights: list[list[float]], strength: float) -> Image.Image:
    h = len(heights)
    w = len(heights[0])
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        ym = (y - 1) % h
        yp = (y + 1) % h
        for x in range(w):
            xm = (x - 1) % w
            xp = (x + 1) % w
            dx = (heights[y][xp] - heights[y][xm]) * strength
            dy = (heights[yp][x] - heights[ym][x]) * strength
            nx, ny, nz = -dx, -dy, 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            px[x, y] = (
                clamp_byte((nx * inv * 0.5 + 0.5) * 255.0),
                clamp_byte((ny * inv * 0.5 + 0.5) * 255.0),
                clamp_byte((nz * inv * 0.5 + 0.5) * 255.0),
            )
    return img


def quantize_palette(val: float, x: int, y: int, palette: list[tuple[int, int, int]], dither_amt: float = 0.20) -> tuple[int, int, int]:
    b = (BAYER4[y & 3][x & 3] / 15.0) - 0.5
    t = max(0.0, min(0.9999, val + b * dither_amt))
    scaled = t * (len(palette) - 1)
    idx = int(round(scaled))
    return palette[max(0, min(len(palette) - 1, idx))]


def build_velvet_maps(out_dir: Path) -> None:
    gw, gh = 256, 256
    # 깊은 와인·버건디 벨벳 팔레트 (조명 아래서 주황·산호색으로 뜨지 않도록 깊은 크림슨-와인 유지)
    palette = [
        (44, 8, 16),    # 깊은 주름 암부
        (60, 12, 23),   # 어두운 와인
        (78, 17, 30),   # 중암 버건디
        (96, 22, 37),   # 깊은 버건디 중심
        (110, 29, 44),  # 사양 기준 #6b1d2a 인접
        (126, 38, 54),  # 미세 기모 하이라이트
    ]

    alb = Image.new("RGB", (gw, gh))
    rgh = Image.new("L", (gw, gh))
    alb_px = alb.load()
    rgh_px = rgh.load()
    heights = [[0.0] * gw for _ in range(gh)]

    for y in range(gh):
        v = y / gh
        for x in range(gw):
            u = x / gw
            nap_broad = tile_value_noise(u, v, 6, 4, 11)
            nap_streak = tile_value_noise(u, v, 40, 10, 23)
            weave_fine = tile_value_noise(u, v, 128, 128, 37)
            cross_thread = 0.5 + 0.5 * math.sin(u * 128.0 * math.pi) * math.sin(v * 128.0 * math.pi)
            h_val = 0.44 * nap_broad + 0.28 * nap_streak + 0.18 * weave_fine + 0.10 * cross_thread
            heights[y][x] = h_val

            alb_px[x, y] = quantize_palette(h_val, x, y, palette, dither_amt=0.18)
            r_val = 0.94 - h_val * 0.12
            rgh_px[x, y] = clamp_byte(r_val * 255.0)

    nrm = height_to_normal_image(heights, strength=1.45)

    alb.resize((512, 512), Image.Resampling.NEAREST).save(out_dir / "velvet_burgundy_albedo.png")
    rgh.resize((512, 512), Image.Resampling.NEAREST).save(out_dir / "velvet_burgundy_roughness.png")
    nrm.resize((512, 512), Image.Resampling.NEAREST).save(out_dir / "velvet_burgundy_normal.png")


def build_mahogany_maps(out_dir: Path) -> None:
    gw, gh = 256, 256
    # 클래식 프렌치 폴리시 마호가니 (#4a2a18 중심, 얼룩말 무늬 제거 -> 곧고 고급스러운 세밀 결)
    palette = [
        (38, 19, 11),   # 어두운 결선
        (52, 27, 16),   # 깊은 마호가니
        (64, 34, 20),   # 중암 마호가니
        (76, 42, 24),   # 사양 중심 #4a2a18
        (90, 51, 30),   # 따뜻한 호두/마호가니 하이라이트
        (102, 59, 36),  # 세틴 결 상단 톤
    ]

    alb = Image.new("RGB", (gw, gh))
    rgh = Image.new("L", (gw, gh))
    alb_px = alb.load()
    rgh_px = rgh.load()
    heights = [[0.0] * gw for _ in range(gh)]

    for y in range(gh):
        v = y / gh
        for x in range(gw):
            u = x / gw
            # 가로로 긴 곧은 나뭇결 + 아주 미세한 워프(얼룩말 패턴 방지)
            gentle_warp = tile_value_noise(u, v, 2, 4, 101) * 0.08
            grain_long = tile_value_noise(u, v + gentle_warp, 4, 48, 113)
            grain_fine = tile_value_noise(u, v + gentle_warp * 0.5, 16, 128, 127)
            pores = tile_value_noise(u, v, 64, 16, 139)
            h_val = 0.48 * grain_long + 0.34 * grain_fine + 0.18 * pores
            heights[y][x] = h_val

            alb_px[x, y] = quantize_palette(h_val, x, y, palette, dither_amt=0.16)
            # 세틴 래커 마감: 거칠기 0.34 ~ 0.48
            r_val = 0.48 - h_val * 0.14
            rgh_px[x, y] = clamp_byte(r_val * 255.0)

    nrm = height_to_normal_image(heights, strength=1.2)

    alb.resize((512, 512), Image.Resampling.NEAREST).save(out_dir / "mahogany_wood_albedo.png")
    rgh.resize((512, 512), Image.Resampling.NEAREST).save(out_dir / "mahogany_wood_roughness.png")
    nrm.resize((512, 512), Image.Resampling.NEAREST).save(out_dir / "mahogany_wood_normal.png")


def build_brass_maps(out_dir: Path) -> None:
    gw, gh = 128, 128
    palette = [
        (134, 94, 38),
        (160, 118, 50),
        (184, 138, 62),  # 사양 중심 #b88a3e
        (208, 164, 84),
        (230, 190, 110),
    ]

    alb = Image.new("RGB", (gw, gh))
    rgh = Image.new("L", (gw, gh))
    met = Image.new("L", (gw, gh))
    alb_px = alb.load()
    rgh_px = rgh.load()
    met_px = met.load()

    for y in range(gh):
        v = y / gh
        for x in range(gw):
            u = x / gw
            brush = tile_value_noise(u, v, 8, 64, 211)
            patina = tile_value_noise(u, v, 6, 6, 223)
            grain = tile_value_noise(u, v, 32, 32, 239)
            val = 0.48 * brush + 0.34 * patina + 0.18 * grain

            alb_px[x, y] = quantize_palette(val, x, y, palette, dither_amt=0.14)
            rgh_px[x, y] = clamp_byte((0.36 - val * 0.14) * 255.0)
            met_px[x, y] = clamp_byte((0.86 + val * 0.10) * 255.0)

    alb.resize((256, 256), Image.Resampling.NEAREST).save(out_dir / "brass_antique_albedo.png")
    rgh.resize((256, 256), Image.Resampling.NEAREST).save(out_dir / "brass_antique_roughness.png")
    met.resize((256, 256), Image.Resampling.NEAREST).save(out_dir / "brass_antique_metalness.png")


def main() -> None:
    ap = argparse.ArgumentParser(description="고급 벨벳 소파 HD-2D 픽셀 PBR 텍스처 생성")
    ap.add_argument("--out-dir", type=Path, default=Path("assets/train/trial/prop_velvet_sofa/tex"))
    args = ap.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)
    build_velvet_maps(args.out_dir)
    build_mahogany_maps(args.out_dir)
    build_brass_maps(args.out_dir)
    print(f"[OK] Generated 9 HD-2D pixel PBR textures in {args.out_dir}")


if __name__ == "__main__":
    main()
