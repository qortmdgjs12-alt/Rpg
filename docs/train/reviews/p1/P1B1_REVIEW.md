# Phase 1 Batch 1 독립 기술 검수 (Claude Code)

대상: Codex PR #59 `feature/train-core-scaffold` @ `9edad9a`(검수 시점에도 동일), Antigravity `feature/train-render-lounge-blockout` @ `af25190`.
환경: 소프트웨어 렌더(SwiftShader). **Blender·gltfpack·toktx 없음, 실제 GLB 없음**(어느 브랜치에도 `assets/train/`가 없다). 코드는 수정하지 않았다. 요청서: [P1B1_REQUESTS.md](P1B1_REQUESTS.md).

## 1. 판정

| 대상 | 판정 |
| --- | --- |
| **PR #59 (Codex)** | **병합 가능 — 조건부.** 치명 0. 조건: [PR59_REVIEW.md](PR59_REVIEW.md) "수정 필요" 1·2(`fpsP95`, `dodge`→`dash`)를 같은 PR 또는 직후 커밋에서 처리, 3·5와 F2 위치(−1.05,−0.6)는 후속 커밋 허용. 새 커밋이 없어 재검수 사유 없음. 병합은 하지 않았다. |
| **Antigravity 블록아웃** | **구조·좌표·치수는 합격, 데이터 충돌 4건 수정 후 사용 가능.** 실제 Blender GLB 검수는 **미실행**. 프리뷰(Three.js)와 Blender 스크립트가 서로 다른 지오메트리 코드라 구조 이탈 위험이 있다(§3 A1). |
| **Claude 사양** | 내 사양 오류 3건을 정정(§5). |

## 2. 실행한 것 / 못 한 것

| 실행함 | 결과 |
| --- | --- |
| `node train/tools/review/selftest.mjs` | 합성 GLB 기준선 통과 + 변이 17종 모두 의도한 검사에서 실패 + final 규칙 5건, **23/23 통과** |
| `preview-scene.mjs` (Antigravity Three.js 씬을 Node에서 구성해 같은 검사) | 19 통과 / **4 실패** / 1 경고 — 증거 `evidence/preview-scene-review.json` |
| `emulated-blender.mjs` (Blender 없이 `build_lounge_blockout.py`를 `fake_bpy.py`로 실행→GLB 변환→같은 검사) | 20 통과 / **4 실패** — 증거 `evidence/emulated-blender-review.json` |
| `parity-names.mjs` / `parity-geometry.mjs` | 노드 이름 차이 0. bbox 불일치 4개·삼각형 차이 9개(§3 A1) |
| PR #59 | [PR59_REVIEW.md](PR59_REVIEW.md) 전부(재사용, 중복 작업 없음) |

| **미실행/미검증** | 이유 |
| --- | --- |
| **실제 `lounge_blockout.glb` 검수** | 파일 없음(Codex의 Windows Blender 생성 대기, REQ-003). 도구는 `NOT RUN`(종료코드 3)을 낸다 |
| Blender glTF 익스포터 결과, 열린 면 `recalc_face_normals` 결과, 텍스처·머티리얼 | `fake_bpy`는 스크립트 논리만 실행한다. 열린 시트(바닥·천장)는 작성된 감김만 반영 |
| GPU 성능, 실기기, 프리뷰 렌더 화면 | RTX 3060 Ti·모바일 실측 없음. 소프트웨어 렌더 수치는 성능 근거가 아님 |

## 3. Antigravity 코드 리뷰

심각도: **P0** 치명 · **P1** 수정 필요 · **P2** 후속 · **OK** 확인됨.

