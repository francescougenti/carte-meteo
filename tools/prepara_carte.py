"""Prepara site/geo/carte.json (nomi, soglie e colori delle 17 carte) e site/geo/europa.json (coste e confini).

Va rilanciato solo se cambiano le soglie in meteo/carte.py, i colori o i nomi qui sotto:  python tools/prepara_carte.py
"""
import json
import os
import sys

import shapely.wkb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from meteo import carte, forme  # noqa: E402

MARE = "#DDEBF7"
# id, gruppo, nome, riga sotto, unità, nome del valore, linee sopra
CARTE = [
    ("z500", "Pressione", "Geopotenziale 500 hPa", "a circa 5.500 m, con la pressione", "dam", "Z 500", "mslp"),
    ("mslp", "Pressione", "Pressione al suolo", "con lo spessore 500/1000 hPa", "dam", "Spessore", "mslp"),
    ("t850", "Temperature", "Temperatura 850 hPa", "a circa 1.500 m, con la pressione", "°C", "T 850", "mslp"),
    ("t500", "Temperature", "Temperatura 500 hPa", "a circa 5.500 m, con il geopotenziale", "°C", "T 500", "z500"),
    ("t2m", "Temperature", "Temperatura a 2 metri", "l’aria vicino al suolo", "°C", "T 2 metri", ""),
    ("thetae850", "Temperature", "Theta-e 850 hPa", "masse d’aria, con la pressione", "°C", "Theta-e", "mslp"),
    ("prec6", "Precipitazioni e nubi", "Precipitazioni 6 ore", "nelle 6 ore prima, con la pressione", "mm", "In 6 ore", "mslp"),
    ("preccum", "Precipitazioni e nubi", "Precipitazioni totali", "dall’inizio della corsa", "mm", "Totale", ""),
    ("tcc", "Precipitazioni e nubi", "Nuvolosità", "cielo coperto, con la pressione", "%", "Cielo coperto", "mslp"),
    ("rh700", "Precipitazioni e nubi", "Umidità 700 hPa", "a circa 3.000 m, con il geopotenziale", "%", "Umidità", "z500"),
    ("pwat", "Precipitazioni e nubi", "Acqua precipitabile", "il vapore in tutta la colonna d’aria", "mm", "Acqua", "mslp"),
    ("neve", "Neve e zero termico", "Neve al suolo", "altezza, con lo zero a 850 hPa", "cm", "Neve", ""),
    ("zero", "Neve e zero termico", "Zero termico", "la quota dove si scende a 0 gradi", "m", "Quota", ""),
    ("wind10", "Vento e instabilità", "Vento a 10 metri", "media e direzione, con la pressione", "km/h", "Vento", "mslp"),
    ("gust", "Vento e instabilità", "Raffiche", "le punte massime, con la pressione", "km/h", "Raffica", "mslp"),
    ("jet250", "Vento e instabilità", "Corrente a getto", "vento a 250 hPa, circa 10.000 m", "km/h", "Vento", "z250"),
    ("cape", "Vento e instabilità", "Instabilità, CAPE", "l’energia per i temporali", "J/kg", "CAPE", "mslp"),
]
PIENE = {"z500", "mslp", "t850", "t500", "t2m", "thetae850", "zero", "pwat"}  # il colore copre tutto, terra e mare
# scarto tra due modelli che vale un gradino di colore (carte che calcola anche AIFS)
SCARTO = dict(z500=2, mslp=2, t850=1, thetae850=3, t500=1, t2m=1, prec6=2, preccum=5, pwat=2, tcc=20, rh700=15, zero=200, wind10=5, jet250=15)

hx = lambda s: [int(s[i:i + 2], 16) for i in (1, 3, 5)]  # noqa: E731


def vivo(c, quanto=1.24):
    """Lo stesso colore con la stessa luce, ma più acceso (nello spazio OKLab, senza uscire dai colori dello schermo)."""
    lin = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in (v / 255 for v in hx(c))]
    r, g, b = lin
    L, M, S = (x ** (1 / 3) for x in (.4122214708 * r + .5363325363 * g + .0514459929 * b, .2119034982 * r + .6806995451 * g + .1073969566 * b, .0883024619 * r + .2817188376 * g + .6299787005 * b))
    lu, a0, b0 = .2104542553 * L + .7936177850 * M - .0040720468 * S, 1.9779984951 * L - 2.4285922050 * M + .4505937099 * S, .0259040371 * L + .7827717662 * M - .8086757660 * S
    for k in range(24):
        q = 1 + (quanto - 1) * (1 - k / 24)
        a, bb = a0 * q, b0 * q
        L, M, S = (lu + .3963377774 * a + .2158037573 * bb) ** 3, (lu - .1055613458 * a - .0638541728 * bb) ** 3, (lu - .0894841775 * a - 1.2914855480 * bb) ** 3
        out = (4.0767416621 * L - 3.3077115913 * M + .2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - .3413193965 * S, -.0041960863 * L - .7034186147 * M + 1.7076147010 * S)
        if all(-.002 <= x <= 1.002 for x in out):
            return "#%02X%02X%02X" % tuple(round(255 * (12.92 * x if x <= .0031308 else 1.055 * x ** (1 / 2.4) - .055)) for x in (min(1, max(0, x)) for x in out))
    return c


