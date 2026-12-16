// Altis engine · the series the range forecasts (FHS-POOL) are built on, read from the engine's own reference file
// (market/data/engine/ref.json, written by scripts/market/engine/ref.mjs from TGJU and TSETMC). Same set, classes and
// filter as Finance Hub's ledger (hub-research/lib/load.js tgju() plus TEDPIX): gold and coin prices pool as 'gold', the
// dollar, tether, euro and dirham as 'fx', TEDPIX as 'index'; a series needs at least 1000 daily closes.
import fs from 'node:fs';
import { EXTRA } from '../ref.mjs';
const ALIAS = { geram18: 'gold18', price_dollar_rl: 'usd' };
const GOLD = ['ons', 'price_dollar_rl', 'geram18', ...EXTRA.gold.filter((s) => s !== 'ons')], FX = EXTRA.fx;
export function seriesFromRef(ref) {
  const S = (ref && ref.series) || {}, rows = (sym) => S[ALIAS[sym] || ('g:' + sym)] || [], out = [];
  for (const [list, cls0] of [[GOLD, 'gold'], [FX, 'fx']]) for (const sym of list) {
    const r = rows(sym).filter((x) => x && x[0] && x[1] > 0); if (r.length < 1000) continue;
    out.push({ key: 'g:' + sym, cls: sym === 'price_dollar_rl' ? 'fx' : cls0, h: r.map(([d, c]) => ({ d, c })) });
  }
  const t = (S.tedpix || []).filter((x) => x && x[1] > 0);
  if (t.length) out.push({ key: 'i:tedpix', cls: 'index', h: t.map(([d, c]) => ({ d, c })) });
  return out;
}
export const readRef = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
