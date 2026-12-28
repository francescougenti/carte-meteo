import urllib.request as u,re
for s in ("https://ventaglio.app","https://www.ventaglio.app","https://play.google.com/store/search?q=ventaglio%20meteo&c=apps&hl=it&gl=IT","https://play.google.com/store/search?q=ventaglio&c=apps&hl=it&gl=IT","https://itunes.apple.com/search?term=ventaglio&country=it&entity=software&limit=15"):
    try:
        r=u.urlopen(u.Request(s,headers={"User-Agent":"Mozilla/5.0 (Windows NT 10.0) Chrome/126","Accept-Language":"it"}),timeout=25); b=r.read().decode("utf8","ignore")
        print("==",s,r.status,r.geturl(),len(b)); 
        if "play.google" in s: print(sorted(set(re.findall(r'"([^"]*[Vv]entaglio[^"]*)"',b)))[:25]); print(re.findall(r'href="/store/apps/details\?id=([\w.]+)"',b)[:20])
        elif "itunes" in s: print(re.findall(r'"trackName":"([^"]*)"',b))
        else: print(re.findall(r"<title[^>]*>(.*?)</title>",b,re.S)[:2],re.findall(r'<meta[^>]+description[^>]+>',b)[:2],re.sub(r"\s+"," ",re.sub(r"<script.*?</script>|<style.*?</style>|<[^>]+>"," ",b,flags=re.S))[:500])
    except Exception as e: print("==",s,repr(e)[:120])
