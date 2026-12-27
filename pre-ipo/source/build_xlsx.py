# -*- coding: utf-8 -*-
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule, CellIsRule
from openpyxl.utils import get_column_letter as L
from spec import *

SAMPLE = sys.argv[2] == "sample"
OUT = sys.argv[1]
F = "Arial"
fnt = lambda **k: Font(name=F, size=k.pop("size", 10), **k)
YEL = PatternFill("solid", fgColor="FFF2CC")
HDR = PatternFill("solid", fgColor="1F3864")
SUB = PatternFill("solid", fgColor="D9E1F2")
thin = Side(style="thin", color="BFBFBF")
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
WR = Alignment(wrap_text=True, vertical="center", horizontal="right", readingOrder=2)
CEN = Alignment(wrap_text=True, vertical="center", horizontal="center", readingOrder=2)
NUM = '#,##0;(#,##0);"-"'
PCT = '0.0%;(0.0%);"-"'
FMT = {"num": NUM, "pct": PCT, "int": "0", "dec": "#,##0.00", "txt": "@"}

wb = Workbook()
names = {}
def dname(n, ws, cell):
    ref = f"'{ws.title}'!${cell.column_letter}${cell.row}"
    wb.defined_names[n] = DefinedName(n, attr_text=ref)
    names[n] = ref

def sheet(title, widths):
    ws = wb.create_sheet(title)
    ws.sheet_view.rightToLeft = True
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[L(i)].width = w
    return ws

def header(ws, row, vals):
    for i, v in enumerate(vals, 1):
        c = ws.cell(row, i, v); c.font = fnt(bold=True, color="FFFFFF"); c.fill = HDR; c.alignment = CEN; c.border = BOX
    ws.freeze_panes = ws.cell(row + 1, 1)

def title(ws, t, sub=None):
    ws["A1"] = t; ws["A1"].font = fnt(bold=True, size=14, color="1F3864"); ws["A1"].alignment = Alignment(horizontal="right", readingOrder=2)
    if sub:
        ws["A2"] = sub; ws["A2"].font = fnt(italic=True, color="595959"); ws["A2"].alignment = Alignment(horizontal="right", readingOrder=2)

def dv_list(ws, opts, rng):
    dv = DataValidation(type="list", formula1='"' + ",".join(opts) + '"', allow_blank=True)
    dv.error = "یکی از گزینه‌های فهرست را انتخاب کنید"; dv.showErrorMessage = True
    ws.add_data_validation(dv); dv.add(rng)

def cell(ws, r, c, v, fmt=None, bold=False, fill=None, align=WR, color=None):
    x = ws.cell(r, c, v); x.font = fnt(bold=bold, color=color); x.alignment = align; x.border = BOX
    if fmt: x.number_format = fmt
    if fill: x.fill = fill
    return x

del wb["Sheet"]
# ---------------- guide
g = sheet("راهنما", [110])
title(g, "ابزار سنجش آمادگی پذیرش و عرضه اولیه (pre-IPO)", "کاملاً آفلاین: همه قواعد و آستانه‌ها در فرمول‌های همین فایل است و به اتصال اینترنت یا هوش مصنوعی نیاز ندارد.")
guide = [
 "روش کار",
 "۱. فقط خانه‌های زرد برگه «ورودی» را پر کنید (اطلاعات شرکت و صورت‌های مالی سه دوره). مبالغ به میلیارد ریال است.",
 "۲. برگه «حاکمیت_شرکتی» را با بله، خیر یا موضوعیت ندارد پاسخ دهید و وضعیت مدارک را در برگه «مدارک_پرونده» تعیین کنید.",
 "۳. نتیجه هر بازار در «داشبورد» و جزئیات هر شرط با فاصله تا آستانه در «سنجش_بازارها» آمده است.",
 "۴. بازار هدف را در برگه «ورودی» انتخاب کنید تا «نقشه_راه» اقدامات لازم برای همان بازار را مشخص کند.",
 "",
 "معنای وضعیت‌ها",
 *[f"{a}: {b}" for a, b in GUIDE_ST],
 "",
 "منطق نتیجه هر بازار",
 *[f"{a}: {b}" for a, b in GUIDE_V],
 GUIDE_NOTE,
 "",
 "محدودیت‌ها",
 "نسخه: " + VERSION,
 "این ابزار ارزیابی مقدماتی است و جایگزین نظر هیئت پذیرش، مشاور پذیرش یا مشاور حقوقی نیست. نسخه و تاریخ هر مقرره در برگه «منابع» آمده است؛ پیش از استفاده رسمی، آخرین اصلاحیه را بررسی کنید.",
 "طبق دستورالعمل پذیرش بورس تهران، ارزیابی وضعیت مالی، عملکرد و جریان‌های نقدی بر مبنای صورت‌های مالی شرکت اصلی و تلفیقی گروه است؛ برای گروه‌ها ارقام تلفیقی را نیز بسنجید.",
 "مدت زمان اقدامات اصلاحی در نقشه راه پیش‌بینی نشده است؛ فقط مهلت‌هایی آمده که خود دستورالعمل تعیین کرده است.",
]
for i, t in enumerate(guide, 4):
    c = g.cell(i, 1, t); c.alignment = WR
    c.font = fnt(bold=t in ("روش کار", "معنای وضعیت‌ها", "منطق نتیجه هر بازار", "محدودیت‌ها"), size=11 if t in ("روش کار","معنای وضعیت‌ها","منطق نتیجه هر بازار","محدودیت‌ها") else 10)

