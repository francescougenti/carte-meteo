"""Verifica dei modelli con le centraline MeteoNetwork: "chi ci prende" nella zona di ogni comune.

Gli aeroporti sono pochi: qui il confronto si fa per ogni capoluogo e ogni zona (cella di 0,25°) che ha
almeno 2 centraline valide, con la mediana delle loro massime e minime del giorno riportate alla quota del luogo.

Controlli sulle misure del giorno (oltre a quelli orari di stazioni.py):
  - valori fuori scala o massima sotto la minima;
  - massima o minima lontane più di 4 °C dalla mediana delle vicine entro 25 km (almeno 3, alla stessa quota);
  - centraline scartate in più del 20% delle ore di quel giorno, o con scarto costante dalle vicine.

File (in data/verifica/):
  zone-osservazioni.json    {giorno: {luogo: [minima, massima, centraline]}}, ultimi 45 giorni
  zone-previsioni.npz       massime e minime previste dalle corse delle 00 UTC, da 1 a 5 giorni
  zone-classifica.json      per luogo e per anticipo (1, 3, 5 giorni): errore medio di ogni modello e giorni vinti
"""
import datetime as dt
import math
import os

import numpy as np
from scipy.spatial import cKDTree

from . import citta, luoghi, stazioni
from .verifica import KIND, SCORE_LEADS

UTC = dt.timezone.utc
DAILY = os.environ.get("METEO_MNW_DAILY_URL") or "https://api.meteonetwork.it/v3/data-daily?country=IT&observation_date={day}"
KEEP_DAYS = 45
WINDOW = 30
MIN_DAYS = 5
LEADS = range(1, 6)
PLACE_KM, PLACE_DZ = 12.0, 250


def path(public, name):
    return os.path.join(public, "data", "verifica", name)


# --------------------------------------------------------------------------------------
# Osservazioni del giorno
# --------------------------------------------------------------------------------------
def daily_rows(day):
    rows = stazioni.get_json(DAILY.format(day=day.isoformat()))
    out = []
    for r in rows:
        lat, lon = stazioni.num(r.get("latitude")), stazioni.num(r.get("longitude"))
        lo, hi = stazioni.num(r.get("t_min")), stazioni.num(r.get("t_max"))
        if lat is None or lon is None or lo is None or hi is None:
            continue
        if not (-35 <= lo <= 40 and -30 <= hi <= 47 and lo <= hi + 0.1):
            continue
        out.append(dict(codice=str(r.get("station_code")), lat=lat, lon=lon, quota=stazioni.num(r.get("altitude")),
                        min=lo, max=hi))
    return out


