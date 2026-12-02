# Directive 38 — Adaptive Historical Model Research & Selection Engine (2026-12-01)
Pre-registration: claude/directive-38-preregistration.md (written before any d38 computation; addendum A fixes the Lasso/ElasticNet/quantile hyper-parameters before they ran).
Scope chosen by the user: Phase 1 + Phase 2; retraining in a Node trainer in the repo, automatic; deep nets not in this round.

## Audit before building (what already existed)
d30 cycle library, d33 model lab (16 models + 6 ensembles per asset), d34 AMMIM (pooled families, 6 targets, walk-forward, BH, live register, demotion, rollback), d37 adaptive-edge study. Missing: one registry with ids, one selection matrix, one dashboard, queue/pause/resume, new horizons, new learner families, a trainer independent of a chat session.

## Built
- **Learners (opt-in, `ammimlab.setExt(true)`)**: Lasso, ElasticNet (coordinate descent, logistic via IRLS), linear quantile regression (check loss, IRLS) as AMMIM candidates 9–11. Default off → every d34 result unchanged.
- **Leak test** (cut at 80 % of the calendar): gold, 11,460 rows, 0 differences in all candidates incl. the 3 new ones. **Regression**: 48 old candidate cells, 0 differences with the new ones switched on. Learner unit tests: lasso zeroes noise features; q90 intercept matches theory; logit-lasso sparse.
- **js/core/research.js (Hub.research)**: read-only layer. Experiment id = hash(model, family, horizon, target, dataset version, engine version); selection matrix (family × horizon × task); causal regimes (d30 trend/volatility + shock; label at i unchanged when later closes change: 0 differences); append-only history `hub.rsx.v1`; live-register stats; health. Nothing is recomputed, so it cannot contradict the forecast engine.
- **js/models/research.js** (desk → «موتور تحقیق و انتخاب مدل»), 10 views: executive overview · selection matrix with 3 result levels · ranking per task (no single composite score) · walk-forward windows (train / validation / holdout with third-wise skill) · regimes · accuracy of logged forecasts · selection monitor · experiment centre (trainer queue + d38 candidate results) · history · method/limits. UI acceptance 36/36 (desktop 1500 and phone 390), 0 page errors.
- **hub-research/trainer.js**: plan / run / auto / status; one job = family × horizon; job id includes dataset hash and code hash → identical experiments are skipped, changed data/code re-queues only the dependents; PAUSE file; resumable; child process with heap cap (`MEM`, default 6144 MB); publishes `hub/data/research.json` (datasync file `research`). **judge38.js**: separate BH family, denominator fixed at the pre-registered 375 (unrun tests stay at p = 1 → provisional and conservative). `run-trainer.bat` (PC launcher), `install-trainer-task.bat` (optional daily scheduled task — needs the user to run it).
- Trainer end-to-end test (gold h5): 629 s, result file, queue/publish/judge OK; replan keeps finished jobs; PAUSE honoured; identical job skipped.

## Early probes (superseded by the results section at the end)
- Gold h5 with the new learners: no new learner is selected on validation; selections equal d34. T2 (quantiles): QR holdout skill 0.033 but validation below baseline → not selected.
- Gold h1 (new horizon, harness probe, not yet judged under the d38 BH): T3 selected LASSO (validation 0.046). Judged only after the family completes.
- Provisional BH with only 6 of 375 tests run: 0 approved (denominator effect, by design).

## Not done (stated plainly)
- Phase-2 per-asset models: Theta, SARIMA, HAR-RV / GJR / EGARCH, VAR / VECM (tests B, C, D) are **not implemented yet**. The adaptive-vs-fixed test (E) is implemented (addendum C; no shuffle null).
- Queue progress at the end of this session: see the results section below (≈29 of 108 jobs run; h1, most of h10 and h120 are not run). The queue is 9 families × 6 horizons; stock families at h1–h10 are the heavy part (gold alone: ~10 min per horizon with the new learners, 3× slower than d34).
- Automatic trigger after «به‌روزرسانی همه»: the trainer is automatic once launched (scheduled task) but the **desktop app does not yet export its fresh data to the trainer**: it trains on the published snapshot (`hub/data`), whose freshness is the last «انتشار برای گوشی». Needs the user to run the PC launcher or install the task.
- Per-row forecast-vs-actual path is not stored in the app (kept in trainer outputs); the walk-forward view shows windows and third-wise skill.
- Survivorship bias, no fundamentals, no intraday data (volatility would be range-based), client-flow only ~48 days.
- Not tested on the PC in this session (no device link); trainer tested in the container.

