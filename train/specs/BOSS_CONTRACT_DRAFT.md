# BOSS_CONTRACT_DRAFT — 교체 가능 보스 데이터 계약 (`BossSpec`, `CutsceneTrack`) 초안

상태: **스키마 총괄 확정(§0), 본문 필드는 §0 기준으로 읽는다. 구현 미착수.** 기준 커밋 `503e1ee`. 대상: Codex(스키마·시뮬·로더), Antigravity(보스 시각·컷신 연출), ChatGPT·새 총괄(값·보스 기획), 검수 Claude Code.
근거: [PROJECT_BIBLE](../../docs/train/PROJECT_BIBLE.md) §3·§4·§9, [CONTRACTS](../../docs/train/CONTRACTS.md) §1(`ArenaSpec`, `RenderEvents`)·§3.

## 0. 총괄 확정 델타 (2026-12-09) — 아래가 본문과 다르면 이 절이 우선

| 항목 | 확정 |
| --- | --- |
| 시간 | 외부 JSON 정수 `ms`. 시뮬 초기화 시 `Math.max(1, Math.round(ms / (DT * 1000)))` 틱 |
| ID | 더미 보스 `placeholder_boss`, `schemaVersion: 1`. `body.{hurtbox, pushbox, visual, hp}`, `attacks[]`는 참조형, `phases[].attackPool[]`, `opening`, `stagger` |
| 상태 머신 | `idle → windup → active → opening/recovery → groggy → phaseEntry → defeated` |
| 동일 프레임 우선순위 | 사망 > 페이즈 전환 > 그로기 |
| 이벤트 | `snake_case` 통일: `boss_phase`, `boss_stagger`, `boss_groggy_start`, `boss_groggy_end`, `boss_defeated` |
| `tele` | `train/` 전용 미터 직접 전달: `{ id, x, z, shape: 'circle'\|'rect'\|'cone'\|'ring', params, durMs, progress: 'fill'\|'wipe'\|'ring', unit: 'm' }` (§3.4의 px 변환 문장은 이 행으로 대체) |
| 컷신 재생기 | `train/js/sim/cutscene.js`, DOM·Three.js 독립. 정상 종료 = 스킵 시 `endState` 1회 핸드오프 동치 |
| 구현 상태 | **WP-2 구현(2026-12-09)**: `train/js/sim/{boss-spec,boss,cutscene,boss-encounter}.js`, 테스트 `train/tests/boss.mjs`. 게임(`lounge.js`·렌더·HUD)에는 **아직 연결되지 않음**. 구현 중 추가된 사양은 아래 "WP-2 추가 사양" 참고 |
| 보스 콘셉트 | **콘셉트 확정(2026-12-09, 사용자): 시안 R1 — 얼음 결정이 돋은 강철 갑옷 증기 고릴라.** 이름 **철마왕**(`ironhorse_king`), 패턴 4종·페이즈 3단 승인(수치는 시험값): `train/specs/boss/ironhorse_king.json`, 설계 `BOSS_IRONHORSE_KING_DESIGN.md`. 테스트 픽스처 `placeholder_boss`는 R3 규칙대로 유지한다. 귀왕·`ch1_boss_fist`는 폐기. 이 계약 본문에는 외형을 쓰지 않는다(보스별 데이터는 JSON에 둔다) |

### WP-2 추가 사양 (구현 중 확정, 2026-12-09)

