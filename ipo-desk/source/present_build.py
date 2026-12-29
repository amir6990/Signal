# -*- coding: utf-8 -*-
"""The presentation: one HTML file (source/present_tpl.html) that carries its data, fonts and readers and opens from disk with no internet.
It is Amir's own file, so it is written where the caller says and is neither published with the app nor kept in this repository.
Usage: python3 ipo-desk/source/present_build.py OUT.html"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_html as BH

J = lambda *p: json.load(open(os.path.join(HERE, "..", *p), encoding="utf-8"))
MK = {"BB": "ثبت سفارش", "HYB": "ترکیبی"}


def data():
    base, det, live = J("data", "ipo-data.json"), J("data", "ipo-detail.json"), J("data", "ipo-live.json")
    path = json.loads(re.search(r"window\.IPO_PATH=(.*?);?\s*$", open(os.path.join(HERE, "..", "data", "ipo-path.js"), encoding="utf-8").read(), re.S).group(1))
    labels, rows = [], []

    def src(t):
        if t not in labels: labels.append(t)
        return labels.index(t)
    for r in base["rows"]:
        D = det["rows"].get(r["sym"], {}); F, P, A, S = D.get("f", {}), D.get("perf") or {}, D.get("adj"), D.get("snap") or {}
        q = {}
        bs = src("؛ ".join(base["sources"].get(x, {}).get("t", x) for x in r["src"]) + " (" + base["meta"]["asOf"] + ")")
        ds = lambda i: src(det["src"][i]["t"] + (" (" + det["src"][i]["at"] + ")" if det["src"][i].get("at") else "")) if i in det["src"] else src(i)

        def pick(k, *names, first="base", bk=None):
            """one field and its source; `first` says which of the list and the record's sources wins, as in app.html"""
            b, d = r.get(bk or k), next((F[n] for n in names if F.get(n) and F[n]["v"] not in (None, "")), None)
            order = [("b", b), ("d", d)] if first == "base" else [("d", d), ("b", b)]
            for t, v in order:
                if v in (None, ""): continue
                q[k] = bs if t == "b" else ds(v["s"])
                return v if t == "b" else v["v"]
            return None
        x = dict(s=r["sym"], n=r["name"], d=r["d"], y=r["y"], ex=r["ex"], m=MK.get(r.get("m")), mi=1 if r.get("mi") else None)
        x["ind"] = pick("ind", "indDeck", first="det", bk="sec")
        for k in ("act", "seller", "adv", "uw", "mm", "appr", "board", "funds", "put", "valP", "valMc", "valMeth", "peOff", "sales", "salesPrev", "gp", "fcstSales", "exp", "fyEnd", "codes", "s1Sh", "s2Sh"):
            x[k] = pick(k, k, first="det")
        x["codes"] = int(x["codes"]) if x["codes"] else None
        for k in ("pct", "pf", "n", "al", "cap"): x["np" if k == "n" else k] = pick(k, k)
        if "n" in q: q["np"] = q.pop("n")
        x["pv"], x["lo"], x["hi"] = pick("pv"), r.get("lo"), r.get("hi")
        x["shOff"] = pick("shOff", "shOff", bk="sh")
        x["tot"] = pick("tot", "shTot") if not r.get("totD") else (pick("tot", "shTot", first="det"))
        if not x["shOff"] and x["pct"] and x["tot"]: x["shOff"] = round(x["pct"] * x["tot"]); q["shOff"] = src("محاسبه از درصد عرضه و تعداد کل سهام")
        x["mc0"] = r["mcI"] if r.get("mcI") else (round(x["tot"] * x["pf"] / 1e13, 3) if x["tot"] and x["pf"] else None)
        if x["mc0"]: q["mc0"] = bs
        x["ov"] = round(x["shOff"] * x["pf"] / 1e13, 4) if x["shOff"] and x["pf"] else (round(F["offerVal"]["v"] / 1000, 4) if F.get("offerVal") else None)
        if D.get("holders"): x["hold"] = [[re.sub(r"\s*-?\s*سهامی\s*(خاص|عام)\s*-?\s*", " ", re.sub(r"\s+", " ", re.sub("^BFM", "", h[1]))).replace("سرمایه گذاری .ا.", "سرمایه گذاری اختصاصی ").strip(" -"), h[0]] for h in D["holders"]["v"]]; q["hold"] = ds(D["holders"]["s"])
        for k in ("qDays", "retEq", "realShare", "peInd"):
            if P.get(k) is not None: x[k] = P[k]; q[k] = ds(P["s"])
        if S.get("pe"): x["peNow"], x["peD"] = S["pe"], S["d"]
        # the growth line: offering price on the same shares = 1 (source/adj_build.py)
        off = P.get("pOff") or x["pf"] or (A and A["c0"])
        x["own"] = 1 if (P.get("pOff") or x["pf"]) else 0
        x["off"] = off; x["t"] = path["p"].get(r["sym"]) or []
        x["ev"] = [[int(e["g"]) if e.get("g") else None, round(e["r"] / e["p"], 6), e["d"]] for e in (A["ev"] if A else [])]
        x["sh"] = S.get("sh") or (A or {}).get("sh")
        if S.get("halted"): x["halt"] = 1
        cf = det.get("conf", {}).get(r["sym"])
        if cf: x["conf"] = [c["t"] for c in cf]
        x["q"] = q
        rows.append({k: v for k, v in x.items() if v is not None})
    return dict(v=1, built=BH.BUILD, rows=rows, src=labels, idx=path["idx"], live=live)


def build(out):
    tpl = open(os.path.join(HERE, "present_tpl.html"), encoding="utf-8").read()
    app = open(os.path.join(HERE, "app.html"), encoding="utf-8").read()
    fmt = app[app.index("var FA='"):app.index("function repAsOf()")]            # digits, percents and dates are written once, in app.html
    fmt = fmt[:fmt.rindex("}") + 1]
    d = data()
    js = json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    font = "".join('@font-face{font-family:"Vazirmatn";font-weight:100 900;font-display:swap;src:url(%s) format("woff2");unicode-range:%s}' % (BH.data_uri(n), u) for n, u in BH.FONTS)
    h = tpl.replace("/*FONT*/", font).replace("/*FMT*/", fmt).replace("/*LIVE-MODULE*/", open(os.path.join(HERE, "live.js"), encoding="utf-8").read()).replace("/*DATA*/", js)
    open(out, "w", encoding="utf-8").write(h)
    print(out, len(h) // 1024, "KB,", len(d["rows"]), "offerings, session", d["live"]["jd"])


if __name__ == "__main__":
    build(sys.argv[1])
