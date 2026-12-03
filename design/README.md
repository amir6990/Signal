# Design system — Figma ↔ code

Single source of truth: `design/tokens.json`.

- **Code**: `node design/sync-tokens.js [css] [--check]` writes the token block (between `tokens:begin/end`) in `hub/css/hub.css`.
- **Figma** (file `0yrw1U94iaM2KKffw7MsBD`): collection `Hub/Tokens` = Dark (colors, radius/*, space/*); `Hub/Tokens Light` = Light colors (the plan allows 1 mode per collection, so Light is a second collection with identical names).
- **Components page**: Button/primary, Button/secondary, Pill/{good,warn,crit,accent-2}, Panel, KPI card, Table row — all fills/strokes/radii bound to `Hub/Tokens` variables.
- Workflow: change a value in `tokens.json` → run sync-tokens → update the matching Figma variable → components follow automatically.