| 항목 | 확정 |
| --- | --- |
| 시간 변환 | 길이(`durationMs`)는 `max(1, round(ms/16.667))`, **오프셋(`startMs`·`tMs`)은 0 허용** `max(0, round(...))` — 0 ms 이벤트가 첫 틱에 발사되어야 하므로 |
| `lockAtMs` (공격, 선택) | `lockOn: "untilActive"`인 공격이 영웅 추적을 멈추는 시각. 기본값은 windup 끝. 돌진처럼 활성 첫 틱 속도가 큰 공격에서 **추적을 일찍 끊어 회피 시간을 준다**. `철마왕`의 `ice_charge`는 500 ms |
| `ai` (보스, 선택) | `{ walkSpeed, preferredDist }` — idle 중 영웅에게 접근하는 속도(m/s)와 선호 거리(m). 기본 2.4 / 3.2 (시험값) |
| `tele` 추가 필드 | `ang`(바라보는 방향, 라디안, `atan2(dz,dx)`), `follows`(true면 `tele_update {id, ang}`가 `lockAt`까지 매 틱 온다), `attackId`, `bossId` |
| 추가 이벤트 | `boss_attack_start {bossId, attackId}`, `boss_attack_end {…, reason: complete\|parried\|groggy\|phase\|defeat}`, `boss_opening_start/end`, `boss_parried`, `boss_hit_hero {damage, knockback, dx, dz}`, `boss_damaged {amount, hp, maxHp, mult}`, `boss_blocked`(돌진이 벽에 막힘 — 남은 판정 취소), `cutscene_start/cue/end`, `encounter_handoff {endState}` |
| 패링 | 패링 가능한 판정이 닿는 첫 틱에 영웅이 `parrying`이면 공격은 즉시 빈틈(`onParry.openingMs` 또는 기본 빈틈)으로 넘어가고 그로기 게이지 `onParry.staggerDamage`가 오른다. 영웅 무적(`invulnerable`)이면 판정은 건너뛰고 창이 끝날 때까지 계속 검사한다 |
| 피해 배율 | 빈틈 `damageMult` × 그로기 `groggy.damageMult` × 페이즈 `vulnerability.damageMult` (겹치지 않음: 그로기 진입 시 공격·빈틈 취소) |
| 페이즈 | 한 번에 한 단계씩 전환(큰 피해로 p1→p3 직행 금지: p2 진입 후 즉시 p3 판정). 전환·사망 중에는 피해·게이지 면역 |
| 컷신 인계 | 컷신 중 보스는 `dormant`(행동·피해 없음). `cutscene_end`(스킵 포함)가 `endState`를 한 번만 넘기고 보스가 `endState.invulnerableMs`만큼 무적으로 활성화된다. 스킵과 정상 종료의 `endState`·`finalSample`·이후 보스 이벤트열은 동일 |
| `rigProfiles` (컷신, 선택) | rig 이름 → 게임플레이 카메라 프로파일(`{mode, pitchDeg}`). 컷신 마지막 rig가 `endState.camera` 프로파일과 같은지 테스트로 검증 |

## 1. 원칙과 범위

- **기존 '귀왕' 보스 콘셉트는 공식 폐기되었다.** 새 보스는 총괄+사용자가 백지에서 설계한다. 이 계약은 **어떤 보스가 오더라도** 데이터만 갈아 끼우면 동작하도록 **보스 외형·이름·서사·구체 수치에 종속되지 않는** 구조만 정의한다. 폐기된 설정(`ch1_boss_fist`, 귀왕, 황금 눈, 철권 등)을 이 문서·스키마·코드에 쓰지 않는다.
- **확정 전까지 쓰는 것은 교체 가능한 더미 `placeholder_boss`뿐이다**(§6). 필드 이름·구조는 새 총괄 승인 전 **코드에 고정하지 않는다**(REQUESTS REQ-005). 이 문서는 검토용 초안이다.
- **모든 수치는 시험값**이다. 전투 수치(피해량·HP·예고 시간·빈틈 길이)의 값은 ChatGPT·새 총괄 소유이며 이 문서의 숫자는 **형식 설명용 예시**다.
- 단위: 거리 **m**(CONTRACTS §1 `ArenaSpec`: 패턴 거리는 m), 시간 **ms**(시뮬은 `DT=1/60`로 양자화: `frames = round(ms / 16.667)`), 각도 도. 시뮬 좌표 변환 `1 m = 34 px`.
- 시뮬(`train/js/sim`)은 DOM·Three.js와 독립. 보스는 **데이터 구동**: 새 보스 = 새 JSON + 시각 에셋 매핑 + 컷신 트랙. 엔진 코드 변경 0이 합격 기준이다(§6.4).
- 시각 효과가 게임 로직을 바꾸지 않는다. 보스의 시각 스케일은 이동·피해·충돌·히트박스를 바꾸지 않는다(`body.visual.scale` ≠ `body.hurtbox`).
- 난수는 시드 고정 RNG만(`Math.random` 금지) — 같은 시드·같은 입력이면 같은 전투 상태(캡처·테스트 재현성).
- 범위 밖: 보스 이름·외형·서사·대사, 구체 패턴 설계, 보상, 일반 몬스터(별도 `MonsterSpec`).

