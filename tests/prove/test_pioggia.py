"""Le carte della pioggia dei giorni: fasce di tre ore, totali del giorno e probabilità dagli scenari."""
import datetime as dt
import json
import os
import tempfile
import unittest
from types import SimpleNamespace

import numpy as np

from meteo import forme, pioggia

UTC = dt.timezone.utc
LA, LO = np.arange(49, 34, -0.25), np.arange(3, 23, 0.25)
CORSA = SimpleNamespace(iso="2026-12-22T00:00:00Z", time=dt.datetime(2026, 12, 22, tzinfo=UTC))


def leggi(c, nome):
    with tempfile.TemporaryDirectory() as d:
        c.scrivi(d, nome, CORSA, log=lambda *a: None)
        with open(os.path.join(d, "data", "pioggia", f"{nome}.json"), encoding="utf-8") as f:
            return json.load(f)


class Pioggia(unittest.TestCase):
    def test_fasce_e_giorni(self):
        X, _ = np.meshgrid(LO, LA)
        c = pioggia.Cumulate()
        for h in range(3, 73, 3):  # 2 mm ogni 3 ore, solo a est di 12 gradi
            c.aggiungi(h, LA, LO, np.where(X > 12, 2.0 * h / 3, 0))
        f = leggi(c, "ecmwf")
        self.assertEqual(len(f["tempi"]), 24)
        self.assertEqual(f["tempi"][0], ["2026-12-22T00:00Z", "2026-12-22T03:00Z"])
        for z in f["forme"]:
            self.assertTrue(z[0].startswith("M") and z[1].startswith("M"))  # sopra 0,3 e 1 mm
            self.assertEqual(len(z), 2)  # mai 3 mm in 3 ore: le soglie vuote in fondo non si scrivono
        for g in f["giorni"].values():
            self.assertEqual(len(g), 3)  # 16 mm in un giorno: sopra 10, sotto 20

    def test_tutto_asciutto_o_tutto_bagnato(self):
        for mm, attesa in ((0, set()), (50, {"*"})):
            c = pioggia.Cumulate()
            for h in range(3, 13, 3):
                c.aggiungi(h, LA, LO, np.full((len(LA), len(LO)), float(mm * h)))
            self.assertEqual({p for z in leggi(c, "ecmwf")["forme"] for p in z}, attesa)

    def test_probabilita(self):
        s = pioggia.Scenari(10)
        for h in (6, 12):
            for m in range(10):  # piove in 7 scenari su 10, dappertutto
                s.aggiungi(m, LA, LO, np.full((len(LA), len(LO)), 3.0 * h / 6 if m < 7 else 0.0))
            s.fine_scadenza(h)
        f = leggi(s, "ecmwf-ens")
        self.assertEqual(f["tipo"], "prob")
        self.assertEqual(f["forme"], [["*", "*", "*"]] * 2)

    def test_riquadro(self):
        """La posizione dei luoghi nel sito e quella dei tracciati devono coincidere (ventaglio.js, xyItalia)."""
        q = forme.ITALIA
        self.assertEqual((q.lon0, q.bordi[3], q.k, q.w, q.h), (4.4, 47.75, 24, 390, 350))
