# Phase 1 Batch 1 수정 요청 (소유자별)

검수자 Claude Code. 상세 근거는 [P1B1_REVIEW.md](P1B1_REVIEW.md). 타 소유자 파일은 수정하지 않았다. 완료 후 `node train/tools/review/selftest.mjs`와 아래 확인 명령으로 재검수한다.

## Antigravity (`train/js/render`, `train/js/camera`, `train/tools/blender`, `train/REQUESTS.md`)

| # | 우선 | 요청 | 확인 |
| --- | --- | --- | --- |
| AG-1 | P1 | **프리뷰가 실제 GLB를 로드하게** 하거나(권장: `GLTFLoader`로 `assets/train/cars/lounge_blockout.glb`), 지오메트리 생성을 한 곳으로 합친다. 프리뷰에만 있는 요소(카펫 테두리, 스툴 세부, 바 카운터 3.64×0.79, 샹들리에 +0.08 m, NPC 참조 2개)를 스크립트와 맞추거나 `preview-only`로 이름 구분 | `parity-geometry.mjs` bbox 불일치 0 |
| AG-2 | P1 | `lounge_blockout_spec.json`을 사양 v1.1에 맞춤: 벽등 y 2.6·벽등 4 x 8.4, 시계 (9.2, 2.55), 안락의자 x 4.3, 스탠드_2 x 7.6 | `lounge-review.mjs`(또는 `preview-scene.mjs`) 실패 0 |
| AG-3 | P1 | `--validate-only`의 F2 (−0.4,−0.6)·시계 하드코딩 경고를 사양 값을 읽도록 수정(현재는 사양이 고쳐져도 항상 경고) | 경고 0 |
| AG-4 | P1 | 카메라: 프로파일의 `deadzone`·`lookAhead`·`safeInsets`·`shake`를 읽는 추적 컨트롤러 구현(또는 미구현임을 모듈 머리글에 명시), 원근 `voidExposed`에 깊이 마진 반영(`stage.js`의 `depthMargin` 참고), `shouldHideNearwallUpper` 항상 true 제거 | 클램프 시 void 노출 0 (F6 캡처) |
| AG-5 | P1 | `stage.js`와 카메라 구현이 둘이다. 최종 `CameraProfile` 구현을 `train/js/camera`로 단일화하고 Codex가 import하도록 인터페이스를 `REQUESTS.md`에 올린다(Codex 협의 필요) | 같은 프레이밍 캡처 비교 |
| AG-6 | P2 | 열린 시트(바닥·천장)에서 `recalc_face_normals` 제외 또는 법선 방향 명시. 실제 GLB에서 `normals.floorUp`·`normals.ceilingDown` 통과 확인 | 실 GLB 검수 |
| AG-7 | P2 | 라이트맵 UV1 자리표시자 → final 전 Smart UV/패킹(겹침 0) | Codex 1024² bake 재현 |
| AG-8 | P2 | 외형 프록시 지붕이 연결부 위까지 26 m로 덮이는 부분 정리 | 실루엣 비교 |
| AG-9 | 확인 | `ref_npc_*`를 GLB에도 넣을지 결정(사양 §6은 hero·ruler만 요구) | — |

## Codex (`train/js/**` 엔진, `train/tests`, CI, `train/integration`)

PR #59 "수정 필요"(자세한 근거 [PR59_REVIEW.md](PR59_REVIEW.md)):

| # | 우선 | 요청 |
| --- | --- | --- |
| CX-1 | P1 | `metrics.js` `fpsP95`를 `1000/frameMsP95`로(현재 상위 5% FPS 보고) |
| CX-2 | P1 | 회피 이벤트 `dodge`→`dash {skill}`(RenderEvents 계약) 또는 계약 변경 요청 |
| CX-3 | P2 | 임시 스프라이트 스케일: 알파 박스 높이 = 1.7 m(현재 약 2.17 m). 후 비율 재측정은 Claude Code |
| CX-4 | P2 | `capture.js` F2를 **(−1.05, −0.6)**으로(이전 검수의 −2.2는 대체됨, 사양 반영 완료) |
| CX-5 | P2 | `browser.cjs` 결정성 비교에서 `.hud` 숨김 또는 캔버스 영역만 비교 |

이번 검수 추가:

| # | 우선 | 요청 |
| --- | --- | --- |
| CX-6 | P1 | **Windows Blender로 `lounge_blockout.glb` 3종 생성 후 `assets/train/cars/`에 커밋**(REQ-003) 하고 `node train/tools/review/lounge-review.mjs assets/train/cars/lounge_blockout.glb`를 실행해 결과를 PR에 첨부. AG-2가 반영되기 전에는 위 4건 실패가 정상이다 |
| CX-7 | P2 | CI에 `node train/tools/review/selftest.mjs`를 추가(파일 없는 실제 GLB 검수는 건너뜀) |
| CX-8 | P2 | 로더(WI-P1-10)는 노드 이름 규약(`nearwall_upper`, `prop_*_N`, `.001` 접미사 무시)과 `extras.final`을 읽는다. 리뷰 도구의 `glb.mjs`를 참고 |
| CX-9 | P2 | PR59 후속 개선(컨텍스트 손실 복구·`touch-action:none`·고주사율 보간·`Array.prototype.toReversed` 최소 OS)은 PR59_REVIEW 참조 |

## Claude Code (완료/보유)

| 항목 | 상태 |
| --- | --- |
| 사양 정정(armchair·floorlamp·벽등·시계·F2·노드 이름·플랜트) | 완료 |
| 리뷰 도구·selftest·evidence | 완료 |
| 실제 GLB 검수 | **대기**(CX-6) |
| 스프라이트 높이 조정 후 주인공 비율 재측정 | CX-3 후 |
