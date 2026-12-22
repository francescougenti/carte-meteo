"""Classifica: Ventaglio si calcola come nella previsione vera e i modelli si confrontano negli stessi giorni."""
import random
import unittest

from meteo import citta, verifica as V


class Classifica(unittest.TestCase):
    def test_stessa_media_della_previsione(self):
        random.seed(3)
        for _ in range(300):
            obs = random.uniform(-5, 30)
            per = {s: dict(max=obs + random.gauss(0, 5), min=obs - 8 + random.gauss(0, 5)) for s in citta.DET if random.random() > .15}
            if len(per) < 2:
                continue
            mix = V.mixed({s: (d["max"] - obs, d["min"] - (obs - 8)) for s, d in per.items()})
            self.assertAlmostEqual(mix[0] + obs, citta.blend(per, "max", tol=8), 6)
            self.assertAlmostEqual(mix[1] + obs - 8, citta.blend(per, "min", tol=8), 6)

    def test_stessi_giorni(self):
        full = [(f"g{k}", dict(ecmwf=(1, 1), gfs=(2, 2), aifs=(2, 2), **({"icon-eu": (0, 0)} if k < 12 else {}))) for k in range(30)]
        t = V.table(full)
        self.assertEqual({m["giorni"] for m in t.values()}, {12})
        self.assertIn("ventaglio", t)
        t = V.table([(d, {k: v for k, v in m.items() if k != "icon-eu" or i < 5}) for i, (d, m) in enumerate(full)])
        self.assertNotIn("icon-eu", t)  # presente troppo di rado: fuori finché non recupera
        self.assertEqual({m["giorni"] for m in t.values()}, {30})
        self.assertEqual(sum(m["vinti"] for m in t.values()), 30)
        self.assertEqual(t["ventaglio"]["gare"], 0)


class Posizioni(unittest.TestCase):
    def test_le_centraline_non_si_spostano(self):
        """Le misure hanno un decimale, le coordinate quattro (circa 10 metri)."""
        from meteo.stazioni import cella
        self.assertEqual(cella("lat", 40.72964), 40.7296)
        self.assertEqual(cella("lon", 17.57713), 17.5771)
        self.assertEqual(cella("t", 12.34), 12.3)
        self.assertIsNone(cella("lat", None))


if __name__ == "__main__":
    unittest.main()
