# ASSET_SPEC — 외부 이미지 규격

모든 이미지는 `assets/manifest.json`이 관리합니다. **표의 「넣을 파일」 경로에 이미지를 넣으면 다음 실행부터 자동으로 그 이미지가 쓰입니다.** 코드 수정은 필요 없습니다.

공통 규칙

- PNG, 투명 배경(실내 배경·원화 제외). 1배 픽셀로 그려 주세요. 게임이 정수배로 확대하고 보간하지 않습니다.
- 월드 1픽셀 = 화면 가로 234픽셀 기준. 아이폰에서 5배(기기 픽셀)로 보입니다.
- 캐릭터는 **오른쪽을 보는 방향**만 그리면 왼쪽은 좌우 반전합니다. 정면(d)·후면(u)은 따로 그립니다.
- 기준점(pivot) = 발이 땅에 닿는 점. 충돌 판정은 그림 크기와 무관하게 코드에서 관리합니다.
- 시트(grid)는 행 = 애니메이션, 열 = 프레임. 행 번호·프레임 수·fps는 manifest에서 바꿀 수 있습니다.

표의 「현재」 열은 지금 게임이 쓰는 대체물입니다. **임시**로 표시된 것은 최종 그래픽이 아닙니다.

## 캐릭터

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `hero` | `assets/external/hero_sheet.png` | 귀왕 일반 상태 전신 스프라이트 시트. 오른쪽(s)만 그리면 왼쪽은 좌우 반전. 프레임 96×96, 기준점(48,90)=발 중앙. 투명 PNG. | 96×96, 기준점 (48, 90)<br>idle_d: 0행 4프레임 4fps<br>idle_u: 1행 4프레임 4fps<br>idle_s: 2행 4프레임 4fps<br>walk_d: 3행 6프레임 10fps<br>walk_u: 4행 6프레임 10fps<br>walk_s: 5행 6프레임 10fps<br>atk_d: 6행 4프레임 14fps 1회<br>atk_u: 7행 4프레임 14fps 1회<br>atk_s: 8행 4프레임 14fps 1회<br>skill: 9행 5프레임 14fps 1회<br>dash: 10행 3프레임 14fps<br>hurt: 11행 2프레임 10fps 1회<br>death: 12행 6프레임 8fps 1회 | 외부 일반 시트 적용 (576×1248). |
| `hero_t` | `assets/external/hero_awaken_sheet.png` | 귀왕 「귀신의 해방」 상태. hero_sheet.png와 같은 행·프레임 배열. 붉은 문양·불꽃 머리 포함, 오라는 그리지 않음(게임이 따로 그림). | hero와 같음 | 외부 해방 시트 적용 (576×1248). |
| `hero_legend` | `assets/external/hero_gauntlet_legend.png` | (선택) 전설 건틀릿을 낀 손 부분만 덮어 그리는 오버레이 시트. hero_sheet와 같은 배열. | 단일 이미지 | 제공된 두 외부 시트의 손 영역에 빌드별 색을 합성한다. 임시 아틀라스는 기존 L 프레임을 사용한다. |

## 몬스터

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `wolf` | `assets/external/mon_wolf.png` | 늑대 계열 공용(들개·타락한 늑대·그림자 늑대·우두머리는 크기와 색조로 구분). 오른쪽을 보는 방향, 프레임 64×48, 기준점(32,44). | 64×48, 기준점 (32, 44)<br>idle: 0행 4프레임 5fps<br>run: 1행 6프레임 12fps<br>bite: 2행 4프레임 12fps 1회<br>hurt: 3행 2프레임 10fps 1회<br>death: 4행 5프레임 10fps 1회 | 현재: 대기1·달리기2·피격1 프레임. |
| `boss.fenri` | `assets/external/boss_fenri.png` | 늑대왕 펜리 전용 시트. 오른쪽을 보는 방향, 프레임 160×112, 기준점(80,104). 일반 늑대보다 2배 이상 큰 체구, 갈기와 흉터. | 160×112, 기준점 (80, 104)<br>idle: 0행 4프레임 5fps<br>run: 1행 6프레임 12fps<br>bite: 2행 5프레임 14fps 1회<br>charge: 3행 4프레임 14fps<br>roar: 4행 5프레임 10fps 1회<br>enrage: 5행 4프레임 8fps<br>hurt: 6행 2프레임 10fps 1회<br>death: 7행 8프레임 8fps 1회 | **✅ 외부 이미지 적용됨** (1280×896) |
| `boss.fenri_enrage` | `assets/external/boss_fenri_enrage.png` | 펜리 광폭화 전용 시트. boss_fenri.png와 같은 행·프레임·기준점·fps. 광폭 중에만 쓰이고, 절대적인 위압으로 광폭이 해제되면 일반 시트로 돌아감. 변신 순간(enrage 행)은 일반 시트에서 재생. | boss.fenri와 같음 | **✅ 외부 이미지 적용됨** (1280×896) |

