"""Prepara assets/luoghi/localita.json: frazioni, località turistiche, quartieri e passi, ognuno con il suo comune.

Fonti:
- GeoNames (geonames.org, licenza CC BY 4.0): centri abitati con comune (codice ISTAT), quota e abitanti;
- Wikidata (CC0): frazioni, stazioni sciistiche e balneari, passi; il numero di Wikipedie in cui un luogo ha
  una voce dice quanto è noto (serve solo a ordinare la ricerca).

    python tools/prepara_localita.py scarica /tmp/fonti      # GeoNames e Wikidata nella cartella
    python tools/prepara_localita.py prepara /tmp/fonti      # scrive l'elenco
    python tools/altitudini.py --localita                    # quota delle poche località che non ce l'hanno

I comuni restano in comuni.json (tools/prepara_luoghi.py): qui non si ripetono.
"""
import collections
import csv
import io
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
COMUNI = os.path.join(HERE, "..", "assets", "luoghi", "comuni.json")
OUT = os.path.join(HERE, "..", "assets", "luoghi", "localita.json")
UA = {"User-Agent": "Ventaglio/1.0 (sito meteo personale; https://francescougenti.github.io/carte-meteo/)"}
GEONAMES = "https://download.geonames.org/export/dump/IT.zip"
ISTAT = "https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.csv"
SPARQL = "https://query.wikidata.org/sparql"
CLASSI = dict(frazione="Q1134686", localita="Q3257686", insediamento="Q486972", villaggio="Q532", borgata="Q5084",
              sci="Q130003", balneare="Q1021711", turistica="Q875157", passo="Q133056", quartiere="Q123705",
              altopiano="Q75520")
MIN_AB = 10  # sotto i 10 abitanti sono quasi sempre case sparse e cascine

# Luoghi noti che le due fonti non hanno (o hanno con un altro nome): nome, codice ISTAT del comune, lat, lon, quota
EXTRA = [
    ("Baia Sardinia", "Arzachena", 41.1385, 9.4715, None),
    ("Terminillo", "Rieti", 42.4667, 12.9833, None),
    ("Rifugio Sapienza (Etna Sud)", "Nicolosi", 37.6997, 14.9992, None),
    ("Marina di Ostuni", "Ostuni", 40.7875, 17.5936, None),
    ("Lido di Venezia", "Venezia", 45.4011, 12.3601, None),
    ("Isola d'Elba", "Portoferraio", 42.8131, 10.3147, None),
]
# nomi con cui la gente cerca un luogo che nelle fonti si chiama in un altro modo
ALIAS = {
    "Breuil-Cervinia": "Cervinia", "Peio Fonti": "Pejo Fonti", "San Sicario": "Sansicario", "Alpe di Siusi": "Seiser Alm",
    "Marina di Ginosa": "Ginosa Marina", "Camigliatello Silano": "Camigliatello", "Marilleva 1400": "Marilleva",
    "Vason": "Monte Bondone", "Marina di Pescoluse": "Pescoluse",
}
# luoghi molto cercati che le fonti non segnalano come tali
NOTI = {("Campo Felice", "Rocca di Cambio"), ("Selva di Fasano", "Fasano"), ("Torre Canne", "Fasano"), ("Savelletri", "Fasano"),
        ("Rosa Marina", "Ostuni"), ("Villanova", "Ostuni"), ("Marina di Pescoluse", "Salve"), ("Marilleva 1400", "Mezzana"),
        ("Folgarida", "Dimaro Folgarida"), ("Prato Nevoso", "Frabosa Sottana"), ("Artesina", "Frabosa Sottana"),
        ("Obereggen", "Nova Ponente"), ("Torre Santa Sabina", "Carovigno"), ("Specchiolla", "Carovigno"),
        ("San Domenico", "Varzo"), ("Vason", "Trento"), ("Champoluc", "Ayas"), ("Porto Cervo", "Arzachena"), ("Pampeago", "Tesero"),
        ("Pugnochiuso", "Vieste")}
RUMORE = re.compile(
    r"dioces|\bz(ona|\.)\s*(ind|art|prod|comm|p\.?i\.?p)|localita produttiva|zona industriale|\bp\.?i\.?p\.?\b|discarica|\bs\.?p\.?a\.?$|"
    r"\bs\.?r\.?l\.?$|stabiliment|depurator|centro commerciale|autogrill|area di servizio|raffineria|cooperativa|"
    r"moto ?cross|aeroporto|aerodromo|caserma|ospedale|carcere|centrale (elettric|idro)|interporto|insediamento (ind|prod|art)|"
    r"\bcamping\b|campeggio|villaggio turistico|former|centro direzionale|centrale enel|\bsisri\b|complesso (ind|prod)|cantiere|cimitero|agglomerato industriale|nucleo industriale|area industriale", re.I)
