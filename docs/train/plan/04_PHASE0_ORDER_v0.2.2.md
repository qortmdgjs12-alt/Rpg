# Night Express — 확정 결정 기록 · Phase 0 실행 순서 · Batch 1 계약 (v0.2.2)

상태: **저장소 변경 없음** (`main@0923690`). 아래 모든 명령은 **사용자 실행 승인 후에만** 실행한다.
v0.2.1의 해당 항목을 대체한다. 계획서 전체·PDF는 다시 만들지 않는다.

## 1. 확정 결정 기록

| ID | 결정 | v0.2.1 대비 영향 |
| --- | --- | --- |
| v0.2.1 | 수정 방향 승인 | — |
| N1 | 마을 프로젝트와 미병합 Round 1~3 브랜치 **전부 보존**. 삭제·강제 병합 금지 | P0-4는 "보존 확인"만. 브랜치 삭제 명령은 계획에 없음 |
| N2 | 마을 배포 설정을 바꾸지 않는 **독립 HTTPS 미리보기** 우선. 방식은 계정·권한 확인 후 결정 | O3(Pages 소스 변경) 기각 유지. O1(main 병합)은 최후 수단 |
| N3 | **PC 기준 GPU: RTX 3060 Ti 8GB**(Codex 확인 보고 기준 — 이 세션에서 직접 확인하지 않음). 모바일 기준 기기는 사용자 확인 후 확정 | PC 60 FPS 판정은 이 GPU의 **실측**으로만 인정 |
| N12 | Codex 환경: Blender·gltfpack·KTX 도구 없음. **Antigravity 확인 후 제작 파이프라인 확정** | Batch 2 시작 조건 유지 |
| N16 | 일반 전투 11×8 / 13×9 / 15×10 m, 보스 14 / 16 / 18 m 비교안 승인. 실제 플레이 화면으로 결정 | 문서 수치는 시험값 유지 |
| N17 | 내부 확장은 **게임적 공간 연출**로 처리. "공간이 접힌 객차" 등 마법 세계관 설정을 **임의로 추가하지 않음** | v0.2.1 §2.4의 "서사 정당화 한 줄" 제안 **철회**. 가림 규칙 R-S2·R-S3(문·증기·카메라 이동)만 사용 |
| A6 | 개선 2회 후 **방향·비용 재검토**. 2회 종료만으로 미달 결과를 승인·진행하지 않음 | G1 실패 규칙(§11.4) 대체: 2회 후 재검토 회의 → 사용자 결정 |
| 에셋 | 공통 객차 키트 + 확장 모듈 방식 승인. **색 변경·동일 복제 금지**, 공간 구성·소품 변화 필수 | §4.5 변형 규칙으로 명시 |

유지: 10초 컷신, 3단계 객차 구조, 마을 동결·보존, 모바일 우선·PC 지원, 실제 HD-2D 품질 우선.

## 2. Phase 0 실행 순서 (승인 후)

의존 순서대로. 같은 단계 안은 병행 가능.

| 단계 | ID | 담당 | 작업 | 완료 기준 |
| --- | --- | --- | --- | --- |
| 0 | — | 사용자 | **실행 승인**(브랜치·문서 커밋·CI) + 모바일 기기 목록 + Pages/계정 현황 회신 | 승인 기록 |
| 1 | P0-10 | Antigravity | 도구 확인 회신(§3-AG) | N12 확정 |
| 1 | P0-10 | Codex | 확인 완료분 정리 회신(RTX 3060 Ti, Blender 등 없음) | 환경 표 |
| 2 | P0-5 | Codex | `train/integration` 생성 | `main`과 차이 0 |
| 3 | P0-6~8 | Claude Code | 문서·계약·포크 파일을 `docs/train/`, `train/`에 커밋 | 계약 파일에 §5 인터페이스 기재 |
| 3 | P0-9 | Codex | CI 최소 + `hd2d/**`·마을 경로 수정 시 실패하는 경로 가드 | 위반 PR 실패 확인 |
| 4 | P0-3 | 사용자+Codex | 독립 HTTPS 미리보기 방식 확정·구축(마을 설정 무변경) | 폰에서 `train/` 열림 |
| 5 | P0-11 | Codex | 마을 기준선을 기존 하네스로 측정(RTX 3060 Ti 실GPU, 소프트웨어 렌더는 별도 표기) | `MetricsReport` 1건 |
| 6 | G0 | 사용자 | Batch 1 착수 승인 | 서명 |

