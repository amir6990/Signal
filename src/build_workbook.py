# -*- coding: utf-8 -*-
"""
build_workbook.py — سازنده فایل «سیستم سیگنال‌دهی بازار سرمایه ایران».

اجرا:  python3 src/build_workbook.py [مسیر_خروجی.xlsx]

این اسکریپت کل فایل اکسل را از صفر می‌سازد؛ یعنی ساختار فایل نسخه‌بندی‌شده و
قابل بازتولید است. برای تغییر ساختار، این فایل را ویرایش و دوباره اجرا کنید.
"""
import sys
import os
import datetime

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter, column_index_from_string
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.formatting.rule import CellIsRule, FormulaRule, ColorScaleRule, DataBarRule
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.comments import Comment

import common as K
from common import (FONT, hdr, title_block, widths, style_data, note, jalali_str,
                    F_INT, F_PRICE, F_PCT, F_PCT2, F_NUM1, F_NUM2, F_X, F_DATE,
                    F_MRIAL, F_BRIAL, BORDER)
import sample_data as SD

BUILD_DATE = datetime.date(2026, 9, 5)
DEMO_BANNER = ("⚠️ داده‌های این فایل نمونه (DEMO) و ساختگی‌اند — واقعی نیستند. "
               "برای استفاده واقعی با scripts/tse_updater.py از tsetmc جایگزین کنید.")

DEFINED = {}          # name -> "Sheet!$C$5"


def dn(name, sheet, cell):
    DEFINED[name] = "%s!%s" % (sheet, cell)
    return name


