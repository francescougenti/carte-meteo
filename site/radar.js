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
const fGiorno = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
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
/** L'ora dell'ultima immagine. Alcune copie del servizio restano ferme per giorni e danno un'ora vecchia: allora vale il
    controllo delle immagini fatto da Ventaglio (data/stato.json), e se il radar va si usa l'ora stimata. */
async function latest() {
  const now = Date.now();
  let t = 0;
  try {
    const r = await fetch(API, { cache: "no-store" });
    t = Number((await r.json()).lastProducts?.[0]?.time) || 0;
  } catch (e) { /* si stima */ }
  if (now - t < 40 * 6e4) return t;
  try {
    const s = await (await fetch(`data/stato.json?t=${Math.floor(now / 3e5)}`)).json(), last = Date.parse(s.fonti.find((f) => f.id === "radar").ultimo);
    if (now - last > 3 * 36e5) return Math.max(t, last);  // fermo davvero: si mostra l'ultima ora buona, con la data
  } catch (e) { /* si stima */ }
  return now - (now % 3e5) - 10 * 6e4;
}

const linguette = (vista, place) => `<nav class="linguette" aria-label="Che cosa vedere">${[["radar", "Pioggia"], ["centraline", "Centraline"]].map(([v, t]) =>
  `<a href="#${v}${place ? "/" + esc(place.id) : ""}"${v === vista ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav>`;
const MIRA = '<svg class="ic" width="26" height="26" viewBox="0 0 26 26" stroke-width="2.400" aria-hidden="true"><path d="M13 6.500a6.500 6.500 0 1 0 0 13a6.500 6.500 0 0 0 0-13zM13 2v4.500M13 19.500V24M2 13h4.500M19.500 13H24"/></svg>';
// i colori della rete radar, dalla pioggia forte a quella debole (l'azzurro è un po' più scuro, vedi VELO)
const SCALA = ["#C800C8", "#FA0000", "#FAB400", "#FAF000", "#00FA00", "#00B0F8"];
/** Le immagini ufficiali coprono con un velo grigio tutta la zona vista dal radar, e la pioggia debole sembra un buco nel velo:
    il filtro toglie il nero e lascia i colori della pioggia. */
const VELO = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="rVelo" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix values="1 0 0 0 0  0 1 -.3 0 0  0 0 1 0 0  .35 .35 .1 1.5 -.33"/></filter></svg>`;
function page(place, vista) {
  const pioggia = vista === "radar";
  return `<section class="pag-radar">
    <h1 class="nascosto">${pioggia ? "Radar della pioggia" : "Centraline meteo"}</h1>
    ${pioggia ? VELO : ""}<div class="r-map" id="rMap" role="region" aria-label="${pioggia ? "Mappa con la pioggia vista dal radar" : "Mappa delle centraline"}"></div>
    <p class="r-msg" id="rMsg" hidden></p>
    ${pioggia ? `<div class="r-leg" aria-label="Colori: dalla pioggia forte alla debole"><span>forte</span><svg width="18" height="90" viewBox="0 0 18 90" aria-hidden="true">${SCALA.map((c, i) => `<path d="M${i % 2 ? 3 : 0} ${i * 15}H${i % 2 ? 15 : 18}L${i % 2 ? 18 : 15} ${i * 15 + 15}H${i % 2 ? 0 : 3}z" fill="${c}"/>`).join("")}</svg><span>debole</span></div>` : ""}
    <div class="r-pan"><div class="r-sopra"><button type="button" class="r-tasto" id="rQui" aria-label="${place ? `Vai a ${esc(place.nome)}` : "Tutta Italia"}">${MIRA}</button></div><div class="colonna">${linguette(vista, place)}
      ${pioggia ? `<div class="r-tempo"><button type="button" class="play" id="rPlay" aria-label="Ferma l'animazione">${PAUSE}</button>
        <div class="r-striscia"><svg id="rTempi" viewBox="0 0 280 56" preserveAspectRatio="none" aria-hidden="true"></svg><input type="range" id="rSlide" min="0" max="${FRAMES - 1}" value="${FRAMES - 1}" step="1" aria-label="Momento del radar"></div></div>
        <div class="r-ore"><span id="rPrima"></span><output id="rTime" for="rSlide"></output></div>` : '<div id="rDati" aria-live="polite"></div>'}</div></div>
  </section>`;
}
const PLAY = `<svg width="24" height="24" viewBox="0 0 24 24" fill="#E0122F" aria-hidden="true"><path d="M7.500 4.500L20 12L7.500 19.500z"/></svg>`;
const PAUSE = `<svg width="24" height="24" viewBox="0 0 24 24" fill="#E0122F" aria-hidden="true"><path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z"/></svg>`;
const num1 = (v) => (v == null ? "–" : v.toFixed(1).replace(".", ",").replace(",0", "").replace("-", "−"));
/** I dati della centralina scelta, nel pannello sotto la mappa. */
function dati(s) {
  const box = R.root && R.root.querySelector("#rDati");
  if (!box) return;
  if (!s) { box.innerHTML = '<p class="r-vuoto">Tocca un simbolo per i suoi dati.</p>'; return; }
  const place = R.place, d = place && place.lat != null ? kmTo(place, s) : null, ora = s.ora ? fTime.format(new Date(s.ora.replace("Z", ":00Z"))) : "";
  box.innerHTML = `<div class="r-st"><div><b>${esc(Citta.stationTitle(s.nome))}</b><span>${[d != null && d < 60 ? `a ${d < 1 ? "meno di 1" : Math.round(d)} km da ${esc(place.nome)}` : s.quota != null ? `${Math.round(s.quota)} metri di quota` : "", ora && `alle ${ora}`].filter(Boolean).join(", ")}</span></div><strong>${num1(s.t)}°</strong></div>
    <dl class="r-voci"><div><dt>Umidità</dt><dd>${s.umidita == null ? "–" : `${Math.round(s.umidita)}%`}</dd></div><div><dt>Vento</dt><dd>${s.vento == null ? "–" : `${Math.round(s.vento)} km/h`}</dd></div><div><dt>Pioggia di oggi</dt><dd>${s.pioggia_oggi == null ? "–" : `${num1(s.pioggia_oggi)} mm`}</dd></div></dl>
    <p class="r-fonte">Rete MeteoNetwork, misure controllate da Ventaglio.</p>`;
}

// distanza in km tra due punti
function kmTo(a, b) {
  const r = Math.PI / 180, la = (b.lat - a.lat) * r, lo = (b.lon - a.lon) * r;
  const h = Math.sin(la / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(lo / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
// Le centraline sono quasi mille: si disegnano tutte su una sola tela invece che con un elemento a testa.
// Da lontano sono puntini, da vicino il simbolo intero (palo con anemometro e capannina); toccandole i dati si leggono sotto.
const SYMBOL = { lines: "M12 6v14.5M8 20.5h8M5 6h14", fills: "M7.1 6a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0zM21.5 6a2.3 2.3 0 1 1-4.6 0a2.3 2.3 0 1 1 4.6 0zM8.3 10.3h7.4v5.8h-7.4z" };
const stationSize = (z) => (z <= 6 ? 9 : z === 7 ? 18 : z === 8 ? 25 : 32);
function stationClass() {
  if (R.Station) return R.Station;
  const lines = new Path2D(SYMBOL.lines), fills = new Path2D(SYMBOL.fills);
  R.Station = L.CircleMarker.extend({
    _project() { this._radius = stationSize(this._map.getZoom()) / 2; L.CircleMarker.prototype._project.call(this); },
    _updatePath() {
      const rd = this._renderer;
      if (!rd._drawing || this._empty()) return;
      const c = rd._ctx, p = this._point, r = this._radius, k = (r * 2 * 0.78) / 24, col = R.stColors, rosso = "#E0122F";
      c.save();
      c.translate(p.x, p.y);
      c.beginPath(); c.arc(0, 0, r - 0.75, 0, 2 * Math.PI);
      c.fillStyle = this.hot ? rosso : col.panel; c.fill();
      c.lineWidth = r > 6 ? 2 : 1.5; c.strokeStyle = this.hot ? "#FFFFFF" : col.ink; c.stroke();
      const ink = this.hot ? "#FFFFFF" : col.simbolo; c.strokeStyle = ink;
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
  R.layers.forEach((l, i) => l.setOpacity(i === k ? 0.92 : 0));
  const slide = R.root.querySelector("#rSlide"), out = R.root.querySelector("#rTime");
  if (!slide) return;
  slide.value = k;
  slide.setAttribute("aria-valuetext", `ore ${fTime.format(new Date(R.times[k]))}`);
  out.textContent = Date.now() - R.times[k] > 5 * 36e5 ? `Radar fermo, ${fGiorno.format(new Date(R.times[k]))}` : `Ore ${fTime.format(new Date(R.times[k]))}`;
  R.root.querySelector("#rPrima").textContent = fTime.format(new Date(R.times[0]));
  const w = 280 / FRAMES;
  R.root.querySelector("#rTempi").innerHTML = R.times.map((_, i) => { const a = i % 2 ? 0 : 8, b = 8 - a; return `<path d="M${(i * w).toFixed(1)} ${a}L${((i + 1) * w).toFixed(1)} ${b}V${48 + b}L${(i * w).toFixed(1)} ${48 + a}z" fill="${i === k ? "#FFC400" : i % 2 ? "#FFFFFF" : "#C2DEFF"}"/>`; }).join("");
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
  async open(root, place, vista = "radar") {
    this.close();
    R.root = root;
    R.place = place;
    root.innerHTML = page(place, vista);
    document.title = `${vista === "radar" ? "Radar della pioggia" : "Centraline meteo"} – Ventaglio`;
    const msg = root.querySelector("#rMsg");
    try { await loadLeaflet(); }
    catch (e) { msg.hidden = false; msg.textContent = "Il radar non si è caricato. Controlla la connessione e riprova."; return; }
    if (R.root !== root || !root.querySelector("#rMap")) return;
    R.map = L.map("rMap", { zoomControl: false, minZoom: 5, maxZoom: 12, maxBounds: [[31, -1], [52, 27]], zoomSnap: 1, worldCopyJump: false });
    R.map.attributionControl.setPrefix(false);
    R.map.createPane("radar").style.zIndex = 350;
    const lp = R.map.createPane("labels");
    lp.style.zIndex = 450; lp.style.pointerEvents = "none";
    R.map.createPane("stations").style.zIndex = 460;
    L.control.zoom({ position: "topleft" }).addTo(R.map);
    const qui = () => { if (place && place.lat != null) R.map.setView([place.lat, place.lon], vista === "radar" ? 8 : 9); else R.map.fitBounds(ITALY); };
    qui();
    root.querySelector("#rQui").addEventListener("click", qui);
    baseLayers();
    if (place && place.lat != null) {
      L.circleMarker([place.lat, place.lon], { radius: 6, weight: 2.5, color: "#fff", fillColor: "#E0122F", fillOpacity: 1, pane: "labels" })
        .addTo(R.map).bindTooltip(esc(place.nome), { permanent: true, direction: place.nome.length > 14 ? "bottom" : "right", offset: place.nome.length > 14 ? [0, 8] : [8, 0], className: "r-tip" });
    }
    if (!navigator.onLine) { msg.hidden = false; msg.textContent = "Sei offline: la mappa ha bisogno della connessione."; }
    if (vista === "radar") {
      await frames();
      if (R.root !== root) return;
      root.querySelector("#rSlide").addEventListener("input", (e) => { stop(); show(+e.target.value); });
      root.querySelector("#rPlay").addEventListener("click", () => (R.timer ? stop() : play()));
      if (still()) stop(); else play();
      R.poll = setInterval(() => { if (!document.hidden) frames(); }, 5 * 60e3);
    } else {  // centraline MeteoNetwork (solo se il sito ha il file, cioè con il token)
      dati(null);
      fetch(`data/stazioni.json?t=${Math.floor(Date.now() / 6e5)}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (R.root !== root) return;
        if (!d || (d.formato || 1) < 2 || !d.stazioni?.length) { msg.hidden = false; msg.textContent = "Le misure delle centraline non sono disponibili adesso."; return; }
        R.stData = d;
        window.Radar.stations();
      }).catch(() => {});
    }
    R.obs = new MutationObserver(() => { if (!R.map) return; baseLayers(); if (R.stLayer) window.Radar.stations(); });
    R.obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  },
  stations() {
    if (R.stLayer) { R.stLayer.remove(); R.stLayer = null; }
    const d = R.stData, place = R.place;
    if (!d || !R.map) return;
    const F = Object.fromEntries(d.campi.map((k, i) => [k, i]));
    R.stColors = { panel: "#FFFFFF", ink: "#0868E6", simbolo: "#0B2342" };
    const Station = stationClass(), touch = matchMedia("(pointer: coarse)").matches;
    const renderer = R.stRenderer || (R.stRenderer = L.canvas({ pane: "stations", padding: 0.3, tolerance: touch ? 9 : 3 }));
    R.stLayer = L.layerGroup();
    let vicina = null, scelta = null;
    const scegli = (m) => {
      if (scelta) { scelta.hot = false; scelta.redraw(); }
      scelta = m; m.hot = true; m.bringToFront(); m.redraw(); dati(m.s);
    };
    for (const r of d.stazioni) {
      if (r[F.t] == null) continue;
      const s = Object.fromEntries(Object.entries(F).map(([k, i]) => [k, r[i]]));
      const m = new Station([s.lat, s.lon], { renderer, pane: "stations" });
      m.s = s;
      m.on("click", () => scegli(m));
      if (!touch) m.bindTooltip(esc(Citta.stationTitle(s.nome)), { direction: "top", offset: [0, -14] });
      m.addTo(R.stLayer);
      const q = place && place.lat != null ? kmTo(place, s) : null;
      if (q != null && q < 40 && (!vicina || q < vicina.q)) vicina = { q, m };
    }
    R.stLayer.addTo(R.map);
    if (vicina) scegli(vicina.m);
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
