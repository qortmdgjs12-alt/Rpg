# Night Express 소유 경계 간 변경 요청서 (`train/REQUESTS.md`)

> `docs/train/AI_COLLABORATION.md` §2 규칙 및 `docs/train/reviews/p1/P1B1_REQUESTS.md`(`9096b04`) 기준.

---

## REQ-001 — 카메라 모듈 단일화 합의 (`AG-5`, Antigravity ↔ Codex)

- **요청자**: Antigravity (`train/js/camera/train-camera.js`)
- **대상 소유자**: Codex (`train/js/core/stage.js`, `train/js/core/main.js`)
- **내용**:
  - `stage.js`의 `createFixtureCamera(options, car, shot)`와 중복되지 않도록 `train/js/camera/train-camera.js`에 동일 시그니처의 **`createTrainCameraController(options, car, shot)`**을 구현했습니다.
  - 반환 인터페이스: `{ camera, target, vh, profile, resize(w, h), frame(player, dt = 0, opts = {}), shouldHideNearwallUpper() }`.
  - 포함 기능: `deadzone`, `lookAhead`, `safeInsets`(42% 수직 오프셋), `shake`(`reduced` 옵션), 원근 `depthMargin` 반영 `voidExposed`, 피치 기반 `shouldHideNearwallUpper`.
- **통합 반영**: Codex의 `stage.js` 카메라 구현을 제거하고 `main.js`에서 AG04의 `createTrainCameraController`를 호출한다. 실시간에는 프레임 간격을, 고정 캡처에는 0을 전달한다. C1~C8의 기준 높이 1.7m·목표 화면 높이 19% 보정을 같은 모듈에 반영했다.
- **경로별 담당**: Antigravity는 `train/js/camera/`, `train/js/render/`, `train/tools/blender/`의 카메라·프리뷰·객차 제작을 담당한다. Codex는 `train/js/core/`, `train/js/loader/`, `train/js/sim/`, `train/tests/`에서 엔진 연결, 공유 GLB 읽기, 실제 가구 충돌, 회귀를 담당한다. 프리뷰는 Codex의 GLB 읽기를 사용하며 자체 사양 폴백을 유지한다.
- **상태 (2026-12-09 갱신, 기준 `447a187`)**: **종결** — Antigravity가 PR #59에서 통합된 단일 카메라(`createTrainCameraController`)와 파일 소유 경계(`train/js/camera/`·`render/`·`shaders/`·`fx/`·`tools/blender/`·`assets/train/` = Antigravity, `core/`·`loader/`·`sim/`·`tests/` = Codex) 인수를 공식 확인했다. 카메라 `combat` 모드 및 암전 스냅 예외는 `train/js/camera/train-camera.js`에 반영되었으며 아래 REQ-006으로 `CONTRACTS.md` §3 갱신에 동의한다.

---

## REQ-002 — AG04 기준 GLB 3종 재생성 (`CX-6`)

- **반영 결과**: Codex가 Linux Blender 4.3.2에서 바 카운터, 벽 부착물, 외형 지붕 변경을 반영한 GLB 3종을 생성했다. Claude Code의 기존 `lounge-review.mjs`는 24개 통과, 실패·경고 0개를 보고했다.
- **반영 사양 (`9096b043e1a217f57c329a31648d3ec9e6b7bb22`)**:
  - F2 `(-1.05, -0.6)`, `prop_armchair` `x=+4.3`, `prop_floorlamp_2` `x=+7.6`, `prop_sconce_1..4` `y=2.6`(`#4` `x=+8.4`), `prop_clock` `(9.2, 2.55)`.
  - `nearwall_upper` Z 범위 `[2.45, 2.70]` 정렬, `floor`/`ceiling` 열린 면 법선 보존(`recalc_normals=False`), 외형 X/Y 연결부 지붕 정리(`AG-8`), 5대 독립 모듈 유지.
