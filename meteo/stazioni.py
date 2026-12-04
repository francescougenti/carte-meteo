"""Centraline della rete MeteoNetwork, con il controllo di qualità.

Serve un token BULK (segreto MNW_TOKEN del repository): senza, tutto il modulo resta spento.
Una sola richiesta per giro per tutte le stazioni d'Italia (/data-realtime?country=IT), nei limiti dell'API.
Dati con licenza CC BY 4.0 per le stazioni che l'hanno accettata: "Dati: MeteoNetwork".

Una centralina amatoriale può guastarsi, essere messa al sole o vicino a un muro, avere il pluviometro intasato.
Ogni misura passa questi controlli, e chi non li supera non si mostra e non si usa:
  1. fuori scala: valori impossibili (temperatura, umidità, vento, pioggia);
  2. vecchia: misura di più di 90 minuti fa;
  3. diversa dalle vicine: temperatura lontana dalla mediana delle centraline entro 25 km, riportate alla sua quota
     (almeno 3 vicine); con meno vicine si confronta con il modello;
  4. salto improvviso: cambio di oltre 5 °C in un'ora che le vicine non hanno;
  5. sensore bloccato: stesso valore per 8 ore mentre intorno la temperatura cambia;
  6. scarto costante: negli ultimi 3 giorni sempre più calda o più fredda delle vicine di oltre 2,5 °C in media
     (microclima, sensore esposto male): la misura può essere vera, ma non rappresenta la zona;
  7. poco affidabile: ha superato i controlli in meno dell'80% delle ore recenti.
La pioggia ha controlli suoi (pioggia isolata, pluviometro fermo): se non li passa si nasconde solo la pioggia.

Risultati:
  data/stazioni.json                 le centraline valide adesso (per il sito e per correggere la giornata)
  data/campioni/mnw-storia.npz       gli ultimi 30 giorni, ora per ora, di ogni centralina: temperatura, scarto dalle
                                     vicine, esito dei controlli, e nuvole e vento dei modelli in quel punto (per i
                                     controlli 4-7 e per capire, nel tempo, se uno scarto è un guasto o un microclima)
"""
import datetime as dt
import json
import os
import urllib.request

import numpy as np
from scipy.spatial import cKDTree

from . import citta

API = os.environ.get("METEO_MNW_URL") or "https://api.meteonetwork.it/v3/data-realtime?country=IT"
UA = "Ventaglio/1.0 (sito meteo personale; https://francescougenti.github.io/carte-meteo/)"
UTC = dt.timezone.utc
LAPSE = 0.0065
FRESH_MIN = 90
HOURS = 24 * 30  # storico: 30 giorni ora per ora
KEYS = ("t", "dev", "vic", "ok", "nubi", "vento")
NEAR_KM, NEAR_DZ = 25.0, 600
CAMPI = ["codice", "nome", "lat", "lon", "quota", "t", "tmin", "tmax", "umidita", "pioggia_oggi", "intensita",
         "vento", "raffica", "dir", "ora", "affidabilita"]
MOTIVI = {"fuori_scala": "valori impossibili", "vecchia": "misura di più di 90 minuti fa",
          "vicine": "diversa dalle centraline vicine", "modello": "lontanissima dal modello (poche vicine per confronto)",
          "salto": "salto improvviso", "bloccata": "sensore bloccato", "scarto": "scarto costante (microclima o sensore esposto male)",
          "affidabilita": "poco affidabile nelle ultime ore"}


def token():
    return os.environ.get("MNW_TOKEN", "").strip()


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Authorization": f"Bearer {token()}"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if r.status == 204:
            return []
        rows = json.loads(r.read() or b"[]")
    if isinstance(rows, dict):
        if rows.get("error"):
            raise RuntimeError(rows.get("message") or "errore dell'API")
        rows = rows.get("data") or []
    return rows


def num(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if np.isfinite(x) else None


def when(row):
    v = row.get("observation_time_utc")
    if v:
        try:
            t = dt.datetime.fromisoformat(str(v).replace("Z", "").replace(" ", "T"))
            return t.replace(tzinfo=UTC) if t.tzinfo is None else t.astimezone(UTC)
        except ValueError:
            pass
    v = row.get("observation_time_local")
    if v:
        try:
            t = dt.datetime.fromisoformat(str(v).replace(" ", "T"))
            return (t.replace(tzinfo=citta.ROME) if t.tzinfo is None else t).astimezone(UTC)
        except ValueError:
            pass
    return None


def parse(rows):
    out = []
    for s in rows:
        lat, lon = num(s.get("latitude")), num(s.get("longitude"))
        code = s.get("station_code")
        if lat is None or lon is None or not code:
            continue
        out.append(dict(
            codice=str(code), nome=(s.get("name") or s.get("place") or str(code)).strip(), lat=lat, lon=lon,
            quota=num(s.get("altitude")), t=num(s.get("temperature")), tmin=num(s.get("current_tmin")),
            tmax=num(s.get("current_tmax")), umidita=num(s.get("rh")), pioggia_oggi=num(s.get("daily_rain")),
            intensita=num(s.get("rain_rate")), vento=num(s.get("wind_speed")), raffica=num(s.get("wind_gust")),
            dir=num(s.get("wind_direction_degree")), ora=when(s)))
    return out


def xyz(lat, lon):
    la, lo = np.radians(lat), np.radians(lon)
    return np.column_stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])


