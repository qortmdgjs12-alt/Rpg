# 달빛 마을 환경 에셋

HD-2D 달빛 마을용 오리지널 모델 14종. 각 파일은 미터 단위의 glTF 2.0 GLB이며, 바닥 중앙을 원점으로 두고 +Y가 위, +Z가 앞이다. 정적 메시를 재질별로 합쳤으며 128 × 128 JPEG 타일 텍스처를 파일에 내장했다. 전체 모델 용량은 약 2.43 MiB다.

![달빛 마을 에셋의 직교 카메라 렌더](preview.webp)

| GLB 파일명 | 구성 | 삼각형 | 재질 |
| --- | --- | ---: | ---: |
| `timber_house` | 석재 기단, 참나무 골조, 덧문, 청회색 기와 지붕 | 4,376 | 8 |
| `smithy_exterior` | 석조 하부, 처마 아래 작업 화구, 큰 굴뚝, 모루 간판 | 4,708 | 9 |
| `general_store` | 진열창, 도기 받침, 청록색 차양, 자루 간판 | 4,768 | 8 |
| `moon_inn` | 2층 목조 발코니, 이중 굴뚝, 자주색 기와, 초승달 간판 | 5,716 | 8 |
| `stone_arch` | 쐐기돌과 양쪽 등 장식이 있는 출입 아치 | 1,492 | 4 |
| `timber_fence` | 돌 받침, 빗장, 사선 버팀재가 있는 울타리 | 668 | 3 |
| `timber_steps` | 널판 디딤대 5단과 양쪽 난간 | 880 | 2 |
| `flowerbed` | 석재 테두리의 보라색·노란색 꽃 화단 | 3,210 | 6 |
| `alder_tree` | 드러난 뿌리와 층진 잎 덩어리가 있는 나무 | 1,474 | 3 |
| `hedgerow` | 여러 높이의 잎 덩어리와 작은 꽃이 있는 수풀 | 960 | 3 |
| `streetlamp` | 석재 받침 위의 육각 철제 가로등 | 524 | 4 |
| `barrel` | 쇠테 4개와 판재 뚜껑이 있는 나무통 | 444 | 2 |
| `crate` | 사선 보강재와 못이 있는 상자 | 648 | 2 |
| `hanging_sign` | 목조 지주와 초승달 부조 간판 | 416 | 4 |

## 제작 및 확인

Blender 4.3 이상에서 저장소 루트에서 실행한다. 생성 스크립트는 기존 Blender 형상 도구를 사용하며 텍스처도 생성한다.

```sh
blender -b --factory-startup --python-exit-code 1 --python hd2d/tools/blender/build_moonlit_village.py
```

Blender 재임포트와 저장소의 Three.js GLTFLoader에서 전체 파일의 로딩, 내장 텍스처, 재질 및 원점을 확인했다. Khronos glTF Validator 결과는 오류 0건, 경고 0건이다. 대표 렌더의 카메라, 조명, 받침대는 에셋 전시용이다.

제작 지침에는 blender-skills의 Prop Artist, Asset Optimization, Export Pipeline을 적용했다. BlenderMCP로 재임포트한 장면의 모델과 재질을 점검하고 대표 렌더를 실행했다. [blender-skills](https://github.com/arjun988/blender-skills) · [BlenderMCP](https://github.com/ahujasid/blender-mcp)


## 광장 슬라이스 최초 제작

길드 홀은 기존 탑, 출입부, `flag` 앵커를 유지하고 아틀라스와 정면 석재 디테일을 갱신했다. 대장간은 기존 차양과 화구를 유지하고 화구 그릴 및 재질을 보강했다. 가로등은 기존 직립 기둥과 크기 안에서 랜턴 금속 띠와 유리 질감을 보강했다. 나머지 건물과 소품은 기존 크기 안에서 오래된 기와·목재·회벽·석재의 알베도와 노멀을 교체했다.

`hd2d/tools/blender/refine_village_assets.py <BASE 체크아웃> <출력 루트> A|B|C|D|E`를 `pip`로 설치한 `bpy`, NumPy, Pillow 환경에서 실행한다. 기와·석재·목재·회벽은 256², 철·황동·유리는 128², 길드 홀의 아틀라스는 1024²다. 지표는 에셋 시험값이다. A–E 각각에서 BASE 비교 감사가 통과했다.

| 모델 | 삼각형 | 이미지 | 재질 |
| --- | ---: | ---: | ---: |
| `guild_hall` | 1,480 → 1,832 | 1 → 3 | 2 → 3 |
| `smithy_exterior` | 4,708 → 4,808 | 6 → 15 | 9 → 9 |
| `streetlamp` | 524 → 656 | 2 → 7 | 4 → 4 |
| `general_store` | 4,768 → 4,768 | 6 → 14 | 8 → 8 |
| `timber_house` | 4,376 → 4,376 | 6 → 14 | 8 → 8 |
| `moon_inn` | 5,716 → 5,716 | 6 → 14 | 8 → 8 |
| `stone_arch` | 1,492 → 1,492 | 3 → 7 | 4 → 4 |
| `timber_fence` | 668 → 668 | 3 → 5 | 3 → 3 |
| `timber_steps` | 880 → 880 | 2 → 3 | 2 → 2 |
| `flowerbed` | 3,210 → 3,210 | 4 → 8 | 6 → 6 |
| `barrel` | 444 → 444 | 2 → 3 | 2 → 2 |
| `crate` | 648 → 648 | 2 → 3 | 2 → 2 |
| `hanging_sign` | 416 → 416 | 3 → 7 | 4 → 4 |
