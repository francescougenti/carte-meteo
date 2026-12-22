"""Le coste e i confini delle carte disegnate dal sito, in tracciati leggeri: site/geo/italia.json.

    python tools/prepara_forme_geo.py
"""
import json
import os
import sys

from shapely import wkb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from meteo import forme  # noqa: E402


def carica(nome):
    with open(os.path.join(ROOT, "assets", "geo", nome + ".wkb"), "rb") as f:
        return wkb.loads(f.read())


def scrivi(nome, **d):
    path = os.path.join(ROOT, "site", "geo", nome + ".json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(d, f, separators=(",", ":"))
    print(nome, os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    q = forme.ITALIA
    terra, regioni = carica("italia_land").intersection(q.vista), carica("italia_admin1").intersection(q.vista)
    scrivi("italia", terra=forme.tracciato(terra.simplify(.008), q, amin=.0008),
           regioni=forme.tracciato(regioni.simplify(.014), q, chiudi=False) or forme.tracciato(regioni.simplify(.014), q))
