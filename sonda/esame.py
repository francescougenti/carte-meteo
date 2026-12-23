"""esame.py cartella|url  : apre ogni pagina con più schermi e temi, e cerca difetti misurabili."""
import sys, os, io, re, json, functools, threading, collections
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
JS = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "esame.js"), encoding="utf-8").read()
class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
dove = sys.argv[1]; vero = dove.startswith("http")
if vero: U = dove
else:
    s = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=dove)); threading.Thread(target=s.serve_forever, daemon=True).start(); U = f"http://localhost:{s.server_port}/"
LUOGHI = {"ventaglio.preferiti": [{"id": "genova", "nome": "Genova"}, {"id": "pinzolo/madonna-di-campiglio", "nome": "Madonna di Campiglio"}, {"id": "napoli", "nome": "Napoli"}], "ventaglio.citta": "ostuni"}
import datetime as dt
g = lambda k: (dt.datetime.now(dt.timezone(dt.timedelta(hours=1))).date() + dt.timedelta(days=k)).isoformat()
PAG = os.environ.get("PAGINE") or f"""#citta/ostuni #citta/napoli #citta/pinzolo/madonna-di-campiglio #citta/milano #citta/genova #giorni/ostuni #giorni/pinzolo/madonna-di-campiglio #giorno/{g(0)}/ostuni #giorno/{g(1)}/ostuni
#giorno/{g(2)}/napoli #giorno/{g(4)}/ostuni #giorno/{g(8)}/milano #dati/ostuni #dati/pinzolo/madonna-di-campiglio #dati/napoli #allerta/napoli #allerta/ostuni #neve/pinzolo/madonna-di-campiglio #neve #luoghi #condividi/ostuni
#condividi/{g(2)}/pinzolo/madonna-di-campiglio #radar/ostuni #centraline/ostuni #radar #come-funziona #ia-contro-fisica #carte/ecmwf/europa_ovest/t850/24 #carte/icon-eu/italia/prec6/24 #carte/gfs/europa/z500/24 #ensemble/ecmwf-ens/europa/spaghetti/24
#confronto/europa_ovest/t2m/24 #localita/ostuni #verifica"""
CONF = [("390", 390, 844, "light"), ("360", 360, 640, "light"), ("320", 320, 568, "light"), ("390 scuro", 390, 844, "dark"), ("820", 820, 1180, "light"), ("1440", 1440, 900, "light")]
if os.environ.get("CONF"): CONF = [c for c in CONF if c[0] in os.environ["CONF"].split(",")]
lum = lambda c: sum(k * (x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4) for k, x in zip((.2126, .7152, .0722), [v / 255 for v in c]))
def contrasto(a, b): a, b = lum(a), lum(b); return (max(a, b) + .05) / (min(a, b) + .05)
R = collections.OrderedDict()
def nota(tipo, chi, che, dove): R.setdefault((tipo, chi, che if tipo in ("ERRORE", "RETE", "CONTRASTO") else ""), [che, []])[1].append(dove)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for nome, w, h, tema in CONF:
        c = b.new_context(viewport=dict(width=w, height=h), device_scale_factor=1, is_mobile=w < 700, has_touch=w < 700, locale="it-IT", timezone_id="Europe/Rome", service_workers="block", color_scheme=tema)
        c.add_init_script("for (const [k,v] of Object.entries(" + json.dumps(LUOGHI) + ")) if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v))")
        if not vero: c.route("**/*", lambda r: r.continue_() if r.request.url.startswith((U, "data:", "blob:")) else r.abort())
        for a in PAG.split():
            p = c.new_page(); qui = f"{a} [{nome}]"
            p.on("pageerror", lambda e: nota("ERRORE", str(e)[:200], "", qui)); p.on("console", lambda m: m.type in ("error", "warning") and "ERR_FAILED" not in m.text and "blocked by Playwright" not in m.text and nota("ERRORE", "console " + m.text[:180], "", qui))
            p.on("response", lambda r: r.status >= 400 and nota("RETE", f"{r.status} {re.sub(r'[?].*', '', r.url)[-90:]}", "", qui)); 
            if vero: p.on("requestfailed", lambda r: "ERR_ABORTED" not in (r.failure or "") and nota("RETE", f"{r.failure} {r.url[:100]}", "", qui))
            try: p.goto(U + a, timeout=45000); p.wait_for_function("!document.body.classList.contains('attesa')", timeout=20000); p.wait_for_timeout(2200 if vero else 1100)
            except Exception as e: nota("ERRORE", "apertura " + str(e)[:120], "", qui); p.close(); continue
            r = p.evaluate(JS)
            for t, chi, che in r["out"]: nota(t, chi, che, qui)
            try:
                im = np.asarray(Image.open(io.BytesIO(p.screenshot(full_page=True))).convert("RGB")).astype(int)
                for t in r["testi"]:
                    m = re.findall(r"[\d.]+", t["col"]); x, y, ww, hh = [int(v) for v in t["r"]]
                    if len(m) < 3 or x < 0 or y < 0: continue
                    q = im[y:y + max(hh, 2), x:x + max(ww, 2)].reshape(-1, 3)
                    if len(q) < 20: continue
                    al = (float(m[3]) if len(m) > 3 else 1) * t["op"]; k = (q // 8) @ np.array([1024, 32, 1]); vv, n = np.unique(k, return_counts=True); fg0 = [float(v) for v in m[:3]]
                    best = None
                    for i in np.argsort(-n)[:3]:
                        bg = q[k == vv[i]].mean(0)
                        if n[i] < .12 * len(q): continue
                        fg = [f * al + z * (1 - al) for f, z in zip(fg0, bg)]; cr = contrasto(fg, bg)
                        if best is None or (np.abs(np.array(fg) - bg).sum() > 60 and best < 1.3): best = cr
                        if cr > 1.3: break
                    lim = 3 if t["fs"] >= 24 or (t["fs"] >= 18.6 and t["fw"] >= 700) else 4.5
                    if best is not None and best < lim: nota("CONTRASTO", f"{t['n']}", f"{best:.1f} «{t['t'][:26]}»", qui)
            except Exception as e: nota("ERRORE", "foto " + str(e)[:100], "", qui)
            if os.environ.get("FOTO"): p.screenshot(path=f"{os.environ['FOTO']}/{re.sub('[^a-z0-9]+', '_', a.lower()).strip('_')}__{nome.replace(' ', '_')}.png", full_page=True)
            p.close()
        c.close()
    b.close()
for t in ("ERRORE", "RETE", "PAROLA", "IMMAGINE", "LARGO", "FUORI", "TAGLIATO", "SOVRAPPOSTI", "CONTRASTO", "DITO", "PICCOLO", "SENZA NOME", "ALT", "H1", "ID DOPPIO"):
    for (tt, chi, _), (che, L) in R.items():
        if tt == t: print(f"{t:11} {chi} | {che} | {len(L)}: {', '.join(L[:3])}")
