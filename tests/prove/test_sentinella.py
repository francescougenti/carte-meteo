"""Avviso dei dati fermi: una sola segnalazione, che si aggiorna e si chiude da sola."""
import datetime as dt
import unittest

from meteo import sentinella as T

NOW = dt.datetime(2026, 12, 22, 12, tzinfo=dt.timezone.utc)


def state(**hours):
    t = lambda h: (NOW - dt.timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M:%SZ")  # noqa: E731
    base = dict(gfs=8, radar=0.2, allerte=22)
    base.update(hours)
    site = base.pop("sito", 0.5)
    return dict(aggiornato=t(site), fonti=[dict(id=k, nome=k.upper(), ultimo=t(v), limite_ore=36 if k == "allerte" else 24)
                                           for k, v in base.items()])


class Finto:
    def __init__(self):
        self.issue, self.calls = None, []

    def call(self, method, path, body=None):
        if method == "GET":
            return [self.issue] if self.issue and f"state={self.issue['state']}&" in path else []
        self.calls.append((method, path.split("?")[0], body))
        if method == "POST" and path == "/issues":
            self.issue = dict(number=7, state="open", created_at=NOW.strftime("%Y-%m-%dT%H:%M:%SZ"), **body)
        elif method == "PATCH":
            self.issue.update(body)


class Sentinella(unittest.TestCase):
    ora = NOW

    def step(self, gh, **hours):
        gh.calls.clear()
        return T.sync(gh, T.stopped(state(**hours), NOW), "francesco", self.ora)

    def test_storia_completa(self):
        gh = Finto()
        self.assertEqual(self.step(gh), "tutto a posto")
        self.assertEqual(self.step(gh, gfs=26), "aperta")
        self.assertIn("GFS", gh.issue["title"])
        self.assertEqual(gh.issue["assignees"], ["francesco"])
        self.assertIn("fermo da 26 ore", gh.issue["body"])
        self.assertEqual(self.step(gh, gfs=27), "già segnalata")
        self.assertEqual(gh.calls, [])  # nessuna email in più
        self.assertEqual(self.step(gh, gfs=28, radar=25), "aggiornata")
        self.assertEqual([c[0] for c in gh.calls], ["PATCH", "POST"])
        self.assertEqual(self.step(gh, gfs=29), "aggiornata")  # uno è ripartito: niente email
        self.assertEqual([c[0] for c in gh.calls], ["PATCH"])
        self.assertEqual(self.step(gh), "chiusa")
        self.assertEqual(gh.issue["state"], "closed")
        self.assertEqual(self.step(gh), "tutto a posto")

    def test_fonte_che_va_e_viene(self):
        """La stessa fonte che si ferma e riparte di continuo avvisa una volta al giorno; una fonte diversa avvisa subito."""
        gh = Finto()
        self.assertEqual(self.step(gh, radar=300), "aperta")
        self.assertEqual(self.step(gh), "chiusa")
        self.assertEqual(self.step(gh, radar=300), "già avvisato nelle ultime 24 ore")
        self.assertEqual(gh.calls, [])
        self.ora = NOW + dt.timedelta(hours=25)
        self.assertEqual(self.step(gh, radar=300), "aperta")
        self.assertEqual(self.step(gh), "chiusa")
        self.assertEqual(self.step(gh, radar=300, gfs=30), "aperta")

    def test_sito_fermo(self):
        self.assertEqual([b[0] for b in T.stopped(state(sito=30, gfs=40), NOW)], ["sito"])


if __name__ == "__main__":
    unittest.main()
