# 달그림자 숲 v2 에셋 출처

## 직접 제작
- `forest-kit-v2.glb`, `forest-terrain-v2-creek.glb`, `layout-creek-v2-extra.json`, `preview-v2/` — 이 저장소의 스크립트(`hd2d/tools/blender/`, Blender `bpy` 헤드리스)로 만든 자체 제작물이다(저장소 라이선스).
- 잎 카드 아틀라스(`tex/leaf_atlas.webp`), 자작 껍질(`birch_diff`), 물 잔물결 노멀(`water_nor`), 거품(`foam_diff`)은 `hd2d/tools/make_moonshade_textures.py` 가 절차 생성한다(외부 이미지를 쓰지 않음).
- v3(v4.8.2): 폭포 물줄기 `tex/falls_diff.webp` 도 같은 스크립트가 절차 생성한다(256×512 RGBA). `rock_lichen_*` 는 이제 v3 유적·제단·신전 재질(`ruin`)에 쓰며 채도를 낮춰 다시 보정했다.

## Poly Haven — CC0 1.0 (받은 날 2026-12-02, https://polyhaven.com/license)
1k 원본을 달빛 팔레트로 보정하고(채널별 평균색 이동·대비·채도), 확산 512 · 노멀 512/256 WebP 로 줄였다. 포스터라이즈/일괄 필터 아님.

| 파일 | 원본 | 제작자 | 출처 |
|---|---|---|---|
| `grass_*` | Forest Leaves 02 | Rob Tuytel | https://polyhaven.com/a/forest_leaves_02 |
| `soil_*` | Forest Ground 04 | Rob Tuytel, Rico Cilliers | https://polyhaven.com/a/forest_ground_04 |
| `path_*` | Brown Mud Dry | Rob Tuytel | https://polyhaven.com/a/brown_mud_dry |
| `litter_*` | Forest Leaves 03 | Rob Tuytel, Dimitrios Savva | https://polyhaven.com/a/forest_leaves_03 |
| `gravel_*` | River Small Rocks | Rob Tuytel, Rico Cilliers | https://polyhaven.com/a/river_small_rocks |
| `rock_*` | Quarry Wall | Dimitrios Savva | https://polyhaven.com/a/quarry_wall |
| `rock_moss_*` | Mossy Rock | Rob Tuytel | https://polyhaven.com/a/mossy_rock |
| `rock_lichen_*` | Lichen Rock | Rico Cilliers | https://polyhaven.com/a/lichen_rock |
| `bark_oak_*` | Bark Brown 02 | Rob Tuytel | https://polyhaven.com/a/bark_brown_02 |
| `bark_heart_*` | Bark Willow | Dario Barresi, Dimitrios Savva | https://polyhaven.com/a/bark_willow |
| `bark_pine_*` | Pine Bark | Dimitrios Savva | https://polyhaven.com/a/pine_bark |

다리 목재·밧줄·통나무 단면은 대장간용 `assets/hd2d/v460/tex/` 를 재사용한다(`../v460/CREDITS.md`). 모두 CC0 이며 출처 표기 의무는 없지만 기록해 둔다.
`rock_moss_*` 는 현재 GLB 에서 쓰지 않는 예비 세트다(다른 구역용). `rock_lichen_*` 는 v3 키트(`forest-kit-v3.glb`)가 쓴다.