def bad_in_history(public, day):
    """Codici delle centraline poco affidabili quel giorno secondo i controlli orari."""
    h = stazioni.load_history(public)
    if h is None or "codes" not in h:
        return set()
    t0 = dt.datetime(day.year, day.month, day.day, tzinfo=citta.ROME).astimezone(UTC)
    hours = np.arange(int(t0.timestamp() // 3600), int(t0.timestamp() // 3600) + 24)
    cols = np.isin(h["hours"], hours)
    if not cols.any():
        return set()
    ok, dev = h["ok"][:, cols].astype(float), h["dev"][:, cols].astype(float)
    bad = set()
    for code, o, d in zip(h["codes"].tolist(), ok, dev):
        seen = o[o >= 0]
        if len(seen) >= 6 and seen.mean() < 0.8:
            bad.add(code)
        elif np.isfinite(d).sum() >= 8 and abs(np.nanmean(d)) > 2.5:
            bad.add(code)
    return bad


def buddy(rows):
    """Toglie le centraline con massima o minima lontane dalle vicine."""
    if len(rows) < 4:
        return rows
    pts = stazioni.xyz(np.array([r["lat"] for r in rows]), np.array([r["lon"] for r in rows]))
    tree = cKDTree(pts)
    keep = []
    for i, r in enumerate(rows):
        good = True
        for key in ("max", "min"):
            vals = []
            for j in tree.query_ball_point(pts[i], stazioni.chord(25.0)):
                if j == i:
                    continue
                n = rows[j]
                if r["quota"] is not None and n["quota"] is not None:
                    dz = r["quota"] - n["quota"]
                    if abs(dz) > 400:
                        continue
                    vals.append(n[key] - stazioni.LAPSE * dz)
            if len(vals) >= 3 and abs(r[key] - float(np.median(vals))) > 4.0:
                good = False
        if good:
            keep.append(r)
    return keep


def place_obs(rows, points):
    """Per ogni luogo: mediana di minima e massima delle centraline vicine (capoluoghi) o nella zona (celle)."""
    if not rows:
        return {}
    pts = stazioni.xyz(np.array([r["lat"] for r in rows]), np.array([r["lon"] for r in rows]))
    tree = cKDTree(pts)
    out = {}
    for p in points:
        if p["id"].startswith("z"):
            half = luoghi.CELL / 2 + 0.02
            cand = [j for j in tree.query_ball_point(stazioni.xyz(np.array([p["lat"]]), np.array([p["lon"]]))[0],
                                                       stazioni.chord(30.0))
                    if abs(rows[j]["lat"] - p["lat"]) <= half + 0.1 and abs(rows[j]["lon"] - p["lon"]) <= half + 0.1]
            dzmax = 350
        else:
            cand = tree.query_ball_point(stazioni.xyz(np.array([p["lat"]]), np.array([p["lon"]]))[0], stazioni.chord(PLACE_KM))
            dzmax = PLACE_DZ
        lo, hi = [], []
        for j in cand:
            r = rows[j]
            dz = 0 if p.get("alt") is None or r["quota"] is None else p["alt"] - r["quota"]
            if abs(dz) > dzmax:
                continue
            lo.append(r["min"] - stazioni.LAPSE * dz)
            hi.append(r["max"] - stazioni.LAPSE * dz)
        if len(lo) >= 2 and max(hi) - min(hi) <= 4 and max(lo) - min(lo) <= 4:
            out[p["id"]] = [round(float(np.median(lo)), 1), round(float(np.median(hi)), 1), len(lo)]
    return out


def update_observations(public, points, now, log=print):
    po = path(public, "zone-osservazioni.json")
    data = citta.read_json(po) or {"giorni": {}}
    today = now.astimezone(citta.ROME).date()
    for back in (1, 2, 3):  # ieri e, se mancano, i due giorni prima
        day = today - dt.timedelta(days=back)
        if day.isoformat() in data["giorni"]:
            continue
        try:
            rows = daily_rows(day)
        except Exception as e:
            log(f"Verifica zone: dati giornalieri del {day} non scaricati ({e})")
            continue
        bad = bad_in_history(public, day)
        rows = buddy([r for r in rows if r["codice"] not in bad])
        data["giorni"][day.isoformat()] = place_obs(rows, points)
        log(f"Verifica zone: {day} {len(rows)} centraline valide, {len(data['giorni'][day.isoformat()])} luoghi")
    first = (today - dt.timedelta(days=KEEP_DAYS)).isoformat()
    data["giorni"] = {k: v for k, v in sorted(data["giorni"].items()) if k >= first}
    data["aggiornato"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    citta.write_json(po, data)
    return data


# --------------------------------------------------------------------------------------
# Previsioni registrate (corse delle 00 UTC)
# --------------------------------------------------------------------------------------
def record_forecasts(public, sources, points, now, hours=(0,)):
    pf = path(public, "zone-previsioni.npz")
    store = {}
    try:
        with np.load(pf, allow_pickle=False) as z:
            store = {k: z[k] for k in z.files}
    except Exception:
        pass
    ids = np.array([p["id"] for p in points])
    if "ids" in store and not np.array_equal(store["ids"], ids):
        store = {}  # cambiati i luoghi: si ricomincia
    store["ids"] = ids
    for sid in citta.DET:
        s = sources.get(sid)
        if s is None or s.run.hour not in hours:
            continue
        key = f"{sid}_{s.run.strftime('%Y%m%d%H')}"
        if f"{key}_max" in store:
            continue
        lo = np.full((len(LEADS), len(points)), np.nan, np.float32)
        hi = np.full((len(LEADS), len(points)), np.nan, np.float32)
        for a, k in enumerate(LEADS):
            day = s.run.date() + dt.timedelta(days=k)
            for b, p in enumerate(points):
                d = citta.det_day(s, p, day, s.run)
                if d:
                    lo[a, b], hi[a, b] = d["min"], d["max"]
        if np.isfinite(hi).any():
            store[f"{key}_min"], store[f"{key}_max"] = lo.astype(np.float16), hi.astype(np.float16)
    oldest = (now - dt.timedelta(days=KEEP_DAYS)).strftime("%Y%m%d%H")
    store = {k: v for k, v in store.items() if k == "ids" or k.split("_")[1] >= oldest}
    os.makedirs(os.path.dirname(pf), exist_ok=True)
    tmp = pf + ".tmp.npz"
    np.savez_compressed(tmp, **store)
    os.replace(tmp, pf)
    return store


# --------------------------------------------------------------------------------------
# Classifica per luogo
# --------------------------------------------------------------------------------------
def scores(store, obs, now):
    ids = store.get("ids")
    if ids is None:
        return None
    ids = ids.tolist()
    first = (now.date() - dt.timedelta(days=WINDOW)).isoformat()
    today = now.astimezone(citta.ROME).date().isoformat()
    err = {}  # (luogo, giorno, anticipo) -> {modello: (errore massima, errore minima)}
    for k in store:
        if not k.endswith("_max"):
            continue
        sid, stamp, _ = k.split("_")
        if sid not in KIND:
            continue
        base = dt.datetime.strptime(stamp, "%Y%m%d%H").date()
        hi, lo = store[k].astype(float), store[f"{sid}_{stamp}_min"].astype(float)
        for a, lead in enumerate(LEADS):
            if lead not in SCORE_LEADS:
                continue
            day = (base + dt.timedelta(days=lead)).isoformat()
            if day < first or day >= today:
                continue
            o_day = obs.get("giorni", {}).get(day)
            if not o_day:
                continue
            for b, pid in enumerate(ids):
                o = o_day.get(pid)
                if o is None or not np.isfinite(hi[a, b]) or not np.isfinite(lo[a, b]):
                    continue
                err.setdefault((pid, day, lead), {})[sid] = (hi[a, b] - o[1], lo[a, b] - o[0])

    def summary(items):
        out = {}
        for lead in SCORE_LEADS:
            per = {}
            for (_, _, ld), m in items:
                if ld != lead:
                    continue
                best = min(m, key=lambda s: abs(m[s][0]) + abs(m[s][1])) if len(m) >= 3 else None
                for sid, (emax, emin) in m.items():
                    p = per.setdefault(sid, dict(e=[], s=[], vinti=0, gare=0))
                    p["e"] += [abs(emax), abs(emin)]
                    p["s"] += [emax, emin]
                    if best is not None:
                        p["gare"] += 1
                        p["vinti"] += sid == best
            if per:
                out[str(lead)] = {sid: dict(tipo=KIND[sid], n=len(p["e"]) // 2, errore=citta.rnd(np.mean(p["e"]), 2),
                                            scarto=citta.rnd(np.mean(p["s"]), 2), vinti=p["vinti"], gare=p["gare"])
                                  for sid, p in per.items()}
        return out

    by_place = {}
    for key, m in err.items():
        by_place.setdefault(key[0], []).append((key, m))
    stations = {}
    for day in obs.get("giorni", {}).values():
        for pid, v in day.items():
            stations.setdefault(pid, []).append(v[2])
    luoghi_out = {}
    for pid, lst in by_place.items():
        days = len({d for (_, d, _), _ in lst})
        if days >= MIN_DAYS:
            luoghi_out[pid] = dict(giorni=days, centraline=int(round(np.mean(stations.get(pid, [0])))),
                                   anticipo=summary(lst))
    all_days = sorted({d for (_, d, _) in err})
    return dict(formato=1, aggiornato=now.strftime("%Y-%m-%dT%H:%M:%SZ"), finestra=WINDOW, giorni=len(all_days),
                dal=all_days[0] if all_days else None, al=all_days[-1] if all_days else None,
                luoghi_verificati=len(luoghi_out), italia=summary(list(err.items())), luoghi=luoghi_out,
                fonte="Misure delle centraline MeteoNetwork (CC BY 4.0), controllate")


def update(public, info, now=None, log=print):
    """Da chiamare dopo citta.build(), solo con il token MeteoNetwork."""
    if not stazioni.token() or not info:
        return
    now = now or dt.datetime.now(UTC)
    points = luoghi.active() + luoghi.cells()
    store = record_forecasts(public, info["sources"], points, now)
    obs = update_observations(public, points, now, log=log)
    cl = scores(store, obs, now)
    if cl:
        citta.write_json(path(public, "zone-classifica.json"), cl)
        log(f"Verifica zone: {cl['giorni']} giorni, {cl['luoghi_verificati']} luoghi con classifica")


def ranking_for(public):
    """{luogo: classifica} dall'ultimo giro, da mettere nei file dei comuni."""
    cl = citta.read_json(path(public, "zone-classifica.json"))
    if not cl:
        return {}, None
    return cl.get("luoghi", {}), dict(giorni=cl.get("giorni"), dal=cl.get("dal"), al=cl.get("al"))