def chord(km_):
    return 2 * np.sin(km_ / 6371.0 / 2)


SKIP = ("senza_t", "fuori_scala", "vecchia")  # scarti che non dicono nulla sull'affidabilità della centralina


def range_reason(s):
    """La temperatura decide se la centralina si usa: senza, o con valori impossibili, resta fuori."""
    t = s["t"]
    if t is None:
        return "senza_t"  # molte centraline trasmettono solo pioggia, vento e minima/massima: non è un guasto
    if not -35 <= t <= 47:
        return "fuori_scala"
    if s["tmin"] is not None and s["tmax"] is not None and s["tmin"] > s["tmax"] + 0.1:
        return "fuori_scala"
    return None


def hide_bad_sensors(s):
    """Un sensore secondario con valori impossibili nasconde solo quel valore, non tutta la centralina."""
    hidden = 0
    for keys, lo, hi in ((("umidita",), 2, 100), (("vento", "raffica"), 0, 200), (("pioggia_oggi", "intensita"), 0, 400)):
        v = s[keys[0]]
        if v is not None and not lo <= v <= hi:
            for k in keys:
                s[k] = None
            hidden += 1
    if s["raffica"] is not None and not 0 <= s["raffica"] <= 250:
        s["raffica"], hidden = None, hidden + 1
    if s["intensita"] is not None and not 0 <= s["intensita"] <= 500:
        s["intensita"], hidden = None, hidden + 1
    return hidden


# --------------------------------------------------------------------------------------
# Storico orario
# --------------------------------------------------------------------------------------
def load_history(public):
    path = os.path.join(public, "data", "campioni", "mnw-storia.npz")
    try:
        with np.load(path) as z:
            return {k: z[k] for k in z.files}
    except Exception:
        return None


def save_history(public, codes, hours, arrays):
    path = os.path.join(public, "data", "campioni", "mnw-storia.npz")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp.npz"
    np.savez_compressed(tmp, codes=np.array(codes), hours=np.array(hours, np.int64),
                        **{k: v.astype(np.float16 if k != "ok" else np.int8) for k, v in arrays.items()})
    os.replace(tmp, path)


def history_matrix(old, codes, hour_now):
    """Allinea lo storico ai codici di adesso e alle ultime HOURS ore (l'ultima colonna è l'ora attuale).

    Le centraline che in questo giro non trasmettono ma hanno dati nel periodo restano in fondo all'elenco,
    così una pausa di qualche ora non cancella la loro storia. Restituisce ore, matrici e l'elenco dei codici."""
    hours = np.arange(hour_now - HOURS + 1, hour_now + 1)
    codes = list(codes)
    src_c = dst_c = None
    if old is not None and "codes" in old and "hours" in old:
        old_codes = old["codes"].tolist()
        jj = old["hours"].astype(np.int64) - int(hours[0])
        inside = (jj >= 0) & (jj < HOURS)
        src_c, dst_c = np.nonzero(inside)[0], jj[inside]
        if len(src_c) and "t" in old:
            here = set(codes)
            has = np.isfinite(old["t"][:, src_c].astype(np.float32)).any(axis=1)
            codes += [c for c, h in zip(old_codes, has) if h and c not in here]
    out = {k: np.full((len(codes), HOURS), -1 if k == "ok" else np.nan, np.float32) for k in KEYS}
    if src_c is not None and len(src_c):
        row = {c: i for i, c in enumerate(old_codes)}
        pairs = [(i, row[c]) for i, c in enumerate(codes) if c in row]
        if pairs:
            dst_r = np.array([a for a, _ in pairs])
            src_r = np.array([b for _, b in pairs])
            for k in KEYS:
                if k in old:
                    out[k][np.ix_(dst_r, dst_c)] = old[k][np.ix_(src_r, src_c)]
    return hours, out, codes


