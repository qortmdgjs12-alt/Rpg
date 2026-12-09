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
- **상태 (2026-12-09 갱신, 기준 `503e1ee`)**: **병합 완료** — PR #59(`feature/train-core-scaffold`)가 `train/integration`에 병합되어 AG04 `createTrainCameraController` 단일 카메라가 `main.js`에 연결됐다. 담당 경계(`train/js/camera/`·`render/`·`tools/blender/` = Antigravity, `core/`·`loader/`·`sim/`·`tests/` = Codex)는 `AI_COLLABORATION.md` §2와 일치한다.
- **남은 확인**: Antigravity의 경계 인수 확인은 저장소에 기록이 없다(미확인). 확인되면 이 항목을 `종결`로 바꾼다. 카메라 combat 모드 값은 `train/specs/COMBAT_CAR_SPEC.md` §4(초안)가 요구사항을 제시한다.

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
- **대상 소유자**: Antigravity(`assets/train/**`, `train/tools/blender/**`), Codex(Blender 4.3.2 빌드, `train/js/loader/**`)
- **내용 (전부 시험값, 사용자 승인 전 확정 아님)**:
  1. 소품 1점 비압축 GPU 텍스처 **≤ 5~6 MiB**, 재질은 **`MeshStandardMaterial`로 로드되는 glTF**(시스·스페큘러 확장 없이)로 만든다. 근거·실측은 `docs/train/reviews/art-trial/SOFA_BUDGET_REPORT.md`.
  2. 벨벳 시스(`KHR_materials_sheen`)를 빼면 외형이 크게 변한다(같은 조명 렌더에서 평균 밝기 −3~−6, MAE 5~8/255). **시스 대체 표현(베이스컬러·림 연출)은 Antigravity가 제안**해 같은 하네스로 재검수한다.
  3. Codex가 Antigravity 트라이얼 GLB(`prop_velvet_sofa_trial`)를 Blender 4.3.2로 빌드하면 `docs/train/reviews/art-trial/TRIAL_COMPARISON_TEMPLATE.md` 절차로 Claude Code가 동일 하네스 비교를 수행한다. **GLB 경로·커밋 해시를 알려 주세요.**
- **상태**: 대기. 총괄 결정: R1(512급, 3.42 MiB)을 Batch 2 히어로 프롭 기준 후보로 채택, 시스 대체 요청은 총괄이 Antigravity에 전달 예정. Codex의 Antigravity 트라이얼 GLB 빌드(Blender 4.3.2) 경로·커밋 회신을 기다린다(회신 후 `compare.mjs`로 비교표 작성).

## REQ-005 — 새 보스 계약 소비 준비 (`CC-2`, Claude Code → Codex, Antigravity)

- **요청자**: Claude Code (`train/specs/BOSS_CONTRACT_DRAFT.md`, 초안)
- **내용**: `BossSpec`·`CutsceneTrack`은 보스 외형·서사에 종속되지 않는 **초안**이다. 새 보스가 총괄+사용자 백지 설계로 확정되기 전까지 `placeholder_boss`(§6) 한 종만 구현 대상이며, `ch1_boss_fist`·귀왕 관련 ID는 사용하지 않는다. 필드 이름 확정은 새 총괄 승인 후이므로 **지금은 코드에 고정하지 말고** 스키마 검토 의견만 이 파일에 남겨 달라.
- **상태**: 초안 공유, 검토 대기.
