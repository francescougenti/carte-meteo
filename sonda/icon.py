import json, os, time, numpy as np, resource
from meteo import grib, triangoli, luoghi, points, orario, neve, build
from meteo.sources import MODELS, download
m = MODELS["icon-eu"]; run = m.latest(); print("corsa", run)
t = time.time(); raw = download(m.plan(run, 0)); print("campi +0", len(raw), "attesi", len(m.plan(run, 0)), "mancano", sorted(set(m.plan(run, 0)) - set(raw)), round(time.time() - t, 1), "s")
t = time.time(); la, lo, o = grib.decode(*raw["orog"]); print("pesi e primo campo", round(time.time() - t, 1), "s", la.shape, lo.shape, la[0], la[-1], lo[0], lo[-1], "fuori area", int(np.isnan(o).sum()))
t = time.time(); grib.decode(*raw["t2m"]); print("altro campo", round(time.time() - t, 2), "s")
for k, v in raw.items():
    a = m.convert(k, grib.decode(*v)[2]); print("  ", k, np.nanmin(a).round(1), np.nanmax(a).round(1), "nan", int(np.isnan(a).sum()))
raw6 = download(m.plan(run, 6)); print("campi +6", len(raw6), "mancano", sorted(set(m.plan(run, 6)) - set(raw6)))
S = points.sampler(la, lo, [dict(lat=y, lon=x) for _, y, x in (("Milano", 45.46, 9.19), ("Roma", 41.9, 12.5), ("Ostuni", 40.73, 17.58), ("Livigno", 46.54, 10.13), ("M.Bianco", 45.83, 6.86))])
print("quote modello Milano Roma Ostuni Livigno Bianco", S(o).round(0), "T", S(m.convert("t2m", grib.decode(*raw["t2m"])[2])).round(1))
import sys; sys.stdout.flush()
import shutil; os.makedirs("public/data", exist_ok=True)
import urllib.request; open("public/data/sci.json", "wb").write(urllib.request.urlopen("https://francescougenti.github.io/carte-meteo/data/sci.json").read())
t = time.time(); build.main(["--public", "public", "--models", "icon-eu", "--steps", "0,6,24,48", "--regions", "italia,europa_ovest"]); print("giro completo", round(time.time() - t), "s; memoria", resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024, "MB")
for f in sorted(os.listdir("public/data/campioni")):
    if f.startswith("icon"):
        z = np.load("public/data/campioni/" + f); print(f, str(z["run"]), {k: z[k].shape for k in z.files if k.startswith("v_") or k == "h"}, "nan", {k: int(np.isnan(z[k]).sum()) for k in z.files if k.startswith("v_")})
s = json.load(open("public/data/sci.json")); print([(r["nome"], r["modello"]) for r in s["comprensori"] if r["modello"]][:8], sum(bool(r["modello"]) for r in s["comprensori"]))
for d, _, fs in os.walk("public/maps/icon-eu"):
    if fs: print(d, len(fs))
