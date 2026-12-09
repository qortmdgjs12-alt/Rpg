# 스프라이트 시트 도구

마젠타(#FF00FF) 배경 시트를 알파 아틀라스로 바꾼다. 설정은 `*.sheets.json`, 결과는 `assets/train/sprites/<id>/`.

```bash
python3 -I train/tools/sprites/slice_sheet.py --config train/tools/sprites/ironhorse_king.sheets.json
```

- 의존성: Pillow, numpy. 배율은 바꾸지 않고 모든 프레임에 같은 값을 적용한다.
- 발 기준선·발 중심을 측정해 모든 프레임의 피벗을 셀 (250, 290)에 맞춘다. 측정값은 `*.atlas.json`의 `srcFeet`.
- 셀 가장자리에 닿는 프레임이 있으면 경고를 낸다(셀 크기·피벗을 키울 것).
- `mask_rects`: 프레임별로 지울 사각형(셀 좌표). 생성기가 셀 경계에서 잘라 놓은 증기 등을 제거할 때 쓴다.
- 떨어진 잡티(생성기 워터마크 등)는 몸 덩어리와 멀면 자동 제거된다.
- 원본 시트는 `assets/train/sprites/<id>/src/`에 보관한다.

## 도트 축소 (옵션 C)

```bash
python3 -I train/tools/sprites/pixelize.py --in assets/train/sprites/ironhorse_king/ironhorse_king_a.png assets/train/sprites/ironhorse_king/ironhorse_king_b.png \
  --scale 0.5 --colors 48 --contrast 1.25 --saturation 1.15 \
  --meta assets/train/sprites/ironhorse_king/ironhorse_king.atlas.json --out-dir assets/train/sprites/ironhorse_king_px
```
1차(고해상도·어두운 갑옷) 시트를 0.5배로 줄이고 알파를 이진화한 뒤 48색 공유 팔레트로 양자화한다. 셀 250×160, 피벗 (125,145).
`ironhorse_king_v2/`는 AI가 직접 도트풍으로 그린 2차 시트다. 두 계열은 디자인이 다르니 섞어 쓰지 않는다.
