import json, os, subprocess, sys, time, urllib.request
if __name__ == "__main__":
    os.makedirs("public/data", exist_ok=True)
    open("public/data/sci.json", "wb").write(urllib.request.urlopen("https://francescougenti.github.io/carte-meteo/data/sci.json").read())
    t = time.time()
    r = subprocess.run([sys.executable, "-m", "meteo.build", "--public", "public", "--models", "icon-eu", "--steps", "0,6,24,48"], capture_output=True, text=True)
    for l in (r.stdout + r.stderr).splitlines():
        if any(k in l for k in ("ICON", "icon", "carte", "::", "Trace", "Error")): print(l[:300])
    print("giro completo", round(time.time() - t), "s")
    for d, _, fs in os.walk("public/maps/icon-eu"):
        if fs: print(d, len(fs))
