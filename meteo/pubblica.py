"""Porta le carte su Cloudflare Pages: su GitHub restano solo le pagine e i dati.

    python -m meteo.pubblica --public public

GitHub Pages si ferma a 1 GB per sito e le carte ne occupano quasi tutto. Con i segreti CLOUDFLARE_API_TOKEN e
CLOUDFLARE_ACCOUNT_ID la cartella maps/ va in un progetto Cloudflare Pages (fino a 20.000 file, 25 MB ciascuno);
senza segreti non cambia nulla e le carte restano dentro il sito.

Ogni caricamento ha un indirizzo suo (https://<codice>.<progetto>.pages.dev) che non cambia più: lo si scrive nel
manifest come `maps_base`. Così chi sta guardando il sito vede sempre carte e orari della stessa corsa, anche nei
minuti in cui si aggiorna. Se le carte non sono cambiate si riusa l'indirizzo di prima. Se il caricamento non riesce
resta pubblicato il manifest precedente, che punta alle carte precedenti, e si riprova al giro dopo.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request

from .sources import log

PROGETTO = "ventaglio-carte"
WRANGLER = "wrangler@4.176.2"  # versione fissa: è il programma che riceve la chiave
MAX_FILE = 20000        # piano gratuito di Cloudflare Pages
MAX_MB = 25
INDIRIZZO = re.compile(r"https://[0-9a-f]{6,12}\.[a-z0-9-]+\.pages\.dev")
COLORI = re.compile(r"\x1b\[[0-9;]*m")
CHIAVE = re.compile(r"authentication (failed|error)|code: (9106|9109|10000|10001|6003)\b|invalid api token", re.I)

HEADERS = """/maps/*
  Access-Control-Allow-Origin: *
  Cache-Control: public, max-age=31536000, immutable
  X-Robots-Tag: noindex
"""
PAGINA = """<!doctype html><html lang="it"><meta charset="utf-8"><meta name="robots" content="noindex">
<title>Ventaglio: archivio delle carte</title><p>Qui ci sono solo le immagini delle carte di
<a href="https://francescougenti.github.io/carte-meteo/">Ventaglio</a>.</p></html>
"""


def leggi(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def scrivi(path, obj):
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(path + ".tmp", path)


def scarica(url, tries=3, pausa=5):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Ventaglio", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read(), r.headers
        except Exception:
            if k == tries - 1:
                raise
            time.sleep(pausa)


def online(site):
    """Il manifest pubblicato adesso (None se non si legge)."""
    if not site:
        return None
    try:
        body, _ = scarica(f"{site.rstrip('/')}/data/manifest.json?t={int(time.time())}")
        return json.loads(body)
    except Exception as e:
        log(f"Manifest pubblicato non leggibile: {e}")
        return None


def stesse_carte(a, b):
    """Le due liste descrivono le stesse immagini? (`updated` cambia a ogni rigenerazione, anche della stessa corsa)"""
    return bool(a and b) and all(a.get(g, {}) == b.get(g, {}) for g in ("models", "ensembles"))


def account(token):
    """Il codice dell'account: dal segreto (va bene anche l'indirizzo intero del pannello) o chiesto a Cloudflare."""
    m = re.search(r"[0-9a-f]{32}", os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").lower())
    if m:
        return m.group(0)
    req = urllib.request.Request("https://api.cloudflare.com/client/v4/accounts",
                                 headers={"Authorization": f"Bearer {token}", "User-Agent": "Ventaglio"})
    with urllib.request.urlopen(req, timeout=60) as r:
        found = [x["id"] for x in json.load(r).get("result") or []]
    if len(found) != 1:
        raise RuntimeError("manca il segreto CLOUDFLARE_ACCOUNT_ID")
    return found[0]


def wrangler(env, *args, timeout=2400):
    cmd = os.environ.get("VENTAGLIO_WRANGLER", f"npx --yes {WRANGLER}").split()
    p = subprocess.run([*cmd, *args], env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                       stderr=subprocess.STDOUT, text=True, timeout=timeout)
    return p.returncode, COLORI.sub("", p.stdout)


def campioni(maps):
    """Una carta per modello, per controllare che il caricamento sia arrivato davvero."""
    out = []
    for mid in sorted(os.listdir(maps)):
        fs = sorted(os.path.join(d, f) for d, _, names in os.walk(os.path.join(maps, mid)) for f in names)
        if fs:
            out.append(fs[len(fs) // 2])
    return out


def controlla(base, cartella):
    for path in campioni(os.path.join(cartella, "maps")):
        rel = os.path.relpath(path, cartella).replace(os.sep, "/")
        with open(path, "rb") as f:
            atteso = f.read()
        for k in range(8):  # l'indirizzo nuovo può metterci qualche secondo a rispondere
            try:
                body, headers = scarica(base + rel, tries=1)
                if body == atteso and headers.get("Access-Control-Allow-Origin") == "*":
                    break
                motivo = "contenuto diverso" if body != atteso else "permesso di lettura mancante"
            except Exception as e:
                motivo = str(e)
            time.sleep(min(5 * (k + 1), 20))
        else:
            raise RuntimeError(f"{rel} non risponde bene dal nuovo indirizzo ({motivo})")


def carica(cartella, token):
    sizes = [os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(cartella) for f in fs]
    log(f"Carte da pubblicare: {len(sizes)} file, {sum(sizes) / 1e6:.0f} MB")
    if len(sizes) > MAX_FILE:
        raise RuntimeError(f"{len(sizes)} file: Cloudflare Pages ne accetta al massimo {MAX_FILE}")
    if len(sizes) > MAX_FILE * 0.9:
        log(f"::warning::Le carte sono {len(sizes)}: il limite di Cloudflare Pages è {MAX_FILE} file")
    if max(sizes) > MAX_MB * 1024 * 1024:
        raise RuntimeError(f"una carta supera {MAX_MB} MB")
    env = {**os.environ, "CLOUDFLARE_API_TOKEN": token, "CLOUDFLARE_ACCOUNT_ID": account(token),
           "CI": "1", "WRANGLER_SEND_METRICS": "false", "WRANGLER_HIDE_BANNER": "true", "NO_COLOR": "1"}
    destinazione = ("pages", "deploy", cartella, "--project-name", PROGETTO, "--branch", "main", "--commit-dirty=true")
    for k in range(3):
        t0 = time.time()
        code, out = wrangler(env, *destinazione)
        trovati = INDIRIZZO.findall(out)
        if code == 0 and trovati:
            log(f"Caricate in {time.time() - t0:.0f} s: {trovati[-1]}")
            return trovati[-1] + "/"
        log(f"Caricamento non riuscito (tentativo {k + 1}):\n{out.strip()[-1500:]}")
        if CHIAVE.search(out):  # inutile riprovare: va corretto il segreto
            raise RuntimeError("Cloudflare rifiuta la chiave: controllare CLOUDFLARE_API_TOKEN "
                               "(permesso Cloudflare Pages: Edit) e CLOUDFLARE_ACCOUNT_ID")
        if "does not exist" in out:  # la prima volta il progetto non c'è ancora
            _, out = wrangler(env, "pages", "project", "create", PROGETTO, "--production-branch", "main", timeout=300)
            log(out.strip()[-600:])
        else:
            time.sleep(20)
    raise RuntimeError("Cloudflare non ha accettato le carte")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--public", default="public")
    ap.add_argument("--carte", default="carte", help="cartella di appoggio per il caricamento")
    a = ap.parse_args(argv)
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
    maps, manifest = os.path.join(a.public, "maps"), os.path.join(a.public, "data", "manifest.json")
    if not token:
        log("Carte dentro il sito (nessun segreto Cloudflare)")
        size = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(a.public) for f in fs) / 1e6
        if size > 950:
            log(f"::warning::Il sito occupa {size:.0f} MB: GitHub Pages accetta al massimo 1 GB")
        return 0
    if not os.path.isdir(maps) or not os.path.exists(manifest):
        log("::warning::Nessuna carta da spostare")
        return 0

    m = leggi(manifest)
    prima = online(os.environ.get("METEO_SITE_URL", ""))
    vecchio = (prima or {}).get("maps_base")
    shutil.rmtree(a.carte, ignore_errors=True)
    os.makedirs(a.carte)
    shutil.move(maps, os.path.join(a.carte, "maps"))
    if vecchio and stesse_carte(m, prima):
        log(f"Carte già online: {vecchio}")
        m["maps_base"] = vecchio
        scrivi(manifest, m)
        return 0
    try:
        for name, text in (("_headers", HEADERS), ("index.html", PAGINA), ("404.html", PAGINA)):
            with open(os.path.join(a.carte, name), "w", encoding="utf-8") as f:
                f.write(text)
        base = carica(a.carte, token)
        controlla(base, a.carte)
        m["maps_base"] = base
        scrivi(manifest, m)
        return 0
    except Exception as e:
        log(f"::error::Carte non pubblicate su Cloudflare: {e}")
        if vecchio:
            log("Restano online le carte di prima; si riprova al prossimo giro")
            scrivi(manifest, prima)
        else:
            log("Le carte restano dentro il sito, come finora")
            shutil.move(os.path.join(a.carte, "maps"), maps)
        return 3


if __name__ == "__main__":
    sys.exit(main())
