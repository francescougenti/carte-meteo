"""Il sito vero in un browser: pagine, errori, foto."""
import subprocess, sys, json, time, urllib.request
subprocess.run([sys.executable,"-m","pip","install","-q","playwright"],stdout=subprocess.DEVNULL); subprocess.run([sys.executable,"-m","playwright","install","--with-deps","chromium"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
from playwright.sync_api import sync_playwright
U="https://francescougenti.github.io/carte-meteo/"
g=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Ventaglio"}),timeout=60).read()
h=g(U).decode(); print("versione",h.count("?v=25"),h.count("?v=24"))
for f in ("data/pioggia/icon-eu.json","data/pioggia/ecmwf.json","data/pioggia/ecmwf-ens.json","data/allerte-zone.json","data/versione.txt"):
    try: print(f,len(g(U+f+"?t=%d"%time.time()))//1024,"KB")
    except Exception as e: print(f,e)
m=json.loads(g(U+"data/manifest.json?t=%d"%time.time())); print({k:(e["run"][5:13],e.get("schema"),len(e["steps"])) for k,e in {**m["models"],**m["ensembles"]}.items()})
P=json.load(open("sonda/pagine.json"))
with sync_playwright() as pw:
    b=pw.chromium.launch()
    for k,(a,clic,w,hh) in enumerate(P):
        c=b.new_context(viewport=dict(width=w,height=hh),device_scale_factor=1.5 if w<600 else 1,locale="it-IT",timezone_id="Europe/Rome",is_mobile=w<600,has_touch=w<600,service_workers="block",color_scheme="dark" if k in (99,) else "light"); p=c.new_page(); E=[]
        p.on("pageerror",lambda e:E.append(str(e))); p.on("requestfailed",lambda r:E.append("non arrivato "+r.url[:140])); p.on("response",lambda r:r.status>=400 and E.append(f"{r.status} {r.url[:140]}"))
        try:
            p.goto(U+a); p.wait_for_timeout(5000)
            for s in clic: p.click(s,timeout=8000); p.wait_for_timeout(1500)
        except Exception as e: E.append(str(e)[:200])
        p.screenshot(path=f"sonda/dati/foto{k}.jpg",type="jpeg",quality=72); print(k,a,"->",p.evaluate("location.hash"),"| largo",p.evaluate("document.documentElement.scrollWidth-innerWidth"),E[:4],flush=True); c.close()
