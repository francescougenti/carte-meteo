import json, subprocess, urllib.request, time, statistics as st
U="https://francescougenti.github.io/carte-meteo/"
g=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Ventaglio","Origin":"https://francescougenti.github.io"}),timeout=60)
m=json.load(g(U+"data/manifest.json?t=%d"%time.time())); B=m.get("maps_base")
print("maps_base",B); print({k:(e["run"],len(e["steps"])) for k,e in {**m["models"],**m["ensembles"]}.items()})
import random; random.seed(1); bad=0; n=0; T=[]
for k,e in {**m["models"],**m["ensembles"]}.items():
    for _ in range(12):
        s=random.choice(e["steps"]); c=random.choice(s["charts"]); r=random.choice(e["regions"]); ch=next((x for x in m["charts"] if x["id"]==c),{})
        if ch.get("regions") and r not in ch["regions"]: continue
        u=f"{B or U}maps/{k}/{r}/{c}/{s['h']:03d}.{e['ext']}"; n+=1; t=time.time()
        try:
            x=g(u); b=x.read(); T.append(time.time()-t); ok=b[:4]==b"RIFF" and x.headers.get("Access-Control-Allow-Origin")=="*"
            if n==1: print(dict(x.headers))
        except Exception as ex: ok=False; print("   manca",u,ex)
        bad+=not ok
print("carte controllate",n,"non buone",bad,"tempo mediano %.2f s"%st.median(T) if T else "")
try: print("carte ancora su GitHub?",g(U+"maps/gfs/italia/t2m/024.webp").status)
except Exception as e: print("carte ancora su GitHub?",e)
s=json.load(g(U+"data/stato.json?t=%d"%time.time())); print("stato",s["aggiornato"],{f["id"]:f["ultimo"] for f in s["fonti"]})
i=json.load(g(U+"data/citta/indice.json?t=%d"%time.time())); print("elenchi",i["elenchi"], "aggiornato",i["aggiornato"])
c=json.load(g(U+"data/verifica/classifica.json?t=%d"%time.time())); print("classifica 1 g",{k:(v["giorni"],v["errore"],v["errore_max"],v["errore_min"]) for k,v in c["italia"]["1"].items()})
for p in("sw.js","vendor/archivo/archivo-latin.woff2"): x=g(U+p); print(p,x.status,len(x.read()))
for u in("","#citta/ostuni","#citta/pinzolo/madonna-di-campiglio","#radar","#neve","#carte/gfs/italia/z500/24","#ia-contro-fisica","#come-funziona"):
    R=[]
    for k in range(3):
        subprocess.run(["lighthouse",U+u,"--quiet","--output=json","--output-path=lh.json","--chrome-flags=--headless=new --no-sandbox"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try: d=json.load(open("lh.json"))
        except Exception as e: print(e); continue
        c,a=d["categories"],d["audits"]; R.append(([round((v["score"] or 0)*100) for v in c.values()],a["first-contentful-paint"]["numericValue"],a["largest-contentful-paint"]["numericValue"],a["total-blocking-time"]["numericValue"],a["cumulative-layout-shift"]["numericValue"]))
    R.sort(key=lambda r:r[0][0]); r=R[len(R)//2]
    fails=[r_["id"] for r_ in c["accessibility"]["auditRefs"] if a[r_["id"]].get("score")==0]
    opp=sorted(((a[r_["id"]].get("metricSavings") or {}).get("LCP",0),r_["id"]) for r_ in c["performance"]["auditRefs"] if a[r_["id"]].get("score") is not None and a[r_["id"]]["score"]<1)[-4:]
    print("%-38s"%(u or "home"),dict(zip(["vel","acc","prat","seo"],r[0])),"tutte",[x[0][0] for x in R],"FCP %.1f LCP %.1f TBT %.0f CLS %.3f"%(r[1]/1e3,r[2]/1e3,r[3],r[4]),fails,opp,flush=True)
