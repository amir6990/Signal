'use strict';
/* Self-Improving Trading System — Phase 1 core. Three separate persistent memories (JSON/JSONL files, git-versioned):
   memory/experiments.jsonl  (what was run: spec, pre-registered acceptance, results, repro info)
   memory/lessons.json       (what was learned: scoped by asset class / horizon / regime, with evidence grade)
   memory/decisions.jsonl    (why a strategy was accepted / rejected / replaced; append-only)
   memory/strategies.json    (versions + comparison)
   Rules: acceptance criteria are written BEFORE the result; out-of-sample verdicts are never re-used for selection; every promotion is
   charged against the total number of trials (multiple-testing control); lessons carry an evidence grade, never "proven" without a causal test. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DIR = process.env.LAB_DIR || path.join(__dirname, 'memory');
const F = { exp: 'experiments.jsonl', dec: 'decisions.jsonl', les: 'lessons.json', str: 'strategies.json' };
const p = k => path.join(DIR, F[k]); fs.mkdirSync(DIR, { recursive: true });
const readL = k => fs.existsSync(p(k)) ? fs.readFileSync(p(k), 'utf8').split('\n').filter(Boolean).map(JSON.parse) : [];
const readJ = (k, d) => fs.existsSync(p(k)) ? JSON.parse(fs.readFileSync(p(k), 'utf8')) : d;
const writeJ = (k, o) => { const t = p(k) + '.tmp'; fs.writeFileSync(t, JSON.stringify(o, null, 1)); fs.renameSync(t, p(k)); };
const append = (k, o) => fs.appendFileSync(p(k), JSON.stringify(o) + '\n');
const hash = o => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 12);
const GRADE = { causal: 'علت اثبات‌شده (آزمون مداخله‌ای)', corr: 'همبستگی مشاهده‌شده', hyp: 'فرضیهٔ توضیحی (آزموده‌نشده)' };

/* ---- experiments ---- */
function register(e) {   // e: {id?, strategy, version, idea, hypothesis, assetClass, symbols, horizon, period, regimes, data, features, rules, params, codeRef, backtest, cost, accept, derivedFrom?, type}
  if (!e.hypothesis || !e.accept) throw new Error('experiment needs a pre-registered hypothesis and acceptance criteria');
  const id = e.id || hash([e.strategy, e.version, e.assetClass, e.horizon, e.hypothesis, e.params]); if (readL('exp').some(x => x.id === id)) return readL('exp').find(x => x.id === id);
  const rec = Object.assign({ at: new Date().toISOString(), status: 'registered', result: null }, e, { id }); append('exp', rec); return rec;
}
function result(id, res) {   // res: {stats, econ, strengths, weaknesses, failure, limits, verdict:'accepted|trial|rejected|inconclusive', oos:{...}}
  const all = readL('exp'), e = all.find(x => x.id === id); if (!e) throw new Error('unknown experiment ' + id);
  append('exp', Object.assign({}, e, { at: new Date().toISOString(), status: 'done', result: res })); return id;
}
function experiments() { const m = {}; readL('exp').forEach(e => { m[e.id] = e; }); return Object.keys(m).map(k => m[k]); }   // latest record per id

