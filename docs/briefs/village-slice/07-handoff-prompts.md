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

---

# v2 Round 1 — 광장 허브 + 대장간 거리 (2026-12-04)

기준 문서: `ART_DIRECTION.md` v2.0, `GAME_DESIGN.md` v2.0, `ASSET_CONTRACT_village-slice.md` §12. 기준 커밋은 `main` `be4cb90`이다(Codex가 신규 BASE로 확정·기록). 위 1)~3)의 1차 슬라이스 프롬프트는 이력으로 남긴다.

## 4) Codex에게 (Round 1)

- **추천 모델·강도**: Codex에서 고를 수 있는 가장 상위의 코딩 특화 모델, 추론 강도 High. 에이전트 모드, 저장소 전체 접근, `bpy` 설치용 네트워크 허용.

```text
저장소 qortmdgjs12-alt/Rpg의 main(be4cb90)을 기준으로 마을 v2 Round 1(중앙 광장 + 대장간 거리)을 진행합니다. 먼저 TEAM_WORKFLOW.md(§9, §9.1), GAME_DESIGN.md v2.0, ART_DIRECTION.md v2.0, ASSET_CONTRACT_village-slice.md(§12)를 읽어 주세요. 모두 사용자가 승인했습니다(신규 NPC 후보만 보류).

순서:
1. be4cb90을 마을 확장 BASE로 DEVELOPMENT_LOG.md에 기록하고 사용자에게 알려 주세요(git rev-parse HEAD 확인).
2. 방어 테스트에 허용 목록(allow-list) 구조를 만들어 주세요(계약 §12.3). 지금은 비어 있어야 하고, 승인된 신규 구역 ID·bounds·보행 경로·건물 발자국·충돌만 나중에 등록합니다. 기존 데이터 보호는 그대로입니다. 저장·모바일 스모크 테스트는 불안정하니 순찰 경비병이 움직이지 않는 상태에서 탭하도록 고정해 안정화해 주세요.
3. Round 1에 필요한 모듈형 키트 조각만 먼저 제작해 주세요(전체 67종이 아님). 대상: 벽 패널(석조·반목조·회벽), 슬레이트 지붕(박공·모서리·다락창), 창(일반·아치·고딕·발광), 문(주택·상점), 목조 발코니, 줄무늬 차양(직물 1024² 아틀라스), 대장간형 굴뚝, 계단 일부. 소품: 모닥불 장작 모델, 말(정적), 해골 간판, 무기 진열대, 횃불·화로, 게시판. 기존 13개 GLB와 숲 키트(moonshade-forest/forest-kit-v3.glb의 ruined_column 등)를 먼저 재사용할 수 있는지 검토하고 부족한 것만 새로 만드세요.
4. 키트로 대장간 거리용 조립 건물 2채의 시각 샘플(충돌·배치 없이)을 만들어 같은 구도 캡처로 제출해 주세요. 실제 배치와 충돌은 Antigravity의 구역 배치안을 사용자가 승인한 뒤 진행합니다.

규칙: 작업 브랜치는 BASE에서 feature/village-v2-round1-codex로 만들고 그 브랜치에만 푸시합니다. 길드 홀은 Round 2에 결정하므로 건드리지 않습니다. 기존 에셋 규칙(계약 §12.1: 바운딩 박스 ±5%, 원점, 문 위치, 발자국)은 그대로입니다. 알베도는 ART_DIRECTION §2.4 상한, 텍스처 32 texel/m, 공용 트림 시트 2048², 조립 건물 ≤25,000 tris, 조각 예산은 §5를 따릅니다. 새 GLB는 glb_audit.py로 측정해 보고하세요(새 모델의 기준선 등록은 Claude Code가 합니다). 렌더링·조명·카메라·지면·식생·물·원경은 Antigravity 파일이라 고치지 않습니다. 버전·캐시 키는 통합 때 Codex가 올립니다. 성능 수치는 시험값이며 실제 GPU 실측 전에는 미검증입니다. 실행하지 않은 테스트를 통과로 보고하지 마세요. 개선은 최초 제작 후 최대 2회이며 매 라운드 끝에 같은 구도 캡처를 제출합니다. 한국어로 변경 사항, 테스트 결과, 미해결 문제 중심으로 간결하게 보고해 주세요.
```

