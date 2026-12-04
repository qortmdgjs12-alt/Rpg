# TEAM_WORKFLOW — AI 개발팀 역할·소유 경계·인수인계

> 여러 AI가 각자 게임을 만드는 것이 아니라 **하나의 개발팀처럼 한 게임**을 만든다. 모든 AI는 작업 전 이 문서와 `ART_DIRECTION.md`, `GAME_DESIGN.md`(작성 예정), 자기 지침 파일(`CLAUDE.md`, `AGENTS.md`)을 읽는다.
> 이 문서는 초안이며 최종 승인은 사용자가 한다. 작업 강도(●●●/●●/●)는 현재 단계의 추정이다.
> **현재 범위는 마을 광장의 그래픽 완성이다.** 신규 전투 콘텐츠, 캐릭터 리메이크, 모바일 최적화는 후순위다.

## 1. 역할

| AI | 담당 | 현재 단계(마을 광장 수직 슬라이스) | 강도 |
| --- | --- | --- | --- |
| **GPT** | 컨셉, 배경 스토리, 마을·구역 기획, 게임 시스템 설계(전투·성장·밸런스), 개발 명세, QA 기준 | 마을 역할·NPC 구성 정리, `GAME_DESIGN.md` 초안 | ● (시스템 단계 ●●●) |
| **Nano Banana** | 실제 이미지 생성: 콘셉트, 초상화, 스프라이트 원본 | 광장·건물·소품 기준 이미지, 스프라이트 시트 | ●● |
| **Gemini** | 아트 디렉터: 그래픽 방향, 팔레트, 공간 디자인, 그래픽 평가 | `ART_DIRECTION.md` 빈칸 확정, 캡처 평가 | ●● |
| **Claude Code** | 3D 에셋(Blender, 모델링, 텍스처, GLB), 에셋 제작 도구, 검증(캡처·수치·스프라이트 검수) | 지면·건물·소품 에셋, 같은 구도 캡처 비교 | ● (2026-12-04 재배정, §9) |
| **Antigravity** | 환경·렌더링: 맵 배치, 조명, 안개, DoF, 카메라, 셰이더 | 달빛 색감 구현, 카메라 거리, 얼룩 수정, 분위기 효과 | ●●● |
| **Codex** | 게임 프로그래머: 기능 구현, 통합, 테스트, 버그 수정, 최종 병합 준비 | 통합·회귀 방어선(마을 데이터·저장·모바일 스모크 테스트)·버전 올림 | ●●● (건물·소품 에셋 담당 추가, §9) |
| **사용자** | 총괄 감독: 방향 결정, 최종 승인, 실제 플레이 | 기준 승인, 비교 결과 승인 | ● |

## 2. 소유 경계 (수정 권한)

서로 다른 AI가 **같은 파일을 동시에 수정하지 않는다.** 다른 영역의 파일을 고쳐야 하면 직접 고치지 말고 §4의 요청 절차를 쓴다.

| 영역 | 파일·폴더 | 소유 |
| --- | --- | --- |
| 3D 에셋·텍스처·제작 도구 | `assets/hd2d/**`의 GLB·텍스처, `hd2d/tools/blender/`, `hd2d/tools/make_*_textures.py`, 에셋 폴더의 README·CREDITS | Claude Code |
| 환경·렌더링 | `hd2d/js/view.js`, `engine.js`, `shaders.js`, `occlusion.js`, `dynamic-camera.js`, `maps.js`(카메라·맵 기하), `moonshade-forest/*`(배치·런타임), `world.js`의 조명·배경·안개·배치 | Antigravity |
| 게임 시스템 | `sim.js`, `progression.js`, 직업 모듈(`berserker.js` 등), 저장, `content.js`(몬스터·퀘스트·NPC 서비스), `ui.js` 계열, `js/shared/*` | Codex |
| 에셋 검증 도구 | `hd2d/tools/glb_audit.py`, `hd2d/tools/baselines/` | Claude Code |
| 환경 로드·마을 배치 데이터 | `hd2d/js/environment.js`, `village-layout.js`, `village-landscape.js` | Antigravity (이동 경로·충돌 변경은 사용자 승인) |
| 공통 파일 | `hd2d/version.json`, `hd2d/index.html`의 버전 참조, `DEVELOPMENT_LOG.md`(통합 항목) | **Codex만** 수정 |
| 에셋·배치·충돌 계약 | `ASSET_CONTRACT_village-slice.md` | Claude Code 작성 → 사용자 승인 → 변경은 §9 절차 |
| 게임 디자인 명세 | `GAME_DESIGN.md` | GPT |
| 아트 디자인 명세 | `ART_DIRECTION.md` | Gemini (제안) → 사용자 승인 |
| 테스트·캡처 도구 | `hd2d/tests/` | 해당 기능 소유자. 공용 캡처 하네스는 Claude Code가 유지. **마을 데이터 방어·저장 호환·모바일 스모크 테스트는 Codex**(`06-codex.md` 6~10번) |

