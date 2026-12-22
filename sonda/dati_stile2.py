import urllib.request, time, json
B = "https://francescougenti.github.io/carte-meteo/data/"
b = urllib.request.urlopen(B + f"stazioni.json?t={int(time.time())}", timeout=60).read(); open("sonda/dati/stazioni.json", "wb").write(b); d = json.loads(b)
print(d["aggiornato"]); [print(r) for r in d["stazioni"] if "Ostuni" in r[1]]
i = d["campi"].index("lat"); print("con piu' di un decimale:", sum(round(r[i], 1) != r[i] for r in d["stazioni"]), "su", len(d["stazioni"]))
