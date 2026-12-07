# Night Express Phase 0 checks

The path guard compares the integrated tree with the approved frozen SHA. The same command runs on pushes to and pull requests targeting `train/integration`. Every path outside the Night Express roots and the explicit shared-file exceptions is protected, including deletions and the source paths of renames. The workflow runs six existing Node suites after the guard.

## Browser runners

Browser jobs run on trusted integration pushes after Node regression. Enable each job only after a matching Windows runner has Node 24, Python, Playwright, and the installed browser channels. The checks use an ephemeral loopback server.

| Repository variable | Runner label | Browser mode |
| --- | --- | --- |
| `TRAIN_BROWSER_CI=true` | `train-browser` | `functional chrome` and `functional msedge`, forced SwiftShader |
| `TRAIN_RTX_CI=true` | `train-rtx` | `rtx chrome`, automatic GPU selection checked against RTX 3060 Ti |

For local runs, use `node .github/train/browser-check.cjs <mode> <channel>`. Set `TRAIN_PLAYWRIGHT` to an absolute module path and `TRAIN_PYTHON` to the Python executable if the defaults cannot resolve them.

The captured 404 list covers initial requests for the original game and the HD-2D town smoke scenes. It matches same-origin asset pathnames and ignores cache-busting queries. The check tolerates known paths, permits fixed paths to disappear, and fails on any newly observed HTTP 404 in those scenes. Use `capture-404 chrome` against the frozen baseline for an explicit recapture.

The RTX job reports 180 browser frame intervals after a 60-frame warm-up at 1920 × 1080 in the town at the mid preset. Frame times represent end-to-end browser frame intervals. GPU memory and light counts are unmeasured. The software and emulated mobile runs supply functional evidence.
