# RPG 개발 지침

- 저장소 루트에서 `python3 -m http.server 3000 --bind 127.0.0.1`로 실행한다. 별도 빌드 과정은 없다.
- 펜리 스프라이트는 `assets/external/`에 있고, 두 시트의 프레임과 기준점은 `assets/manifest.json`의 `boss.fenri` 설정을 공유한다.
- 펜리 변경 후에는 물기·포효·돌진의 경고와 범위 판정, 체력 50% 미만에서의 광폭화 전환, 위압 해제와 재광폭화를 확인한다.
- 브라우저 저장을 검증할 때는 새 프로필을 사용한다. 일반 슬롯 `pxrpg3.save`와 개발자 슬롯 `pxrpg3.dev`의 분리 및 이전 저장 `pxrpg2` 호환을 유지한다.
- 첨부 시트 적용과 브라우저 검증 결과는 [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md)에 기록했다.
- HD-2D 데모는 `hd2d/` 에 있으며 `/hd2d/` 로 연다. 본편 `DATA`·`JOBS`·`ARCA_COMBAT`·`IRON_ART`·`ARCA_ART`·`ASSETS` 를 그대로 불러오므로 이 파일들을 바꾸면 데모도 확인한다. 공통 전투 규칙은 `js/shared/combat-core.js`, HD-2D v4 설정과 직업별 진행 저장 키는 `hd2dDemo.v4`와 `hd2dDemo.v4.<직업 ID>`다. 기존 `hd2dDemo.v1`과 본편 저장을 보존한다. 자세한 내용은 [HD2D_PROTOTYPE.md](HD2D_PROTOTYPE.md).
- 팀 역할과 파일 소유 경계는 [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md), 아트 기준은 [ART_DIRECTION.md](ART_DIRECTION.md)를 따른다. Codex는 게임 시스템 구현, 통합(병합 순서·충돌 해결), 회귀 테스트, 버전·캐시 키 올림(`hd2d/version.json`, `index.html`의 버전 참조)을 맡는다. 3D 에셋·텍스처·제작 도구(Claude Code)와 렌더링·조명·카메라·맵 배치(Antigravity) 파일은 직접 고치지 않고 요청한다.
- 기준 커밋(BASE)은 Codex가 관리한다(`TEAM_WORKFLOW.md` §3.1): 문서 브랜치 병합 후 main 해시를 기록·공지하고, 통합 전에 각 브랜치의 BASE를 확인한다. PC 우선(FHD, 60 FPS 목표 — 실측 전에는 시험 기준)이다. 모바일은 최적화를 보류하되 깨지지 않는지는 스모크 확인한다. main 직접 병합·강제 푸시는 금지이며 병합은 사용자 승인으로만 한다.

- Night Express: follow [docs/train/README.md](docs/train/README.md), [PROJECT_BIBLE.md](docs/train/PROJECT_BIBLE.md) and [AI_COLLABORATION.md](docs/train/AI_COLLABORATION.md) for Night Express work.
