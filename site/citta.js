/* Ventaglio – i dati di un luogo (previsione, allerte, centraline, neve, webcam), la ricerca e le pagine di testo.
   Le schermate dell'app sono in ventaglio.js. Dati: data/citta/indice.json e data/citta/<id>.json (formato in docs/formato-dati.md). */
(() => {
"use strict";

const STORE = "ventaglio.";
const W = { "ecmwf-ens": "modello europeo", gefs: "modello americano" };
const LABEL = {
  sereno: "Sereno", "poco-nuvoloso": "Poco nuvoloso", nuvoloso: "Nuvoloso", coperto: "Coperto",
  rovesci: "Possibili piogge", pioggia: "Pioggia", "pioggia-forte": "Pioggia forte", temporale: "Temporali",
  neve: "Neve", "pioggia-neve": "Pioggia e neve", "rovesci-neve": "Possibili nevicate",
};
const MOTTO = "Ventaglio chiuso, con il tempo stai al sicuro.";
const RISK = { idraulico: "rischio idraulico", temporali: "temporali", idrogeologico: "rischio idrogeologico" };
const LEVEL = ["", "gialla", "arancione", "rossa"];
const DOUGLAS = ["calmo", "quasi calmo", "poco mosso", "mosso", "molto mosso", "agitato", "molto agitato", "grosso", "molto grosso", "tempestoso"];
const AVALANCHE = ["", "debole", "moderato", "marcato", "forte", "molto forte"];
// chiave gratuita della Webcams API di Windy (pubblica: viaggia in ogni richiesta). Vuota = webcam spente.
const WINDY_KEY = "SOFuYqgtnpckeOpwCryAEGrLkQm1F6I3";
const FASCE = ["Notte", "Mattina", "Pomeriggio", "Sera"];

const C = { index: null, comuni: null, data: null, day: 0, root: null, go: null, loading: null, alerts: null, more: false };
const CARD = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ovest", "ovest", "nord-ovest"];
const ORIGIN = ["dal Nord Europa", "dai Balcani", "dall'Europa dell'Est", "dal Mediterraneo orientale", "dall'Africa",
  "dal Nord Africa e dalla Spagna", "dall'Atlantico", "dal Nord Atlantico"];
const RAINY = ["pioggia", "pioggia-forte", "neve", "pioggia-neve"];
const SNOWY = ["neve", "pioggia-neve", "rovesci-neve"];

// ---------- piccoli aiuti ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const deg = (v) => (v == null ? "–" : `${Math.round(v)}°`.replace("-", "−").replace("−0°", "0°"));
const num = (v) => (v == null ? "–" : Math.round(v).toLocaleString("it-IT", { useGrouping: "always" }));
function store(k, v) {
  try { if (v === undefined) return JSON.parse(localStorage.getItem(STORE + k)); localStorage.setItem(STORE + k, JSON.stringify(v)); }
  catch (e) { return null; }
}
function session(k, v) {
  try { if (v === undefined) return JSON.parse(sessionStorage.getItem(STORE + k)); sessionStorage.setItem(STORE + k, JSON.stringify(v)); }
  catch (e) { return null; }
}
const romeDate = (t = Date.now()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date(t));
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fWeek = new Intl.DateTimeFormat("it-IT", { weekday: "long", timeZone: "UTC" });
const fDayMonth = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });
const fClock = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
const dateObj = (iso) => new Date(iso + "T12:00:00Z");
/** "oggi alle 12:05", "ieri alle 18:00", "lunedì alle 9:10" */
function whenText(t) {
  const d = romeDate(t), today = romeDate();
  const day = d === today ? "oggi" : d === addDays(today, -1) ? "ieri" : fWeek.format(dateObj(d));
  return `${day} alle ${fClock.format(new Date(t)).replace(/^0/, "")}`;
}
function dayName(iso, today = romeDate()) {
  if (iso === today) return "oggi";
  if (iso === addDays(today, 1)) return "domani";
  if (iso === addDays(today, -1)) return "ieri";
  const w = fWeek.format(dateObj(iso));
  return iso > addDays(today, 6) ? `${w} ${dateObj(iso).getUTCDate()}` : w;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’'`\-/.]/g, " ").replace(/\s+/g, " ").trim();
function km(a, b) {
  const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
async function getJSON(u) {
  const r = await fetch(u, { cache: "no-cache" });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

// ---------- icone ----------
const SUN = (x = 12, y = 12, r = 4.2) => {
  let rays = "";
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
    rays += `M${(x + c * (r + 2)).toFixed(1)} ${(y + s * (r + 2)).toFixed(1)}L${(x + c * (r + 4)).toFixed(1)} ${(y + s * (r + 4)).toFixed(1)}`;
  }
  return `<circle cx="${x}" cy="${y}" r="${r}" class="i-sun"/><path d="${rays}" class="i-ray"/>`;
};
const MOON = (x = 12, y = 11) => `<path d="M${x + 3.5} ${y + 4.6}A6 6 0 1 1 ${x + 1.8} ${y - 5.7}a4.6 4.6 0 0 0 1.7 10.3z" class="i-moon"/>`;
const CLOUD = (dx = 0, dy = 0, s = 1, cls = "i-cloud") =>
  `<path transform="translate(${dx} ${dy}) scale(${s})" d="M7 19.5h10.2a3.8 3.8 0 0 0 .6-7.55A5.7 5.7 0 0 0 6.9 12.6 3.45 3.45 0 0 0 7 19.5z" class="${cls}"/>`;
const DROPS = (n, long) => {
  const xs = n === 2 ? [10, 15] : n === 3 ? [8.5, 12.5, 16.5] : [7.5, 10.8, 14.1, 17.4];
  return `<path d="${xs.map((x) => `M${x} 18.2l-1.1 ${long ? 4.2 : 2.8}`).join("")}" class="i-drop"/>`;
};
const FLAKES = (xs) => xs.map((x) => `<g class="i-flake" transform="translate(${x} 20.3)"><path d="M-1.6 0h3.2M-.8-1.4l1.6 2.8M.8-1.4l-1.6 2.8"/></g>`).join("");
function icon(code, size = 28, night = false) {
  const lift = -3.4;
  const body = {
    sereno: night ? MOON() : SUN(),
    "poco-nuvoloso": (night ? MOON(9, 8.5) : SUN(9, 8.6, 3.4)) + CLOUD(2.6, 1.2, 0.86),
    nuvoloso: CLOUD(-2.8, -3.2, 0.78, "i-cloud i-back") + CLOUD(1.2, 0.6, 0.9),
    coperto: CLOUD(-2.8, -3.2, 0.78, "i-cloud i-back") + CLOUD(1.2, 0.6, 0.9, "i-cloud i-dark"),
    rovesci: (night ? MOON(8.5, 6.5) : SUN(8.6, 6.8, 3.2)) + CLOUD(2, lift + 0.6, 0.86) + DROPS(2),
    "rovesci-neve": (night ? MOON(8.5, 6.5) : SUN(8.6, 6.8, 3.2)) + CLOUD(2, lift + 0.6, 0.86) + FLAKES([10, 15.4]),
    pioggia: CLOUD(0, lift) + DROPS(3),
    "pioggia-forte": CLOUD(0, lift, 1, "i-cloud i-dark") + DROPS(4, true),
    temporale: CLOUD(0, lift, 1, "i-cloud i-dark") + `<path d="M12.6 16.2 10 20.4h2.6l-1.2 3.4 3.6-4.9h-2.6l1.4-2.7z" class="i-bolt"/>`,
    neve: CLOUD(0, lift) + FLAKES([8, 12.5, 17]),
    "pioggia-neve": CLOUD(0, lift) + `<path d="M9 18.2l-1.1 2.8M16.6 18.2l-1.1 2.8" class="i-drop"/>` + FLAKES([12.6]),
  }[code] || CLOUD();
  return `<svg class="wx" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}
// ---------- vento ----------
const ROSE = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
/** Da dove viene il vento, con le lettere: N, NE, E, SE, S, SO, O, NO. */
const windFrom = (deg) => (deg == null ? "" : ROSE[Math.round(((deg % 360) + 360) % 360 / 45) % 8]);

// ---------- testi ----------
const mmText = (v) => (v == null ? "" : v < 0.05 ? "0 mm" : v < 9.95 ? `${v.toFixed(1).replace(".", ",").replace(",0", "")} mm` : `${Math.round(v)} mm`);
/** Neve fresca in cm dai mm d'acqua dei modelli: circa 1 cm per ogni mm (come nel riquadro In montagna). */
const SNOW_CM = 1;
const cmText = (mm) => (mm == null ? "" : `${mm * SNOW_CM < 1 ? "meno di 1" : `circa ${Math.round(mm * SNOW_CM)}`} cm`);
/** Neve, pioggia mista o niente alla quota del comune, dalla quota neve e dalla massima del giorno (come in meteo/citta.py). */
function snowKind(d, data) {
  const n = d.neve;
  if (!n || !data || data.alt == null || (d.max != null && d.max >= 6)) return null;
  return n.quota <= data.alt + 50 ? "neve" : n.quota <= data.alt + 350 ? "mista" : null;
}
/** Cosa cade: dall'icona del giorno e, nei giorni senza precipitazioni nell'icona, dalla quota neve. */
function rainNoun(d, data = C.data) {
  const c = d.codice;
  const kind = c === "neve" || c === "rovesci-neve" ? "neve" : c === "pioggia-neve" ? "mista"
    : RAINY.includes(c) || c === "rovesci" || c === "temporale" ? null : snowKind(d, data);
  return kind === "neve" ? ["Neve", false] : kind === "mista" ? ["Pioggia e neve", true] : ["Pioggia", false];
}

// ---------- mare ----------
const mText = (v) => `${v.toFixed(1).replace(".", ",")} m`;

// ---------- montagna e sci ----------
async function loadSki() {
  if (C.ski === undefined || Date.now() - C.skiAt > 30 * 60e3) {
    try { C.ski = await getJSON(`data/sci.json?u=${encodeURIComponent((C.index && C.index.aggiornato) || Date.now())}`); }
    catch (e) { C.ski = C.ski || null; }
    C.skiAt = Date.now();
  }
  return C.ski;
}
const pick = (p, x) => (C.skiPick && C.skiPick.id === x.r.id && C.skiPick.place === p.id ? 1 : 0);
const nearSki = (p, maxKm = 25) => (C.ski ? C.ski.comprensori.map((r) => ({ r, d: km(p, r) })).filter((x) => x.d <= maxKm)
  .sort((a, b) => pick(p, b) - pick(p, a) || a.d - b.d) : []);  // per primo quello toccato nell'elenco, poi il più vicino
const isMountain = (data) => (data.alt != null && data.alt >= 700) || nearSki(data).length > 0;
const REGIONE = { "Südtirol": "Alto Adige" };
/** Un comprensorio nell'elenco: nome, impianti e piste aperti, neve in cima. Toccandolo si apre la sua pagina. */
function skiRow(r) {
  const parts = [], snow = r.neve || [], m = r.modello || {}, top = snow[1] ?? m.cima;
  if (r.impianti && r.impianti[1]) parts.push(r.impianti[0] == null ? `${r.impianti[1]} impianti` : `impianti ${r.impianti[0]} su ${r.impianti[1]}`);
  if (r.km && r.km[0] && r.km[1]) parts.push(`${num(r.km[0])} km su ${num(r.km[1])}`);
  else if (r.piste && r.piste[1]) parts.push(r.piste[0] == null ? `${r.piste[1]} piste` : `piste ${r.piste[0]} su ${r.piste[1]}`);
  const text = r.stato === "closed" ? "Chiuso" : r.stato === "open" ? cap(parts.join(", ")) || "Aperto" : "Nessun bollettino oggi";
  return `<li class="s-${esc(r.stato)}"><a href="#neve/${esc(r.comune)}" data-ski="${esc(r.id)}"><span><b>${esc(r.nome)}</b><span>${esc(text)}</span></span>${top ? `<strong>${num(top)} cm<small>in cima</small></strong>` : ""}
    <svg class="ic" width="20" height="20" viewBox="0 0 24 24" stroke-width="2.6" aria-hidden="true"><path d="M9.500 5L16 12L9.500 19"/></svg></a></li>`;
}
/** Il riquadro "In montagna" del giorno scelto: neve prevista, zero termico, temperatura e vento in quota, piste vicine. */
function mountainBlock(d, data) {
  if (!isMountain(data)) return "";
  const n = d.neve, q = d.quota, r = d.pioggia || {}, mm = r.mm || 0, p = r.p ?? 0;
  const rows = [];
  if (n) {
    rows.push(["Zero termico", `${num(n.quota + 300)} m`]);
    if (p >= 25 && mm >= 1) rows.push(["Quota neve", `circa ${num(n.quota)} m`]);
  }
  // con la neve pura i cm a quota del comune sono già nella riga Neve sopra: qui solo per pioggia e neve
  const here = d.codice === "pioggia-neve" ? mm * 0.5 : 0;
  if (here >= 1) rows.push([`Neve fresca a ${num(data.alt)} m`, `circa ${num(Math.round(here))} cm`]);
  if (n && p >= 25 && mm >= 1 && n.quota <= 2000) rows.push(["Neve fresca a 2.000 m", `circa ${num(Math.max(1, Math.round(mm)))} cm`]);
  if (q) {
    rows.push(["A 1.500 m", `${deg(q.t1500)}`]);
    if (q.vento != null) rows.push(["Vento in quota", `${windFrom(q.dir)} ${num(q.vento)} km/h`.trim()]);
  }
  return `<div class="mountain"><h3>In montagna</h3>
    <dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>${rows.some(([k]) => k.startsWith("Neve fresca")) ? '<p class="h-note">La neve prevista è indicativa: circa 1 cm per ogni millimetro di pioggia.</p>' : ""}</div>`;
}

function skiPage() {
  const S = C.ski;
  if (!S) return `<section class="vuota"><h1>Neve e piste</h1><p>I dati dei comprensori non sono ancora arrivati. Riprova tra qualche minuto.</p></section>`;
  const t = S.totale || {}, all = C.skiAll === true, byReg = new Map();
  for (const r of S.comprensori) { const k = REGIONE[r.regione] || r.regione || "Altro"; if (!byReg.has(k)) byReg.set(k, []); byReg.get(k).push(r); }
  const lists = [...byReg.keys()].sort((a, b) => a.localeCompare(b, "it")).map((g) => {
    const L = byReg.get(g).sort((a, b) => (a.stato === "open" ? 0 : 1) - (b.stato === "open" ? 0 : 1) || a.nome.localeCompare(b.nome, "it")), open = L.filter((r) => r.stato === "open"), show = all ? L : open;
    return show.length ? `<section><div class="sk-reg"><h2>${esc(g)}</h2><span>${open.length} apert${open.length === 1 ? "o" : "i"} su ${L.length}</span></div><ul class="sk-lista">${show.map(skiRow).join("")}</ul></section>` : "";
  }).join("");
  const when = S.fonte_aggiornata ? whenText(Date.parse(S.fonte_aggiornata)) : "", tot = (v, name) => (v && v[1] ? `<div><dt>${name}</dt><dd>${num(v[0])} <small>su ${num(v[1])}</small></dd></div>` : "");
  return `<section class="pag-sci"><header class="blu"><div class="colonna"><h1>Neve e piste</h1><p>${when ? `Bollettini di ${esc(when)}` : "Dai bollettini dei comprensori"}</p>
      <dl>${tot([t.aperti, t.comprensori], "Comprensori aperti")}${tot(t.impianti, "Impianti")}${tot(t.km, "Km di piste")}</dl></div></header>
    <div class="colonna"><div class="seg" role="group" aria-label="Comprensori da mostrare"><button type="button" data-tutti="0" aria-pressed="${!all}">Aperti</button><button type="button" data-tutti="1" aria-pressed="${all}">Tutti</button></div>
    ${lists}
    <p class="piccolo">Dai bollettini dei comprensori e degli enti turistici, raccolti due volte al giorno da <a href="${esc(S.link)}" target="_blank" rel="noopener">LiftRadar</a>. Dove il comprensorio non dice quanta neve c’è, il numero è una stima dei modelli.</p></div></section>`;
}

// ---------- centralina MeteoNetwork più vicina ----------
async function loadStations() {
  if (C.st === undefined || Date.now() - C.stAt > 10 * 60e3) {
    try {
      const raw = await getJSON(`data/stazioni.json?t=${Math.floor(Date.now() / 6e5)}`);
      if ((raw.formato || 1) < 2) throw new Error("formato vecchio");
      const F = Object.fromEntries(raw.campi.map((k, i) => [k, i]));
      C.st = raw.stazioni.map((r) => Object.fromEntries(Object.entries(F).map(([k, i]) => [k, r[i]])));
      C.stInfo = raw;
    } catch (e) { C.st = C.st || null; }
    C.stAt = Date.now();
  }
  return C.st;
}
/** Le misure adesso: mediana delle centraline valide vicine (entro 15 km e 250 m di dislivello), alla quota del comune. */
function nearStations(data, maxKm = 15) {
  if (!C.st || data.lat == null) return [];
  return C.st.map((s) => ({ s, d: km(data, s) }))
    .filter(({ s, d }) => s.t != null && d <= maxKm && (data.alt == null || s.quota == null || Math.abs(data.alt - s.quota) <= 250))
    .sort((a, b) => a.d - b.d).slice(0, 3);
}
const med = (a) => { const v = a.filter((x) => x != null).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const dec1 = (v) => (v == null ? "–" : v.toFixed(1).replace(/^-0\.0$/, "0").replace(".", ",").replace(",0", "").replace("-", "−"));
/** "Cisternino - Cisternino Pico" → "Cisternino, Pico": il comune una volta sola. */
function stationTitle(n) {
  const [town, ...rest] = String(n || "").trim().split(/\s+-\s*|\s*-\s+/), low = town.toLowerCase();
  const more = rest.map((x) => (x.toLowerCase().startsWith(low) ? x.slice(town.length) : x).replace(/^[\s,.-]+|[\s,.]+$/g, "")).filter(Boolean);
  return [town, ...more.map((x) => cap(x))].join(", ");
}
// simbolo della centralina: anemometro a coppette in cima al palo e capannina del termometro
const STATION_PATH = `<path d="M12 6v14.5M8 20.5h8M5 6h14"/><circle class="f" cx="4.8" cy="6" r="2.3"/><circle class="f" cx="19.2" cy="6" r="2.3"/><rect class="f" x="8.3" y="10.3" width="7.4" height="5.8" rx="1.3"/>`;
const STATION = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" class="st-i">${STATION_PATH}</svg>`;

// ---------- scheda di una centralina: nella pagina del comune e toccandola sul radar ----------
function stationDetail(s, dist, from) {
  const when = s.ora ? new Date(s.ora.replace("Z", ":00Z")) : null;
  let where = [dist == null ? "" : `a ${dist < 1 ? "meno di 1 km" : `${num(dist)} km`}${from ? ` da ${from}` : ""}`,
    s.quota == null ? "" : `${num(s.quota)} m di quota`].filter(Boolean).join(", ");
  where = where.charAt(0).toUpperCase() + where.slice(1);
  const rows = [];
  if (s.tmin != null && s.tmax != null) rows.push(["Oggi finora", `minima ${dec1(s.tmin)}°, massima ${dec1(s.tmax)}°`]);
  if (s.umidita != null) rows.push(["Umidità", `${num(s.umidita)}%`]);
  if (s.pioggia_oggi != null) rows.push(["Pioggia di oggi", `${mmText(s.pioggia_oggi)}${s.intensita > 0.05 ? `, adesso ${dec1(s.intensita)} mm/h` : ""}`]);
  if (s.vento != null) {
    const calm = s.vento < 2 && !(s.raffica > 5);
    rows.push(["Vento", calm ? "calmo" : `${s.vento >= 2 && s.dir != null ? `${windFrom(s.dir)} ` : ""}${num(s.vento)} km/h${s.raffica > s.vento ? `, raffiche ${num(s.raffica)} km/h` : ""}`]);
  }
  const ok = s.affidabilita == null ? "" : s.affidabilita >= 99 ? "Ha passato i controlli in tutte le ultime ore."
    : `Ha passato i controlli nel ${num(s.affidabilita)}% delle ultime ore.`;
  return `<div class="sd">
    <p class="sd-where">${esc(where)}${when ? `${where ? ". " : ""}Misura delle ${esc(fClock.format(when).replace(/^0/, ""))}` : ""}</p>
    <div class="sd-body"><b class="sd-t">${dec1(s.t)}°</b>
      <dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div>
    <p class="sd-src">${ok ? `${esc(ok)} ` : ""}Rete di centraline MeteoNetwork, controllata più volte l'ora da Ventaglio.</p>
  </div>`;
}
/** Le 4 centraline valide più vicine al comune (entro 15 km), da guardare una per una come le webcam. */
function stationsBlock(data) {
  if (!C.st || data.lat == null) return "";
  const near = C.st.filter((s) => s.t != null).map((s) => ({ s, d: km(data, s) })).filter(({ d }) => d <= 15)
    .sort((a, b) => a.d - b.d).slice(0, 4);
  if (!near.length) return "";
  const items = near.map(({ s, d }) => `<li><button type="button" class="stc" data-code="${esc(s.codice)}" data-d="${d.toFixed(2)}">
      <span class="stc-top">${STATION}<b>${dec1(s.t)}°</b></span>
      <span class="stc-name">${esc(stationTitle(s.nome))}</span>
      <span class="stc-meta">${d < 1 ? "meno di 1 km" : `${num(d)} km`}${s.quota != null ? `, ${num(s.quota)} m` : ""}</span>
    </button></li>`).join("");
  return `<section class="cams stations"><div class="h-head"><h3>Centraline vicine</h3><span class="sun">Tocca una centralina per vedere tutti i dati</span></div><ul class="st-grid">${items}</ul></section>`;
}
function openStation(s, dist, from) {
  let dlg = document.querySelector("dialog.st-dlg");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.className = "cam-dlg st-dlg";
    dlg.innerHTML = `<div class="cam-head"><h3></h3><button type="button" class="cam-close">Chiudi</button></div><div class="st-dlg-body"></div>`;
    document.body.appendChild(dlg);
    dlg.querySelector(".cam-close").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  }
  dlg.querySelector("h3").textContent = stationTitle(s.nome);
  dlg.querySelector(".st-dlg-body").innerHTML = stationDetail(s, dist, from);
  dlg.showModal();
}

// ---------- webcam di Windy ----------
async function webcams(data) {
  if (!WINDY_KEY || data.lat == null) return null;
  const u = `https://api.windy.com/webcams/api/v3/webcams?nearby=${data.lat.toFixed(3)},${data.lon.toFixed(3)},30&include=images,location,player&limit=6&lang=it`;
  const r = await fetch(u, { headers: { "x-windy-api-key": WINDY_KEY } });
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).webcams || [];
}
// ogni webcam si apre dentro Ventaglio, nel player di Windy (le condizioni d'uso chiedono che l'immagine porti al loro player)
function camPlayer(w) {
  const p = w.player || {};
  return p.day || p.month || p.year || p.lifetime || "";
}
function camsBlock(list) {
  if (!list || !list.length) return "";
  const items = list.map((w) => {
    const img = w.images?.current?.preview || w.images?.daylight?.preview;
    const player = camPlayer(w);
    if (!img || !player) return "";
    const name = w.title || w.location?.city || "Webcam";
    return `<li><button type="button" class="cam" data-player="${esc(player)}" data-title="${esc(name)}"><img src="${esc(img)}" alt="" loading="lazy"><span>${esc(name)}</span></button></li>`;
  }).filter(Boolean).slice(0, 4).join("");
  if (!items) return "";
  return `<section class="cams"><div class="h-head"><h3>Webcam vicine</h3><span class="sun">Tocca una webcam per vedere la giornata. Immagini di Windy.com</span></div><ul class="cam-grid">${items}</ul></section>`;
}
function openCam(btn) {
  let dlg = document.querySelector("dialog.cam-dlg");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.className = "cam-dlg";
    dlg.innerHTML = `<div class="cam-head"><h3></h3><button type="button" class="cam-close">Chiudi</button></div><div class="cam-frame"><iframe title="Webcam" allow="fullscreen" allowfullscreen></iframe></div>`;
    document.body.appendChild(dlg);
    dlg.querySelector(".cam-close").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });  // tocco fuori dalla finestra
    dlg.addEventListener("close", () => { dlg.querySelector("iframe").src = "about:blank"; });
  }
  dlg.querySelector("h3").textContent = btn.dataset.title;
  dlg.querySelector("iframe").title = `Webcam: ${btn.dataset.title}`;
  dlg.querySelector("iframe").src = btn.dataset.player;
  dlg.showModal();
}