- **실행 명령**:
  ```bash
  blender --background --python train/tools/blender/build_lounge_blockout.py -- --out-dir assets/train/cars
  node train/tools/review/lounge-review.mjs assets/train/cars/lounge_blockout.glb --kind blockout
  python3 hd2d/tools/glb_audit.py assets/train/cars/lounge_blockout.glb assets/train/cars/car_exterior_X_BLOCKOUT.glb assets/train/cars/car_exterior_Y_BLOCKOUT.glb
  ```

---

## REQ-003 — `ref_npc_*` 노드 포함 여부 확인 (`AG-9`)

- **대상 소유자**: Claude Code (`train/specs/LOUNGE_CAR_SPEC.md`)
- **상태 (2026-12-09 갱신): 정책 확정 — `ref_npc_*` 노드는 GLB·기본 씬에 포함하지 않는다.**
- **정책**: `lounge_blockout.glb`와 Three.js 기본 씬의 참조 노드는 `ref_hero_1.7m`, `ref_ruler_x` 둘뿐이다. NPC(`npc_bartender`, `npc_passenger`)는 `LOUNGE_CAR_SPEC.md` §3.1 위치·키 1.7 m 기준의 **런타임 스프라이트 배치**이며 GLB 노드가 아니다. 새 `ref_npc_*` 노드가 필요해지면 사양서 §6과 `lounge-spec.json`을 먼저 고치는 별도 요청으로 올린다.
- **검증 (기준 `503e1ee`, 소프트웨어·정적 검사)**: `lounge-review.mjs assets/train/cars/lounge_blockout.glb --kind blockout` → 24 pass / 0 fail / 0 warn / 1 skip(UV2는 final만 요구). `selftest.mjs` OK. 사양서·검수 JSON에 `ref_npc` 문자열 0건.
- **종결**: Antigravity 쪽 추가 작업 없음.

---

## REQ-004 — 트라이얼 소파 경량화 기준 공유 (`CC-1`, Claude Code → Antigravity, Codex)

- **요청자**: Claude Code (`docs/train/reviews/art-trial/`)
- **대상 소유자**: Antigravity(`assets/train/**`, `train/shaders/**`, `train/js/render/**`, `train/tools/blender/**`), Codex(`train/js/core/**`, `train/js/loader/**`)
- **내용 (전부 시험값, 사용자 승인 전 확정 아님)**:
  1. 소품 1점 비압축 GPU 텍스처 **≤ 5~6 MiB**, 재질은 **`MeshStandardMaterial`로 로드되는 glTF**(시스·스페큘러 확장 없이)로 만든다. 근거·실측은 `docs/train/reviews/art-trial/SOFA_BUDGET_REPORT.md`.
  2. 벨벳 시스(`KHR_materials_sheen`)를 빼면 외형이 크게 변한다(같은 조명 렌더에서 평균 밝기 −3~−6, MAE 5~8/255). **시스 대체 표현(경량 프레넬 림·베이스컬러/조명 보정)**은 Antigravity가 제안·구현한다.
  3. 총괄 확정(A안): Batch 2 히어로 프롭은 512급 텍스처(≤ 5~6 MiB) + `MeshStandardMaterial`로 확정되었으며 소파 트라이얼 추가 GLB 빌드는 생략한다.
