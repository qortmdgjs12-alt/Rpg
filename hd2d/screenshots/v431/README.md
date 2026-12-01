# HD-2D v4.3.1 실제 게임 화면

| 화면 | 캡처 |
|---|---|
| 캐릭터 선택 · 일반 | [PC 1366×768](01-selection-desktop.webp) · [가로 모바일 667×375](03-selection-667.webp) |
| 캐릭터 선택 · 각성 | [가로 모바일 844×390](02-selection-awake-mobile.webp) |
| 전투 | [HUD와 연속 적중](04-combat-hud.webp) |
| 캐릭터 메뉴 | [장비 9슬롯과 전신 원화](05-equipment.webp) · [스킬과 능력치](06-skills.webp) |
| NPC 서비스 | [상점](07-shop.webp) |

Chromium에서 실제 HD-2D 빌드와 임시 테스트 슬롯을 사용했다. 저장소 루트에서 `python3 -m http.server 3014 --bind 127.0.0.1` 실행 후, Node.js 22 이상과 Chromium이 있는 환경에서 `node hd2d/tests/ui-art-v431.mjs --screenshots`를 실행한다. `HD2D_TEST_ORIGIN`과 `CHROMIUM`으로 주소와 실행 파일을 지정할 수 있다.
