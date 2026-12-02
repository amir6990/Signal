// directive 38, addendum L5 — survivorship break-even sensitivity (no delisting rate is asserted). env OUT dirs (default main + h29)
const fs=require('fs'),path=require('path'),OUTS=(process.env.OUTS||'/home/claude/d38out,/home/claude/d38out/h29').split(',');
const L=[0.25,0.5,1],LAM=[0.01,0.02,0.05,0.10,0.20,0.50],rows=[];
OUTS.forEach(d=>{if(!fs.existsSync(d))return;fs.readdirSync(d).filter(f=>/^replay38-stock-h\d+\.json$/.test(f)).forEach(f=>{const R=JSON.parse(fs.readFileSync(path.join(d,f)));const c=R.cells.T5;if(!c||!c.nolock)return;
 ['live','hold'].forEach(w=>{const r=c.nolock[w]&&c.nolock[w].ret;if(!r||r.mean==null)return;const be={};L.forEach(l=>be[l]=+(r.mean*250/(R.h*l)).toFixed(4));
  const net={};LAM.forEach(lam=>{net[lam]={};L.forEach(l=>net[lam][l]=+(r.mean-lam*R.h/250*l).toFixed(5));});
  rows.push({h:R.h,w,n:r.n,mean:r.mean,pf:r.pf,breakEvenLambda:be,netMean:net});});});});
rows.sort((a,b)=>a.h-b.h||a.w.localeCompare(b.w));
fs.writeFileSync(path.join(OUTS[0],'surv38.json'),JSON.stringify({at:new Date().toISOString(),note:'λ = annual probability a held stock suffers total/partial loss event L unseen in the data; break-even λ* = mean·250/(h·L). No λ is asserted.',rows}));
rows.forEach(r=>console.log('h'+r.h,r.w,'n='+r.n,'mean='+(r.mean*100).toFixed(2)+'%','λ* (L=25/50/100%):',L.map(l=>(r.breakEvenLambda[l]*100).toFixed(0)+'%').join(' / ')));