## 원화

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `art.gwiwang` | `assets/portraits/gwiwang_full.jpg` | 귀왕 전신 원화 (캐릭터 선택·장비창). 세로 3:4 이상 권장, 최소 600×800. | 단일 이미지 | 사용자 제공 원화. |

## 초상

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `portrait.hero_n` | `assets/external/portrait_hero_n.png` | HUD 초상 (일반). 32×32 또는 64×64 픽셀아트, 투명 배경. | 단일 이미지 | 현재: 인게임 스프라이트에서 잘라낸 얼굴. (32×32) |
| `portrait.hero_t` | `assets/external/portrait_hero_t.png` | HUD 초상 (해방). 크기 동일. | 단일 이미지 | 현재: 스프라이트 잘라냄. (32×32) |

## NPC

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `npc.chief` | `assets/external/npc_chief.png` | 촌장 에드릭 대화용 상반신 초상. 240×300 권장(세로), 투명 PNG 또는 배경 포함. | 단일 이미지 | 외부 전용 원화 적용 (240×300). |
| `npc.smith` | `assets/external/npc_smith.png` | 대장장이 바르크 대화용 상반신 초상. 240×300 권장(세로), 투명 PNG 또는 배경 포함. | 단일 이미지 | 외부 전용 원화 적용 (240×300). |
| `npc.shop` | `assets/external/npc_shop.png` | 잡화상 리네 대화용 상반신 초상. 240×300 권장(세로), 투명 PNG 또는 배경 포함. | 단일 이미지 | 외부 전용 원화 적용 (240×300). |
| `npc.alch` | `assets/external/npc_alch.png` | 연금술사 세라 대화용 상반신 초상. 240×300 권장(세로), 투명 PNG 또는 배경 포함. | 단일 이미지 | 외부 전용 원화 적용 (240×300). |
| `npc.guild` | `assets/external/npc_guild.png` | 길드 교관 하론 대화용 상반신 초상. 240×300 권장(세로), 투명 PNG 또는 배경 포함. | 단일 이미지 | 외부 전용 원화 적용 (240×300). |

## 실내

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `scene.chief` | `assets/external/interior_chief.png` | 촌장의 집 실내 맵 원본. 704×528, 4:3 비율. | 단일 이미지 | 외부 실내 맵 적용. |
| `scene.smith` | `assets/external/interior_smith.png` | 대장간 실내 맵 원본. 704×528, 4:3 비율. | 단일 이미지 | 외부 실내 맵 적용. |
| `scene.shop` | `assets/external/interior_shop.png` | 잡화점 실내 맵 원본. 704×528, 4:3 비율. | 단일 이미지 | 외부 실내 맵 적용. |
| `scene.alch` | `assets/external/interior_alch.png` | 연금술 공방 실내 맵 원본. 704×528, 4:3 비율. | 단일 이미지 | 외부 실내 맵 적용. |
| `scene.guild` | `assets/external/interior_guild.png` | 모험가 길드 실내 맵 원본. 704×528, 4:3 비율. | 단일 이미지 | 외부 실내 맵 적용. |
| `npc.sprite.<id>` | `assets/external/npc_<id>_sprite.png` | 실내 NPC 전신 투명 PNG. 68×84 권장, 발 기준점은 manifest의 pivot([x,y])으로 지정. ID는 chief, smith, shop, alch, guild. | 1장 | 외부 전신 스프라이트 5종 적용 (68×84). 없으면 임시 실루엣 표시. |
| `scene.title` | `assets/scenes/intro.jpg` | 타이틀 배경 941×1672 (기존 ZIP). | 단일 이미지 | 기존 에셋. |

