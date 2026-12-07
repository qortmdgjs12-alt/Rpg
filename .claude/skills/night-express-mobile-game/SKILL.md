---
name: night-express-mobile-game
description: Night Express mobile-first game rules — performance budgets (30 FPS, draw calls, triangles, GPU memory), quality presets, touch controls and landscape-first UI, fixed 60 Hz simulation, verification honesty (SwiftShader/emulation is unverified). Use when writing or reviewing train/ engine, UI, effects or any asset that must run on phones.
license: project-internal
---

# Night Express — mobile game rules

Authority: `docs/train/PROJECT_BIBLE.md` §5, `docs/train/CONTRACTS.md`, `docs/train/AI_COLLABORATION.md`. Engine/systems belong to Codex, render/camera/FX to Antigravity; this skill is a checklist for anyone touching them. For general Three.js tuning also use installed `threejs-performance`, `threejs-lighting`, `threejs-textures`, `threejs-postprocessing` (written for r186; project is **r180**, WebGL only).

## Budgets (test values)
- Mobile mid: **30 FPS stable (p95 ≤ 33.3 ms)**, draw calls ≤150, triangles ≤100K total (lounge ≤60K), active GPU ≤100 MiB, realtime lights ≤3. Mobile high / PC: 60 FPS target (PC reference RTX 3060 Ti 8GB; mobile reference device TBD).
- `QualityProfile`: `resScale, maxLights, bloom, tiltShift, particleCap, shadowMode`, URL `?q=low|mid|high`. Mobile mid: dynamic shadow maps off, baked AO/lightmap + emissive, one tilt-shift pass at reduced res, capped particles (snow), DPR ≤ 2 (clamp to preset).
- Textures ≤1024² (lightmap one 1024²), reuse materials, batch/instance repeats, dispose geometry/material/textures on car unload (WorldCache), prewarm shaders before gameplay, no per-frame allocations.
- `fpsP95 = 1000 / frameMsP95` (not the top-5 % FPS). 7 ms intervals on a 144 Hz monitor are vsync, not GPU cost.

## Simulation / input
- Fixed 60 Hz step (`DT=1/60`, accumulator cap 0.25 s); sim has no DOM/Three.js; renderer consumes `S.ev` events (village names: `dash{skill}`, `hit`, `parry`, `heal`, `tele`). Visuals never change gameplay.
- Intent-based input: keyboard/mouse and touch produce the same `Intent`. Landscape is primary; portrait must not break. Touch targets ≥ 44 px, stick + buttons multi-touch, `touch-action: none` on the stage, safe-area insets, handle `webglcontextlost/restored`.
- Camera: explore/combat/boss profiles; one implementation (`train/js/camera/`). Ortho or 24° persp; clamp so no void shows at car ends; hero 16–22 % screen height by zoom (`vh`), never by rescaling.

## Verification rules
- Use isolated fresh browser profiles; never touch village saves (`hd2dDemo.v4*`, `pxrpg3.*`); Train key `hd2dTrain.v1`.
- Run `node train/tests/sim.mjs`, `node train/tests/browser.cjs chromium software` (set `TRAIN_CHROMIUM_EXECUTABLE`), and the village core suite when shared files change.
- Check 1366×768, 1920×1080, 844×390, 390×844, console/WebGL errors, 3 quality presets.
- **Anything measured on SwiftShader, emulation or Linux Blender is “unverified” for Windows RTX and real phones**; report FPS with conditions (device, resolution, preset, sample length).
- Don't ship final art that only works at high quality; always keep a `low` fallback.
