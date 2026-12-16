#!/usr/bin/env node
// Read-only probe: which fixed-income rows the market watch carries and what fields they have, for the bonds page.
const API = 'https://cdn.tsetmc.com/api/';
const H = { 'user-agent': 'Mozilla/5.0', accept: 'application/json' };
const MW = 'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
let j = null;
for (let i = 0; i < 6 && !j; i++) { try { j = await (await fetch(API + MW, { headers: H, signal: AbortSignal.timeout(60000) })).json(); } catch (e) { console.log('try', i, e.message, e.cause && e.cause.code); await new Promise((r) => setTimeout(r, 15000)); } }
if (!j) { console.log('market watch did not answer'); j = {}; }
const R = j.marketwatch || [];
console.log('rows', R.length, 'keys', Object.keys(R[0] || {}).join(','));
const cs = {}; for (const m of R) { const k = String(m.csv); (cs[k] = cs[k] || []).push(m.lva); }
for (const [k, v] of Object.entries(cs)) console.log('CS', k, v.length, v.slice(0, 8).join(' | '));
const fi = R.filter((m) => /اخزا|اسناد|خزانه|مرابح|اجاره|صکوک|مشارکت|سلف|منفعت|گام|مرابحه|افاد|اراد/.test((m.lva || '') + (m.lvc || '')));
console.log('FI', fi.length);
for (const m of fi.slice(0, 400)) { const c = { ...m }; delete c.blDs; console.log('FIROW ' + JSON.stringify(c)); }
const ak = fi.find((m) => /اخزا/.test(m.lva));
if (ak) for (const p of [`Instrument/GetInstrumentInfo/${ak.insCode}`, `Instrument/GetInstrumentIdentity/${ak.insCode}`, `ClosingPrice/GetClosingPriceInfo/${ak.insCode}`]) {
  try { const r = await fetch(API + p, { headers: H, signal: AbortSignal.timeout(25000) }); console.log('== ' + p, r.status, (await r.text()).slice(0, 2500)); } catch (e) { console.log('== ' + p, e.message); }
}
for (const u of ['https://www.ifb.ir/ytm.aspx', 'https://ifb.ir/ytm.aspx', 'https://www.ifb.ir/', 'https://tsetmc.com/']) {
  try { const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(25000) }); const t = await r.text(); console.log('== ' + u, r.status, t.length, t.replace(/\s+/g, ' ').slice(0, 1500)); } catch (e) { console.log('== ' + u, e.message); }
}
