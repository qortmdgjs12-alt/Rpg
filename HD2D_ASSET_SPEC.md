# HD2D_ASSET_SPEC — HD-2D 전환용 외부 에셋 규격

`hd2d-claude-prototype` 데모는 **외부 3D 모델 없이** 코드로 만든 지오메트리와 절차 텍스처를 사용한다. 아래 규격의 파일이 생기면 교체할 수 있도록 데모 코드는 진입점을 분리해 두었다. 이 문서는 구매·외주 발주서가 아니다. 유료 서비스나 유료 에셋은 구매하지 않았다.

공통 규칙

- 단위 1 = 1 m. Y 위쪽, 정면(문·얼굴)은 +Z 를 향한다. 원점은 바닥 중앙.
- 3D 모델은 glTF 2.0 바이너리(`.glb`). 메시·재질·텍스처를 한 파일에 포함. Draco/Meshopt 압축 허용(디코더는 무료 three.js 애드온).
- 텍스처는 PBR Metallic-Roughness. 색 텍스처는 sRGB, 나머지는 선형. 한 변은 2의 거듭제곱, 모바일 기준 최대 1024 px.
- 폴리곤 예산(삼각형): 소품 ≤ 1.5k, 가구 ≤ 3k, 건물 외관 ≤ 8k, 실내 셸 ≤ 12k. 장면 전체 ≤ 150k(고품질) / ≤ 60k(저사양 LOD).
- 재질 수는 모델당 2개 이하(아틀라스 권장). 정적 메시는 데모의 `batchStatic()` 이 재질 단위로 병합한다.
- 픽셀 캐릭터는 기존 2D 스프라이트를 유지한다. 3D 캐릭터 모델은 요구하지 않는다.

## 1. 캐릭터·몬스터 (기존 2D 시트 재사용 — 추가 시 규격)

| 키(manifest) | 파일 | 규격 | 상태 |
|---|---|---|---|
| `hero`, `hero_t` | `assets/external/hero_sheet.png`, `hero_awaken_sheet.png` | 기존 ASSET_SPEC 그대로 (96×96, 기준점 48,90, 13행) | **재사용 중** |
| `boss.fenri`, `boss.fenri_enrage` | `assets/external/boss_fenri*.png` | 기존 그대로 (160×112, 기준점 80,104, 8행) | **재사용 중** |
| `wolf` | `assets/external/mon_wolf.png` | 기존 ASSET_SPEC 의 늑대 시트(64×48, 기준점 32,44). 없으면 임시 아틀라스 | 임시 아틀라스 사용 중 |
| `npc.sheet.smith` *(신규)* | `assets/external/npc_smith_sheet.png` | 바르크 전용 동작 시트. 프레임 96×96, 기준점 (48,90), 오른쪽을 보는 방향. 행: idle 4f@4 / walk 6f@10 / hammer 6f@10(4번째 프레임 = 모루 타격) / heat 4f@6 / inspect 4f@5 | v4.1 적용. 4번 프레임에서 모루 불티·금속음. |
| `npc.sheet.<id>` *(신규)* | `assets/external/npc_<id>_sheet.png` | chief·shop·alch·guild 공용 규격. 행: idle 4f / walk 6f / talk 4f | v4.1 적용. 작업 포즈는 런타임 보완. |
| `npc.sheet.guard` *(신규)* | `assets/external/npc_guard_sheet.png` | 마을 경비병. 48×64, 기준점 (24,62). 행: idle 2f@1.5 / walk 4f@7 / look 2f@2 (창 포함) | v4.1 적용. 해당 시트가 없으면 절차 생성 픽셀. |
| `npc.sheet.villagerA` / `villagerB` / `villagerC` *(신규)* | `assets/external/npc_villager_a.png` 등 | 꽃 파는 소녀·늙은 어부·수습 연금술사. 규격은 경비병과 같음 | v4.1 적용. 해당 시트가 없으면 절차 생성 픽셀. |

교체 방법: `assets/manifest.json` 에 아래처럼 항목을 추가하면 `hd2d/js/view.js` 의 `npcSource()` 가 자동으로 시트를 사용한다. 전용 시트가 있으면 등록된 애니메이션 행을 사용한다. 모루 불티, 선반 정리, 약 제조 등은 월드 소품과 런타임 효과를 함께 사용한다.