경계가 겹치는 곳:
- `world.js`는 조명·배경·안개·배치는 Antigravity, 에셋 자체는 Claude Code가 만든다. 에셋 이름·원점·발자국은 바꾸지 않는다.
- 몬스터·NPC 좌표는 Codex 소유다. 환경 때문에 좌표를 바꿔야 하면 요청한다.
- 이동 경로·충돌 변경은 사용자 승인이 필요하다.

## 3. 인수인계 계약

- **GPT → Codex, Claude Code**: 수치는 문장이 아니라 JSON으로 준다(데미지, 쿨다운, 성장 곡선, 구역·NPC 목록). 저장 호환(`hanma`, `hd2dDemo.v4`, `pxrpg3.save`)을 깨지 않는 설계만 한다.
- **Nano Banana·Gemini → Claude Code, Antigravity**: 이미지는 분위기 참고다. 작업에 필요한 것은 구역도(건물·길·계단·전투 공간), 팔레트 HEX, 구도 값이다(`ART_DIRECTION.md`).
- **Claude Code → Antigravity, Codex**: GLB, 재질 규약(알파, 양면, 커스텀 속성), 에셋 이름·원점·발자국 크기, 삼각형·텍스처 수치를 에셋 폴더 README와 `assets/manifest.json`에 적는다.
- **Antigravity → Codex**: 좌표계·충돌·이동 경로에 영향이 있으면 알린다.
- **Codex → 모두**: 통합 결과와 테스트 결과를 `DEVELOPMENT_LOG.md`에 남긴다.

### 3.1 기준 커밋 (모든 AI가 같은 출발점에서 시작)

1. 착수 조건(§6-0)이 충족되면 사용자가 승인한 문서 브랜치(`docs/art-direction-draft`)를 Codex가 통합 PR로 올리고 **사용자 승인으로 main에 병합**한다. 이때의 main 커밋 해시를 **기준 커밋(BASE)** 으로 `DEVELOPMENT_LOG.md`에 한 줄로 기록하고 사용자에게 알린다.
2. 모든 AI는 BASE에서 자기 영역 브랜치를 만든다(`git switch -c feature/<영역>-<설명> <BASE>`). 작업 시작 전에 `git rev-parse HEAD`로 BASE를 확인하고, 보고서와 브랜치 설명에 **BASE 해시를 적는다.**
3. BASE 이후 main이 바뀌면 Codex가 새 BASE를 공지한다. 각 AI는 **병합(merge)** 으로 따라가며 히스토리를 다시 쓰거나 강제 푸시하지 않는다. 공지가 없으면 BASE에서 계속한다.
4. BASE가 다른 브랜치는 통합하지 않는다. Codex는 통합 전에 각 브랜치의 BASE를 확인한다.
5. 캡처·수치 비교는 같은 BASE의 기준선(`hd2d/screenshots/baseline-v484/`, `hd2d/tools/baselines/`)과 한다. BASE가 갱신되면 기준선도 새로 만든다.

## 4. 영역을 넘는 요청 절차

1. 요청하는 AI가 PR 설명 또는 `DEVELOPMENT_LOG.md`에 "요청: 무엇을, 왜, 어느 파일, 기대 결과"를 쓴다.
2. 소유 AI가 처리하거나 거절 사유를 남긴다.
3. 사용자가 막힌 요청을 판단한다.

## 5. 브랜치·PR 규칙