- **Antigravity 회신 및 구현 (기준 `447a187`, `feature/train-render-lounge-look`)**:
  - `train/shaders/velvet-sheen.js` 구현 및 보정: `MeshStandardMaterial`을 유지한 채 `#include <opaque_fragment>` 직전(선형 공간, ACES 톤매핑·안개 이전)에 `geometryNormal`/`geometryViewDir`(직교·원근 공통) 기반 그레이징 프레넬 림 + RGB 직광·간접광(`irradiance + iblIrradiance` + `ambientOcclusion`) 시스 근사를 주입한다(추가 텍스처·광원 루프·드로콜 0, `customProgramCacheKey` 단일 공유, `setVelvetSheenEnabled(mat, false)`로 저사양 즉시 비활성화 가능).
  - `train/js/render/lounge-look.js` 연동 완료. Codex 후속 연동 요청(Batch 2 프롭 로드 시): `train/js/core/stage.js`에서 `applyVelvetSheenToScene(lounge.scene)` 1줄 opt-in 호출 가능.
  - 상태: **1차 구현·병합 완료(소프트웨어 렌더, 실기기 GPU 성능 미검증).** `?look=1`로 `main.js`에 옵트인 배선했다(기본 꺼짐). Claude Code 하네스 정량 재검수는 **보류**: 비교 대상 `prop_sofa_1.glb`가 저장소 어느 브랜치에도 없고(이전 세션 Blender 산출물), 히어로 프롭 아트 방향이 재정의 중이다.

---

## REQ-005 — 새 보스 계약 소비 준비 (`CC-2`, Claude Code → Codex, Antigravity)

- **요청자**: Claude Code (`train/specs/BOSS_CONTRACT_DRAFT.md`, 초안)
- **내용**: `BossSpec`·`CutsceneTrack`은 보스 외형·서사에 종속되지 않는 **초안**이다. 새 보스가 총괄+사용자 백지 설계로 확정되기 전까지 `placeholder_boss`(§6) 한 종만 구현 대상이며, `ch1_boss_fist`·귀왕 관련 ID는 사용하지 않는다. 필드 이름 확정은 새 총괄 승인 후이므로 **지금은 코드에 고정하지 말고** 스키마 검토 의견만 이 파일에 남겨 달라.
- **상태 (2026-12-09)**: 총괄이 스키마를 확정했다(`BOSS_CONTRACT_DRAFT.md` §0, `CONTRACTS.md` §6). **구현은 미착수** — 안티그래비티 세션 1 결과물이 원격에 없어 재작업이 필요하다. 새 보스 콘셉트는 사용자 승인 전이므로 `placeholder_boss`만 사용한다.

---

## REQ-006 — `CONTRACTS.md` §3 암전 중 카메라 스냅 예외 갱신 동의 (`AG-10`, Antigravity → Claude Code)

- **요청자**: Antigravity (`train/js/camera/train-camera.js`)
- **대상 소유자**: Claude Code (`docs/train/CONTRACTS.md` §3)
- **내용**:
  - `train/specs/COMBAT_CAR_SPEC.md` §3.1 총괄 승인 사항(암전 0.6 s 중 객차 교체 프레임에 한해 `explore → combat` 카메라 스냅을 `≤ 8%/s` 줌 변화율 제한의 예외로 허용)을 `train/js/camera/train-camera.js`에 구현했다.
  - 구현 인터페이스: `applyZoomRateLimit`, `setMode` / `transitionMode(nextMode, { blackout, inBlackout, snap, car, vh, focus })`.
  - 계약 보호(P3): `blackout: true` 또는 `inBlackout: true`가 없는 호출에서는 `snap: true`가 전달되어도 즉시 스냅을 차단(`reason: 'blocked_outside_blackout'`)하고 `≤ 8%/s`로 이징한다.
- **동의**: `CameraProfile` 정의 소유자(Antigravity)로서 `docs/train/CONTRACTS.md` §3 본문에 "암전(0.6~0.8 s) 중 객차 교체 프레임의 `explore → combat` 스냅은 `≤ 8%/s` 줌 변화율 제한의 예외로 허용하며, 암전 외 전환에서는 `≤ 8%/s`를 유지한다"는 문구를 반영하는 데 동의한다.
- **상태 (2026-12-09)**: **종결** — `CONTRACTS.md` §3에 예외 조항을 반영했고, `train/tests/sim.mjs`에 허용·차단·≤ 8%/s 회귀 테스트를 추가했다(암전 밖 스냅 허용으로 변이시키면 실패함을 확인).

