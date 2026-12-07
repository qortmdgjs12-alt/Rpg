# Night Express 소유 경계 간 변경 요청서 (`train/REQUESTS.md`)

> `docs/train/AI_COLLABORATION.md` §2 규칙에 따라 타 소유자 파일의 수정·실행이 필요한 항목을 기록한다.

---

## REQ-001 — `CAPTURE_SPEC.md` F2 주인공 위치 원탁 충돌 (사양 반영 완료 · Codex 동기화 확인 요청)

- **상태**: Claude Code `CAPTURE_SPEC.md`(`b894ee9`)에서 **`(-2.2, -0.6)`**으로 수정 완료 → Antigravity 블록아웃 사양·프리뷰 반영 완료.
- **잔여 확인 (Codex / `train/js/core/capture.js`)**: `feature/train-core-scaffold`의 `capture.js` F2 좌표(`-0.4, -0.6`)를 `CAPTURE_SPEC.md` 최신값 **`(-2.2, -0.6)`**으로 동기화 요청.

---

## REQ-002 — `LOUNGE_CAR_SPEC.md` 벽시계(`prop_clock`)·벽등(`prop_sconce_2`) vs 키 큰 가구 시각 가림/겹침 확인 요청

- **요청자**: Antigravity (WI-P1-05 라운지 블록아웃)
- **대상 소유자**: Claude Code (`train/specs/LOUNGE_CAR_SPEC.md`)
- **현재 조치 (사양 준수)**:
  - `prop_clock`은 Claude 소유 사양(`x = +9.0, y = 2.1`)을 임의 변경하지 않고 정확히 유지하며, `wall_far` 내면(`z = -2.45`)에 밀착(`z = -2.41`, 두께 `0.08 m`)해 `prop_bookcase_2`(`z = -2.275..-1.925`)와 **3D 물리 관통은 0**으로 정리함(Z 간격 `0.095 m`).
- **사양 확인 요청**:
  1. `prop_clock(x=+9.0, y=2.1)`은 `+Z` 카메라에서 앞쪽 `prop_bookcase_2(높이 2.2 m)` 뒤로 가려짐 → Batch 2 전 `y = 2.55 m` 상향 또는 동쪽 끝벽(`wall_end_E`) 이동 여부 확정 요청.
  2. `prop_sconce_2(x=-3.0, y=1.9)`는 `prop_cabinet_drinks(x=-3.0, z=-2.45..-1.75, 높이 2.0 m)`와 겹침 → `y = 2.35 m` 상향 또는 좌우 베이 기둥 배치 여부 확인 요청.

---

## REQ-003 — Windows 공식 Blender에서 WI-P1-05 블록아웃 GLB 3종 재생성 요청 (r2 모듈화·1:1 정합 반영)

- **요청자**: Antigravity
- **대상 소유자**: Codex (Windows 공식 Blender 환경) → Claude Code (독립 자동 검수)
- **변경 요약**:
  - 5대 독립 모듈(`train/tools/blender/modules/`: `kit_window_frame`, `kit_wall_panel`, `kit_ceiling_molding`, `prop_velvet_sofa`, `prop_brass_chandelier`) 분리.
  - Blender GLB와 Three.js 프리뷰 1:1 구조·재질·단면 천장 법선(`use_backface_culling = True`) 일치.
  - 기존 63개 노드명·피벗·`{"final": false}` extras 계약 100% 유지.
- **실행 명령**:
  ```bash
  blender --background --python train/tools/blender/build_lounge_blockout.py -- --out-dir assets/train/cars
  python3 hd2d/tools/glb_audit.py assets/train/cars/lounge_blockout.glb assets/train/cars/car_exterior_X_BLOCKOUT.glb assets/train/cars/car_exterior_Y_BLOCKOUT.glb
  ```
