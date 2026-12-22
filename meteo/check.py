"""Controllo veloce (solo libreria standard): c'è una corsa GFS o ECMWF più nuova di quella pubblicata?

    python3 -m meteo.check --manifest-url https://utente.github.io/carte-meteo/data/manifest.json
"""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone

from .sources import MODELS, http_get, log

STATIONS_EVERY = 40 * 60  # le centraline si riscaricano circa ogni ora (i controlli girano ogni mezz'ora)


def stations_due(manifest_url):
    """Con il token MeteoNetwork le centraline vanno aggiornate anche senza corse nuove."""
    if not os.environ.get("MNW_ATTIVO"):
        return False
    if not manifest_url:
        return True
    url = manifest_url.rsplit("/", 1)[0] + "/stazioni.json"
    try:
        sep = "&" if "?" in url else "?"
        d = json.loads(http_get(f"{url}{sep}t={int(time.time())}", tries=2))
        t = datetime.strptime(d["aggiornato"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - t).total_seconds()
    except Exception:
        log("Centraline MeteoNetwork: mai pubblicate, le scarico")
        return True
    log(f"Centraline MeteoNetwork: pubblicate {age / 60:.0f} minuti fa")
    return age > STATIONS_EVERY


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest-url", default="")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args(argv)

    published = {}
    if a.manifest_url:
        try:
            sep = "&" if "?" in a.manifest_url else "?"
            m = json.loads(http_get(f"{a.manifest_url}{sep}t={int(time.time())}", tries=2))
            published = {**m.get("models", {}), **m.get("ensembles", {})}
        except Exception as e:
            log(f"Manifest pubblicato non leggibile ({e}): genero tutto")
    need = []
    for mid, model in MODELS.items():
        run = model.latest()
        cur = published.get(mid, {}).get("run")
        if run is None:
            log(f"{model.label}: nessuna corsa completa trovata")
            continue
        log(f"{model.label}: ultima corsa {run.time:%d/%m %H}Z, pubblicata {cur or 'nessuna'}")
        if a.force or run.iso > (cur or ""):  # una copia in ritardo non deve far tornare indietro
            need.append(mid)
    extra = ["centraline"] if stations_due(a.manifest_url) else []
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a") as f:
            f.write(f"update={'true' if need or extra else 'false'}\nmodels={','.join(need)}\n")
    log("Da aggiornare: " + (", ".join(need + extra) if need or extra else "niente"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
