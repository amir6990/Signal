/* نقشهٔ افزایش سرمایه · خروجی اکسل
   ExcelJS (vendor/exceljs.min.js، مجوز MIT) فقط وقتی لازم شد بار می‌شود و در حافظهٔ آفلاین هم هست.
   build() بدون وابستگی به صفحه است تا در Node هم آزموده شود. */
(function (root) {
  'use strict';
  const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const HEAD = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF132A57' } } };
  const INPUT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
  const SEC = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDFE8FF' } };
  const RTL = { horizontal: 'right', vertical: 'top', wrapText: true, readingOrder: 'rtl' };
  const lines = a => (a || []).map(x => '• ' + x).join('\n');

  function table(wb, name, headers, rows, widths) {
    const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    ws.addRow(headers);
    const h = ws.getRow(1); h.font = HEAD.font; h.alignment = RTL;
    headers.forEach((_, i) => { h.getCell(i + 1).fill = HEAD.fill; ws.getColumn(i + 1).width = widths[i] || 18; });
    rows.forEach(r => { const row = ws.addRow(r); row.alignment = RTL; });
    if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: headers.length } };
    return ws;
  }

  /* ماشین‌حساب با فرمول زنده: هر ردیف یک کلید دارد و فرمول‌ها با {کلید} به خانهٔ آن ردیف اشاره می‌کنند */
  function calcSheet(wb, ctx) {
    const { K, S } = ctx, c = S.c;
    const ws = wb.addWorksheet('ماشین‌حساب', { views: [{ rightToLeft: true }] });
    ws.getColumn(1).width = 52; ws.getColumn(2).width = 20; ws.getColumn(3).width = 46;
    ws.addRow(['شرح', 'مقدار', 'واحد و توضیح']);
    const h = ws.getRow(1); h.font = HEAD.font; [1, 2, 3].forEach(i => { h.getCell(i).fill = HEAD.fill; h.getCell(i).alignment = RTL; });
    const at = {};
    const ref = f => f.replace(/\{(\w+)\}/g, (_, k) => { if (!at[k]) throw new Error('ref ' + k); return 'B' + at[k]; });
    const sec = t => { ws.addRow([]); const r = ws.addRow([t]); r.font = { bold: true }; [1, 2, 3].forEach(i => { r.getCell(i).fill = SEC; }); r.getCell(1).alignment = RTL; };
    const put = (k, label, v, fmt, unit, isInput) => {
      const r = ws.addRow([label, v, unit || '']); at[k] = r.number;
      r.getCell(1).alignment = RTL; r.getCell(3).alignment = RTL; r.getCell(3).font = { color: { argb: 'FF4B5B7A' } };
      const b = r.getCell(2); b.numFmt = fmt; if (isInput) { b.fill = INPUT; b.font = { bold: true }; }
    };
    const inp = (k, label, v, fmt, unit) => put(k, label, v, fmt, unit, true);
    const out = (k, label, f, result, fmt, unit) => put(k, label, { formula: ref(f), result: Number.isFinite(result) ? result : 0 }, fmt, unit, false);
    const R = '#,##0', P2 = '0.00%', P1 = '0.0%';

    ws.addRow(['خانه‌های زرد ورودی‌اند؛ عدد آن‌ها را عوض کنید تا نتیجه‌ها دوباره حساب شود. عددهای اولیه همان‌هایی است که در اپ وارد کرده بودید.']).getCell(1).alignment = RTL;

    /* ۱. حق تقدم و سهام جایزه */
    const o = K.rights({ N: c.N, P: c.P, r: c.r / 100, S: c.S, b: c.b / 100, n: c.n });
    sec('۱. حق تقدم و سهام جایزه');
    inp('N', 'تعداد کل سهام فعلی', c.N, R, 'میلیون سهم');
    inp('P', 'قیمت هر سهم پیش از افزایش', c.P, R, 'ریال');
    inp('r', 'درصد افزایش از آورده نقدی یا مطالبات', c.r / 100, P1, 'سهامی که با حق تقدم خریده می‌شود');
    inp('S', 'قیمت پذیره‌نویسی هر سهم جدید', c.S, R, 'ریال؛ ۱٬۰۰۰ یعنی ارزش اسمی');
    inp('b', 'درصد افزایش از سود انباشته، اندوخته یا تجدید ارزیابی', c.b / 100, P1, 'سهام جایزه');
    inp('n', 'تعداد سهام شما', c.n, R, 'سهم');
    out('k', 'ضریب افزایش تعداد سهام', '1+{r}+{b}', o.k, '0.0000', '');
    out('adj', 'قیمت تئوریک پس از افزایش', '({P}+{r}*{S})/{k}', o.adj, R, 'ریال');
    out('rv', 'ارزش نظری هر حق تقدم', 'MAX({adj}-{S},0)', o.rv, R, 'ریال');
    out('raise', 'پولی که شرکت جذب می‌کند', '{N}*{r}*{S}/1000', o.raise / 1e9, '#,##0.0', 'میلیارد ریال');
    out('before', 'ارزش سهام شما پیش از افزایش', '{n}*{P}', o.before, R, 'ریال');
    out('inSh', 'اگر حق تقدم را استفاده کنید: تعداد سهام', '{n}*{k}', o.inShares, R, 'سهم');
    out('pay', 'پولی که می‌پردازید', '{n}*{r}*{S}', o.pay, R, 'ریال');
    out('inV', 'ارزش سهام شما پس از استفاده', '{inSh}*{adj}', o.inValue, R, 'ریال؛ شامل پولی که پرداخته‌اید');
    out('outSh', 'اگر حق تقدم را بفروشید: تعداد سهام', '{n}*(1+{b})', o.outShares, R, 'سهم');
    out('sold', 'پول فروش حق تقدم', '{n}*{r}*{rv}', o.sold, R, 'ریال');
    out('outV', 'ارزش سهام به‌علاوهٔ پول فروش', '{outSh}*{adj}+{sold}', o.outValue, R, 'ریال');
    out('own', 'تغییر درصد مالکیت در صورت فروش حق تقدم', '(1+{b})/{k}-1', o.ownOut / o.own0 - 1, P1, '');

    /* ۲. سلب حق تقدم */
    const w = K.waiver({ N: c.N, P: c.P, M: c.M, S: c.WS, n: c.n });
    sec('۲. سلب حق تقدم');
    inp('wN', 'تعداد کل سهام فعلی', c.N, R, 'میلیون سهم');
    inp('wP', 'قیمت هر سهم پیش از عرضه', c.P, R, 'ریال');
    inp('wM', 'تعداد سهام جدید برای عرضه', c.M, R, 'میلیون سهم');
    inp('wS', 'قیمت فروش هر سهم جدید', c.WS, R, 'ریال');
    inp('wn', 'تعداد سهام شما', c.n, R, 'سهم');
    out('wadj', 'قیمت تئوریک پس از عرضه', '({wN}*{wP}+{wM}*{wS})/({wN}+{wM})', w.adj, R, 'ریال');
    out('wraise', 'پول جذب‌شده', '{wM}*{wS}/1000', w.raise / 1e9, '#,##0.0', 'میلیارد ریال');
    out('wbef', 'ارزش سهام شما پیش از عرضه', '{wn}*{wP}', w.before, R, 'ریال');
    out('waft', 'ارزش سهام شما پس از عرضه', '{wn}*{wadj}', w.after, R, 'ریال');
    out('wchg', 'تغییر ارزش دارایی شما', '{waft}-{wbef}', w.change, R, 'ریال');
    out('wown', 'تغییر درصد مالکیت شما', '{wN}/({wN}+{wM})-1', -w.ownDrop, P1, '');

    /* ۳. سقف تجدید ارزیابی */
    const cap = K.revalCap(c.avg);
    sec('۳. سقف افزایش از محل تجدید ارزیابی (شرکت‌های ثبت‌شده، د.ت.ا.)');
    inp('avg', 'میانگین قیمت سه‌ماههٔ سهم', c.avg, R, 'ریال؛ دست‌کم ۶۰ روز کاری منتهی به تصمیم سازمان');
    inp('rN', 'تعداد کل سهام فعلی', c.N, R, 'میلیون سهم');
    out('cap', 'بیشترین نسبت افزایش (باید کمتر از این باشد)', 'MAX({avg}/1000-1,0)', cap, '0%', 'قیمت تعدیل‌شده باید بالای ۱٬۰۰۰ ریال بماند');
    out('capSh', 'یعنی کمتر از این تعداد سهام جایزه', '{rN}*{cap}', c.N * cap, '#,##0.0', 'میلیون سهم');

    /* ۴. اثر بر WACC */
    const x = K.waccChange({ E: c.wE, D: c.wD, Re: c.wRe / 100, Rd: c.wRd / 100, t: c.wt / 100, add: c.wA, conv: c.wC, Re2: c.wRe2 / 100, Rd2: c.wRd2 / 100 });
    sec('۴. اثر بر WACC (همهٔ عددهای پیش‌فرض فرض است)');
    inp('E', 'ارزش بازار سهام', c.wE, R, 'میلیارد ریال');
    inp('D', 'بدهی بهره‌دار', c.wD, R, 'میلیارد ریال');
    inp('Re', 'هزینهٔ حقوق مالکانه، فعلی', c.wRe / 100, P2, 'بازدهی که سهامداران انتظار دارند');
    inp('Rd', 'هزینهٔ بدهی، فعلی', c.wRd / 100, P2, 'نرخ سود و کارمزد وام');
    inp('t', 'نرخ مالیات', c.wt / 100, P2, 'فرض؛ نرخ شرکت خودتان را بگذارید');
    inp('A', 'پول یا دارایی تازه از افزایش سرمایه', c.wA, R, 'میلیارد ریال');
    inp('Cv', 'بدهی‌ای که به سهم تبدیل می‌شود', c.wC, R, 'میلیارد ریال');
    inp('Re2', 'هزینهٔ حقوق مالکانه، پس از افزایش', c.wRe2 / 100, P2, 'اگر ریسک کمتر شده، کمتر بگذارید');
    inp('Rd2', 'هزینهٔ بدهی، پس از افزایش', c.wRd2 / 100, P2, '');
    out('E1', 'ارزش بازار سهام پس از افزایش', '{E}+{A}+MIN({Cv},{D})', x.E1, R, 'میلیارد ریال');
    out('D1', 'بدهی بهره‌دار پس از افزایش', 'MAX({D}-{Cv},0)', x.D1, R, 'میلیارد ریال');
    out('wd0', 'سهم بدهی از کل پول شرکت، فعلی', 'IF({E}+{D}=0,0,{D}/({E}+{D}))', x.before.wd, P1, '');
    out('wd1', 'سهم بدهی از کل پول شرکت، پس از افزایش', 'IF({E1}+{D1}=0,0,{D1}/({E1}+{D1}))', x.after.wd, P1, '');
    out('W0', 'WACC فعلی', '(1-{wd0})*{Re}+{wd0}*{Rd}*(1-{t})', x.before.w, P2, '');
    out('W1', 'WACC پس از افزایش', '(1-{wd1})*{Re2}+{wd1}*{Rd2}*(1-{t})', x.after.w, P2, '');
    out('dW', 'تغییر WACC', '{W1}-{W0}', x.after.w - x.before.w, P2, 'مثبت یعنی بیشتر شده');
    out('be', 'هزینهٔ حقوق مالکانه‌ای که WACC را ثابت نگه می‌دارد', 'IF({wd1}=1,0,({W0}-{wd1}*{Rd2}*(1-{t}))/(1-{wd1}))', x.breakEven, P2, 'کمتر از این: WACC کم می‌شود');

    ws.addRow([]);
    ws.addRow(['این محاسبه‌ها ریاضی ساده‌اند و جایگزین قاعدهٔ رسمی تعدیل قیمت در بورس یا تحلیل اعداد واقعی شرکت نیستند.']).getCell(1).alignment = RTL;
    return { ws, at };
  }

  /* ریسک نمادی که در ماشین‌حساب خوانده شد؛ فقط وقتی داده‌ای هست. هر عدد با تاریخ و منبع خودش */
  function riskSheet(wb, ctx) {
    const L = ctx.live; if (!L) return;
    const k = L.risk || (L.saved && L.saved.risk); if (!k) return;
    const saved = !L.risk, P = n => Math.round(n * 1000) / 10, S = ctx.S.c, K = ctx.K;
    const st = x => (saved || (x && x.old)) ? 'قدیمی' : '';
    const rows = [];
    if (k.atr) rows.push(['نوسان روزانهٔ معمول سهم (٪)', P(k.atr.v), 'یک جلسه', k.atr.jd, 'ATR ۱۴ جلسه ÷ قیمت پایانی؛ فایل تحلیل آلتیس از دادهٔ TSETMC', st(k.atr)]);
    if (k.atr && S.r > 0) {
      const o = K.rights({ N: S.N, P: S.P, r: S.r / 100, S: S.S, b: S.b / 100, n: S.n }), lv = K.rightsLev(o.adj, S.S);
      if (lv) rows.push(['نوسان روزانهٔ معمول حق تقدم، تقریبی (٪)', P(k.atr.v * lv), 'یک جلسه', k.atr.jd, 'نوسان سهم × اهرم حق تقدم ' + (Math.round(lv * 100) / 100) + ' (قیمت تئوریک ' + Math.round(o.adj) + ' و قیمت پذیره‌نویسی ' + S.S + ' ریال از ماشین‌حساب)', st(k.atr)]);
    }
    if (k.dd) rows.push(['احتمال افت دست‌کم ' + Math.round(k.dd.thr * 100) + '٪ (٪)', P(k.dd.p), '۲۰ جلسه', k.dd.jd, 'مدل پیش‌بینی آلتیس (forecast.json)؛ نرخ پایه از سابقه ' + (k.dd.base != null ? P(k.dd.base) + '٪' : 'نامعلوم') + '؛ وضعیت مدل: ' + ({ approved: 'تأییدشده در آزمون روبه‌جلوی آلتیس', trial: 'در حال آزمون', rejected: 'ردشده', none: 'بدون مدل' }[k.dd.st] || k.dd.st || 'نامعلوم'), st(k.dd)]);
    if (k.sq) rows.push(['احتمال صف فروش (٪)', k.sq.in ? P(k.sq.prob) : 'در فهرست هشدار نیست (صفر نیست)', k.sq.h + ' جلسه', k.sq.jd, 'فهرست هشدار صف فروش آلتیس (forecast.json)' + (k.sq.in && k.sq.prob1 != null ? '؛ جلسهٔ بعد ' + P(k.sq.prob1) + '٪' : ''), st(k.sq)]);
    if (k.liq) rows.push(['میانگین ارزش معاملات روزانه (میلیارد ریال)', Math.round(k.liq.v / 1e9), '۲۰ جلسهٔ گذشته', k.liq.jd, 'فایل قیمت آلتیس (all.json، ستون v20)', st(k.liq)]);
    if (!rows.length) return;
    const ws = table(wb, 'ریسک ' + String(L.sym || '').slice(0, 20), ['شاخص', 'مقدار', 'بازه', 'تاریخ داده', 'منبع و توضیح', 'وضعیت'], rows, [40, 16, 16, 14, 80, 10]);
    ws.addRow([]);
    ws.addRow(['مهلت حق تقدم در شرکت‌های ثبت‌شده نزد سازمان ۳۰ روز است و یک‌بار تا ۱۵ روز تمدید می‌شود (ق.ت.م. م۱۸). هر عدد فقط بازهٔ ستون «بازه» را می‌سنجد؛ پیش‌بینی قطعی یا توصیهٔ خرید و فروش نیست.']).alignment = RTL;
  }

  /* کل کتاب: مقایسه، اثرها، جزئیات روش‌ها، مراحل، ماشین‌حساب، ریسک نماد، منابع */
  function build(X, ctx) {
    const { C, F, S } = ctx;
    const type = C.TYPES.find(t => t.id === S.type) || C.TYPES[0];
    const wb = new X.Workbook(); wb.creator = 'نقشهٔ افزایش سرمایه'; wb.created = ctx.now || new Date();
    wb.calcProperties = { fullCalcOnLoad: true };
    const dirN = d => F.DIR[d].s + ' ' + F.DIR[d].n;

    table(wb, 'مقایسهٔ روش‌ها',
      ['روش', 'دسته', 'پول نقد تازه', 'حق تقدم', 'اثر بر درصد مالکیت', 'نوع شرکت', 'برای «' + type.name + '»'].concat(F.DIMS.map(m => m.n), ['مستند اصلی']),
      C.R.map(r => [r.name, C.FAM[r.fam].n, r.newCash, r.rights, r.dil, r.types.length === 3 ? 'همه' : 'فقط سهامی خاص', r.types.includes(S.type) ? 'قابل استفاده' : 'قابل استفاده نیست']
        .concat(F.DIMS.map(m => dirN(F.BY[r.id][m.k].d)), [r.src[0]])),
      [30, 24, 26, 26, 34, 14, 18, 16, 16, 18, 16, 16, 16, 30]);

    const fx = [];
    C.R.forEach(r => {
      const e = F.BY[r.id];
      F.DIMS.forEach(m => fx.push([r.name, m.n, F.DIR[e[m.k].d].n, e[m.k].t]));
      (e.more || []).forEach(t => fx.push([r.name, 'اثرهای دیگر', '', t]));
    });
    table(wb, 'اثرها', ['روش', 'اثر', 'جهت', 'توضیح ساده'], fx, [30, 22, 14, 90]);

    table(wb, 'جزئیات روش‌ها',
      ['روش', 'به زبان ساده', 'کاربرد اصلی', 'چه وقت استفاده می‌شود', 'چه کسی تصمیم می‌گیرد', 'شرایط و محدودیت‌ها', 'مدارک اصلی', 'اثر بر سهامدار و قیمت', 'نکات مالیاتی', 'اشتباهات رایج', 'مستند قانونی'],
      C.R.map(r => [r.name, r.one, r.goal, lines(r.when), r.who, lines(r.cond), lines(r.docs), r.eff, lines(r.tax), lines(r.mist), r.src.join('؛ ')]),
      [26, 40, 30, 50, 44, 70, 50, 56, 50, 50, 34]);

    table(wb, 'مراحل ' + type.short,
      ['گام', 'شرح', 'مهلت', 'فقط در روش‌های با حق تقدم و پذیره‌نویسی', 'وضعیت', 'مستند'],
      (C.STEPS[S.type] || []).map((s, i) => [(i + 1) + '. ' + s.t, s.d, s.when, s.sell ? 'بله' : '', s.unv ? 'تأییدنشده' : '', s.src]),
      [36, 70, 30, 22, 12, 30]);

    calcSheet(wb, ctx);
    riskSheet(wb, ctx);

    const ws = wb.addWorksheet('منابع', { views: [{ rightToLeft: true }] });
    ws.getColumn(1).width = 60; ws.getColumn(2).width = 50; ws.getColumn(3).width = 70;
    const hd = t => { const r = ws.addRow([t]); r.font = { bold: true }; r.getCell(1).fill = SEC; };
    hd('منابعی که خوانده شد');
    C.SOURCES.forEach(s => { const r = ws.addRow([s.n, { text: s.u, hyperlink: s.u }, s.s]); r.alignment = RTL; r.getCell(2).font = { color: { argb: 'FF0563C1' }, underline: true }; });
    ws.addRow([]); hd('موارد تأییدنشده');
    C.UNV.forEach(u => { ws.addRow([u[0], '', u[1]]).alignment = RTL; });
    ws.addRow([]); hd('اختصارها');
    C.ABBR.forEach(a => { ws.addRow([a[0], a[1]]).alignment = RTL; });
    ws.addRow([]);
    ws.addRow(['این فایل آموزشی است و جای مشاورهٔ حقوقی، نظر بازرس و متن رسمی مقررات را نمی‌گیرد. محتوای اپ به‌روزشده تا ' + C.updated + '.']).alignment = RTL;
    return wb;
  }

  /* تاریخ شمسی با رقم لاتین برای نام فایل */
  function stamp(d) {
    try {
      const p = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Tehran' }).formatToParts(d || new Date());
      const g = t => (p.find(x => x.type === t) || {}).value || '';
      const y = g('year').replace(/\D/g, ''); if (y) return y + g('month') + g('day');
    } catch (e) { }
    return (d || new Date()).toISOString().slice(0, 10).replace(/-/g, '');
  }

  /* ---------- فقط در مرورگر ---------- */
  let XL = null;
  function lib() {
    if (root.ExcelJS) return Promise.resolve(root.ExcelJS);
    if (XL) return XL;
    XL = new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'vendor/exceljs.min.js';
      s.onload = () => (root.ExcelJS ? ok(root.ExcelJS) : no(new Error('ExcelJS')));
      s.onerror = () => { XL = null; no(new Error('ExcelJS')); };
      document.head.appendChild(s);
    });
    return XL;
  }
  /* روی گوشی برگهٔ اشتراک‌گذاری باز می‌شود (Files، ایمیل، پیام‌رسان)؛ روی رایانه فایل دانلود می‌شود */
  async function deliver(buf, name) {
    const blob = new Blob([buf], { type: TYPE });
    const file = typeof File === 'function' ? new File([blob], name, { type: TYPE }) : null;
    const coarse = root.matchMedia && root.matchMedia('(pointer: coarse)').matches;
    if (file && coarse && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return 'shared'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    }
    const a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(u); a.remove(); }, 30000);
    return 'saved';
  }
  async function run(btn, ctx) {
    const lab = btn.querySelector('span') || btn, t0 = lab.textContent; btn.disabled = true; lab.textContent = 'در حال ساخت…';
    try {
      const X = await lib();
      const buf = await build(X, ctx).xlsx.writeBuffer();
      const r = await deliver(buf, 'capital-increase-' + stamp() + '.xlsx');
      lab.textContent = r === 'cancel' ? t0 : 'آماده شد';
    } catch (e) {
      if (root.console) console.error('xlsx', e);
      lab.textContent = 'ساخته نشد؛ دوباره امتحان کنید';
    }
    btn.disabled = false; setTimeout(() => { lab.textContent = t0; }, 3500);
  }

  const api = { build, stamp, lib, run, deliver, TYPE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CIXL = api;
})(typeof window !== 'undefined' ? window : this);
