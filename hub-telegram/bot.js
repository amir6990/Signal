'use strict';
/* Altis Telegram bot — information only. It never trades and never computes a signal of its own.
   Main source (2026-12-18): the Altis cloud files (market/data/forecast.json, optledger.json, bonds.json), the same ones the Altis app shows,
   read every cycle (altis.js) — signals, forecasts, queue warnings, index, options. Finance Hub is optional: when its files load,
   its older commands (/opportunities, /trades, /desk, /hub …) keep working; when they don't, Altis still works. */
const fs = require('fs'), path = require('path'), https = require('https'), http = require('http');
const feed = require('./hubfeed'), M = require('./messages'), AU = require('./audit'), SG = require('./signals'), AL = require('./altis'), FW = require('./fundwatch');
const DAY = 864e5;

function loadConfig(file) {
  const f = file || process.env.HUB_BOT_CONFIG || path.join(__dirname, 'config.json'); let c = {};
  if (fs.existsSync(f)) c = JSON.parse(fs.readFileSync(f, 'utf8'));
  const ex = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.example.json'), 'utf8')); c = Object.assign({}, ex, c);
  c.token = process.env.TELEGRAM_BOT_TOKEN || c.token; c.__dir = path.dirname(f);
  ['hubCore', 'stateFile'].forEach(k => { if (c[k] && !path.isAbsolute(c[k])) c[k] = path.resolve(c.__dir, c[k]); });
  if (c.dataSource && c.dataSource.dir && !path.isAbsolute(c.dataSource.dir)) c.dataSource.dir = path.resolve(c.__dir, c.dataSource.dir);
  return c;
}
/* ---------- state (atomic write; contains no token) ---------- */
const HOLDINGS_KEYS = ['pos', 'posRec', 'pfSealed', 'pfChat', 'pfAt', 'pfRev', 'pfLast', 'pa'];   // the bot carries no holdings: old copies (the 2026-12-08 encrypted hand-over, /buy positions) are dropped from its state
function loadState(cfg) { let st; try { st = JSON.parse(fs.readFileSync(cfg.stateFile, 'utf8')); } catch (e) { return { owner: null, chats: {}, sent: {}, sig: {}, offset: 0, last: {} }; } HOLDINGS_KEYS.forEach(k => { delete st[k]; }); return st; }
function saveState(cfg, st) { const tmp = cfg.stateFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(st)); fs.renameSync(tmp, cfg.stateFile); }
/* ---------- Telegram API ---------- */
function api(cfg, method, params) {
  return new Promise((res, rej) => {
    const u = new URL(cfg.apiBase.replace(/\/$/, '') + '/bot' + cfg.token + '/' + method), body = JSON.stringify(params || {}), lib = u.protocol === 'https:' ? https : http;
    const rq = lib.request(u, { method: 'POST', agent: u.protocol === 'https:' ? require('./proxy').agentFor() : undefined, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }, timeout: 40000 }, r => { const b = []; r.on('data', c => b.push(c)); r.on('end', () => { let j; try { j = JSON.parse(Buffer.concat(b).toString()); } catch (e) { return rej(new Error('bad response ' + r.statusCode)); } j.ok ? res(j.result) : rej(Object.assign(new Error(j.description || 'telegram error'), { code: j.error_code, retry: j.parameters && j.parameters.retry_after })); }); });
    rq.on('timeout', () => rq.destroy(new Error('timeout'))); rq.on('error', e => rej(new Error(String(e.message).split(cfg.token).join('***')))); rq.end(body);
  });
}
const ackMarkup = n => ({ inline_keyboard: [[{ text: '✓ دریافت شد', callback_data: 'a:' + n }]] });
const MENU = { keyboard: [[{ text: '/signals' }, { text: '/medium' }], [{ text: '/fc' }, { text: '/queue' }], [{ text: '/options' }, { text: '/bonds' }, { text: '/funds' }], [{ text: '/index' }, { text: '/status' }, { text: '/help' }]], resize_keyboard: true, is_persistent: true };
async function send(cfg, chat, text, markup) {
  const t = text.length > 4000 ? text.slice(0, Math.max(text.lastIndexOf('\n', 3990), 3000)) + '\n…' : text;   // cut at a line end so no HTML tag is left open
  for (let i = 0; i < 3; i++) { try { return await api(cfg, 'sendMessage', { chat_id: chat, text: t, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: markup || MENU }); } catch (e) { if (e.code === 429 && e.retry) await new Promise(r => setTimeout(r, e.retry * 1000 + 100)); else if (i === 2 || (e.code >= 400 && e.code < 500)) throw e; else await new Promise(r => setTimeout(r, 800)); } }
}
/* ---------- event detection (pure function of snapshot + state) ---------- */
const isExit = M.isExit, isF0 = x => typeof x === 'number' && isFinite(x);
function detect(S, st, cfg) {
  const ev = [], byKey = {}; S.opps.forEach(a => { byKey[a.key] = a; }); const now = S.at, fresh = !(S.dates && S.dates.stale);
  // 1) opportunities — only validated, active ones, and never when the data is stale
  S.opps.forEach(a => { const o = a.opp; if (!o || !o.active || !fresh) return; const sid = o.sid, kind = isExit(o) ? 'sell' : 'buy', prev = st.sig[sid];
    if (!prev) { st.sig[sid] = { key: a.key, sym: a.sym, kind, buy: o.buy, stop: o.stop, tp: o.tp, a9: o.a9, px: a.px, first: now, hit: [], open: true };
      ev.push({ id: kind + ':' + sid, type: kind, sym: a.sym, px: a.px, st: o.statusFa, text: M.opp(a) }); return; }
    if (prev.open) { const mid = b => b ? (b[0] + b[1]) / 2 : null, mv = (x, y) => typeof x === 'number' && typeof y === 'number' && x !== 0 ? Math.abs(y / x - 1) : (x == null) !== (y == null) ? 1 : 0, why = [];
      if (mv(mid(prev.buy), mid(o.buy)) >= 0.01) why.push('محدودهٔ ورود جابه‌جا شد'); if (mv(prev.stop, o.stop) >= 0.01) why.push('حد ضرر تغییر کرد'); if (mv((prev.tp || [])[0], (o.tp || [])[0]) >= 0.01 || (prev.tp || []).length !== (o.tp || []).length) why.push('هدف‌ها تغییر کردند');
      if (why.length) { ev.push({ id: 'lvl:' + sid + ':' + [mid(o.buy), o.stop, (o.tp || [])[0]].map(v => Math.round(v || 0)).join('_'), type: 'alerts', sym: a.sym, px: a.px, st: o.statusFa, text: M.levelChange(a, o, prev, why) }); prev.buy = o.buy; prev.stop = o.stop; prev.tp = o.tp; } }
    if (prev.open && prev.a9 !== o.a9) { ev.push({ id: 'chg:' + sid + ':' + o.a9, type: 'alerts', sym: a.sym, px: a.px, st: o.statusFa, text: M.change(a, prev.a9Fa || prev.a9, o.a9Fa || o.a9) }); prev.a9 = o.a9; prev.a9Fa = o.a9Fa; }
  });
  // 2) every open signal: stop / target by current price (also when the Hub already retired it), then ended if the Hub no longer lists it
  const ALL = {}; (S.assets || []).forEach(a => { ALL[a.key] = a; });
  Object.keys(st.sig).forEach(sid => { const s = st.sig[sid]; if (!s.open) return; const cur = byKey[s.key], a = ALL[s.key] || cur, px = a && typeof a.px === 'number' ? a.px : null, listed = cur && cur.opp && cur.opp.sid === sid && cur.opp.active;
    if (px != null && fresh && s.kind === 'buy') { if (typeof s.stop === 'number' && px <= s.stop) { ev.push({ id: 'stop:' + sid, type: 'alerts', sym: s.sym, text: M.hit({ sym: s.sym, px }, 'stop', s.stop) }); s.open = false; s.closed = 'stop'; return; }
      (s.tp || []).forEach((t, i) => { if (px >= t && s.hit.indexOf(i) < 0) { s.hit.push(i); ev.push({ id: 'tp' + (i + 1) + ':' + sid, type: 'alerts', sym: s.sym, text: M.hit({ sym: s.sym, px }, 'هدف ' + M.fa(i + 1), t) }); } }); }
    if (listed) return;
    s.open = false; s.closed = s.closed || 'ended'; ev.push({ id: 'end:' + sid, type: 'alerts', sym: s.sym, text: M.ended({ sym: s.sym }, 'دیگر در فهرست فرصت‌های معتبر Finance Hub نیست (ابطال/خروج/عبور از افق). تصمیم نهایی با شماست.') }); });
  // 3) Hub alerts (support/resistance break, trend change, rising risk …) — id carries the data date so one event is sent once
  (S.alerts || []).forEach(al => { ev.push({ id: 'al:' + al.t + ':' + al.at, type: 'model', text: '🧪 ' + M.esc(al.fa) }); });
  // invalidation-level break on valid signals / near-opportunities (the level comes from the Hub decision record)
  S.opps.concat(S.near).forEach(a => { const o = a.opp; if (!o || !o.active || !Array.isArray(o.buy) || typeof o.inv !== 'number' || typeof a.px !== 'number' || !fresh) return; const sell = isExit(o), broken = sell ? (o.inv >= o.buy[1] && a.px >= o.inv) : (o.inv <= o.buy[0] && a.px <= o.inv); if (broken) ev.push({ id: 'inv:' + a.key + ':' + (S.dates && S.dates.lastData), type: 'alerts', sym: a.sym, text: '🔻 شکست سطح ابطال — ' + M.esc(a.sym) + '\nقیمت: ' + M.num(a.px) + ' · سطح: ' + M.num(o.inv) }); });
  // 3b) Action desk: one message when a new desk is published (the same lists, ranking and fields as the app's «میز اقدام» tab)
  const K = S.altis && S.altis.F ? null : S.desk; if (K && K.asOf && (K.strict.length || K.buy.length)) { const top = (L, n) => L.slice(0, n).map(x => M.deskRow(x)).join('\n');
    ev.push({ id: 'desk:' + K.asOf, type: 'buy', text: ['📋 میز اقدام به‌روز شد — داده تا ' + M.esc(K.dataThrough || K.asOf)].concat(M.deskSummary(S).slice(1), ['', 'سرِ فهرست سخت‌گیرانه:', top(K.strict, 5)], K.buy.length && !M.shortOff(K) ? (K.unranked ? ['', 'معامله‌های صف خرید: ' + M.fa(K.buy.length) + ' نماد، هم‌ارز و بدون رتبه (ترتیب کنار گذاشته شد؛ دلیل در /trades)'] : ['', 'سرِ معامله‌های صف خرید:', top(K.buy, 5)]) : [], ['', 'همهٔ موارد: /opportunities · /trades · جزئیات: /desk نماد', '⚠️ اطلاع‌رسانی است، نه دستور معامله.']).join('\n') }); }
  // 4) model validity / data health
  const ms = JSON.stringify(S.models && (S.models.n || S.models.counts || S.models)); if (st.last.models && st.last.models !== ms) ev.push({ id: 'mdl:' + now, type: 'model', text: '🧪 وضعیت اعتبار مدل‌ها تغییر کرد\n' + M.esc(ms).slice(0, 600) }); st.last.models = ms;
  const D = S.dates; if (D && (D.stale || D.needRetest)) ev.push({ id: 'data:' + (D.stale ? 'stale' : 'retest') + ':' + D.lastData, type: 'data', text: '🗄 ' + (D.stale ? 'داده کهنه است' : 'مدل‌ها پس از دادهٔ جدید بازآزمایی نشده‌اند') + '\n' + M.esc(D.fa || '') + (D.warn ? '\n' + M.esc(D.warn) : '') });
  ev.forEach(e => { if (!e.text.includes('زمان تولید')) e.text += M.foot(S, e.px != null ? e.px : ((S.assets || []).find(x => x.sym === e.sym) || {}).px, e.st); });
  return ev;
}
/* ---------- routing / settings ---------- */
const TYPES = { buy: 'فرصت خرید', sell: 'فرصت فروش/خروج', alerts: 'هشدارها', model: 'اعتبار مدل', data: 'وضعیت داده' };
function chatCfg(cfg, st, id) { return st.chats[id] || (st.chats[id] = { on: Object.assign({}, cfg.defaults), watch: [] }); }
function allowed(cfg, st, id) { return (cfg.allowedChatIds || []).map(String).includes(String(id)) || (st.owner != null && String(st.owner) === String(id)); }
function wants(c, e) { if (!c.on[e.type]) return false; if (c.watch.length && e.sym && (e.type === 'buy' || e.type === 'sell' || e.type === 'alerts')) return c.watch.includes(String(e.sym).toUpperCase()); return true; }
/* many events of one kind in one cycle -> ONE digest message (the full text of each stays available via /asset SYMBOL); opportunity messages stay individual up to 3 */
const KIND_TITLE = { inv: '🔻 شکست سطح ابطال', chg: '🔄 تغییر وضعیت', lvl: '✏️ تغییر سطوح سیگنال', end: '⚪️ خاتمه/ابطال سیگنال', buy: '🟢 فرصت‌های خرید', sell: '🔴 فرصت‌های فروش/خروج', hit: '🎯 رسیدن به هدف/حد ضرر', model: '🧪 تغییر اعتبار مدل' };
function digest(pend) {
  const g = {}; pend.forEach(e => { const k = String(e.id).split(':')[0]; (g[k] = g[k] || []).push(e); }); const out = [];
  Object.keys(g).forEach(k => { const L = g[k]; if (L.length <= 3 || !e0(L).sym) { out.push(...L); return; }
    const lines = L.slice(0, 30).map(e => { const t = e.text.split('\n'); const body = t.find((x, i) => i > 0 && x && !/^(—|⏱)/.test(x)) || ''; return '• ' + M.esc(e.sym) + (body ? ' — ' + body.slice(0, 110) : ''); });
    const foot = (L[0].text.split('\n— — —\n')[1] || '').split('\n').slice(0, 2).join('\n');
    out.push({ id: 'dig:' + k + ':' + L.length + ':' + L[0].id, type: L[0].type, pri: Math.min.apply(null, L.map(x => x.pri || 9)) % 9 || undefined, members: L.map(e => e.id), text: (KIND_TITLE[k] || '🔔 رویدادها') + ' — ' + L.length + ' مورد\n' + lines.join('\n') + (L.length > 30 ? '\n… و ' + (L.length - 30) + ' مورد دیگر' : '') + '\nجزئیات هر مورد: /asset نماد' + (foot ? '\n— — —\n' + foot : '') }); });
  return out;
}
function e0(L) { return L[0]; }
async function deliver(cfg, st, events, now) {
  now = now || Date.now(); let sent = 0; const chats = Object.keys(st.chats).filter(id => allowed(cfg, st, id));
  const kindOf = e => e.digest && !e.members ? 'digest' : AU.kindOf(e);
  async function out(id, e) { const kind = kindOf(e), want = AU.needsAck({ kind }), r = await send(cfg, id, e.text, want ? ackMarkup((st.auditN || 0) + 1) : null); AU.recordSent(st, { type: e.type, kind, msgId: r && r.message_id }, Date.now()); sent++; return r; }
  for (const id of chats) { const pend = events.filter(e => (!e.chat || String(e.chat) === String(id)) && !st.sent[id + '|' + e.id] && wants(chatCfg(cfg, st, id), e)), R = SG.route(cfg, pend, now);
    R.held.forEach(e => { SG.hold(st, e, now); st.sent[id + '|' + e.id] = now; });   // waits for the daily digest; never sent twice
    for (const e of digest(R.now)) { try { await out(id, e); (e.members || [e.id]).forEach(m => { st.sent[id + '|' + m] = now; }); } catch (er) { st.lastErr = er.message; } }
    if (SG.digestDue(cfg, st, now)) { try { const d = SG.digest(st, now); await out(id, Object.assign(d, { pri: undefined })); st.digestDay = SG.teh(now).date; st.dq = []; } catch (er) { st.lastErr = er.message; } } }
  const cut = now - 120 * DAY; Object.keys(st.sent).forEach(k => { if (st.sent[k] < cut) delete st.sent[k]; }); return sent;
}
/* ---------- commands ---------- */
const HELP = ['Altis — ربات اطلاع‌رسانی (فقط اطلاعات؛ هیچ معامله‌ای انجام نمی‌شود). داده همان پلتفرم Altis است.', '/signals [صفحه] — سیگنال‌های خرید، فروش و اختیار معامله برای جلسهٔ پیش رو', '/signals نماد — جزئیات، دلیل، تأیید/ابطال و ریسک یک سیگنال', '/medium [صفحه] — خرید میان‌مدت: بازهٔ خرید ۷ جلسه، نگه‌داری حدود یک ماه', '/fc [نماد] — پیش‌بینی جلسه‌های بعد (هر سهم، صندوق، طلا، ارز، جهانی)', '/queue [sq] — هشدار صف خرید / صف فروش', '/index — پیش‌بینی و احتمال اصلاح شاخص', '/options — استراتژی‌های اختیار و دستورهای آن', '/bonds — بازده اخزا', '/funds [اهرم|موج] — سهام صندوق‌های اهرم و موج و سبد PRX، و آخرین خریدهای آن‌ها', '', 'Finance Hub (اختیاری):', '/hub [buy|sell] [فیلتر] [صفحه] — سیگنال‌های Hub', '/market — وضعیت بازار', '/opportunities [نماد] [صفحه] — میز اقدام: فهرست سخت‌گیرانه (همان فهرست اپ، به ترتیب رتبه)', '/trades [نماد] [صفحه] — میز اقدام: معامله‌های صف خرید', '/desk نماد — جزئیات، دلیل، تأیید/ابطال و ریسک‌های یک مورد میز اقدام', '/find متن — جستجوی نماد/نام در همهٔ دارایی‌ها', '/menu — نمایش دکمه‌های منو', '/issued — سیگنال‌های صادرشده و وضعیت آن‌ها', '/asset نماد — جزئیات یک دارایی', '/near [فیلتر] [صفحه] — نزدیک به فرصت (تأییدنشده)', '/status — وضعیت داده/مدل/ربات', '/settings — تنظیم نوع اعلان‌ها', '/notify نوع on|off  (' + Object.keys(TYPES).join(' ، ') + ')', '/watch نماد · /unwatch نماد · /watchlist'].join('\n');
async function onMessage(cfg, st, S, msg) {
  const id = msg.chat.id, text = (msg.text || '').trim(); if (!text.startsWith('/')) return null;
  const [cmd0, ...args] = text.split(/\s+/), cmd = cmd0.split('@')[0].toLowerCase();
  if (cmd === '/start') { if (st.owner == null && !(cfg.allowedChatIds || []).length) st.owner = id; if (!allowed(cfg, st, id)) return 'دسترسی ندارید.'; chatCfg(cfg, st, id); return HELP; }
  if (!allowed(cfg, st, id)) return 'دسترسی ندارید.';
  const c = chatCfg(cfg, st, id); if (!S) return 'داده‌ای هنوز بارگذاری نشده است.';
  switch (cmd) {
    case '/help': return HELP;
    case '/market': return M.market(S);
    case '/opportunities': return S.desk ? M.deskList(S, args, 'strict') : M.oppList(S, args);
    case '/trades': return M.deskList(S, args, 'buy');
    case '/desk': return M.deskItem(S, args);
    case '/find': return M.find(S, args);
    case '/menu': return HELP;
    case '/signals': return AL.signals(S.altis || {}, args, Date.now());
    case '/medium': return require('./medium').full((S.altis || {}).F, args, Date.now());
    case '/fc': case '/forecast': return AL.fc(S.altis || {}, args);
    case '/queue': return AL.queue(S.altis || {}, args, Date.now());
    case '/index': return AL.index(S.altis || {});
    case '/options': return AL.options(S.altis || {}, Date.now());
    case '/bonds': return AL.bonds(S.altis || {}, Date.now());
    case '/funds': return FW.funds(FW.last(), args);
    case '/hub': return S.hubOk === false ? 'دادهٔ Finance Hub این دور خوانده نشد؛ سیگنال‌های Altis: /signals' : M.confList(S, args);
    case '/near': return M.nearList(S, args);
    case '/issued': { const L = Object.keys(st.sig).map(k => st.sig[k]).sort((a, b) => b.first - a.first).slice(0, 20); if (!L.length) return 'هنوز سیگنالی صادر نشده است. (این فهرست، سیگنال‌های صادرشدهٔ همین ربات است؛ پرتفوی واقعی شما در ربات نیست.)';
      return 'سیگنال‌های صادرشده:\n' + L.map(s => (s.open ? '🟢 باز' : '⚪️ بسته (' + ({ stop: 'حد ضرر', ended: 'ابطال/پایان' }[s.closed] || s.closed) + ')') + ' · ' + M.esc(s.sym) + ' · ' + (s.kind === 'sell' ? 'فروش' : 'خرید') + ' · حد ضرر ' + M.num(s.stop) + ' · ' + M.when(s.first) + (s.hit.length ? ' · اهداف رسیده: ' + M.fa(s.hit.map(i => i + 1).join('،')) : '')).join('\n'); }
    case '/asset': { if (!args[0]) return 'نماد را وارد کنید: /asset نماد'; const q = args.join(' ').toUpperCase(); const a = (S.assets || []).find(x => String(x.sym).toUpperCase() === q || String(x.name || '').toUpperCase() === q); return a ? M.asset(a) : 'نماد پیدا نشد.'; }
    case '/status': return AL.statusLines(S.altis).join('\n') + '\n\n' + (S.hubOk === false ? 'Finance Hub: این دور خوانده نشد (' + M.esc(String(S.hubErr || '').slice(0, 80)) + ')' : M.status(S, st.last));
    case '/settings': return 'اعلان‌ها:\n' + Object.keys(TYPES).map(k => (c.on[k] ? '✅ ' : '⬜️ ') + TYPES[k] + ' (' + k + ')').join('\n') + '\nدارایی‌های پیگیری‌شده: ' + (c.watch.length ? c.watch.join('، ') : 'همه');
    case '/notify': { const k = (args[0] || '').toLowerCase(), v = (args[1] || '').toLowerCase(); if (!TYPES[k] || !['on', 'off'].includes(v)) return 'نمونه: /notify buy off'; c.on[k] = v === 'on'; return TYPES[k] + (c.on[k] ? ' روشن شد.' : ' خاموش شد.'); }
    case '/watch': { const s = (args[0] || '').toUpperCase(); if (!s) return 'نمونه: /watch فملی'; if (!c.watch.includes(s)) c.watch.push(s); return 'پیگیری: ' + c.watch.join('، '); }
    case '/unwatch': { const s = (args[0] || '').toUpperCase(); c.watch = c.watch.filter(x => x !== s); return 'پیگیری: ' + (c.watch.join('، ') || 'همه'); }
    case '/watchlist': return 'پیگیری: ' + (c.watch.join('، ') || 'همه');
    default: return 'دستور ناشناخته. /help';
  }
}
/* ---------- one cycle: refresh hub data -> detect -> deliver ---------- */
/* D43 — overlay the local collector's quotes (hub-live, http://127.0.0.1:8791): fresh Live/Delayed/Closed prices replace the Hub's last-published price for stop/target
   detection; assets whose live quote is Stale/Offline never produce a NEW signal; a collector outage is reported once (never silent). Collector absent => unchanged behaviour. */
