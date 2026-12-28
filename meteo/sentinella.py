"""Sentinella: se una fonte di dati è ferma apre una segnalazione su GitHub, che arriva per email al proprietario.

    python3 -m meteo.sentinella --url https://utente.github.io/carte-meteo --repo utente/carte-meteo

Gira a ogni controllo (circa ogni mezz'ora) e usa solo la libreria standard. C'è al massimo una segnalazione aperta:
si aggiorna quando si ferma qualcos'altro e si chiude da sola quando tutto riparte. Per la stessa fonte se ne apre al massimo
una ogni 24 ore: una fonte che va e viene non deve riempire la posta.
"""
import argparse
import datetime as dt
import json
import os
import re
import sys
import urllib.request

from .sources import http_get, log, now_utc

API = os.environ.get("GITHUB_API_URL") or "https://api.github.com"
LABEL = "dati-fermi"
SITE_HOURS = 24  # il sito stesso non si aggiorna
QUIET_HOURS = 24  # dopo una segnalazione, silenzio sulla stessa fonte
EFFECT = {
    "ecmwf-ens": "Le carte e le probabilità degli scenari restano vecchie.", "gefs": "Le carte e le probabilità degli scenari restano vecchie.",
    "centraline": "Mancano le misure vicine e la correzione di oggi.", "radar": "Il radar mostra immagini vecchie.",
    "allerte": "Gli avvisi di allerta possono non essere quelli di oggi.", "mare": "Lo stato del mare non è aggiornato.",
    "neve": "La stima della neve in montagna non è aggiornata.", "aeroporti": "La classifica dei modelli non va avanti.",
    "piste": "Piste e impianti aperti non sono aggiornati.", "sito": "Nessuna previsione viene aggiornata.",
}


def age(t, now):
    return (now - dt.datetime.strptime(t, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)).total_seconds() / 3600


def ago(h):
    return f"{h:.0f} ore" if h < 72 else f"{h / 24:.0f} giorni"


def stopped(state, now):
    """[(id, nome, ore)] delle fonti ferme."""
    h = age(state["aggiornato"], now)
    if h > SITE_HOURS:  # se è fermo tutto è inutile elencare ogni fonte
        return [("sito", "Tutto il sito", h)]
    return [(f["id"], f["nome"], age(f["ultimo"], now)) for f in state["fonti"] if age(f["ultimo"], now) > f["limite_ore"]]


def text(bad):
    rows = "\n".join(f"- **{name}**: fermo da {ago(h)}. {EFFECT.get(sid, 'La previsione usa gli altri modelli.')}" for sid, name, h in bad)
    return (f"Ventaglio non riceve più questi dati:\n\n{rows}\n\n"
            "**Cosa fare:** apri la chat di Ventaglio con Claude e incolla questo messaggio. Se la fonte riparte da sola, "
            f"questa segnalazione si chiude senza che tu faccia nulla.\n\n<!-- fermi: {','.join(sorted(b[0] for b in bad))} -->")


def title(bad):
    return "Dati fermi: " + ", ".join(b[1] for b in bad)


class GitHub:
    def __init__(self, repo, token):
        self.repo, self.token = repo, token

    def call(self, method, path, body=None):
        req = urllib.request.Request(f"{API}/repos/{self.repo}{path}", method=method,
                                     data=None if body is None else json.dumps(body).encode(),
                                     headers={"Authorization": f"Bearer {self.token}", "Accept": "application/vnd.github+json",
                                              "User-Agent": "Ventaglio", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or b"null")


def marked(issue):
    m = re.search(r"<!-- fermi: ([^ ]*) -->", issue.get("body") or "")
    return set(m.group(1).split(",")) if m else set()


def sync(gh, bad, owner, now=None):
    """Porta la segnalazione su GitHub in pari con le fonti ferme. Restituisce che cosa ha fatto."""
    found = [i for i in gh.call("GET", f"/issues?state=open&labels={LABEL}&per_page=10") if "pull_request" not in i]
    issue = found[0] if found else None
    if issue is None:
        if not bad:
            return "tutto a posto"
        recent = gh.call("GET", f"/issues?state=closed&labels={LABEL}&per_page=30&sort=created&direction=desc")
        told = set().union(*(marked(i) for i in recent if age(i["created_at"], now or now_utc()) < QUIET_HOURS))
        if {b[0] for b in bad} <= told:
            return "già avvisato nelle ultime 24 ore"
        gh.call("POST", "/issues", dict(title=title(bad), body=text(bad), labels=[LABEL], assignees=[owner]))
        return "aperta"
    n = issue["number"]
    if not bad:
        gh.call("POST", f"/issues/{n}/comments", dict(body="Tutti i dati sono di nuovo aggiornati. Chiudo la segnalazione."))
        gh.call("PATCH", f"/issues/{n}", dict(state="closed", state_reason="completed"))
        return "chiusa"
    known = marked(issue)
    now_ = {b[0] for b in bad}
    if now_ == known:
        return "già segnalata"
    gh.call("PATCH", f"/issues/{n}", dict(title=title(bad), body=text(bad)))
    new = [b for b in bad if b[0] not in known]
    if new:  # il commento serve a far partire un'altra email
        gh.call("POST", f"/issues/{n}/comments", dict(body="Si è fermato anche: " + ", ".join(f"**{b[1]}** (da {ago(b[2])})" for b in new) + "."))
    return "aggiornata"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="")
    ap.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""))
    a = ap.parse_args(argv)
    token = os.environ.get("GH_TOKEN", "")
    if not (a.url and a.repo and token):
        log("Sentinella: niente da controllare")
        return 0
    now = now_utc()
    try:
        state = json.loads(http_get(f"{a.url.rstrip('/')}/data/stato.json?t={int(now.timestamp())}", tries=2))
    except Exception as e:
        log(f"Sentinella: stato dei dati non leggibile ({e})")
        return 0
    bad = stopped(state, now)
    log("Sentinella: " + (title(bad) if bad else f"{len(state['fonti'])} fonti aggiornate"))
    log("Segnalazione: " + sync(GitHub(a.repo, token), bad, a.repo.split("/")[0], now))
    return 0


if __name__ == "__main__":
    sys.exit(main())
