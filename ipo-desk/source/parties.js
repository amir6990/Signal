/* ============ the parties of each offering: valuer, underwriter, adviser, market maker ============
 * Sources write one firm several ways («تامین سرمایه», «شرکت تأمین سرمایه», «صندوق سرمایه‌گذاری اختصاصی بازارگردانی …») and sometimes put
 * several firms in one cell. split() gives each firm one name and keeps the cell's own words; a name is never guessed: two spellings are
 * joined only when they are the same words, or listed in ALIAS, or joined by the reader. What the reader types is kept apart from the
 * data (ipo.parties.v1), so an update of the app or its data never touches it; it is marked as their own and counts everywhere.
 * tests/ipo/test_ipo_parties.js checks that every cell of the shipped data splits into known names. */
var IPO_PT=(function(){
var KEY='ipo.parties.v1',VK='ipo.org.v1';
var ROLES=[['appr','ارزش‌گذار'],['uw','متعهد خرید'],['adv','مشاور یا مدیر عرضه'],['mm','بازارگردان'],['adm','مشاور پذیرش'],['aud','حسابرس']],RN={};ROLES.forEach(function(x){RN[x[0]]=x[1]});
var OWN=load(ls(KEY)),S=Object.assign({v:'firm',k:'appr',y:'all',q:'',s:'n',miss:false},ls(VK)||{});
if(!RN[S.k]&&S.k!=='all')S.k='appr';
function obj(x){return x&&typeof x==='object'&&!Array.isArray(x)}
// only the shape this app writes is taken in: symbol -> role -> {t,at}, and name -> name
function load(j){var o={v:1,set:{},alias:{}};if(!obj(j))return o;
 if(obj(j.set))Object.keys(j.set).forEach(function(s){if(s.length>30||!obj(j.set[s]))return;ROLES.forEach(function(k){var c=j.set[s][k[0]];if(obj(c)&&typeof c.t==='string'&&c.t.trim()&&c.t.length<=300)(o.set[s]=o.set[s]||{})[k[0]]={t:c.t.trim(),at:isF(c.at)?c.at:0}})});
 if(obj(j.alias))Object.keys(j.alias).forEach(function(n){var a=j.alias[n];if(typeof a==='string'&&a.trim()&&n.length<=120&&a.length<=120&&a!==n)o.alias[n]=a.trim()});
 return o}
function keep(){ls(KEY,OWN);var b=ls(KEY);return !!b}
/* --- names --- */
function k0(s){return String(s==null?'':s).replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[أإ]/g,'ا').replace(/ؤ/g,'و').replace(/[\u064b-\u0652\u200c\u200d\u200e\u200f\s]/g,'')}
var ALIAS={};[['تأمین سرمایه دانش‌بنیان تمدن','تأمین سرمایه تمدن']].forEach(function(x){ALIAS[k0(x[0])]=x[1]});
// spellings of one name: the one shown
var NICE={};['بازارگردانی فخر رضوی','بازارگردانی صباگستر نفت و گاز تأمین','کارگزاری صبا تأمین'].forEach(function(n){NICE[k0(n)]=n});
// cells that name several firms after one shared word
var CELL={};[['بازارگردانی الگوریتمی امید فارابی و ثبات آروین',['بازارگردانی الگوریتمی امید فارابی','بازارگردانی ثبات آروین']],
 ['بازارگردانی هوشمند آیان و امید ایرانیان',['بازارگردانی هوشمند آیان','بازارگردانی امید ایرانیان']],
 ['بازارگردانی گروه گردشگری ایرانیان و نماد صنعت و معدن',['بازارگردانی گروه گردشگری ایرانیان','بازارگردانی نماد صنعت و معدن']],
 ['صندوق‌های سرمایه‌گذاری اختصاصی بازارگردانی صباگستر نفت و گاز تأمین و ارزش‌آفرین صندوق بازنشستگی کشوری',['بازارگردانی صباگستر نفت و گاز تأمین','بازارگردانی ارزش‌آفرین صندوق بازنشستگی کشوری']]].forEach(function(x){CELL[k0(x[0])]=x[1]});
var Z='[\\s\\u200c]*',WORD='(?:شرکت|ت[أا]مین'+Z+'سرمایه|کارگزاری|صندوق|بازارگردانی|مشاور|م[ؤو]سسه)',CUT=new RegExp('\\s*[،؛;,\\n]\\s*|\\s+و\\s+(?='+WORD+'[\\s\\u200c])'),
 FUND=new RegExp('^صندوق(?:'+Z+'های)?'+Z+'(?:سرمایه'+Z+'گذاری\\s*)?(?:اختصاصی\\s*)?(?:بازارگردانی\\s*)?');
function one(s){s=String(s).replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\s+/g,' ').trim().replace(/^شرکت\s+/,'').replace(/^م[ؤو]سسه\s+(?:حسابرسی\s+)?/,'');
 if(FUND.test(s))s='بازارگردانی '+s.replace(FUND,'');s=s.replace(/^تامین/,'تأمین').replace(/^(کارگزاری)\s+تامین/,'$1 تأمین').trim();var k=k0(s);return ALIAS[k]||NICE[k]||s}
