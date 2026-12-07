# prop_sofa_1 — 버건디 벨벳 체스터필드 (Claude Code 아트 시험, 후보·미승인)

`LOUNGE_CAR_SPEC §3` 사양(1.6 × 0.9 × 0.9 m, 1.4K tris)으로 제작한 소파 한 점. 이 폴더 밖(게임 코드, `assets/train/**`, `train/tools/blender/**`)은 건드리지 않았다. `final:false` — 자체 승인하지 않는다(producer → ChatGPT 시각 평가 → 사용자 순).

## 결과물

| 파일 | 내용 |
| --- | --- |
| `prop_sofa_1.glb` | 노드 `prop_sofa_1`, 피벗 바닥 중심, 정면 +Z, 프리미티브 3개(벨벳·마호가니·황동) |
| `build_sofa.py` + `sofa_geo/detail/uv/tex.py` | Blender Python 제작 스크립트(`python3 build_sofa.py --stage all`) |
| `textures/` | 벨벳 1024² 베이스/노멀/ORM(UV0), 마호가니 1024×128, 황동 1024×64, UV1 AO 라이트맵 512² |
| `renders/blender_{front,side,threequarter,top43,closeup_*}.png`, `board_front_side_threequarter.png` | Cycles 128샘플 + 디노이즈 렌더 |
| `renders/game_1080_pitch{18,22,43,48}.png`, `game_768_pitch43.png`, `game_1080_pitch43_crop_x3.png`, `game_pitch_compare_x2.png` | **실제 게임 카메라 설정**(원근 FOV 24°, `vh`는 CAPTURE_SPEC §4) FHD/1366×768 미리보기, 실제 GLB를 Three r180으로 로드 |
| `renders/three_{front,side,threequarter}.png` | 같은 GLB의 Three 시점 |
| `measure_sofa.py` → `metrics.json`, `review_sofa.mjs` | 독립 측정, 저장소 검수 도구(`train/tools/review`) 재사용 |

## 측정값 (`metrics.json`, GLB만 읽어 재측정)

| 항목 | 값 |
| --- | --- |
| 삼각형 | **1344** (예산 1400의 96%) — 벨벳 944 / 마호가니 288 / 황동 112 |
| 크기 | 1.600 × 0.900 × 0.900 m (사양 대비 0.0%), 바닥 y=0 |
| 파일 크기 | **1.09 MB** (GLB, 텍스처 PNG 내장) |
| UV0 겹침 | 벨벳·마호가니·황동 모두 **0 px** (2048² 래스터, 중심점이 삼각형 2개 이상에 든 픽셀) |
| UV1 겹침 | **0 px**, 0–1 범위 안, 커버리지 37% |
| UV0 텍셀 밀도 | 벨벳 중앙값 261 px/m(보이는 면 최대 370, 안 보이는 뒷면은 의도적으로 낮춤), 마호가니 215, 황동 214 |
| 텍스처 메모리 | 비압축 RGBA8+밉 약 **21 MB**(벨벳 3장이 16.8 MB). KTX2는 미적용·미측정 |
| 드로콜 | 소파 1점당 3 (재질 3) |
| 검수 도구 | `review_sofa.mjs`: 위치·크기·UV2·노드명·tris 예산 PASS |
| 과노출 | 소파 영역 255 근처 클리핑 Cycles 4시점 0%, Three 게임 프레이밍 ≤0.6% (주인공 프록시 겹침 포함) |

## 만든 방식

- 저폴리와 고폴리를 **같은 링 격자 정의**에서 만든다. 고폴리는 저폴리 정점을 정확히 지나는 조밀한 곡면에 다이아몬드 터프팅(버튼 11개·주름), 쿠션 파이핑, 팔걸이 스크롤 주름, 황동 못머리 약 80개, 황동 버튼을 얹은 것(약 110만 tris).
- Cycles로 노멀·알베도(+주름 AO)·거칠기·금속을 UV0 아틀라스에 베이크. 저폴리는 롤 곡선·쿠션 어깨 둥근 링으로 실루엣을 확보하고 디테일은 지오메트리로 만들지 않았다.
- UV1은 UV0과 별개의 배치. 이 UV1에 소파+바닥+벽 AO를 구워 glTF `occlusionTexture`(`texCoord:1`)로 연결했다.
- 재질: 벨벳(`KHR_materials_sheen`, 거칠기 0.8~0.95), 마호가니(결 방향=u, 거칠기 ≈0.4), 황동(금속 1, 브러시 질감). `doubleSided:false` 후처리.

