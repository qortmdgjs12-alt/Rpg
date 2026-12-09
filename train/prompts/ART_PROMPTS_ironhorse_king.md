# 철마왕 아트 프롬프트 (사용자 실행용 — 나노바나나·AI 영상 툴에 그대로 붙여 넣기)

상태: 시험값. 기준 이미지는 **확정된 철마왕 시안(R1: 얼음 결정이 돋은 강철 갑옷 증기 고릴라)** 한 장. 아래 모든 이미지 프롬프트에 **그 시안 이미지를 참조로 첨부**한다.
영어로 쓴 이유: 이미지·영상 모델은 영어 프롬프트가 더 안정적이다. 한국어 요약은 각 항목 위에 적었다.

## A. 프레임 시트 (나노바나나, 이미지 생성)

### 공통 규격 (프롬프트에 이미 들어 있음)
- 시트 1장 = **4열 × 4행 = 16프레임**, 한 칸 정사각(권장 출력 2048×2048, 칸 512×512). 시트는 **2장**(A: 이동·연출·피격, B: 공격).
- 배경은 **완전 단색 마젠타 `#FF00FF`**(보스에 마젠타가 없어서 나중에 배경 제거가 쉽다). 그림자·바닥·빛 번짐 없음.
- 모든 프레임: 정면(카메라가 위에서 약 43° 내려다보는 시점), **발 위치(바닥선)가 모든 칸에서 칸 아래에서 12% 지점**, 몸은 칸 가운데, 크기 일정.
- 증기는 반투명이 아니라 **불투명 픽셀 덩어리**로 그린다(배경 제거 때 번지지 않게).
- 한 번에 안 맞으면 **행 단위(4칸)로 나눠서 4번** 생성하고 맨 앞의 "캐릭터 고정 문단"을 매번 붙인다. 일관성은 행 단위가 훨씬 좋다.

### A-0. 캐릭터 고정 문단 (모든 프롬프트 맨 앞에 붙임)
```
Use the attached image as the exact character reference. Keep the SAME character in every frame:
a colossal armored gorilla boss named "Iron Horse King" — thick riveted dark-steel plate armor with leather straps,
a brass pressure gauge on the chest, a steam chimney on the left shoulder, brass pistons on both forearms,
a steel helmet with an open front, pale-blue frost-covered skin and fur, jagged pale ice crystals growing from the back,
shoulders and forearms, glowing icy-blue eyes, heavy clawed hands, steel greaves. Same proportions, same colors,
same armor design, same pixel density and outline style in every frame.
Art style: high-detail HD pixel art sprite, crisp dark outlines, limited cool palette (steel gray, ice blue, brass
accents), minimal dithering, no blur, no anti-aliased glow, readable silhouette. Fantasy steampunk, dark and grounded.
```

### A-1. 시트 A — 이동·연출·피격 (프레임 16개)
```
[paste A-0 first]
Create a sprite sheet: exactly 4 columns x 4 rows of equal square cells, on a perfectly flat solid magenta (#FF00FF)
background, no grid lines, no text, no labels, no cell borders, no shadows. The character faces the viewer, seen from a
slightly elevated front view (camera looking down about 43 degrees). The feet touch the same baseline in every cell
(about 12% above the cell bottom), character centered horizontally, same scale in every cell, about 12% empty margin.
Row 1 (idle loop, 4 frames): standing menacingly, subtle breathing; frame 2 a small puff of opaque gray steam from the
shoulder chimney; frame 3 the chest gauge needle swings slightly up; frame 4 returns to frame 1 pose.
Row 2 (arrival, 4 frames): 1) crouching low on all fours, arms planted, ready to pounce; 2) mid-air leaping pose with
arms raised overhead, legs tucked, ice shards trailing; 3) crash-landing impact, knees bent, arms spread wide, small
broken planks and ice chips around the feet; 4) rising halfway from a crouch, one fist on the ground, steam leaking from
the chimney.
Row 3 (reactions, 4 frames): 1) hit reaction, body jerked back, head turned; 2) hit reaction recoil returning;
3) staggered kneeling on one knee, head low, chest gauge needle in the red, steam venting from the gauge; 4) kneeling,
steam bursting out of the chest gauge.
Row 4 (phase change and defeat, 4 frames): 1) roaring, arms spread wide, chest forward, chimney blasting a big opaque steam
plume; 2) roaring with ice crystals on the back bursting outward; 3) defeated, collapsing forward onto one knee, armor
cracked, steam fading; 4) fully collapsed on the ground, armor cracked, ice crystals dull.
```

### A-2. 시트 B — 공격 (프레임 16개)
```
[paste A-0 first]
Create a sprite sheet: exactly 4 columns x 4 rows of equal square cells, on a perfectly flat solid magenta (#FF00FF)
background, no grid lines, no text, no labels, no shadows. Same camera, scale, baseline (feet about 12% above the cell
bottom) and centering as the idle sheet. Each row is one attack, 4 frames left to right:
Row 1 "Knuckle Slam": 1) both fists raised high overhead, body arched back; 2) peak hold, arms trembling, steam
from the forearm pistons; 3) both fists slammed into the ground, ice shards and steam bursting outward in a ring (opaque pixel
shards); 4) recovering, slowly lifting fists, hunched.
Row 2 "Steam Sweep": 1) pulling the right arm far back, chimney venting; 2) wide horizontal sweeping swing of the arm,
steam trail as a solid pixel arc; 3) end of the sweep with the arm fully extended to the side, body twisted;
4) recovering, arm lowering, panting steam.
Row 3 "Ice Charge": 1) leaning low and forward, shoulders lowered, ice crystals on the shoulders pointing ahead, steam
puffing from the chimney; 2) charging toward the viewer, running pose with ice shards trailing; 3) charging, other leg
forward, body low; 4) skidding to a stop, arms out, ice and snow kicked up.
Row 4 "Shard Burst": 1) crouching and gathering energy, ice crystals on the back glowing; 2) peak charge, body shaking,
crystals fully extended; 3) bursting — arms thrown wide, ice shards exploding outward in a circle; 4) recovering,
shoulders heaving, shards fading.
```