async function overlayLive(cfg, S) {
  const base = (cfg.liveBase || process.env.HUB_LIVE_URL || 'http://127.0.0.1:8791').replace(/\/$/, ''); let j;
  try { const r = await fetch(base + '/api/latest', { signal: AbortSignal.timeout(4000) }); if (!r.ok) throw new Error('HTTP ' + r.status); j = await r.json(); } catch (e) { return { connected: false, ev: cfg.liveBase || process.env.HUB_LIVE_URL ? [{ id: 'live:down:' + Math.floor(Date.now() / 3600000), type: 'data', text: '🔌 جمع‌آوری‌کنندهٔ داده زنده در دسترس نیست؛ ربات از آخرین انتشار Hub استفاده می‌کند.' }] : [] }; }
  const by = j.by || {}, blocked = []; let used = 0; let srcs = null; try { const m = await (await fetch(base + '/api/monitor', { signal: AbortSignal.timeout(4000) })).json(); srcs = (m.sources || []).map(s => ({ id: s.id, name: s.name, state: s.state, lastOk: s.lastOk })); } catch (e) { /* monitor optional */ }
  const apply = a => { const q = by[a.key]; if (!q || !(q.px > 0)) return; if (q.status === 'Live' || q.status === 'Delayed' || q.status === 'Closed') { a.px = q.px; a.liveStatus = q.status; used++; } else if (q.status === 'Stale' || q.status === 'Offline') { a.liveBlock = q.status; blocked.push(a.key); } };
  (S.assets || []).forEach(apply); S.opps.concat(S.near || []).forEach(a => { if (!a.liveStatus && !a.liveBlock) apply(a); });
  S.opps = S.opps.filter(a => !a.liveBlock); S.near = (S.near || []).filter(a => !a.liveBlock);
  return { connected: true, used, blocked, sources: srcs, ev: [] };
}
/* ---------- Codal from the user's PC: codal-status.json is published every 2 hours by the desktop app (hub/js/core/codalwatch.js).
   Codal answers only inside Iran, so this is the only proof that Codal data keeps coming. Warned on Iranian working days
   (Saturday–Wednesday), 09:00–22:00 Tehran: once a day while nothing has ever arrived, once per silence of 26 hours or more, once when it
   is back. No symbol, holding or token is in the file. ---------- */
