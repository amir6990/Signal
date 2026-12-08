# Directive 47 — phase 1 (2026-12-08)
Pre-registration: hub-research/d47/PREREGISTRATION.md (written before results). E1 code/results: hub-research/d47/e1.js, e1-results.json.
## E1 result (time as an independent dimension inside a correction)
665 assets, 35,000 rebound events (>=5% and >=1 sigma off trough, drawdown >=10%). P(new low within 40 sessions): early 22.1% / middle 15.9% / late 8.4% of the correction (cuts 164, 339 sessions since peak; base 15.5%).
Depth-stratified effect late-vs-early -16 pts; same sign in both date halves, stocks and gold/FX, every year 2022-2026. 20-session forward excess return: NOT significant (p=0.44). => context for scenario weights, NOT a trading signal.
Caveats: survivorship bias uncontrolled; tercile cuts and drift are in-sample; pooled, not per-asset; no live outcomes yet.
## Built
js/core/dossier.js (Hub.dossier.of): direction per horizon, base/bull/bear/tail from the engine's own levels, timing window flagged unvalidated, confirmation/invalidation, evidence/uncertainty, correction-stage warning. No invented probabilities. Tab "پروندهٔ سناریو" in My Investments. tradeengine stores by[k].cc (drawdown/tau/stage) each build.
## Not done / next
E2 regime-switching & structural break vs EWMA/GJR; E3 ensemble; fundamentals/macro lens for Iranian stocks; cross-asset lens. Each must beat benchmark in both halves with BH or is not promoted. Installer not rebuilt.