# =====================================================================
# 1) Settings
# =====================================================================
SETTINGS_ROWS = [
    ("S", "۱) پارامترهای میانگین متحرک و نوسان", None, None, None),
    ("P", "دوره میانگین متحرک کوتاه", 20, "MA_SHORT", "روزهای معاملاتی"),
    ("P", "دوره میانگین متحرک میان‌مدت", 50, "MA_MED", "ستون فقرات تشخیص روند میان‌مدت"),
    ("P", "دوره میانگین متحرک بلند ۱", 100, "MA_LONG1", ""),
    ("P", "دوره میانگین متحرک بلند ۲", 200, "MA_LONG2", "مرز روند بلندمدت"),
    ("P", "دوره ATR", 14, "ATR_PER", "برای حد ضرر و نرمال‌سازی نوسان"),
    ("P", "ضریب حد ضرر بر مبنای ATR", 2.0, "ATR_STOP_MULT", "حد ضرر = قیمت − ضریب × ATR"),
    ("B", None, None, None, None),
    ("S", "۲) آستانه‌های حجم معاملات (نسبت به میانگین ۲۰ روزه)", None, None, None),
    ("P", "حجم مشکوک — بسیار بالا", 2.0, "VOL_HIGH", "≥ ۲ برابر میانگین ۲۰ روزه"),
    ("P", "حجم بالاتر از عادی", 1.3, "VOL_MOD", ""),
    ("P", "حجم خشک (بی‌رمقی)", 0.6, "VOL_DRY", "سیگنال را تضعیف می‌کند"),
    ("B", None, None, None, None),
    ("S", "۳) آستانه‌های پول هوشمند (حقیقی)", None, None, None),
    ("P", "نسبت قدرت خریدار — قوی", 1.50, "SM_STRONG", "سرانه خرید حقیقی ÷ سرانه فروش حقیقی"),
    ("P", "نسبت قدرت خریدار — متوسط", 1.15, "SM_MOD", ""),
    ("P", "نسبت قدرت فروشنده — متوسط", 0.85, "SM_WEAK", ""),
    ("P", "نسبت قدرت فروشنده — قوی", 0.65, "SM_BAD", ""),
    ("P", "خالص ورود پول حقیقی قوی (٪ ارزش معاملات)", 0.20, "NF_STRONG", "نرمال‌شده، نه ریال خام"),
    ("P", "خالص ورود پول حقیقی متوسط (٪ ارزش معاملات)", 0.05, "NF_MOD", ""),
    ("B", None, None, None, None),
    ("S", "۴) وزن معیارها — جمع باید دقیقاً ۱۰۰٪ شود", None, None, None),
    ("P", "وزن روند قیمتی سهم", 0.25, "W_TREND", ""),
    ("P", "وزن جریان پول هوشمند", 0.25, "W_SMART", ""),
    ("P", "وزن وضعیت میانگین‌های متحرک", 0.15, "W_MA", ""),
    ("P", "وزن حجم معاملات", 0.20, "W_VOL", ""),
    ("P", "وزن روند کل بازار (شاخص)", 0.15, "W_MARKET", ""),
    ("P", "وزن لایه زمانی (Hurst/Gann/Fib/Elliott)", 0.15, "W_TIME", "فعال — چرخه‌های هرست/گن/الیوت"),
    ("F", "جمع وزن‌ها", None, "W_SUM", "باید ۱۰۰٪ باشد"),
    ("B", None, None, None, None),
    ("S", "۵) آستانه سیگنال (امتیاز کل از −۱۰ تا +۱۰)", None, None, None),
    ("P", "حد «خرید قوی» (≥)", 4.0, "TH_SBUY", ""),
    ("P", "حد «خرید» (≥)", 2.0, "TH_BUY", ""),
    ("P", "حد «فروش» (≤)", -2.0, "TH_SELL", ""),
    ("P", "حد «فروش قوی» (≤)", -4.0, "TH_SSELL", ""),
    ("B", None, None, None, None),
    ("S", "۶) پارامترهای بخش آپشن", None, None, None),
    ("P", "نرخ بدون ریسک سالانه", 0.30, "OPT_RF", "برای قیمت‌گذاری بلک-شولز"),
    ("P", "نوسان فرضی سالانه دارایی پایه", 0.55, "OPT_VOL", "مبنای مقایسه گران/ارزان بودن قرارداد"),
    ("P", "حداقل روز تا سررسید", 7, "OPT_MIN_DTE", "کمتر از این، سیگنال معتبر نیست"),
    ("P", "حداقل حجم معاملات روزانه قرارداد", 100, "OPT_MIN_VOL", "فیلتر نقدشوندگی"),
    ("P", "بازه ATM (± نسبت به قیمت اعمال)", 0.03, "OPT_ATM_BAND", ""),
    ("P", "تعداد روز معاملاتی در سال", 245, "TRADING_DAYS_Y", ""),
    ("B", None, None, None, None),
    ("S", "۷) لایه زمانی — چرخه‌های اسمی", None, None, None),
    ("P", "چرخه اسمی ۱ (روز معاملاتی)", 20, "CYC_1", "مدل چرخه‌های اسمی هرست"),
    ("P", "چرخه اسمی ۲", 40, "CYC_2", ""),
    ("P", "چرخه اسمی ۳ (چرخه اصلی)", 80, "CYC_3", ""),
    ("P", "چرخه اسمی ۴", 160, "CYC_4", ""),
    ("P", "پنجره تحمل زمانی (± روز)", 3, "TIME_TOL", "برای تطبیق تاریخ‌های Gann/Fibonacci"),
    ("B", None, None, None, None),
    ("S", "۹) وزن سیگنال دارایی‌های تک‌سری (طلا، سکه، دلار، تتر)", None, None, None),
    ("P", "وزن روند", 0.35, "AW_TREND", "قیمت نسبت به سه میانگین متحرک"),
    ("P", "وزن مومنتوم", 0.25, "AW_MOM", "بازده ۵ و ۲۰ و ۶۰ روزه"),
    ("P", "وزن نوسان", 0.15, "AW_VOL", "نوسان جاری نسبت به میانه تاریخی"),
    ("P", "وزن ارزش‌گذاری", 0.25, "AW_VAL", "صدک تاریخی حباب یا پریمیوم"),
    ("F", "جمع وزن‌های دارایی", None, "AW_SUM", "بر همین تقسیم می‌شود"),
    ("B", None, None, None, None),
    ("S", "۸) سایر", None, None, None),
    ("P", "پنجره ساختار روند کوتاه (سقف/کف)", 20, "STRUCT_S", "برای تشخیص Higher High / Lower Low"),
    ("P", "پنجره ساختار روند بلند (سقف/کف)", 60, "STRUCT_L", "روند میان‌مدت"),
    ("P", "دامنه نوسان روزانه بازار", 0.07, "PRICE_BAND", "⚠️ مقدار جاری را تأیید کنید"),
    ("P", "حداقل ارزش معاملات روزانه معتبر (میلیارد ریال)", 50, "MIN_LIQ_B", "زیر این حد، سیگنال «کم‌اعتبار» علامت می‌خورد"),
]


# قالب عددی هر پارامتر — صریح، نه حدس‌زده (نسبت‌ها با "x" و درصدها با "%")
_PCT_NAMES = {"W_TREND", "W_SMART", "W_MA", "W_VOL", "W_MARKET", "W_TIME",
              "NF_STRONG", "NF_MOD", "OPT_RF", "OPT_VOL", "OPT_ATM_BAND", "PRICE_BAND"}
_RATIO_NAMES = {"VOL_HIGH", "VOL_MOD", "VOL_DRY", "SM_STRONG", "SM_MOD", "SM_WEAK",
                "SM_BAD", "ATR_STOP_MULT"}