---
# نتایج اجرای واقعی (۲۰۲۶-۱۲-۰۱) — موقت

**وضعیت:** ۱۷۴ آزمون از ۳۷۵ آزمونِ پیش‌ثبت‌شده اجرا و داوری شد؛ ۲۰۱ آزمونِ اجرا‌نشده با p=1 در مخرج BH ماندند (محافظه‌کارانه). افق‌های ۵، ۱۰ (فقط gold و بخشی)، ۲۰ و ۶۰ برای ۹ خانواده تا حدی اجرا شد؛ افق ۱ و ۱۲۰ و آزمون‌های B، C، D انجام نشد. هیچ نتیجه‌ای به central.js وصل نشده است.

| وضعیت | تعداد |
|---|---|
| approved (q<0.05، ≥۲ از ۳ بخش مثبت، ≥۱۰ نتیجهٔ مستقل) | 21 |
| trial | 69 |
| rejected | 43 |
| none (برتر از مبنا نیست) | 41 |

**approved‌ها (همه نامزد، نه وصل‌شده):** stock افق ۵ (T1–T6، ۶ مورد) و افق ۲۰ (T3–T6، ۴ مورد)؛ fx افق ۵ (T3، T6) و افق ۶۰ (T6)؛ gold افق ۵ (T3، T5) و افق ۱۰ (T3)؛ eqfund افق ۵ (T3–T5)؛ world افق ۵ (T3)؛ cmdty افق ۵ (T3). در crypto، index و cfund هیچ مورد approved نیست.
**یادداشت:** مدل‌های جدید (LAS، ENT، QR) در ۱۳ سلول انتخاب شدند و در ۴ مورد approved شدند: stock h5 T2 (QR) و T5 (ENT)، eqfund h5 T3 (LAS) و T5 (ENT)، gold h10 T3 (ENT).
**آزمون E (تطبیقی در برابر ثابت، افق ۲۰، T1):** فقط stock به نفع تطبیقی بود (p=0.017، q=0.16 — معنادار نیست). در ۸ خانوادهٔ دیگر تطبیقی بهتر از ثابت نبود؛ در fx، index، crypto، cfund و eqfund مهارت تطبیقی منفی است. هشدار: در چند خانواده «بهترین ثابت» مهارت اعتبارسنجی ۰ دارد (یعنی عملاً همان مبنا)، پس مقایسه برابر است با «تطبیقی در برابر مبنا».
**محدودیت‌ها:** (۱) T1–T6 در یک خانواده همبسته‌اند ولی BH آن‌ها را مستقل می‌گیرد (محافظه‌کار). (۲) نوار «تهی تطبیق با درهم‌ریزی» اجرا نشد (addendum C). (۳) سطح سوم (زنده) هنوز تهی است: هیچ نتیجه‌ای تا زمان گذر ≥۱۰ نتیجهٔ مستقل زنده «تأییدشدهٔ زنده» نیست. (۴) هر کار gold/stock ≈۱۰–۱۵ دقیقه است؛ ادامهٔ صف (افق‌های ۱ و ۶۰ و ۱۰ باقی‌مانده) باید روی رایانهٔ کاربر با run-trainer.bat اجرا شود.

---
# به‌روزرسانی ۲ (۲۰۲۶-۱۲-۰۲) — فاز ۲ و افق‌های بیشتر — هنوز موقت

**AMMIM گسترش‌یافته (آزمون A):** ۲۵۲ از ۳۷۵ آزمون اجرا شد (افق‌های ۱، ۵، ۱۰، ۲۰، ۶۰ برای بیشتر خانواده‌ها؛ ۱۲۳ آزمون اجرا‌نشده با p=1 در مخرج). approved: ۴۳، trial: ۱۰۱، rejected: ۵۳، none: ۵۵. مدل‌های جدید (Lasso، ElasticNet، QR) در ۲۰ سلول انتخاب شدند و در ۷ سلول approved شدند (stock h5 T2/T5، stock h10 T5، eqfund h5 T3/T5، eqfund h10 T3، gold h10 T3، index h1 T3).
**احتیاط‌ها:** (۱) approvedهای افق ۱ (index، gold، fx، cmdty) ممکن است مکانیکی باشند (خودهمبستگی روزانه، قیمت‌های غیرهمزمان، قفل نوسان)؛ طبق پیش‌ثبت فقط علامت‌گذاری می‌شوند و وصل نمی‌شوند. (۲) approved بودن یعنی q<0.05 در خانوادهٔ ۳۷۵تایی + ≥۲ از ۳ بخش مثبت + ≥۱۰ نتیجهٔ مستقل؛ سطح زنده هنوز خالی است. (۳) افق ۱۲۰ و افق‌های اجرا‌نشده (برخی h1/h10 در خانواده‌های سبک و stock h1) ادامه دارد.

