/* محاسبه‌های ریاضی ساده؛ قاعدهٔ رسمی تعدیل قیمت بورس نیست. */
(function (root) {
  const NOM = 1000; // ارزش اسمی هر سهم (ریال)

  /* حق تقدم و سهام جایزه
     P: قیمت پیش از افزایش، r: نسبت سهام نقدی (۰٫۵ یعنی ۵۰٪)، S: قیمت پذیره‌نویسی هر سهم،
     b: نسبت سهام جایزه، n: تعداد سهام شما، N: کل سهام (میلیون) */
  function rights(o) {
    const P = +o.P, r = +o.r || 0, S = +o.S || NOM, b = +o.b || 0, n = +o.n || 0, N = +o.N || 100;
    const k = 1 + r + b;
    const adj = (P + r * S) / k;
    const rv = Math.max(adj - S, 0);
    const before = n * P;
    const inShares = n * k, pay = n * r * S, inValue = inShares * adj;
    const outShares = n * (1 + b), sold = n * r * rv, outValue = outShares * adj + sold;
    const own0 = n / (N * 1e6), ownIn = inShares / (N * 1e6 * k), ownOut = outShares / (N * 1e6 * k);
    const raise = N * 1e6 * r * S; // ریال
    return { adj, rv, before, inShares, pay, inValue, outShares, sold, outValue, own0, ownIn, ownOut, raise, k };
  }

  /* سلب حق تقدم: M میلیون سهم جدید به قیمت S به دیگران فروخته می‌شود */
  function waiver(o) {
    const P = +o.P, M = +o.M, S = +o.S, n = +o.n || 0, N = +o.N || 100;
    const adj = (N * P + M * S) / (N + M);
    const own0 = n / (N * 1e6), own1 = n / ((N + M) * 1e6);
    const before = n * P, after = n * adj;
    return { adj, own0, own1, before, after, change: after - before, raise: M * 1e6 * S, ownDrop: 1 - own1 / own0 };
  }

  /* تبدیل بدهی یا آورده غیرنقد به M میلیون سهم به ارزش اسمی؛ سهامدار فعلی سهم نمی‌خرد */
  function conv(o) {
    const M = +o.M, n = +o.n || 0, N = +o.N || 100;
    const own0 = n / (N * 1e6), own1 = n / ((N + M) * 1e6);
    return { own0, own1, ownDrop: 1 - own1 / own0 };
  }

  /* افزایش مبلغ اسمی: هر سهامدار به ازای هر سهم add ریال می‌پردازد */
  function par(o) {
    const n = +o.n || 0, N = +o.N || 100, add = +o.add;
    return { pay: n * add, raise: N * 1e6 * add, nom: NOM + add };
  }

  /* سقف افزایش از محل تجدید ارزیابی طبق د.ت.ا.: قیمت تعدیل‌شده باید بیشتر از ارزش اسمی بماند.
     avg: میانگین قیمت سه‌ماهه. خروجی: بیشترین نسبت (مثلاً ۴ یعنی کمتر از ۴۰۰٪) */
  function revalCap(avg) {
    return Math.max(avg / NOM - 1, 0);
  }

  /* اثر روی ترازنامه */
  function bs(base, delta) {
    const out = Object.assign({}, base);
    for (const k in delta || {}) out[k] = (out[k] || 0) + delta[k];
    return out;
  }

  /* WACC = سهم حقوق مالکانه × هزینهٔ آن + سهم بدهی × هزینهٔ بدهی × (۱ − نرخ مالیات)
     E و D ارزش بازار حقوق مالکانه و بدهی بهره‌دار؛ نرخ‌ها کسری (۰٫۴ یعنی ۴۰٪) */
  function wacc(E, D, Re, Rd, t) {
    E = Math.max(+E || 0, 0); D = Math.max(+D || 0, 0);
    const V = E + D; if (!V) return { w: 0, we: 0, wd: 0 };
    const we = E / V, wd = D / V;
    return { w: we * Re + wd * Rd * (1 - t), we, wd };
  }

  /* اثر افزایش سرمایه بر WACC: add پول یا دارایی تازه، conv بدهی‌ای که به سهم تبدیل می‌شود */
  function waccChange(o) {
    const t = +o.t || 0;
    const E1 = (+o.E || 0) + (+o.add || 0) + Math.min(+o.conv || 0, +o.D || 0);
    const D1 = Math.max((+o.D || 0) - (+o.conv || 0), 0);
    const b = wacc(o.E, o.D, +o.Re, +o.Rd, t), a = wacc(E1, D1, +o.Re2, +o.Rd2, t);
    /* هزینهٔ حقوق مالکانه‌ای که WACC را ثابت نگه می‌دارد */
    const be = a.we ? (b.w - a.wd * (+o.Rd2) * (1 - t)) / a.we : NaN;
    return { before: b, after: a, E1, D1, breakEven: be };
  }

  /* اهرم حق تقدم: ارزش نظری حق تقدم ≈ قیمت سهم پس از افزایش − قیمت پذیره‌نویسی؛
     پس ۱٪ تغییر قیمت سهم، ارزش حق تقدم را حدود adj ÷ (adj − S) درصد تغییر می‌دهد. اگر قیمت از قیمت پذیره‌نویسی بیشتر نباشد، null. */
  function rightsLev(adj, S) { adj = +adj; S = +S || NOM; return adj > S ? adj / (adj - S) : null; }

  const api = { NOM, rightsLev, rights, waiver, conv, par, revalCap, bs, wacc, waccChange };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CALC = api;
})(this);
