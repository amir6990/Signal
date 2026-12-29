"""Daily run: state of every asset, alerts, and the append-only forecast register. Only models that passed PROTOCOL.md carry weight.
Usage: daily.py --public DIR [--full DIR] [--external FILE]   (public files hold no price level, only percentages)"""
import argparse, datetime as dt, hashlib, json, math, os, sys
import numpy as np, pandas as pd
import tdata, windows as W, feats, f1, f2, f3
VER = 'timing-1.0'
TURN_OK, TREND_OK, RIDGE_OK = ['usd', 'gold18', 'coin', 'brent', 'btc'], ['gold18', 'coin', 'tedpix'], ['xau', 'brent']
WATCH = ['T12', 'T6', 'T9', 'T10']; H = 20

def vp(a):
    n, lp, r, sig = a.n, a.lp, a.r, a.sig; sd = lambda w: feats.roll(r, w, 'std'); ext = lp[np.clip(a.ext1, 0, None)]; retr = np.abs(lp - ext) / a.thr1; hi, lo = feats.roll(lp, 55, 'max'), feats.roll(lp, 55, 'min')
    return np.c_[np.log(sd(5) / sig + .05), np.log(sd(20) / sig + .05), np.log(sd(60) / sig + .05), *[feats.mom(lp, w) / (sig * math.sqrt(w)) for w in (5, 20, 60, 250)], (lp - np.log(feats.roll(a.p, 200))) / a.thr1, (lp - lo) / (hi - lo + 1e-9), a.leg1, retr, retr * a.leg1, feats.rsi(r)]
def donchian(p): P = pd.Series(p); return f3.state((P > P.shift(1).rolling(55).max()).values, (P < P.shift(1).rolling(20).min()).values)
def iso(d): return str((W.EPOCH + pd.Timedelta(days=int(d))).date())
def jd(d): y, m, x = feats.jalali(W.EPOCH + pd.Timedelta(days=int(d))); return f'{y}/{m:02d}/{x:02d}'