// ---------- allerte della Protezione Civile ----------
async function loadAlerts() {
  if (C.alerts === null || Date.now() - C.alertsAt > 10 * 60e3) {
    try { C.alerts = await getJSON(`data/allerte.json?u=${encodeURIComponent((C.index && C.index.aggiornato) || Date.now())}`); }
    catch (e) { C.alerts = C.alerts || false; }
    C.alertsAt = Date.now();
  }
  return C.alerts;
}
const listIt = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}`);
/** Allerta del comune per un giorno: livello (1 gialla, 2 arancione, 3 rossa) e frase. */
function alertOf(id, iso) {
  id = id.split("/")[0];  // per una località vale l'allerta del suo comune
  const A = C.alerts;
  if (!A || !A.comuni || A.comuni[id] == null) return null;
  const z = A.zone[A.comuni[id]];
  const lv = !z ? null : iso === A.oggi ? z.oggi : iso === A.domani ? z.domani : null;
  if (!lv) return null;
  const max = Math.max(...lv);
  if (!max) return null;
  const parts = [];
  for (let k = max; k >= 1; k--) {
    const risks = A.rischi.filter((r, i) => lv[i] === k).map((r) => RISK[r] || r);
    if (risks.length) parts.push(`${parts.length ? LEVEL[k] : "allerta " + LEVEL[k]} per ${listIt(risks)}`);
  }
  return { level: max, text: parts.join(", "), zona: z.nome, rischi: A.rischi.filter((x, i) => lv[i] === max) };
}

// ---------- cosa è cambiato ----------
function changes(prev, cur, today, noSnow) {
  const out = [];
  const byDate = new Map(prev.map((d) => [d.data, d]));
  for (const d of cur) {
    if (d.data < today) continue;
    const o = byDate.get(d.data);
    if (!o) continue;
    const name = dayName(d.data, today);
    const r = d.pioggia?.p, ro = o.p;
    if (r != null && ro != null && Math.abs(r - ro) >= 25) {
      const w = `la ${rainNoun(d)[0] === "Neve" ? "neve" : "pioggia"}`;
      const txt = r >= 50 && ro < 50 ? `${w} ora è probabile` : r < 50 && ro >= 50 ? `${w} è diventata improbabile`
        : r > ro ? `${w} è più probabile` : `${w} è meno probabile`;
      out.push({ w: Math.abs(r - ro) / 10 + 2, t: `<b>${cap(name)}</b>: ${txt} (${Math.round(r)}%, prima ${Math.round(ro)}%).` });
    }
    for (const [key, lab] of [["max", "massima"], ["min", "minima"]]) {
      if (d[key] == null || o[key] == null) continue;
      const dv = Math.round(d[key]) - Math.round(o[key]);
      if (Math.abs(dv) >= 2)
        out.push({ w: Math.abs(dv) / 1.5, t: `<b>${cap(name)}</b>: ${lab} di ${Math.abs(dv)}° ${dv > 0 ? "più alta" : "più bassa"} (${deg(d[key])}, prima ${deg(o[key])}).` });
    }
    const snowNow = SNOWY.includes(d.codice), snowThen = SNOWY.includes(o.codice);
    if (snowNow !== snowThen && !noSnow) out.push({ w: 4, t: `<b>${cap(name)}</b>: ${snowNow ? "ora è prevista neve" : "la neve non è più prevista"}.` });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, 4).map((x) => x.t);
}
function snapshot(data) {
  return data.giorni.map((d) => ({ data: d.data, min: d.min, max: d.max, p: d.pioggia?.p, codice: d.codice }));
}
/** Confronto con l'ultima visita (salvata solo nel browser) o, alla prima visita, con ieri a quest'ora. */
function changeNote(data, today) {
  const key = `visita.${data.id}`;
  let base = session(`base.${data.id}`);
  const last = store(key);
  if (!base && last) { base = last; session(`base.${data.id}`, last); }
  if (!last || last.aggiornato !== data.aggiornato) store(key, { t: Date.now(), aggiornato: data.aggiornato, giorni: snapshot(data) });
  if (base && base.aggiornato === data.aggiornato)
    return { title: `Da quando sei passato, ${whenText(base.t)}`, items: [], same: true };
  if (base) return { title: `Da quando sei passato, ${whenText(base.t)}`, items: changes(base.giorni, data.giorni, today) };
  // prima visita: lo storico pubblicato dice com'era la previsione circa un giorno fa
  const target = Date.parse(data.aggiornato) - 24 * 36e5;
  const prev = [];
  let when = null;
  for (const [day, snaps] of Object.entries(data.storia || {})) {
    let best = null;
    for (const s of snaps) {
      const t = Date.parse(s[0].replace("Z", ":00Z"));
      if (t <= target + 3 * 36e5 && (!best || t > best.t)) best = { t, s };
    }
    if (best) { prev.push({ data: day, min: best.s[1], max: best.s[2], p: best.s[3], codice: best.s[5] }); when = when || best.t; }
  }
  if (!prev.length) return null;
  // per i comuni delle zone lo storico ha l'icona della quota della zona: la neve non si confronta
  return { title: "Rispetto a ieri", items: changes(prev, data.giorni, today, !!data.zona), first: true };
}

// ---------- disegno ----------
const hourNow = () => +fClock.format(new Date()).slice(0, 2);
/** Righe dell'ora per ora ancora da venire (per oggi si parte dall'ora in corso). */
function hoursLeft(d) {
  const rows = d.ore || [];
  if (d.data !== romeDate()) return rows;
  const h = hourNow();
  return rows.filter((r) => r[0] + r[8] > h);
}

function changesBlock(note) {
  if (!note) return "";
  if (note.same) return "";
  if (!note.items.length) return "";  // niente di importante è cambiato: non serve dirlo
  return `<section class="changes" aria-live="polite"><h2>${esc(note.title)}</h2><ul>${note.items.map((t) => `<li>${t}</li>`).join("")}</ul></section>`;
}



function whyText(r, d, prevName) {
  const dir = r.dir == null ? null : Math.round(((r.dir % 360) + 360) % 360 / 45) % 8;
  const from = dir == null ? "" : ` da ${CARD[dir]}, ${ORIGIN[dir]}`;
  const fascia = { 6: "di notte", 12: "al mattino", 18: "nel pomeriggio", 0: "la sera" }[new Date(r.ora).getUTCHours()] || "";
  switch (r.tipo) {
    case "freddo": return `Arriva aria più fredda${from}: a 1.500 metri di quota la temperatura scende di ${r.delta} gradi rispetto a ${prevName}.`;
    case "caldo": return `Arriva aria più calda${from}: a 1.500 metri di quota la temperatura sale di ${r.delta} gradi rispetto a ${prevName}.`;
    case "neve": return `Lo zero termico scende intorno ai ${num(r.zero)} m: la neve può arrivare fino a circa ${num(Math.max(r.zero - 300, 0))} m.`;
    case "temporali": return `L'aria è instabile e carica di energia: possibili temporali${r.cape >= 1500 ? ", anche forti" : ""}.`;
    case "vento": return "È una giornata di vento forte: nella carta vedi dove soffia di più.";
    case "bassa": return `Una zona di bassa pressione (${r.hpa} hPa) passa vicino e porta nuvole e piogge.`;
    case "alta": return `L'alta pressione (${r.hpa} hPa) tiene lontane le perturbazioni.`;
    case "pioggia": return `Passa una perturbazione: piove soprattutto ${fascia}.`;
    default: return "";
  }
}

