# 전달용 프롬프트 (사용자가 각 AI에게 붙여넣는 메시지)

자세한 요청은 각 AI의 요청서(`05-antigravity.md`, `06-codex.md`)에 있다. 아래 메시지는 요청서를 읽게 하고 순서를 알려주는 짧은 진입 프롬프트다. 저장소는 `qortmdgjs12-alt/Rpg`다. `⟦BASE⟧`는 Codex가 공지한 기준 커밋 해시로 바꾼다.

## 1) Codex에게 (먼저 보낸다)

- **추천 모델**: Codex에서 고를 수 있는 가장 상위의 코딩 특화 모델. 목록은 도구마다 바뀌므로 사용자가 선택 화면에서 최신 상위 모델을 고른다.
- **추천 추론 강도**: **높음(High)**. 건물 에셋(Blender 스크립트)과 계약 준수 검증은 정확도가 중요하다. 6·7번(BASE 기준표, 마을 데이터 방어 테스트)처럼 반복적인 일만 할 때는 중간으로 낮춰도 된다.
- **작업 방식**: 에이전트 모드(파일 수정, 명령 실행 가능), 저장소 전체 접근, 네트워크(PyPI에서 `bpy` 설치) 허용.

```text
저장소 qortmdgjs12-alt/Rpg의 docs/art-direction-draft 브랜치 최신 커밋을 기준으로 마을 광장 그래픽 슬라이스를 진행합니다. 먼저 TEAM_WORKFLOW.md(특히 §3.1, §9), ASSET_CONTRACT_village-slice.md, ART_DIRECTION.md, GAME_DESIGN.md를 읽고, 요청서 docs/briefs/village-slice/06-codex.md를 수행해 주세요. 모든 문서는 사용자가 승인했습니다.

순서:
1. 문서 브랜치를 통합 PR로 올려 주세요(저장소 PR 양식 준수). 사용자가 병합을 승인하면 main 커밋 해시를 BASE로 DEVELOPMENT_LOG.md에 기록하고, 사용자에게 알려 Antigravity가 시작할 수 있게 해 주세요. main 병합은 사용자 승인 없이는 하지 않습니다.
2. BASE 확정 직후 06번의 6번(BASE 테스트 기준표)과 7번(마을 데이터 방어 테스트)을 먼저 끝내 주세요. 게임 코드 변경 없이 테스트와 보고만 합니다.
3. 이어서 건물·소품 3D 에셋을 제작해 주세요. 우선순위: A 길드 홀(guild_hall.glb), B 대장간(smithy_exterior), C 가로등(streetlamp), D 나머지 건물 3종, E 소품. Blender는 hd2d/tools/README.md 방법(pip install bpy numpy pillow)을 쓰고, 쓸 수 없으면 조용히 대체하지 말고 사용자에게 바로 보고해 주세요.
4. 06번의 8~10번(저장 호환, 모바일 스모크, 퀘스트 문구 불일치 보고)은 에셋 작업 뒤에 진행해도 됩니다.

규칙: 작업 브랜치는 BASE에서 feature/village-slice-assets-codex로 만들고 그 브랜치에만 푸시합니다. 이동 경로·충돌·NPC·저장·퀘스트·분수는 바꾸지 않습니다. 에셋은 계약 §4 규칙(원점, 문 위치, 충돌 발자국, 바운딩 박스 ±5%, 재질 이름)을 지키고, 매 단계 python3 hd2d/tools/glb_audit.py ... --compare hd2d/tools/baselines/village-glb-v484.json 으로 확인합니다. 지면·식생·물과 렌더링·조명·카메라 파일은 Antigravity 담당이라 고치지 않습니다. 같은 구도 캡처는 hd2d/tests/village-capture.playwright.cjs 하네스로 촬영합니다. 버전·캐시 키는 통합 때 Codex가 올립니다. 모든 성능 수치는 시험값이며 실제 GPU 실측 전에는 미검증으로 표시합니다. 실행하지 않은 테스트를 통과로 보고하지 마세요. 개선은 최초 제작 후 최대 2회이며 매 라운드 끝에 같은 구도 캡처를 제출합니다. 보고는 한국어로 변경 사항, 테스트 결과, 미해결 문제 중심으로 간결하게 써 주세요.
```

