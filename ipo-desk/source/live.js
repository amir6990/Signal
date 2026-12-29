/* IPO Desk: the readers of the day's figures, shared by the page (app.html) and the presentation (present.html); build_html.py puts this text in both.
 * The sources, the first three readable by any web page, also one opened from disk (they answer with Access-Control-Allow-Origin: *, checked 2026-12-29):
 *   brs    BrsApi with the person's own key. The key is typed on this device, kept in this browser's storage only, and sent only to Api.BrsApi.ir;
 *          it is never put into a saved file, an export, a message on screen or the address bar
 *   cloud  ipo-desk/data/ipo-live.json, computed once after every session by .github/workflows/ipo-live.yml
 *   altis  market/data/all.json, TSETMC's closing prices as Altis last published them
 *   tse    TSETMC's own market watch. It answers no web page; only the IPO Desk app for Windows can read it
 * Every reader answers {src, g: yyyymmdd of the session, at, index, rows: {symbol: {...}}} or fails with .code: key, plan, quota, net, shape. */
var IPOLIVE=(function(){
 var KEY='ipo.brs.key',BRS='https://Api.BrsApi.ir/Tsetmc/',PUBS=['https://amir6990.github.io/Signal/','https://raw.githubusercontent.com/amir6990/Signal/claude/iran-stock-signals-excel-guqwon/'];
 function nz(s){return String(s||'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\s]/g,'')}
 function en(s){return String(s==null?'':s).replace(/[۰-۹]/g,function(d){return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)}).replace(/[٠-٩]/g,function(d){return '٠١٢٣٤٥٦٧٨٩'.indexOf(d)})}
 function n(x){if(x==null||x==='')return null;var v=Number(typeof x==='string'?en(x).replace(/,/g,''):x);return isFinite(v)?v:null}
 function er(code,msg){var e=new Error(msg||code);e.code=code;return e}
 // Jalali "1405-10-08" -> 20261229
 function j2g(s){var m=/^\s*(1[34]\d\d)[-\/](\d{1,2})[-\/](\d{1,2})/.exec(en(s));if(!m)return null;var jy=+m[1]+1595,jm=+m[2],d=-355668+365*jy+Math.floor(jy/33)*8+Math.floor((jy%33+3)/4)+ +m[3]+(jm<7?(jm-1)*31:(jm-7)*30+186),gy=400*Math.floor(d/146097);d%=146097;
  if(d>36524){gy+=100*Math.floor(--d/36524);d%=36524;if(d>=365)d++}gy+=4*Math.floor(d/1461);d%=1461;if(d>365){gy+=Math.floor((d-1)/365);d=(d-1)%365}
  var gd=d+1,ml=[31,(gy%4===0&&gy%100!==0)||gy%400===0?29:28,31,30,31,30,31,31,30,31,30,31],gm=0;while(gm<12&&gd>ml[gm]){gd-=ml[gm];gm++}return gy*1e4+(gm+1)*100+gd}
 function get(u,ms){return new Promise(function(ok,no){var done=false,t=setTimeout(function(){if(!done){done=true;no(er('net','timeout'))}},ms||20000);
  fetch(u,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'}).then(function(r){return r.text().then(function(b){return [r.status,r.ok,b]})}).then(function(a){if(done)return;done=true;clearTimeout(t);
   if(a[1])return ok(a[2]);no(er(a[0]===401||a[0]===403||a[0]===400?'key':a[0]===402?'plan':a[0]===429?'quota':'net','HTTP '+a[0]))},function(){if(done)return;done=true;clearTimeout(t);no(er('net'))})})}
 function json(t){try{return JSON.parse(t)}catch(e){throw er('shape')}}
 function bases(){var a=PUBS.slice();try{if(/^https?:$/.test(location.protocol)){var i=location.pathname.indexOf('/ipo-desk/');if(i>=0)a.unshift(location.origin+location.pathname.slice(0,i+1))}}catch(e){}return a.filter(function(x,i){return a.indexOf(x)===i})}
 function pub(path){var B=bases(),i=0;function next(e){if(i>=B.length)return Promise.reject(e&&e.code==='shape'?e:er('net'));var u=B[i++]+path+'?t='+Math.floor(Date.now()/6e4);return get(u,15000).then(json).catch(next)}return next()}
 function cloud(){return pub('ipo-desk/data/ipo-live.json').then(cloudOf)}
 function cloudOf(j){if(!j||!j.rows||!j.session)throw er('shape');return {src:'cloud',g:j.session,at:Date.parse(j.at)||null,index:j.index||null,ix:j.ix||null,rows:j.rows}}
 function altis(){return pub('market/data/all.json').then(function(j){if(!j||!j.k||!j.r||!j.asOf||!j.asOf.date)throw er('shape');var ix={},o={};j.k.forEach(function(k,i){ix[k]=i});
  j.r.forEach(function(r){var p=r[ix.cl],m=r[ix.mcap],s=nz(r[ix.s]);if(!(p>0)||o[s])return;o[s]={g:j.asOf.date,p:p,sh:m>0?Math.round(m/p):null}});return {src:'altis',g:j.asOf.date,at:Date.parse(j.asOf.read)||null,index:null,rows:o,by:'nz'}})}
 function brs(key){key=key||keyGet();if(!key)return Promise.reject(er('nokey'));var K='key='+encodeURIComponent(key),ix;
  return get(BRS+'Index.php?'+K+'&type=1').then(function(t){var j=json(t);if(Array.isArray(j))j=j[0];ix={g:j2g(j&&j.date),v:n(j&&j.index),open:/باز/.test(j&&j.state||'')&&!/بسته/.test(j.state)};if(!ix.g)throw er('shape')})
   .then(function(){return new Promise(function(ok){setTimeout(ok,1100)})}).then(function(){return get(BRS+'AllSymbols.php?'+K+'&type=1',45000)})
   .then(function(t){var a=json(t.replace(/("(?:base_)?id"\s*:\s*)(-?\d+)/g,'$1"$2"'));if(a&&!Array.isArray(a))a=a.data;if(!Array.isArray(a)||a.length<100)throw er('shape');var o={};
    a.forEach(function(x){var s=nz(x.l18),p=n(x.pc);if(!s||o[s]||!(p>0)||!(n(x.tno)>0))return;o[s]={g:ix.g,p:p,py:n(x.py),sh:n(x.z)}});return {src:'brs',g:ix.g,at:Date.now(),open:ix.open,index:ix.v,rows:o,by:'nz'}})}
 function tse(){var C='https://cdn.tsetmc.com/api/',d=null;return get(C+'MarketData/GetMarketOverview/1',9000).then(function(t){var m=json(t).marketOverview||{};d=n(m.marketActivityDEven)||n(m.lastDataDEven);d={g:d,ix:n(m.indexLastValue),open:m.marketState==='O'};if(!d.g)throw er('shape')})
   .then(function(){return get(C+'ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&showTraded=false&withBestLimits=false&hEven=0&RefID=0',25000)}).then(function(t){var a=json(t).marketwatch,o={};if(!Array.isArray(a)||a.length<100)throw er('shape');
    a.forEach(function(x){var s=nz(x.lva),p=n(x.pcl);if(!s||o[s]||!(p>0)||!(n(x.ztt)>0))return;o[s]={g:d.g,p:p,py:n(x.py),sh:n(x.ztd)}});return {src:'tse',g:d.g,at:Date.now(),open:d.open,index:d.ix,rows:o,by:'nz'}})}
 function keyGet(){try{return localStorage.getItem(KEY)||''}catch(e){return ''}}
 function keySet(v){try{v=String(v||'').trim();if(v)localStorage.setItem(KEY,v);else localStorage.removeItem(KEY);return (localStorage.getItem(KEY)||'')===v}catch(e){return false}}
 var MSG={nokey:'کلیدی وارد نشده است.',key:'BrsApi این کلید را نپذیرفت. کلید را از پنل BrsApi دوباره کپی کنید.',plan:'اشتراک BrsApi تمام شده یا این سرویس در پلن شما نیست.',quota:'سهمیه درخواست BrsApi پر شده است؛ کمی بعد دوباره امتحان کنید.',net:'به این منبع وصل نشد. اینترنت را بررسی کنید.',shape:'پاسخ آمد ولی خوانا نبود.'};
 function say(e){return MSG[e&&e.code]||MSG.net}
 return {tse:tse,cloud:cloud,cloudOf:cloudOf,altis:altis,brs:brs,keyGet:keyGet,keySet:keySet,say:say,nz:nz,j2g:j2g};
})();
