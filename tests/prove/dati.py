"""Un sito in miniatura con dati finti ma di oggi, per le prove nel browser: python tests/prove/dati.py CARTELLA"""
import datetime as dt
import json
import math
import os
import shutil
import subprocess
import sys
from types import SimpleNamespace

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, ROOT)
os.environ["METEO_RADAR_API"] = os.environ["METEO_RADAR_WMS"] = "http://127.0.0.1:9/"  # nessuna rete nelle prove
UTC = dt.timezone.utc


def main(out):
    from PIL import Image, ImageDraw

    from meteo import carte, config as C, pioggia, stato, verifica
    now = dt.datetime.now(UTC)
    iso = lambda t: t.strftime("%Y-%m-%dT%H:%M:%SZ")  # noqa: E731
    run = (now - dt.timedelta(hours=6)).replace(minute=0, second=0, microsecond=0)
    run = run.replace(hour=run.hour // 6 * 6)
    subprocess.run([sys.executable, os.path.join(ROOT, "tests", "fake_campioni.py"), out, run.strftime("%Y%m%d%H"), "1"], check=True)

    def put(name, obj):
        p = os.path.join(out, "data", name)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False)

    # carte: due modelli, poche scadenze; le forme leggere da campi inventati, immagini vuote delle misure vere per l'Europa intera
    size = {r["id"]: [round(x * C.DPI) for x in r["figsize"]] for r in C.REGIONS}
    steps = list(range(0, 49, 6))
    im = Image.new("RGB", size["europa"], "white")
    ImageDraw.Draw(im).rectangle([20, 60, size["europa"][0] - 20, size["europa"][1] - 60], fill="#cfe3d2", outline="black")
    glat, glon = np.arange(72, 19.9, -0.5), np.arange(-30, 50.1, 0.5)
    GX, GY = np.meshgrid(glon, glat)

    def campi(h, k):
        onda = np.sin((GX - h / 4 + 3 * k) / 7) * np.cos((GY - 45) / 9)
        d = dict(z500=556 - (GY - 45) * 1.6 + 9 * onda, z1000=12 + 8 * onda, mslp=1014 + 14 * onda, t850=5 - (GY - 42) * .8 + 6 * onda, t500=-22 - (GY - 42) * .7 + 4 * onda,
                 rh850=60 + 30 * onda, rh700=60 + 38 * onda, t2m=12 - (GY - 42) * .7 + 5 * onda, pwat=22 + 14 * onda, tcc=50 + 50 * onda, u10=6 * onda, v10=5 - 4 * onda,
                 u250=45 + 25 * onda, v250=18 * onda, z250=1040 - (GY - 45) * 3 + 14 * onda, gust=12 + 9 * onda, fzl=1800 + 900 * onda, snow=np.maximum(0, 30 * onda - 12), cape=np.maximum(0, 900 * onda - 300))
        return d if h == 0 else dict(d, tp6=np.maximum(0, 9 * onda - 3), tpcum=np.maximum(0, h * onda))

    def maps(mid, names, k):
        for c in names:
            d = os.path.join(out, "maps", mid, "europa", c)
            os.makedirs(d, exist_ok=True)
            for h in steps:
                im.save(os.path.join(d, f"{h:03d}.webp"))
        if mid != "gefs":
            for h in steps:
                carte.salva(os.path.join(out, "maps", mid), h, run, run + dt.timedelta(hours=h), carte.scadenza(glat, glon, campi(h, k), charts, h))
            carte.unisci(os.path.join(out, "maps", mid))
    entry = lambda mid, names, aree: dict(label=mid, short=mid.upper(), credit="prova", run=iso(run), updated=iso(now), regions=aree, schema=C.SCHEMA,  # noqa: E731
                                          ext="webp", charts=names, steps=[dict(h=h, run=iso(run), valid=iso(run + dt.timedelta(hours=h)), charts=[c for c in names if h or c not in ("prec6", "preccum")]) for h in steps])
    charts, prods = [c["id"] for c in C.CHARTS], [p["id"] for p in C.ENS_PRODUCTS]
    for k, mid in enumerate(("gfs", "ecmwf")):
        maps(mid, ["z500", "t2m"], k)
    maps("gefs", prods[:1], 0)
    manifest = dict(models={m: entry(m, charts, [*carte.AREE, "europa"]) for m in ("gfs", "ecmwf")}, ensembles={"gefs": dict(entry("gefs", prods, ["europa"]), members=31, products=prods)},
                    generated=iso(now), groups=C.GROUPS, order=["gfs", "ecmwf", "gefs"],
                    regions=[dict(id=r["id"], label=r["label"], **(dict(forme=1) if r.get("forme") else dict(px=size[r["id"]]))) for r in C.REGIONS],
                    charts=[dict(id=c["id"], label=c["label"], group=c["group"], title=c["title"], regions=c.get("regions")) for c in C.CHARTS],
                    ens_products=[dict(id=p["id"], label=p["label"], title=p["title"]) for p in C.ENS_PRODUCTS],
                    cities=[dict(id=c["id"], name=c["name"]) for c in C.CITIES])
    put("manifest.json", manifest)
    # meteogrammi
    vals = [iso(run + dt.timedelta(hours=h)) for h in range(0, 241, 6)]
    onde = lambda a, b, k: [round(a + b * math.sin(j / 3 + k), 1) for j in range(len(vals))]  # noqa: E731
    citta = lambda f: {c["id"]: f(i) for i, c in enumerate(C.CITIES)}  # noqa: E731
    for k, mid in enumerate(("gfs", "ecmwf")):
        put(f"punti/{mid}.json", dict(model=mid, run=iso(run), h=list(range(0, 241, 6)), valid=vals, cities=citta(lambda i, k=k: dict(
            t2m=onde(11, 4, k + i), t850=onde(3, 4, k), z500=onde(555, 9, k), mslp=onde(1015, 9, k), tp6=[None, *[max(0, v) for v in onde(0, 4, k)[1:]]], tcc=onde(50, 45, k),
            wind10=onde(15, 10, k), gust=onde(30, 20, k), fzl=onde(1900, 600, k), snow=onde(1, 1, k)))))
    put("ensemble/gefs.json", dict(model="gefs", run=iso(run), h=list(range(0, 241, 6)), valid=vals, members=31, cities=citta(lambda i: {
        v: [onde(a, b, m / 12) for m in range(31)] for v, a, b in (("z500", 555, 9), ("t850", 3, 4), ("mslp", 1015, 9), ("t2m", 11, 4), ("tp6", 1, 4))})))

    # 900 centraline: una vicina a Ostuni, le altre sparse
    fields = ["codice", "nome", "lat", "lon", "quota", "t", "tmin", "tmax", "umidita", "pioggia_oggi", "intensita", "vento", "raffica", "dir", "ora", "affidabilita"]
    when = now.strftime("%Y-%m-%dT%H:%MZ")
    rows = [["prova0", "Ostuni Prova", 40.735, 17.580, 210.0, 12.3, 8.1, 13.0, 70.0, 0.0, 0.0, 5.0, 9.0, 200.0, when, 99]]
    for k in range(900):
        lat, lon = round(37 + 9.5 * ((k * 0.618) % 1), 3), round(7.5 + 10.5 * ((k * 0.7548) % 1), 3)
        if abs(lat - 40.735) < 0.3 and abs(lon - 17.58) < 0.4:
            continue
        rows.append([f"p{k}", f"Centralina {k}", lat, lon, 100.0,
                     round(10 + 4 * math.sin(k), 1), 6.0, 14.0, 70.0, 0.0, 0.0, 5.0, 9.0, 200.0, when, 98])
    put("stazioni.json", dict(formato=2, aggiornato=iso(now), campi=fields, stazioni=rows, controlli={}, fonte="prova", link="https://example.org"))

    put("sci.json", dict(formato=1, aggiornato=iso(now), fonte_aggiornata=iso(now), totale=dict(comprensori=1, aperti=1, impianti=[17, 21], km=[52.1, 59]),
                         fonte="prova", link="https://example.org", comprensori=[dict(
                             id="madonna-di-campiglio", nome="Madonna di Campiglio", regione="Trentino", lat=46.227, lon=10.827, stato="open", controllato=iso(now),
                             impianti=[17, 21], piste=[34, 41], km=[52.1, 59], neve=[52, 107, None], valanghe=3,
                             modello=dict(valle=57, cima=67, quota=2120, cima_3g=57), comune="pinzolo/madonna-di-campiglio",
                             comune_nome="Madonna di Campiglio", comune_km=0.1)]))
    day = now.date()
    put("allerte.json", dict(formato=1, bollettino="prova", nome="Bollettino di prova", emesso=iso(now), oggi=day.isoformat(),
                             domani=(day + dt.timedelta(days=1)).isoformat(), link="https://example.org", rischi=["idraulico", "temporali", "idrogeologico"],
                             fonte="prova", aggiornato=iso(now), zone=[dict(nome="Zona di prova", oggi=[0, 2, 0], domani=[0, 0, 0])], comuni={"brindisi": 0}))
    put("allerte-zone.json", dict(formato=1, bollettino="prova", forme=["M3000 1600l300 0 0 300 -300 0z"]))
    # carte della pioggia: una perturbazione che attraversa l'Italia, disegnata come quelle vere
    corsa = SimpleNamespace(iso=iso(run), time=run)
    la, lo = np.arange(49, 34, -0.25), np.arange(3, 23, 0.25)
    X, Y = np.meshgrid(lo, la)
    piove = lambda h: 6 * np.exp(-(((X - 4 - h / 4) / 2.5) ** 2)) * np.exp(-(((Y - 42) / 4) ** 2))  # noqa: E731  mm in 3 ore
    for nome, passo, fine in (("icon-eu", 1, 78), ("ecmwf", 3, 144)):
        c, tot = pioggia.Cumulate(), np.zeros_like(X)
        for h in range(passo, fine + 1, passo):
            tot = tot + piove(h % 80) * passo / 3
            c.aggiungi(h, la, lo, tot)
        c.scrivi(out, nome, corsa, log=lambda *a: None)
    s = pioggia.Scenari(10)
    tot = [np.zeros_like(X) for _ in range(10)]
    for h in range(6, 241, 6):
        for m in range(10):
            tot[m] = tot[m] + 2 * piove((h + 3 * m) % 80)
            s.aggiungi(m, la, lo, tot[m])
        s.fine_scadenza(h)
    s.scrivi(out, "ecmwf-ens", corsa, log=lambda *a: None)
    cases = [(f"2026-01-{k + 1:02d}", {"ecmwf": (1.0, 1.4), "gfs": (1.5, 2.5), "aifs": (-1.2, 2.2), "icon-eu": (0.8, 1.1)}) for k in range(20)]
    lead = {k: verifica.table(cases) for k in ("1", "3", "5")}
    put("verifica/classifica.json", dict(formato=1, aggiornato=iso(now), finestra=30, giorni=20, dal="2026-01-01", al="2026-01-20", italia=lead,
                                         stazioni={"LIBR": dict(nome="Brindisi/Casale", lat=40.658, lon=17.947, giorni=20, anticipo=lead)}))
    put("verifica/osservazioni.json", dict(aggiornato=iso(now)))
    stato.update(out, manifest)
    shutil.copytree(os.path.join(ROOT, "site"), out, dirs_exist_ok=True)


if __name__ == "__main__":
    main(sys.argv[1])
