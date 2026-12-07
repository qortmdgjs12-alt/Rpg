# Night Express 아트 스킬 설치·검증 (feature/train-art-claude-trial)

설치일 2026-12-07. 환경: 원격 Linux 컨테이너(Ubuntu 24.04), Claude Code 2.1.337. 연결된 사용자 컴퓨터 없음.

## 설치된 스킬 (`.claude/skills/`, 프로젝트 범위, 총 10개)

| 스킬 | 출처 (커밋) | 용도 | 비고 |
| --- | --- | --- | --- |
| `blender-web-3d` | https://github.com/czlonkowski/blender-web-3d-skill (`858762f`, MIT) | 헤드리스 Blender 스크립트, 베이크 라이트맵, GLB 내보내기, Three.js 연동 | `assets/viewer`(three r186·npm 템플릿) 제거. Blender 4.x/5.x 지원 |
| `blender-image-to-3d` | https://github.com/majidmanzarpour/blender-game-skills (`f5a1a73`, MIT) | 레퍼런스 이미지 → 게임 에셋(게이트·비교 렌더, UV, 맵 베이크, 리깅·애니) | Blender 4.2+ |
| `threejs-performance` `-lighting` `-textures` `-postprocessing` `-asset-pipeline` | https://github.com/CloudAI-X/threejs-skills (`0e18186`, MIT) | 모바일 성능, 조명, 텍스처, 후처리, 로더·GLB | 업스트림은 r186 대상, 프로젝트는 **r180**. WebGPU/TSL 절은 범위 밖 |
| `night-express-art-direction` | 프로젝트 자체 작성 | HD-2D 공간감·야행열차·재질·호박색 vs 청록 | PROJECT_BIBLE·LOUNGE_CAR_SPEC §4~5·CAPTURE_SPEC 요약 |
| `night-express-asset-pipeline` | 프로젝트 자체 작성 | 좌표·네이밍·예산·UV2·검수 도구 사용·버전 주의 | ASSET_SPEC_TRAIN·CONTRACTS 연동 |
| `night-express-mobile-game` | 프로젝트 자체 작성 | 모바일 예산·프리셋·터치·검증 정직성 | PROJECT_BIBLE §5 |

각 외부 스킬 폴더의 `UPSTREAM.md`에 출처·커밋·수정 내역, 라이선스는 `.claude/skills/_licenses/`.

**검토**: SKILL.md·참조 문서·보조 스크립트 전부 읽음. 네트워크 호출, 설치 스크립트, eval/exec, 권한 상승 없음(grep + 수동). 외부 설치 스크립트는 실행하지 않았고 GitHub 저장소를 복제해 파일만 복사했다. 기존 `CLAUDE.md`·게임 코드·Antigravity/Codex 파일은 변경하지 않았다.

**호출**: 새 Claude Code 세션이 `.claude/skills/`를 자동 인식한다(이미 열려 있던 세션은 재시작 필요). `/blender-web-3d`처럼 이름으로 호출하거나 작업 내용이 설명과 맞으면 자동 선택된다.

## 설치하지 않은 후보와 이유

| 후보 | 결정 | 이유 |
| --- | --- | --- |
| https://github.com/EL4CTEO/blender-skills (MIT, 28개) | 제외 | **Blender 5.2 LTS 이상 필요**(README). 대상 4.3.2/4.5.17과 비호환. `npm`/플러그인 설치기 포함 |
| https://github.com/RobLe3/cc-blender-skill (MIT, 30개) | 제외 | MCP 실행 중심(`mcp__blender__*`), 형제 스킬 파일 의존, 5.1+ 기준, 위 두 스킬과 중복 |
| https://github.com/ahujasid/mcp-for-blender (GPL-3.0) | **미설치, 승인 필요** | 아래 Blender MCP 참조 |
| 픽셀아트·게임 UI 일반 스킬(검색 결과 다수) | 제외 | 프로젝트 전용 규격(발 피벗, 알파, 팔레트)이 이미 있고 범용 스킬은 근거 없는 수치가 많아 art-direction에 규칙을 직접 넣음. SpriteCook 플러그인은 이 환경에서 MCP 연결 실패(프록시 403) |

