/* Altis Macro · after the readers: writes today's forecasts into the append-only record and the short file of key figures.
   node scripts/macro/issue.mjs [macro directory]
   Forecasts are the page's own calculations (engine.js) on the newest data. A record is added once per series and data month and never changed. */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), M = process.argv[2] || path.join(here, '..', '..', 'macro'), E = createRequire(import.meta.url)(path.resolve(M, 'engine.js'));
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(M, f), 'utf8')); } catch { return d; } };
const t = fs.readFileSync(path.join(M, 'data.js'), 'utf8'), D = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)), L = read('data/latest.json', {}), S = E.lay(D.series, L), mdl = read('data/models.json', null), models = mdl && mdl.ir_sci && mdl.mkt ? mdl : D.models;
const now = new Date(Date.now() + 126e5), gnow = now.toISOString().slice(0, 7), today = now.toISOString().slice(0, 10), r6 = v => v == null ? null : +v.toPrecision(7);

// ---- the record of forecasts
const log = read('data/issued.json', { v: 1, rows: [] }), have = new Set(D.issued.concat(log.rows).map(r => r.k)); let added = 0;
for (const id of E.FC) {
  const m = models[id], v = E.view(id, S, m, gnow), k = id + '|' + v.last; if (have.has(k)) continue;
  for (const h of [1, 3, 6, 12]) { const r = v.rows[h - 1]; if (![r.md, r.lo, r.hi].every(Number.isFinite)) throw new Error('not finite: ' + k); log.rows.push({ k, id, made: today, o: v.last, h, p: r.p, c: m.confirmed ? r6(r.c) : null, md: r6(r.md), lo: r6(r.lo), hi: r6(r.hi), m: m.use }); added++; }
}
if (added) fs.writeFileSync(path.join(M, 'data/issued.json'), JSON.stringify(log).replace(/\},\{"k"/g, '},\n{"k"'));

// ---- key figures, for the daily watch and anyone who wants one small file
const KEY = [['ir_cpi_yoy', 'cbi_cpi'], ['ir_cpi_m', 'cbi_cpi'], ['ir_cpi_avg', 'cbi_cpi'], ['ir_cpi_idx', 'cbi_cpi'], ['ir_sci_yoy', 'sci'], ['ir_sci_m', 'sci'], ['ir_sci_avg', 'sci'], ['ir_sci_idx', 'sci'], ['ir_pmi_econ', 'pmi'], ['ir_pmi_ind', 'pmi'], ['ir_pmi_ord', 'pmi'], ['ir_pmi_pin', 'pmi'], ['ir_pmi_pout', 'pmi'], ['ir_pmi_emp', 'pmi'],
  ['ir_m2_yoy', 'cbi_money'], ['ir_mb_yoy', 'cbi_money'], ['ir_m2', 'cbi_money'], ['ir_mb', 'cbi_money'], ['ir_ib', 'cbi_rate'], ['ir_unemp', 'sci'], ['ir_sci_gdp', 'sci'], ['ir_sci_gdp_x', 'sci'], ['ir_g_gdp_q', 'bulletin'], ['ir_usd', 'tgju'], ['ir_gold18', 'tgju'], ['ir_coin', 'tgju'], ['ir_tse', 'index'], ['w_brent', 'pink'], ['w_gold', 'pink'], ['ust10', 'ust'], ['effr', 'effr'], ['oe_USA', 'oecd'], ['ecb_hicp', 'hicp']];
const src = L.src || {}, items = KEY.filter(k => S[k[0]]?.data.length).map(([id, key]) => {
  const s = S[id], [p, v] = s.data.at(-1), calc = s.calc && s.calc[p] && !(L.pts?.[id]?.[p] != null), m = calc && id === 'ir_m2_yoy' ? null : (L.meta?.[id]?.[p] || (L.pts?.[id]?.[p] == null ? s.meta?.[p] : null)), prev = s.data.at(-2), q = src[key] || {}, news = src.news || {}, late = E.late(id, S, now.getTime());
  return { id, name: s.name, value: r6(v), unit: s.unit, period: p, previous: prev ? { period: prev[0], value: r6(prev[1]) } : null, source: m ? m.o : s.source, source_type: m ? 'secondary' : s.confirm === 'market' ? 'market' : 'official', url: m?.u || s.url, published: m?.d || null, first_seen: L.first?.[id]?.[0] === p ? L.first[id][1] : null,
    outlets: m ? m.by || [m.o] : undefined, disagreement: m?.alt?.length ? m.alt.map(a => ({ value: a[0], outlet: a[1], url: a[2], published: a[3] })) : undefined, last_successful_check: (m ? news.at : q.at) || null, last_check_ok: m ? news.ok !== false : q.ok !== false, error: (m ? (news.ok === false ? news.err : undefined) : q.ok === false ? q.err : undefined), overdue_days: late > 0 ? late : 0 };
});
const old = read('data/key.json', {}), out = { v: 1, updated: L.at || null, about: 'Latest value of each key series. source_type: official, market or secondary (quoted by news outlets because the official site gave nothing). Periods of ir_ series are Iranian months (YYYY-MM) or quarters (YYYY-Qn).', items };
if (JSON.stringify(old) !== JSON.stringify(out)) fs.writeFileSync(path.join(M, 'data/key.json'), JSON.stringify(out, null, 1));
console.log('forecasts added:', added, '| key figures:', items.length, '| secondary:', items.filter(x => x.source_type === 'secondary').map(x => x.id + ' ' + x.period + ' ' + x.value).join(', '), '| overdue:', items.filter(x => x.overdue_days).map(x => x.id + ' ' + x.overdue_days).join(', ') || 'none');
