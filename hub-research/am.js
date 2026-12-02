// directive 34 harness: AMMIM per family × horizon. usage: FAM=gold,fx H=5,20,60 node am.js
const fs = require('fs'); globalThis.Hub = { util: { store: { get: (k, d) => d, set: () => {} } } };
['cycles', 'modellab', 'ammim', 'ammimlab'].forEach(m => require((process.env.CORE||require('path').join(__dirname,'..','hub','js','core'))+'/' + m + '.js')); const AM = Hub.ammim, AL = Hub.ammimlab;
if (process.env.EXT) AL.setExt(true);
const L = require('./lib/load.js'); const unpack = o => !o || o.__p !== 1 ? o : o.r.map(a => { const r = {}; o.k.forEach((k, i) => { if (a[i] !== null) r[k] = a[i]; }); return r; });
const j = JSON.parse(fs.readFileSync((process.env.DATA_DIR||require('path').join(__dirname,'..','hub','data'))+'/tgju.json')), M = {};
for (const st of ['hub.sig-gold.v1', 'hub.sig-fx.v1', 'hub.sigglobal.v1']) for (const k of Object.keys(j.stores[st].data)) if (!M[k]) { const r = (unpack(j.stores[st].data[k]) || []).filter(x => x && x.close > 0 && !x.live).sort((a, b) => a.date - b.date); M[k] = r; }
const ser = rows => ({ d: rows.map(r => r.date), c: rows.map(r => r.close), h: rows.map(r => r.high > 0 ? r.high : r.close), l: rows.map(r => r.low > 0 ? r.low : r.close) });
const mkA = (key, sym, rows, extra) => Object.assign({ key, sym }, ser(rows), extra || {});
const tse = JSON.parse(fs.readFileSync((process.env.DATA_DIR||require('path').join(__dirname,'..','hub','data'))+'/tse.json')).stores['hub.longview.v1'].data, idx = nm => { const d = tse[nm].d, r = (d.__p ? d.r : d); return r.map(x => ({ date: x[0], close: x[1], high: x[2], low: x[3] })); };
const usd = ser(M.price_dollar_rl), ons = ser(M.ons), ext = { usd, ons };
const NAMES = { mesghal: 'مثقال طلا', geram18: 'طلای ۱۸ عیار', geram24: 'طلای ۲۴ عیار', sekee: 'سکهٔ امامی', sekeb: 'سکهٔ بهار آزادی', nim: 'نیم‌سکه', rob: 'ربع‌سکه', gerami: 'سکهٔ گرمی', ons: 'انس جهانی طلا', price_dollar_rl: 'دلار آزاد', price_eur: 'یورو', price_aed: 'درهم', 'crypto-tether-irr': 'تتر (ریالی)', btc: 'بیت‌کوین', eth: 'اتریوم', brent: 'نفت برنت', wti: 'نفت WTI', ng: 'گاز طبیعی', ust10: 'بازده اوراق ۱۰ سالهٔ آمریکا', copper: 'مس', alu: 'آلومینیوم' };
function family(f) { const g = k => mkA('g:' + k, NAMES[k] || k, M[k]), x = k => mkA('x:' + k, NAMES[k] || k, M[k]);
  if (f === 'gold') return { A: ['mesghal', 'geram18', 'geram24', 'sekee', 'sekeb', 'nim', 'rob', 'gerami'].map(g), ext };
  if (f === 'fx') return { A: ['price_dollar_rl', 'price_eur', 'price_aed', 'crypto-tether-irr'].map(g), ext: { usd, ons, teth: ser(M['crypto-tether-irr']) } };
  if (f === 'crypto') return { A: ['btc', 'eth'].map(x), ext: { btc: ser(M.btc), eth: ser(M.eth), ons } };
  if (f === 'cmdty') return { A: ['brent', 'wti', 'ng', 'copper', 'alu'].map(x), ext: { brent: ser(M.brent), ons } };
  if (f === 'world') return { A: [mkA('g:ons', NAMES.ons, M.ons), x('ust10')], ext: { brent: ser(M.brent) } };
  if (f === 'index') { const t = idx('شاخص کل بورس'), e = idx('شاخص هم‌وزن بورس'); return { A: [mkA('i:tot', 'شاخص کل بورس', t), mkA('i:eqw', 'شاخص هم‌وزن بورس', e)], ext: { usd, ons, tot: ser(t), eqw: ser(e) } }; }
  const S = L.stocks(); const W = {}; JSON.parse(fs.readFileSync((process.env.DATA_DIR||require('path').join(__dirname,'..','hub','data'))+'/stocks-base.json')).stores['hub.sigstocks.v1'].watch.forEach(w => W[w.symbol] = w);
  const pick = s => f === 'stock' ? s.cls === 'stock' : f === 'eqfund' ? /^(equity|mixed|index|sector|lev)$/.test(s.ftype || '') : f === 'fixed' ? s.ftype === 'fixed' : f === 'cfund' ? /^(commodity|gold)$/.test(s.ftype || '') : false;
  const A = S.filter(s => pick(s) && s.rows.length >= (+process.env.MINROWS || 750)).map(s => { const X = L.prep(s.rows); return { key: 's:' + s.sym, sym: s.sym, d: X.d, c: X.c, h: X.h, l: X.l, v: X.v, val: X.val, lock: X.lock, sector: (W[s.sym] || {}).sector || '-' }; });
  return { A, ext: f === 'cfund' ? { usd, ons, gold: ser(M.mesghal) } : { usd } }; }