## 2. `BossSpec` 구조 (JSON, 필드 초안)

```
BossSpec {
  schemaVersion: 1,
  id: string,                    // 임시: "placeholder_boss". 확정 후 새 ID
  displayName: string,           // 표시명은 이 한 곳만. 임시: "임시 보스"
  arena: ArenaRef | ArenaSpec,   // CONTRACTS #6: size{l,w} m, obstacles[], spawns[]. 14/16/18 m 정사각 비교(BIBLE §4)
  body: {
    hurtbox: { shape: "circle"|"capsule", radius: m, length?: m },   // 피격 판정(시각과 독립)
    pushbox: { radius: m },                                          // 이동·충돌
    visual: { assetRef: string, scale: number, pivot: "feet" },      // 시각 전용. 스프라이트/3D/더미 모두 assetRef 하나
    hp: number, poise?: number
  },
  stagger: StaggerSpec,          // §4.1
  phases: Phase[],               // §3.1, 1개 이상
  attacks: Attack[],             // §3.2, 페이즈가 id로 참조
  cutscenes: { intro?: trackId, phaseChange?: { [phaseId]: trackId }, defeat?: trackId },  // §5
  rng: { seed: number },
  tags?: string[]
}
```

## 3. 페이즈·공격·예고·빈틈

### 3.1 `Phase`

```
Phase {
  id: string,
  enter: { hpBelow?: 0..1, afterMs?: number, event?: string },   // 하나 이상. 첫 페이즈는 생략
  entry: { invulnerableMs: number, cutscene?: trackId, resetStagger?: boolean },
  attackPool: [{ attackId, weight, conditions?: { distMin?: m, distMax?: m, afterAttack?: id, notAfter?: id } }],
  pacing: { idleMs: [min,max], speedMult: number, cooldownMult: number },
  vulnerability?: { damageMult: number }
}
```

- 페이즈 전환 중에는 `entry.invulnerableMs` 동안 무적(시험값), 전환 연출은 `CutsceneTrack`(선택). 무적·해제 시점은 시뮬 이벤트(`boss_phase`, §4.2)로 뷰에 전달한다. 무적을 시각 효과가 결정하지 않는다.
- `enter.hpBelow`는 데이터이며 50% 같은 값은 새 보스 설계가 정한다(이 문서는 값을 정하지 않는다).

### 3.2 `Attack` (예고 → 판정 → 빈틈)

```
Attack {
  id: string,
  kind: "melee"|"dash"|"aoe"|"projectile"|"summon"|"custom",
  telegraph: Telegraph | null,          // null이면 reason 필수(검증 §4.3)
  timeline: { windupMs, activeMs, recoveryMs },   // windup = 예고 시간 포함 가능(telegraph.durationMs ≤ windupMs)
  hits: [{ startMs, endMs, shape: Shape, offset: {x,z}, damage: number, knockback: m, 
           parryable: bool, blockable: bool, dodgeable: bool, onParry?: { staggerDamage: number, openingMs?: number } }],
  movement?: [{ startMs, endMs, curve: "linear"|"easeOut"|"easeIn", dist: m, dir: "toTarget"|"fixed"|"away", trackTarget?: "none"|"windupStart"|"windupEnd" }],
  opening: { startMs, durationMs, damageMult: number, staggerDamageMult: number },   // 빈틈(§3.3)
  cooldownMs: number,
  lockOn: "none"|"atStart"|"untilActive",
  fx?: { cue: string }                  // 시각·오디오 큐 이름만. 로직 영향 없음
}
```

### 3.3 빈틈(opening) 규칙

- 모든 공격은 `opening`을 가진다: 공격 후 플레이어가 안전하게 반격할 수 있는 창. `opening.startMs ≥ timeline.windupMs + activeMs`(활성 판정이 끝난 뒤)여야 한다.
- 빈틈 동안 `damageMult`/`staggerDamageMult`가 적용된다(예: 1.0 이상). 값은 ChatGPT가 정한다.
- 패링 성공(`onParry`)은 기본 빈틈을 연장하거나 그로기 게이지를 올릴 수 있다. 플레이어 패링 판정 로직(`ironblood` 승계)은 Codex 소유이며 공격은 `parryable`·`onParry`만 선언한다.
- 방어 불가·회피 불가 공격(`blockable:false`/`dodgeable:false`)은 **둘 다 false일 수 없다**(검증 §4.3).

