'use strict';
// the token form: the value goes to the app's main process through relay-preload.js and is not kept in this page
const $ = (id) => document.getElementById(id);
$('close').onclick = () => window.close();
$('save').onclick = async () => {
  const el = $('tk'), msg = $('msg'); msg.className = ''; msg.textContent = 'در حال بررسی با GitHub…'; $('save').disabled = true;
  try { const r = await window.altisRelay.save(el.value); el.value = '';
    if (r && r.ok) { msg.className = 'good'; msg.textContent = 'ذخیره شد. خواندن و فرستادن داده چند ثانیهٔ دیگر شروع می‌شود.'; setTimeout(() => window.close(), 2500); }
    else { msg.className = 'bad'; msg.textContent = (r && r.why) || 'ذخیره نشد.'; } }
  catch (e) { msg.className = 'bad'; msg.textContent = 'ذخیره نشد.'; }
  finally { $('save').disabled = false; }
};