# ---------------- inputs
wi = sheet("ورودی", [14, 62, 30, 14, 34])
title(wi, "ورودی‌ها", "فقط خانه‌های زرد را تکمیل کنید. مبالغ به میلیارد ریال. ستون اول نام تعریف‌شده هر خانه است.")
header(wi, 3, ["نام", "شرح", "مقدار", "واحد", "راهنما"])
TARGETS = ["همه بازارها"] + [m[1] for m in MKT]
r = 4
for n, lab, kind, opt, smp, hlp in INFO:
    cell(wi, r, 1, n, color="808080"); cell(wi, r, 2, lab)
    v = smp if SAMPLE else (None if n != "x_target" else "همه بازارها")
    if n == "x_name" and not SAMPLE: v = None
    c = cell(wi, r, 3, v, fill=YEL, align=CEN, color="0000FF")
    if kind == "num": c.number_format = NUM; cell(wi, r, 4, opt, align=CEN)
    elif kind == "pct": c.number_format = PCT; cell(wi, r, 4, opt, align=CEN)
    else: cell(wi, r, 4, "", align=CEN)
    if kind == "list": dv_list(wi, TARGETS if n == "x_target" else opt, f"C{r}")
    cell(wi, r, 5, hlp, color="595959")
    dname(n, wi, c); r += 1
r += 1
cell(wi, r, 2, "صورت‌های مالی (میلیارد ریال)", bold=True, fill=SUB)
for j, p in enumerate(PERIODS):
    cell(wi, r, 3 + j, p, bold=True, fill=SUB, align=CEN)
wi.column_dimensions["D"].width = 18; wi.column_dimensions["E"].width = 34
r += 1
for base, lab, kind, opt, smp in FSQ:
    cell(wi, r, 1, "x_" + base + "*", color="808080"); cell(wi, r, 2, lab)
    for j in range(3):
        c = cell(wi, r, 3 + j, smp[j] if SAMPLE else None, fill=YEL, align=CEN, color="0000FF")
        dv_list(wi, opt, c.coordinate); dname(f"x_{base}{j}", wi, c)
    r += 1
for base, lab, smp in FS:
    cell(wi, r, 1, "x_" + base + "*", color="808080"); cell(wi, r, 2, lab)
    for j in range(3):
        c = cell(wi, r, 3 + j, smp[j] if SAMPLE else None, fmt=NUM, fill=YEL, align=CEN, color="0000FF")
        dname(f"x_{base}{j}", wi, c)
    r += 1
cell(wi, r + 1, 2, "نمونه پرشده با داده فرضی «شرکت نمونه تولیدی الف» است و داده واقعی هیچ شرکتی نیست." if SAMPLE else "برای دیدن قالب پرشده، فایل نمونه را ببینید.", color="808080")