/* ---- post-experiment analysis (rule-based; labels the evidence class) ---- */
function analyze(e) {
  const r = e.result; if (!r) return null; const A = { id: e.id, overall: r.verdict, strengths: [], weaknesses: [], successCauses: [], failureCauses: [], goodWhen: [], badWhen: [], stability: null, limits: [], next: [] };
  const s = r.stats || {}; if (s.q != null) (s.q < 0.05 ? A.strengths : A.weaknesses).push('معنی‌داری پس از کنترل آزمون‌های چندگانه: q=' + s.q);
  if (s.nPos != null && s.nPeriods) { A.stability = s.nPos + '/' + s.nPeriods + ' دوره مثبت'; (s.nPos === s.nPeriods ? A.strengths : A.weaknesses).push('پایداری: ' + A.stability); }
  if (s.indep != null) { (s.indep >= 60 ? A.strengths : A.weaknesses).push('تعداد نتایج مستقل: ' + s.indep); if (s.indep < 60) A.limits.push('نمونهٔ مستقل کم (' + s.indep + ')؛ بازهٔ اطمینان پهن است.'); }
  if (r.netEv != null) (r.netEv > 0 ? A.strengths : A.weaknesses).push('امید ریاضی خالص پس از هزینه: ' + (r.netEv * 100).toFixed(2) + '٪');
  if (r.verdict === 'rejected' || r.verdict === 'trial') { if (r.failure) A.failureCauses.push({ grade: 'hyp', text: r.failure }); if (s.nPos != null && s.nPeriods && s.nPos < s.nPeriods) A.failureCauses.push({ grade: 'corr', text: 'در همهٔ دوره‌ها تکرار نشده' }); if (r.netEv != null && r.netEv <= 0 && r.grossEv > 0) A.failureCauses.push({ grade: 'corr', text: 'هزینه معاملات سود ناخالص را از بین برده' }); }
  if (r.verdict === 'accepted') A.successCauses.push({ grade: 'corr', text: 'برتری روی نرخ پایه در دادهٔ کنار‌گذاشته‌شده؛ علیت آزموده نشده است' });
  if (r.goodWhen) A.goodWhen = r.goodWhen; if (r.badWhen) A.badWhen = r.badWhen; (r.limits || []).forEach(x => A.limits.push(x)); return A;
}
/* ---- lessons: aggregated across experiments, scoped, graded ---- */
function extractLessons() {
  const E = experiments().filter(e => e.result && e.type === 'selection'), by = {}; const key = (...a) => a.join('|');
  E.forEach(e => { const k = key(e.assetClass, e.horizon); (by[k] = by[k] || []).push(e); });
  const L = []; const nTrials = E.length;
  Object.keys(by).forEach(k => { const g = by[k], [cls, h] = k.split('|'), ap = g.filter(x => x.result.verdict === 'accepted'), rj = g.filter(x => x.result.verdict === 'rejected'), tr = g.filter(x => x.result.verdict === 'trial');
    L.push({ cat: ap.length ? 'شرایط مناسب بازار / قواعد موفق' : 'الگوی شکست', scope: { assetClass: cls, horizon: +h }, text: cls + ' h' + h + ': ' + ap.length + ' پذیرفته، ' + tr.length + ' آزمایشی، ' + rj.length + ' ردشده از ' + g.length + ' آزمون', grade: 'corr', n: g.length, evidence: { accepted: ap.map(x => x.id), rejected: rj.map(x => x.id) } });
    const sel = {}; ap.forEach(x => { sel[x.result.model] = (sel[x.result.model] || 0) + 1; }); Object.keys(sel).forEach(m => { if (sel[m] >= 2) L.push({ cat: 'ویژگی‌های مؤثر', scope: { assetClass: cls, horizon: +h }, text: 'مدل «' + m + '» در ' + sel[m] + ' آزمون پذیرفته‌شدهٔ ' + cls + ' h' + h + ' انتخاب شد', grade: 'corr', n: sel[m] }); }); });
  // cross-cell: where does cost destroy gross edge?
  const cost = E.filter(e => e.result.grossEv > 0 && e.result.netEv != null && e.result.netEv <= 0); if (cost.length) L.push({ cat: 'محدودیت‌های اجرا', scope: {}, text: cost.length + ' آزمون پس از هزینهٔ پایه امید ریاضی ناخالص مثبت را از دست دادند — پذیرش باید همیشه «خالص» باشد', grade: 'corr', n: cost.length });
  strategyLessons().forEach(x => L.push(x));
  L.forEach(l => { l.gradeFa = GRADE[l.grade]; l.nTrialsTotal = nTrials; }); writeJ('les', { at: new Date().toISOString(), nTrials, lessons: L }); return L;
}