function scenarios(d) {
  const r = d.pioggia || {};
  if (!r.membri) return `<p class="muted">Per questo giorno non ci sono gli scenari dell'ensemble: la probabilità viene dal confronto tra i modelli.</p>`;
  const all = [];
  for (const [sid, list] of Object.entries(r.membri)) for (const mm of list) if (mm != null) all.push({ sid, mm });
  all.sort((a, b) => a.mm - b.mm);
  const cls = (mm) => (mm < 1 ? "f0" : mm < 5 ? "f1" : mm < 15 ? "f2" : "f3");
  const per = Object.entries(r.membri).map(([sid, list]) => {
    const k = list.filter((x) => x != null && x >= 1).length;
    return `${k} su ${list.length} del ${W[sid] || sid}`;
  });
  const dots = all.map((m) => `<i class="${cls(m.mm)}" title="${m.mm.toFixed(1).replace(".", ",")} mm (${W[m.sid] || m.sid})"></i>`).join("");
  const k = r.scenari ?? r.futuri;
  return `<p>Piove almeno 1 mm in <b>${k} scenari su ${r.su}</b>: ${per.join(" e ")}.</p>
    <div class="dots" role="img" aria-label="${k} scenari con pioggia su ${r.su}">${dots}</div>
    <p class="legend"><span><i class="f0"></i>asciutto</span><span><i class="f1"></i>1–5 mm</span><span><i class="f2"></i>5–15 mm</span><span><i class="f3"></i>oltre 15 mm</span></p>`;
}