### 3.4 `Telegraph`

```
Telegraph {
  shape: "circle"|"rect"|"cone"|"ring",
  params: { radius?: m, length?: m, width?: m, angleDeg?: number, innerRadius?: m },
  anchor: "boss"|"target"|"fixed",     // 예고 위치 기준
  offset?: {x,z}, 
  durationMs: number,                  // 시험값, ChatGPT 소유
  progress: "fill"|"wipe"|"ring",      // 시간은 색이 아니라 형태(COMBAT_CAR_SPEC §5.1 ④)
  followsBoss?: bool
}
```

- 시각 규칙(대비·발광 테두리·형태 코딩)은 `COMBAT_CAR_SPEC.md` §5를 그대로 승계한다. **바닥색과 무관하게 같은 규약**을 쓴다.
- 시뮬은 기존 `tele` 렌더 이벤트(`hd2d/js/sim.js`의 `emit('tele', { tele })`, 형상 `circle {x,y,r}` / `rect {x,y,ang,len,w}` + `dur`, 단위 px)로 **변환**해 뷰에 전달한다(변환식 `px = m × 34`). `cone`·`ring`은 기존 계약에 없으므로 **신규 형상 요청**(Codex·Antigravity, REQ-005)이다. 이 변환·형상 필드는 구현 전 **미확인**이다.

## 4. 그로기·이벤트·검증

### 4.1 `StaggerSpec` (그로기)

```
StaggerSpec {
  gaugeMax: number, decayPerSec: number, decayDelayMs: number,
  sources: { parry: number, counterInOpening: number, heavy: number, ... },   // 소스별 게이지 증가량(값은 ChatGPT)
  groggy: { durationMs: number, damageMult: number, exitInvulnerableMs: number, gaugeAfter: 0..1 },
  immuneWhile?: ("windup"|"active"|"phaseEntry")[]
}
```

- 게이지가 `gaugeMax`에 도달하면 진행 중인 공격이 취소되고 그로기. 그로기 중에는 `damageMult`가 적용되고 종료 시 `exitInvulnerableMs` 동안 짧은 무적(연타 방지, 시험값). 페이즈 전환 중엔 `immuneWhile`로 면역 가능.
- 그로기·페이즈 전환·사망이 겹칠 때 우선순위: 사망 > 페이즈 전환 > 그로기. 같은 프레임에 둘 이상이면 이 순서로 처리(검증 테스트 항목).

### 4.2 이벤트 (sim → view, `RenderEvents` 확장 제안)

기존 이벤트(`hit`, `parry`, `heal`, `tele`, `dash`)는 이름·필드를 그대로 쓴다. 보스 전용 신규 이벤트 후보(이름은 Codex 확정): `boss_attack_start {id, attackId}`, `boss_attack_end`, `boss_phase {from, to, invulnerableMs}`, `boss_stagger {gauge, max}`, `boss_groggy_start {durationMs}`, `boss_groggy_end`, `boss_defeated`, `cutscene_start {trackId}`, `cutscene_end {trackId, skipped}`. **신규 이벤트 목록은 미확정**이며 `Telegraph`는 기존 `tele`를 우선 사용한다.

### 4.3 검증 규칙 (정적 린트 제안 — Claude Code가 도구화, 스키마 확정 후)

| # | 규칙 | 심각도 |
| --- | --- | --- |
| V1 | 단위: 거리 m, 시간 ms(≥ 1 프레임 = 16.7 ms의 정수 배로 반올림 가능), 각도 0~360 | 오류 |
| V2 | 모든 `attackId` 참조가 존재, 페이즈마다 `attackPool` 가중치 합 > 0 | 오류 |
| V3 | `telegraph`가 null이면 `reason` 필수, `telegraph.durationMs ≤ timeline.windupMs` | 오류 |
| V4 | 모든 공격이 `opening`을 가지고 `opening.startMs ≥ windupMs + activeMs` | 오류 |
| V5 | `hits[].shape`가 `arena` 범위 안에서 생성 가능(오프셋·길이가 아레나 대각선 이내) | 경고 |
| V6 | `blockable:false && dodgeable:false` 금지(회피 불가 + 방어 불가) | 오류 |
| V7 | 페이즈 `enter` 조건이 서로 모순되지 않음, 마지막 페이즈 이후 `hp ≤ 0`이면 `defeat` | 오류 |
| V8 | `body.visual.scale`이 `hurtbox`·`pushbox`를 바꾸지 않음(별도 필드) | 오류 |
| V9 | 보스 ID·`displayName`에 폐기된 설정 문구 없음(`ch1_boss_fist`, 귀왕 등) | 오류 |
| V10 | 예고 최소 시간·빈틈 최소 길이는 ChatGPT 값 확정 후 하한을 추가(현재 미정) | — |

