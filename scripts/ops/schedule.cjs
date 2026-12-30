/* Cron slots for the workflows the pacer keeps on time, and an honest cadence measure.
 * One source of truth: the slots are read from each workflow's own `cron:` line, so changing a cron changes the pacer and the acceptance check together.
 * Pure functions (no network) — used by scripts/ops/pacer.mjs (GitHub Actions) and tests/acceptance/a04_a09_ops.js (A09.3). All times UTC. */
'use strict';
const fs = require('fs'), path = require('path');

const LISTENERS = ['telegram-bot.yml', 'market-live.yml', 'market-chain.yml'];   // market-live: one run reads the whole session; while it runs it covers every later slot   // long-running workflows: a run that is queued or in progress counts as on time for every slot it spans
const TARGETS = ['cloud-engine.yml', 'push-alerts.yml', 'telegram-bot.yml', 'desk-daily.yml', 'market-live.yml', 'market-engine.yml', 'phone-nudge.yml', 'market-chain.yml', 'market-replay.yml', 'fund-watch.yml', 'codal-list.yml', 'ipo-live.yml', 'market-flow.yml'];   // fund-watch.yml: the shareholder lists from BrsApi, four times a trading day   // market-chain.yml: follows a session from its close to the published list   // phone-nudge.yml: the reminder that wakes the phone after each session   // market-engine.yml: the Altis engine desk, same windows as desk-daily 15 minutes later   // desk-daily.yml: evening attempts after the close, and the morning Action desk that must be out by 08:30 Tehran   // telegram-bot.yml is paced too: workflow_run does not fire after a cloud-engine run the pacer dispatched with GITHUB_TOKEN (observed 2026-12-09)
const PACED_MARK = '· paced';                              // run-name suffix of a run the pacer dispatched (inputs are not visible in the runs API, run-name is)

function field(spec, lo, hi) {
  const out = new Set();
  for (const part of String(spec).split(',')) {
    const [rng, stepS] = part.split('/'), step = stepS ? +stepS : 1;
    let a, b;
    if (rng === '*') { a = lo; b = hi; } else if (rng.includes('-')) { [a, b] = rng.split('-').map(Number); } else { a = +rng; b = stepS ? hi : a; }
    if (!Number.isFinite(a) || !Number.isFinite(b) || step < 1) throw new Error('bad cron field ' + spec);
    for (let v = a; v <= b; v += step) out.add(v === 7 && hi === 6 ? 0 : v);
  }
  return out;
}
/** parse a 5-field cron (minute hour day-of-month month day-of-week); only '*' is supported for day-of-month and month */
function parseCron(expr) {
  const f = String(expr).trim().split(/\s+/);
  if (f.length !== 5) throw new Error('cron needs 5 fields: ' + expr);
  if (f[2] !== '*' || f[3] !== '*') throw new Error('day-of-month / month not supported: ' + expr);
  return { expr, min: field(f[0], 0, 59), hour: field(f[1], 0, 23), dow: field(f[4], 0, 6) };
}
function cronOf(yml) { const m = /cron:\s*['"]([^'"]+)['"]/.exec(yml || ''); return m ? m[1] : null; }
function cronForWorkflow(repo, file) { return cronOf(fs.readFileSync(path.join(repo, '.github/workflows', file), 'utf8')); }

/** all slot times (ms) with from <= t < to */
function slotsBetween(cron, from, to) {
  const c = typeof cron === 'string' ? parseCron(cron) : cron, out = [];
  const mins = [...c.min].sort((a, b) => a - b), hours = [...c.hour].sort((a, b) => a - b);
  const d0 = new Date(from); d0.setUTCHours(0, 0, 0, 0);
  for (let d = d0.getTime(); d < to; d += 864e5) {
    if (!c.dow.has(new Date(d).getUTCDay())) continue;
    for (const h of hours) for (const m of mins) { const t = d + h * 36e5 + m * 6e4; if (t >= from && t < to) out.push(t); }
  }
  return out;
}
function nextSlot(cron, now) { const s = slotsBetween(cron, now, now + 8 * 864e5); return s.length ? s[0] : null; }
function prevSlot(cron, now) { const s = slotsBetween(cron, now - 8 * 864e5, now + 1); return s.length ? s[s.length - 1] : null; }

/** a run counts toward the schedule when GitHub's cron started it, or the pacer did (run-name carries PACED_MARK) */
function isScheduledRun(r) { return r.event === 'schedule' || (r.event === 'workflow_dispatch' && String(r.display_title || r.name || '').includes(PACED_MARK)); }

/** Honest cadence: the share of cron slots in [from, to) that a scheduled or paced run served, i.e. a run created between
 * 10 minutes before the slot and the next slot. Several runs for one slot count once; a run 3 hours late serves only the slot it fell in. */
function coverage(cron, runs, from, to) {
  const slots = slotsBetween(cron, from, to), t = runs.filter(isScheduledRun).map(r => Date.parse(r.created_at)).sort((a, b) => a - b);
  let served = 0;
  slots.forEach((s, i) => { const end = i + 1 < slots.length ? slots[i + 1] : to; if (t.some(x => x >= s - 6e5 && x < end)) served++; });
  return { slots: slots.length, served, share: slots.length ? served / slots.length : null, runs: t.length };
}

/** Which targets are due at `now`: the latest slot has passed (by at most `grace`) and no run was created since 10 minutes before it.
 * lastRunAt: { [file]: ms of the newest run of that workflow, any event } */
function due(crons, lastRunAt, now, grace = 45 * 6e4) {
  const out = [];
  for (const [file, cron] of Object.entries(crons)) {
    const s = prevSlot(cron, now);
    if (s == null || now - s > grace) continue;
    if ((lastRunAt[file] || 0) >= s - 6e5) continue;
    out.push({ file, slot: s });
  }
  return out;
}

/** Listener uptime: share of [from, to) covered by successful runs of a long-running workflow (a run covers created_at .. updated_at; a run still in progress covers until `to`).
 * Overlap between runs counts once. This is the honest cadence measure for telegram-bot.yml, which listens instead of firing on a cron. */
function uptime(runs, from, to) {
  const iv = (runs || []).filter(r => r.status !== 'completed' || r.conclusion === 'success').map(r => [Math.max(from, Date.parse(r.run_started_at || r.created_at)), r.status === 'completed' ? Math.min(to, Date.parse(r.updated_at)) : to]).filter(x => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
  let covered = 0, end = from; for (const [a, b] of iv) { const s = Math.max(a, end); if (b > s) { covered += b - s; end = b; } }
  return { covered, span: to - from, share: to > from ? covered / (to - from) : null, runs: iv.length };
}

module.exports = { uptime, LISTENERS, TARGETS, PACED_MARK, parseCron, cronOf, cronForWorkflow, slotsBetween, nextSlot, prevSlot, isScheduledRun, coverage, due };