**فاز ۲ (فایل `results-phase2-2026-12-01.json`):** Theta (جهت، log-loss در برابر فراوانی صعود انباشته)، HAR-RV با ورودی Parkinson، GJR-GARCH(1,1) و EGARCH(1,1) در برابر EWMA 0.94 با QLIKE. افق‌های ۵ و ۲۰؛ ۸ خانواده (index کوتاه‌تر از ۸۵۰ ردیف و اجرا نشد). ۴۸ از ۵۴ آزمون نوسان و ۱۶ از ۳۶ آزمون جهت اجرا شد؛ BH جدا با مخرج ۵۴ و ۳۶. آزمون نشت (برش ۸۰٪): ۰ اختلاف در همهٔ خانواده‌ها از جمله stock (۱۵٬۸۳۳ پیش‌بینی).
- approved: فقط Theta در stock افق ۵ (q=0.009، مهارت holdout ۰٫۰۱۰۳ log-loss، سومِ اول منفی: ۰٫۰۰۸۸−، ۲ از ۳ مثبت). نامزد است نه وصل‌شده؛ بایاس بازمانده و قفل‌های نوسان کنترل نشده‌اند.
- trial: Theta world h20 (q=0.10)، stock h20 (q=0.009 ولی فقط ۶ نتیجهٔ مستقل → غیرقابل تأیید)، و GJR/EGARCH/HAR در eqfund h20 (۶ نتیجهٔ مستقل → غیرقابل تأیید).
- نوسان: در بیشتر خانواده‌ها EWMA از HAR/GJR/EGARCH بهتر یا برابر است؛ crypto تنها خانوادهٔ با برتری مثبت (holdout > 0، هر سه سوم مثبت) ولی p≈0.12–0.19 → معنادار نیست. HAR در stock با QLIKE بسیار بد است (پیش‌بینی‌های نزدیک صفر؛ بدون مقاوم‌سازی) و رد شد.
- **اجرا نشد:** SARIMA (آزمون B)، VAR/VECM (آزمون D)، پوشش ۸۰٪ برای نوسان، و تهی «درهم‌ریزی» برای E.
- آزمون E (افق ۲۰، T1): فقط stock به نفع تطبیقی (p=0.017، q=0.16، معنادار نیست)؛ در بقیه تطبیقی بهتر از ثابت نبود.

---
# به‌روزرسانی ۳ (۲۰۲۶-۱۲-۰۲) — SARIMA و محک «رانش تنها»

**SARIMA (آزمون B) اجرا شد:** SARIMA(p,0,q)(1,0,1)₅ روی بازده لگاریتمی (p,q∈{0,1} با AIC، برآورد CSS). آزمون نشت: ۰ اختلاف در ۱۶ سلول خانواده×افق. تا اینجا ۳۲ از ۳۶ آزمون جهت و ۴۸ از ۵۴ آزمون نوسان اجرا شده است (index کوتاه و اجرا نشد). VAR/VECM (آزمون D) هنوز اجرا نشده است.
**approved فاز ۲ (۳ مورد):** Theta در stock h5؛ SARIMA در stock h5 (q=0.004)؛ SARIMA در gold h20 (q=0.004، مهارت holdout ۰٫۰۲۵۹، هر سه سوم مثبت).
**محک تشخیصی «رانش تنها»** (میانگین بازده ۲۵۰ جلسهٔ اخیر ÷ σ؛ خارج از خانوادهٔ پیش‌ثبت‌شده، فقط برای تفسیر): در stock رانش تنها مهارت holdout ۰٫۰۲۳۶ (h5) و ۰٫۰۳۱۵ (h20) دارد (p=0.0005 و 0.0135) یعنی **هر دو approved سهام در h5 چیزی بیش از رانش اسمی (تورم) نمی‌افزایند**: Theta پایین‌تر و SARIMA برابر با رانش است. در gold h20 رانش تنها ۰٫۰۱۵۸ است (p=0.29) و SARIMA ۰٫۰۲۵۹ → افزودهٔ SARIMA بر رانش دیده می‌شود ولی مستقل از رانش آزمون نشده است. نتیجه: این approvedها «مدل جهت» نیستند؛ بازتاب روند اسمی‌اند و نباید به‌عنوان سیگنال مستقل وصل شوند.
**بدهی‌های باز:** VAR/VECM؛ پوشش ۸۰٪ نوسان؛ آزمون افزودهٔ SARIMA/Theta نسبت به رانش به‌صورت رسمی و پیش‌ثبت‌شده؛ بقیهٔ افق‌های h1/h10/h120 در صف.

