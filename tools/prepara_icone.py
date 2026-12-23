"""Rifà le icone dell'app e l'immagine dei link (og.png) da site/icona.svg e site/logo-scuro.svg: va rilanciato se cambiano
il disegno o i colori del marchio.   python tools/prepara_icone.py   (serve Playwright)"""
import base64
import os
import re

from playwright.sync_api import sync_playwright

S = O = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site")
svg=open(f"{S}/icona.svg",encoding="utf-8").read(); logo=open(f"{S}/logo-scuro.svg",encoding="utf-8").read()
fondo=re.search(r'rx="96" fill="(#\w+)"',svg)[1]
quadra=svg.replace('rx="96"','rx="0"'); masch=quadra.replace('<g transform="translate(0 0) scale(1)">','<g transform="translate(46.08 46.08) scale(.82)">')
grande=svg.replace(re.search(r'<rect width="512" height="512" rx="96"[^>]*/>',svg)[0],"")
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_page()
    def foto(html,w,h,f,vuoto=False):
        c.set_viewport_size(dict(width=w,height=h)); c.set_content(html); c.wait_for_timeout(250); c.screenshot(path=f"{O}/{f}",omit_background=vuoto)
    for f,s,n in (("icona-512.png",svg,512),("icona-192.png",svg,192),("icona-180.png",quadra,180),("icona-maskable-512.png",masch,512)):
        foto(f'<style>body{{margin:0;background:transparent}}svg{{display:block;width:{n}px;height:{n}px}}</style>{s}',n,n,f,True)
    font=base64.b64encode(open(f"{S}/vendor/archivo/archivo-latin.woff2","rb").read()).decode()
    foto(f'''<style>@font-face{{font-family:A;src:url(data:font/woff2;base64,{font});font-weight:400 700;font-stretch:70% 125%}}body{{margin:0;background:{fondo};color:#fff}}body>*{{position:absolute}}
      .l{{left:72px;top:92px}}.l svg{{display:block;width:600px;height:auto}}.v{{left:599.4px;top:19.6px}}.v svg{{display:block;width:620px;height:620px}}p{{margin:0;left:76px;top:330px;font:700 44px/57px A}}</style>
      <div class="v">{grande}</div><div class="l">{logo}</div><p>Il meteo del tuo comune<br>e quanto è sicuro</p>''',1200,630,"og.png")
    b.close()
