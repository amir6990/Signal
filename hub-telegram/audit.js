'use strict';
/* Alert audit for the Telegram channel (2026-12-09): every alert message the bot sends is recorded (sent), and the owner confirms it reached them by pressing
 * the inline "✓ received" button (acknowledged). Telegram's own answer to sendMessage proves the message reached Telegram's server; only the button proves a person saw it.
 * The published status file (hub/data/alert-status.json) holds NO chat ids, symbols, prices, quantities or message text: only types, priorities, times and counts.
 * Pure functions: state in, state out; `now` is injectable. */
const HR = 36e5, DAY = 864e5, KEEP_DAYS = 30, MISSED_AFTER_H = { 1: 3, 2: 12 };   // an urgent alert unacknowledged after 3 h, an important one after 12 h, is "missed"
const KIND = { 1: 'P1', 2: 'P2', 3: 'P3', digest: 'digest', info: 'info' };

function ensure(st) { st.audit = Array.isArray(st.audit) ? st.audit : []; st.auditN = st.auditN || 0; return st; }
function kindOf(e) { return e && e.digest ? 'digest' : (e && e.pri && KIND[e.pri]) ? e.pri : 'info'; }
/* one message sent: returns the entry (n goes into the button's callback data) */
function recordSent(st, o, now) {
  ensure(st); const e = { n: ++st.auditN, type: String(o.type || 'alert'), kind: o.kind in KIND ? o.kind : 'info', sentAt: now, msgId: o.msgId == null ? null : o.msgId, ackAt: null };
  st.audit.push(e); const cut = now - KEEP_DAYS * DAY; st.audit = st.audit.filter(x => x.sentAt >= cut).slice(-400); return e;
}
function ack(st, n, now) { ensure(st); const e = st.audit.find(x => x.n === n); if (!e) return null; if (!e.ackAt) e.ackAt = now; return e; }
const needsAck = e => e.kind === 1 || e.kind === 2 || e.kind === 'digest';
function missed(st, now) { ensure(st); return st.audit.filter(e => !e.ackAt && (e.kind === 1 || e.kind === 2) && now - e.sentAt > MISSED_AFTER_H[e.kind] * HR); }
function count(list, now, days) { const c = list.filter(e => now - e.sentAt <= days * DAY); return { sent: c.length, acked: c.filter(e => e.ackAt).length }; }
/* the public status: what the app and the acceptance suite read */
function status(st, env, now) {
  ensure(st); env = env || {}; const l = st.audit, lastSent = l.length ? Math.max.apply(null, l.map(e => e.sentAt)) : null, lastAck = l.filter(e => e.ackAt).reduce((m, e) => Math.max(m, e.ackAt), 0) || null;
  const d1 = count(l, now, 1), d7 = count(l, now, 7), ownerLinked = st.owner != null, tokenSet = !!env.token, passSet = !!env.passphrase, pfFile = !!st.pfSealed;
  return { schema: 1, channel: 'telegram', at: now,
    configured: { token: tokenSet, owner: ownerLinked, passphrase: passSet, portfolioFile: pfFile, ready: tokenSet && ownerLinked, portfolioReady: tokenSet && ownerLinked && passSet && pfFile },
    portfolioReceivedAt: st.pfAt || null, lastCycleAt: (st.last && st.last.cycle) || null, lastSentAt: lastSent, lastAckAt: lastAck,
    sent24h: d1.sent, acked24h: d1.acked, sent7d: d7.sent, acked7d: d7.acked,
    byKind: ['P1', 'P2', 'P3', 'digest', 'info'].reduce((o, k) => { o[k] = l.filter(e => KIND[e.kind] === k).length; return o; }, {}),
    missed: missed(st, now).map(e => ({ type: e.type, kind: KIND[e.kind], sentAt: e.sentAt })),
    recent: l.slice(-30).reverse().map(e => ({ type: e.type, kind: KIND[e.kind], sentAt: e.sentAt, ackAt: e.ackAt })) };
}
/* write the file only when something that matters changed (or the last write is older than 6 h): keeps the commit history quiet */
function material(a) { const o = JSON.parse(JSON.stringify(a || {})); delete o.at; delete o.lastCycleAt; return JSON.stringify(o); }
function shouldPublish(prev, next) { return !prev || material(prev) !== material(next) || (next.at - (prev.at || 0)) > 6 * HR; }
module.exports = { ensure, kindOf, recordSent, ack, missed, status, shouldPublish, needsAck, MISSED_AFTER_H };
