# Browser tests for the hub

Run from the repository root (Node + Playwright with Chromium; the hub pages are opened from disk, no server needed):

```bash
node tests/e2e/test_entry_persistence.js   # data entry, persistence, restart, two open pages (~1 min)
node tests/e2e/test_reliability.js         # failed saves reported, error log, exact restore, snapshots without secrets, history merge (~45 s)
node tests/e2e/test_smoke_all_tools.js     # every tool of every page opens without an error, twice (~6 min)
node tests/e2e/test_open_fresh.js          # opening the app fetches fresh prices itself, add-only, errors shown (~1 min)
```

`test_entry_persistence.js` covers the 2026-12-08 fixes: typed text survives background redraws (live tick, engine run,
data pull), a draft survives losing focus, add → restart → delete → restart of a position, a clear message for a bad
entry, and a second open page no longer erases a position added elsewhere.
node tests/e2e/test_update_no_reload.js     # a new app version never reloads the page under a half-typed entry (~10 s)
