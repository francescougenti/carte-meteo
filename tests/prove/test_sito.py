"""Il sito nel browser, come lo usa una persona: ricerca, comune, località, radar, carte, uso offline, salti di pagina.

    python -m unittest tests.prove.test_sito        # crea da sé un sito in miniatura con dati finti
    PROVE_SITO=/tmp/mini python -m unittest ...     # usa quello già creato con tests/prove/dati.py
"""
import functools
import os
import re
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

HERE = os.path.dirname(os.path.abspath(__file__))
PHONE = dict(viewport=dict(width=390, height=800), is_mobile=True, has_touch=True, device_scale_factor=2)
DESK = dict(viewport=dict(width=1280, height=900))
SHIFT = """window.__salti = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__salti += e.value; })
  .observe({ type: 'layout-shift', buffered: true });"""
NAMELESS = """() => [...document.querySelectorAll('a[href],button,select,input')].filter((e) => e.offsetParent && !e.closest('.leaflet-control-attribution'))
  .filter((e) => { const t = [...e.childNodes].map((n) => n.nodeType === 3 ? n.textContent : (n.offsetParent || n.getClientRects?.().length) ? n.textContent : '').join('').trim();
    return !(t || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.title || e.labels?.length || e.placeholder); })
  .map((e) => e.outerHTML.slice(0, 120))"""
PAGES = ["#citta", "#citta/ostuni", "#citta/venezia", "#citta/pinzolo/madonna-di-campiglio", "#radar", "#radar/ostuni", "#neve", "#come-funziona",
         "#ia-contro-fisica", "#carte/gfs/italia/t2m/24", "#confronto/gfs/ecmwf/italia/t2m/24", "#ensemble/gefs/europa/spaghetti/24", "#localita/ostuni/gefs"]


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@unittest.skipIf(sync_playwright is None, "serve playwright")
class Sito(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = os.environ.get("PROVE_SITO")
        if not folder:
            folder = os.path.join(tempfile.mkdtemp(), "sito")
            subprocess.run([sys.executable, os.path.join(HERE, "dati.py"), folder], check=True)
        cls.folder = folder
        cls.srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=folder))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://localhost:{cls.srv.server_port}/"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.srv.shutdown()
        cls.srv.server_close()

<<<<<<< HEAD
    def page(self, hash_="", device=PHONE, sw=False):
=======
    def page(self, hash_="", device=PHONE, sw=False, slow=False):
>>>>>>> origin/main
        ctx = self.browser.new_context(**device, service_workers="allow" if sw else "block", locale="it-IT", timezone_id="Europe/Rome")
        self.addCleanup(ctx.close)
        self.outside, self.errors = [], []

        def route(r):
            if r.request.url.startswith(self.url):
                r.continue_()
            else:
                self.outside.append(r.request.url)
                r.abort()
        ctx.route("**/*", route)
        ctx.add_init_script(SHIFT)
        p = ctx.new_page()
        p.set_default_timeout(15000)
        p.on("pageerror", lambda e: self.errors.append(str(e)))
<<<<<<< HEAD
=======
        if slow:  # rete da telefono: i salti della pagina si vedono solo se i pezzi arrivano uno alla volta
            ctx.new_cdp_session(p).send("Network.emulateNetworkConditions", dict(offline=False, latency=120, downloadThroughput=400000, uploadThroughput=100000))
>>>>>>> origin/main
        p.goto(self.url + hash_)
        p.wait_for_function("!document.body.classList.contains('attesa')")
        return p

    # ---------- ricerca ----------
    def search(self, p, text):
        p.fill(".combo input", text)
        p.wait_for_function("() => { const l = document.querySelector('.combo [role=listbox]'); return l && l.offsetParent && !/Cerco tra/.test(l.textContent) && l.children.length; }")
        return p.locator(".combo [role=listbox] li")

    def test_ricerca(self):
        for text, first, address in (("madonna di campiglio", "Madonna di Campiglio", "#citta/pinzolo/madonna-di-campiglio"),
                                     ("ponte di legno", "Ponte di Legno", "#citta/ponte-di-legno"), ("ostuni", "Ostuni", "#citta/ostuni"),
                                     ("venezia", "Venezia", "#citta/venezia")):
            with self.subTest(text):
                p = self.page("#citta")
                rows = self.search(p, text)
                self.assertIn(first, rows.first.inner_text())
                rows.first.click()
                p.wait_for_function("(h) => location.hash === h", arg=address)
                p.wait_for_function("(n) => document.querySelector('#cityview h1')?.textContent.includes(n)", arg=first)

    def test_ricerca_senza_risultati(self):
        p = self.page("#citta")
        self.assertRegex(self.search(p, "qwertyuiop").first.inner_text(), "Ness")

    # ---------- comune e località ----------
    def test_comune_di_mare(self):
        p = self.page("#citta/ostuni")
        t = p.inner_text("#cityview")
        for word in ("Oggi", "Domani", "Mare", "Centraline vicine"):
            self.assertIn(word, t)
        self.assertNotIn("Neve in cima", t)
        p.locator("button.stc", has_text="Ostuni Prova").click()
        p.wait_for_selector("dialog[open]")
        self.assertIn("12,3°", p.inner_text("dialog[open]"))

    def test_localita_di_montagna(self):
        t = self.page("#citta/pinzolo/madonna-di-campiglio").inner_text("#cityview")
        for word in ("Madonna di Campiglio", "Neve al suolo", "Neve in cima", "107 cm", "17 su 21"):
            self.assertIn(word, t)