function real(n){for(var i=0;i<5&&OWN.alias[n];i++)n=OWN.alias[n];return n}
// a cell's words -> [{n name, w the words it was written with}] and the notes in brackets
function split(t){t=String(t==null?'':t);var note=(t.match(/\([^)]*\)/g)||[]).map(function(x){return x.slice(1,-1)}).join('؛ '),b=t.replace(/\s*\([^)]*\)/g,'').trim(),C=CELL[k0(b.replace(/^شرکت\s+/,''))],seen={};
 var a=(C||b.split(CUT).filter(function(x){return x&&x.trim()})).map(function(x){var w=x.trim();return {b:one(w),w:C?b:w}}).filter(function(x){return x.b.length>1});
 a.forEach(function(x){x.n=real(x.b)});
 return {p:a.filter(function(x){return seen[x.n]?false:(seen[x.n]=1)}),note:note}}
/* --- the reader's own entries --- */
function mine(s,k){var o=OWN.set[s];return o&&o[k]?o[k].t:null}
function setOwn(s,k,t){t=String(t||'').trim().slice(0,300);var o=OWN.set[s]||{};if(t){if(!o[k]||o[k].t!==t)o[k]={t:t,at:Date.now()}}else delete o[k];if(Object.keys(o).length)OWN.set[s]=o;else delete OWN.set[s];return keep()}
function nOwn(){return Object.keys(OWN.set).reduce(function(a,s){return a+Object.keys(OWN.set[s]).length},0)}
function pack(){return JSON.stringify({format:'ipo-desk-parties',v:1,at:new Date().toISOString(),set:OWN.set,alias:OWN.alias},null,1)}
// a file from another device is joined in: for one cell the newer entry stays
function merge(t){var j;try{j=JSON.parse(String(t).replace(/^\uFEFF/,'').trim())}catch(e){throw 'این فایل خوانده نشد؛ فایلی را بدهید که با «خروجی ورودهای من» ساخته شده است.'}
 if(!obj(j)||j.format!=='ipo-desk-parties')throw 'این فایل، خروجی ورودهای ارکان عرضه نیست.';var o=load(j),n=0;
 Object.keys(o.set).forEach(function(s){Object.keys(o.set[s]).forEach(function(k){var a=o.set[s][k],b=(OWN.set[s]||{})[k];if(!b||a.at>b.at){if(!b||b.t!==a.t)n++;(OWN.set[s]=OWN.set[s]||{})[k]=a}})});
 Object.keys(o.alias).forEach(function(x){if(!OWN.alias[x]&&real(o.alias[x])!==x)OWN.alias[x]=o.alias[x]});if(!keep())throw 'این مرورگر اجازه ذخیره نداد.';return n}
function give(){var t=pack(),n='IPO-Arkan.json',app=navigator.standalone||matchMedia('(display-mode: standalone)').matches;
 if(app&&navigator.canShare){var fs=[new File([t],n,{type:'application/json'}),new File([t],'IPO-Arkan.txt',{type:'text/plain'})].filter(function(x){try{return navigator.canShare({files:[x]})}catch(e){return false}});
  if(fs.length)return navigator.share({files:[fs[0]],title:n}).catch(function(){})}
 save(n,t,'application/json')}
/* --- counting --- */
function cellOf(r,k){var a=fv(r,k);if(a[0]==null||a[0]==='')return null;var x=split(a[0]);return {t:String(a[0]),key:a[1],own:a[1]==='e',p:x.p,note:x.note}}
function links(R){var L=[];R.forEach(function(r){ROLES.forEach(function(k){var c=cellOf(r,k[0]);if(c)c.p.forEach(function(p){L.push({r:r,k:k[0],n:p.n,b:p.b,w:p.w,c:c})})})});return L}
function firms(L){var F={},o=[];L.forEach(function(l){var x=F[l.n];if(!x){x=F[l.n]={n:l.n,L:[],R:[],k:{}};o.push(x)}x.L.push(l);if(x.R.indexOf(l.r)<0)x.R.push(l.r);(x.k[l.k]=x.k[l.k]||[]).push(l.r)});return o}
function by(o,k){return k==='all'?o.R:(o.k[k]||[])}
function ov(R){return sum(R.map(function(r){return r.ov}))}
function rank(o,k){return o.filter(function(x){return by(x,k).length}).sort(function(a,b){var p=by(a,k),q=by(b,k);return (S.s==='ov'?(ov(q)||0)-(ov(p)||0):0)||q.length-p.length||(ov(q)||0)-(ov(p)||0)||(a.n<b.n?-1:1)})}
function known(R,k){return R.filter(function(r){return k==='all'?ROLES.some(function(x){return cellOf(r,x[0])}):cellOf(r,k)})}
function pick(){var ex=exOf();return rows(true).filter(function(r){return (!ex||r.ex===ex)&&(S.y==='all'||String(r.y)===S.y)})}
/* --- pieces of the page --- */
function href(n){return '#org/'+encodeURIComponent(n)}
function fl(n,c){return '<a class="pt-f'+(c?' '+c:'')+'" href="'+href(n)+'">'+esc(n)+'</a>'}
function sy(r){return '<a class="pt-s '+(r.ex==='TSE'?'t':'i')+'" href="#ipo/'+encodeURIComponent(r.sym)+'" title="'+esc(r.name)+'، '+EXN[r.ex]+'، '+fa(r.d)+'">'+esc(r.sym)+'</a>'}
function late(R){return R.slice().sort(function(a,b){return a.d<b.d?1:-1})}
function bar(R,m,v){var T=R.filter(function(r){return r.ex==='TSE'}),I=R.filter(function(r){return r.ex==='IFB'}),g=function(X){return v==='ov'?(ov(X)||0):X.length};
 return '<span class="pt-b" role="img" aria-label="بورس تهران '+fa(T.length)+'، فرابورس '+fa(I.length)+'"><i class="mT" style="width:'+(g(T)/m*100).toFixed(2)+'%"></i><i class="mI" style="width:'+(g(I)/m*100).toFixed(2)+'%"></i></span>'}