function historyBlock(data, d) {
  const snaps = (data.storia || {})[d.data] || [];
  if (snaps.length < 2) return `<p class="muted">Lo storico di questo giorno si sta ancora raccogliendo: ogni aggiornamento aggiunge un punto.</p>`;
  const W0 = 320, H0 = 128, padL = 28, padR = 8, top = 8, mid = 76, bot = 110;
  const ts = snaps.map((s) => Date.parse(s[0].replace("Z", ":00Z")));
  const t0 = ts[0], t1 = Math.max(ts[ts.length - 1], t0 + 1);
  const x = (t) => padL + ((t - t0) / (t1 - t0)) * (W0 - padL - padR);
  const temps = snaps.flatMap((s) => [s[1], s[2]]).filter((v) => v != null);
  const lo = Math.min(...temps) - 1, hi = Math.max(...temps) + 1;
  const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (mid - top);
  const poly = (k, cls) => {
    const p = snaps.map((s, i) => (s[k] != null ? `${x(ts[i]).toFixed(1)},${y(s[k]).toFixed(1)}` : null)).filter(Boolean);
    return p.length > 1 ? `<polyline points="${p.join(" ")}" class="${cls}"/>` : "";
  };
  const bars = snaps.map((s, i) => (s[3] == null ? "" : `<rect x="${(x(ts[i]) - 2).toFixed(1)}" y="${(bot - (s[3] / 100) * 26).toFixed(1)}" width="4" height="${((s[3] / 100) * 26).toFixed(1)}" class="h-rain"/>`)).join("");
  const first = snaps[0], last = snaps[snaps.length - 1];
  const ticks = [lo + 1, hi - 1].map((v) => `<text x="${padL - 6}" y="${(y(v) + 4).toFixed(1)}" class="h-tick" text-anchor="end">${deg(v)}</text>`).join("");
  const svg = `<svg viewBox="0 0 ${W0} ${H0}" class="hist" role="img" aria-label="Come è cambiata la previsione">
    ${ticks}<line x1="${padL}" x2="${W0 - padR}" y1="${bot}" y2="${bot}" class="h-axis"/>${bars}${poly(2, "line line-max")}${poly(1, "line line-min")}
    <text x="${padL}" y="${H0}" class="h-tick">${esc(whenText(ts[0]))}</text>
    <text x="${W0 - padR}" y="${H0}" class="h-tick" text-anchor="end">ora</text></svg>`;
  const parts = [];
  if (first[2] != null && last[2] != null) parts.push(`massima ${deg(first[2])}, ora ${deg(last[2])}`);
  if (first[3] != null && last[3] != null) parts.push(`pioggia ${Math.round(first[3])}%, ora ${Math.round(last[3])}%`);
  return `<p>${esc(cap(whenText(ts[0])))} la previsione diceva: ${parts.join("; ")}.</p>${svg}
    <p class="legend"><span><i class="lg-max"></i>massima</span><span><i class="lg-min"></i>minima</span><span><i class="f2"></i>probabilità di pioggia</span></p>`;
}



const ARROW = (dir) => `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" class="w-arr" style="transform:rotate(${Math.round(dir + 180)}deg)"><path d="M6 1.2 9.6 10 6 8 2.4 10z"/></svg>`;
/** Ora per ora (oppure ogni 3 ore): ora, icona, temperatura, pioggia, vento. */
function hoursBlock(d, today) {
  const rows = hoursLeft(d);
  if (!rows.length) return "";
  const step = rows[0][8];
  const nowH = hourNow();
  const temps = rows.map((r) => r[1]).filter((v) => v != null);
  const lo = Math.min(...temps), hi = Math.max(...temps);
  const waves = C.data && C.data.mare_km != null && rows.some((r) => r[9] != null);
  const cells = rows.map((r) => {
    const [h, t, mm, , kmh, dir, code, night, st, swh] = r;
    const rate = (mm || 0) / st;
    const lift = t == null || hi === lo ? 0 : ((t - lo) / (hi - lo)) * 14;
    const isNow = d.data === today && h === nowH;
    const wind = kmh == null ? "" : `<span class="h-w${kmh >= 30 ? " strong" : ""}" title="Vento ${num(kmh)} km/h">${dir == null ? "" : ARROW(dir)}${num(kmh)}</span>`;
    return `<li class="${night ? "night" : ""}${rate >= 0.2 ? " wet" : ""}">
      <span class="h-h">${isNow ? "Ora" : step === 1 ? h : String(h).padStart(2, "0") + ":00"}</span>
      ${icon(code, 30, !!night)}
      <span class="h-t" style="transform:translateY(${(-lift).toFixed(1)}px)">${deg(t)}</span>
      <span class="h-r" title="${esc(code === "neve" ? `${dec1((mm || 0) * SNOW_CM)} cm di neve` : mmText(mm))}"><i style="height:${Math.min(22, rate >= 0.1 ? 3 + (rate / 4) * 19 : 0).toFixed(1)}px"></i><small>${mm >= 0.1 ? (code === "neve" ? dec1(mm * SNOW_CM) : mmText(mm).replace(" mm", "")) : ""}</small></span>
      ${wind}${waves ? `<span class="h-s" title="Onde ${swh == null ? "–" : mText(swh)}">${swh == null ? "" : swh.toFixed(1).replace(".", ",")}</span>` : ""}
    </li>`;
  }).join("");
  const sun = d.alba ? `<span class="sun">Alba ${d.alba.replace(/^0/, "")}, tramonto ${d.tramonto.replace(/^0/, "")}</span>` : "";
  return `<div class="hours"><div class="h-head"><h3>${step === 1 ? "Ora per ora" : "Ogni 3 ore"}</h3>${sun}</div>
    <ol class="h-strip${waves ? " sea" : ""}" aria-label="${step === 1 ? "Previsione ora per ora" : "Previsione ogni 3 ore"}">${cells}</ol>
    <p class="h-note">${rows.some((r) => r[6] === "neve" && r[2] >= 0.1) ? "Neve in cm e pioggia in mm" : "Millimetri di pioggia"} ${step === 1 ? "nell'ora" : "nelle 3 ore"}, vento in km/h${waves ? ", onde in metri" : ""}.</p></div>`;
}

function search(placeholder = "Cerca un comune o una località", extra = "") {
  return `<div class="search" role="search">
    <div class="combo">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
      <input type="search" id="q" autocomplete="off" spellcheck="false" placeholder="${placeholder}" aria-label="${placeholder}"
        role="combobox" aria-expanded="false" aria-controls="qList" aria-autocomplete="list">
      <ul id="qList" role="listbox" hidden></ul>
    </div>
    <button type="button" class="near" id="near" aria-label="Vicino a me">${locIcon()}<span>Vicino a me</span></button>${extra}
  </div>
  <p class="loc-msg" id="locMsg" role="status"></p>`;
}
const locIcon = () => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/></svg>`;

function wireSearch(root) {
  const q = root.querySelector("#q"), list = root.querySelector("#qList");
  if (!q) return;
  let items = [], act = -1;
  // finché gli elenchi non sono arrivati si cerca tra i capoluoghi, e si dice che la ricerca non è finita
  let places = C.places || prepComuni(C.index.luoghi), pending = null, failed = false;
  const ready = () => C.places && (C.places.full || !C.index.elenchi?.localita);
  const more = () => {
    if (ready() || pending) return;
    failed = false;
    pending = (async () => {
      if (!C.places) { C.places = places = prepComuni(await loadComuni()); if (document.activeElement === q) render(); }
      if (C.index.elenchi?.localita) {
        const loc = await loadLocalita();
        if (!C.places.full) { C.places = C.places.concat(prepLocalita(loc)); C.places.full = true; }
      }
      places = C.places;
    })().catch(() => { failed = true; }).finally(() => { pending = null; if (document.activeElement === q) render(); });
  };
  q.addEventListener("focus", more);
  const pick = (p) => { list.hidden = true; q.setAttribute("aria-expanded", "false"); C.go(p.id); };
  const render = () => {
    const v = norm(q.value);
    if (!v) { list.hidden = true; q.setAttribute("aria-expanded", "false"); return; }
    items = findPlaces(places, v);
    act = items.length ? 0 : -1;
    const row = (p, i) => `<li role="option" id="opt${i}" aria-selected="${i === act}" data-i="${i}">${esc(p.nome)}${p.altro && p.comune && !norm(p.nome).includes(v) && norm(p.altro).includes(v) ? ` (${esc(p.altro)})` : ""} <span>${
      p.comune ? `${esc(p.comune.nome)} (${esc(p.sigla)})` : `${esc(p.sigla)}, ${esc(p.regione)}`}</span></li>`;
    const note = ready() ? (!items.length ? "Nessun luogo con questo nome. Controlla come l'hai scritto."
        : items.hidden > 0 ? "Ci sono altri luoghi con questo nome: aggiungi il comune o la provincia." : "")
      : failed ? "Non riesco a scaricare l'elenco completo dei luoghi. Controlla la connessione e scrivi ancora."
      : "Cerco tra tutti i comuni e le località…";
    list.innerHTML = items.map(row).join("") + (note ? `<li class="none">${note}</li>` : "");
    list.hidden = false;
    q.setAttribute("aria-expanded", "true");
    q.setAttribute("aria-activedescendant", act >= 0 ? "opt0" : "");
  };
  q.addEventListener("input", () => { more(); render(); });
  q.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!items.length) return;
      e.preventDefault();
      act = (act + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      [...list.children].forEach((li, i) => li.setAttribute("aria-selected", i === act));
      q.setAttribute("aria-activedescendant", "opt" + act);
    } else if (e.key === "Enter" && act >= 0 && items[act]) { e.preventDefault(); pick(items[act]); }
    else if (e.key === "Escape") { list.hidden = true; q.setAttribute("aria-expanded", "false"); }
  });
  list.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pick(items[+li.dataset.i]); } });
  q.addEventListener("blur", () => setTimeout(() => { list.hidden = true; q.setAttribute("aria-expanded", "false"); }, 150));
  root.querySelector("#near").addEventListener("click", () => locate(root));
}

// ---------- la ricerca dei luoghi ----------
const ALTRI_NOMI = { peio: "Pejo", sesto: "Sesto Pusteria" };  // comuni scritti spesso in un altro modo
const prepComuni = (arr) => arr.map((p) => ({ p, n: norm(p.nome), a: norm(`${p.altro || ""} ${ALTRI_NOMI[p.id] || ""}`), z: norm(`${p.provincia} ${p.sigla}`), w: 2 }));
/** Le località si preparano senza creare un oggetto per ognuna: si fa solo per quelle mostrate. `w` è quanto sono note. */
function prepLocalita(loc) {
  const here = C.data || (store("citta") && C.comuniById?.get(String(store("citta")).split("/")[0]));
  const ctx = new Map();
  return loc.map((l) => {
    const { c, r } = l;
    let t = ctx.get(c);
    if (!t) ctx.set(c, t = { z: norm(`${c.nome} ${c.provincia} ${c.sigla}`), near: here && km(here, c) < 40 ? 1 : 0 });
    return { l, n: norm(r[0]), a: r[7] ? norm(r[7]) : "", z: t.z, w: [0, 0.3, 1, 1.9][r[4]] + t.near, known: r[4] === 3 || t.near };
  });
}
/** Gli 8 luoghi che assomigliano di più a quello scritto. A parità, prima i comuni, le località note e quelle vicine. */
function findPlaces(places, v) {
  const words = v.split(" "), joined = v.replace(/ /g, ""), best = [];
  let same = 0;
  for (const x of places) {
    if (v.length < 3 && x.w < 1.9) continue;
    const n = x.n, a = x.a;
    let r;
    // una piccola frazione lontana con lo stesso nome viene dopo i comuni che iniziano così (Cortina d'Ampezzo)
    if (n === v || a === v) { same++; r = x.l && !x.known ? 0.5 : -1; }
    else if (n.startsWith(v)) r = 1;
    else if (n.includes(` ${v}`) || (a && (a.startsWith(v) || a.includes(` ${v}`)))) r = 2;
    else if (joined.length >= 5 && n.length >= joined.length && n.replace(/ /g, "").startsWith(joined)) r = 2;  // "pontedilegno"
    else if (words.length > 1 && words.every((w) => ` ${n} ${a} ${x.z}`.includes(` ${w}`)) && words.some((w) => ` ${n} ${a}`.includes(` ${w}`))) r = 2;
    else if (v.length >= 3 && n.includes(v)) r = 4;
    else if (!x.l && ` ${x.z}`.includes(` ${v}`)) r = 6;  // la provincia
    else continue;
    const s = r - x.w;
    if (best.length === 8 && (s > best[7].s || (s === best[7].s && n >= best[7].x.n))) continue;
    let i = best.length;
    while (i && (s < best[i - 1].s || (s === best[i - 1].s && n < best[i - 1].x.n))) i--;
    best.splice(i, 0, { x, s });
    if (best.length > 8) best.pop();
  }
  const out = best.map(({ x }) => x.p || locality(x.l));
  out.hidden = same - best.filter(({ x }) => x.n === v || x.a === v).length;  // omonimi rimasti fuori
  return out;
}

function locate(root) {
  const msg = root.querySelector("#locMsg");
  if (!navigator.geolocation) { msg.textContent = "Questo browser non permette di leggere la posizione: cerca la città per nome."; return; }
  msg.textContent = "Cerco la tua posizione…";
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    let list = C.index.luoghi;
    try { list = await loadComuni(); } catch (e) { /* si ripiega sui capoluoghi */ }
    let best = null;
    for (const p of list) { const d = km(me, p); if (!best || d < best.d) best = { p, d }; }
    if (!best) return;
    if (best.d > 25) store("nota", `Sembri fuori dall'Italia: il comune più vicino che conosciamo è ${best.p.nome}, a ${Math.round(best.d)} km.`);
    C.go(best.p.id);
  }, (err) => {
    msg.textContent = err.code === 1
      ? "Non hai dato il permesso di leggere la posizione: cerca la città per nome."
      : "Non riesco a trovare la posizione adesso: cerca la città per nome.";
  }, { timeout: 12000, maximumAge: 600000 });
}