**آزمون افزوده بر رانش (اجرا شد، ۲۰۲۶-۱۲-۰۲):** log-loss رانش تنها منهای log-loss مدل، روی holdout با بوت‌استرپ بلوکی (۳۲ آزمون SARIMA و Theta، Bonferroni ×32). **هیچ مدلی بر رانش نمی‌افزاید:** کمترین p خام ۰٫۰۴۱ (cfund h20، ۷ نتیجهٔ مستقل) و پس از Bonferroni ۱٫۰. gold h20 SARIMA بر رانش: p=0.20؛ سهام: نه در میان ۸ مورد برتر. نتیجه: approvedهای جهت فاز ۲ توضیح دیگری جز رانش اسمی ندارند و نباید وصل شوند. VAR/VECM (آزمون D) همچنان اجرا نشده.

---
# به‌روزرسانی ۴ (۲۰۲۶-۱۲-۰۲) — بررسی توصیفی کنترل رانش برای ۴۳ تأیید AMMIM (آزمون رسمی TRD هنوز اجرا نشده)

مهارت holdout مدل انتخاب‌شده در هر سلول approved در برابر PPREV و PREV (ریج روی ویژگی‌های d33 شامل مومنتوم و بازده‌های اخیر، که رانش اخیر را تا حدی می‌گیرند) مقایسه شد. این مقایسه آزمون نیست و تصحیح BH ندارد.
- ۱۶ از ۴۳ سلول: مهارت مدل انتخاب‌شده کمتر از ۰٫۰۲ بالاتر از PPREV است (index h1 و h5، world، cmdty، بیشتر gold h1/h5/h10، fx h1 T2/h5 T3/h60 T6). این سلول‌ها را «شبیه رانش/خطی» بخوانید.
- stock (۱۵ سلول)، fx (T6 در h5/h10، T3 h5)، eqfund (۴ سلول): مدل انتخاب‌شده ۰٫۰۴ تا ۰٫۱۵ بالاتر از PPREV است؛ این فاصله شاهدی علیه «فقط رانش» است ولی جای آزمون رسمی TRD را نمی‌گیرد.
- اهداف T3 و T6 (دامنه و نوسان) به رانش بازده حساس نیستند.

---
# نتیجهٔ نهایی این دور (۲۰۲۶-۱۲-۰۲) — کنترل رانش، پایداری رژیمی، توافق مدل‌ها

**داوری:** ۲۶۴ آزمون از ۳۷۵ آزمون اجرا شد (۱۱۱ آزمون اجرا‌نشده با p=1 در مخرج؛ افق ۱۲۰ و بخشی از h1/h10 اجرا نشده). approved: 51، trial: 105، rejected: 53، none: 55. فایل‌ها: `results-2026-12-02.json`، `final38-2026-12-02.json`.

**آزمون رسمی TRD (کنترل رانش) و پایداری رژیمی** برای هر ۵۱ سلول approved (`diag38.js`، `final38.js`). TRD = نرخ پایهٔ ۲۵۰ مشاهدهٔ اخیر همان دارایی با فقط نتایج حل‌شدهٔ تا لحظهٔ پیش‌بینی؛ بوت‌استرپ جفتی بلوکی روی holdout؛ BH روی ۳۰ آزمون اجراشده. پایداری = مهارت مثبت در ≥ ۲/۳ گروه‌های روند و ≥ ۲/۳ گروه‌های نوسان (گروه با ≥ ۲۰۰ ردیف). انحراف از ضمیمهٔ D (اعلام‌شده): (۱) مخرج BH تعداد آزمون‌های TRD (۳۰) است نه ۳۷۵، چون p بوت‌استرپ از ۱/۲۰۰۱ کمتر نمی‌شود و شرط پیش‌ثبت‌شده عملاً ناممکن بود؛ (۲) T6 هم به T1/T4/T5 اضافه شد (خوانش سخت‌گیرانه‌تر). T2 و T3 قابل‌آزمون با TRD نیستند (چندکی/دامنه).