<<<<<<< HEAD
=======
    def test_link_di_un_paese_e_leggero(self):
        """Aprire un comune o una frazione non deve scaricare gli elenchi interi, che servono solo alla ricerca."""
        for h, name in (("#citta/pinzolo/madonna-di-campiglio", "Madonna di Campiglio"), ("#citta/ponte-di-legno", "Ponte di Legno")):
            p = self.page(h)
            self.assertIn(name, p.inner_text("#cityview h1"))
            got = p.evaluate("performance.getEntriesByType('resource').map((e) => e.name)")
            self.assertFalse([u for u in got if "comuni.json" in u or "localita.json" in u])

>>>>>>> origin/main
    def test_windy_non_si_apre(self):
        """Richiesta di Francesco: dal sito non si finisce mai su windy.com."""
        for h in ("#citta/ostuni", "#come-funziona", "#radar"):
            self.assertEqual(self.page(h).locator('a[href*="windy.com"]').count(), 0)

    # ---------- radar ----------
    def test_radar_e_centraline(self):
        p = self.page("#radar/ostuni", DESK)
        p.wait_for_selector(".leaflet-stations-pane canvas")
        self.assertLess(p.evaluate("document.querySelectorAll('*').length"), 700)  # le centraline stanno su una tela sola
        p.click("#rPlay")
        box = p.locator("#rMap").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        for dx in range(0, 40, 4):  # la centralina di prova è appena a destra del centro
            p.mouse.click(x + dx, y)
            if p.locator(".st-pop").count():
                break
        self.assertIn("Ostuni Prova", p.inner_text(".st-pop"))
        self.assertIn("12,3°", p.inner_text(".st-pop"))

    # ---------- appassionati ----------
    def test_carte(self):
        p = self.page("#carte/gfs/italia/t2m/24", DESK)
        ok = "(n) => { const i = document.querySelector('.map img'); return i.src.includes(n) && i.complete && i.naturalWidth > 0; }"
        p.wait_for_function(ok, arg="maps/gfs/italia/t2m/024.webp")
        p.click("#next")
        p.wait_for_function(ok, arg="t2m/030.webp")
        self.assertTrue(p.url.endswith("#carte/gfs/italia/t2m/30"))
        p.click(".side button.opt:has-text('ECMWF')")
        p.wait_for_function(ok, arg="maps/ecmwf/italia/t2m/")

    def test_link_vecchi(self):
        p = self.page("#gfs/italia/z500/12", DESK)
        p.wait_for_function("location.hash === '#carte/gfs/italia/z500/12'")

    def test_carte_su_un_altro_indirizzo(self):
        """Con maps_base nel manifest le immagini si chiedono lì."""
        import json
        path = os.path.join(self.folder, "data", "manifest.json")
        with open(path, encoding="utf-8") as f:
            text = f.read()
        try:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(dict(json.loads(text), maps_base="https://abc123.ventaglio-carte.pages.dev/"), f)
            self.page("#carte/gfs/italia/t2m/24", DESK).wait_for_timeout(500)
            self.assertTrue(any(re.match(r"https://abc123\.ventaglio-carte\.pages\.dev/maps/gfs/italia/t2m/024\.webp\?r=\d{10}$", u) for u in self.outside), self.outside[:5])
        finally:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)

    # ---------- senza rete ----------
    def test_offline(self):
        p = self.page("#citta/ostuni", sw=True)
        p.evaluate("navigator.serviceWorker.ready")
        p.wait_for_function("navigator.serviceWorker.controller")
        p.reload()  # con il service worker attivo i dati restano in memoria
        p.wait_for_selector("#cityview h1")
        p.wait_for_timeout(800)
        p.context.set_offline(True)
        p.reload()
        p.wait_for_function("document.querySelector('#cityview h1')?.textContent.includes('Ostuni')")
        self.assertIn("Domani", p.inner_text("#cityview"))
        self.assertTrue(p.evaluate("document.fonts.check('16px Archivo')"))

    # ---------- tutte le pagine ----------
    def test_ogni_pagina(self):
        for device, name in ((PHONE, "telefono"), (DESK, "computer")):
            for h in PAGES:
                with self.subTest(pagina=h, su=name):
<<<<<<< HEAD
                    p = self.page(h, device)
=======
                    p = self.page(h, device, slow=True)
>>>>>>> origin/main
                    p.wait_for_timeout(700)
                    self.assertEqual(self.errors, [])
                    self.assertLess(p.evaluate("window.__salti"), 0.1, "la pagina salta mentre si carica")
                    self.assertEqual(p.evaluate(NAMELESS), [], "pulsanti o link senza nome")
                    self.assertFalse([u for u in self.outside if "google" in u], "niente richieste a Google")
                    self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth - innerWidth"), 1, "la pagina esce di lato")
                    p.context.close()


if __name__ == "__main__":
    unittest.main()
