// minimal DOM stand-in (no package installs): enough to run the desk's tab code and inspect what it builds
const fs = require('fs');
class N { constructor(tag) { this.tag = tag; this.kids = []; this.attrs = {}; this.dataset = {}; this.ev = {}; this.className = ''; this._t = ''; this.style = {}; this.parent = null; this.value = ''; }
  appendChild(c) { if (c.parent) c.parent.removeChild(c); c.parent = this; this.kids.push(c); return c; }
  removeChild(c) { this.kids = this.kids.filter(k => k !== c); c.parent = null; return c; }
  get firstChild() { return this.kids[0] || null; } get children() { return this.kids.filter(k => k.tag !== '#text'); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); } getAttribute(k) { return k === 'class' ? this.className : (this.attrs[k] ?? null); }
  addEventListener(t, f) { (this.ev[t] = this.ev[t] || []).push(f); } click() { (this.ev.click || []).forEach(f => f({ target: this, preventDefault() {} })); if (this.onclick) this.onclick({ target: this }); }
  set textContent(v) { this.kids = []; this._t = String(v); } get textContent() { return this._t + this.kids.map(k => k.textContent).join(''); }
  set innerHTML(v) { this._t = String(v).replace(/<[^>]+>/g, ''); } insertAdjacentHTML(_, v) { this.svg = String(v); } focus() {} getContext() { return null; } }
const all = (n, f, o = []) => { if (f(n)) o.push(n); n.kids.forEach(k => all(k, f, o)); return o; };
const cls = c => n => (' ' + n.className + ' ').includes(' ' + c + ' ');
global.document = { createElement: t => new N(t), createElementNS: (_, t) => new N(t), createTextNode: t => { const n = new N('#text'); n._t = t; return n; } };
global.window = global; global.getComputedStyle = () => ({ getPropertyValue: () => '#888' });
const D = JSON.parse(fs.readFileSync((process.argv[2] || require('path').resolve(__dirname, '../../hub/data/actiondesk.json')), 'utf8')).stores['hub.actiondesk.v1'];
const src = fs.readFileSync(require('path').resolve(__dirname, '../../hub') + '/js/core/util.js', 'utf8').split('\n').slice(75, 91).join('\n');
global.Hub = { util: new Function(src + '; return { h: h, clear: clear };')() }; const TAF = require('path').resolve(__dirname, '../../hub/data/symta.json'), TAS = fs.existsSync(TAF) ? JSON.parse(fs.readFileSync(TAF, 'utf8')).stores['hub.symta.v1'] : null;
const MEM = {}; Hub.util.store = { get: (k, d) => k === 'hub.actiondesk.v1' ? D : k === 'hub.symta.v1' ? (TAS || d) : k in MEM ? MEM[k] : d, set: (k, v) => { MEM[k] = v; return true; } };
Hub.symta = require(require('path').resolve(__dirname, '../../hub') + '/js/core/symta.js');
require(require('path').resolve(__dirname, '../../hub') + '/js/models/actiondesk.js');
const el = Hub.actionDesk.tab({ css: () => '#888', chart: () => null });
const rows = () => all(el, n => n.tag === 'tr' && all(n, x => x.tag === 'td').length && all(el, cls('dk-ladder')).some(l => all(l, x => x === n).length));
const chips = all(el, cls('chip')); console.log('chips', chips.map(c => c.textContent).join('|'));
console.log('ladder rows', rows().length, 'detail', all(el, cls('dk-detail')).length, 'rbars', all(el, n => n.className === 'rbar' || n.attrs.class === 'rbar').length, 'panels', all(el, cls('panel')).length);
const r = rows(); console.log('row1', all(r[0], n => n.tag === 'td').map(t => t.textContent).join(' | '));
console.log('row2', all(r[1], n => n.tag === 'td').map(t => t.textContent).join(' | '));
r[1].click(); console.log('after click detail:', all(el, cls('dk-detail'))[0].textContent.slice(0, 700));
chips[2].click(); console.log('after filter', chips[2].textContent, 'rows', rows().length);
// two lists: strict list is the default view; buy-queue trades are their own view
const assert = require('assert');
const nStrict = D.items.filter(i => (i.list || (i.kind === 'buy' ? 'buy' : 'strict')) === 'strict').length, nBuy = D.items.length - nStrict;
const views = all(el, cls('dk-view'));
assert.strictEqual(views.length, nBuy ? 2 : 0, 'view switcher shows only when buy-queue trades exist');
if (nBuy) {
  const el2 = Hub.actionDesk.tab({ css: () => '#888', chart: () => null }), rows2 = () => all(el2, n => n.tag === 'tr' && all(n, x => x.tag === 'td').length && all(el2, cls('dk-ladder')).some(l => all(l, x => x === n).length));
  assert.strictEqual(rows2().length, nStrict, 'default view is the strict list');
  all(el2, cls('dk-view'))[1].click(); assert.strictEqual(rows2().length, nBuy, 'second view lists only the buy-queue trades');
  assert.ok(all(el2, cls('dk-method'))[0].textContent.length > 20, 'each view explains its rule');
  all(el2, cls('dk-view'))[0].click(); assert.strictEqual(rows2().length, nStrict, 'back to the strict list');
  console.log('views ok: strict', nStrict, 'buy', nBuy);
}

