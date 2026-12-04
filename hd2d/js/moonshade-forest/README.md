# 달그림자 숲 게임 연동 모듈

좌표는 GLB와 동일한 미터 단위 `[x, y, z]`다. 기존 HD-2D 논리 픽셀을 사용한다면 통합 지점에서 `maps.js`의 `toW`와 `toL`로 XZ를 변환하고, 반환된 Y를 발 높이로 쓴다. 모듈은 맵이 초기화될 때 한 번 만들어 재사용한다.

## 게임에서 열기

달빛 마을 남문의 사냥터 선택에서 달그림자 숲을 고른다. 숲에 들어온 길을 남쪽으로 따라가면 마을로 돌아온다. 지도에 길과 다리, 개울, 의뢰인이 표시된다. 기존 `moonwood` 저장 키를 사용한다. 기존 지형에서 저장한 캐릭터는 새 숲 입구에서 이어하고, 새 지형에서 저장하면 해당 위치를 복원한다. 바닥에 남긴 아이템은 지형이 바뀔 때 입구로 옮긴다. v2 로딩에 실패하면 기존 숲을 열고 다음 진입 때 다시 시도한다.

v4.8.1에서는 입구와 개울, 고목 공터, 유적, 동굴에 22마리의 몬스터를 배치했다. 사냥꾼은 입구의 늑대 토벌을 의뢰하고, 채집가는 개울 양쪽의 달빛버섯 채집을 부탁한다. 조사원은 고목과 유적을 조사한 뒤 동굴 정예 토벌을 의뢰한다. 몬스터 무리는 지정된 사냥 구역 안에서 추격하고, 쓰러진 몬스터의 리스폰 대기 시간은 같은 플레이 세션의 지도 이동 후에도 이어진다. 숲 전용 배치는 `content.js`와 `map-runtime.js`에 있다.

개울 구역의 지면은 공유 격자 경계에서 이어 붙이고, 물은 v1과 v2의 공통 단면에서 연결한다. 구역 안의 v2 프리팹을 우선 적용하며 다른 구역에는 v1을 쓴다. 추가 배치는 원래 길과 충돌 우회 구간에서 간격을 둔다. 식생 밀도와 표시 거리, 그림자 거리는 품질 설정에 맞춰 조정한다. 먼 수관은 전체 잎 카드의 일부를 남긴 메시를 쓰고, 노멀 맵은 256px 이하로 축소해 GPU에 올린다.

v4.8.2부터는 `forest-terrain-v3.glb`(맵 전체 스플랫 지면, 판석 길, 전 구간 개울, 폭포 2곳)와 `forest-kit-v3.glb`(유적, 신전 입구, 계단, 동굴 입구, 버섯, 수정, 울타리, 이정표)를 선택적으로 로드한다. 프리팹은 v3, v2, v1 순서로 고른다. v3 지형 로드나 마운트가 실패하면 위의 v2 접합 방식으로 폴백한다. 물과 폭포의 흐름은 `updateForestVisibility`에서 복제 텍스처의 `offset`만 바꾼다. 원본은 `hd2d/tools/blender/build_moonshade_v3_*.py`이고, 전후 비교는 [v482 스크린샷](../../screenshots/v482/)에 있다.

v4.8.0 게임 화면은 [PC](../../screenshots/v480/moonshade-pc.webp), [모바일](../../screenshots/v480/moonshade-mobile.webp), [다리 이동 시퀀스](../../screenshots/v480/moonshade-bridge.webm)에서 확인할 수 있다. 아래 표는 v4.8.0에서 측정한 값이다.

| 클라우드 Chromium 소프트웨어 렌더링 | 평균 FPS | 드로콜 | 삼각형 | 추정 GPU 메모리 |
| --- | ---: | ---: | ---: | ---: |
| PC 뷰포트 1280×720, 중간 | 0.17 | 313 | 441,963 | 56.9 MiB |
| 모바일 에뮬레이션 390×844, 저사양 | 1.60 | 132 | 205,245 | 39.5 MiB |

드로콜과 삼각형은 그림자·후처리를 포함한 렌더러 카운터다. 두 장면의 숲 텍스처 추정치는 31.8 MiB다. 실제 PC와 모바일 기기의 성능 측정은 후속 검증이다.

## 이동과 구역

```js
import { loadMoonshadeData } from './data.js';
import { createMoonshadeTerrain } from './terrain.js';

const data = await loadMoonshadeData({ signal }); // 맵 진입을 취소하는 AbortSignal
const ground = createMoonshadeTerrain(data);
const spawn = data.waypoint('town-link');
const step = ground.move(spawn, deltaX, deltaZ);
const zone = data.zoneAt(step.position[0], step.position[2]);
const route = ground.planRoute('town-link', 'cave-cache');
```