## 5) Antigravity에게 (Round 1)

- **추천 모델·강도**: 목록에서 가장 상위 모델, High, Planning 모드(Fast 금지), 저장소 전체 접근과 내장 브라우저 허용.

```text
저장소 qortmdgjs12-alt/Rpg의 main(be4cb90)을 기준으로 마을 v2 Round 1(중앙 광장 + 대장간 거리)을 진행합니다. 먼저 TEAM_WORKFLOW.md(§9, §9.1), ART_DIRECTION.md v2.0, GAME_DESIGN.md v2.0, ASSET_CONTRACT_village-slice.md(§12)를 읽어 주세요. 청록 달빛 기준은 폐기되었습니다. 진행 중이던 개선 1회차 WIP는 feature/village-slice-env-antigravity-wip에 보존돼 있고, 색 값은 버리고 구조만 재사용합니다.

순서:
1. 새 브랜치 feature/village-v2-round1-antigravity를 main에서 만듭니다. 먼저 WIP에서 근거리 점광원 선택(Engine.updatePointLights, View 호출)만 분리해 별도 커밋으로 올려 주세요(색·노출 변경과 섞지 않기).
2. 확장 구역 배치안을 먼저 제안해 주세요(구현 금지): forge-street(대장간 거리)의 경계 좌표, 기존 구역·길과의 연결점, 신규 보행로, 충돌 후보, 건물 발자국 위치(건물은 Codex가 키트로 제작), 광장 모닥불 위치(분수·보행로 비침범, 분수 동선 폭 2.5 m 이상, 시작은 비충돌), 카메라 구역 bounds·focus·전환 구간. 기존 충돌·지형 데이터와 대조해 docs/proposals/village-v2-round1-layout.md와 위에서 본 도식으로 제출하고, 사용자 승인을 받기 전에는 월드 bounds·충돌·길을 바꾸지 않습니다.
3. 승인과 무관하게 먼저 할 수 있는 것: (a) 마을 룩을 청록에서 회청 황혼으로 전환(ART_DIRECTION §2). 현재 광장은 밝기 .197·채도 .487·그림자 청록이며 목표는 밝기 .18~.22, 채도 .34~.42, 하위 5% .045~.065, 상위 5% .40~.46, 그림자 중성 남색입니다. 밝기를 올릴 필요는 없고 채도를 낮추고 그림자·하늘을 회청 남색으로 옮기는 것이 핵심입니다. (b) 구역별 카메라 프로필(§4.2): plaza 35°, forge-lane 20°(마을 minPitch 20 → 구역별 최솟값으로 18까지), market 30°, river-garden 32°, upper-homes 26°, 대장간 실내는 불변. 주인공 화면 크기 9~14%는 구역마다 실제 캡처로 측정해 맞추고, 낮은 시점에서도 줌을 가깝게 하지 마세요. 전환 시간 0.9~1.3초, 경계 여유는 캡처로 정합니다. (c) DoF·블룸·안개(§3). 틸트시프트가 새 패스라면 구현 방식·비용을 먼저 보고하세요. (d) 원경 성·산 능선(비충돌, 성탑 ≤8,000 tris).
4. 승인 후: 구역 배치(지면, 보행로, 충돌 데이터)를 구현하고, Codex가 만든 건물·소품을 배치합니다.

규칙: 이동 경로·충돌·NPC·저장·분수(위치·크기·충돌)는 승인된 신규 항목 외 바꾸지 않습니다. 방어 테스트의 허용 목록 갱신은 Codex가 사용자 승인 후 합니다. 건물·소품 GLB는 Codex 담당입니다. 변경 기록은 assets/hd2d/moonlit-village/CHANGES-antigravity.md에 씁니다. 같은 구도 캡처와 수치는 hd2d/tests/village-capture.playwright.cjs 하네스(--pitch=auto)로 촬영합니다. 실제 GPU 성능은 미검증으로 표시하고, 줄인 항목은 보고서에 명시하세요. 개선은 최초 제작 후 최대 2회이며 매 라운드 끝에 같은 구도 캡처를 제출합니다. 한국어로 변경 사항, 테스트 결과, 미해결 문제 중심으로 간결하게 보고해 주세요.
```
