# WP-4 — 스토리 객차 옆 단면 디오라마 렌더 (안티그래비티)

- **모델:** 네온 · 카본 · 하이드로젠 3종 중 **3D 렌더링·셰이더 성능이 가장 높은 것** (사용자가 선택)
- **강도(추론):** 높음
- **브랜치:** `origin/claude/gifted-ritchie-eji81l` 최신에서 `feature/train-story-diorama`. 이 브랜치만 푸시. `main`·`train/integration` 직접 푸시/병합, 강제 푸시, 기존 브랜치 삭제 금지. WP-3(`feature/train-camera-43deg`)과 파일이 겹치면 `train-camera.js`는 건드리지 말고 요청서(`train/REQUESTS.md`)에 남긴다.

## 배경 (사용자 확정, 2026-12-09)
- 스토리 객차는 **객차 밖 설원이 보이는 옆 단면 디오라마**로 연출한다(옥토패스 트래블러·FF 레조넌스 계열). 레퍼런스 R2(저장소에는 없음, 글 설명): 앞면을 잘라 낸 객차 안에 호박색 램프·목재 패널·가죽 안락의자·탁자, 창은 서리 낀 설원과 침엽수, 인물은 화면 높이 약 12~15%의 소형 스프라이트, 틸트시프트·눈송이, 객차 지붕 가장자리 두께·하부 대차·바퀴가 보이고 양옆에 이웃 객차가 일부 보인다.
- **D5-a:** 전투·보스 객차는 단면이 아니라 **순수 내부 시점**이다. 이 작업은 스토리 객차(`lounge`) 전용이다.
- `docs/train/PROJECT_BIBLE.md` §3 개정: 내부는 외형 안에 들어가야 한다(라운지 내부 폭 4.9 m ≤ 외형 폭 5.4 m).
- 현재 엔진의 라운지는 블록아웃이다. 최종 아트(사용자 나노바나나 키 비주얼)가 오기 전까지 **구조·조명·카메라·FX를 완성**하고 GLB는 `assets/train/cars/*_BLOCKOUT.glb`를 쓴다. 최종 아트처럼 보고하지 않는다.

## 할 일 (`train/js/render/`, `train/js/fx/`, `train/shaders/`, `train/tools/blender/` 소유 영역)
1. **단면 렌더**: 가까운 쪽 벽(`nearwall_*`)을 **항상 숨김**(절개)으로 두고, 절단면에서 바닥 두께·지붕 가장자리·벽 두께가 읽히게 한다. 콜리전·내비는 바뀌지 않는다.
2. **외형 + 설원**: `car_exterior_X_BLOCKOUT.glb`(또는 Y안) 외형을 객차 뒤·아래·양옆에 배치(지붕·대차·바퀴·이웃 객차 일부), 객차 밖에 설원 지면·침엽수 실루엣·눈송이. `lounge-look.js`의 설원 플레이트·PMREM·조명(실시간 라이트 ≤ 3)을 재사용한다.
3. **카메라**: 스토리 `explore` 모드 후보 — 피치 38~43°, 주인공 화면 높이 12~15%(R2 눈대중, 미검증). 값은 같은 프레이밍 캡처로 정해 보고한다(`train/tools/composition/capture.cjs` 방식 참고). `train-camera.js`를 바꿔야 하면 요청서로.
4. **틸트시프트**: 저가형 구현(예: 상·하 가장자리 흐림 한 패스 또는 CSS 대체)과 `?q=low`에서 끄는 경로. 풀해상도 고비용 패스 금지, 프레임당 할당 0.
5. **옵트인**: `?look=1&diorama=1`로 켠다(`train/js/core/options.js`에 파라미터 추가 허용, 기본 꺼짐). 기존 `?look=1` 동작과 기본 화면은 바꾸지 않는다.
6. **P1 검사**: 단면 프레임에서 내부가 외형 폭을 넘어 보이는 면적 0을 캡처로 증명한다.

## 검증 (필수, 숫자로 보고)
- 같은 프레이밍 캡처: PC 1366×768·FHD 1920×1080, 모바일 390×844·844×390, 품질 low/mid/high. 오류·WebGL 경고 0건.
- 라이트 수 ≤ 3, 드로콜·삼각형·텍스처·gpuMiB(`window.NightExpress.metrics()`)를 before/after로 기록. **소프트웨어 렌더 값은 성능이 아니다 — "미검증(소프트웨어 렌더)"로 표기.**
- 회귀: `node .github/train/path-guard.mjs`, `hd2d/tests/*` 6종, `node train/tests/sim.mjs`, `node train/tools/review/selftest.mjs`, `node train/tools/review/lounge-review.mjs assets/train/cars/lounge_blockout.glb --kind blockout`.

## 금지·주의
- `hd2d/**`, 루트 2D 게임, `assets/hd2d/**`, `assets/manifest.json`, 세이브 키 무수정. `train/js/sim/**`·`core/main.js`의 게임 로직은 건드리지 않는다(시각 효과가 게임을 바꾸지 않는다). 필요한 배선은 `train/REQUESTS.md`에 요청.
- 새 보스 외형·이름을 쓰지 않는다. 폐기된 귀왕 설정 금지.
- 보고는 한국어: 변경 파일·커밋·실행한 테스트와 결과·캡처 경로·미검증 항목.
