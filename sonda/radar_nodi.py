import urllib.request as u,json,time,datetime as dt,socket,hashlib,math
B="https://radar-api.protezionecivile.it/findLastProductByType?type=SRI"
f=lambda ms: dt.datetime.fromtimestamp(ms/1000,dt.timezone.utc).strftime("%m-%d %H:%M")
def chiedi(url,h={}):
    try:
        r=u.urlopen(u.Request(url,headers={"User-Agent":"carte-meteo/1.0",**h}),timeout=20); b=r.read(); d=json.loads(b).get("lastProducts") or []; return [f(x["time"]) for x in d],r.headers.get("Date"),r.headers.get("x-amz-apigw-id"),r.headers.get("akamai-grn")
    except Exception as e: return repr(e)[:120]
try: print("dove",u.urlopen("https://ipinfo.io/json",timeout=10).read().decode().replace("\n"," ")[:200])
except Exception as e: print("dove",e)
print("ora",dt.datetime.now(dt.timezone.utc).strftime("%m-%d %H:%M"),"ip",sorted({a[4][0] for a in socket.getaddrinfo("radar-api.protezionecivile.it",443)}))
print("semplice",chiedi(B)); print("con numero",chiedi(B+"&_=%d"%time.time())); print("no-cache",chiedi(B,{"Cache-Control":"no-cache","Pragma":"no-cache"})); print("semplice 2",chiedi(B))
print("VMI",chiedi(B.replace("SRI","VMI"))); 
for p in ("existsProduct?type=SRI&time=%d"%((int(time.time())//300-3)*300000),): 
    try: print(p,u.urlopen(u.Request("https://radar-api.protezionecivile.it/"+p,headers={"User-Agent":"x"}),timeout=20).read()[:200])
    except Exception as e: print(p,repr(e)[:100])
R=6378137*math.pi
def img(t):
    z,x,y=5,17,11; s=2*R/2**z; b=(-R+x*s,R-(y+1)*s,-R+(x+1)*s,R-y*s); iso=time.strftime("%Y-%m-%dT%H:%M:00.000Z",time.gmtime(t))
    try:
        d=u.urlopen(u.Request("https://radar-geowebcache.protezionecivile.it/service/wms?service=WMS&request=GetMap&layers=radar%3Asri&styles=&format=image%2Fpng&transparent=true&version=1.1.1&tiled=true&time="+iso+"&width=256&height=256&srs=EPSG%3A3857&bbox="+",".join(map(str,b)),headers={"User-Agent":"Mozilla/5.0"}),timeout=40).read(); return iso[11:16],len(d),hashlib.md5(d).hexdigest()[:8]
    except Exception as e: return iso[11:16],repr(e)[:80]
n=int(time.time())//300*300
print("immagini",[img(n-k*300) for k in (0,1,2,3,4,8)])
