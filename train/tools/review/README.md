# train/tools/review — 객차 검수 도구 (Claude Code 소유)

의존성 없는 Node 22 ESM 스크립트. 진실 데이터는 `lounge-spec.json`(= `train/specs/LOUNGE_CAR_SPEC.md` + `CAPTURE_SPEC.md`를 기계 판독용으로 옮긴 것, **Antigravity의 JSON과 독립**). 사양서를 고치면 이 JSON도 같이 고친다.

## 실행

```bash
# 도구 자체 검증 (합성 GLB + 변이 17종 + final 규칙 5건). 항상 먼저 실행한다.
node train/tools/review/selftest.mjs

# 실제 GLB 검수 (Codex가 Blender로 만든 파일). 파일이 없으면 'NOT RUN'(종료코드 3)으로 끝난다.
node train/tools/review/lounge-review.mjs assets/train/cars/lounge_blockout.glb --kind blockout
node train/tools/review/lounge-review.mjs assets/train/cars/car_lounge_shell.glb --kind final --json out.json

# Antigravity Three.js 프리뷰 씬을 같은 검사로 점검 (브랜치를 별도 폴더에 풀어 두고, 그 안에 hd2d/vendor/three 필요)
node train/tools/review/preview-scene.mjs --preview-root <dir>

# Blender 없이 build_lounge_blockout.py 의 기하 논리를 실행 (fake_bpy.py) → GLB 변환 → 같은 검사
node train/tools/review/emulated-blender.mjs --script <dir>/train/tools/blender/build_lounge_blockout.py --out <tmp>

# 프리뷰 ↔ Blender 스크립트 구조 차이 (노드 이름 / 노드별 bbox·삼각형)
node train/tools/review/parity-names.mjs    --preview-root <dir>
node train/tools/review/parity-geometry.mjs --preview-root <dir> --emulated-glb <tmp>/lounge_blockout.emulated.glb
```

종료코드: 0 통과 · 1 실패 있음 · 2 사용법/실행 오류 · 3 대상 GLB 없음(미실행).

## 검사 항목 (`checks.mjs`)

| id | 내용 | 심각도 |
| --- | --- | --- |
| nodes.required / nodes.unexpected | 쉘·소품 22·벽부착 11·조명 6·ref 노드 존재, 목록 외 노드 | 오류 / 경고 |
| counts | 스툴 4·소파 2·커튼 6·벽등 4·창 6쌍…, 샹들리에 1+2 + 펜던트 3 = 6 | 오류 |
| dims.shell | 쉘 bbox ±2%(최소 0.03 m) | 오류 |
| axis.length · origin.floorCenter · axis.camera+Z | +X 길이, 바닥 중심 원점·바닥면 y=0, 절개 벽이 +Z | 오류 |
| cutaway.structure | `nearwall_low`(≤0.35 m)와 `nearwall_upper` 분리 | 오류 |
| windows.bays | 창틀·유리 6쌍이 베이 x에 위치 | 오류 |
| furniture.position | 소품 중심 ±0.10 m, 풋프린트·높이 범위, 바닥 y | 오류 |
| furniture.wallAttach | 커튼·벽등·시계 위치 | 오류 |
| lights.chandelierPendant | 6개 위치·지름·바닥면 높이 | 오류 |
| ref.hero | `ref_hero_1.7m` 높이 1.7 ±2% | 오류 |
| final.flag | blockout=`final:false` 필수, final=남아 있으면 실패 | 오류 |
| collision.furniture / envelope / wallAttach | 소품끼리(XZ+Y, 3 cm 이상 겹침), 내부 범위 밖, 벽부착물↔가구 | 오류 |
| passage.reachable / passage.minAisle | 반지름 0.32 m 주인공이 시작→퇴장 도달, 최소 통로 폭 | 오류 / 경고 |
| occlusion.nearSide | z>1.35 물체 높이 ≤ 0.55 m | 오류 |
| capture.heroPositions | 캡처 위치(F1..F7)가 가구 위가 아님 | 오류 |
| budget.triangles | 쉘 ≤12K, 소품 ≤35K, 합 ≤60K (final만 강제) | 오류(final) / 경고 |
| lightmap.uv2 | 2번 UV(final만 요구) | 오류(final) |
| normals.floorUp / ceilingDown | 열린 면(바닥·천장) 와인딩 방향 | 오류 / 경고 |

## 한계 (정직하게)

- `emulated-blender.mjs`는 **Blender가 아니다**. 스크립트의 좌표·치수 논리만 확인한다. glTF 익스포터, 열린 면 `recalc_face_normals` 휴리스틱, 머티리얼 변환은 재현하지 않는다. 실제 GLB 검수는 별도로 "미실행"이다.
- 텍스처 크기·KTX2·머티리얼 수는 GLB 파서가 아직 확인하지 않는다(최종 에셋 단계에서 `hd2d/tools/glb_audit.py`와 함께 사용).
- 성능(FPS·draw call)은 이 도구의 범위가 아니다(RTX 3060 Ti 실측은 Codex 담당).
