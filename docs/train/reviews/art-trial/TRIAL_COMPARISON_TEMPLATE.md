# 소파 아트 트라이얼 공정 비교 — 검수 리포트 틀

대상: Claude Code 트라이얼 `prop_sofa_1.glb`(`feature/train-art-claude-trial` `53ec673`) 대 Antigravity 트라이얼 `prop_velvet_sofa_trial.glb`(`feature/train-art-antigravity-trial` `516f8a0`, **Blender 4.3.2 빌드는 Codex 담당, 현재 GLB 없음 = 미실행**).
기준 커밋 `503e1ee`. 수치는 시험값. 소프트웨어 GL 렌더이므로 **FPS·GPU·실기기는 미검증**. 이 틀은 **측정 사실만** 채운다. 우열 판정·시각 평가·승인은 §6의 소유자가 채운다(`PROJECT_BIBLE` §6: 제작자 자기 판정 금지 → Claude Code 기술·계약 → ChatGPT 시각 → 사용자).

## 1. 접수 체크 (GLB 수령 시 채움)

| 항목 | Claude 트라이얼 | Antigravity 트라이얼 |
| --- | --- | --- |
| GLB 경로 / 커밋 | `docs/train/reviews/art-trial/sofa/prop_sofa_1.glb` / `53ec673` | `__ (Codex가 회신)` |
| 빌더 | bpy 5.1.2에서 실행(4.x 호환 **미검증**) | Blender 4.3.2 (Codex) — `__ 버전 로그 확인` |
| 빌드 명령 | `build_sofa.py --stage all` | `blender --background --python train/tools/blender/trial/build_velvet_sofa_trial.py -- --out … --tex-dir …` |
| 노드 이름 | `prop_sofa_1` | 스크립트상 `prop_sofa`(접미사 없음) → `--alias`로 임시 허용, 조립 시 `prop_sofa_1..2`로 정정 필요 |
| `final` 표기 | `false` | 스크립트상 `final:false, trial:true` → GLB extras 보존 여부 `__` |
| 입력 파일 위변조 없음 | 해시 `__` | 해시 `__` |

## 2. 사전 확인 가능한 사실 (GLB 없이, 소스·스크립트 기준 — 빌드 결과로 **대체될 값**)

| 항목 | Claude (GLB 실측) | Antigravity (스크립트 선언·정적 추정) |
| --- | --- | --- |
| 삼각형 | 1,344 (벨벳 944 / 마호가니 288 / 황동 112) | 946 (`--validate-only`, 벨벳 404 / 마호가니 332 / 황동 210) — **GLB 실측 필요** |
| 크기 | 1.600×0.900×0.900 m | 1.60×0.90×0.90 m (스크립트 검증) |
| UV1 | 비겹침 0 px, 커버리지 37% | 겹침 0쌍, 채움 58% (스크립트 검증) |
| 텍스처 | 10장: 벨벳 1024² ×3, 마호가니 1024×128 ×3, 황동 1024×64 ×3, AO 512² | PNG 9장: 벨벳 512² ×3(알베도·노멀·거칠기), 마호가니 512² ×3, 황동 256² ×3(알베도·금속·거칠기), 황동 노멀 없음 |
| 비압축 GPU 텍스처 | **20.33 MiB** | 거칠기·금속이 한 장(MR)으로 합쳐 내보내진다고 가정하면 **약 8.7 MiB 추정**(미측정, 빌드 결과로 교체) |
| 재질 | 벨벳 `KHR_materials_sheen`+`specular` → `MeshPhysicalMaterial` | Principled `Sheen Weight 0.85` 설정 → 내보내기 시 `KHR_materials_sheen` 가능성 높음(**미확인**) |
| 텍스처 스타일 | 베이크 PBR(고폴리 → 저폴리) | 타일형 HD-2D 픽셀 PBR(Bayer 디더, 팔레트 양자화) |

## 3. 실행 절차 (GLB 수령 후, 같은 환경에서 순서대로)

