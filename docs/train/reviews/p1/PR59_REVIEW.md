# PR #59 검수 — WI-P1-02·03 (HEAD 9edad9a)

검수자: Claude Code (기술·계약). 코드는 수정하지 않았다. 환경: 소프트웨어 렌더(SwiftShader, Chromium). RTX 3060 Ti·실기기는 **미검증**.

## 판정

**병합 가능 — 조건 2건(아래 "수정 필요" 1·2)을 같은 PR 또는 직후 후속 커밋에서 처리.** 치명적 문제 없음. 마을 보존 확인됨. 병합은 하지 않았다.

## 치명적 문제

없음.

## 수정 필요

| # | 내용 | 근거 | 조치 소유 |
| --- | --- | --- | --- |
| 1 | `fpsP95`가 **상위** 5% FPS를 보고한다. 95프레임 16.7 ms + 5프레임 100 ms 입력 시 `fpsP95 = 59.9`(하위 5%는 10 FPS). `frameMsP95`·`P99`는 정확 | `train/js/core/metrics.js` `fps = ordered.toReversed()…percentile(fps,.95)` 스텁 실행으로 확인 | Codex: `fpsP95 = 1000/frameMsP95`로 계산. 정의는 CONTRACTS에 기재 |
| 2 | 회피 이벤트 이름이 `dodge`(hd2d는 `dash {skill}`). RenderEvents "기존 S.ev 승계" 위반 가능 | `train/js/sim/lounge.js` vs `hd2d/js/sim.js:366` | Codex: `dash`로 맞춤(또는 계약 변경 요청) |
| 3 | 임시 스프라이트가 세계 높이 약 2.17 m(사양 1.7 m). 주인공 비율이 23.9%까지 올라 18°·22°·원근 3종이 16~22% 상한을 넘음 | 알파 박스 실측 후 cos 피치 역산(18°·43° 일치) | Codex: 임시 스프라이트 스케일 조정(알파 박스 높이 = 1.7 m). 수치 재측정은 Claude Code |
| 4 | F2 캡처 위치 (−0.4,−0.6)가 원탁 충돌 영역 안 | 사양 소품 표와 대조 | **Claude Code 수정 완료**: 사양 (−2.2,−0.6) → **후속 정정(P1B1 검수)**: Antigravity REQ-001 수용, 사양 F2 = **(−1.05,−0.6)**. Codex는 `train/js/core/capture.js` F2를 이 값으로 맞춤 |
| 5 | 결정적 캡처 테스트가 헤더 `<select>`의 호버·포커스 렌더 차이로 실패(이 환경). 장면 자체는 4회 신규 로드 해시 동일 | `train/tests/browser.cjs` `digest()`가 HUD 포함 전체 화면 | Codex: 비교 시 `.hud` 숨김 또는 캔버스 영역만. HUD 숨김 패치본(저장소 밖)으로 pc·모바일 가로·세로 3종 통과 확인 |

## 후속 개선

- 임시 플레이어 이동 속도 3.5 m/s vs 마을 기준 3.09 m/s(F6는 3.09로 스크립트). 시뮬 상수를 기준 속도와 맞출지 결정 필요.
- `fixtureFor`·`createLounge`가 하드코딩. Antigravity GLB 연결에는 `train/js/loader` GLB 로더(WI-P1-10)와 사전 로드 후 동기 팩토리 필요(아래 연결성).
- 카메라 구현이 `train/js/core/stage.js`(Codex 경로)에 있다. 최종 `CameraProfile`은 소유권표상 `train/js/camera/**`(Antigravity)로 이전.
- 60 Hz 고정 스텝 + 렌더 보간 없음: 144 Hz 모니터에서 갱신 불균일(저더) 가능. 보간(`alpha = carry/DT`) 검토.
- `Array.prototype.toReversed`(Safari 16+), `Object.hasOwn`(Safari 15.4+) 사용. 모바일 기준 기기 확정 후 최소 OS 확인.
- 컨텍스트 손실 복구(`webglcontextlost`)가 없다(마을은 있음). 모바일 필수.
- `#stage`에 `touch-action: none`·핀치 줌 방지가 없다(`meta viewport`는 확대 허용). 조이스틱과 버튼 동시 멀티터치 테스트 없음.
- `carFill`은 바닥 면적 비율(사양의 단면 점유와 다른 양). 사양 쪽을 정의에 맞게 수정함.
- `heal` 이벤트에 `v`(회복량) 필드 없음.
- CI의 브라우저 잡 2개는 `skipped`(self-hosted·변수 조건). PR 체크는 경로 가드 + 마을 회귀만 실행됨.

