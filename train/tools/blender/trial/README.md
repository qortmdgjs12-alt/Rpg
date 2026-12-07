# Night Express 고품질 3D 에셋 시험 제작 — 고급 벨벳 소파 (`prop_velvet_sofa_trial`)

- **브랜치**: `feature/train-art-antigravity-trial` (기존 블록아웃 브랜치 및 `main` 미수정)
- **대상**: 라운지 객차 2인용 버건디 벨벳 소파 (`prop_sofa`, 규격 `1.60 × 0.90 × 0.90 m`, 시험 예산 `≤ 1,400 tris`)
- **상태**: 시험 제작 (`final: false`, `trial: true`) — 최종 게임 적용은 사용자 승인 후 진행

## 실행 방법

```bash
# 1. HD-2D 픽셀 PBR 텍스처 9장 생성 (512² 벨벳·마호가니, 256² 황동)
python3 train/tools/blender/trial/make_velvet_sofa_textures.py --out-dir assets/train/trial/prop_velvet_sofa/tex

# 2. 순수 Python 치수·예산·외향 법선·UV0/UV1 비겹침 검증
python3 train/tools/blender/trial/build_velvet_sofa_trial.py --validate-only

# 3. 공식 Blender CLI에서 GLB 생성 (Codex Blender 4.3+ 환경)
blender --background --python train/tools/blender/trial/build_velvet_sofa_trial.py -- \
  --out assets/train/trial/prop_velvet_sofa/prop_velvet_sofa_trial.glb \
  --tex-dir assets/train/trial/prop_velvet_sofa/tex

# 4. GLB 규격 감사
python3 hd2d/tools/glb_audit.py assets/train/trial/prop_velvet_sofa/prop_velvet_sofa_trial.glb
```
