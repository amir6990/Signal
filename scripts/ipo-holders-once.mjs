import fs from 'node:fs'; import zlib from 'node:zlib';
const S = {"نیرو ترانسفو": ["نیروترانسفو", "نیرو ترانسفو"], "کپرسپولیس": ["کپرسپولیس"], "درپاد": ["درپاد"], "اروند": ["اروند"], "نماد": ["نماد"], "هانیکو": ["هانیکو"], "بانیان": ["بانیان"], "کوچین": ["کوچین"], "داترا": ["داترا"], "زفارس": ["زفارس"], "مهرگان": ["مهرگان"], "رپویا": ["رپویا"], "ولنوین": ["ولنوین"], "مهر": ["مهر"], "وپایا": ["وپایا"], "ختوسعه": ["ختوسعه"], "آب": ["آب"], "کاوان": ["کاوان"], "مایکت": ["مایکت"], "سیمکات": ["سیمکات"], "فساپ": ["فساپ"], "وسرمایه": ["وسرمایه"], "زشک": ["زشک"], "فنقره": ["فنقره"], "لبن": ["لبن"], "داروند": ["داروند"], "خگلپا": ["خگلپا"], "سمهریز": ["سمهریز"], "منجیل": ["منجیل"], "احیا": ["احیا"], "رانیز": ["رانیز"], "ذرت": ["ذرت"], "زهلال": ["زهلال"], "تادیکو": ["تادیکو"], "وفیروزه": ["وفیروزه"], "رهیاب": ["رهیاب"], "کولان": ["کولان"], "شیفته": ["شیفته"], "آکو": ["آکو"], "پاریز": ["پاریز"], "سلیمان": ["سلیمان"], "شکیمیا": ["شکیمیا"], "ثپهران": ["ثپهران"], "پتوسعه": ["پتوسعه"], "نان": ["نان"], "فپردیس": ["فپردیس"], "غزنجان": ["غزنجان"], "تابان": ["تابان"], "فکور": ["فکور"], "شتبریز": ["شتبریز"]};
const key = process.env.BRSAPI_KEY, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = { at: Date.now(), from: 'BrsApi Shareholder.php (TSETMC)', r: {} };
const ar = (s) => s.replace(/ی/g, 'ي').replace(/ک/g, 'ك'); let n = 0, bad = {};
for (const [s, names] of Object.entries(S)) {
  const tries = [...new Set(names.flatMap((x) => [x, ar(x)]))];
  for (const l18 of tries) {
    await wait(1100); n++;
    try {
      const r = await fetch('https://Api.BrsApi.ir/Tsetmc/Shareholder.php?' + new URLSearchParams({ key, l18 }), { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60e3) });
      const t = await r.text(); if (!r.ok) { bad['http' + r.status] = (bad['http' + r.status] || 0) + 1; if ([401, 402, 403, 429].includes(r.status)) { console.log('stopped', r.status); process.exit(1); } continue; }
      const j = JSON.parse(t), a = Array.isArray(j) ? j : Array.isArray(j.data) ? j.data : null;
      if (a && a.length) { out.r[s] = a; break; }
      bad.empty = (bad.empty || 0) + 1;
    } catch (e) { bad[e.name] = (bad[e.name] || 0) + 1; }
  }
}
console.log('requests', n, 'companies', Object.keys(out.r).length, 'of', Object.keys(S).length, 'faults', JSON.stringify(bad));
fs.writeFileSync(process.argv[2], zlib.gzipSync(JSON.stringify(out)));
