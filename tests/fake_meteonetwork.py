"""Centraline MeteoNetwork sintetiche, con guasti veri e propri, per provare i controlli di qualità.

    python tests/fake_meteonetwork.py <cartella public> <AAAAMMGGHH ultima corsa> <corse>

Usa lo stesso "tempo vero" di fake_campioni.py: stazioni.update() gira ora per ora per 30 ore, poi
citta.build() (oggi corretto con le misure) e una prova della verifica per zone.
"""
import datetime as dt
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import tests.fake_campioni as F  # noqa: E402
from meteo import citta, luoghi, stazioni, verifica_zone  # noqa: E402

UTC = dt.timezone.utc
NOW = F.LAST + dt.timedelta(hours=5, minutes=10)
FAULTS = {59: "senza termometro (non è un guasto)", 61: "igrometro rotto (solo umidità nascosta)", 37: "fuori scala", 31: "più calda di 6°", 29: "vecchia", 23: "sempre +3° (microclima)", 41: "bloccata",
          43: "pioggia isolata", 47: "pluviometro fermo", 53: "salto all'ultima ora"}


def stations():
    rnd = random.Random(3)
    ps = [p for p in luoghi.all_places() if p["alt"] is not None]
    rnd.shuffle(ps)
    out = []
    for i, p in enumerate(ps[:1800]):
        out.append(dict(code=f"tst{i:04d}", name=f"{p['name']} centro", lat=p["lat"] + rnd.uniform(-0.02, 0.02),
                        lon=p["lon"] + rnd.uniform(-0.02, 0.02), alt=max(0, p["alt"] + rnd.randint(-40, 40)), i=i,
                        noise=rnd.Random(i) if False else random.Random(i)))
    return out


def fault(i):
    for k, v in FAULTS.items():
        if i % k == 0:
            return k
    return None


def obs(s, t, last):
    p = dict(lat=s["lat"], lon=s["lon"], alt=s["alt"])
    x = F.truth(p, t)
    temp = x["t2m"] + s["noise"].gauss(0, 0.4)
    local0 = t.astimezone(citta.ROME).replace(hour=0, minute=0)
    hours = [local0 + dt.timedelta(hours=k) for k in range(int((t - local0).total_seconds() // 3600) + 1)]
    temps = [F.truth(p, h.astimezone(UTC))["t2m"] for h in hours]
    rain = sum(F.truth(p, h.astimezone(UTC))["tp6"] / 6 for h in hours)
    f = fault(s["i"])
    when = t - dt.timedelta(minutes=8)
    if f == 37:
        temp = 61.0
    elif f == 31:
        temp += 6
    elif f == 29:
        when -= dt.timedelta(hours=3)
    elif f == 23:
        temp += 3
    elif f == 41:
        temp = 12.3
    elif f == 43:
        rain = 15.0
    elif f == 47:
        rain = 0.0
    elif f == 53 and last:
        temp += 8
    return {"station_code": s["code"], "name": s["name"], "latitude": f"{s['lat']:.5f}", "longitude": f"{s['lon']:.5f}",
            "altitude": s["alt"], "temperature": None if f == 59 else f"{temp:.1f}",
            "current_tmin": f"{min(temps + [temp]):.1f}", "current_tmax": f"{max(temps + [temp]):.1f}",
            "rh": "1" if f == 61 else "72", "daily_rain": f"{rain:.1f}", "rain_rate": "0",
            "wind_speed": f"{(x['u10'] ** 2 + x['v10'] ** 2) ** 0.5 * 3.6:.0f}", "wind_direction_degree": "200",
            "observation_time_utc": when.strftime("%Y-%m-%d %H:%M:%S")}


def main():
    pub = F.PUB
    os.environ["MNW_TOKEN"] = "prova"
    st = stations()
    tmp = os.path.join(pub, "mnw-prova.json")
    os.environ["METEO_MNW_URL"] = "file://" + os.path.abspath(tmp)
    stazioni.API = os.environ["METEO_MNW_URL"]
    for back in range(29, -1, -1):
        t = NOW - dt.timedelta(hours=back)
        json.dump([obs(s, t, back == 0) for s in st], open(tmp, "w"))
        stazioni.update(pub, now=t, log=print if back in (0, 24) else (lambda *a: None))
    d = json.load(open(os.path.join(pub, "data", "stazioni.json")))
    good = {r[0] for r in d["stazioni"]}
    print("controlli:", d["controlli"])
    for k, v in FAULTS.items():
        ids = [s["code"] for s in st if fault(s["i"]) == k]
        print(f"  {v:<26} scartate {sum(c not in good for c in ids)}/{len(ids)}")
    clean = [s["code"] for s in st if fault(s["i"]) is None]
    print(f"  {'sane':<26} tenute {sum(c in good for c in clean)}/{len(clean)}")
    info = citta.build(pub, now=NOW)
    # verifica per zone: osservazioni finte per i giorni dopo la corsa delle 00
    store = verifica_zone.record_forecasts(pub, info["sources"], luoghi.active() + luoghi.cells(), NOW, hours=(0, 6))
    print("corse registrate:", sorted({k.rsplit("_", 1)[0] for k in store if k != "ids"}))
    points = luoghi.active() + luoghi.cells()
    obs_store = {"giorni": {}}
    for k in range(1, 6):
        day = (NOW.date() + dt.timedelta(days=k))
        rows = [dict(codice=s["code"], lat=s["lat"], lon=s["lon"], quota=s["alt"],
                     min=min(F.truth(s, dt.datetime(day.year, day.month, day.day, h, tzinfo=UTC))["t2m"] for h in range(24)),
                     max=max(F.truth(s, dt.datetime(day.year, day.month, day.day, h, tzinfo=UTC))["t2m"] for h in range(24)))
                for s in st[:900]]
        obs_store["giorni"][day.isoformat()] = verifica_zone.place_obs(verifica_zone.buddy(rows), points)
    cl = verifica_zone.scores(store, obs_store, NOW + dt.timedelta(days=7))
    print("classifica: giorni", cl["giorni"], "luoghi", cl["luoghi_verificati"], "italia 1g:",
          {k: v["errore"] for k, v in cl["italia"].get("1", {}).items()})
    citta.write_json(os.path.join(pub, "data", "verifica", "zone-classifica.json"), cl)
    citta.build(pub, now=NOW)


if __name__ == "__main__":
    main()