// technical analysis: collapsed under the plan of a symbol, filled when opened (descriptive; the live book needs the desktop app)
{
  const el3 = Hub.actionDesk.tab({ css: () => '#888', chart: () => null });
  const r3 = all(el3, n => n.tag === 'tr' && all(n, x => x.tag === 'td').length && all(el3, cls('dk-ladder')).some(l => all(l, x => x === n).length));
  const row = r3.find(n => { const sym = all(n, x => x.tag === 'td')[1].textContent; return TAS && Object.keys(TAS.by).some(s => sym.startsWith(s)); }) || r3[1];
  row.click(); const det = all(el3, cls('dk-ta'))[0]; assert.ok(det, 'a symbol has a collapsed technical analysis section');
  assert.strictEqual(all(det, cls('dk-ta-sec')).length, 0, 'nothing is drawn until it is opened');
  det.open = true; (det.ev.toggle || []).forEach(f => f()); const secs = all(det, cls('dk-ta-sec'));
  if (TAS) { assert.ok(secs.length >= 7, 'opened: ' + secs.length + ' sections'); assert.ok(/نه سیگنال/.test(det.textContent)); console.log('technical analysis ok:', secs.length, 'sections'); }
  else console.log('technical analysis: no data/symta.json, section shows its empty note');
}

// Codal on the computer: with Hub.codal loaded and a stand-in for the network (the search answer and one statement page written
// for this test), opening the section fetches the letters and the statement, then shows the trailing P/E and the announcements
{
  const CD = Hub.codal = require(require('path').resolve(__dirname, '../../hub') + '/js/core/codal.js'); CD._cfg.gap = 1;
  const ds = { period: 6, periodEndToDate: '1404/06/31', yearEndToDate: '1404/12/29', sheets: [{ tables: [{ cells: [
    { rowSequence: 1, value: 'سود (زیان) پایه هر سهم' }, { rowSequence: 1, value: '300', periodEndToDate: '1404/06/31' },
    { rowSequence: 1, value: '200', periodEndToDate: '1403/06/31' }, { rowSequence: 1, value: '500', periodEndToDate: '1403/12/29' }] }] }] };
  const calls = []; Hub.data = { web: u => { calls.push(u); return Promise.resolve({ Letters: [
      { Title: 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱', PublishDateTime: '1404/07/29 18:00', Url: '/Reports/Decision.aspx?LetterSerial=t1' },
      { Title: 'افشای اطلاعات بااهمیت', PublishDateTime: '1404/08/01 10:00', Url: '/Reports/Decision.aspx?LetterSerial=t2' }] }); },
    text: u => { calls.push(u); return Promise.resolve('<script>var datasource = ' + JSON.stringify(ds) + ';</script>'); } };
  const el4 = Hub.actionDesk.tab({ css: () => '#888', chart: () => null });
  const r4 = all(el4, n => n.tag === 'tr' && all(n, x => x.tag === 'td').length && all(el4, cls('dk-ladder')).some(l => all(l, x => x === n).length));
  const row = r4[1] || r4[0]; row.click(); const det = all(el4, cls('dk-ta'))[0]; det.open = true; (det.ev.toggle || []).forEach(f => f());
  setTimeout(() => { (det.ev.toggle || []).forEach(f => f()); const t = det.textContent;
    assert.ok(calls.some(u => /search\.codal\.ir/.test(u)) && calls.some(u => /codal\.ir\/Reports\/Decision\.aspx\?LetterSerial=t1&SheetId=1/.test(u)), 'letters, then the statement (sheet 1): ' + calls.join(' | '));
    assert.ok(/P\/E چهار فصل اخیر \(کدال\)/.test(t) && /اطلاعیه‌های اخیر کدال/.test(t) && /افشای اطلاعات بااهمیت/.test(t), 'trailing P/E and announcements shown');
    console.log('codal section ok: ' + calls.length + ' requests'); }, 120);
}
