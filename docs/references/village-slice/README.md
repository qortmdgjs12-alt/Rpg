> **보존 안내 (Claude Code)**: Nano Banana가 제출한 결과 보고서를 원문 그대로 보존했다(링크와 파일명만 `.webp`로 바꿈). 이미지는 원본 PNG(1376×768, 합계 9.1 MB)를 **해상도 변경 없이 WebP 품질 90**으로 변환했다(합계 약 0.8 MB). 변환 전후 평균 밝기 차이 ≤0.0005, 채도 차이 ≤0.0083로 색 판단에 영향이 없다. 원본 PNG는 저장소에 두지 않는다.
> **사용 규칙**: 분위기·색온도·재질 방향 **참고용**이다. 크기·치수 명세가 아니며(`ASSET_CONTRACT` §3 기준), 이미지 하단 모서리의 생성 도구 로고는 텍스처 소스로 쓰지 않는다. 구도 기준은 `02_plaza_reference_B_cardinal`, 조명 참고는 `01_plaza_reference_A_diagonal`(`ART_DIRECTION.md` §8.1).

# 달빛 마을 광장 콘셉트 아트 및 프롬프트 결과 보고서 (`02-nano-banana`)

요청서(`02-nano-banana.md`)에 맞춰 **달빛 마을 광장 기준 이미지 2장**, **건물 외관 4종(정면·측면) 참고 시트 2장**, **소품 6종(정면·측면) 참고 시트 1장**, 그리고 **구역도가 포함된 생성 프롬프트**를 정리했습니다.

모든 이미지는 특정 기존 게임의 캐릭터·로고·아트를 모방하지 않은 오리지널 2.5D 회화풍 콘셉트 아트로 제작했으며, 기준 컷의 **청록(Teal-Cyan) 달빛 바탕 + 호박색(Amber-Gold) 포인트 조명 + 높은 채도 및 은은한 블룸** 톤을 일관되게 유지했습니다.

---

## 1. 달빛 마을 광장 기준 이미지 (2장)

* **구도 및 초점**: 고각 3/4 시점(약 26~28°), 중앙 석조 분수와 4방향 석재 길은 선명하게 처리하고 전경 하단 및 외곽 수풀·지붕 가장자리에 얕은 피사계 심도(블러)를 적용해 시선을 광장 중앙으로 유도했습니다.
* **배치 일관성**: 두 컷 모두 중앙 석조 분수, 4방향 도로, 북쪽(상단) 윗집, 서쪽(좌측) 대장간, 동쪽(우측) 잡화점, 남동쪽(우하단) 2층 여관의 구역도를 동일하게 유지하면서 카메라 회전각(대각선 3/4 컷 / 정방위 3/4 컷)만 달리해 배치 검증이 쉽도록 구성했습니다.

### 기준 이미지 A (대각선 고각 3/4 시점)
* 파일 경로: `01_plaza_reference_A_diagonal.png`

![달빛 마을 광장 기준 이미지 1 - 대각선 3/4 구도](images/01_plaza_reference_A_diagonal.png)

### 기준 이미지 B (정방위 고각 3/4 시점)
* 파일 경로: `02_plaza_reference_B_cardinal.png`

![달빛 마을 광장 기준 이미지 2 - 정방위 3/4 구도](images/02_plaza_reference_B_cardinal.png)

---

## 2. 건물 외관 4종 & 소품 6종 참고 시트

광장 기준 이미지와 동일한 화풍·팔레트로 각 건축물과 소품의 **정면(좌) 및 측면(우)** 실루엣·재질·조명 표현을 정리한 참고 시트입니다.

### 건물 참고 시트 1 — 대장간(상단: 정면·측면) & 잡화점(하단: 정면·측면)
* 파일 경로: `03_buildings_sheet1_forge_store.webp`

![건물 외관 참고 시트 1 - 대장간 및 잡화점 정면·측면](03_buildings_sheet1_forge_store.webp)

### 건물 참고 시트 2 — 일반 집/윗집(상단: 정면·측면) & 여관(하단: 정면·측면)
* 파일 경로: `04_buildings_sheet2_house_inn.webp`

![건물 외관 참고 시트 2 - 일반 집 및 여관 정면·측면](04_buildings_sheet2_house_inn.webp)

### 소품 참고 시트 — 상단: 가로등 · 화단 · 통/상자 / 하단: 울타리 · 벤치 · 우물 (각 정면·측면)
* 파일 경로: `05_props_sheet_6items.webp`

![소품 참고 시트 - 가로등, 화단, 통·상자, 울타리, 벤치, 우물 정면·측면](05_props_sheet_6items.webp)

---

## 3. 사용 프롬프트 (구역도 포함)

### ① 공통 구역도 블록 (Zone Layout Map)
```text
[ZONE LAYOUT MAP]
- Center: Circular carved stone plaza with an ornate multi-tiered stone fountain at the exact center, reflecting cool teal-cyan moonlight on rippling water.
- Roads (4 Cardinal Directions): Four clear cobblestone and packed-earth roads extending outward in 4 directions (North/Top, South/Bottom, West/Left, East/Right) from the central fountain plaza.
- North (Top): Stone-and-timber village upper house with pitched slate-blue tile roof, stone chimney, climbing ivy, and warm amber glowing windows.
- West (Left): Stone blacksmith forge with a tall masonry chimney, glowing orange-amber open hearth, wooden lean-to shelter, anvil, and log pile.
- East (Right): Timber-framed general store with a striped cloth awning, wooden deck porch, stacked cargo crates, oak barrels, and burlap sacks.
- Southeast (Bottom-Right): Cozy two-story half-timbered village inn with gabled roof, dormer window, covered porch entrance, hanging wrought-iron lantern, and warm glowing amber windows.
```

