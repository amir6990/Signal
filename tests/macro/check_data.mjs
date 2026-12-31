// Altis Macro: the files the cloud run just wrote. Stops a broken file from being committed.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const D = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'macro', 'data'), read = (f) => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8')); let bad = 0;
const ok = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) bad++; };
const L = read('latest.json'), per = /^\d{4}(-(Q[1-4]|\d\d(-\d\d)?))?$/;
ok('latest: every point is a finite number with a proper period', Object.values(L.pts).every((s) => Object.entries(s).every(([p, v]) => per.test(p) && Number.isFinite(v))));
ok('latest: every figure from the news names its outlet, link and day', Object.values(L.meta || {}).every((s) => Object.values(s).every((m) => m.t === 'hold' || (m.o && /^https?:\/\//.test(m.u) && /^20\d\d-\d\d-\d\d$/.test(m.d)))));
ok('latest: no daily TGJU price', !Object.keys(L.pts).some((k) => /^ir_(usd|gold18|coin)_d$/.test(k)));
ok('latest: rates inside plain limits', Object.entries({ ir_cpi_idx: [300, 1e6], ir_sci_m: [-10, 40], ir_sci_yoy: [0, 400], ir_unemp: [3, 25], ir_pmi_econ: [10, 90], ir_m2_yoy: [0, 150], ir_usd: [3e4, 1e8] }).every(([k, [a, b]]) => Object.values(L.pts[k] || {}).every((v) => v > a && v < b)));
const K = read('key.json'); ok('key figures: complete', K.items.length >= 25 && K.items.every((x) => x.id && x.name && Number.isFinite(x.value) && x.period && x.source && ['official', 'market', 'secondary'].includes(x.source_type)));
if (fs.existsSync(path.join(D, 'models.json'))) { const M = read('models.json'); ok('models: finite paths', Object.values(M).filter((m) => m && m.center).every((m) => m.center.every(Number.isFinite))); }
if (fs.existsSync(path.join(D, 'issued.json'))) { const I = read('issued.json'); ok('record: ordered ranges, no duplicate', I.rows.every((r) => r.lo <= r.md && r.md <= r.hi) && new Set(I.rows.map((r) => r.k + r.h)).size === I.rows.length); }
if (fs.existsSync(path.join(D, 'events.json'))) { const V = read('events.json'), num = ['n', 'k', 'med', 'usual', 'p', 'holm'];
  ok('events: every tested pair is complete', V.tests.length >= 30 && V.tests.every((x) => num.every((q) => Number.isFinite(x[q])) && x.k <= x.n && [0, 1, 2, 3].includes(x.conf)));
  ok('events: a stated direction agrees with most of the past cases', V.tests.every((x) => !x.conf || (x.k / x.n > .5 && x.med * x.sign > 0)));
  ok('events: today is measured, with a day', ['usd_up', 'usd_down', 'xau_up', 'xau_down', 'dxy_up', 'oil_up', 'fed_up', 'coin_premium'].every((k) => V.now[k] && Number.isFinite(V.now[k].v) && /^20\d\d-\d\d-\d\d$/.test(V.now[k].at)));
  ok('events: every headline names its outlet, link and day', !V.news || Object.values(V.news).every((g) => g.items.every((x) => x.o && /^https:\/\//.test(x.u) && /^20\d\d-\d\d-\d\d$/.test(x.d)))); }
process.exit(bad ? 1 : 0);
