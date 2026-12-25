# -*- coding: utf-8 -*-
"""Snapshot of data that the Signal repo already publishes, reused by IPO Desk (no new scraping).

Inputs (files of the Signal repo, default branch):
  hub/data/stocks.json                   Altis watchlist: symbol, market (بورس/فرابورس), industry (csName), from TSETMC
  archive/fundamentals/eps-changes.jsonl EPS and P/E as shown in TSETMC's market watch, one line per change (from 2026-12-09)
  hub/data/codal.json                    Codal module output (EPS from statements) for the symbols it tracks

Output: APP/data/ipo-repo.json and ipo-repo.js (window.IPO_REPO)
  rows[sym]  for the IPO symbols: eps, pe, d (yyyymmdd first seen), mkt, ind, codal (when the Codal module tracks it)
  all[sym]   every TSE/IFB share with a positive-or-negative P/E: [pe, eps, mkt, ind]
  ind[TSE|IFB][industry] = {n, med, q1, q3}  median P/E of shares with P/E > 0, each exchange on its own

Usage: python3 repo_data.py REPO_ROOT APP_DIR
       REPO_ROOT may also be a folder holding the three files under the same relative paths."""
import json, os, sys, statistics

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from data_rows import ROWS  # noqa: E402

MK = {"بورس": "TSE", "فرابورس": "IFB"}


def norm(s):
    return (s or "").replace("ي", "ی").replace("ك", "ک").replace("\u200c", "\u200c").strip()


def quart(a):
    a = sorted(a)
    if not a:
        return None
    if len(a) < 4:
        return {"n": len(a), "med": round(statistics.median(a), 2), "q1": None, "q3": None}
    q = statistics.quantiles(a, n=4)
    return {"n": len(a), "med": round(statistics.median(a), 2), "q1": round(q[0], 2), "q3": round(q[2], 2)}


def main(repo, app):
    st = json.load(open(os.path.join(repo, "hub/data/stocks.json"), encoding="utf-8"))
    store = st["stores"]["hub.sigstocks.v1"]
    watch = store["watch"]
    W = {}
    for w in watch:
        mk = MK.get(w.get("market") or "")
        if not mk or w.get("ftype") or w.get("dupOf") or not w.get("csName"):
            continue  # funds, base market, duplicates and rows without an industry stay out
        W[norm(w["symbol"])] = (mk, w["csName"].strip())
    E = {}
    for line in open(os.path.join(repo, "archive/fundamentals/eps-changes.jsonl"), encoding="utf-8"):
        line = line.strip()
        if not line:
            continue
        j = json.loads(line)
        s = norm(j.get("s"))
        if s and (s not in E or j["d"] >= E[s]["d"]):
            E[s] = j
    codal = {}
    try:
        cd = json.load(open(os.path.join(repo, "hub/data/codal.json"), encoding="utf-8"))
        codal = cd["stores"]["hub.codal.v1"]["data"]
        codal_at = cd.get("publishedAt")
    except (OSError, KeyError, ValueError):
        codal_at = None
    allm, groups = {}, {"TSE": {}, "IFB": {}}
    for s, (mk, ind) in W.items():
        e = E.get(s)
        if not e or e.get("pe") is None:
            continue
        allm[s] = [e["pe"], e["eps"], mk, ind]
        if e["pe"] > 0:
            groups[mk].setdefault(ind, []).append(e["pe"])
    ind = {mk: {k: quart(v) for k, v in sorted(g.items())} for mk, g in groups.items()}
    rows = {}
    for r in ROWS:
        s = r["sym"]
        o = {}
        if s in W:
            o["mkt"], o["ind"] = W[s]
        e = E.get(s)
        if e:
            o.update(eps=e["eps"], pe=e["pe"], d=e["d"])
        c = codal.get(s, {}).get("eps") if codal else None
        if c and c.get("ok"):
            o["codal"] = {k: c.get(k) for k in ("ttm", "fullYear", "end", "months", "audited", "pub")}
        if o:
            rows[s] = o
    eps_d = max((e["d"] for e in E.values()), default=None)
    out = {"asOf": {"eps": eps_d, "watch": store.get("meta", {}).get("asOf"), "stocksPublished": st.get("publishedAt"), "codal": codal_at},
           "src": {"watch": "hub/data/stocks.json (Altis، از TSETMC)", "eps": "archive/fundamentals/eps-changes.jsonl (EPS و P/E دیده‌شده بر دیده‌بان بازار TSETMC؛ حسابرسی‌نشده؛ معمولاً آخرین EPS میان‌دوره‌ای)",
                   "codal": "hub/data/codal.json (ماژول کدال Altis)"},
           "nAll": len(allm), "rows": rows, "ind": ind, "all": allm}
    js = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    os.makedirs(os.path.join(app, "data"), exist_ok=True)
    open(os.path.join(app, "data", "ipo-repo.json"), "w", encoding="utf-8").write(js)
    open(os.path.join(app, "data", "ipo-repo.js"), "w", encoding="utf-8").write("window.IPO_REPO=" + js + ";\n")
    print("ipo-repo: %d IPO rows matched, %d shares with P/E, eps as of %s, industries TSE %d / IFB %d"
          % (len(rows), len(allm), eps_d, len(ind["TSE"]), len(ind["IFB"])))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, ".."))
