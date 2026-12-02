// directive 38 — put the final tiers, agreement, phase-2 and VAR results into research.json (the file the dashboard reads). Run after judge38.js / final38.js / judge-p2.js / var38.js.
const fs = require('fs'), path = require('path'), OUT = process.env.OUT || path.join(__dirname, 'out'), DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'hub', 'data'), rd = f => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch (e) { return null; } };
const rf = path.join(DATA, 'research.json'); let cur = null; try { cur = JSON.parse(fs.readFileSync(rf, 'utf8')); } catch (e) { }
if (!cur || !cur.stores || !cur.stores['hub.research.v1']) { console.log('research.json missing or empty: nothing published (run trainer.js publish first)'); process.exit(0); }
const st = cur.stores['hub.research.v1'], F = rd('final38.json'), R = rd('results38.json'), P = rd('results-phase2.json'), C = rd('coverage-phase2.json'), V = {};
fs.readdirSync(OUT).filter(f => /^var38-.*\.json$/.test(f)).forEach(f => Object.assign(V, (rd(f) || {}).res || {}));
if (R) { st.res = R.res; st.E = R.E; st.agree = R.agree; st.bh = { total: R.total, run: R.run, complete: R.run >= R.total, note: 'provisional until all pre-registered tests have run; unrun tests stay at p = 1 in the denominator' }; }
if (F) st.fin = { at: F.at, trdTests: F.trdTests, tiers: F.tiers, cells: F.cells.map(c => ({ f: c.f, h: c.h, tg: c.tg, sel: c.sel, ext: c.ext, skillH: c.skillH, trdP: c.trd && c.trd.p, trdQ: c.trdQ == null ? null : c.trdQ, stable: c.stable, tier: c.tier, nolockSkill: c.nolock && c.nolock.skill, nolockP: c.nolock && c.nolock.p })) };
const LV = rd('live38.json'); let L34 = null; try { L34 = JSON.parse(fs.readFileSync(path.join(DATA, 'ammim.json'), 'utf8')).stores['hub.ammim.v1']; } catch (e) { }
const d34ok = c => { const H = L34 && L34.fam[c.f] && L34.fam[c.f].h[c.h], t = H && H.t[c.tg]; return !!(t && t.sel === c.sel && t.st === 'approved' && L34.models && L34.models[c.f] && L34.models[c.f][c.h]); };
if (F) st.nom = { at: Date.now(), rule: 'addendum F', wired: false, cells: F.cells.filter(c => c.tier === 'robust').map(c => ({ f: c.f, h: c.h, tg: c.tg, sel: c.sel, skillH: c.skillH, trdP: c.trd && c.trd.p, freeze: d34ok(c) ? 'd34-register' : (LV && LV.sum && LV.sum[c.f + '|' + c.h + '|' + c.tg] ? 'shadow' : 'pending'), live: LV && LV.sum && LV.sum[c.f + '|' + c.h + '|' + c.tg] || null })) };
const PJ = Object.assign({}, rd('proj38.json') || {}, rd('proj38b.json') || {}); if (Object.keys(PJ).length) st.proj = PJ;
if (LV && LV.f) st.stream = LV.f.slice(-24).reverse().map(e => ({ f: e.f, h: e.h, tg: e.tg, sel: e.sel, k: e.k, d: e.d, p: e.p, res: !!e.res }));
if (P) st.p2 = P.res.map(r => ({ f: r.fam, h: r.h, m: r.m, kind: r.kind, st: r.st, hold: r.holdMean, p: r.p, q: r.q, indep: r.indep }));
if (C) st.cov = C; if (Object.keys(V).length) st.vr = V;
fs.writeFileSync(rf + '.tmp' + process.pid, JSON.stringify(cur)); fs.renameSync(rf + '.tmp' + process.pid, rf); console.log('published', ['res', 'agree', 'fin', 'nom', 'proj', 'stream', 'p2', 'cov', 'vr'].filter(k => st[k]).join(','));