# ---------------- derived
wd = sheet("محاسبات", [14, 70, 20])
title(wd, "شاخص‌های محاسبه‌شده", "این برگه خودکار است و نیاز به ورود داده ندارد.")
header(wd, 3, ["نام", "شاخص", "مقدار"])
for i, (n, lab, ex, fmt) in enumerate(DER, 4):
    cell(wd, i, 1, n, color="808080"); cell(wd, i, 2, lab)
    c = cell(wd, i, 3, "=" + ex, fmt=FMT.get(fmt), align=CEN); dname(n, wd, c)

# ---------------- criteria
ws = sheet("سنجش_بازارها", [7, 30, 24, 54, 16, 20, 14, 16, 46, 8, 54, 20])
title(ws, "سنجش شرایط پذیرش در هر بازار", "وضعیت و فاصله تا آستانه برای هر شرط؛ فاصله فقط برای شرط احرازنشده نمایش داده می‌شود.")
header(ws, 3, ["کد", "بازار", "شرط", "الزام مقرراتی", "مقدار شرکت", "وضعیت", "فاصله تا شرط", "مهلت رفع", "مرجع", "اقدام", "حکم مقررات", "مبنای حکم"])
first = 4
for i, c in enumerate(CRIT, first):
    cell(ws, i, 1, c["id"], align=CEN); cell(ws, i, 2, MNAME[c["mk"]]); cell(ws, i, 3, c["name"], bold=True); cell(ws, i, 4, c["req"])
    fm = FMT[c["fmt"]] if c["fmt"] != "txt" else None
    cell(ws, i, 5, "—" if c["val"] == "—" else "=" + c["val"], fmt=fm, align=CEN)
    conds = [f'{n}=""' for n in c["need"]] + ([c["miss"]] if c["miss"] else [])
    bad = f'"{CLS[c["cls"]]}"'
    if c["alt"]: bad = f'IF({c["alt"][0]},"{CLS[c["alt"][1]]}",{bad})'
    st = f'IF({c["ok"]},"احراز",IF({c["jdg"]},"{ST_JDG}",{bad}))'
    if conds: st = f'IF(OR({",".join(conds)}),"اطلاعات ناقص",{st})'
    cell(ws, i, 6, "=" + st, align=CEN, bold=True)
    cell(ws, i, 7, f'=IF(OR(F{i}="{ST_COND}",F{i}="{ST_PRE}",F{i}="{ST_BAR}"),{c["dist"]},"")' if c["dist"] else "", fmt=fm, align=CEN)
    dlx = f'"{c["dl"]}"'
    if c["alt"]: dlx = f'IF(F{i}="{CLS[c["alt"][1]]}","{DLINE[c["alt"][1]]}",{dlx})'
    cell(ws, i, 8, f'=IF(F{i}="{ST_OK}","",{dlx})', align=CEN)
    assert max(len(c["note"]), len(c["jnote"])) <= 250, c["id"]
    cell(ws, i, 11, f'=IF(OR(F{i}="{ST_OK}",F{i}="{ST_NA}"),"",IF(F{i}="{ST_JDG}","{c["jnote"]}","{c["note"]}"))')
    cell(ws, i, 12, f'=IF(F{i}="{ST_COND}","{BASIS[c["basis"]]}","")', align=CEN)
    cell(ws, i, 10, c["act"], align=CEN); cell(ws, i, 9, c["ref"], color="595959")
last = first + len(CRIT) - 1
ws.auto_filter.ref = f"A3:L{last}"
GAPG = "نیازمند اصلاح"
def stcf(wsx, rng):
    for txt, col in [(ST_BAR, "F8CBAD"), (ST_PRE, "FFD9B0"), (ST_COND, "CFE0F7"), (ST_OK, "C6EFCE"), (ST_JDG, "FFE699"), (ST_NA, "D9D9D9"), (GAPG, "FFD9B0")]:
        wsx.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=[f'"{txt}"'], fill=PatternFill("solid", fgColor=col)))
stcf(ws, f"F{first}:F{last}")
S = "'سنجش_بازارها'"
RM, RS, RG, RA = f"{S}!$B${first}:$B${last}", f"{S}!$F${first}:$F${last}", f"{S}!$H${first}:$H${last}", f"{S}!$J${first}:$J${last}"

