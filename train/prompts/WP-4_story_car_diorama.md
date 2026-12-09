# WP-4 — 스토리 객차 옆 단면 디오라마 렌더 (안티그래비티)

- **모델:** **네온 (Gemini 4 Neon)** — 여러 파일·제약이 많은 작업에서 카본보다 빠르고 비용이 낮으며 코딩 순위 1위. 3D·셰이더만 따로 비교한 자료는 없어 일반 코딩 순위로 선택
- **강도(추론):** **엑스트라 하이 (`xhigh`)** — 네온·하이드로젠만 지원하는 최대 단계. 선택기에 보이지 않으면 `high`로 대체. 막혀서 진전이 없으면 **카본 `high`** 로 교체 (근거: `train/prompts/MODEL_GUIDE.md`)
- **브랜치:** `origin/train/integration` 최신(PR #63 병합 이후)에서 `feature/train-story-diorama`를 만든다. 이 브랜치만 푸시한다. `main`·`train/integration` 직접 푸시/병합, 강제 푸시, 기존 브랜치 삭제 금지. WP-3(`feature/train-camera-43deg`)과 겹치는 `train-camera.js`는 건드리지 말고 `train/REQUESTS.md`에 요청으로 남긴다.
- 읽을 문서: `train/specs/DIRECTION_RESET_2026-12-09.md`, `docs/train/PROJECT_BIBLE.md` §3(2026-12-09 개정), `train/specs/LOUNGE_CAR_SPEC.md`(내부 배치는 이미 확정 — **다시 설계하지 않는다**), `train/specs/COMBAT_CAR_SPEC.md` §5(텔레그래프 규약), `train/specs/BOSS_IRONHORSE_KING_INTRO_STORYBOARD.md` §3.

## 0. 목표 그림 (사용자 확정, 이 문서가 최종 결정)

**옆에서 본 객차 단면 디오라마.** 앞면(카메라 쪽 벽)을 잘라 낸 짙은 녹색 객차 한 칸이 눈 덮인 밤 숲 속 선로 위에 있다. 단면 안은 호박색 램프로 따뜻하게 빛나고, 밖은 달빛 청색이다. 옥토패스 트래블러 / FF 레조넌스의 HD-2D 디오라마 느낌(틸트시프트, 눈송이). 레퍼런스 R2의 글 설명: 앞면을 잘라 낸 상자 안에 호박색 램프·목재 패널·가죽 안락의자·탁자, 서리 낀 아치 창과 그 너머 설원·침엽수, 객차 지붕 가장자리 두께·하부 대차·바퀴, 양옆 이웃 객차 일부.

### 결정 사항 (시험값은 캡처로 확정하되 시작값은 아래로 한다)

| 항목 | 결정 |
| --- | --- |
| 카메라 | 원근 FOV 24°, **피치 38° 시작**(허용 38~43°), 주인공 화면 높이 **13%**(허용 12~15%) |
| 가시 범위 | 라운지 내부 20 m가 16:9 PC 화면에 가로로 거의 다 들어오는 줌. 외형 26 m는 양끝이 화면 밖으로 잘려도 됨 |
| 단면 | 가까운 벽(`nearwall_*`)을 **항상 숨김**. 절단면에서 바닥 두께·벽 두께·지붕 가장자리(눈 쌓인 두께)가 읽힌다. 콜리전·내비 불변 |
| 외형 색 | 차체 짙은 녹색 `#1f3a2e`, 황동 트림 `#b8893a`, 지붕 눈 덮개, 하부 대차·바퀴 어두운 철 |
| 이웃 객차 | 좌우에 각 1칸 일부(연결부·통로 문 포함), 같은 외형·다른 장식 |
| 외부 지면 | 달빛 청백 설원, 선로+침목, 침엽수 실루엣(인스턴싱, 3~4겹 시차), 멀리 안개 |
| 창 | 먼 벽의 아치 창은 서리 낀 가장자리 + 창밖 설원 플레이트 스크롤(`lounge-look.js` 재사용). 객차 속도감은 느리게 |
| 조명 | **실시간 라이트 ≤ 3**: 달빛 방향광(청), 샹들리에 호박 점광원, 보조 호박 점광원. 벽등·탁상등은 이미시브 + 가짜 글로 스프라이트 |
| 틸트시프트 | 상·하 약 12% 가장자리 흐림 한 패스(저가형). `?q=low`에서는 끈다 |
| FX | 눈송이 파티클(상한 mid 200 / high 400 / low 0), 증기 한두 줄기 |
| NPC | **이 작업 범위 밖.** 배치 좌표만 `LOUNGE_CAR_SPEC` §3.1을 따르고, 최종 스프라이트는 사용자 아트가 오면 교체 |
| 아트 상태 | 최종 GLB가 아니다. `assets/train/cars/*_BLOCKOUT.glb`로 구조·조명·카메라·FX를 완성하고, 최종 아트처럼 보고하지 않는다 |
| 전환 호환 | 컷신이 이 구도에서 3인칭 뒤 구도로 **0.5 s 이징 전환**하므로(콘티 s1), 디오라마 카메라 포즈를 `getPose()`로 읽을 수 있어야 한다 |

## 1. 할 일 (`train/js/render/`, `train/js/fx/`, `train/shaders/`, `train/tools/blender/` 소유 영역)
1. **단면 렌더** 모듈(예: `train/js/render/diorama-shell.js`): 절개·절단면·지붕 가장자리.
2. **외형+설원 환경**: `car_exterior_X_BLOCKOUT.glb` 외형, 이웃 객차, 선로, 침엽수, 설원, 안개.
3. **파괴 가능한 지붕 패널 노드 `roof_panel`**: 외형에 별도 노드로 두고 가시성 on/off만 지원(파괴 연출은 컷신 쪽 WP). 이 노드가 컷신 s3 지붕 파괴의 전제다(콘티 §3-1).
4. **카메라 후보값 캡처**: 38° / 40° / 43° 같은 프레이밍(주인공 13%) 캡처로 §0 값을 확정해 보고한다(`train/tools/composition/capture.cjs` 방식 참고).
5. **틸트시프트·눈**: 풀해상도 고비용 패스 금지, 프레임당 할당 0, low 품질 비활성 경로.
6. **옵트인**: `?look=1&diorama=1`(`train/js/core/options.js`에 파라미터 추가 허용, 기본 꺼짐). 기존 `?look=1`·기본 화면은 변하지 않는다.
7. **P1 검사**: 단면 프레임에서 내부가 외형 폭을 넘어 보이는 면적 0을 캡처로 증명(라운지 내부 폭 4.9 m ≤ 외형 폭 5.4 m).

## 2. 검증 (필수, 숫자로 보고)
- 같은 프레이밍 캡처: PC 1366×768·FHD 1920×1080, 모바일 390×844·844×390, 품질 low/mid/high. 오류·WebGL 경고 0건.
- 실시간 라이트 ≤ 3, 드로콜·삼각형·텍스처·gpuMiB(`window.NightExpress.metrics()`)를 before/after로 기록. 드로콜 시험 상한은 mid 80 이하이며 초과 시 사유를 적는다. **소프트웨어 렌더 값은 성능이 아니다 — "미검증(소프트웨어 렌더)"로 표기.**
- 회귀: `node .github/train/path-guard.mjs`, `hd2d/tests/` 6종(v4, berserker, environment-v41, combat-v447, dynamic-camera, village-slice-guard), `node train/tests/sim.mjs`, `node train/tools/review/selftest.mjs`, `node train/tools/review/lounge-review.mjs assets/train/cars/lounge_blockout.glb --kind blockout`.

## 3. 금지·주의
- `hd2d/**`, 루트 2D 게임, `assets/hd2d/**`, `assets/manifest.json`, 세이브 키 무수정. `train/js/sim/**`·`core/main.js`의 게임 로직은 건드리지 않는다(시각 효과가 게임을 바꾸지 않는다). 필요한 배선은 `train/REQUESTS.md`에 요청.
- 전투·보스 객차는 이 작업의 대상이 아니다(순수 내부 시점).
- 보스 외형·이름을 쓰지 않는다. 폐기된 귀왕 설정 금지.
- 보고는 한국어: 변경 파일·커밋·실행한 테스트와 결과·캡처 경로·미검증 항목.
