# -*- coding: utf-8 -*-
import os, re, json, sys
from spec import *

TOK = re.compile(r'"[^"]*"|x_\w+|[A-Z]+\(|<>|>=|<=|=|TRUE|FALSE|\d+\.?\d*|\s+|.')
def js(e):
    e = re.sub(r'(x_\w+)\s*<>\s*""', r'NOT(ISBLANK(\1))', e)
    e = re.sub(r'(x_\w+)\s*=\s*""', r'ISBLANK(\1)', e)
    out = []
    for t in TOK.findall(e):
        if t.startswith('"'): out.append(json.dumps(t[1:-1], ensure_ascii=False))
        elif t.startswith("x_"): out.append("v." + t)
        elif re.fullmatch(r"[A-Z]+\(", t): out.append("F." + t)
        elif t == "<>": out.append("!=")
        elif t == "=": out.append("==")
        elif t == "TRUE": out.append("true")
        elif t == "FALSE": out.append("false")
        elif t == "&": out.append("+")
        else: out.append(t)
    return "".join(out)

TARGETS = ["همه بازارها"] + [m[1] for m in MKT]
info = [dict(n=n, l=l, k=k, o=(TARGETS if n == "x_target" else o), s=s, h=h) for n, l, k, o, s, h in INFO]
fs = [dict(b=b, l=l, s=s) for b, l, s in FS]
fsq = [dict(b=b, l=l, o=o, s=s) for b, l, k, o, s in FSQ]
der_js = ",\n".join(f'["{n}",{json.dumps(l, ensure_ascii=False)},"{f}",v=>({js(e)})]' for n, l, e, f in DER)
crit_js = []
for c in CRIT:
    conds = [f'B(v.{n})' for n in c["need"]] + ([js(c["miss"])] if c["miss"] else [])
    miss = "||".join(conds) if conds else "false"
    crit_js.append("{id:%s,mk:%s,name:%s,req:%s,gap:%s,ref:%s,act:%s,fmt:%s,val:%s,miss:v=>(%s),ok:v=>(%s),jdg:v=>(%s),dist:%s}" % (
        json.dumps(c["id"]), json.dumps(c["mk"]), json.dumps(c["name"], ensure_ascii=False), json.dumps(c["req"], ensure_ascii=False),
        json.dumps(c["gap"], ensure_ascii=False), json.dumps(c["ref"], ensure_ascii=False), json.dumps(c["act"]), json.dumps(c["fmt"]),
        "null" if c["val"] == "—" else "v=>(%s)" % js(c["val"]), miss, js(c["ok"]), js(c["jdg"]),
        "null" if not c["dist"] else "v=>(%s)" % js(c["dist"])))
DATA = dict(info=info, fs=fs, fsq=fsq, periods=PERIODS, mkt=MKT, act=[dict(id=a, ph=PH[p], t=t, d=d, o=o, pre=pre, ref=r) for a, p, t, d, o, pre, r in ACT],
            always=sorted(ALWAYS), gov=[dict(id=g, t=t, ref=r, act=a, s=s) for g, t, r, a, s in GOV], docs=[dict(t=t, s=s) for t, s in DOCS], docst=DOCST,
            src=SRC, GF=GF, GO=GO, GS=GS, CGD=CGD, TSE=TSE)
html = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "template.html"), encoding="utf-8").read()
html = html.replace("/*DATA*/", "const D=" + json.dumps(DATA, ensure_ascii=False) + ";\nconst DER=[\n" + der_js + "];\nconst CRIT=[\n" + ",\n".join(crit_js) + "];")
open(sys.argv[1], "w", encoding="utf-8").write(html)
print("ok", len(html))
