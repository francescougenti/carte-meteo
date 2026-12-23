import subprocess,sys,io,json,time,urllib.request,collections,math
subprocess.run([sys.executable,"-m","pip","install","-q","pillow"],stdout=subprocess.DEVNULL)
from PIL import Image
g=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"Mozilla/5.0","Origin":"https://francescougenti.github.io"}),timeout=60)
t=json.load(g("https://radar-api.protezionecivile.it/findLastProductByType?type=SRI"))["lastProducts"][0]["time"]; print(t)
iso=time.strftime("%Y-%m-%dT%H:%M:00.000Z",time.gmtime(t/1000-300))
R=6378137*math.pi
def tile(z,x,y):
    s=2*R/2**z; b=(-R+x*s,R-(y+1)*s,-R+(x+1)*s,R-y*s)
    return "https://radar-geowebcache.protezionecivile.it/service/wms?service=WMS&request=GetMap&layers=radar%3Asri&styles=&format=image%2Fpng&transparent=true&version=1.1.1&tiled=true&time="+iso+"&width=256&height=256&srs=EPSG%3A3857&bbox="+",".join(map(str,b))
C=collections.Counter()
for k,(z,x,y) in enumerate([(6,34,23),(6,34,24),(6,35,24),(6,33,23),(6,34,22),(6,33,22)]):
    r=g(tile(z,x,y)); b=r.read()
    if k==0: print({a:v for a,v in r.headers.items() if a.lower().startswith(("access","vary","server"))})
    i=Image.open(io.BytesIO(b)); print(z,x,y,i.mode,i.size,len(b)); i=i.convert("RGBA"); i.save(f"sonda/dati/radar{k}.png"); C.update(i.getdata())
T=collections.defaultdict(list)
for (R0,G0,B0,A0),n in C.items(): T[(R0//32,G0//32,B0//32)].append((A0,n))
for k,v in sorted(T.items()): print(k,min(a for a,_ in v),max(a for a,_ in v),sum(n for _,n in v))
try:
    r=g("https://radar-geowebcache.protezionecivile.it/service/wms?service=WMS&version=1.1.1&request=GetCapabilities"); s=r.read().decode("utf8","ignore"); import re; print(re.findall(r"<Name>([^<]*sri[^<]*)</Name>",s)[:20]); print(re.findall(r"<Style>.*?</Style>",s,re.S)[:5])
except Exception as e: print("cap",e)
