import json, urllib.request, time
g = lambda u: json.loads(urllib.request.urlopen(urllib.request.Request("https://francescougenti.github.io/carte-meteo/" + u + f"?t={time.time()}", headers={"User-Agent": "Ventaglio"}), timeout=60).read())
i = g("data/citta/indice.json"); print("modelli nella previsione", i["corse"])
s = g("data/sci.json"); print("stima neve in cima per", sum(bool(r["modello"]) for r in s["comprensori"]), "comprensori su", len(s["comprensori"]))
print("carte", {k: v["run"] for k, v in g("data/manifest.json")["models"].items()})
z = g("data/citta/ostuni.json"); print("modelli del primo giorno a Ostuni", list(z["giorni"][0]["modelli"]), "ore", len(z["giorni"][0]["ore"]), "passo", {r[8] for r in z["giorni"][1]["ore"]})
r = g("data/verifica/classifica.json"); print("classifica", json.dumps(r)[:700])
