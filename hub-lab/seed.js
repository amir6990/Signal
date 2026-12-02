'use strict';
/* Seeds the memory with the REAL Directive-38 selection experiments (results38.json) and attaches the Directive-40 M0 net-of-cost results.
   Nothing is invented: every field below is copied from those files; fields they do not contain stay null. */
const fs = require('fs'), path = require('path'), lab = require('./lab');
const OUT = process.env.D38OUT || '/home/claude/d38out', R = JSON.parse(fs.readFileSync(path.join(OUT, 'results38.json'), 'utf8'));
const m0 = {}; const M0 = path.join(OUT, 'm0'); if (fs.existsSync(M0)) fs.readdirSync(M0).filter(f => /^m0-/.test(f)).forEach(f => { const c = JSON.parse(fs.readFileSync(path.join(M0, f), 'utf8')); m0[c.f + '|' + c.h + '|' + c.tg] = c; });
const VER = { approved: 'accepted', trial: 'trial', rejected: 'rejected', none: 'inconclusive' }; let n = 0, withM0 = 0;
R.res.forEach(c => {
  const k = c.f + '|' + c.h + '|' + c.tg, mm = m0[k], S = mm && mm.models && mm.models.sel, A = S && S.all;
  const e = lab.register({ id: 'd38-' + c.f + '-h' + c.h + '-' + c.tg, type: 'selection', strategy: 'AMMIM/' + c.f, version: 'p-d38', idea: 'انتخاب مدل پیش‌بینی برای ' + c.f + ' افق ' + c.h + ' هدف ' + c.tg, hypothesis: 'مدل منتخب در ' + c.f + ' h' + c.h + ' ' + c.tg + ' بهتر از نرخ پایه (' + c.alt + ') در دادهٔ نگه‌داشته است',
    assetClass: c.f, horizon: c.h, target: c.tg, period: 'walk-forward با نگه‌داشته؛ دوره‌های مستقل', data: 'تاریخچهٔ کامل بازار (DATA_DIR)', accept: { q: '<0.05 (کنترل نرخ کشف نادرست)', periods: 'مثبت در همهٔ ۳ دوره', indep: '>=60 نتیجهٔ مستقل' }, prereg: 'directive-38-preregistration', cost: 'M0: هزینه به‌تفکیک کلاس (costs40.json)', codeRef: 'hub-research/am.js', derivedFrom: null });
  lab.result(e.id, { verdict: VER[c.st], model: c.sel, baseline: c.alt, stats: { q: c.q, p: c.p, indep: c.indep, nPos: c.nPos, nPeriods: 3, skillV: c.skillV, skillH: c.skillH }, grossEv: A && A.gross ? A.gross.mean : null, netEv: A && A.base ? A.base.mean : null, why: c.why, limits: c.ext ? ['برتری روی افق/دادهٔ تمدیدی بررسی شد'] : [] }); n++; if (A) withM0++;
});
lab.extractLessons(); console.log('experiments', n, 'with M0 net-of-cost', withM0, JSON.stringify(lab.metrics()));
