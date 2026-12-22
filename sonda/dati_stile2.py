"""Una copia dei dati veri del sito, per provare lo stile nuovo in locale."""
import json, os, urllib.request, re
B = "https://francescougenti.github.io/carte-meteo/"; OUT = "sonda/dati/vivo/"
import time
def get(u):
    for k in range(4):
        try: return get1(u)
        except Exception as e:
            if k == 3: raise
            time.sleep(4)
def get1(u):
    with urllib.request.urlopen(urllib.request.Request(B+u, headers={"User-Agent": "ventaglio-prove/1.0"}), timeout=90) as r: return r.read()
def tieni(u):
    try: d = get(u)
    except Exception as e: print("NO", u, e); return None
    p = OUT+u.split("?")[0]; os.makedirs(os.path.dirname(p), exist_ok=True); open(p, "wb").write(d); print(u, len(d)//1024, "KB"); return d
ix = json.loads(tieni("data/citta/indice.json")); print({k: (v if not isinstance(v, (list, dict)) else type(v).__name__) for k, v in ix.items()}, ix.get("elenchi")); print(json.dumps(ix["luoghi"][0], ensure_ascii=False)[:900])
for f in ("data/manifest.json", "data/allerte.json", "data/sci.json", "data/stazioni.json", "data/stato.json", "data/verifica/classifica.json", "data/citta/comuni.json", "data/citta/localita.json"): tieni(f)
m = json.load(open(OUT+"data/manifest.json"))
for k in m["models"]: tieni(f"data/punti/{k}.json")
for k in m["ensembles"]: tieni(f"data/ensemble/{k}.json")
part = lambda i: __import__("functools").reduce(lambda h, c: (h*31+ord(c)) % 64, i, 0)
ids = ["ostuni", "genova", "napoli", "milano", "roma", "venezia", "trento", "aosta", "bolzano", "pinzolo", "cortina-d-ampezzo", "gallipoli", "ponte-di-legno", "carovigno", "livigno"]
for p in sorted({part(i) for i in ids}): tieni(f"data/citta/diretti/{p}.json")
files = set()
for i in ids:
    d = json.load(open(OUT+f"data/citta/diretti/{part(i)}.json")); r = next((r for r in d["comuni"] if r[0] == i), None)
    print(i, r and r[1:9]); files.add(r[7] if r else f"citta/{i}")
    for l in d["localita"].get(i, []):
        if l[0] in ("Madonna di Campiglio",): print(l); files.add(l[5] if isinstance(l[5], str) else (d.get("file") or [""])[l[5]] if d.get("file") else str(l[5]))
    if any(x["id"] == i for x in ix["luoghi"]): files.add(f"citta/{i}")
for f in sorted(files): tieni(f"data/{f}.json")
print(json.dumps({k: str(v)[:200] for k, v in m.items()}, ensure_ascii=False)[:1500])
