# Directive 38 — Adaptive Historical Model Research & Selection Engine (2026-12-01)
Pre-registration: claude/directive-38-preregistration.md (written before any d38 computation; addendum A fixes the Lasso/ElasticNet/quantile hyper-parameters before they ran).
Scope chosen by the user: Phase 1 + Phase 2; retraining in a Node trainer in the repo, automatic; deep nets not in this round.

## Audit before building (what already existed)
d30 cycle library, d33 model lab (16 models + 6 ensembles per asset), d34 AMMIM (pooled families, 6 targets, walk-forward, BH, live register, demotion, rollback), d37 adaptive-edge study. Missing: one registry with ids, one selection matrix, one dashboard, queue/pause/resume, new horizons, new learner families, a trainer independent of a chat session.

## Built
- **Learners (opt-in, `ammimlab.setExt(true)`)**: Lasso, ElasticNet (coordinate descent, logistic via IRLS), linear quantile regression (check loss, IRLS) as AMMIM candidates 9–11. Default off → every d34 result unchanged.
- **Leak test** (cut at 80 % of the calendar): gold, 11,460 rows, 0 differences in all candidates incl. the 3 new ones. **Regression**: 48 old candidate cells, 0 differences with the new ones switched on. Learner unit tests: lasso zeroes noise features; q90 intercept matches theory; logit-lasso sparse.
- **js/core/research.js (Hub.research)**: read-only layer. Experiment id = hash(model, family, horizon, target, dataset version, engine version); selection matrix (family × horizon × task); causal regimes (d30 trend/volatility + shock; label at i unchanged when later closes change: 0 differences); append-only history `hub.rsx.v1`; live-register stats; health. Nothing is recomputed, so it cannot contradict the forecast engine.
- **js/models/research.js** (desk → «موتور تحقیق و انتخاب مدل»), 10 views: executive overview · selection matrix with 3 result levels · ranking per task (no single composite score) · walk-forward windows (train / validation / holdout with third-wise skill) · regimes · accuracy of logged forecasts · selection monitor · experiment centre (trainer queue + d38 candidate results) · history · method/limits. UI acceptance 36/36 (desktop 1500 and phone 390), 0 page errors.
- **hub-research/trainer.js**: plan / run / auto / status; one job = family × horizon; job id includes dataset hash and code hash → identical experiments are skipped, changed data/code re-queues only the dependents; PAUSE file; resumable; child process with heap cap (`MEM`, default 6144 MB); publishes `hub/data/research.json` (datasync file `research`). **judge38.js**: separate BH family, denominator fixed at the pre-registered 375 (unrun tests stay at p = 1 → provisional and conservative). `run-trainer.bat` (PC launcher), `install-trainer-task.bat` (optional daily scheduled task — needs the user to run it).
- Trainer end-to-end test (gold h5): 629 s, result file, queue/publish/judge OK; replan keeps finished jobs; PAUSE honoured; identical job skipped.

## Results so far (candidate, exploratory — not wired)
- Gold h5 with the new learners: no new learner is selected on validation; selections equal d34. T2 (quantiles): QR holdout skill 0.033 but validation below baseline → not selected.
- Gold h1 (new horizon, harness probe, not yet judged under the d38 BH): T3 selected LASSO (validation 0.046). Judged only after the family completes.
- Provisional BH with only 6 of 375 tests run: 0 approved (denominator effect, by design).

## Not done (stated plainly)
- Phase-2 per-asset models: Theta, SARIMA, HAR-RV / GJR / EGARCH, VAR / VECM (tests B, C, D) and the adaptive-vs-fixed test (E) are **not implemented yet**.
- Only 1 of 54 queued jobs has run (gold h5). The queue is 9 families × 6 horizons; stock families at h1–h10 are the heavy part (gold alone: ~10 min per horizon with the new learners, 3× slower than d34).
- Automatic trigger after «به‌روزرسانی همه»: the trainer is automatic once launched (scheduled task) but the **desktop app does not yet export its fresh data to the trainer**: it trains on the published snapshot (`hub/data`), whose freshness is the last «انتشار برای گوشی». Needs the user to run the PC launcher or install the task.
- Per-row forecast-vs-actual path is not stored in the app (kept in trainer outputs); the walk-forward view shows windows and third-wise skill.
- Survivorship bias, no fundamentals, no intraday data (volatility would be range-based), client-flow only ~48 days.
- Not tested on the PC in this session (no device link); trainer tested in the container.
