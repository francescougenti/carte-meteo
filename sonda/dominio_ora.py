import socket
for n in ("ventagliometeo.it","ventagliometeo.com"):
    srv="whois.nic.it" if n.endswith(".it") else "whois.verisign-grs.com"
    s=socket.create_connection((srv,43),timeout=15); s.sendall((n+"\r\n").encode()); b=b""
    while True:
        c=s.recv(4096)
        if not c: break
        b+=c
    print(n,[l.strip() for l in b.decode("utf8","ignore").splitlines() if "tatus" in l or "No match" in l or "Creat" in l][:4])
