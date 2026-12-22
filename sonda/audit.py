import json, re, subprocess, urllib.request, time, os
UA = {"User-Agent": "Ventaglio/1.0 (sito meteo personale; https://francescougenti.github.io/carte-meteo/)"}
def get(u, n=None, t=60):
    with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as x: return x.read(n) if n else x.read()
def ls(u):
    try: h = re.findall(r'href="([^"?]+)"', get(u).decode("utf-8", "replace")); return [a for a in h if not a.startswith(("/", "http", "..", "#", "mailto"))]
    except Exception as e: return [repr(e)[:120]]
def s3(b, p, d="/", region=""):
    try:
        x = get(f"https://{b}.s3{region}.amazonaws.com/?list-type=2&prefix={p}&delimiter={d}&max-keys=400").decode()
        return re.findall(r"<Prefix>([^<]+)</Prefix>", x)[1:][-8:], [(k, round(int(s) / 1e6, 1)) for k, s in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", x)][:12]
    except Exception as e: return repr(e)[:160]
D = time.strftime("%Y%m%d", time.gmtime())
print("## NOMADS aigfs", ls("https://nomads.ncep.noaa.gov/pub/data/nccf/com/")[:400].__len__())
print([x for x in ls("https://nomads.ncep.noaa.gov/pub/data/nccf/com/") if re.search("ai|hge", x)])
for m in ("aigfs", "aigefs", "hgefs"):
    u = f"https://nomads.ncep.noaa.gov/pub/data/nccf/com/{m}/prod/"
    for _ in range(6):
        h = ls(u); print("  ", u.replace("https://nomads.ncep.noaa.gov/pub/data/nccf/com/", ""), len(h), h[:5], h[-2:])
        d = [x for x in h if x.endswith("/")]
        if not d: break
        u += next((x for x in d if x.startswith(("sfc", "pres"))), d[0] if "prod/" not in u[-6:] else d[-1])
print("## ECMWF", s3("ecmwf-forecasts", f"{D}/00z/", region=".eu-central-1"))
for p in ("aifs-single/", "aifs-ens/", "ifs/"): print(p, s3("ecmwf-forecasts", f"{D}/00z/{p}", region=".eu-central-1"))
print(s3("ecmwf-forecasts", f"{D}/00z/aifs-ens/0p25/enfo/{D}000000-24h", region=".eu-central-1"))
print(s3("ecmwf-forecasts", f"{D}/00z/ifs/0p1/", region=".eu-central-1"))
print("## ICON-2I", ls("https://meteohub.agenziaitaliameteo.it/nwp/")[:20])
for u in ("https://meteohub.agenziaitaliameteo.it/api/datasets", "https://meteohub.mistralportal.it/api/datasets", "https://meteohub.agenziaitaliameteo.it/api/datasets/ICON_2I_SURFACE_PRESSURE_LEVELS/opendata", "https://meteohub.agenziaitaliameteo.it/nwp/ICON-2I_SURFACE_PRESSURE_LEVELS/"):
    try: b = get(u); print(u, len(b), b[:1500].decode("utf-8", "replace"))
    except Exception as e: print(u, repr(e)[:150])
