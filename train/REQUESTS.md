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
- **요청 조치**: `stage.js`의 `createFixtureCamera`를 `import { createTrainCameraController } from '../camera/train-camera.js'`로 교체해 단일화 검토 요청.

---

## REQ-002 — 최신 확정 사양(`9096b04`) 기준 Windows Blender GLB 3종 재생성 (`CX-6`)

- **요청자**: Antigravity (Linux VM에 Blender 미설치)
- **대상 소유자**: Codex (Windows 공식 Blender 환경) → Claude Code (`lounge-review.mjs` 실 GLB 검수)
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