const CODAL_STATUS = 'https://raw.githubusercontent.com/amir6990/Signal/claude/iran-stock-signals-excel-guqwon/hub/data/codal-status.json';
async function fetchCodalStatus(cfg) {
  const url = cfg.codalStatusUrl || CODAL_STATUS, r = await fetch(url + '?t=' + Date.now(), { signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
}
function codalCheck(st, j, now) {
  const t = SG.teh(now), dow = new Date(now + 3.5 * 36e5).getUTCDay();   // 0 Sunday … 6 Saturday; Thursday 4 and Friday 5 are the weekend
  const C = st.codal = st.codal || {}, ev = [], last = j && Date.parse(j.at) || 0, age = last ? now - last : Infinity, stale = age > 26 * 36e5;
  const work = dow !== 4 && dow !== 5 && t.h >= 9 && t.h < 22, hrs = n => M.fa(Math.round(n / 36e5));
  if (!stale && C.stale) { ev.push({ id: 'codal:back:' + last, type: 'data', text: '✅ دادهٔ کدال دوباره از رایانهٔ شما می‌رسد\nآخرین گزارش: ' + M.esc(j.at) + (j.symbols != null ? '\nنمادهای خوانده‌شده: ' + M.fa(j.symbols) : '') }); C.stale = false; }
  if (stale && work) {
    if (!last) ev.push({ id: 'codal:none:' + t.date, type: 'data', text: '🗄 دادهٔ کدال هنوز از رایانهٔ شما نرسیده است\nبرنامهٔ Finance Hub روی رایانه (با اینترنت ایران و فیلترشکن خاموش) کدال را می‌خواند و با توکن GitHub منتشر می‌کند. تا وقتی نرسد، بخش کدال پلتفرم بازار خالی می‌ماند.' });
    else { ev.push({ id: 'codal:stale:' + last, type: 'data', text: '🗄 دادهٔ کدال کهنه است\nآخرین گزارش رایانه ' + hrs(age) + ' ساعت پیش بود (' + M.esc(j.at) + ').' + (j.reach === 'no' && j.why ? '\nپیام رایانه: ' + M.esc(j.why) : '') + '\nرایانه خاموش است، برنامه بسته است، فیلترشکن روشن است یا توکن GitHub کار نمی‌کند.' }); C.stale = true; }
  }
  C.last = last || null; C.checked = now; return ev;
}
async function cycle(cfg, st, hooks) {
  // Altis first and on its own: a Finance Hub failure no longer stops the bot
  const A = hooks && hooks.altis ? await hooks.altis(cfg) : (hooks && hooks.refresh && !cfg.altisDir) ? null : await AL.load(cfg);
  let S, hubOk = true;
  try { const H = await (hooks && hooks.refresh ? hooks.refresh(cfg) : feed.refresh(cfg)); S = feed.snapshot(H); S.assets = H.unified.all().map(feed.plain); }
  catch (e) { if (!A || !A.F) throw e; hubOk = false; S = { opps: [], near: [], assets: [], alerts: [], at: Date.now(), hubOk: false, hubErr: e.message }; st.last.hubErr = String(e.message).slice(0, 120); }
  S.altis = A; const ev = [];
  // the Action desk lists (/trades, /desk) carry the same deadline as /signals when both show the same desk
  if (S.desk && A && A.F && A.F.src && A.F.src.desk && A.F.src.desk.asOf === S.desk.asOf) S.desk.F = A.F;
  if (hubOk) { S.live = await overlayLive(cfg, S); st.fcLines = SG.fcLines(S, 10); ev.push(...detect(S, st, cfg)); }
  if (A && A.F) { try { ev.push(...AL.detect(A, st, Date.now())); } catch (e) { st.last.altisErr = String(e.message).slice(0, 120); } st.last.altis = (A.F.src && A.F.src.desk && A.F.src.desk.dataThrough) || null; }
  const cf = hooks && hooks.codal ? hooks.codal : hooks && hooks.refresh ? null : fetchCodalStatus;
  if (cf && cfg.codalWatch !== false) { try { ev.push(...codalCheck(st, await cf(cfg), Date.now())); } catch (e) { st.last.codalErr = String(e.message).slice(0, 120); } }
  // fund watch (hub/data/fundwatch.json from the Iran server): what «اهرم», «موج» and the PRX account changed
  const fw = hooks && hooks.fundwatch ? hooks.fundwatch : hooks && hooks.refresh ? null : FW.load;
  if (fw && cfg.fundWatch !== false) { try { ev.push(...FW.detect(await fw(cfg), st, Date.now())); } catch (e) { st.last.fundErr = String(e.message).slice(0, 120); } }
  if (S.live && S.live.ev) ev.push(...S.live.ev.filter(e => { const k = e.id; return !st.liveSeen || st.liveSeen !== k; })); if (S.live && S.live.ev && S.live.ev[0]) st.liveSeen = S.live.ev[0].id; const sent = await deliver(cfg, st, ev); st.last.cycle = Date.now(); st.last.lastCycle = st.last.cycle; delete st.lastErr; st.last.lastErr = null; saveState(cfg, st); return { S, ev, sent };
}
/* the owner pressed "✓ received" under an alert: this is the only proof that a person saw it */
async function onCallback(cfg, st, q) {
  const m = /^a:(\d+)$/.exec(q.data || ''), chat = q.message && q.message.chat && q.message.chat.id;
  try { if (!m || chat == null || !allowed(cfg, st, chat)) { await api(cfg, 'answerCallbackQuery', { callback_query_id: q.id }); return; }
    const e = AU.ack(st, +m[1], Date.now()); await api(cfg, 'answerCallbackQuery', { callback_query_id: q.id, text: e ? 'ثبت شد ✓' : 'این هشدار دیگر در سابقه نیست' });
    if (e) { try { await api(cfg, 'editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }); } catch (x) { /* message too old to edit */ } }
  } catch (er) { st.last.lastErr = er.message; }
}
/* publish the audit/status file (no chat ids, symbols or amounts) only when it changed */
function publishStatus(cfg, st, now) {
  const f = cfg.statusFile || path.resolve(__dirname, '../hub/data/alert-status.json'); let prev = null; try { prev = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* first write */ }
  const next = AU.status(st, { token: !!cfg.token }, now || Date.now()); if (!AU.shouldPublish(prev, next)) return false;
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(next, null, 1) + '\n'); return true;
}
async function pollOnce(cfg, st, S, timeout) {
  const ups = await api(cfg, 'getUpdates', { offset: st.offset || 0, timeout: timeout == null ? 20 : timeout, allowed_updates: ['message', 'callback_query'] });
  for (const u of ups) { st.offset = u.update_id + 1; if (u.callback_query) { await onCallback(cfg, st, u.callback_query); continue; } if (!u.message) continue; let r;
try { r = await onMessage(cfg, st, S, u.message); } catch (e) { r = 'خطا: ' + String(e.message).slice(0, 100); } if (r) { try { await send(cfg, u.message.chat.id, r); } catch (e) { st.last.lastErr = e.message; } } }
  saveState(cfg, st); return ups.length;
}
/* long-running listener: returns after maxMs or when stop() is called. Every tap/command is answered right after Telegram delivers it (long-poll), independent of the slower data cycle. */
async function live(cfg, st, o) {
  const log = o.log || (() => {}), t0 = Date.now(), until = t0 + o.maxMs; let S = null, lastCycle = 0, stopped = false, fails = 0, handled = 0, lastPub = 0, lastFw = Date.now();
  const stop = () => { stopped = true; }; process.once('SIGTERM', stop); process.once('SIGINT', stop);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const pub = () => { try { publishStatus(cfg, st); lastPub = Date.now(); } catch (e) { log('status error:', e.message); } };
  while (!stopped && Date.now() < until) {
    if (Date.now() - lastCycle >= o.cycleMs) {
      try { const r = await cycle(cfg, st, o.hooks); S = r.S; log(new Date().toISOString(), 'cycle ok · opps', S.opps.length, '· events', r.ev.length, '· sent', r.sent); } catch (e) { st.last.lastErr = e.message; log('cycle error:', e.message); }
      lastCycle = Date.now(); try { saveState(cfg, st); } catch (e) { /* retried next loop */ } pub();
    }
    if (cfg.fundWatch !== false && !(o.hooks && o.hooks.refresh) && Date.now() - lastFw >= 3 * 60000) {
      lastFw = Date.now();
      try { const ev = FW.detect(await (o.hooks && o.hooks.fundwatch ? o.hooks.fundwatch(cfg) : FW.load(cfg)), st, Date.now()); if (ev.length) { const n = await deliver(cfg, st, ev); saveState(cfg, st); log(new Date().toISOString(), 'fund watch sent', n); } } catch (e) { st.last.fundErr = String(e.message).slice(0, 120); }
    }
    const left = Math.max(1, Math.min(o.pollSeconds, Math.floor((until - Date.now()) / 1000)));
    try { const n = await pollOnce(cfg, st, S, left); fails = 0; if (n) { handled += n; log(new Date().toISOString(), 'updates handled', n); pub(); } }
    catch (e) { fails++; log('poll error:', e.message); await wait(e.code === 409 ? 8000 : Math.min(30000, 1000 * Math.pow(2, Math.min(fails, 5))) ); }
    if (Date.now() - lastPub > 600000) pub();
  }
  try { saveState(cfg, st); } catch (e) { /* best effort */ } pub(); log('listener leg ended after', Math.round((Date.now() - t0) / 60000), 'min · updates', handled);
  return { handled, stopped };
}
async function main() {
  const cfg = loadConfig(); if (!cfg.token) { console.error('No bot token: set TELEGRAM_BOT_TOKEN or "token" in config.json (git-ignored).'); process.exit(2); }
  const st = loadState(cfg); let S = null, lastRun = 0;
  if (process.argv.includes('--once')) {   // scheduled/cloud mode (GitHub Actions): one cycle + answer pending commands, then exit; state is kept by the caller
    let r = null; try { r = await cycle(cfg, st); console.log(new Date().toISOString(), 'once ok · opps', r.S.opps.length, '· events', r.ev.length, '· sent', r.sent, '· owner', st.owner != null); } catch (e) { st.last.lastErr = e.message; saveState(cfg, st); console.error('cycle error:', e.message); }
    try { const n = await pollOnce(cfg, st, r && r.S, 0); console.log('commands handled', n); } catch (e) { console.error('poll error:', e.message); }
    try { saveState(cfg, st); console.log('status file', publishStatus(cfg, st) ? 'updated' : 'unchanged'); } catch (e) { console.error('status error:', e.message); }
    process.exit(0);
  }
  const liveArg = process.argv.find(a => a.startsWith('--live'));
  if (liveArg) {   // cloud listener (GitHub Actions): long-poll Telegram so a tap or command is answered in seconds; a data/event cycle every cycleMinutes; exits after maxMinutes (the workflow starts the next leg)
    const maxMin = Number(liveArg.split('=')[1]) || 330, L = Object.assign({ cycleMinutes: 30, pollSeconds: 25 }, cfg.live || {});
    process.exitCode = 0; await live(cfg, st, { maxMs: maxMin * 60000, cycleMs: L.cycleMinutes * 60000, pollSeconds: L.pollSeconds, log: console.log });
    process.exit(0);
  }
  const run = async () => { try { const r = await cycle(cfg, st); S = r.S; console.log(new Date().toISOString(), 'cycle ok · opps', S.opps.length, '· events', r.ev.length, '· sent', r.sent); } catch (e) { st.last.lastErr = e.message; console.error('cycle error:', e.message); } lastRun = Date.now(); };
  await run(); for (;;) { try { await pollOnce(cfg, st, S, 20); } catch (e) { console.error('poll error:', e.message); await new Promise(r => setTimeout(r, 5000)); } if (Date.now() - lastRun > cfg.intervalMinutes * 60000) await run(); }
}
module.exports = { codalCheck, live, onCallback, publishStatus, overlayLive, loadConfig, loadState, saveState, api, send, detect, deliver, onMessage, cycle, pollOnce, wants, allowed, chatCfg, TYPES };
if (require.main === module) main();