# ---------------- governance
wg = sheet("حاکمیت_شرکتی", [7, 80, 22, 16, 16, 8])
title(wg, "چک‌لیست حاکمیت شرکتی", "مبنا: " + CGD + ". رعایت اصول حاکمیت شرکتی شرط تداوم پذیرش است (ماده ۳۵ دستورالعمل پذیرش بورس) و مانع پذیرش به شمار نیامده است.")
header(wg, 3, ["کد", "الزام", "مرجع", "پاسخ", "وضعیت", "اقدام"])
for i, (gid, item, ref, act, smp) in enumerate(GOV, 4):
    cell(wg, i, 1, gid, align=CEN); cell(wg, i, 2, item); cell(wg, i, 3, ref, color="595959")
    c = cell(wg, i, 4, smp if SAMPLE else None, fill=YEL, align=CEN, color="0000FF")
    cell(wg, i, 5, f'=IF(D{i}="بله","احراز",IF(D{i}="خیر","{GAPG}",IF(D{i}="موضوعیت ندارد","موضوعیت ندارد","اطلاعات ناقص")))', align=CEN, bold=True)
    cell(wg, i, 6, act, align=CEN)
gl = 3 + len(GOV)
dv_list(wg, ["بله", "خیر", "موضوعیت ندارد"], f"D4:D{gl}")
stcf(wg, f"E4:E{gl}")
cell(wg, gl + 2, 2, "درصد رعایت (بله تقسیم بر بله و خیر)", bold=True)
c = cell(wg, gl + 2, 4, f'=IF(COUNTIF(D4:D{gl},"بله")+COUNTIF(D4:D{gl},"خیر")=0,"",COUNTIF(D4:D{gl},"بله")/(COUNTIF(D4:D{gl},"بله")+COUNTIF(D4:D{gl},"خیر")))', fmt=PCT, align=CEN, bold=True)
dname("x_govpct", wg, c)
c = cell(wg, gl + 3, 4, f'=COUNTIF(D4:D{gl},"خیر")', align=CEN); cell(wg, gl + 3, 2, "تعداد شکاف‌ها"); dname("x_govgap", wg, c)
c = cell(wg, gl + 4, 4, f'=COUNTBLANK(D4:D{gl})', align=CEN); cell(wg, gl + 4, 2, "بی‌پاسخ"); dname("x_govna", wg, c)
GA, GD = f"'حاکمیت_شرکتی'!$F$4:$F${gl}", f"'حاکمیت_شرکتی'!$D$4:$D${gl}"

# ---------------- docs
wo = sheet("مدارک_پرونده", [6, 80, 18, 26])
title(wo, "مدارک پرونده پذیرش", "مبنا: " + TSE + "، ماده ۲۵. فرابورس فهرست مشابهی دارد.")
header(wo, 3, ["ردیف", "مدرک", "وضعیت", "مسئول"])
for i, (item, smp) in enumerate(DOCS, 4):
    cell(wo, i, 1, i - 3, align=CEN); cell(wo, i, 2, item)
    cell(wo, i, 3, smp if SAMPLE else None, fill=YEL, align=CEN, color="0000FF"); cell(wo, i, 4, None, fill=YEL)
dl = 3 + len(DOCS)
dv_list(wo, DOCST, f"C4:C{dl}")
for txt, col in [("آماده", "C6EFCE"), ("در دست تهیه", "FFE699"), ("ندارد", "F8CBAD")]:
    wo.conditional_formatting.add(f"C4:C{dl}", CellIsRule(operator="equal", formula=[f'"{txt}"'], fill=PatternFill("solid", fgColor=col)))
cell(wo, dl + 2, 2, "درصد آمادگی مدارک (آماده تقسیم بر مدارک موضوعیت‌دار)", bold=True)
c = cell(wo, dl + 2, 3, f'=IF(COUNTA(C4:C{dl})-COUNTIF(C4:C{dl},"موضوعیت ندارد")=0,"",COUNTIF(C4:C{dl},"آماده")/(COUNTA(C4:C{dl})-COUNTIF(C4:C{dl},"موضوعیت ندارد")))', fmt=PCT, align=CEN, bold=True)
dname("x_docpct", wo, c)
c = cell(wo, dl + 3, 3, f'=COUNTBLANK(C4:C{dl})', align=CEN); cell(wo, dl + 3, 2, "بدون وضعیت"); dname("x_docna", wo, c)

