"""Dati veri per gli esempi grafici: pioggia di domani, probabilita' di Natale, quattro modelli a confronto, radar dell'ultima ora."""
import io, json, os, sys, time, math, datetime as dt, urllib.request, traceback
from concurrent.futures import ThreadPoolExecutor
import numpy as np
sys.path.insert(0, ".")
from meteo import grib
from meteo.sources import MODELS, download
OUT = "sonda/dati"; os.makedirs(OUT, exist_ok=True)
UTC = dt.timezone.utc
def campi(m, run, step, keys):
    plan = {k: v for k, v in m.plan(run, step).items() if k in keys}
    out = {}
    for k, (msg, sub) in download(plan).items():
        la, lo, v = grib.decode(msg, sub); out[k] = (la, lo, m.convert(k, v).astype(np.float32))
    return out
def taglia(la, lo, v, lon0, lon1, lat0, lat1, passo):
    lo = np.where(lo > 180, lo - 360, lo); o = np.argsort(lo); lo, v = lo[o], v[:, o]
    if la[0] > la[-1]: la, v = la[::-1], v[::-1]
    from scipy.interpolate import RegularGridInterpolator as R
    X, Y = np.arange(lon0, lon1 + 1e-6, passo), np.arange(lat0, lat1 + 1e-6, passo)
    f = R((la, lo), np.nan_to_num(v), bounds_error=False, fill_value=None)
    yy, xx = np.meshgrid(Y, X, indexing="ij"); return X, Y, f((yy, xx)).astype(np.float32)
def prova(nome, f):
    t = time.time()
    try: f(); print(nome, "ok", round(time.time() - t), "s", flush=True)
    except Exception: print(nome, "NON riuscito"); traceback.print_exc(file=sys.stdout)
def ore(run, v): return int((v - run.time).total_seconds() // 3600)
def pioggia():
    m = MODELS["icon-eu"]; run = m.latest(); print("icon", run)
    d = {}; base = dt.datetime(2026, 12, 22, 23, tzinfo=UTC); cum = []
    for k in range(0, 25, 3):
        la, lo, v = campi(m, run, ore(run, base + dt.timedelta(hours=k)), {"tp_total"})["tp_total"]
        X, Y, g = taglia(la, lo, v, 3.5, 22, 34, 48.75, .125); cum.append(g)
    np.savez_compressed(f"{OUT}/domani.npz", lon=X, lat=Y, cum=np.array(cum), run=run.iso)
def natale():
    m = MODELS["ecmwf-ens"]; run = m.latest(); print("ens", run)
    base = dt.datetime(2026, 12, 25, 0, tzinfo=UTC); T = []
    for k in range(0, 25, 6):
        raw = {a: b for a, b in m.plan(run, ore(run, base + dt.timedelta(hours=k))).items() if a[1] == "tp_total"}
        g = np.zeros((50, 60, 75), np.float32)
        for (mi, _), (msg, sub) in download(raw, 16).items():
            la, lo, v = grib.decode(msg, sub); X, Y, g[mi] = taglia(la, lo, v * 1000, 3.5, 22, 34, 48.75, .25)
        T.append(g)
    np.savez_compressed(f"{OUT}/natale.npz", lon=X, lat=Y, cum=np.array(T), run=run.iso)
def modelli():
    for mid in ("ecmwf", "aifs", "gfs", "icon-eu"):
        def uno(mid=mid):
            m = MODELS[mid]; run = m.latest(); print(mid, run); d = {}
            for g in (23, 24, 25, 26):
                h = ore(run, dt.datetime(2026, 12, g, 12, tzinfo=UTC)); c = campi(m, run, h, {"t850", "z500", "mslp"})
                for k, (la, lo, v) in c.items(): X, Y, d[f"{k}_{g}"] = taglia(la, lo, v, -14, 34, 32, 60, .5)
            np.savez_compressed(f"{OUT}/mod-{mid}.npz", lon=X, lat=Y, run=run.iso, **d)
        prova(mid, uno)
def http(u):
    with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 Ventaglio"}), timeout=60) as r: return r.read()
def radar():
    from PIL import Image
    t0 = json.loads(http("https://radar-api.protezionecivile.it/findLastProductByType?type=SRI"))["lastProducts"][0]["time"] / 1000 - 300
    t0 -= t0 % 600; Z = 6; E = 20037508.342789244; L = 2 * E / 2 ** Z; xs, ys = range(33, 36), range(22, 26)
    def quadro(t):
        tt = dt.datetime.fromtimestamp(t, UTC); im = Image.new("RGBA", (256 * len(xs), 256 * len(ys))); bad = 0
        def one(p):
            x, y = p; b = (-E + x * L, E - (y + 1) * L, -E + (x + 1) * L, E - y * L)
            u = ("https://radar-geowebcache.protezionecivile.it/service/wms?service=WMS&request=GetMap&layers=radar:sri&styles=&format=image/png&transparent=true&version=1.1.1&tiled=true"
                 f"&time={tt:%Y-%m-%dT%H:%M}:00.000Z&width=256&height=256&srs=EPSG:3857&bbox={','.join(f'{v:.6f}' for v in b)}")
            try: return p, Image.open(io.BytesIO(http(u))).convert("RGBA")
            except Exception as e: return p, None
        with ThreadPoolExecutor(6) as ex:
            for (x, y), i in ex.map(one, [(x, y) for x in xs for y in ys]):
                if i is None: bad += 1
                else: im.paste(i, ((x - xs[0]) * 256, (y - ys[0]) * 256))
        a = np.array(im); return tt, im, int(((a[..., 3] > 150) & (a[..., 1] > 60)).sum()), bad
    best = (0, None)
    for h in range(0, 97, 3):
        tt, im, n, bad = quadro(t0 - h * 3600); print(f"{tt:%d %H:%M}", n, "mancanti", bad)
        if n > best[0]: best = (n, t0 - h * 3600)
    info = []
    for k in range(7):
        tt, im, n, bad = quadro(best[1] + (k - 3) * 600 if best[1] < t0 else best[1] - (6 - k) * 600); im.save(f"{OUT}/radar{k}.png"); info.append(f"{tt:%Y-%m-%dT%H:%MZ}"); print(info[-1], n, bad)
    json.dump(dict(ore=info, z=Z, x0=xs[0], y0=ys[0]), open(f"{OUT}/radar.json", "w"))
def sito():
    B = "https://francescougenti.github.io/carte-meteo/data/"
    for n in ("stazioni.json", "allerte.json", "verifica/classifica.json", "sci.json", "manifest.json"): open(f"{OUT}/{n.replace('/', '-')}", "wb").write(http(B + n + f"?t={int(time.time())}"))
    h = 0
    for ch in "ostuni": h = (h * 31 + ord(ch)) % 64
    r = [r for r in json.loads(http(B + f"citta/diretti/{h}.json"))["comuni"] if r[0] == "ostuni"][0]
    open(f"{OUT}/ostuni.json", "wb").write(http(B + (f"{r[7]}.json" if "/" in str(r[7]) else f"citta/{r[7]}.json")))
for n, f in (("radar", radar), ("pioggia", pioggia), ("natale", natale)): prova(n, f)
