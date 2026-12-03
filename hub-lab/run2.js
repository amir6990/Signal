'use strict';
/* Phase 2 runner: pre-register -> walk-forward on REAL history -> verdict -> lessons -> derive variants from the lessons -> pre-register -> run -> final BH over ALL trials. */
const fs = require('fs'), path = require('path'), lab = require('./lab'), V = require('./val'), W = require('./wf'), Fm = require('./families');
const L = require('../hub-research/lib/load.js'), COSTS = require('../hub-research/costs40.json');
const ROUND = process.env.LAB_ROUND || 'all', VER = 'p2-d45', QUICK = !!process.env.LAB_QUICK;
const rows2X = rows => L.prep(rows);
const DQ = {};   // data-quality log: dropped isolated spikes (bad prints) in non-stock series
function cleanRows(key, rows) { const out = []; let last = null, dropped = 0; for (let i = 0; i < rows.length; i++) { const r = rows[i], c = r.close; let bad = false;
    if (last != null) { const ratio = c / last; if (!(c > 0) || ratio < 0.05) bad = true; else if (ratio > 3 || ratio < 0.4) { for (let j = i + 1; j <= Math.min(rows.length - 1, i + 3); j++) { const q = rows[j].close / last; if (q > 0.7 && q < 1.3) { bad = true; break; } } } }
    if (bad) { dropped++; continue; } out.push(r); last = c; } DQ[key] = dropped; return out; }