function lg(){return '<span class="pt-lg"><span><i class="dot mT"></i>بورس تهران</span><span><i class="dot mI"></i>فرابورس</span></span>'}
function medx(R){return ['TSE','IFB'].map(function(e){var a=R.filter(function(r){return r.ex===e&&isF(r.rv)}).map(function(r){return r.rv});return a.length?EXN[e]+' '+pc(med(a))+' ('+fa(a.length)+' عرضه)':''}).filter(Boolean).join('، ')}
function sw(){var E=EXM==='CMP'?'ALL':EXM;return '<div class="exsw" role="group" aria-label="بازار">'+[['ALL','هر دو بازار'],['TSE','بورس تهران'],['IFB','فرابورس']].map(function(b){return '<button data-ex="'+b[0]+'" aria-pressed="'+(E===b[0])+'">'+b[1]+'</button>'}).join('')+'</div>'+
 '<select id="pty" aria-label="سال"><option value="all">همه سال‌ها</option><option value="1404">۱۴۰۴</option><option value="1405">۱۴۰۵</option></select>'}
function seg(){return '<div class="exsw" role="group" aria-label="نما">'+[['firm','نهادها'],['co','شرکت‌ها'],['sum','تجمعی']].map(function(b){return '<button data-ptv="'+b[0]+'" aria-pressed="'+(S.v===b[0])+'">'+b[1]+'</button>'}).join('')+'</div>'}
function ordr(){return '<div class="exsw" role="group" aria-label="ترتیب">'+[['n','تعداد عرضه'],['ov','ارزش عرضه']].map(function(b){return '<button data-pts="'+b[0]+'" aria-pressed="'+(S.s===b[0])+'">'+b[1]+'</button>'}).join('')+'</div>'}
function tiles(R,L){var F=firms(L);return '<div class="pt-t">'+ROLES.map(function(k){var n=known(R,k[0]).length,q=F.filter(function(x){return x.k[k[0]]}).length;
 return '<button data-ptk="'+k[0]+'" aria-pressed="'+(S.v!=='co'&&S.k===k[0])+'"><span class="l">'+k[1]+'</span><b>'+fa(n)+' <small>از '+fa(R.length)+' شرکت</small></b><span class="pt-c"><i style="width:'+(R.length?n/R.length*100:0).toFixed(1)+'%"></i></span><span class="l">'+(q?fa(q)+' نهاد':'هنوز نامی نیست')+'</span></button>'}).join('')+
 '<button data-ptk="all" aria-pressed="'+(S.v!=='co'&&S.k==='all')+'"><span class="l">همه نقش‌ها</span><b>'+fa(F.length)+' <small>نهاد</small></b><span class="l">در '+fa(known(R,'all').length)+' از '+fa(R.length)+' شرکت</span></button></div>'}
function gaps(R,k){if(k==='all')return '';var M=R.filter(function(r){return !cellOf(r,k)});if(!M.length)return '';if(M.length>R.length*.6)return '<div class="note">'+RN[k]+' فقط برای '+fa(R.length-M.length)+' شرکت در منابع پیدا شد. بقیه را از نمای «شرکت‌ها» یا پرونده هر شرکت می‌توانید خودتان وارد کنید.</div>';
 return '<div class="panel"><h2>'+RN[k]+' این شرکت‌ها در منابع پیدا نشد</h2><div class="pt-ch">'+M.map(function(r){return '<button class="pt-add" data-pte="'+esc(r.sym)+'">'+esc(r.sym)+' <span>+ ورود</span></button>'}).join('')+'</div></div>'}
/* --- firms --- */
function vFirms(R,L){var k=S.k,o=rank(firms(L),k);if(!o.length)return gaps(R,k)||'<p class="muted">نامی نیست.</p>';var m=Math.max.apply(null,o.map(function(x){return S.s==='ov'?ov(by(x,k))||0:by(x,k).length}))||1;
 return '<div class="panel"><div class="pt-h"><h2>'+(k==='all'?'هر نهاد در چند عرضه بوده است':k==='appr'?'هر نهاد چند ارزش‌گذاری انجام داده و برای کدام شرکت‌ها':RN[k]+' هر عرضه: هر نهاد چند بار و برای کدام شرکت‌ها')+'</h2>'+lg()+ordr()+'</div>'+
  o.map(function(x){var X=by(x,k),v=ov(X);return '<div class="pt-r" data-ptq="'+esc(k0(x.n+X.map(function(r){return r.sym+r.name}).join('')))+'"><div class="pt-n">'+fl(x.n)+(k==='all'?'<span class="muted">'+ROLES.filter(function(z){return x.k[z[0]]}).map(function(z){return z[1]+' '+fa(x.k[z[0]].length)}).join('، ')+'</span>':'')+'</div>'+
   '<div class="pt-v">'+bar(X,m,S.s)+'<b>'+(S.s==='ov'?H(v,1):fa(X.length)+' شرکت')+'</b><span class="muted">'+(S.s==='ov'?fa(X.length)+' شرکت':isF(v)?H(v,1):'')+'</span></div><div class="pt-ch">'+late(X).map(sy).join('')+'</div></div>'}).join('')+
  '<p class="muted pt-x" hidden>نهاد یا شرکتی با این نام نیست.</p><p class="vn">ارزش، ارزش کل سهام عرضه‌شده همان شرکت‌هاست، نه سهم یک نهاد. وقتی چند نهاد با هم متعهد یا بازارگردان بوده‌اند، عرضه برای هر کدام یک بار شمرده شده است.</p></div>'+gaps(R,k)}
