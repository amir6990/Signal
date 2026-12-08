# Model governance baseline

Generated 2026-12-08 by `node hub-lab/fw/cli.js report`. Cost mode: **flat** (stress: flat2). Thresholds: alpha=0.05, dsrMin=0.95, pboMax=0.5, holdRetain=0.5, foldShare=0.667, minFolds=3, regimeMinN=60, regimeZ=1.96, ddMult=1.25, eceMax=0.1, minSkill=0.02, minTrades=100, minIndep=60, missedMax=0.2.

## Verdicts by producer

| Producer | Graded | Promotable | Insufficient sample | Rejected |
|---|---:|---:|---:|---:|
| research engine selections (d38) | 312 | 24 | 186 | 102 |
| hub-lab strategies (d45) | 22 | 0 | 0 | 22 |
| Model Lab (d33) | 85 | 0 | 15 | 70 |
| AMMIM (d34) | 122 | 11 | 81 | 30 |

## Criteria outcomes (pass / fail / insufficient / warn / n.a.)

| Producer | G1 | G2 | G3 | G4 | G5 | G6 | G7 | G8 | G9 | G10 |
|---|---|---|---|---|---|---|---|---|---|---|
| research engine selections (d38) | 0/0/0/312/0 | 0/0/0/312/0 | 68/244/0/0/0 | 153/159/0/0/0 | 0/0/0/0/312 | 70/242/0/0/0 | 0/22/0/0/290 | 193/119/0/0/0 | 0/0/0/312/0 | 126/0/186/0/0 |
| hub-lab strategies (d45) | 0/0/0/22/0 | 0/0/0/22/0 | 0/22/0/0/0 | 1/21/0/0/0 | 16/6/0/0/0 | 4/18/0/0/0 | 0/0/0/0/22 | 0/13/0/9/0 | 0/22/0/0/0 | 14/2/6/0/0 |
| Model Lab (d33) | 0/0/0/85/0 | 0/0/0/85/0 | 4/81/0/0/0 | 28/57/0/0/0 | 0/0/0/0/85 | 3/82/0/0/0 | 0/0/0/0/85 | 34/4/0/47/0 | 15/70/0/0/0 | 1/0/84/0/0 |
| AMMIM (d34) | 0/0/0/122/0 | 0/0/0/122/0 | 25/97/0/0/0 | 68/54/0/0/0 | 0/0/0/0/122 | 31/91/0/0/0 | 0/0/0/0/122 | 95/27/0/0/0 | 0/0/0/122/0 | 41/0/81/0/0 |

G1 Pre-registered · G2 Reproducible · G3 Significant after multiple testing · G4 Not overfit · G5 Survives costs · G6 Beats benchmark · G7 Beats current champion · G8 Stable across folds and regimes · G9 Risk / calibration · G10 Sample and tradability

## Models production uses today (legacy champions)

Approved by their own module before this framework. Read by `hub/js/core/central.js` as brakes.

