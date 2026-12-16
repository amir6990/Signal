# اسکنر استراتژی آپشن و شاخص‌های روزانهٔ آپشن

این بخش دو کار می‌کند:

1. **اسکنر استراتژی** در دیده‌بان بازار (`#/opt/scan`): هشت استراتژی روی همهٔ نمادهای پایه، با قیمت قابل اجرا و کارمزد.
2. **شاخص‌های روزانهٔ آپشن** برای مدل‌ها (`market/data/optfeat.json`): یک ردیف برای هر نماد پایه در هر جلسه.

کد: `market/optstrat.js` (موتور، بدون DOM و شبکه)، `market/options.js` (صفحه)، `scripts/market/optfeat.mjs` (آرشیو)،
`.github/workflows/opt-features.yml` (اجرای روزانه بعد از بسته شدن بازار)، آزمون: `tests/market/test_optstrat.mjs`.

## مبنا

تعریف شاخص‌ها از صفحهٔ استراتژی‌های کهکشان (kahkeshan.app، ساخت رامند) گرفته شده تا بشود ردیف‌به‌ردیف مقایسه کرد.
مدل کارمزد و فرمول‌ها روی اعداد خود کهکشان در ۲۵ آذر ۱۴۰۵ بازتولید شد (هفت قیمت سربه‌سر از هفت، بیشترین سود و بازده ماهانه).

## کارمزدها

| پارامتر | مقدار | منبع |
|---|---|---|
| خرید سهم پایه | ۰٫۳۷۱۲٪ | برازش روی ردیف‌های کهکشان |
| کارمزد اعمال (هر طرف، روی قیمت اعمال) | ۰٫۰۵٪ | برازش روی ردیف‌های کهکشان |
| مالیات تحویل سهم در اعمال (روی قیمت اعمال) | ۰٫۵٪ (صندوق: صفر) | برازش روی ردیف‌های کهکشان |
| خرید یا فروش هر پای اختیار | ۰٫۱۰۳٪ | **فرض، تأییدنشده** — با جدول کارمزد کارگزار جایگزین شود |

## فرمول‌ها (هر سهم، در سررسید، اعمال اروپایی)

- خرید سهم: `A = قیمت سهم × (۱ + کارمزد خرید)`؛ خرید اختیار: `بهترین فروش × (۱ + کارمزد)`؛ فروش اختیار: `بهترین خرید × (۱ − کارمزد)`.
- **پوشش‌دار:** هزینه = `A − پرمیوم`؛ بیشترین سود = `K × (۱ − ۰٫۵۵٪) − هزینه`؛ سربه‌سر = `هزینه + ۰٫۵۵٪ × K`؛ پوشش ریسک = `پرمیوم ÷ A`.
- **اسپرد صعودی:** بدهی = `خرید K1 − فروش K2`؛ بیشترین سود = `(K2 − K1) − بدهی − ۰٫۰۵٪ × K1 − ۰٫۵۵٪ × K2`؛ بیشترین زیان = بدهی.
- **اسپرد نزولی:** خرید اختیار فروش K2 و فروش K1؛ بیشترین سود = `(K2 − K1) − بدهی − ۰٫۵۵٪ × K2 − ۰٫۰۵٪ × K1`.
- **کانورژن:** هزینه = `A + خرید فروش − فروش خرید`؛ ارزش در سررسید = `K × (۱ − ۰٫۵۵٪)` در هر قیمتی.
- **خرید اختیار خرید / فروش، بیمه، استرادل:** سربه‌سر و حرکت لازم پایه، با همان کارمزدها.
- بازده سالانه = `(۱ + r)^(۳۶۵ ÷ روز) − ۱`؛ بازده ماهانه = `(۱ + r)^(۳۰ ÷ روز) − ۱`.

## تفاوت‌های عمدی با کهکشان

1. **قیمت قابل اجرا:** پای خرید با بهترین قیمت فروش و پای فروش با بهترین قیمت خرید. قیمت‌هایی که کهکشان برای پاها به کار می‌برد با بهترین سفارش‌های نمایش‌داده‌شده نمی‌خواند و بازتولید نشد.
2. **حذف ردیف بی‌طرف مقابل:** کهکشان کانورژن‌هایی را که اختیار فروششان فروشنده نداشت (قیمت صفر) سودده نشان می‌داد؛ در ۲۵ آذر فقط ۱۵۰ از ۶۴۷ ردیف کانورژن روی هر سه پا قیمت معتبر داشت.
3. **حجم قابل معامله:** هر ردیف تعداد قراردادی را نشان می‌دهد که با همان قیمت‌ها قابل معامله است (کوچک‌ترین صف بین پاها).
4. **قیمت سهم پایه:** آخرین قیمت معامله (دیده‌بان آپشن TSETMC صف سهم پایه را ندارد).

## شاخص‌های روزانه برای مدل‌ها

برای هر نماد پایه، روی نزدیک‌ترین سررسید با دست‌کم ۷ روز: نوسان ضمنی در قیمت (میانگین خرید و فروش، با نرخ ضمنی برابری خرید و فروش همان روز)،
نوسان تاریخی ۲۰ روزه، فاصلهٔ این دو، چولگی (نوسان ضمنی فروش ۹۰٪ منهای خرید ۱۱۰٪)، نسبت موقعیت باز و ارزش معاملات فروش به خرید،
تغییر موقعیت باز، بهترین بازده کانورژن و بهترین بازده ماهانهٔ پوشش‌دار. هر شاخصی که اندازه‌گیری نشود خالی (null) است، نه صفر.

TSETMC تاریخچهٔ پیشنهادها، نوسان ضمنی و موقعیت باز اختیارها را نگه نمی‌دارد؛ پس این فایل خودش تاریخچه است و از نخستین اجرا جمع می‌شود.
**هیچ مدلی این شاخص‌ها را نمی‌خواند** تا هر کدام در آزمون پیشروندهٔ خارج از نمونه، بعد از هزینه، ارزش پیش‌بینی نشان دهد؛ همان قاعدهٔ میز اقدام.

## Scanner gate (only tested strategies are shown)

The scanner shows no untested strategy. A strategy, its chip and its rows appear only when its record in
`market/data/optledger.json` has status `passed`; while none has passed, the scanner tab is hidden and nothing is shown.

The record is a walk-forward test of the rule "take the scanner's top three rows". At each session the top rows are
booked at that moment's executable prices (`scripts/market/optledger.mjs`, run by `opt-features.yml` after each close)
and held to expiry. On the first session after an expiry each position is settled at the underlying's close on the expiry
day with `OptStrat.settle()`: legs in the money are exercised, shares are sold at the close, and every fee applies
(selling shares in the market uses an assumed 0.88%). Nothing is re-picked with hindsight.

A strategy passes only with at least 30 settled positions over at least 3 expiry dates, a positive mean return after fees
and a positive mean in at least 60% of the expiry dates. The historical part of the same test (expired contracts from
TSETMC, replayed session by session with the same rule and settlement) is added by the option walk-forward collector,
so a strategy does not wait for new expiries to be judged. Nothing else in Altis reads the record.
