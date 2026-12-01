# HD-2D v4.3.0 화면 검증

Chromium에서 실제 게임 UI를 캡처했다. 캐릭터 선택은 667×375 모바일과 1366×768 PC이며, 나머지는 844×390 가로 모바일이다. 테스트는 932×430에서도 배치를 검사한다.

| 화면 | 캡처 |
|---|---|
| 캐릭터 선택 | [667×375](01-character-667.webp) · [1366×768](01-character-1366.webp) |
| 일반 전투 · 펜리 | [콤보와 자원 HUD](02-combat-hud.webp) · [보스 페이즈](03-boss-hud.webp) |
| 장비와 성장 | [가방](04-inventory.webp) · [착용 장비](05-equipment.webp) · [스킬](06-skills.webp) |
| NPC 서비스와 퀘스트 | [상점](07-shop.webp) · [강화](08-forge.webp) · [퀘스트 기록](09-quests.webp) · [NPC 대화](10-dialog.webp) |
| 설정과 부활 | [설정](11-settings.webp) · [부활](12-death.webp) |

저장소 루트에서 `python3 -m http.server 3013 --bind 127.0.0.1` 실행 후 Node.js 22 이상과 Chromium이 있는 환경에서 `node hd2d/tests/ui-v43.mjs --screenshots`로 재현한다. 서버 주소는 `HD2D_TEST_ORIGIN`, 실행 파일은 `CHROMIUM`으로 바꿀 수 있다. 테스트는 임시 프로필과 테스트용 진행 데이터를 사용한다.