N1에 따라 P0-4(동결 태그)는 **필수 아님**. 원하시면 `main@0923690`에 태그만 단다(비파괴).

## 3. 담당자별 명령 (승인 후 실행)

**Codex**

```bash
git fetch origin main
git switch -c train/integration origin/main
git push -u origin train/integration
git switch -c feature/train-core-scaffold train/integration
```

**Antigravity** — 확인만(저장소 변경 없음), 결과를 표로 회신

```bash
blender --version
blender -b --python-expr "import bpy; print(bpy.app.version_string)"
gltfpack -h
toktx --version
```

모델링에 쓰는 도구와 라이트맵 베이크 방법도 함께 회신.

**Claude Code** — 이 세션 규칙상 푸시 가능 브랜치는 `claude/happy-galileo-ymtn6s`뿐이다. 문서용 `feature/train-docs-bible`로 푸시하려면 **그 브랜치 푸시 허락**이 필요하다. 허락이 없으면 `claude/happy-galileo-ymtn6s`에 올리고 Codex가 옮긴다.

```bash
git switch -c claude/happy-galileo-ymtn6s origin/train/integration
# docs/train/, train/specs/, train/CONTRACTS.md, train/FORKS.md 추가 후
git push -u origin claude/happy-galileo-ymtn6s
```

**사용자**: 모바일 기기(모델·OS·브라우저·해상도), 현재 Pages 소스, 외부 호스팅 계정 보유 여부 회신. 폰에서 URL 열어 확인.

## 4. Phase 1 Batch 1 확정 계약

범위: WI-P1-01(캡처 사양), 02(스켈레톤), 03(재사용 스파이크), 04(라운지 사양). WI-P1-05(블록아웃)은 04 확인 후.

### 4.1 브랜치

| 브랜치 | 소유 | 내용 |
| --- | --- | --- |
| `train/integration` | Codex | 통합. `main` 병합은 사용자 승인 |
| `feature/train-core-scaffold` | Codex | WI-02, 03 |
| `feature/train-docs-bible` | Claude Code | 문서·계약·포크 |
| `feature/train-spec-lounge` | Claude Code | WI-01, 04 |
| `feature/train-render-lounge-blockout` | Antigravity | WI-05 (04 후) |

### 4.2 파일 소유권 (`train/`·`assets/train/` 한정, 마을은 전원 읽기 전용)

| 소유자 | 경로 |
| --- | --- |
| Claude Code | `docs/train/**`(story 제외), `train/specs/**`, `train/CONTRACTS.md`, `train/FORKS.md`, `train/tools/review/**` |
| Codex | `train/index.html`, `train/js/core/**`, `train/js/input/**`, `train/js/sim/**`, `train/js/loader/**`, `train/tests/**`, `train/tools/measure.mjs`, `train/version.json`, `.github/**` |
| Antigravity | `assets/train/**`, `train/js/render/**`, `train/js/camera/**`, `train/js/fx/**`, `train/shaders/**`, `train/tools/blender/**` |
| ChatGPT | `docs/train/story/**`, `docs/train/design/**`, `train/data/content/**` 값 |
| 읽기 전용 | `hd2d/**`, 루트 게임, `assets/manifest.json`, `assets/hd2d/**` |

Batch 1에서 **Antigravity 경로는 WI-05 전까지 비어 있음**. 한 파일을 둘이 건드려야 하면 `train/REQUESTS.md`에 요청만 남긴다. `train/`용 매니페스트는 `assets/train/manifest.json`.

### 4.3 인터페이스 (Batch 1 확정 필드)

단위 m, +Y 위. 시뮬 좌표 변환: `1 px = 1/34 m`. 기존 `S.ev` 이벤트 계약 승계.