/* --- companies --- */
function td(r,k){var c=cellOf(r,k);return '<td data-l="'+RN[k]+'"'+(c?' title="'+esc(c.t)+'"':'')+'>'+(c?c.p.map(function(p){return fl(p.n)}).join('')+(c.note?'<span class="s2">'+esc(c.note)+'</span>':'')+(c.own?'<span class="pill a">ورود خودم</span>':''):'<button class="pt-add" data-pte="'+esc(r.sym)+'" data-k="'+k+'">+ ورود</button>')+'</td>'}
function vCos(R){var K=ROLES.slice(0,4),X=late(R).filter(function(r){return !S.miss||K.some(function(k){return !cellOf(r,k[0])})});
 return '<div class="panel"><div class="pt-h"><h2>ارکان عرضه هر شرکت</h2><label class="pt-ck"><input type="checkbox" id="ptm"'+(S.miss?' checked':'')+'> فقط شرکت‌هایی که جای خالی دارند</label></div><div class="tw pt-w"><table class="pt-m"><thead><tr><th>شرکت</th>'+K.map(function(k){return '<th>'+k[1]+'</th>'}).join('')+'<th></th></tr></thead><tbody>'+
  X.map(function(r){var e=['adm','aud'].map(function(k){var c=cellOf(r,k);return c?'<span class="s2">'+RN[k]+': '+c.p.map(function(p){return fl(p.n)}).join('، ')+'</span>':''}).join('');
   return '<tr data-ptq="'+esc(k0(r.sym+r.name+ROLES.map(function(k){var c=cellOf(r,k[0]);return c?c.p.map(function(p){return p.n}).join(''):''}).join('')))+'"><td class="pt-co">'+sy(r)+'<span class="s2">'+esc(r.name)+'</span><span class="s2">'+fa(r.d)+'، '+EXN[r.ex]+'</span>'+e+'</td>'+K.map(function(k){return td(r,k[0])}).join('')+'<td class="pt-ed"><button class="btn s" data-pte="'+esc(r.sym)+'">ویرایش</button></td></tr>'}).join('')+
  '</tbody></table></div><p class="muted pt-x" hidden>نهاد یا شرکتی با این نام نیست.</p>'+(X.length?'':'<p class="muted">همه شرکت‌های این فیلتر کامل‌اند.</p>')+'<p class="vn">نام هر نهاد یک‌دست شده است؛ متن خود منبع و نشانی آن در پرونده هر شرکت و در «ویرایش» آمده است.</p></div>'}
