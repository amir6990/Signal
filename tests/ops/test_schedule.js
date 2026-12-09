/* Unit tests for scripts/ops/schedule.cjs (cron slots, pacer due logic, honest cadence measure). Run: node tests/ops/test_schedule.js */
'use strict';
const assert = require('assert'), path = require('path');
const S = require(path.join(__dirname, '../../scripts/ops/schedule.cjs'));
const REPO = path.join(__dirname, '../..');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const U = s => Date.parse(s);

t('crons are read from the workflow files', () => {
  assert.strictEqual(S.cronForWorkflow(REPO, 'cloud-engine.yml'), '20 5,7,9,12,16,20 * * *');
  assert.strictEqual(S.cronForWorkflow(REPO, 'push-alerts.yml'), '47 4-18 * * 0-4,6');
});
t('cloud-engine: 6 slots a day', () => {
  const s = S.slotsBetween('20 5,7,9,12,16,20 * * *', U('2026-12-07T00:00Z'), U('2026-12-08T00:00Z'));
  assert.deepStrictEqual(s.map(x => new Date(x).toISOString().slice(11, 16)), ['05:20', '07:20', '09:20', '12:20', '16:20', '20:20']);
  assert.strictEqual(S.slotsBetween('20 5,7,9,12,16,20 * * *', U('2026-11-25T00:00Z'), U('2026-12-09T00:00Z')).length, 84);
});
t('push-alerts: 15 slots Sat–Thu, none on Friday', () => {
  const c = '47 4-18 * * 0-4,6';
  assert.strictEqual(S.slotsBetween(c, U('2026-12-04T00:00Z'), U('2026-12-05T00:00Z')).length, 0);   // 2026-12-04 is a Friday
  assert.strictEqual(S.slotsBetween(c, U('2026-12-05T00:00Z'), U('2026-12-06T00:00Z')).length, 15);
  assert.strictEqual(S.slotsBetween(c, U('2026-11-25T00:00Z'), U('2026-12-09T00:00Z')).length, 180);
});
t('cron fields: steps, ranges, lists', () => {
  const c = S.parseCron('*/10 1-3 * * *');
  assert.deepStrictEqual([...c.min], [0, 10, 20, 30, 40, 50]); assert.deepStrictEqual([...c.hour], [1, 2, 3]);
  assert.throws(() => S.parseCron('0 0 1 * *'));
});
t('next/prev slot', () => {
  const c = '20 5,7,9,12,16,20 * * *';
  assert.strictEqual(S.nextSlot(c, U('2026-12-09T20:21Z')), U('2026-12-10T05:20Z'));
  assert.strictEqual(S.prevSlot(c, U('2026-12-09T05:20Z')), U('2026-12-09T05:20Z'));
});
t('due: dispatch only when the slot passed, within grace, and no scheduled run since', () => {
  const crons = { 'cloud-engine.yml': '20 5,7,9,12,16,20 * * *' }, now = U('2026-12-09T07:21Z');
  assert.deepStrictEqual(S.due(crons, {}, now).map(d => d.file), ['cloud-engine.yml']);
  assert.strictEqual(S.due(crons, { 'cloud-engine.yml': U('2026-12-09T07:20:30Z') }, now).length, 0);   // GitHub's cron came on time
  assert.strictEqual(S.due(crons, { 'cloud-engine.yml': U('2026-12-09T05:21Z') }, now).length, 1);      // only the previous slot was served
  assert.strictEqual(S.due(crons, {}, U('2026-12-09T08:30Z')).length, 0);                                // past grace: wait for the next slot
});
t('coverage: one run per slot, late runs serve only the slot they fall in, manual runs do not count', () => {
  const c = '20 5,7,9,12,16,20 * * *', from = U('2026-12-09T00:00Z'), to = U('2026-12-10T00:00Z');
  const runs = [
    { event: 'schedule', created_at: '2026-12-09T05:25:00Z' },
    { event: 'workflow_dispatch', display_title: 'cloud-engine · paced', created_at: '2026-12-09T05:21:00Z' },   // same slot: counts once
    { event: 'schedule', created_at: '2026-12-09T08:58:00Z' },                                                    // late: serves 07:20 only
    { event: 'workflow_dispatch', display_title: 'cloud-engine', created_at: '2026-12-09T12:21:00Z' },          // manual: not counted
    { event: 'workflow_dispatch', display_title: 'cloud-engine · paced', created_at: '2026-12-09T16:21:00Z' },
  ];
  const r = S.coverage(c, runs, from, to);
  assert.deepStrictEqual([r.slots, r.served], [6, 3]); assert.strictEqual(r.share, 0.5);
});
t('uptime: legs cover time, overlaps count once, failures and cancelled runs do not', () => {
  const from = U('2026-12-09T00:00Z'), to = U('2026-12-09T12:00Z');
  const runs = [
    { status: 'completed', conclusion: 'success', run_started_at: '2026-12-09T00:00:00Z', updated_at: '2026-12-09T05:35:00Z' },
    { status: 'completed', conclusion: 'success', run_started_at: '2026-12-09T05:30:00Z', updated_at: '2026-12-09T09:00:00Z' },   // 5 min overlap
    { status: 'completed', conclusion: 'failure', run_started_at: '2026-12-09T09:00:00Z', updated_at: '2026-12-09T10:00:00Z' },
    { status: 'completed', conclusion: 'cancelled', run_started_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:05Z' },
    { status: 'in_progress', conclusion: null, run_started_at: '2026-12-09T11:00:00Z', updated_at: '2026-12-09T11:30:00Z' },       // still up: counts until `to`
  ];
  const u = S.uptime(runs, from, to);
  assert.strictEqual(u.covered, (9 * 60 + 60) * 60000); assert.strictEqual(u.runs, 3);
  assert.strictEqual(S.uptime([], from, to).share, 0);
});
console.log(`${n} tests passed`);