/* ---- lessons from rule-based strategy experiments (type 'strategy'); evidence grade is always observed correlation or hypothesis — never causal ---- */
function strategyLessons() {
  const E = experiments().filter(e => e.result && e.type === 'strategy'), L = [], fa = (a, b) => a + ' · ' + b;
  E.forEach(e => { const r = e.result, sc = { assetClass: e.assetClass, horizon: e.horizon, family: e.params && e.params.family, filter: e.params && e.params.filter || null, version: e.version };
    const tag = fa(e.strategy, 'v' + e.version);
    if (r.verdict === 'rejected' || r.verdict === 'trial') { const why = []; if (r.stats && r.stats.q != null && r.stats.q >= 0.05) why.push('برتری آماری پس از کنترل آزمون‌های چندگانه معنادار نیست (q=' + r.stats.q.toFixed(3) + ')'); if (r.grossEv > 0 && r.netEv <= 0) why.push('امید ریاضی ناخالص مثبت بود ولی هزینه آن را از بین برد'); if (r.netPessMean != null && r.netPessMean <= 0) why.push('زیر هزینهٔ بدبینانه سودآور نیست'); if (r.dsr != null && r.dsr < 0.95) why.push('شاخص شارپ تعدیل‌شده (DSR=' + r.dsr.toFixed(2) + ') کمتر از ۰٫۹۵'); if (r.pbo != null && r.pbo >= 0.5) why.push('احتمال بیش‌برازش انتخاب پارامتر (PBO=' + r.pbo.toFixed(2) + ')'); if (why.length) L.push({ cat: 'الگوی شکست', scope: sc, grade: 'corr', text: tag + ' (' + (r.verdict === 'trial' ? 'آزمایشی' : 'ردشده') + '): ' + why.join('؛ ') + '.', from: e.id }); }
    if (r.verdict === 'accepted') L.push({ cat: 'قوانین موفق ورود', scope: sc, grade: 'corr', text: tag + ' همهٔ معیارهای از پیش‌ثبت‌شده را در دادهٔ کنارگذاشته گذراند؛ علیت آزموده نشده و هنوز Paper Trading لازم است.', from: e.id });
    const R = r.regimes || {}; ['down', 'wild'].forEach(k => { if (R[k] && R[k].days >= 60 && R[k].excess != null) L.push({ cat: R[k].excess < 0 ? 'شرایط نامناسب بازار' : 'شرایط مناسب بازار', scope: sc, grade: 'corr', text: tag + ': در رژیم «' + (k === 'down' ? 'روند نزولی بازار' : 'نوسان بالا') + '» برتری روزانه نسبت به معیار هم‌نوسان ' + (R[k].excess * 100).toFixed(3) + '٪ (' + R[k].days + ' روز، مشاهده‌ای).', from: e.id }); });
    if (e.derivedFrom && r.improvedVsPrev != null) L.push({ cat: 'روش‌های موفق اعتبارسنجی', scope: sc, grade: 'corr', text: tag + ' نسبت به ' + e.derivedFrom + ': ' + (r.improvedVsPrev ? 'بهبود مستقل نشان داد' : 'بهبود مستقل نشان نداد') + ' (p=' + (r.improvedP != null ? r.improvedP.toFixed(3) : '—') + ').', from: e.id }); });
  return L; }