// ---------- preferiti ----------
const favs = () => (Array.isArray(store("preferiti")) ? store("preferiti") : []);
const isFav = (id) => favs().some((f) => f.id === id);
function toggleFav(data) {
  const name = data.nome.split("/")[0];
  const list = isFav(data.id) ? favs().filter((f) => f.id !== data.id) : [...favs(), { id: data.id, nome: name }];
  store("preferiti", list.slice(-12));
  return isFav(data.id);
}
function fansExplain() {
  const fan = (k) => window.Ventaglio.parti.ventaglietto(k, 92);
  return `<div class="fans">
    <figure>${fan("deciso")}<figcaption><b>Chiuso</b>previsione sicura</figcaption></figure>
    <figure>${fan("quasi")}<figcaption><b>Socchiuso</b>abbastanza sicura</figcaption></figure>
    <figure>${fan("aperto")}<figcaption><b>Aperto</b>ancora incerta</figcaption></figure>
  </div>`;
}

// ---------- scheda da condividere ----------

// ---------- pagine ----------


/** Quando è arrivato l'ultimo dato di ogni fonte, da data/stato.json. */
function stateBlock(st) {
  if (!st || !st.fonti) return "";
  const rows = st.fonti.map((f) => {
    const h = (Date.now() - Date.parse(f.ultimo)) / 36e5, late = h > f.limite_ore;
    const ago = h < 1 ? "meno di un'ora fa" : h < 48 ? `${Math.round(h) === 1 ? "un'ora" : `${Math.round(h)} ore`} fa` : `${Math.round(h / 24)} giorni fa`;
    return `<li class="${late ? "late" : ""}"><b>${esc(f.nome)}</b><span>${f.tipo === "modello" ? "corsa di " : ""}${ago}${late ? ", in ritardo" : ""}</span></li>`;
  }).join("");
  return `<h3>Quanto sono freschi i dati</h3>
    <p>L'ultimo arrivo di ogni fonte. I modelli escono ogni 6 o 12 ore e sono pronti alcune ore dopo la loro corsa. Se una fonte si ferma, Ventaglio usa le altre.</p>
    <ul class="stato">${rows}</ul>`;
}
function infoPage(st, open) {
  const sez = (id, title, body) => `<details class="altro" id="cf-${id}"${id === open ? " open" : ""}><summary>${title}<svg class="ic" width="20" height="20" viewBox="0 0 24 24" stroke-width="2.6" aria-hidden="true"><path d="M6 9.500L12 15.500L18 9.500"/></svg></summary><div>${body}</div></details>`;
  return `<article class="info">
    <h1>Come funziona Ventaglio</h1>
    <p class="lede">Una previsione del tempo non è mai una certezza. Ventaglio ti dice, giorno per giorno, quanto puoi fidarti.</p>
    ${fansExplain()}
    <p>Per ogni giorno non c'è una sola previsione ma tante: 81 scenari, cioè simulazioni dell'atmosfera che partono da condizioni appena diverse.
      Se arrivano tutti allo stesso tempo, il ventaglio di quel giorno è <b>chiuso</b> e la previsione è sicura. Se si dividono, il ventaglio si apre:
      <b>socchiuso</b> quando la previsione è abbastanza sicura, <b>aperto</b> quando il tempo può ancora andare in modi diversi.
      In Giorni lo vedi anche nelle fasce chiare intorno alle temperature: più si allargano, più la previsione può cambiare.</p>
    <p class="motto">${MOTTO}</p>
    ${sez("leggere", "Leggere la previsione", `<h3>Quando il ventaglio è chiuso</h3>
      <p>Il ventaglio è <b>chiuso</b> quando gli scenari vanno d'accordo: piove in meno di 2 su 10 o in più di 8 su 10, e la massima sta in una forbice di 4 gradi.
      Altrimenti è <b>socchiuso</b> o <b>aperto</b>, secondo quanto si dividono.</p>
      <h3>Probabilità a parole</h3>
      <p>La pioggia è <i>quasi certa</i> quando piove almeno 1 mm in 9 scenari su 10 o più, <i>molto probabile</i> da 7 su 10, <i>probabile</i> da 5 su 10,
      <i>possibile</i> da 1 su 4, <i>poco probabile</i> da 1 su 10, altrimenti <i>improbabile</i>. I millimetri sono la media pesata dei modelli.
      Il conto degli scenari, giorno per giorno, è in "Altri dettagli", in fondo a ogni giorno.</p>
      <h3>Ora per ora</h3>
      <p>In Oggi ogni stecca del ventaglio è un'ora: scorri con il dito e il ventaglio gira. Toccando un giorno si apre il suo ventaglio: per oggi, domani e dopodomani ogni ora, poi ogni 3 ore fino al sesto giorno.
      Viene da ICON-EU (ogni ora fino a 3 giorni), ECMWF IFS e GFS (ogni 3 ore). Le ore di pioggia, come "tra le 15 e le 18", sono le ore consecutive
      in cui i modelli fanno cadere almeno 0,2 mm all'ora: sono indicative, soprattutto per i temporali.</p>
      <h3>Dove piove</h3>
      <p>Quando è prevista pioggia, il dettaglio del giorno mostra una carta con le zone dove cade. Fino a 3 giorni viene da ICON-EU, poi da ECMWF; se la previsione è incerta la carta mostra invece
      quanto è probabile la pioggia, contando gli scenari europei. È la pioggia vista dai modelli: un temporale può spostarsi di qualche decina di chilometri.</p>
      <h3>Quando lo saprai</h3>
      <p>Misuriamo, sulle previsioni di oggi per tutte le città, quanto si restringono di solito gli scenari man mano che un giorno si avvicina.
      Da qui stimiamo il giorno in cui la previsione per la tua data dovrebbe diventare decisa e ti suggeriamo di ricontrollare quella sera, quando arrivano le corse del pomeriggio.
      È una stima: a volte una situazione resta incerta fino all'ultimo, e in quel caso te lo diciamo.</p>
      <h3>Cosa è cambiato</h3>
      <p>Il sito conserva ogni aggiornamento della previsione degli ultimi giorni. Per questo può mostrarti come è cambiata la previsione per un giorno e cosa è diverso da ieri.
      Ricorda anche cosa avevi visto all'ultima visita: questa informazione resta solo nel tuo browser, non viene inviata a nessuno, e lo stesso vale per la posizione se la usi per trovare il tuo comune.</p>`)}
    ${sez("dati", "Da dove vengono i dati", `<p>Ogni volta che i centri meteo pubblicano una nuova corsa, il sito scarica i dati e rifà i conti da solo. Usiamo quattro modelli:
      ECMWF IFS (il centro europeo), ECMWF AIFS (il suo modello a intelligenza artificiale), GFS (NOAA, Stati Uniti) e ICON-EU (servizio meteo tedesco, solo i primi 5 giorni).
      Massime, minime e quantità di pioggia sono una media pesata dei quattro, con la temperatura corretta per l'altitudine della città.</p>
      ${stateBlock(st)}
      <h3>Gli scenari</h3>
      <p>Oltre ai modelli "singoli", ECMWF e NOAA fanno girare lo stesso modello molte volte partendo da condizioni leggermente diverse: 50 volte il modello europeo, 31 l'americano.
      Ognuna di queste simulazioni è uno scenario possibile. La probabilità di pioggia è semplicemente il numero di scenari in cui piove almeno 1 mm nella giornata, su 81.
      Le fasce chiare in Giorni mostrano dove cadono massime e minime in 8 scenari su 10.</p>
      <h3>IA contro fisica</h3>
      <p>Ogni giorno confrontiamo le massime e le minime previste da ciascun modello con quelle misurate negli aeroporti italiani, per capire chi ci prende di più:
      il modello a intelligenza artificiale AIFS o i modelli fisici. <a href="#ia-contro-fisica">Guarda la classifica</a>.</p>`)}
    ${sez("comuni", "Comuni e località", `<p>I capoluoghi di provincia hanno una previsione calcolata esattamente nel loro punto. Gli altri comuni sono raggruppati in zone di circa 25 km, la maglia dei modelli globali:
      la previsione si calcola una volta per zona e il sito la adatta alla quota del tuo comune, con temperature più basse di circa 6,5 gradi ogni 1.000 metri
      e la neve al posto della pioggia quando il comune è sopra la quota neve.</p>
    <p>Ci sono anche più di 50.000 frazioni, località di mare e di montagna, quartieri e passi, per esempio
      <a href="#citta/pinzolo/madonna-di-campiglio">Madonna di Campiglio</a> o <a href="#citta/valtournenche/breuil-cervinia">Breuil-Cervinia</a>.
      Ognuno usa la previsione del punto o della zona più vicini, portata alla sua altitudine: a Madonna di Campiglio, 700 metri più in alto di Pinzolo, fa quasi 5 gradi in meno.
      Se un nome si ripete, aggiungi il comune o la provincia: "Villanova Ostuni".</p>`)}
    ${sez("radar", "Radar e allerte", `<p>Il <a href="#radar">radar</a> mostra dove piove adesso, con l'ultima ora animata: sono i dati della rete radar nazionale del Dipartimento della Protezione Civile.
      Le allerte vengono dal bollettino nazionale di criticità idrogeologica e idraulica della Protezione Civile, che esce ogni giorno nel primo pomeriggio e vale per oggi e domani:
      se il tuo comune è in una zona con allerta gialla, arancione o rossa, lo vedi in cima a Oggi: tocca la fascia per la carta delle zone e i consigli. Per le decisioni contano gli avvisi ufficiali della tua regione e del tuo comune.</p>`)}
    ${sez("mare", "Mare, montagna e neve", `<h3>Il mare</h3>
      <p>Per i comuni a meno di 12 km dalla costa Ventaglio mostra lo stato del mare, con le parole della scala Douglas (calmo, poco mosso, mosso, molto mosso, agitato...)
      e l'altezza delle onde, anche ora per ora. Viene dal modello d'onda di ECMWF, ogni 3 ore per 6 giorni, nel punto di mare più vicino al comune:
      è il mare al largo, sotto costa e nelle baie può essere più calmo.</p>
      <h3>Montagna, neve e piste</h3>
      <p>Per i comuni sopra i 700 metri o vicini a un comprensorio sciistico in Oggi c'è il pulsante "Neve e piste": neve in cima e a valle, neve fresca prevista,
      zero termico, temperatura e vento in quota. La pagina <a href="#neve">Neve e piste</a> dice quanti comprensori, impianti e chilometri di piste sono aperti
      e quanta neve c'è a valle e in quota, dai bollettini dei comprensori raccolti da LiftRadar due volte al giorno (per ora Alpi centrali e orientali e Valle d'Aosta).</p>`)}
    ${sez("centraline", "Centraline e webcam", `<h3>Centraline</h3>
      <p>Ventaglio legge più volte l'ora le centraline della rete amatoriale MeteoNetwork. Una centralina può guastarsi, stare al sole o vicino a un muro,
      avere il pluviometro intasato: per questo ogni misura passa dei controlli e chi non li supera non si usa. Si scartano i valori impossibili,
      le misure vecchie di più di 90 minuti, le temperature lontane più di 4° dalla mediana delle centraline vicine (riportate alla stessa quota),
      i salti improvvisi che le vicine non hanno, i sensori bloccati sullo stesso valore per 8 ore e le centraline che negli ultimi 3 giorni sono state
      sempre più calde o più fredde delle vicine di oltre 2,5° (microclima o sensore esposto male: la misura può essere vera, ma non rappresenta la zona).
      La pioggia ha controlli suoi: una centralina che segna pioggia quando intorno non piove, o zero quando intorno piove forte, non mostra la pioggia.</p>
    <p>Con le centraline valide entro 15 km e a quota simile Ventaglio fa tre cose: ti mostra cosa misurano adesso (la mediana, se sono più di una);
      corregge le prossime ore di oggi quando i modelli sbagliano la temperatura di adesso, con una correzione che svanisce in qualche ora; ogni giorno
      confronta le massime e minime previste dai modelli con quelle misurate, zona per zona, per dirti chi ci prende di più vicino a te.
      Le centraline si vedono anche sulla mappa del radar.</p>
      <h3>Webcam</h3>
      <p>
      Le webcam vicine vengono da Windy.com e si guardano senza uscire da Ventaglio. Le trovi in "Tutti i dati".</p>`)}
    ${sez("telefono", "Ventaglio sul telefono", `<h3>Sul telefono, come un'app</h3>
      <p>Ventaglio si installa sulla schermata iniziale e si apre come un'app, anche con la connessione lenta: mostra l'ultima previsione scaricata.
      Su Android e sui computer usa "Installa Ventaglio" in <a href="#luoghi">Luoghi</a>, oppure il menu del browser. Su iPhone e iPad, in Safari: tocca Condividi, poi "Aggiungi alla schermata Home".</p>
      <h3>I tuoi luoghi</h3>
      <p>In <a href="#luoghi">Luoghi</a> cerchi un comune o una frazione e con la stella lo tieni tra i tuoi. Restano solo in questo browser.</p>
      <h3>Condividere la previsione</h3>
      <p>Con il pulsante di condivisione, in alto accanto al nome del comune, ottieni un'immagine pronta per le storie, per un post o da mandare a qualcuno: oggi, un altro giorno, la settimana o la carta della pioggia.
      L'immagine si crea sul tuo telefono e da lì scegli dove pubblicarla.</p>`)}
    ${sez("limiti", "I limiti", `<p>I modelli hanno maglie di 7–25 km: valli strette, coste e temporali locali possono andare diversamente. Le temperature del giorno sono stimate dai valori ogni 6 ore e dai massimi e minimi dei modelli quando ci sono.
      Per chi vuole vedere tutto c'è la sezione <a href="#carte">Carte</a>, con le carte dei modelli, i confronti, gli scenari e i meteogrammi.</p>`)}
    ${sez("fonti", "Fonti e licenze", `<p><a href="https://www.ecmwf.int/en/forecasts/datasets/open-data" target="_blank" rel="noopener">ECMWF Open Data</a> (IFS, AIFS, ENS), licenza <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. NOAA/NCEP (GFS, GEFS), pubblico dominio. Deutscher Wetterdienst (ICON-EU). Elenco dei comuni: dati ISTAT tramite Garda Informatica (licenza MIT). Frazioni e località: <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a> (CC BY 4.0) e Wikidata (CC0).
      Radar e bollettino di criticità: Dipartimento della Protezione Civile, licenza CC BY 4.0. Mappa di base del radar: © OpenStreetMap contributors, © CARTO.
      Onde: modello d'onda ECMWF (Open Data, CC BY 4.0). Comprensori sciistici: LiftRadar, dai bollettini dei comprensori; pericolo valanghe AINEVA ed Euregio.
      Centraline: MeteoNetwork (CC BY 4.0). Webcam: Windy.com.
      Contorni geografici: Natural Earth. Quote dal modello digitale del terreno AWS Terrain Tiles. Previsioni, carte e grafici sono un'elaborazione di questo sito, non prodotti ufficiali degli enti.</p>`)}
  </article>`;
}

// ---------- IA contro fisica ----------
const SHORT = { ecmwf: "ECMWF IFS", aifs: "AIFS", gfs: "GFS", "icon-eu": "ICON-EU", ventaglio: "Ventaglio" };
const LEADS = { 1: "a 1 giorno", 3: "a 3 giorni", 5: "a 5 giorni" };
const MIN_DAYS = 7;
async function loadRanking() {
  if (!C.rank || Date.now() - C.rankAt > 30 * 60e3) {
    C.rank = await getJSON(`data/verifica/classifica.json?u=${encodeURIComponent((C.index && C.index.aggiornato) || Date.now())}`);
    C.rankAt = Date.now();
  }
  return C.rank;
}
const IT_NAMES = { Florence: "Firenze", Milan: "Milano", Naples: "Napoli", Rome: "Roma", Venice: "Venezia", Genoa: "Genova", Turin: "Torino", Forli: "Forlì" };
const stationName = (n) => String(n || "").split(",")[0].replace(/\s+(Arpt|Airport|Intl|Island)\b/g, "").replace("/", " ").trim()
  .replace(/^[A-Za-z]+/, (w) => IT_NAMES[w] || w);
const dec = (v, nd = 1) => (v == null ? "–" : v.toFixed(nd).replace(".", ","));
function nearestStation(cl, p, maxKm = 50) {
  let best = null;
  for (const [icao, st] of Object.entries(cl.stazioni || {})) {
    if (st.lat == null) continue;
    const d = km(p, st);
    if (d <= maxKm && (!best || d < best.d)) best = { icao, st, d };
  }
  return best;
}
function readyDate(cl) {
  const start = cl.dal || romeDate();
  return fDayMonth.format(dateObj(addDays(start, 30)));
}
/** Modelli dal più al meno preciso; con `all` anche la previsione di Ventaglio, che li mescola. */
function sortedModels(t, all) {
  return Object.entries(t || {}).filter(([sid]) => all || sid !== "ventaglio").sort((a, b) => a[1].errore - b[1].errore);
}
const ownError = (t) => {  // quanto sbaglia la previsione che si legge qui
  const v = t && t.ventaglio;
  return v ? ` La previsione di Ventaglio, che mescola i modelli, sbaglia in media di ${dec(v.errore)}°${v.errore_max != null ? ` (massime ${dec(v.errore_max)}°, minime ${dec(v.errore_min)}°)` : ""}.` : "";
};
/** Riquadro nella pagina della città: chi ci prende di più alla stazione più vicina. */
function zoneRank(data) {
  const z = data.classifica;
  const t = z && z.anticipo && z.anticipo["1"];
  const rows = t ? sortedModels(t) : [];
  if (!rows.length) return "";
  const [bid, b] = rows[0];
  const others = rows.slice(1).map(([sid, m]) => `${SHORT[sid] || sid} ${dec(m.errore)}°`).join(", ");
  return `<h3>Chi ci prende di più qui</h3><p>Negli ultimi ${z.giorni} giorni, confrontando le previsioni con ${z.centraline > 1 ? `${z.centraline} centraline` : "una centralina"} di questa zona,
    il più preciso con un giorno di anticipo è <b>${SHORT[bid] || bid}</b>: sbaglia massime e minime in media di ${dec(b.errore)}°${others ? ` (${others})` : ""}.${ownError(t)}
    <a href="#ia-contro-fisica">IA contro fisica</a></p>`;
}
function rankBox(data) {
  const zr = zoneRank(data);
  if (zr) return zr;
  const cl = C.rank;
  if (!cl) return `<h3>Chi ci prende di più</h3><p class="muted">…</p>`;
  const near = nearestStation(cl, data);
  const link = `<a href="#ia-contro-fisica${near ? "/" + near.icao : ""}">IA contro fisica</a>`;
  if ((cl.giorni || 0) < MIN_DAYS) {
    return `<h3>Chi ci prende di più</h3><p>Stiamo confrontando ogni giorno le previsioni dei modelli con le temperature misurate negli aeroporti.
      La classifica sarà affidabile verso il ${esc(readyDate(cl))}. ${link}</p>`;
  }
  const where = near ? `alla stazione di ${esc(stationName(near.st.nome))} (${Math.round(near.d)} km)` : "in Italia";
  const t = near ? near.st.anticipo?.["1"] : cl.italia?.["1"];
  const rows = sortedModels(t);
  if (!rows.length) return "";
  const [bid, b] = rows[0];
  const ai = t.aifs;
  const aiTxt = bid === "aifs" ? "il modello a intelligenza artificiale batte i modelli fisici"
    : ai ? `AIFS, l'intelligenza artificiale, sbaglia in media di ${dec(ai.errore)}°` : "";
  return `<h3>Chi ci prende di più</h3><p>Negli ultimi ${near ? near.st.giorni : cl.giorni} giorni, ${where}, il più preciso con un giorno di anticipo è
    <b>${SHORT[bid]}</b>: sbaglia massime e minime in media di ${dec(b.errore)}°${aiTxt ? `; ${aiTxt}` : ""}.${ownError(t)} ${link}</p>`;
}
const KIND_IT = { ia: "intelligenza artificiale", fisico: "modello fisico", ventaglio: "la previsione che leggi qui" };
function rankingPage(focus) {
  const cl = C.rank;
  const lead = String(C.lead || 1);
  const n = Object.keys(cl.stazioni || {}).length;
  const few = (cl.giorni || 0) < MIN_DAYS;
  const status = few
    ? `<p class="note">Raccolta in corso: ${cl.giorni || 0} ${cl.giorni === 1 ? "giorno verificato" : "giorni verificati"}. La classifica comincia a dire qualcosa dopo una settimana
        e diventa affidabile dopo circa un mese, verso il ${esc(readyDate(cl))}. Fino ad allora i numeri qui sotto sono provvisori.</p>`
    : `<p class="muted">Ultimi ${cl.giorni} giorni, dal ${esc(fDayMonth.format(dateObj(cl.dal)))} al ${esc(fDayMonth.format(dateObj(cl.al)))}.</p>`;
  const tabs = Object.entries(LEADS).map(([k, v]) => `<button type="button" data-lead="${k}" aria-pressed="${k === lead}">${v}</button>`).join("");
  const table = (t, big) => {
    const rows = sortedModels(t, true);
    if (!rows.length) return `<p class="muted">Ancora nessun giorno da confrontare.</p>`;
    const worst = Math.max(...rows.map(([, m]) => m.errore), 0.1);
    return `<ol class="rank${big ? " big" : ""}">${rows.map(([sid, m]) => {
      const bias = Math.abs(m.scarto) >= 0.5 ? ` Tende a prevedere ${m.scarto > 0 ? "più caldo" : "più freddo"} del vero (in media ${dec(Math.abs(m.scarto))}°).` : "";
      const win = m.gare ? ` Il più vicino al vero nel ${Math.round((100 * m.vinti) / m.gare)}% dei casi.` : "";
      return `<li class="${m.tipo === "ventaglio" ? "mix" : m.tipo}"><span class="r-name">${SHORT[sid] || sid}<small>${KIND_IT[m.tipo] || KIND_IT.fisico}</small></span>
        <span class="r-bar"><i style="width:${Math.max(4, (100 * m.errore) / worst)}%"></i></span>
        <span class="r-val">${dec(m.errore)}°</span>${big ? `<span class="r-note">${m.errore_max != null ? `Massime ${dec(m.errore_max)}°, minime ${dec(m.errore_min)}°.` : ""}${win}${bias}</span>` : ""}</li>`;
    }).join("")}</ol>`;
  };
  const cmp = Object.values(cl.italia?.[lead] || {})[0]?.giorni;
  const sameDays = cmp && cmp < (cl.giorni || 0) ? ` Il confronto usa i ${cmp} giorni in cui c'erano tutti questi modelli.` : "";
  const stations = Object.entries(cl.stazioni || {}).sort((a, b) => stationName(a[1].nome).localeCompare(stationName(b[1].nome), "it"));
  const stRows = stations.map(([icao, st]) => {
    const rows = sortedModels(st.anticipo?.[lead]);
    if (!rows.length) return "";
    const [bid, b] = rows[0];
    const { aifs: ai, ventaglio: mix } = st.anticipo[lead];
    return `<tr id="st-${icao}"${icao === focus ? ' class="focus"' : ""}><th scope="row">${esc(stationName(st.nome))}${st.giorni < 20 ? `<small>${st.giorni} giorni</small>` : ""}</th>
      <td><b>${dec(b.errore)}°</b><small>${bid === "ecmwf" ? "ECMWF" : SHORT[bid]}</small></td><td>${ai ? dec(ai.errore) + "°" : "–"}</td><td>${mix ? dec(mix.errore) + "°" : "–"}</td></tr>`;
  }).join("");
  return `<article class="info rankpage">
    <h1>IA contro fisica</h1>
    <p class="lede">AIFS, il modello a intelligenza artificiale del centro europeo ECMWF, contro tre modelli fisici tradizionali.
      Ogni giorno confrontiamo le temperature massime e minime previste con quelle misurate in ${n} aeroporti italiani.</p>
    ${status}
    <div class="seg" role="group" aria-label="Anticipo della previsione">${tabs}</div>
    <h2>Tutta Italia</h2>
    <p class="muted">Errore medio di massime e minime: più corta è la barra, più il modello ci prende.${sameDays}</p>
    ${table(cl.italia?.[lead], true)}
    <h2>Aeroporto per aeroporto</h2>
    <p class="muted">Errore medio in gradi del modello più preciso, dell’intelligenza artificiale e di Ventaglio.</p>
    <table class="tab st-t"><thead><tr><th scope="col">Aeroporto</th><th scope="col">Il migliore</th><th scope="col">AIFS</th><th scope="col">Ventaglio</th></tr></thead><tbody>${stRows}</tbody></table>
    <details class="altro"><summary>Come si calcola<svg class="ic" width="20" height="20" viewBox="0 0 24 24" stroke-width="2.6" aria-hidden="true"><path d="M6 9.500L12 15.500L18 9.500"/></svg></summary><div>
    <p>Le osservazioni sono i bollettini METAR degli aeroporti (NOAA Aviation Weather Center): massima e minima del giorno, in ore UTC, con almeno 18 misure.
      Le previsioni sono quelle delle corse delle 00 UTC, lette nel punto esatto di ogni aeroporto e corrette per la sua quota, con 1, 3 o 5 giorni di anticipo
      (ICON-EU arriva a 5 giorni solo in parte). L'errore è la media delle differenze, in valore assoluto, tra previsto e misurato.
      Si contano solo gli ultimi ${cl.finestra} giorni, quindi la classifica cambia con le stagioni. I modelli si confrontano negli stessi giorni:
      se uno è mancato troppo a lungo resta fuori finché non recupera.</p>
    <p>Ventaglio è la media dei modelli che usiamo per la previsione dei comuni, calcolata con le stesse corse delle 00 UTC.</p></div></details>
  </article>`;
}