# ---------------- roadmap
wr = sheet("نقشه_راه", [28, 7, 40, 70, 26, 10, 44, 16, 18, 10])
title(wr, "نقشه راه مرحله‌ای", "وضعیت بر اساس بازار هدف انتخاب‌شده در برگه ورودی و پاسخ‌های حاکمیت شرکتی و مدارک محاسبه می‌شود. مدت اقدامات پیش‌بینی نشده است.")
header(wr, 3, ["مرحله", "کد", "اقدام", "شرح", "مسئول", "پیش‌نیاز", "مرجع", "وضعیت", "مهلت", "شرط مرتبط"])
TG = 'IF(x_target="همه بازارها","*",x_target)'
for i, (aid, ph, t, d, o, pre, ref) in enumerate(ACT, 4):
    cell(wr, i, 1, PH[ph]); cell(wr, i, 2, aid, align=CEN); cell(wr, i, 3, t, bold=True); cell(wr, i, 4, d); cell(wr, i, 5, o); cell(wr, i, 6, pre, align=CEN); cell(wr, i, 7, ref, color="595959")
    cnt = "+".join(f'COUNTIFS({RM},{TG},{RA},"{aid}",{RS},"{s}")' for s in STATUS[1:])
    dcnt = lambda d: f'COUNTIFS({RM},{TG},{RA},"{aid}",{RG},"{d}")'
    gcnt = f'COUNTIFS({GA},"{aid}",{GD},"خیر")'
    if aid in ALWAYS and aid != "A20":
        f = '"مرحله اجرایی"' if ph == 6 else '"لازم"'
        if aid == "A10": f = '"لازم"'
        cntf = "0"
    else:
        tot = f"{cnt}+{gcnt}"
        if aid == "A23": tot = 'IF(x_docpct="",1,IF(x_docpct<1,1,0))'
        f = f'IF({tot}>0,"لازم","فعلاً لازم نیست")'
        cntf = tot
    if aid == "A20": f = '"لازم"'
    cell(wr, i, 8, "=" + f, align=CEN, bold=True)
    if ph == 6: dlx = '"—"'
    elif aid in PRE_ALWAYS: dlx = f'IF(H{i}="لازم","{DL_REQ}","")'
    else: dlx = f'IF(H{i}<>"لازم","",IF({dcnt(DL_A)}>0,"{DL_A}",IF({dcnt(DL_L)}>0,"{DL_L}",IF({dcnt(DL_O)}>0,"{DL_O}","{DL_G}"))))'
    cell(wr, i, 9, "=" + dlx, align=CEN)
    cell(wr, i, 10, "=" + (cnt + "+" + gcnt if aid not in ("A23",) else "0"), align=CEN)
rl = 3 + len(ACT)
for txt, col in [("لازم", "FFE699"), ("فعلاً لازم نیست", "C6EFCE"), ("مرحله اجرایی", "DDEBF7")]:
    wr.conditional_formatting.add(f"H4:H{rl}", CellIsRule(operator="equal", formula=[f'"{txt}"'], fill=PatternFill("solid", fgColor=col)))
for txt, col in [(DL_A, "FFD9B0"), (DL_REQ, "FFD9B0"), (DL_L, "CFE0F7"), (DL_O, "CFE0F7"), (DL_G, "D9D9D9")]:
    wr.conditional_formatting.add(f"I4:I{rl}", CellIsRule(operator="equal", formula=[f'"{txt}"'], fill=PatternFill("solid", fgColor=col)))
wr.auto_filter.ref = f"A3:J{rl}"

# ---------------- dashboard
wb_ = sheet("داشبورد", [40, 36, 12, 14, 16, 16, 12, 12])
title(wb_, "داشبورد آمادگی پذیرش", None)
wb_["A2"] = '="شرکت: "&IF(x_name="","—",x_name)'; wb_["A2"].font = fnt(bold=True, size=12)
header(wb_, 4, ["بازار", "نتیجه", ST_BAR, ST_PRE, "شرط هیئت تا پیش از درج", "شرط هیئت تا پیش از عرضه", "قضاوت هیئت", "داده ناقص"])
wb_.freeze_panes = None
for i, (mk, mn) in enumerate(MKT, 5):
    cell(wb_, i, 1, mn, bold=True)
    n = lambda st, d=None: f'=COUNTIFS({RM},$A{i},{RS},"{st}"' + (f',{RG},"{d}")' if d else ")")
    for j, f in enumerate([n(ST_BAR), n(ST_PRE), n(ST_COND, DL_L), n(ST_COND, DL_O), n(ST_JDG), n(ST_NA)], 3):
        cell(wb_, i, j, f, align=CEN)
    cell(wb_, i, 2, f'=IF(C{i}>0,"{V_BAR}",IF(H{i}>0,"{V_NA}",IF(D{i}>0,"{V_PRE}",IF(E{i}+F{i}>0,"{V_COND}","{V_OK}"))))', align=CEN, bold=True)
