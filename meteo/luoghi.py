"""Luoghi della previsione "La tua città".

- I capoluoghi di provincia e le località dei meteogrammi (per esempio Ostuni) hanno una previsione calcolata
  esattamente nel loro punto (data/citta/<id>.json).
- Tutti gli altri comuni sono raggruppati in zone di 0,25° (circa 25 km, la maglia dei modelli globali):
  la previsione si calcola una volta per zona, nel baricentro dei suoi comuni e alla loro quota mediana
  (data/celle/<id>.json); il sito la adatta poi all'altitudine di ogni comune.

- Frazioni, località turistiche, quartieri e passi usano la previsione del punto o della zona più vicini, adattata dal
  sito alla loro altitudine.

L'elenco completo dei comuni è in assets/luoghi/comuni.json (vedi tools/prepara_luoghi.py), quello delle località in
assets/luoghi/localita.json (vedi tools/prepara_localita.py).
"""
import functools
import json
import os
import re
import statistics
import unicodedata

import numpy as np

from . import config as C

PATH = os.path.join(os.path.dirname(__file__), "..", "assets", "luoghi", "comuni.json")
PATH_LOC = os.path.join(os.path.dirname(PATH), "localita.json")


def slug(s):
    s = unicodedata.normalize("NFKD", s.split("/")[0]).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


@functools.lru_cache(maxsize=1)
def all_places():
    """Tutti i comuni, con un identificativo leggibile e unico (nome, più la sigla se il nome si ripete)."""
    with open(PATH, encoding="utf-8") as f:
        data = json.load(f)
    F = {k: i for i, k in enumerate(data["campi"])}
    rows = data["comuni"]
    seen = {}
    for r in rows:
        seen[slug(r[F["nome"]])] = seen.get(slug(r[F["nome"]]), 0) + 1
    out = []
    for r in rows:
        s = slug(r[F["nome"]])
        prov, reg = data["province"].get(r[F["sigla"]], ["", ""])
        out.append(dict(
            id=s if seen[s] == 1 else f"{s}-{r[F['sigla']].lower()}", istat=r[F["istat"]], name=r[F["nome"]],
            alt_name=r[F["altro"]] or None, sigla=r[F["sigla"]], provincia=prov, regione=reg,
            capoluogo=bool(r[F["capoluogo"]]), lat=r[F["lat"]], lon=r[F["lon"]], alt=r[F["alt"]]))
    return out


@functools.lru_cache(maxsize=1)
def active():
    """Luoghi con la previsione per città, in ordine stabile (codice ISTAT)."""
    places = all_places()
    by_id = {p["id"]: p for p in places}
    keep = {p["id"] for p in places if p["capoluogo"]}
    keep |= {c["id"] for c in C.CITIES if c["id"] in by_id}
    return [p for p in places if p["id"] in keep]


CELL = 0.25  # gradi


@functools.lru_cache(maxsize=1)
def cells():
    """Zone che raggruppano i comuni non calcolati punto per punto."""
    act = {p["id"] for p in active()}
    groups = {}
    for p in all_places():
        if p["id"] not in act:
            groups.setdefault((round(p["lat"] / CELL), round(p["lon"] / CELL)), []).append(p)
    out = []
    for (i, j), ps in sorted(groups.items()):
        alts = [p["alt"] for p in ps if p["alt"] is not None]
        out.append(dict(id=f"z{round(i * CELL * 100):04d}-{round(j * CELL * 100):04d}",
                        lat=round(sum(p["lat"] for p in ps) / len(ps), 4),
                        lon=round(sum(p["lon"] for p in ps) / len(ps), 4),
                        alt=int(statistics.median(alts)) if alts else None,
                        comuni=[p["id"] for p in ps]))
    return out


_STATIONS = []


