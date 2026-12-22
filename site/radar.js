/* Ventaglio – radar della pioggia.
   Immagini: rete radar nazionale del Dipartimento della Protezione Civile (prodotto SRI, intensità di pioggia
   al suolo, ogni 5 minuti), servite a tessere WMS. Mappa di base: OpenStreetMap e CARTO.
   Leaflet si carica solo quando si apre il radar. */
(() => {
"use strict";
const WMS = "https://radar-geowebcache.protezionecivile.it/service/wms";
const API = "https://radar-api.protezionecivile.it/findLastProductByType?type=SRI";
const STEP = 10;     // minuti tra un fotogramma e l'altro
const FRAMES = 7;    // l'ultima ora
const ITALY = [[35.2, 6.4], [47.3, 18.8]];
// chiave gratuita delle mappe di base CARTO: non è segreta, viaggia in ogni richiesta delle tessere
const CARTO_KEY = "cb1_58fj_1_e56dc7afe972afe08278e75f";
const R = { map: null, layers: [], times: [], k: 0, timer: null, poll: null, root: null, place: null, base: null, labels: null, obs: null };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fTime = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
const isoMin = (t) => new Date(t).toISOString().slice(0, 16) + ":00.000Z";
const dark = () => (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark"
  : matchMedia("(prefers-color-scheme: dark)").matches);
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (!R.loading) {
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "vendor/leaflet/leaflet.css";
    document.head.append(css);
    R.loading = new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = "vendor/leaflet/leaflet.js"; s.onload = ok; s.onerror = () => { R.loading = null; ko(new Error("leaflet")); };
      document.head.append(s);
    });
  }
  return R.loading;
}

/** Ora dell'ultima immagine pubblicata; se il servizio non risponde, circa dieci minuti fa. */
async function latest() {
  try {
    const r = await fetch(API, { cache: "no-store" });
    const t = Number((await r.json()).lastProducts?.[0]?.time);
    if (t > 0) return t;
  } catch (e) { /* si stima */ }
  const now = Date.now();
  return now - (now % 3e5) - 10 * 6e4;
}

function page(place) {
  return `<section class="radar">
    <div class="r-head">
      <div><h1>Radar</h1><p>Dove piove adesso, con l'ultima ora animata.</p></div>
      ${place ? `<a class="r-back" href="#citta/${esc(place.id)}">Torna a ${esc(place.nome)}</a>` : ""}
    </div>
    <div class="r-wrap">
      <div class="r-map" id="rMap" role="img" aria-label="Mappa del radar della pioggia"></div>
      <p class="r-msg" id="rMsg" hidden></p>
    </div>
    <div class="rd-bar">
      <button type="button" class="r-play" id="rPlay" aria-label="Ferma l'animazione">${PAUSE}</button>
      <input type="range" id="rSlide" min="0" max="${FRAMES - 1}" value="${FRAMES - 1}" step="1" aria-label="Momento del radar">
      <output id="rTime" class="r-time" for="rSlide">–</output>
    </div>
    <div class="r-legend" aria-label="Intensità della pioggia">
      <span>debole</span><i></i><span>molto forte</span>
    </div>
    <div class="r-st" id="rStBox" hidden>
      <label><input type="checkbox" id="rSt"> Centraline meteo sulla mappa</label>
      <p class="r-src" id="rStNote"></p>
    </div>
    <p class="r-src">Intensità della pioggia al suolo stimata dalla rete radar nazionale, un'immagine ogni 5 minuti.
      Fonte: <a href="https://radar.protezionecivile.it/" target="_blank" rel="noopener">Dipartimento della Protezione Civile</a>, licenza CC BY 4.0.
      Il radar può vedere echi che non sono pioggia, soprattutto vicino ai monti.</p>
  </section>`;
}
const PLAY = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 2v12l10-6z"/></svg>`;
const PAUSE = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 2h3v12h-3zM9.5 2h3v12h-3z"/></svg>`;

