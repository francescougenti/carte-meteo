"""Tutti i campi delle 17 carte, quattro modelli, dal 23 al 26 dicembre alle 12 UTC, ritagliati sull'Europa."""
import subprocess, sys, os, time, traceback, datetime as dt
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", "requirements.txt"], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
import numpy as np
sys.path.insert(0, ".")
from scipy.interpolate import RegularGridInterpolator as R
from meteo import grib, build
from meteo.sources import MODELS, download
from meteo.render import theta_e
UTC = dt.timezone.utc; OUT = "sonda/dati"
def taglia(la, lo, v, passo):
    lo = np.where(lo > 180, lo - 360, lo); o = np.argsort(lo); lo, v = lo[o], v[:, o]
    if la[0] > la[-1]: la, v = la[::-1], v[::-1]
    k = (la > 30) & (la < 63); j = (lo > -12) & (lo < 33); f = R((la[k], lo[j]), v[k][:, j].astype(float), bounds_error=False, fill_value=np.nan)
    X, Y = np.arange(-9, 30 + 1e-6, passo), np.arange(32, 60 + 1e-6, passo); yy, xx = np.meshgrid(Y, X, indexing="ij"); return f((yy, xx))
FINI = {"t2m", "prec6", "preccum", "neve", "zero"}
for mid in ("ecmwf", "gfs", "icon-eu", "aifs"):
    t = time.time()
    try:
        m = MODELS[mid]; run = m.latest(); D = dict(run=run.iso); print(mid, run.iso, flush=True)
        for g in (23, 24, 25, 26):
            h = int((dt.datetime(2026, 12, g, 12, tzinfo=UTC) - run.time).total_seconds() // 3600); prev = None
            P = {k: v for k, v in m.plan(run, h - 6).items() if k in ("tp_total", "tp_bucket6")}
            for k, (msg, sub) in download(P).items():
                if k == "tp_total": prev = m.convert(k, grib.decode(msg, sub)[2]).astype(np.float32)
            la, lo, a, _ = build.prepare_step(m, run, h, prev); c = {}
            for k, q in (("z500", "z500"), ("mslp", "mslp"), ("t850", "t850"), ("t500", "t500"), ("t2m", "t2m"), ("rh700", "rh700"), ("prec6", "tp6"), ("preccum", "tpcum"), ("pwat", "pwat"), ("tcc", "tcc"), ("u10", "u10"), ("v10", "v10"), ("u250", "u250"), ("v250", "v250"), ("z250", "z250"), ("zero", "fzl"), ("neve", "snow"), ("cape", "cape")):
                if q in a: c[k] = a[q]
            if "z1000" in a: c["mslp_sp"] = a["z500"] - a["z1000"]
            if "rh850" in a: c["thetae850"] = theta_e(a["t850"], a["rh850"])
            if "gust" in a: c["gust"] = a["gust"] * 3.6
            for k, v in c.items(): D[f"{k}_{g}"] = np.round(taglia(la, lo, np.asarray(v), .25 if k in FINI else .5), 3 if k[0] in "uv" else 1).astype(np.float32)
            print(" ", g, f"+{h}h", len(c), "mancano:", [k for k in ("thetae850", "mslp_sp", "rh700", "prec6", "preccum", "pwat", "tcc", "gust", "z250", "zero", "neve", "cape") if k not in c], {k: (round(float(np.nanmin(D[f"{k}_{g}"])), 1), round(float(np.nanmax(D[f"{k}_{g}"])), 1)) for k in ("prec6", "neve", "cape", "zero", "tcc") if k in c}, flush=True)
        np.savez_compressed(f"{OUT}/tutte-{mid}.npz", **D); print(mid, "ok", round(time.time() - t), "s", os.path.getsize(f"{OUT}/tutte-{mid}.npz") // 1024, "KB", flush=True)
    except Exception: print(mid, "NON riuscito"); traceback.print_exc(file=sys.stdout)