## 5. `CutsceneTrack` — 보스 등장·전환 연출 계약

컷신은 **보스 외형·서사에 종속되지 않는 시간 구동 데이터**다. 길이·샷 구성·방식(실시간·AI 영상·하이브리드)은 새 보스 확정 후 **샷 단위**로 결정한다(BIBLE §3). 구 보스(귀왕·황금 눈) 전제는 폐기되었지만, **"열차 진동 → 창밖 → 지붕 침입/파괴 → 내부 대치"라는 10초 열차 컷신 구조는 새 보스에서도 유력한 기본 후보**로 총괄이 검토 중이다. 이 계약은 길이·샷을 정하지 않으며, 새 보스 확정 후 그 구조를 `CutsceneTrack` 데이터로 채택·변형할 수 있게 형식만 제공한다.

```
CutsceneTrack {
  schemaVersion: 1,
  id: string,
  durationMs: number,                 // 시험값
  skippable: bool, skipAfterMs?: number,
  inputLock: "full"|"moveOnly"|"none",
  shots: [{ id, startMs, endMs, method: "realtime"|"video"|"hybrid", videoRef?: string, fallback: "realtime"|"fade" }],
  tracks: {
    camera:  [{ tMs, rig?: string, pos?: {x,y,z}, target?: {x,y,z}, fov?: deg, ease?: string, shake?: { amp: m, hz: number } }],
    actors:  [{ tMs, actor: "hero"|"boss"|"car"|"prop:<id>", action: "move"|"anim"|"show"|"hide"|"teleport", params: {...} }],
    fx:      [{ tMs, fxId: string, anchor?: string, params?: {...} }],
    audio:   [{ tMs, cue: string, volume?: number }],
    screen:  [{ tMs, op: "fadeToBlack"|"fadeFromBlack"|"flash"|"letterbox", durationMs: number }],
    text:    [{ tMs, key: string, durationMs: number }]      // 문자열 키만(대사·자막 내용은 content 소유)
  },
  endState: { carId: string, heroPos: {x,z}, heroFacing: number, bossPhase?: string, invulnerableMs?: number, camera: "combat"|"boss"|"explore" },
  reducedMotion?: { replaceTrack: trackId }     // 흔들림·플래시 축소판
}
```

규칙(시험):

1. **시간 구동·결정적**: 트랙은 컷신 시작 후 경과 시간(`tMs`)으로만 평가한다. 실시간 프레임율·렌더 속도에 비종속(고정 스텝).
2. **로직 분리**: 컷신은 게임 상태를 임의로 바꾸지 않는다. 종료 시 `endState`로 **시뮬에 한 번만 핸드오프**한다. 중간에 스킵해도 `endState`로 점프하며 결과가 같다.
3. **가림 규칙 승계**: 보스 등장에서 객차 확장·교체가 있으면 `screen` 트랙의 암전(보스 객차 0.3~0.6 s 허용, BIBLE §3)·증기·카메라 이동 뒤에서만 일어난다. 내부와 외형을 같은 화면에 정면 동시 노출 금지(`COMBAT_CAR_SPEC.md` §3.2 P1~P4 동일).
4. **샷별 폴백**: `method: "video"`인 샷은 `fallback`을 반드시 가진다(영상 실패·미지원 시 실시간 또는 페이드).
5. **카메라**: 좌표는 해당 객차 좌표계(원점 = 내부 바닥 중심, +X 길이, +Z 카메라 쪽, m). 컷신 종료 시 카메라는 `endState.camera` 프로파일로 이징 복귀하거나(≤ 8%/s) 암전 중 스냅(COMBAT_CAR_SPEC §3.1의 총괄 승인 예외와 같은 조건).
6. **접근성**: `reducedMotion` 대체 트랙(흔들림·플래시 제거), `skippable` 기본 true(첫 시청 제외 여부는 총괄 결정).
7. 컷신 도구(타임라인 에디터·실시간 재생기)는 이 계약을 읽기만 한다. 필드 이름은 승인 전 변경될 수 있다.

