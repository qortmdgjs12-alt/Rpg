# 마을 v2 Round 1 키트

중앙 광장과 대장간 거리를 위한 최초 제작본이다. `modules/`에는 독립 조각 22종, `samples/`에는 검수용 조립 건물 2채가 있다. 건물·소품의 원점은 바닥 중앙이고 정면은 +Z다. 모든 치수는 미터다. 건물 샘플의 전체 크기에는 처마와 정면 부착물이 포함된다. 실제 문 좌표와 충돌 발자국은 구역 배치안 승인 후 별도로 정한다.

### 재사용한 에셋

- 마을 기존 건물·소품과 숲 키트의 노드를 확인했다. 광장의 통·상자·석조 아치·울타리·가로등은 기존 모델을 쓸 수 있다. 목계단은 `../models/timber_steps.glb`(880 tris), 돌계단은 `../../moonshade-forest/forest-kit-v3.glb`의 `stone_steps`(1,064 tris)를 쓴다. 같은 숲 키트의 `ruined_column`(430 tris)은 파손 석주이며 온전한 벽 패널에는 사용하지 않았다.
- 기존 마을 Blender 생성기의 문틀·지붕·굴뚝을 모듈 규격에 맞게 사용했다. 대장간 공방 샘플의 모루는 기존 실내 대장간 `anvil_set` 형상에 외장 재질을 입혔다.
- 실내 대장간의 `weapon_wall`은 폭 5.5m, 5,300 tris다. 검날 윤곽을 재사용해 야외용 2m 진열대로 줄였다. 기존 `firewood`는 나란히 쌓은 보관 장작이므로 단면과 껍질을 분리한 통나무 방식만 재사용해 모닥불용으로 엇쌓았다. 불꽃과 배치는 환경 담당 범위다.
- 말은 정적 장식, 게시판과 해골 간판은 시각 소품이다. 해골 간판은 대장간 거리용이다. 신규 모델을 게임 데이터에 등록하지 않았다.

### 규격 및 실측

2m 벽 패널 2장을 조합해 4m 벽면을 만든다. 층고는 3.2m이며 공방 박공지붕의 주 경사는 45°다. 공용 트림 `building.png`와 `slate.png`는 각각 2048², 줄무늬 직물 `linen.png`는 1024²다. UV의 기준 밀도는 32 texel/m다. GLB는 `../textures/`의 원본을 상대 경로로 공유하므로 폴더 구조를 유지한다. 창과 숯의 발광 영역은 각각 `MAT_amber_glass`, `MAT_embers` 재질로 분리했다.

최종 PNG의 픽셀을 sRGB HSV로 검사했다. 최대 V/S는 석재 51.8/17.6%, 목재(껍질 포함) 37.3/43.4%, 회벽 53.0/18.2%, 슬레이트 40.0/21.0%, 직물 54.9/54.1% 이하로 §2.4 상한 안이다.

| GLB | 크기 X × Y × Z (m) | 삼각형 | 재질 |
| --- | --- | ---: | ---: |
| `awning` | 2.00 × 0.67 × 1.19 | 440 | 2 |
| `balcony` | 2.00 × 1.34 × 1.00 | 924 | 1 |
| `brazier` | 1.12 × 1.21 × 1.09 | 756 | 3 |
| `campfire_logs` | 1.00 × 0.67 × 1.07 | 352 | 2 |
| `chimney` | 1.11 × 3.30 × 0.94 | 320 | 3 |
| `door_home` | 1.33 × 2.15 × 0.59 | 340 | 4 |
| `door_shop` | 1.71 × 2.34 × 0.59 | 444 | 5 |
| `dormer` | 1.69 × 1.87 × 1.68 | 836 | 4 |
| `horse` | 0.79 × 2.45 × 2.34 | 1,000 | 2 |
| `noticeboard` | 2.00 × 2.07 × 0.43 | 436 | 4 |
| `roof_corner` | 2.11 × 1.19 × 2.10 | 892 | 1 |
| `roof_gable` | 5.23 × 2.89 × 5.15 | 968 | 3 |
| `skull_sign` | 1.10 × 1.01 × 0.30 | 572 | 3 |
| `torch` | 0.37 × 2.52 × 0.36 | 756 | 4 |
| `wall_plaster` | 2.00 × 3.20 × 0.28 | 704 | 2 |
| `wall_stone` | 2.00 × 3.20 × 0.28 | 704 | 2 |
| `wall_timber` | 2.00 × 3.20 × 0.34 | 440 | 3 |
| `weapon_rack` | 2.00 × 1.82 × 0.52 | 708 | 2 |
| `window_arch` | 1.00 × 1.36 × 0.22 | 1,012 | 3 |
| `window_gothic` | 2.00 × 2.96 × 0.22 | 1,100 | 3 |
| `window_lit` | 1.00 × 1.39 × 0.22 | 396 | 3 |
| `window_plain` | 1.00 × 1.39 × 0.22 | 396 | 3 |
| `forge_shop` | 6.24 × 6.85 × 5.84 | 13,560 | 9 |
| `smiths_lodging` | 5.23 × 9.29 × 5.77 | 16,016 | 8 |

모든 값은 `glb_audit.py` 실측이다. 조립 샘플은 재질별로 메시를 합쳤고, 각각 9개와 8개의 프리미티브를 사용한다. 기존 모델의 v4.8.4 기준 비교에서 계약 위반은 0건이며 가로등과 길드 홀의 기존 삼각형 증가 경고 2건은 그대로다. 신규 GLB 기준선 등록은 Claude Code 담당이다.

### 같은 구도 캡처와 재현

[대장간 공방](../../../../hd2d/screenshots/village-v2-round1/forge_shop.webp) · [대장장이 숙소](../../../../hd2d/screenshots/village-v2-round1/smiths_lodging.webp)

두 사진은 공용 캡처 하네스의 1366×768, 피치 33° 설정에서 촬영했다. 미배치 샘플을 비교하기 위해 테스트 전용 장면에서 카메라 거리·표시 배율·조명을 고정했다. 하네스의 기본 장면 드로콜과 삼각형 출력은 샘플 실측에 사용하지 않았다. 실기기 GPU 성능 및 실제 거리에서의 가독성은 미검증이다.

저장소 루트에서 Blender Python 의존성(`bpy numpy pillow`)과 Playwright Chromium을 준비하고 실행한다.

```sh
python3 hd2d/tools/blender/build_village_v2_round1.py
kit=assets/hd2d/moonlit-village/v2-round1
python3 hd2d/tools/glb_audit.py "$kit/modules" "$kit/samples"
python3 -m http.server 3000 --bind 127.0.0.1
```

서버를 실행한 상태에서 다른 터미널로 촬영한다.

```sh
for sample in forge_shop smiths_lodging; do
  VILLAGE_SAMPLE="$sample" NODE_OPTIONS="-r ./hd2d/tests/village-v2-sample-stage.cjs" \
    node hd2d/tests/village-capture.playwright.cjs "/tmp/village-v2/$sample" --q=low --fmt=pc --pts=plaza --pitch=33 --zoom=1.7
done
```