| Model | Gate verdict | Failed | Insufficient | Holdout skill | Independent n |
|---|---|---|---|---:|---:|
| `ML-ar@ml1#stock|s:شبریز|5|direction` | reject | G6, G9 | G10 | 0.0126 | 31 |
| `ML-mr@ml1#stock|s:دسبحان|5|direction` | reject | G9 | G10 | 0.1929 | 29 |
| `AMMIM-GBM@am1.2#gold|*|5|direction:T3` | promotable | — | — | 0.0517 | 170 |
| `AMMIM-PPREV@am1.2#gold|*|5|direction:T5` | promotable | — | — | 0.0584 | 170 |
| `AMMIM-B1@am1.2#fx|*|5|direction:T5` | reject | G3 | — | 0.0335 | 185 |
| `AMMIM-GBM@am1.2#fx|*|5|direction:T6` | promotable | — | — | 0.143 | 185 |
| `AMMIM-STK@am1.2#fx|*|60|direction:T6` | insufficient | — | G10 | 0.1455 | 15 |
| `AMMIM-GBM@am1.2#stock|*|5|direction:T1` | promotable | — | — | 0.1266 | 66 |
| `AMMIM-STK@am1.2#stock|*|5|direction:T3` | promotable | — | — | 0.1294 | 66 |
| `AMMIM-GBM@am1.2#stock|*|5|direction:T4` | promotable | — | — | 0.2096 | 66 |
| `AMMIM-LIN@am1.2#stock|*|5|direction:T5` | promotable | — | — | 0.2156 | 66 |
| `AMMIM-LIN@am1.2#stock|*|5|direction:T6` | promotable | — | — | 0.2094 | 66 |
| `AMMIM-STK@am1.2#stock|*|20|direction:T3` | insufficient | — | G10 | 0.1256 | 16 |
| `AMMIM-STK@am1.2#stock|*|20|direction:T4` | insufficient | — | G10 | 0.1577 | 16 |
| `AMMIM-LIN@am1.2#stock|*|20|direction:T5` | insufficient | — | G10 | 0.1818 | 16 |
| `AMMIM-GBM@am1.2#stock|*|20|direction:T6` | insufficient | — | G10 | 0.1381 | 16 |
| `AMMIM-STK@am1.2#eqfund|*|5|direction:T3` | promotable | — | — | 0.0761 | 70 |
| `AMMIM-LIN@am1.2#eqfund|*|5|direction:T4` | promotable | — | — | 0.0651 | 70 |
| `AMMIM-STK@am1.2#eqfund|*|5|direction:T5` | promotable | — | — | 0.0804 | 70 |
| `AMMIM-B1@am1.2#cmdty|*|5|direction:T3` | reject | G6 | — | 0.0083 | 155 |
| `AMMIM-B1@am1.2#cmdty|*|5|direction:T5` | reject | G6 | — | 0.0171 | 155 |
| `AMMIM-B1@am1.2#world|*|5|direction:T3` | reject | G6 | — | 0.0137 | 156 |
| `AMMIM-B1@am1.2#world|*|5|direction:T5` | reject | G6 | — | 0.019 | 156 |
| `AMMIM-PPREV@am1.2#index|*|5|direction:T3` | insufficient | — | G10 | 0.1498 | 24 |

## Challengers that pass the gate (not in production)

| Model | State |
|---|---|
| `D38-PPREV@p-d38#index|*|1|direction:T1` | validated |
| `D38-PPREV@p-d38#index|*|1|direction:T2` | validated |
| `D38-LAS@p-d38#index|*|1|direction:T3` | validated |
| `D38-B1@p-d38#world|*|10|direction:T5` | validated |
| `D38-GBM@p-d38#stock|*|1|direction:T1` | validated |
| `D38-QR@p-d38#stock|*|1|direction:T2` | validated |
| `D38-STK@p-d38#stock|*|1|direction:T3` | validated |
| `D38-GBM@p-d38#stock|*|1|direction:T4` | validated |
| `D38-LAS@p-d38#stock|*|1|direction:T5` | validated |
| `D38-GBM@p-d38#stock|*|1|direction:T6` | validated |
| `D38-QR@p-d38#stock|*|5|direction:T2` | validated |
| `D38-GBM@p-d38#eqfund|*|1|direction:T1` | validated |
| `D38-ENT@p-d38#eqfund|*|1|direction:T2` | validated |
| `D38-STK@p-d38#eqfund|*|1|direction:T3` | validated |
| `D38-ENT@p-d38#eqfund|*|1|direction:T4` | validated |
| `D38-ENT@p-d38#eqfund|*|1|direction:T5` | validated |
| `D38-GBM@p-d38#fx|*|1|direction:T5` | validated |
| `D38-GBM@p-d38#fx|*|1|direction:T6` | validated |
| `D38-GBM@p-d38#fx|*|5|direction:T3` | validated |
| `D38-GBM@p-d38#fx|*|10|direction:T6` | validated |
| `D38-GBM@p-d38#gold|*|1|direction:T4` | validated |
| `D38-GBM@p-d38#gold|*|1|direction:T5` | validated |
| `D38-STK@p-d38#gold|*|1|direction:T6` | validated |
| `D38-ENT@p-d38#gold|*|10|direction:T3` | validated |