| ردهٔ نهایی | تعداد | معنی |
|---|---|---|
| robust | 21 | هدف دودویی؛ از مبنای اخیر بهتر (q<0.05) و در رژیم‌ها پایدار |
| stable (drift control n/a) | 12 | هدف T2/T3؛ در رژیم‌ها پایدار؛ کنترل رانش قابل‌اجرا نیست |
| beats baseline, regime-unstable | 10 | از مبنا بهتر یا قابل‌اجرا نیست ولی در رژیم‌ها ناپایدار |
| drift-like | 8 | از مبنای اخیر بهتر نیست (q≥0.05) → رانش/سطح اخیر توضیح می‌دهد |

- **robust:** سهام h5/h10/h20 (T1، T4، T5، T6)، gold h1 (T1، T4، T5، T6) و h5 T5، fx h1 T5/T6، cmdty h1 T4، world h10 T5، eqfund h1 T4.
- **drift-like:** fx T6 در h5/h10/h60، eqfund h1 T1/T5 و h5 T4/T5، world h5 T5 (q=0.051). این‌ها نباید وصل شوند.
- **ناپایدار در رژیم:** index (همه)، world h1/h5 T2/T3، cmdty h5/h20 T3، eqfund h1 T3.
- با نتیجهٔ فاز ۲ سازگار است: جهت‌دهی ساده (Theta/SARIMA) چیزی بر رانش نیفزود، اما مدل‌های ویژگی‌محور AMMIM در سهام و gold h1 از نرخ پایهٔ اخیر هم بهتر شدند.
- حد: «robust» یعنی تاریخی و خارج از نمونه (holdout)، نه زنده. سطح زنده خالی است؛ بایاس بازمانده و قفل‌های نوسان (h1 سهام) و خودهمبستگی روزانهٔ شاخص‌ها کنترل نشده‌اند.

**توافق مدل‌ها (خروجی read-only، `results38.json → agree`):** سه گروه مدل (پایه، خطی، درختی) روی جهت T1 آخرین پیش‌بینی هر دارایی. سهام h5: از ۶۴۹ دارایی ۲۹۷ توافق صعودی، ۶۳ اختلاف، ۲۸۸ ضعیف، یک مورد توافق نزولی؛ gold h1/h5/h10: همهٔ ۸ دارایی «اختلاف» (گروه‌ها هم‌جهت نیستند → عدم‌قطعیت بالا، نباید اتکا شود)؛ fx: توافق صعودی در همهٔ افق‌ها (بازتاب رانش اسمی ریال). غلبهٔ توافق صعودی در همه‌جا خود نشانهٔ سایهٔ رانش اسمی است.
**اجرا‌نشده/باقی‌مانده:** VAR/VECM (آزمون D)، پوشش ۸۰٪ نوسان، تهی «درهم‌ریزی» برای E، افق ۱۲۰ و سالانه، بقیهٔ h1/h10 در خانواده‌های سبک؛ نمایش «توافق/ردهٔ نهایی» در داشبورد (داده در فایل‌ها هست؛ رابط هنوز آن را نمی‌خواند)؛ آزمون روی رایانهٔ کاربر.

## به‌روزرسانی نهایی ۵ — کنترل‌های اجرا‌شده و داشبورد (۲۰۲۶-۱۲-۰۲)

**نتیجه:** از ۳۷۵ آزمون پیش‌ثبت‌شده ۳۱۲ آزمون قضاوت شد: ۵۹ approved / ۱۱۵ trial / ۶۸ rejected / ۷۰ none. از ۵۹ سلول approved: ۲۶ robust، ۱۵ stable (کنترل رانش موجود نیست)، ۷ regime-unstable، ۷ drift-like، ۴ mechanical (خودهمبستگی شاخص).

**کنترل‌های اجراشده:** TRD (نرخ پایهٔ دنبال‌شدهٔ ۲۵۰ مشاهده، فقط نتایج حل‌شده؛ ۳۴ آزمون، BH جدا)؛ پایداری رژیمی (روند × نوسان)؛ کنترل قفل نوسان (سهام h5 حدود دو‌سوم مهارت از ردیف‌های قفل بود؛ بدون قفل همچنان معنادار به‌جز h20 T3)؛ خودهمبستگی شاخص (≈۰٫۴۱–۰٫۴۲ ⇒ تأییدهای h≤5 مکانیکی)؛ VAR/VECM (طلا h20/h60 پایه را می‌برد، رانش را نه؛ fx خیر)؛ پوشش بازهٔ ۸۰٪ نوسان (eqfund ≈۴۹–۷۰٪)؛ تست E (تطبیقی > ثابت فقط سهام p=0٫017، q=0٫16، غیرمعنادار).