- `loadMoonshadeData`는 기존 배치와 높이 격자를 병렬로 읽고 스키마, 격자 범위, 연결을 검증한다. `createMoonshadeData(layout, heightfield)`로 이미 읽은 JSON도 전달할 수 있다. 반환된 배치와 좌표는 읽기 전용으로 취급한다.
- `ground.inspect(x, z)`는 발 위치와 표면 또는 차단 사유를 반환한다. `move`는 접지된 이동 벡터를 작은 구간으로 나눠 충돌과 경사를 확인한다. 마지막으로 갈 수 있었던 위치와 차단 사유를 반환하며, 대각선 장애물에서 축 방향으로 미끄러진다. `{ slide: false }`는 직선 검사에 쓴다.
- 일반 지면은 0.5m 높이 격자를 보간한다. 계단은 부드러운 경사로로, 다리는 별도의 상판 높이로 처리한다. 다리 난간, 개울, 경계, 급경사와 배치물의 회전된 발자국으로 진입을 제한한다. 발자국은 모델의 접지 면적을 근사한다. 새 프리팹에 충돌이 필요하면 `terrain.js`의 발자국 정의를 추가한다.
- `data.routeBetween`은 방향에 맞춰 정렬한 원본 경로를 반환한다. `ground.planRoute`는 걷기 판정을 적용하고 필요한 구간을 우회한다. 길 찾기는 목적지가 바뀔 때 호출한다. 원본 구역 경계 바깥의 연결 구간에서 `data.zoneAt`은 `null`을 반환한다.

## 스폰과 상호작용

- `createMoonshadeEncounters(data, ground, { slots, startedAt })`은 구역의 타원 경계, 종류와 스폰 슬롯을 연결한다. 슬롯은 `id`, `areaId`, `monsterId`, 선택 항목 `offsetXZ`, `initialDelay`, `respawnSeconds`를 받는다. 시간은 시뮬레이션 초이며, `null` 리스폰은 현재 세션에서 한 번만 스폰한다. 전투 데이터와 스폰 수는 호스트에서 공급한다.
- `ready(now)`로 슬롯을 확인하고 `claim(id, now)`의 반환값을 몬스터에 보관한다. 생성 실패에는 `release(claim)`, 처치에는 `defeat(claim, now)`를 호출한다. 정예 및 라칸 공간은 원본 예약 데이터를 쓴다. 펜리 방은 원본의 계획 연결로 제공한다.
- `createMoonshadeInteractions(data, ground)`의 `interact(id, actorPosition, savedState)`는 동굴 발견과 상자 개봉의 다음 상태와 이벤트를 반환한다. 접근 거리와 지형 충돌을 확인한다. 호스트가 `state`를 저장하고 보상 지급과 이벤트 ID 기록을 한 번에 반영해야 중복 보상을 방지할 수 있다.

## 인스턴싱과 자원 수명 주기

- `mountMoonshadeScenery(data, { prefabs, terrain, cache })`에 GLTFLoader로 읽은 이름별 프리팹 `Map`, 지형 루트와 기존 `WorldCache`를 전달한다. 반환된 `world`는 캐시에 등록되며, 월드 씬의 배치가 원본 메시와 재질 참조를 공유한다.
- 프리팹과 공간 청크 단위로 인스턴스를 묶는다. 렌더 직전에 `updateVisibility(camera)`를 호출하면 청크 경계로 프러스텀과 거리를 검사한다. 선택 항목 `lod`는 에셋별 `[{ maxDistance, prefab }]`의 `Map`이다. 지정하지 않은 에셋에는 기본 메시와 식생의 표시 거리를 쓴다. 별도 저상세 모델을 공급하면 구간별로 한 단계만 표시한다.
- 맵을 나갈 때 `dispose()`로 인스턴스 버퍼와 캐시 참조를 해제한다. 같은 캐시의 다른 월드가 공유 중인 리소스는 마지막 참조가 끝날 때 해제된다. 캐시가 이미 월드를 제거했다면 이전 핸들의 정리는 안전하다. 캐시 밖에서 GPU 리소스를 공유하는 호스트는 소유권을 따로 관리해야 한다.

검증은 저장소 루트에서 Node.js 22.15 이상으로 `node --test hd2d/tests/moonshade-forest.test.mjs`를 실행한다.
