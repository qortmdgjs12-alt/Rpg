# 철마왕 등장 컷신 콘티 (10초) — 스토리 → 구도 전환 → 보스전

상태: **방향 확정(2026-12-09, 사용자), 데이터·콘티는 시험값.** 데이터: `train/specs/boss/ironhorse_king_intro.cutscene.json`(`CutsceneTrack` §5 스키마, 정합 검사 위반 0건·재생 구현은 미착수).
흐름(사용자 지시): **스토리 객차 진행(단면 디오라마) → 트리거에서 영상 같은 구도로 전환 → 컷신 → 보스전(43° 내부 시점).**
출처: 옛 프로토타입 `demos/night-express/`(`main`, 읽기 전용)의 **샷 구조와 타이밍만** 가져왔다. 옛 보스(붉은 갈기·철권·귀왕)와 문구는 쓰지 않았다.

## 1. 샷 표

| 샷 | 시간(ms) | 화면 | 사건 | 카메라 rig(시험) | 내외부 규칙 |
| --- | --- | --- | --- | --- | --- |
| s1 | 0–1800 | 스토리 객차 내부. **0–500 ms에 디오라마 구도에서 주인공 뒤쪽 3인칭으로 부드럽게 전환**(디오라마 → 시네마) | 레터박스 열림, 700 ms부터 객차 진동, 자막 키 "열차가 흔들린다" | `gameplay_current` → `behind_hero_story`(500) | 내부만 |
| s2 | 1800–4500 | 카메라가 창가로 이동, 창밖 설원 → 멀리 **지붕 위 철마왕 실루엣** | 4500 ms 보스 등장(웅크림), 굴뚝 증기 | `window_close`(3400) → `window_far_roof`(4500) | 내부 → 창 너머(외부는 창 프레임 안) |
| s3 | 4500–6800 | **객차 밖 측면 와이드**. 철마왕이 도약해 지붕으로 내려앉는다 | 5450 도약, **6300 지붕 파괴**·섬광 220 ms·진동 750 ms·먼지 | `exterior_wide_side`(5450) → `exterior_impact_follow`(6300) | **외부만** |
| s4 | 6800–7350 | 암전 | 7050에 객차 교체: 보스 객차 로드, 주인공·철마왕 스폰 배치(암전 300 ms) | — | 암전 중에만 교체(BIBLE) |
| s5 | 7350–10000 | 보스 객차 **내부 낮은 시점**, 먼지 속에서 철마왕이 일어나 대치 | 9000 굴뚝 증기 폭발, 9250 보스 이름·체력바 등장, 9600 레터박스 닫힘 | `arena_low_start`(컷) → `boss_profile_43`(10000) | 내부만 |

- **핸드오프:** 컷신 카메라는 마지막 키에서 게임플레이 `boss` 프로파일(피치 43°)과 **같은 포즈**로 끝나 점프가 없다. 검증 항목: 컷신 종료 포즈 = `boss` 프로파일 포즈(WP-2 테스트).
- **스킵:** 800 ms 이후 가능. 정상 종료와 스킵은 `endState`를 1회 핸드오프하는 동일 결과여야 한다.
- **입력:** 전체 잠금. 종료 후 철마왕 무적 600 ms(체력바 등장 직후 즉사 방지).
- **접근성:** `reducedMotion`용 대체 트랙(진동·섬광 축소)은 `ironhorse_king_intro_reduced`로 별도 작성(미작성).

## 2. 규칙 점검

| 규칙 | 결과 |
| --- | --- |
| 내부·외형 동시 정면 노출 금지(전투·보스 객차) | s3은 외부만, s5는 내부만, 교체는 s4 암전 중 → **충족(설계상)**. 렌더 프레임 단위 확인은 미실행 |
| 보스 객차 암전 0.3~0.6 s | 300 ms(검사 통과) |
| 스토리 객차 단면 디오라마와의 관계 | s1에서 디오라마 구도를 **시네마 구도로 바꾸는 것**이 사용자가 말한 "구도 전환". 디오라마 → s1 3인칭 전환은 **0.5 s 이징으로 확정**(C1). 컷신 카메라는 설계된 연출이라 게임플레이 줌 변화율 ≤ 8%/s 대상이 아니다. WP-4가 디오라마 카메라 포즈를 읽는 `getPose()`를 제공해야 한다 |
| 보스 외형 하드코딩 금지 | 컷신 데이터는 `boss` 앵커·클립 이름만 사용 |

## 3. 필요한 신규 요소 (아직 없음)

1. **외부 객차 + 지붕 파괴 패널** 에셋(`roof_panel` 파괴 클립, 부서지는 지붕 조각). 현재 `car_exterior_*_BLOCKOUT.glb`에는 파괴 가능한 지붕이 없다.
2. **창밖 지붕 위 철마왕**을 보여 줄 외부 배경(설원+이웃 객차 지붕). WP-4 외형·설원 작업과 공유한다.
3. 철마왕 스프라이트 프레임: `crouch`, `leap`, `rise`, `stand_idle` (현재는 시안 R1 한 장뿐 — WP-6).
4. **재생기** `train/js/sim/cutscene.js`와 카메라 rig 실좌표(객차 GLB 기준) — WP-2 / WP-4.

## 4. 실사 영상 보조안 (사용자 AI 영상 툴용, 선택)

s3 샷은 `method: hybrid`로 두었다. 영상이 만들어지면 `videoRef`로 쓰고, 없으면 실시간 렌더로 대체된다. 아래는 외부 툴에 붙일 영어 프롬프트 초안이다(시안 R1 외형 기준, 귀왕 요소 없음).

```
10-second single cinematic shot, dark fantasy steampunk, pixel-art characters in a 3D night scene (HD-2D look).
A night train rushes through a snowy pine forest under moonlight (teal-blue ambient, warm amber lamps inside the cars).
0-2s: inside a wood-paneled carriage, behind the young swordsman in a red-trimmed brown coat; the carriage shudders, lamps swing, dust falls.
2-4.5s: camera glides to a frosted window; far ahead on the roof of the train stands a colossal armored gorilla —
ice crystals growing from its back and forearms, riveted dark-steel plate armor, brass pressure gauge on the chest,
a smoking steam chimney on the shoulder, glowing icy-blue eyes.
4.5-6.3s: outside wide side view; the beast leaps in a high arc and crashes onto the roof of the carriage, planks and snow exploding.
6.3-7s: white flash, dust and steam fill the frame.
7-10s: low angle inside the wrecked carriage, the gorilla rises slowly through dust and steam facing the swordsman.
No text, no logos, no red mane, no golden eyes. Moody, grounded, readable silhouettes, subtle film grain.
```

## 5. 결정 기록 (사용자 위임 — 총괄이 이상적인 쪽으로 확정, 2026-12-09)

- **C1 확정: 0.5 s 이징 전환.** 큰 구도 차이(디오라마 → 3인칭)를 즉시 컷으로 하면 방향 감각을 잃기 쉽고, "영상처럼 구도가 바뀐다"는 요청에는 부드러운 전환이 맞다. 레터박스가 같은 시점에 열려 전환을 가린다.
- **C2 확정: 10초 유지.** 옛 프로토타입과 같은 길이이고 s2·s5가 보스 인상을 만든다. 스킵은 800 ms 이후 가능하므로 반복 플레이 부담은 낮다.
- **C3 확정: `hybrid` 유지.** 사용자 영상이 있으면 s3에 `videoRef`로 쓰고 없으면 실시간 렌더로 대체한다. 영상이 없어도 개발이 막히지 않는다.
