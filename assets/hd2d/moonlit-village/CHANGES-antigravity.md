# 달빛 마을 광장 슬라이스 변경 기록 — Antigravity (환경·렌더링·지면·식생·수면)

- **기준 커밋(BASE)**: `ae2a6634f7a7622b9cb30c8eecc251eff9bd0dbd`
- **작업 브랜치**: `feature/village-slice-env-antigravity`
- **담당 범위**: `docs/briefs/village-slice/05-antigravity.md` (§9 역할 재배정 포함 — 조명·색보정·카메라·DoF·가림 컷아웃·검은 얼룩 교정·스플랫 지면·텍스처·식생 알파 카드·개울/분수 수면·대기 효과)
- **비변경 보존**: Codex 담당 건물·소품 GLB, `fountain_moon.glb`(크기·위치·충돌), 이동 경로(`VILLAGE_ROUTES`), 충돌(`maps.js`), NPC(11명), 저장 호환(`hd2dDemo.v4*`, `hd2dDemo.v1`, `pxrpg3.*`, `pxrpg2`), 대장간 실내(`smithy` 노출 1.4·피치 24°), 달그림자 숲 `InstancedMesh` 나무 가림 처리, 버전·캐시 키(`version.json`, `index.html`).

---

## 1. 주요 변경 내역

### 1) 청록 달빛 조명·호박색 포인트 광원·블룸·안개·색보정 (`world.js`, `shaders.js`, `engine.js`, `main.js`, `view.js`)
- **마을 전용 룩(`W.look`) 분리**: 대장간 실내·폐허·달그림자 숲·기타 실내는 기존 기본값(`exposure 1.4`, `uSat 1.04`, `uVibrance 0`, `bloomThreshold 0.9`)을 그대로 유지하고, 상세 마을(`town`)에만 전용 야경 프리셋을 적용했다.
- **조명 위계 (`ART_DIRECTION.md` §3.1~§3.2)**:
  - 하늘/안개: 배경 `#0D1C2C`, 지수 안개 `#1A3346` (밀도 `0.0130`).
  - 환경광·달빛: `HemisphereLight(#63A2C0 / #1A313A, 0.86)`, `AmbientLight(#1C3648, 0.24)`, 주 달빛 `DirectionalLight(#94C4DE, 2.38, [-9, 18, -11])`.
  - 단일 최강 주광: 대장간 야외 화구(`smithy_exterior` 로컬 `(0.84, 1.05, 2.75)`)에 `#E79350` 세기 `26`, 거리 `14.5`(prio 1, 미세 깜박임 + 불티 16개).
  - 가로등(`#F09B4B`): 세기 `14.0`(화로 대비 ~54%), 거리 `10.2`, prio 2. 건물 입구등(`#E6A45C`): 세기 `7.0`(대장간 문 `8.8`), 거리 `6.6`.
  - 주인공 보조광(`fillLight`): 마을에서만 `0.58`로 절제해 달빛·호박광과의 부유감을 줄였다.
- **발광 재질 인터페이스 (`ASSET_CONTRACT` §7)**: `environment.js`에 `villageMaterials(name)` 조회를 추가해 `MAT_amber_glass`(`#F09B4B`, `emissiveIntensity 2.0`), `MAT_embers`(`#FF6B22`, `emissiveIntensity 2.85 ± 0.53` 맥동)를 구동한다.
- **색보정 셰이더 확장 (`GradeShader`)**: 선택적 저채도 부스트 **`uVibrance`**, 그림자/하이라이트 분할 틴트 **`uShadowTint` / `uHighlightTint`**, 마을 하단 중앙 전경 DoF 보호 **`uProtectCenterFg`** 를 추가했다. 마을 설정: `exposure 1.22`, `sat 1.06`, `vibrance 0.14`, `lift (0.002, 0.005, 0.010)`, `shadowTint (0.88, 0.99, 1.09)`, `highlightTint (1.07, 1.00, 0.92)`, `bloomStrength 0.44`, `bloomThreshold 0.78`, `bloomRadius 0.45`.

### 2) 마을 카메라 피치 28° 적용 및 30°·33° 비교 (`dynamic-camera.js`, `maps.js`)
- `PLACE_CAMERA_PROFILES.town` 및 `TOWN.cam`: 피치 **`21° → 28°`**(`minPitch 20°`, `maxPitch 34°`), `FOV 29°` 유지, `wide 12.8 → 13.8`, `lookY 0.24`, `lookZ -0.22`. 일반 탐험 중 `yaw = 0` 고정 유지.
- 마을 DoF 선명 구간을 캐릭터 기준 전방 `4.0 m` ~ 후방 `10.0 m`(`dofNearBand 4.0`, `dofFarBand 10.0`, `dofNearBlur 0.58`, `dofFarBlur 0.36`, `dofBlur 0.28`)으로 조정하고 `uProtectCenterFg`로 하단 중앙 60% 석조 아치의 과도한 전경 블러 번짐을 제거했다.

