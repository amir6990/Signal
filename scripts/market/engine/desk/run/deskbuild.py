"""deskbuild.py: today's action desk from the rules that passed walk-forward testing after cost (research pipeline).
Rules that reach the desk:
  BQ10  buy-queue odds trade: calibrated 5-session buy-lock odds >= 20% at the close -> buy at the next session's close if it is not
        a full buy lock -> sell at the close 10 sessions later (pushed past sell locks). Net of 1.25% round trip. (bqtrade.py)
  Q-warn calibrated buy-lock and sell-lock odds for the next 1 and 5 sessions (calib.py); the probability shown is the rate observed
        since 1400 in that odds band (recalibrated), not the raw model score.
  ALLOC thirds: TEDPIX, 18k gold (geram18) and the free-market dollar, one third each, rebalanced every 20 sessions; 0.5% per unit traded.
Writes: actiondesk.json (store hub.actiondesk.v1 inside a data-snapshot wrapper), desk_today.json, forecast_log.csv (appends today's rows).
Usage: python3 -I deskbuild.py panel.npz out_dir"""
import math, sys, json, csv, os, glob, numpy as np, datetime as dt
BOTH = os.environ.get('BOTH') == '1'; BUYON = os.environ.get('BUY') == '1' or BOTH; OUTD = sys.argv[2]; os.makedirs(OUTD, exist_ok=True)
S, C, Z = ({k: a[k] for k in a.files} for a in (np.load('scores.npz'), np.load('calib.npz'), np.load(sys.argv[1], allow_pickle=True)))   # read once: a lazy archive is unpacked again at every use
d = Z['dates']; ret = Z['ret'].astype(float); tr = np.isfinite(ret); T, N = ret.shape; meta = Z['meta']; codes = Z['codes']
close = Z['close'].astype(float); val = Z['val'].astype(float); TR = np.cumprod(1 + np.nan_to_num(ret), 0)
liq, limU, limD = S['liq'], S['limU'], S['limD']
import importlib.util as _u
_s = _u.spec_from_file_location('lockrisk', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lockrisk.py')); LR = _u.module_from_spec(_s); _s.loader.exec_module(LR)
UQ, DQ = LR.fills(Z, S)   # the queues a trade is settled by (docs/LOCK_RISK.md, part A); the model's own labels (Yu5, Yd5) stay the full one-price queues
Yu5, Yd5, Yu1, Yd1 = S['Yu5'], S['Yd5'], S['Yu1'], S['Yd1']
ERAS = (('pre', 20100101, 20210321), ('y1400', 20210321, 99999999), ('m12', 20251208, 99999999))
def tt(x): x = np.asarray(x, float); return float(x.mean() / (x.std(ddof=1) / np.sqrt(len(x)))) if len(x) > 2 else float('nan')
def mdd_seq(x):
    eq = np.cumsum(np.log1p(np.clip(np.asarray(x, float), -.99, None))); return float(np.expm1(np.min(eq - np.maximum.accumulate(eq)))) if len(x) else float('nan')

# ---------- BQ10: per-trade outcomes (each name, each day), walk-forward scores, executable entry ----------
H = 10; COST = 0.0125; p5 = C['cup5']
trades = []   # date, j, net, band
for t in range(260, T - 1):
    js = np.where(np.isfinite(p5[t]) & (p5[t] >= 0.2) & liq[t])[0]
    for j in js:
        e = t + 1
        if not tr[e, j] or UQ[e, j]: trades.append((d[t], j, np.nan, p5[t, j], 0)); continue
        k = e + H
        if k > T - 1: continue
        while k < T - 1 and (not tr[k, j] or DQ[k, j]): k += 1
        trades.append((d[t], j, TR[k, j] / TR[e, j] - 1 - COST, p5[t, j], 1))
TRD = np.array(trades, float)
def bq_stats(lo_p, hi_p):
    out = {}
    m0 = (TRD[:, 3] >= lo_p) & (TRD[:, 3] < hi_p)
    for era, lo, hi in ERAS:
        m = m0 & (TRD[:, 0] >= lo) & (TRD[:, 0] < hi); f = m & (TRD[:, 4] == 1); x = TRD[f, 2]
        if len(x) < 10: continue
        days = np.unique(TRD[f, 0]); daily = np.array([TRD[f & (TRD[:, 0] == dd_), 2].mean() for dd_ in days])
        out[era] = dict(n=int(f.sum()), hit=float((x > 0).mean()), avg=float(x.mean()), med=float(np.median(x)), p10=float(np.percentile(x, 10)), p90=float(np.percentile(x, 90)),
                        dd=mdd_seq(daily[::H]), fill=float(f.sum() / m.sum()), t_nonoverlap=tt(daily[::H]), days=int(len(days)))
    yrs = {}
    f = m0 & (TRD[:, 4] == 1)
    for y in np.unique(TRD[f, 0] // 10000): yrs[int(y)] = float(TRD[f & (TRD[:, 0] // 10000 == y), 2].mean())
    out['by_year'] = yrs
    # equity of a one-slot-per-day basket held 10 sessions, every 10th signal day (non-overlapping), since 2016
    days = np.unique(TRD[f & (TRD[:, 0] >= 20160101), 0])[::H]; eq = 1.0; curve = []
    for dd_ in days: eq *= 1 + TRD[f & (TRD[:, 0] == dd_), 2].mean(); curve.append([str(int(dd_))[:4] + '-' + str(int(dd_))[4:6], round(eq, 4)])
    out['equity'] = curve
    return out
BQ_ALL = bq_stats(0.2, 1.01); BQ_LO = bq_stats(0.2, 0.3); BQ_HI = bq_stats(0.3, 1.01)

# ---------- recalibrated queue odds: observed rate since 1400 in each raw-odds band ----------
BANDS = [0, .02, .05, .1, .15, .2, .3, .5, 1.01]
def band_table(pk, Y):
    p = C[pk]; out = []
    for era, lo, hi in ERAS:
        m = np.isfinite(p) & np.isfinite(Y) & liq & ((d >= lo) & (d < hi))[:, None]
        rows = []
        for a, b in zip(BANDS[:-1], BANDS[1:]):
            mm = m & (p >= a) & (p < b)
            if mm.sum() >= 30: rows.append([a, b, int(mm.sum()), float(p[mm].mean()), float(Y[mm].mean())])
        out.append((era, rows))
    return dict(out)
QT = {k: band_table(k, Y) for k, Y in (('cup5', Yu5), ('cup1', Yu1), ('cdn5', Yd5), ('cdn1', Yd1))}
def recal(pk, x):
    for a, b, n, pm, obs in QT[pk]['y1400']:
        if a <= x < b: return obs, n
    return float('nan'), 0

# ---------- ALLOC thirds ----------
# market engine: the reference series come from the dashboard's own read (scripts/market/engine/ref.mjs -> market/data/engine/ref.json),
# not from Finance Hub files. Same series as before (TEDPIX, 18k gold gram, free-market dollar), same staleness rule.
R = os.environ.get('MKREF', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..', '..', 'market', 'data', 'engine', 'ref.json'))
RS = json.load(open(R))['series']
def ser(k):
    rows = sorted((int(a), float(b)) for a, b in (RS.get(k) or []) if b and b > 0)
    if not rows: return np.array([], int), np.array([], float)   # a series nobody could read: the allocation rule gets no price, not a crash
    dd_ = np.array([a for a, _ in rows]); x = np.array([b for _, b in rows], float); kp = np.r_[True, np.diff(dd_) > 0]; return dd_[kp], x[kp]
def on_days(dx):
    dd_, x = dx
    if not len(dd_): return np.full(len(d), np.nan)
    i = np.searchsorted(dd_, d, side='right') - 1; o = np.where(i >= 0, x[np.clip(i, 0, None)], np.nan); stale = np.where(i >= 0, d - dd_[np.clip(i, 0, None)], 0); return np.where(stale < 40, o, np.nan)
usd = on_days(ser('usd')); g18 = on_days(ser('gold18')); ted = on_days(ser('tedpix'))
A3 = [ted, g18, usd]; HA = 20
def alloc_run(off, w=(1/3, 1/3, 1/3)):
    rows = []; t0 = int(np.searchsorted(d, 20140101)) + off; cur = None
    for t in range(t0, T - HA, HA):
        r = [A[t + HA] / A[t] - 1 for A in A3]
        if not all(np.isfinite(r)): continue
        drift = np.array(w) * (1 + np.array(r)); post = drift / drift.sum()
        turn = 0.0 if cur is None else float(np.abs(np.array(w) - cur).sum()); cur = post
        rows.append((d[t], float(np.dot(w, r)) - 0.005 * (1.0 if turn == 0 and len(rows) == 0 else turn) / 2))
    return np.array(rows).reshape(-1, 2)
AL = {}
for era, lo, hi in ERAS:
    ms, hits, dds, ns, ts_ = [], [], [], [], []
    for off in range(20):
        Rr = alloc_run(off); m = (Rr[:, 0] >= lo) & (Rr[:, 0] < hi); x = Rr[m, 1]
        if len(x) < 3: continue
        ms.append(x.mean()); hits.append((x > 0).mean()); dds.append(mdd_seq(x)); ns.append(len(x)); ts_.append(tt(x))
    if not ns: continue   # no price for one of the three series in this era: no record, so no allocation order
    AL[era] = dict(n=int(np.median(ns)), hit=float(np.mean(hits)), avg=float(np.mean(ms)), dd=float(np.median(dds)), t=float(np.median(ts_)), offs_pos=int(sum(v > 0 for v in ms)), offs=len(ms))
R0 = alloc_run(0); x14 = R0[R0[:, 0] >= 20210321, 1]
eq = 1.0; AL_EQ = []
for a, b in R0[R0[:, 0] >= 20160101]: eq *= 1 + b; AL_EQ.append([str(int(a))[:4] + '-' + str(int(a))[4:6], round(eq, 4)])
AL_YEARS = {int(y): float(R0[R0[:, 0] // 10000 == y, 1].mean()) for y in np.unique(R0[:, 0] // 10000)}

# ---------- today's list (as of the last close in the panel) ----------
t = T - 1; asof = int(d[t]); SYM = meta[:, 0]; NAME = meta[:, 2]
val20 = np.nanmean(np.where(tr[t - 19:t + 1], val[t - 19:t + 1], np.nan), 0)
items = []; nosig = []
recent = {k: v for k, v in BQ_ALL['by_year'].items() if k >= 2025}
for j in np.where(liq[t] & np.isfinite(p5[t]))[0]:
    pu5, pu1, pd5, pd1 = (float(C[k][t, j]) if np.isfinite(C[k][t, j]) else float('nan') for k in ('cup5', 'cup1', 'cdn5', 'cdn1'))
    lim = float(limU[t, j]) if np.isfinite(limU[t, j]) else 0.05; c0 = float(close[t, j])
    if pu5 >= 0.2 and BUYON:
        st_ = BQ_HI if pu5 >= 0.3 else BQ_LO; a, b_ = st_['y1400'], st_.get('m12', st_['y1400'])
        obs5, nb = recal('cup5', pu5)
        E = 0.5 * a['avg'] + 0.5 * b_['avg']   # forecast: the 1400+ mean and the last-12-month mean, equally weighted (decay-aware)
        items.append(dict(kind='buy', sym=str(SYM[j]), name='', model='BQ10_hi' if pu5 >= 0.3 else 'BQ10_lo', praw=pu5, horizon=H, prob=obs5,
            entry=dict(lo=round(c0 * (1 - lim)), hi=round(c0 * (1 + lim)), when='پایانی جلسهٔ بعد، فقط اگر صف خرید نشد'), stop=None, tgt=[],
            exp=dict(m=E, lo=a['p10'], hi=a['p90']), rr=(a['p90'] / -a['p10']) if a['p10'] < 0 else None, liq=float(val20[j]), fill=a['fill'],
            why=[f'احتمال صف خرید در ۵ جلسهٔ آینده: {obs5*100:.0f}٪ (نرخ واقعی همین بازهٔ احتمال از ۱۴۰۰، {nb:,} مورد)', f'سابقهٔ همین قاعده از ۱۴۰۰: میانگین خالص {a["avg"]*100:+.1f}٪ در ۱۰ جلسه، {a["hit"]*100:.0f}٪ موفق', f'۱۲ ماه اخیر: میانگین خالص {b_["avg"]*100:+.1f}٪، {b_["hit"]*100:.0f}٪ موفق'],
            confirm='در پایانی جلسهٔ بعد صف خرید نشده و معامله شده است.', invalid='اگر جلسهٔ بعد صف خرید کامل شد، این معامله انجام نمی‌شود (در آزمون، اندازهٔ این جاماندن حدود ' + f'{(1-a["fill"])*100:.0f}٪ بود).',
            risks=['ورود با قیمت پایانی فرض شده است؛ در عمل قیمت شما ممکن است بدتر باشد.', 'حد ضرر آزموده نشده؛ خروج فقط زمانی است (۱۰ جلسه).', f'در ۱۰٪ بدترین موارد، زیان خالص بیش از {-a["p10"]*100:.0f}٪ بوده است.', 'اگر هنگام خروج صف فروش باشد، خروج تا باز شدن صف عقب می‌افتد.'],
            validation='آزمون رو‌به‌جلو از ۲۰۱۰ تا ' + str(d[t]) + '، پس از هزینهٔ ۱٫۲۵٪؛ سال‌های میلادی با میانگین منفی: ' + ('، '.join(str(y) for y, v in sorted(st_['by_year'].items()) if v < 0) or 'هیچ')))
    if (pu5 >= 0.15 or pu1 >= 0.1) and (BOTH or not (pu5 >= 0.2 and BUYON)):  # buy-queue warning (kept in the strict list in BOTH mode) (execution risk for a planned buy)
        obs5, nb = recal('cup5', pu5); obs1, _ = recal('cup1', pu1)
        items.append(dict(kind='bq', sym=str(SYM[j]), name='', model='QW_up', praw=pu5, horizon=5, prob=obs5, prob1=obs1, exp=None, liq=float(val20[j]),
            why=[f'احتمال صف خرید در ۵ جلسه: {obs5*100:.0f}٪؛ در جلسهٔ بعد: {obs1*100:.0f}٪ (نرخ واقعی همین بازه‌ها از ۱۴۰۰)'], validation='واسنجی‌شده از ۱۴۰۰؛ این هشدار به‌تنهایی دستور خرید نیست'))
    if pd5 >= 0.12 or pd1 >= 0.06:
        obs5, nb = recal('cdn5', pd5); obs1, _ = recal('cdn1', pd1)
        items.append(dict(kind='sq', sym=str(SYM[j]), name='', model='QW_dn', praw=pd5, horizon=5, prob=obs5, prob1=obs1, exp=None, liq=float(val20[j]),
            why=[f'احتمال صف فروش در ۵ جلسه: {obs5*100:.0f}٪؛ در جلسهٔ بعد: {obs1*100:.0f}٪ (نرخ واقعی همین بازه‌ها از ۱۴۰۰)'],
            risks=['اگر این سهم را دارید، ممکن است چند جلسه نتوانید بفروشید.'], validation='واسنجی‌شده از ۱۴۰۰؛ این هشدار دستور فروش نیست'))
    if not (pu5 >= 0.15 or pu1 >= 0.1 or pd5 >= 0.12 or pd1 >= 0.06):
        nosig.append(dict(sym=str(SYM[j]), why=f'احتمال صف خرید ۵ جلسه {recal("cup5", pu5)[0]*100:.0f}٪ و صف فروش {recal("cdn5", pd5)[0]*100:.0f}٪؛ هیچ قاعدهٔ آزموده‌شده‌ای امروز برای این نماد فعال نیست.'))
for j in np.where(tr[t] & ~liq[t])[0]:
    nosig.append(dict(sym=str(SYM[j]), why='نقدشوندگی کمتر از حد آزمون (ارزش معاملات روزانه)؛ قاعده‌ها روی این گروه آزموده نشده‌اند.'))
ALLOC_OK = 'y1400' in AL and 'm12' in AL and len(x14) >= 3   # the allocation order exists only when all three series were read
if ALLOC_OK:
    a, b_ = AL['y1400'], AL['m12']
    items.append(dict(kind='alloc', sym='سبد سه‌بخشی', name='شاخص کل، طلای ۱۸ عیار، دلار آزاد', model='ALLOC3', horizon=HA, weights=[['شاخص کل (صندوق شاخصی یا سبد بزرگ)', 1/3], ['طلای ۱۸ عیار', 1/3], ['دلار آزاد', 1/3]],
        when='هر ۲۰ جلسه سهم‌ها را دوباره به یک‌سوم برگردانید', exp=dict(m=0.5 * a['avg'] + 0.5 * b_['avg'], lo=float(np.percentile(x14, 10)), hi=float(np.percentile(x14, 90))),
        why=[f'از ۱۴۰۰: میانگین خالص {a["avg"]*100:+.1f}٪ در هر ۲۰ جلسه، {a["hit"]*100:.0f}٪ دوره‌ها مثبت، بیشترین افت {a["dd"]*100:.0f}٪', 'افت این سبد حدود یک‌سوم افت سهام تنها بوده است'],
        risks=['این قاعده زمان‌بندی نیست؛ پیش‌بینی جهت بازار نمی‌دهد.', 'در دوره‌های جهش سهام، از سهام تنها عقب می‌ماند.'], validation='آزمون ۲۰۱۴ تا ۲۰۲۶ با ۲۰ نقطهٔ شروع، هزینهٔ ۰٫۵٪ برای هر جابه‌جایی'))

# ---------- priority score: expected net x confidence x (1 - risk); warnings ranked by calibrated odds ----------
def stab(by_year): ys = [v for y, v in by_year.items() if y >= 2016]; return sum(v > 0 for v in ys) / max(1, len(ys))
for it in items:
    if it['kind'] == 'buy':
        st_ = BQ_HI if it['model'] == 'BQ10_hi' else BQ_LO
        it['score'] = round(100 * min(1, max(0, it['exp']['m']) / 0.06) * stab(st_['by_year']) * st_['y1400']['fill'] * (1 - max(0, -st_['y1400']['p10']) / 2), 1)
    elif it['kind'] == 'alloc': it['score'] = round(100 * min(1, it['exp']['m'] / 0.06) * stab(AL_YEARS) * (1 + AL['y1400']['dd']), 1)
    else: it['score'] = round(100 * it['prob'] * (0.6 if it['kind'] == 'bq' else 0.5), 1)
order = {'buy': 0, 'alloc': 1, 'sq': 2, 'bq': 3}
items.sort(key=lambda it: (order[it['kind']], -it['score'], -(it.get('praw') or 0), -(it.get('liq') or 0)))
for it in items: it['list'] = 'buy' if it['kind'] == 'buy' else 'strict'
for L in ('buy', 'strict'):
    for i, it in enumerate([x for x in items if x['list'] == L]): it['rank'] = i + 1
# buy-list order switch (monitor.py, Amir's choice of 2026-12-14): once the first 8 are proven worse than the whole list, the buy
# list carries no ranks and is shown in symbol order, so no name is presented ahead of another. The monitor alone sets and clears it.
ORDER = {}
try: ORDER = json.load(open(os.environ.get('MKMON', os.path.join(os.path.dirname(R), 'model-monitor.json')))).get('order') or {}
except Exception: pass
DROP = ORDER.get('dropped') if isinstance(ORDER.get('dropped'), dict) else None
if DROP:
    for it in items:
        if it['list'] == 'buy': it['rank'] = None
    FA_AB = {c: i for i, c in enumerate('آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی')}
    def fa_key(s): s = s.replace('ي', 'ی').replace('ك', 'ک'); return [FA_AB.get(c, 100 + ord(c)) for c in s]   # Persian alphabetical, not code-point, order
    items.sort(key=lambda it: (order[it['kind']], fa_key(it['sym']) if it['kind'] == 'buy' else []))   # stable: the other lists keep their order
ACT = {'buy': 'خرید در پایانی جلسهٔ بعد، فروش پس از ۱۰ جلسه', 'alloc': 'نگه‌داری یک‌سوم در هر دارایی', 'sq': 'هشدار صف فروش', 'bq': 'هشدار صف خرید'}
for it in items: it['actFa'] = ACT[it['kind']]

def era_fmt(st_): return {k: dict(n=v['n'], hit=v['hit'], avg=v['avg'], dd=v['dd']) for k, v in st_.items() if k in ('pre', 'y1400', 'm12')}
def calib_pts(pk):
    return [[r[3], r[4], r[2]] for r in QT[pk]['y1400']]
def qw_eras(pk, Y, th):
    p = C[pk]; out = {}
    for era, lo, hi in ERAS:
        m = np.isfinite(p) & np.isfinite(Y) & liq & ((d >= lo) & (d < hi))[:, None] & (p >= th)
        if m.sum() > 30: out[era] = dict(n=int(m.sum()), hit=float(Y[m].mean()), avg=None, dd=None)
    return out
models = {} if not BUYON else {}
models_buy = {
  'BQ10_hi': dict(nameFa='خرید پیش از صف خرید (احتمال ≥ ۳۰٪)، نگه‌داری ۱۰ جلسه', what='احتمال صف خرید ۵ جلسه ≥ ۳۰٪؛ خرید در پایانی جلسهٔ بعد اگر قفل نبود؛ فروش ۱۰ جلسه بعد؛ پس از هزینه', horizon=10, eras=era_fmt(BQ_HI), equity=BQ_HI['equity'],
                  stop='اگر میانگین خالص ۶۰ معاملهٔ زندهٔ اخیر منفی شود یا درصد موفق زیر ۵۰٪ بیاید، این قاعده متوقف می‌شود.', validation='رو‌به‌جلو، پس از هزینه'),
  'BQ10_lo': dict(nameFa='خرید پیش از صف خرید (احتمال ۲۰ تا ۳۰٪)، نگه‌داری ۱۰ جلسه', what='همان قاعده در بازهٔ احتمال ۲۰ تا ۳۰٪', horizon=10, eras=era_fmt(BQ_LO), equity=BQ_LO['equity'],
                  stop='اگر میانگین خالص ۶۰ معاملهٔ زندهٔ اخیر منفی شود، متوقف می‌شود.', validation='رو‌به‌جلو، پس از هزینه'),
}
models.update(models_buy if BUYON else {})
models.update({
  'ALLOC3': dict(nameFa='سبد سه‌بخشی شاخص، طلا، دلار', what='یک‌سوم هر کدام، بازتنظیم هر ۲۰ جلسه', horizon=20, eras={k: dict(n=v['n'], hit=v['hit'], avg=v['avg'], dd=v['dd']) for k, v in AL.items()}, equity=AL_EQ,
                 stop='اگر بیشترین افت از ۲۵٪ بگذرد (بیش از بدترین تاریخچه از ۱۴۰۰)، بازبینی می‌شود.', validation='بدون پارامتر برازش‌شده'),
  'QW_up': dict(nameFa='هشدار صف خرید (۵ جلسه)', what='درصد موفق = سهم مواردی که واقعاً صف خرید کامل شد', horizon=5, eras=qw_eras('cup5', Yu5, 0.15), calib=calib_pts('cup5'), calibNote='احتمال نمایش‌داده‌شده همان نرخ واقعی هر بازه است'),
  'QW_dn': dict(nameFa='هشدار صف فروش (۵ جلسه)', what='درصد موفق = سهم مواردی که واقعاً صف فروش کامل شد', horizon=5, eras=qw_eras('cdn5', Yd5, 0.12), calib=calib_pts('cdn5'), calibNote='احتمال نمایش‌داده‌شده همان نرخ واقعی هر بازه است')})
def jdate(g):   # Gregorian yyyymmdd -> Jalali y/m/d (algorithm of jalaali-js)
    gy, gm, gd = g // 10000, g // 100 % 100, g % 100
    g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]; gy2 = gy + 1 if gm > 2 else gy
    days = 355666 + 365 * gy + (gy2 + 3) // 4 - (gy2 + 99) // 100 + (gy2 + 399) // 400 + gd + g_d_m[gm - 1]
    jy = -1595 + 33 * (days // 12053); days %= 12053; jy += 4 * (days // 1461); days %= 1461
    if days > 365: jy += (days - 1) // 365; days = (days - 1) % 365
    jm = 1 + days // 31 if days < 186 else 7 + (days - 186) // 30; jd = 1 + (days % 31 if days < 186 else (days - 186) % 30)
    return f'{jy}/{jm:02d}/{jd:02d}'
fa = lambda s: s.translate(str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹'))
for it in items:
    for k in ('why', 'risks'):
        if it.get(k): it[k] = [fa(x) for x in it[k]]
    if isinstance(it.get('validation'), str): it['validation'] = it['validation'].replace(str(asof), jdate(asof))
    for k in ('invalid', 'confirm', 'validation', 'when'):
        if isinstance(it.get(k), str): it[k] = fa(it[k])
    if isinstance(it.get('entry'), dict) and isinstance(it['entry'].get('when'), str): it['entry']['when'] = fa(it['entry']['when'])
for z in nosig: z['why'] = fa(z['why'])
for M in models.values():
    for k in ('stop', 'what', 'validation', 'calibNote'):
        if isinstance(M.get(k), str): M[k] = fa(M[k])
store = dict(version=1, meta=dict(source='signal-research pipeline (walk-forward, after cost)', asOfTs=int(dt.datetime.now(dt.timezone.utc).timestamp() * 1000),
  asOf='%d-%02d-%02d' % (asof // 10000, asof // 100 % 100, asof % 100), dataThrough=fa(jdate(asof)), forDay=fa('جلسهٔ پس از ' + jdate(asof)),
  methodBuy='معامله‌های صف خرید: وقتی احتمال صف خرید در ۵ جلسهٔ آینده ۲۰٪ یا بیشتر است، در قیمت پایانی جلسهٔ بعد بخرید (اگر همان روز صف خرید کامل نباشد) و ۱۰ جلسه بعد بفروشید. از ۱۴۰۰ پس از هزینه مثبت بوده، اما صندوق شاخصی در همان روزها هم‌اندازه یا بیشتر بازده داده است. رتبه به امتیاز: بازده خالص مورد انتظار × پایداری سالانه × احتمال اجرا × (۱ − ریسک زیان دنباله).',
  method=('' if (BUYON and not BOTH) else 'هیچ قاعدهٔ انتخاب سهمی پس از ۱۴۰۰ از نگه‌داشتن صندوق شاخصی جلو نبوده است؛ برای همین این فهرست خرید سهم ندارد. ') + 'فقط قاعده‌هایی که در آزمون رو‌به‌جلو و پس از هزینه در هر سه دوره (پیش از ۱۴۰۰، از ۱۴۰۰، ۱۲ ماه اخیر) مثبت ماندند در این فهرست هستند. ترتیب: اول معامله‌ها به امتیاز (بازده خالص مورد انتظار × پایداری سالانه × احتمال اجرا × (۱ − ریسک زیان دنباله)، سپس تخصیص، سپس هشدارهای صف فروش و صف خرید به احتمال واسنجی‌شده. بازده مورد انتظار = میانگین از ۱۴۰۰ و میانگین ۱۲ ماه اخیر، با وزن برابر؛ دامنه = ۱۰ تا ۹۰ درصد نتایج از ۱۴۰۰.'),
  items=items, models=models, noSig=nosig[:2000], log=[])
if DROP:
    ev = DROP; store['meta']['orderDropped'] = dict(since=DROP['since'], sinceFa=fa(jdate(int(DROP['since']))), days=ev.get('days'), meanDiff=ev.get('meanDiff'), p_worse=ev.get('p_worse'),
        fillFirstK=ev.get('fillFirstK'), fillAll=ev.get('fillAll'), start=ev.get('start'), end=ev.get('end'))
    store['meta']['methodBuy'] = fa('ترتیب این فهرست از ' + jdate(int(DROP['since'])) + ' کنار گذاشته شد: در ' + str(ev.get('days')) + ' روز سیگنال (' + jdate(int(ev['start'])) + ' تا ' + jdate(int(ev['end'])) +
        ') هشت نماد اول فهرست، در همان روزها، به‌طور میانگین ' + ('%.2f' % (abs(ev.get('meanDiff') or 0) * 100)).replace('.', '٫') + ' درصد در هر معامله کمتر از کل فهرست بازده خالص داشتند (p = ' + ('%.3f' % (ev.get('p_worse') or 0)).replace('.', '٫') +
        '). برای همین همهٔ نمادها هم‌ارز و بدون رتبه، به ترتیب نماد، نشان داده می‌شوند. ترتیب فقط وقتی برمی‌گردد که هشت نماد اول در همین آزمون بهتر بودنشان ثابت شود (p ≤ ۰٫۰۵). ') + store['meta']['methodBuy'].split('رتبه به امتیاز:')[0].strip()
# forecast log: append today's rows (dedupe by date+sym+kind)
LOG = os.path.join(OUTD, 'forecast_log_buy.csv' if (BUYON and not BOTH) else 'forecast_log.csv'); seen = set(); rows = []
if os.path.exists(LOG):
    for r in csv.DictReader(open(LOG, encoding='utf-8')): rows.append(r); seen.add((r['date'], r['sym'], r['kind']))
for it in items:
    k = (str(asof), it['sym'], it['kind'])
    if k in seen or it['kind'] == 'alloc': continue
    rows.append(dict(date=str(asof), sym=it['sym'], kind=it['kind'], model=it['model'], prob=round(it.get('prob') or 0, 4), exp=round(it['exp']['m'], 4) if it.get('exp') else '', horizon=it['horizon'], outcome=''))
with open(LOG, 'w', encoding='utf-8', newline='') as f:
    w = csv.DictWriter(f, fieldnames=['date', 'sym', 'kind', 'model', 'prob', 'exp', 'horizon', 'outcome']); w.writeheader(); [w.writerow(r) for r in rows]
store['log'] = [dict(date=fa(jdate(int(r['date']))), sym=r['sym'], kind=r['kind'], prob=float(r['prob']) if r['kind'] in ('bq', 'sq', 'buy') and r['prob'] else None, exp=float(r['exp']) if r['exp'] else None, horizon=int(r['horizon']), outcome=None if r['outcome'] == '' else float(r['outcome'])) for r in rows]
# the app and the bot read this file with JSON.parse, which refuses NaN and Infinity: a number that could not be computed
# (for example the 20-session traded value of a name with no trade in the window) is written as null, never as NaN
def _finite(o):
    if isinstance(o, dict): return {k: _finite(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [_finite(v) for v in o]
    if isinstance(o, (bool, str)) or o is None: return o
    try: x = float(o)
    except (TypeError, ValueError): return o
    if not math.isfinite(x): return None
    return o if isinstance(o, int) else x
json.dump(_finite(dict(version=3, publishedAt=dt.datetime.now(dt.timezone.utc).isoformat(), by='research', stores={'hub.actiondesk.v1': store})), open(os.path.join(OUTD, 'actiondesk_buy.json' if (BUYON and not BOTH) else 'actiondesk.json'), 'w'), ensure_ascii=False, allow_nan=False)
json.dump(dict(BQ_ALL={k: v for k, v in BQ_ALL.items() if k != 'equity'}, BQ_HI={k: v for k, v in BQ_HI.items() if k != 'equity'}, BQ_LO={k: v for k, v in BQ_LO.items() if k != 'equity'}, ALLOC=AL, ALLOC_YEARS=AL_YEARS, QT=QT), open(os.path.join(OUTD, 'desk_stats.json'), 'w'), indent=1, default=float)
cnt = {}
for it in items: cnt[it['kind']] = cnt.get(it['kind'], 0) + 1
print('asof', asof, cnt, 'nosig', len(nosig))
for it in items[:15]: print(it['rank'], it['kind'], it['sym'], round(it.get('prob') or 0, 3), it['exp'] and round(it['exp']['m'], 4), it['score'])
print('BQ_HI', {k: BQ_HI[k] for k in ('pre', 'y1400', 'm12') if k in BQ_HI}); print('BQ_LO', {k: BQ_LO[k] for k in ('pre', 'y1400', 'm12') if k in BQ_LO}); print('ALLOC', AL)
