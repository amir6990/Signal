// The push of every market data job (scripts/market/push.sh), on real git repositories with shallow clones, as on GitHub.
// The case of 2026-12-29: a job that had started from the old desk pushed its own forecast.json last and the new list was gone from the page.
// Run: node tests/market/test_push.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), W = fs.mkdtempSync(path.join(os.tmpdir(), 'push-'));
let n = 0, bad = 0; const ok = (t, c, x) => { n++; if (!c) { bad++; console.log('FAIL ' + t + (x === undefined ? '' : ' · ' + JSON.stringify(x).slice(0, 600))); } else console.log('PASS ' + t); };
const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', PUSH_WAIT: '0', GITHUB_REF_NAME: 'main' });
const git = (d, ...a) => execFileSync('git', a, { cwd: d, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const F = 'market/data/forecast.json', DESK = 'market/data/engine/actiondesk.json', REF = 'market/data/engine/ref.json';
const put = (d, f, s) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); };
// a stand-in for the real one: the page is a view of the desk and of the reference series
const VIEW = "import fs from 'node:fs'; const r = (f) => JSON.parse(fs.readFileSync(f, 'utf8')); fs.writeFileSync('" + F + "', JSON.stringify({ desk: r('" + DESK + "').day, ref: r('" + REF + "').v }));\n";
let k = 0;
function world() {
  const o = path.join(W, 'o' + ++k + '.git'), a = path.join(W, 'a' + k); fs.mkdirSync(o); git(o, 'init', '-q', '--bare', '-b', 'main'); git(W, 'clone', '-q', o, a); git(a, 'checkout', '-q', '-B', 'main');
  put(a, 'scripts/market/forecast.mjs', VIEW); put(a, 'scripts/market/push.sh', fs.readFileSync(path.join(ROOT, 'scripts', 'market', 'push.sh'), 'utf8'));
  put(a, DESK, '{"day":7}'); put(a, REF, '{"v":1}'); put(a, F, '{"desk":7,"ref":1}'); put(a, 'market/data/chain.json', '{"s":0}'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'start'); git(a, 'push', '-q', 'origin', 'main');
  const job = (name) => { const d = path.join(W, 'job-' + name + k); git(W, 'clone', '-q', '--depth', '1', '-b', 'main', 'file://' + o, d); return d; };
  return { o, job, page: () => JSON.parse(git(o, 'show', 'main:' + F)), read: (f) => JSON.parse(git(o, 'show', 'main:' + f)), subj: () => git(o, 'log', '-1', '--format=%s', 'main'), count: () => +git(o, 'rev-list', '--count', 'main') };
}
const commit = (d, files, msg) => { for (const [f, s] of files) put(d, f, s); git(d, 'add', ...files.map((x) => x[0])); git(d, 'commit', '-q', '-m', msg); };
const view = (d) => execFileSync('node', ['scripts/market/forecast.mjs'], { cwd: d, env });
const push = (d) => { const r = spawnSync('bash', ['scripts/market/push.sh'], { cwd: d, env, encoding: 'utf8' }); return { rc: r.status, out: r.stdout + r.stderr }; };

{ const w = world(), ranges = w.job('ranges'), engine = w.job('engine');       // both start from the desk of day 7
  put(engine, DESK, '{"day":8}'); view(engine); git(engine, 'add', DESK, F); git(engine, 'commit', '-q', '-m', 'desk 8'); const e = push(engine);
  ok('the engine publishes the new list', e.rc === 0 && w.page().desk === 8, e);
  put(ranges, REF, '{"v":2}'); view(ranges); git(ranges, 'add', REF, F); git(ranges, 'commit', '-q', '-m', 'ranges');
  ok('the job that waited has built the page from the old desk', JSON.parse(fs.readFileSync(path.join(ranges, F))).desk === 7);
  const r = push(ranges); ok('pushed last, it does not bring the old list back, and its own result is on the page', r.rc === 0 && w.page().desk === 8 && w.page().ref === 2 && w.read(REF).v === 2 && w.read(DESK).day === 8, { r, p: w.page() });
  ok('one commit for one job, under its own name; no commit that was already published is changed', w.subj() === 'ranges' && w.count() === 3, [w.subj(), w.count()]);
  ok('the copy the job goes on with is the published one', JSON.parse(fs.readFileSync(path.join(ranges, F))).desk === 8 && git(ranges, 'status', '--porcelain') === '', git(ranges, 'status', '--porcelain')); }