실내 맵의 배치와 충돌 좌표는 `js/interiors.js`에서 원본의 절반 크기(352×264)를 기준으로 지정한다.

## 스킬 아이콘

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `icon.skill.p_n` | `assets/external/icons/skill_p_n.png` | 강자의 본능 (일반) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.p_t` | `assets/external/icons/skill_p_t.png` | 강자의 본능 (해방) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.q_n` | `assets/external/icons/skill_q_n.png` | 파쇄권 (일반) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.q_t` | `assets/external/icons/skill_q_t.png` | 파쇄권 (해방) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.w_n` | `assets/external/icons/skill_w_n.png` | 귀신보 (일반) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.w_t` | `assets/external/icons/skill_w_t.png` | 귀신보 (해방) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.e_n` | `assets/external/icons/skill_e_n.png` | 절대적인 위압 (일반) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.e_t` | `assets/external/icons/skill_e_t.png` | 절대적인 위압 (해방) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.r_n` | `assets/external/icons/skill_r_n.png` | 귀신의 해방 (일반) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.r_t` | `assets/external/icons/skill_r_t.png` | 귀신의 해방 (해방) 아이콘. 48×48 픽셀아트, 배경 포함(꽉 찬 그림). | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.thousand_q` | `assets/external/icons/skill_thousand_q.png` | 백렬권 (천수나한 파쇄권) 변형 스킬 아이콘 48×48. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.moment_q` | `assets/external/icons/skill_moment_q.png` | 찰나 처형 (찰나의 악귀 파쇄권) 변형 스킬 아이콘 48×48. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.cleave_q` | `assets/external/icons/skill_cleave_q.png` | 붕천 파쇄권 변형 스킬 아이콘 48×48. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.skill.eternal_r` | `assets/external/icons/skill_eternal_r.png` | 영겁의 해방 변형 스킬 아이콘 48×48. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |

## 장비 아이콘

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `icon.equip.weapon` | `assets/external/icons/equip_weapon.png` | 건틀릿 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.equip.head` | `assets/external/icons/equip_head.png` | 머리띠 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.equip.top` | `assets/external/icons/equip_top.png` | 무투복 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.equip.bottom` | `assets/external/icons/equip_bottom.png` | 바지 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.equip.wraps` | `assets/external/icons/equip_wraps.png` | 손싸개 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.equip.shoes` | `assets/external/icons/equip_shoes.png` | 신발 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.equip.neck` | `assets/external/icons/equip_neck.png` | 염주 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.equip.ring` | `assets/external/icons/equip_ring.png` | 반지 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |

## 전설 아이콘

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `icon.equip.legend` | `assets/external/icons/equip_legend_generic.png` | 전설 건틀릿 공용 아이콘(개별 아이콘이 없을 때 대체용) 48×48. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.eternal` | `assets/external/icons/legend_eternal.png` | 영겁의 귀신 건틀릿 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.eternal_s` | `assets/external/icons/legend_eternal_s.png` | 영겁의 염주 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.thousand` | `assets/external/icons/legend_thousand.png` | 천수나한 손싸개 건틀릿 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.thousand_s` | `assets/external/icons/legend_thousand_s.png` | 나한의 반지 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.cleave` | `assets/external/icons/legend_cleave.png` | 붕천파 건틀릿 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.cleave_s` | `assets/external/icons/legend_cleave_s.png` | 붕천의 목걸이 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.moment` | `assets/external/icons/legend_moment.png` | 찰나의 악귀 건틀릿 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.legend.moment_s` | `assets/external/icons/legend_moment_s.png` | 악귀의 반지 전용 아이콘 48×48. 일반 장비와 실루엣·장식이 달라야 함. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |

