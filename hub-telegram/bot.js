'use strict';
/* Finance Hub Telegram bot — information only. It never trades and never computes a signal of its own:
   Hub data files -> Hub.unified (the same join the app uses) -> event detection + dedupe -> Telegram. */
const fs = require('fs'), path = require('path'), https = require('https'), http = require('http');
const feed = require('./hubfeed'), M = require('./messages'), PF = require('./pfbridge'), AU = require('./audit');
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
function loadState(cfg) { try { return JSON.parse(fs.readFileSync(cfg.stateFile, 'utf8')); } catch (e) { return { owner: null, chats: {}, sent: {}, sig: {}, offset: 0, last: {} }; } }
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
const MENU = { keyboard: [[{ text: '/opportunities' }, { text: '/signals' }], [{ text: '/find' }, { text: '/status' }], [{ text: '/market' }, { text: '/help' }]], resize_keyboard: true, is_persistent: true };
async function send(cfg, chat, text, markup) {
  const t = text.length > 4000 ? text.slice(0, 3990) + '…' : text;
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
  // 4) model validity / data health
  const ms = JSON.stringify(S.models && (S.models.n || S.models.counts || S.models)); if (st.last.models && st.last.models !== ms) ev.push({ id: 'mdl:' + now, type: 'model', text: '🧪 وضعیت اعتبار مدل‌ها تغییر کرد\n' + M.esc(ms).slice(0, 600) }); st.last.models = ms;
  const D = S.dates; if (D && (D.stale || D.needRetest)) ev.push({ id: 'data:' + (D.stale ? 'stale' : 'retest') + ':' + D.lastData, type: 'data', text: '🗄 ' + (D.stale ? 'داده کهنه است' : 'مدل‌ها پس از دادهٔ جدید بازآزمایی نشده‌اند') + '\n' + M.esc(D.fa || '') + (D.warn ? '\n' + M.esc(D.warn) : '') });
  // 5) my positions (directive 46): the same central decision as the app; only a CHANGE into SELL / REDUCE / ADD (or back) is sent, never on stale data
  if (typeof Hub !== 'undefined' && Hub.unified && Hub.unified.position && fresh) { st.posRec = st.posRec || {}; const day = Math.floor(now / 864e5);
    Object.keys(st.pos || {}).forEach(chat => (st.pos[chat] || []).forEach(p => { let o; try { o = Hub.unified.position({ asset: p.sym, key: p.key, entry: p.price, qty: p.qty, fees: p.fees, stop: p.stop, date: p.date }); } catch (e) { return; }
      if (!o || o.rec === 'NA' || !isF0(o.px)) return; const rid = chat + '|' + p.id, prev = st.posRec[rid];
      if (prev == null) { st.posRec[rid] = o.rec; return; }
      if (prev !== o.rec) { ev.push({ id: 'pos:' + rid + ':' + prev + '>' + o.rec + ':' + day, type: 'pos', chat, sym: p.sym, px: o.px, text: M.posChange(p, o, prev) }); st.posRec[rid] = o.rec; } })); }
  ev.forEach(e => { if (!e.text.includes('زمان تولید')) e.text += M.foot(S, e.px != null ? e.px : ((S.assets || []).find(x => x.sym === e.sym) || {}).px, e.st); });
  return ev;
}
/* ---------- routing / settings ---------- */
const TYPES = { buy: 'فرصت خرید', sell: 'فرصت فروش/خروج', alerts: 'هشدارها', model: 'اعتبار مدل', data: 'وضعیت داده', pos: 'تغییر توصیهٔ موقعیت‌های من', pf: 'هشدارها و خلاصهٔ روزانهٔ سبد من (فایل رمزشده)' };
function chatCfg(cfg, st, id) { return st.chats[id] || (st.chats[id] = { on: Object.assign({}, cfg.defaults), watch: [] }); }
function allowed(cfg, st, id) { return (cfg.allowedChatIds || []).map(String).includes(String(id)) || (st.owner != null && String(st.owner) === String(id)); }
function wants(c, e) { if (e.type === 'pos' || e.type === 'pf' ? c.on[e.type] === false : !c.on[e.type]) return false; if (c.watch.length && e.sym && (e.type === 'buy' || e.type === 'sell' || e.type === 'alerts')) return c.watch.includes(String(e.sym).toUpperCase()); return true; }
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
async function deliver(cfg, st, events) {
  let sent = 0; const chats = Object.keys(st.chats).filter(id => allowed(cfg, st, id));
  for (const id of chats) { const pend = events.filter(e => (!e.chat || String(e.chat) === String(id)) && !st.sent[id + '|' + e.id] && wants(chatCfg(cfg, st, id), e));
    for (const e of digest(pend)) { try { const kind = AU.kindOf(e), want = AU.needsAck({ kind }), r = await send(cfg, id, e.text, want ? ackMarkup((st.auditN || 0) + 1) : null); AU.recordSent(st, { type: e.type, kind, msgId: r && r.message_id }, Date.now()); (e.members || [e.id]).forEach(m => { st.sent[id + '|' + m] = Date.now(); }); sent++; } catch (er) { st.lastErr = er.message; } } }
  const cut = Date.now() - 120 * DAY; Object.keys(st.sent).forEach(k => { if (st.sent[k] < cut) delete st.sent[k]; }); return sent;
}
/* the owner sends the encrypted portfolio file (made in the app); kept only as ciphertext in the bot state */
async function onDocument(cfg, st, msg) {
  const id = msg.chat.id, d = msg.document; if (!allowed(cfg, st, id)) return 'دسترسی ندارید.'; if (!/\.json$/i.test(d.file_name || '')) return null;
  if (d.file_size > 2e6) return 'فایل بزرگ است؛ این فایل سبد نیست.';
  const f = await api(cfg, 'getFile', { file_id: d.file_id }), url = cfg.apiBase.replace(/\/$/, '') + '/file/bot' + cfg.token + '/' + f.file_path;
  const txt = await new Promise((res, rej) => { const u = new URL(url), lib = u.protocol === 'https:' ? https : http; lib.get(u, u.protocol === 'https:' ? { agent: require('./proxy').agentFor() } : {}, r => { const b = []; r.on('data', c => b.push(c)); r.on('end', () => r.statusCode === 200 ? res(Buffer.concat(b).toString('utf8')) : rej(new Error('HTTP ' + r.statusCode))); }).on('error', e => rej(new Error(String(e.message).split(cfg.token).join('***')))); });
  let blob; try { blob = JSON.parse(txt); } catch (e) { return 'این فایل JSON معتبر نیست.'; }
  const B = await PF.acceptSealed(st, blob, id); st.pfRev = {}; saveState(cfg, st);
  try { await api(cfg, 'deleteMessage', { chat_id: id, message_id: msg.message_id }); } catch (e) { /* the file stays in the chat if Telegram refuses */ }
  return '✅ سبد دریافت شد: ' + B.positions.length + ' موقعیت. از چرخهٔ بعدی بررسی می‌شود. فایل از گفتگو پاک شد (در صورت امکان). برای دیدن وضعیت: /mypf';
}
/* ---------- commands ---------- */
const HELP = ['Finance Hub — ربات اطلاع‌رسانی (فقط اطلاعات؛ هیچ معامله‌ای انجام نمی‌شود)', '/market — وضعیت بازار', '/mypf — سبد من (فایل رمزشدهٔ برنامه): توصیه، درجهٔ شواهد و هشدارها', '/buy نماد قیمت تعداد هزینه — ثبت موقعیت من (فقط برای پایش)', '/sell نماد — حذف موقعیت از پایش', '/positions — موقعیت‌های من با توصیهٔ HOLD / SELL / REDUCE / ADD', '/opportunities [buy|sell] [بورس|صندوق|ارز|طلا|رمزارز] [نماد] [صفحه] — فرصت‌های معتبر (با فیلتر و صفحه‌بندی)', '/find متن — جستجوی نماد/نام در همهٔ دارایی‌ها', '/menu — نمایش دکمه‌های منو', '/portfolio — سیگنال‌های صادرشده و وضعیت آن‌ها', '/asset نماد — جزئیات یک دارایی', '/signals [فیلتر] [صفحه] — نزدیک به معتبر شدن', '/status — وضعیت داده/مدل/ربات', '/settings — تنظیم نوع اعلان‌ها', '/notify نوع on|off  (' + Object.keys(TYPES).join(' ، ') + ')', '/watch نماد · /unwatch نماد · /watchlist'].join('\n');
async function onMessage(cfg, st, S, msg) {
  const id = msg.chat.id, text = (msg.text || '').trim(); if (!text.startsWith('/')) return null;
  const [cmd0, ...args] = text.split(/\s+/), cmd = cmd0.split('@')[0].toLowerCase();
  if (cmd === '/start') { if (st.owner == null && !(cfg.allowedChatIds || []).length) st.owner = id; if (!allowed(cfg, st, id)) return 'دسترسی ندارید.'; chatCfg(cfg, st, id); return HELP; }
  if (!allowed(cfg, st, id)) return 'دسترسی ندارید.';
  const c = chatCfg(cfg, st, id); if (!S) return 'داده‌ای هنوز بارگذاری نشده است.';
  switch (cmd) {
    case '/help': return HELP;
    case '/market': return M.market(S);
    case '/opportunities': return M.oppList(S, args);
    case '/find': return M.find(S, args);
    case '/menu': return HELP;
    case '/signals': return M.nearList(S, args);
    case '/portfolio': { const L = Object.keys(st.sig).map(k => st.sig[k]).sort((a, b) => b.first - a.first).slice(0, 20); if (!L.length) return 'هنوز سیگنالی صادر نشده است. (این فهرست، سیگنال‌های صادرشدهٔ همین ربات است؛ پرتفوی واقعی شما در ربات نیست.)';
      return 'سیگنال‌های صادرشده:\n' + L.map(s => (s.open ? '🟢 باز' : '⚪️ بسته (' + ({ stop: 'حد ضرر', ended: 'ابطال/پایان' }[s.closed] || s.closed) + ')') + ' · ' + M.esc(s.sym) + ' · ' + (s.kind === 'sell' ? 'فروش' : 'خرید') + ' · حد ضرر ' + M.num(s.stop) + ' · ' + M.when(s.first) + (s.hit.length ? ' · اهداف رسیده: ' + M.fa(s.hit.map(i => i + 1).join('،')) : '')).join('\n'); }
    case '/asset': { if (!args[0]) return 'نماد را وارد کنید: /asset نماد'; const q = args.join(' ').toUpperCase(); const a = (S.assets || []).find(x => String(x.sym).toUpperCase() === q || String(x.name || '').toUpperCase() === q); return a ? M.asset(a) : 'نماد پیدا نشد.'; }
    case '/buy': { const s = (args[0] || '').toUpperCase(), n = a => Number(String(a || '').replace(/[,٬]/g, '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))), price = n(args[1]), qty = n(args[2]), fees = n(args[3]) || 0;
      const a = (S.assets || []).find(x => String(x.sym).toUpperCase() === s); if (!s || !a) return 'نماد پیدا نشد. نمونه: /buy فملی 12500 1000 50000 (نماد، قیمت خرید، تعداد، هزینه‌ها به ریال). برای جستجو: /find متن';
      if (!(price > 0)) return 'قیمت خرید معتبر نیست. نمونه: /buy ' + s + ' 12500 1000 50000';
      st.pos = st.pos || {}; const L = st.pos[id] = st.pos[id] || []; const pid = String(Date.now()); L.push({ id: pid, sym: a.sym, key: a.key, price, qty: qty > 0 ? qty : null, fees, date: new Date().toISOString().slice(0, 10) }); return 'ثبت شد: ' + M.esc(a.sym) + ' با قیمت ' + M.num(price) + (qty > 0 ? ' و تعداد ' + M.num(qty) : '') + '\nهر تغییر توصیه (فروش/کاهش/افزودن) به شما اطلاع داده می‌شود. فهرست: /positions'; }
    case '/sell': { const s = (args[0] || '').toUpperCase(); const L = (st.pos && st.pos[id]) || []; const k = L.findIndex(p => String(p.sym).toUpperCase() === s); if (k < 0) return 'این نماد در موقعیت‌های شما نیست. فهرست: /positions'; const p = L.splice(k, 1)[0]; if (st.posRec) delete st.posRec[id + '|' + p.id]; return 'از فهرست حذف شد: ' + M.esc(p.sym) + ' (این ربات هیچ معامله‌ای انجام نمی‌دهد؛ فقط فهرست پایش را به‌روز می‌کند).'; }
    case '/positions': { const L = (st.pos && st.pos[id]) || []; const rows = L.map(p => ({ p, o: Hub.unified.position({ asset: p.sym, key: p.key, entry: p.price, qty: p.qty, fees: p.fees, stop: p.stop, date: p.date }) })); return M.posList(rows); }
    case '/mypf': return PF.report(st);
    case '/status': return M.status(S, st.last);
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
async function cycle(cfg, st, hooks) {
  const H = await (hooks && hooks.refresh ? hooks.refresh(cfg) : feed.refresh(cfg)); const S = feed.snapshot(H); S.assets = H.unified.all().map(feed.plain);
  S.live = await overlayLive(cfg, S);
  const ev = detect(S, st, cfg);
  // my portfolio (encrypted file sent by the owner): graded guidance, P1/P2 alerts, daily digest — same code as the app
  try { const pf = await PF.cycleEvents(H, S, st); pf.ev.forEach(e => { e.chat = st.pfChat; ev.push(e); }); st.last.pfErr = null; } catch (e) { st.last.pfErr = String(e.message).slice(0, 160); }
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
  const next = AU.status(st, { token: !!cfg.token, passphrase: !!process.env.PORTFOLIO_PASSPHRASE }, now || Date.now()); if (!AU.shouldPublish(prev, next)) return false;
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(next, null, 1) + '\n'); return true;
}
async function pollOnce(cfg, st, S, timeout) {
  const ups = await api(cfg, 'getUpdates', { offset: st.offset || 0, timeout: timeout == null ? 20 : timeout, allowed_updates: ['message', 'callback_query'] });
  for (const u of ups) { st.offset = u.update_id + 1; if (u.callback_query) { await onCallback(cfg, st, u.callback_query); continue; } if (!u.message) continue; let r;
    if (u.message.document) { try { r = await onDocument(cfg, st, u.message); } catch (e) { r = 'خطا: ' + String(e.message).slice(0, 160); } if (r) { try { await send(cfg, u.message.chat.id, r); } catch (e) { st.lastErr = e.message; } } continue; } try { r = await onMessage(cfg, st, S, u.message); } catch (e) { r = 'خطا: ' + String(e.message).slice(0, 100); } if (r) { try { await send(cfg, u.message.chat.id, r); } catch (e) { st.last.lastErr = e.message; } } }
  saveState(cfg, st); return ups.length;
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
  const run = async () => { try { const r = await cycle(cfg, st); S = r.S; console.log(new Date().toISOString(), 'cycle ok · opps', S.opps.length, '· events', r.ev.length, '· sent', r.sent); } catch (e) { st.last.lastErr = e.message; console.error('cycle error:', e.message); } lastRun = Date.now(); };
  await run(); for (;;) { try { await pollOnce(cfg, st, S, 20); } catch (e) { console.error('poll error:', e.message); await new Promise(r => setTimeout(r, 5000)); } if (Date.now() - lastRun > cfg.intervalMinutes * 60000) await run(); }
}
module.exports = { onCallback, publishStatus, onDocument, overlayLive, loadConfig, loadState, saveState, api, send, detect, deliver, onMessage, cycle, pollOnce, wants, allowed, chatCfg, TYPES };
if (require.main === module) main();