# --------------------------------------------------------------------------------------
# Controlli
# --------------------------------------------------------------------------------------
def neighbors_median(idx, st, tree, pts, use):
    """Mediana e MAD della temperatura delle vicine valide, riportate alla quota della centralina."""
    s = st[idx]
    cand = tree.query_ball_point(pts[idx], chord(NEAR_KM))
    vals = []
    for j in cand:
        if j == idx or not use[j]:
            continue
        n = st[j]
        if s["quota"] is not None and n["quota"] is not None:
            dz = s["quota"] - n["quota"]
            if abs(dz) > NEAR_DZ:
                continue
            vals.append(n["t"] - LAPSE * dz)
        else:
            vals.append(n["t"])
    if len(vals) < 3:
        return None, None, len(vals)
    v = np.array(vals)
    med = float(np.median(v))
    return med, float(np.median(np.abs(v - med))) * 1.4826, len(vals)


def rain_check(idx, st, tree, pts, use):
    s = st[idx]
    r = s["pioggia_oggi"]
    if r is None:
        return None
    vals = [st[j]["pioggia_oggi"] for j in tree.query_ball_point(pts[idx], chord(15.0))
            if j != idx and use[j] and st[j]["pioggia_oggi"] is not None]
    if len(vals) < 3:
        return None
    if r >= 5 and max(vals) < 0.5:
        return "pioggia isolata"
    if r < 0.2 and float(np.median(vals)) >= 8:
        return "pluviometro fermo"
    return None


def model_now(stations, public, now):
    """Dai modelli, adesso, nel punto (capoluogo o zona) più vicino a ogni centralina: temperatura alla sua quota,
    nuvolosità (%) e vento a 10 m (km/h). La temperatura serve per le centraline isolate; nuvole e vento vanno
    nello storico, per capire con che tempo una centralina si discosta dalle vicine (microclima o guasto)."""
    empty = {k: [None] * len(stations) for k in ("t", "nubi", "vento")}
    if not stations:
        return empty
    try:
        from . import luoghi
        sources = citta.load_sources(public)
        hsrc = citta.load_hourly(public, sources)
    except Exception:
        return empty
    if not hsrc:
        return empty
    places = luoghi.active() + luoghi.cells()
    tree = cKDTree(xyz(np.array([p["lat"] for p in places]), np.array([p["lon"] for p in places])))
    _, k = tree.query(xyz(np.array([s["lat"] for s in stations]), np.array([s["lon"] for s in stations])))
    tt = np.array([now.timestamp()])

    def at(src, var, pid):
        v = citta.series_at(src, var, pid, tt)
        return float(v[0]) if v is not None and np.isfinite(v[0]) else None

    cache, out = {}, {key: [] for key in empty}
    for s, i in zip(stations, k):
        p = places[int(i)]
        if p["id"] not in cache:
            acc = {key: [0.0, 0.0] for key in empty}
            for sid, src in hsrc.items():
                w = citta.HOURLY_W[sid]
                t, n, u, v = (at(src, var, p["id"]) for var in ("t2m", "tcc", "u10", "v10"))
                vals = dict(t=None if t is None else t + citta.corr(src, p["id"], p), nubi=n,
                            vento=None if u is None or v is None else float(np.hypot(u, v)) * 3.6)
                for key, x in vals.items():
                    if x is not None:
                        acc[key][0] += w * x
                        acc[key][1] += w
            cache[p["id"]] = ({key: a / b if b else None for key, (a, b) in acc.items()}, p.get("alt"))
        vals, alt = cache[p["id"]]
        t = vals["t"]
        if t is not None and alt is not None and s["quota"] is not None:
            t -= LAPSE * (s["quota"] - alt)
        out["t"].append(t)
        out["nubi"].append(vals["nubi"])
        out["vento"].append(vals["vento"])
    return out


