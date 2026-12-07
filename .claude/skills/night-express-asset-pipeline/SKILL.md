---
name: night-express-asset-pipeline
description: Night Express 3D asset pipeline — headless Blender (4.3/4.5 LTS) → GLB for Three.js r180, naming, coordinates, pivots, UV2 lightmaps, texture/triangle budgets, final:false blockout rules and the lounge review tool. Use when creating, exporting, auditing or reviewing any car shell, kit_*, prop_* or exterior asset under assets/train/ or train/tools/blender/.
license: project-internal
---

# Night Express — asset pipeline

Authority: `docs/train/ASSET_SPEC_TRAIN.md`, `train/specs/LOUNGE_CAR_SPEC.md`, `docs/train/CONTRACTS.md`. Generic Blender craft comes from the installed skills **blender-web-3d** (headless scripting, bake, export) and **blender-image-to-3d** (reference-driven gated builds); this skill only fixes the project rules. Antigravity owns `assets/train/**` and `train/tools/blender/**`; Claude Code reviews. Do not edit another owner's files — write a request in `train/REQUESTS.md` or `docs/train/reviews/`.

## Coordinates and names
- Metres, +Y up, **+X car length (head→tail), +Z camera side, origin = interior floor centre**, props pivot at floor centre, front +Z, floor y = 0. 2 m module grid, 0.5 m prop snap.
- Files `car_<id>_shell.glb`, `kit_<module>_<variant>.glb`, `prop_<name>.glb`; blockout files end `_BLOCKOUT` and every node has extras `{"final": false}`. Manifest `assets/train/manifest.json`.
- Node names = spec IDs: `floor, wall_far, wall_end_W/E, nearwall_low (≤0.35 m, always), nearwall_upper (engine hides), ceiling, window_frame_N, window_glass_N, door_W/E, prop_*_N` (`_1.._N` suffix when several; `.001` suffixes are ignored by tools). Materials `mat_*`.
- Blender is Z-up: author in game coords or convert once (game (x,y,z) → Blender (x,−z,y)); export with `export_yup=True`, `export_extras=True`. Apply scale/rotation; no negative scales; no cameras/lights in shipped GLBs unless asked.

## Quality bar (final assets)
- **No primitive-box finals.** Bevelled hard-surface (Bevel modifier / bevelled edges, 0.01–0.03 m), curved parts real curves, modelled mouldings, panels, tufting where visible at gameplay scale. Detail must pay off at ~19 % hero height.
- PBR via a few shared atlases/materials, hand-authored or baked: floor 1024², panel atlas 1024², velvet 512², brass 256², one 1024² lightmap (UV2) for the shell. UV0 non-overlapping per-texel density consistent; **UV1 = real lightmap unwrap (no overlaps)**, not a planar placeholder.
- Bake in Blender (Cycles): AO + warm-light GI into the lightmap; emissive for candle/lamp shades. Check seams at 1080p.
- Budgets (test values): shell ≤12K tris, props ≤35K, lounge ≤60K, ≤20 unique props/car, ≤3 realtime lights. KTX2/Meshopt only after a measured need.
- Kit + extension modules for combat cars; variation rules in ASSET_SPEC_TRAIN §5.

## Process
1. Spec → script: write a versioned headless script (`blender --background --python x.py -- args`), copy-forward the .blend, print a JSON report. Never edit by hand-only GUI steps.
2. Export GLB → run `node train/tools/review/lounge-review.mjs <glb> --kind blockout|final` (checks dims ±2 %, axes/origin, nodes, furniture, collisions, passage, lights=6, `final` flag, budgets, UV2 for final) and `python3 hd2d/tools/glb_audit.py <glb>`.
3. Render same-framing captures in the engine (`train/?capture=F1&pitch=43&q=mid`) and compare with the previous version.
4. Report: what was run, what was not (real GPU / device = unverified). Blender in Linux/SwiftShader ≠ Windows RTX ≠ phone.

## Tool versions
Project targets Blender **4.3.2 (Linux) / 4.5.17 LTS (Windows)**. Upstream skills mention 5.x API changes — when a snippet uses a 5.x name, check `bpy.app.version` and fall back (e.g. EEVEE id `BLENDER_EEVEE_NEXT` in 4.2–4.5 vs `BLENDER_EEVEE` in 5.x; glTF exporter flags differ). Three.js is vendored **r180** (`hd2d/vendor/three/`); do not use WebGPU/TSL paths or r181+ APIs.
