/* Area 4 — Economic Intelligence sources and reporting; area 9 — alert delivery and reliability.
 * Run: node tests/acceptance/a04_a09_ops.js        (set ACC_GH=1 to also read GitHub Actions run history through the gh CLI) */
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('./lib');
const R4 = L.recorder('a04', 'Economic Intelligence source quality and reporting');
const R9 = L.recorder('a09', 'Alert delivery and reliability');
const exists = p => fs.existsSync(path.join(L.REPO, p));

function gh(api) { return JSON.parse(require('child_process').execSync(`gh api "${api}"`, { cwd: L.REPO, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 }).toString()); }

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
    const wf = fs.existsSync(path.join(L.REPO, '.github/workflows/intel-collect.yml')), eta = arch.length && ds.length ? new Date(ds[0] + 90 * 864e5).toISOString().slice(0, 10) : null;
    // COLLECTING only when the collector is wired and the archive already holds items; otherwise a short archive is a real FAIL
    const status = days >= 90 ? 'PASS' : (wf && arch.length > 0 ? 'COLLECTING' : 'FAIL');
    return { status, metric: +days.toFixed(1), eta, evidence: `${arch.length ? 'intel archive' : 'published news store (no archive yet)'} holds ${src.length} items spanning ${days.toFixed(1)} days (${new Date(ds[0]).toISOString().slice(0, 10)} → ${new Date(ds[ds.length - 1]).toISOString().slice(0, 10)}); older items are dropped (rolling list, no archive)${status === 'COLLECTING' ? `. COLLECTING: intel-collect.yml appends to the archive 5×/day on its own; the 90-day span is reached about ${eta}` : ''}` };
  });
  await R4.check('A04.4', 'tier-A official sources (CBI, Statistical Centre, SEO/Codal, Fed, ECB) are among the feeds', () => {
    const names = Object.keys(st).join(' | '), have = ['Federal Reserve', 'ECB', 'بانک مرکزی ج', 'مرکز آمار', 'کدال', 'سازمان بورس'].filter(s => names.includes(s));
    return { status: have.length >= 4 ? 'PASS' : 'PARTIAL', metric: have, evidence: `official sources present: ${have.join(', ') || 'none'}; Iranian official sources (CBI, SCI, Codal, SEO) are not collected — Iranian coverage is press RSS (ISNA, IRNA, Mehr, Donya-e-Eqtesad, Boursenews …) and Bing/Google news searches` };
  });
  const intel = ['hub/js/core/intel.js', 'hub/js/core/intel/detect.js', 'hub/js/core/intel/brief.js', 'hub/js/core/intel/ledger.js', 'scripts/intel/collect.mjs', '.github/workflows/intel-collect.yml'];
  await R4.check('A04.5', 'Economic Intelligence capability (evidence store, early-warning detectors, brief, forecast ledger) is built', () => {
    const have = intel.filter(exists), miss = intel.filter(f => !exists(f));
    return { status: miss.length === 0 ? 'PASS' : have.length ? 'PARTIAL' : 'NOTBUILT', metric: { present: have.length, of: intel.length },
      evidence: miss.length ? 'missing: ' + miss.join(', ') : 'present: evidence archive collector, detectors, brief builder, forecast ledger, screens. The detectors failed their pre-registered back-test and ship as unvalidated flags; development cards are the AI analyst lines from the paste-in analysis.' };
  });
  let B, D, LG;
  try { B = require(path.join(L.REPO, 'hub/js/core/intel/brief.js')); D = require(path.join(L.REPO, 'hub/js/core/intel/detect.js')); LG = require(path.join(L.REPO, 'hub/js/core/intel/ledger.js')); } catch (e) { B = null; }
  await R4.check('A04.6', 'every fact in the brief links to a stored evidence item with source tier and date', () => {
    if (!B) return { status: 'NOTBUILT', evidence: 'brief.js not loadable' };
    const mapF = path.join(L.REPO, 'hub/data/intel/transmission-map.json');
    const b = B.build({ now: L.NOW, series: {}, news: [], map: fs.existsSync(mapF) ? JSON.parse(fs.readFileSync(mapF, 'utf8')) : null, weeks: 6, ai: false });
    const bad = (B.unsupportedFacts ? B.unsupportedFacts(b) : ['unsupportedFacts missing']);
    return { status: bad.length === 0 ? 'PASS' : 'FAIL', metric: { lines: b.lines.length, unsupported: bad.length }, evidence: `${b.lines.length} lines built from an empty store; facts without evidence carrying tier and date: ${bad.length}. (Browser test tests/e2e/test_intel_screens.js checks the same on real data.)` };
  });
  await R4.check('A04.7', 'early-warning detector thresholds equal the pre-registered ones and fire on a replay', () => {
    if (!D) return { status: 'NOTBUILT', evidence: 'detect.js not loadable' };
    const W = [], t0 = Date.UTC(2025, 0, 6);
    for (let i = 0; i < 62; i++) { const dt = new Date(t0 + i * 7 * 864e5), c = i === 61 ? 130 : 100 + Math.sin(i) * 0.5; W.push([dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate(), c, c, c, c]); }
    const fired = D.d1(W);
    const pre = fs.readFileSync(path.join(L.REPO, 'docs/intel/preregistration.md'), 'utf8');
    const ok = /2\.5/.test(pre) && D.P.d1Sigma === 2.5 && D.P.d3Z === 2 && fired.length === 1;
    return { status: ok ? 'PASS' : 'FAIL', evidence: `thresholds match preregistration.md: ${ok}; replay of a +30% weekly jump fired: ${fired.length} flag(s). Full unit coverage: node tests/intel/test_intel.js.` };
  });
  await R4.check('A04.8', 'brief builds with AI off; AI lines are labelled and validated; the forecast ledger registers and grades', () => {
    if (!B || !LG) return { status: 'NOTBUILT', evidence: 'modules not loadable' };
    const b = B.build({ now: L.NOW, series: {}, news: [], map: null, weeks: 6, ai: false });
    const noAI = b.lines.every(l => !l.ai);
    const v = B.validate({ developments: [{ title: 'T', lines: [{ kind: 'fact', text: { en: 'x' }, evidence: [] }] }] }, b, L.NOW);
    const led = LG.add([], LG.fromAnswer({ at: L.NOW, lines: [{ kind: 'forecast', text: { en: 'f' }, horizon: '1 week', basis: 'judgment', confirm: ['a'], invalidate: ['b'] }] }));
    const ok = noAI && v.lines.length === 0 && led.length === 1 && !!LG.grade(led, led[0].id, 'confirmed', L.NOW);
    return { status: ok ? 'PASS' : 'FAIL', evidence: `AI-off brief has no AI lines: ${noAI}; an unsupported AI fact is rejected: ${v.lines.length === 0}; ledger registers and grades: ${led.length === 1}. AI answers are stored on the device only and never published, so there is nothing to decrypt.` };
  });

  /* ---------- area 9 ---------- */
  const wf = f => exists('.github/workflows/' + f) ? fs.readFileSync(path.join(L.REPO, '.github/workflows', f), 'utf8') : '';
  const pushYml = wf('push-alerts.yml'), push = fs.existsSync(path.join(L.HUB, 'push/vapid.json')), subs = fs.existsSync(path.join(L.HUB, 'push/subs.json'));
  // 2026-12-09 (owner approved): Telegram is the alert channel and it sends the hub's trade signals (no holdings). The bot job publishes hub/data/alert-status.json (counts, priorities, times; no chat ids or symbols).
  let tg = null; try { tg = JSON.parse(fs.readFileSync(path.join(L.HUB, 'data/alert-status.json'), 'utf8')); } catch (e) { tg = null; }
  const tgReady = !!(tg && tg.schema === 1 && tg.configured && tg.configured.ready), tgDelivered = !!(tg && tg.lastSentAt);
  await R9.check('A09.1', 'a push channel to a closed app is configured AND has delivered: Web Push (VAPID key + a device subscription) or Telegram (bot token + linked owner + at least one alert sent)', () => ({
    status: (push && subs) || (tgReady && tgDelivered) ? 'PASS' : 'FAIL',
    evidence: `Web Push: hub/push/vapid.json ${push ? 'present' : 'MISSING'}, hub/push/subs.json ${subs ? 'present' : 'MISSING'}. Telegram: ` + (tg ? `token ${tg.configured.token ? 'set' : 'MISSING'}, owner ${tg.configured.owner ? 'linked' : 'NOT linked (send /start to the bot)'}, last alert sent ${tg.lastSentAt ? new Date(tg.lastSentAt).toISOString() : 'never'}` : 'hub/data/alert-status.json MISSING (the bot job has never published a status: token not set or bot never ran)') }));
  await R9.check('A09.2', 'in-app alert rules: a central verdict change produces exactly one alert, and a repeat produces none (dedup)', () => {
    if (!exists('hub/js/core/alerts.js')) return { status: 'NOTBUILT', evidence: 'alerts.js missing' };
    return { status: 'SKIP', evidence: 'exercised in the browser check a10_browser.js (A09.2b) because alerts.js needs the page store' };
  });
  if (process.env.ACC_GH === '1') {
    const since = new Date(L.NOW - 14 * 864e5).toISOString().slice(0, 10);
    const runs = f => { const all = []; for (let p = 1; p <= 20; p++) { const w = gh(`repos/amir6990/signal/actions/workflows/${f}/runs?per_page=100&page=${p}&created=>=${since}`).workflow_runs || []; all.push(...w); if (w.length < 100) break; } return all; };   // paged: the pacer makes more than 100 runs in 14 days
    const SC = require(path.join(L.REPO, 'scripts/ops/schedule.cjs')), from = L.NOW - 14 * 864e5;
    const exp = { 'cloud-engine.yml': 6 * 14, 'push-alerts.yml': 15 * 12, 'telegram-bot.yml': 6 * 14 };   // telegram-bot: GitHub skips most */10 cron runs, so the contract is one bot run after each cloud-engine run (6 a day, event workflow_run); the cron is a bonus
    for (const [f, e] of Object.entries(exp)) {
      await R9.check('A09.3:' + f, `${f}: scheduled runs actually happen (≥ 50 % of the cron schedule over 14 days) and succeed`, () => {
        const r = runs(f), ok = r.filter(x => x.conclusion === 'success').length;
        if (SC.LISTENERS.includes(f)) {   // the bot listens (long-poll legs of ~5.5 h): the measure is uptime, not cron slots; threshold 50 % over the last 3 days
          const from3 = L.NOW - 3 * 864e5, u = SC.uptime(r, from3, L.NOW), done = r.filter(x => x.status === 'completed' && x.conclusion !== 'cancelled'), okc = done.filter(x => x.conclusion === 'success').length;
          return { status: u.share >= 0.5 && okc === done.length ? 'PASS' : u.share >= 0.2 ? 'PARTIAL' : 'FAIL', metric: { uptimeShare: u.share == null ? null : +u.share.toFixed(3), runs: r.length, success: okc, completed: done.length },
            evidence: `${f}: the listener was up ${(100 * u.share).toFixed(0)} % of the last 3 days (successful or running legs; a tap is answered within seconds only while a leg is up); ${okc}/${done.length} finished legs succeeded.` };
        }
        if (SC.TARGETS.includes(f)) {   // cron slots served by a GitHub-cron or pacer run (one run per slot, a late run serves only the slot it falls in); threshold unchanged at 50 %
          const cron = SC.cronForWorkflow(L.REPO, f), c = SC.coverage(cron, r, from, L.NOW), done = r.filter(x => x.status === 'completed'), okc = done.filter(x => x.conclusion === 'success').length;
          return { status: c.share >= 0.5 && okc === done.length ? 'PASS' : c.share >= 0.2 ? 'PARTIAL' : 'FAIL', metric: { slots: c.slots, served: c.served, runs: r.length, success: okc, completed: done.length },
            evidence: `${f}: ${c.served} of ${c.slots} cron slots ('${cron}') in 14 days served by a scheduled or pacer-dispatched run (${(100 * c.share).toFixed(0)} %); ${okc}/${done.length} completed runs succeeded. GitHub drops most scheduled runs; .github/workflows/pacer.yml dispatches the missed slots.` };
        }
        const sched = r.filter(x => x.event === 'schedule' || (f === 'telegram-bot.yml' && x.event === 'workflow_run')).length;
        return { status: sched / e >= 0.5 && ok === r.length ? 'PASS' : sched / e >= 0.2 ? 'PARTIAL' : 'FAIL', metric: { runs: r.length, scheduled: sched, expected: e, success: ok },
          evidence: `${f}: ${sched} scheduled runs in 14 days against ≈ ${e} in the cron (${(100 * sched / e).toFixed(0)} %); ${ok}/${r.length} succeeded. GitHub drops scheduled runs under load — the cron is not a delivery guarantee.` };
      });
    }
  } else R9.add('A09.3', 'SKIP', 'scheduled jobs (cloud engine, push, Telegram) run at their cron rate', 'set ACC_GH=1 to read the Actions history');
  await R9.check('A09.4', 'Telegram delivery path exists (bot job with owner, events sent)', () => ({
    status: wf('telegram-bot.yml') ? 'PARTIAL' : 'NOTBUILT', evidence: 'telegram-bot.yml present; the last run log (2026-12-07 23:49 UTC) read "once ok · opps 0 · events 4 · sent 2 · owner true" — delivery works when the job runs, but the job runs ~1×/day instead of every 10 min (see A09.3)' }));
  await R9.check('A09.5', 'alert delivery is acknowledged / audited end-to-end (sent → received), with a missed-alert report', () => {
    if (!tg || tg.schema !== 1 || !Array.isArray(tg.missed) || !Array.isArray(tg.recent)) return { status: 'NOTBUILT', evidence: 'no published audit (hub/data/alert-status.json): nothing records sent / received / missed for Telegram or push' };
    const ackd = (tg.recent || []).filter(e => e.ackAt).length;
    return { status: ackd > 0 ? 'PASS' : 'PARTIAL', metric: { sent7d: tg.sent7d, acked7d: tg.acked7d, missed: tg.missed.length },
      evidence: ackd > 0 ? `${tg.sent7d} sent and ${tg.acked7d} acknowledged by the owner in 7 days; ${tg.missed.length} urgent/important alert(s) currently unacknowledged (missed report)` : 'the audit and the missed-alert report are published, but no alert has yet been acknowledged by the owner (press "✓ received" under an alert): the sent → received chain is not yet proven with a real delivery' }; });
  R4.save(); R9.save();
})();
