# 마을 광장 수직 슬라이스 — AI별 작업 요청서

각 요청서는 **독립적**이다. 해당 AI에게 자기 파일 하나만 전달하면 된다(공통 배경 포함).

| 파일 | 대상 | 강도 |
| --- | --- | --- |
| [01-gpt.md](01-gpt.md) | GPT — 기획·스토리 | ● |
| [02-nano-banana.md](02-nano-banana.md) | Nano Banana — 이미지 생성 | ●● |
| [03-gemini.md](03-gemini.md) | Gemini — 아트 디렉터 | ●● |
| [04-claude-code.md](04-claude-code.md) | Claude Code — 연결·검수 (2026-12-04 재배정) | ● |
| [05-antigravity.md](05-antigravity.md) | Antigravity — 환경·렌더링 + 지면·식생·물 에셋 | ●●● |
| [06-codex.md](06-codex.md) | Codex — 건물·소품 에셋 + 통합·테스트·PR | ●●● |

공통 전제: 사용자가 `ASSET_CONTRACT_village-slice.md`를 승인하고 Gemini의 아트 규격 확정을 사용자가 승인하기 전에는 게임 코드와 에셋 제작을 시작하지 않는다. 모든 AI는 같은 기준 커밋(`TEAM_WORKFLOW.md` §3.1)에서 시작한다. 개선은 최초 제작 후 최대 2회이며, 매 라운드 끝에 인게임 캡처를 사용자에게 제출한다.

전달용 짧은 프롬프트는 [07-handoff-prompts.md](07-handoff-prompts.md)에 있다.
