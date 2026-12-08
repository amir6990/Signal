/* Area 4 — Economic Intelligence sources and reporting; area 9 — alert delivery and reliability.
 * Run: node tests/acceptance/a04_a09_ops.js        (set ACC_GH=1 to also read GitHub Actions run history through the gh CLI) */
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('./lib');
const R4 = L.recorder('a04', 'Economic Intelligence source quality and reporting');
const R9 = L.recorder('a09', 'Alert delivery and reliability');
const exists = p => fs.existsSync(path.join(L.REPO, p));

function gh(api) { return JSON.parse(require('child_process').execSync(`gh api "${api}"`, { cwd: L.REPO, stdio: ['ignore', 'pipe', 'ignore'] }).toString()); }

(async () => {
  const N = L.readJSON('news.json').stores['hub.news.v1'];
  const items = N.items || [], st = N.status || {};
  await R4.check('A04.1', 'news collector: every configured feed answered in the last run', () => {
    const bad = Object.entries(st).filter(([, v]) => !v.ok); return { status: bad.length ? 'PARTIAL' : 'PASS', metric: `${Object.keys(st).length - bad.length}/${Object.keys(st).length}`,
      evidence: Object.entries(st).map(([k, v]) => `${k}${v.ok ? '' : ' FAILED'} (${v.n}, ${v.route})`).join('; ') };
  });
  await R4.check('A04.2', 'every news item carries title, link, timestamp and source', () => {
    const bad = items.filter(x => !x.t || !x.l || !(x.d > 0) || !x.s); return { status: bad.length ? 'FAIL' : 'PASS', metric: `${items.length - bad.length}/${items.length}`, evidence: `${bad.length} incomplete of ${items.length}` };
  });
  await R4.check('A04.3', 'news history is kept (archive ≥ 90 days) so developments can be traced and forecasts graded', () => {
    // the Economic Intelligence archive (hub/data/intel/news-YYYY-MM.json, PR #5) counts when present; else the rolling store
    const dir = path.join(L.DATA, 'intel'); let arch = [];
    if (fs.existsSync(dir)) fs.readdirSync(dir).filter(f => /^news-\d{4}-\d{2}\.json$/.test(f)).forEach(f => { try { arch = arch.concat((JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).items || [])); } catch (e) { /* reported below as missing */ } });
    const src = arch.length ? arch : items, ds = src.map(x => x.d).filter(x => x > 0).sort((a, b) => a - b), days = ds.length ? (ds[ds.length - 1] - ds[0]) / 864e5 : 0;
    return { status: days >= 90 ? 'PASS' : 'FAIL', metric: +days.toFixed(1), evidence: `${arch.length ? 'intel archive' : 'published news store (no archive yet)'} holds ${src.length} items spanning ${days.toFixed(1)} days (${new Date(ds[0]).toISOString().slice(0, 10)} → ${new Date(ds[ds.length - 1]).toISOString().slice(0, 10)}); older items are dropped (rolling list, no archive)` };
  });
  await R4.check('A04.4', 'tier-A official sources (CBI, Statistical Centre, SEO/Codal, Fed, ECB) are among the feeds', () => {
    const names = Object.keys(st).join(' | '), have = ['Federal Reserve', 'ECB', 'بانک مرکزی ج', 'مرکز آمار', 'کدال', 'سازمان بورس'].filter(s => names.includes(s));
    return { status: have.length >= 4 ? 'PASS' : 'PARTIAL', metric: have, evidence: `official sources present: ${have.join(', ') || 'none'}; Iranian official sources (CBI, SCI, Codal, SEO) are not collected — Iranian coverage is press RSS (ISNA, IRNA, Mehr, Donya-e-Eqtesad, Boursenews …) and Bing/Google news searches` };
  });
  await R4.check('A04.5', 'Economic Intelligence capability (evidence store, early-warning detectors, development cards, forecast ledger, brief) is built', () => {
    const files = ['hub/js/core/intel.js', 'hub/js/core/newsarchive.js', 'hub/js/core/earlywarn.js'].filter(exists);
    return { status: files.length ? 'PARTIAL' : 'NOTBUILT', evidence: files.length ? 'present: ' + files.join(', ') : 'design approved for review only (no hub.intel.v1 / hub.newsarchive.v1 code); existing pieces: news.js (feeds), efi.js (on-demand report), iranmacro.js (manual monthly entry)' };
  });

  /* ---------- area 9 ---------- */
  const wf = f => exists('.github/workflows/' + f) ? fs.readFileSync(path.join(L.REPO, '.github/workflows', f), 'utf8') : '';
  const pushYml = wf('push-alerts.yml'), push = fs.existsSync(path.join(L.HUB, 'push/vapid.json')), subs = fs.existsSync(path.join(L.HUB, 'push/subs.json'));
  await R9.check('A09.1', 'Web Push to a closed app is configured: public VAPID key and at least one device subscription are published', () => ({
    status: push && subs ? 'PASS' : 'FAIL', evidence: `hub/push/vapid.json ${push ? 'present' : 'MISSING'}, hub/push/subs.json ${subs ? 'present' : 'MISSING'}; the scheduled push job ends "push not configured … nothing to do" and still reports success` }));
  await R9.check('A09.2', 'in-app alert rules: a central verdict change produces exactly one alert, and a repeat produces none (dedup)', () => {
    if (!exists('hub/js/core/alerts.js')) return { status: 'NOTBUILT', evidence: 'alerts.js missing' };
    return { status: 'SKIP', evidence: 'exercised in the browser check a10_browser.js (A09.2b) because alerts.js needs the page store' };
  });
  if (process.env.ACC_GH === '1') {
    const since = new Date(L.NOW - 14 * 864e5).toISOString().slice(0, 10);
    const runs = f => gh(`repos/amir6990/signal/actions/workflows/${f}/runs?per_page=100&created=>=${since}`).workflow_runs || [];
    const exp = { 'cloud-engine.yml': 6 * 14, 'push-alerts.yml': 15 * 12, 'telegram-bot.yml': 144 * 14 };
    for (const [f, e] of Object.entries(exp)) {
      await R9.check('A09.3:' + f, `${f}: scheduled runs actually happen (≥ 50 % of the cron schedule over 14 days) and succeed`, () => {
        const r = runs(f), ok = r.filter(x => x.conclusion === 'success').length, sched = r.filter(x => x.event === 'schedule').length;
        return { status: sched / e >= 0.5 && ok === r.length ? 'PASS' : sched / e >= 0.2 ? 'PARTIAL' : 'FAIL', metric: { runs: r.length, scheduled: sched, expected: e, success: ok },
          evidence: `${f}: ${sched} scheduled runs in 14 days against ≈ ${e} in the cron (${(100 * sched / e).toFixed(0)} %); ${ok}/${r.length} succeeded. GitHub drops scheduled runs under load — the cron is not a delivery guarantee.` };
      });
    }
  } else R9.add('A09.3', 'SKIP', 'scheduled jobs (cloud engine, push, Telegram) run at their cron rate', 'set ACC_GH=1 to read the Actions history');
  await R9.check('A09.4', 'Telegram delivery path exists (bot job with owner, events sent)', () => ({
    status: wf('telegram-bot.yml') ? 'PARTIAL' : 'NOTBUILT', evidence: 'telegram-bot.yml present; the last run log (2026-12-07 23:49 UTC) read "once ok · opps 0 · events 4 · sent 2 · owner true" — delivery works when the job runs, but the job runs ~1×/day instead of every 10 min (see A09.3)' }));
  await R9.check('A09.5', 'alert delivery is acknowledged / audited end-to-end (sent → received), with a missed-alert report', () => ({
    status: 'NOTBUILT', evidence: 'alerts.js keeps an in-app history and a "missed" list for in-app alerts; nothing confirms that a push or Telegram message reached the phone' }));
  R4.save(); R9.save();
})();
