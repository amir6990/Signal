const fs=require('fs');const L=require('../l27/load.js');
const mem={};const store={get:(k,d)=>k in mem?JSON.parse(mem[k]):d,getRO:(k,d)=>k in mem?JSON.parse(mem[k]):d,set:(k,v)=>{mem[k]=JSON.stringify(v);return true}};
globalThis.Hub={util:{store}};['cycles','modellab','ammim','ammimlab','ammimlive'].forEach(m=>require('/home/claude/hub/js/core/'+m+'.js'));
const AV=Hub.ammimlive;Hub.tradeEngine={prep:L.prep};
const S=L.stocks().filter(s=>s.cls==='stock'&&s.rows.length>=750).slice(0,400);
// store in the app's format
const data={};S.forEach(s=>data[s.sym]={px:s.rows});mem['hub.sigstocks.v1']=JSON.stringify({meta:{},watch:[],data});
const cal=[...new Set(S.flatMap(s=>s.rows.map(r=>r.date)))].sort((a,b)=>a-b);const nCal=cal.length;
function fake(D,plant){const by={};S.forEach(s=>{const t=s.rows.findIndex(r=>r.date===D);if(t<0||t+22>=s.rows.length&&plant==='future')return;let sc=Math.random()*2-1;if(plant==='future'&&t+20<s.rows.length){const r=s.rows[t+20].close/(s.rows[t+1].open||s.rows[t+1].close)-1;sc=Math.max(-1,Math.min(1,r*3+(Math.random()-.5)*.6));}by['s:'+s.sym]={fam:'stock',h:{20:{d:D,p:{T1:[0.5+sc/2,0.5-sc/2]}}}}});return {by}}
let ok=true;const chk=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)ok=false};
// 1) a date 60 sessions before the end (resolvable) with a planted edge; a date 5 sessions before the end (not resolvable)
const Dold=cal[nCal-70],Dnew=cal[nCal-6];
chk('log old date',AV.rankLog(fake(Dold,'future'))>100);chk('idempotent',AV.rankLog(fake(Dold,'future'))===0);chk('log recent date',AV.rankLog(fake(Dnew,'x'))>100);
chk('partial cross-section refused',AV.rankLog({by:Object.fromEntries(Object.entries(fake(cal[nCal-30],'x').by).slice(0,20))})===0);
const g1=AV.rankGrade();chk('grades exactly the resolvable date',g1===1);chk('second grade does nothing',AV.rankGrade()===0);
const G=JSON.parse(mem['hub.amrank.v1']);const r=G.res[Dold];console.log('res',r.n,'all',r.all.toFixed(4),'q20',r.q[0.2].toFixed(4),'t0.4',JSON.stringify(r.t[0.4]));
chk('recent date still pending',!G.res[Dnew]);chk('planted edge visible: q20 > all',r.q[0.2]>r.all+0.01);chk('q ordering 5>20>50 (planted)',r.q[0.05]>=r.q[0.2]&&r.q[0.2]>=r.q[0.5]);
// 2) independent recomputation of the date's numbers with plain code (same entry/exit/cost rules)
const E=G.dates[Dold];let rs=[],sc=[];E.i.forEach((si,j)=>{const sym=G.syms[si].slice(2),s=S.find(x=>x.sym===sym),rows=s.rows,t=rows.findIndex(x=>x.date===Dold),e=t+1;const lk=i=>rows[i].high===rows[i].low&&rows[i].yclose>0&&rows[i].close>rows[i].yclose;if(lk(t)||lk(e))return;const X=L.prep(rows);const o=X.o[e],c=X.c[t+20];if(!(o>0)||t+20>=X.n)return;rs.push(c/o-1-0.022);sc.push(E.s[j]/1e4);});
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;const idx=sc.map((_,i)=>i).sort((a,b)=>sc[b]-sc[a]);const k=Math.floor(rs.length*.2);
chk('executable count matches ('+rs.length+' vs '+r.n+')',rs.length===r.n);chk('mean of all matches',Math.abs(mean(rs)-r.all)<1e-9);chk('top-20% mean matches',Math.abs(mean(idx.slice(0,k).map(i=>rs[i]))-r.q[0.2])<1e-9);
// 3) statistics on a long synthetic register (planted edge) and a null register
function mk(n,edge){const G={order:[],res:{},from:1};for(let i=0;i<n;i++){const d=20240101+i;G.order.push(d);const all=0.01*(Math.random()-.5);G.res[d]={n:300,all,q:{0.05:all+edge,0.1:all+edge,0.2:all+edge+0.004*(Math.random()-.5),0.3:all,0.5:all},t:{0.2:{n:50,m:all+edge},0.4:{n:5,m:all}}};}return G}
let st=AV.rankStats(mk(100,0.0128));chk('look 0 at 100 dates',st.look===0&&st.verdict==='collect');st=AV.rankStats(mk(230,0.0128));chk('look 1 + confirmed with edge',st.look===1&&st.verdict==='confirmed');
let fp=0;for(let b=0;b<40;b++){const s2=AV.rankStats(mk(230,0));if(s2.verdict==='confirmed')fp++}console.log('null register false-confirm',fp+'/40');chk('null rarely confirms (≤ 3/40)',fp<=3);
console.log(ok?'ALL PASS':'SOME FAIL');
