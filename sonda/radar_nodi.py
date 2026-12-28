import datetime as dt, io, json, math, os, urllib.request
UA="carte-meteo/1.0 (generatore di carte meteo)"
RADAR="https://radar-api.protezionecivile.it/findLastProductByType?type=SRI"
RADAR_IMG="https://radar-geowebcache.protezionecivile.it/service/wms"
now_utc=lambda: dt.datetime.now(dt.timezone.utc)
def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def radar_announced():
    """L'ora dell'ultima immagine secondo il servizio della Protezione Civile."""
    req = urllib.request.Request(RADAR, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        ms = json.load(r)["lastProducts"][0]["time"]
    return dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc)


def radar_image(t):
    """Vero se per quell'ora c'è l'immagine sull'Italia centrale: dove il radar vede c'è sempre un velo, anche senza pioggia;
    un'ora che non esiste dà un'immagine tutta trasparente."""
    from PIL import Image
    z, x, y, r = 5, 17, 11, 6378137 * math.pi
    s = 2 * r / 2 ** z
    box = ",".join(str(v) for v in (-r + x * s, r - (y + 1) * s, -r + (x + 1) * s, r - y * s))
    req = urllib.request.Request(f"{RADAR_IMG}?service=WMS&request=GetMap&layers=radar%3Asri&styles=&format=image%2Fpng&transparent=true"
                                 f"&version=1.1.1&tiled=true&time={t:%Y-%m-%dT%H:%M}:00.000Z&width=256&height=256&srs=EPSG%3A3857&bbox={box}",
                                 headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return Image.open(io.BytesIO(r.read())).convert("RGBA").getextrema()[3][1] > 0


def radar_time(now=None):
    """L'ora dell'ultima immagine del radar. Alcune copie del servizio, soprattutto negli Stati Uniti dove girano gli
    aggiornamenti, restano ferme per giorni e danno un'ora vecchia: in quel caso si guarda se le immagini recenti ci sono."""
    now = now or now_utc()
    said = err = None
    try:
        said = radar_announced()
        if now - said < dt.timedelta(hours=1):
            return iso(said)
    except Exception as e:
        err = e
    last = now.replace(minute=now.minute // 5 * 5, second=0, microsecond=0)
    for m in (10, 15, 20, 30, 45, 60):
        try:
            if radar_image(last - dt.timedelta(minutes=m)):
                return iso(last - dt.timedelta(minutes=m))
        except Exception as e:
            err = e
    if said is None:
        raise err
    return iso(said)



n=now_utc(); print("ora",n.strftime("%m-%d %H:%M"))
try: print("servizio",radar_announced())
except Exception as e: print("servizio",repr(e))
print("immagini",[(m,radar_image(n.replace(minute=n.minute//5*5,second=0,microsecond=0)-dt.timedelta(minutes=m))) for m in (-1440,0,10,30)])
print("risultato",radar_time())
