"""state.py: what the daily job needs to know about the stored panel, as JSON on stdout.
Usage: python3 -I state.py panel.npz [days]
  last  : last session in the panel (yyyymmdd)
  codes : insCodes that traded at least once in the last `days` sessions (default 120) - the names whose recent rows are fetched"""
import sys, json, numpy as np
Z = np.load(sys.argv[1], allow_pickle=True); days = int(sys.argv[2]) if len(sys.argv) > 2 else 120
r = Z['ret'][-days:]; live = np.isfinite(r).any(0)
print(json.dumps({'last': int(Z['dates'][-1]), 'sessions': int(len(Z['dates'])), 'names': int(len(Z['codes'])), 'codes': [str(c) for c in Z['codes'][live]]}))
