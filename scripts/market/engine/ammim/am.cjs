// Altis AMMIM walk-forward test of one family, per horizon (same harness as the Finance Hub research run research/refit/am.js:
// AL.build, AL.run, AL.judge, AL.finalNow; nothing about the candidates, the split or the approval rules is changed).
// Usage: node am.cjs <family> <hist store> [shares file] [out dir]      -> <out dir>/am-<family>.json
const fs = require('fs'), path = require('path');
const { AL, open } = require('./lib.cjs');
const [f, hist, shares, outDir = '.'] = process.argv.slice(2);
if (!f || !hist) { console.error('usage: am.cjs <family> <hist store> [shares file] [out dir]'); process.exit(2); }
const HS = (process.env.H || '5,20,60').split(',').map(Number);
const t0 = Date.now(), F = open({ hist, shares }).family(f), P = AL.build(f, F.A, F.ext);
console.log(f, 'assets', P.A.length, 'features', P.names.length, 'L5', P.L5.join(','), 'build', ((Date.now() - t0) / 1000).toFixed(1) + 's');
const OUT = { n: P.A.length, names: P.names, L5: P.L5, from: P.cal[0], to: P.cal[P.cal.length - 1], keys: P.A.map((x) => [x.a.key, x.a.sym]), h: {} };
for (const h of HS) {
  const t1 = Date.now(), Rn = AL.run(P, h, {}); if (!Rn) { console.log('  h' + h, 'not enough data'); continue; }
  const J = AL.judge(Rn, { boot: 2000 }), fn = AL.finalNow(P, h);
  OUT.h[h] = { t: J, adp: AL.adpTable(Rn), oos: { from: Rn.cal[Rn.start], split: Rn.cal[Rn.split], to: Rn.cal[Rn.end], rows: Rn.R.length }, W: Rn.W, now: fn ? fn.now : null };
  console.log('  h' + h, 'rows', Rn.R.length, ((Date.now() - t1) / 1000).toFixed(0) + 's', Object.keys(J).map((tg) => tg + ':' + J[tg].sel + ' v' + J[tg].cand[J[tg].sel].v + ' h' + J[tg].cand[J[tg].sel].h + ' p' + J[tg].p.toFixed(3)).join(' | '));
}
fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, 'am-' + f + '.json'), JSON.stringify(OUT));