/* ---- next-experiment generator: ranked by information value, each linked to the lesson/experiment it came from ---- */
function nextExperiments(limit) {
  const E = experiments(), out = [], tried = new Set(E.map(e => e.hypothesis));
  E.filter(e => e.result && e.result.verdict === 'trial' && e.type === 'selection').forEach(e => { const s = e.result.stats || {}; const gap = s.q != null ? Math.max(0, s.q - 0.05) : 0.5; out.push({ info: 1 / (1 + gap * 10) * (s.indep ? Math.min(1, 80 / s.indep) : 0.5), from: e.id, hypothesis: 'تأیید مجدد «' + e.assetClass + ' h' + e.horizon + ' ' + e.target + '» روی دادهٔ جدید پس از انباشت نمونهٔ مستقل بیشتر', change: 'بدون تغییر مدل؛ فقط دادهٔ جدید (آزمون خارج از نمونهٔ بعدی)', fixes: 'نمونهٔ مستقل کم / q مرزی', metric: 'q<0.05 و پایداری در همهٔ دوره‌ها و EV خالص>0', accept: 'همهٔ سه شرط', reject: 'q>0.2 یا EV خالص≤0' }); });
  E.filter(e => e.result && e.result.grossEv > 0 && e.result.netEv != null && e.result.netEv <= 0).forEach(e => out.push({ info: 0.8, from: e.id, hypothesis: 'اعمال آستانهٔ سیگنال بالاتر (پوشش کمتر) باعث مثبت‌شدن EV خالص در ' + e.assetClass + ' h' + e.horizon + ' می‌شود', change: 'افزودن فیلتر آستانهٔ امتیاز (روی دادهٔ توسعه تنظیم، روی holdout ارزیابی)', fixes: 'هزینه معاملات سود را می‌خورد', metric: 'EV خالص holdout', accept: 'EV خالص>0 و n≥30', reject: 'EV خالص≤0' }));
  const cls = {}; E.filter(e => e.type === 'selection').forEach(e => { const c = cls[e.assetClass] = cls[e.assetClass] || { n: 0, ap: 0 }; c.n++; if (e.result && e.result.verdict === 'accepted') c.ap++; });
  Object.keys(cls).filter(c => cls[c].n >= 4 && cls[c].ap === 0).forEach(c => out.push({ info: 0.6, from: 'lesson:' + c, hypothesis: 'خانوادهٔ ویژگی متفاوت (مثلاً ساختار بازار/نقدشوندگی) برای «' + c + '» لبهٔ آزمون‌پذیر دارد', change: 'افزودن گروه ویژگی جدید با فرضیهٔ مکتوب', fixes: 'هیچ آزمون پذیرفته‌شده‌ای برای این کلاس نیست', metric: 'q<0.05 در holdout با کنترل تعداد آزمایش‌ها', accept: 'q<0.05', reject: 'q≥0.05 → ثبت به‌عنوان «ویژگی کم‌اثر»' }));
  const seen = new Set(); return out.filter(o => { if (tried.has(o.hypothesis) || seen.has(o.hypothesis)) return false; seen.add(o.hypothesis); return true; }).sort((a, b) => b.info - a.info).slice(0, limit || 10);
}