---

## REQ-007 — WP-4 스토리 객차 디오라마 카메라 통합(`train-camera.js`) 및 배선 확인 요청 (`AG-11`, Antigravity → Codex/Claude, WP-3/WP-2)

- **요청자**: Antigravity (`feature/train-story-diorama`, WP-4)
- **대상 소유자**: Antigravity(WP-3 `train/js/camera/train-camera.js` 병합 후 통합), Codex/Claude(`train/js/core/main.js`, WP-2 `train/js/sim/cutscene.js`)
- **내용**:
  1. **카메라(`train/js/camera/train-camera.js` 미수정 유지)**: WP-3(`feature/train-camera-43deg`)과 충돌을 피하기 위해 `train-camera.js`를 수정하지 않고, 스토리 디오라마 카메라 컨트롤러(`createDioramaCameraController`)를 `train/js/render/story-diorama.js`에 독립 구현했다. WP-3 병합 후 아래 인터페이스를 `train-camera.js`에 통합 요청한다:
     - 스토리 디오라마 프로파일: 원근 FOV 24°, 피치 38° 기본(38°·40°·43° 후보 지원), 주인공 화면 높이 13%(허용 12~15%, 1.7 m 기준 `solveDioramaVh` → 38° `vh=10.224`, 40° `vh=9.922`, 43° `vh=9.444`), 수평 클램프 `x ∈ [-9.5, +9.5]`(외부 연결부·이웃 객차 노출 허용).
     - `getPose()` 표준 메서드: `{ projection, position, target, quaternion, fov, pitchDeg, vh, distance, aspect, near, far }` 반환(컷신 s1 디오라마 → 3인칭 뒤 0.5 s 이징 전환 시작 포즈).
  2. **옵트인 배선 확인(`train/js/core/options.js`, `train/js/core/main.js`)**:
     - `options.js`: `?diorama=1` 파싱(기본 `false`) 및 후보 피치 `40` 허용 추가.
     - `main.js`: `options.look && options.diorama && car.tier === 'story'` 분기 한정으로 `applyStoryDiorama` 렌더·리사이즈·품질·캡처(`__trainCapture.dioramaPose`, `__trainCapture.p1`, `NightExpress.diorama`) 배선을 최소 추가했다. 게임 시뮬레이션·충돌·입력·세이브·기본 화면·기존 `?look=1`·전투/보스 객차 동작은 무변경이다. 통합 시 소유자 검토 및 확인을 요청한다.
  3. **컷신 s3 `roof_panel` 연동 계약(WP-2)**:
     - `assets/train/cars/car_exterior_X_BLOCKOUT.glb` / `Y` 및 `train/tools/blender/build_lounge_blockout.py`에 중앙 파괴 패널 별도 노드 `roof_panel`(x ∈ [-3, +3], `extras.final: false`)을 분리 반영했다(외형 전체 바운딩 박스 26.00×5.20×5.48 m 불변).
     - 디오라마 런타임은 `window.NightExpress.diorama.setRoofPanelVisible(bool)` / `isRoofPanelVisible()`로 가시성 on/off를 제공한다(파괴 연출·파편은 컷신 WP 소유).
  4. **Blender CLI 재출력 안내**: 본 작업 환경에 Blender 바이너리가 없어 `build_lounge_blockout.py`의 `roof_panel` 분리를 `fake_bpy.py` 에뮬레이션으로 검증하고 `car_exterior_X/Y_BLOCKOUT.glb`에 동일 지오메트리·피벗으로 직접 반영했다(`glb_audit.py`·`GLTFLoader` 통과). 향후 Blender CLI 일괄 재생성 시 `build_lounge_blockout.py` 명령으로 1:1 재현 가능하다.
- **상태 (2026-12-09)**: **대기** — WP-3 병합 및 WP-2 컷신 연동 시 확인 예정.