- 각 AI는 **자기 영역의 브랜치**에만 푸시한다(`feature/<영역>-<설명>` 형식). 한 브랜치는 한 영역만 건드리고, 자기 소유 밖 파일이 diff에 있으면 이유를 적는다. 개별 AI는 PR을 만들지 않고 브랜치·변경 요약·캡처를 Codex에 넘긴다(사용자가 따로 PR을 요청하면 따른다).
- **PR 생성과 통합은 Codex**가 맡는다: 병합 순서, 충돌 해결, 회귀 테스트, 통합 PR 작성. main 병합은 **사용자 승인 없이는 하지 않는다.** main 직접 푸시, 강제 푸시도 금지다.
- 버전 올림과 캐시 키(`version.json`, `HD2D_BUILD`, `index.html`의 `?v=`)는 병렬 작업에서 충돌하기 쉽다. **Codex가 통합 시점에 올린다.** 다른 AI는 "올림 필요"만 적는다.

## 6. 진행 순서 (마을 광장 슬라이스)

0. **착수 조건(두 가지 모두)**: ① 사용자가 `ASSET_CONTRACT_village-slice.md`를 승인한다. ② Gemini가 `ART_DIRECTION.md`의 아트 규격을 확정하고 사용자가 승인한다. 둘 다 끝나기 전에는 **게임 코드와 에셋 제작을 시작하지 않는다**(문서·읽기·준비만). **현재 상태(2026-12-04): ①②가 모두 승인됐다.** 남은 선행 단계는 Codex의 BASE 확정·공지(§3.1)다.
1. **방향**: GPT(기획) → Gemini + Nano Banana(이미지·팔레트·구도) → 사용자 승인
2. **최초 제작**: Claude Code(에셋) ∥ Antigravity(조명·카메라·배치) — 서로 다른 파일
3. **통합·검증**: Codex가 통합, Claude Code가 같은 구도 인게임 캡처와 수치 비교
4. **개선 라운드 최대 2회**: 최초 제작 이후 개선은 **최대 두 차례**다. 매 라운드 끝에 실제 인게임 캡처를 사용자에게 제출해 평가받는다. 두 번째 라운드 후에도 목표 미달이면 계속 반복하지 않고, 남은 격차와 원인을 보고한 뒤 사용자가 방향을 정한다.
5. **평가·승인**: Gemini가 체크리스트로 평가하고, GPT·Codex가 기술 검수하며, 사용자가 실제 플레이로 최종 승인한다.

반복 한도의 목적은 불필요한 무한 반복과 사용량 낭비를 막는 것이다. 한도 안에서도 필수 검증은 줄이지 않는다.

## 7. 플랫폼·품질 정책

- **PC 우선**(FHD, 60 FPS 목표 — 기준 하드웨어는 사용자가 정한다). 모바일 최적화는 보류하되 **모바일에서 깨지지 않는지(로드, 조작, 오류 없음)는 스모크 확인**한다.
- 품질 단계(low/mid/high)는 유지한다. 새 에셋은 low/mid에서 줄일 수 있어야 한다(LOD, 밀도, 후처리 끔).
- 에셋 예산과 기준 하드웨어, 60 FPS 목표는 `ART_DIRECTION.md` §6의 **시험 기준**이다. 실제 측정 전까지 확정값으로 간주하지 않는다.

## 8. 검증 원칙

- 렌더링 변경은 **같은 구도의 전후 인게임 캡처**로 비교한다. 콘셉트 이미지와 직접 비교하지 않는다.
- 비교 수치(평균 밝기, 채도, 하위 5% 밝기, 삼각형, 드로콜)를 함께 남긴다. 측정 환경(소프트웨어 렌더링 여부 포함)을 적는다. **밝기·채도 수치는 참고 지표이며 길과 캐릭터의 가독성이 우선**이다. 수치가 목표 방향이어도 길이나 캐릭터가 읽히지 않으면 불합격이다.
- 에셋 규격(크기·원점·삼각형·재질 수)은 `python3 hd2d/tools/glb_audit.py <폴더> --compare hd2d/tools/baselines/village-glb-v484.json`로 교체 전후에 측정한다(Claude Code 소유 도구).
- **실제 GPU에서 측정하지 않은 성능은 "검증 완료"로 표시하지 않는다.** 소프트웨어 렌더링(SwiftShader)의 FPS와 시간은 성능 증거가 아니다. 보고서에는 `검증 완료(실측)` / `미검증(소프트웨어 렌더링만)`으로 구분해 적는다. 실제 PC 측정은 사용자 또는 Antigravity가 한다.
- 기존 저장 키와 마이그레이션, 직업·보스·퀘스트 동작은 보존한다(`CLAUDE.md`, `AGENTS.md`).

