// Directive 40 M0 — builds the interactive HTML report + markdown management summary from m0/*.json
const fs = require('fs'), path = require('path');
const M0 = process.env.M0OUT || '/home/claude/d38out/m0', DOC = process.env.DOCOUT || '/home/claude/signal/hub/docs-dir';
const COSTS = JSON.parse(fs.readFileSync(path.join(__dirname, 'costs40.json'), 'utf8'));
const files = fs.readdirSync(M0).filter(f => /^m0-.*\.json$/.test(f)), cells = files.map(f => JSON.parse(fs.readFileSync(path.join(M0, f), 'utf8')));
const FA = { gold: 'طلا و سکه', fx: 'ارز و تتر', crypto: 'رمزارز', stock: 'سهام', eqfund: 'صندوق سهامی/مختلط/شاخصی', cfund: 'صندوق طلا/کالایی', cmdty: 'نفت و کالا', world: 'انس و نرخ بهره', index: 'شاخص بورس (غیرقابل‌معامله)' };
const TGFA = { T5: 'معامله استاندارد (هدف قبل از حد ضرر)', T1: 'جهت (خرید تا پایان افق)' }, TIERS = [0.7, 0.8, 0.9, 0.95, 0.97];
const yrs = c => { const a = c.win[2], b = c.win[3], d = x => new Date(Math.floor(x / 10000), Math.floor(x / 100) % 100 - 1, x % 100).getTime(); return Math.max(0.25, (d(b) - d(a)) / 31557600000); };
const pct = v => v == null ? '—' : (v * 100).toFixed(1) + '٪', f2 = v => v == null ? '—' : (+v).toFixed(2);
// per-cell management row: the highest tier reached on development with positive net EV under the BASE cost on the holdout
const rows = cells.filter(c => c.models && c.models.sel).map(c => { const S = c.models.sel, y = yrs(c), cs = COSTS.cls[c.f] || COSTS.cls.index; let best = null; TIERS.forEach(T => { const t = S.tiers[T]; if (t && t.reached && t.base && t.base.n >= 20) best = { T, t }; });
  const pick = best ? best.t : null; const goodTier = TIERS.filter(T => { const t = S.tiers[T]; return t && t.reached && t.base.n >= 30 && t.base.mean > 0 && t.base.ci[0] >= 0.5; }).pop() || null;
  return { f: c.f, h: c.h, tg: c.tg, sel: c.sel, st: c.st, y, S, best, pick, goodTier, base: S.baseWinHold, all: S.all, tradable: !['index', 'cmdty', 'world'].includes(c.f), cost: cs }; });
rows.sort((a, b) => (b.goodTier || 0) - (a.goodTier || 0));
// ---- markdown
const L = []; L.push('# Directive 40 — M0: لیست فرصت‌های باکیفیت و منحنی Win Rate–Coverage\n'); L.push('> نتیجهٔ مدیریتی در ابتدای گزارش HTML؛ این فایل خلاصهٔ مرجع است. آستانه‌ها فقط روی دادهٔ توسعه (اعتبارسنجی) تنظیم شده و بدون تغییر روی دادهٔ مستقل (holdout) ارزیابی شده‌اند. خالص = پس از هزینهٔ پایه به‌تفکیک کلاس.\n');
L.push('| بازار | افق | هدف | مدل | وضعیت | Win پایه (خالص) | بالاترین سطح قابل‌دستیابی در توسعه | معاملات holdout | Win خالص (بازهٔ ۹۵٪) | سود خالص/معامله (پایه) | PF | MDD | ');
L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
rows.forEach(r => { const t = r.pick; L.push('| ' + [FA[r.f], 'h' + r.h, r.tg, r.sel, r.st, pct(r.base), r.best ? pct(r.best.T) : 'هیچ‌کدام', t ? t.base.n : '—', t ? pct(t.base.win) + ' (' + pct(t.base.ci[0]) + '–' + pct(t.base.ci[1]) + ')' : '—', t ? pct(t.base.mean) : '—', t ? f2(t.base.pf) : '—', t ? pct(t.base.mdd) : '—'].join(' | ') + ' |'); });
fs.mkdirSync(DOC, { recursive: true }); fs.writeFileSync(path.join(DOC, 'directive-40-m0-table.md'), L.join('\n') + '\n');
// ---- HTML
const DATA = cells.map(c => ({ f: c.f, h: c.h, tg: c.tg, sel: c.sel, st: c.st, win: c.win, y: yrs(c), M: Object.keys(c.models).reduce((o, k) => { const m = c.models[k]; o[k] = { nDev: m.nDev, nHold: m.nHold, bw: m.baseWinHold, bd: m.baseWinDev, tiers: m.tiers, curve: m.curve, all: { base: m.all.base, gross: m.all.gross, flat: m.all.flat, optimistic: m.all.optimistic, pessimistic: m.all.pessimistic } }; return o; }, {}) }));
const html = fs.readFileSync(path.join(__dirname, 'report_m0.tpl.html'), 'utf8').replace('/*DATA*/null', JSON.stringify({ cells: DATA, costs: COSTS, fa: FA, at: new Date().toISOString().slice(0, 10) }));
const NF=path.join(__dirname,'m0-note.html');const note=fs.existsSync(NF)?fs.readFileSync(NF,'utf8'):'';const html2=html.replace('window.__NOTE=/*NOTE*/null;','window.__NOTE='+JSON.stringify(note||'')+';');fs.writeFileSync(path.join(DOC, 'm0-selection-report.html'), html2); console.log('cells', cells.length, 'rows', rows.length, 'html', (html2.length / 1024).toFixed(0) + 'KB');
rows.slice(0, 12).forEach(r => console.log(FA[r.f], 'h' + r.h, r.tg, r.sel, r.st, 'base', pct(r.base), 'tier', r.best ? r.best.T : '-', r.pick ? 'n' + r.pick.base.n + ' win ' + pct(r.pick.base.win) + ' ev ' + pct(r.pick.base.mean) : '', 'good', r.goodTier));
