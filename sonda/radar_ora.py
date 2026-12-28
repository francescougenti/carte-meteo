import urllib.request as u,json,time,datetime as dt,socket,collections
T="https://radar-api.protezionecivile.it/findLastProductByType?type=SRI"
C=collections.Counter()
f=lambda ms: dt.datetime.fromtimestamp(ms/1000,dt.timezone.utc).strftime("%m-%d %H:%M")
print(dt.datetime.now(dt.timezone.utc)); print(sorted({a[4][0] for a in socket.getaddrinfo("radar-api.protezionecivile.it",443)}))
for i in range(40):
    try:
        r=u.urlopen(u.Request(T,headers={"User-Agent":"Mozilla/5.0"}),timeout=20); b=r.read(); d=json.loads(b)["lastProducts"]
        if i<3: print(b[:400],{k:v for k,v in r.headers.items() if k.lower() in("date","age","x-cache","via","server","cache-control","set-cookie")})
        C[tuple(f(x["time"]) for x in d)]+=1
    except Exception as e: C[repr(e)[:90]]+=1
    time.sleep(1.5)
print(C)
for k in ("VMI","TEMP","SRT1"):
    try: print(k,[f(x["time"]) for x in json.loads(u.urlopen(u.Request(T.replace("SRI",k),headers={"User-Agent":"Mozilla/5.0"}),timeout=20).read())["lastProducts"]])
    except Exception as e: print(k,e)
s=json.loads(u.urlopen("https://francescougenti.github.io/carte-meteo/data/stato.json?t=%d"%time.time()).read()); print(s["aggiornato"],[x for x in s["fonti"] if x["id"]=="radar"])
