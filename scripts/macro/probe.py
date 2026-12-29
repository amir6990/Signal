import sys, re, time, json, urllib.request, urllib.parse, concurrent.futures as F
q = urllib.parse.quote
U = [l.strip() for l in open('scripts/macro/probe.txt', encoding='utf8') if l.strip() and not l.startswith('#')]
def one(l):
    n, u, *p = l.split(' ', 2); t = time.time()
    u = re.sub(r'[^\x00-\x7f]+', lambda m: q(m[0]), u)
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (macro-data)', 'Accept': '*/*'}), timeout=25); b = r.read(); s = b.decode('utf-8', 'replace')
        o = '%s OK %s %d bytes %.1fs %s' % (n, r.status, len(b), time.time() - t, r.headers.get('content-type', ''))
        if p:
            m = re.findall(p[0], s, re.S); o += ' | matches %d' % len(m)
            for x in m[:12]: o += '\n      - ' + re.sub(r'\s+', ' ', x if isinstance(x, str) else ' ~ '.join(x))[:230]
        return o
    except Exception as e: return '%s FAIL %s %.1fs' % (n, repr(e)[:110], time.time() - t)
with F.ThreadPoolExecutor(8) as ex:
    for o in ex.map(one, U): print('  P', o)