// ---------- tutti i comuni e le località ----------
/** Indirizzo di un elenco: con la sua versione si scarica una volta sola, finché non cambia (vedi sw.js). */
function listURL(name) {
  const v = C.index?.elenchi?.[name];
  return `data/citta/${name}.json?${v ? `v=${v}` : `u=${encodeURIComponent(C.index?.aggiornato || "")}`}`;
}
const comune = (r, F, [provincia, regione]) => ({ id: r[F.id], nome: r[F.nome], altro: r[F.altro] || null, sigla: r[F.sigla], provincia, regione,
  lat: r[F.lat], lon: r[F.lon], alt: r[F.alt], file: r[F.file], mare: F.mare == null ? null : r[F.mare] });
async function loadComuni() {
  if (C.comuni) return C.comuni;
  const raw = await getJSON(listURL("comuni"));
  const F = Object.fromEntries(raw.campi.map((k, i) => [k, i]));
  C.comuni = raw.comuni.map((r) => comune(r, F, raw.province[r[F.sigla]] || ["", ""]));
  C.comuniById = new Map(C.comuni.map((c) => [c.id, c]));
  return C.comuni;
}
// come slug() in meteo/luoghi.py
const slug = (s) => s.split("/")[0].normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Frazioni, località turistiche, quartieri e passi, per comune: { comune, r: riga dell'elenco }. */
async function loadLocalita() {
  if (C.loc) return C.loc;
  if (!C.index?.elenchi?.localita) return [];  // dati di prima delle località
  await loadComuni();
  const raw = await getJSON(listURL("localita"));
  C.locFile = raw.file;
  C.locBy = raw.localita;
  C.loc = [];
  for (const [id, rows] of Object.entries(raw.localita)) {
    const c = C.comuniById.get(id);
    if (c) for (const r of rows) C.loc.push({ c, r });
  }
  return C.loc;
}
/** Una località come un comune: stessa forma, più il comune in cui si trova. L'identificativo è "comune/nome". */
function locality({ c, r }) {
  const [nome, dlat, dlon, alt, noto, file, mare, altro] = r;
  return { id: `${c.id}/${slug(nome)}`, nome, altro: altro || null, sigla: c.sigla, provincia: c.provincia, regione: c.regione,
    lat: Math.round((c.lat + dlat / 1000) * 1e4) / 1e4, lon: Math.round((c.lon + dlon / 1000) * 1e4) / 1e4, alt, noto,
    file: typeof file === "string" ? file : C.locFile[file], mare: mare ?? null, comune: { id: c.id, nome: c.nome.split("/")[0] } };
}
/** Un luogo dall'identificativo: comune ("pinzolo") o località ("pinzolo/madonna-di-campiglio"). Null se non esiste. */
async function findPlace(id) {
  if (!C.comuni && C.index?.elenchi?.diretti) {
    try { return await findDirect(id); } catch (e) { /* si passa dagli elenchi interi */ }
  }
  await loadComuni();
  if (!id.includes("/")) return C.comuniById.get(id) || null;
  await loadLocalita();
  const [com, name] = id.split("/");
  const r = (C.locBy?.[com] || []).find((x) => slug(x[0]) === name);
  return r ? locality({ c: C.comuniById.get(com), r }) : null;
}
const DIRECT_F = { id: 0, nome: 1, altro: 2, sigla: 3, lat: 4, lon: 5, alt: 6, file: 7, mare: 8 };
const directPart = (id) => [...id].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 64, 0);  // come direct_part() in meteo/citta.py
/** Come findPlace, ma scarica solo la piccola parte di elenco che contiene quel comune e le sue località. */
async function findDirect(id) {
  const [com, name] = id.split("/");
  const part = await getJSON(`data/citta/diretti/${directPart(com)}.json?v=${C.index.elenchi.diretti}`);
  const row = part.comuni.find((r) => r[0] === com);
  if (!row) return null;
  const c = comune(row, DIRECT_F, row.slice(9));
  if (!name) return c;
  const r = (part.localita[com] || []).find((x) => slug(x[0]) === name);
  return r ? locality({ c, r }) : null;
}
/** Adatta la previsione di una zona alla quota del comune (temperature) e ricalcola pioggia o neve. */
function adapt(zone, c) {
  const d = JSON.parse(JSON.stringify(zone));
  const dz = zone.alt != null && c.alt != null ? 0.0065 * (zone.alt - c.alt) : 0;
  const sh = (v) => (v == null ? v : Math.round((v + dz) * 10) / 10);
  // come sky_code in meteo/citta.py: "possibile" sono i rovesci (probabilità sotto il 50%), il resto è precipitazione probabile
  const snowCode = (code, tmax, n, mm, p) => {
    const possible = code === "rovesci" || code === "rovesci-neve" || (code === "pioggia-neve" && p != null && p < 50);
    if (!(RAINY.includes(code) || possible || code === "temporale") || !n || c.alt == null) return code;
    const kind = tmax != null && tmax >= 6 ? null : n.quota <= c.alt + 50 ? "neve" : n.quota <= c.alt + 350 ? "mista" : null;
    if (kind === "neve") return possible ? "rovesci-neve" : "neve";
    if (kind === "mista") return "pioggia-neve";
    if (!SNOWY.includes(code)) return code;  // pioggia, rovesci e temporali restano tali
    return possible ? "rovesci" : (mm ?? 0) >= 15 ? "pioggia-forte" : "pioggia";  // la zona è più in alto: qui piove
  };
  for (const g of d.giorni) {
    g.min = sh(g.min); g.max = sh(g.max);
    if (g.min_f) g.min_f = g.min_f.map(sh);
    if (g.max_f) g.max_f = g.max_f.map(sh);
    for (const m of Object.values(g.modelli || {})) { m.min = sh(m.min); m.max = sh(m.max); }
    g.codice = snowCode(g.codice, g.max, g.neve, g.pioggia?.mm, g.pioggia?.p);
    (g.fasce || []).forEach((f) => { if (f) { f.t = f.t == null ? f.t : Math.round(f.t + dz); f.codice = snowCode(f.codice, f.t, g.neve, (f.mm ?? 0) * 4, f.p); } });
    if (g.neve && g.max != null && g.max > 6) g.neve.suolo = 0;
    for (const r of g.ore || []) {  // [ora, t, mm, nubi, km/h, dir, icona, notte, passo]
      if (r[1] != null) r[1] = Math.round(r[1] + dz);
      if (RAINY.includes(r[6]) || r[6] === "rovesci") {
        const heavy = (r[2] || 0) / (r[8] || 1) >= 4;
        const code = snowCode(r[6] === "rovesci" ? "pioggia" : r[6], r[1], g.neve, heavy ? 99 : 0, 100);
        r[6] = code === "pioggia" && r[6] === "rovesci" ? "rovesci" : code;
      }
    }
  }
  for (const snaps of Object.values(d.storia || {})) for (const s of snaps) { s[1] = sh(s[1]); s[2] = sh(s[2]); }
  if (c.mare == null) for (const g of d.giorni) { delete g.mare; for (const r of g.ore || []) r.length = Math.min(r.length, 9); }
  Object.assign(d, { mare_km: c.mare, id: c.id, nome: c.nome, altro: c.altro, sigla: c.sigla, provincia: c.provincia, regione: c.regione,
    lat: c.lat, lon: c.lon, alt: c.alt, comune: c.comune || null, zona: { id: zone.id, comuni: zone.comuni, alt: zone.alt } });
  // molto più in alto del punto della previsione la neve al suolo dei modelli non vale
  if (c.comune && zone.alt != null && c.alt != null && c.alt - zone.alt > 400) for (const g of d.giorni) if (g.neve) g.neve.suolo = null;
  return d;
}

