// minimal DOM stand-in (no package installs): enough to run the desk's tab code and inspect what it builds
const fs = require('fs');
class N { constructor(tag) { this.tag = tag; this.kids = []; this.attrs = {}; this.dataset = {}; this.ev = {}; this.className = ''; this._t = ''; this.style = {}; this.parent = null; this.value = ''; }
  appendChild(c) { if (c.parent) c.parent.removeChild(c); c.parent = this; this.kids.push(c); return c; }
  removeChild(c) { this.kids = this.kids.filter(k => k !== c); c.parent = null; return c; }
  get firstChild() { return this.kids[0] || null; } get children() { return this.kids.filter(k => k.tag !== '#text'); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); } getAttribute(k) { return k === 'class' ? this.className : (this.attrs[k] ?? null); }
  addEventListener(t, f) { (this.ev[t] = this.ev[t] || []).push(f); } click() { (this.ev.click || []).forEach(f => f({ target: this, preventDefault() {} })); if (this.onclick) this.onclick({ target: this }); }
  set textContent(v) { this.kids = []; this._t = String(v); } get textContent() { return this._t + this.kids.map(k => k.textContent).join(''); }
  set innerHTML(v) { this._t = String(v).replace(/<[^>]+>/g, ''); } focus() {} getContext() { return null; } }
const all = (n, f, o = []) => { if (f(n)) o.push(n); n.kids.forEach(k => all(k, f, o)); return o; };
const cls = c => n => (' ' + n.className + ' ').includes(' ' + c + ' ');
global.document = { createElement: t => new N(t), createElementNS: (_, t) => new N(t), createTextNode: t => { const n = new N('#text'); n._t = t; return n; } };
global.window = global; global.getComputedStyle = () => ({ getPropertyValue: () => '#888' });
const D = JSON.parse(fs.readFileSync((process.argv[2] || require('path').resolve(__dirname, '../../hub/data/actiondesk.json')), 'utf8')).stores['hub.actiondesk.v1'];
const src = fs.readFileSync(require('path').resolve(__dirname, '../../hub') + '/js/core/util.js', 'utf8').split('\n').slice(75, 91).join('\n');
global.Hub = { util: new Function(src + '; return { h: h, clear: clear };')() }; Hub.util.store = { get: (k, d) => k === 'hub.actiondesk.v1' ? D : d };
require(require('path').resolve(__dirname, '../../hub') + '/js/models/actiondesk.js');
const el = Hub.actionDesk.tab({ css: () => '#888', chart: () => null });
const rows = () => all(el, n => n.tag === 'tr' && all(n, x => x.tag === 'td').length && all(el, cls('dk-ladder')).some(l => all(l, x => x === n).length));
const chips = all(el, cls('chip')); console.log('chips', chips.map(c => c.textContent).join('|'));
console.log('ladder rows', rows().length, 'detail', all(el, cls('dk-detail')).length, 'rbars', all(el, n => n.className === 'rbar' || n.attrs.class === 'rbar').length, 'panels', all(el, cls('panel')).length);
const r = rows(); console.log('row1', all(r[0], n => n.tag === 'td').map(t => t.textContent).join(' | '));
console.log('row2', all(r[1], n => n.tag === 'td').map(t => t.textContent).join(' | '));
r[1].click(); console.log('after click detail:', all(el, cls('dk-detail'))[0].textContent.slice(0, 700));
chips[2].click(); console.log('after filter', chips[2].textContent, 'rows', rows().length);
