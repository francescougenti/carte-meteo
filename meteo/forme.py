"""Dai campi dei modelli alle forme: zone di colore, linee e zone di allerta come tracciati SVG leggeri.

Il sito le disegna da sé (stile "carta ritagliata"), così sono nitide a ogni grandezza e pesano pochissimo.
Le coordinate sono numeri interi in un riquadro fisso, proiezione di Mercatore, a passi relativi ("l3 4 5-2").

    Quadro          il riquadro: angolo in alto a sinistra (longitudine, latitudine), pixel per grado, misure
    ITALIA          390 x 350, 24 pixel per grado: pioggia dei giorni e zone di allerta (come site/geo/italia.json)
"""
import numpy as np
from contourpy import contour_generator
from scipy.ndimage import gaussian_filter, maximum_filter, minimum_filter
from shapely.geometry import LineString, MultiPolygon, Polygon, box
from shapely.ops import unary_union


def merc(lat):
    return np.degrees(np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)))


class Quadro:
    def __init__(self, lon0, lat0, k, w, h, cifre=0, q=None):
        self.lon0, self.m0, self.k, self.w, self.h, self.q = lon0, float(merc(lat0)), k, w, h, q or 10 ** cifre
        south = float(np.degrees(2 * np.arctan(np.exp(np.radians(self.m0 - h / k))) - np.pi / 2))
        self.bordi = (lon0, south, lon0 + w / k, lat0)  # ovest, sud, est, nord
        self.vista = box(lon0 - .6, south - .5, lon0 + w / k + .6, lat0 + .4)

    def xy(self, lon, lat):
        return (np.asarray(lon) - self.lon0) * self.k, (self.m0 - merc(np.asarray(lat))) * self.k

    def lonlat(self, x, y):
        return np.asarray(x) / self.k + self.lon0, np.degrees(2 * np.arctan(np.exp(np.radians(self.m0 - np.asarray(y) / self.k))) - np.pi / 2)


ITALIA = Quadro(4.4, 47.75, 24, 390, 350, cifre=1)


def ritaglia(lats, lons, a, quadro, margine=1.0):
    """Il pezzo di griglia che serve al riquadro, con latitudini e longitudini crescenti: (lon, lat, valori)."""
    lons = np.where(np.asarray(lons) > 180, np.asarray(lons) - 360, lons)
    o = np.argsort(lons)
    w, s, e, n = quadro.bordi
    j = o[(lons[o] >= w - margine) & (lons[o] <= e + margine)]
    lats = np.asarray(lats)
    i = np.nonzero((lats >= s - margine) & (lats <= n + margine))[0]
    if len(i) > 1 and lats[i[0]] > lats[i[-1]]:
        i = i[::-1]
    return lons[j], lats[i], np.asarray(a)[np.ix_(i, j)]


def tracciato(g, quadro, chiudi=True, amin=0.0):
    """Geometria -> tracciato SVG a passi interi (in unità di 1/quadro.q pixel)."""
    out = []

    def anello(c):
        x, y = quadro.xy(*np.array(c)[:, :2].T)
        pts = list(zip(np.rint(x * quadro.q).astype(int).tolist(), np.rint(y * quadro.q).astype(int).tolist()))
        p = [pts[0]]
        for z in pts[1:]:
            if z == p[-1]:
                continue
            if len(p) > 1:  # punti in fila sulla stessa retta: ne basta uno
                a, b = (p[-1][0] - p[-2][0], p[-1][1] - p[-2][1]), (z[0] - p[-1][0], z[1] - p[-1][1])
                if a[0] * b[1] == a[1] * b[0] and a[0] * b[0] + a[1] * b[1] > 0:
                    p[-1] = z
                    continue
            p.append(z)
        if chiudi and p[0] == p[-1]:
            p.pop()
        if len(p) < (3 if chiudi else 2):
            return
        n = [v for a, b in zip(p, p[1:]) for v in (b[0] - a[0], b[1] - a[1])]
        out.append(f"M{p[0][0]} {p[0][1]}l" + "".join(str(v) if v < 0 or i == 0 else f" {v}" for i, v in enumerate(n)) + ("z" if chiudi else ""))

    def vai(g):
        if g.is_empty:
            return
        if hasattr(g, "geoms"):
            for h in g.geoms:
                vai(h)
        elif g.geom_type == "Polygon":
            if g.area < amin:
                return
            anello(g.exterior.coords)
            for i in g.interiors:
                if Polygon(i).area >= amin:
                    anello(i.coords)
        elif g.geom_type == "LineString" and not chiudi:
            anello(g.coords)
    vai(g)
    return "".join(out)


def zone(lon, lat, v, soglie, quadro, tol, amin):
    """Una forma per soglia (valori >= soglia): sovrapposte dalla più bassa alla più alta non lasciano fessure.

    "*" vuol dire tutto il riquadro; le soglie mai raggiunte in fondo all'elenco si tolgono."""
    v = np.asarray(v, np.float64)
    if not np.isfinite(v).all():
        v = np.where(np.isfinite(v), v, np.nanmin(v) if np.isfinite(v).any() else 0)
    cg, out, top, low = contour_generator(lon, lat, v, fill_type="OuterOffset"), [], v.max(), v.min()
    for s in soglie:
        if s > top:
            break
        if s <= low:
            out.append("*")
            continue
        pol = []
        for p, off in zip(*cg.filled(s, 1e12)):
            r = [p[a:b] for a, b in zip(off[:-1], off[1:])]
            if len(r[0]) < 4:
                continue
            g = Polygon(r[0], [c for c in r[1:] if len(c) > 3]).buffer(0)
            if g.area >= amin:
                pol.append(g)
        g = unary_union(pol) if pol else MultiPolygon()
        out.append(tracciato(g.intersection(quadro.vista).simplify(tol).buffer(0), quadro, amin=amin))
    while out and not out[-1]:
        out.pop()
    return out


def fine(lon, lat, v, passo, sigma):
    """Griglia infittita e ammorbidita: le macchie di pioggia non mostrano i quadretti del modello."""
    from scipy.ndimage import zoom
    k = max(1, int(round(abs(lon[1] - lon[0]) / passo)))
    nx, ny = (len(lon) - 1) * k + 1, (len(lat) - 1) * k + 1
    z = zoom(np.asarray(v, np.float64), (ny / len(lat), nx / len(lon)), order=1) if k > 1 else np.asarray(v, np.float64)
    return np.linspace(lon[0], lon[-1], nx), np.linspace(lat[0], lat[-1], ny), gaussian_filter(z, sigma)
