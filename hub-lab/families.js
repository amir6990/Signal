'use strict';
/* Declarative strategy families. A strategy is DATA (family + params + stop/hold) — never generated executable code — so it can be hashed, versioned,
   replayed and run without any sandbox risk. Each family carries its economic hypothesis (written before it is tested). */
const I = require('./ind');
const F = {
  donchian: { fa: 'شکست کانال دانچیان (روندیابی)', hypo: 'در دارایی‌هایی که روند پایدار دارند، شکست سقف N روزه و خروج با شکست کف M روزه پس از هزینه امید ریاضی مثبت دارد (حرکت‌های روندی ادامه‌دار می‌شوند).',
    grid: [{ n: 20, m: 10 }, { n: 20, m: 20 }, { n: 40, m: 20 }, { n: 55, m: 20 }, { n: 55, m: 30 }, { n: 100, m: 50 }],
    sig(X, p) { const H = I.hh(X.h, p.n), L = I.ll(X.l, p.m), e = new Uint8Array(X.n), x = new Uint8Array(X.n); for (let i = p.n; i < X.n; i++) { if (X.c[i] > H[i - 1]) e[i] = 1; if (i > p.m && X.c[i] < L[i - 1]) x[i] = 1; } return { enter: e, exit: x }; } },
  smacross: { fa: 'تقاطع میانگین‌های متحرک', hypo: 'تقاطع میانگین سریع از بالای کند، تغییر رژیم به روند صعودی را با تأخیر قابل‌قبول نشان می‌دهد و نگه‌داشتن تا تقاطع معکوس پس از هزینه سود دارد.',
    grid: [{ f: 10, s: 50 }, { f: 20, s: 100 }, { f: 20, s: 200 }, { f: 50, s: 200 }, { f: 5, s: 30 }],
    sig(X, p) { const a = I.sma(X.c, p.f), b = I.sma(X.c, p.s), e = new Uint8Array(X.n), x = new Uint8Array(X.n); for (let i = p.s; i < X.n; i++) { if (a[i] > b[i] && a[i - 1] <= b[i - 1]) e[i] = 1; if (a[i] < b[i]) x[i] = 1; } return { enter: e, exit: x }; } },
  rsirev: { fa: 'بازگشت به میانگین با RSI', hypo: 'پس از افت کوتاه‌مدت شدید (RSI پایین) قیمت به‌طور میانگین بازمی‌گردد و ورود در اشباع فروش با خروج در بازگشت RSI پس از هزینه سود دارد.',
    grid: [{ p: 2, lo: 10, hi: 60 }, { p: 3, lo: 15, hi: 65 }, { p: 5, lo: 25, hi: 55 }, { p: 14, lo: 30, hi: 55 }],
    sig(X, p) { const R = I.rsi(X.c, p.p), e = new Uint8Array(X.n), x = new Uint8Array(X.n); for (let i = p.p + 1; i < X.n; i++) { if (R[i] < p.lo) e[i] = 1; if (R[i] > p.hi) x[i] = 1; } return { enter: e, exit: x }; }, maxHold: 10 },
  momentum: { fa: 'مومنتوم سری زمانی', hypo: 'دارایی‌ای که در N روز گذشته بازده مثبت بالاتر از آستانه داشته، در افق کوتاه ادامهٔ حرکت دارد؛ نگه‌داری H روز پس از هزینه سود دارد.',
    grid: [{ n: 20, th: 0.05, h: 10 }, { n: 60, th: 0.10, h: 20 }, { n: 120, th: 0.15, h: 40 }, { n: 20, th: 0.10, h: 20 }],
    sig(X, p) { const R = I.roc(X.c, p.n), e = new Uint8Array(X.n), x = new Uint8Array(X.n); for (let i = p.n + 1; i < X.n; i++) { if (R[i] > p.th && R[i - 1] <= p.th) e[i] = 1; } return { enter: e, exit: x }; }, holdFromP: true },
  pullback: { fa: 'پولبک در روند صعودی', hypo: 'در روند صعودی (قیمت بالای میانگین بلندمدت) افت به زیر میانگین کوتاه‌مدت فرصت ورود با ریسک پایین‌تر است و بازگشت به میانگین کوتاه‌مدت پس از هزینه سود دارد.',
    grid: [{ L: 200, s: 20, k: 1.0 }, { L: 100, s: 10, k: 1.0 }, { L: 200, s: 20, k: 2.0 }, { L: 150, s: 20, k: 1.5 }],
    sig(X, p) { const A = I.atr(X, 14), S = I.sma(X.c, p.s), Lg = I.sma(X.c, p.L), e = new Uint8Array(X.n), x = new Uint8Array(X.n); for (let i = p.L; i < X.n; i++) { if (X.c[i] > Lg[i] && X.c[i] < S[i] - p.k * A[i]) e[i] = 1; if (X.c[i] > S[i]) x[i] = 1; } return { enter: e, exit: x }; }, maxHold: 15 }
};
/* variants derived from lessons add a filter (never a new family): filter 'trend' = close above its own 200-day SMA (causal) */
function filterArr(X, name) { if (!name) return null; const o = new Uint8Array(X.n); if (name === 'trend') { const m = I.sma(X.c, 200); for (let i = 0; i < X.n; i++) o[i] = X.c[i] > m[i] ? 1 : 0; } else if (name === 'calmvol') { const v = I.rvol(X.c, 20); for (let i = 40; i < X.n; i++) { let c = 0, t = 0; for (let j = Math.max(20, i - 250); j < i; j++) { if (isFinite(v[j])) { t++; if (v[j] <= v[i]) c++; } } o[i] = t > 50 && c / t < 0.8 ? 1 : 0; } } return o; }
function build(X, spec) { const f = F[spec.family]; if (!f) throw new Error('unknown family ' + spec.family); const s = f.sig(X, spec.params); return { sig: s, opt: { stopK: spec.stopK || 0, trail: !!spec.trail, atr: spec.stopK ? I.atr(X, 14) : null, maxHold: spec.maxHold || (f.holdFromP ? spec.params.h : f.maxHold) || 0, filter: filterArr(X, spec.filter) } }; }
module.exports = { F, build, filterArr };
