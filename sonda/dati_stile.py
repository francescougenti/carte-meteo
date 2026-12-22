import json,urllib.request,time
B="https://francescougenti.github.io/carte-meteo/data/"
def g(p):
    with urllib.request.urlopen(urllib.request.Request(B+p+f"?t={int(time.time())}",headers={"User-Agent":"Ventaglio/1.0"}),timeout=60) as r: return json.loads(r.read())
def part(i):
    h=0
    for ch in i: h=(h*31+ord(ch))%64
    return h
row=[r for r in g(f"citta/diretti/{part('ostuni')}.json")["comuni"] if r[0]=="ostuni"][0]
z=g(f"{row[7]}.json") if "/" in str(row[7]) else g(f"citta/{row[7]}.json")
for d in z["giorni"]:
    p=d["pioggia"]; print(d["data"],d["codice"],d["max"],d["min"],p["p"],p.get("mm"),p.get("mm_f"),json.dumps({k:v for k,v in (d.get("incertezza") or {}).items() if not isinstance(v,(list,dict))},ensure_ascii=False)[:120],json.dumps(d.get("vento"))[:120],json.dumps(d.get("mare"))[:120],d.get("alba"),d.get("tramonto"),str(d.get("sole"))[:80])
print(json.dumps([a for a in g("allerte.json").items()],ensure_ascii=False)[:300])
