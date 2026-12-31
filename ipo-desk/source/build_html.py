# -*- coding: utf-8 -*-
"""Assemble the app.
  index.html               PWA / desktop page, reads data/*.js next to it (ipo-live.js is optional, written by the PC refresh)
  ipo-app-standalone.html  one file with the data inlined (open anywhere, no folder needed)
Usage: python3 build_html.py APP_DIR"""
import base64, os, sys, json

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = "20270101a"

# Vazirmatn (OFL 1.1, the same files as hub/vendor/fonts), so numbers look the same on every device
FONTS = [("vazirmatn-var-arabic.woff2", "U+0600-06FF,U+0750-077F,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE80-FEFC"), ("vazirmatn-var-latin.woff2", "U+0000-00FF,U+2000-200B,U+2012-206F,U+2190-2193,U+2212")]


def data_uri(n):
    return "data:font/woff2;base64," + base64.b64encode(open(os.path.join(HERE, "..", "vendor", n), "rb").read()).decode()


PWA_HEAD = ('<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icons/icon-180.png">\n'
            '<link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">')
SW = ('<script>if("serviceWorker" in navigator && /^https?:/.test(location.protocol)){navigator.serviceWorker.register("sw.js").catch(function(){})}</script>')


def main(app):
    part = lambda n: open(os.path.join(HERE, n), encoding="utf-8").read()
    tpl = part("app.html").replace("/*LIVE-MODULE*/", part("live.js")).replace("/*COMPANY-MODULE*/", part("company.js")).replace("/*PARTIES-MODULE*/", part("parties.js"))
    font = lambda pre: "".join('@font-face{font-family:"Vazirmatn";font-weight:100 900;font-display:swap;src:url(%s) format("woff2");unicode-range:%s}' % (pre(n), r) for n, r in FONTS)
    ext = ('<script src="data/ipo-data.js?v=%s"></script>\n<script src="data/ipo-guide.js?v=%s"></script>\n'
           '<script src="data/ipo-repo.js?v=%s" onerror="void 0"></script>\n<script src="data/ipo-detail.js?v=%s"></script>\n<script src="data/ipo-path.js?v=%s"></script>\n'
           '<script>window.IPO_BUILD="%s"</script>') % (BUILD, BUILD, BUILD, BUILD, BUILD, BUILD)
    idx = tpl.replace("<!--PWA-HEAD-->", PWA_HEAD).replace("<!--DATA-SCRIPTS-->", ext).replace("<!--PWA-SW-->", SW).replace("/*FONT*/", font(lambda n: "vendor/" + n))
    open(os.path.join(app, "index.html"), "w", encoding="utf-8").write(idx)
    data = open(os.path.join(app, "data", "ipo-data.js"), encoding="utf-8").read()
    guide = open(os.path.join(app, "data", "ipo-guide.js"), encoding="utf-8").read()
    rp = os.path.join(app, "data", "ipo-repo.js")
    repo = open(rp, encoding="utf-8").read() if os.path.exists(rp) else ""
    det = open(os.path.join(app, "data", "ipo-detail.js"), encoding="utf-8").read()
    pth = open(os.path.join(app, "data", "ipo-path.js"), encoding="utf-8").read()
    xl = open(os.path.join(app, "vendor", "exceljs.min.js"), encoding="utf-8").read()
    # ExcelJS rides along as inert text and is started only on the first export, so the one-file copy opens as fast as before
    assert "</script" not in xl.lower()
    inl = ("<script>\n" + data + "\n</script>\n<script>\n" + guide + "\n</script>" + ("\n<script>\n" + repo + "\n</script>" if repo else "")
           + "\n<script>\n" + det + "\n</script>\n<script>\n" + pth + "\n</script>\n<script type=\"text/plain\" id=\"xljs\">" + xl + "</script>")
    st = tpl.replace("<!--PWA-HEAD-->", "").replace("<!--DATA-SCRIPTS-->", inl).replace("<!--PWA-SW-->", "").replace("/*FONT*/", font(data_uri))
    open(os.path.join(app, "ipo-app-standalone.html"), "w", encoding="utf-8").write(st)
    man = {"name": "عرضه اولیه | IPO Desk", "short_name": "IPO Desk", "start_url": "./", "scope": "./", "display": "standalone",
           "background_color": "#03060d", "theme_color": "#03060d", "dir": "rtl", "lang": "fa",
           "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                     {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png"}]}
    open(os.path.join(app, "manifest.webmanifest"), "w", encoding="utf-8").write(json.dumps(man, ensure_ascii=False, indent=1))
    sw = """/* offline cache for IPO Desk; data/ipo-live.* and the Signal repo's published data files are always fetched fresh when online */
const C='ipo-desk-%s';const CORE=['./','index.html','manifest.webmanifest','data/ipo-data.js?v=%s','data/ipo-guide.js?v=%s','data/ipo-repo.js?v=%s','data/ipo-detail.js?v=%s','data/ipo-path.js?v=%s','vendor/vazirmatn-var-arabic.woff2','vendor/vazirmatn-var-latin.woff2','vendor/exceljs.min.js?v=%s','icons/icon-180.png','icons/icon-192.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 if(/ipo-live\\.|\\/hub\\/data\\/|\\/market\\/data\\//.test(u.pathname)){e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request)));return}
 e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(n=>{const cp=n.clone();caches.open(C).then(c=>c.put(e.request,cp));return n})))});
""" % (BUILD, BUILD, BUILD, BUILD, BUILD, BUILD, BUILD)
    open(os.path.join(app, "sw.js"), "w", encoding="utf-8").write(sw)
    print("built index.html, ipo-app-standalone.html, manifest, sw.js")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, ".."))
