import urllib.request as u,urllib.error as ue,json,socket,time
def whois(srv,q):
    try:
        s=socket.create_connection((srv,43),timeout=15); s.sendall((q+"\r\n").encode()); b=b""
        while True:
            c=s.recv(4096)
            if not c: break
            b+=c
        return b.decode("utf8","ignore")
    except Exception as e: return "ERR "+repr(e)[:80]
def rdap(url):
    try:
        d=json.loads(u.urlopen(u.Request(url,headers={"User-Agent":"Mozilla/5.0","Accept":"application/rdap+json"}),timeout=20).read()); return "OCCUPATO "+str([(e["eventAction"],e["eventDate"][:10]) for e in d.get("events",[]) if e["eventAction"] in("registration","expiration")])
    except ue.HTTPError as e: return "libero (404)" if e.code==404 else f"? HTTP {e.code}"
    except Exception as e: return "? "+repr(e)[:80]
N=["ventaglio","ventagliometeo","meteoventaglio","ventaglioapp","ilventaglio","ventaglio-meteo"]
for n in N:
    w=whois("whois.nic.it",n+".it"); st=[l.strip() for l in w.splitlines() if l.lower().startswith(("status","created","expire","err"))]
    print(n+".it",st[:3] or w[:120].replace("\n"," ")); time.sleep(1)
    print(n+".com",rdap(f"https://rdap.verisign.com/com/v1/domain/{n}.com"))
    print(n+".app",rdap(f"https://pubapi.registry.google/rdap/domain/{n}.app")); time.sleep(.5)
print("controllo google.com",rdap("https://rdap.verisign.com/com/v1/domain/google.com")); print("controllo google.app",rdap("https://pubapi.registry.google/rdap/domain/google.app"))
print("controllo libero.it",whois("whois.nic.it","libero.it")[:150].replace("\n"," "))
