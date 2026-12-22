import json, urllib.request, time
g = lambda u: json.loads(urllib.request.urlopen(urllib.request.Request("https://francescougenti.github.io/carte-meteo/" + u + f"?t={time.time()}", headers={"User-Agent": "Ventaglio"}), timeout=60).read())
for f in ("data/verifica/classifica.json", "data/verifica/zone-classifica.json"):
    r = g(f); print("\n", f, {k: v for k, v in r.items() if not isinstance(v, (dict, list))})
    for a, m in (r.get("italia") or {}).items():
        if isinstance(m, dict):
            for k, v in m.items(): print("  ", a, k, v)
m = g("data/manifest.json"); 
for k, v in m["models"].items(): print(k, v.get("run"), {c: len(x) if hasattr(x, "__len__") else x for c, x in v.items() if c in ("leads", "steps", "h", "valid")})
