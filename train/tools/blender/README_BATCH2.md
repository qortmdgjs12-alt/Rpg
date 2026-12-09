# Night Express Batch 2 — 라운지 객차 공용 트림 시트 및 최종 아트 제작 기준 (`README_BATCH2.md`)

- **작성 기준 커밋:** `train/integration` `447a187`
- **파이프라인 확정(A안, 사용자 승인 2026-12-09):**
  - 히어로 프롭(소파·피아노·바 카운터·메인 샹들리에): 고폴리→저폴리 노멀 베이크 + **512급 텍스처(개체당 비압축 GPU ≤ 5~6 MiB)** + `MeshStandardMaterial` 통일(`KHR_materials_sheen`/`specular` 미사용) + 런타임 경량 벨벳 시스 패치(`train/shaders/velvet-sheen.js`, REQ-004).
  - 쉘·창틀·몰딩·반복 소품: **공용 트림 시트(Trim Sheet)** 재사용으로 텍스처 메모리·드로콜 최소화.
  - 환경 반사: `train/js/render/lounge-look.js`의 절차적 PMREM 환경맵으로 황동/마호가니 광택 보강.
  - 최종 대량 GLB 제작은 Batch 2 착수 승인 직후 이 문서를 기준으로 시작한다.

---

## 1. 공용 트림 시트 구성 (시험값 — 총 비압축 GPU 예산 ≤ 24 MiB 목표)

| 시트 ID | 파일(예정, `assets/train/textures/`) | 해상도 | 채널 | 비압축 GPU (RGBA8+밉) | 대상 모듈/소품 |
| --- | --- | --- | --- | ---: | --- |
| **T1. 마호가니·징두리·몰딩 트림** | `trim_mahogany_{albedo,normal,orm}.webp` | 1024×512 × 3 | Albedo / Normal / ORM | ~8.0 MiB | 벽 징두리, 창틀, 바 카운터 목재, 피아노 몸체, 서가, 문·문틀, 천장 코니스 |
| **T2. 헤링본 바닥 + 버건디 카펫** | `floor_herringbone_{albedo,normal}.webp`, `carpet_runner_albedo.webp` | 512² × 3 | Albedo / Normal | ~4.0 MiB | `floor` (2 m 타일), `carpet_runner` (폭 1.4 m 황동 테두리 포함) |
| **T3. 녹청 다마스크 벽지 + 천장 코퍼** | `wall_damask_{albedo,normal}.webp`, `ceiling_coffer_albedo.webp` | 512² × 3 | Albedo / Normal | ~4.0 MiB | `wall_far`, `wall_end_W/E`, `ceiling` 코퍼 |
| **T4. 황동·유리·대리석 공용 트림** | `trim_brass_marble_{albedo,normal,orm}.webp` | 512×256 × 3 | Albedo / Normal / ORM | ~2.0 MiB | 샹들리에·벽등·시계·창틀 황동 선, 바 상판 대리석(`#2a2f33`), 발 레일 |
| **T5. 소품 공용 아틀라스** | `props_common_{albedo,normal}.webp` | 512² × 2 | Albedo / Normal | ~2.7 MiB | 술병·유리잔·책등·가죽 트렁크·화분·커튼(비-히어로) |
| **L1. 객차 내부 라이트맵** | `lounge_lightmap.webp` | 1024² × 1 | RGB (UV1/UV2 공유) | ~5.3 MiB | 쉘 + 정적 가구 접촉 그림자/AO (소품 단독 AO 텍스처 제거 근거) |

- **팔레트 규약 (`LOUNGE_CAR_SPEC.md` §5 준수):**
  - 마호가니 `#4a2a18`, 카펫 `#5a1620`, 벨벳 `#6b1d2a`, 황동 `#b88a3e`, 녹청 다마스크 `#1d3b38`, 천장 크림 `#cbb48a`, 대리석 `#2a2f33`.
  - 채도 과다 금지(선홍/형광색 금지 — 붉은 바닥과 호박/연금색 경고 텔레그래프 가독성 확보).

---

## 2. 히어로 프롭 개별 베이크 규칙 (A안 — `SOFA_BUDGET_REPORT.md` R1 기준)

| 히어로 프롭 | 삼각형 상한 | 텍스처 상한 (비압축) | 재질 규약 | 비고 |
| --- | ---: | ---: | --- | --- |
| `prop_sofa_1..2` (공유) | ≤ 1,400 | ≤ 3.5~5.0 MiB | `MeshStandardMaterial` + `velvet-sheen.js` | 벨벳 512² BC+N(상수 거칠기 0.9), 마호가니 512×64, 황동 512×64(못머리 선명도 개선), 소품 AO 제거 |
| `prop_armchair` | ≤ 1,200 | 소파 트림/베이크 공유 | 동일 | 소파와 동일 재질 톤·벨벳 시스 공유 |
| `prop_piano` + `prop_piano_bench` | ≤ 2,800 | ≤ 4.5 MiB | `MeshStandardMaterial` (T1+T4 재사용 + 건반/장식 512²) | 피아노와 벤치 별도 노드 유지 |
| `prop_barcounter` + `prop_cabinet_drinks` | ≤ 3,200 | T1+T4+T5 공유 | `MeshStandardMaterial` | 대리석 상판·황동 발 레일·술병 실루엣 강조 |
| `prop_chandelier_main` | ≤ 4,000 | T4 공유 + `mat_emissive_warm` | `MeshStandardMaterial` + Emissive | 촛불 12개 이미시브는 블룸 임계값 위 |

---

## 3. UV0 / UV1(라이트맵) · 노드 · 검수 체크리스트

1. **UV0:** 타일/트림 텍셀 밀도 목표 **약 130~160 px/m** (FHD 43° 게임 화면 밀도 137 px/m과 1:1 매칭). 겹침은 대칭 미러링 제외 0 px.
2. **UV1 (라이트맵 채널):** 모든 정적 쉘·가구 오브젝트에 **0..1 범위, 겹침 0 px, 패딩 ≥ 4 px**로 Smart UV/패킹. 소품 단독 AO 텍스처는 굽지 않고 객차 1024² 라이트맵으로 합친다.
3. **노드명 & 원점:** `LOUNGE_CAR_SPEC.md` §3·§6 규약 100% 준수(`nearwall_low`/`nearwall_upper` 분리, 복수 소품 `_1.._N`, 피벗 바닥 중심, 정면 `+Z`). 최종 에셋은 `extras.final`을 `true`로 전환(또는 `final:false` 제거).
4. **자동 검수 통과 필수:**
   ```bash
   node train/tools/review/lounge-review.mjs assets/train/cars/car_lounge_shell.glb --kind final
   node train/tools/review/glb-budget.mjs assets/train/cars/prop_sofa_1.glb --md
   python3 hd2d/tools/glb_audit.py assets/train/cars/*.glb
   ```
5. **실렌더 검증:** `train/tools/blender/preview_blockout.html?look=1&fx=1` 및 `/train/`에서 PMREM + `velvet-sheen.js` + 호박/설원 조명 적용 후, Claude Code `prop-compare` 하네스로 전후 비교 제출.
