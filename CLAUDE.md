# CLAUDE.md — Chronicles of the Abyss

## Project and priorities
- This is a static browser action RPG. The active development target is the HD-2D game in `hd2d/`; the original 2D game at the repository root remains playable and must not regress.
- Aim for a polished, atmospheric dark-fantasy HD-2D RPG: pixel-art characters in real 3D environments, moonlit teal lighting with warm amber accents, readable combat, cohesive art and game-like UI. **PC is the primary target (FHD, 60 FPS goal); mobile optimization is deferred, but the game must not break on mobile (smoke check only).** The art target is defined by [ART_DIRECTION.md](ART_DIRECTION.md).
- Read [AGENTS.md](AGENTS.md) for existing repository rules. Consult [HD2D_PROTOTYPE.md](HD2D_PROTOTYPE.md), [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md), [HD2D_ASSET_SPEC.md](HD2D_ASSET_SPEC.md), [ASSET_SPEC.md](ASSET_SPEC.md), and the actual current code as needed. Historical documents may describe superseded versions; current code and the latest explicit user request take precedence over old design details.
- Team roles and file ownership are in [TEAM_WORKFLOW.md](TEAM_WORKFLOW.md); read it before editing. In short: Claude Code owns 3D assets, textures and their Blender/texture tools (`assets/hd2d/**` GLB/textures, `hd2d/tools/blender/`, `hd2d/tools/make_*_textures.py`) plus verification (same-framing in-game captures, metrics, sprite checks). Rendering, lighting, camera and map placement belong to Antigravity; game systems, integration, version bumps and shared files (`version.json`, `index.html` version refs) belong to Codex. Do not edit another owner's files; file a request in the PR description or `DEVELOPMENT_LOG.md` instead.
- Use Korean for user-facing reports and in-game Korean labels; keep stable internal identifiers in English. Use the display name 귀왕, but retain the internal ID `hanma` and save compatibility.

## Run, build, and test
From the repository root:
```bash
python3 -m http.server 3000 --bind 127.0.0.1
```
- HD-2D: http://127.0.0.1:3000/hd2d/
- Original game: http://127.0.0.1:3000/
- No separate build, bundler, npm install, or configured package-level lint command is required. Three.js is vendored in `hd2d/vendor/three/`. Do not introduce a framework, package manager, or build system without a concrete need and approval.
- GitHub Pages serves `main` from the repository root, including `/Rpg/hd2d/`. Keep paths relative and preserve `.nojekyll`. Do not test via file://.

Node.js 22+; run the applicable regression tests, and the following core suite for cross-cutting changes:
```bash
node hd2d/tests/v4.mjs
node hd2d/tests/berserker.mjs
node hd2d/tests/environment-v41.mjs
node hd2d/tests/combat-v447.mjs
node hd2d/tests/dynamic-camera.mjs
```
Inspect `hd2d/tests/` for newer and feature-specific tests; read their prerequisites before running. Do not assume every script is a standalone unit test.
For the documented v4.3 UI browser regression, run a separate local server and Chromium:
```bash
python3 -m http.server 3013 --bind 127.0.0.1
# In another terminal:
node hd2d/tests/ui-v43.mjs --screenshots
```
The documented UI runner supports `HD2D_TEST_ORIGIN` and `CHROMIUM`. See `hd2d/screenshots/v43/README.md`. Use the current browser harness for newer features. For syntax checks use `node --check <changed-js-file>` where appropriate; this is not a full lint suite.

## Architecture and code style
- Follow neighboring code: modern JavaScript, 2-space indentation, single quotes, semicolons, camelCase functions/variables, uppercase shared constants. Prefer named ES module imports/exports in HD-2D; preserve the original game's existing globals and loading order. Avoid broad formatting-only changes.
- `hd2d/js/sim.js`: fixed-step simulation and logical-pixel coordinates; keep independent of DOM and Three.js. Renderers and UI consume simulation state/events; never let visual effects secretly alter gameplay.
- `view.js`, `sprites.js`, `occlusion.js`, `engine.js`, `shaders.js`: rendering, camera, sprites, visibility and GPU resources. `maps.js`, `navigation.js`, `dynamic-camera.js`: world geometry, navigation and camera behavior. `ui.js` and related UI modules: interface; `progression.js`: progression.
- Reuse shared `DATA`, `JOBS`, `ARCA_COMBAT`, `ASSETS` and `js/shared/combat-core.js` where appropriate; avoid duplicating balance formulas. The original game is not necessarily wired to every shared module. Check both games if shared files change.
- Keep job-specific logic in its own module (e.g. `berserker.js`, `shadow.js`). Preserve existing jobs, awakening, skill timing, cooldowns, equipment/builds, quests, NPC services, boss behavior, controls and progression unless explicitly changing them.
- Prefer focused, reusable modules, clear names, existing helpers and localized diffs over giant rewrites. Add comments explaining nonobvious constraints, not every line.