```json
"npc.sheet.smith": { "file": "external/npc_smith_sheet.png",
  "grid": { "frame": [96, 96], "pivot": [48, 90], "anims": {
    "idle": { "row": 0, "frames": 4, "fps": 4 }, "walk": { "row": 1, "frames": 6, "fps": 10 },
    "hammer": { "row": 2, "frames": 6, "fps": 10 }, "heat": { "row": 3, "frames": 4, "fps": 6 },
    "inspect": { "row": 4, "frames": 4, "fps": 5 } } } }
```

## 2. 환경 모델 (.glb)

| 파일 | 내용 | 크기(m) | 삼각형 | 비고 |
|---|---|---|---|---|
| `assets/hd2d/models/house_moonlit_a.glb` | 2층 반목조 주택. 석조 1층, 회반죽+목골조 2층, 푸른 기와 박공지붕, 정면 문(폭 1.15·높이 2.05) | 6.4 × 3.4(+지붕 2.4) × 4.6 | ≤ 8k | 문 중심이 로컬 (0, 0, +d/2). 창문 재질 이름 `window_emissive` |
| `house_moonlit_b.glb` | 작은 공방형(굴뚝 포함) | 4.6 × 3.2 × 5 | ≤ 6k | 굴뚝 꼭대기에 빈 노드 `smoke_anchor` |
| `guild_hall.glb` | 탑(원통+원뿔 지붕)이 붙은 길드 회관 | 8 × 4.2(탑 7.8) × 4.4 | ≤ 12k | 깃발 노드 `flag` (데모 코드가 흔듦) |
| `fountain_moon.glb` | 3단 분수, 바깥 수반 반지름 2.45 | ⌀4.9 × 2.9 | ≤ 5k | 수면은 **포함하지 않음**(반사 셰이더가 그림). 빈 노드 `water_level` (y=0.5) |
| `lamp_post.glb` | 철제 가로등 + 랜턴 | 0.6 × 3.1 | ≤ 1k | 빈 노드 `light_anchor` 에 점광원 부착 |
| `tree_moon_[a-c].glb` | 남청색 잎 나무 3종 | ⌀2.5 × 3.8 | ≤ 2k | 잎 재질 `leaf` 는 알파 컷 |
| `terrace_stairs.glb` | 테라스 옹벽 + 6단 계단(높이 1.2, 길이 2) | 4.4 × 1.2 × 2 | ≤ 2k | 계단 경사 판정은 맵 `heightAt()` 이 담당 |
| `props_town.glb` | 통, 상자, 벤치, 수레, 우물, 이정표 (노드별 분리) | — | 합계 ≤ 8k | 노드 이름으로 배치 |
| `smithy_shell.glb` | 대장간 실내 셸: 바닥 12×9, 뒷벽·옆벽 높이 4.2, 앞벽은 0.55 돌턱만 | 12.6 × 4.2 × 9.6 | ≤ 12k | 앞쪽 벽은 카메라 시야를 위해 낮게. 뒷벽 창 2개 |
| `smithy_forge.glb` | 화로(숯 받침·후드·굴뚝) | 3.2 × 4.9 × 2.1 | ≤ 4k | 빈 노드 `fire_anchor`, 숯 재질 `coal_emissive` |
| `smithy_props.glb` | 모루(받침 포함), 풀무, 담금질 수조, 무기 진열대(검 6·도끼 3·방패 3), 선반, 갑옷 거치대, 작업대, 공구 | — | 합계 ≤ 10k | 모루 윗면 중앙에 빈 노드 `anvil_top` (불티 위치) |
| `ruins_set.glb` | 기둥(완전·부서짐 3종), 아치, 무너진 벽, 쓰러진 기둥, 오벨리스크, 화로대, 석판 | — | 합계 ≤ 15k | 제단 원판(반지름 4.9, 높이 0.42) 포함 |

충돌 판정은 모델에서 읽지 않는다. `hd2d/js/maps.js` 의 사각형·원 충돌체를 모델 배치에 맞춰 함께 수정한다.

## 3. 텍스처

| 파일 | 규격 | 현재 대체물 |
|---|---|---|
| `assets/hd2d/tex/cobble_[albedo|normal|orm].png` | 1024², 타일링, 청회색 조약돌 | `textures.js cobble()` 절차 생성 512² |
| `stone_wall_*`, `roof_tile_blue_*`, `wood_plank_*`, `flagstone_ruin_*` | 1024² 타일링 PBR 세트 | 절차 생성 256~512² |
| `flower_moon.png` | 128×128 알파, 보랏빛 달맞이꽃 무리(교차 쿼드용) | 절차 생성 64² |
| `petal.png` | 32×32 알파, 꽃잎 1장 | 절차 생성 |
| `decal_crack.png`, `decal_crack_glow.png` | 256² 알파, 파쇄권·해방 균열 | 절차 생성 |
| `fx_hit_burst.png` | 128² 가산 혼합용 타격 섬광 | 절차 생성 |

