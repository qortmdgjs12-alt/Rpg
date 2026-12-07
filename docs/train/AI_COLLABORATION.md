# AI 협업 기준서 — Night Express

Claude Code, Codex, Antigravity, ChatGPT는 **같은 기준서**를 본다: [PROJECT_BIBLE.md](PROJECT_BIBLE.md), [CONTRACTS.md](CONTRACTS.md), [ASSET_SPEC_TRAIN.md](ASSET_SPEC_TRAIN.md). 이 문서는 역할·경로·브랜치·흐름만 정한다. 이 소유 표는 **`train/`, `assets/train/`, `docs/train/`에만** 적용된다. 마을 프로젝트의 기존 소유권(`CLAUDE.md`, `TEAM_WORKFLOW.md`)과 보존 정책은 그대로다.

## 1. 역할

| AI | 역할 |
| --- | --- |
| Claude Code | 아키텍처, 객차 공간 설계, 에셋 사양, 컷신 타임라인, 구현 검수(기술·계약), 지표 측정 |
| Codex | 엔진, 공통 인터페이스 구현, 시스템, 모바일 성능, 자동 테스트, GitHub 통합(`train/integration`, CI) |
| Antigravity | 객차 모델·환경 그래픽, 조명, 셰이더 시각, 카메라, 파티클·이펙트 |
| ChatGPT | 게임 기획, 스토리, 콘텐츠, 전투 수치·패턴, 작업 지시서, 게임 디자인·시각 품질 평가 |
| 사용자 | 모든 게이트 최종 승인, 기기·계정·미리보기 결정 |

## 2. 편집 경로 소유권

| 소유자 | 경로 |
| --- | --- |
| Claude Code | `docs/train/**`(story 제외), `train/specs/**`, `train/CONTRACTS.md`(이관 후), `train/FORKS.md`, `train/tools/review/**` |
| Codex | `train/index.html`, `train/js/core/**`, `train/js/input/**`, `train/js/sim/**`, `train/js/loader/**`, `train/tests/**`, `train/tools/measure.mjs`, `train/version.json`, `.github/**`, 공유 파일(버전 참조) |
| Antigravity | `assets/train/**`, `train/js/render/**`, `train/js/camera/**`, `train/js/fx/**`, `train/shaders/**`, `train/tools/blender/**` |
| ChatGPT | `docs/train/story/**`, `docs/train/design/**`, `train/data/content/**`의 값 |
| 전원 읽기 전용 | `hd2d/**`, 루트 게임, `assets/manifest.json`, `assets/hd2d/**`, 마을 미병합 브랜치 |

규칙

- 한 파일은 한 소유자만 편집한다. 다른 소유자의 변경이 필요하면 `train/REQUESTS.md`(없으면 PR 설명)에 요청만 남긴다.
- 데이터 JSON: 스키마=Codex, 값=ChatGPT. `train/`용 매니페스트는 `assets/train/manifest.json`.
- ChatGPT는 저장소에 직접 커밋하지 않는다고 가정한다. 산출물은 사용자 또는 Codex가 반입한다(미확정).
- `docs/train/`의 기준서 변경은 Claude Code가 하되, 다른 AI의 요청은 `REQUESTS.md`로 받는다.

## 3. 브랜치

| 브랜치 | 소유 | 용도 |
| --- | --- | --- |
| `train/integration` | Codex | 통합. `main` 병합은 사용자 승인 |
| `feature/train-core-scaffold` | Codex | WI-P1-02, 03 |
| `feature/train-spec-lounge` | Claude Code | WI-P1-01, 04 |
| `feature/train-render-lounge-blockout` | Antigravity | WI-P1-05 (WI-04 확인 후) |
| `claude/happy-galileo-ymtn6s` | Claude Code | 현재 세션의 푸시 허용 브랜치. Phase 0 문서 등록용 |

명명: `feature/train-<영역>-<주제>`. 기존 브랜치 삭제·강제 푸시·`main` 직접 푸시 금지.

## 4. 작업 흐름

1. 작업 지시서(목표/범위/입력/금지/산출물/완료 기준/테스트/보고 형식)를 받는다.
2. 자기 경로에서만 작업하고 자기 브랜치에 커밋한다.
3. 보고는 한국어. 실제 실행한 테스트와 결과, **미검증 항목**을 명시한다. 계획을 완료로 서술하지 않는다.
4. 검수: 제작 → Claude Code 기술·계약 → ChatGPT 시각 → 사용자. 제작자는 자기 결과를 합격 판정하지 않는다.
5. 통합은 Codex가 `train/integration`으로. 충돌은 소유자가 자기 경로만 재배치하고 남의 변경을 버리지 않는다.

## 5. Batch 1 범위

WI-P1-01 캡처 사양(Claude Code), 02 스켈레톤(Codex), 03 재사용 스파이크(Codex), 04 라운지 사양(Claude Code). WI-P1-05 블록아웃은 04 확인 후. Batch 2(아트 제작)는 Antigravity의 제작 파이프라인 확정(N12) 전에는 시작하지 않는다.

## 6. 각 AI 진입 문장 (공통)

> 작업 전 `docs/train/README.md`의 읽을 순서를 따른다. 자기 편집 경로 밖은 수정하지 않는다. `hd2d/**`와 기존 브랜치는 읽기 전용이다. 수치는 시험값이며 구현 화면 비교로 결정한다.
