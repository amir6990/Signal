/* =====================================================================
 * AREAS — decision-first navigation (approved 2026-12-08).
 *
 * The app is organised around six decision areas, one Workbench for the corporate-finance models and a System gear:
 *   1 overview · 2 economy · 3 opportunities · 4 portfolio · 5 markets · 6 research   ·   workbench   ·   ⚙ system
 * Every existing tool keeps its id, page and #hash address; an area only groups tools and gives the area a landing page
 * (#area-<id>) on the module page that already loads what it shows (its «host»).
 *
 * Contract for other modules (one call at load, no other wiring needed):
 *   Hub.area.provide('<area>', { id, title: { en, fa }, order, render(el, ctx) → optional dispose(), attention() → [items] })
 *     render     draws one section of the area's landing page into el; ctx = { lang, go(hash) }
 *     attention  items for the Overview's «What matters now»:
 *                { type, severity (1 act now · 2 review · 3 info), text: { en, fa }, asOf (ms), staleAfter (ms), link ('#tool/tab') }
 *   Before this file existed, modules could park a provider on Hub.<module>.area; adopt() picks those up.
 * The Overview merges every provider's items, downgrades stale ones, ranks by severity then freshness and shows at most five.
 * ===================================================================== */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};

  // the six decision areas. host = the module page that loads the area's content; primary = the tool shown on the landing page.
  var AREAS = [
    { id: 'overview', n: 1, en: 'Overview', fa: 'نمای کلی', q: 'What should I know and do today?', qfa: 'امروز چه باید بدانم و چه کنم؟', host: 'desk', primary: 'market-dash', noMount: true,
      tools: ['market-dash'] },
    { id: 'economy', n: 2, en: 'Economy', fa: 'اقتصاد', q: 'What is changing in the economy and the world, and what could happen next?', qfa: 'در اقتصاد و جهان چه تغییری رخ می‌دهد و بعد چه ممکن است شود؟', host: 'iran', primary: 'iran-macro',
      tools: ['iran-macro', 'long-view', 'sig-temporal', 'efi'] },
    { id: 'opportunities', n: 3, en: 'Opportunities', fa: 'فرصت‌ها', q: 'What is worth buying now, and how good is the evidence?', qfa: 'اکنون چه چیزی ارزش خرید دارد و شواهدش چقدر محکم است؟', host: 'desk', primary: 'trade-center',
      tools: ['trade-center', 'position'] },
    { id: 'portfolio', n: 4, en: 'Portfolio', fa: 'سبد دارایی', q: 'What should I do with what I hold?', qfa: 'با دارایی‌هایی که دارم چه کنم؟', host: 'desk', primary: 'my-invest',
      tools: ['my-invest'] },
    { id: 'markets', n: 5, en: 'Markets', fa: 'بازارها', q: 'How are the markets and each asset behaving?', qfa: 'بازارها و هر دارایی چگونه رفتار می‌کنند؟', host: 'desk', primary: 'asset',
      tools: ['asset', 'time-price', 'sig-stocks', 'sig-gold', 'sig-fx', 'sig-options', 'analysis-center/gold', 'analysis-center/fx', 'analysis-center/crypto', 'analysis-center/bourse', 'analysis-center/other'] },
    { id: 'research', n: 6, en: 'Research & Track Record', fa: 'پژوهش و کارنامه', q: 'Can I trust the system, and why?', qfa: 'آیا می‌توانم به سامانه اعتماد کنم و چرا؟', host: 'desk', primary: 'forecast',
      tools: ['forecast', 'my-invest/score', 'model-lab', 'ammim', 'research', 'self-improving', 'trading-engine', 'rm-trading', 'astro'] }
  ];
  var SYSTEM = { id: 'system', n: 0, en: 'System', fa: 'سامانه', q: 'Is the data fresh and the app healthy?', qfa: 'آیا داده تازه است و برنامه سالم کار می‌کند؟', host: 'desk', primary: 'data-center',
    tools: ['data-center', 'market-data', 'live-monitor', 'analysis-center', 'data-sources'] };
  // the corporate-finance models: tools, not market decisions. Groups of the existing module pages.
  var WORKBENCH = { id: 'workbench', n: 0, en: 'Workbench', fa: 'میز کار مالی', q: 'Corporate-finance models: valuation, deals, capital raising and strategy.', qfa: 'مدل‌های مالی شرکتی: ارزش‌گذاری، معاملات، تأمین مالی و راهبرد.', host: null, primary: null, tools: [],
    groups: [{ id: 'wb-valuation', en: 'Valuation', fa: 'ارزش‌گذاری', mods: ['valuation', 'statements'] }, { id: 'wb-deals', en: 'Deals (M&A, PE)', fa: 'معاملات (ادغام و تملک، سرمایه‌گذاری خصوصی)', mods: ['ib', 'pe'] },
      { id: 'wb-capital', en: 'Capital raising', fa: 'تأمین مالی', mods: ['financing', 'bonds', 'ipo'] }, { id: 'wb-strategy', en: 'Strategy', fa: 'راهبرد', mods: ['strategy'] }] };
  var ALL = AREAS.concat([WORKBENCH, SYSTEM]);
  // archived: not in the menu (Amir, 2026-12-08); reachable from the menu search and the area page's «Also in this area» list
  var SPECIALIST = { 'model-lab': 1, ammim: 1, research: 1, 'self-improving': 1, 'trading-engine': 1, 'rm-trading': 1 };
  var ARCHIVED = { astro: 'Archived: 0 of 12,642 tests survived the false-discovery-rate correction' };

  // short names for the menu (the tools keep their full titles on their own pages)
  var SHORT = { 'analysis-center/gold': ['Gold & coin: detailed view', 'طلا و سکه: نمای تفصیلی'], 'analysis-center/fx': ['Currencies: detailed view', 'ارز: نمای تفصیلی'], 'analysis-center/crypto': ['Crypto: detailed view', 'رمزارز: نمای تفصیلی'], 'analysis-center/bourse': ['Stock market: detailed view', 'بورس: نمای تفصیلی'], 'analysis-center/other': ['Commodities & others: detailed view', 'کالا و سایر بازارها: نمای تفصیلی'],
    'iran-macro': ['Iran macro monitor', 'پایش اقتصاد کلان ایران'], 'long-view': ['Long-term outlook', 'چشم‌انداز بلندمدت'], 'sig-temporal': ['Cycles & time windows', 'چرخه‌ها و پنجره‌های زمانی'],
    efi: ['Intelligence reports', 'گزارش‌های هوش اقتصادی'], 'trade-center': ['Opportunities centre', 'مرکز فرصت‌ها'], opportunities: ['All opportunities (list)', 'فهرست همهٔ فرصت‌ها'], position: ['Position sizing', 'اندازهٔ موقعیت'],
    'my-invest': ['My positions', 'موقعیت‌های من'], asset: ['Asset page', 'صفحهٔ دارایی'], 'time-price': ['Time & price scenarios', 'سناریوهای زمان و قیمت'], 'sig-stocks': ['Stock signals', 'سیگنال سهام'],
    'sig-gold': ['Gold & coin signals', 'سیگنال طلا و سکه'], 'sig-fx': ['FX & USDT signals', 'سیگنال ارز و تتر'], 'sig-options': ['Options signals', 'سیگنال اختیار معامله'], forecast: ['Forecasts', 'پیش‌بینی‌ها'],
    'my-invest/score': ['Decision scorecard', 'کارنامهٔ تصمیم‌ها'], 'model-lab': ['Model lab', 'آزمایشگاه مدل‌ها'], ammim: ['AMMIM family models', 'مدل‌های خانوادگی AMMIM'], research: ['Research engine', 'موتور پژوهش'],
    'self-improving': ['Self-improving lab', 'آزمایشگاه خودبهبود'], 'model-center': ['Model center', 'مرکز مدل‌ها'], 'trading-engine': ['Engine room (full analysis)', 'موتورخانه (تحلیل کامل)'],
    'rm-trading': ['Trading method notes', 'یادداشت‌های روش معامله'], astro: ['Planetary cycles (archived)', 'چرخه‌های سیاره‌ای (بایگانی)'], 'data-center': ['Data updates', 'به‌روزرسانی داده‌ها'],
    'market-data': ['Market data feeds', 'منابع دادهٔ بازار'], 'live-monitor': ['Live data monitor', 'پایش دادهٔ زنده'], 'analysis-center': ['Health & validation', 'سلامت و اعتبارسنجی'], 'data-sources': ['Settings & keys', 'تنظیمات و کلیدها'],
    'market-dash': ['Market dashboard', 'داشبورد بازار'] };
  function short(id) { return SHORT[id] ? SHORT[id][0] : null; }
  function get(id) { for (var i = 0; i < ALL.length; i++) if (ALL[i].id === id) return ALL[i]; return null; }
  // the area a tool belongs to (first match). Tools not listed in a decision area or System belong to the Workbench.
  function of(toolId) { if (!toolId) return null; var base = String(toolId).split('/')[0]; if (/^area-/.test(base)) return get(base.slice(5));
    var i, j, t; for (i = 0; i < ALL.length; i++) { t = ALL[i].tools; for (j = 0; j < t.length; j++) if (t[j] === toolId) return ALL[i]; }
    for (i = 0; i < ALL.length; i++) { t = ALL[i].tools; for (j = 0; j < t.length; j++) if (t[j].split('/')[0] === base) return ALL[i]; }
    return base === 'home' ? null : WORKBENCH; }

  /* ---------- providers ---------- */
  var PROV = {};
  function provide(area, p) {
    if (!get(area) || !p || !p.id) { if (root.console) console.warn('Hub.area.provide: unknown area or missing id', area, p); return false; }
    var L = PROV[area] = (PROV[area] || []).filter(function (x) { return x.id !== p.id; }); L.push(p); L.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    try { root.dispatchEvent(new CustomEvent('hub:area', { detail: { area: area, id: p.id } })); } catch (e) { /* old browsers */ }
    return true; }
  function providers(area) { adopt(); return (PROV[area] || []).slice(); }
  // providers parked on Hub.<module>.area before this file loaded: { area: '<id>', … } or an array of them
  var ADOPT = ['portfolio', 'efi', 'modelRegistry', 'intel', 'scenario', 'fcLedgerUI'];
  function adopt() { ADOPT.forEach(function (k) { var m = Hub[k], a = m && m.area; if (!a) return; (Array.isArray(a) ? a : [a]).forEach(function (p) { if (p && p.area && p.id && !(PROV[p.area] || []).some(function (x) { return x.id === p.id; })) provide(p.area, p); }); }); }

  /* ---------- «What matters now» ---------- */
  function lang() { return Hub.i18n && Hub.i18n.lang ? Hub.i18n.lang() : 'en'; }
  function attention(limit) {
    adopt(); var out = [], now = Date.now();
    Object.keys(PROV).forEach(function (a) { PROV[a].forEach(function (p) { if (typeof p.attention !== 'function') return; var r; try { r = p.attention() || []; } catch (e) { r = [{ type: 'provider-error', severity: 2, text: { en: 'A section could not list its alerts: ' + (p.id || a), fa: 'یک بخش نتوانست هشدارهایش را فهرست کند: ' + (p.id || a) }, asOf: now, link: '#area-system' }]; }
      r.forEach(function (it) { if (!it || !it.text) return; var o = Object.assign({ area: a, src: p.id }, it); o.sev = +o.severity || 3;
        // stale items never show as current: one level down and marked; past three windows they are dropped
        if (o.asOf && o.staleAfter && now - o.asOf > o.staleAfter) { if (now - o.asOf > 3 * o.staleAfter) return; o.stale = true; o.sev = Math.min(3, o.sev + 1); }
        out.push(o); }); }); });
    out.sort(function (x, y) { return x.sev - y.sev || (y.asOf || 0) - (x.asOf || 0); });
    return { items: out.slice(0, limit || 5), total: out.length };
  }

  /* built-in provider: what the decision layer already knows (positions, new and ending opportunities, model changes).
     A dedicated Portfolio module may replace the position part later by providing its own items with type 'position-*'. */
  provide('overview', { id: 'core-decisions', order: 0, attention: function () {
    var out = [], UN = Hub.unified, MI = Hub.myinvest, now = Date.now(), own = (PROV.portfolio || []).some(function (p) { return typeof p.attention === 'function'; });
    if (MI && MI.rows && !own) { var rows = []; try { rows = MI.rows(); } catch (e) { rows = []; }
      rows.forEach(function (o) { var sym = (o.v && o.v.sym) || (o.p && o.p.asset) || '';
        if (o.rec === 'SELL' || o.rec === 'REDUCE') out.push({ type: 'position-' + o.rec.toLowerCase(), severity: 1, text: { en: sym + ': the system says ' + (o.rec === 'SELL' ? 'Sell' : 'Reduce'), fa: sym + ': توصیهٔ سامانه ' + (o.rec === 'SELL' ? 'فروش' : 'کاهش') + ' است' }, asOf: now, link: '#my-invest' });
        else if (isFinite(o.px) && isFinite(o.stop) && o.px > 0 && (o.px - o.stop) / o.px < 0.03) out.push({ type: 'position-near-stop', severity: 1, text: { en: sym + ': price is within 3% of its stop', fa: sym + ': قیمت در فاصلهٔ کمتر از ۳٪ تا حد ضرر است' }, asOf: now, link: '#my-invest' }); }); }
    if (UN && UN.alerts) { var al = []; try { al = UN.alerts(); } catch (e) { al = []; }
      al.forEach(function (a) { var sym = a.v ? a.v.sym : '';
        if (a.t === 'new') out.push({ type: 'opportunity-new', severity: 2, text: { en: sym + ': new opportunity confirmed', fa: sym + ': فرصت جدید تأیید شد' }, asOf: now, link: '#trade-center/opp' });
        else if (a.t === 'model') out.push({ type: 'model-change', severity: 3, text: { en: 'Model change: ' + String(a.fa || '').replace(/^تغییر در مدل‌ها:\s*/, ''), fa: a.fa }, asOf: a.at || now, staleAfter: 7 * 864e5, link: '#forecast' }); }); }
    return out; } });

  /* ---------- labels: English in code, Persian through the interface dictionary ---------- */
  // the interface is drawn in English and the dictionary walker translates it (js/core/i18n.js); the area words are added here
  var FA = Hub.FA = Hub.FA || {};
  Object.keys(SHORT).forEach(function (k) { FA[SHORT[k][0]] = SHORT[k][1]; });
  ALL.forEach(function (o) { FA[o.en] = o.fa; if (o.q) FA[o.q] = o.qfa; (o.groups || []).forEach(function (g) { FA[g.en] = g.fa; }); });
  Object.assign(FA, { 'What matters now': 'آنچه اکنون مهم است', 'Nothing needs your attention now.': 'اکنون موردی به توجه شما نیاز ندارد.', 'Also in this area': 'دیگر ابزارهای این بخش',
    'Find a tool': 'جست‌وجوی ابزار', 'Decision areas': 'بخش‌های تصمیم', 'All areas and tools': 'همهٔ بخش‌ها و ابزارها', 'stale': 'کهنه', 'Archived': 'بایگانی‌شده', 'Specialist': 'تخصصی',
    'Decision scorecard': 'کارنامهٔ تصمیم‌ها', 'Data sources & keys': 'منابع داده و کلیدها', 'Open': 'باز کردن', 'more': 'مورد دیگر',
    'Archived: 0 of 12,642 tests survived the false-discovery-rate correction': 'بایگانی‌شده: از ۱۲٬۶۴۲ آزمون هیچ‌کدام پس از اصلاح نرخ کشف کاذب معتبر نماند' });
  function label(o) { return o.en; }
  function question(o) { return o.q; }
  function tx(t) { return t && typeof t === 'object' ? (lang() === 'fa' ? (t.fa || t.en) : (t.en || t.fa)) : String(t || ''); }

  Hub.area = { AREAS: AREAS, SYSTEM: SYSTEM, WORKBENCH: WORKBENCH, ALL: ALL, ARCHIVED: ARCHIVED, SPECIALIST: SPECIALIST, short: short, get: get, of: of, provide: provide, providers: providers, attention: attention, label: label, question: question, tx: tx };
})(typeof window !== 'undefined' ? window : globalThis);
