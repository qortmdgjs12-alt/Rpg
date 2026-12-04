# 달그림자 숲 환경 아트 고도화 (v2, 대표 구역: 달빛 개울 · 목조 다리 · 거대 고목)

1단계(Codex)의 구역 7개·경로 16개·높이 격자·다리/계단 연결·전투 예약 공간은 **그대로 보존**했다(`layout.json`, `heightfield.json`, `kit-inventory.json`, `forest-kit.glb`, `forest-terrain.glb` 변경 없음). 이 폴더에 새 파일만 추가했다. 게임 맵 연동·충돌·몬스터·전투·카메라/렌더 엔진은 건드리지 않았다(후속).

| 개선 전 (Codex 1단계) | 개선 후 (v2) |
| --- | --- |
| ![전](preview-v2/bridge-before.webp) | ![후](preview-v2/bridge-after.webp) |
| ![전](preview-v2/heartwood-before.webp) | ![후](preview-v2/heartwood-after.webp) |

카메라는 게임처럼 낮은 사선, 캐릭터는 실제 귀왕 시트 프레임(2배 HD 192 px = 2.82 m, 키 약 2.4 m)이다. Blender Cycles 프리뷰이며 `preview-v2/engine-bridge.webp` 는 같은 GLB 를 저장소의 three.js `GLTFLoader` 로 읽은 렌더다(인스턴싱, 그림자 없음).

## 무엇이 바뀌었나

| 항목 | 1단계 | v2 |
| --- | --- | --- |
| 수관 | 종이 조각 같은 잎 면(재질 4색) | **잎 카드 클럼프**: 알파 컷아웃 아틀라스(1024², 4×4 칸) + 구형 **노멀 전이**(부드러운 덩어리 셰이딩) + 깊이 AO 정점색 + 수관 속 불투명 코어 |
| 줄기·뿌리·가지 | 256 px 줄무늬 원통 | CC0 껍질 PBR(512, 노멀 포함) · 세로 골 · **버트레스** · 재귀로 갈라지는 가지 · 뿌리가 땅속으로 · 이끼 카드 |
| 지면 | 3.4 m 반복 격자 한 장 | **5겹 스플랫**(풀·흙 얼룩·낙엽·자갈·길·암석) + 반복 제거(두 배율·회전 혼합) + 거시 색 변화 |
| 바위 | 납작한 판 | 지층 단차 · 균열 어둡게 · 윗면 이끼 정점색 · 이끼 카드 (CC0 암석 PBR) |
| 개울 | 단색 띠 | 깊이·가장자리 알파 · 잔물결 노멀 · 강둑 거품 띠 · 물안개 십자 카드 |
| 다리 | 단순 판자 | 휘고 기울어진 판자 22장(길이·두께·색 변화) · 통나무 보 · 밧줄 난간(처짐) · 등불 · 돌 받침 |
| 식생 | 풀 면 · 막대 양치 | 알파 카드 풀·양치·야생화·가시덤불, 버드나무 늘어진 가지, 덩굴 |

## 새 파일

- `forest-kit-v2.glb` — 같은 프리팹 이름·원점·크기로 다시 만든 14종: `oak_canopy`(9.4k tri) `silver_birch`(9.5k) `moon_cedar`(1.9k) `stream_willow`(7.6k) `ridge_pine`(5.1k) `ancient_heartwood`(13.9k) `exposed_roots` `fallen_log` `mossy_boulders` `cliff_strata` `bramble_shrub` `fern_cluster` `meadow_grass` `wildflowers` + `footbridge`. 나머지 11종(`stone_steps`, `timber_fence`, `old_waypost`, `lumen_mushrooms`, `crystal_cluster`, `vine_cave_entry`, `ruined_column`, `lunar_altar`, `temple_threshold`, `ironbound_chest`…)은 1단계 것을 그대로 쓴다.
- `forest-terrain-v2-creek.glb` — 대표 구역 창(X −31~9, Z −16~25) 지면·물·거품·안개. 높이는 `build_moonshade_terrain.height()` 를 그대로 사용해 `heightfield.json` 과 일치한다.
- `layout-creek-v2-extra.json` — 대표 구역 식생·배경 수목 밀도 보강 배치(풀 560 · 양치 150 · 야생화 120 · 덤불 · 바위 · 통나무 · 수목). `layout.json` `placements` 와 같은 형식이며 길·물·급경사·시야 통로를 피한다.
- `tex/` — 텍스처 세트(아래). `preview-v2/` — 전/후 프리뷰.

## 재질 계약 (게임 통합 때 지킬 것)

