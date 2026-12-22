"""Le carte in forme leggere con i dati veri: quattro modelli, quattro giorni."""
import subprocess, sys, os, time, traceback, json, shutil
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", "requirements.txt"], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sys.path.insert(0, ".")
from meteo import build, config as C, carte, luoghi, orario, points, mare
from meteo.sources import MODELS
P = "sonda/dati/vivo"
orario.write = mare.write = lambda *a, **k: None
points.write_samples = points.write_det = lambda *a, **k: None
man = dict(models={}, ensembles={})
def main():
    for mid in ("icon-eu", "ecmwf", "aifs", "gfs"):
        t = time.time()
        try:
            m = MODELS[mid]; run = m.latest(); only = [h for h in m.steps(run) if h <= 102]
            res, st = build.generate(m, run, P, "/tmp/lavoro", 4, [], [c["id"] for c in C.CHARTS], only, None)
            build.finalize(m, run, P, st, res, man, [], [c["id"] for c in C.CHARTS])
            n = [os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(f"{P}/maps/{mid}") for f in fs]
            print(mid, run.iso, len(only), "scadenze", round(time.time()-t), "s", len(n), "file", sum(n)//1024, "KB, il più grande", max(n)//1024, "KB; carte", len(man["models"][mid]["charts"]), flush=True)
        except Exception: traceback.print_exc(file=sys.stdout)
    build.save_manifest(P, man); os.replace(f"{P}/data/manifest.json", f"{P}/data/manifest-forme.json")
if __name__ == "__main__": main()
