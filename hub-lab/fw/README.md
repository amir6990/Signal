# fw — controlled self-improvement (model governance)

Design: https://claude.ai/artifact/F6Wh7ugvqZFJvef1oyMZgU · Baseline: [BASELINE.md](BASELINE.md)

A thin governance layer above every model producer (hub-lab strategies, Model Lab, AMMIM, the forecasting harness).
It adds no forecasting model. It decides, with code, what may reach production, and keeps the evidence.

| Module | Role |
|---|---|
| `hypotheses.js` | Hypothesis registry: claim, mechanism, prediction, falsification test, family, trial budget |
| `experiments.js` | Experiment records (schema v1): pre-registration, then results + manifest + result hash |
| `manifest.js` | Reproducibility: git sha, per-file code hashes, dirty flag, data hash, params, seed, command; `verify`, `replay` |
| `costs.js` | Switchable, labelled cost mode: `none` (diagnostic, cannot promote) · `flat` 1.2 % (default) · `flat2` stress · `table` (costs40.json, off) |
| `gate.js` | The one promotion gate, G1–G10, recomputed from the record; verdict promotable / insufficient / reject |
| `registry.js` | Champion / challenger lifecycle, approval (named approver + evidence), fallback, rollback, demotion, challenger budget, public export |
| `drift.js` | Live vs backtest: lower CUSUM on standardised outcomes, mean test, trade-frequency check; auto-suspends a degraded champion |
| `scorecard.js` | Causal regimes (trend × volatility), risk-adjusted metrics, asset class × horizon × task × regime grid |
| `gaps.js`, `seedgaps.js` | Research-gap pipeline: ten ordered stages, each with an entry requirement |
| `backfill.js` | Imports existing lab / Model Lab / AMMIM results as legacy records and grades them |
| `cli.js` | Command line (see the header of the file) |

Storage: append-only JSONL in `hub-lab/memory/fw/` (override with `FW_DIR`). Public output: `hub/data/model-registry.json`
(read-only for the app; an entry is actionable only if it is in production, approved under the gate, and not degraded).

Rules that code enforces
- No experiment without a registered hypothesis; no hypothesis without a falsification test; trial budgets per hypothesis.
- The gate never reads pass/fail flags from the caller; every criterion is recomputed from the stored results.
- Gross-only results (`none`) cannot promote a model that trades; the 2× cost stress is required.
- A challenger must beat the current champion on a paired test over the same OOS dates; ties keep the incumbent.
- Production only through `approve()` with a named approver and evidence; demotion may be automatic, promotion never.
- Legacy imports cannot be approved until re-run reproducibly under a fw runner.

Tests: `node hub-lab/fw/test/test-fw.js` (42 checks, temporary store).