// ---------- interfaccia pubblica ----------
async function loadIndex(force) {
  if (!C.index || force) C.index = await getJSON(`data/citta/indice.json?t=${Date.now()}`);
  return C.index;
}

/** Le misure di adesso dalle centraline vicine: mediana riportata alla quota del comune. */
function misura(data) {
  const near = nearStations(data);
  if (!near.length) return null;
  const adj = (s, v) => (v == null ? null : v - 0.0065 * ((data.alt ?? s.quota ?? 0) - (s.quota ?? data.alt ?? 0)));
  const ts = near.map(({ s }) => adj(s, s.t));
  // se le centraline vicine non sono d'accordo si dice, invece di fare una media che non esiste
  if (near.length >= 2 && Math.max(...ts) - Math.min(...ts) > 2.5) return { t: null, scarto: [Math.min(...ts), Math.max(...ts)], n: near.length };
  const ora = Math.max(...near.map(({ s }) => Date.parse(s.ora.replace("Z", ":00Z"))));
  const estremo = (k) => {  // come estremo() in meteo/citta.py: prima le centraline entro 5 km, e solo se vanno d'accordo
    for (const max of [5, 99]) { const g = near.filter(({ s, d }) => d <= max && s[k] != null).map(({ s }) => adj(s, s[k])); if (g.length && Math.max(...g) - Math.min(...g) <= 3) return med(g); }
    return null;
  }, lo = estremo("tmin"), hi = estremo("tmax"), due = lo != null && hi != null;
  return { t: med(ts), min: due ? lo : null, max: due ? hi : null, pioggia: med(near.map(({ s }) => s.pioggia_oggi)),
    umidita: med(near.map(({ s }) => s.umidita)), n: near.length, nome: stationTitle(near[0].s.nome), ora: fClock.format(new Date(ora)), fa: (Date.now() - ora) / 6e4 };
}
/** "Altri dettagli" di un giorno: perché, ora per ora, montagna, scenari e storia della previsione. */
function altriDettagli(data, d, prevName, today) {
  const list = (d.perche || []).filter((r) => r.tipo !== "neve" || SNOWY.includes(d.codice)), why = list.length ? whyText(list[0], d, prevName) : "";
  return `${why ? `<p class="why">${esc(why)}</p>` : ""}${hoursBlock(d, today)}${mountainBlock(d, data)}
    <h3>Gli ${d.pioggia?.su || 81} scenari</h3>${scenarios(d)}<h3>Come è cambiata la previsione</h3>${historyBlock(data, d)}<div id="rankBox">${rankBox(data)}</div>`;
}

