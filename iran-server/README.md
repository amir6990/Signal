# سرور دادهٔ Altis در ایران

این سرور کار «فرستادن دادهٔ بازار به Altis» را انجام می‌دهد، بدون اینکه رایانهٔ شما روشن باشد. کد همان کد برنامهٔ ویندوز Altis است (`market-desktop/relay.js` و `codal.js`) و روی یک سرور لینوکس داخل ایران اجرا می‌شود.

سرور دو کار می‌کند:

- **دادهٔ بازار:** هر روز معاملاتی بعد از ساعت ۱۳، آخرین جلسهٔ TSETMC را می‌خواند و برای موتور ابری می‌فرستد. این داده شامل قیمت روزانهٔ نمادها، دیده‌بان بازار، دیده‌بان اختیار معامله، شاخص کل و قیمت طلا و ارز از TGJU است. بعد از آن Altis، نسخهٔ گوشی و ربات به‌روز می‌شوند.
- **کدال:** اطلاعیه‌ها و EPS را می‌خواند و برای Altis، گوشی و ربات منتشر می‌کند.

همهٔ آزمون‌های ابر مثل قبل اجرا می‌شوند. داده فقط وقتی منتشر می‌شود که تاریخ جلسه، تعداد نمادها و ثابت ماندن داده‌های گذشته درست باشد.

- **پیگیری صندوق‌ها:** سهم‌هایی را که صندوق «اهرم»، صندوق «موج» و حساب «PRXسبد-شرک63048--شرک79403-» در فهرست سهامداران TSETMC دارند می‌خواند و هر تغییر را منتشر می‌کند (`hub/data/fundwatch.json`). هر ۳۰ دقیقه تغییرهای تازهٔ TSETMC را می‌پرسد، هر روز معاملاتی بعد از ساعت ۱۷ فهرست سهامداران همهٔ نمادهای Altis را یک بار کامل می‌خواند (حدود ۱۵ دقیقه) و هر ۳ ساعت گزارش ماهانهٔ تازهٔ دو صندوق را در سایت خودشان می‌جوید. ربات تلگرام خرید تازه را فوراً می‌فرستد و Altis آن را در «پیگیری اهرم و موج» نشان می‌دهد.
  - TSETMC هر دارنده را فقط در شرکت‌هایی نشان می‌دهد که حدود یک درصد سهامشان یا بیشتر مال اوست، و مدتی بعد از معامله. لحظهٔ خرید در هیچ منبع عمومی دیده نمی‌شود.
  - اجرای دستی همین حالا: `sudo -u altis env ALTIS_DIR=/var/lib/altis node /opt/altis/Signal/iran-server/altis-server.js funds`

## کارهایی که با شماست

1. **خرید سرور:** کوچک‌ترین سرور لینوکس داخل ایران کافی است (۱ هسته، ۱ گیگ رم) با Ubuntu 24.04.
2. **ساخت توکن گیت‌هاب:** در github.com این مسیر را بروید: Settings ← Developer settings ← Personal access tokens ← Fine-grained tokens ← Generate new token. این تنظیم‌ها را بگذارید:
   - Repository access: Only select repositories ← Signal
   - Permissions: Contents = Read and write و Actions = Read and write
   - Expiration: یک سال
3. **نصب روی سرور:** با SSH وارد سرور شوید و این دو خط را بزنید:

   ```
   curl -fsSL https://raw.githubusercontent.com/amir6990/Signal/claude/iran-stock-signals-excel-guqwon/iran-server/install.sh -o install.sh
   sudo bash install.sh
   ```

   اسکریپت توکن را روی خود سرور می‌پرسد. توکن موقع چسباندن نشان داده نمی‌شود. توکن را در چت نفرستید.

4. **نتیجه:** در پایان نصب، فهرستی می‌آید که نشان می‌دهد سرور به TSETMC، TGJU، کدال و گیت‌هاب می‌رسد یا نه. اگر جایی FAIL بود، همان خروجی را بفرستید.

اگر `raw.githubusercontent.com` روی سرور باز نشد، به‌جای خط اول این‌ها را بزنید:

```
sudo apt-get update && sudo apt-get install -y git
git clone --depth 1 --filter=blob:none --sparse -b claude/iran-stock-signals-excel-guqwon https://github.com/amir6990/Signal altis-setup
cd altis-setup && git sparse-checkout set iran-server market-desktop && sudo bash iran-server/install.sh
```

## بعد از نصب

- **دیدن کار سرور:** `journalctl -u altis -f`
- **خواندن و فرستادن همین حالا** (بعد از ساعت ۱۳ در روز معاملاتی): `sudo -u altis env ALTIS_DIR=/var/lib/altis node /opt/altis/Signal/iran-server/altis-server.js once`
- **عوض کردن توکن:** `sudo bash install.sh --token`
- **به‌روزرسانی کد:** خودکار است. سرور روزی یک بار آخرین کد را می‌گیرد و دوباره شروع می‌کند.

## نکته‌ها

- برنامهٔ ویندوز Altis می‌تواند هم‌زمان روشن باشد. فایل تازه‌تر استفاده می‌شود.
- توکن فقط روی سرور، در `/var/lib/altis/relay/token.bin` نگه داشته می‌شود و فقط کاربر سرویس می‌تواند آن را بخواند. ارائه‌دهندهٔ سرور به دیسک دسترسی فنی دارد؛ برای همین توکن فقط به همین مخزن و فقط برای Contents و Actions دسترسی دارد.
- اگر اینترنت بین‌الملل قطع شود، سرور به گیت‌هاب نمی‌رسد. داده‌ها روی سرور می‌ماند و بعد از وصل شدن فرستاده می‌شود.
