"""Le carte dei modelli in forme leggere: le disegna il sito, nitide a ogni grandezza.

Per ogni scadenza e area si preparano, per ciascuna delle 17 carte, le zone di colore (una forma per soglia), una griglia
di valori da leggere toccando la carta, le frecce del vento e, in comune, isobare e isoipse con etichette e centri A e B.

    maps/<modello>/f/<area>/<carta>/<blocco>.json    due giorni di scadenze (blocco = ore dal 1970 / 48)
    maps/<modello>/f/<area>/_mslp|_z500|_z250/<blocco>.json    le linee, condivise tra più carte

Un file: {"p": [[h, corsa, validità], ...] (minuti dal 1970), "z": [forme per scadenza], "g": [griglie], "a": [frecce], "d": [linea dello zero]}
Le carte dell'emisfero, dell'Europa intera e degli ensemble restano immagini (render.py).
"""
import datetime as dt
import json
import os
import shutil

import numpy as np
from contourpy import contour_generator
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter, minimum_filter, uniform_filter
from shapely.geometry import LineString

from . import forme

UTC = dt.timezone.utc
r = lambda a, b, s: list(range(a, b + 1, s))  # noqa: E731
W, H = 390, 364


class Area:
    """Un riquadro, il passo della griglia di disegno e quello della griglia dei valori."""

    def __init__(self, quadro, passo, griglia, liscio, isobare, isoipse, getto, centri):
        self.q, self.passo, self.liscio = quadro, passo, liscio  # liscio: quanto ammorbidire rispetto all'Europa
        self.gx, self.gy = np.arange(griglia[0], griglia[1] + 1e-6, griglia[4]), np.arange(griglia[2], griglia[3] + 1e-6, griglia[4])
        self.linee = dict(mslp=(920, 1080, isobare), z500=(460, 612, isoipse), z250=(880, 1140, getto))
        self.centri = centri  # gradi: raggio di ricerca di massimi e minimi di pressione
        ax, ay = np.meshgrid(np.arange(13, W, 26), np.arange(18, H, 26))
        self.fx, self.fy = quadro.lonlat(ax, ay)


AREE = {
    "italia": Area(forme.Quadro(4.4, 47.75, 24, W, H, q=4), 0.125, (4, 21, 36, 48, 0.5), 0.55, 2, 2, 4, 4.5),
    "europa_ovest": Area(forme.Quadro(-7, 57, 11.4, W, H, q=4), 0.25, (-8, 29, 33, 58, 1), 1.0, 4, 4, 8, 7.0),
}

# soglie delle zone di colore; i colori sono in site/geo/carte.json (tools/prepara_carte.py)
LIVELLI = dict(
    z500=r(484, 596, 4), mslp=r(496, 588, 4), t850=r(-28, 32, 2), thetae850=r(-16, 80, 4), t500=r(-48, -4, 2), t2m=r(-30, 44, 2),
    prec6=[.2, .5, 1, 2, 4, 6, 10, 15, 20, 30, 40, 60, 80, 100], preccum=[1, 2, 5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300],
    pwat=r(5, 60, 5), tcc=r(20, 90, 10), rh700=[50, 60, 70, 80, 90, 95],
    zero=[250, 500, 750, 1000, 1250, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000, 4500], neve=[1, 2, 5, 10, 15, 20, 30, 50, 75, 100, 150, 200],
    wind10=[10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120], gust=[30, 40, 50, 60, 70, 80, 90, 100, 120, 140, 160],
    jet250=[100, 125, 150, 175, 200, 225, 250, 275, 300, 350], cape=[100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000])
# quanto ammorbidire (gradi), quanto semplificare i contorni (gradi) e macchia più piccola da tenere (gradi quadrati), per l'Europa
LISCIO = dict(z500=.4, mslp=.45, t850=.36, thetae850=.42, t500=.4, t2m=.38, prec6=.38, preccum=.4, pwat=.36, tcc=.36, rh700=.4, zero=.42, neve=.25,
              wind10=.3, gust=.3, jet250=.4, cape=.25)
