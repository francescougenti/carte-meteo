"""Prova delle carte della pioggia e delle zone di allerta con i dati veri."""
import subprocess, sys, os, time, traceback, json
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", "requirements.txt"], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sys.path.insert(0, ".")
from meteo import grib, orario, luoghi, pioggia, allerte, ensemble
from meteo.sources import MODELS
P = "sonda/dati/vivo"
for mid in ("icon-eu", "ecmwf"):
    t = time.time()
    try:
        m = MODELS[mid]; run = m.latest(); orario.write(P, m, run, luoghi.active()[:5]); print(mid, run.iso, round(time.time()-t), "s", os.path.getsize(f"{P}/data/pioggia/{mid}.json")//1024, "KB", flush=True)
    except Exception: traceback.print_exc(file=sys.stdout)
try:
    t = time.time(); m = MODELS["ecmwf-ens"]; run = m.latest(); print("ens", run.iso, len(m.steps(run)), len(m.members), flush=True); s = pioggia.Scenari(len(m.members))
    for h in [h for h in m.steps(run) if h <= 240]:
        raw = ensemble._download({k: v for k, v in m.plan(run, h).items() if k[1] == "tp_total"} or {"x": 0}) if h else {}
        for (mi, key), val in raw.items():
            if isinstance(val, Exception): continue
            la, lo, a = grib.decode(*val); s.aggiungi(mi, la, lo, m.convert(key, a))
        s.fine_scadenza(h)
    s.scrivi(P, "ecmwf-ens", run); print(round(time.time()-t), "s", os.path.getsize(f"{P}/data/pioggia/ecmwf-ens.json")//1024, "KB", flush=True)
except Exception: traceback.print_exc(file=sys.stdout)
try: allerte.update(P); print("zone", os.path.getsize(f"{P}/data/allerte-zone.json")//1024, "KB")
except Exception: traceback.print_exc(file=sys.stdout)
subprocess.run(["rm", "-rf", P+"/data/campioni"])