/* --- everything together --- */
function vSum(R,L){var F=firms(L),k=S.k==='all'?'appr':S.k,o=rank(F,k),N=known(R,k),h='';
 var T3=o.slice(0,3),in3=N.filter(function(r){return T3.some(function(x){return by(x,k).indexOf(r)>=0})});
 var mos=R.map(function(r){return r.mo}).filter(isF),a=mn(mos),z=mx(mos),M=[];for(var y=Math.floor(a/100),q=a%100;y*100+q<=z;){M.push(y*100+q);q++;if(q>12){q=1;y++}}
 var top=rank(F,k).slice(0,6),mxn=top.length?Math.max.apply(null,top.map(function(x){return by(x,k).length})):1,ml=function(v){return fa(Math.floor(v/100)+'/'+('0'+v%100).slice(-2))};
 if(top.length)h+='<div class="panel"><div class="pt-h"><h2>جمع '+(k==='appr'?'ارزش‌گذاری‌ها':'عرضه‌ها با نقش '+RN[k])+' تا پایان هر ماه، '+fa(top.length)+' نهاد اول</h2></div><div class="pt-sm">'+top.map(function(x){var X=by(x,k),W=300,Q=70,p='M0 '+Q,c=0,w=W/M.length;
   M.forEach(function(m,i){c=X.filter(function(r){return r.mo<=m}).length;p+='V'+(Q-c/mxn*(Q-4)).toFixed(1)+'H'+((i+1)*w).toFixed(1)});
   return '<div class="vc"><h3>'+fl(x.n)+' <b>'+fa(X.length)+'</b></h3><svg viewBox="0 0 '+W+' '+Q+'" preserveAspectRatio="none" role="img" aria-label="جمع تا '+ml(z)+': '+fa(X.length)+'"><path d="'+p+'V'+Q+'Z" fill="var(--acc2)" opacity=".22"/><path d="'+p+'" fill="none" stroke="var(--acc2)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div class="pt-ax"><span>'+ml(a)+'</span><span>'+ml(z)+'</span></div></div>'}).join('')+'</div>'+
  '<p class="vn">بلندی همه نمودارها با یک مقیاس است. سه نهاد اول در '+fa(in3.length)+' از '+fa(N.length)+' عرضه‌ای که '+RN[k]+' آن معلوم است حضور داشته‌اند.</p></div>';
 // firm x role
 var A=rank(F,S.k),mk=Math.max.apply(null,[1].concat(F.map(function(x){return Math.max.apply(null,ROLES.map(function(r){return (x.k[r[0]]||[]).length}))}))),K=ROLES.filter(function(r){return F.some(function(x){return x.k[r[0]]})});
 h+='<div class="panel"><div class="pt-h"><h2>جدول تجمعی: هر نهاد، همه نقش‌ها</h2>'+ordr()+'</div><div class="tw"><table class="pt-g"><thead><tr><th>نهاد</th>'+K.map(function(r){return '<th>'+r[1]+'</th>'}).join('')+'<th>همه عرضه‌ها</th><th>بورس تهران</th><th>فرابورس</th><th>ارزش عرضه (همت)</th></tr></thead><tbody>'+
  A.map(function(x){return '<tr data-ptq="'+esc(k0(x.n+x.R.map(function(r){return r.sym+r.name}).join('')))+'"><td>'+fl(x.n)+'</td>'+K.map(function(r){var n=(x.k[r[0]]||[]).length;return '<td class="c"'+(n?' style="background:color-mix(in srgb,var(--acc2) '+Math.round(10+45*n/mk)+'%,transparent)"':'')+'>'+(n?fa(n):'')+'</td>'}).join('')+
   '<td class="c"><b>'+fa(x.R.length)+'</b></td><td class="c">'+fa(x.R.filter(function(r){return r.ex==='TSE'}).length)+'</td><td class="c">'+fa(x.R.filter(function(r){return r.ex==='IFB'}).length)+'</td><td class="c">'+f(ov(x.R),1)+'</td></tr>'}).join('')+
  '</tbody><tfoot><tr><td>شرکت‌هایی که داده دارند</td>'+K.map(function(r){return '<td class="c">'+fa(known(R,r[0]).length)+' از '+fa(R.length)+'</td>'}).join('')+'<td class="c">'+fa(known(R,'all').length)+' از '+fa(R.length)+'</td><td colspan="3"></td></tr></tfoot></table></div></div>';
 // the same firm as valuer and underwriter
 var B=R.map(function(r){var p=cellOf(r,'appr'),u=cellOf(r,'uw');if(!p||!u)return null;return {r:r,s:p.p.some(function(x){return u.p.some(function(w){return w.n===x.n})})}}).filter(Boolean),sm=function(e){var t=B.filter(function(b){return b.r.ex===e});return t.length?EXN[e]+' '+fa(t.filter(function(b){return b.s}).length)+' از '+fa(t.length):''};
 if(B.length){var sa=B.filter(function(b){return b.s});h+='<div class="panel"><h2>ارزش‌گذار و متعهد خرید یکی بوده است؟</h2><p>در <b>'+fa(sa.length)+' از '+fa(B.length)+'</b> عرضه‌ای که هر دو نام معلوم است، یک نهاد هم ارزش‌گذار بوده و هم متعهد خرید ('+[sm('TSE'),sm('IFB')].filter(Boolean).join('، ')+').</p>'+(sa.length<B.length?'<p class="muted" style="margin-bottom:4px">عرضه‌هایی که دو نهاد جدا داشته‌اند:</p><div class="pt-ch">'+late(B.filter(function(b){return !b.s}).map(function(b){return b.r})).map(sy).join('')+'</div>':'')+'</div>'}
 // who works with whom
 var P={};R.forEach(function(r){var n={};ROLES.forEach(function(k){var c=cellOf(r,k[0]);if(c)c.p.forEach(function(p){n[p.n]=1})});n=Object.keys(n).sort();n.forEach(function(x,i){n.slice(i+1).forEach(function(w){var q=x+'|'+w;(P[q]=P[q]||[]).push(r)})})});
 var pp=Object.keys(P).filter(function(q){return P[q].length>1}).sort(function(x,w){return P[w].length-P[x].length||(x<w?-1:1)}).slice(0,12);
 if(pp.length)h+='<div class="panel"><h2>کدام نهادها بیشتر کنار هم بوده‌اند</h2>'+pp.map(function(q){var n=q.split('|');return '<div class="pt-r p"><div class="pt-n"><span>'+fl(n[0])+' <span class="muted">و</span> '+fl(n[1])+'</span></div><div class="pt-v"><b>'+fa(P[q].length)+' عرضه</b></div><div class="pt-ch">'+late(P[q]).map(sy).join('')+'</div></div>'}).join('')+'</div>';
 return h}
