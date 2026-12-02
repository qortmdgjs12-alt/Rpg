# v4.5.1 대장간 외부 에셋 출처

모든 항목은 [Poly Haven](https://polyhaven.com) 에서 받은 **CC0 1.0 (퍼블릭 도메인)** 자료다. 상업적 이용·수정·재배포가 허용되며 출처 표기 의무는 없지만 기록해 둔다. 라이선스: https://polyhaven.com/license (받은 날: 2026-12-02)

가공: 모델은 1k glTF 를 `@gltf-transform/cli optimize`(메시 단순화 비율 0.12~0.5, 텍스처 512px WebP, GLB 묶음)로 줄였다. 텍스처는 1k JPG 를 albedo·normal 1024px, ARM 512px WebP 로 변환했다. 형태·UV·재질 구성은 바꾸지 않았다. `lantern_chandelier_01` 의 유리(KHR_materials_transmission)는 모바일 비용 때문에 로딩 시 반투명 재질로 바꾼다.

| 파일 | 원본 이름 | 종류 | 제작자 | 원본 폴리곤 | 출처 |
|---|---|---|---|---|---|
| `tex/rustic_stone_wall_{diff,nor,arm}.webp` | Rustic Stone Wall | PBR 텍스처 | Dimitrios Savva | — | https://polyhaven.com/a/rustic_stone_wall |
| `tex/cobblestone_floor_08_{diff,nor,arm}.webp` | Cobblestone Floor 08 | PBR 텍스처 | Rob Tuytel | — | https://polyhaven.com/a/cobblestone_floor_08 |
| `tex/castle_brick_02_red_{diff,nor,arm}.webp` | Castle Brick 02 Red | PBR 텍스처 | Rob Tuytel | — | https://polyhaven.com/a/castle_brick_02_red |
| `tex/weathered_brown_planks_{diff,nor,arm}.webp` | Weathered Brown Planks | PBR 텍스처 | Dimitrios Savva, Rico Cilliers | — | https://polyhaven.com/a/weathered_brown_planks |
| `models/cross_pein_hammer.glb` | Cross Pein Hammer | 모델 | Tics | 2124 | https://polyhaven.com/a/cross_pein_hammer |
| `models/sledgehammer_01.glb` | Sledgehammer 01 | 모델 | Dylan Guzman | 2596 | https://polyhaven.com/a/sledgehammer_01 |
| `models/wooden_handle_saber.glb` | Wooden Handle Saber | 모델 | Ulan Cabanilla | 4031 | https://polyhaven.com/a/wooden_handle_saber |
| `models/antique_estoc.glb` | Antique Estoc | 모델 | James Ray Cock, Ulan Cabanilla | 8246 | https://polyhaven.com/a/antique_estoc |
| `models/ornate_war_hammer.glb` | Ornate War Hammer | 모델 | James Ray Cock, Ulan Cabanilla | 5192 | https://polyhaven.com/a/ornate_war_hammer |
| `models/wooden_axe.glb` | Wooden Axe | 모델 | Ulan Cabanilla | 3348 | https://polyhaven.com/a/wooden_axe |
| `models/hatchet.glb` | Hatchet | 모델 | James Ray Cock, Ulan Cabanilla | 5250 | https://polyhaven.com/a/hatchet |
| `models/kite_shield.glb` | Kite Shield | 모델 | Ulan Cabanilla | 10306 | https://polyhaven.com/a/kite_shield |
| `models/pliers.glb` | Pliers | 모델 | PierreB3D | 4540 | https://polyhaven.com/a/pliers |
| `models/woodentable_03.glb` | Wooden Table 03 | 모델 | Gabriel Radić | 2298 | https://polyhaven.com/a/WoodenTable_03 |
| `models/wooden_stool_01.glb` | Wooden Stool 01 | 모델 | Kuutti Siitonen | 10946 | https://polyhaven.com/a/wooden_stool_01 |
| `models/wooden_display_shelves_01.glb` | Wooden Display Shelves 01 | 모델 | James Ray Cock | 3174 | https://polyhaven.com/a/wooden_display_shelves_01 |
| `models/wooden_crate_02.glb` | Wooden Crate 02 | 모델 | James Ray Cock, Jurita Burger | 5176 | https://polyhaven.com/a/wooden_crate_02 |
| `models/wooden_bucket_01.glb` | Wooden Bucket 01 | 모델 | James Ray Cock | 5116 | https://polyhaven.com/a/wooden_bucket_01 |
| `models/lantern_chandelier_01.glb` | Lantern Chandelier 01 | 모델 | Kirill Sannikov | 5971 | https://polyhaven.com/a/lantern_chandelier_01 |
| `models/wooden_lantern_01.glb` | Wooden Lantern 01 | 모델 | James Ray Cock | 8321 | https://polyhaven.com/a/wooden_lantern_01 |
| `models/wine_barrel_01.glb` | Wine Barrel 01 | 모델 | James Ray Cock | 10820 | https://polyhaven.com/a/wine_barrel_01 |

카펫 무늬, 창문·아치 화로·갑옷 거치대·선반 소품은 코드로 만든 형상이며 외부 에셋이 아니다. 모루·풀무·담금질 수조는 기존 `smithy_props.glb` 를 그대로 쓴다.