| 이름 | 정의 소유 | 필드 |
| --- | --- | --- |
| `Intent` | Codex | `move:{x,y}`(−1..1), `attack`, `dodge`, `parry`, `skill`, `heal`(bool, 이벤트 엣지). 키보드·터치 공통 |
| `CameraProfile` | Antigravity | `mode`(explore\|combat\|boss), `pitchDeg`, `vh`, `projection`(ortho\|persp), `fov?`, `deadzone:{x,y}`, `clampRect`, `safeInsets:{l,r,t,b}`, `lookAhead`, `shake`. **모드마다 별도 값. 값은 시험값** |
| `QualityProfile` | Codex | `resScale`, `maxLights`, `bloom`, `tiltShift`, `particleCap`, `shadowMode`. `?q=low\|mid\|high` |
| `ExteriorSpec` | Claude Code | `length,width,height,floorY,wheelDia`. X/Y안 후보 병기, 확정 아님 |
| `CarSpec` | Claude Code(스키마) | `id`, `tier`(story\|combat\|boss), `interior:{size:{l,w,h}, zones[]}`, `spawns[]`, `doors[]`, `navGrid`, `cameraProfiles{explore?,combat?,boss?}`, `lightingProfile`, `outsidePlate`, `kitModules[]` |
| `ArenaSpec` | Claude Code | `size:{l,w}`(m), `obstacles[]`, `spawns[]`. **패턴 거리는 m 단위** |
| `MetricsReport` | Claude Code | `fpsP50,fpsP95,frameMsP95,frameMsP99,drawCalls,triangles,textures,geometries,gpuMiB,lights`, `env:{renderer:"gpu"\|"software", gpu, res, preset}`. `software`면 성능은 "미검증" |

URL 파라미터(Codex 구현): `?q=`, `?metrics=1`, `?capture=<F-id>`(시간·시드·카메라 고정), `?t=`, `?cam=explore|combat|boss`, `?pitch=38|43|48`.

### 4.4 에셋 규격 (WI-04 사양서의 기준)

- GLB, 단위 m, +Y 위. 원점 = 내부 바닥 중심. +X = 객차 길이 방향(전두→후미), +Z = 카메라 쪽. `HD2D_ASSET_SPEC.md`·`hd2d/tools/glb_audit.py` 승계, 차이만 사양서에 기재.
- 네이밍: `car_<id>_shell`, `kit_<module>_<variant>`, `prop_<name>`, 블록아웃은 파일명 `_BLOCKOUT` + 노드 extras `{"final":false}`.
- 그리드: 바닥·천장·패널 모듈 **2 m**, 소품 스냅 **0.5 m**. 확장 모듈은 2 m 배수.
- 소품 바닥 `y=0`, 피벗 바닥 중심. 라이트맵 UV2, 1024² 내부 1장.
- 예산(시험값): 쉘 ≤12K tris, 소품 합 ≤35K, 라운지 합 ≤60K. 텍스처: 바닥 1024², 패널 아틀라스 1024², 벨벳 512², 황동 256².
- **절차적 박스를 최종 에셋으로 쓰지 않는다.** 블록아웃은 치수 검증용.

### 4.5 키트 변형 규칙 (복제·색 변경 금지)

전투 객차는 공통 키트 + 확장 모듈로 만들되, 객차마다 **(a) 평면 구성이 다름**(모듈 배치·가구 영역·엄폐물 위치), **(b) 고유 소품 3개 이상**, **(c) 조명 구성 또는 악센트 색 차이**를 갖는다. Claude Code가 검수 때 이웃 객차와 **소품 배치 일치율 ≤ 60%**를 확인한다. 색 변경만 있는 객차는 불합격.

### 4.6 Batch 1 완료·진행 규칙

- 각 WI는 §8.2 완료 기준 충족 시 닫는다. 검수 순서: 제작 → Claude Code 기술 → ChatGPT 시각 → 사용자.
- 개선 2회 후에는 **방향·비용 재검토 보고**를 사용자에게 제출. 품질 미달이면 다음 단계로 넘기지 않는다.
- 박스·임시 캔버스 스프라이트는 최종 품질 증거로 인정하지 않는다. `ironblood`는 임시 검증용.

## 5. 아직 남은 것

- 사용자: 실행 승인, 모바일 기기, Pages·계정 현황(→ N2 방식 확정)
- Antigravity: 도구·파이프라인 회신(→ N12, Batch 2 조건)
- Claude Code 브랜치 푸시 허락 범위
- 이후: N4, N5, N7, N9, N10, N11, N13, N14 (Phase 해당 시점)
