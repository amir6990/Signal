// BH for phase-2 tests: C (volatility, denominator 54) and B (direction, denominator 36) are separate families; unrun tests stay at p = 1.
const fs = require('fs'), path = require('path'), OUT = process.env.OUT || path.join(__dirname, 'out'), FAM = { vol: 54, dir: 36 };
const rows = [], COV = []; fs.readdirSync(OUT).filter(f => /^phase2-.*\.json$/.test(f)).forEach(f => { const X = JSON.parse(fs.readFileSync(path.join(OUT, f))); Object.keys(X.results).forEach(fam => Object.keys(X.results[fam]).forEach(h => { const J = X.results[fam][h]; if (!J) return; Object.keys(J).forEach(m => { if (m === '_cov') { COV.push({ fam, h: +h, cov: J[m] }); return; } rows.push(Object.assign({ fam, h: +h, m }, J[m])); }); })); });
const DIAG = rows.filter(r => r.m === 'DRIFT'), INC = rows.filter(r => /\|DRIFT/.test(r.m)); const seen = {}; const R = rows.filter(r => r.m !== 'DRIFT' && !/\|/.test(r.m)).filter(r => { const k = r.fam + r.h + r.m; if (seen[k]) return false; seen[k] = 1; return true; });
['vol', 'dir'].forEach(kind => { const S = R.filter(r => r.kind === kind).sort((a, b) => a.p - b.p), m = FAM[kind]; let prev = 1; for (let i = S.length - 1; i >= 0; i--) { prev = Math.min(prev, Math.min(1, S[i].p * m / (i + 1))); S[i].q = prev; } });
DIAG.forEach(r => console.log('DIAG drift-only', r.fam, 'h' + r.h, 'hold', (r.holdMean||0).toFixed(4), 'p', r.p.toFixed(4)));
const f4 = x => x == null ? 'NA' : x.toFixed(4); R.forEach(r => { r.st = r.q < 0.05 && r.valMean > 0 && r.nPos >= 2 && r.indep >= 10 ? 'approved' : r.holdMean > 0 && r.p < 0.1 ? 'trial' : r.holdMean <= 0 ? 'rejected' : 'none'; });
fs.writeFileSync(path.join(OUT, 'results-phase2.json'), JSON.stringify({ at: Date.now(), denominators: FAM, run: { vol: R.filter(r => r.kind === 'vol').length, dir: R.filter(r => r.kind === 'dir').length }, res: R }));
console.log('run', JSON.stringify({ vol: R.filter(r => r.kind === 'vol').length, dir: R.filter(r => r.kind === 'dir').length }), 'of', JSON.stringify(FAM));
R.filter(r => r.st !== 'rejected').sort((a, b) => a.p - b.p).slice(0, 14).forEach(r => console.log(r.fam, 'h' + r.h, r.m, r.st, 'val', f4(r.valMean), 'hold', f4(r.holdMean), 'p', r.p.toFixed(3), 'q', r.q.toFixed(2), 'thirds+', r.nPos, 'indep', r.indep));
const c = {}; R.forEach(r => c[r.st] = (c[r.st] || 0) + 1); console.log(JSON.stringify(c));

console.log('INCREMENTAL over drift-only (raw p; Bonferroni x' + INC.length + ' shown):'); INC.sort((a, b) => a.p - b.p).slice(0, 8).forEach(r => console.log(r.fam, 'h' + r.h, r.m, 'hold', f4(r.holdMean), 'val', f4(r.valMean), 'p', r.p.toFixed(4), 'bonf', Math.min(1, r.p * INC.length).toFixed(3), 'indep', r.indep));

console.log('COVERAGE of the nominal 80% interval (|h-day return| <= 1.2816*sqrt(h*variance forecast)):'); COV.forEach(c => console.log(c.fam, 'h' + c.h, Object.keys(c.cov).map(k => k + ' ' + (c.cov[k].cov == null ? 'NA' : (100 * c.cov[k].cov).toFixed(1) + '%')).join(' | ')));
fs.writeFileSync(path.join(OUT, 'coverage-phase2.json'), JSON.stringify(COV));