def scala(st, v):
    for (a, c), (b, e) in zip(st, st[1:]):
        if v <= b:
            k = max(0, (v - a) / (b - a))
            return "#%02X%02X%02X" % tuple(round(p + (q - p) * k) for p, q in zip(hx(c), hx(e)))
    return st[-1][1]


def per_valore(ancore):
    """Colori legati al valore: lo stesso grado ha sempre lo stesso colore."""
    return lambda L: [scala(ancore, 2 * L[0] - L[1])] + [scala(ancore, (a + b) / 2) for a, b in zip(L, L[1:] + [2 * L[-1] - L[-2]])]


def per_classe(colori, base=None):
    def go(L):
        a = [(i / (len(colori) - 1), c) for i, c in enumerate(colori)]
        return [base or colori[0]] + [scala(a, i / (len(L) - 1)) for i in range(len(L))]
    return go


FREDDI = ["#1B1245", "#2A1F6B"]
PIOGGIA = ["#D3E8FA", "#A9D2F6", "#7DBBF0", "#4C98E3", "#2C77CF", "#1B57A6", "#0F3F86", "#FFD769", "#FDB02B", "#EC6F1F", "#C62A26", "#97172A", "#6E1040", "#430A33"]
VENTO = ["#DDF0EE", "#B4DEDA", "#82C9C0", "#4FB0A0", "#8CC46A", "#D5D84E", "#FFCB3D", "#FB9A2C", "#EC6F1F", "#C62A26", "#8E1746", "#4E1764"]
COLORI = dict(
    z500=per_valore([(484, FREDDI[0]), (504, FREDDI[1]), (522, "#33308F"), (534, "#2F5FC4"), (546, "#6DAAEA"), (554, "#BFDDF5"), (562, "#F0F2E0"), (570, "#FFDD80"), (578, "#FBA92A"), (586, "#E3591E"), (592, "#A81C28"), (600, "#6E1040")]),
    mslp=per_valore([(488, FREDDI[1]), (504, "#33308F"), (516, "#2F5FC4"), (526, "#6DAAEA"), (534, "#BFDDF5"), (541, "#F0F2E0"), (548, "#FFDD80"), (556, "#FBA92A"), (566, "#E3591E"), (576, "#A81C28"), (590, "#6E1040")]),
    t850=per_valore([(-28, FREDDI[0]), (-19, FREDDI[1]), (-10, "#33308F"), (-7, "#2F4FB0"), (-3, "#4C86DB"), (-1, "#9CC8F2"), (1, "#E3EEF2"), (3, "#FBF1CC"), (7, "#FFD769"), (11, "#FDB02B"), (15, "#EC6F1F"), (19, "#C62A26"), (22, "#97172A"), (27, "#6E1040"), (33, "#430A33")]),
    t500=per_valore([(-48, FREDDI[1]), (-42, "#33308F"), (-37, "#2F4FB0"), (-32, "#4C86DB"), (-28, "#9CC8F2"), (-25, "#E3EEF2"), (-22, "#FBF1CC"), (-18, "#FFD769"), (-14, "#FDB02B"), (-10, "#EC6F1F"), (-6, "#C62A26"), (-3, "#97172A")]),
    t2m=per_valore([(-30, FREDDI[0]), (-22, FREDDI[1]), (-16, "#33308F"), (-11, "#2F4FB0"), (-6, "#4C86DB"), (-2, "#9CC8F2"), (0, "#D6E8F6"), (2, "#EEF3E4"), (7, "#FBE9A6"), (12, "#FFCF5A"), (17, "#FBA52B"), (22, "#EC6F1F"), (28, "#C62A26"), (34, "#97172A"), (39, "#6E1040"), (45, "#430A33")]),
    thetae850=per_valore([(-16, FREDDI[1]), (-4, "#33308F"), (4, "#2F5FC4"), (12, "#6DAAEA"), (19, "#BFDDF5"), (25, "#F0F2E0"), (32, "#FFDD80"), (40, "#FBA92A"), (50, "#E3591E"), (60, "#A81C28"), (72, "#6E1040"), (82, "#430A33")]),
    prec6=per_classe(PIOGGIA, MARE), preccum=per_classe(PIOGGIA, MARE),
    neve=per_classe(["#CFE2F8", "#A5C9F1", "#78A9E6", "#4C86DB", "#2C62C0", "#2B479F", "#40328C", "#6A2C90", "#9A2F8A", "#C73C78", "#E8606E", "#F6A08C"], MARE),
    tcc=per_classe(["#8FBBE6", "#A3C6E9", "#B6D1EC", "#C8DCEF", "#D8E5F2", "#E6EDF5", "#F2F6FA", "#FFFFFF"], "#6FA5DB"),
    rh700=per_classe(["#DDF0DA", "#B0DBBB", "#74BFA9", "#3F9DA4", "#2A75A4", "#1D4B8C"], MARE),
    pwat=per_classe(["#EADFB9", "#D3E0B2", "#9FD0A8", "#63B9A8", "#3B9DB5", "#2F7FC4", "#2F5FC4", "#3F44A8", "#5C2F95", "#8A2A86", "#B82D6E", "#E0587A"], "#F7EFDB"),
    zero=per_classe(["#4338A0", "#2F4FB0", "#3E74CC", "#5F9BE0", "#8FC0EE", "#C3DFF5", "#EAF0E4", "#FBEDB8", "#FFDD80", "#FFC94F", "#FDB02B", "#F28A25", "#DD4F20", "#A81C28"], "#33206F"),
    wind10=per_classe(VENTO, MARE), gust=per_classe(VENTO[2:], MARE),
    jet250=per_classe(["#D5E6F8", "#A9CBF0", "#77A8E4", "#4B82D2", "#3A5BB8", "#4F3FA6", "#7A3398", "#A32C80", "#C8325A", "#EC6F1F"], MARE),
    cape=per_classe(["#FFE9A8", "#FFD45E", "#FDB02B", "#F28A25", "#E3591E", "#C62A26", "#97172A", "#6E1040", "#430A33", "#2A0A3A"], MARE))


