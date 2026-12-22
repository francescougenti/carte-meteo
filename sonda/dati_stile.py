import json,urllib.request,time
B="https://francescougenti.github.io/carte-meteo/data/"
def g(p):
    with urllib.request.urlopen(urllib.request.Request(B+p+("&" if "?" in p else "?")+f"t={int(time.time())}",headers={"User-Agent":"Ventaglio/1.0"}),timeout=60) as r: return json.loads(r.read())
def part(i):
    h=0
    for ch in i: h=(h*31+ord(ch))%64
    return h
for cid in ("ostuni","pinzolo","genova"):
    row=[r for r in g(f"citta/diretti/{part(cid)}.json")["comuni"] if r[0]==cid][0]
    z=g(f"{row[7]}.json") if "/" in str(row[7]) else g(f"citta/{row[7]}.json")
    print("##",cid,json.dumps(row,ensure_ascii=False),"keys",list(z)[:20],z.get("aggiornato"),z.get("alt"))
    for d in z["giorni"]:
        print(json.dumps({k:d.get(k) for k in ("data","codice","max","min","max_f","min_f","pioggia","incertezza","vento","neve","mare","alba","tramonto")},ensure_ascii=False)[:395])
    for d in z["giorni"][:2]:
        o=d.get("ore") or []
        for k in range(0,len(o),4): print("ORE",json.dumps(o[k:k+4],ensure_ascii=False)[:390])
s=g("stazioni.json"); F=s["campi"]
print("ST",s["aggiornato"],F)
for r in s["stazioni"]:
    d=dict(zip(F,r))
    if abs(d["lat"]-40.73)<.12 and abs(d["lon"]-17.58)<.16: print("ST",json.dumps(r,ensure_ascii=False))
