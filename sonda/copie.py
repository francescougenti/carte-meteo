import json, time, sys, urllib.request, urllib.error, collections
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,".")
from meteo.sources import cycles_back, ECMWF, UA
R={"ecmwf":"https://data.ecmwf.int/forecasts","aws":"https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com","google":"https://storage.googleapis.com/ecmwf-open-data","azure":"https://ai4edataeuwest.blob.core.windows.net/ecmwf"}
G={"aws":"https://noaa-gfs-bdp-pds.s3.amazonaws.com","google":"https://storage.googleapis.com/global-forecast-system","nomads":"https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod"}
E={"aws":"https://noaa-gefs-pds.s3.amazonaws.com","google":"https://storage.googleapis.com/gfs-ensemble-forecast-system","nomads":"https://nomads.ncep.noaa.gov/pub/data/nccf/com/gens/prod"}
def get(u,r=None,t=40):
    h={"User-Agent":UA}
    if r: h["Range"]="bytes=%d-%d"%r
    with urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=t) as x: return x.status,x.read()
def one(u,r):
    t=time.time()
    try: s,b=get(u,r); return (s,len(b),time.time()-t) if len(b)==r[1]-r[0]+1 else ("lung %d"%len(b),0,time.time()-t)
    except urllib.error.HTTPError as e: return (e.code,0,time.time()-t)
    except Exception as e: return (type(e).__name__,0,time.time()-t)
def prova(nome,u,chunks,th):
    t=time.time()
    with ThreadPoolExecutor(th) as ex: res=list(ex.map(lambda c:one(u,c),chunks))
    dt=time.time()-t; ok=sum(x[1] for x in res)
    print("   %-8s %6.1f MB/s  %5.1f s  esiti %s  max pezzo %.1f s"%(nome,ok/1e6/dt,dt,dict(collections.Counter(str(x[0]) for x in res)),max(x[2] for x in res)),flush=True)
m=ECMWF()
for path,stream,kind,th,lim in(("ifs","oper","fc",8,30),("aifs-single","oper","fc",8,30),("ifs","enfo","ef",16,160)):
    print("##",path,stream)
    for t in cycles_back(6):
        if t.hour not in(0,12): continue
        d,h=t.strftime("%Y%m%d"),t.strftime("%H"); p=f"/{d}/{h}z/{path}/0p25/{stream}/{d}{h}0000-24h-{stream}-{kind}"
        idx={}
        for n,r in R.items():
            t0=time.time()
            try: s,b=get(r+p+".index"); idx[n]=b; e="ok"
            except Exception as x: e=str(x)[:50]
            try: get((r+p+".index").replace("-24h-","-240h-"),(0,0)); f="si"
            except Exception as x: f=str(x)[:30]
            print("  corsa",t.strftime("%d/%m %HZ"),n,e,"%.1f s"%(time.time()-t0),"| +240h:",f)
        if not idx: continue
        L=[json.loads(x) for x in next(iter(idx.values())).decode().splitlines() if x.strip()]
        want=[e for e in L if (e["param"],e.get("levelist")) in {("gh","500"),("t","850"),("msl",None),("2t",None),("tp",None),("t","500"),("gh","1000"),("u","250"),("v","250"),("10u",None),("10v",None),("tcc",None),("r","700"),("gh","850"),("t","700")} and e.get("type")!="cf"][:lim]
        ch=[(int(e["_offset"]),int(e["_offset"])+int(e["_length"])-1) for e in want]; print("  pezzi",len(ch),"%.1f MB"%(sum(b-a+1 for a,b in ch)/1e6))
        for giro in(1,2):
            for n in idx: prova(n,R[n]+p+".grib2",ch,th)
        break
print("## GFS e GEFS")
for t in cycles_back(4):
    d,h=t.strftime("%Y%m%d"),t.strftime("%H")
    for nome,S,p in(("gfs",G,f"/gfs.{d}/{h}/atmos/gfs.t{h}z.pgrb2.0p25.f192.idx"),("gefs",E,f"/gefs.{d}/{h}/atmos/pgrb2ap5/gep30.t{h}z.pgrb2a.0p50.f240.idx")):
        for n,r in S.items():
            t0=time.time()
            try: s,b=get(r+p); e="ok %d"%len(b)
            except Exception as x: e=str(x)[:40]
            print("  ",nome,t.strftime("%d/%m %HZ"),n,e,"%.1f s"%(time.time()-t0))