## 6. 더미 보스 규격 `placeholder_boss`

목적: 새 보스가 확정되기 전에 시뮬·카메라·텔레그래프·그로기·페이즈·컷신 파이프라인을 **검증할 수 있는 교체 가능한 표준 부품**. 외형·이름·서사·패턴 의도 전제 없음. 모든 수치 시험값.

### 6.1 외형

- 시각은 **중립 단색 원통 + 정면 방향 표식**(3D 프리미티브 또는 평면 실루엣). 색은 무채색 계열(예: `#7a7f86`), 질감·디테일 없음. **최종 품질 증거로 쓰지 않는다**(`final:false`, BIBLE §5). 시각 스케일 예시 높이 3.0 m(시험값, 보스 스케일은 새 보스 확정 후 실측).
- 히트박스는 시각과 독립: `hurtbox` 원 반경 0.8 m, `pushbox` 반경 0.9 m(시험값).

### 6.2 구성 예시 (형식 확인용, 값은 시험값·ChatGPT가 대체)

```json
{
  "schemaVersion": 1,
  "id": "placeholder_boss",
  "displayName": "임시 보스",
  "arena": { "size": { "l": 16, "w": 16 }, "obstacles": [], "spawns": [{ "id": "boss", "x": 4, "z": -4 }, { "id": "hero", "x": -6, "z": 4 }] },
  "body": { "hurtbox": { "shape": "circle", "radius": 0.8 }, "pushbox": { "radius": 0.9 },
            "visual": { "assetRef": "placeholder_cylinder", "scale": 1.0, "pivot": "feet" }, "hp": 1000 },
  "stagger": { "gaugeMax": 100, "decayPerSec": 10, "decayDelayMs": 2000,
               "sources": { "parry": 35, "counterInOpening": 10 },
               "groggy": { "durationMs": 3000, "damageMult": 1.5, "exitInvulnerableMs": 500, "gaugeAfter": 0 } },
  "phases": [
    { "id": "p1", "attackPool": [{ "attackId": "slam_circle", "weight": 1 }, { "attackId": "charge_line", "weight": 1 }],
      "pacing": { "idleMs": [800, 1400], "speedMult": 1, "cooldownMult": 1 } },
    { "id": "p2", "enter": { "hpBelow": 0.5 }, "entry": { "invulnerableMs": 1500, "cutscene": "placeholder_phase2" },
      "attackPool": [{ "attackId": "slam_circle", "weight": 1 }, { "attackId": "charge_line", "weight": 1 }, { "attackId": "sweep_cone", "weight": 2 }],
      "pacing": { "idleMs": [600, 1000], "speedMult": 1.15, "cooldownMult": 0.85 } }
  ],
  "attacks": [
    { "id": "slam_circle", "kind": "aoe", "telegraph": { "shape": "circle", "params": { "radius": 3.0 }, "anchor": "boss", "durationMs": 900, "progress": "ring" },
      "timeline": { "windupMs": 900, "activeMs": 150, "recoveryMs": 600 },
      "hits": [{ "startMs": 900, "endMs": 1050, "shape": { "type": "circle", "radius": 3.0 }, "offset": { "x": 0, "z": 0 }, "damage": 10, "knockback": 1.0, "parryable": false, "blockable": true, "dodgeable": true }],
      "opening": { "startMs": 1050, "durationMs": 900, "damageMult": 1.3, "staggerDamageMult": 1.0 }, "cooldownMs": 2500, "lockOn": "atStart" },
    { "id": "charge_line", "kind": "dash", "telegraph": { "shape": "rect", "params": { "length": 8, "width": 1.6 }, "anchor": "boss", "durationMs": 1000, "progress": "wipe" },
      "timeline": { "windupMs": 1000, "activeMs": 450, "recoveryMs": 700 },
      "hits": [{ "startMs": 1000, "endMs": 1450, "shape": { "type": "capsule", "radius": 0.9 }, "offset": { "x": 0, "z": 0 }, "damage": 14, "knockback": 1.5, "parryable": true, "blockable": true, "dodgeable": true, "onParry": { "staggerDamage": 35, "openingMs": 1200 } }],
      "movement": [{ "startMs": 1000, "endMs": 1450, "curve": "easeOut", "dist": 8, "dir": "fixed", "trackTarget": "windupEnd" }],
      "opening": { "startMs": 1450, "durationMs": 1000, "damageMult": 1.3, "staggerDamageMult": 1.0 }, "cooldownMs": 3000, "lockOn": "untilActive" },
    { "id": "sweep_cone", "kind": "melee", "telegraph": { "shape": "cone", "params": { "radius": 4.0, "angleDeg": 90 }, "anchor": "boss", "durationMs": 800, "progress": "fill" },
      "timeline": { "windupMs": 800, "activeMs": 200, "recoveryMs": 500 },
      "hits": [{ "startMs": 800, "endMs": 1000, "shape": { "type": "cone", "radius": 4.0, "angleDeg": 90 }, "offset": { "x": 0, "z": 0 }, "damage": 8, "knockback": 1.0, "parryable": true, "blockable": true, "dodgeable": true, "onParry": { "staggerDamage": 25 } }],
      "opening": { "startMs": 1000, "durationMs": 700, "damageMult": 1.2, "staggerDamageMult": 1.0 }, "cooldownMs": 2000, "lockOn": "atStart" }
  ],
  "cutscenes": { "intro": "placeholder_intro", "phaseChange": { "p2": "placeholder_phase2" } },
  "rng": { "seed": 1 }
}
```