**سهام بدون ردیف‌های قفل (مهارت/ p):** h1 T1 0.106، T4 0.106، T5 0.080، T6 0.406؛ h5 T1 0.042 (p=0.023)، T4 0.069، T5 0.079، T6 0.147؛ h10 T1 0.047، T4 0.048، T5 0.081، T6 0.119؛ h20 T4 0.054، T5 0.084، T6 0.109؛ h20 T3 p=0.056 ⇒ regime-unstable.

**داشبورد:** تب «ردهٔ نهایی و توافق» (`fin`) در گروه «نتیجه»؛ تست UI ۱۰/۱۰ در ۱۵۰۰ و ۳۹۰ پیکسل.

**محدودیت‌های باقی‌مانده (صریح):** بایاس بازمانده (سهام delist‌شده نیست)؛ قیمت‌های غیرهمزمان؛ تهی درهم‌ریزی E اجرا نشد (توجیه در پیوست C)؛ افق سالانه و h120 ناقص؛ تحلیل خطای تک‌تک پیش‌بینی AMMIM؛ سطح زنده خالی است؛ trainer روی PC کاربر آزموده نشده است. «robust» یعنی تاریخی + خارج از نمونه، نه زنده.

## به‌روزرسانی نهایی ۶ — بازپخش تاریخی Walk-Forward و پیش‌بینی عملیاتی (۲۰۲۶-۱۲-۰۲)

**اصل:** هیچ سطح زنده‌ای ساخته نشد؛ بازپخش بازبرش سطح ۲ (holdout) است. ۲۷ گروه کلاس×افق (افق‌های ۱، ۵، ۱۰) و ۱۲۱ سلول approved/trial بازپخش شد؛ پنجرهٔ شبه‌زنده = ۱۰۰ تاریخ آخر holdout (رمزارز ۱۵۰). حکم بر پایهٔ ضمیمهٔ J (پیش‌ثبت‌شده پیش از اجرا): مهارت مثبت در بازپخش ۳۳، تنزل ۹، شواهد ناکافی ۷۹.
**تنزل‌ها (همه trial، غیرسهام):** cfund h1 T1/T3/T4/T5، cfund h5 T2/T3، gold h1 T2، gold h5 T2، world h1 T4.
**سهام:** حکم J برای ۱۷ سلول «مهارت مثبت»؛ اما بدون ردیف‌های قفل (حدود ۲۰٪ ردیف‌ها) T1 در h5 (−۰٫۰۰۶) و h10 (−۰٫۰۲۵) مهارتش را از دست می‌دهد؛ T5 پایدار می‌ماند (PF ≈ ۲٫۰–۲٫۱؛ بازده میانگین هر معامله ≈ ۰٫۵٪ در h1، ۱٫۳٪ در h5، ۱٫۹٪ در h10، پیش از هزینه). آمار سود سهام خام (PF ≈ ۲٫۹) غیرقابل‌اجراست (ضمیمهٔ K).
**غیرسهام:** در ۱۰۰ تاریخ آخر بیشتر سلول‌ها «شواهد ناکافی» می‌مانند (افق ۱۰: ≈ ۱۰ نتیجهٔ مستقل < ۲۰).
**فایل‌ها:** `d38/replay/replay38-<کلاس>-h<افق>.json`، تب «بازپخش و پیش‌بینی» در داشبورد.
**حدود:** بدون هزینه و لغزش؛ ورود در قیمت پایانی روز سیگنال؛ افق‌های ۲–۴ و ۶–۹ مدل نشده؛ سیگنال‌های هم‌تاریخ همبسته‌اند؛ بایاس بازمانده؛ مدل «زمان رسیدن به هدف» وجود ندارد (فقط افق).

## به‌روزرسانی ۷ — ماتریس H1 تا H10 (نسخهٔ تحویلی ۲۰۲۶-۱۲-۰۲، موقت برای خانوادهٔ A2)