## Blender / MCP 가능 여부

- **Blender 실행 파일 없음.** 4.3.2/4.5.17 다운로드 호스트(download.blender.org 등)는 에이전트 프록시가 403으로 차단. PyPI는 접근 가능하나 `bpy` 휠은 **5.1.0~5.3.0만** 존재(4.x 없음).
- 대신 스크래치 venv(Python 3.13)에 `bpy 5.1.2`를 설치해 **헤드리스 실행은 확인**했다(저장소 밖). 이는 프로젝트 대상 버전이 아니므로 4.3/4.5 호환성은 **미검증**.
- **Blender MCP는 연결 불가로 판단**: ahujasid MCP는 사용자의 열린 Blender GUI 안 애드온이 localhost 소켓을 열고, MCP 서버(`uvx mcp-for-blender`)가 그 소켓에 붙는 구조다. 이 세션은 원격 컨테이너이고 연결된 컴퓨터가 없어 사용자의 Windows Blender에 닿지 않는다(원격에서 로컬 제어를 가정하지 않음). 선택 사항으로 GPL-3.0 라이선스, 옵트인 텔레메트리(프롬프트·코드·스크린샷 수집 가능, 기본 꺼짐), 에셋 다운로드·AI 생성 외부 API가 있어 도입 시 검토 필요.
- **결정**: 기존 헤드리스 Blender Python 제작 방식 유지(Windows Blender 4.5.17은 Codex 환경).

## 실제 테스트

시험 과제: 새 Claude Code 프로세스(`claude -p`)에게 위 스킬 3종을 호출해 `prop_sconce_1`(황동 벽등)을 제작하게 함.

- 스킬 호출 로그 확인: `night-express-art-direction`, `night-express-asset-pipeline`, `blender-web-3d` 3종이 Skill 도구로 호출됨(14턴, 성공).
- 산출물(`evidence/`): `build_sconce_v002.py`, `prop_sconce_1.glb`, `sconce_preview.png`(Cycles CPU 48샘플).
- 독립 측정(내가 재측정): 삼각형 **1196**(≤1200), 크기 0.127×0.277×0.135 m(사양 0.14×0.28×0.14), 노드 `prop_sconce_1`, extras `{"final":false}`, UV0 + UV1 존재, 재질 `mat_brass`·`mat_emissive_warm`, `hd2d/tools/glb_audit.py` 통과(0.13×0.28×0.14, 71 KB).
- 품질 판단(내 평가): 박스가 아닌 베벨 황동 판·곡선 암·12홈 유리 갓으로 모델링됨. 갓이 과노출되어 홈이 잘 안 보이고, 암이 갓 뒤에 가려지며, 갓 단면이 약간 각짐. **최종 승인 품질 아님**(블록아웃 이상, G1 미충족).
- **하지 못한 것**: 라이트맵 베이크, UV1 겹침 수치 검사(스마트 UV 자리표시 수준), 인게임 같은 프레이밍 캡처, Blender 4.3/4.5 실행, 머티리얼 `doubleSided` 해제.

## 승인·결정이 필요한 항목

1. **경로 가드**: `.claude/skills/`가 `.github/train/path-guard.mjs`의 허용 경로에 없어 PR을 올리면 CI가 실패한다. Codex가 허용 목록에 추가해야 한다(내가 수정하지 않음).
2. **Blender 4.x 실행 환경**: 이 컨테이너에서 쓰려면 `download.blender.org`(또는 미러) 호스트를 환경 네트워크 허용 목록에 추가해야 한다(`update_environment`, 사용자 승인 필요). 승인 전에는 bpy 5.1.2(비대상 버전)만 가능.
3. **Blender MCP**: 사용자의 로컬 Windows에서 Claude Code를 직접 실행할 때만 의미가 있다. 원하면 설치 방법(애드온 + `uvx mcp-for-blender`, 텔레메트리 끔)을 따로 제공한다.
4. **업스트림 스킬 갱신**: 커밋을 고정해 복사했다. 갱신은 수동.
