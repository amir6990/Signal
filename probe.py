import numpy as np, json, gzip, sys
Z=np.load('/tmp/s/panel.npz',allow_pickle=True); S=np.load('/tmp/s/smart-flows.npz',allow_pickle=True); si={str(c):j for j,c in enumerate(S['codes'])}; q=np.array([si[str(c)] for c in Z['codes']]); g=lambda k,i:S[k][i].astype(float)[q]
di={int(d):i-len(Z['dates']) for i,d in enumerate(Z['dates'])}
if sys.argv[1]=='need':
    i=di[20261230]; tr=np.isfinite(Z['ret'][i])&(Z['val'][i]>0); B=g('buy_I_Volume',i)+g('buy_N_Volume',i); r=B*Z['close'][i]/Z['val'][i]; o=np.where(tr&~(abs(r-1)<=.02))[0]; k=np.where(tr&(abs(r-1)<=.02))[0]
    json.dump(dict(days=[20261229,20261230],names=[[str(Z['codes'][j]),str(Z['meta'][j,0])] for j in list(o[:40])+list(k[:20])]),open('/tmp/need.json','w')); sys.exit()
ci={str(c):j for j,c in enumerate(Z['codes'])}
def cmp(rows,d,lab):
    i=di[d]; a=[];b=[];ob=0;nb=0
    for x in rows:
        j=ci.get(x['insCode'])
        if j is None or not Z['val'][i,j]>0 or not np.isfinite(Z['ret'][i,j]): continue
        n=(x['buy_I_Volume'] or 0)+(x['buy_N_Volume'] or 0); o=S['buy_I_Volume'][i,q[j]]+S['buy_N_Volume'][i,q[j]]; c=Z['close'][i,j]; a.append(n*c/Z['val'][i,j]); b.append(n/o if o>0 else np.nan)
        s=str(Z['meta'][j,0])
        if np.isfinite(o): ob+=(S['buy_I_Volume'][i,q[j]]-S['sell_I_Volume'][i,q[j]])*c/1e13; nb+=(x['buy_I_Volume']-x['sell_I_Volume'])*c/1e13
    a=np.array(a);b=np.array(b); print(lab,'names',len(a),'new flow/value off >2%',(abs(a-1)>.02).sum(),'new/old volume >1.001:',(b>1.001).sum(),'<0.999:',(b<.999).sum(),'median',np.nanmedian(b),'p95',np.nanpercentile(b,95),'old had none',np.isnan(b).sum(),'net of the same names old %.3f new %.3f hemat'%(ob,nb))
L=json.load(gzip.open('/tmp/late.json.gz')); cmp(L['live']['ct']['clientTypeAllDto'],20261230,'today now'); H=json.load(gzip.open('/tmp/hist.json.gz')); cmp(H['20261229'],20261229,'10/08 history'); cmp(H.get('20261230',[]),20261230,'10/09 history')
A={x['insCode']:x for x in L['live']['ct']['clientTypeAllDto']}; r=[(x['buy_I_Volume']+x['buy_N_Volume'])/max(1,A[x['insCode']]['buy_I_Volume']+A[x['insCode']]['buy_N_Volume']) for x in H.get('20261230',[]) if x['insCode'] in A]; r=np.array(r); print('history against the late read, same day: names',len(r),'equal',int((abs(r-1)<1e-6).sum()),'min max',r.min() if len(r) else None,r.max() if len(r) else None); v=[abs(x['buy_I_Value']/(x['buy_I_Volume']*Z['close'][di[20261229],ci[x['insCode']]])-1) for x in H['20261229'] if x['insCode'] in ci and x['buy_I_Volume'] and x['buy_I_Value']]; print('rial value given',len(v),'against volume x close: median diff',np.median(v) if v else None)