| # | 심각도 | 내용 | 근거 |
| --- | --- | --- | --- |
| A1 | **P1** | **프리뷰와 Blender 스크립트가 별개 구현**(JS `lounge-blockout-scene.js` vs Python `build_lounge_blockout.py`). 노드 이름 67↔63 중 겹치는 63개는 같지만, 프리뷰에만 있는 디테일 때문에 모양이 다르다: 카펫 황동 테두리, 스툴·벽등 세부(삼각형 112↔52, 24↔12), 바 카운터 풋프린트 3.64×0.79(스크립트 3.6×0.7), 샹들리에 bbox +0.08 m. 삼각형 합 프리뷰 6.7K ↔ 스크립트 4.3K. `ref_npc_bartender/passenger`는 프리뷰에만 있고 GLB에는 없다(사양 §6의 블록아웃 포함물에도 없음) | `parity-geometry.mjs` |
| A2 | **P1** | 벽 부착물 충돌: 벽등 1·2(y 1.75–2.03)가 짐 선반(y 1.7–1.9)·주류 장식장(2.0)과 겹침. 벽등 4(x 9.0)와 시계(x 9.0, y 2.1)는 서가(높이 2.2) 바로 뒤에 가려짐 | `collision.wallAttach`, REQ-002 |
| A3 | **P1** | 안락의자↔서가_1(5 cm), 스탠드_2↔서가_2 겹침. **원인은 내 사양 값**(정정함, §5). JSON을 따라 고쳐야 한다 | `collision.furniture` |
| A4 | P1 | `--validate-only`가 F2 (−0.4,−0.6)·시계 위치를 하드코딩해 사양이 고쳐진 뒤에도 항상 "충돌" 경고를 낸다. 사양 JSON·`CAPTURE_SPEC`에서 읽어야 한다 | `build_lounge_blockout.py` 7번·8번 블록 |
| A5 | P1 | **카메라 모듈이 계약 일부만 구현**: `deadzone`·`lookAhead`·`safeInsets`·`shake`는 프로파일에만 있고 `applyTrainCameraPose`가 읽지 않는다(추적 컨트롤러·42% 세로 위치는 호출자 책임이지만 문서·구현 없음). `voidExposed`는 원근에서 깊이별 가시 폭 차이(마진)를 무시(Codex `stage.js`는 `depthMargin` 사용). `shouldHideNearwallUpper`는 후보 5종 모두 항상 `true` | `train-camera.js` 65–116행 |
| A6 | P1 | **카메라 구현이 둘**: Codex `stage.js`(직교 거리 32, 세로 −0.08·vh)와 Antigravity `train-camera.js`(거리 28). 같은 vh 표인데 계산이 달라 같은 프레이밍이 보장되지 않는다. 소유권표대로 최종은 Antigravity 모듈 하나로, Codex는 import | PR59 후속 개선과 동일 |
| A7 | P2 | `recalc_face_normals`를 열린 시트(바닥·천장)에 적용. 작성된 감김(바닥 +Y, 천장 −Y)은 에뮬에서 올바르나 Blender의 열린 면 휴리스틱 결과는 실제 GLB로만 확인 가능. 뒤집히면 `FrontSide`에서 바닥이 사라진다 | `normals.floorUp`(실 GLB에서 필수 확인) |
| A8 | P2 | 라이트맵 UV1이 평면 투영 자리표시자(`co.x*0.05+0.5`)라 겹침이 있어 bake 불가. 블록아웃에선 무해, final 전 Smart UV/패킹 필요 | `finalize_object` |
| A9 | P2 | 외형 프록시 지붕 박스가 연결부(몸통 폭 0.78배) 위까지 전체 길이 26 m로 덮여 실루엣 비교가 왜곡될 수 있다 | 스크립트 지붕 블록 |
| OK | — | 좌표·축: +X 길이, 원점 바닥 중심, +Z 절개(`axis.*`, `origin.*` 통과). 쉘 치수 ±2%·`nearwall_low`/`upper` 분리·창 6쌍·아치 천장·조명 6개(1+2+3)·가림 규칙·통로(최소 2.60 m)·`final:false` 63~67개·예산(6.7K≪60K)·Blender 좌표 변환(G2B, det=+1)·`export_extras` 사용 | 도구 전부 |
| OK | — | 엔진 연결성: 노드 이름 규약(`nearwall_upper` 등)·`mat_*` 이름·`extras.final`이 PR59의 로더 계획과 일치. 단 로더(WI-P1-10)가 아직 없다 | PR59 §연결성 |

## 4. 공통 도구

경로 `train/tools/review/` — 사용법·검사표·한계는 [README](../../../../train/tools/review/README.md).

```bash
node train/tools/review/selftest.mjs
node train/tools/review/lounge-review.mjs assets/train/cars/lounge_blockout.glb --kind blockout
```

## 5. 사양 정정 (Claude 소유, 반영 완료)

| 항목 | 이전 | 정정 | 이유 |
| --- | --- | --- | --- |
| `prop_armchair` x | +4.2 | **+4.3** | 서가_1(x 2.2..3.8)과 5 cm 겹침 |
| `prop_floorlamp_2` x | +8.4 | **+7.6** | 서가_2(x 8.2..9.8)와 겹침 |
| 벽등 y / 4번 x | 1.9 / +9.0 | **2.6 / +8.4** | 짐 선반·장식장·서가와 겹침 |
| `prop_clock` | (+9.0, 2.1) | **(+9.2, 2.55)** | 서가 뒤에 가려짐(REQ-002 수용) |
| F2 캡처 위치 | (−2.2,−0.6) | **(−1.05,−0.6)** | REQ-001 수용: 원탁과 0.32 m 반경 이격, 소파 앞 |
| 조명 개수 | 샹들리에 3 + 펜던트 3 = 6 | 확인(이미 정정) | — |
| 노드 이름 규칙 | 미정 | `_1.._N` 접미사, `prop_piano_bench` 별도 노드, `.001` 무시 | 도구·로더 공통 |
| 플랜트 높이 | 0.5–0.6 | 0.5–0.55 | 가림 규칙(z>1.35는 ≤0.55 m) |
