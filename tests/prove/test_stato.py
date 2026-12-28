"""L'ora del radar: se il servizio risponde con una copia vecchia si guardano le immagini."""
import datetime as dt
import unittest
from unittest import mock

from meteo import stato

NOW = dt.datetime(2026, 12, 28, 8, 47, 20, tzinfo=dt.timezone.utc)
T = lambda *a: dt.datetime(2026, 12, *a, tzinfo=dt.timezone.utc)  # noqa: E731


class OraDelRadar(unittest.TestCase):
    def ora(self, detta, immagini):
        a = mock.Mock(side_effect=detta) if isinstance(detta, Exception) else mock.Mock(return_value=detta)
        with mock.patch.object(stato, "radar_announced", a), mock.patch.object(stato, "radar_image", immagini):
            return stato.radar_time(NOW)

    def test_risposta_giusta(self):
        self.assertEqual(self.ora(T(28, 8, 40), mock.Mock(side_effect=AssertionError)), "2026-12-28T08:40:00Z")

    def test_copia_vecchia(self):
        self.assertEqual(self.ora(T(14, 22, 20), lambda t: t <= T(28, 8, 30)), "2026-12-28T08:30:00Z")

    def test_nessuna_risposta(self):
        self.assertEqual(self.ora(OSError("503"), lambda t: True), "2026-12-28T08:35:00Z")

    def test_radar_fermo_davvero(self):
        self.assertEqual(self.ora(T(27, 3, 0), lambda t: False), "2026-12-27T03:00:00Z")
        with self.assertRaises(OSError):
            self.ora(OSError("503"), mock.Mock(side_effect=OSError("giu")))


if __name__ == "__main__":
    unittest.main()
