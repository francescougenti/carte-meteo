import json,urllib.request,time
U="https://francescougenti.github.io/carte-meteo/data/"
g=lambda f:json.loads(urllib.request.urlopen(urllib.request.Request(U+f+"?t=%d"%time.time(),headers={"User-Agent":"V"}),timeout=60).read())
for c in ("ostuni","bari","brindisi","roma","milano","napoli","palermo","torino"):
    d=g(f"citta/{c}.json"); x=d["giorni"][0]; o=[r[1] for r in x.get("ore",[])]
    print(c,d["aggiornato"],"max",x["max"],"min",x["min"],x.get("misure"))

S=g("stazioni.json"); F={k:i for i,k in enumerate(S["campi"])}
for r in []:
    if abs(r[F["lat"]]-40.73)<.15 and abs(r[F["lon"]]-17.58)<.2: print({k:r[i] for k,i in F.items()})
