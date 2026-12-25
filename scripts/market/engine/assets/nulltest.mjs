// How often would luck pass the whole gate? Each run keeps the real days, costs, common moves and long-run drift of a class but flips the sign of
// every day's surprise, so no timing rule can have skill; prices are carried on to the end of the watch and every day of it is read.
// The full method is repeated: thirteen rules, the yearly choice, the gate. Research tool, not part of any workflow.
// Usage: node scripts/market/engine/assets/nulltest.mjs gold|fx|crypto|world [runs] [seconds] [seed]
import fs from 'node:fs';
import * as K from './rules.mjs';
import * as R from './run.mjs';
const R0=new URL('../../../../',import.meta.url).pathname;
const id=process.argv[2],SIMS=+(process.argv[3]||400),TL=+(process.argv[4]||300)*1000,rd=f=>JSON.parse(fs.readFileSync(R0+f)),isF=Number.isFinite;
const S=R.loadSeries({ref:rd('market/data/engine/ref.json'),store:rd('hub/data/tgju.json'),hist:rd('market/data/engine/crypto-hist.json'),now:Date.UTC(2026,11,25,6)});
const C=R.CLASSES[id],G=R.GATE,keys=C.list.map(x=>x[0]).concat((C.more||[]).map(k=>'c:'+k)).filter(k=>(S[k]||[]).length>K.WARM+60);
const dates=[...new Set(keys.flatMap(k=>S[k].map(r=>r[0])))].sort((a,b)=>a-b),ix=new Map(dates.map((d,i)=>[d,i])),N=dates.length;
const L=keys.map(k=>{const v=new Float64Array(N).fill(NaN);S[k].forEach((r,i)=>{if(i)v[ix.get(r[0])]=Math.log(r[1]/S[k][i-1][1])});const q=[...v].filter(isF),m=q.reduce((a,b)=>a+b,0)/q.length;return{v,m}});
const fair=id==='gold'?keys.map(k=>{const x=C.list.find(q=>q[0]===k);return R.premium(S[k],S['g:ons'],S.usd,x[3],x[4])}):null;
const add=(d,n)=>{const t=new Date(Date.UTC(Math.floor(d/1e4),Math.floor(d/100)%100-1,d%100)+n*864e5);return t.getUTCFullYear()*1e4+(t.getUTCMonth()+1)*100+t.getUTCDate()};
const XN=Math.round(C.yr*5.02),xd=[];for(let i=1;i<=XN;i++)xd.push(add(dates[N-1],Math.round(i*365.25/C.yr)));const all=dates.concat(xd);
const LK=all.filter(d=>d>=R.PLAN.first&&d<=R.PLAN.last);LK.unshift(dates[N-1]);
let seed=+process.argv[5]||11;const rnd=()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const names=Object.keys(K.RULES).filter(r=>!K.RULES[r].need||id==='gold'),out=[],T0=Date.now();
for(let s=0;s<SIMS&&Date.now()-T0<TL;s++){
 const src=[];for(let i=0;i<N;i++)src.push(i);const lo=Math.max(0,N-Math.round(C.yr*8));while(src.length<all.length){const a=lo+Math.floor(rnd()*(N-lo-20));for(let q=0;q<20&&src.length<all.length;q++)src.push(a+q)}
 const sg=src.map(()=>rnd()<.5?-1:1);
 const rows=L.map(({v,m},k)=>{let p=Math.log(100);const o=[];for(let i=0;i<all.length;i++){let x=v[src[i]];if(!isF(x)){if(i<N)continue;x=m}p+=m+sg[i]*(x-m);o.push([all[i],Math.exp(p)])}return o});
 const F=fair&&fair.map((f,k)=>{const h=Math.floor(rnd()*f.length);return rows[k].map((_,i)=>f[(i+h)%f.length])});
 const pos={},runs={};for(const r of names){pos[r]=rows.map((q,i)=>K.RULES[r].f(q.map(z=>z[1]),F&&F[i]).p);runs[r]=rows.map((q,i)=>K.run(q,pos[r][i],C.rt))}
 const wf=rows.map(q=>new Array(q.length).fill(0)),pl={};for(const r of names)pl[r]=K.pool(runs[r],C.rt);
 for(let y=C.from;y<=2031;y++){let b=null,bs=-Infinity;for(const r of names){const P=pl[r].filter(x=>x.d<=y*1e4);if(P.length<500)continue;const q=K.stats(P,C.yr).s.sh;if(q>bs){bs=q;b=r}}if(b)rows.forEach((q,k)=>q.forEach((x,t)=>{if(Math.floor(x[0]/1e4)===y)wf[k][t]=pos[b][k][t]}))}
 const W=rows.map((q,i)=>K.run(q,wf[i],C.rt)),a=C.from*1e4,PA=K.pool(W,C.rt,a),res=[];
 // every day of the watch is read: first a coarse net of dates, then closer wherever the chance figure comes near the line, down to single days
 const oth=(z)=>{const T=K.trStats(W.flatMap(q=>q.tr.filter(t=>t.d>=a&&t.dx<=z)),C.rt),P=PA.filter(x=>x.d<=z),st=K.stats(P,C.yr),Y=Math.floor(z/1e4),by={};let l2=1;P.forEach(x=>{const y=Math.floor(x.d/1e4);by[y]=(by[y]||1)*(1+x.s);if(y>=Y-1)l2*=1+x.s});const ys=Object.values(by);
  return T.n>=G.n&&T.c2>0&&(T.pf>=G.pf||T.pf===null)&&ys.filter(v=>v>1).length/ys.length>=G.years&&l2>1&&st.s.dd>=st.b.dd};
 const pc=new Map(),pv=(i)=>{if(!pc.has(i))pc.set(i,K.shiftTest(W,C.rt,a,LK[i]).p);return pc.get(i)};
 const M=LK.length-1,q1=Math.round(M/21),net=(from,to,st)=>{const o=[];for(let i=from;i<to;i+=st)o.push(i);o.push(to);return o};
 const day=new Set();const A=net(0,M,q1);A.forEach(i=>day.add(i));
 for(let k=1;k<A.length;k++)if(Math.min(pv(A[k-1]),pv(A[k]))<=2.2*0.05){const B=net(A[k-1],A[k],5);B.forEach(i=>day.add(i));for(let m=1;m<B.length;m++){const lo=Math.min(pv(B[m-1]),pv(B[m]));if((lo<=0.028&&lo>0.008)||(lo<=0.07&&lo>0.035))for(let i=B[m-1];i<=B[m];i++)day.add(i);}}
 for(const i of [...day].sort((x,y)=>x-y)){const p=pv(i);if(p<=0.05)res.push([i,+p.toFixed(5),oth(LK[i])?1:0]);}
 out.push(res);
}
const sh=(f)=>(100*out.filter(f).length/out.length).toFixed(1)+'%';
for(const lim of [0.05,G.p])console.log(id,out.length+' runs','chance line '+lim,'· passes by luck on the first day '+sh(x=>x.some(q=>!q[0]&&q[2]&&q[1]<=lim)),'· on any day of the watch '+sh(x=>x.some(q=>q[2]&&q[1]<=lim)),'· (chance line alone '+sh(x=>x.some(q=>q[1]<=lim))+')');
