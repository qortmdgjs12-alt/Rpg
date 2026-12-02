# v4.6.0 대장간 에셋 출처

## 1. Blender 로 직접 제작한 모델 — `models/smithy_v460.glb`

외부 모델을 가져오지 않았다. 형상은 모두 이 저장소의 스크립트(`hd2d/tools/blender/`, Blender `bpy` 헤드리스)로 만든 **자체 제작**이며 저장소 라이선스를 따른다. 재질은 GLB 안의 이름(`wood_beam`, `iron`, `steel`…)만 갖고, 실제 재질·텍스처는 게임 쪽 공용 라이브러리(`hd2d/js/smithy-kit.js`)가 이름으로 교체한다.

제작 목록: 화로(내화벽돌 화덕·돌 아치 재받이·리벳 쇠 후드·숯 더미·도구 걸이) · 모루+통나무 받침 · 풀무(가죽 주름, 움직이는 몸통) · 쇠테 목재 담금질 수조 · 작업대(바이스·도구 걸이·미완성 검·도면) · 숫돌(회전 바퀴) · 선반 2종(내용물 다름) · 갑옷 거치대 2종(완성/수리 중) · 무기 진열벽(방패·검·창·도끼) · 주문 카운터(장부·저울·동전 접시) · 대기 벤치 · 통 3종 · 상자 3종 · 장작 더미 · 숯 자루 · 석탄통 · 늑대 가죽 · 창(납 격자) · 간판 · 달과 늑대 배너 · 도구판 · 약초 · 가새 버팀대 · 쇠조각·주괴·쇠막대.

## 2. 재질 텍스처 — `tex/` (Poly Haven, **CC0 1.0**)

원본 1k 자료를 받은 날: 2026-12-02. 라이선스: https://polyhaven.com/license (상업적 이용·수정·재배포 허용, 출처 표기 의무 없음 — 기록해 둠).
가공(`hd2d/tools/make_smithy_textures.py`): 확산 512 px · 노멀 512 px(부드러운 면 256) · ARM 256 px WebP 로 줄이고, 채널별 평균색을 대장간 팔레트로 이동하고 대비·채도·그림자를 조정했다(단순 필터가 아니라 팔레트 기준 보정). 포스터라이즈나 512 px 일괄 축소는 적용하지 않았다.

| 파일 | 원본 | 제작자 | 출처 |
|---|---|---|---|
| `wood_beam_*` | Old Planks 02 | Rob Tuytel | https://polyhaven.com/a/old_planks_02 |
| `wood_furn_*` | Brown Planks 09 | Rob Tuytel | https://polyhaven.com/a/brown_planks_09 |
| `bark_*` | Bark Brown 01 | Rob Tuytel | https://polyhaven.com/a/bark_brown_01 |
| `iron_*` | Metal Plate 02 | Rob Tuytel | https://polyhaven.com/a/metal_plate_02 |
| `leather_*` | Brown Leather | Rob Tuytel | https://polyhaven.com/a/brown_leather |
| `burlap_*` | Hessian 230 | colormass, Rico Cilliers | https://polyhaven.com/a/hessian_230 |
| `cloth_*` | Rough Linen (회색조) | colormass, Rico Cilliers | https://polyhaven.com/a/rough_linen |
| `firebrick_*` | Yellow Brick | Rob Tuytel | https://polyhaven.com/a/yellow_brick |
| `sand_*` | Yellow Plaster | Rob Tuytel | https://polyhaven.com/a/yellow_plaster |
| `coal_*` | Burned Ground 01 | Rob Tuytel | https://polyhaven.com/a/burned_ground_01 |
| `steel_*`, `endgrain_diff`, `coal_hot_emi` | 직접 생성 (절차 생성) | — | `make_smithy_textures.py` |

## 3. 계속 쓰는 v4.5.1 자료 (CC0, Poly Haven)

`../v451/CREDITS.md` 참조. v4.6.0 에서 계속 로드하는 모델: `antique_estoc`, `ornate_war_hammer`, `sledgehammer_01`, `hatchet`, `lantern_chandelier_01`, `wooden_lantern_01`, `wooden_stool_01`, `wooden_bucket_01`, 벽·바닥 PBR(`rustic_stone_wall`, `cobblestone_floor_08`).
더는 로드하지 않는(파일은 보존) v4.5.1 자료: `woodentable_03`, `wooden_display_shelves_01`, `wine_barrel_01`, `wooden_crate_02`, `pliers`, `cross_pein_hammer`, `wooden_axe`, `wooden_handle_saber`, `kite_shield`, `castle_brick_02_red`, `weathered_brown_planks` (Blender 소품으로 대체).

## 4. 검토했지만 쓰지 않은 외부 에셋 (라이선스·다운로드 사유)

| 에셋 | 판정 | 사유 |
|---|---|---|
| Sketchfab 모델 일체 (Blacksmith Anvil, Old Grindstone, Blacksmithing tools., Medieval Props Minipack 5, 4-Tier Wooden Shelf, Knight armor) | **미사용** | CC-BY 이지만 Sketchfab 다운로드는 로그인 필요 + 이 환경의 네트워크 정책이 `sketchfab.com` 을 막는다. 인증을 우회하지 않고 같은 용도의 모델을 Blender 로 직접 제작했다. |
| Quaternius Fantasy Props MegaKit / Modular Weapons Pack (CC0) | **미사용** | 이 환경에서 `quaternius.com` 접근 불가. 필요하면 허용 후 선반 소품 보강 가능(후속). |
| The Emberforge Blacksmith (Cheriat) | **스타일 참고만** | 원본 파일 재배포 금지 조항 → 공개 저장소에 넣지 않음. |
| ambientCG (Bricks083, Wood049, Leather026, Plaster001) | **미사용** | 접근 불가. 같은 용도의 Poly Haven CC0 로 대체. |
