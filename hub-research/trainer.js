// directive 38 — research trainer. Plain Node, no dependencies, independent of any chat session.
//   node trainer.js plan                      write the queue (out/queue.json)
//   node trainer.js run [--fam gold,fx] [--h 5,20] [--max 3]   run queued jobs one at a time (resumable)
//   node trainer.js auto                      plan + run + judge + publish (what the PC launcher calls after an update)
//   node trainer.js status                    print the queue
//   create out/PAUSE to stop after the current job; delete it to continue.
// Env: DATA_DIR (default ../hub/data), CORE (default ../hub/js/core), MEM (child heap MB, default 6144), OUT (default ./out).
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const DATA = process.env.DATA_DIR || path.join(__dirname, '..', 'hub', 'data'), CORE = process.env.CORE || path.join(__dirname, '..', 'hub', 'js', 'core'), OUT = process.env.OUT || path.join(__dirname, 'out'), MEM = process.env.MEM || '6144';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(path.join(OUT, 'work'), { recursive: true });
const sha = b => crypto.createHash('sha1').update(b).digest('hex');
const fileSha = f => { const h = crypto.createHash('sha1'); h.update(fs.readFileSync(f)); return h.digest('hex'); };
const SET = 'ammim+ext1';   // d34 candidates + Lasso / ElasticNet / quantile regression (prereg d38, addendum A)
const codeVer = () => sha(['ammim.js', 'ammimlab.js', 'cycles.js', 'modellab.js'].map(f => fs.readFileSync(path.join(CORE, f))).join('')).slice(0, 10);
const FAMS_ORDER = ['gold', 'fx', 'world', 'index', 'crypto', 'cmdty', 'cfund', 'eqfund', 'stock'];
const GROUP = f => ['stock', 'eqfund', 'cfund', 'fixed'].includes(f) ? 'stocks' : f === 'index' ? 'tse' : 'tgju';
function dataVer() { const o = {}, g = { stocks: fs.readdirSync(DATA).filter(f => /^stocks(-base)?(-\d+)?\.json$/.test(f)).sort(), tse: ['tse.json'], tgju: ['tgju.json'] };
  for (const k of Object.keys(g)) o[k] = sha(g[k].map(f => f + ':' + fileSha(path.join(DATA, f))).join('|')).slice(0, 10); return o; }
const TAG = process.env.TAG || '', qf = path.join(OUT, 'queue' + (TAG ? '-' + TAG : '') + '.json'), read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }, write = (f, o) => { const t = f + '.tmp' + process.pid; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, f); };
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const HZ_DEFAULT = [5, 20, 60, 10, 1, 120];   // prereg order: the d34 horizons first, then the new ones; 120 is descriptive only

function plan() { const dv = dataVer(), cv = codeVer(), Q = read(qf) || { jobs: [] }, old = {}; Q.jobs.forEach(j => old[j.id] = j); const jobs = [];
  for (const h of HZ_DEFAULT) for (const f of FAMS_ORDER) { const id = sha([SET, f, h, dv[GROUP(f)], cv].join('|')).slice(0, 12), prev = old[id];
    jobs.push(prev && prev.status === 'done' && fs.existsSync(path.join(OUT, id + '.json')) ? prev : { id, fam: f, h, set: SET, dataset: dv[GROUP(f)], code: cv, status: 'queued' }); }
  const R = { rs: 'd38', v: 1, at: Date.now(), dataset: JSON.stringify(dv), code: cv, jobs }; write(qf, R); return R; }

function publish(Q) { const all = {}; fs.readdirSync(OUT).filter(f => /^queue(-.*)?\.json$/.test(f)).forEach(f => { const q = read(path.join(OUT, f)); if (q && q.jobs) q.jobs.forEach(j => { if (!all[j.id] || all[j.id].status !== 'done') all[j.id] = j; }); }); Q.jobs.forEach(j => { all[j.id] = j; });
  const pub = { rs: 'd38', v: 1, at: Date.now(), dataset: Q.dataset, code: Q.code, jobs: Object.values(all).map(j => ({ id: j.id, fam: j.fam, h: j.h, set: j.set, status: j.status, ms: j.ms, msg: j.msg })) };
  const f = path.join(DATA, 'research.json'), prev = read(f), ps = prev && prev.stores && prev.stores['hub.research.v1']; if (ps && ps.res) { pub.res = ps.res; pub.bh = ps.bh; ['E', 'bh2', 'agree', 'fin', 'nom', 'proj', 'stream', 'replay', 'fcs', 'ledger', 'surv', 'p2', 'cov', 'vr'].forEach(function (k) { if (ps[k]) pub[k] = ps[k]; }); }   // keep the last judged results
  write(f, { stores: { 'hub.research.v1': pub } }); }

