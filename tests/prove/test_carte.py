"""Le carte in forme leggere: valori riletti giusti, blocchi di due giorni, scadenze lunghe della corsa precedente."""
import datetime as dt
import json
import os
import tempfile
import unittest

import numpy as np

from meteo import carte

UTC = dt.timezone.utc
LAT, LON = np.arange(72, 19.9, -0.5), np.arange(-30, 50.1, 0.5)
X, Y = np.meshgrid(LON, LAT)
CORSA = dt.datetime(2026, 12, 22, tzinfo=UTC)


def decodifica(s, i, sc):
    a, n = carte.ALFABETO, carte.N
    q = (a.index(s[2 * i]) * n + a.index(s[2 * i + 1])) / (n * n - 1) * (len(sc) - 1)
    return float(np.interp(q, np.arange(len(sc)), sc))


class Carte(unittest.TestCase):
    def test_valori(self):
        """Un campo che cresce verso est si rilegge uguale, casella per casella."""
        t = 5 + (X - 10) * 0.8
        out = carte.scadenza(LAT, LON, dict(t850=t, mslp=np.full_like(X, 1013.0)), ["t850"], 6)
        for aid, a in carte.AREE.items():
            g = out[aid]["t850"]["g"]
            self.assertEqual(len(g), 2 * len(a.gx) * len(a.gy))
            for i in (0, 7, len(a.gx) - 1, len(a.gx) * 5 + 3):
                self.assertAlmostEqual(decodifica(g, i, carte.scala(carte.LIVELLI["t850"])), 5 + (a.gx[i % len(a.gx)] - 10) * 0.8, delta=0.1)
            self.assertIn("_mslp", out[aid])

    def test_carte_mancanti_e_prima_scadenza(self):
        d = dict(t2m=X, tp6=X * 0 + 3, mslp=X * 0 + 1000)
        self.assertNotIn("prec6", carte.scadenza(LAT, LON, d, list(carte.LIVELLI), 0)["italia"])
        self.assertEqual({k for k in carte.scadenza(LAT, LON, d, list(carte.LIVELLI), 6)["italia"] if k[0] != "_"}, {"t2m", "prec6"})

    def test_blocchi_e_scadenze_lunghe(self):
        def corsa(cartella, inizio, ore):
            for h in ore:
                carte.salva(cartella, h, inizio, inizio + dt.timedelta(hours=h), {"italia": {"t2m": dict(z=[f"{inizio:%H}-{h}"], g="")}})

        def leggi(cartella):
            d = os.path.join(cartella, "f", "italia", "t2m")
            passi = {}
            for n in sorted(os.listdir(d)):
                with open(os.path.join(d, n)) as f:
                    v = json.load(f)
                for p, z in zip(v["p"], v["z"]):
                    self.assertEqual(carte.blocco(p[2]), int(n[:-5]))
                    passi[p[2]] = z[0]
            return [z for _, z in sorted(passi.items())]
        with tempfile.TemporaryDirectory() as t:
            vecchia, nuova = os.path.join(t, "a"), os.path.join(t, "b")
            corsa(vecchia, CORSA, range(0, 121, 24))
            carte.unisci(vecchia)
            self.assertEqual(leggi(vecchia), ["00-0", "00-24", "00-48", "00-72", "00-96", "00-120"])
            corsa(nuova, CORSA + dt.timedelta(hours=6), range(0, 67, 6))
            carte.unisci(nuova, vecchia, lambda p: p[2] > carte.minuti(CORSA + dt.timedelta(hours=72)))
            self.assertEqual(leggi(nuova)[-3:], ["06-66", "00-96", "00-120"])

    def test_definizioni_del_sito(self):
        """site/geo/carte.json deve avere le stesse soglie e lo stesso alfabeto di chi scrive le carte."""
        with open(os.path.join(os.path.dirname(__file__), "..", "..", "site", "geo", "carte.json"), encoding="utf-8") as f:
            d = json.load(f)
        self.assertEqual(d["alfabeto"], carte.ALFABETO)
        self.assertEqual({c["id"]: c["liv"] for c in d["carte"]}, carte.LIVELLI)
        for c in d["carte"]:
            self.assertEqual(len(c["col"]), len(c["liv"]) + 1)
            self.assertEqual(c["scala"], carte.scala(c["liv"]))
        for k, a in carte.AREE.items():
            self.assertEqual((d["aree"][k]["k"], d["aree"][k]["q"], d["aree"][k]["griglia"][2:4]), (a.q.k, a.q.q, [len(a.gx), len(a.gy)]))
