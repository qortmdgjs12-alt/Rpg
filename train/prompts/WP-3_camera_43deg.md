# WP-3 — 전투·보스 카메라 43° 프로파일 개정 (안티그래비티)

- **모델:** **네온 (Gemini 4 Neon)** — 코딩 에이전트 순위 1위, 정확도가 중요한 소규모·다단계 수정에 적합
- **강도(추론):** **하이 (`high`)** — 파일 1개·수식·단위 테스트 작업이라 엑스트라는 과함 (근거: `train/prompts/MODEL_GUIDE.md`)
- **브랜치:** `origin/train/integration` 최신(PR #63 병합 이후)에서 `feature/train-camera-43deg`를 만든다. 완료 시 이 브랜치만 푸시하고 PR 설명에 결과를 적는다. `main`·`train/integration` 직접 푸시/병합, 강제 푸시, 기존 브랜치 삭제 금지.

## 배경 (사용자 확정, 2026-12-09)
- 전투·보스 카메라는 **피치 43°, 순수 내부 시점**(단면 디오라마는 스토리 객차 전용). 근거와 캡처: `train/specs/DIRECTION_RESET_2026-12-09.md` §6, `train/screenshots/direction-reset/`, 재현 도구 `train/tools/composition/`.
- 목업 측정(소프트웨어 렌더, 원근 FOV 24°, 1366×768): 잡몹전 주인공 화면 높이 10%, 보스전은 "보스 머리가 화면 y 0.12(HUD 바 아래), 주인공 발 y 0.74" 조건에서 주인공 8.9% / 보스 28.2%.

## 할 일 (`train/js/camera/train-camera.js` 소유 영역 안에서)
1. `MODE_CAMERA_DEFAULTS.combat`: 목표 주인공 화면 높이 **10%**(허용 8.5~12%), 피치 43°.
2. `MODE_CAMERA_DEFAULTS.boss`: **보스 가시성 우선 프레이밍.** `frame(player, dt, { enemies: [{ x, z, height }] })`의 적 항목에 `height`(m, 선택)를 받아 보스 머리 지점이 화면 상단에서 12% 아래에 오고 주인공 발이 화면 y 0.74 부근에 오도록 포커스와 vh를 정한다. 주인공 화면 높이 허용 범위 7.5~11%. `height` 없으면 기존 동작.
3. `explore` 값은 **바꾸지 않는다**(WP-4가 디오라마에서 정한다).
4. 암전 스냅·≤ 8%/s·`blocked_outside_blackout` 계약은 그대로 유지한다.
5. 하단 UI: 전폭 40% 비움 대신 **좌우 하단 조작 구역만 비움**을 쓰는 안은 UI 시안 승인 전이므로 코드 기본값은 유지하고, 옵션(`safeInsets` 확장 필드 등)으로만 선택 가능하게 둔다.

## 검증 (필수, 결과를 숫자로 보고)
- `node train/tests/sim.mjs`의 카메라 블록을 확장해 combat/boss 새 값을 단위 검증하라(허용: 이 파일의 카메라 블록에 추가). 기존 단언은 지우지 않는다.
- **주의:** 현재 `compare.html`은 `vh`·포커스를 이분법으로 직접 풀기 때문에 컨트롤러 프로파일을 바꿔도 측정값이 변하지 않는다(그래서 그 결과만으로는 WP-3를 검증할 수 없다). `compare.html`에 `?engine=1` 모드를 추가하라: 풀이 없이 `createTrainCameraController`의 `combat`/`boss` 기본 프로파일과 `frame(player, 0, { enemies: [{ x, z, height }] })`만으로 프레이밍하고, 같은 측정(`heroPct`, `bossPct`, `heroFootY`, `bossTopY`)을 `window.__composition`에 낸다. `capture.cjs`에 이 모드로 캡처하는 옵션을 넣고, `python3 -m http.server 3000 --bind 127.0.0.1` 후 실행해 **엔진 기본값 결과가 `train/screenshots/direction-reset/measurements.json`의 43° 값(잡몹 heroPct 0.10, 보스 heroPct 0.089·bossPct 0.282·bossTopY 0.12)과 ±0.5%p 이내**임을 보고한다.
- 회귀: `node .github/train/path-guard.mjs`, `hd2d/tests/*`(v4, berserker, environment-v41, combat-v447, dynamic-camera, village-slice-guard), `train/tests/sim.mjs`, `train/tools/review/selftest.mjs`.
- 브라우저: PC 1366×768·FHD 1920×1080, 모바일 390×844·844×390에서 `?cam=combat`, `?cam=boss` 오류 0건.

## 금지·주의
- `hd2d/**`, 루트 2D 게임, `assets/hd2d/**`, `assets/manifest.json`, 세이브 키 무수정.
- 소프트웨어 렌더(SwiftShader) 수치는 **성능이 아니라 구도 확인용**이며 "미검증(소프트웨어 렌더)"로 표기. 실GPU·실기기는 미검증.
- 검증하지 않은 것을 완료로 보고하지 않는다. 보고는 한국어, 변경 파일·커밋·실행한 테스트와 결과·미검증 항목 포함.
- 보스 외형·이름을 코드에 박지 않는다(보스 높이는 입력 데이터).
