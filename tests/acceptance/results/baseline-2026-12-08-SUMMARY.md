# Acceptance run 2026-12-08T06:14:22.529Z — tree /home/user/sut @ c073e04

| Area | Gate | Must-pass passing | Blocking checks | Checks still to be written |
|---|---|---|---|---|
| a01 Stability and performance | PASS | 4/4 | — | 0 |
| a02 Market data correctness and freshness | BLOCKED | 4/6 | A02.5=FAIL, A02.7=FAIL | 0 |
| a03 Historical data integrity | BLOCKED | 5/8 | A03.4=FAIL, A03.6=PARTIAL, A03.12=FAIL | 0 |
| a04 Economic Intelligence sources and reporting | BLOCKED | 2/4 | A04.3=FAIL, A04.5=NOTBUILT | 3 |
| a05 Scenario and forecasting validation | BLOCKED | 1/3 | A05.4=FAIL, A05.5=NOTBUILT | 2 |
| a06 Investment opportunity ranking | BLOCKED | 3/4 | A06.5=NOTBUILT | 0 |
| a07 Entry, target, stop and risk | BLOCKED | 4/7 | A07.3=PARTIAL, A07.4=PARTIAL, A07.8=FAIL | 0 |
| a08 Portfolio monitoring and recommendations | BLOCKED | 3/5 | A08.2=NOTBUILT, A08.3=PARTIAL | 1 |
| a09 Alert delivery and reliability | BLOCKED | 1/4 | A09.1=FAIL, A09.3:push-alerts.yml=FAIL, A09.5=NOTBUILT | 0 |
| a10 Updates, backup and recovery | BLOCKED | 2/5 | A10.3=PARTIAL, A10.4=FAIL, A10.5=NOTBUILT | 0 |
| a11 Persistence after restart | PASS | 3/3 | — | 0 |
| a12 Local-first and AI independence | PASS | 2/2 | — | 0 |
| a13 UI consistency and usability | BLOCKED | 3/4 | A13.4=NOTBUILT | 0 |
| a14 Logging, error handling, maintainability | BLOCKED | 0/3 | A14.2=NOTBUILT, A14.5=FAIL, A14.6=PARTIAL | 0 |

Final acceptance: NOT PASSED

Script runs: a02_freshness.js (exit 0, 0s), a03_history.js (exit 0, 7s), a05_a06_models.js (exit 0, 0s), a07_levels.js (exit 0, 0s), a04_a09_ops.js (exit 0, 2s), a14_maint.js (exit 0, 0s), a10_browser.js (exit 0, 72s)
