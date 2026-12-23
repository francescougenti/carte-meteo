import json,urllib.request,time
U="https://francescougenti.github.io/carte-meteo/data/"
g=lambda f:json.loads(urllib.request.urlopen(urllib.request.Request(U+f+"?t=%d"%time.time(),headers={"User-Agent":"V"}),timeout=60).read())
for c in ("ostuni","bari","brindisi","roma","milano","napoli","palermo","torino"):
    d=g(f"citta/{c}.json"); x=d["giorni"][0]; o=[r[1] for r in x.get("ore",[])]
    print(c,d["aggiornato"],"max",x["max"],"min",x["min"],"min_f",x.get("min_f"),"ore min",min(o) if o else None,json.dumps(x["modelli"]),"storia",[(s[0][5:],s[1],s[2]) for s in d.get("storia",{}).get(x["data"],[])[-6:]])
d=g("citta/ostuni.json"); print(json.dumps({k:v for k,v in d["giorni"][0].items() if k not in("pioggia",)},ensure_ascii=False)[:1800])
S=g("stazioni.json"); F={k:i for i,k in enumerate(S["campi"])}
for r in S["stazioni"]:
    if abs(r[F["lat"]]-40.73)<.15 and abs(r[F["lon"]]-17.58)<.2: print({k:r[i] for k,i in F.items()})
