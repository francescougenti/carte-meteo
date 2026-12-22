import eccodes as ec
from meteo.sources import MODELS, http_get
m = MODELS["icon-eu"]; run = m.latest(); c = []
for p in ("clat", "clon"):
    h = ec.codes_new_from_message(http_get(m.url(run.root, run.time, 0, p, None))); c.append(ec.codes_get_values(h))
la, lo = c; print("lat", la.min(), la.max(), "lon", lo.min(), lo.max())
for a in range(28, 72, 4):
    s = (la > a) & (la < a + 1); print(a, lo[s].min().round(1), lo[s].max().round(1))
