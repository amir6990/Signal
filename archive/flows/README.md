# Flow archive

Daily TSETMC individual / institutional (client-type) flows for every instrument, one JSON line per trading session.

- Written by `scripts/archive/flows.mjs`, run by `.github/workflows/flow-archive.yml` after each session (Saturday to Wednesday).
- File per month: `YYYYMM.jsonl`. Each line: `{ date, at, state, source, n, cols, rows }`. `cols[0]` is `insCode`; the other columns are every field TSETMC's `ClientType/GetClientTypeAll` returns (volumes and counts, e.g. `buy_I_Volume`, `sell_N_Volume`, `buy_CountI`; no values), kept as sent.
- Append-only: a session already stored is never rewritten. Nothing is stored before 16:00 Tehran on the session day (intraday totals are partial), or when the response has no session date or fewer than 300 instruments.
- `history-probe.json`: how far back TSETMC's per-instrument history (`ClientType/GetClientTypeHistory`) goes, measured from the cloud runner.

## History backfill

- `scripts/archive/flows-backfill.mjs` (workflow `flow-backfill`, manual) fetches `ClientType/GetClientTypeHistory` for every instrument in the current market watch, back to 2008-11-26, with rial values as well as volumes and counts.
- Too large for git: published as a GitHub release asset, tag `flows-history-YYYYMMDD` (pre-release, data only): `flows-history.jsonl.gz`, one JSON line per instrument `{ insCode, sym, name, cols, rows }`, plus `backfill-manifest.json` (counts, date range, failures, sha256).
- Instruments delisted before the run date are not included, so survivorship bias is not removed by this file.