## 4. 이펙트 애니메이션 (선택)

| 파일 | 규격 | 용도 |
|---|---|---|
| `assets/hd2d/fx/flame_sheet.png` | 8×4 플립북, 프레임 64×128, 가산 혼합 | 화로·화로대 불꽃 (현재 노이즈 셰이더) |
| `fx_shockwave_ring.png` | 512² 알파 링 | 충격파 (현재 링 지오메트리) |
| `fx_aura_wisp.png` | 4×4 플립북 64² | 검붉은 투기 (현재 입자) |

## 5. 사운드 (선택)

현재 효과음은 WebAudio 로 합성한다. 교체 시 `assets/hd2d/sfx/` 에 OGG/MP3(44.1 kHz, 모노, −14 LUFS 내외): `hit_light`, `hit_heavy`, `crit`, `anvil_clang`, `roar`, `whoosh`, `awaken`, `quake`, 환경음 루프 `amb_town_night`, `amb_forge`, `amb_ruins_wind`.

## 6. v2 — 직업 확장 (본편 manifest 키를 그대로 사용)

HD-2D 데모는 본편 manifest 의 직업 키를 그대로 읽는다. 본편에 파일을 넣으면 데모에도 자동으로 반영된다.

| 직업 | 키 | 상태 (main `97c79f3`) | HD-2D 에서 |
|---|---|---|---|
| 철혈 | `hero.ironblood`, `hero.ironblood_t`, `portrait.ironblood_*`, `icon.skill.ironblood.*`, `art.ironblood` | 외부 시트·초상·아이콘 적용됨 | 전용 시트로 플레이 |
| 아르카 | `hero.arca`, `hero.arca_t`, `portrait.arca_*`, `icon.skill.arca.*`, `art.arca` | 시트 없음 → `ARCA_ART` 임시 픽셀, SVG 아이콘 | 임시 그림으로 실험 플레이. 시트(96×96, 기준점 48,90, 한마 유지로와 같은 13행 배열)가 들어오면 바로 반영 |
| 흑영 | `hero.heukyeong`, `hero.heukyeong_t`, `portrait.heukyeong_*`, `icon.skill.heukyeong.*`, `art.heukyeong` *(제안)* | 카탈로그에 「준비 중」 | 선택 화면에 준비 중으로 표시. 같은 규격의 시트·아이콘·스킬 데이터가 필요 |

추가로 HD-2D 에서만 쓰는 3D 이펙트 교체 슬롯(선택):

| 파일 | 규격 | 용도 |
|---|---|---|
| `assets/hd2d/fx/iron_slash_arc.png` | 256×128 가산 혼합, 왼쪽 → 오른쪽 호 | 대검술 참격 (현재 링 지오메트리) |
| `assets/hd2d/fx/iron_blade_wave.png` | 128×64 가산 혼합 | 천공참 검기 |
| `assets/hd2d/fx/arca_orb.png`, `arca_rune_circle.png` | 64², 512² 알파 | 마력탄, 중력 붕괴·시간 왜곡 장판 (현재 셰이더 원) |

## 귀왕 전투 리메이크 후속 스프라이트

일반·해방 초상은 `portrait.hero_n`과 `portrait.hero_t`의 기존 파일 경로에 256×256 PNG를 사용한다. 기존 인게임 일반·해방 시트는 576×1248, 96×96 프레임, 6열×13행, 발 기준점 (48,90) 그대로 사용한다. 첨부한 576×576 전투 참고 시트는 동작 레퍼런스다.

전용 동작 시트 제작 시 일반·해방 각각 투명 RGBA PNG, 프레임 96×96, 6열, 기준점 (48,90)을 사용한다. 각 행을 정면(아래), 후면(위), 측면(오른쪽) 순서로 제공한다. 왼쪽은 측면을 그릴 때 반전한다. 아래 7개 동작을 방향별로 배치하면 상태당 576×2016(6열×21행)이다. 파일 제안은 `assets/external/gwiwang_combat.png`, `assets/external/gwiwang_combat_awaken.png`다.