/* ---- next experiments for rule-based strategies: every item names its source experiment, hypothesis, change, expected fix, evaluation and accept/reject rule ---- */
function nextStrategyExperiments(limit) {
  const E = experiments().filter(e => e.type === 'strategy' && e.result), out = [];
  E.forEach(e => { const r = e.result, o = r.oos || {}, m = o.metrics || {}, base = { from: e.id, cls: e.assetClass, family: e.params && e.params.family };
    if ((r.verdict === 'trial' || r.verdict === 'inconclusive') && o.excessDailyMean > 0 && o.folds && o.folds.filter(f => f.meanExcess > 0).length >= 3) out.push(Object.assign({ info: 0.9, hypothesis: 'برتری مثبت و پایدار در بازه‌هاست ولی نمونهٔ مستقل کوچک است؛ افزودن شواهد مستقل (ابزارهای دیگر همان بازار، بازهٔ زمانی بیشتر یا Paper Trading) باید یا q را زیر ۰٫۰۵ ببرد یا برتری را رد کند.', change: 'بدون تغییر قاعده؛ فقط افزایش داده/زمان مستقل', fixes: 'نمونهٔ ناکافی و q بالا', evaluate: 'q پس از BH، تعداد معاملات، تکرار در بازه‌ها', accept: 'q<0.05 و باقی معیارهای A2–A5', reject: 'برتری در داده/زمان جدید صفر یا منفی شود' }, base));
    if (r.grossEv > 0 && r.netEv <= 0) out.push(Object.assign({ info: 0.85, hypothesis: 'سود ناخالص مثبت است ولی هزینه آن را می‌خورد؛ کاهش گردش (حداقل نگهداری یا آستانهٔ ورود سخت‌گیرانه‌تر) باید امید ریاضی خالص را مثبت کند.', change: 'افزودن حداقل نگهداری یا آستانهٔ سخت‌گیرانه', fixes: 'فرسایش هزینه', evaluate: 'امید ریاضی خالص، تعداد معاملات، امید ریاضی ناخالص', accept: 'امید ریاضی خالص>0 زیر هزینهٔ بدبینانه', reject: 'ناخالص هم صفر شود' }, base));
    if (r.verdict === 'rejected' && o.excessDailyMean < 0 && !e.params.filter) out.push(Object.assign({ info: 0.55, hypothesis: 'این خانواده روی ' + e.assetClass + ' پس از هزینه از معیار هم‌میانگین‌مواجهه ضعیف‌تر است؛ فقط نسخه با افق نگهداری بلندتر (گردش کمتر) ارزش آزمودن دارد، نه پارامتر بیشتر.', change: 'افق نگهداری/سیگنال کندتر', fixes: 'گردش بالا', evaluate: 'برتری روزانه OOS و PBO', accept: 'q<0.05', reject: 'برتری منفی بماند' }, base)); });
  const cls = {}; E.forEach(e => { const c = cls[e.assetClass] = cls[e.assetClass] || { n: 0, rej: 0 }; c.n++; if (e.result.verdict === 'rejected') c.rej++; });
  Object.keys(cls).filter(c => cls[c].n >= 5 && cls[c].rej / cls[c].n >= 0.8).forEach(c => out.push({ info: 0.7, from: 'lesson:' + c, cls: c, hypothesis: 'قواعد تکنیکال ساده برای «' + c + '» لبهٔ پس از هزینه ندارند؛ خانوادهٔ ورودی متفاوت (مثلاً حجم/نقدشوندگی/اختلاف قیمت با ارزش ذاتی صندوق) فرضیهٔ جدیدی است که باید از صفر پیش‌ثبت شود.', change: 'خانوادهٔ ویژگی جدید، نه پارامتر بیشتر', fixes: 'شکست همهٔ خانواده‌های فعلی', evaluate: 'همان A1–A5', accept: 'همهٔ معیارها', reject: 'q≥0.05' }));
  const seen = new Set(); return out.filter(o => { const k = (o.cls || '') + '|' + (o.family || '') + '|' + o.hypothesis.slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.info - a.info).slice(0, limit || 10); }
/* ---- decisions + strategy versions ---- */
function decide(d) { if (!d.strategy || !d.action || !d.reason) throw new Error('decision needs strategy, action, reason'); const r = Object.assign({ at: new Date().toISOString() }, d); append('dec', r); return r; }
function decisions() { return readL('dec'); }
function addVersion(v) { const S = readJ('str', { strategies: {} }), s = S.strategies[v.strategy] = S.strategies[v.strategy] || { versions: [], active: null }; const n = s.versions.length + 1; s.versions.push({ v: n, at: new Date().toISOString(), change: v.change, why: v.why, before: v.before || null, after: v.after || null, betterWhen: v.betterWhen || null, worseWhen: v.worseWhen || null, codeHash: v.codeHash || null }); writeJ('str', S); return n; }
function promote(strategy, version, evidence) {   // replace only with independent-test improvement; rollback = promote(old version)
  const S = readJ('str', { strategies: {} }), s = S.strategies[strategy]; if (!s) throw new Error('unknown strategy'); const cur = s.versions.find(x => x.v === s.active), nw = s.versions.find(x => x.v === version);
  if (!nw) throw new Error('unknown version'); if (cur && version !== s.active && !(evidence && evidence.oosBetter === true && evidence.baselineBetter === true)) { decide({ strategy, action: 'rejected-replacement', reason: 'نسخهٔ ' + version + ' در آزمون مستقل بهتر از نسخهٔ ' + s.active + ' نبود یا مدرک ارائه نشد', evidence }); return false; }
  s.active = version; writeJ('str', S); decide({ strategy, action: 'promoted', reason: (evidence && evidence.reason) || 'ارتقا با مدرک مستقل', evidence }); return true; }
function strategies() { return readJ('str', { strategies: {} }).strategies; }
function metrics() {   // project-level success measure: not the count of experiments, but how many beat baseline / prior version
  const E = experiments().filter(e => e.result), n = E.length, by = v => E.filter(e => e.result.verdict === v).length, imp = E.filter(e => e.derivedFrom && e.result.improvedVsPrev != null);
  return { experiments: E.length, registered: experiments().length, accepted: by('accepted'), trial: by('trial'), rejected: by('rejected'), inconclusive: by('inconclusive'), derived: imp.length, improved: imp.filter(e => e.result.improvedVsPrev).length, lessons: (readJ('les', { lessons: [] }).lessons || []).length, decisions: decisions().length };
}
module.exports = { nextStrategyExperiments, strategyLessons, register, result, experiments, analyze, extractLessons, nextExperiments, decide, decisions, addVersion, promote, strategies, metrics, readJ, hash, GRADE, DIR };