### ② 광장 기준 이미지 1 프롬프트
```text
Original stylized 2.5D painterly game environment concept art of a moonlit fantasy village square, high-angle 3/4 camera view at 28 degrees.
[ZONE LAYOUT MAP: central carved stone fountain in a round stone plaza; four clear cobblestone and packed-earth roads extending outward in four directions (North, South, East, West); pitched-roof stone-and-timber upper house at the North (top); stone blacksmith forge with smoking chimney, glowing orange-amber hearth, and anvil at the West (left); wooden general store with cloth awning, barrels, and crates at the East (right); cozy two-story timber-framed inn with warm glowing windows at the Southeast (bottom-right).]
Lighting and color palette: deep saturated teal-cyan moonlight atmosphere bathing the roofs and foliage, contrasted with rich warm amber-gold practical light from streetlamps, building windows, and the forge fire, vibrant color saturation, soft living bloom glow, dark moody shadows, crisp sharp focus on the central fountain, roads, and main buildings with subtle shallow depth-of-field blur along the foreground bottom and outer edges. Original non-derivative art style, no characters, no logos, no text.
```

### ③ 광장 기준 이미지 2 프롬프트
```text
Original stylized 2.5D painterly game environment concept art of a moonlit fantasy village square, high-angle 3/4 camera view at 26 degrees aligned with cardinal directions.
[ZONE LAYOUT MAP: central carved stone fountain glowing with teal moonlight reflections; four clear cobblestone roads extending straight North (up), South (down), West (left), and East (right) from the central fountain; pitched-roof stone-and-timber upper house with glowing amber windows at the top North end; stone blacksmith forge with tall chimney, bright orange-amber open hearth, anvil, and weapon rack on the left West side; wooden general store with striped cloth awning, wooden crates, and barrels on the right East side; cozy two-story timber-framed inn with warm glowing windows and hanging lantern at the bottom-right Southeast corner.]
Lighting and color palette: deep saturated teal-cyan moonlight bathing the village roofs, cobbles, and surrounding forest mist, contrasted with rich warm amber-gold practical lights and soft living bloom glow, crisp razor-sharp focus on the central fountain, roads, and main facades, with subtle shallow depth-of-field bokeh blur on the bottom foreground foliage and rooftops. Original non-derivative art style, no characters, no logos, no text.
```

### ④ 건물 참고 시트 프롬프트 (대장간·잡화점 / 일반 집·여관)
```text
# Sheet 1 (Blacksmith & General Store)
Game environment architectural concept art reference sheet in the exact same stylized 2.5D painterly art style and teal-cyan moonlight with warm amber lighting palette as the village square reference cuts, presented cleanly on a dark deep-teal slate background. Two-row architectural turnaround layout: Top row shows the Stone Blacksmith Forge on the left in Front View and on the right in Side Profile View (tall stone chimney, glowing bright orange-amber open hearth, wooden lean-to roof, anvil, and log pile). Bottom row shows the Wooden General Store on the left in Front View and on the right in Side Profile View (timber facade, striped fabric awning, wooden porch steps, stacked wooden crates, oak barrels, burlap sacks, and glowing amber lantern). Crisp architectural silhouettes, rich painterly textures, no characters, no logos.

# Sheet 2 (Upper House & Two-Story Inn)
Game environment architectural concept art reference sheet in the exact same stylized 2.5D painterly art style, teal-cyan moonlight with warm amber lighting palette, and dark deep-teal slate background layout. Two-row architectural turnaround layout: Top row shows the Stone-and-Timber Village Upper House on the left in Front View and on the right in Side Profile View (stone masonry walls, pitched blue-slate tiled roof, climbing ivy vines, stone chimney, wooden front door, and warm amber glowing windows). Bottom row shows the Two-Story Village Inn on the left in Front View and on the right in Side Profile View (two-story half-timbered walls, steep gabled roof with dormer window, covered wooden porch entrance, hanging wrought-iron lantern, warm amber glowing windows, and oak barrels beside the wall). Crisp architectural silhouettes, rich painterly textures, no characters, no logos.
```

### ⑤ 소품 참고 시트 프롬프트 (6종 정면·측면)
```text
Game environment prop concept art reference sheet in the exact same stylized 2.5D painterly art style, teal-cyan moonlight with warm amber lighting palette, and dark deep-teal slate background layout. Organized 3x2 grid showing six village square props, each displayed as a pair of Front View on the left and Side Profile View on the right: (1) wooden and wrought-iron streetlamp with glowing warm amber lantern; (2) carved stone flowerbed planter box with moonlit teal-blue foliage and tiny glowing blossoms; (3) iron-banded oak barrels stacked beside reinforced wooden cargo crates; (4) rustic timber post-and-rail fence segment; (5) sturdy wooden plank bench with iron brackets; (6) circular stone well with pitched wooden A-frame roof, rope windlass, and wooden bucket. Crisp silhouettes, rich painterly textures, no characters, no logos, no text.
```

---

## 4. 진행 상태 및 확인 사항

* **산출물 성격**: 요청서에 따라 모든 이미지는 분위기·색감·구도 참고용 시안으로 제작되었으며, 광장 중앙은 기존 계약 기준인 **분수**를 유지하고 우물은 소품 참고 시트에만 별도 수록했습니다.
* **다음 단계**: 팔레트(청록 달빛 바탕·호박색 포인트 광원·명암 대비)와 구도 일치 여부를 검토해 주시고, 조정이 필요한 건물·소품이나 조명 비율이 있으면 알려주세요.