## Visuals, assets and performance
- Keep a consistent art direction: believable proportions, warm practical lights against cool ambient light, grounded shadows, crisp pixel sprites, readable silhouettes and restrained bloom/particles/DoF. Preserve class and NPC body differences. A visual-only scale adjustment must not change movement, damage, collision or hitboxes.
- Preserve ordinary exploration camera stability, intentional zoom and smooth tracking; reserve dramatic camera movement for explicitly designed sequences. Keep terrain height, navigation, sprite pivots and occlusion aligned. Do not change gameplay merely to hide a rendering issue.
- Use `assets/manifest.json` and the asset specs. Preserve frame order, animation timings, feet pivots, alpha, facing and fallback behavior. Inspect normal/awakened sprites and representative frames in-game. Follow the PC-first texture/triangle budgets in ART_DIRECTION.md §6 (test values until measured on a real PC) and keep existing HD texture splitting/unloading and low-quality fallbacks. Prefer approved original/user-provided assets; do not silently substitute unrelated artwork.
- Preserve low/mid/high quality options, GPU resource cleanup, prewarming, batching/instancing and texture/material reuse. Avoid per-frame allocations, unnecessary draw calls, full-resolution expensive passes and resource leaks. Profile before/after rather than guessing; report FPS/frame time, draw calls and memory when relevant, together with test conditions.
- UI should look like a cohesive game, not a generic dashboard. Test keyboard/mouse input, readability and menu flow on PC; smoke-check mobile touch targets and portrait/landscape (full mobile tuning is deferred). Do not sacrifice usability for decoration.

## Regression and acceptance
- Use isolated fresh browser profiles; do not alter actual player saves. Preserve `hd2dDemo.v4` and `hd2dDemo.v4.<job ID>`, original `pxrpg3.save` / `pxrpg3.dev`, and older `pxrpg2` / `hd2dDemo.v1` data. Lab/dev behavior must not leak into normal progression. Keep migrations backward-compatible and avoid silently resetting progress.
- For combat changes test relevant classes, hit timing/range, movement/collision, cooldowns, awakening and boss mechanics. For Fenri specifically verify bite/roar/charge telegraphs and damage, the 50% phase transition, invulnerability, intimidation release and re-enrage.
- For rendering/UI changes inspect real browser gameplay, not only static HTML. Check PC (1366×768 and FHD 1920×1080) and relevant quality presets; do a mobile portrait (390×844) / landscape (844×390) smoke check (loads, controls respond, no errors). Check console/WebGL errors, entry/exit, controls, asset fallback, and before/after screenshots. Browser emulation is not proof of real-device iOS Safari performance; say so.
- Reproduce failing tests on a clean baseline when possible to distinguish pre-existing failures from regressions. Never disable assertions or report unexecuted tests as passing. Document failures and missing test infrastructure.
- Use `hd2d/screenshots/` for useful versioned evidence and keep generated artifacts targeted. Avoid committing unrelated large binaries or unnecessary screenshot dumps.

## Git and delivery
- Start from the latest relevant main/target branch; inspect status, current version and existing changes before modifying files. Preserve user changes and concurrent feature work. Never discard another change to resolve a conflict.
- Use a dedicated feature/fix branch (e.g. `feature/vX.Y.Z-description`); commit focused changes and push to your own area branch. Under the team workflow (TEAM_WORKFLOW.md) Codex creates the integration PR; open a PR yourself only when the user explicitly asks. In the village-slice work, make at most two improvement rounds after the first build, submit same-framing in-game captures to the user after each round, and never mark performance as verified unless it was measured on a real GPU (software rendering = unverified). Do not start game code or asset work for the village slice until the contract and Gemini's ART_DIRECTION are approved by the user; use `hd2d/tools/glb_audit.py` to check GLB size/origin/triangles/materials against `hd2d/tools/baselines/`. Never directly push to or merge into main, force-push, or deploy without explicit approval.
- Version/cache-key bumps are applied by Codex at integration; in a parallel PR note "version bump needed" instead of bumping, unless the user says otherwise. For game releases, follow existing version/cache-busting conventions: keep `hd2d/version.json`, HTML/script revision references and other relevant cache keys consistent. Documentation-only edits do not require a game version bump. Read current values instead of hardcoding an assumed latest version.
- Record meaningful gameplay/rendering changes, rationale, version and verified results in `DEVELOPMENT_LOG.md`; update related documentation/specs if changed. Preserve historical entries.
- Work autonomously on reversible implementation details within scope. Ask only for essential missing assets, credentials, materially ambiguous design decisions or destructive/irreversible changes. Do not add unrelated features or silently change balance, monetization, save schemas or major architectural direction.
- Final report in Korean: what changed (observable player impact), key files, branch/commit/PR, tests actually run and results, screenshots/metrics if relevant, remaining issues and decisions made. Be explicit if something could not be verified. Do not describe planned work as completed.

- Night Express: follow [docs/train/README.md](docs/train/README.md), [PROJECT_BIBLE.md](docs/train/PROJECT_BIBLE.md) and [AI_COLLABORATION.md](docs/train/AI_COLLABORATION.md) for Night Express work.