## 시험 중 스스로 확인해 고친 것

1. 벨벳이 분홍 라즈베리 톤 → 알베도와 시트 틴트를 어둡게(짙은 버건디).
2. 몸통이 쟁반 위에 뜬 비율(발+레일 0.2 m) → 레일·발을 낮춤.
3. 쿠션 모서리·어깨의 각진 면(벽등 시험의 '각진 곡면' 재발) → 평면 링 16→20점, 어깨 링 5개, 팔걸이·등받이 롤 곡선 점 증가. 안 보이는 레일 안쪽·밑면은 삭제해 삼각형 확보.
4. 레일 정면의 번들거리는 얼룩 하이라이트 → 레일만 하드 에지.
5. glTF 내보내기가 ORM(UV0)과 AO(UV1)를 같은 크기라는 이유로 한 이미지로 합치던 문제 → 해상도를 달리해 분리. 마호가니·황동 아틀라스 사용률 2.8%/0.3% → 비정방형 아틀라스로 같은 메모리에서 밀도 2배.
6. 미리보기 조명이 과해 벽·바닥이 타던 문제(하네스 문제) → 조정, 클리핑 비율을 수치로 확인.

## 남은 약점 (정직한 평가)

- 버튼은 천 싸개 버튼이라 게임 스케일에서 거의 안 보인다. 터프팅은 다이아몬드 음영으로 읽힌다. 황동 버튼 변형은 필요하면 `sofa_detail.py` 한 곳을 바꿔 다시 굽는다.
- 측면에서 팔걸이 뒤끝과 기울어진 등받이 사이 접합이 평평하게 끊겨 보인다.
- 벨벳 색은 렌더러마다 다르다: Cycles(AgX)는 탁한 자두색, Three(ACES+호박 조명)는 더 붉다. 알베도는 같다. 게임 톤맵·조명으로 최종 판단해야 한다.
- 황동(못머리 금속 0.9 포함)은 **환경맵이 없으면 어둡게** 나온다. 게임 쪽 환경맵/PMREM이 필요하다. 시트 확장은 MeshPhysicalMaterial이라 모바일 비용이 더 든다(끄려면 `KHR_materials_sheen` 제거).
- 텍스처 21 MB(비압축)는 모바일 예산 후보를 넘길 수 있다. KTX2·벨벳 ORM 512² 축소는 측정 후 결정.
- `mat_velvet`은 사양의 512² 타일이 아니라 소파 전용 1024² 베이크다(터프팅이 오브젝트 고유이기 때문). 사양 변경 승인 필요.
- UV1은 프롭 단독 라이트맵이다. 객차 1024² 라이트맵으로의 합치기는 조립 담당 작업.

## 검증하지 못한 것

- **Blender 4.x 실행은 못 했다**: 4.3/4.5 다운로드 호스트는 프록시가 차단. bpy 5.1.2에서 실행했고 5.x 전용 기능은 쓰지 않았지만(4.x API 기준 작성) 호환은 **미검증**.
- Three 캡처는 소프트웨어 GL(SwiftShader). **FPS·GPU 성능은 미검증**, 외형 확인용만이다. 실제 GPU/모바일 기기 미측정.
- 주인공 화면 높이는 17~19%(vh 공식 그대로 쓴 결과, CAPTURE_SPEC의 19%와 완전히 같지는 않음). 주인공은 원통 프록시.
- 라이트맵은 소파 단독 AO이며 객차 조명 GI는 포함하지 않는다.

## 재현

```bash
pip install bpy==5.1.2 pillow numpy
python3 docs/train/reviews/art-trial/sofa/build_sofa.py --stage all --samples 128
python3 -m http.server 3017 --bind 127.0.0.1   # 저장소 루트에서
node docs/train/reviews/art-trial/sofa/capture_three.cjs http://127.0.0.1:3017 docs/train/reviews/art-trial/sofa/renders
python3 docs/train/reviews/art-trial/sofa/measure_sofa.py --json docs/train/reviews/art-trial/sofa/metrics.json
node docs/train/reviews/art-trial/sofa/review_sofa.mjs
```
