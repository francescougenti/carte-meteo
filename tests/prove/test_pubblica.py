"""Carte su Cloudflare: se il caricamento non riesce restano le carte di prima; se niente è cambiato non si ricarica."""
import json
import os
import shutil
import tempfile
import unittest

from meteo import pubblica as P


class Pubblica(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        self.saved = P.online, P.carica, P.controlla, dict(os.environ)
        os.environ.update(CLOUDFLARE_API_TOKEN="finta", CLOUDFLARE_ACCOUNT_ID="0" * 32)
        self.web, self.loads = None, 0
        P.online = lambda site: self.web
        P.controlla = lambda base, folder: None

    def tearDown(self):
        P.online, P.carica, P.controlla, env = self.saved
        os.environ.clear()
        os.environ.update(env)

    def turn(self, run, fail=False):
        pub = os.path.join(self.dir, "public")
        shutil.rmtree(pub, ignore_errors=True)
        os.makedirs(os.path.join(pub, "maps", "gfs"))
        os.makedirs(os.path.join(pub, "data"))
        with open(os.path.join(pub, "maps", "gfs", "a.webp"), "w") as f:
            f.write(run)
        P.scrivi(os.path.join(pub, "data", "manifest.json"), dict(models={"gfs": dict(run=run)}, ensembles={}))

        def load(folder, token):
            self.loads += 1
            if fail:
                raise RuntimeError("guasto finto")
            return f"https://{self.loads}.pages.dev/"
        P.carica = load
        code = P.main(["--public", pub, "--carte", os.path.join(self.dir, "carte")])
        with open(os.path.join(pub, "data", "manifest.json")) as f:
            self.web = json.load(f)
        return code, self.web["models"]["gfs"]["run"], self.web.get("maps_base"), os.path.isdir(os.path.join(pub, "maps"))

    def test_storia(self):
        self.assertEqual(self.turn("A", fail=True), (3, "A", None, True))  # la prima volta: carte ancora nel sito
        self.assertEqual(self.turn("A"), (0, "A", "https://2.pages.dev/", False))
        self.assertEqual(self.turn("A"), (0, "A", "https://2.pages.dev/", False))
        self.assertEqual(self.loads, 2)  # carte uguali: nessun caricamento
        self.assertEqual(self.turn("B", fail=True), (3, "A", "https://2.pages.dev/", False))  # restano quelle di prima
        self.assertEqual(self.turn("B"), (0, "B", "https://4.pages.dev/", False))

    def test_senza_chiave(self):
        os.environ["CLOUDFLARE_API_TOKEN"] = ""
        self.assertEqual(self.turn("A"), (0, "A", None, True))


if __name__ == "__main__":
    unittest.main()