{ const w = world(), a = w.job('a'), b = w.job('b');
  put(a, DESK, '{"day":8}'); view(a); git(a, 'add', DESK, F); git(a, 'commit', '-q', '-m', 'desk 8'); push(a);
  put(b, F, '{"desk":7,"ref":1,"x":1}'); git(b, 'add', F); git(b, 'commit', '-q', '-m', 'only an old page'); const r = push(b);
  ok('a commit that held only an old page ends with the new list on the page', r.rc === 0 && w.page().desk === 8 && !('x' in w.page()), { r, p: w.page() }); }

{ const w = world(), a = w.job('a');
  put(a, 'market/data/engine/actiondesk.json', '{"day":9}');                       // changed by the job, not published by it
  commit(a, [[REF, '{"v":3}'], [F, '{"desk":9,"ref":3}']], 'ref only'); const r = push(a);
  ok('a file the job changed but does not publish does not reach the page, and stays in the job', r.rc === 0 && w.page().desk === 7 && w.page().ref === 3 && JSON.parse(fs.readFileSync(path.join(a, DESK))).day === 9, { r, p: w.page() }); }

{ const w = world(), a = w.job('a'), b = w.job('b');
  commit(b, [['market/data/chain.json', '{"s":1}']], 'stage'); push(b); commit(a, [[REF, '{"v":4}']], 'no page'); const r = push(a);
  ok('a commit without the page data is pushed as it is', r.rc === 0 && w.page().ref === 1 && w.read(REF).v === 4 && w.read('market/data/chain.json').s === 1, r); }

{ const w = world(), a = w.job('a'), b = w.job('b');
  put(a, DESK, '{"day":8}'); view(a); git(a, 'add', DESK, F); git(a, 'commit', '-q', '-m', 'desk 8'); push(a);
  commit(b, [['scripts/market/forecast.mjs', 'process.exit(1);\n'], [REF, '{"v":5}'], [F, '{"desk":7,"ref":5}']], 'broken build'); const r = push(b);
  ok('when the page cannot be built again, the published list stays and it is said', r.rc === 0 && w.page().desk === 8 && w.read(REF).v === 5 && /::warning::/.test(r.out), { r, p: w.page() }); }

{ const w = world(), a = w.job('a'); fs.renameSync(w.o, w.o + '.off'); commit(a, [[REF, '{"v":6}']], 'x'); const r = push(a);
  ok('no answer from GitHub: said, not hidden', r.rc === 1 && /not pushed/.test(r.out), r); }

/* every job that publishes the page data does it this way */
{ const D = path.join(ROOT, '.github', 'workflows'), wrong = []; let jobs = 0;
  for (const f of fs.readdirSync(D)) for (const step of fs.readFileSync(path.join(D, f), 'utf8').split(/\n(?=\s+- (?:name|uses|run|if):)/)) {
    if (!/git push|push\.sh/.test(step) || !/git add [^\n]*(forecast\.json|\$F\b|market\/data(\s|$))/m.test(step)) continue;
    jobs++; if (/git push/.test(step.replace(/#.*/g, '')) || !/scripts\/market\/push\.sh/.test(step)) wrong.push(f);
  }
  ok('every workflow step that commits forecast.json pushes with push.sh', jobs >= 10 && !wrong.length, { jobs, wrong });
  const co = ['market-engine.yml', 'market-ranges.yml', 'market-ammim.yml', 'market-flow.yml'].filter((f) => { const s = fs.readFileSync(path.join(D, f), 'utf8'); return (s.match(/uses: actions\/checkout/g) || []).length !== (s.match(/uses: actions\/checkout@v5\n\s+with: \{ ref: "\$\{\{ github\.ref_name \}\}" \}/g) || []).length; });
  ok('a job that may wait in a queue starts from the newest commit, not from the one it was queued at', !co.length, co); }

fs.rmSync(W, { recursive: true, force: true });
console.log((n - bad) + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0);