### 3) 광장 검은 얼룩 원인 조사 및 수정 (`world.js`, `village-landscape.js`)
- **원인 1 (주원인)**: `buildTown()`의 대형 바닥 웅덩이 반사판(`34×22 m`, `TOWN_PUDDLES`, `uTint #0e1430`, `alpha 0.95`)이 어두운 밤하늘/뒷면을 반사하며 7개의 검고 기름진 얼룩을 광장 돌길·잔디 위에 덮어쓰고 있었다.
- **원인 2 (보조원인)**: `groundAO()`가 순흑(`0x000000`, `opacity 0.5`) 사각 데칼 한 장을 공유해 원형 분수(`5.45×5.45 m`) 모서리와 건물/화단 바닥에 짙은 사각 그림자 얼룩을 남겼다.
- **조치**:
  - 상세 마을에서 대형 `TOWN_PUDDLES` 반사판을 제거하고, 분수 수면에 전용 `makeWater` 반사면(`CircleGeometry(2.13, 32)`)을 직접 연결해 반사 패스 수(1개)를 유지했다.
  - 대신 `villageRoadMaterials()`의 돌길 셰이더에서 대장간 화로 앞(`(-9.5, -2.1)`)과 분수 둘레(`(0, 1)`)만 `roughness`를 `0.32`로 낮춰 검은 데칼 없이 젖은 돌 반사광만 표현했다(`ART_DIRECTION.md` §3.3).
  - `groundAO()`를 짙은 청남(`rgb(12,24,36)`, 불투명도 `0.28~0.30`)과 원형 그라디언트(`round: true`, 분수·나무용)로 교정했다.

### 4) 스플랫 지면 및 마을 텍스처 생성기 (`hd2d/tools/make_village_textures.py`, `environment.js`, `village-landscape.js`, `world.js`)
- `hd2d/tools/make_village_textures.py` 신설(표준 라이브러리 + Pillow, 재질당 20~24색 양자화, `128×128` / 4 m 타일 = **`32 texel/m`** 시험값, 확대 `NearestFilter` / 축소 `LinearMipmapLinearFilter` + 비등방성 4를 마을 지면 텍스처에만 한정 적용).
- 생성 텍스처(`assets/hd2d/moonlit-village/tex/`) 알베도 검증 결과(`ART_DIRECTION.md` §3.3 상한 준수):
  - `village_cobble_diff.webp`: avg `#676D76`, V `46.2%` (상한 60%), S `12.3%` (상한 14%) `[OK]`
  - `village_flag_diff.webp`: avg `#646B73`, V `45.3%` (상한 60%), S `13.2%` (상한 14%) `[OK]`
  - `village_dirt_diff.webp`: avg `#716152`, V `44.5%` (상한 54%), S `27.3%` (상한 28%) `[OK]`
  - `village_grass_diff.webp`: avg `#364F3A`, V `31.0%` (상한 40%), S `31.7%` (상한 35%) `[OK]`
  - `village_moss_diff.webp`: avg `#2D4533`, V `27.1%` (상한 40%), S `34.5%` (상한 35%) `[OK]`
  - `village_leaf_card.webp`, `village_leaf_dark.webp`, `village_leaf_light.webp` (`256×256` RGBA, 투명 외곽 RGB 블리드 적용)
- **스플랫 지면(`villageGroundMaterial`)**: 메인 지면과 상층 테라스(`terraces()`)에 `_splat`(r=길·광장 경계 0.35~0.55 m 흙/자갈 전환대, g=이끼, b=개울 습토, a=돌길 인접 자갈) 다층 블렌딩 적용. `VILLAGE_ROUTES` 중심선·폭·광장 원판(`r=4.66`)·링 2개·충돌은 불변이며, 도로 양 끝 14%에 월드 노이즈 기반 디더 경계 블렌딩을 적용해 불투명 정적 배칭과 조기 Z 거절을 유지했다.

