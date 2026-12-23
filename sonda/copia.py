"""Copia fresca dei dati pubblicati, per le prove."""
import json, os, urllib.request, time
B = "https://francescougenti.github.io/carte-meteo/"; P = "sonda/dati/vivo/"
def g(u, prova=5):
    for k in range(prova):
        try: return urllib.request.urlopen(urllib.request.Request(B + u + f"?t={time.time()}", headers={"User-Agent": "Ventaglio"}), timeout=60).read()
        except Exception as e:
            err = e
            if getattr(e, "code", 0) == 404: raise
            time.sleep(3 * k + 1)
    raise err
n = 0
for d, _, F in os.walk(P + "data"):
    for f in F:
        u = os.path.relpath(os.path.join(d, f), P)
        if "manifest" in f: continue
        try: b = g(u); open(os.path.join(d, f), "wb").write(b); n += 1
        except Exception as e: print("no", u, e)
open("sonda/dati/manifest.json", "wb").write(g("data/manifest.json")); print("copiati", n)