# comprensori, stabilimenti balneari e altopiani di Wikidata: non sono luoghi di cui chiedere il tempo
NON_LUOGHI = re.compile(r"sellaronda|gardena ronda|ratschings-jaufen|latemar dolomites|monterosa ski|monte magnola|stazione invernale|"
                        r"fossa paganica|^(antico |nuovo )?(bagno|bagni|stabilimento|lido)$|^bagn[oi] (sirena|marfisa|mio|colombo)|"
                        r"^nuovo lido|^baba beach|^sabya|^alt[oi]piano |^murge$|^sarcidano$|^tenuta ", re.I)
CASE = re.compile(r"^(casa|case|cascina|cascinale|c\.?na|podere|masseria|fattoria|maso|fabbricato|casale|casali|casello|"
                  r"casone|corte|tenuta|villa|stalla|malga|baita|via|strada|km)\b|^ca'? ", re.I)


def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c)).lower()
    return re.sub(r"\s+", " ", re.sub(r"[’'`\-/.,()]", " ", s)).strip()


def slug(s):  # come in meteo/luoghi.py e in site/citta.js
    s = unicodedata.normalize("NFKD", s.split("/")[0]).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def km(a, b, c, d):
    r = math.pi / 180
    h = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def get(u, data=None, headers=None, timeout=300):
    with urllib.request.urlopen(urllib.request.Request(u, data=data, headers={**UA, **(headers or {})}), timeout=timeout) as r:
        return r.read()


