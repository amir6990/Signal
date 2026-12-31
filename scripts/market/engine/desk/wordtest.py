"""wordtest.py: do the words for the likely queue hold? (docs/LOCK_RISK.md, part C). Research only.
Usage: python3 -I wordtest.py panel.npz scores.npz calib.npz out.json"""
import sys, os, json, importlib.util as u, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
def mod(n): s = u.spec_from_file_location(n, os.path.join(HERE, n + '.py')); m = u.module_from_spec(s); s.loader.exec_module(m); return m
L = mod('lockrisk')


def main(pf, sf, cf, out):
    Z = np.load(pf, allow_pickle=True); Z = {k: Z[k] for k in Z.files}; S = np.load(sf); S = {k: S[k] for k in S.files}; C = np.load(cf); T, N = S['UQ'].shape; d = Z['dates'][:T]
    NB, NS = L.fills(Z, S); first = np.zeros((T, N), np.int8)                                     # 0 no queue in the next 5 sessions, 1 buy side first, 2 sell side first
    for k in range(5, 0, -1):
        a, b = np.zeros((T, N), bool), np.zeros((T, N), bool); a[:T - k], b[:T - k] = NB[k:], NS[k:]; first = np.where(a, 1, np.where(b, 2, first))
    p, v = C['cup5'].astype(float), C['cdn5'].astype(float); w = L.words(p, v); ok = S['liq'] & np.isfinite(p) & np.isfinite(v); ok[T - 5:] = False
    E = dict(y1400=d >= 20210321, m12=d >= int(d[-1]) - 10000); J = {}
    for g in L.WORDS:
        J[g] = {}
        for e, m in E.items():
            z = ok & m[:, None] & (w == g); n = int(z.sum()); f = first[z]; J[g][e] = dict(n=n, share=n / max(1, int((ok & m[:, None]).sum())), none=float((f == 0).mean()) if n else None, buy=float((f == 1).mean()) if n else None, sell=float((f == 2).mean()) if n else None)
        x = [J[g][e] for e in E]
        J[g]['ok'] = all(q['n'] >= 100 for q in x) and (g == 'none' or all({'BUY': lambda q: q['buy'] > .5, 'SELL': lambda q: q['sell'] > .5, 'buy': lambda q: q['buy'] >= 2 * q['sell'] and q['none'] >= max(q['buy'], q['sell']), 'sell': lambda q: q['sell'] >= 2 * q['buy'] and q['none'] >= max(q['buy'], q['sell'])}[g](q) for q in x))
        # what the word itself says. The clause «most likely neither» did not hold for the leaning groups (a queue is the commoner outcome), so the word is used without it
        J[g]['use'] = J[g]['ok'] if g in ('BUY', 'SELL', 'none') else all(q['n'] >= 100 and q[g] >= 2 * q[{'buy': 'sell', 'sell': 'buy'}[g]] for q in x)
    json.dump(J, open(out, 'w'), indent=0); return J


if __name__ == '__main__':
    for g, r in main(*sys.argv[1:5]).items(): print(g, r['ok'], *[f"\n   {e} " + ' '.join(f'{k}={x:.3f}' if isinstance(x, float) else f'{k}={x}' for k, x in r[e].items()) for e in ('y1400', 'm12')])