| 동작 | 프레임 순서 (1번부터) | 피해 시점 (게임 시간, 기본 공속) |
|---|---|---|
| 폭쇄격 1 · 복부 강타 | 접근, 허리 감기, 복부에 주먹, 반동, 회수, 연계 대기 | 3번 · 0.105초 |
| 폭쇄격 2 · 팔꿈치 | 몸통 회전, 팔꿈치 준비, 팔꿈치 타격, 반동, 자세 복원, 연계 대기 | 3번 · 0.135초 |
| 폭쇄격 3 · 마무리 주먹 | 디딤, 주먹 당김, 발구름, 주먹 타격, 크게 뻗은 자세, 회수 | 4번 · 0.195초 |
| 천붕파쇄권 | 발 고정, 무게 낮추기, 주먹 당김, 정권, 팔 뻗기, 회수 | 4번 · 0.24초부터 균열 순차 판정 |
| 귀신충각 | 몸 낮추기, 어깨·머리 준비, 가속, 박치기 자세, 반동, 제동 | 3번부터 충돌 검사 · 0.15초 이후 |
| 절대강자의 위압 | 무게 이동, 발 들기, 발 내리기, 지면 타격, 다리 펴기, 복귀 | 4번 · 0.28초 |
| 귀신강림: 천지멸살 | 웅크림, 발구름, 도약, 몸 접고 낙하, 착지 타격, 자세 복원 | 5번 · 0.64초 |

- 몸통과 머리 크기, 어깨 폭, 근육 실루엣은 현재 상태별 시트의 같은 방향 픽셀 외곽선을 기준으로 맞춘다. 정지 프레임은 발을 고정하고, 도약과 돌진의 월드 이동은 런타임 좌표에 맡긴다.
- 궤적·바위·균열·크레이터·번개는 캐릭터 레이어 밖에서 런타임이 합성한다. 큰 파편이 프레임 경계에 닿는 경우는 별도의 투명 FX 레이어로 납품한다.
- 피해·경직 타이밍의 기준은 `hd2d/js/berserker.js`의 `COMBO`와 `TIMING`이다. 기본 공격은 공속에 맞춰 포즈도 같이 진행한다. 플래시를 기준으로 개별 프레임을 자르지 않는다.

## v4.0 직업 에셋 검수

- 아르카와 흑영 각 27종을 기존 외부 에셋 로더에 등록했다. 일반·각성 시트 네 장은 각각 576×1248이며 96×96 셀 58개를 사용한다. 6열×13행의 미사용 셀은 투명하다. 두 직업 모두 피벗은 (48,90)이며 오른쪽 측면을 왼쪽에 반전한다.
- 아르카 전신은 1152×1536이며 기존 3:4 비율과 최소 크기를 충족한다. 흑영 전신은 720×960이다. 초상 네 장은 256×256, 장비·스킬 아이콘은 48×48이다.
- 흑영의 파일명과 내부 매핑, 아이콘 중복 네 쌍은 [ASSET_SPEC.md](ASSET_SPEC.md#흑영-교체-에셋-hd-2d-v40)에 기록했다.

## v4.1 실환경 자산

- 첨부 환경 GLB 14종을 `assets/hd2d/models/`에서 읽는다. 두 개의 중복 내장 아틀라스를 공유 무손실 WebP로 이동하고 `EXT_texture_webp`를 명시했다. 메시·UV·재질 설정과 노드 이름은 보존했다. Three.js r180 GLTFLoader와 같은 버전의 유틸리티를 쓴다.
- 마을의 주택·길드·분수·등·나무·계단·소품, 대장간 셸·화로·가구, 폐허 소품을 기존 정적 배치와 정렬했다. `light_anchor`, `water_level`, `fire_anchor`, `anvil_top` 등은 동적 조명·수면·불티의 위치를 제공한다. 모델 교체 이후에도 통행 판정은 맵 데이터에서 관리한다.
- `assets/hd2d/tex/`의 원본 PNG 17종을 보존한다. 다섯 PBR 세트는 512×512 WebP 사본을 우선 읽어 모바일 전송량을 줄인다. 색상은 sRGB, 노멀·ORM은 선형이며 ORM의 R/G/B는 AO/거칠기/금속성이다. 꽃과 꽃잎은 첨부 PNG 그대로 읽는다.
- NPC 시트 9종은 `npc.sheet.*`로 적용했다. 대장장이의 망치 4번 프레임은 10fps 기준 0.30초에 맞춘다. 5인 NPC는 96×96, 피벗 (48,90), 경비·주민은 48×64, 피벗 (24,62)다. 머리 방향은 측면 좌우 반전을 쓴다. 바르크의 시트와 기존 초상은 머리색이 조금 다르다.
- 흑영 각성 스킬 아이콘과 장신구 아이콘의 중복 네 쌍은 [ASSET_SPEC.md](ASSET_SPEC.md#흑영-교체-에셋-hd-2d-v40)에 기록되어 있다.