# ---------- fonti ----------
def scarica(folder):
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "IT.txt"), "wb") as f:
        f.write(zipfile.ZipFile(io.BytesIO(get(GEONAMES))).read("IT.txt"))
    with open(os.path.join(folder, "comuni-istat.csv"), "wb") as f:
        f.write(get(ISTAT))
    out = []
    for name, cls in CLASSI.items():
        # gli "insediamenti" sono decine di migliaia, quasi tutti copiati da GeoNames: servono solo i più noti
        least = "FILTER(?l >= 6)" if name == "insediamento" else ""
        query = f"""SELECT ?i ?n ?de ?c ?istat ?ele ?l WHERE {{
          ?i wdt:P31 wd:{cls}; wdt:P17 wd:Q38; wdt:P625 ?c; wikibase:sitelinks ?l; rdfs:label ?n. FILTER(LANG(?n)="it") {least}
          OPTIONAL {{ ?i rdfs:label ?de FILTER(LANG(?de)="de") }} OPTIONAL {{ ?i wdt:P2044 ?ele }}
          OPTIONAL {{ ?i wdt:P131 ?m. ?m wdt:P635 ?istat }} }}"""
        for k in range(6):
            try:
                d = json.loads(get(SPARQL, urllib.parse.urlencode({"query": query}).encode(),
                                   {"Accept": "application/sparql-results+json"}, 90))
                break
            except Exception as e:
                if k == 5:
                    raise
                print(f"  ! Wikidata {name}: {e}, riprovo", file=sys.stderr)
                time.sleep(30)
        rows = [[name, b["i"]["value"].rsplit("/", 1)[1]] + [b.get(x, {}).get("value", "") for x in ("n", "de", "c", "istat", "ele", "l")]
                for b in d["results"]["bindings"]]
        print(f"Wikidata {name}: {len(rows)}")
        out += rows
        time.sleep(2)
    with open(os.path.join(folder, "wikidata.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)


# ---------- unione ----------
class Vicini:
    """Punti raggruppati in caselle di 0,05° per trovare in fretta quelli vicini."""

    def __init__(self):
        self.g = collections.defaultdict(list)

    def add(self, p):
        self.g[(int(p["lat"] / 0.05), int(p["lon"] / 0.05))].append(p)

    def near(self, lat, lon, max_km):
        i, j, n = int(lat / 0.05), int(lon / 0.05), int(max_km / 3.5) + 1
        for a in range(i - n, i + n + 1):
            for b in range(j - n, j + n + 1):
                for p in self.g.get((a, b), ()):
                    d = km(lat, lon, p["lat"], p["lon"])
                    if d <= max_km:
                        yield d, p


def prepara(folder):
    data = json.load(open(COMUNI, encoding="utf-8"))
    F = {k: i for i, k in enumerate(data["campi"])}
    com = {r[0]: dict(istat=r[0], nome=r[F["nome"]], altro=r[F["altro"]], sigla=r[F["sigla"]], lat=r[F["lat"]], lon=r[F["lon"]],
                      alt=r[F["alt"]]) for r in data["comuni"]}
    by_name = collections.defaultdict(list)
    for c in com.values():
        by_name[norm(c["nome"].split("/")[0])].append(c)
    # i codici ISTAT di prima (Wikidata ha ancora quelli della Sardegna di qualche anno fa) si riconoscono dal nome
    old = {}
    for r in csv.reader(io.StringIO(open(os.path.join(folder, "comuni-istat.csv"), "rb").read().decode("latin1")), delimiter=";"):
        if len(r) > 6 and r[4].strip().isdigit():
            hits = by_name.get(norm(r[6]), [])
            if len(hits) == 1:
                old[r[4].strip().zfill(6)] = hits[0]["istat"]

    geo = [r.split("\t") for r in open(os.path.join(folder, "IT.txt"), encoding="utf-8").read().splitlines()]
    index, rejected, out = Vicini(), Vicini(), []
    centri = Vicini()
    for c in com.values():
        for n in {norm(x) for x in c["nome"].split("/")}:
            centri.add(dict(n=n, lat=c["lat"], lon=c["lon"]))

    def is_comune(nome, istat, lat, lon, extra=()):
        """Il capoluogo del comune con il suo nome (o una variante) c'è già in comuni.json."""
        c = com[istat]
        names = {norm(x) for x in [c["nome"], *c["nome"].split("/"), *(c["altro"] or "").split("/")] if x}
        if norm(nome) in names or any(p["n"] == norm(nome) for _, p in centri.near(lat, lon, 4)):
            return True
        close = km(lat, lon, c["lat"], c["lon"]) < 1.5
        a = {w for w in norm(nome).split() if len(w) > 3}
        b = {w for n in names for w in n.split() if len(w) > 3}
        return close and bool(a & b)

    def add(nome, istat, lat, lon, alt, ab, links=0, tipo="", altro=""):
        nome = nome.strip()
        p = dict(nome=nome[:1].upper() + nome[1:], istat=istat, lat=lat, lon=lon, alt=alt, ab=ab, links=links, tipo=tipo, altro=altro)
        out.append(p)
        index.add(p)
        return p

    skipped = collections.Counter()
    for r in geo:
        code = f"{r[6]}.{r[7]}"
        passo = code == "T.PASS"
        if not (r[6] == "P" and r[7] in ("PPL", "PPLL", "PPLX", "PPLA3") or passo):
            continue
        nome, istat, lat, lon = r[1], r[12], float(r[4]), float(r[5])
        if istat not in com:
            skipped["senza comune"] += 1
            continue
        ab = int(r[14] or 0)
        if RUMORE.search(norm(nome)) or RUMORE.search(nome) or re.search(r"\d{2,}$", nome) and "marilleva" not in nome.lower():
            skipped["non è un paese"] += 1
            rejected.add(dict(n=norm(nome), lat=lat, lon=lon))
            continue
        if not passo and (nome, com[istat]["nome"]) not in NOTI and (0 < ab < MIN_AB or (CASE.search(nome) and ab < 40)):
            skipped["case sparse"] += 1
            rejected.add(dict(n=norm(nome), lat=lat, lon=lon))
            continue
        if is_comune(nome, istat, lat, lon):
            skipped["è il comune"] += 1
            continue
        alt = int(r[16]) if r[16] not in ("", "-9999") else None
        tedesco = ""
        add(nome, istat, lat, lon, max(0, alt) if alt is not None else None, ab, 0, "passo" if passo else "", tedesco)

    # Wikidata: quanto è noto un luogo, il nome tedesco in Alto Adige e i luoghi che GeoNames non ha
    items = {}
    for tipo, qid, nome, de, c, istat, ele, links in json.load(open(os.path.join(folder, "wikidata.json"), encoding="utf-8")):
        m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", c)
        if not m:  # posizione sconosciuta
            continue
        lon, lat = map(float, m.groups())
        istat = istat if istat in com else old.get(istat, "")
        x = items.setdefault(qid, dict(nome=nome, de=de, lat=lat, lon=lon, istat=[], ele=None, links=int(links), tipi=set()))
        x["tipi"].add(tipo)
        if istat and istat not in x["istat"]:
            x["istat"].append(istat)
        if ele:
            x["ele"] = float(ele)
    matched = added = 0
    for x in sorted(items.values(), key=lambda v: -v["links"]):
        n = norm(re.sub(r"\s*\(.*?\)\s*$", "", x["nome"]))
        nome = re.sub(r"\s*\(.*?\)\s*$", "", x["nome"]).strip()
        if not nome or RUMORE.search(nome):
            continue
        same = [p for d, p in index.near(x["lat"], x["lon"], 4) if norm(p["nome"]) == n
                or (d < 2 and len(n) > 6 and (n in norm(p["nome"]) or (len(norm(p["nome"])) > 6 and norm(p["nome"]) in n)))]
        if same:
            p = max(same, key=lambda p: (norm(p["nome"]) == n, p["ab"]))
            p["links"] = max(p["links"], x["links"])
            if x["links"] >= 7 and norm(p["nome"]) != n:
                if norm(p["nome"]).startswith(n) or norm(p["nome"]).endswith(n):  # il nome più usato: Champoluc, Mondello
                    p["nome"], p["altro"] = nome[:1].upper() + nome[1:], p["nome"]
                else:
                    p["altro"] = p["altro"] or nome
            matched += 1
        else:
            if x["istat"]:
                istat = min(x["istat"], key=lambda i: km(x["lat"], x["lon"], com[i]["lat"], com[i]["lon"]))
            else:
                near = sorted(index.near(x["lat"], x["lon"], 6), key=lambda t: t[0])
                if not near:
                    continue
                istat = near[0][1]["istat"]
            if km(x["lat"], x["lon"], com[istat]["lat"], com[istat]["lon"]) > 45 and x["links"] < 6:
                continue
            if is_comune(nome, istat, x["lat"], x["lon"]) or CASE.search(nome) and x["links"] < 6 or re.search(r"\d{2,}$", nome):
                continue
            if NON_LUOGHI.search(nome):
                continue
            if x["tipi"] == {"insediamento"} and x["links"] < 6:  # voci create in automatico da GeoNames
                continue
            if x["links"] < 6 and any(p["n"] == n for _, p in rejected.near(x["lat"], x["lon"], 3)):
                continue
            alt = int(round(x["ele"])) if x["ele"] is not None and 0 <= x["ele"] < 4000 else None
            p = add(nome, istat, x["lat"], x["lon"], alt, 0, x["links"], "passo" if "passo" in x["tipi"] else "")
            added += 1
        if com[p["istat"]]["sigla"] == "BZ" and x["de"] and norm(x["de"]) != norm(p["nome"]):
            p["altro"] = re.sub(r"\s*\(.*?\)\s*$", "", x["de"])
        if x["tipi"] & {"sci", "balneare", "turistica"}:
            p["links"] = max(p["links"], 12)

    for nome, c, lat, lon, alt in EXTRA:
        cc = by_name[norm(c)]
        assert len(cc) == 1, c
        if not any(norm(p["nome"]) == norm(nome) for _, p in index.near(lat, lon, 4)):
            add(nome, cc[0]["istat"], lat, lon, alt, 0, 12)
    for p in out:
        if p["nome"] in ALIAS:
            p["altro"] = ALIAS[p["nome"]]
        if (p["nome"], com[p["istat"]]["nome"]) in NOTI:
            p["links"] = max(p["links"], 12)

    # "Tonale" accanto a "Passo del Tonale": resta il più noto
    out = [p for p in out if p["links"] >= 7 or not any(
        q is not p and q["links"] >= 12 and norm(q["nome"]).endswith(" " + norm(p["nome"])) for _, q in index.near(p["lat"], p["lon"], 1.2))]

    # un solo luogo per nome dentro lo stesso comune: quello più noto o più abitato
    best = {}
    for p in out:
        k = (p["istat"], slug(p["nome"]))
        c = com[p["istat"]]
        d = km(p["lat"], p["lon"], c["lat"], c["lon"])
        if not k[1] or d > 60 or any(q["n"] == norm(p["nome"]) for _, q in centri.near(p["lat"], p["lon"], 8)):
            continue  # nome vuoto, comune sbagliato, oppure è il centro di un comune
        if p["links"] < 7 and (norm(p["nome"]).startswith("scogli") or (p["alt"] or 0) > 3000):
            continue  # scogli e colli dei ghiacciai
        if k not in best or (p["links"], p["ab"]) > (best[k]["links"], best[k]["ab"]):
            best[k] = p
    rows = []
    for p in best.values():
        noto = 2 if p["links"] >= 12 else 1 if p["links"] >= 7 or p["ab"] >= 2000 else 0
        rows.append([p["istat"], p["nome"], p["altro"], round(p["lat"], 4), round(p["lon"], 4), p["alt"], p["ab"], noto])
    rows.sort(key=lambda r: (r[0], slug(r[1])))
    with open(OUT, "w", encoding="utf-8") as f:
        f.write('{"fonte":"Località: GeoNames (geonames.org, CC BY 4.0) e Wikidata (CC0)",\n'
                '"campi":["istat","nome","altro","lat","lon","alt","ab","noto"],\n"localita":[\n')
        f.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows))
        f.write("\n]}\n")
    print(f"{len(rows)} località ({sum(r[7] == 2 for r in rows)} molto note, {sum(r[7] == 1 for r in rows)} note, "
          f"{sum(r[5] is None for r in rows)} senza quota) in {len({r[0] for r in rows})} comuni; "
          f"Wikidata: {matched} riconosciute, {added} aggiunte; scartate: {dict(skipped)}")


if __name__ == "__main__":
    {"scarica": scarica, "prepara": prepara}[sys.argv[1]](sys.argv[2])
