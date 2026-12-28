import urllib.request as u,json,time,datetime as dt,socket,collections,sys,ssl,http.client
H="radar-api.protezionecivile.it"; P="/findLastProductByType?type=SRI"
f=lambda ms: dt.datetime.fromtimestamp(ms/1000,dt.timezone.utc).strftime("%m-%d %H:%M")
C=collections.Counter(); es={}
UA={"Ventaglio":None}
from importlib import import_module
def giro(ua,n,pausa,ims=""):
    for i in range(n):
        try:
            r=u.urlopen(u.Request("https://"+H+P+ims,headers={"User-Agent":ua}),timeout=20); d=json.loads(r.read())["lastProducts"]; ip=r.fp.raw._sock.getpeername()[0] if hasattr(r.fp,"raw") else "?"
            k=(ua[:12],ip,tuple(f(x["time"]) for x in d)); C[k]+=1
        except Exception as e: C[(ua[:12],repr(e)[:80])]+=1
        time.sleep(pausa)
print(dt.datetime.now(dt.timezone.utc))
import re
src=open("sonda/ua.txt").read().strip()
for g in range(12):
    giro(src,6,.3); giro("Mozilla/5.0",3,.3); time.sleep(20)
for k,v in sorted(C.items(),key=str): print(v,k)