def quality(st, hist, now):
    """Applica i controlli; restituisce per ogni centralina il motivo dello scarto (None se valida)."""
    n = len(st)
    reason = [None] * n
    fresh = [s["ora"] is not None and (now - s["ora"]).total_seconds() <= FRESH_MIN * 60 for s in st]
    for i, s in enumerate(st):
        reason[i] = range_reason(s)
        if reason[i] is None and not fresh[i]:
            reason[i] = "vecchia"
    pts = xyz(np.array([s["lat"] for s in st]), np.array([s["lon"] for s in st]))
    tree = cKDTree(pts)
    use = [r is None for r in reason]
    dev = np.full(n, np.nan, np.float32)
    vic = np.full(n, np.nan, np.float32)
    for _ in range(2):  # due giri: una centralina rotta non deve sporcare il confronto delle vicine
        new_use = list(use)
        for i in range(n):
            if reason[i] in SKIP:
                continue
            med, mad, k = neighbors_median(i, st, tree, pts, use)
            if med is None:
                continue
            vic[i], dev[i] = med, st[i]["t"] - med
            if abs(dev[i]) > max(4.0, 3 * (mad or 0)):
                reason[i], new_use[i] = "vicine", False
            elif reason[i] == "vicine":
                reason[i], new_use[i] = None, True
        use = new_use
    T, D, V, OK = hist["t"], hist["dev"], hist["vic"], hist["ok"]
    for i, s in enumerate(st):
        if reason[i] in SKIP:
            continue
        T[i, -1], D[i, -1], V[i, -1] = s["t"], dev[i], vic[i]
        if reason[i] is not None:
            continue
        prev_t, prev_d = T[i, -2], D[i, -2]
        if np.isfinite(prev_t) and abs(s["t"] - prev_t) > 5 and np.isfinite(prev_d) and np.isfinite(dev[i]) \
                and abs(dev[i] - prev_d) > 4:
            reason[i] = "salto"
            continue
        last = T[i, -8:]
        vlast = V[i, -8:]
        if np.isfinite(last).all() and np.nanstd(last) < 0.05 and np.isfinite(vlast).sum() >= 6 \
                and np.nanmax(vlast) - np.nanmin(vlast) > 1.5:
            reason[i] = "bloccata"
            continue
        d72 = D[i, -72:]
        if np.isfinite(d72).sum() >= 24 and abs(float(np.nanmean(d72))) > 2.5:
            reason[i] = "scarto"
            continue
    for i in range(n):
        if reason[i] not in SKIP:
            OK[i, -1] = 1 if reason[i] is None else 0
    for i in range(n):
        if reason[i] is None:
            o = OK[i, -72:]
            seen = o[o >= 0]
            if len(seen) >= 12 and seen.mean() < 0.8:
                reason[i] = "affidabilita"
    return reason, tree, pts


def update(public, log=print, now=None):
    if not token():
        return None  # ancora senza token: le centraline restano spente
    now = now or dt.datetime.now(UTC)
    st = parse(get_json(API))
    if not st:
        log("Centraline MeteoNetwork: nessuna stazione nella risposta")
        return None
    sensors_hidden = sum(hide_bad_sensors(s) for s in st)
    hour_now = int(now.timestamp() // 3600)
    old = load_history(public)
    hours, hist, codes = history_matrix(old, [s["codice"] for s in st], hour_now)
    reason, tree, pts = quality(st, hist, now)
    # il tempo dei modelli in ogni centralina: nuvole e vento nello storico, temperatura per le isolate
    mod = model_now(st, public, now)
    for i in range(len(st)):
        for key in ("nubi", "vento"):
            if mod[key][i] is not None:
                hist[key][i, -1] = mod[key][i]
    # poche vicine: confronto con il modello, solo come ultima difesa contro i valori assurdi
    for i, s in enumerate(st):
        if reason[i] is None and not np.isfinite(hist["dev"][i, -1]):
            m = mod["t"][i]
            if m is not None and abs(s["t"] - m) > 7:
                reason[i] = "modello"
                hist["ok"][i, -1] = 0
    use = [r is None for r in reason]
    out, rain_hidden = [], 0
    for i, s in enumerate(st):
        if not use[i]:
            continue
        rr = rain_check(i, st, tree, pts, use)
        o = dict(s)
        if rr:
            o["pioggia_oggi"], o["intensita"] = None, None
            rain_hidden += 1
        seen = hist["ok"][i, -72:]
        seen = seen[seen >= 0]
        o["affidabilita"] = int(round(100 * seen.mean())) if len(seen) else None
        o["ora"] = s["ora"].strftime("%Y-%m-%dT%H:%MZ")
        out.append([None if o[k] is None else (round(o[k], 1) if isinstance(o[k], float) else o[k]) for k in CAMPI])
    counts = {}
    for r in reason:
        if r and r != "senza_t":
            counts[r] = counts.get(r, 0) + 1
    no_t = reason.count("senza_t")
    save_history(public, codes, hours, hist)
    citta.write_json(os.path.join(public, "data", "stazioni.json"), dict(
        formato=2, aggiornato=now.strftime("%Y-%m-%dT%H:%M:%SZ"), campi=CAMPI, stazioni=out,
        controlli=dict(ricevute=len(st), senza_temperatura=no_t, con_temperatura=len(st) - no_t, valide=len(out),
                       pioggia_nascosta=rain_hidden, sensori_nascosti=sensors_hidden,
                       scartate={MOTIVI[k]: v for k, v in sorted(counts.items(), key=lambda x: -x[1])}),
        fonte="MeteoNetwork, rete di stazioni meteo amatoriali (dati CC BY 4.0)", link="https://www.meteonetwork.it/"))
    log(f"Centraline MeteoNetwork: {len(out)} valide su {len(st) - no_t} con la temperatura "
        f"({', '.join(f'{v} {k}' for k, v in counts.items()) or 'nessuna scartata'}); "
        f"{no_t} senza temperatura, {sensors_hidden} sensori secondari nascosti, pioggia nascosta in {rain_hidden}")
    return out
