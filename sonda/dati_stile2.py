import urllib.request, time, json, os
B = "https://francescougenti.github.io/carte-meteo/data/"
for n in ("ensemble/ecmwf-ens.json", "punti/ecmwf.json", "punti/aifs.json"):
    b = urllib.request.urlopen(B + n + f"?t={int(time.time())}", timeout=60).read(); d = json.loads(b); print(n, len(b), list(d)[:12])
    c = d.get("citta") or d.get("cities") or {}
    if isinstance(c, dict) and "ostuni" in c: d = dict(d); d["citta" if "citta" in d else "cities"] = {"ostuni": c["ostuni"]}
    json.dump(d, open("sonda/dati/" + n.replace("/", "-"), "w"))