ml = 4 + len(MKT)
for txt, col in [(V_BAR, "F8CBAD"), (V_PRE, "FFD9B0"), (V_COND, "CFE0F7"), (V_OK, "C6EFCE"), (V_NA, "D9D9D9")]:
    wb_.conditional_formatting.add(f"B5:B{ml}", CellIsRule(operator="equal", formula=[f'"{txt}"'], fill=PatternFill("solid", fgColor=col)))
r = ml + 2
cell(wb_, r, 1, "شاخص‌های کلیدی", bold=True, fill=SUB); cell(wb_, r, 2, "مقدار", bold=True, fill=SUB, align=CEN); r += 1
KPI = [("سرمایه ثبت‌شده (میلیارد ریال)", "x_capital", NUM), ("ارزش بازار (میلیارد ریال)", "x_mv", NUM), ("ارزش بازار (همت)", "x_hamt", "#,##0.00"),
       ("درصد شناور آزاد", "x_float", PCT), ("ارزش شناور آزاد (میلیارد ریال)", "x_fv", NUM), ("نسبت حقوق مالکانه به دارایی", "x_eqr", PCT),
       ("دوره‌های سودآور متوالی", "x_streak", "0"), ("جمع جریان نقد عملیاتی سه دوره", "x_cfo3", NUM), ("کنترل تراز (باید صفر باشد)", "x_bschk", NUM),
       ("درصد رعایت حاکمیت شرکتی", "x_govpct", PCT), ("تعداد شکاف حاکمیت شرکتی", "x_govgap", "0"), ("درصد آمادگی مدارک", "x_docpct", PCT)]
for lab, n, fm in KPI:
    cell(wb_, r, 1, lab); cell(wb_, r, 2, "=" + n, fmt=fm, align=CEN); r += 1
wb_.conditional_formatting.add(f"B{r-4}", FormulaRule(formula=[f"ABS(B{r-4})>0.5"], fill=PatternFill("solid", fgColor="F8CBAD")))
r += 1
cell(wb_, r, 1, "بازار هدف نقشه راه", bold=True); cell(wb_, r, 2, "=x_target", align=CEN); r += 1
cell(wb_, r, 1, "تعداد اقدامات لازم در نقشه راه", bold=True); cell(wb_, r, 2, f"=COUNTIF('نقشه_راه'!H4:H{rl},\"لازم\")", align=CEN)
wb.move_sheet("داشبورد", offset=-(len(wb.sheetnames) - 2))

# ---------------- sources
wsrc = sheet("منابع", [52, 30, 70])
title(wsrc, "منابع و وضعیت به‌روزرسانی", "آستانه‌ها فقط از متن مقررات رسمی است. پیش از استفاده رسمی، آخرین اصلاحیه را در تارنمای سازمان بورس و بورس‌ها بررسی کنید.")
header(wsrc, 3, ["مقرره", "نسخه مبنا", "وضعیت تطبیق"])
for i, (a, b, c_) in enumerate(SRC, 4):
    cell(wsrc, i, 1, a); cell(wsrc, i, 2, b); cell(wsrc, i, 3, c_)

for w in wb.worksheets:
    w.sheet_properties.tabColor = {"داشبورد": "1F3864", "ورودی": "FFC000"}.get(w.title, "8EA9DB")
    for row in w.iter_rows():
        for c in row:
            if c.font and c.font.name != F:
                c.font = Font(name=F, size=c.font.size or 10, bold=c.font.bold, color=c.font.color)
wb.active = 1
wb.save(OUT)
print("ok", OUT, len(CRIT))