def load_stations(public):
    """Stazioni aeroportuali viste finora nei bollettini METAR (data/verifica/osservazioni.json):
    i modelli deterministici si leggono anche lì, alla quota della stazione, per la verifica."""
    global _STATIONS
    try:
        with open(os.path.join(public, "data", "verifica", "osservazioni.json"), encoding="utf-8") as f:
            st = json.load(f).get("stazioni", {})
    except Exception:
        st = {}
    _STATIONS = [dict(id=f"st-{icao}", icao=icao, name=v[0], lat=v[1], lon=v[2], alt=v[3])
                 for icao, v in sorted(st.items()) if v[1] is not None and v[2] is not None]
    return _STATIONS


def stations():
    return list(_STATIONS)


def sample_points(with_stations=True):
    """Tutti i punti in cui si leggono i modelli: luoghi attivi, zone e (per i deterministici) stazioni."""
    return active() + cells() + (stations() if with_stations else [])


@functools.lru_cache(maxsize=1)
def localities():
    """Frazioni e località: identificativo "<comune>/<nome>" (per esempio pinzolo/madonna-di-campiglio), posizione e comune."""
    by_istat = {p["istat"]: p for p in all_places()}
    with open(PATH_LOC, encoding="utf-8") as f:
        data = json.load(f)
    F = {k: i for i, k in enumerate(data["campi"])}
    out = []
    for r in data["localita"]:
        c = by_istat.get(r[F["istat"]])
        if c is None:  # comune soppresso dopo la preparazione dell'elenco
            continue
        alt = r[F["alt"]]
        out.append(dict(id=f"{c['id']}/{slug(r[F['nome']])}", name=r[F["nome"]], alt_name=r[F["altro"]] or None, comune=c,
                        lat=r[F["lat"]], lon=r[F["lon"]], alt=c["alt"] if alt is None else alt, ab=r[F["ab"]], noto=r[F["noto"]]))
    return out


SEA_KM = 5.0  # una frazione è "sul mare" entro 5 km dalla costa (per i comuni vale la distanza del loro centro)


def files_of_localities(coast, sea_ids):
    """Per ogni località il file della previsione più adatta: il punto o la zona più vicini, contando anche il dislivello
    (100 metri valgono come 1 km). Chi è sul mare prende, se c'è entro 60 km, un punto con lo stato del mare.
    `coast` è la distanza dalla costa in km di ogni località, `sea_ids` i punti con le onde."""
    locs = localities()
    pts = [(p, f"citta/{p['id']}") for p in active()] + [(c, f"celle/{c['id']}") for c in cells()]
    la, lo = (np.radians([p[k] for p, _ in pts]) for k in ("lat", "lon"))
    xyz = np.column_stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])
    alt = np.array([p["alt"] or 0 for p, _ in pts], float)
    has_sea = np.array([p["id"] in sea_ids for p, _ in pts])
    out = []
    for k in range(0, len(locs), 4000):
        part = locs[k:k + 4000]
        a, b = (np.radians([p[x] for p in part]) for x in ("lat", "lon"))
        dot = np.column_stack([np.cos(a) * np.cos(b), np.cos(a) * np.sin(b), np.sin(a)]) @ xyz.T
        km = 6371.0 * np.arccos(np.clip(dot, -1, 1))
        cost = km + np.abs(np.array([p["alt"] or 0 for p in part], float)[:, None] - alt[None, :]) / 100
        near = np.asarray(coast[k:k + 4000]) <= SEA_KM
        sea = np.where(has_sea[None, :] & (km <= 60), cost, np.inf)
        use_sea = near & np.isfinite(sea.min(axis=1))
        best = np.where(use_sea, sea.argmin(axis=1), cost.argmin(axis=1))
        out += [(pts[int(i)][1], bool(s)) for i, s in zip(best, use_sea)]
    return out


def file_of():
    """Comune -> file della sua previsione ("citta/<id>" oppure "celle/<id>")."""
    out = {p["id"]: f"citta/{p['id']}" for p in active()}
    for c in cells():
        for cid in c["comuni"]:
            out[cid] = f"celle/{c['id']}"
    return out
