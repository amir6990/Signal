# Flow archive

Daily TSETMC individual / institutional (client-type) flows for every instrument, one JSON line per trading session.

- Written by `scripts/archive/flows.mjs`, run by `.github/workflows/flow-archive.yml` after each session (Saturday to Wednesday).
- File per month: `YYYYMM.jsonl`. Each line: `{ date, at, source, n, cols, rows }`. `cols[0]` is `insCode`; the other columns are every field TSETMC's `ClientType/GetClientTypeAll` returns (e.g. `buy_I_Value`, `sell_N_Volume`, `buy_CountI`), kept as sent.
- Append-only: a session already stored is never rewritten; a response with no session date or fewer than 300 instruments is not stored.
- `history-probe.json`: how far back TSETMC's per-instrument history (`ClientType/GetClientTypeHistory`) goes, measured from the cloud runner.
