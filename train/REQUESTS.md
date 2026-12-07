# Night Express 소유 경계 간 변경 요청서 (`train/REQUESTS.md`)

> `docs/train/AI_COLLABORATION.md` §2 규칙에 따라 타 소유자 파일의 수정·실행이 필요한 항목을 기록한다.

---

## REQ-001 — F2 주인공 위치

- 최신 Claude 검수 커밋 `9096b043`의 `(-1.05, -0.6)`을 캡처 엔진과 블록아웃 사양에 반영했다. 실제 GLB의 F2 충돌 검수를 통과했다.

---

## REQ-002 — 벽시계·벽등 위치

- 최신 라운지 사양의 시계 `(x=9.2, y=2.55)`와 벽등 `y=2.6`을 반영했다. 실제 GLB에서 벽부착물과 가구의 물리 겹침 검사를 통과했다.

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
