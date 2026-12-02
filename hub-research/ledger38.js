// directive 38, addendum L7 — immutable, hash-chained forecast and outcome ledger. There is NO edit/delete function: records are only appended.
// usage: node ledger38.js verify | head | ingest | grade | summary      (env: OUT = main results dir, OUT2 = H2–H9 dir, DATA_DIR)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), grade = require('./grade38.js');
const LED = path.join(__dirname, 'ledger'), FF = path.join(LED, 'forecasts.jsonl'), OF = path.join(LED, 'outcomes.jsonl'); fs.mkdirSync(LED, { recursive: true });
const canon = o => Array.isArray(o) ? '[' + o.map(canon).join(',') + ']' : o && typeof o === 'object' ? '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + canon(o[k])).join(',') + '}' : JSON.stringify(o);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function read(file) { if (!fs.existsSync(file)) return []; return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); }
function head(file) { const a = read(file), l = a[a.length - 1]; return l ? { seq: l.seq, hash: l.hash, ts: l.ts } : { seq: 0, hash: 'GENESIS', ts: null }; }
function append(file, recs, tsOverride) { let h = head(file), out = []; recs.forEach(rec => { const seq = h.seq + 1, ts = tsOverride || new Date().toISOString(), hash = sha(h.hash + '|' + seq + '|' + ts + '|' + canon(rec)); out.push(JSON.stringify({ seq, ts, prev: h.hash, rec, hash })); h = { seq, hash, ts }; }); if (out.length) fs.appendFileSync(file, out.join('\n') + '\n'); return out.length; }
function verify(file) { const a = read(file); let prev = 'GENESIS', pt = ''; for (let i = 0; i < a.length; i++) { const l = a[i]; if (l.seq !== i + 1) return { ok: false, at: i + 1, why: 'seq' }; if (l.prev !== prev) return { ok: false, at: l.seq, why: 'prev' }; if (sha(l.prev + '|' + l.seq + '|' + l.ts + '|' + canon(l.rec)) !== l.hash) return { ok: false, at: l.seq, why: 'hash' }; if (l.ts < pt) return { ok: false, at: l.seq, why: 'time' }; pt = l.ts; prev = l.hash; } return { ok: true, n: a.length, head: prev }; }
module.exports = { append, read, head, verify, canon, sha, FF, OF };
if (require.main !== module) return;
const OUT = process.env.OUT || '/home/claude/d38out', OUT2 = process.env.OUT2 || path.join(OUT, 'h29'), DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'hub', 'data'), cmd = process.argv[2] || 'verify';
const rj = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const codeHash = sha(['am.js', 'h29.js', 'replay38.js', '../hub/js/core/ammim.js', '../hub/js/core/ammimlab.js'].map(f => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } }).join('\n')).slice(0, 16);
if (cmd === 'verify') { const a = verify(FF), b = verify(OF); console.log('forecasts', JSON.stringify(a), '\noutcomes ', JSON.stringify(b)); process.exit(a.ok && b.ok ? 0 : 1); }
if (cmd === 'head') { console.log(JSON.stringify({ forecasts: head(FF), outcomes: head(OF) })); }
if (cmd === 'ingest') { const have = new Set(read(FF).map(l => l.rec.key)), recs = [], add = r => { if (have.has(r.key)) return; have.add(r.key); recs.push(r); };
  // (1) the shadow-register forecasts logged earlier today (imported once, original time kept in `loggedAt`)
  const L38 = rj(path.join(OUT, 'live38.json')); if (L38) L38.f.forEach(x => add({ type: 'forecast', key: [x.f, x.h, x.tg, x.k, x.d].join('|'), f: x.f, h: x.h, tg: x.tg, asset: x.k, d: x.d, sel: x.sel, p: x.p, p0: x.b0, imported: true, loggedAt: new Date(x.at).toISOString(), src: 'freeze38', code: codeHash }));
  // (2) the published operational forecasts of every replayed group
  for (const dir of [OUT, OUT2]) { if (!fs.existsSync(dir)) continue; const RES = (rj(path.join(dir, 'results38.json')) || { res: [] }).res, FIN = (rj(path.join(dir, 'final38.json')) || { cells: [] }).cells;
    fs.readdirSync(dir).filter(f => /^replay38-.*\.json$/.test(f)).forEach(f => { const R = rj(path.join(dir, f)); if (!R) return;
      const gradeOf = tg => { const c = R.cells[tg]; if (!c) return null; const st = (RES.find(x => x.f === R.fam && x.h === R.h && x.tg === tg) || {}).st, fin = FIN.find(x => x.f === R.fam && x.h === R.h && x.tg === tg); return { g: grade(c, R.fam, st, fin && fin.tier), sel: c.sel, verdict: c.verdict, st }; };
      R.fc.forEach(a => { const byTg = {}; a.calls.forEach(k => { const tg = k.tg.slice(0, 2); (byTg[tg] = byTg[tg] || []).push(k); });
        Object.keys(byTg).forEach(tg => { const G = gradeOf(tg); if (!G || !G.g || G.g === 'X') return; const ks = byTg[tg], p = [].concat(...ks.map(k => k.p)), p0 = [].concat(...ks.map(k => k.p0)), call = ks.map(k => k.call).join('/');
          add({ type: 'forecast', key: [R.fam, R.h, tg, a.k, a.d].join('|'), f: R.fam, h: R.h, tg, asset: a.k, sym: a.sym, d: a.d, px: a.px, s: a.s, rng: a.rng, tp: a.tp, sl: a.sl, p, p0, call, sel: G.sel, grade: G.g, verdict: G.verdict, pub: a.pub !== undefined ? a.pub : true, smp: !!a.smp, src: dir === OUT ? 'replay38' : 'h29', code: codeHash }); }); }); }); }
  const n = append(FF, recs); console.log('appended', n, 'forecasts; head', JSON.stringify(head(FF))); }