def main():
    assert [c[0] for c in CARTE] and {c[0] for c in CARTE} == set(carte.LIVELLI) == set(COLORI)
    elenco = []
    for cid, gruppo, nome, sotto, unita, valore, linee in CARTE:
        liv = carte.LIVELLI[cid]
        elenco.append(dict(id=cid, gruppo=gruppo, nome=nome, sotto=sotto, unita=unita, valore=valore, linee=linee, liv=liv, scala=carte.scala(liv), col=[c if c in (MARE, "#FFFFFF") else vivo(c) for c in COLORI[cid](liv)],
                           pieno=cid in PIENE, scarto=SCARTO.get(cid)))
    aree = {}
    for aid, a in carte.AREE.items():
        aree[aid] = dict(lon0=a.q.lon0, m0=round(a.q.m0, 5), k=a.q.k, q=a.q.q, linee={k: [lo, hi] for k, (lo, hi, _) in a.linee.items()},
                         griglia=[float(a.gx[0]), float(a.gy[0]), len(a.gx), len(a.gy), float(a.gx[1] - a.gx[0])])
    geo = os.path.join(ROOT, "site", "geo")
    with open(os.path.join(geo, "carte.json"), "w", encoding="utf-8") as f:
        json.dump(dict(alfabeto=carte.ALFABETO, w=carte.W, h=carte.H, aree=aree, carte=elenco), f, ensure_ascii=False, separators=(",", ":"))
    q, leggi = carte.AREE["europa_ovest"].q, lambda n: shapely.wkb.loads(open(os.path.join(ROOT, "assets", "geo", f"europa_ovest_{n}.wkb"), "rb").read())
    terra, confini = leggi("land").intersection(q.vista).simplify(.035), leggi("borders").intersection(q.vista).simplify(.05)
    with open(os.path.join(geo, "europa.json"), "w") as f:
        json.dump(dict(terra=forme.tracciato(terra, q, amin=.03), regioni=forme.tracciato(confini, q, chiudi=False)), f, separators=(",", ":"))
    for n in ("carte", "europa", "italia"):
        print(n, os.path.getsize(os.path.join(geo, f"{n}.json")) // 1024, "KB")


if __name__ == "__main__":
    main()