```bash
node train/tools/review/selftest.mjs                      # 도구 자체 검증 먼저
node train/tools/review/glb-budget.mjs <claude.glb> <ag.glb> --md
node train/tools/review/prop-compare/compare.mjs --out docs/train/reviews/art-trial/compare-run1 \
  --glb claude=<claude.glb> --glb antigravity=<ag.glb> --alias antigravity=prop_sofa
python3 hd2d/tools/glb_audit.py <ag.glb>                  # 마을 감사 도구 교차 확인(선택)
```

- 두 GLB는 **같은 하네스·같은 조명·같은 카메라·같은 렌더러**에서만 비교한다. 다른 조명이나 서로 다른 시점의 캡처를 섞지 않는다.
- GLB가 없으면 `compare.mjs`는 `NOT RUN`(종료코드 3)으로 끝난다. 없는 결과를 추정값으로 표에 쓰지 않는다.
- Blender 버전·경고 로그를 §1에 기록한다. Blender가 실제로 4.3.2가 아니면 그 사실을 적는다.

## 4. 측정 결과 (`compare.md`를 여기에 붙여 넣는다)

| 항목 | Claude | Antigravity | 예산(시험값) |
| --- | --- | --- | --- |
| 삼각형 | | | ≤ 1,400 |
| 프리미티브(드로콜/개체) | | | ≤ 3 |
| 비압축 GPU 텍스처 | | | ≤ 5~6 MiB |
| Three 로드 후 재질 등급 | | | 전부 Standard |
| UV1 / 겹침 | | | UV1 필요, 겹침 0 |
| 계약 검수(위치·크기·UV2·final 표기) | | | 통과 |
| GLB 파일 크기 | | | 참고 |
| 샷별 소파 화면 크기·주인공 비율 | | | 주인공 16~22% |

픽셀 차이 표(기준 = Claude)는 '서로 다른 정도'일 뿐 품질 점수가 아니다. 두 소파의 **의도적 스타일 차이**(베이크 PBR 대 픽셀 PBR)가 큰 값으로 나오는 것이 정상이다.

## 5. 기술 게이트 판정 (Claude Code가 채움)

| 게이트 | Claude | Antigravity |
| --- | --- | --- |
| 크기·피벗·정면·노드 이름(조립 규칙) | | |
| 삼각형·드로콜 | | |
| 텍스처 메모리(≤ 5~6 MiB) — 초과 시 `SOFA_BUDGET_REPORT.md` 방법으로 경량화 후 재측정 | | |
| Standard 전환 가능(또는 Physical 유지 사유 명시) | | |
| UV1 라이트맵 | | |
| 불합격 항목 + 수정 요청(소유 AI) | | |

기술 게이트 불합격이면 §6으로 넘기지 않는다(`PROJECT_BIBLE` §6). 경량화 후 외형 변화는 `SOFA_BUDGET_REPORT.md` §5 방식으로 별도 보고한다.

## 6. 평가·승인 칸 (검수자가 채우지 않음)

| 평가 | 담당 | Claude | Antigravity | 비고 |
| --- | --- | --- | --- | --- |
| 실루엣·비율·가독성(게임 프레이밍 3종) | 총괄 / ChatGPT | | | |
| 벨벳 질감·터프팅·황동 | 총괄 / ChatGPT | | | |
| 야행열차 톤(청록 대 호박) 적합 | 총괄 / ChatGPT | | | |
| 스타일 일관성(HD-2D 픽셀 스프라이트와의 조화) | 총괄 / ChatGPT | | | |
| 채택·폐기·혼합안 | 사용자 | | | |

## 7. 한계

소프트웨어 렌더(SwiftShader), 하네스 조명·톤매핑 종속, Blender 4.x 실행 결과는 Codex 빌드 후에만 확인 가능. 실기기 FPS·메모리·발열은 미검증이며 이 틀로는 판정하지 않는다.
