# Altis Macro

A standalone, offline-capable page for macro data and forecasts, Iran first (Persian, right to left). No server, no key.

| File | What it holds |
|---|---|
| `data.js` | 128 series with source, date and confirmation status, back-tested models, IMF October 2026 tables, budget 1406 figures, issued forecasts |
| `engine.js` | calculations (forecast paths and ranges, inflation and the stock index given a dollar path, estimate of the Central Bank inflation figure, scoring); pure functions, tested against Python |
| `app.js`, `content.js`, `app.css` | pages, texts, styles (from `market/app.css`) |
| `xlsx.js` | Excel export |
| `data/latest.json` | newer points written by `.github/workflows/macro-data.yml` (`scripts/macro/collect.py`), about every three hours |
| `data/events.json` | which market events hold today, what followed them in the past and how sure that is (`scripts/macro/events.py`) |
| `data/models.json`, `data/issued.json`, `data/key.json` | models re-fitted with each new month, the append-only record of forecasts, the short file of key figures |

- Inflation is led by the Statistical Centre's whole-country index; the Central Bank's urban index keeps its own forecast. The two are never spliced.
- Every number on the page is explained where it stands, in everyday words; directions are written as words, not signs.
- On opening, the page reads the sources that allow it (TGJU, US Treasury, NY Fed, IMF, Eurostat, OECD) and `data/latest.json`, and shows for each whether it answered.
- A point forecast is shown only for a model that beat a naive benchmark out of sample; otherwise a range from past errors.
- The models page also reads `timing/register/state.json`, written nightly by the timing engine. Budget 1406 scenarios feed the Iran inflation scenario through money growth.
- The public copy holds monthly averages of free-market prices, not the daily quotes or bond prices; the page reads those itself on the device.
- Prices from BrsApi are not used here. The person's own entries stay in the browser.
- Tests: `node tests/macro/test_engine.mjs`, `python tests/macro/test_collect.py`.
