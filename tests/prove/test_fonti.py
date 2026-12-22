"""Scaricamento: cambio di copia, server lento, corse incomplete, niente passi indietro."""
import datetime as dt
import threading
import time
import unittest
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from meteo import build, sources as S

DATA = bytes(range(256)) * 400


def server(mode):
    class H(BaseHTTPRequestHandler):
        hits = 0

        def log_message(self, *a):
            pass

        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            type(self).hits += 1
            m = mode() if callable(mode) else mode
            if m in (404, 503):
                self.send_error(m)
                return
            a, b = 0, len(DATA) - 1
            if self.headers.get("Range"):
                a, b = (int(x) for x in self.headers["Range"][6:].split("-"))
            body = DATA[a:b + 1]
            if m == "corto":
                body = body[:-10]
            self.send_response(206)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command == "HEAD":
                return
            if m == "lento":
                for k in range(0, len(body), 200):
                    try:
                        self.wfile.write(body[k:k + 200])
                        self.wfile.flush()
                    except OSError:
                        return
                    time.sleep(0.05)
            else:
                self.wfile.write(body)
    s = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{s.server_port}", H


class Copie(unittest.TestCase):
    def setUp(self):
        self.copie, self.sleep = S.COPIE, time.sleep
        S._guasti.clear()

    def tearDown(self):
        S.COPIE = self.copie

    def get(self, *modes, rng=(100, 5099)):
        srv = [server(m) for m in modes]
        S.COPIE = [[u for u, _ in srv]]
        return S.fetch(srv[0][0] + "/a/b.grib2", rng), srv

    def test_server_guasto(self):
        data, srv = self.get(503, "ok")
        self.assertEqual(data, DATA[100:5100])

    def test_pezzo_incompleto(self):
        data, _ = self.get("corto", "ok")
        self.assertEqual(data, DATA[100:5100])

    def test_file_non_ancora_copiato(self):
        data, _ = self.get(404, "ok")
        self.assertEqual(data, DATA[100:5100])

    def test_manca_dappertutto(self):
        with self.assertRaises(urllib.error.HTTPError) as e:
            self.get(404, 404)
        self.assertEqual(e.exception.code, 404)

    def test_server_lentissimo(self):
        old = S.SLOW_AFTER, S.MIN_SPEED
        S.SLOW_AFTER, S.MIN_SPEED = 0.3, 1e6
        real = S.read_all
        S.read_all = lambda r: real(type("R", (), {"read": lambda _, n: r.read(400)})())
        try:
            data, _ = self.get("lento", "ok", rng=(0, 60000))
        finally:
            (S.SLOW_AFTER, S.MIN_SPEED), S.read_all = old, real
        self.assertEqual(data, DATA[:60001])

    def test_chi_sbaglia_va_in_fondo(self):
        srv = [server(503), server("ok")]
        S.COPIE = [[u for u, _ in srv]]
        for _ in range(8):
            S.fetch(srv[0][0] + "/x", (0, 9))
        self.assertEqual(srv[0][1].hits, 3)  # dopo tre errori non lo si chiama più per un po'


class Corse(unittest.TestCase):
    def setUp(self):
        self.now = dt.datetime.now(S.UTC).replace(microsecond=0)
        self.model = S.MODELS["ecmwf"]
        self.run = S.Run(self.model, self.now - dt.timedelta(hours=8), "x")
        self.steps = list(range(0, 241, 6))
        self.old = dict(run=build.iso(self.now - dt.timedelta(hours=14)))

    def check(self, missing, old=None):
        build.check_complete(self.model, self.run, self.steps, set(self.steps) - set(missing), old if old is not None else self.old)

    def test_completa(self):
        self.check([])

    def test_un_buco_lontano_va_bene(self):
        self.check([186])

    def test_un_buco_vicino_no(self):
        with self.assertRaises(build.Incompleta):
            self.check([24])

    def test_meta_corsa_no(self):
        with self.assertRaises(build.Incompleta):
            self.check(range(120, 241, 6))

    def test_senza_niente_di_meglio_si_pubblica(self):
        self.check([24, 30], old={})
        self.check([24, 30], old=dict(run=build.iso(self.now - dt.timedelta(hours=40))))


class Ultima(unittest.TestCase):
    def test_aspetta_la_copia_veloce(self):
        """Se la corsa c'è solo sulla copia lenta la si aspetta, finché non è passato troppo tempo."""
        m, now, exists = S.MODELS["ecmwf"], S.now_utc, S.http_exists
        new = dt.datetime(2026, 12, 22, 0, tzinfo=S.UTC)
        try:
            S.http_exists = lambda u, timeout=30: "20261221" in u or "data.ecmwf.int" in u
            S.now_utc = lambda: new + dt.timedelta(hours=8)
            self.assertLess(m.latest().time, new)
            S.now_utc = lambda: new + dt.timedelta(hours=9)
            self.assertEqual(m.latest().time, new)
        finally:
            S.now_utc, S.http_exists = now, exists


if __name__ == "__main__":
    unittest.main()