def _settings_fmt(name, val):
    if name in _PCT_NAMES:
        return F_PCT
    if name in _RATIO_NAMES:
        return F_X
    if isinstance(val, float):
        return F_NUM2
    return F_INT


def build_settings(wb, sections=None):
    """sections: پیشوند بخش‌های موردنیاز، مثل ("۱)", "۲)"). None = همه.

    هر فایل فقط پارامترهای خودش را می‌گیرد؛ پارامتری که هیچ فرمولی در آن فایل
    نمی‌خواندش، فقط سردرگمی می‌سازد.
    """
    ws = wb.create_sheet("Settings")
    ws.sheet_view.rightToLeft = True
    title_block(ws, "تنظیمات و پارامترهای سیستم",
                "هر عدد آبی‌رنگ قابل تغییر است؛ همه فرمول‌های فایل از همین سلول‌ها می‌خوانند.", 5)
    widths(ws, [3, 46, 14, 46, 3])
    r = 4
    wsum_row = None
    awsum_row = None
    keep = True
    for kind, label, val, name, desc in SETTINGS_ROWS:
        if kind == "S" and sections is not None:
            keep = any(str(label).startswith(pfx) for pfx in sections)
        if kind == "B":
            if keep:
                r += 1
            continue
        if not keep:
            continue
        if kind == "S":
            ws.cell(row=r, column=2, value=label)
            for c in (2, 3, 4):
                cell = ws.cell(row=r, column=c)
                cell.fill = PatternFill("solid", fgColor=K.C_SECTION_BG)
                cell.font = Font(name=FONT, bold=True, size=10, color="FFFFFF")
                cell.alignment = Alignment(horizontal="right", vertical="center")
            ws.row_dimensions[r].height = 20
            r += 1
            continue
        ws.cell(row=r, column=2, value=label).font = Font(name=FONT, size=9)
        ws.cell(row=r, column=2).alignment = Alignment(horizontal="right", vertical="center")
        c = ws.cell(row=r, column=3)
        if kind == "F":
            c.value = None      # پر می‌شود بعد از حلقه
            if name == "AW_SUM":
                awsum_row = r
            else:
                wsum_row = r
        else:
            c.value = val
            c.font = Font(name=FONT, size=10, bold=True, color=K.C_BLUE_INPUT)
            c.fill = PatternFill("solid", fgColor=K.C_INPUT_BG)
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = BORDER
        c.number_format = _settings_fmt(name, val)
        ws.cell(row=r, column=4, value=desc).font = Font(name=FONT, size=8, italic=True, color=K.C_NOTE)
        ws.cell(row=r, column=4).alignment = Alignment(horizontal="right", vertical="center")
        if name:
            dn(name, "Settings", "$C$%d" % r)
        r += 1

    # جمع وزن‌های دارایی
    if awsum_row is not None and "AW_TREND" in DEFINED:
        a_first = int(DEFINED["AW_TREND"].split("$")[-1])
        a_last = int(DEFINED["AW_VAL"].split("$")[-1])
        c = ws.cell(row=awsum_row, column=3, value="=SUM(C%d:C%d)" % (a_first, a_last))
        c.number_format = F_PCT
        c.font = Font(name=FONT, size=10, bold=True)
        c.border = BORDER
        dn("AW_SUM", "Settings", "$C$%d" % awsum_row)
        ws.cell(row=awsum_row, column=4,
                value='=IF(ROUND(C%d,6)=1,"✔ وزن‌ها معتبر است",'
                      '"⚠️ مجموع وزن‌ها ۱۰۰٪ نیست: " & ROUND(C%d,4)*100 & "%")' % (awsum_row, awsum_row))

    # جمع وزن‌های اصلی
    if wsum_row is not None and "W_TREND" in DEFINED:
        w_first = int(DEFINED["W_TREND"].split("$")[-1])
        w_last = int(DEFINED["W_TIME"].split("$")[-1])
        c = ws.cell(row=wsum_row, column=3, value="=SUM(C%d:C%d)" % (w_first, w_last))
        c.number_format = F_PCT
        c.font = Font(name=FONT, size=10, bold=True)
        c.border = BORDER
        dn("W_SUM", "Settings", "$C$%d" % wsum_row)
        ws.cell(row=wsum_row, column=4,
                value='=IF(ROUND(C%d,6)=1,"✔ وزن‌ها معتبر است",'
                      '"⚠️ مجموع وزن‌ها ۱۰۰٪ نیست: " & ROUND(C%d,4)*100 & "%")' % (wsum_row, wsum_row))