## 2) Antigravity에게 (Codex가 BASE를 공지한 뒤 보낸다)

- **추천 모델**: Antigravity에서 고를 수 있는 가장 상위의 추론 모델. 목록은 도구마다 바뀌므로 사용자가 선택 화면에서 최신 상위 모델을 고른다.
- **추천 추론 강도**: **높음(High)**. 조명·카메라·셰이더는 코드와 화면을 함께 보며 반복해서 맞추는 일이라 가장 어렵다. 내장 브라우저로 실제 게임 화면을 보며 작업하게 한다.
- **작업 방식**: 에이전트 모드, 저장소 전체 접근, 브라우저 사용 허용.

```text
저장소 qortmdgjs12-alt/Rpg의 기준 커밋 ⟦BASE⟧에서 마을 광장 그래픽 슬라이스를 진행합니다. 작업 전에 git rev-parse HEAD로 BASE를 확인하고 보고서에 적어 주세요. TEAM_WORKFLOW.md(특히 §9), ASSET_CONTRACT_village-slice.md, ART_DIRECTION.md, GAME_DESIGN.md를 읽고, 요청서 docs/briefs/village-slice/05-antigravity.md를 수행해 주세요. 모든 문서는 사용자가 승인했습니다.

핵심(우선순위 순서):
1. 청록 달빛 색감과 호박색 포인트 조명, 블룸, 안개를 구현해 평균 밝기·채도·하위 5%를 ART_DIRECTION §3.4 목표로 맞춥니다(밝기 0.21~0.25, 채도 0.40~0.52, 하위 5% 0.03~0.05). 수치는 참고 지표이며 길과 캐릭터의 가독성이 우선입니다.
2. 마을 카메라 피치를 21°에서 28°로 올립니다(FOV 29° 유지). 30°는 같은 구도 비교 캡처로 확인합니다.
3. 검은 얼룩의 원인을 직접 조사해 고칩니다.
4. 광장 지면을 초록 단색에서 스플랫 지면(돌길·흙·이끼·풀)으로 바꿉니다. 새 스크립트 hd2d/tools/make_village_textures.py로 텍스처를 만들고 알베도는 ART_DIRECTION §3.3을 따릅니다. 길 형태·폭·충돌은 바꾸지 않습니다.
5. 하단 중앙 아치 블러 교정, 건물 반투명 대신 국소 디더 컷아웃, 절제된 분위기 효과, 대장간 굴뚝 연기, 개울 수면(형광 청록 → 짙은 청남 + 달빛 스파클).
6. 식생(alder_tree, hedgerow)을 알파 카드 방식으로 다듬습니다.

규칙: 작업 브랜치는 BASE에서 feature/village-slice-env-antigravity로 만들고 그 브랜치에만 푸시합니다. PR 생성·통합·버전 올림은 Codex가 합니다. 이동 경로·충돌·NPC·저장·분수는 바꾸지 않습니다. 건물·소품 GLB는 Codex 담당이라 고치지 않습니다. 변경 기록은 assets/hd2d/moonlit-village/CHANGES-antigravity.md에 씁니다. 같은 구도 캡처와 수치는 hd2d/tests/village-capture.playwright.cjs 하네스로 촬영합니다(기준선은 --pitch=33, 새 카메라는 --pitch=28 또는 30). 개선은 최초 제작 후 최대 2회이며 매 라운드 끝에 같은 구도 캡처를 제출합니다. 실제 GPU에서 측정하지 않은 성능은 미검증으로 표시하고, 시간이 부족해 줄인 항목은 보고서에 명시해 주세요. 보고는 한국어로 변경 사항, 테스트 결과, 미해결 문제 중심으로 간결하게 써 주세요.
```

## 3) 라운드 보고를 받은 뒤 Claude Code에게

```text
Codex가 통합 브랜치 ⟦브랜치 이름⟧를 제출했습니다. docs/briefs/village-slice/04-claude-code.md의 "이번 요청" 2~3번대로 검수해 주세요: glb_audit 계약 감사, 하네스로 같은 구도 캡처·수치 비교표, 소유 경계 diff, 가독성 관찰 메모. 결과를 한국어로 보고해 주세요.
```
