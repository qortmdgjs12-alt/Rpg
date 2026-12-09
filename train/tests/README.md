# Night Express Batch 1 engine verification

Run from the repository root using `python -m http.server 3000 --bind 127.0.0.1` and open `http://127.0.0.1:3000/train/`. The test harness starts its own loopback server.

- `node train/tests/sim.mjs`
- `node train/tests/boss.mjs` (보스 상태머신·컷신 재생기·조우 인계; DOM 불필요)
- `node train/tests/browser.cjs chrome software`
- `node train/tests/browser.cjs msedge software`
- `node train/tests/browser.cjs chrome gpu` on RTX 3060 Ti

The browser test uses an existing Playwright installation. Optional environment overrides are `TRAIN_PLAYWRIGHT`, `TRAIN_PYTHON` and `TRAIN_CHROMIUM_EXECUTABLE`. With system Chromium, run `TRAIN_CHROMIUM_EXECUTABLE=/usr/bin/chromium node train/tests/browser.cjs chromium software`. Set `TRAIN_OUTPUT` to an existing directory to save HUD-free PC and mobile captures, the C1–C8 camera captures, metadata and any RTX measurement. A fixed frame uses `?capture=F1&t=12&metrics=1&cam=explore&pitch=43&q=mid`. The F1–F8 fixtures use seed 1, and F6 uses `t` to select a position on its scripted path.

Read `window.__trainCapture` immediately after the engine is ready for the build, measured sprite box, camera vectors, visible floor area fraction and longitudinal car-end visibility. The hero box projects the source frame's alpha bounds into CSS pixels. `hero=0` hides the sprite and returns a zero-area box with the same framing. The capture presets position only the available engine fixtures. F4 frames the GLB chandelier. F7 still uses a stationary test target.

On the live page, `await NightExpress.measure()` returns a JSON-ready PC metrics report after three seconds of warm-up and ten seconds of frame sampling. Mobile-device soak testing remains a separate validation.

## Reuse handoff

Snapshot `cd948a26afc70590fc004ec9d811523812a29aea` supplies the read-only imports and stand-in sprite. There are no copied source files to register in `train/FORKS.md`.

| Source | Usage | Owner review |
| --- | --- | --- |
| `hd2d/js/sprites.js`, `hd2d/js/sprite-hd.js` | Real SpriteActor, native-resolution ironblood sheet, original 96 px frame and foot pivot | SpriteActor imports PX from the village maps module and has module-scoped texture state. For a later standalone fork, move only the unit/texture dependency behind the renderer boundary and provide the original source SHA to the owner. |
| `assets/external/ironblood_sheet.png`, `assets/manifest.json` | Existing sheet and referenced frame layout. The spike loads only that PNG and uses the known hero grid. | Replace with the approved inspector sprite and train-owned manifest when available. |
| `hd2d/js/world-cache.js` | Live lounge cache plus shared-resource eviction test | Static lounge assets are cache-owned. The actor follows the player and is attached after registering the static world. Define actor cleanup before implementing real car transitions. |
| `js/shared/combat-core.js` | Pure ironblood melee timing, hit box, deterministic damage through a metres-to-pixels adapter | Existing module exposes a global export. A future owner review can assess a named ESM port if both projects need an isolated module. |

The existing ironblood sprite and target post are verification fixtures. All three camera tiers share the lounge blockout GLB. The simulation uses the car bounds, target collision and world-space footprints from the GLB for furniture marked collidable in the lounge specification. The 0.32 m player radius is shared by walking and dodging. Browser input checks cover the round table and the west-to-east aisle. The quality presets change render resolution and expose the contracted budget fields. Bloom, tilt shift, shadows and particles stay disabled while the render pipeline is a fixture. Healing, skill, parry and dodge are spike actions, and the target is stationary. Final profiles and the full combat loop require later work.
