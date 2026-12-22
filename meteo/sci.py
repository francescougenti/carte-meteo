"""Comprensori sciistici italiani: aperti o chiusi, impianti e piste aperte, neve a valle e in quota.

Fonte: LiftRadar (liftradar.eu), che raccoglie due volte al giorno i bollettini dei comprensori e degli enti
turistici (Dolomiti Superski tramite l'Open Data Hub dell'Alto Adige, Valle d'Aosta, Trentino, Bormio,
Livigno, Friuli Venezia Giulia...) e il pericolo valanghe AINEVA / Euregio.

Risultato: data/sci.json, con la località che dà il nome a ogni comprensorio o il comune più vicino (per la previsione).
"""
import datetime as dt
import json
import os
import urllib.request

import numpy as np

from . import citta, luoghi

URLS = [os.environ.get("METEO_SCI_URL") or "https://raw.githubusercontent.com/mironiasty/liftradar/data/json/index.json",
        "https://liftradar.eu/json/index.json"]
UA = "Ventaglio/1.0 (sito meteo personale; https://francescougenti.github.io/carte-meteo/)"
STATUS = {"open": "aperto", "closed": "chiuso", "no_report": "senza bollettino"}


def fetch():
    err = None
    for u in URLS:
        try:
            req = urllib.request.Request(u, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())
        except Exception as e:  # si prova la copia successiva
            err = e
    raise err


def model_snow(public):
    """{comprensorio: dict(valle, cima, quota, cima_3g)} dalla neve al suolo di ICON-EU (cm), adesso e tra 3 giorni."""
    path = os.path.join(public, "data", "campioni", "icon-eu-neve.npz")
    if not os.path.exists(path):
        return {}
    with np.load(path) as z:
        ids = [str(x) for x in z["ids"]]
        valid = np.array([dt.datetime.strptime(str(v), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc).timestamp()
                          for v in z["valid"]])
        top, low, alt = z["v_cima"].astype(float), z["v_valle"].astype(float), z["orog"].astype(float)
    now = dt.datetime.now(dt.timezone.utc).timestamp()
    if not len(valid) or now - valid[-1] > 2 * 86400:
        return {}  # dati troppo vecchi
    k = int(np.argmin(np.abs(valid - now)))
    k3 = int(np.argmin(np.abs(valid - now - 3 * 86400)))
    cm = lambda v: None if not np.isfinite(v) else int(round(max(float(v), 0.0)))  # noqa: E731
    return {rid: dict(valle=cm(low[i, k]), cima=cm(top[i, k]), quota=None if not np.isfinite(alt[i]) else int(round(alt[i], -1)),
                      cima_3g=cm(top[i, k3]) if k3 != k else None)
            for i, rid in enumerate(ids)}


def nearest_comune(lat, lon, places, xyz):
    la, lo = np.radians(lat), np.radians(lon)
    p = np.array([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])
    k = int(np.argmax(xyz @ p))
    d = 6371.0 * float(np.arccos(np.clip(xyz[k] @ p, -1, 1)))
    return places[k], d


def words(s):
    return luoghi.slug(s).split("-")


def named_place(name, lat, lon, max_km=9.0):
    """La località nota che dà il nome al comprensorio ("Madonna di Campiglio", "San Martino di Castrozza - Passo Rolle")."""
    best = None
    text = "-" + "-".join(words(name.replace("/", "-"))) + "-"
    r = np.pi / 180
    for p in luoghi.localities():
        if not p["noto"] or abs(p["lat"] - lat) > 0.1 or abs(p["lon"] - lon) > 0.15:
            continue
        pos = min((k for k in (text.find(f"-{luoghi.slug(n)}-") for n in (p["name"], p["alt_name"]) if n and len(n) > 4) if k >= 0), default=None)
        if pos is None:
            continue
        h = np.sin((p["lat"] - lat) * r / 2) ** 2 + np.cos(lat * r) * np.cos(p["lat"] * r) * np.sin((p["lon"] - lon) * r / 2) ** 2
        d = 12742 * float(np.arcsin(np.sqrt(h)))
        if d <= max_km and (best is None or (pos, d) < best[0]):  # il primo nome citato, poi il più vicino
            best = ((pos, d), p, d)
    return best and best[1:]


def update(public, log=print):
    data = fetch()
    resorts = [r for r in data.get("resorts", []) if r.get("country") == "it" and r.get("location")]
    if not resorts:
        log("Piste da sci: nessun comprensorio italiano nella fonte")
        return
    places = luoghi.all_places()
    la, lo = np.radians([p["lat"] for p in places]), np.radians([p["lon"] for p in places])
    xyz = np.column_stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])
    model = model_snow(public)
    out = []
    for r in resorts:
        loc = r["location"]
        c, d = named_place(r["name"], loc["lat"], loc["lon"]) or nearest_comune(loc["lat"], loc["lon"], places, xyz)
        lifts, slopes, snow, av = r.get("lifts") or {}, r.get("slopes") or {}, r.get("snow") or {}, r.get("avalanche") or {}
        out.append(dict(
            id=r["id"], nome=r["name"], regione=r.get("region"), lat=round(loc["lat"], 4), lon=round(loc["lon"], 4),
            stato=r.get("status"), controllato=r.get("checked_at"),
            impianti=[lifts.get("open"), lifts.get("total")] if lifts else None,
            piste=[slopes.get("open"), slopes.get("total")] if slopes.get("total") is not None else None,
            km=[slopes.get("open_km"), slopes.get("total_km")] if slopes.get("total_km") is not None else None,
            neve=[snow.get("valley_cm"), snow.get("mountain_cm"), snow.get("fresh_cm")],
            valanghe=av.get("danger_level"), modello=model.get(r["id"]),
            comune=c["id"], comune_nome=c["name"], comune_km=round(d, 1)))
    out.sort(key=lambda x: (x["regione"] or "", x["nome"]))
    n_open = sum(x["stato"] == "open" for x in out)
    lifts = [x["impianti"] for x in out if x["impianti"] and x["impianti"][0] is not None]
    kms = [x["km"] for x in out if x["km"] and x["km"][0] is not None and x["km"][1] is not None]
    summary = dict(comprensori=len(out), aperti=n_open, impianti=[sum(a for a, _ in lifts), sum(b for _, b in lifts)],
                   km=[round(sum(a for a, _ in kms)), round(sum(b for _, b in kms))])
    citta.write_json(os.path.join(public, "data", "sci.json"), dict(
        formato=1, aggiornato=dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        fonte_aggiornata=data.get("generated_at"), totale=summary, comprensori=out,
        fonte="LiftRadar (liftradar.eu), dai bollettini dei comprensori e degli enti turistici; pericolo valanghe AINEVA ed Euregio",
        link="https://liftradar.eu"))
    log(f"Piste da sci: {len(out)} comprensori italiani, {n_open} aperti")
