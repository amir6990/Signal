# Historical data integrity — diagnosis and repair (2026-12-08)

Evidence: `probe-result.json` (GitHub runner, `scripts/probe/history-depth.mjs`), published files in `hub/data` at 2026-12-07T17:18Z,
acceptance checks A02.5, A02.7, A03.6, A03.12 (PR #6). Tests: `tests/data-integrity/test_history_integrity.mjs`, `tests/e2e/test_history_backfill.js`.

## 1. Gold / FX history cut at 2015 (A03.12)
- Cause: the deep fetch asked TGJU for exactly 3,000 rows (`DEEP = 3000` in signals.js) and the history guard capped series at 3,000,
  so every update dropped the oldest day. Nothing older than ~2015 was ever stored; git history starts 2026-12-03, so it cannot recover it.
- TGJU still serves it (DataTables `recordsTotal`, measured from the runner): ons 12,210 rows (1979), price_dollar_rl 4,023 (2011-11),
  sekee 4,361 (2010-04), price_eur 3,791 (2012), price_aed 3,721 (2012), geram18 / mesghal / sekeb / nim / rob / gerami ~3,400–3,600 (2013-07),
  geram24 3,434 (2014-05). One request with length=8000 is honoured. TGJU's rows equal the stored rows exactly at the 2015 boundary.
- Fix: deep depth 8,000 (= CAP from PR #1). Rows older than the stored first row are ADDED by `Hub.histMerge.backfill`:
  no stored row changes; units checked on ≥ 3 overlapping days; each added row stamped `bf: "tgju-YYYY-MM-DD"`; run logged in
  `meta.backfill[key]` (source, time, count, range); `Hub.histMerge.unbackfill(rows, id)` removes exactly those rows. Ons is limited to
  8,000 rows (back to 1996) by CAP. A series holding TGJU's whole depth is not asked again (re-check monthly).

## 2. Stock base pointer (A03.6)
- Only one base exists on disk: `stocks-base*.json`, published by the PC on 2026-12-01 (16 shards, consistent). The 2026-11-21 base that
  `stocks.json` names no longer exists (same file names, overwritten).
- How it diverged: the PC's 2026-12-01 publish wrote the base shards but its new tail (`stocks.json`, which carries the pointer) never
  landed; the cloud engine then copied the pointer from the previous `stocks.json` on every run. Harmless today (pull uses only the
  shard count) but wrong.
- Real risk found: the base ends at 2026-11-21 (with provisional intraday rows for that day) and the cloud only publishes a 40-session
  tail. About 40 sessions after 11-21 (late January) a new device would get base + tail with a gap. The 31–75 close differences on
  20261121 are the base's provisional rows; the tail (official) wins in the merge, which is correct.
- Fix (engine.mjs + stockbase.mjs): pointer read from the base files themselves (`publishedAt`, `shards`, `last` session), set rejected
  if a shard comes from another publish; tail length = every session since the base's last one + 5 (min 40, max 250, `baseStale` flag).
- Closer look (2026-12-08): the base on disk is MIXED. The 2026-12-01 PC publish committed shards 0–5 and stopped; shards 6–15 are still
  from 2026-11-21. 1,661 symbols, no duplicates, but 8 symbols that are in the tail are in no base shard (آب، بامداد، تاج، ثنور، سودبان،
  سیوان، فلات، ماه). The PC's data had not advanced either: both halves end at 2026-11-21.
- Amir chose (2026-12-08) to have the cloud republish the base after a backup. Backup: branch `backup/stocks-base-2026-12-01`
  (= default a083601; all 16 shard blobs verified identical). The cloud now republishes the base when it is a week old or mixed, only if
  the new base keeps every symbol and at least as many rows per symbol as the old one (`baseSafe`); otherwise it keeps the old base and
  logs why in cloud-engine.json (`stocks.tail.baseRepub`).

## 3. OHLC inconsistencies (A02.7)
- Gold/FX: TGJU compares prices as text when a day crosses a power of ten (raw cells: mesghal 2026-11-21 low "1,000,010,000",
  high "999,990,000"). Repair: high = max(o,h,l,c), low = min(o,h,l,c), source values kept in `rawHL`, row marked `ohlcFix: 1`,
  reversible with `unfixOHLC`. Applied to new TGJU rows and once to stored gold/FX rows (84 on the published file).
- Also repaired (same rule): TSETMC index rows whose high is rounded below the close, CNBC copper/silver settlements outside the day's
  range (raw kept in `rawHL`), and Iran-economy (longview) rows, whose packed format keeps the source values beside the series in
  `fx: [[date, rawHigh, rawLow]]`. Simulated on the published files: 0 of 9,500 rows checked by A02.7 break OHLC order.

## 4. WTI, natural gas, aluminium stalled since 2026-11-18 (A02.5)
- Cause: only Alpha Vantage with the PC's key fetched them (Yahoo was removed 2026-11-21); the cloud has no key and the PC stopped.
- Fix: CNBC daily front-month futures `@CL.1`, `@NG.1`, `@AL.1` (answer from the runner, ~500 bars). Same instruments as the stored
  Yahoo history (median gap 0.5 % / 0.7 % / 1.4 % over 417 common days) but vendors settle differently, so the switch is add-only:
  rows up to the last stored day stay, CNBC adds later days (`srcCut`). Aluminium's monthly Alpha Vantage fallback is dropped (it would
  mix monthly into daily). Global series cap raised from 3,000 to CAP (Brent sat at 3,000).

## 5. tse.ir/tsedb/chart (source named by Amir)
- Not reachable from the GitHub runner (connection fails) nor the sandbox. Usable only from a machine in Iran (the PC).