**نتیجه.** سامانهٔ پیش‌بینی برای H1–H5 و H7–H10 قابل استفاده است. H6 و بخشی از H4/H9 هنوز در حال اجراست و در داشبورد با برچسب «در حال اجرا — اعتبارسنجی نشده» آمده است. قوی‌ترین و یکنواخت‌ترین شواهد در همهٔ افق‌ها مربوط به سهام T5 (معاملهٔ خرید با هدف +s و حد −۰٫۵s) است: درجهٔ A در H1، H2، H3، H4، H5، H7 و H10 و درجهٔ B در H8. با این حال T5 «نامزد معتبر برای مطالعهٔ بیشتر» است، نه مدل تأییدشده برای معاملهٔ واقعی.

**وضعیت آماری (درون‌نمونه + holdout).** H1/H5/H10 در خانوادهٔ A (۳۷۵ آزمون، کامل). H2–H4 و H6–H9 در خانوادهٔ A2 (۳۷۸ آزمون؛ ۲۵۸ اجراشده، ۱۲۰ با p = ۱ در مخرج) — وضعیت‌ها موقت‌اند تا پایان H6/H4/H9.

**درجهٔ شواهد (L3، با ضمیمهٔ M).** A ۲۸، B ۳۴، C ۲۱۶، X ۳۴ سلول بازپخش‌شده. X = تنزل در بازپخش (۲۰) یا مکانیکی (۱۴: شاخص h ≤ ۵ و سهام T1 در H5، H7، H8، H10).

**سهام T1 بدون ردیف قفل.** در H1 تا H4 مثبت می‌ماند (+۰٫۱۲، +۰٫۰۵، +۰٫۰۴، +۰٫۰۴، همه p < ۰٫۰۵ در پنجرهٔ بازپخش)؛ در H5، H7، H8، H10 منفی می‌شود (−۰٫۰۰۶، −۰٫۰۰۸، −۰٫۰۱۶، −۰٫۰۲۵). قاعدهٔ ضمیمهٔ M پیش از دیدن نتایج سهام افق‌های جدید ثبت شد و یکسان روی همهٔ افق‌ها اعمال شده است.

**سهام T5 بدون قفل، پنجرهٔ بازپخش، پیش از هزینه.** PF بین ۲٫۰۰ و ۲٫۱۴؛ میانگین بازده هر معامله ۰٫۵۴٪ (H1) تا ۱٫۹۰٪ (H10).

**بایاس بازماندگی (L5).** حذف نشد (دادهٔ تاریخچهٔ حذف/تعلیق در دست نیست). آزمون حساسیت: نرخ سالانهٔ حذف با زیان کامل که بازده T5 را صفر کند ≥ ۴۳٪ در سال در همهٔ افق‌ها (با زیان ۲۵٪: ≥ ۱۷۲٪). این آزمون بایاس انتخاب جامعهٔ نمادها را نمی‌سنجد.

**دفتر ثبت (L7).** ۴٬۴۱۵ پیش‌بینی ثبت‌شده (۱۸ وارداتی از ثبت سایه)، ۰ نتیجه (دادهٔ پس از ۲۰۲۶-۱۱-۲۱ هنوز نیامده)، ۱۰ رکورد ابطال: پیش‌بینی‌های شاخص H1–H3 که هنگام ثبت به‌خطا درجهٔ B گرفته بودند ولی طبق قاعدهٔ ثبت‌شده X بودند (خطای ingest، اصلاح‌شده؛ رکورد اصلی دست نخورده). هش سر زنجیره: 894455c49e17…

**آنچه کنترل نشده.** بایاس بازماندگی (فقط سنجیده شده)، قیمت‌های غیرهم‌زمان، تغییر رژیم پس از ۲۰۲۶-۱۱-۲۱، هزینه و لغزش (به دستور حذف). جدول کامل: `d38/matrix-H1-H10.md`.

## به‌روزرسانی ۸ — نسخهٔ نهایی H1 تا H10 (۲۰۲۶-۱۲-۰۲، ۱۷:۳۰ تهران)

**نتیجه.** همهٔ افق‌های H1 تا H10 برای ۹ کلاس اجرا و داوری شد. خانوادهٔ A2 کامل است (۳۷۸ از ۳۷۸ آزمون). هیچ مدلی «قابلیت پیش‌بینی تأییدشده در بازار واقعی» ندارد، چون هنوز هیچ پیش‌بینی ثبت‌شده‌ای نتیجه نگرفته است. ۳۳ سلول شواهد تاریخی قوی (A) و ۳۹ سلول شواهد تاریخی مثبت ولی ناکامل (B) دارند. همهٔ این ۷۲ سلول فقط نامزد بررسی بیشتر و پایش زنده‌اند. A به معنی شواهد تاریخی بهتر است، نه سودآوری آینده و نه مجوز معامله.

