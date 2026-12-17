"""state.py: what the daily job needs to know about the stored panel, as JSON on stdout.
Usage: python3 -I state.py panel.npz [days]
  last  : last session in the panel (yyyymmdd)
  codes : insCodes that traded at least once in the last `days` sessions (default 120) - the names whose recent rows are fetched
  close : {insCode: close on the last session} for the names that traded that day (brs-in.mjs uses it to prove that the
          session it adds comes straight after the panel's last one, with no session missing in between)"""
import sys, json, numpy as np
Z = np.load(sys.argv[1], allow_pickle=True); days = int(sys.argv[2]) if len(sys.argv) > 2 else 120
r = Z['ret'][-days:]; live = np.isfinite(r).any(0)
lc = Z['close'][-1]; close = {str(c): float(lc[j]) for j, c in enumerate(Z['codes']) if np.isfinite(lc[j]) and lc[j] > 0}
print(json.dumps({'last': int(Z['dates'][-1]), 'sessions': int(len(Z['dates'])), 'names': int(len(Z['codes'])), 'codes': [str(c) for c in Z['codes'][live]], 'close': close}))
