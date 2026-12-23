"""Le carte della pioggia dei singoli giorni, per il dettaglio di un giorno (forme leggere, vedi forme.py).

    data/pioggia/icon-eu.json     mm in 3 ore, dai valori orari di ICON-EU (primi tre giorni, ore italiane 0, 3, 6...)
    data/pioggia/ecmwf.json       mm in 3 ore, da ECMWF IFS (fino a sei giorni)
    data/pioggia/ecmwf-ens.json   quanti scenari su 100 portano almeno 0,5 mm in 6 ore (per i giorni incerti), come le fasce dei comuni

Ogni file: {"run", "tipo", "soglie", "tempi": [[inizio, fine], ...], "forme": [[una forma per soglia], ...]}
Con i mm anche "giorni": {data: forme} e "soglie_giorno", il totale dei giorni interi (per le storie da condividere).
"""
import datetime as dt
import json
import os
from zoneinfo import ZoneInfo

import numpy as np

from . import forme

ROMA = ZoneInfo("Europe/Rome")
MM = (0.3, 1, 3, 8)       # mm in 3 ore: debole ... forte
PROB = (20, 40, 60, 80)   # scenari su 100
SOGLIA = 0.5              # mm in 6 ore perché uno scenario conti (RAIN_PERIOD in citta.py)
GIORNO = (1, 5, 10, 20)   # mm in un giorno
iso = lambda t: t.strftime("%Y-%m-%dT%H:%MZ")  # noqa: E731


def scrivi(public, nome, run, tipo, soglie, tempi, figure, **altro):
    path = os.path.join(public, "data", "pioggia", f"{nome}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(dict(formato=1, run=run.iso, tipo=tipo, soglie=soglie, tempi=tempi, forme=figure, **altro), f, separators=(",", ":"))
    os.replace(path + ".tmp", path)


class Cumulate:
    """Raccoglie la pioggia cumulata sull'Italia mentre si leggono le scadenze ora per ora."""

    def __init__(self):
        self.lon = self.lat = None
        self.v = {}

    def aggiungi(self, h, lats, lons, a):
        self.lon, self.lat, z = forme.ritaglia(lats, lons, a, forme.ITALIA)
        self.v[h] = np.nan_to_num(z).astype(np.float32)

    def scrivi(self, public, nome, run, log=print):
        if len(self.v) < 3:
            return
        ore = sorted(self.v)
        self.v.setdefault(0, np.zeros_like(self.v[ore[0]]))
        ore = sorted(self.v)
        fitto = 1 in self.v  # con i valori orari le fasce seguono le ore italiane, altrimenti quelle del modello
        vale = {h: run.time + dt.timedelta(hours=h) for h in ore}
        giunte = [h for h in ore if (vale[h].astimezone(ROMA).hour if fitto else vale[h].hour) % 3 == 0]
        tempi, figure = [], []
        passo = abs(float(self.lon[1] - self.lon[0]))
        for a, b in zip(giunte, giunte[1:]):
            if b - a != 3:
                continue
            z = np.maximum(self.v[b] - self.v[a], 0)
            x, y, z = forme.fine(self.lon, self.lat, z, 0.0625, 1.3 if passo < 0.2 else 2.6)
            tempi.append([iso(vale[a]), iso(vale[b])])
            figure.append(forme.zone(x, y, z, MM, forme.ITALIA, 0.02, 0.006))
        giorni = {}
        for h in ore:  # da mezzanotte a mezzanotte in Italia (o alla scadenza più vicina)
            t = vale[h].astimezone(ROMA)
            if t.hour > 2 or h + 24 not in self.v or (fitto and t.hour) or t.date().isoformat() in giorni:
                continue
            x, y, z = forme.fine(self.lon, self.lat, np.maximum(self.v[h + 24] - self.v[h], 0), 0.0625, 1.3 if passo < 0.2 else 2.6)
            giorni[t.date().isoformat()] = forme.zone(x, y, z, GIORNO, forme.ITALIA, 0.02, 0.006)
        scrivi(public, nome, run, "mm", MM, tempi, figure, giorni=giorni, soglie_giorno=GIORNO)
        log(f"    carte della pioggia {nome}: {len(tempi)} fasce")


class Scenari:
    """Conta gli scenari con pioggia nelle 6 ore, scadenza per scadenza: la soglia è quella delle fasce dei comuni."""

    def __init__(self, membri):
        self.prima, self.ora, self.p = {}, {}, []
        self.h0, self.lon, self.membri = None, None, membri

    def aggiungi(self, membro, lats, lons, a):
        self.lon, self.lat, z = forme.ritaglia(lats, lons, a, forme.ITALIA)
        self.ora[membro] = z.astype(np.float32)

    def fine_scadenza(self, h):
        if not self.ora:
            return
        comuni = [m for m in self.ora if m in self.prima]
        zero = self.h0 is None and h == 6  # la prima scadenza parte da zero
        dati = [self.ora[m] - self.prima[m] for m in comuni] if comuni else list(self.ora.values()) if zero else []
        if len(dati) >= 0.6 * self.membri and (zero or h - self.h0 == 6):
            self.p.append((h - 6, h, np.mean([d >= SOGLIA for d in dati], axis=0) * 100))
        self.prima, self.ora, self.h0 = self.ora, {}, h

    def scrivi(self, public, nome, run, log=print):
        if not self.p:
            return
        tempi, figure = [], []
        for a, b, p in self.p:
            x, y, z = forme.fine(self.lon, self.lat, p, 0.0625, 3.2)
            tempi.append([iso(run.time + dt.timedelta(hours=a)), iso(run.time + dt.timedelta(hours=b))])
            figure.append(forme.zone(x, y, z, PROB, forme.ITALIA, 0.03, 0.01))
        scrivi(public, nome, run, "prob", PROB, tempi, figure)
        log(f"    carte della probabilità di pioggia {nome}: {len(tempi)} fasce")