TOLL = dict(z500=.08, mslp=.08, prec6=.06, preccum=.06, neve=.05, tcc=.085, rh700=.085)
MINIMO = dict(prec6=.1, preccum=.12, neve=.05, tcc=.5, rh700=.45, t2m=.3, zero=.35, wind10=.3, gust=.3, cape=.12)
SECCHI = {"prec6", "preccum", "neve", "cape"}  # dove non c'è il dato vale zero
VENTI = dict(wind10=("u10", "v10", 5), jet250=("u250", "v250", 90))  # campi e vento minimo (km/h) per disegnare la freccia
SERVE = dict(z500=["z500", "mslp"], mslp=["mslp", "z500", "z1000"], thetae850=["t850", "rh850", "mslp"], rh700=["rh700", "z500"], t850=["t850", "mslp"],
             t500=["t500", "z500"], t2m=["t2m"], prec6=["tp6", "mslp"], preccum=["tpcum"], pwat=["pwat", "mslp"], tcc=["tcc", "mslp"], wind10=["u10", "v10", "mslp"],
             gust=["gust", "mslp"], jet250=["u250", "v250", "z250"], zero=["fzl"], neve=["snow"], cape=["cape", "mslp"])
ALFABETO = "".join(chr(c) for c in range(35, 127) if chr(c) not in "\\'`$<&{}")
N = len(ALFABETO)


def theta_e(t_c, rh, p=850.0):
    """Temperatura potenziale equivalente (Bolton 1980), in °C."""
    T = t_c + 273.15
    rh = np.clip(rh, 1.0, 100.0)
    es = 6.112 * np.exp(17.67 * t_c / (t_c + 243.5))
    e = rh / 100.0 * es
    w = 622.0 * e / (p - e)  # g/kg
    td = 243.5 * np.log(e / 6.112) / (17.67 - np.log(e / 6.112)) + 273.15
    tl = 1.0 / (1.0 / (td - 56.0) + np.log(T / td) / 800.0) + 56.0
    th = T * (1000.0 / p) ** (0.2854 * (1 - 0.00028 * w))
    return th * np.exp((3.376 / tl - 0.00254) * w * (1 + 0.00081 * w)) - 273.15


CALCOLO = dict(
    mslp=lambda d: d["z500"] - d["z1000"], thetae850=lambda d: theta_e(d["t850"], d["rh850"]), prec6=lambda d: d["tp6"], preccum=lambda d: d["tpcum"],
    wind10=lambda d: np.hypot(d["u10"], d["v10"]) * 3.6, gust=lambda d: d["gust"] * 3.6, jet250=lambda d: np.hypot(d["u250"], d["v250"]) * 3.6,
    zero=lambda d: d["fzl"], neve=lambda d: d["snow"])


def scala(liv):
    """Le soglie con un gradino in più sotto e sopra: su questa scala si leggono i valori della griglia."""
    a, b = liv[0], liv[1]
    sotto = 2 * a - b if a > 60 or a < 0 or (b - a > 1.9 and a > 5) else 0
    return [sotto, *liv, 2 * liv[-1] - liv[-2]]