function runJob(Q, j) { return new Promise(res => { const wd = path.join(OUT, 'work', j.id); fs.rmSync(wd, { recursive: true, force: true }); fs.mkdirSync(wd, { recursive: true }); j.status = 'running'; j.msg = ''; write(qf, Q); publish(Q); const t0 = Date.now();
  const env = Object.assign({}, process.env, { EXT: '1', FAM: j.fam, H: String(j.h), DATA_DIR: DATA, CORE }), c = cp.spawn(process.execPath, ['--max-old-space-size=' + MEM, path.join(__dirname, 'am.js')], { cwd: wd, env }); let log = '';
  c.stdout.on('data', d => { log += d; }); c.stderr.on('data', d => { log += d; });
  const onSig = () => { try { c.kill(); } catch (e) { /* gone */ } j.status = 'queued'; j.msg = 'stopped'; write(qf, Q); publish(Q); process.exit(130); }; process.once('SIGINT', onSig); process.once('SIGTERM', onSig);
  c.on('close', code => { process.removeListener('SIGINT', onSig); process.removeListener('SIGTERM', onSig); j.ms = Date.now() - t0; const rf = path.join(wd, 'am-' + j.fam + '.json');
    if (code === 0 && fs.existsSync(rf)) { const X = JSON.parse(fs.readFileSync(rf, 'utf8')), H = X.h && X.h[j.h]; if (H) { fs.writeFileSync(path.join(OUT, j.id + '.json'), JSON.stringify({ id: j.id, fam: j.fam, h: j.h, set: j.set, dataset: j.dataset, code: j.code, n: X.n, names: X.names, from: X.from, to: X.to, keys: X.keys, H })); j.status = 'done'; j.msg = ''; } else { j.status = 'done'; j.msg = 'not enough data for this horizon'; fs.writeFileSync(path.join(OUT, j.id + '.json'), JSON.stringify({ id: j.id, fam: j.fam, h: j.h, none: true })); } }
    else { j.status = 'error'; j.msg = (log.split('\n').filter(Boolean).slice(-2).join(' | ') || 'exit ' + code).slice(0, 300); }
    fs.rmSync(wd, { recursive: true, force: true }); write(qf, Q); publish(Q); res(); }); }); }

async function run() { let Q = read(qf) || plan(); const fam = arg('fam') && arg('fam').split(','), hz = arg('h') && arg('h').split(',').map(Number), max = +arg('max', 1e9); let n = 0;
  for (const j of Q.jobs) { if (j.status === 'done') continue; if (fam && !fam.includes(j.fam)) continue; if (hz && !hz.includes(j.h)) continue; if (n >= max) break;
    if (fs.existsSync(path.join(OUT, 'PAUSE'))) { console.log('PAUSE file present — stopping'); break; }
    if (fs.existsSync(path.join(OUT, j.id + '.json'))) { j.status = 'done'; continue; }   // identical experiment already done: not repeated
    console.log(new Date().toISOString(), 'run', j.fam, 'h' + j.h, j.id); await runJob(Q, j); console.log('  →', j.status, ((j.ms || 0) / 1000).toFixed(0) + 's', j.msg || ''); n++; }
  write(qf, Q); publish(Q); return Q; }

(async () => { const cmd = process.argv[2] || 'status';
  if (cmd === 'plan') { const Q = plan(); console.log(Q.jobs.length, 'jobs;', Q.jobs.filter(j => j.status === 'done').length, 'already done'); publish(Q); }
  else if (cmd === 'run') { await run(); }
  else if (cmd === 'auto') { plan(); const Q = await run(); const left = Q.jobs.filter(j => j.status !== 'done').length; console.log(left ? left + ' jobs left (run again to continue)' : 'all done'); try { cp.execFileSync(process.execPath, [path.join(__dirname, 'judge38.js')], { stdio: 'inherit', env: Object.assign({}, process.env, { OUT, CORE, DATA_DIR: DATA }) }); } catch (e) { console.log('judge failed:', e.message); } }
  else { const Q = read(qf); if (!Q) return console.log('no queue; run: node trainer.js plan'); const c = {}; Q.jobs.forEach(j => c[j.status] = (c[j.status] || 0) + 1); console.log(JSON.stringify(c)); Q.jobs.filter(j => j.status !== 'done').slice(0, 20).forEach(j => console.log(j.fam, 'h' + j.h, j.status, j.msg || '')); } })();
