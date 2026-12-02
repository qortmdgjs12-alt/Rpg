# hd2d/tools — v4.6.0 대장간 에셋 제작 도구

- `blender/` — Blender(`bpy`, 헤드리스)로 대장간 소품을 만드는 스크립트.
  - `kit.py` 모델링 도구(베벨 박스·원통·선반·압출 윤곽·로프트·월드 크기 UV·그룹 변환), `props_forge.py`(화로·모루·풀무·수조·작업대·숫돌), `props_store.py`(선반·갑옷·무기벽·카운터·통·상자·창·장식…)
  - 빌드: `pip install bpy numpy pillow` 후 `python hd2d/tools/blender/build_smithy_props.py assets/hd2d/v460/models/smithy_v460.glb [소품 이름 …]`
  - 미리보기(Cycles CPU, 평면 색): `python hd2d/tools/blender/preview.py <출력폴더> <소품 이름 …>`
  - 좌표는 게임 좌표(미터, Y 위, Z 카메라 쪽). 재질은 이름만 내보내고 게임(`hd2d/js/smithy-kit.js`)이 공용 재질로 교체한다.
- `make_smithy_textures.py` — Poly Haven CC0 1k 원본(`<id>_Diffuse/nor_gl/arm`)을 팔레트에 맞춰 보정·축소해 `assets/hd2d/v460/tex/` 에 WebP 로 쓴다(원본 목록은 `assets/hd2d/v460/CREDITS.md`).