위 예시는 일회성 임시 스크립트로 JSON 파싱과 V2·V3·V4·V6·V9 및 `hits` 종료 ≤ windup+active를 점검해 위반 0건을 확인했다(스크립트는 저장소에 없음). V1·V5·V7·V8은 **미검증**이고 정식 린트 도구는 아직 없다.

### 6.3 더미 컷신 `placeholder_intro` (형식 확인용, 약 3 s 시험값)

- `shots`: 1개(`realtime`). `tracks.screen`: 0 ms 페이드인, 2.4 s 페이드아웃 없음. `tracks.camera`: 보스 아레나 전경에서 보스로 느린 이동(`fov` 유지). `tracks.actors`: `boss show` 한 번. `endState.camera: "boss"`. 목적은 트랙 평가·스킵·`endState` 핸드오프·접근성 대체를 검증하는 것이며 **연출 의도를 담지 않는다.**

### 6.4 교체 합격 기준 (더미 → 새 보스)

| # | 기준 |
| --- | --- |
| R1 | 새 보스는 `BossSpec` JSON + `visual.assetRef` 매핑 + `CutsceneTrack` JSON 추가만으로 동작한다. 엔진·시뮬 코드(`train/js/**`) diff 0 |
| R2 | 코드·테스트·UI 어디에도 `placeholder_boss` 문자열이 하드코딩되지 않는다(데이터·테스트 픽스처 제외). 교체 후 grep으로 확인 |
| R3 | 더미를 삭제해도 빌드·테스트가 통과한다(테스트는 픽스처 BossSpec을 별도로 둔다) |
| R4 | 같은 시드·같은 입력의 시뮬 결과가 교체 전후 구조에서 동일하게 재현된다(보스 데이터만 다름) |
| R5 | 폐기된 설정 문구가 데이터·코드·문서에 새로 생기지 않는다(V9) |

## 7. 미결·요청

- (새 총괄·사용자) 새 보스 전체: 콘셉트·이름·서사·패턴·아레나 규모(14/16/18 m 비교는 `plan/02` §2 계획 승계).
- (Codex) 스키마 필드 검토, 시드 RNG, `cone`·`ring` 신규 텔레그래프 형상 가능 여부, 신규 이벤트 이름 확정, 컷신 재생기(시간 구동) 위치.
- (Antigravity) 텔레그래프 시각(`COMBAT_CAR_SPEC` §5), 컷신 샷 방식 비교(샷 단위), `placeholder_cylinder` 시각.
- (ChatGPT) 전투 수치(HP·예고 시간·빈틈·그로기 게이지), V10 하한 값.
- (Claude Code) 스키마 확정 후 §4.3 린트 도구와 `placeholder_boss` 정합 검사를 `train/tools/review/`에 추가.
