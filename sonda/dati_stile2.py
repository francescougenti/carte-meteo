import json, time, urllib.request
B = "https://francescougenti.github.io/carte-meteo/data/"
def g(p):
    with urllib.request.urlopen(urllib.request.Request(B+p+f"?t={int(time.time())}", headers={"User-Agent": "Ventaglio/1.0"}), timeout=60) as r: return json.loads(r.read())
def part(i):
    h = 0
    for ch in i: h = (h*31+ord(ch)) % 64
    return h
for com, loc, out in (("napoli", None, "napoli"), ("pinzolo", "Madonna di Campiglio", "campiglio")):
    P = g(f"citta/diretti/{part(com)}.json"); row = next(r for r in P["comuni"] if r[0] == com); L = None
    if loc: L = next(r for r in P["localita"][com] if r[0] == loc)
    f = (L[5] if L else row[7]); print(com, row, L, str(f)[:80], [k for k in P])
    if not isinstance(f, str): f = P.get("file", P.get("locFile", []))[f] if P.get("file") or P.get("locFile") else row[7]
    z = g(f"{f}.json") if "/" in str(f) else g(f"citta/{f}.json")
    json.dump(dict(riga=row, localita=L, zona=z), open(f"sonda/dati/{out}.json", "w"), ensure_ascii=False)
    print(out, z.get("nome"), z.get("alt"), z.get("aggiornato")); [print(d["data"], d["codice"], d["max"], d["min"], d["pioggia"]["p"], d["pioggia"].get("mm"), d["neve"], d["quota"], d["vento"]) for d in z["giorni"]]
for n in ("sci", "allerte"): json.dump(g(n+".json"), open(f"sonda/dati/{n}.json", "w"), ensure_ascii=False)
