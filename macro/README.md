# Altis Macro

A standalone, offline-capable page for macro data and forecasts, Iran first (Persian, right to left). No server, no key.

| File | What it holds |
|---|---|
| `data.js` | 123 series with source, date and confirmation status, back-tested models, IMF October 2026 tables, budget 1406 figures, issued forecasts |
| `engine.js` | calculations (forecast paths and ranges, inflation given a dollar path, scoring); pure functions, tested against Python |
| `app.js`, `content.js`, `app.css` | pages, texts, styles (from `market/app.css`) |
| `xlsx.js` | Excel export |
| `data/latest.json` | newer points written by `.github/workflows/macro-data.yml` (`scripts/macro/collect.py`), twice a day |

- On opening, the page reads the sources that allow it (TGJU, US Treasury, NY Fed, IMF, Eurostat, OECD) and `data/latest.json`, and shows for each whether it answered.
- A point forecast is shown only for a model that beat a naive benchmark out of sample; otherwise a range from past errors.
- The models page also reads `timing/register/state.json`, written nightly by the timing engine. Budget 1406 scenarios feed the Iran inflation scenario through money growth.
- The public copy holds monthly averages of free-market prices, not the daily quotes or bond prices; the page reads those itself on the device.
- Prices from BrsApi are not used here. The person's own entries stay in the browser.
- Tests: `node tests/macro/test_engine.mjs`, `python tests/macro/test_collect.py`.
