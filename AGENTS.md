# RPG 개발 지침

- 저장소 루트에서 `python3 -m http.server 3000 --bind 127.0.0.1`로 실행한다. 별도 빌드 과정은 없다.
- 펜리 스프라이트는 `assets/external/`에 있고, 두 시트의 프레임과 기준점은 `assets/manifest.json`의 `boss.fenri` 설정을 공유한다.
- 펜리 변경 후에는 물기·포효·돌진의 경고와 범위 판정, 체력 50% 미만에서의 광폭화 전환, 위압 해제와 재광폭화를 확인한다.
- 브라우저 저장을 검증할 때는 새 프로필을 사용한다. 일반 슬롯 `pxrpg3.save`와 개발자 슬롯 `pxrpg3.dev`의 분리 및 이전 저장 `pxrpg2` 호환을 유지한다.
- 첨부 시트 적용과 브라우저 검증 결과는 [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md)에 기록했다.
