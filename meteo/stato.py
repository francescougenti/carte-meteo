"""Stato dei dati: quando è arrivato l'ultimo dato di ogni fonte (data/stato.json).

Lo leggono la pagina "Come funziona" e la sentinella (meteo/sentinella.py), che avvisa se una fonte è ferma.
`ultimo` è l'ora del dato, non quella in cui l'abbiamo cercato: se una fonte non risponde resta l'ultima volta buona.
"""
import datetime as dt
import json
import os
import urllib.request

from . import citta
from .sources import MODELS, UA, now_utc

RADAR = os.environ.get("METEO_RADAR_API") or "https://radar-api.protezionecivile.it/findLastProductByType?type=SRI"
# ore oltre le quali una fonte è ferma: di solito 24; di più per chi pubblica una o due volte al giorno
LIMITS = {"ecmwf-ens": 30, "allerte": 36, "mare": 36, "neve": 30, "aeroporti": 30, "piste": 48}
NAMES = {"centraline": "Centraline MeteoNetwork", "radar": "Radar della pioggia", "allerte": "Allerte della Protezione Civile",
         "mare": "Stato del mare", "neve": "Neve in montagna", "aeroporti": "Misure degli aeroporti", "piste": "Piste e impianti"}


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def radar_time():
    req = urllib.request.Request(RADAR, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        ms = json.load(r)["lastProducts"][0]["time"]
    return iso(dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc))


def sample_run(public, name):
    import numpy as np
    with np.load(os.path.join(public, "data", "campioni", f"{name}.npz")) as z:
        return str(z["run"])


def update(public, manifest, log=print, now=None):
    now = now or now_utc()
    path = os.path.join(public, "data", "stato.json")
    before = {f["id"]: f for f in (citta.read_json(path) or {}).get("fonti", [])}
    data = lambda *p: citta.read_json(os.path.join(public, "data", *p)) or {}  # noqa: E731
    runs = {**manifest.get("models", {}), **manifest.get("ensembles", {})}
    out = [dict(id=mid, nome=m.label, tipo="modello", ultimo=(runs.get(mid) or {}).get("run")) for mid, m in MODELS.items()]
    others = [("radar", radar_time), ("allerte", lambda: (data("allerte.json")["emesso"] or "")[:19] + "Z"),
              ("mare", lambda: sample_run(public, "ecmwf-mare")), ("neve", lambda: sample_run(public, "icon-eu-neve")),
              ("aeroporti", lambda: data("verifica", "osservazioni.json")["aggiornato"])]
    if os.environ.get("MNW_TOKEN") or "centraline" in before:
        others.insert(0, ("centraline", lambda: data("stazioni.json")["aggiornato"]))
    if now.month in (12, 1, 2, 3, 4):
        others.append(("piste", lambda: data("sci.json")["aggiornato"]))
    for sid, read in others:
        try:
            last = read()
            dt.datetime.strptime(last, "%Y-%m-%dT%H:%M:%SZ")
        except Exception as e:
            last = (before.get(sid) or {}).get("ultimo")
            log(f"Stato: {NAMES[sid]} non letto ({e})")
        out.append(dict(id=sid, nome=NAMES[sid], tipo="fonte", ultimo=last))
    for f in out:
        f["limite_ore"] = LIMITS.get(f["id"], 24)
        if f["ultimo"] is None:  # mai arrivato: si conta da adesso, così l'avviso parte dopo il limite
            f["ultimo"] = (before.get(f["id"]) or {}).get("ultimo") or iso(now)
    citta.write_json(path, dict(formato=1, aggiornato=iso(now), fonti=out))
    old = [f["nome"] for f in out if hours(f["ultimo"], now) > f["limite_ore"]]
    log("Stato dei dati: " + ("fermi " + ", ".join(old) if old else f"tutte le {len(out)} fonti aggiornate"))


def hours(t, now):
    return (now - dt.datetime.strptime(t, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)).total_seconds() / 3600