## 9. 문서 지도

| 문서 | 용도 | 소유 |
| --- | --- | --- |
| `TEAM_WORKFLOW.md` | 역할·경계·절차 (이 문서) | 사용자 승인 |
| `ART_DIRECTION.md` | 아트 방향 기준 | Gemini |
| `GAME_DESIGN.md` | 게임 규칙·시스템 (작성 예정) | GPT |
| `ASSET_CONTRACT_village-slice.md` | 에셋 크기·원점·파일명·재질·배치·충돌 계약 | Claude Code 작성, 사용자 승인 |
| `docs/briefs/village-slice/` | AI별 독립 작업 요청서 6종 | Claude Code 작성, 사용자 전달 |
| `CLAUDE.md`, `AGENTS.md` | AI별 작업 규칙 | 각 AI |
| `DEVELOPMENT_LOG.md` | 작업 이력·인수인계 | Codex(통합), 각 AI(자기 항목) |
| `HD2D_ASSET_SPEC.md`, `HD2D_SPRITE_SPEC.md`, `assets/manifest.json` | 에셋·스프라이트 규격 | Claude Code |

## 9. 역할 재배정 (2026-12-04, 사용자 결정)

사유: Claude Code의 사용 할당량이 부족하다. 에셋 제작을 Codex와 Antigravity가 나눠 맡고, Claude Code는 **연결·검수** 역할로 바꾼다. 이 절이 §1·§2·§5·§6과 다르면 **이 절이 우선**한다. 문서 속 "Claude Code가 만든다/지킨다"(에셋 규칙)는 **해당 에셋 제작 담당이 만든다/지킨다**로 읽는다.

| 담당 | 맡는 일 | 소유 파일 |
| --- | --- | --- |
| **Codex** | 건물·소품 GLB·텍스처 제작(`smithy_exterior`, `general_store`, `timber_house`, `moon_inn`, **`guild_hall`**, `stone_arch`, `timber_fence`, `timber_steps`, `flowerbed`, `streetlamp`, `barrel`, `crate`, `hanging_sign`), 회귀 방어선 테스트, 통합·PR·버전 올림 | 위 GLB와 텍스처, 건물·소품용 `hd2d/tools/blender/` 스크립트, 에셋 폴더 README, 마을 데이터 방어·저장·모바일 스모크 테스트, 공통 파일 |
| **Antigravity** | 렌더링·조명·카메라·배치(기존), **지면·길 텍스처(스플랫), 식생(`alder_tree`, `hedgerow`), 물(개울 수면, `fountain_moon.glb` 재질)** | 기존 환경 파일, 지면·식생·물 에셋과 `make_village_textures.py`(새 파일), 변경 기록 `assets/hd2d/moonlit-village/CHANGES-antigravity.md` |
| **Claude Code** | **연결·검수**: 요청서·계약 관리, 제출 브랜치 검수(`glb_audit.py --compare`, 같은 구도 캡처·수치 비교, 소유 경계 확인), 사용자에게 통과/보완 보고, 문서 갱신 | `glb_audit.py`, `hd2d/tools/baselines/`, 캡처 하네스 `hd2d/tests/village-capture.playwright.cjs`, `ASSET_CONTRACT_village-slice.md`, `docs/briefs/`, `docs/evaluations/` |

운영 규칙:
- 두 제작 담당의 파일이 겹치지 않는다. `assets/hd2d/moonlit-village/models/` 안에서도 건물·소품은 Codex, `alder_tree`·`hedgerow`는 Antigravity다. README는 Codex만 고치고, Antigravity는 `CHANGES-antigravity.md`에 적는다(통합 시 Codex가 합친다).
- **라운드 흐름**: 각자 자기 브랜치에 푸시 → Codex가 통합 브랜치를 만든다 → Claude Code가 통합 브랜치를 검수(계약 감사, 같은 구도 캡처·수치 비교, 소유 경계 diff)해 사용자에게 보고 → 사용자 평가 → 개선(최대 2회, §6).
- 같은 구도 캡처는 항상 공용 하네스(`hd2d/tests/village-capture.playwright.cjs`)로 촬영한다. 기준선은 수동 피치 33°·줌 1.7이며 `--pitch=28|30|auto`로 새 카메라를 촬영한다.
- Blender 제작은 `pip install bpy numpy pillow` 후 `hd2d/tools/README.md`의 방법을 따른다. 사용할 수 없으면 조용히 대체하지 말고 사용자에게 보고한다.
- 에셋을 만들 수 없는 항목이 생기면 임의로 범위를 줄이지 말고 사용자에게 보고한다.