if (cmd === 'grade') { const src = fs.readFileSync(path.join(__dirname, 'am.js'), 'utf8').split('const FAMS')[0]; process.env.EXT = '1'; const B = new Function('require', '__dirname', 'process', src + '; return { family, AL, AM };')(require, __dirname, process), AL = B.AL, AM = B.AM, isF = AM.isF;
  const F = read(FF), done = new Set(read(OF).map(l => l.rec.ref)), pend = F.filter(l => !done.has(l.hash)), groups = {}; pend.forEach(l => (groups[l.rec.f + '|' + l.rec.h] = groups[l.rec.f + '|' + l.rec.h] || []).push(l)); const outs = [];
  for (const gk of Object.keys(groups)) { const [f, hs] = gk.split('|'), h = +hs, Fm = B.family(f), P = AL.build(f, Fm.A, Fm.ext), Y = P.A.map(x => AM.targets(x.a, x.O, h));
    groups[gk].forEach(l => { const r = l.rec, ai = P.A.findIndex(a => a.a.key === r.asset); if (ai < 0) return; const t = P.A[ai].a.d.indexOf(r.d); if (t < 0 || t + h >= P.A[ai].n) return; const y = Y[ai], tg = r.tg;
      const sel = AM.lossOf(tg, r.p, y, t), b0 = AM.lossOf(tg, r.p0, y, t); if (!isF(sel) || !isF(b0)) return; outs.push({ type: 'outcome', ref: l.hash, key: r.key, resolved: { up: y.up[t], dn: y.dn[t], z: y.z[t], tp: y.tp[t], tpr: y.tpr[t], bot: y.bot[t], top: y.top[t], dd: y.dd[t], r: y.r[t] }, lossSel: sel, lossB0: b0, outcomeDate: P.A[ai].a.d[Math.min(t + h, P.A[ai].n - 1)] }); }); }
  console.log('pending', pend.length, 'graded now', append(OF, outs)); }
if (cmd === 'summary') { const F = read(FF), O = read(OF), ref = {}; F.forEach(l => ref[l.hash] = l); const S = {};
  F.forEach(l => { const r = l.rec, k = r.f + '|' + r.h + '|' + r.tg, s = S[k] = S[k] || { logged: 0, graded: 0, ls: 0, lb: 0, dates: new Set(), grade: r.grade || null }; s.logged++; if (r.grade) s.grade = r.grade; });
  O.forEach(l => { const f = ref[l.rec.ref]; if (!f) return; const r = f.rec, s = S[r.f + '|' + r.h + '|' + r.tg]; s.graded++; s.ls += l.rec.lossSel; s.lb += l.rec.lossB0; s.dates.add(r.d); });
  const sum = {}; Object.keys(S).forEach(k => { const s = S[k], h = +k.split('|')[1], ds = [...s.dates].sort((a, b) => a - b); let ind = 0, last = null; ds.forEach((d, i) => { if (last === null || i - last >= h) { ind++; last = i; } }); sum[k] = { logged: s.logged, graded: s.graded, indep: ind, skill: s.lb ? +(1 - s.ls / s.lb).toFixed(4) : null, grade: s.grade }; });
  fs.writeFileSync(path.join(OUT, 'ledger-summary.json'), JSON.stringify({ at: new Date().toISOString(), forecasts: head(FF), outcomes: head(OF), vf: verify(FF), vo: verify(OF), cells: sum })); console.log('cells', Object.keys(sum).length, JSON.stringify(head(FF))); }
