const L=require('../lib/load.js');process.env.DATA_DIR=process.env.DATA_DIR||'/home/claude/signal/hub/data';
const items=L.stocks().concat(L.tgju());const H=40,F=20;
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const ev=[];let na=0;
for(const it of items){if(!it.rows||it.rows.length<1000)continue;const X=L.prep(it.rows);const c=X.c,n=X.n;if(c.some(v=>!(v>0)))continue;na++;
  const mu=Math.log(c[n-1]/c[0])/n; // asset unconditional drift (in-sample, benchmark only)
  const lr=new Float64Array(n);for(let i=1;i<n;i++)lr[i]=Math.log(c[i]/c[i-1]);let pk=0,pki=0,tr=1e99,tri=0,last=-99;
  for(let t=1;t<n-H;t++){ if(c[t]>=pk){pk=c[t];pki=t;tr=c[t];tri=t;} if(c[t]<tr){tr=c[t];tri=t;}
    const dd=1-c[t]/pk, tau=t-pki; if(dd<0.10)continue;
    let sg=0;for(let k=Math.max(1,t-59);k<=t;k++)sg+=lr[k]*lr[k];sg=Math.sqrt(sg/Math.min(60,t))*Math.sqrt(20);if(!(sg>0))continue;const b=c[t]/tr-1; if(b<Math.max(0.05,1.0*sg))continue; if(t-last<10)continue; last=t;
    let nl=0;for(let k=1;k<=H;k++)if(c[t+k]<tr){nl=1;break;}
    const fv=Math.log(c[t+F]/c[t])-mu*F;if(!isFinite(fv))continue;ev.push({a:it.key,d:X.d[t],dd,tau,b,nl,sg,f:fv});}
}
const dates=ev.map(e=>e.d).sort((a,b)=>a-b),med=dates[dates.length>>1];
const month=d=>Math.floor(d/100);
const dq=[0.15,0.25].map(q=>q);const bucket=(v,cuts)=>cuts.findIndex(c=>v<c)<0?cuts.length:cuts.findIndex(c=>v<c);
const ddC=[0.15,0.25],tauC=(()=>{const t=ev.map(e=>e.tau).sort((a,b)=>a-b);return[t[Math.floor(t.length/3)],t[Math.floor(2*t.length/3)]];})();
const zs=ev.map(e=>e.dd/e.sg).sort((a,b)=>a-b),zC=[zs[Math.floor(zs.length/3)],zs[Math.floor(2*zs.length/3)]];ev.forEach(e=>{e.db=bucket(e.dd/e.sg,zC);e.tb=bucket(e.tau,tauC);});
function eff(S,key){ // stratified by depth: mean(outcome | tau high) - mean(outcome | tau low), weighted over depth strata
  let num=0,w=0;for(let d=0;d<3;d++){const lo=S.filter(e=>e.db===d&&e.tb===0),hi=S.filter(e=>e.db===d&&e.tb===2);if(lo.length<20||hi.length<20)continue;
    const m=a=>a.reduce((s,e)=>s+e[key],0)/a.length;const ww=Math.min(lo.length,hi.length);num+=ww*(m(hi)-m(lo));w+=ww;}return w?num/w:NaN;}
function boot(S,key){const ms={};S.forEach(e=>{(ms[month(e.d)]=ms[month(e.d)]||[]).push(e);});const ks=Object.keys(ms),est=eff(S,key),bs=[];
  for(let r=0;r<1000;r++){const smp=[];for(let i=0;i<ks.length;i++)smp.push(...ms[ks[Math.floor(rnd()*ks.length)]]);const v=eff(smp,key);if(isFinite(v))bs.push(v);}
  bs.sort((a,b)=>a-b);const p=2*Math.min(bs.filter(v=>v<=0).length,bs.filter(v=>v>=0).length)/bs.length;return{est,p:Math.max(p,1/bs.length),lo:bs[Math.floor(bs.length*0.025)],hi:bs[Math.floor(bs.length*0.975)]};}
const out={assets:na,events:ev.length,baseNewLow:ev.reduce((s,e)=>s+e.nl,0)/ev.length,byDepth:[0,1,2].map(d=>{const s=ev.filter(e=>e.db===d);return{d,n:s.length,newLow:s.reduce((x,e)=>x+e.nl,0)/s.length};}),byTau:[0,1,2].map(t=>{const s=ev.filter(e=>e.tb===t);return{t,n:s.length,newLow:s.reduce((x,e)=>x+e.nl,0)/s.length,f20:s.reduce((x,e)=>x+e.f,0)/s.length};}),tauCuts:tauC,tests:[]};
for(const key of['nl','f']){const A=boot(ev,key),P=boot(ev.filter(e=>e.d<=med),key),Q=boot(ev.filter(e=>e.d>med),key);out.tests.push({key,all:A,pre:P,post:Q});}
// BH over the p-values of 'all'
const ps=out.tests.map(t=>t.all.p),o=ps.map((p,i)=>[p,i]).sort((a,b)=>a[0]-b[0]);o.forEach((x,r)=>{out.tests[x[1]].bhPass=x[0]<=0.05*(r+1)/ps.length;});
out.tests.forEach(t=>{t.promote=t.bhPass&&Math.sign(t.pre.est)===Math.sign(t.post.est)&&Math.sign(t.pre.est)!==0&&(t.key==='nl'?Math.abs(t.all.est)>=0.05:Math.abs(t.all.est)>=0.012)&&t.pre.p<0.1&&t.post.p<0.1;});
require('fs').writeFileSync('d47/e1-results.json',JSON.stringify(out,null,1));console.log(JSON.stringify(out,null,1));
// robustness: by class and by year (effect of tau on new-low, depth-stratified)
const rob={};const cls=a=>a.startsWith('s:')?'stocks':'gold_fx';
['stocks','gold_fx'].forEach(c=>{const S=ev.filter(e=>cls(e.a)===c);rob[c]={n:S.length,est:eff(S,'nl'),f:eff(S,'f')};});
const yrs={};ev.forEach(e=>{const y=Math.floor(e.d/10000);(yrs[y]=yrs[y]||[]).push(e);});
rob.byYear=Object.keys(yrs).sort().filter(y=>yrs[y].length>300).map(y=>({y,n:yrs[y].length,est:+eff(yrs[y],'nl').toFixed(3)}));
out.robust=rob;require('fs').writeFileSync('d47/e1-results.json',JSON.stringify(out,null,1));console.log('ROB',JSON.stringify(rob));