/* --- the reader's file --- */
function own(){var n=nOwn(),a=Object.keys(OWN.alias).length;return '<div class="panel" id="pto"><h2>ورودهای خودم</h2><p>'+(n||a?'روی این دستگاه '+fa(n)+' ورود'+(a?' و '+fa(a)+' یکی‌سازی نام':'')+' دارید. به‌روزرسانی برنامه و داده آن‌ها را پاک نمی‌کند.':'هر جای خالی را با دکمه «+ ورود» خودتان پر کنید؛ در همه شمارش‌ها و فیلترها حساب می‌شود و با برچسب «ورود خودم» می‌ماند.')+' برای بردن به گوشی یا رایانه دیگر، خروجی بگیرید و آنجا وارد کنید.</p><div class="row"><button class="btn s" id="ptout"'+(n||a?'':' disabled')+'>خروجی ورودهای من</button><label class="btn s" style="margin:0;color:var(--fg)">وارد کردن از دستگاه دیگر<input type="file" id="ptin" hidden></label><button class="btn" data-ptx="all">خروجی اکسل ارکان</button></div><p class="muted" id="ptmsg" role="status" style="margin:8px 0 0"></p></div>'}
/* --- the tab --- */
function view(){var R=pick(),L=links(R);return '<h1>ارکان عرضه</h1><p class="sub">ارزش‌گذار، متعهد خرید، مشاور و بازارگردان عرضه‌های ۱۴۰۴ و ۱۴۰۵. روی نقش بزنید تا فهرست همان نقش بیاید؛ روی نام هر نهاد بزنید تا همه عرضه‌هایش باز شود.</p>'+
 '<div class="flt" id="ptf">'+sw()+seg()+'<input id="ptq" type="search" placeholder="جستجوی نهاد یا شرکت" aria-label="جستجوی نهاد یا شرکت" value="'+esc(S.q)+'"></div>'+tiles(R,L)+(S.v==='co'?vCos(R):S.v==='sum'?vSum(R,L):vFirms(R,L))+own()}
/* --- one firm: #org/<name> --- */
function firm(n){n=real(n);var R=pick(),L=links(R),x=firms(L).find(function(o){return o.n===n}),ALL=x?null:firms(links(rows(true))).find(function(o){return o.n===n});
 var h='<div class="row" style="justify-content:space-between;align-items:flex-start"><div><a href="#org" class="muted">← ارکان عرضه</a><h1 style="margin:4px 0">'+esc(n)+'</h1></div>'+(x?'<button class="btn" data-ptx="one" data-n="'+esc(n)+'">خروجی اکسل این نهاد</button>':'')+'</div><div class="flt" id="ptf">'+sw()+'</div>';
 if(!x)return h+'<p class="muted">'+(ALL?'این نهاد در این بازار و سال عرضه‌ای ندارد؛ در همه عرضه‌ها '+fa(ALL.R.length)+' عرضه دارد.':'این نام در ارکان هیچ عرضه‌ای نیست.')+'</p>';
 h+='<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">'+kpi('عرضه‌ها',fa(x.R.length),['TSE','IFB'].map(function(e){var c=x.R.filter(function(r){return r.ex===e}).length;return c?EXN[e]+' '+fa(c):''}).filter(Boolean).join('، '))+
  ROLES.filter(function(k){return x.k[k[0]]}).map(function(k){return kpi(k[1],fa(x.k[k[0]].length)+' شرکت','از '+fa(known(R,k[0]).length)+' شرکتی که '+k[1]+' آن معلوم است')}).join('')+
  kpi('ارزش عرضه‌ها',H(ov(x.R),1),'ارزش کل سهام عرضه‌شده، نه سهم این نهاد')+(medx(x.R)?kpi('میانه بازده از عرضه','<span class="pt-md">'+medx(x.R)+'</span>','تا '+g2j(sesOf(R))+'، تعدیل‌شده'):'')+'</div>';
 h+='<div class="panel" style="margin-top:12px"><div class="pt-h"><h2>شرکت‌ها</h2></div><div class="tw pt-w" style="max-height:none"><table class="pt-m f"><thead><tr><th>شرکت</th><th>نقش</th><th>ارزش عرضه</th><th>قیمت نهایی از مبنا</th><th>بازده از عرضه</th><th>منبع</th></tr></thead><tbody>'+
  late(x.R).map(function(r){var q=x.L.filter(function(l){return l.r===r});return '<tr><td class="pt-co">'+sy(r)+'<span class="s2">'+esc(r.name)+'</span><span class="s2">'+fa(r.d)+'، '+EXN[r.ex]+'</span></td><td data-l="نقش"><span>'+q.map(function(l){return RN[l.k]+(l.c.p.length>1?' <span class="muted">(همراه '+l.c.p.filter(function(p){return p.n!==n}).map(function(p){return fl(p.n)}).join(' و ')+')</span>':'')}).join('<br>')+'</span></td>'+
   '<td data-l="ارزش عرضه">'+H(r.ov,2)+'</td><td data-l="قیمت نهایی از مبنا">'+pc(r.disc)+'</td><td data-l="بازده از عرضه">'+(r.ret?'<b class="'+(r.ret.v>=0?'good':'crit')+'">'+pc(r.ret.v)+'</b>':'—')+'</td>'+
   '<td data-l="منبع"><span class="s2 pt-sr">'+uniq(q.map(function(l){var u=srcUrl(r,l.c.key),t=l.c.own?'ورود خودم':fa(srcLabel(r,l.c.key));return u?'<a href="'+esc(u)+'" target="_blank" rel="noopener">'+esc(t)+'</a>':esc(t)})).join('<br>')+'</span></td></tr>'}).join('')+'</tbody></table></div></div>';
 var W={};x.R.forEach(function(r){var s={};ROLES.forEach(function(k){var c=cellOf(r,k[0]);if(c)c.p.forEach(function(p){if(p.n!==n&&!s[p.n]){s[p.n]=1;(W[p.n]=W[p.n]||[]).push(r)}})})});
 var wk=Object.keys(W).sort(function(a,b){return W[b].length-W[a].length||(a<b?-1:1)}).slice(0,8);
 if(wk.length)h+='<div class="panel"><h2>در این عرضه‌ها کنار چه نهادهایی بوده</h2>'+wk.map(function(w){return '<div class="pt-r p"><div class="pt-n">'+fl(w)+'</div><div class="pt-v"><b>'+fa(W[w].length)+' عرضه</b></div><div class="pt-ch">'+late(W[w]).map(sy).join('')+'</div></div>'}).join('')+'</div>';
 var ws=uniq(x.L.map(function(l){return l.c.own?null:l.w}).filter(Boolean)),me=Object.keys(OWN.alias).filter(function(a){return real(a)===n});
 h+='<div class="panel"><h2>نام این نهاد در منابع</h2>'+(ws.length?'<ul>'+ws.map(function(w){return '<li>'+esc(w)+'</li>'}).join('')+'</ul>':'<p>فقط از ورود خودم آمده است.</p>')+(me.length?'<p>به انتخاب خودم با این نام یکی شده: '+me.map(function(a){return esc(a)+' <button class="pt-add" data-ptu="'+esc(a)+'">جدا کردن</button>'}).join('، ')+'</p>':'')+
  '<p class="muted">اگر این نهاد در منبعی با نام دیگری هم آمده، آن دو را یکی کنید تا شمارش‌ها جمع شود.</p><div class="row"><select id="ptj" aria-label="نام دیگر"><option value="">نام دیگر را انتخاب کنید</option>'+firms(links(rows(true))).map(function(o){return o.n}).filter(function(w){return w!==n}).sort().map(function(w){return '<option>'+esc(w)+'</option>'}).join('')+'</select><button class="btn s" id="ptjb">یکی کن با «'+esc(n)+'»</button></div></div>';
 return h}