## 재료·소모품 아이콘

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `icon.mat.iron` | `assets/external/icons/item_iron.png` | 철 조각 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.mat.hide` | `assets/external/icons/item_hide.png` | 늑대 가죽 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.mat.ore` | `assets/external/icons/item_ore.png` | 빛나는 광석 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.mat.ess` | `assets/external/icons/item_ess.png` | 심연의 정수 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.mat.fang` | `assets/external/icons/item_fang.png` | 펜리의 송곳니 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.mat.potion` | `assets/external/icons/item_potion.png` | 회복 물약 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |
| `icon.mat.elixir` | `assets/external/icons/item_elixir.png` | 해방의 영약 아이콘 48×48 픽셀아트, 투명 배경. | 단일 이미지 | **✅ 외부 이미지 적용됨** (48×48) |

## 맵

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `map.town.ground` | `assets/external/map_town_ground.png` | 잿빛 갈대 마을 바닥 전체 그림. 크기는 map.json의 w×h와 같아야 함(1배 픽셀). 조명 포함. | 단일 이미지 | 현재: 절차 생성(임시 아님, 교체 가능). (368×480) |
| `map.town.props` | `assets/external/map_town_props.png` | 잿빛 갈대 마을 오브젝트 아틀라스. map.json의 props 좌표([sx,sy,w,h,x,y,기준y])와 같은 배치로 그려야 함. 건물 항목에는 외부 외관을 찾는 ID가 8번째 값으로 붙는다. | 단일 이미지 | 현재: 절차 생성. 건물 외형은 임시. (512×764) |
| `map.field.ground` | `assets/external/map_field_ground.png` | 풀잎 들판 바닥 전체 그림. 크기는 map.json의 w×h와 같아야 함(1배 픽셀). 조명 포함. | 단일 이미지 | 현재: 절차 생성(임시 아님, 교체 가능). (480×1040) |
| `map.field.props` | `assets/external/map_field_props.png` | 풀잎 들판 오브젝트 아틀라스. map.json의 props 좌표([sx,sy,w,h,x,y,기준y])와 같은 배치로 그려야 함. | 단일 이미지 | 현재: 절차 생성. 건물 외형은 임시. (512×1688) |
| `map.cave.ground` | `assets/external/map_cave_ground.png` | 울음 동굴 바닥 전체 그림. 크기는 map.json의 w×h와 같아야 함(1배 픽셀). 조명 포함. | 단일 이미지 | 현재: 절차 생성(임시 아님, 교체 가능). (320×560) |
| `map.cave.props` | `assets/external/map_cave_props.png` | 울음 동굴 오브젝트 아틀라스. map.json의 props 좌표([sx,sy,w,h,x,y,기준y])와 같은 배치로 그려야 함. | 단일 이미지 | 현재: 절차 생성. 건물 외형은 임시. (512×40) |

## 오브젝트

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `prop.chest` | `assets/external/prop_chest.png` | 보물상자(닫힘) 18×16 이상, 기준점 하단 중앙. | 단일 이미지 | 현재: 절차 생성 임시. (18×16) |
| `prop.chest_open` | `assets/external/prop_chest_open.png` | 보물상자(열림). | 단일 이미지 | 현재: 절차 생성 임시. (18×16) |
| `prop.ore` | `assets/external/prop_ore.png` | 광맥 22×16 이상. | 단일 이미지 | 현재: 절차 생성 임시. (22×16) |

## 건물

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `bld.chief` | `assets/external/bld_chief.png` | 촌장의 집 외관. 약 96×80, 문은 아래 가운데. 투명 PNG. (해당 마을 props 항목의 기존 외관을 대체) | 단일 이미지 | 외부 외관 적용 (96×80). 이미지가 없으면 마을 아틀라스를 사용. |
| `bld.guild` | `assets/external/bld_guild.png` | 모험가 길드 외관. 약 96×80, 문은 아래 가운데. 투명 PNG. (해당 마을 props 항목의 기존 외관을 대체) | 단일 이미지 | 외부 외관 적용 (96×80). 이미지가 없으면 마을 아틀라스를 사용. |
| `bld.smith` | `assets/external/bld_smith.png` | 대장간 외관. 약 96×80, 문은 아래 가운데. 투명 PNG. (해당 마을 props 항목의 기존 외관을 대체) | 단일 이미지 | 외부 외관 적용 (96×80). 이미지가 없으면 마을 아틀라스를 사용. |
| `bld.shop` | `assets/external/bld_shop.png` | 잡화점 외관. 약 96×80, 문은 아래 가운데. 투명 PNG. (해당 마을 props 항목의 기존 외관을 대체) | 단일 이미지 | 외부 외관 적용 (96×80). 이미지가 없으면 마을 아틀라스를 사용. |
| `bld.alch` | `assets/external/bld_alch.png` | 연금술 공방 외관. 약 96×80, 문은 아래 가운데. 투명 PNG. (해당 마을 props 항목의 기존 외관을 대체) | 단일 이미지 | 외부 외관 적용 (96×80). 이미지가 없으면 마을 아틀라스를 사용. |

## 이펙트

| 키 | 넣을 파일 | 규격 | 프레임 배열 | 현재 |
|---|---|---|---|---|
| `fx.hit` | `assets/external/fx_hit.png` | 타격 섬광 5프레임 32×32. | 32×32, 기준점 (16, 16)<br>play: 0행 5프레임 24fps 1회 | 현재: 코드로 그리는 픽셀 이펙트. |
| `fx.shockwave` | `assets/external/fx_shockwave.png` | 지면 충격파 6프레임 64×32. | 64×32, 기준점 (32, 16)<br>play: 0행 6프레임 20fps 1회 | 현재: 코드로 그림. |

## 철혈 교체 에셋

현재 일반·각성 시트와 원화·초상·아이콘 27종은 외부 파일을 사용한다. 임시 그래픽은 파일이 없을 때 사용한다. `js/iron-art.js`의 프레임별 마스크는 현재 시트의 무기 위치와 잘린 내장 검기에 맞춰져 있다. 시트를 교체할 때 해당 위치도 함께 확인한다.

| manifest 키 | 교체 파일 | 규격 |
|---|---|---|
| `hero.ironblood` | `assets/external/ironblood_sheet.png` | 투명 576×1248 PNG. 96×96 프레임, 6열×13행, 발 기준점 (48,90). `hero`의 행·프레임 순서와 동일. 측면은 오른쪽을 향하고 왼쪽은 좌우 반전. |
| `hero.ironblood_t` | `assets/external/ironblood_awaken_sheet.png` | 일반 시트와 같은 규격. 성기사 상태의 갑옷과 대검을 포함. |
| `art.ironblood` | `assets/external/ironblood_full.png` | 캐릭터 선택·정보창용 전신 원화. 세로형 600×800 이상 권장. |
| `portrait.ironblood_n`, `portrait.ironblood_t` | `assets/external/ironblood_portrait_n.png`, `assets/external/ironblood_portrait_t.png` | 일반·각성 HUD 초상. 정사각형 128×128 이상 권장. |
| `icon.skill.ironblood.<키>_<상태>` | `assets/external/icons/ironblood_<키>_<상태>.png` | 투명 48×48 PNG. 키는 `p`, `a`, `q`, `w`, `e`, `r`, 상태는 일반 `n`과 각성 `t`. |
| `icon.equip.ironblood.greatsword`, `icon.equip.ironblood.plate` | `assets/external/icons/ironblood_greatsword.png`, `assets/external/icons/ironblood_plate.png` | 투명 48×48 PNG. 대검, 판금갑옷. |
| `icon.legend.<빌드>`, `icon.legend.<빌드>_s` | `assets/external/icons/ironblood_<빌드>.png`, `assets/external/icons/ironblood_<빌드>_s.png` | 투명 48×48 PNG. `holy_sword`, `sword_judgment`, `immortal_guard`, `doomsday` 각각 핵심 대검과 세트 장신구. |

## 아르카 교체 에셋

임시 로브 스프라이트와 마법 효과는 `js/arca-art.js`에서 그린다. 외부 파일이 있으면 manifest로 교체하며 피해·충돌 판정은 `js/arca-combat.js`에서 처리한다.

| manifest 키 | 교체 파일 | 규격 |
|---|---|---|
| `hero.arca`, `hero.arca_t` | `assets/external/arca_sheet.png`, `assets/external/arca_awaken_sheet.png` | 투명 576×1248 PNG, 96×96 프레임, 6열×13행, 기준점 (48,90). `hero`와 같은 행 순서. 측면은 오른쪽 기준. |
| `art.arca` | `assets/external/arca_full.png` | 캐릭터 선택·정보창 전신 원화. 세로 3:4, 최소 600×800 권장. |
| `portrait.arca_n`, `portrait.arca_t` | `assets/external/arca_portrait_n.png`, `assets/external/arca_portrait_t.png` | 일반·초월 HUD 초상. 정사각형 128×128 이상 권장. |
| `icon.skill.arca.<키>_<상태>` | `assets/external/icons/arca_<키>_<상태>.png` | 투명 48×48. 키는 `p`, `a`, `q`, `w`, `e`, `r`, 상태는 `n`·`t`. |
| `icon.equip.arca.staff`, `icon.equip.arca.robe` | `assets/external/icons/arca_staff.png`, `assets/external/icons/arca_robe.png` | 마력 지팡이와 로브, 투명 48×48. |
| `icon.legend.<빌드>`, `icon.legend.<빌드>_s` | `assets/external/icons/arca_<빌드>.png`, `assets/external/icons/arca_<빌드>_s.png` | 투명 48×48. `event_horizon`, `infinite_tome`, `time_sovereign`, `starfall`의 핵심 무기와 세트 장신구. |

## 흑영 교체 에셋 (HD-2D v4.0)

내부 직업 ID와 manifest 키는 `heukyeong`으로, 첨부 파일명은 `shadow_*`로 유지한다.

| manifest 키 | 파일 | 규격 |
|---|---|---|
| `hero.heukyeong`, `hero.heukyeong_t` | `assets/external/shadow_sheet.png`, `shadow_awaken_sheet.png` | 투명 576×1248, 96×96 프레임, 6열×13행, 기준점 (48,90). 오른쪽 측면을 좌우 반전해 왼쪽으로 사용. 시트당 58개 유효 프레임. |
| `art.heukyeong`, `portrait.heukyeong_n`, `portrait.heukyeong_t` | `assets/external/shadow_full.png`, `shadow_portrait_n.png`, `shadow_portrait_t.png` | 전신 720×960, 초상 256×256. |
| `icon.skill.heukyeong.<키>_<상태>` | `assets/external/icons/shadow_<키>_<상태>.png` | 투명 48×48. `p/a/q/w/e/r` × `n/t`. |
| `icon.equip.heukyeong.daggers`, `icon.equip.heukyeong.armor` | `assets/external/icons/shadow_daggers.png`, `shadow_armor.png` | 투명 48×48. |
| `icon.legend.<빌드>`, `icon.legend.<빌드>_s` | `assets/external/icons/shadow_<빌드>.png`, `shadow_<빌드>_s.png` | 투명 48×48. `endless_night`, `phantom_blades`, `moon_execution`, `shadow_domain`의 무기와 세트 장신구. |

첨부 흑영 세트 장신구 아이콘 4종은 각성 스킬 초상과 파일 내용이 동일하다. 원본 파일과 개별 키를 보존했다.

| 장신구 아이콘 | 내용이 동일한 스킬 아이콘 |
|---|---|
| `shadow_endless_night_s.png` | `shadow_e_t.png` |
| `shadow_phantom_blades_s.png` | `shadow_q_t.png` |
| `shadow_moon_execution_s.png` | `shadow_p_t.png` |
| `shadow_shadow_domain_s.png` | `shadow_r_t.png` |
