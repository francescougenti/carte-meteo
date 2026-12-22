import json, time, sys, urllib.request, hashlib, difflib
from email.utils import parsedate_to_datetime as P
sys.path.insert(0,".")
from meteo.sources import cycles_back, UA
R={"ecmwf":"https://data.ecmwf.int/forecasts","google":"https://storage.googleapis.com/ecmwf-open-data","aws":"https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com"}
def get(u,r=None,m="GET"):
    h={"User-Agent":UA}
    if r: h["Range"]="bytes=%d-%d"%r
    with urllib.request.urlopen(urllib.request.Request(u,headers=h,method=m),timeout=60) as x: return x.headers,x.read()
print("ritardo di pubblicazione (minuti dopo la corsa) e contenuto")
for t in cycles_back(9):
    d,h=t.strftime("%Y%m%d"),t.strftime("%H")
    for path,stream,kind in(("ifs","oper","fc"),("ifs","scda","fc"),("aifs-single","oper","fc"),("ifs","enfo","ef"),("ifs","wave","fc")):
        last=144 if t.hour in(6,18) and path=="ifs" else 240
        out=[]
        for n,r in R.items():
            u=f"{r}/{d}/{h}z/{path}/0p25/{stream}/{d}{h}0000-{last}h-{stream}-{kind}"
            try:
                hd,b=get(u+".index"); lm=P(hd["Last-Modified"]); out.append("%s %4.0f min %s"%(n,(lm-t).total_seconds()/60,hashlib.md5(b).hexdigest()[:6]))
            except Exception as e: out.append(n+" "+str(e)[:22])
        print("  ",t.strftime("%d %HZ"),path,stream,"|"," | ".join(out),flush=True)
t=[x for x in cycles_back(6) if x.hour in(0,12)][0]; d,h=t.strftime("%Y%m%d"),t.strftime("%H")
u=f"/{d}/{h}z/ifs/0p25/oper/{d}{h}0000-24h-oper-fc"
L=[json.loads(x) for x in get(R["google"]+u+".index")[1].decode().splitlines()][:6]
for e in L:
    r=(e["_offset"],e["_offset"]+e["_length"]-1); print("  pezzo",e["param"],{n:hashlib.md5(get(R[n]+u+".grib2",r)[1]).hexdigest()[:8] for n in("ecmwf","google")})
G={"aws":"https://noaa-gfs-bdp-pds.s3.amazonaws.com","google":"https://storage.googleapis.com/global-forecast-system"}
for t in cycles_back(4)[1:3]:
    d,h=t.strftime("%Y%m%d"),t.strftime("%H"); p=f"/gfs.{d}/{h}/atmos/gfs.t{h}z.pgrb2.0p25.f192"
    a,b=(get(G[k]+p+".idx") for k in G); x,y=a[1].decode().splitlines(),b[1].decode().splitlines()
    print("gfs",t,"righe",len(x),len(y),"differenze",[l for l in difflib.unified_diff(x,y,lineterm="",n=0)][:6], "pubblicati", a[0]["Last-Modified"],"/",b[0]["Last-Modified"])
    print("   file",[get(G[k]+p,m="HEAD")[0]["Content-Length"] for k in G])