// distanza in km tra due punti
function kmTo(a, b) {
  const r = Math.PI / 180, la = (b.lat - a.lat) * r, lo = (b.lon - a.lon) * r;
  const h = Math.sin(la / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(lo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
// Le centraline sono quasi mille: si disegnano tutte su una sola tela invece che con un elemento a testa.
// Da lontano sono puntini, da vicino il simbolo intero (palo con anemometro e capannina); i dati si leggono toccandole.
const SYMBOL = { lines: "M12 6v14.5M8 20.5h8M5 6h14", fills: "M7.1 6a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0zM21.5 6a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0zM8.3 10.3h7.4v5.8h-7.4z" };
const stationSize = (z) => (z <= 6 ? 9 : z === 7 ? 17 : z === 8 ? 21 : 25);
function stationClass() {
  if (R.Station) return R.Station;
  const lines = new Path2D(SYMBOL.lines), fills = new Path2D(SYMBOL.fills);
  R.Station = L.CircleMarker.extend({
    _project() { this._radius = stationSize(this._map.getZoom()) / 2; L.CircleMarker.prototype._project.call(this); },
    _updatePath() {
      const rd = this._renderer;
      if (!rd._drawing || this._empty()) return;
      const c = rd._ctx, p = this._point, r = this._radius, k = (r * 2 * 0.78) / 24, col = R.stColors, ink = this.hot ? col.hot : col.ink;
      c.save();
      c.translate(p.x, p.y);
      c.beginPath(); c.arc(0, 0, r - 0.75, 0, 2 * Math.PI);
      c.fillStyle = col.panel; c.fill();
      c.lineWidth = 1.5; c.strokeStyle = ink; c.stroke();
      if (r > 6) {
        c.scale(k, k); c.translate(-12, -12.6);
        c.lineWidth = 2.2; c.lineCap = "round"; c.stroke(lines);
        c.fillStyle = ink; c.fill(fills);
      }
      c.restore();
    },
  });
  return R.Station;
}

function baseLayers() {
  const style = dark() ? "dark" : "light";
  const attribution = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, © <a href="https://carto.com/attributions">CARTO</a>';
  if (R.base) { R.base.remove(); R.labels.remove(); }
  const url = (layer) => `https://basemaps.cartocdn.com/rastertiles/${style}_${layer}/{z}/{x}/{y}.png?key=${CARTO_KEY}`;
  R.base = L.tileLayer(url("nolabels"), { maxZoom: 19, attribution }).addTo(R.map);
  R.labels = L.tileLayer(url("only_labels"), { maxZoom: 19, pane: "labels" }).addTo(R.map);
}

function show(k) {
  R.k = k;
  R.layers.forEach((l, i) => l.setOpacity(i === k ? 0.82 : 0));
  const slide = R.root.querySelector("#rSlide"), out = R.root.querySelector("#rTime");
  if (!slide) return;
  slide.value = k;
  const t = R.times[k];
  const ago = Math.round((Date.now() - t) / 6e4);
  out.innerHTML = `<b>${fTime.format(new Date(t))}</b> <span>${ago <= 1 ? "adesso" : ago < 60 ? `${ago} min fa` : `${Math.floor(ago / 60)} h ${ago % 60} min fa`}</span>`;
}
function stop() {
  clearTimeout(R.timer); R.timer = null;
  const b = R.root && R.root.querySelector("#rPlay");
  if (b) { b.innerHTML = PLAY; b.setAttribute("aria-label", "Avvia l'animazione"); }
}
function play() {
  stop();
  const b = R.root.querySelector("#rPlay");
  b.innerHTML = PAUSE; b.setAttribute("aria-label", "Ferma l'animazione");
  const tick = () => {
    const next = R.k >= FRAMES - 1 ? 0 : R.k + 1;
    show(next);
    R.timer = setTimeout(tick, next === FRAMES - 1 ? 1800 : 650);
  };
  R.timer = setTimeout(tick, R.k === FRAMES - 1 ? 1200 : 650);
}

async function frames() {
  const t = await latest();
  if (!R.map) return;
  // l'immagine più recente compare sulle tessere qualche minuto dopo l'annuncio: si parte da quella prima
  const last = t - 5 * 6e4;
  if (R.times.length && R.times[FRAMES - 1] === last) return;
  R.times = Array.from({ length: FRAMES }, (_, i) => last - (FRAMES - 1 - i) * STEP * 6e4);
  const old = R.layers;
  R.layers = R.times.map((tt) => L.tileLayer.wms(WMS, {
    layers: "radar:sri", styles: "", format: "image/png", transparent: true, version: "1.1.1", tiled: true, time: isoMin(tt),
    pane: "radar", opacity: 0, maxNativeZoom: 10, maxZoom: 12, bounds: [[34, 4.5], [48.5, 21]],
    attribution: 'Radar: <a href="https://radar.protezionecivile.it/">Protezione Civile</a>',
  }).addTo(R.map));
  old.forEach((l) => l.remove());
  show(FRAMES - 1);
}

window.Radar = {
  async open(root, place) {
    this.close();
    R.root = root;
    R.place = place;
    root.innerHTML = page(place);
    document.title = "Radar della pioggia – Ventaglio";
    const msg = root.querySelector("#rMsg");
    try { await loadLeaflet(); }
    catch (e) { msg.hidden = false; msg.textContent = "Il radar non si è caricato. Controlla la connessione e riprova."; return; }
    if (R.root !== root || !root.querySelector("#rMap")) return;
    R.map = L.map("rMap", { minZoom: 5, maxZoom: 12, maxBounds: [[31, -1], [52, 27]], zoomSnap: 1, worldCopyJump: false });
    R.map.attributionControl.setPrefix(false);
    R.map.createPane("radar").style.zIndex = 350;
    const lp = R.map.createPane("labels");
    lp.style.zIndex = 450; lp.style.pointerEvents = "none";
    R.map.createPane("stations").style.zIndex = 460;
    if (place && place.lat != null) R.map.setView([place.lat, place.lon], 8);
    else R.map.fitBounds(ITALY);
    baseLayers();
    if (place && place.lat != null) {
      L.circleMarker([place.lat, place.lon], { radius: 6, weight: 2.5, color: "#fff", fillColor: "#C8102E", fillOpacity: 1, pane: "labels" })
        .addTo(R.map).bindTooltip(esc(place.nome), { permanent: true, direction: "right", offset: [8, 0], className: "r-tip" });
    }
    if (!navigator.onLine) { msg.hidden = false; msg.textContent = "Sei offline: il radar ha bisogno della connessione."; }
    await frames();
    root.querySelector("#rSlide").addEventListener("input", (e) => { stop(); show(+e.target.value); });
    root.querySelector("#rPlay").addEventListener("click", () => (R.timer ? stop() : play()));
    if (still()) stop(); else play();
    R.poll = setInterval(() => { if (!document.hidden) frames(); }, 5 * 60e3);
    // centraline MeteoNetwork (solo se il sito ha il file, cioè con il token)
    fetch(`data/stazioni.json?t=${Math.floor(Date.now() / 6e5)}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d || (d.formato || 1) < 2 || !d.stazioni?.length || R.root !== root) return;
      R.stData = d;
      const box = root.querySelector("#rStBox");
      box.hidden = false;
      root.querySelector("#rStNote").textContent = `Tocca una centralina per vedere i suoi dati. Sono le ${d.stazioni.length} centraline MeteoNetwork che hanno passato i controlli dell'ultima ora: quelle guaste o con misure vecchie non compaiono.`;
      const cb = root.querySelector("#rSt");
      cb.checked = true;  // accese, salvo che le abbia spente chi guarda
      try { cb.checked = localStorage.getItem("ventaglio.radarCentraline") !== "0"; } catch (e) { /* niente */ }
      if (cb.checked) window.Radar.stations(true);
      cb.addEventListener("change", () => {
        try { localStorage.setItem("ventaglio.radarCentraline", cb.checked ? "1" : "0"); } catch (e) { /* niente */ }
        window.Radar.stations(cb.checked);
      });
    }).catch(() => {});
    R.obs = new MutationObserver(() => { if (!R.map) return; baseLayers(); if (R.stLayer) window.Radar.stations(true); });
    R.obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  },
  async stations(on) {
    if (R.stLayer) { R.stLayer.remove(); R.stLayer = null; }
    if (!on || !R.map) return;
    const d = R.stData;
    if (!d) return;
    const F = Object.fromEntries(d.campi.map((k, i) => [k, i]));
    const css = getComputedStyle(document.documentElement), color = (v) => css.getPropertyValue(v).trim();
    R.stColors = { panel: color("--panel"), ink: color("--ink"), hot: color("--alta") };
    const Station = stationClass(), touch = matchMedia("(pointer: coarse)").matches;
    const renderer = R.stRenderer || (R.stRenderer = L.canvas({ pane: "stations", padding: 0.3, tolerance: touch ? 9 : 3 }));
    R.stLayer = L.layerGroup();
    const place = R.place;
    for (const r of d.stazioni) {
      if (r[F.t] == null) continue;
      const s = Object.fromEntries(Object.entries(F).map(([k, i]) => [k, r[i]]));
      const m = new Station([s.lat, s.lon], { renderer, pane: "stations" });
      m.bindPopup(() => {
        const dist = place && place.lat != null ? kmTo(place, s) : null;
        return `<h3>${esc(s.nome)}</h3>${window.Citta.stationDetail(s, dist, dist != null && dist < 60 ? place.nome : "")}`;
      }, { className: "st-pop", maxWidth: 300, autoPanPadding: [16, 16] });
      if (!touch) {
        m.bindTooltip(esc(s.nome), { direction: "top", offset: [0, -10] });
        m.on("mouseover mouseout", (e) => { m.hot = e.type === "mouseover"; m.redraw(); });
      }
      m.addTo(R.stLayer);
    }
    R.stLayer.addTo(R.map);
  },
  close() {
    clearTimeout(R.timer); R.timer = null;
    clearInterval(R.poll); R.poll = null;
    if (R.obs) { R.obs.disconnect(); R.obs = null; }
    if (R.map) { R.map.remove(); R.map = null; }
    R.layers = []; R.times = []; R.base = null; R.labels = null; R.root = null; R.stLayer = null; R.stData = null; R.stRenderer = null;
  },
};
})();
