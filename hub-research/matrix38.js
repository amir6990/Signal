// directive 38 — consolidated H1–H10 status table (reads the published research.json; computes nothing new)
const fs=require('fs'),path=require('path'),DATA=process.env.DATA_DIR||path.join(__dirname,'..','hub','data');
const s=JSON.parse(fs.readFileSync(path.join(DATA,'research.json'))).stores['hub.research.v1'];
const STF={approved:'تأییدشده',trial:'آزمایشی',rejected:'ردشده',none:'بدون برتری'},H=[1,2,3,4,5,6,7,8,9,10],TG=['T1','T2','T3','T4','T5','T6'];
const fams=[...new Set(s.res.map(r=>r.f))].sort(),out=[],cnt={};
out.push('| کلاس | افق | '+TG.join(' | ')+' |','|'+'---|'.repeat(TG.length+2));
fams.forEach(f=>H.forEach(h=>{const row=TG.map(tg=>{const r=s.res.find(x=>x.f===f&&x.h===h&&x.tg===tg);if(!r)return '—';const c=(s.replay||{})[f+'|'+h+'|'+tg];const g=c&&c.grade?c.grade:(r.st==='approved'||r.st==='trial'?'?':'');
  const key=r.st+(g?':'+g:'');cnt[key]=(cnt[key]||0)+1;return STF[r.st]+(g?' · '+g:'');});if(row.every(x=>x==='—'))return;out.push('| '+f+' | H'+h+' | '+row.join(' | ')+' |');}));
const tot={};Object.keys(cnt).forEach(k=>{const [st,g]=k.split(':');tot[st]=(tot[st]||0)+cnt[k];});
const md='# وضعیت نهایی سلول‌های H1 تا H10\n\nتولید: '+new Date().toISOString()+'\n\nشمار: '+Object.keys(tot).map(k=>STF[k]+' '+tot[k]).join('، ')+'\n\nدرجه‌ها (فقط تأییدشده/آزمایشی): '+['A','B','C','X','?'].map(g=>g+' '+Object.keys(cnt).filter(k=>k.endsWith(':'+g)).reduce((a,k)=>a+cnt[k],0)).join('، ')+'\n\n'+out.join('\n')+'\n';
fs.writeFileSync(path.join(__dirname,'d38','matrix-H1-H10.md'),md);console.log(md.split('\n').slice(0,6).join('\n'));