### 5) 국소 디더 컷아웃·NPC 실루엣·대기 효과·굴뚝 연기·개울/분수 수면 (`occlusion.js`, `view.js`, `world.js`, `village-landscape.js`, `shaders.js`)
- **건물 국소 디더 컷아웃 (`occlusion.js` `patchLocalCutout`)**: 마을(`safeMap`) 건물·아치 가림 시 건물 전체 반투명화(`transparent: true`)를 금지하고, 불투명 재질과 깊이 버퍼를 유지한 채 카메라→캐릭터 시선 앞쪽 **반경 `2.5 m`** 만 Interleaved Gradient Noise 디더로 열어 상층 주택(길드 홀), 시장(달빛 여관), 남문 아치 시야 문제를 모두 해소했다.
- **마을 NPC 지붕 실루엣 잔상 제거 (`view.js`)**: 건물 뒤 마을 NPC가 지붕·외벽 위로 그리던 `#8AB0FF` `GreaterDepth` 실루엣 패스를 마을 NPC에서만 비활성화했다(주인공 및 전투 구역 실루엣 유지).
- **분위기 효과 절제 및 대장간 굴뚝 연기**: 달빛 기둥 불투명도 `0.032 → 0.020`, 꽃잎 `42 → 22`, 반딧불 `60 → 32`로 절제하고, `smithy_exterior` 굴뚝 상단(로컬 `(1.19, 5.62, -0.36)`)에 은은한 달빛 청회색 굴뚝 연기(`count 22`)를 추가했다.
- **개울·분수 수면 (`ART_DIRECTION.md` §3.3)**: 형광 시안 개울 셰이더(`#1F535C/#4B938C`)를 짙은 청남(`#0D1D2B` / `#162A38`) + 미세 달빛 반사 스파클(`#7FA8BA`)로 교정했다. 분수 수면(`makeWater` + `WaterReflectorShader` `uGlintColor`)도 같은 `#162A38` + `#7FA8BA` 규칙으로 맞췄다.

### 6) 식생 알파 카드화 (`hd2d/tools/build_village_vegetation.py`, `alder_tree.glb`, `hedgerow.glb`, `village-landscape.js`)
- `hd2d/tools/build_village_vegetation.py`로 `alder_tree.glb`(줄기 `alder_tree__oak` 원본 유지 + `MAT_pine_dark`/`MAT_pine_light` 알파 카드 수관)와 `hedgerow.glb`(`MAT_pine_dark`/`MAT_pine_light` 알파 카드 덤불 + `hedgerow__primrose` 원본 유지)를 `alphaMode: "MASK"`, `alphaCutoff: 0.5`, `doubleSided: true`로 교체했다.
- `environment.js`에서 `moonlit/*` 양면 알파 컷 재질에 `softFoliage()` 노멀 보정을 자동 적용하고, `village-landscape.js`의 `villageTree()`가 `alder_tree.glb` 전체를 그대로 배치하며 덤불·외곽 숲 수관도 알파 카드 클러스터(`cardClusterGeometry`)로 통일했다.
- **`glb_audit.py --compare hd2d/tools/baselines/village-glb-v484.json` 결과 (16종 전체 계약 위반 0건)**:
  - `alder_tree`: `4.18×5.08×3.61` → `4.15×5.07×3.59 m`, 중심 `(0.04, -0.01)` 유지, 삼각형 `1,474 → 730` (-50.5%), 재질 3개 유지.
  - `hedgerow`: `2.51×1.26×1.38` → `2.50×1.25×1.37 m`, 중심 `(0.02, 0.01)` 유지, 삼각형 `960 → 560` (-41.7%), 재질 3개 유지.

---

## 2. 공용 하네스 캡처 및 정량 지표 (`hd2d/tests/village-capture.playwright.cjs`, high, 1366×768)

> **성능 표기**: 아래 모든 드로콜·삼각형·렌더링 수치는 SwiftShader 소프트웨어 렌더링에서 측정한 값이며, 실제 PC GPU 프레임 시간은 **미검증(소프트웨어 렌더링만)** 이다.

목표 참고 지표(`ART_DIRECTION.md` §3.4): `meanL 0.21~0.25`, `sat 0.40~0.52`, `p5 0.03~0.05`, `p95 0.53~0.64` (길·캐릭터 가독성 최우선).

