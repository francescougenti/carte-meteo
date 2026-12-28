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
PAGES = ["#citta", "#luoghi", "#citta/ostuni", "#citta/venezia", "#citta/brindisi", "#citta/pinzolo/madonna-di-campiglio", "#giorni/ostuni", "#dati/ostuni",
         "#allerta/brindisi", "#neve/pinzolo/madonna-di-campiglio", "#condividi/ostuni", "#radar", "#radar/ostuni", "#centraline/ostuni", "#neve", "#come-funziona",
         "#ia-contro-fisica", "#carte/gfs/italia/t2m/24", "#carte/gfs/europa/t2m/24", "#confronto/italia/t2m/24", "#ensemble/gefs/europa/spaghetti/24", "#localita/ostuni", "#verifica"]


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

    def page(self, hash_="", device=PHONE, sw=False, slow=False):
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
        if slow:  # rete da telefono: i salti della pagina si vedono solo se i pezzi arrivano uno alla volta
            ctx.new_cdp_session(p).send("Network.emulateNetworkConditions", dict(offline=False, latency=120, downloadThroughput=400000, uploadThroughput=100000))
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
                p.wait_for_function("(n) => document.querySelector('#vista h1')?.textContent.includes(n)", arg=first)

    def test_ricerca_senza_risultati(self):
        p = self.page("#citta")
        self.assertRegex(self.search(p, "qwertyuiop").first.inner_text(), "Ness")

    # ---------- comune e località ----------
    def test_comune_di_mare(self):
        p = self.page("#citta/ostuni")
        t = p.inner_text("#vista")
        for word in ("Ostuni", "Massima", "Tutti i dati"):
            self.assertIn(word, t)
        self.assertNotIn("Neve e piste", t)
        p.locator("#vista a", has_text="Tutti i dati").click()
        p.wait_for_function("location.hash === '#dati/ostuni'")
        p.wait_for_function("document.querySelector('#vista').innerText.includes('Centraline vicine')")
        t = p.inner_text("#vista")
        for word in ("Mare", "Vento", "Alba"):
            self.assertIn(word, t)
        p.locator("button.stc", has_text="Ostuni Prova").click()
        p.wait_for_selector("dialog[open]")
        self.assertIn("12,3°", p.inner_text("dialog[open]"))

    def test_localita_di_montagna(self):
        p = self.page("#citta/pinzolo/madonna-di-campiglio")
        p.locator("#vista a", has_text="Neve e piste").click()
        p.wait_for_function("location.hash.startsWith('#neve/')")
        p.wait_for_function("document.querySelector('#vista').innerText.includes('In cima')")
        t = p.inner_text("#vista")
        for word in ("Madonna di", "107 cm", "A valle", "52 cm", "17 su 21", "34 su 41", "Pericolo valanghe"):
            self.assertIn(word, t)

    def test_giorni_e_carta_della_pioggia(self):
        """Dai giorni si apre il dettaglio; la carta "dove piove" c'è solo nei giorni di pioggia."""
        p = self.page("#giorni/ostuni")
        giorni = p.evaluate("Citta.previsione('ostuni').then((r) => (r.data || r).giorni.map((d) => [d.data, d.pioggia ? d.pioggia.p : 0]).filter(([d]) => d >= Citta.h.romeDate()))")
        self.assertGreaterEqual(len(giorni), 9)  # poco dopo mezzanotte i dati di prova cominciano da ieri
        self.assertEqual(p.locator('#vista a[href^="#giorno/"]').count(), len(giorni))
        asciutto, bagnato = [next((d for d, q in giorni[:6] if cond(q)), None) for cond in (lambda q: q < 10, lambda q: q >= 60)]
        for iso, attesa in ((bagnato, 1), (asciutto, 0)):
            if iso:
                q = self.page(f"#giorno/{iso}/ostuni")
                q.wait_for_timeout(900)
                self.assertEqual(q.locator(".cp-zoom").count(), attesa, iso)
                self.assertEqual(self.errors, [])

    def test_allerta(self):
        """La fascia in cima a Oggi c'è solo dove c'è l'allerta e porta alla carta delle zone."""
        p = self.page("#citta/brindisi")
        fascia = p.locator('#vista a[href="#allerta/brindisi"]')
        self.assertIn("Allerta arancione", fascia.inner_text())
        fascia.click()
        p.wait_for_function("document.querySelector('#vista').innerText.includes('Cosa fare')")
        self.assertIn("Zona di prova", p.inner_text("#vista"))
        self.assertEqual(self.page("#citta/milano").locator('#vista a[href^="#allerta"]').count(), 0)

    def test_nessuna_allerta(self):
        """Dove non c'è allerta la pagina lo dice e mostra comunque la carta."""
        p = self.page("#allerta/milano")
        p.wait_for_function("document.querySelector('#vista h1')")
        self.assertIn("Nessuna", p.inner_text("#vista h1"))
        self.assertEqual(self.errors, [])

    def test_neve_e_piste(self):
        """L'elenco dei comprensori: prima gli aperti, poi tutti; toccandone uno si apre proprio quello."""
        p = self.page("#neve")
        p.wait_for_selector(".sk-lista a")
        aperti = p.locator(".sk-lista a").count()
        p.locator('[data-tutti="1"]').click()
        self.assertGreaterEqual(p.locator(".sk-lista a").count(), aperti)
        riga = p.locator(".sk-lista a").first
        nome = riga.locator("b").inner_text()
        riga.click()
        p.wait_for_selector(".n-monte h1")
        self.assertEqual(p.inner_text(".n-monte h1"), nome)
        self.assertEqual(self.errors, [])

    def test_come_funziona(self):
        p = self.page("#come-funziona/fonti")
        p.wait_for_selector("#cf-fonti[open]")
        self.assertIn("GeoNames", p.inner_text("#cf-fonti"))
        self.assertGreaterEqual(p.locator(".info details").count(), 8)

    def test_oggi_scritte_libere(self):
        """Sole, nuvole e pioggia non passano mai sopra o sotto le scritte e i pulsanti di Oggi."""
        for id in ("ostuni", "brindisi", "milano"):
            p = self.page(f"#citta/{id}")
            p.wait_for_selector(".s-nubi path")
            p.wait_for_timeout(400)
            urti = p.evaluate("""() => {
              const vis = (e) => +(e.getAttribute("fill-opacity") ?? e.getAttribute("stroke-opacity") ?? 1) > 0.05;
              const A = [...document.querySelectorAll(".s-sole,.s-nubi path,.s-acqua")].filter(vis).map((e) => e.getBoundingClientRect());
              const T = [...document.querySelectorAll(".o-frase,.o-azioni a,.o-estremi")].map((e) => e.getBoundingClientRect());
              return T.flatMap((t) => A.filter((a) => a.left < t.right && a.right > t.left && a.top < t.bottom - 1 && a.bottom > t.top).map((a) => [t.bottom, a.top])); }""")
            self.assertEqual(urti, [], id)

    def test_condividi(self):
        p = self.page("#condividi/ostuni")
        p.wait_for_function("() => { const c = document.querySelector('#vista canvas'); return c && c.width === 1080 && c.height === 1920; }")
        with p.expect_download() as d:
            p.locator("#vista button", has_text="Salva").first.click()
        self.assertRegex(d.value.suggested_filename, r"\.(png|jpg)$")
        p.locator("#vista button", has_text="Post").click()
        p.wait_for_function("document.querySelector('#vista canvas').height === 1440")
        self.assertEqual(self.errors, [])

    def test_i_tuoi_luoghi(self):
        p = self.page("#luoghi")
        rows = self.search(p, "venezia")
        rows.first.click()
        p.wait_for_function("location.hash === '#citta/venezia' && document.querySelector('#vista h1')?.textContent.includes('Venezia')")
        p.goto(self.url + "#luoghi")
        p.wait_for_function("document.querySelector('#vista').innerText.includes('Venezia')")
        p.locator("#vista .stella").first.click()
        self.assertIn("Venezia", p.evaluate("localStorage.getItem('ventaglio.preferiti')"))

    def test_link_di_un_paese_e_leggero(self):
        """Aprire un comune o una frazione non deve scaricare gli elenchi interi, che servono solo alla ricerca."""
        for h, name in (("#citta/pinzolo/madonna-di-campiglio", "Madonna di Campiglio"), ("#citta/ponte-di-legno", "Ponte di Legno")):
            p = self.page(h)
            self.assertIn(name, p.inner_text("#vista h1"))
            got = p.evaluate("performance.getEntriesByType('resource').map((e) => e.name)")
            self.assertFalse([u for u in got if "comuni.json" in u or "localita.json" in u])

    def test_windy_non_si_apre(self):
        """Richiesta di Francesco: dal sito non si finisce mai su windy.com."""
        for h in ("#citta/ostuni", "#dati/ostuni", "#come-funziona", "#radar"):
            self.assertEqual(self.page(h).locator('a[href*="windy.com"]').count(), 0)

    # ---------- radar ----------
    def test_radar_ora_vecchia(self):
        """Il servizio risponde con una copia di due settimane fa: la pagina usa l'ora di adesso, a meno che il radar sia fermo davvero."""
        for fermo in (False, True):
            p = self.page("#giorni/ostuni")
            p.wait_for_selector(".nastro")
            ora = p.evaluate("Date.now()")
            p.context.route("**/findLastProductByType**", lambda r: r.fulfill(json=dict(lastProducts=[dict(productType="SRI", time=ora - 14 * 864e5)]), headers={"Access-Control-Allow-Origin": "*"}))
            if fermo:
                p.context.route("**/data/stato.json**", lambda r: r.fulfill(json=dict(fonti=[dict(id="radar", ultimo="2026-01-05T03:00:00Z")])))
            p.evaluate("location.hash = '#radar/ostuni'")
            p.wait_for_function("/\\d/.test(document.querySelector('#rTime')?.textContent || '')")
            testo = p.inner_text("#rTime")
            self.assertEqual("fermo" in testo, fermo, testo)
            self.assertEqual(self.errors, [])

    def test_radar_e_centraline(self):
        p = self.page("#radar/ostuni", DESK)
        p.wait_for_selector("#rPlay")
        p.locator("#vista a, #vista button", has_text="Centraline").first.click()
        p.wait_for_function("location.hash === '#centraline/ostuni'")
        p.wait_for_selector(".leaflet-stations-pane canvas")
        self.assertLess(p.evaluate("document.querySelectorAll('*').length"), 700)  # le centraline stanno su una tela sola
        box = p.locator("#rMap").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        for dx in range(0, 60, 4):  # la centralina di prova è appena a destra del centro
            p.mouse.click(x + dx, y)
            if "Ostuni Prova" in p.inner_text("#rDati"):
                break
        self.assertIn("Ostuni Prova", p.inner_text("#rDati"))
        self.assertIn("12,3°", p.inner_text("#rDati"))

    # ---------- appassionati ----------
    DISEGNATA = "() => document.querySelectorAll('#cMappa svg path').length > 4"

    def test_carte(self):
        p = self.page("#carte/gfs/italia/t2m/24", DESK)
        p.wait_for_function(self.DISEGNATA)
        self.assertIn("Temperatura a 2 metri", p.inner_text("#lab"))
        self.assertIn("+24 h", p.inner_text("#lab"))
        p.keyboard.press("ArrowRight")
        p.wait_for_function("location.hash === '#carte/gfs/italia/t2m/30'")
        p.click('[data-a="modello"][data-v="ecmwf"]')
        p.wait_for_function("location.hash === '#carte/ecmwf/italia/t2m/30'")
        prima = p.inner_text(".c-letto")
        p.wait_for_function("document.querySelector('.c-modelli [aria-pressed=true]').dataset.v === 'ecmwf' && document.querySelector('#cMira g')")
        box = p.locator("#cMappa").bounding_box()  # il riquadro resta, il disegno si sostituisce
        p.mouse.click(box["x"] + 60, box["y"] + 60)
        self.assertRegex(p.inner_text(".c-letto"), r"\d+,\d N, \d+,\d E")
        self.assertNotEqual(prima, p.inner_text(".c-letto"))
        self.assertEqual(self.errors, [])

    def test_tutte_le_carte(self):
        """Ogni carta si apre dall'elenco e si disegna, in Italia e in Europa."""
        p = self.page("#carte/gfs/europa_ovest/z500/24")
        p.click(".c-nome")
        ids = p.eval_on_selector_all('[data-a="scegli"]', "(L) => L.map((b) => b.dataset.v)")
        self.assertEqual(len(ids), 19)
        for area in ("italia", "europa_ovest"):
            for c in ids[:17]:
                with self.subTest(carta=c, area=area):
                    p.evaluate("(h) => { location.hash = h; }", f"#carte/gfs/{area}/{c}/24")
                    p.wait_for_function("(c) => location.hash.includes(c) && document.querySelector('#cMappa svg')", arg=f"/{area}/{c}/")
                    p.wait_for_function(self.DISEGNATA)
                    self.assertNotIn("NaN", p.inner_html("#cMappa") + p.inner_text(".c-letto"))
        self.assertEqual(self.errors, [])

    def test_carte_immagini(self):
        """Le aree grandi e gli scenari restano immagini."""
        for h, u in (("#carte/gfs/europa/t2m/24", "maps/gfs/europa/t2m/024.webp"), ("#ensemble/gefs/europa/spaghetti/24", "maps/gefs/europa/spaghetti/024.webp")):
            p = self.page(h, DESK)
            p.wait_for_function("(n) => { const i = document.querySelector('#cMappa img'); return i && i.src.includes(n) && i.naturalWidth > 0; }", arg=u)
            self.assertEqual(p.evaluate("location.hash"), h)

    def test_confronto(self):
        p = self.page("#confronto/italia/t850/24")
        p.wait_for_function("document.querySelectorAll('.c-griglia svg').length === 2")
        p.wait_for_function("document.querySelectorAll('.c-tabella td').length >= 2 && /\\d/.test(document.querySelector('.c-tabella td').textContent)")
        p.click('[data-a="ia"][data-v="1"]')
        p.wait_for_function("document.querySelector('.c-diff')")
        self.assertEqual(self.errors, [])

    def test_meteogramma_e_verifica(self):
        p = self.page("#localita/roma")
        p.wait_for_function("document.querySelector('#cScen svg') && document.querySelector('#cConf svg')")
        prima = p.inner_text(".c-ora")
        p.locator("#cScen input").focus()
        p.keyboard.press("ArrowRight")
        self.assertNotEqual(prima, p.inner_text(".c-ora"))
        p.click('[data-a="vista"][data-v="verifica"]')
        p.wait_for_selector(".c-calore td")
        self.assertIn("Errore medio", p.inner_text("#lab"))
        self.assertEqual(self.errors, [])

    def test_link_vecchi(self):
        for vecchio, nuovo in (("#gfs/italia/z500/12", "#carte/gfs/italia/z500/12"), ("#confronto/gfs/ecmwf/italia/t2m/24", "#confronto/italia/t2m/24"),
                               ("#localita/ostuni/gefs", "#localita/ostuni")):
            p = self.page(vecchio, DESK)
            p.wait_for_function("(h) => location.hash === h", arg=nuovo)

    def test_carte_su_un_altro_indirizzo(self):
        """Con maps_base nel manifest le carte si chiedono lì."""
        import json
        path = os.path.join(self.folder, "data", "manifest.json")
        with open(path, encoding="utf-8") as f:
            text = f.read()
        try:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(dict(json.loads(text), maps_base="https://abc123.ventaglio-carte.pages.dev/"), f)
            p = self.page("#carte/gfs/italia/t2m/24", DESK)
            p.wait_for_selector(".c-guasto")
            self.assertTrue(any(re.match(r"https://abc123\.ventaglio-carte\.pages\.dev/maps/gfs/f/italia/t2m/\d+\.json\?r=\d{10}$", u) for u in self.outside), self.outside[:5])
        finally:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)

    # ---------- senza rete ----------
    def test_offline(self):
        p = self.page("#citta/ostuni", sw=True)
        p.evaluate("navigator.serviceWorker.ready")
        p.wait_for_function("navigator.serviceWorker.controller")
        p.reload()  # con il service worker attivo i dati restano in memoria
        p.wait_for_selector("#vista h1")
        p.wait_for_timeout(800)
        p.context.set_offline(True)
        p.reload()
        p.wait_for_function("document.querySelector('#vista h1')?.textContent.includes('Ostuni')")
        self.assertIn("Massima", p.inner_text("#vista"))
        self.assertIn("offline", p.inner_text("#vista"))
        self.assertTrue(p.evaluate("document.fonts.check('16px Archivo')"))

    # ---------- tutte le pagine ----------
    def test_ogni_pagina(self):
        for device, name in ((PHONE, "telefono"), (DESK, "computer")):
            for h in PAGES:
                with self.subTest(pagina=h, su=name):
                    p = self.page(h, device, slow=True)
                    p.wait_for_timeout(700)
                    self.assertEqual(self.errors, [])
                    self.assertLess(p.evaluate("window.__salti"), 0.1, "la pagina salta mentre si carica")
                    self.assertEqual(p.evaluate(NAMELESS), [], "pulsanti o link senza nome")
                    self.assertFalse([u for u in self.outside if "google" in u], "niente richieste a Google")
                    self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth - innerWidth"), 1, "la pagina esce di lato")
                    p.context.close()


if __name__ == "__main__":
    unittest.main()