function uniq(a){return a.filter(function(x,i){return a.indexOf(x)===i})}
/* --- typing in what is missing --- */
function edit(sym,k){var r=rows(true).find(function(x){return x.sym===sym});if(!r)return;var F=firms(links(rows(true)));
 var h='<div class="row" style="justify-content:space-between"><h1>ارکان عرضه '+esc(sym)+'</h1><button class="ib" id="drx">بستن</button></div><p class="sub">'+esc(r.name)+'، '+EXN[r.ex]+'، '+fa(r.d)+'</p><p class="muted">نام نهاد را بنویسید یا از فهرست انتخاب کنید. برای چند نهاد بین نام‌ها «،» بگذارید. کادر خالی یعنی همان داده منبع بماند. روی همین دستگاه ذخیره می‌شود.</p>'+
 ROLES.map(function(z){var c=dcell(r,z[0]),u=c&&srcUrl(r,'d:'+c.s),t=c?fa(srcLabel(r,'d:'+c.s)):'';return '<div class="pt-i"><label for="pt_'+z[0]+'">'+z[1]+'</label><input id="pt_'+z[0]+'" data-pti="'+z[0]+'" list="ptl_'+z[0]+'" maxlength="300" autocomplete="off" value="'+esc(mine(sym,z[0])||'')+'" placeholder="'+(c?'نام دیگری ثبت کنید':'نام '+z[1])+'"><datalist id="ptl_'+z[0]+'">'+F.filter(function(x){return x.k[z[0]]}).sort(function(a,b){return b.k[z[0]].length-a.k[z[0]].length}).map(function(x){return '<option value="'+esc(x.n)+'">'}).join('')+'</datalist><p class="vn">'+(c?'در منبع: '+esc(c.v)+'، '+(u?'<a href="'+esc(u)+'" target="_blank" rel="noopener">'+esc(t)+'</a>':esc(t)):'در منابع پیدا نشد')+'</p></div>'}).join('')+
 '<div class="row" style="margin-top:12px"><button class="btn" id="ptsv">ذخیره</button></div>';
 $('#drb').innerHTML=h;$('#dr').classList.add('on');$('#drb').scrollTop=0;$('#drx').onclick=closeDr;var i=$('#pt_'+(k||'appr'));if(k&&i)i.focus();
 $('#ptsv').onclick=function(){var good=true;$$('[data-pti]').forEach(function(e){if(!setOwn(sym,e.dataset.pti,e.value))good=false});closeDr();render(true);toast(good?'ذخیره شد.':'این مرورگر اجازه ذخیره نداد.')}}