/** Il file della previsione di un luogo: { p, comune, file }, o null se il luogo non esiste. */
async function dove(id) {
  await loadIndex();
  const p = C.index.luoghi.find((x) => x.id === id);
  if (p) return { p, comune: null, file: `citta/${id}` };
  const comune = await findPlace(id);
  return comune && { p: comune, comune, file: comune.file };
}
async function leggi({ comune, file }) {
  const data = await getJSON(`data/${file}.json?u=${encodeURIComponent(C.index.aggiornato)}`);
  return comune && (comune.comune || file.startsWith("celle/")) ? adapt(data, comune) : data;
}

window.Citta = {
  /** Per il radar: la scheda di una centralina. */
  stationDetail, stationTitle,
  /** go(id): apre un luogo aggiornando l'indirizzo (la fornisce la pagina principale). */
  init(root, go) { C.root = root; C.go = go; },
  /** Carica la previsione di un luogo. Restituisce { data }, { assente: true } se il luogo non esiste, { errore } se qualcosa non va. */
  async carica(id) {
    const token = (C.loading = id + Date.now());
    if (C.data && C.data.id === id && C.fatto?.v === C.index?.aggiornato && Date.now() - C.fatto.t < 5 * 60e3) return { data: C.data };  // si passa da una schermata all'altra
    let l;
    try { l = await dove(id); } catch (e) { return { errore: C.index ? "Non riesco a trovare questo luogo. Controlla la connessione e riprova." : "La previsione non è ancora pronta. Riprova tra qualche minuto." }; }
    if (!l) return id.includes("/") ? this.carica(id.split("/")[0]) : { assente: true };  // località tolta dall'elenco: il suo comune
    try {
      const [data] = await Promise.all([leggi(l), loadAlerts(), loadSki(), loadStations()]);
      if (C.loading !== token) return { superata: true };
      C.data = data;
      C.fatto = { v: C.index.aggiornato, t: Date.now() };
      loadRanking().then(() => { const box = document.querySelector("#rankBox"); if (box && C.data === data) box.innerHTML = rankBox(data); }).catch(() => {});
      store("citta", id);
      return { data };
    } catch (e) { return { errore: `Non riesco a caricare la previsione di ${l.p.nome.split("/")[0]}. Controlla la connessione e riprova.` }; }
  },
  /** La previsione di un luogo senza aprirlo (per l'elenco dei luoghi). */
  async previsione(id) {
    const l = await dove(id);
    return l && leggi(l);
  },
  async ski() {
    try { await loadIndex(); } catch (e) { /* l'indice serve solo per la data */ }
    await loadSki();
    const draw = () => {
      C.root.innerHTML = skiPage();
      C.root.querySelectorAll("[data-tutti]").forEach((b) => b.addEventListener("click", () => { C.skiAll = b.dataset.tutti === "1"; draw(); }));
      C.root.querySelectorAll("[data-ski]").forEach((a) => a.addEventListener("click", () => { C.skiPick = { id: a.dataset.ski, place: a.hash.replace("#neve/", "") }; }));
    };
    draw();
    document.title = "Neve e piste – Ventaglio";
  },
  async info(open) {
    const st = await getJSON(`data/stato.json?t=${Math.floor(Date.now() / 3e5)}`).catch(() => null);
    C.root.innerHTML = infoPage(st, open);
    const sec = open && C.root.querySelector(`#cf-${CSS.escape(open)}`);
    if (sec) sec.scrollIntoView({ block: "start" });
    document.title = "Come funziona – Ventaglio";
  },
  async ranking(focus) {
    try { await loadIndex(); } catch (e) { /* l'indice serve solo per la data */ }
    try { await loadRanking(); }
    catch (e) { C.root.innerHTML = `<article class="info"><h1>IA contro fisica</h1><p class="note">La classifica non è ancora disponibile: arriva con il prossimo aggiornamento.</p></article>`; return; }
    const draw = () => {
      C.root.innerHTML = rankingPage(focus);
      C.root.querySelectorAll("[data-lead]").forEach((b) => b.addEventListener("click", () => { C.lead = +b.dataset.lead; draw(); }));
      const row = focus && C.root.querySelector(`#st-${focus}`);
      if (row) row.scrollIntoView({ block: "center" });
    };
    draw();
    document.title = "IA contro fisica – Ventaglio";
  },
  /** Vero se è uscito un aggiornamento della previsione: la pagina aperta va ridisegnata. */
  async refresh() {
    if (!C.index) return false;
    const old = C.index.aggiornato;
    try { await loadIndex(true); } catch (e) { return false; }
    return C.index.aggiornato !== old;
  },
  remembered: () => store("citta"),
  /** Luogo da mettere al centro del radar: quello aperto, quello chiesto o l'ultimo visto. */
  async place(id) {
    if (C.data && (!id || C.data.id === id)) return { id: C.data.id, nome: C.data.nome.split("/")[0], lat: C.data.lat, lon: C.data.lon };
    id = id || store("citta");
    if (!id) return null;
    let l; try { l = await dove(id); } catch (e) { return null; }
    return l ? { id: l.p.id, nome: l.p.nome.split("/")[0], lat: l.p.lat, lon: l.p.lon } : null;
  },
  loadIndex, loadStations, stazioni: () => C.st || [], alertOf, alerts: () => C.alerts, nearSki, misura, altriDettagli, stationsBlock, search, wireSearch, favs, isFav, toggleFav,
  luoghi: () => (C.index ? C.index.luoghi : []), versione: () => (C.index && C.index.aggiornato) || "",
  novita: (data) => changesBlock(changeNote(data, romeDate())),
  wireStations(root, data) {
    root.querySelectorAll("button.stc").forEach((b) => b.addEventListener("click", () => {
      const s = (C.st || []).find((x) => x.codice === b.dataset.code);
      if (s) openStation(s, +b.dataset.d, data.nome.split("/")[0]);
    }));
  },
  webcamsIn(box, data) {
    webcams(data).then((list) => {
      if (!box || !box.isConnected) return;
      box.innerHTML = camsBlock(list);
      box.querySelectorAll("button.cam").forEach((b) => b.addEventListener("click", () => openCam(b)));
    }).catch(() => {});
  },
  // testi e conti comuni alle schermate (ventaglio.js, condividi.js)
  h: { esc, num, cap, dec1, romeDate, addDays, dayName, dateObj, km, store, getJSON, whenText, mmText, cmText, rainNoun, hoursLeft, hourNow, LABEL, FASCE, DOUGLAS, AVALANCHE },
};
})();
