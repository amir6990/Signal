/* Pacer: keeps cloud-engine and push-alerts on their cron schedule although GitHub drops most scheduled runs (measured 2026-11-25..12-09:
 * cloud-engine 11 of ~84 slots, push-alerts 22 of ~180, telegram every-10-min cron about once a day — so adding cron slots does not help).
 * One leg of a self-relaying chain (pacer.yml): sleep until the next slot, dispatch whatever is due and was not already started by GitHub's
 * own cron, repeat until the leg's budget is used, then dispatch the next leg. workflow_dispatch made with the job's GITHUB_TOKEN is allowed
 * to start runs (GitHub docs), so no personal token or outside service is needed. Duplicate chains collapse in the pacer concurrency group.
 * Env: GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_REF_NAME; PACER_BUDGET_MIN (default 340), PACER_ONCE=1 (no sleeping, no relay), PACER_DRY=1. */
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const S = require('./schedule.cjs');

const repo = process.env.GITHUB_REPOSITORY || 'amir6990/signal', ref = process.env.GITHUB_REF_NAME, token = process.env.GITHUB_TOKEN;
const budget = (+process.env.PACER_BUDGET_MIN || 340) * 6e4, once = process.env.PACER_ONCE === '1', dry = process.env.PACER_DRY === '1';
const t0 = Date.now(), log = [];
const say = s => { const l = new Date().toISOString().slice(0, 16) + 'Z ' + s; console.log(l); log.push(l); };
const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));

async function api(method, p, body) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch('https://api.github.com/repos/' + repo + p, { method, headers: { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      if (r.ok) return r.status === 204 ? {} : r.json();
      const txt = await r.text();
      if (r.status < 500 && r.status !== 429) throw Object.assign(new Error(method + ' ' + p + ' → ' + r.status + ' ' + txt.slice(0, 200)), { fatal: true });
      say('retry ' + r.status + ' ' + p);
    } catch (e) { if (e.fatal) throw e; say('retry ' + e.message); }
    await sleep(5000 * (i + 1));
  }
  throw new Error(method + ' ' + p + ' failed after 5 tries');
}
// newest run that counts toward the schedule (GitHub cron or an earlier pacer dispatch); a manual or push-triggered run does not stand in for a slot
const lastRunAt = async file => { const j = await api('GET', `/actions/workflows/${file}/runs?per_page=20`); if (S.LISTENERS.includes(file) && (j.workflow_runs || []).some(x => x.status === 'in_progress' || x.status === 'queued')) return Date.now(); const r = (j.workflow_runs || []).find(S.isScheduledRun); return r ? Date.parse(r.created_at) : 0; };
const dispatch = async (file, inputs) => dry ? say('DRY dispatch ' + file) : api('POST', `/actions/workflows/${file}/dispatches`, { ref, inputs });

const crons = Object.fromEntries(S.TARGETS.map(f => [f, S.cronForWorkflow(process.cwd(), f)]));
say('pacer leg on ' + ref + ' · ' + Object.entries(crons).map(([f, c]) => f + " '" + c + "'").join(' · '));

let fired = 0;
for (;;) {
  // a GitHub API outage (500/503 for minutes, seen 2026-12-10 15:48Z) must not kill the leg: that skipped the relay and left the chain down ~12 h
  try {
    const now = Date.now(), last = {};
    for (const f of S.TARGETS) last[f] = await lastRunAt(f);
    for (const d of S.due(crons, last, now)) {
      try { await dispatch(d.file, { via: 'pacer' }); fired++; say('dispatched ' + d.file + ' for slot ' + new Date(d.slot).toISOString().slice(11, 16) + 'Z'); }
      catch (e) { say('FAILED dispatch ' + d.file + ': ' + e.message); }
    }
  } catch (e) { say('FAILED slot check: ' + e.message); }
  if (once) break;
  const next = Math.min(...S.TARGETS.map(f => S.nextSlot(crons[f], Date.now() + 1000)));
  const wake = next + 60e3;                                   // one minute after the slot: GitHub's own cron, if it fires on time, wins
  if (wake > t0 + budget) {                                   // the next slot belongs to the next leg: use up this leg's budget first (no tight relay loop overnight)
    say('next slot ' + new Date(next).toISOString().slice(0, 16) + 'Z is past this leg; idling to the end of the leg');
    await sleep(t0 + budget - Date.now()); break;
  }
  say('sleeping until ' + new Date(wake).toISOString().slice(0, 16) + 'Z');
  await sleep(wake - Date.now());
}
if (!once) {   // relay: keep trying for ~15 min; if it still fails, the pacer's own cron restarts the chain
  let ok = false;
  for (let i = 0; i < 6 && !ok; i++) { try { await dispatch('pacer.yml', {}); ok = true; say('next leg dispatched'); } catch (e) { say('relay failed: ' + e.message); await sleep(120e3); } }
  if (!ok) process.exitCode = 1;
}
say(`leg done: ${fired} dispatch(es) in ${Math.round((Date.now() - t0) / 6e4)} min`);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + log.join('\n') + '\n```\n');