| رده | معنی عملیاتی | تعداد سلول بازپخش‌شده |
|---|---|---|
| A | شواهد تاریخی قوی؛ نامزد اصلی پایش زنده | ۳۳ (۳۱ سهام، eqfund H1 T4، gold H2 T6) |
| B | بازپخش مثبت، پایداری یا کنترل قفل ناکامل؛ نامزد | ۳۹ |
| C | شواهد ناکافی؛ فقط اطلاعاتی، بدون سیگنال | ۲۸۰ |
| X | غیرفعال؛ بدون پیش‌بینی | ۴۰ (۲۲ تنزل در بازپخش، ۱۸ مکانیکی) |
| — | ردشده یا بدون برتری بر مبنا؛ مدلی وجود ندارد | ۵۱ سلول بازپخش‌شده + سلول‌های B0 |

**وضعیت آماری به تفکیک افق (تأییدشده/آزمایشی/ردشده/بدون برتری).** H1 ۲۶/۲۱/۲/۵ · H2 ۲۷/۲۰/۴/۳ · H3 ۲۲/۲۳/۲/۷ · H4 ۱۹/۲۳/۵/۷ · H5 ۱۷/۲۳/۷/۷ · H6 ۱۷/۲۱/۸/۸ · H7 ۱۶/۱۹/۸/۱۱ · H8 ۱۴/۲۰/۱۱/۹ · H9 ۱۰/۲۰/۱۳/۱۱ · H10 ۹/۲۵/۱۱/۹. با بلندتر شدن افق، تعداد تأییدها کم می‌شود (نمونه‌های مستقل کمتر).

**به تفکیک کلاس.** سهام: A ۳۱، B ۲۱، X ۶. همهٔ کلاس‌های دیگر عمدتاً C هستند. cfund: ۱۱ تنزل و هیچ A یا B. index: ۱۲ مکانیکی (خودهمبستگی روزانه، h ≤ ۵).

**سهام T5** (نامزد اصلی؛ تأییدنشده برای معامله تا محاسبهٔ بازده خالص پس از هزینه، لغزش و نقدشوندگی): A در H1 تا H7 و H10، B در H8 و H9. اعداد بدون ردیف‌های قفل، در پنجرهٔ بازپخش و پیش از هزینه‌اند: PF ≈ ۲٫۰–۲٫۱۴، میانگین هر معامله ۰٫۵۴٪ (H1) تا ۱٫۹٪ (H10).

**سهام T1.** بدون قفل در H1 تا H4 مثبت است. در H5 تا H10 منفی است و برچسب «مکانیکی/ناپایدار بدون قفل» می‌گیرد (قاعدهٔ ضمیمهٔ M، یکسان در همهٔ افق‌ها).

**دفتر ثبت.** ۵٬۴۸۱ پیش‌بینی، ۰ نتیجه و ۱۲ رکورد اصلاحی (۱۰ ابطال برای خطای ingest در شاخص H1–H3؛ ۲ ابطال برای شاخص H2 T4 پس از داوری نهایی A2). ممیزی سراسری همهٔ کلاس‌ها و افق‌ها انجام شد: مغایرت دیگری با قواعد ثبت‌شده نماند. زنجیره سالم است. هش سر: پیش‌بینی 858dcbdb8639…، اصلاحیه 86ebc0734287…

**بایاس بازماندگی.** کنترل نشده است. آزمون حساسیت (λ* ≥ ۴۳٪ در سال با زیان کامل) جایگزین کنترل واقعی نیست. این محدودیت تا تأمین دادهٔ نمادهای حذف/تعلیق‌شده باز می‌ماند.

**مرحلهٔ بعد (عملیاتی).** با هر به‌روزرسانی داده سه گام اجرا می‌شود: `ledger38.js grade` (نتیجهٔ پیش‌بینی‌های سررسیده)، `ingest` (پیش‌بینی‌های تازه) و `summary`/`publish38.js`. معیار ارزیابی زنده همان ضمیمهٔ F است: پس از ≥ ۱۰ نتیجهٔ مستقل، مهارت زنده > ۰. هیچ تغییر مدلی بدون شواهد زنده و ضمیمهٔ جدید انجام نمی‌شود.