const FAMS = (process.env.FAM || 'gold').split(','), HS = (process.env.H || '5,20,60').split(',').map(Number), OUT = {};
for (const f of FAMS) { const t0 = Date.now(), F = family(f); const P = AL.build(f, F.A, F.ext); console.log(f, 'assets', P.A.length, 'features', P.names.length, 'L5', P.L5.join(','), 'build', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  OUT[f] = { n: P.A.length, names: P.names, L5: P.L5, from: P.cal[0], to: P.cal[P.cal.length - 1], keys: P.A.map(x => [x.a.key, x.a.sym]), h: {} };
  for (const h of HS) { const t1 = Date.now(); const Rn = AL.run(P, h, {}); if (!Rn) { console.log('\n  h' + h, 'not enough data'); continue; }
    const J = AL.judge(Rn, { boot: 2000 }), fn = AL.finalNow(P, h);
    OUT[f].h[h] = { t: J, adp: AL.adpTable(Rn), oos: { from: Rn.cal[Rn.start], split: Rn.cal[Rn.split], to: Rn.cal[Rn.end], rows: Rn.R.length }, W: Rn.W, now: fn ? fn.now : null };
    if (h === 20 && J.T1) { try { const s0 = Rn.start, sp = Rn.split, e = Rn.end, fx = AL.CANDS.filter(c => !['B0', 'ADP', 'STK'].includes(c)); let best = null, bs = -1e9;
        fx.forEach(c => { const k = AL.skillOf(Rn, 'T1', c, s0, sp - 1); if (k && k.skill > bs) { bs = k.skill; best = c; } });
        if (best) { const ds = AL.dateSeries(Rn, 'T1', 'ADP', best, Rn.Y, sp, e), b = AL.boot(ds.d, 20, 2000, 13), a = AL.skillOf(Rn, 'T1', 'ADP', sp, e), x = AL.skillOf(Rn, 'T1', best, sp, e);   // d = loss(fixed) - loss(ADP): positive = adaptive better
          OUT[f].h[h].E = b ? { fixed: best, valSkillFixed: bs, skillAdp: a && a.skill, skillFixed: x && x.skill, meanDiff: b.mean, p: b.p, nDates: ds.d.length } : { fixed: best, none: 'too few dates' }; } } catch (err) { OUT[f].h[h].E = { err: String(err.message || err) }; } }
    console.log('\n  h' + h, 'rows', Rn.R.length, ((Date.now() - t1) / 1000).toFixed(0) + 's', Object.keys(J).map(tg => tg + ':' + J[tg].sel + ' v' + J[tg].cand[J[tg].sel].v + ' h' + J[tg].cand[J[tg].sel].h + ' p' + J[tg].p.toFixed(3)).join(' | ')); }
  fs.writeFileSync('am-' + f + '.json', JSON.stringify(OUT[f])); }
