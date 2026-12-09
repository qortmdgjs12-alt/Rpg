# CONTRACTS — 공통 인터페이스 8종과 카메라 프로파일

상태: **Batch 1 확정(필드), 수치는 시험값.** 2026-12-09 갱신: §3 암전 스냅 예외, §6 보스·컷신 확정 델타 반영. 정의 소유자만 변경한다. 소비자는 `train/REQUESTS.md`로 변경을 요청한다. 단위 m, +Y 위, 시뮬 좌표 변환 `1 px = 1/34 m`. 이름·필드 변경은 소유자 PR + 소비자 확인.

## 1. 인터페이스

| # | 이름 | 정의 소유 | 소비자 | 필드 |
| --- | --- | --- | --- | --- |
| 1 | `Intent` | Codex | 전체 | `move:{x,y}`(−1..1, **y=−1이 위(카메라에서 먼 쪽, −Z)**), `attack`, `dodge`, `parry`, `skill`, `heal`(bool, 이벤트 엣지). 키보드·터치·패드 공통 |
| 2 | `CameraProfile` | Antigravity | Codex | `mode`, `pitchDeg`, `vh`, `projection`(ortho\|persp), `fov?`, `deadzone:{x,y}`, `clampRect`, `safeInsets:{l,r,t,b}`, `lookAhead`, `shake` |
| 3 | `QualityProfile` | Codex | Antigravity | `resScale`, `maxLights`, `bloom`, `tiltShift`, `particleCap`, `shadowMode`. `?q=low\|mid\|high` |
| 4 | `ExteriorSpec` | Claude Code | Antigravity, Codex | `length`, `width`, `height`, `floorY`, `wheelDia`. X안·Y안 후보 병기(확정 아님) |
| 5 | `CarSpec` | Claude Code(스키마) / Codex(로더) | Antigravity, Codex | `id`, `tier`(story\|combat\|boss), `interior:{size:{l,w,h}, zones[]}`, `spawns[]`, `doors[]`, `navGrid`, `cameraProfiles{explore?,combat?,boss?}`, `lightingProfile`, `outsidePlate`, `kitModules[]` |
| 6 | `ArenaSpec` | Claude Code | Codex, Antigravity | `size:{l,w}`(m), `obstacles[]`, `spawns[]`. 보스·몬스터 패턴 거리는 **m 단위** |
| 7 | `RenderEvents`(sim→view) | Codex | Antigravity | 기존 `S.ev` 이벤트 계약 승계. **이벤트 이름·필드는 `hd2d/js/sim.js`와 같다**(`hit`, `parry`, `heal{x,y,v}`, `tele{tele}`, 회피는 `dash{skill}`). 시각 효과가 게임 로직을 바꾸지 않는다 |
| 8 | `MetricsReport` | Claude Code | 전체 | `fpsP50`(중앙값 FPS), `fpsP95`(**정의: 1000 / frameMsP95, 하위 5% 프레임 기준**), `frameMsP95`, `frameMsP99`, `drawCalls`, `triangles`, `textures`, `geometries`, `gpuMiB`, `lights`, `env:{renderer:"gpu"\|"software", gpu, res, preset}` |

`MetricsReport.env.renderer`가 `software`이면 성능 판정은 **미검증**이다.

## 2. URL 파라미터 (Codex 구현)

`?q=low|mid|high`, `?metrics=1`, `?capture=<F-id>`(시간·시드·카메라 고정), `?t=<초>`, `?cam=explore|combat|boss`, `?pitch=18|22|38|43|48`, `?proj=ortho|persp`, `?fov=<도>`, `?vh=<m>`. 캡처 JSON `window.__trainCapture`는 `train/specs/CAPTURE_SPEC.md` §6 참조(Codex 구현 요청 사항, 미확인).

## 3. 카메라 프로파일 (모드별 별도 값, 모두 시험값)

| 모드 | 캐릭터 화면 높이 | 가시 영역 요구 | 확정 시점 |
| --- | --- | --- | --- |
| `explore`(스토리 객차, **단면 디오라마**) | 12~15%(R2 눈대중, 미검증). 기존 16~22%는 폐기 후보 | 객차 끝 void 0, 단면 밖 설원 노출 정상, 하단 UI 안전 영역 반영 | WP-4 캡처 |
| `combat`(일반 전투, **순수 내부 시점**) | **피치 43°, 주인공 ≈10%**(DIRECTION_RESET §6, 목업 근거) | 교전 중인 적 전원 + 텔레그래프가 화면 안, 가장자리 비네팅 | WP-3 캡처 |
| `boss`(**순수 내부 시점**) | **피치 43°, 보스 머리가 HUD 바 아래에 들어오는 조건 → 주인공 ≈8.9%, 보스 ≈28%**(보스 키 = 주인공 × 3.0 가정, 목업 근거) | 보스·주인공·텔레그래프가 화면 안, 주인공 모바일 가로 ≥ 35 px | WP-3 캡처 |

