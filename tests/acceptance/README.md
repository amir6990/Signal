# Acceptance suite (14 areas)

Checks the hub as an operating product, not feature by feature. Each check has an explicit criterion and records its evidence.
Status per check: PASS, PARTIAL, FAIL, NOTBUILT (no code yet), SKIP (could not be measured; reason recorded).

```bash
node tests/acceptance/run_all.js                  # everything, plus tests/e2e if present (~7 min)
ACC_GH=1 node tests/acceptance/run_all.js         # also GitHub Actions run history (gh CLI)
ACC_SKIP_E2E=1 HUB_ROOT=<checkout> ACC_OUT=<dir> node tests/acceptance/run_all.js
```

| Script | Areas | What it reads |
|---|---|---|
| a02_freshness.js | 2 | published snapshots in hub/data (age, last session, cross-source agreement, OHLC order) |
| a03_history.js | 3 | stocks base + tail shards merged with histmerge.js; gold/FX/global/Iran series; history-guard unit cases |
| a05_a06_models.js | 5, 6 | modellab, ammim, research ledger, central ranking |
| a07_levels.js | 7 | every published plan in central.json; position.js size() on hand-computed cases |
| a04_a09_ops.js | 4, 9 | news store, push configuration, workflow cadence |
| a10_browser.js | 1, 8, 9, 10, 11, 12, 13 | Playwright: page tour, phone run on real data, true browser restart, backup round trip, failed save, offline, AI off, 390 px layout |
| a14_maint.js | 14 | static: swallowed errors, error log, line length, cache stamps, tests in CI |

`gate.json` defines the final-acceptance gate: the checks that must be PASS once the other work streams merge, the checks that are
report-only, and the checks each work stream must add with its feature. Baseline result and report (Persian):
`docs/acceptance/baseline-2026-12-08.md`, `tests/acceptance/results/baseline-2026-12-08.json`.

Rules for new checks: no edits to app files to make a check pass; test through public `Hub.*` functions or the published data;
thresholds live in the check, with the reason.
