# 안티그래비티 모델·강도 선택 기준 (2026-12-09 웹 검색 기준)

**상설 규칙(사용자 지시):** 안티그래비티 지시문을 쓸 때는 모델과 강도를 **웹 검색으로 확인한 근거로** 정해 맨 위에 적는다. "모른다"고 쓰지 않는다. 아래 표는 그 근거이며, 새 작업 때마다 최신 여부를 다시 검색한다.

## 모델 (Gemini 4 계열, Antigravity 모델 선택기)

| 모델 | 검색으로 확인한 성격 | 쓸 곳 |
| --- | --- | --- |
| **네온 (Neon)** | 중간 상위의 균형형. 구글 발표 기준 Artificial Analysis Coding Agent Index 1위(58.6), Terminal-Bench 4.1 65.2%, FrontierCode 2.0 46.2%, 코딩 꼼수(shortcut) 비율 가장 낮음(2.45%). 카본보다 작업당 비용 약 32% 낮음. Antigravity 기본 플래너 | **복잡한 코딩·여러 파일 작업의 기본 선택** |
| **카본 (Carbon)** | 최상위. 가장 어렵고 긴 엔지니어링·보안 작업용. 느리고(한 출처 기준 초당 46토큰 vs 네온 127) 12월 1일부터 가격 2배 인상 안내. **강도는 low/medium/high까지만(엑스트라 없음), 기본 medium** | 네온이 막힌 가장 어려운 장기 과제 |
| **하이드로젠 (Hydrogen)** | 가장 빠르고 저렴. Terminal-Bench 4.1 57%, 과학·어려운 과제에서는 네온보다 약함(Terminal-Bench Science 51.4% vs 70.5%). Antigravity 기본 실행기 | 빠른 수정·반복·문서·캡처 실행 같은 가벼운 작업 |

- 오케스트레이터 모드: 플래너(네온·카본·아르곤·Claude Opus 5.5)와 실행기(하이드로젠·Claude Sonnet 5.5)를 짝지어 쓴다. 네온은 실행기가 될 수 없다. 카본+하이드로젠 짝은 카본 성공률에 가깝게 쿼터 24% 절약·19% 빠름(구글 발표).
- 3D·셰이더 작업만 따로 평가한 출처는 찾지 못했다. 그래서 렌더링 작업도 **일반 코딩 순위(네온 > 하이드로젠)** 로 고른다.

## 강도 (thinking level)

| 단계 | CLI 이름 | 가능한 모델 | 비고 |
| --- | --- | --- | --- |
| 로우 | `low` | 전 모델 | 빠르고 얕음 |
| 미들 | `medium` | 전 모델 | 카본·아르곤 기본값 |
| 하이 | `high` | 전 모델 | 네온·하이드로젠 기본값 |
| 엑스트라 하이 | `xhigh` | **네온·하이드로젠만** (카본·아르곤은 high까지) | 최대 추론 깊이, 가장 느리고 비쌈. 일부 도구는 아직 3단계만 노출 |

## 이 프로젝트 배정

| 작업 | 모델 | 강도 | 이유 |
| --- | --- | --- | --- |
| WP-3 카메라 43° (파일 1개, 수식·단위 테스트) | 네온 | 하이 | 정확도가 중요한 소규모·다단계 수정. 엑스트라는 과함 |
| WP-4 스토리 객차 디오라마 (여러 파일, 렌더·성능·캡처 검증) | 네온 | 엑스트라 하이 | 제약이 많고 파일이 많음. 카본은 엑스트라가 없어 네온 xhigh가 가장 깊게 추론하는 선택. 막히면 카본 high로 교체 |
| 문서 갱신·캡처 재실행 같은 가벼운 작업 | 하이드로젠 | 미들 | 속도·비용 |

## 출처와 한계
- 대부분 2차 블로그·기사와 구글 공식 발표·문서의 검색 요약이다. **공식 `antigravity.google/docs/models` 페이지는 이 세션의 네트워크 제한으로 직접 읽지 못했다.** 벤치마크 수치는 구글 발표 기준이고 출처끼리 버전 표기(Terminal-Bench 4.0/4.1)가 엇갈린다. 가격·한도는 바뀔 수 있다.
- 구글 문서 표에 따르면 `gemini-4-neon` / `gemini-4-hydrogen`은 low·medium·high·xhigh, `gemini-4-carbon` / `gemini-4-argon`은 low·medium·high. 선택기에서 엑스트라가 보이지 않으면 사용 중인 도구·요금제가 아직 지원하지 않는 것일 수 있다 — 그때는 하이로 대체한다.
- 출처: [Choosing a Model in Antigravity (TorchTree)](https://torchtree.com/en/post/gemini-4-antigravity-model-guide/), [Gemini 4 Neon 소개(Google)](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/), [Neon Thinking Levels (Apidog)](https://apidog.com/blog/gemini-4-neon-thinking-levels/), [Zed PR: Neon Extra High](https://github.com/zed-industries/zed/pull/67173), [Carbon·Neon·Hydrogen 비교(Promptessor)](https://promptessor.com/blog/gemini-4-carbon-vs-neon-vs-hydrogen-vs-argon), [Antigravity Orchestrator(DeepLearning.AI)](https://www.deeplearning.ai/the-batch/carbon-hydrogen-neon-oh-my), [제미나이 4 네온·카본·하이드로젠 차이(AI캠프)](https://www.aicamp.ai.kr/blog-gemini-4-models-plans.html).