/* --- wiring --- */
function st(o){Object.assign(S,o);ls(VK,S);render(true)}
function find(){var i=$('#ptq');if(!i)return;S.q=i.value;ls(VK,S);var q=k0(S.q),n=0,A=$$('[data-ptq]');A.forEach(function(e){var y=!q||e.dataset.ptq.indexOf(q)>=0;e.hidden=!y;if(y)n++});$$('.pt-x').forEach(function(e){e.hidden=!A.length||n>0})}
function bind(){var y=$('#pty');if(y){y.value=S.y;y.onchange=function(){st({y:y.value})}}
 $$('[data-ptv]').forEach(function(b){b.onclick=function(){st({v:b.dataset.ptv})}});$$('[data-ptk]').forEach(function(b){b.onclick=function(){st({k:b.dataset.ptk,v:S.v==='co'?'firm':S.v})}});$$('[data-pts]').forEach(function(b){b.onclick=function(){st({s:b.dataset.pts})}});
 $$('[data-pte]').forEach(function(b){b.onclick=function(){edit(b.dataset.pte,b.dataset.k||(S.k!=='all'&&!b.closest('table')&&b.closest('.panel')&&cur==='org'?S.k:null))}});
 var m=$('#ptm');if(m)m.onchange=function(){st({miss:m.checked})};var q=$('#ptq');if(q){q.oninput=find;if(S.q)find()}
 var o=$('#ptout');if(o)o.onclick=give;var i=$('#ptin');if(i)i.onchange=function(){var fl=i.files[0];if(!fl)return;fl.text().then(function(t){var n=merge(t);render(true);$('#ptmsg').textContent=n?fa(n)+' ورود تازه از فایل اضافه شد.':'همه ورودهای این فایل از قبل اینجا بود.'}).catch(function(e){$('#ptmsg').textContent=typeof e==='string'?e:'فایل خوانده نشد.'})};
 var j=$('#ptjb');if(j)j.onclick=function(){var w=$('#ptj').value,n=real(decodeURIComponent(cur.slice(4)));if(!w)return;OWN.alias[w]=n;keep();render(true);toast('یکی شد.')};
 $$('[data-ptu]').forEach(function(b){b.onclick=function(){delete OWN.alias[b.dataset.ptu];keep();render(true)}});
 $$('[data-ptx]').forEach(function(b){b.onclick=function(){xlRun(b,function(){return b.dataset.ptx==='one'?{name:'ipo-arkan-'+b.dataset.n.replace(/[\s\u200c]+/g,'-')+'-'+todayJ().replace(/\//g,'')+'.xlsx',sheets:sheets(pick(),b.dataset.n)}:{name:'ipo-arkan-'+todayJ().replace(/\//g,'')+'.xlsx',sheets:sheets(pick())}})}})}
/* --- the dashboard's short version, and links beside a record's own words --- */
function conc(R){var L=links(R),F=firms(L),h=ROLES.slice(0,4).map(function(k){var o=F.filter(function(x){return x.k[k[0]]}).sort(function(a,b){return b.k[k[0]].length-a.k[k[0]].length||(a.n<b.n?-1:1)}).slice(0,6);return o.length?hbars(o.map(function(x){return [fl(x.n),x.k[k[0]].length]}),k[1]+' ('+fa(known(R,k[0]).length)+' از '+fa(R.length)+' شرکت داده دارد)',function(v){return fa(v)}):''}).join('');
 return h?'<div class="panel"><h2>چه نهادهایی بیشترین عرضه را داشتند</h2><div class="vgrid">'+h+'</div><p class="muted" style="font-size:11.5px">عدد، تعداد عرضه است. فهرست کامل با فیلتر و ورود دستی در <a href="#org">ارکان عرضه</a>.</p></div>':''}
function recl(r,k){if(!RN[k])return '';var c=cellOf(r,k);return c?'<div class="pt-ch" style="margin-top:3px">'+c.p.map(function(p){return '<a class="pt-add" href="'+href(p.n)+'">همه عرضه‌های '+esc(p.n)+'</a>'}).join('')+'</div>':''}
/* --- Excel --- */
function sheets(R,n){var L=links(R),F=firms(L);if(n)L=L.filter(function(l){return l.n===n});
 var A=['ارکان، ردیف به ردیف',['نهاد','نقش','نماد','نام شرکت','بورس','تاریخ عرضه','ارزش عرضه (همت)','فاصله قیمت نهایی از مبنا','بازده از عرضه (تعدیل‌شده)','متن منبع','منبع','ورود خودم'],
  L.slice().sort(function(a,b){return a.n<b.n?-1:a.n>b.n?1:a.r.d<b.r.d?1:-1}).map(function(l){var r=l.r;return [l.n,RN[l.k],r.sym,r.name,EXN[r.ex],r.d,NB(r.ov),PCT(r.disc),r.ret?{v:r.ret.v,f:'0.0%'}:null,l.c.t,LK(srcLabel(r,l.c.key),srcUrl(r,l.c.key)),l.c.own?'بله':'']}),[]];
 if(n)return [A];
 return [['ارکان، هر شرکت',['نماد','نام شرکت','بورس','تاریخ عرضه'].concat(ROLES.map(function(k){return k[1]})),late(R).map(function(r){return [r.sym,r.name,EXN[r.ex],r.d].concat(ROLES.map(function(k){var c=cellOf(r,k[0]);return c?c.p.map(function(p){return p.n}).join('، ')+(c.note?' ('+c.note+')':'')+(c.own?' [ورود خودم]':''):null}))}).concat([[{v:'شرکت‌هایی که داده دارند',b:1},null,null,null].concat(ROLES.map(function(k){return known(R,k[0]).length+' از '+R.length}))]),[]],
  ['ارکان، تجمعی',['نهاد'].concat(ROLES.map(function(k){return k[1]}),['همه عرضه‌ها','بورس تهران','فرابورس','ارزش عرضه‌ها (همت)']),F.slice().sort(function(a,b){return b.R.length-a.R.length||(a.n<b.n?-1:1)}).map(function(x){return [x.n].concat(ROLES.map(function(k){return (x.k[k[0]]||[]).length||null}),[x.R.length,x.R.filter(function(r){return r.ex==='TSE'}).length,x.R.filter(function(r){return r.ex==='IFB'}).length,NB(ov(x.R))])}),[]],A]}
return {view:view,firm:firm,bind:bind,edit:edit,mine:mine,setOwn:setOwn,split:split,k0:k0,merge:merge,pack:pack,conc:conc,recl:recl,sheets:sheets,links:links,firms:firms,known:known,is:function(k){return !!RN[k]},ROLES:ROLES,state:S}
})();