### 후처리 (제가 합니다)
- 시트를 받으면 알려 주세요. 칸 분할·마젠타 제거·발 위치 정렬·알파 검수 도구를 `train/tools/`에 만들고(WP-6) 엔진에 연결합니다.
- 프레임 순서(위 번호)가 곧 애니메이션 순서입니다. 컷신이 쓰는 이름은 `crouch`, `leap`, `rise`, `stand_idle`이며 시트 A 행 1·2에 해당합니다.

---

## B. 10초 컷신 영상 (AI 영상 툴)

용도: ① **전체 10초본**은 분위기·움직임 참고용, ② **s3 단독본(약 2.3초)** 은 실제로 `videoRef`로 쓰는 구간(지붕 도약·파괴). 영상이 없어도 실시간 렌더로 대체되니 막히지 않는다.
참조 이미지: 철마왕 시안(R1)과, 가능하면 열차 키 비주얼(객차 단면 디오라마 이미지)을 같이 첨부.

### B-1. 전체 10초 (한 컷처럼 이어지는 시네마틱)
```
Cinematic 10-second sequence, dark fantasy steampunk, HD-2D look: pixel-art characters in a real 3D night scene with
tilt-shift depth of field, falling snow, subtle film grain, moody teal moonlight outside and warm amber lamplight inside.
Use the attached images for the boss design (an armored ice-crystal gorilla with a steam chimney and brass chest gauge)
and the train carriage look. Letterbox (cinematic bars) fade in at the start.
0.0-1.8s: Inside a wood-paneled night-train carriage, the camera glides from a high diorama-like side view to a
third-person view just behind a young swordsman in a brown coat with a scarf. At 0.7s the whole carriage begins to shake,
lamps swing, dust sifts down.
1.8-4.5s: The camera slides toward a frosted arched window. Outside, a snowy pine forest in moonlight; far ahead on the roof of
the train a huge armored ice gorilla crouches, steam rising from its shoulder chimney.
4.5-6.3s: Cut to a wide side view outside the train: the gorilla leaps in a high arc across the night sky and crashes down
onto the carriage roof.
6.3-6.8s: Impact — a white flash, roof planks and snow explode, dust and steam fill the frame.
6.8-7.35s: brief black.
7.35-10.0s: Low angle inside the wrecked carriage, dust and steam drifting; the gorilla rises slowly from a crouch and
stands facing the swordsman, chimney bursting steam at 9.0s, icy-blue eyes glowing. Hold the standoff.
No text, no subtitles, no logos, no red mane, no golden eyes, no fists-only brawler design. Smooth continuous motion,
readable silhouettes, grounded and heavy, no cartoon style.
```

### B-2. s3 단독 (실제 사용 구간, 약 2.3초, 외부 와이드만)
```
2.3-second cinematic shot, dark fantasy steampunk, HD-2D look (pixel-art character in a real 3D night scene, tilt-shift,
falling snow). Exterior wide side view of a green-and-brass night train rushing through a snowy pine forest under teal moonlight.
A huge armored ice-crystal gorilla (use the attached design: steel plate armor, brass chest gauge, steam chimney on the
shoulder, glowing icy-blue eyes) leaps from the roof far ahead in a high arc and crashes onto the roof of the nearest
carriage. At the end of the shot: a bright white flash, roof planks and snow exploding outward, dust and steam
filling the frame. Camera: steady wide side shot that follows the leap and slightly pushes in at impact.
Show ONLY the train exterior — no interior visible. No text, no logos, no red mane, no golden eyes. Heavy, grounded
motion, readable silhouette.
```
- 영상 길이 옵션이 5초 이상이면 B-2는 "앞뒤 여유 포함 5초"로 만들고 가운데 2.3초만 쓴다.
- 만들어지면 `train/` 아래에 두고 경로를 알려 주세요. 제가 `videoRef`로 연결합니다.

---

## C. 콘티 요약 (원본: `train/specs/BOSS_IRONHORSE_KING_INTRO_STORYBOARD.md`)

| 샷 | 시간 | 화면 | 사건 |
| --- | --- | --- | --- |
| s1 | 0–1.8초 | 스토리 객차 내부. 0.5초에 디오라마 구도 → 주인공 뒤 3인칭 | 레터박스 열림, 0.7초부터 객차 진동 |
| s2 | 1.8–4.5초 | 창가로 이동, 창밖 설원, 멀리 지붕 위 철마왕 | 4.5초 철마왕 등장(웅크림), 굴뚝 증기 |
| s3 | 4.5–6.8초 | 객차 밖 측면 와이드 | 5.45초 도약, **6.3초 지붕 파괴**·섬광·진동·먼지 |
| s4 | 6.8–7.35초 | 암전 | 객차 교체(보스 객차 로드) |
| s5 | 7.35–10초 | 보스 객차 내부 낮은 시점 | 먼지 속에서 일어나 대치, 9.0초 증기 폭발, 9.25초 이름·체력바 |
