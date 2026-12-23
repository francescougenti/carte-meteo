"""Massima e minima di oggi corrette con le centraline: conta il paese, non la conca vicina."""
import unittest

import numpy as np
from scipy.spatial import cKDTree

from meteo import citta

CAMPI = ["lat", "lon", "quota", "t", "tmin", "tmax"]


def centraline(*righe):
    la, lo = (np.radians([r[k] for r in righe]) for k in (0, 1))
    return dict(rows=[list(r) for r in righe], F={k: i for i, k in enumerate(CAMPI)},
                tree=cKDTree(np.column_stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])))


class Misure(unittest.TestCase):
    PAESE = dict(lat=40.732, lon=17.578, alt=228)

    def test_minima_del_paese(self):
        """In paese 9,8 gradi, nelle conche intorno 0,6 e 5,1: la minima e' quella del paese."""
        o = citta.obs_near(self.PAESE, centraline((40.7254, 17.5801, 228, 10.1, 9.8, 10.8), (40.6882, 17.4144, 228, 10.4, .6, 11.1), (40.6367, 17.6509, 228, 10.5, 5.1, 11.2)))
        self.assertAlmostEqual(o[1], 9.8)
        self.assertAlmostEqual(o[2], 10.8)

    def test_lontane_e_discordi(self):
        """Senza una centralina in paese e con minime troppo diverse non si tocca la previsione."""
        o = citta.obs_near(self.PAESE, centraline((40.6882, 17.4144, 228, 10.4, .6, 11.1), (40.6367, 17.6509, 228, 10.5, 5.1, 11.2)))
        self.assertIsNone(o[1])
        self.assertAlmostEqual(o[2], 11.15)

    def test_lontane_e_concordi(self):
        o = citta.obs_near(self.PAESE, centraline((40.6882, 17.4144, 228, 10.4, 6.0, 11.1), (40.6367, 17.6509, 228, 10.5, 7.0, 11.2)))
        self.assertAlmostEqual(o[1], 6.5)


if __name__ == "__main__":
    unittest.main()
