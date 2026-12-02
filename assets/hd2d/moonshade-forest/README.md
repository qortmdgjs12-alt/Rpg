# 달그림자 숲 환경 제작 1단계

달빛 마을에서 이어지는 하나의 숲 사냥터를 위한 독자적인 3D 에셋과 지형 설계다. Blender 프리뷰는 동일한 GLB 두 개와 배치 데이터를 읽어 구성한다.

| 대표 환경 에셋 | 숲 전체 배치 |
| --- | --- |
| ![고목, 수관, 다리와 동굴 에셋](asset-vignette.webp) | ![달그림자 숲 7구역 지형](forest-layout.webp) |

| 구역 | 공간 구성 |
| --- | --- |
| 숲 입구 | 달빛 마을 연결 지점, 흙길, 오래된 등불 표지판, 목조 울타리와 야생화 |
| 달빛 개울 | 굽은 물길과 낮은 폭포, 이끼 바위, 목조 다리 |
| 고대 수목 지대 | 뿌리가 드러난 고목, 층진 수관, 사냥용 공터 |
| 폭포 절벽 | 높은 폭포와 물안개, 자연석 계단, 절벽 위 목조 다리와 전망 지점 |
| 숨겨진 동굴 | 덩굴과 바위가 감싼 입구, 발광 버섯·수정, 상자와 정예 몬스터 예약 공간 |
| 고대 유적 | 무너진 기둥과 월광 제단, 검은 송곳니 라칸 전투 예약 공간 |
| 숲 최심부 | 두 번째 거대 고목, 신전 문턱, 펜리 지역 연결 예약 지점 |

## 파일과 좌표

- `forest-kit.glb`에 원점 기준의 프리팹 루트 25개가 있다. 참나무, 은자작나무, 달삼나무, 버드나무, 능선 소나무와 거대 고목 1종을 포함한다. 루트 이름과 재질 수, 삼각형 수, 바운드는 `kit-inventory.json`에 있다.
- `forest-terrain.glb`는 높이가 다른 지면, 길, 물길과 폭포의 3D 메시다. `heightfield.json`은 동일한 지면의 0.5m 격자이며 행은 Z, 열은 X 순으로 증가한다.
- `layout.json`은 7개 구역의 우선순위와 경계, 16개 경로 중심선, 계단 진행 방향, 다리 상판 높이, 전망 위치·시선과 전투 예약 영역을 담는다. `placements`는 같은 프리팹을 참조하는 위치·회전·스케일이다. 게임 좌표는 미터 단위의 `[X, Y, Z]`이며 +Y가 위, +X가 동쪽, +Z가 남쪽이다. 회전은 +Y축에 대한 라디안이다.
- 다리 위의 높이는 `bridges.deck`을 사용한다. 다리 접근점은 높이 격자에 맞췄다. 구역 경계와 경로 중심선은 후속 Camera Zone·Camera Spline 작업의 입력 자료다. 전망점의 `lookAt`은 월드 좌표다.

## 재질과 재생성

키트 전체가 재질과 256×256 JPEG 텍스처를 공유한다. 반복 배치는 프리팹의 메시를 재사용하며, Blender 프리뷰의 반복 오브젝트도 동일한 메시 데이터 블록을 참조한다. 향후 게임 통합에서 반복 식생을 구역별 인스턴스로 묶을 수 있다. 두 GLB에 들어 있는 공통 석재는 동일한 이름의 재질과 텍스처를 사용한다. 지면과 가까운 식생의 채도 차이, 발광 버섯·수정, 따뜻한 등불을 낮은 채도의 달빛과 함께 사용했다.

저장소 루트에서 Blender 4.3 이상으로 실행한다.

```sh
blender -b --factory-startup --python-exit-code 1 --python hd2d/tools/blender/build_moonshade_kit.py
blender -b --factory-startup --python-exit-code 1 --python hd2d/tools/blender/build_moonshade_terrain.py
blender -b --factory-startup --python-exit-code 1 --python hd2d/tools/blender/preview_moonshade_forest.py -- /tmp/moonshade-previews
```

BlenderMCP로 두 장면을 열어 렌더링했다. Khronos glTF Validator와 저장소의 Three.js GLTFLoader로 두 GLB를 확인했다. 게임 연동, 충돌 구현, 카메라 적용, 몬스터와 전투 AI는 후속 단계다.