- 탐험 값을 전투·보스에 강제하지 않는다. 모드 전환은 줌 변화율 ≤ 8%/s로 이징.
- **암전 스냅 예외 (총괄 승인·Antigravity 동의, REQ-006 종결, 2026-12-09):** 암전(0.6~0.8 s) 중 객차 교체 프레임의 `explore → combat` 스냅은 ≤ 8%/s 제한의 예외로 허용한다. 암전 밖의 전환·자동 줌은 ≤ 8%/s를 유지한다. 구현: `setMode(mode, { blackout: true, snap: true })`(`train/js/camera/train-camera.js`), 암전 밖 `snap: true`는 `blocked_outside_blackout`으로 차단. 회귀: `train/tests/sim.mjs`(스냅 허용·차단·≤ 8%/s·`snap:false`).
- **2026-12-09 구도 재설정(사용자 확정):** 전투·보스 피치 43°, 스토리 객차는 단면 디오라마. 위 표 수치는 목업 측정(소프트웨어 렌더)이라 WP-3·WP-4 실제 엔진 캡처로 다시 확인한다(`train/specs/DIRECTION_RESET_2026-12-09.md`). 하단 UI는 전폭 40% 비움에서 **좌우 하단 조작 구역만 비움**으로 바꾸는 안이며 UI 시안 승인 전까지 기존 `safeInsets`를 유지한다.
- 모든 프로파일은 같은 프레이밍 캡처 비교로 검증. 피치는 18°/22°/38°/43°/48° 후보(18°·22°는 Antigravity 제안), 투영은 직교 vs 좁은 FOV 후보를 비교한다.
- 스프라이트 환산계수(가정 0.88)와 카메라 수치는 Phase 1 첫 캡처의 알파 마스크 실측으로 보정한다.
- 모바일 하단 UI 영역: 화면 하단 약 40%에는 중요 정보를 두지 않고, 주인공이 UI 아래로 숨지 않도록 카메라를 오프셋한다.

## 4. 객차 규격 시험값

| 항목 | 값(시험값) |
| --- | --- |
| 외형 X안 | 길이 26 / 폭 5.4 / 높이 5.2 m |
| 외형 Y안 | 길이 26 / 폭 4.6 / 높이 5.6 m |
| 라운지(스토리) 내부 | 20 m × 폭 4.9 m × 천장 3.8 m |
| 일반 전투 객차 | 11×8, 13×9, 15×10 m 비교 |
| 보스 객차 | 14, 16, 18 m 정사각 비교 |

## 5. 코드 계약 요점

- `train/js/sim`은 DOM·Three.js 독립, 고정 스텝 `DT=1/60`.
- 입력은 `Intent`만 거친다. 키보드·터치가 시뮬에 직접 닿지 않는다.
- 마을 코드는 import로 읽기 전용 참조하거나 포크한다. 포크는 `train/FORKS.md`에 원 파일·원 커밋 해시·변경 사유를 기록한다.
- 전역 `assets/manifest.json` 대신 `assets/train/manifest.json`을 쓴다.

`MetricsReport.frameMs*`는 프레임 간격(rAF)이며 vsync 상한이 있어 GPU 시간이 아니다. `gpuMiB`는 측정하지 못하면 `null`이다.

## 6. 보스·컷신 계약 확정 델타 (REQ-005, 총괄 확정 2026-12-09)

상세 필드는 `train/specs/BOSS_CONTRACT_DRAFT.md` §0. **구현은 미착수**(안티그래비티 세션 1 결과물 없음 — 재작업 필요). 새 보스 콘셉트는 사용자 승인 전이며 `placeholder_boss`만 사용한다.

- 외부 JSON 시간 = 정수 `ms`, 시뮬 초기화 시 60 Hz 틱 정규화 `Math.max(1, Math.round(ms / (DT * 1000)))`.
- 보스 이벤트는 `snake_case`: `boss_phase`, `boss_stagger`, `boss_groggy_start`, `boss_groggy_end`, `boss_defeated`.
- `tele` 이벤트는 `train/` 전용으로 **미터 직접 전달**(`unit: 'm'`). 마을 `hd2d` 이벤트(px)와 섞이면 뷰가 `unit`으로 구분한다.
- 같은 프레임 우선순위: 사망 > 페이즈 전환 > 그로기.
- `CutsceneTrack` 재생기는 DOM·Three.js 독립 순수 모듈(`train/js/sim/cutscene.js`, 미구현). 정상 종료와 스킵은 `endState`를 1회 핸드오프하는 동치 결과여야 한다.