def codifica(v, sc):
    """Due caratteri per valore, posizione lungo la scala."""
    q = np.interp(np.ravel(v), sc, np.arange(len(sc))) / (len(sc) - 1) * (N * N - 1)
    k = np.rint(np.nan_to_num(q)).astype(int)
    return "".join(ALFABETO[i // N] + ALFABETO[i % N] for i in k.tolist())


class Griglia:
    """I campi di una scadenza ritagliati sull'area, con latitudini crescenti."""

    def __init__(self, lats, lons, dati, area):
        self.a, self.raw, self.lats, self.lons = area, dati, lats, lons
        self.lon, self.lat, _ = forme.ritaglia(lats, lons, next(iter(dati.values())), area.q, 2.5)
        self.p = float(self.lon[1] - self.lon[0])
        self.c = {}

    def __getitem__(self, k):
        if k not in self.c:
            z = forme.ritaglia(self.lats, self.lons, self.raw[k], self.a.q, 2.5)[2].astype(np.float64)
            if k in ("snow", "fzl", "tp6", "tpcum", "cape"):
                z = np.nan_to_num(z)
            elif not np.isfinite(z).all():
                z = np.where(np.isfinite(z), z, np.nanmean(z) if np.isfinite(z).any() else 0)
            self.c[k] = z
        return self.c[k]

    def liscia(self, z, gradi):
        """Campo ammorbidito sulla griglia di disegno: (lon, lat, valori)."""
        s = gradi * self.a.liscio
        k = max(1, int(round(self.p / self.a.passo)))
        if k > 1:  # modello meno fitto del disegno
            return forme.fine(self.lon, self.lat, z, self.a.passo, max(s / self.a.passo, 0.9 * k))
        g = gaussian_filter(z, max(s / self.p, 0.6))
        j = max(1, int(round(self.a.passo / self.p)))
        return self.lon[::j], self.lat[::j], g[::j, ::j]

    def leggi(self, z, lo, la, sigma=0.0):
        g = gaussian_filter(z, sigma) if sigma else z
        return map_coordinates(g, [(np.asarray(la) - self.lat[0]) / (self.lat[1] - self.lat[0]), (np.asarray(lo) - self.lon[0]) / self.p], order=1, mode="nearest")

    def valori(self, z):
        """La griglia da leggere col dito: poco ammorbidita, quanto basta per rappresentare la casella."""
        gy, gx = np.meshgrid(self.a.gy, self.a.gx, indexing="ij")
        passo = float(self.a.gx[1] - self.a.gx[0])
        return self.leggi(z, gx, gy, max(0.0, passo / self.p * 0.3))


def linee(x, y, z, livelli, quadro, etichette=True, minima=3.0):
    """Isolinee e punti dove scriverne il valore, lontani tra loro e dai bordi."""
    iso, eti, cg = [], [], contour_generator(x, y, z)
    for v in livelli:
        for li in cg.lines(v):
            if len(li) < 8:
                continue
            g = LineString(li).simplify(0.35 / quadro.k).intersection(quadro.vista)
            for s in getattr(g, "geoms", [g]):
                if s.is_empty or s.geom_type != "LineString" or s.length * quadro.k < minima * 12:
                    continue
                iso.append(forme.tracciato(s, quadro, chiudi=False))
                if etichette:
                    for f in (.5, .3, .7, .15, .85):
                        c = s.interpolate(f, normalized=True)
                        px, py = (float(t) for t in quadro.xy(c.x, c.y))
                        if 24 < px < W - 24 and 34 < py < H - 16 and all(abs(px - a) + abs(py - b) * 1.6 > 62 for a, b, _ in eti):
                            eti.append([round(px), round(py), v])
                            break
    return "".join(iso), eti


def centri(x, y, z, quadro, raggio, eti):
    """A e B sui massimi e minimi di pressione ben marcati."""
    p = float(x[1] - x[0])
    n = max(5, int(raggio / p) | 1)
    media, out = uniform_filter(z, n, mode="nearest"), []
    for lettera, m in (("A", (maximum_filter(z, n, mode="nearest") == z) & (z > 1015) & (z - media > 1)),
                       ("B", (minimum_filter(z, n, mode="nearest") == z) & (z < 1015) & (media - z > 1))):
        for i, j in zip(*np.nonzero(m)):
            px, py = (float(t) for t in quadro.xy(x[j], y[i]))
            if 16 < px < W - 16 and 30 < py < H - 30 and all(abs(px - a[1]) + abs(py - a[2]) > 40 for a in out):
                out.append([lettera, round(px), round(py), int(round(float(z[i, j])))])
    return out, [e for e in eti if all(abs(e[0] - c[1]) + abs(e[1] - c[2]) > 36 for c in out)]


def freccia(u, v, minimo):
    """Direzione verso cui soffia, un carattere per punto (64 direzioni); "!" dove il vento è debole."""
    s = np.hypot(u, v) * 3.6
    d = np.rint((np.degrees(np.arctan2(u, v)) % 360) / 360 * 64).astype(int) % 64
    return "".join("!" if k < minimo else ALFABETO[j] for k, j in zip(np.ravel(s).tolist(), np.ravel(d).tolist()))


def scadenza(lats, lons, dati, carte, h):
    """Tutte le carte di una scadenza: {area: {carta: {...}, "_mslp": {...}}}"""
    out = {}
    for aid, a in AREE.items():
        g, o = Griglia(lats, lons, dati, a), {}
        for cid in carte:
            if h == 0 and cid in ("prec6", "preccum") or any(k not in dati or not np.isfinite(dati[k]).any() for k in SERVE[cid]):
                continue
            z = CALCOLO.get(cid, lambda d, c=cid: d[c])(g)
            x, y, s = g.liscia(z, LISCIO[cid])
            liv, k = LIVELLI[cid], a.liscio
            e = dict(z=forme.zone(x, y, s, liv, a.q, TOLL.get(cid, .075) * (k if k < 1 else 1), MINIMO.get(cid, .2) * k * k), g=codifica(g.valori(z), scala(liv)))
            if cid in VENTI:
                ku, kv, mi = VENTI[cid]
                e["a"] = freccia(g.leggi(g[ku], a.fx, a.fy, .6), g.leggi(g[kv], a.fx, a.fy, .6), mi)
            zero = "t2m" if cid == "t2m" else "t850" if cid == "neve" and "t850" in dati else None
            if zero:
                x, y, s = g.liscia(g[zero], .5)
                e["d"] = linee(x, y, s, [0], a.q, False, 1.5)[0]
            o[cid] = e
        for k, dolce in (("mslp", .75), ("z500", .5), ("z250", .5)):
            if k not in dati or not np.isfinite(dati[k]).any():
                continue
            x, y, s = g.liscia(g[k], dolce / max(a.liscio, .75))
            lo, hi, passo = a.linee[k]
            d, eti = linee(x, y, s, np.arange(lo, hi + 1, passo).tolist(), a.q)
            e = dict(d=d, e=eti, g=codifica(g.valori(g[k]), [lo, hi]))
            if k == "mslp":
                e["c"], e["e"] = centri(x, y, s, a.q, a.centri, eti)
            o["_" + k] = e
        out[aid] = o
    return out


# ---------- file ----------
minuti = lambda t: int(t.timestamp() // 60)  # noqa: E731
blocco = lambda valida: valida // 60 // 48  # noqa: E731


def salva(cartella, h, run, valid, out):
    """Una scadenza appena calcolata, da unire alle altre con unisci()."""
    d = os.path.join(cartella, "_passi")
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, f"{h:03d}.json"), "w") as f:
        json.dump(dict(p=[h, minuti(run), minuti(valid)], aree=out), f, separators=(",", ":"))


def unisci(cartella, prima=None, dopo=None):
    """Dai file delle scadenze ai blocchi di due giorni. Con `prima` (le carte pubblicate adesso) si tengono le scadenze
    lunghe della corsa precedente: `dopo` è la funzione che dice quali, da [h, corsa, validità]."""
    d = os.path.join(cartella, "_passi")
    if not os.path.isdir(d):
        return 0
    file = {}  # (area, carta, blocco) -> [(passo, contenuto)]
    for n in sorted(os.listdir(d)):
        with open(os.path.join(d, n)) as f:
            s = json.load(f)
        for aid, o in s["aree"].items():
            for cid, e in o.items():
                file.setdefault((aid, cid, blocco(s["p"][2])), []).append((s["p"], e))
    vecchie = os.path.join(prima, "f") if prima else ""
    if dopo and os.path.isdir(vecchie):
        for radice, _, nomi in os.walk(vecchie):
            for n in nomi:
                aid, cid = os.path.relpath(radice, vecchie).split(os.sep)
                with open(os.path.join(radice, n)) as f:
                    v = json.load(f)
                for i, p in enumerate(v["p"]):
                    if dopo(p):
                        file.setdefault((aid, cid, blocco(p[2])), []).append((p, {k: v[k][i] for k in v if k != "p"}))
    for (aid, cid, b), passi in file.items():
        passi.sort(key=lambda x: x[0][2])
        dst = os.path.join(cartella, "f", aid, cid)
        os.makedirs(dst, exist_ok=True)
        with open(os.path.join(dst, f"{b}.json"), "w") as f:
            json.dump(dict(p=[p for p, _ in passi], **{k: [e.get(k) for _, e in passi] for k in passi[0][1]}), f, separators=(",", ":"))
    shutil.rmtree(d, ignore_errors=True)
    return len(file)
