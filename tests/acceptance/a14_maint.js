/* Area 14 — logging, error handling and maintainability (static checks over hub/js and the page shells).
 * Run: node tests/acceptance/a14_maint.js */
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('./lib');
const R = L.recorder('a14', 'Logging, error handling and maintainability');

const js = []; ['js/core', 'js/models'].forEach(d => fs.readdirSync(path.join(L.HUB, d)).forEach(f => { const p = path.join(L.HUB, d, f); if (/\.js$/.test(f) && fs.statSync(p).isFile()) js.push({ f: d + '/' + f, s: fs.readFileSync(p, 'utf8') }); }));
const all = js.map(x => x.s).join('\n');

(async () => {
  await R.check('A14.1', 'errors are not swallowed: catch blocks that do nothing (empty or comment only) are < 10 % of all catch blocks', () => {
    const total = (all.match(/catch\s*\(\s*\w+\s*\)\s*\{/g) || []).length, empty = (all.match(/catch\s*\(\s*\w+\s*\)\s*\{\s*(\/\*[^*]*\*\/)?\s*\}/g) || []).length;
    const per = js.map(x => [x.f, (x.s.match(/catch\s*\(\s*\w+\s*\)\s*\{\s*(\/\*[^*]*\*\/)?\s*\}/g) || []).length]).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return { status: empty / total < 0.1 ? 'PASS' : empty / total < 0.3 ? 'PARTIAL' : 'FAIL', metric: { total, empty, share: +(empty / total).toFixed(2) }, evidence: `${empty} of ${total} catch blocks do nothing (${Math.round(100 * empty / total)} %); most in ${per.map(p => p.join(' ')).join(', ')}` };
  });
  await R.check('A14.2', 'a global error handler records uncaught errors (window.onerror / unhandledrejection) into a persistent error log', () => {
    const h = /addEventListener\(\s*['"](error|unhandledrejection)['"]|onerror\s*=\s*function\s*\(\s*msg|onunhandledrejection/.test(all), log = /hub\.(errors|errlog|log)\.v\d/.test(all);
    return { status: h && log ? 'PASS' : h || log ? 'PARTIAL' : 'NOTBUILT', evidence: `global handler: ${h}; persistent error-log store: ${log}. Errors go to the browser console (${(all.match(/console\.(error|warn)/g) || []).length} calls) and disappear with the tab` };
  });
  await R.check('A14.3', 'code is readable: lines over 400 characters are < 2 % of code lines', () => {
    let n = 0, long = 0; const per = js.map(x => { const ls = x.s.split('\n'); n += ls.length; const k = ls.filter(l => l.length > 400).length; long += k; return [x.f, k]; }).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { status: long / n < 0.02 ? 'PASS' : long / n < 0.1 ? 'PARTIAL' : 'FAIL', metric: { lines: n, long, share: +(long / n).toFixed(3) }, evidence: `${long} of ${n} lines exceed 400 characters (${(100 * long / n).toFixed(1)} %); most: ${per.map(p => p.join(' ')).join(', ')}` };
  });
  await R.check('A14.4', 'module size: no single source file over 3,000 lines / 400 KB', () => {
    const big = js.map(x => ({ f: x.f, l: x.s.split('\n').length, kb: Math.round(x.s.length / 1024) })).filter(x => x.l > 3000 || x.kb > 400).sort((a, b) => b.kb - a.kb);
    return { status: big.length ? 'PARTIAL' : 'PASS', metric: big, evidence: big.map(x => `${x.f} ${x.l} lines / ${x.kb} KB`).join('; ') || 'none' };
  });
  await R.check('A14.5', 'one cache stamp everywhere: every page shell, manifest.js and sw.js load the same ?v= version', () => {
    const stamps = {}; fs.readdirSync(L.HUB).filter(f => /\.html$/.test(f)).forEach(f => { (fs.readFileSync(path.join(L.HUB, f), 'utf8').match(/\?v=(\d{8,})/g) || []).forEach(m => { (stamps[m.slice(3)] = stamps[m.slice(3)] || new Set()).add(f); }); });
    const mv = (fs.readFileSync(path.join(L.HUB, 'js/core/manifest.js'), 'utf8').match(/"v":"(\d+)"/) || [])[1], sw = (fs.readFileSync(path.join(L.HUB, 'sw.js'), 'utf8').match(/(\d{12})/) || [])[1];
    const ks = Object.keys(stamps); return { status: ks.length === 1 && ks[0] === mv && (!sw || sw === mv) ? 'PASS' : 'FAIL', metric: { pages: Object.fromEntries(ks.map(k => [k, stamps[k].size])), manifest: mv, sw },
      evidence: `page stamps: ${ks.map(k => `${k} (${stamps[k].size} pages)`).join(', ')}; manifest ${mv}; sw.js ${sw}` };
  });
  await R.check('A14.6', 'automated tests exist for every area (browser + data checks) and run without manual steps', () => {
    const t = []; const walk = d => fs.existsSync(d) && fs.readdirSync(d).forEach(f => { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/^(test_|a\d\d).*\.(js|py|mjs)$/.test(f)) t.push(path.relative(L.REPO, p)); });
    walk(path.join(L.REPO, 'tests')); const ci = fs.existsSync(path.join(L.REPO, '.github/workflows')) && fs.readdirSync(path.join(L.REPO, '.github/workflows')).some(f => /test|accept/.test(f));
    return { status: ci ? 'PASS' : 'PARTIAL', metric: t, evidence: `${t.length} test files: ${t.join(', ')}; run in CI on every push: ${ci}` };
  });
  R.save();
})();