function universes() {
  const st = L.stocks().filter(s => s.cls === 'stock' && s.rows.length >= 900).map(s => ({ s, med: V.mean(s.rows.slice(-500).map(r => r.val || 0)) })).sort((a, b) => b.med - a.med).slice(0, QUICK ? 14 : 40).map(o => ({ key: o.s.key, X: rows2X(o.s.rows) }));
  const tg = L.tgju(), pick = (cls, keys) => keys.map(k => tg.find(x => x.key === k && x.cls === cls)).filter(Boolean)
    .map(x => ({ key: x.key, X: rows2X(cleanRows(x.key + '/' + cls, x.rows)) }));
  return { stock: { U: st, cost: 'stock', minAssets: 10, label: 'سهام بورس (۴۰ نماد پرمعامله)' }, gold: { U: pick('gold', ['g:geram18', 'g:geram24', 'g:mesghal', 'g:sekee', 'g:sekeb', 'g:nim', 'g:rob']), cost: 'gold', minAssets: 3, label: 'طلا و سکه' }, fx: { U: pick('fx', ['g:price_dollar_rl', 'g:crypto-tether-irr', 'g:price_eur', 'g:price_aed']), cost: 'fx', minAssets: 3, label: 'ارز' } };
}
const fa = { donchian: 'Donchian', smacross: 'SMAcross', rsirev: 'RSIrev', momentum: 'Momentum', pullback: 'Pullback' };
const expId = (cls, fam, filter) => 'd45-' + cls + '-' + fam + (filter ? '-' + filter : '') + '-v' + (filter ? 2 : 1);
function register(cls, U, fam, filter, derivedFrom, extraHypo) {
  const spec = { family: fam, filter: filter || null }, id = expId(cls, fam, filter), F = Fm.F[fam];
  return lab.register({ id, type: 'strategy', strategy: fa[fam] + '/' + cls, version: filter ? 2 : 1, idea: F.fa + ' روی ' + U.label, hypothesis: F.hypo + (extraHypo ? ' ' + extraHypo : ''), assetClass: cls, symbols: U.U.map(a => a.key), horizon: 'روزانه', period: 'Walk-forward: ۴۰٪ اول فقط آموزش، ۴ بازهٔ پیاپی خارج از نمونه با انتخاب پارامتر فقط روی گذشته', regimes: 'روند بازار (EW بالا/پایین ۲۰۰ روزه)، نوسان (کم/زیاد)', data: 'تاریخچهٔ منتشرشدهٔ بازار (hub/data)؛ سهام با تعدیل افزایش سرمایه/تجزیه', features: 'قیمت و حجم؛ همهٔ شاخص‌ها علّی', rules: { grid: F.grid, filter: filter || null }, params: spec, codeRef: 'hub-lab/families.js@' + lab.hash(F.grid), cost: { source: 'hub-research/costs40.json (' + U.cost + ')', base: COSTS.cls[U.cost].base.total, pess: COSTS.cls[U.cost].pessimistic.total, note: 'فرض‌های برچسب‌خورده؛ بخشی بدون منبع رسمی' },
    backtest: { fill: 'باز شدن روز بعد؛ قفل دامنه: خرید لغو/فروش معوق؛ بدون کوتاه‌فروشی', folds: W.FOLDS, train0: W.TRAIN0 }, derivedFrom: derivedFrom || undefined,
    accept: { A1: 'q<0.05 (BH روی همهٔ آزمایش‌های این خانواده) برای میانگین برتری روزانهٔ OOS نسبت به معیار هم‌میانگین‌مواجهه (بوت‌استرپ بلوکی ۲۰ روزه)', A2: 'امید ریاضی هر معامله پس از هزینهٔ پایه >0 و میانگین بازده OOS زیر هزینهٔ بدبینانه >0', A3: 'برتری مثبت در ≥۳ از ۴ بازه', A4: 'DSR≥0.95 و PBO<0.5', A5: 'حداقل ۱۰۰ معامله OOS و حداقل ' + U.minAssets + ' دارایی (نمونهٔ ناکافی ⇒ بی‌نتیجه)', B: derivedFrom ? 'بهبود نسبت به نسخهٔ قبل: میانگین اختلاف برتری روزانه>0 با p<0.05 (بوت‌استرپ بلوکی)' : null, numeric: { q: W.ACCEPT.q, minTrades: W.ACCEPT.minTrades, minAssets: U.minAssets, foldsPos: W.ACCEPT.foldsPos, dsr: W.ACCEPT.dsr, pbo: W.ACCEPT.pbo } }, regime_note: 'برآورد فقط دورهٔ موجود در داده؛ بقای نمادها کنترل نشده (همهٔ نمادهای سهام هنوز معامله می‌شوند)' });
}
function runOne(cls, U, fam, filter) { const costs = { base: COSTS.cls[U.cost].base.total, pess: COSTS.cls[U.cost].pessimistic.total }; return W.procedure(U.U, fam, filter ? { filter } : {}, costs); }
function bh(ps) { const idx = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), m = ps.length, q = new Array(m); let prev = 1; for (let k = m - 1; k >= 0; k--) { const v = Math.min(prev, idx[k][0] * m / (k + 1)); q[idx[k][1]] = v; prev = v; } return q; }
const out = [];   // {id, cls, fam, filter, res}
function finalize(list) {   // BH over every trial run so far in this family; write results
  const ps = list.map(x => isFinite(x.res.excess.p) ? x.res.excess.p : 1), qs = bh(ps);
  list.forEach((x, i) => { const r = x.res, vd = W.verdict(r, qs[i], x.U.minAssets), A = vd.A;
    const e = lab.experiments().find(z => z.id === x.id), prev = x.prev;
    let impr = null, imprP = null; if (prev) { const d = Array.from(r.series.ex, (v, k) => v - prev.res.series.ex[k]), bp = V.blockP(d, 20, 2000, 17); impr = bp.mean > 0 && bp.p < 0.05; imprP = bp.p; }
    const gross = r.metrics.expectancy + (e.cost.base);
    lab.result(x.id, { verdict: vd.v, model: x.fam + (x.filter ? '+' + x.filter : ''), stats: { q: +qs[i].toFixed(4), p: +r.excess.p.toFixed(4), indep: r.nTrades, nPos: r.foldsPos, nPeriods: 4, dsr: r.dsr, pbo: r.pbo.pbo }, netEv: r.metrics.expectancy, grossEv: gross, netPessMean: r.netPess.mean, dsr: r.dsr, pbo: r.pbo.pbo, criteria: A, improvedVsPrev: impr, improvedP: imprP,
      oos: { from: r.oos.from, to: r.oos.to, days: r.oos.days, excessDailyMean: r.excess.mean, excessCI95: [r.excess.lo, r.excess.hi], netDailyMean: r.net.mean, exposure: r.exposure, metrics: r.metrics, folds: r.folds, missedEntries: r.missedEntries }, regimes: r.regimes, goodWhen: Object.keys(r.regimes).filter(k => r.regimes[k].days >= 60 && r.regimes[k].excess > 0).map(k => k + ': ' + (r.regimes[k].excess * 100).toFixed(3) + '٪/روز'), badWhen: Object.keys(r.regimes).filter(k => r.regimes[k].days >= 60 && r.regimes[k].excess < 0).map(k => k + ': ' + (r.regimes[k].excess * 100).toFixed(3) + '٪/روز'),
      limits: ['بقای نمادها کنترل‌نشده', Object.keys(DQ).filter(k => DQ[k] && k.split('/')[1] === e.assetClass).length ? 'نقاط پرت/چاپ اشتباه حذف‌شده: ' + JSON.stringify(DQ) : 'بدون حذف داده', 'هزینه‌ها فرض‌های برچسب‌خورده‌اند', r.nAssets < 10 ? 'تعداد دارایی کم و همبسته؛ مستقل مؤثر کمتر از شمار نمادهاست' : 'همبستگی مقطعی با بوت‌استرپ تاریخ‌-بلوکی لحاظ شده'], failure: vd.v === 'rejected' || vd.v === 'trial' ? Object.keys(A).filter(k => !A[k]).join('،') + ' برقرار نشد' : null });
    x.verdict = vd.v; x.q = qs[i]; });
}
function main() {
  const T0 = Date.now(), Us = universes(); console.log('universes', Object.keys(Us).map(k => k + ':' + Us[k].U.length).join(' '), '| data-quality drops', JSON.stringify(DQ));
  const r1 = []; Object.keys(Us).forEach(cls => Object.keys(fa).forEach(fam => { const e = register(cls, Us[cls], fam, null); const res = runOne(cls, Us[cls], fam, null); r1.push({ id: e.id, cls, fam, filter: null, res, U: Us[cls] }); process.stdout.write('.'); }));
  console.log('\nround1', ((Date.now() - T0) / 1000).toFixed(0) + 's'); finalize(r1);
  r1.forEach(x => console.log(x.id.padEnd(34), x.verdict.padEnd(12), 'q=' + x.q.toFixed(3), 'exc/day=' + (x.res.excess.mean * 1e4).toFixed(2) + 'bp', 'folds+' + x.res.foldsPos, 'trades=' + x.res.nTrades, 'dsr=' + (x.res.dsr || NaN).toFixed(2), 'pbo=' + x.res.pbo.pbo.toFixed(2)));
  lab.extractLessons();
  /* round 2: derived ONLY from round-1 lessons — a trend filter where the family loses in down-trends; a calm-volatility filter where it loses in high volatility. Pre-registered before running. */
  const r2 = []; r1.forEach(x => { if (x.verdict === 'accepted') return; const R = x.res.regimes; let f = null, why = '';
    if (R.down && R.down.days >= 60 && R.down.excess < 0 && R.up && R.up.excess > 0) { f = 'trend'; why = 'درس مرحلهٔ ۱: برتری در روند نزولی بازار منفی (' + (R.down.excess * 1e4).toFixed(1) + ' bp/روز) و در روند صعودی مثبت. فرضیهٔ توضیحی: ورود فقط وقتی قیمت بالای میانگین ۲۰۰ روزهٔ خودش است، زیان رژیم نزولی را حذف می‌کند.'; }
    else if (R.wild && R.wild.days >= 60 && R.wild.excess < 0 && R.calm && R.calm.excess > 0) { f = 'calmvol'; why = 'درس مرحلهٔ ۱: برتری در نوسان بالا منفی و در نوسان کم مثبت. فرضیهٔ توضیحی: فیلتر نوسان پایین زیان دوره‌های پرنوسان را حذف می‌کند.'; }
    if (!f) return; const e = register(x.cls, x.U, x.fam, f, x.id, why); const res = runOne(x.cls, x.U, x.fam, f); r2.push({ id: e.id, cls: x.cls, fam: x.fam, filter: f, res, U: x.U, prev: x }); process.stdout.write('+'); });
  console.log('\nround2 derived variants:', r2.length);
  const all = r1.concat(r2); finalize(all);   // BH over every trial (round 1 + round 2): later rounds cannot be judged more leniently
  r2.forEach(x => console.log(x.id.padEnd(40), x.verdict.padEnd(12), 'q=' + x.q.toFixed(3), 'exc/day=' + (x.res.excess.mean * 1e4).toFixed(2) + 'bp', 'folds+' + x.res.foldsPos, 'trades=' + x.res.nTrades));
  const lessons = lab.extractLessons();
  all.forEach(x => { const e = lab.experiments().find(z => z.id === x.id), rs = e.result;
    if (x.prev) { const sName = e.strategy; lab.addVersion({ strategy: sName, change: 'افزودن فیلتر ' + x.filter, why: e.hypothesis, before: { id: x.prev.id, verdict: x.prev.verdict, excessBpPerDay: x.prev.res.excess.mean * 1e4, q: x.prev.q }, after: { id: x.id, verdict: x.verdict, excessBpPerDay: x.res.excess.mean * 1e4, q: x.q }, betterWhen: rs.goodWhen, worseWhen: rs.badWhen, codeHash: lab.hash([x.fam, x.filter]) }); }
    const act = x.verdict === 'accepted' ? 'paper-candidate' : x.verdict === 'trial' ? 'continue-testing' : x.verdict === 'inconclusive' ? 'insufficient-sample' : 'rejected';
    lab.decide({ strategy: e.strategy, version: e.version, experiment: x.id, action: act, reason: x.verdict === 'accepted' ? 'همهٔ معیارهای از پیش‌ثبت‌شده برقرار؛ فقط به Paper Trading می‌رود، نه به معاملهٔ واقعی' : 'معیارهای ناموفق: ' + Object.keys(rs.criteria).filter(k => !rs.criteria[k]).join('،'), evidence: { q: x.q, excessBpPerDay: x.res.excess.mean * 1e4, foldsPos: x.res.foldsPos, nTrades: x.res.nTrades } }); });
  const summary = { at: new Date().toISOString(), seconds: (Date.now() - T0) / 1000, nTrials: all.length, counts: all.reduce((m, x) => (m[x.verdict] = (m[x.verdict] || 0) + 1, m), {}), rows: all.map(x => ({ id: x.id, cls: x.cls, family: x.fam, filter: x.filter, verdict: x.verdict, q: x.q, excessBpPerDay: x.res.excess.mean * 1e4, ci95bp: [x.res.excess.lo * 1e4, x.res.excess.hi * 1e4], foldsPos: x.res.foldsPos, netEv: x.res.metrics.expectancy, netPessDailyBp: x.res.netPess.mean * 1e4, trades: x.res.nTrades, assets: x.res.nAssets, exposure: x.res.exposure, sharpe: x.res.metrics.sharpe, maxDD: x.res.metrics.maxDD, cagr: x.res.metrics.cagr, winRate: x.res.metrics.winRate, pf: x.res.metrics.profitFactor, dsr: x.res.dsr, pbo: x.res.pbo.pbo, regimes: x.res.regimes, derivedFrom: x.prev ? x.prev.id : null })) };
  fs.writeFileSync(path.join(lab.DIR, 'phase2-summary.json'), JSON.stringify(summary, null, 1)); console.log('summary', JSON.stringify(summary.counts), 'lessons', lessons.length, JSON.stringify(lab.metrics()));
}
main();
