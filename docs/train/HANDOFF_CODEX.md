# Codex 인계 — Phase 0 문서 → `train/integration`

## 1. 인계 대상

브랜치 `claude/happy-galileo-ymtn6s`의 `docs/train/**` 문서(코드·에셋·마을 파일 변경 없음). 커밋 SHA는 인계 보고에 기재.

## 2. 안전 통합 절차 (Codex 실행, 사용자 승인 범위 내)

`train/integration`은 아직 없다. `main@0923690`에서 만들고 문서 브랜치를 병합한다. `main`에는 병합하지 않는다.

```bash
git fetch origin main claude/happy-galileo-ymtn6s
git switch -c train/integration origin/main
git merge --no-ff origin/claude/happy-galileo-ymtn6s
git diff --stat origin/main..HEAD   # docs/train/** 이외 변경이 없어야 함
git push -u origin train/integration
```

확인: `git diff --name-only origin/main..HEAD`가 전부 `docs/train/`로 시작한다. 아니면 중단하고 보고.

## 3. 통합 후 Codex 작업 (승인 별도)

1. 기준서 읽기: `docs/train/README.md` 순서.
2. `CLAUDE.md`·`AGENTS.md`·`TEAM_WORKFLOW.md`에 "`train/` 작업은 `docs/train/PROJECT_BIBLE.md`·`AI_COLLABORATION.md`를 따른다"는 포인터 한 줄 추가(공유 파일, Codex 소유). 마을 소유권 문구는 수정하지 않는다.
3. Antigravity도 같은 경로를 보도록 지시(공통 진입 문장은 `AI_COLLABORATION.md` §6).
4. CI 최소 워크플로 + 경로 가드: `train/` 브랜치의 PR이 `hd2d/**`, 루트 게임, `assets/hd2d/**`를 수정하면 실패.
5. `CONTRACTS.md`를 `train/CONTRACTS.md`로 이관할지 결정(이관 시 Claude Code 소유 유지).
6. Batch 1: `feature/train-core-scaffold`에서 WI-P1-02, 03 (`plan/04` §4, `plan/02` §8).

## 4. 하지 않는 것

엔진 구현 착수는 G0 후. 마을 파일 수정, `main` 병합, 기존 브랜치 삭제, Pages 설정 변경, 마을 동결 태그(필요 시 별도 승인)는 하지 않는다.

## 5. Codex에 요청하는 확인

- RTX 3060 Ti 8GB 확인 근거(실행 환경·브라우저 GPU 사용 여부)를 `MetricsReport.env`에 기록.
- Blender·gltfpack·KTX 부재를 회신 표에 반영(Antigravity 회신과 합쳐 N12 확정).
- 독립 HTTPS 미리보기 방식 후보와 필요한 계정·권한 목록.
