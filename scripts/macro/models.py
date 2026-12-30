"""Altis Macro · forecast models, re-fitted by the cloud run whenever a new month of data has arrived.

    python scripts/macro/models.py [macro/data/models.json]

Reads macro/data.js and macro/data/latest.json; writes the file only when some model has a newer last month than the copy in use.
All methods are tested outside the estimation sample against a naive benchmark. Rule used everywhere: candidates are compared on the first
60% of test origins, the winner is then judged only on the last 40%. It counts as 'confirmed' only if its RMSE there is lower than the
benchmark's and a one-sided Diebold-Mariano test (HLN small-sample correction) gives p<0.10. Needs numpy."""
import collections, json, math, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..'); MAC = os.path.join(ROOT, 'macro'); OUTF = next((a for a in sys.argv[1:] if not a.startswith('--')), os.path.join(MAC, 'data', 'models.json')); H = 12
sys.path.insert(0, HERE)


def series():
    """The page's own data: the built-in series with the cloud file on top, and the inflation rates that follow from the index."""
    t = open(os.path.join(MAC, 'data.js'), encoding='utf8').read(); B = json.loads(t[t.index('{'):t.rindex('}') + 1]); S = B['series']
    try: L = json.load(open(os.path.join(MAC, 'data', 'latest.json'), encoding='utf8')).get('pts') or {}
    except (OSError, ValueError): L = {}
    base = {k: v['data'][-1][0] if v['data'] else '' for k, v in S.items()}
    for k, v in L.items():
        if k in S and S[k]['data']:
            d = dict(map(tuple, S[k]['data'])); d.update({p: x for p, x in v.items() if not k.startswith(('ir_usd', 'ir_gold18', 'ir_coin')) or p > base[k]}); S[k]['data'] = [list(x) for x in sorted(d.items())]
    ix = dict(map(tuple, S['ir_cpi_idx']['data']))
    for p in sorted(ix):
        q = '%d-%02d' % ((int(p[:4]) * 12 + int(p[5:7]) - 2) // 12, (int(p[5:7]) - 2) % 12 + 1)
        if p > base['ir_cpi_m'] and q in ix: S['ir_cpi_m']['data'].append([p, (ix[p] / ix[q] - 1) * 100])
    # the statistical centre's index goes on with the published yearly rate (or the monthly one), as on the page (engine.js, derive)
    j = dict(map(tuple, S['ir_sci_idx']['data'])); y = dict(map(tuple, S['ir_sci_yoy']['data'])); m = dict(map(tuple, S['ir_sci_m']['data'])); p = max(j)
    while True:
        t = int(p[:4]) * 12 + int(p[5:7]); q = '%d-%02d' % (t // 12, t % 12 + 1); o = '%d-%s' % (int(q[:4]) - 1, q[5:])
        if q in y and o in j: j[q] = j[o] * (1 + y[q] / 100)
        elif q in m: j[q] = j[p] * (1 + m[q] / 100)
        else: break
        p = q
    S['ir_sci_idx']['data'] = [list(x) for x in sorted(j.items())]
    return S, B['models']


S, BAKED = series()
def D(id): return [p for p,_ in S[id]['data']],np.array([v for _,v in S[id]['data']],float)
def tcdf(t,df):
    # Student t CDF by numerical integration (no scipy needed)
    x=np.linspace(0,abs(t),20001); c=math.exp(math.lgamma((df+1)/2)-math.lgamma(df/2))/math.sqrt(df*math.pi)
    a=np.trapezoid(c*(1+x*x/df)**(-(df+1)/2),x); return 0.5+a if t>0 else 0.5-a
def dm(eb,em,h):
    d=eb**2-em**2; n=len(d); m=d.mean(); u=d-m
    v=(u@u)/n
    for k in range(1,h): v+=2*(1-k/h)*(u[k:]@u[:-k])/n     # Bartlett weights keep the variance positive
    if v<=0 or n<8: return None
    t=m/math.sqrt(v/n)*math.sqrt(max((n+1-2*h+h*(h-1)/n)/n,1e-9)); return float(1-tcdf(t,n-1))
def ols(X,y):
    b,*_=np.linalg.lstsq(X,y,rcond=None); return b
def ar_iter(g,p,h,seas=None):
    """AR(p) with constant on growth g, iterated; returns the cumulated h-step path"""
    n=len(g); Y=g[p:]; X=np.column_stack([np.ones(n-p)]+[g[p-i-1:n-i-1] for i in range(p)]); b=ols(X,Y)
    x=list(g); out=[]
    for i in range(h):
        out.append(b[0]+sum(b[1+j]*x[-1-j] for j in range(p))); x.append(out[-1])
    return np.array(out)
# ----- growth-type targets: functions return the h future monthly log growths, given history
def m_zero(g,h,**k): return np.zeros(h)
def m_drift(g,h,**k): return np.full(h,g.mean())
def m_avg(w): return lambda g,h,**k: np.full(h,g[-w:].mean())
def m_ar(p): return lambda g,h,**k: ar_iter(g,p,h)
def m_shrink(g,h,**k): return np.full(h,.5*g[-12:].mean()+.5*g.mean())
def m_seas(mon):
    def f(g,h,t0=None,**k):   # AR(1) around month-of-year means
        idx=np.array([(t0+i)%12 for i in range(len(g))]); mu=np.array([g[idx==m].mean() for m in range(12)]); r=g-mu[idx]
        b=(r[1:]@r[:-1])/(r[:-1]@r[:-1]); o=[];last=r[-1]
        for i in range(h): last*=b; o.append(mu[(t0+len(g)+i)%12]+last)
        return np.array(o)
    return f
def m_fx(g,h,x=None,**k):
    """direct regression per horizon: average future CPI growth on own 3- and 12-month averages and the 3- and 12-month averages of USD growth"""
    n=len(g); o=np.zeros(h); cum=np.zeros(h)
    f=lambda t:[1,g[t-2:t+1].mean(),g[t-11:t+1].mean(),x[t-2:t+1].mean(),x[t-11:t+1].mean()]
    R=np.array([f(t) for t in range(11,n)])
    for j in range(1,h+1):
        Y=np.array([g[t+1:t+1+j].mean() for t in range(11,n-j)]); b=ols(R[:len(Y)],Y); cum[j-1]=j*(R[-1]@b)
    o[0]=cum[0]; o[1:]=np.diff(cum); return o
def m_fx1(g,h,x=None,**k):
    """AR(1) plus last month's USD growth, one step; the USD growth is assumed zero afterwards"""
    n=len(g); X=np.column_stack([np.ones(n-1),g[:-1],x[:-1]]); b=ols(X,g[1:]); a=g[-1]; u=x[-1]; o=[]
    for i in range(h): a=b[0]+b[1]*a+b[2]*u; u=0; o.append(a)
    return np.array(o)
def run_growth(per,g,bench,cands,start,x=None,t0=0,label=''):
    names=[bench[0]]+[c[0] for c in cands]; F={n:f for n,f in [bench]+cands}; n=len(g); org=list(range(start,n))   # origin = number of observations known
    P={k:{} for k in names}
    for t in org:
        for k in names: P[k][t]=np.cumsum(F[k](g[:t],H,x=None if x is None else x[:t],t0=t0))
    A={t:np.cumsum(g[t:t+H]) for t in org}
    res=dict(bench=bench[0],h={})
    E={k:{h:np.array([A[t][h-1]-P[k][t][h-1] for t in org if t+h<=n]) for h in range(1,H+1)} for k in names}
    return names,F,E,org
def judge(names,E,hs=(1,3,6,12)):
    b=names[0]; out=[]
    for h in hs:
        N=len(E[b][h]); 
        if N<24: continue
        c=int(N*.6); r=lambda e:float(np.sqrt((e**2).mean()))
        sel=min(names[1:],key=lambda k:r(E[k][h][:c])); eb,em=E[b][h][c:],E[sel][h][c:]
        p=dm(eb,em,h); rel=r(em)/r(eb)
        tab={k:dict(sel=r(E[k][h][:c]),test=r(E[k][h][c:]),all=r(E[k][h])) for k in names}
        out.append(dict(h=h,n=N,n_test=N-c,best=sel,rel=rel,p=p,ok=bool(rel<1 and p is not None and p<.10),rmse_b=r(eb),rmse_m=r(em),tab=tab))
    return out
def coverage(E,h,lo=.1,hi=.9,mn=24):
    """how often the 10-90 range, built only from errors already observed at that time, held the outturn"""
    c=[]
    for i in range(mn+h,len(E)):
        q=np.quantile(E[:i-h+1],[lo,hi]); c.append(q[0]<=E[i]<=q[1])
    return (float(np.mean(c)),len(c)) if len(c)>=12 else (None,len(c))
Q=[.05,.10,.25,.5,.75,.90,.95]
def scaled(E,h,sd,start,mn=24):
    """same coverage test, with errors divided by the volatility of the last 24 months known at the origin"""
    s=np.array([sd[start+i] for i in range(len(E))]); z=E/s; c=[]
    for i in range(mn+h,len(E)):
        q=np.quantile(z[:i-h+1],[.1,.9])*s[i]; c.append(q[0]<=E[i]<=q[1])
    return z,((float(np.mean(c)),len(c)) if len(c)>=12 else (None,len(c)))
def fan(E,use): return {h:[float(q) for q in np.quantile(E[use][h],Q)] for h in range(1,H+1)}
OUT={}
NM={'no-change':'همین رقم می‌ماند','drift':'رشد معمول همهٔ سال‌های گذشته','avg12':'ادامهٔ میانگین ۱۲ ماه اخیر','avg3':'ادامهٔ میانگین ۳ ماه اخیر','avg6':'ادامهٔ میانگین ۶ ماه اخیر','last':'ادامهٔ رشد ماه آخر','ar1':'ادامهٔ بخشی از حرکت ماه قبل','ar3':'ادامهٔ بخشی از حرکت سه ماه قبل','seas':'الگوی همین ماه در سال‌های قبل','shrink':'وسط راه میانگین ۱۲ ماه اخیر و میانگین بلندمدت','fxdir':'محاسبه از روی تورم و دلار','fx1':'حرکت ماه قبل به‌علاوهٔ دلار ماه قبل','ar1m':'ادامهٔ بخشی از حرکت ماه قبل و برگشت آرام به میانگین','ar2m':'ادامهٔ روند دو ماه اخیر و برگشت آرام به میانگین','mean5':'برگشت نیمه‌راه به میانگین ۵ ساله'}
def nextper(p,i,jal):
    y,m=int(p[:4]),int(p[5:7]); t=y*12+m-1+i; return '%d-%02d'%(t//12,t%12+1)
def pack(id,per,names,F,E,g,x,t0,level0,kind,extra={},start=None):
    J=judge(names,E); ok=[j for j in J if j['ok']]
    # one model for the whole path: the one confirmed at most horizons; otherwise the benchmark
    win={}
    for j in ok: win[j['best']]=win.get(j['best'],0)+1
    use=max(win,key=win.get) if win and max(win.values())>=2 else names[0]
    path=np.cumsum(F[use](g,H,x=x,t0=t0)) if F else None
    cov={h:coverage(E[use][h],h) for h in (1,3,6,12)}
    dg=g if kind=='growth' else np.diff(g,prepend=g[0]); sd=np.array([dg[max(0,t-24):t].std() if t>=12 else np.nan for t in range(len(dg)+1)]); st=start if start is not None else len(g)-len(E[use][1])
    sc={h:scaled(E[use][h],h,sd,st) for h in range(1,H+1)}; miss=lambda C:np.mean([abs(C[h][0]-.8) for h in (1,3,6,12) if C[h][0] is not None])
    c2={h:sc[h][1] for h in (1,3,6,12)}; vol=bool(miss(c2)<miss(cov)); q=fan(E,use)
    if vol: q={h:[float(v)*float(sd[-1]) for v in np.quantile(sc[h][0],Q)] for h in range(1,H+1)}
    alt=cov if vol else c2; cov=c2 if vol else cov
    zq={h:[float(v) for v in np.quantile(sc[h][0] if vol else E[use][h],Q)] for h in range(1,H+1)}
    # the record of what this method would have said at each past month, with ranges built only from errors known by then
    lg=[]
    for h in (3,12):
        e=E[use][h]; z=sc[h][0] if vol else e
        for i in range(max(24+h,len(e)-36),len(e)):
            t=st+i; s=sd[t] if vol else 1.0; qq=np.quantile(z[:i-h+1],[.1,.9])*s
            c=float(np.cumsum(F[use](g[:t],H,x=None if x is None else x[:t],t0=t0))[h-1]) if kind=='growth' else float(F[use](g[:t],H).cumsum()[h-1])
            lg.append([h,per[t-1],per[t+h-1],c,float(c+qq[0]),float(c+qq[1]),float(c+e[i])])
    o=dict(series=id,kind=kind,last=per[-1],level0=float(level0),use=use,confirmed=use!=names[0],judge=J,center=[float(v) for v in path],q=q,Q=Q,zq=zq,sd=float(sd[-1]),log=lg,vol_scaled=vol,coverage_alt={h:alt[h][0] for h in alt},periods=[nextper(per[-1],i,1) for i in range(1,H+1)],coverage={h:dict(rate=c[0],n=c[1]) for h,c in cov.items()},names={k:NM[k] for k in names},n_obs=len(g)); o.update(extra); return o
# ================= Iran CPI: the statistical centre's whole-country index leads the page; the central bank's urban index keeps its own forecast
uper,u=D('ir_usd'); ug=np.diff(np.log(u)); ud=dict(zip(uper[1:],ug))
C=[('last',m_avg(1)),('avg3',m_avg(3)),('avg6',m_avg(6)),('ar1',m_ar(1)),('ar3',m_ar(3)),('seas',m_seas(1)),('shrink',m_shrink),('fx1',m_fx1),('fxdir',m_fx)]
# CPI given a path of the dollar: own persistence plus distributed effect of USD growth
def feats(gs,xs,t): return [1,gs[t-1],np.mean(gs[t-12:t]),xs[t],np.mean(xs[t-3:t]),np.mean(xs[t-6:t-3]),np.mean(xs[t-12:t-6])]
def fit_cond(g,x):
    R=np.array([feats(g,x,t) for t in range(12,len(g))]); return ols(R,g[12:]),R
def path_cond(b,g,x,fut):
    gs=list(g); xs=list(x)+list(fut); o=[]
    for i in range(len(fut)): v=float(np.dot(b,feats(gs,xs,len(gs)))); gs.append(v); o.append(v)
    return np.array(o)
CPI={}
def cpi_models(id,cond,mper,g):
    n=len([p for p in mper if p in ud]); mper,g=mper[:mper.index(uper[1])+n],g[:mper.index(uper[1])+n]      # months whose dollar is known
    i0=mper.index(uper[1]); per=mper[i0:]; gc=g[i0:]; xc=np.array([ud[p] for p in per]); ix=S[id+'_idx']['data']
    names,F,E,org=run_growth(per,gc,('avg12',m_avg(12)),C,48,x=xc,t0=int(per[0][5:7])-1)
    OUT[id]=pack(id+'_idx',per,names,F,E,gc,xc,int(per[0][5:7])-1,dict(map(tuple,ix))[per[-1]],'growth')
    EC={h:[] for h in range(1,H+1)}
    for t in range(48,len(gc)):
        b,_=fit_cond(gc[:t],xc[:t]); f=xc[t:t+H]; p=np.cumsum(path_cond(b,gc[:t],xc[:t],f))
        for h in range(1,len(f)+1): EC[h].append(gc[t:t+h].sum()-p[h-1])
    EC={h:np.array(v) for h,v in EC.items()}; bcond,_=fit_cond(gc,xc); cj=[]
    for h in (1,3,6,12):
        c=int(len(EC[h])*.6); eb,em=E['avg12'][h][c:],EC[h][c:]; cj.append(dict(h=h,n_test=len(em),rmse_b=float(np.sqrt((eb**2).mean())),rmse_m=float(np.sqrt((em**2).mean())),rel=float(np.sqrt((em**2).mean()/(eb**2).mean())),p=dm(eb,em,h)))
    sdc=np.array([gc[max(0,t-24):t].std() if t>=12 else np.nan for t in range(len(gc)+1)]); sq={h:scaled(EC[h],h,sdc,48) for h in EC}
    qc={h:[float(v)*float(sdc[-1]) for v in np.quantile(sq[h][0],Q)] for h in EC}
    OUT[cond]=dict(cov_scaled={h:sq[h][1] for h in (1,3,6,12)},q_scaled=qc,sd=float(sdc[-1]),b=[float(v) for v in bcond],hist_g=[float(v) for v in gc[-13:]],hist_x=[float(v) for v in xc[-13:]],per=per[-13:],usd_next=dict(per=uper[-1],g=float(ug[-1])),judge=cj,q={h:[float(v) for v in np.quantile(EC[h],Q)] for h in EC},cov={h:coverage(EC[h],h) for h in (1,3,6,12)})
    CPI[id]=(per,gc,xc)
sp,sv=D('ir_sci_idx'); cpi_models('ir_sci','sci_cond',sp[1:],np.diff(np.log(sv)))
mper,mg=D('ir_cpi_m'); cpi_models('ir_cpi','cpi_cond',mper,np.log(1+mg/100))
OUT['cpi_cond']['cpi']=dict(map(tuple,S['ir_cpi_idx']['data']))
per,gc,xc=CPI['ir_sci']                        # everything below that needs Iranian prices uses the leading index
# ================= market prices
MC=[('drift',m_drift),('avg12',m_avg(12)),('avg3',m_avg(3)),('ar1',m_ar(1)),('shrink',m_shrink)]
MI=[('no-change',m_zero),('avg12',m_avg(12)),('avg3',m_avg(3)),('ar1',m_ar(1)),('shrink',m_shrink)]   # rial prices trend, so 'no change' is too easy to beat: the benchmark is the historical mean growth
for id,st,ir in (('ir_usd',48,1),('ir_gold18',48,1),('ir_coin',48,1),('w_brent',120,0),('w_gold',120,0),('w_copper',120,0),('ecb_eurusd',96,0)):
    p,v=D(id); gg=np.diff(np.log(v)); names,F,E,org=run_growth(p[1:],gg,('drift',m_drift) if ir else ('no-change',m_zero),MI if ir else MC,st); OUT[id]=pack(id,p[1:],names,F,E,gg,None,0,v[-1],'growth')
# ================= rates and world inflation, in points
def l_zero(y,h): return np.full(h,y[-1])
def l_ar(p):
    def f(y,h):
        n=len(y); X=np.column_stack([np.ones(n-p)]+[y[p-i-1:n-i-1] for i in range(p)]); b=ols(X,y[p:]); x=list(y); o=[]
        for i in range(h): o.append(b[0]+sum(b[1+j]*x[-1-j] for j in range(p))); x.append(o[-1])
        return np.array(o)
    return f
def l_mean(y,h): m=y[-60:].mean(); return np.array([y[-1]+(m-y[-1])*.5*(i+1)/h for i in range(h)])
def interp(p,v):
    """fill single missing months linearly so that horizons stay in calendar months (US October 2025)"""
    a=[];q=[]
    for k,x in zip(p,v):
        if q:
            while nextper(q[-1],1,0)!=k:
                nx=nextper(q[-1],1,0); gap=(int(k[:4])*12+int(k[5:7]))-(int(q[-1][:4])*12+int(q[-1][5:7])); a.append(a[-1]+(x-a[-1])/gap); q.append(nx)
        q.append(k); a.append(x)
    return q,np.array(a)
for id,st in (('oe_USA',96),('ecb_hicp',96),('oe_G20',96),('oe_IND',96),('ust10',96),('effr',96)):
    p,v=D(id)
    if id in('ust10','effr'): p,v=p[:-1],v[:-1]      # the running month is not complete
    p,v=interp(p,v); fs=[('no-change',l_zero),('ar1m',l_ar(1)),('ar2m',l_ar(2)),('mean5',l_mean)]; n=len(v); E={k:{h:[] for h in range(1,H+1)} for k,_ in fs}
    for t in range(st,n):
        for k,f in fs:
            q=f(v[:t],H)
            for h in range(1,H+1):
                if t+h<=n: E[k][h].append(v[t+h-1]-q[h-1])
    E={k:{h:np.array(e) for h,e in d.items()} for k,d in E.items()}
    ns=[k for k,_ in fs]; FF={k:(lambda f:(lambda g,H,x=None,t0=0:np.diff(np.concatenate([[0],f(g,H)]))))(f) for k,f in fs}
    OUT[id]=pack(id,p,ns,FF,E,v,None,0,v[-1],'level')
OUT['imf_track'] = BAKED['imf_track']          # fixed record of past editions
# ================= transmission: regressions with HAC errors
def hac(X,y,L):
    n,k=X.shape; XX=np.linalg.inv(X.T@X); b=XX@X.T@y; e=y-X@b; Z=X*e[:,None]; M=Z.T@Z
    for l in range(1,L+1): w=1-l/(L+1); G=Z[l:].T@Z[:-l]; M+=w*(G+G.T)
    Vc=XX@M@XX*n/(n-k); return b,Vc,1-(e@e)/((y-y.mean())@(y-y.mean())),n
T={}
def passthrough(lo,hi):
    s=[i for i,p in enumerate(per) if lo<=p<=hi]; a=s[0]; z=s[-1]+1; L=6; ro={}
    for K in (0,3,6,12):
        Y=[];X=[]
        for t in range(max(a,K),z): Y.append(gc[t]); X.append([1]+[xc[t-j] for j in range(K+1)])
        X=np.array(X);Y=np.array(Y); b,Vc,r2,n=hac(X,Y,6); c=np.zeros(X.shape[1]); c[1:]=1; ro[K]=dict(b=float(c@b),se=float(math.sqrt(c@Vc@c)),r2=float(r2),n=n)
    return ro
T['cpi_usd']=dict(all=passthrough('1391-01',per[-1]),early=passthrough('1391-01','1397-12'),late=passthrough('1398-01',per[-1]))
gp,gv=D('ir_gold18'); gd=dict(zip(gp[1:],np.diff(np.log(gv))))
cp,cv=D('ir_coin'); cd=dict(zip(cp[1:],np.diff(np.log(cv))))
try:
    from collect import jdate, NOW
    ref=json.load(open(os.path.join(ROOT,'market','data','engine','ref.json'),encoding='utf8'))['series']['g:ons']; m=collections.defaultdict(list); cur=jdate(NOW.strftime('%Y-%m-%d'))[:7]
    for d0,v in ref: m[jdate('%d-%02d-%02d'%(d0//10000,d0//100%100,d0%100))[:7]].append(v)
    om={k:sum(v)/len(v) for k,v in m.items() if k<cur}; ok=sorted(om); od={b:math.log(om[b]/om[a]) for a,b in zip(ok,ok[1:])}
    for nm,dd in (('gold18',gd),('coin',cd)):
        ks=[k for k in sorted(dd) if k in ud and k in od]; Y=np.array([dd[k] for k in ks]); X=np.column_stack([np.ones(len(ks)),[ud[k] for k in ks],[od[k] for k in ks]]); b,Vc,r2,n=hac(X,Y,3)
        T[nm]=dict(usd=float(b[1]),usd_se=float(Vc[1,1]**.5),ons=float(b[2]),ons_se=float(Vc[2,2]**.5),r2=float(r2),n=n,frm=ks[0],to=ks[-1])
except (OSError, KeyError, ValueError) as e: T['gold18']=BAKED['trans']['gold18']; T['coin']=BAKED['trans']['coin']; print('gold and coin sensitivities kept:', e)
# world gold on the US 10-year yield change
yp,yv=D('ust10'); wp,wv=D('w_gold'); yd=dict(zip(yp[1:],np.diff(yv))); wd=dict(zip(wp[1:],np.diff(np.log(wv)))); ks=[k for k in sorted(yd) if k in wd]
b,Vc,r2,n=hac(np.column_stack([np.ones(len(ks)),[yd[k] for k in ks]]),np.array([wd[k] for k in ks]),3); T['gold_ust10']=dict(b=float(b[1]),se=float(Vc[1,1]**.5),r2=float(r2),n=n,frm=ks[0],to=ks[-1])
OUT['trans']=T
# ================= the whole Tehran market: monthly mean of the total index against the free dollar and prices (growth rates only leave this file)
def market():
    from collect import jdate, NOW
    ref=json.load(open(os.path.join(ROOT,'market','data','engine','ref.json'),encoding='utf8'))['series']['tedpix']; m=collections.defaultdict(list); cur=jdate(NOW.strftime('%Y-%m-%d'))[:7]
    for d0,v in ref: m[jdate('%d-%02d-%02d'%(d0//10000,d0//100%100,d0%100))[:7]].append(v)
    X=dict(map(tuple,S['ir_sci_idx']['data'])); T0={k:sum(v)/len(v) for k,v in m.items() if k<cur}; P=[p for p in uper if p in T0 and p in X]
    if any(nextper(a,1,1)!=b for a,b in zip(P,P[1:])): raise ValueError('a month is missing')
    U=dict(zip(uper,u)); lt,lu,lc=[np.log(np.array([Z[p] for p in P])) for Z in (T0,U,X)]; O=dict(frm=P[0],last=P[-1],n=len(P),h={})
    for h in (3,9,12):
        dt,du,dc=lt[h:]-lt[:-h],lu[h:]-lu[:-h],lc[h:]-lc[:-h]; b,V,r2,n=hac(np.column_stack([np.ones(len(dt)),du]),dt,h+1); e=dt-b[0]-b[1]*du; E={'mean':[],'fit':[],'one':[],'cpi':[]}
        for t in range(60+h,len(P)-h):
            y,x=dt[:t-h+1],du[:t-h+1]; k=ols(np.column_stack([np.ones(len(y)),x]),y); E['mean'].append(dt[t]-y.mean()); E['fit'].append(dt[t]-k[0]-k[1]*du[t]); E['one'].append(dt[t]-du[t]); E['cpi'].append(dt[t]-dc[t])
        E={k:np.array(v) for k,v in E.items()}; r=lambda k:float(np.sqrt((E[k]**2).mean())); dn=du<=0
        O['h'][h]=dict(a=float(b[0]),b=float(b[1]),se=float(V[1,1]**.5),r2=float(r2),n=n,q=[float(z) for z in np.quantile(e,[.1,.25,.5,.75,.9])],q1=[float(z) for z in np.quantile(dt-du,[.1,.25,.5,.75,.9])],n_test=len(E['mean']),rmse={k:r(k) for k in E},p_fit=dm(E['mean'],E['fit'],h),p_one=dm(E['mean'],E['one'],h),
            fall=dict(n=int(dn.sum()),up=float((dt[dn]>0).mean()),med=float(np.median(dt[dn]))),beat_cpi=float((dt>dc).mean()),beat_usd=float((dt>du).mean()))
    for k,z in (('usd',lt-lu),('cpi',lt-lc)): O['r_'+k]=dict(rank=float((z<z[-1]).mean()),gap=float(z[-1]-np.median(z)),y=float(z[-1]-z[-13]))
    return O
try: OUT['mkt']=market()
except (OSError, KeyError, ValueError) as e: OUT['mkt']=BAKED.get('mkt'); print('market relation kept:', e)
# ================= does the Chamber's PMI help to forecast inflation? same rule, monthly inflation from 1398-07
PZ={k:dict(map(tuple,S['ir_pmi_'+k]['data'])) for k in ('pin','pout','raw')}; i1=per.index('1398-07'); pp=per[i1:]; gz=gc[i1:]; xz=xc[i1:]
while pp and any(pp[-1] not in PZ[k] for k in PZ): pp=pp[:-1]; gz=gz[:-1]; xz=xz[:-1]        # the newest month both have
Z={k:np.array([(v[p]-50)/10 for p in pp]) for k,v in PZ.items()}
def m_pmi(vs,usd=False,sm=1):
    def f(g,h,x=None,**k):
        n=len(g); R=np.array([[1,g[t]]+([x[t]] if usd else [])+[Z[v][t-sm+1:t+1].mean() for v in vs] for t in range(sm-1,n)]); c=[]
        for j in range(1,h+1): Y=np.array([g[t+1:t+1+j].mean() for t in range(sm-1,n-j)]); c.append(j*(R[-1]@ols(R[:len(Y)],Y)))
        return np.diff(np.concatenate([[0],c]))
    return f
PC=[('ar',m_pmi([])),('ar+usd',m_pmi([],True)),('pin',m_pmi(['pin'])),('pout',m_pmi(['pout'])),('econ',m_pmi(['raw'])),('pin+pout',m_pmi(['pin','pout'])),('pout+usd',m_pmi(['pout'],True)),('pin3',m_pmi(['pin'],sm=3)),('pout3',m_pmi(['pout'],sm=3))]
names,F,E,org=run_growth(pp,gz,('avg12',m_avg(12)),PC,36,x=xz); PJ=judge(names,E); fc={}
for j in PJ:
    h=j['h']; k=j['best']; e=E[k][h]; c=float(np.cumsum(F[k](gz,H,x=xz))[h-1]); b0=float(np.cumsum(F['avg12'](gz,H))[h-1]); q=np.quantile(e,[.1,.9]); s0=[E[k][h][:i] for i in range(24,len(e))]
    fc[h]=dict(model=k,ok=j['ok'],p=j['p'],rel=j['rel'],n=j['n'],n_test=j['n_test'],c=c,lo=c+float(q[0]),hi=c+float(q[1]),base=b0)
OUT['pmi_cpi']=dict(frm=pp[0],last=pp[-1],to={h:nextper(pp[-1],h,1) for h in fc},pin=PZ['pin'][pp[-1]],h=fc,corr={k:float(np.corrcoef(Z[k][:-1],gz[1:])[0,1]) for k in Z},tests=len(PC)*len(PJ))
OUT['tests']=dict(total=sum(len(o['judge']) for k,o in OUT.items() if 'judge' in o and k not in ('cpi_cond','sci_cond')),passed=sum(j['ok'] for k,o in OUT.items() if 'judge' in o and k not in ('cpi_cond','sci_cond') for j in o['judge']))
basis={k:o['last'] for k,o in OUT.items() if 'last' in o}; OUT['basis']=basis
try: cur=json.load(open(OUTF,encoding='utf8'))
except (OSError,ValueError): cur=BAKED
new=[k for k in ('ir_sci','sci_cond','mkt') if k not in cur]+[k for k,v in basis.items() if v>(cur.get('basis') or {j:o.get('last','') for j,o in cur.items() if isinstance(o,dict)}).get(k,'')]
bad=[k for k,o in OUT.items() if 'center' in o and not all(math.isfinite(v) for v in o['center'])]
if bad: sys.exit('not finite: %s'%bad)
if new or '--force' in sys.argv: json.dump(OUT,open(OUTF,'w',encoding='utf8'),ensure_ascii=False,separators=(',',':')); print('models re-fitted; newer data in',new)
else: print('no newer month; models kept')
for k,o in OUT.items():
    if 'use' in o: print(k,o['use'],'confirmed' if o['confirmed'] else '',o['last'])
print('PMI and inflation:',{h:(v['model'],'passes' if v['ok'] else 'no',round(v['p'],3)) for h,v in fc.items()})