## 확인된 항목

| 항목 | 결과 |
| --- | --- |
| 공통 인터페이스 | `Intent`(필드·정규화·이벤트 엣지)·`QualityProfile`·`CarSpec`(fixture)·`MetricsReport`(필드) 계약 준수. 위 수정 필요 1·2 제외 |
| Three.js r180 | `NightExpress.revision === '180'` 테스트 통과. 번들러·신규 의존성 없음, 벤더 three 사용 |
| 60 Hz 고정 스텝 | `DT=1/60`, 누산기 `0.25 s` 상한. `node train/tests/sim.mjs` 통과(프레임 분할 달라도 동일 상태·이벤트) |
| 재사용 | `SpriteActor`·`sprite-hd`·`WorldCache`·`combat-core` 읽기 전용 import, 복사 파일 없음(포크 0). 단 `configureHD({on:false})`로 HD 리메이크 끔(스파이크 한정) |
| 렌더·시뮬 분리 | `train/js/sim/*`에 DOM·Three.js 참조 없음(grep 0). 렌더가 `S.ev`를 소비 |
| 카메라 8종·재현성 | 8종 모두 동작. 신규 로드 4회 픽셀 해시 동일, F6 6개 시간 표본·`hero=0` 같은 구도 확인. 42% 위치·x 클램프 구현 일치 |
| 모바일 입력·화면 | iPhone 13 프로파일 844×390·390×844, 스틱·버튼 탭, 콘솔·404 오류 0, 오버플로 없음(소프트웨어 렌더, 에뮬레이션) |
| 마을 보존 | `0923690` 대비 `train/`·`docs/train/`·`.github/`·3개 문서 외 변경 0, 마을 핵심 회귀 5종 통과, 경로 가드 통과 |
| 히어로 박스 정확성 | 인게임 알파 박스가 독립 픽셀 차분 박스와 ±1 px 일치(8설정×2해상도) |
| PR 상태 | mergeable clean, `train/integration` 대상, `merge-tree` 충돌 없음 |

## 연결성 — Antigravity 객차 GLB

가능. 필요 작업: ① `train/js/loader`에 `GLTFLoader`(벤더에 있음) 래퍼, 노드 이름 규약(`nearwall_upper` 등) 해석 ② 비동기 사전 로드 후 `WorldCache.get(id, build)`의 동기 팩토리에 `{scene, reflectors:[]}` 반환(캐시가 geometry·material·texture를 순회 등록하므로 라이트맵 UV2도 정리됨) ③ `CarSpec`을 `assets/train/manifest.json`에서 로드하고 `kitModules`·`lightingProfile` 채움 ④ `MeshBasicMaterial` 라이트맵 채널(`uv1`) 지원. 현 `stage.js`는 박스 고정이라 교체 필요.

## 미검증

- RTX 3060 Ti 측정(PR 본문 p95 7.0 ms·26 draws·174 tris): 재현하지 못함. 아울러 **7 ms 간격은 모니터 주사율(약 143 Hz)이 상한인 vsync 값이며 GPU 비용이 아님**. 174 삼각형 고정 장면이라 예산 판정 근거로 쓰지 않는다.
- Edge, Chrome(채널), 실기기 iOS/Android, 발열·5분 연속, 활성 GPU MiB(`gpuMiB`는 null).
- GPU 렌더러에서의 캡처 결정성, 컨텍스트 손실, 멀티터치.
