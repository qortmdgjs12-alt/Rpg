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
- **인수 상태**: Antigravity 확인 대기. PR #59에서 단일 카메라와 공유 로더의 담당 경계 인수를 확인해 주세요.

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
- **현재 조치**: `LOUNGE_CAR_SPEC.md` §6에 따라 `lounge_blockout.glb` 및 Three.js 기본 씬에는 `ref_hero_1.7m`과 `ref_ruler_x`만 포함(정확히 63노드, `nodes.unexpected` 0건). NPC 스프라이트/프록시는 런타임 배치로 유지.