### 9.1 GPT 최종 QA 검수 기준 (2026-12-04, 모든 AI 공유)

통합 검증 때 아래 순서와 항목으로 확인하고, 항목마다 **통과 / 문제 / 미검증**으로 구분해 보고한다.

1. **동선 순서**: 광장 → 대장간 골목 → 시장 → 북쪽 상층 주택 → 길드 앞 → 남문·동문. 구간마다 길 가독성, 캐릭터 가독성, 가림 처리, 조명 위계를 본다.
2. **NPC 보존**: 서비스 NPC 5명과 야외 NPC 6명(총 11명)의 기존 기능·행동.
3. **기능 회귀**: 퀘스트 `m1` 수락·진행, 건물 출입·복귀, 상점·제작·강화·분해, 분수 충돌, 저장 호환성.
4. **카메라 28°**: 바닥과 건물이 읽히고, 일반 이동 중 불필요한 흔들림·줌 변동이 없다.
5. **모바일 스모크**: 390×844와 844×390에서 로드·이동·대화·렌더링.
6. **담당 구분**: 건물·소품·기능·테스트 문제는 Codex, 렌더링·조명·카메라·지면 문제는 Antigravity.
7. **금지**: 신규 콘텐츠, NPC, 서비스, 이동 경로, 충돌 변경.
8. **제출물**: 통합 검증 후 사용자가 직접 플레이할 수 있는 링크와 검수 결과. 최종 승인은 사용자 플레이 이후에 한다.

성능 수치는 실제 GPU에서 측정하기 전까지 "미검증"으로 표시한다(소프트웨어 렌더링 결과는 검증으로 치지 않는다).

### 9.2 마을 v2 Round 1 임시 대행 (사용자 결정)

- Claude Code의 사용량 제한 기간에 Codex가 이번 라운드의 계약 문서 관리, 사용자 승인 내용 반영, GLB 규격 및 제출 브랜치 검수, 통합을 맡는다. §2·§9의 파일 소유권과 제작 범위는 유지한다. 기존 감사 도구·기준선을 사용하고, 다음 라운드로 대행 범위를 넘길 때는 사용자 결정을 따른다.
- GPT에는 §9.1 기준으로 동선·게임 기능 보존 검수를, Gemini에는 아트 방향과 캡처 기반 가독성 검수를 요청한다. Codex는 두 독립 검수 결과와 실행한 테스트를 구분해 통합 결과에 기록한다.
- 항목별 구현 승인은 배치와 제작의 기준이다. 통합 결과는 사용자의 최종 플레이 승인 후 main에 병합한다.

## 10. 마을 v2 확장과 숲 슬라이스 (2026-12-04, 사용자 승인)

- 마을은 "광장 허브 + 확장 구역"이다(`GAME_DESIGN.md` v2.0, `ART_DIRECTION.md` v2.0, 계약 §12). 기준 커밋은 `main` `be4cb90`이며 Codex가 마을 확장 BASE로 확정한다.
- 순서: **Round 1(광장 + 대장간 거리)** → 평가·개선(최대 2회) → Round 2(시장·길드, 길드 홀 크기 결정) → Round 3(상층 주택가) → Round 4(개울 정원·전체 연결). 광장과 대장간 거리가 승인되기 전에는 다음 구역을 만들지 않는다.
- 달그림자 숲은 마을 Round 1 승인 후 **두 번째 슬라이스**다(`ART_DIRECTION.md` §7). 다른 맵은 룩 파라미터부터 통일하고 에셋 교체는 맵별 승인을 받는다.
- 구역 확장 좌표(경계·연결점·건물 배치)는 Antigravity 제안 → 사용자 승인 → 구현 순서를 지킨다. 신규 NPC 후보는 보류다.
- 전달용 프롬프트는 `docs/briefs/village-slice/07-handoff-prompts.md`의 "v2 Round 1" 절이다.