class Register:
    """JSON lines; every line carries the hash of the line before it, so an edited or removed line breaks the chain."""
    def __init__(self, path):
        self.path = path; self.rows = [json.loads(l) for l in open(path, encoding='utf-8')] if os.path.exists(path) else []; self.verify(); self.ids = {r['id'] for r in self.rows}; self.n0 = len(self.rows)
    @staticmethod
    def digest(prev, row): return hashlib.sha256((prev + json.dumps({k: v for k, v in row.items() if k != 'hash'}, ensure_ascii=False, sort_keys=True)).encode()).hexdigest()
    def verify(self):
        prev = ''
        for i, r in enumerate(self.rows):
            if r['seq'] != i or r['hash'] != self.digest(prev, r): raise SystemExit(f'register broken at line {i + 1}')
            prev = r['hash']
    def add(self, **row):
        if row['id'] in self.ids: return False
        row = {'seq': len(self.rows), **row, 'made_at': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')}; row['hash'] = self.digest(self.rows[-1]['hash'] if self.rows else '', row); self.rows.append(row); self.ids.add(row['id']); return True
    def save(self):
        with open(self.path, 'a', encoding='utf-8') as f:
            for r in self.rows[self.n0:]: f.write(json.dumps(r, ensure_ascii=False, sort_keys=True) + '\n')
        self.n0 = len(self.rows)

def turn_probs(A):
    """walk-forward M12 probabilities for both pools, and what each asset's skill has been over the last 750 sessions"""
    P, sk = {}, {}
    for keys in (f1.IR, f1.GL):
        Y = {k: f2.labels(A[k], H)['turn'] for k in keys}; r = f2.walk([(vp(A[k]), Y[k], A[k].day, A[k].t0) for k in keys], H)
        for k, p in zip(keys, r):
            b = f2.base(Y[k], A[k].t0 + 750, H); d = f2.diff(p, b, Y[k]); g = np.where(np.isfinite(d))[0][-750:]; P[k] = (p, b); sk[k] = float(d[g].mean() / np.mean((b[g] - Y[k][g]) ** 2))
    return P, sk

def ridge_scores(A, raw):
    """R12 for the assets that passed: expected 20-session move in units of the 20-session sigma, refitted every 60 sessions on past data only"""
    from sklearn.linear_model import Ridge
    B = {k: A[k] for k in RIDGE_OK}; F = feats.build(B, raw, {}, hmm=False); o = {}
    for k, a in B.items():
        X = np.hstack([F[k][b].values for b in ('vol', 'price', 'inter', 'macro')]); n, lp = a.n, a.lp; y = np.full(n, np.nan); y[:-22] = (lp[22:] - lp[2:-20]) / a.thr1[:-22]; pr = np.full(n, np.nan)
        for t in range(a.t0 + 750, n, 60):
            P, yy = X[a.t0:t - 22], y[a.t0:t - 22]; g = np.isfinite(yy); mu, sd = np.nanmean(P, 0), np.nanstd(P, 0); sd = np.where(sd > 1e-9, sd, 1); z = lambda Q: np.clip(np.nan_to_num((Q - mu) / sd), -4, 4); pr[t:t + 60] = Ridge(alpha=.1 * g.sum()).fit(z(P[g]), np.clip(yy[g], -4, 4)).predict(z(X[t:t + 60]))
        o[k] = pr
    return o

def next_windows(a, days=60):
    cs = W.centres(a, []); d0 = a.day[a.t0]; D = int(a.day[-1] - d0 + days + 30); o = {}; mk, cnt, m = W.masks(a, cs, d0, D)
    for t in WATCH:
        x = mk[t].astype(int); e = np.diff(np.r_[0, x, 0]); st, en = np.where(e == 1)[0] + d0, np.where(e == -1)[0] - 1 + d0
        o[t] = [(int(s), int(q)) for s, q in zip(st, en) if q > a.day[-1] and s <= a.day[-1] + days]
    fam = {(s, q): [k for k in mk if k != 'T12' and mk[k][s - d0:q - d0 + 1].any()] for s, q in o['T12']}
    return o, fam

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--public'); ap.add_argument('--full'); ap.add_argument('--external', help='private register of third-party claims'); ar = ap.parse_args(); raw = tdata.load_all(); A = f1.load(f1.IR + f1.GL, raw); P, SK = turn_probs(A); S, alerts = {}, []; O = tdata.load_open(); fresh = min((pd.Timestamp.now() - O[q].index[-1]).days for q in ('dxy', 'ust10')) <= 12; RS = ridge_scores(A, raw)
    reg = Register(os.path.join(ar.public, 'forecasts.jsonl'))
    C = {k: raw[k]['close'] for k in raw}; al = pd.concat({k: C[k] for k in ('usd', 'gold18', 'coin', 'xau')}, axis=1).ffill().dropna(); gap = np.log(al.gold18 * tdata.G18_PER_OZ / al.xau / al.usd); bub = np.log(al.coin / al.gold18 / tdata.COIN_G18)
    inter = {n: dict(value=float(np.expm1(s.iloc[-1])), z250=float((s.iloc[-1] - s[-250:].mean()) / s[-250:].std())) for n, s in (('gold_implied_usd_gap', gap), ('coin_bubble', bub))}
    for k, a in A.items():
        p, b = P[k]; pos = donchian(a.p); t = a.n - 1; day = int(a.day[-1]); hi55, lo20 = a.p[-55:].max(), a.p[-20:].min(); w, fam = next_windows(a); lab = f2.labels(a, H); br = {e: float(np.nanmean(lab[e])) for e in lab}; vol20 = float(np.nanstd(a.r[-20:], ddof=1)); th = float(a.thr1[-1])
        chg = np.where(np.diff(pos) != 0)[0]; since = int(a.day[chg[-1] + 1]) if len(chg) else None; tw = {'روزانه': 5, 'هفتگی': 20, 'ماهانه': 120}
        tr = {n: ('صعودی' if (z := a.lp[-1] - a.lp[-1 - q]) > .5 * a.sig[-1] * math.sqrt(q) else 'نزولی' if z < -.5 * a.sig[-1] * math.sqrt(q) else 'خنثی') for n, q in tw.items()}
        piv = [dict(kind='سقف' if q == 1 else 'کف', date=iso(a.day[i]), jdate=jd(a.day[i]), confirmed=iso(a.day[c]), pct=float(a.p[i] / a.p[-1] - 1), level=float(a.p[i])) for i, c, q in a.piv1[-4:]]
        rate = len(a.piv1) / (a.day[-1] - a.day[a.t0])
        S[k] = dict(name=raw[k]['fa'], unit=raw[k]['unit'], pool=a.pool, date=iso(day), jdate=jd(day), price=float(a.p[-1]), sigma_daily=float(a.sig[-1]), vol_ratio=vol20 / float(a.sig[-1]), trend=tr, leg='صعودی' if a.leg1[-1] == 1 else 'نزولی',
            leg_start=iso(a.day[a.beg1[-1]]), leg_age=int(t - a.beg1[-1]), leg_ext=dict(date=iso(a.day[a.ext1[-1]]), pct=float(a.p[a.ext1[-1]] / a.p[-1] - 1)), swing_threshold=th, confirm_reversal_pct=float(np.exp(a.lp[a.ext1[-1]] - a.leg1[-1] * a.thr1[a.ext1[-1]]) / a.p[-1] - 1), pivots=piv,
            base_rates=dict(fall=br['down'], jump=br['up'], turn=float(b[-1]), size=th, note='فراوانی تاریخی، نه پیش‌بینی'),
            turn=dict(p=float(p[-1]), p5=float(p[-6]), base=float(b[-1]), skill750=SK[k], active=k in TURN_OK and SK[k] > 0),
            trend_rule=dict(active=k in TREND_OK, state=int(pos[-1]), since=iso(since) if since else None, enter_pct=float(hi55 / a.p[-1] - 1), exit_pct=float(lo20 / a.p[-1] - 1), enter_level=float(hi55), exit_level=float(lo20)),
            windows={m: [dict(start=iso(s), end=iso(q), jstart=jd(s), jend=jd(q), families=fam.get((s, q)) if m == 'T12' else None, chance=float(1 - math.exp(-rate * (q - s + 1)))) for s, q in v] for m, v in w.items()})
        if k in RIDGE_OK:
            q = (RS[k] > 0).astype(int); c2 = np.where(np.diff(q[a.t0 + 750:]) != 0)[0]; S[k]['ridge_rule'] = dict(active=bool(fresh), state=int(q[-1]), since=iso(a.day[a.t0 + 750 + c2[-1] + 1]) if len(c2) else None, score_sigma=float(RS[k][-1]), inputs_until=str(min(O['dxy'].index[-1], O['ust10'].index[-1]).date()))
            R_ = S[k]['ridge_rule']; reg.add(id=f"{k}|R12|{R_['since']}|{R_['state']}", type='signal', model='R12', version=VER, asset=k, status='weighted' if fresh else 'shadow', issued=iso(day), state=R_['state'], since=R_['since'], claim='داخل بازار تا امتیاز مدل منفی شود' if R_['state'] else 'بیرون از بازار تا امتیاز مدل مثبت شود', wrong_if='بازده خالص این دوره نسبت به حضور ثابت منفی شود')
        s = S[k]; T = s['trend_rule']; wk = (W.EPOCH + pd.Timedelta(days=day)).isocalendar(); why = []
        if T['active'] and pos[-1] != pos[-2]: why.append(('قاعدهٔ روند تغییر کرد', 'ورود' if pos[-1] else 'خروج', 'شکست سقف ۵۵ یا کف ۲۰ جلسه', 'پایداری قیمت آن سوی سطح در جلسهٔ بعد'))
        if s['turn']['active'] and (p[-1] >= .6 or p[-1] - p[-6] >= .15): why.append(('احتمال چرخش بالا رفت', f'{p[-1]:.0%}', f'پنج جلسه پیش {p[-6]:.0%}، پایه {b[-1]:.0%}', 'رسیدن قیمت به آستانهٔ تأیید چرخش'))
        if s['vol_ratio'] >= 1.5: why.append(('نوسان غیرعادی', f"{s['vol_ratio']:.1f} برابر عادی", 'انحراف معیار ۲۰ جلسه نسبت به ۲۵۰ جلسه', 'ادامه یا فروکش نوسان'))
        alerts += [dict(asset=k, name=raw[k]['fa'], what=x, value=v, evidence=e, watch=q) for x, v, e, q in why]
        # register: one turn forecast per asset and week, every change of the trend rule, every coming date window (kept on record although these models failed)
        if k in TURN_OK or k in f1.IR: reg.add(id=f'{k}|M12|{wk.year}-W{wk.week:02d}', type='forecast', model='M12', version=VER, asset=k, status='weighted' if s['turn']['active'] else 'shadow', issued=iso(day), event='turn', horizon=H, p=round(float(p[-1]), 4), base=round(float(b[-1]), 4), leg=int(a.leg1[-1]), claim='موج جاری در ۲۰ جلسهٔ بعد برمی‌گردد و تأیید می‌شود', wrong_if='نمرهٔ بریر؛ احتمال با رخداد واقعی سنجیده می‌شود')
        if k in f1.IR:
            reg.add(id=f"{k}|R5|{T['since']}|{T['state']}", type='signal', model='R5', version=VER, asset=k, status='weighted' if T['active'] else 'shadow', issued=iso(day), state=T['state'], since=T['since'], claim='داخل بازار تا شکست کف ۲۰ جلسه' if T['state'] else 'بیرون از بازار تا شکست سقف ۵۵ جلسه', wrong_if='بازده خالص این دوره نسبت به حضور ثابت منفی شود')
            for m, v in w.items():
                for q0, q1 in v:
                    if q0 > day: reg.add(id=f'{k}|{m}|{iso(q0)}', type='forecast', model=m, version=VER, asset=k, status='unproven', issued=iso(day), event='turn_in_window', window=[iso(q0), iso(q1)], p=None, base=round(1 - math.exp(-rate * (q1 - q0 + 1)), 4), claim='یک نقطهٔ چرخش (k=۱) داخل پنجره رخ می‌دهد؛ بدون جهت', wrong_if='تا ۶۰ جلسه پس از پایان پنجره هیچ نقطهٔ چرخشی داخل آن تأیید نشود')
    for n, v in inter.items():
        if abs(v['z250']) >= 2: alerts.append(dict(asset=n, name={'gold_implied_usd_gap': 'فاصلهٔ دلار ضمنی طلا با دلار آزاد', 'coin_bubble': 'حباب سکه'}[n], what='واگرایی بین‌بازاری', value=f"{v['value']:.1%}", evidence=f"انحراف {v['z250']:.1f} از میانگین ۲۵۰ روز", watch='بسته‌شدن فاصله؛ جهت آن آزمون نشده است'))
    if ar.external: ex = Register(ar.external); resolve(ex, A); ex.save()
    resolve(reg, A); reg.save(); done = [r for r in reg.rows if r['type'] == 'outcome']; ref = {r['id']: r for r in reg.rows}
    br = [(ref[r['ref']]['p'], ref[r['ref']]['base'], r['result']) for r in done if ref[r['ref']].get('model') == 'M12']
    live = dict(entries=len(reg.rows), forecasts=sum(r['type'] in ('forecast', 'signal') for r in reg.rows), resolved=len(done), turn_brier=float(np.mean([(p - y) ** 2 for p, _, y in br])) if br else None, turn_brier_base=float(np.mean([(b - y) ** 2 for _, b, y in br])) if br else None, last_hash=reg.rows[-1]['hash'])
    out = dict(version=VER, built_at=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), assets=S, inter=inter, alerts=alerts, register=live)
    if ar.full: json.dump(out, open(os.path.join(ar.full, 'state.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    pub = json.loads(json.dumps(out))
    for s in pub['assets'].values():
        s.pop('price'); [q.pop('level') for q in s['pivots']]; [s['trend_rule'].pop(x) for x in ('enter_level', 'exit_level')]
    json.dump(pub, open(os.path.join(ar.public, 'state.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1); print(json.dumps(live)); return out

def resolve(reg, A):
    """append outcomes that have become certain"""
    have = {r['ref'] for r in reg.rows if r['type'] == 'outcome'}
    for r in list(reg.rows):
        if r['type'] not in ('forecast', 'external_shadow') or r['id'] in have or r.get('asset') not in A: continue
        a = A[r['asset']]; res = None
        if r.get('event') == 'turn':
            i = int(np.searchsorted(a.day, W.dn(r['issued'])));
            if i + r['horizon'] < a.n: res = int(any(i < c <= i + r['horizon'] for _, c, _ in a.piv1)); on = a.day[i + r['horizon']]
        elif r.get('event') == 'turn_in_window':
            s, e = (W.dn(x) for x in r['window']); hit = [a.day[c] for i, c, _ in a.piv1 if s <= a.day[i] <= e]; j = int(np.searchsorted(a.day, e, 'right'))
            if hit: res, on = 1, hit[0]
            elif j + 60 < a.n: res, on = 0, a.day[j + 60]
        elif r.get('event') == 'barrier':          # first touch of -x or +x (closing prices) after the start, else expired
            i = int(np.searchsorted(a.day, W.dn(r['start']))); f = np.where(a.lp[i + 1:i + 1 + r['horizon']] - a.lp[i] <= -r['x'])[0]; g = np.where(a.lp[i + 1:i + 1 + r['horizon']] - a.lp[i] >= r['x'])[0]
            if len(f) or len(g):
                dn_first = len(f) and (not len(g) or f[0] < g[0]); res = int(dn_first if r['side'] == -1 else not dn_first); on = a.day[i + 1 + (f[0] if dn_first else g[0])]
            elif i + r['horizon'] < a.n: res, on = 0, a.day[i + r['horizon']]
        elif r.get('event') == 'ceiling':          # stays below +x for the whole horizon, and optionally ends lower
            i = int(np.searchsorted(a.day, W.dn(r['start']), 'right')) - 1; z = a.lp[i + 1:i + 1 + r['horizon']] - a.lp[i]
            if (z >= r['x']).any(): res, on = 0, a.day[i + 1 + int(np.argmax(z >= r['x']))]
            elif i + r['horizon'] < a.n: res, on = int(not r.get('end_lower') or z[-1] < 0), a.day[i + r['horizon']]
        if res is not None: reg.add(id='outcome|' + r['id'], type='outcome', ref=r['id'], result=res, resolved_on=iso(on), note='محاسبهٔ خودکار با قاعدهٔ پروتکل')
if __name__ == '__main__': main()
