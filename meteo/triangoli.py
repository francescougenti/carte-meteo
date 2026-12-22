"""Dalla griglia a triangoli di ICON alla griglia regolare delle carte.

Dal dicembre 2026 il servizio meteo tedesco (DWD) pubblica ICON-EU, ICON e AICON solo sulla griglia originale
del modello: un elenco di valori al centro di triangoli di 6-13 km. Le coordinate dei centri sono due campi
come gli altri (CLAT e CLON). Qui si calcolano una volta per tutte, per ogni punto della griglia regolare, i tre
centri che lo circondano e i loro pesi; poi ogni campo si riporta con una sola media pesata.
"""
import os
import tempfile
import threading

import numpy as np

# numero della griglia ICON (chiave GRIB numberOfGridUsed) -> griglia regolare: lat minima e massima, lon minima e massima, passo
TARGETS = {
    62: (29.5, 66.0, -25.25, 48.0, 0.0625),  # ICON-EU: quanto serve alle carte di Italia ed Europa occidentale
}
_cache, _lock = {}, threading.Lock()
_coords = {}  # numero della griglia -> funzione che ne scarica i centri


def register(number, fetch):
    """`fetch()` restituisce i messaggi GRIB di CLAT e CLON della griglia `number`."""
    _coords[number] = fetch


def axes(number):
    la0, la1, lo0, lo1, d = TARGETS[number]
    return (np.round(np.arange(la0, la1 + d / 2, d), 5).astype(np.float32),
            np.round(np.arange(lo0, lo1 + d / 2, d), 5).astype(np.float32))


def weights(clat, clon, lats, lons):
    """(indici[n, 3], pesi[n, 3]) per ogni punto della griglia regolare; indice -1 fuori dall'area del modello."""
    from scipy.spatial import Delaunay, cKDTree

    margin = 0.5
    box = ((clat >= lats[0] - margin) & (clat <= lats[-1] + margin) & (clon >= lons[0] - margin) & (clon <= lons[-1] + margin))
    use = np.nonzero(box)[0]
    k = np.cos(np.radians(0.5 * float(lats[0] + lats[-1])))  # i gradi di longitudine valgono meno: triangoli meno schiacciati
    src = np.column_stack([clon[use] * k, clat[use]])
    tri = Delaunay(src)
    LO, LA = np.meshgrid(lons.astype(float) * k, lats.astype(float))
    pts = np.column_stack([LO.ravel(), LA.ravel()])
    s = tri.find_simplex(pts)
    T = tri.transform[s]
    b = np.einsum("nij,nj->ni", T[:, :2], pts - T[:, 2])
    w = np.column_stack([b, 1 - b.sum(axis=1)])
    idx = use[tri.simplices[s]]
    # sul bordo la triangolazione unisce centri lontani: lì il modello non c'è
    step = np.median(cKDTree(src).query(src[:: max(1, len(src) // 5000)], k=2)[0][:, 1])
    far = np.abs(src[tri.simplices[s]] - pts[:, None, :]).max(axis=(1, 2)) > 6 * step
    bad = (s < 0) | far | ~np.isfinite(w).all(axis=1)
    idx[bad] = -1
    w[bad] = 0
    return idx.astype(np.int32), np.clip(w, 0, 1).astype(np.float32)


def _load(number, uuid):
    folder = os.path.join(tempfile.gettempdir(), "ventaglio-griglie")
    path = os.path.join(folder, f"{number}-{uuid}.npz")  # uuid: se DWD cambia la griglia i pesi si rifanno
    if os.path.exists(path):
        try:
            with np.load(path) as z:
                return z["idx"], z["w"]
        except Exception:
            pass
    clat, clon = _coords[number]()
    lats, lons = axes(number)
    idx, w = weights(np.asarray(clat, float), (np.asarray(clon, float) + 180) % 360 - 180, lats, lons)
    os.makedirs(folder, exist_ok=True)
    tmp = f"{path}.{os.getpid()}.npz"
    np.savez(tmp, idx=idx, w=w)
    os.replace(tmp, path)
    return idx, w


def regrid(vals, number, uuid):
    """(lats, lons, valori[nlat, nlon]) di un campo sulla griglia a triangoli `number`."""
    if number not in TARGETS or number not in _coords:
        raise ValueError(f"griglia ICON n. {number} sconosciuta: va aggiunta in meteo/triangoli.py")
    key = (number, uuid)
    with _lock:
        if key not in _cache:
            _cache[key] = _load(number, uuid)
    idx, w = _cache[key]
    lats, lons = axes(number)
    out = np.einsum("ij,ij->i", vals[idx], w).astype(np.float32)
    out[idx[:, 0] < 0] = np.nan
    return lats, lons, out.reshape(len(lats), len(lons))
