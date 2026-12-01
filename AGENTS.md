# RPG 개발 지침

- 저장소 루트에서 `python3 -m http.server 3000 --bind 127.0.0.1`로 실행한다. 별도 빌드 과정은 없다.
- 펜리 스프라이트는 `assets/external/`에 있고, 두 시트의 프레임과 기준점은 `assets/manifest.json`의 `boss.fenri` 설정을 공유한다.
- 펜리 변경 후에는 물기·포효·돌진의 경고와 범위 판정, 체력 50% 미만에서의 광폭화 전환, 위압 해제와 재광폭화를 확인한다.
- 브라우저 저장을 검증할 때는 새 프로필을 사용한다. 일반 슬롯 `pxrpg3.save`와 개발자 슬롯 `pxrpg3.dev`의 분리 및 이전 저장 `pxrpg2` 호환을 유지한다.
- 첨부 시트 적용과 브라우저 검증 결과는 [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md)에 기록했다.
- HD-2D 데모는 `hd2d/` 에 있으며 `/hd2d/` 로 연다. 본편 `DATA`·`JOBS`·`ARCA_COMBAT`·`IRON_ART`·`ARCA_ART`·`ASSETS` 를 그대로 불러오므로 이 파일들을 바꾸면 데모도 확인한다. 공통 전투 규칙은 `js/shared/combat-core.js`, HD-2D v4 설정과 직업별 진행 저장 키는 `hd2dDemo.v4`와 `hd2dDemo.v4.<직업 ID>`다. 기존 `hd2dDemo.v1`과 본편 저장을 보존한다. 자세한 내용은 [HD2D_PROTOTYPE.md](HD2D_PROTOTYPE.md).