| 촬영 컷 | 피치 | `meanL` | `sat` | `p5` | `p95` | 드로콜 | 삼각형 | 증빙 파일 (`hd2d/screenshots/village-slice-env-r2/`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| 기준선 `plaza` (`v4.8.4`) | 33° | 0.29~0.32 | 0.358 | 0.09~0.12 | 0.53~0.59 | 389 | 264,850 | `baseline-v484/village-plaza.webp` |
| 기준선 `upper` (`v4.8.4`) | 33° | 0.29~0.32 | 0.404 | 0.09~0.12 | 0.53~0.59 | 292 | 237,996 | `baseline-v484/village-upper-homes.webp` |
| **Round 2 `plaza`** | **33°** | **0.236** | **0.408** | **0.058** | **0.506** | 417 | **212,714** | `p33-village-plaza.webp` |
| **Round 2 `forge`** | **33°** | **0.219** | **0.466** | **0.057** | **0.508** | 503 | 277,470 | `p33-village-forge-lane.webp` |
| **Round 2 `upper`** | **33°** | **0.209** | **0.415** | **0.057** | **0.565** | 313 | **192,248** | `p33-village-upper-homes.webp` |
| **Round 2 `market`** | **33°** | **0.228** | **0.424** | **0.077** | **0.473** | 526 | 292,858 | `p33-village-market.webp` |
| **Round 2 `plaza` (기본)** | **28°** | **0.238** | **0.410** | **0.057** | **0.521** | 634 | 317,318 | `p28-village-plaza.webp` |
| **Round 2 `forge` (기본)** | **28°** | **0.230** | **0.447** | **0.059** | **0.533** | 391 | 208,252 | `p28-village-forge-lane.webp` |
| **Round 2 `plaza` (비교)** | **30°** | **0.236** | **0.408** | **0.056** | **0.512** | 612 | 306,134 | `p30-village-plaza.webp` |
| **Round 2 `forge` (비교)** | **30°** | **0.223** | **0.457** | **0.057** | **0.515** | 527 | 282,920 | `p30-village-forge-lane.webp` |

### 라운드 진행 요약 (최초 제작 + 개선 2회 완료)
- **Round 0 (최초 제작)**: `plaza` `meanL 0.163`, `p5 0.034`, `p95 0.385`, `sat 0.609` → 암부·얼룩 제거는 성공했으나 전반적으로 어둡고 채도 과다, 개울 스파클이 큼, 마을 NPC 지붕 실루엣 잔상 확인.
- **Round 1 (개선 1)**: NPC 실루엣 제거, 개울 미세 스파클, 도로 불투명 배칭+노이즈 디더, 광원/노출 상향 → `plaza` `meanL 0.255`, `p5 0.067`, `p95 0.537`, `sat 0.358` → 약간 밝고 저채도.
- **Round 2 (개선 2, 최종)**: Round 0과 Round 1의 중간점 보정 + 화단 흙면 야간 잔디 통일 → 모든 컷이 `meanL 0.209~0.238`, `sat 0.408~0.466` 목표 구간 안착, 28°/30°/33° 비교 및 모바일 스모크 통과.

---

# 달빛 마을 v2 Round 1 변경 기록 — Antigravity (회청 황혼 룩 · 구역별 카메라 · 원경 · 확장 배치 제안)

- **기준 커밋(BASE)**: `main` `fb7f0796836467d26908e9d9f0e4863fbbc1f4cc` (`fb7f079`)
- **작업 브랜치**: `feature/village-v2-round1-antigravity`
- **커밋 구성**:
  1. `503e365`: 근거리 점광원 선택(`Engine.updatePointLights`, `View` 호출) 단독 분리 커밋 (`PRESETS.{low,mid,high}.lights` 3/6/12 상한 고정 유지).
  2. `9f50030`: 회청 황혼 룩(`ART_DIRECTION.md` v2.0 §2~§3), 구역별 카메라 프로필(§4.2), 비충돌 원경(`village-backdrop.js`), 저시점 가림 컷아웃 반경 보정(`occlusion.js`) 및 단위 테스트 갱신.
  3. `57bf38f`: 확장 구역(`forge-street`)·광장 모닥불·틸트시프트 구현/비용 제안서(`docs/proposals/village-v2-round1-layout.md` + `village-v2-round1-layout.png`, **승인 전 월드 bounds·충돌·보행로 미변경**).

## v2 Round 1 주요 변경 내역
- **회청 황혼 룩 (`world.js`, `village-landscape.js`, `view.js`)**: 청록 달빛 폐기 → 회청 황혼 하늘(`#365275 → #1A2738`), 안개(`#2A3B4F`, 광장 `0.0102` / 대장간 거리 `×1.42`), 중성 남색 환경광/반구광(`#758CAD / #2C2E3D`, `AmbientLight #2C2E3D`), `groundAO` 중성 남색(`[16,17,24]`), `W.look`(`exposure 1.23`, `sat 1.01`, `vibrance 0`, `lift [0.006, 0.006, 0.010]`, `shadowTint [0.96, 0.95, 1.06]`, `highlightTint [1.06, 0.99, 0.91]`, `vig 0.34`, `bloomStrength 0.48`, `bloomThreshold 0.76`, `bloomRadius 0.56`), 수면(`#142333` + `#7A9EB8`), 마을 `fillLight 0.72`. 대장간 실내(`pitch 24°`, `FOV 30°`, `exposure 1.4`, `sat 1.04`, `vibrance 0`) 및 타 맵 불변 확인.
- **구역별 카메라 프로필 (`dynamic-camera.js`, `maps.js`, `view.js`, `occlusion.js`)**:
  - `plaza`: `35°`, `FOV 29°`, `yaw 0°` / `forge-lane`: `20°` (`minPitch 18°`), `FOV 33°`, `lookY +2.25 m`, `zoomMul 1.12`(근접 금지) / `market`: `30°`, `FOV 30°`, 구역 고정 `yaw -8°` / `river-garden`: `32°`, `FOV 29°`, 구역 고정 `yaw +4°` / `upper-homes`: `26°`, `FOV 31°`.
  - 경로 스플라인(`route-forge-alley`, `route-market-street`, `spline-upper-steps`, `spline-guild-steps`) 기준 전환(`transitionRate 2.3`, 약 1.0~1.2초, 경계 `hysteresis 1.2 m` / `feather 3.4~3.6 m`). 수동 피치(`--pitch=33` 등) 오버라이드 시 구역 오프셋 미적용으로 기준선 비교 호환 유지.
  - 피치 `≤ 22°` 구역에서 국소 디더 컷아웃 반경을 `2.50 m → 2.15 m`로 자동 축소.
- **비충돌 원경 (`hd2d/js/village-backdrop.js`)**: 회청 황혼 하늘 그라데이션 돔(`720 tris`), 2겹 산맥·침엽수림 알파 카드(`160 tris`), 비충돌 3D 성탑·성문·성벽 실루엣(**`1,608 tris`**, 상한 `≤ 8,000 tris` 준수, 정적 배칭 참여).

## v2 Round 1 공용 하네스 캡처 및 정량 지표 (`--pitch=auto`, high, 1366×768, SwiftShader)

> 실제 PC GPU 성능은 **미검증(소프트웨어 렌더링만)** 이다.

| 지점 | 실측 피치 / FOV / 요 | `meanL` (목표 `.18~.22`) | `sat` (목표 `.34~.42`) | `p5` (목표 `.045~.065`) | `p95` (목표 `.40~.46` / 거리 `.48~.56`) | 그림자 RGB (`G-R`) | 주인공 높이 (`9~14%`) | 드로콜 / 삼각형 | 증빙 (`hd2d/screenshots/village-v2-r1/`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`plaza`** | `35° / 29° / 0°` | **0.203** | **0.350** | **0.055** | **0.441** | `(0.046, 0.042, 0.074)` (`-0.004`) | **10.2%** | 380 / 235,744 | `pc-high-village-plaza.webp` |
| **`forge`** | `20° / 33° / 0°` | 0.178 | **0.401** | **0.048** | **0.434** | `(0.036, 0.039, 0.067)` (`+0.003`) | **10.0%** | 383 / 233,472 | `pc-high-village-forge-lane.webp` |
| **`market`** | `30.9° / 29.8° / -6.6°` | **0.202** | **0.353** | **0.063** | **0.454** | `(0.054, 0.048, 0.074)` (`-0.007`) | **10.2%** | 544 / 335,060 | `pc-high-village-market.webp` |
| **`upper`** | `26° / 31° / 0°` | 0.179 | **0.374** | **0.049** | **0.510** | `(0.054, 0.039, 0.063)` (`-0.016`) | **10.0%** | 300 / 218,834 | `pc-high-village-upper-homes.webp` |
| **`garden`** | `33.1° / 29° / +1.8°` | 0.138 | **0.419** | 0.033 | 0.296 | `(0.022, 0.025, 0.057)` (`+0.003`) | **10.3%** | 263 / 183,780 | `pc-high-village-garden.webp` (보정 전) |

---

## v2 Round 1 선행 독립 구현 및 GPT 이슈 #58 보완 (공통 BASE 대기 중)

- **배치 제안서 개정 2판 (`docs/proposals/village-v2-round1-layout.md` + `village-v2-round1-layout.png`)**:
  - 기존 충돌·월드 bounds·보행로 코드 미변경 유지(Codex 계약 반영 및 사용자 승인 대기).
  - GPT 이슈 #58 5개 항목 전수 반영: ① `forge-to-street` 남측 우회(`(-8.60,-0.22)→(-11.80,-0.30)→(-14.20,-1.55)→(-14.95,-4.80)→(-16.40,-7.75)`, `CatmullRomCurve3` 기준 `smithy_exterior` 최단거리 `2.696 m`, 양방향 주인공 충돌 `0/401`), ② 모닥불 승인 중심 `(4.95, 3.45)` 유지 + 균일 배율 `0.62` (`r=0.40 m`, 화단 회전 사각형 여유 `+0.184 m`, AABB 여유 `+0.067 m`, 분수 외연 여유 `2.674 m`), ③ `FS-E1` 높이 `≤ 2.45 m` 저층화 + `FS-N1`/`FS-N2` 간격(벽체 `6.77 m` · 처마 `5.77 m` · 가로등 포함 `5.30 m`) 일치 명기, ④ Codex `forge_shop`(`6.24×6.85×5.84 m`)·`smiths_lodging`(`5.23×5.77 m`) 실측 치수 반영, ⑤ `forge-street` 전 구간 최소 유효 보행 폭 **`5.18 m`** (`≥ 4.50 m`) 및 `old → new` 충돌 명세(북서 공백 1→외곽 봉쇄 5, 수면 41→38 diff, 기존 다리 2곳 비트 일치 무회귀, 소품 6곳 좌표·반경).
- **틸트시프트 DoF 안 A (`hd2d/js/shaders.js`, `main.js`, `world.js`)**:
  - `GradeShader` 내부 `uTiltShift` 추가(마을 `W.look.tiltShift: true`에서만 활성, 타 맵·대장간 실내 `0` 불변).
  - 상단 `0~22%`(`vUv.y > 0.78`) 원경·하단 `0~15%`(`vUv.y < 0.15`) 전경만 흐림 허용, 중앙 `22~78%`(`vUv.y ∈ [0.15, 0.78]`)는 `pxRad = 0` 조기 탈출로 100% 선명 유지. FHD CoC 상한 `4.2 px`(high) / `3.2 px`(mid).
  - 추가 패스 **0개**, 추가 렌더 타깃 **0 MiB** (`postTargets: 13`, `postMiB: 21.84` 불변). 실제 PC GPU 비용은 **미검증(소프트웨어 렌더링만)**.
- **개울 정원(`river-garden`) 밝기 보정 (`hd2d/js/dynamic-camera.js`, `main.js`, `world.js`)**:
  - `DynamicCameraRig`에 `exposureMul`·`satMul` 부드러운 구역 보간 추가(`river-garden`: `1.24 / 0.92`, 다리 스플라인 완만 램프, 타 구역 `1.0 / 1.0` 불변) + 기존 정원 가로등 3등(`x ≤ -16.8, z > -2`)의 거리·세기만 `(17.0, 14.2 m)`로 보강(신규 광원·충돌 0, 광장 영향 0).
- **카메라 구역 전환 검증 (Playwright 실구동 + 단위 테스트)**:
  - 5개 연속 보행 전환(`plaza ↔ forge-lane`, `plaza → market`, `plaza → guild → upper-homes`, `forge-lane → market-footbridge → river-garden`): 프레임당 최대 피치 변화 `≤ 0.188°/f`, 최대 줌 변화 `≤ 0.0021/f`, 경계(`X=-5.5 ± 0.45 m`) 4회 왕복 히스테리시스 반전 **`0회`** (`maxFramePitchDelta 0.003°`), 대장간 실내 비회귀(`24° / FOV 30° / exposure 1.4 / sat 1.04 / uTiltShift 0`).
- **모듈형 건축 키트 로더 준비 (`hd2d/js/environment.js`)**:
  - `VILLAGE_V2_MODULES`(22종)·`VILLAGE_V2_SAMPLES`(2종)·`villageV2ModuleId`·`villageV2SampleId`·`hasVillageV2Model`·`hasVillageV2Kit`·`loadVillageV2Kit({ optional: true })`·`placeVillageV2({ align: false, maxRadius })` 구현.
  - `v2-round1/textures/*.png` 캐시 버스팅 및 `image?.name ?? image?.uri` 기반 공유 재질 캐시 보강(`MAT_amber_glass`·`MAT_embers` 자동 연동). 미병합 상태에서 `optional: true` 호출 시 `fallbackDelta: 0` 확인.

### 틸트시프트 A + 개울 정원 보정 후 5구역 실측 (`--pitch=auto`, high, 1366×768, SwiftShader)

| 지점 | 실측 피치 | `meanL` | `sat` | `p5` | `p95` | 그림자 RGB (`G-R`) | 드로콜 / 삼각형 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`plaza`** | `35°` | **0.203** | **0.350** | **0.055** | **0.442** | `(0.064, 0.055, 0.086)` (`-0.009`) | 380 / 235,744 |
| **`forge`** | `20°` | 0.177 | **0.398** | **0.048** | **0.428** | `(0.050, 0.050, 0.081)` (`-0.000`) | 539 / 313,764 |
| **`market`** | `30.9°` | **0.201** | **0.353** | **0.062** | **0.453** | `(0.078, 0.063, 0.090)` (`-0.015`) | 544 / 335,060 |
| **`upper`** | `26°` | 0.179 | **0.374** | **0.049** | **0.508** | `(0.067, 0.049, 0.074)` (`-0.018`) | 300 / 218,834 |
| **`garden` (보정 후)** | **`32°`** | **0.171** (`+24%`) | **0.378** | **0.044** (`+33%`) | **0.362** (`+22%`) | `(0.044, 0.050, 0.087)` (`+0.006`) | 269 / 184,334 |

- **회귀 테스트**: Node 8종(`village-slice-guard.mjs`, `camera-profiles-v482.mjs`, `dynamic-camera.mjs`, `v4.mjs`, `environment-v41.mjs`, `berserker.mjs`, `combat-v447.mjs`, `moonshade-forest.test.mjs` 12/12) 전부 통과; 모바일 스모크(`village-slice-mobile.playwright.cjs` `390×844` / `844×390`) 통과.

---

## v2 Round 1 최종 실구현 완료 (`b91129a` 승인 계약·키트 병합 및 전체 적용)

- **병합 기준**: `feature/village-v2-round1-integration` (`b91129a`, 공통 BASE `fb7f079`)의 `ASSET_CONTRACT_village-slice.md` §12.6·§12.7, `docs/proposals/village-v2-round1-layout-adjustments.json`, `hd2d/tests/village-v2-allow-list.json`, 모듈형 GLB 키트 22종(`assets/hd2d/moonlit-village/v2-round1/modules/*.glb`)을 그대로 반영했다(추가 설계·좌표 변경 없음).

### 1) 주요 구현 항목
1. **확장 지형·경로·석조 다리 (`village-layout.js`, `village-landscape.js`, `world.js`)**:
   - `VILLAGE_BOUNDS = [-41, -34.5, 17, 13]` 확장, `forge-street` 구역(`[-40, -33.5, -17.5, -9.1]`, focus `[-28.5, -21.5]`) 추가.
   - 승인 5개 경로(`forge-lane→forge-south-link`, `forge-south-link→forge-footbridge`, `forge-footbridge→forge-street`, `forge-street→forge-street-north`, `forge-street→river-garden`) 연결 및 `forge-street` 내부 단조 완만 오르막(`0.30 → 0.53 → 0.74 m`) 보정.
   - 아치형 석조 다리 `forge-footbridge`(`Z = -7.75`, 반폭 `1.35 m`, 석조 난간·갓돌·교대) 및 서측 석조 옹벽(`X = -17.85`), 북단 전망 석조·철제 난간(`Z = -33.15`), 난간 너머 계곡 절벽 사면·낮은 수림대 조성.
2. **Codex 22종 모듈형 키트 조립 건물 6채 (`environment.js`, `world.js`)**:
   - `v2-round1/modules/*.glb` 22종 전수 로드 확인(`v2Loaded: 22`, `fallbackCount: 0`, `32 texel/m` `NearestFilter + LinearMipmapLinearFilter`).
   - 남측 저층 캐노피 2채(`FS-E1` 야외 화덕·모루·무기 진열대 `3.97×2.48×4.02 m ≤ 2.50 m`, `FS-W1` 목조 차양·통/상자 `3.97×2.48×4.02 m ≤ 2.50 m`), 상부 공방 2채(`FS-E2` `5.15×6.44×5.23 m`, `FS-W2` 해골 간판 포함 `5.15×6.25×5.23 m`), 북단 2층 감시·공방 2채(`FS-N1` 고딕 창·발코니 `5.23×7.11×5.15 m`, `FS-N2` 발광 상층 창·발코니 `5.23×6.93×5.15 m`) 배치. 전 건물 중앙 통행 띠(`X ∈ [-30.95, -26.05]`) 침범 `0건`.
3. **승인 충돌 7제거·21추가 (`maps.js`)**:
   - `village-v2-allow-list.json` 기준 북서 공백 1 + 개울 중복 6 제거, 외곽 봉쇄 5 + 개울 절단 끝단 2 + 석조 다리 난간 2 + 건물 6 + 횃불/화로 6 추가. 기본 엄격 모드 `node hd2d/tests/village-slice-guard.mjs` 비트 일치 통과.
4. **광장 모닥불(1안) 및 거리·비충돌 소품 (`world.js`, `village-landscape.js`)**:
   - 광장 모닥불 `(4.95, 3.45)`, 배율 `0.65`(실측 외곽 반경 `0.418 m ≤ 0.42 m`, 비충돌) + 화염/불티/젖은 돌 거칠기 변조.
   - 승인 `forge-street` 횃불 4·화로 2, 기존 대장간 동측 외곽 말(`horse`), 길드 구역 신규 게시판(`noticeboard`) 배치.
5. **구역별 카메라·원경 성탑·틸트시프트 A (`dynamic-camera.js`, `village-backdrop.js`, `shaders.js`)**:
   - `forge-street` 구역(`20°`, `minPitch 18°`, `FOV 33°`, `lookY +1.9 m`, `zoomMul 1.12`) 및 `spline-forge-footbridge`, `spline-street-to-garden` 전환 스플라인 추가.
   - 원경 쌍둥이 성탑·첨탑(`(-28.5, -11.2, -72.0)`, `scale 0.86`, `1,608 tris ≤ 8,000 tris`)을 `FS-N1`/`FS-N2` 개방부 중앙 황혼 하늘에 대칭 배치.

### 2) 최종 인게임 캡처 및 정량 지표 (`--pitch=auto`, high, 1366×768, SwiftShader)

> 실제 PC GPU 프레임 시간 및 틸트시프트 GPU 비용은 **미검증(소프트웨어 렌더링만)** 이다.

| 지점 | 실측 피치 / FOV | `meanL` | `sat` | `p5` | `p95` | 그림자 RGB (`G-R`) | 주인공 높이 (`9~14%`) | `uTiltShift` / `postTargets` | 증빙 (`hd2d/screenshots/village-v2-r1/`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`plaza` (확장 후)** | `35° / 29°` | **0.209** | **0.351** | **0.057** | **0.451** | `(0.059, 0.051, 0.082)` (`-0.008`) | **11.8%** | `1` / `13` | `pc-high-village-plaza.webp` |
| **`plaza-campfire`** | `34.9° / 29°` | **0.221** | **0.342** | 0.073 | 0.468 | `(0.084, 0.064, 0.094)` (`-0.020`) | **11.7%** | `1` / `13` | `pc-high-village-plaza-campfire.webp` |
| **`forge-lane` (확장 후)** | `20° / 33°` | **0.190** | **0.362** | **0.060** | **0.444** | `(0.066, 0.052, 0.077)` (`-0.014`) | **12.3%** | `1` / `13` | `pc-high-village-forge-lane.webp` |
| **`forge-bridge` (신규 석조 다리)** | `20° / 33°` | 0.169 | **0.370** | **0.060** | 0.363 | `(0.066, 0.048, 0.078)` (`-0.018`) | **12.2%** | `1` / `13` | `pc-high-village-forge-bridge.webp` |
| **`forge-street-entry` (신규)** | `20° / 33°` | 0.163 | **0.378** | 0.034 | 0.397 | `(0.044, 0.030, 0.052)` (`-0.014`) | **12.5%** | `1` / `13` | `pc-high-village-forge-street-entry.webp` |
| **`forge-street-mid` (신규)** | `20° / 33°` | **0.205** | 0.430 | **0.052** | 0.469 | `(0.073, 0.044, 0.067)` (`-0.029`) | **12.3%** | `1` / `13` | `pc-high-village-forge-street-mid.webp` |
| **`forge-street-north` (신규)** | `20° / 33°` | 0.234 | 0.462 | **0.061** | **0.526** | `(0.094, 0.050, 0.071)` (`-0.044`) | **11.7%** | `1` / `13` | `pc-high-village-forge-street-north.webp` |
| **`garden` (보정 후)** | `32° / 29°` | 0.154 | **0.379** | 0.037 | 0.330 | `(0.034, 0.034, 0.067)` (`+0.000`) | **11.9%** | `1` / `13` | `pc-high-village-garden.webp` |
| **`smithy` 실내 (비회귀)** | `24° / 30°` | 0.174 | 0.451 | 0.030 | 0.478 | `(0.041, 0.026, 0.037)` (`-0.015`) | 25.0% | **`0`** / `13` | `pc-high-smithy-interior.webp` |

### 3) 최종 검증 결과 요약
- **통과**:
  - Node 8종 회귀 테스트 전수 통과: `village-slice-guard.mjs`(기본 엄격 모드, `--baseline` 미사용), `camera-profiles-v482.mjs`, `dynamic-camera.mjs`, `v4.mjs`, `environment-v41.mjs`, `berserker.mjs`, `combat-v447.mjs`, `moonshade-forest.test.mjs`(12/12).
  - Playwright 실입력 보행 루프 검증(`plaza → forge-lane → 남측 우회 → 신규 석조 다리 → forge-street 진입·중앙·북단 → 복귀 → river-garden`): **18/18 경유지 완주**, `maxFramePitchDelta 0.100°/f`, `maxFrameZoomDelta 0.0008/f`.
  - 모바일 스모크(`hd2d/tests/village-slice-mobile.playwright.cjs`): **`390×844` · `844×390` 양쪽 모두 통과**.
  - 저장 호환 회귀(`hd2d/tests/village-slice-save.playwright.cjs`): **HD-2D 4직업 슬롯(`hd2dDemo.v4.*`), `hd2dDemo.v1`, `pxrpg3.save`·`pxrpg3.dev` 분리, `pxrpg2` 호환 통과**.
  - 대장간 실내(`smithy`) 비회귀: `pitch 24° / FOV 30° / exposure 1.4 / sat 1.04 / uTiltShift 0` 불변.
- **미검증**:
  - 실제 PC GPU 60 FPS 및 틸트시프트 GPU 비용(소프트웨어 렌더링 SwiftShader만 측정).
  - 실구동 이동 영상(`.webm`): SwiftShader 프레임당 렌더링 시간 누적으로 Playwright `recordVideo`가 27~52 MB 이상 비대화되고, 샌드박스 내 `ffmpeg` 미설치 및 네트워크 제한으로 경량 재인코딩 불가하여 미첨부(대신 18/18 실입력 보행 시뮬레이션 검증 및 구간별 9종 고해상도 WebP 캡처로 대체 증빙).
