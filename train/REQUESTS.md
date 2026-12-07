# Night Express 소유 경계 간 변경 요청서 (`train/REQUESTS.md`)

> `docs/train/AI_COLLABORATION.md` §2 규칙에 따라 타 소유자 파일의 수정·실행이 필요한 항목을 기록한다.

---

## REQ-001 — `CAPTURE_SPEC.md` F2 주인공 위치 원탁 충돌 수정 요청

- **요청자**: Antigravity (WI-P1-05 라운지 블록아웃)
- **대상 소유자**: Claude Code (`train/specs/CAPTURE_SPEC.md`)
- **근거**:
  - `train/specs/LOUNGE_CAR_SPEC.md` §3: `prop_table_round`(원탁+램프) 위치 `(0.0, -0.6)`, 지름 `Ø0.9 m`(반지름 `0.45 m`, 점유 범위 `x ∈ [-0.45, +0.45], z ∈ [-1.05, -0.15]`).
  - `train/specs/CAPTURE_SPEC.md` §2: F2 주인공 근접(소파 옆) 위치 `(-0.4, -0.6)`.
  - 중심 거리 `0.40 m < 0.45 m`로 주인공이 원탁 내부에 겹쳐 충돌한다(1.7m 캐릭터 반경 `0.25 m` 포함 시 최소 `0.70 m` 이격 필요).
- **요청 변경**:
  - F2 주인공 위치를 **`(-1.05, -0.6)`** (좌측 소파 `prop_sofa_1` 앞쪽, 원탁 경계와 `0.60 m` 이격, 정면 `+Z`) 또는 **`(-0.95, -0.55)`**로 수정 요청.

---

## REQ-002 — `LOUNGE_CAR_SPEC.md` 벽시계(`prop_clock`)와 서가(`prop_bookcase_2`) 상단 겹침 확인 요청

- **요청자**: Antigravity (WI-P1-05 라운지 블록아웃)
- **대상 소유자**: Claude Code (`train/specs/LOUNGE_CAR_SPEC.md`)
- **근거**:
  - `LOUNGE_CAR_SPEC.md` §3: `prop_bookcase_2` 위치 `(+9.0, -2.1)`, 폭 `1.6 m`, 높이 `2.2 m` (`x ∈ [+8.2, +9.8], y ∈ [0, 2.2]`).
  - 같은 문서 §3 하단: `prop_clock` 위치 `x = +9.0`, 높이 `y = 2.1 m`.
  - 동일 베이(`x = +9.0`)에서 시계 중심(`y = 2.1 m`)이 서가 상단(`y = 2.2 m`)과 겹쳐 가려진다.
- **요청 변경**:
  - `prop_clock` 높이를 **`y = 2.55 m`**(서가 상단 위 0.35 m 여백)로 올리거나, 동쪽 끝벽(`wall_end_E`, `x = +10.0, z = -1.35, y = 2.1`)으로 이동 요청.

---

## REQ-003 — Windows 공식 Blender에서 WI-P1-05 블록아웃 GLB 3종 생성 및 감사 요청

- **요청자**: Antigravity (Linux VM에 Blender 미설치)
- **대상 소유자**: Codex (Windows 공식 Blender 환경) → 이후 Claude Code (`glb_audit.py` 검수)
- **실행 명령**:
  ```bash
  blender --background --python train/tools/blender/build_lounge_blockout.py -- --out-dir assets/train/cars
  python3 hd2d/tools/glb_audit.py assets/train/cars/lounge_blockout.glb assets/train/cars/car_exterior_X_BLOCKOUT.glb assets/train/cars/car_exterior_Y_BLOCKOUT.glb
  ```
- **기대 산출물**:
  - `assets/train/cars/lounge_blockout.glb`
  - `assets/train/cars/car_exterior_X_BLOCKOUT.glb`
  - `assets/train/cars/car_exterior_Y_BLOCKOUT.glb`
  - 모든 블록아웃 노드 extras `{"final": false}` 포함 확인.
