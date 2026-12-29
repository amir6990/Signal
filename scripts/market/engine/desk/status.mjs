// Market engine desk job: market/data/engine/desk-status.json (what the app and the bot show about today's desk) and the publish guard.
// Usage: node status.mjs ok <workdir> | node status.mjs fail <workdir> | node status.mjs quiet <workdir> | node status.mjs guard | node status.mjs guard-learn | node status.mjs guard-ranges | node status.mjs guard-ammim
import fs from 'node:fs'; import path from 'node:path'; import { execSync } from 'node:child_process'; import { createRequire } from 'node:module';
const [, , mode, W] = process.argv;
const E = 'market/data/engine/';
const ALLOWED = new Set(['market/data/forecast.json', E + 'actiondesk.json', E + 'desk-forecast-log.csv', E + 'desk-status.json', E + 'model-monitor.json', E + 'ref.json', E + 'symta.json', E + 'index-risk.json', E + 'medium.json', E + 'trend.json', E + 'smart.json', E + 'smart-hist.json', E + 'money.json']);
// market-learn.yml may commit only the market champion record, its change log and its own result (scripts/market/engine/desk/learn.py)
const LEARN = new Set(['scripts/market/engine/desk/lock.json', 'scripts/market/engine/desk/model-changes.jsonl', E + 'model-learn.json']);
// market-ranges.yml may commit only the reference series, the range-forecast ledger and back-test, the index correction risk, the gold, currency and crypto signals, and the forecast page data
// market-ammim.yml may commit only the AMMIM file (verdicts, models, today's forecasts) and the forecast page data
const AMMIM = new Set([E + 'ammim.json', 'market/data/forecast.json', 'market/data/fchist.json']);
const RANGES = new Set(['market/data/forecast.json', E + 'ref.json', E + 'fc-latest.json', E + 'fc-backtest.json', E + 'scenario.json', E + 'index-risk.json', E + 'assetsig.json']), RANGES_DIR = /^market\/data\/engine\/fcledger\/\d{4}-\d{2}\.json$/;
if (mode === 'guard' || mode === 'guard-learn' || mode === 'guard-ranges' || mode === 'guard-ammim') {   // the job may only ever commit these files
  const ok = mode === 'guard' ? ALLOWED : mode === 'guard-learn' ? LEARN : mode === 'guard-ammim' ? AMMIM : { has: f => RANGES.has(f) || RANGES_DIR.test(f) };
  const files = execSync('git diff --cached --name-only', { encoding: 'utf8' }).split('\n').filter(Boolean), bad = files.filter(f => !ok.has(f));
  if (bad.length) { console.error('refusing to publish files outside the desk data: ' + bad.join(', ')); process.exit(1); }
  console.log('publishing only: ' + (files.join(', ') || '(nothing)')); process.exit(0);
}
const rd = f => { try { return JSON.parse(fs.readFileSync(path.join(W, f), 'utf8').trim().split('\n').pop()); } catch (e) { return null; } };
const FA = { 'no-overview': 'تی‌اس‌ای‌تی‌ام‌سی تاریخ آخرین جلسه را اعلام نکرد', fetch: 'قیمت بخشی از نمادها دریافت نشد', 'missing-session': 'جلسهٔ تازه اعلام شد ولی قیمت‌هایش نرسید',
  'session-mismatch': 'تاریخ قیمت‌ها با آخرین جلسهٔ بازار نمی‌خواند', coverage: 'تعداد نمادهای معامله‌شده کمتر از معمول بود', future: 'تاریخ نادرست در داده', dates: 'ترتیب تاریخ‌ها نادرست بود',
  'history-changed': 'دادهٔ گذشته هنگام افزودن روز تازه تغییر کرد', 'names-changed': 'فهرست نمادها تغییر کرد', 'refit-mismatch': 'مدل بازسازی‌شده با مدل فعال (قهرمان) یکی نبود', 'calib-mismatch': 'نگاشت احتمال بازسازی‌شده با مدل فعال یکی نبود',
  'desk-shape': 'ساختار فایل میز اقدام نادرست بود', 'desk-date': 'تاریخ میز اقدام با داده نمی‌خواند', 'item-shape': 'بعضی ردیف‌های میز ناقص بودند', ranks: 'رتبه‌بندی فهرست نادرست بود', 'log-rewritten': 'ثبت پیش‌بینی‌ها ردیف‌های قبلی را از دست داد' };
