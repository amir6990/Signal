'use strict';
/* Paper-trading registry and monitor. NO orders are ever placed. A strategy can be registered ONLY if its experiment is 'accepted' and the decision memory says paper-candidate.
   The frozen spec/params/universe come from the experiment record; forward signals are evaluated on data AFTER the freeze date with the same simulator.
   Operational use is a human decision: the monitor can only say "awaiting-user-approval", "degraded" or "keep-paper". */
const fs = require('fs'), path = require('path'), lab = require('./lab'), Fm = require('./families'), B = require('./bt');
const file = () => path.join(lab.DIR, 'paper.jsonl'), read = () => fs.existsSync(file()) ? fs.readFileSync(file(), 'utf8').split('\n').filter(Boolean).map(JSON.parse) : [], add = o => fs.appendFileSync(file(), JSON.stringify(o) + '\n');
const MIN_TRADES = 30;
function register(expId, freezeDate, opts) {
  const e = lab.experiments().find(x => x.id === expId); if (!e || !e.result) throw new Error('unknown or unfinished experiment');
  if (e.result.verdict !== 'accepted') throw new Error('only an ACCEPTED experiment can enter paper trading (this one is ' + e.result.verdict + ')');
  const d = lab.decisions().filter(x => x.experiment === expId).pop(); if (!d || d.action !== 'paper-candidate') throw new Error('decision memory has no paper-candidate decision for ' + expId);
  const folds = e.result.oos && e.result.oos.folds || [], last = folds[folds.length - 1]; if (!last) throw new Error('no frozen parameters in the experiment record');
  const rec = { type: 'register', at: new Date().toISOString(), exp: expId, strategy: e.strategy, version: e.version, freezeDate, spec: { family: e.params.family, filter: e.params.filter || null, params: last.chosen, stopK: 0 }, symbols: e.symbols, cost: e.cost.base,
    expect: { netEv: e.result.netEv, tradesPerYear: e.result.oos.metrics.tradesPerYear, winRate: e.result.oos.metrics.winRate, excessDaily: e.result.oos.excessDailyMean, tradeSd: opts && opts.tradeSd || null }, validUntil: opts && opts.validUntil || null };
  add(rec); lab.decide({ strategy: e.strategy, version: e.version, experiment: expId, action: 'paper-started', reason: 'ثبت در Paper Trading؛ هیچ سفارشی ارسال نمی‌شود', evidence: { freezeDate } }); return rec;
}
function registered() { return read().filter(r => r.type === 'register'); }
function forward(U, reg) {   // U:[{key,X}] full histories up to today; returns paper trades whose ENTRY is after the freeze date + today's open signals
  const trades = [], today = []; U.filter(a => reg.symbols.includes(a.key)).forEach(a => { const b = Fm.build(a.X, { family: reg.spec.family, params: reg.spec.params, filter: reg.spec.filter, stopK: reg.spec.stopK }), R = B.sim(a.X, b.sig, Object.assign({ cost: reg.cost }, b.opt));
    R.trades.filter(t => t.d0 > reg.freezeDate).forEach(t => trades.push(Object.assign({ key: a.key }, t)));
    const n = a.X.n - 1; if (b.sig.enter[n] && (!b.opt.filter || b.opt.filter[n])) today.push({ key: a.key, date: a.X.d[n], action: 'enter-next-open' }); if (b.sig.exit[n]) today.push({ key: a.key, date: a.X.d[n], action: 'exit-next-open' }); });
  return { trades, today }; }
function monitor(reg, fwd) {   // compare realised paper results with what the backtest promised
  const n = fwd.trades.length, m = n ? fwd.trades.reduce((s, t) => s + t.ret, 0) / n : null, sd = n > 1 ? Math.sqrt(fwd.trades.reduce((s, t) => s + (t.ret - m) ** 2, 0) / (n - 1)) : null, ex = reg.expect.netEv; let status = 'keep-paper', why = 'معاملات کافی نیست (' + n + ' از ' + MIN_TRADES + ')';
  if (n >= MIN_TRADES) { const se = sd / Math.sqrt(n); if (m < 0 || (ex != null && m < ex - 2 * se)) { status = 'degraded'; why = 'میانگین بازده کاغذی ' + (m * 100).toFixed(2) + '٪ پایین‌تر از انتظار بک‌تست (' + (ex * 100).toFixed(2) + '٪) یا منفی است'; } else { status = 'awaiting-user-approval'; why = 'عملکرد کاغذی با انتظار سازگار است؛ تصمیم استفادهٔ عملیاتی با کاربر است، نه سیستم'; } }
  return { exp: reg.exp, n, meanNet: m, sd, expected: ex, status, why, openSignals: fwd.today }; }
module.exports = { register, registered, forward, monitor, MIN_TRADES };