- `MS2_foliage`: **`alphaMode: MASK`(cutoff .42), 양면**. 하나의 아틀라스로 잎·풀·양치·꽃·덩굴·이끼를 모두 그린다 → 재질 1개. 칸: 0·1·2 활엽(심록·초록·황록) 3 소엽 4·5 버들 6 삼나무 7 소나무 8·9 양치 10 풀 11 클로버 12 야생화 13 덩굴 14 이끼 15 안개.
- 카드는 양면이고 노멀이 수관 중심에서 바깥으로 전이돼 있다. three 는 양면 재질의 뒷면 노멀을 뒤집어 카드 뒷면이 까맣게 되므로 `softFoliage(material)`(`forest-ground.js`)로 뒤집기를 끈다. 뷰어가 예시.
- `COLOR_0` = 깊이 AO·색조 곱(잎·바위·줄기). 일반 뷰어에서도 색이 맞는다. ⚠ `world-batching.js` 는 정점색 메시를 병합/인스턴스에서 건너뛴다 → 반복 식생은 프리팹별 `InstancedMesh` 로 직접 배치하거나 그 조건을 고려해야 한다(`moonshade-viewer.html` 이 예시).
- 지면은 `_SPLAT`(vec4 = 길·자갈·낙엽·암석, 나머지는 풀) 사용자 속성. 기본 재질은 풀 텍스처(폴백). 5겹 혼합은 `hd2d/js/forest-ground.js` (`forestGroundMaterial`) — three 표준 재질에 셰이더 조각만 끼워 쓰는 독립 모듈이다.
- 물·거품·안개는 `BLEND`, 정점 알파로 가장자리를 흐린다(깊이 쓰기 끄기 권장). 안개 카드는 십자 고정 카드라 엔진에서 카메라 쪽 빌보드로 바꿀 수 있다.

## 텍스처 · 메모리 · 한도

텍스처는 모두 CC0 (`CREDITS-v2.md`). 대표 구역이 쓰는 텍스처의 비압축 추정치는 **약 32 MiB**(잎 아틀라스 1024² 5.3 + 껍질 3종 diff/nor 512 8.4 + 지면 5종 7 + 암석 2.8 + 다리 목재·밧줄 8.6 …). 야외 맵 상한 참고치 40 MiB 이내지만 여유가 적다 → 후속 후보: 아틀라스 512², 노멀 256², KTX2.
삼각형: 큰 나무 한 그루 5~14k(1단계 5.6~11.2k와 비슷, 수관은 잎 카드라 한 그루에 카드 500~900장), 풀·양치는 18~84. 프리뷰 장면(배치 약 1,240개)은 렌더러 삼각형 약 38만이므로 **게임에서는 구역별 컬링/청크와 먼 곳 카드 줄이기(LOD)가 필요**하다.

## 재생성

```sh
python3 hd2d/tools/make_moonshade_textures.py <Poly Haven 원본 폴더>       # tex/ (CC0 PBR 보정 + 잎 아틀라스 생성)
python  hd2d/tools/blender/build_moonshade_v2_kit.py                          # forest-kit-v2.glb
python  hd2d/tools/blender/build_moonshade_v2_terrain.py                      # forest-terrain-v2-creek.glb
python  hd2d/tools/blender/preview_moonshade_v2.py <출력폴더> <before|after> <bridge|heartwood>   # Cycles 전/후
python  hd2d/tools/blender/preview_assets.py <glb> <출력폴더> <프리팹…>        # 프리팹 단품 미리보기
# three.js 확인: 저장소 루트에서 `python3 -m http.server 3000` → /hd2d/tools/moonshade-viewer.html?view=bridge
```
`pip install bpy numpy pillow` 로 Blender 없이도 돈다(헤드리스). 수관·줄기 생성 도구는 `hd2d/tools/blender/moonshade_fm.py`, 프리팹 정의는 `moonshade_v2.py`.

## 남은 일 (같은 기법으로)

`lumen_mushrooms`·`crystal_cluster`·`vine_cave_entry`·유적(`ruined_column`·`lunar_altar`·`temple_threshold`)·`stone_steps`·`timber_fence`·`old_waypost` 의 재질·형태 고도화, 폭포(높은 폭포) 물보라·안개, 다른 6개 구역 지면 스플랫 가중치, 구역별 인스턴싱·LOD·KTX2, 게임 맵 연동(충돌·카메라 영역).

> v4.8.2(v3): 위 항목 중 유적·계단·울타리·이정표·버섯·수정·동굴 입구, 폭포, 맵 전체 지면 스플랫은 `forest-kit-v3.glb`·`forest-terrain-v3.glb`로 완료했다(`build_moonshade_v3_kit.py`·`build_moonshade_v3_terrain.py`). KTX2와 구역별 청크는 아직 남아 있다.