const run = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;
let lastDesk = null; try { lastDesk = JSON.parse(fs.readFileSync(E + 'actiondesk.json', 'utf8')).stores['hub.actiondesk.v1'].meta.asOf; } catch (e) {}
const checks = ['check-data.json', 'check-model.json', 'check-out.json'].map(rd).filter(Boolean);
const out = { version: 1, at: new Date().toISOString(), ok: mode === 'ok' || mode === 'quiet', deskAsOf: lastDesk, run, checks };
// where the day's prices came from: the runner's own TSETMC read, or the Altis app in Iran (desk/relay-in.mjs)
try { const fr = JSON.parse(fs.readFileSync(path.join(W, 'rec', 'fetch-report.json'), 'utf8')); out.source = fr.source || 'tsetmc'; if (fr.relay) out.relayReadAt = fr.relay.readAt; } catch (e) { /* no fetch yet */ }
// what BrsApi, the first source since 2026-12-26, answered in this run (desk/brs-in.mjs): a refused key, a used-up quota or a failed read is said in words
try { const b = JSON.parse(fs.readFileSync(path.join(W, 'brs-report.json'), 'utf8')); out.brs = { ok: !!b.ok, code: b.code || null, at: b.at || null }; if (b.fa) out.brs.fa = b.fa; } catch (e) { /* not asked in this run */ }
// the source and read time of the prices in the desk that is on show: this run's when it publishes one, else what the last committed status says
if (mode === 'ok') { out.prices = { source: out.source || null, readAt: out.relayReadAt || out.at }; }
else try { const p = JSON.parse(execSync('git show HEAD:' + E + 'desk-status.json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); if (p.deskAsOf === lastDesk && p.prices) out.prices = p.prices; } catch (e) { /* first run */ }
// published through the session before TSETMC's latest one (relay-in.mjs `through`): said plainly, with both dates
const cd = checks.find(c => c.code === 'ok' && c.behind);
if (mode === 'ok' && cd) { out.behind = cd.behind; const j = d => { d = String(d); return d.slice(0, 4) + '/' + d.slice(4, 6) + '/' + d.slice(6); };
  out.fa = 'میز با دادهٔ جلسهٔ ' + j(cd.behind.through) + ' منتشر شد. قیمت‌های پایانی جلسهٔ ' + j(cd.behind.session) + ' هنگام خواندن در TSETMC منتشر نشده بود؛ اجرای بعدی آن را اضافه می‌کند.'; }
if (mode === 'fail') { const f = checks.find(c => !c.ok); out.code = f ? f.code : 'step-failed'; out.why = f ? f.why : 'a step of the job failed before its checks ran';
  out.fa = 'میز اقدام امروز منتشر نشد: ' + (f && FA[f.code] || 'یکی از مرحله‌های ساخت خطا داد') + '. میز قبلی (' + (lastDesk || '—') + ') سر جایش است.';
  // short data is usually TSETMC still filling the day's lists after the close: the next slot (evening or morning) retries by itself
  if (out.brs && out.brs.fa) out.fa += ' ' + out.brs.fa + '.';
  if (out.code === 'coverage' || out.code === 'missing-session') out.fa += ' دادهٔ جلسهٔ آخر هنوز کامل نیست؛ اجرای بعدی (عصر یا صبح پیش از ۸:۳۰) خودکار دوباره تلاش می‌کند و فقط با دادهٔ کامل منتشر می‌کند.'; }
// nothing to publish (check.py exit 3): the market was closed, or no session after the desk yet. The published desk is still the latest,
// so the status says so instead of keeping an earlier failure on show (2026-12-25: 1 Dey was closed, the 'prices did not arrive' note stayed)
if (mode === 'quiet') { const q = checks.find(c => c.code === 'no-new-session' || c.code === 'session-open') || {}; out.code = q.code || 'no-new-session'; out.why = q.why || null;
  let J = null; try { J = createRequire(import.meta.url)(path.resolve('market/jcal.js')); } catch (e) { /* dates stay Gregorian */ }
  const jd = d => { const s = String(d || '').replace(/-/g, ''); if (!/^\d{8}$/.test(s)) return '—'; try { return J.toJ(J.gd(+s)).replace(/[0-9]/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]); } catch (e) { return s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6); } };
  const closed = /nothing traded/.test(out.why || ''), m = /lists (\d{8})/.exec(out.why || '');
  out.fa = out.code === 'session-open' ? 'جلسهٔ امروز هنوز باز است؛ میز پس از پایان جلسه ساخته می‌شود. میز ' + jd(lastDesk) + ' تا آن موقع جدیدترین است.'
    : closed ? 'جلسهٔ تازه‌ای نبود: TSETMC روز ' + jd(m && m[1]) + ' را بدون معامله (بازار بسته) نشان می‌دهد. میز ' + jd(lastDesk) + ' همچنان جدیدترین است.'
    : 'جلسهٔ تازه‌ای پس از ' + jd(lastDesk) + ' اعلام نشده است؛ این میز همچنان جدیدترین است.'; }
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
