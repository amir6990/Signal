/* Altis · «ابزارهای مالی»: the Finance Hub tool pages (valuation, financing, IPO, bonds and sukuk, private equity, financial
 * statements, strategy), opened from the platform. The pages are the hub's own, published next to Altis on the same site
 * (../hub/*.html); they open in a new tab (in the Windows app, in the default browser). Nothing is read or copied here. */
(function () {
  'use strict';
  var M = window.MK || {}, esc = M.esc || function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  // [page, title, what is on it] — the list follows the models each page loads (hub/<page>.html → js/models/*.js)
  var T = [
    ['ib.html', 'بانکداری سرمایه‌گذاری', 'شرکت‌های مقایسه‌ای، خرید اهرمی (LBO)، اثر ادغام بر سود هر سهم، خلاصهٔ ارزش‌گذاری و راهنمای کارهای مشاوره'],
    ['valuation.html', 'ارزش‌گذاری', 'شرکت‌های مقایسه‌ای، نرخ تنزیل (WACC)، خرید اهرمی و خلاصهٔ ارزش‌گذاری'],
    ['financing.html', 'تأمین مالی', 'جذب سرمایه، طراحی روش تأمین مالی و انتشار اوراق'],
    ['ipo.html', 'عرضهٔ اولیه', 'مدل عرضهٔ اولیه و شرکت‌های مقایسه‌ای'],
    ['bonds.html', 'اوراق و صکوک', 'محاسبهٔ اوراق، ظرفیت انتشار صکوک و طراحی انتشار'],
    ['pe.html', 'سرمایه‌گذاری خصوصی', 'خرید اهرمی و راهنمای کار'],
    ['statements.html', 'صورت‌های مالی', 'صورت‌های مالی شرکت و بررسی آن‌ها'],
    ['strategy.html', 'استراتژی', 'ابزارهای استراتژی شرکت']
  ];
  function render(R, el) {
    el.innerHTML = '<section class="card span12"><div class="hd"><h2>ابزارهای مالی</h2><span class="sub">از Finance Hub</span></div>' +
      '<p class="note">این صفحه‌ها همان ابزارهای Finance Hub هستند که کنار Altis روی همین سایت منتشر شده‌اند. هر کدام در صفحهٔ جدا باز می‌شود (در برنامهٔ ویندوز Altis، در مرورگر پیش‌فرض).</p>' +
      '<div class="ftools">' + T.map(function (t) {
        return '<a class="ftool" href="../hub/' + t[0] + '" target="_blank" rel="noopener"><b>' + esc(t[1]) + '</b><span class="dim">' + esc(t[2]) + '</span></a>';
      }).join('') + '</div></section>';
  }
  window.MarketTools = { render: render, list: T };
})();
