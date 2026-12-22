/* Ventaglio – indirizzi, menu e aggiornamento automatico; la sezione Carte con le immagini dei modelli. */
(() => {
"use strict";
const $ = (id) => document.getElementById(id);
const H = 36e5;
const COLORS = { gfs: "#7DBBF0", ecmwf: "#FFC22E", aifs: "#D79BF2", "icon-eu": "#6FD3A0" };  // su fondo scuro
const ENS_DET = { gefs: "gfs", "ecmwf-ens": "ecmwf" };
// schermate dell'app (il resto è la sezione Carte); quelle di LUOGO mostrano la previsione di un comune
const LUOGO = ["citta", "giorni", "giorno", "dati", "allerta", "nevequi", "condividi"];
const CITY_VIEWS = [...LUOGO, "luoghi", "info", "ia", "radar", "centraline", "neve"];
const VOCE = { giorni: "giorni", giorno: "giorni", radar: "radar", centraline: "radar", luoghi: "luoghi", nevequi: "luoghi", neve: "luoghi", info: "luoghi", ia: "luoghi" };
const CHIARE = ["giorni", "giorno", "dati", "luoghi", "info", "ia", "neve", "nevequi", "allerta"];
const S = { m: null, view: "citta", cityId: null, giorno: null, station: null, model: "gfs", a: "gfs", b: "ecmwf", ens: "gefs", product: "spaghetti",
            region: "italia", chart: "z500", valid: null, city: "ostuni", plume: "gefs", playing: false, timer: null };
const css = (v) => getComputedStyle(document.body.classList.contains("lab") ? $("lab") : document.documentElement).getPropertyValue(v).trim();
const cache = new Map();
const json = new Map();
let charts = [];

const fDay = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", timeZone: "UTC" });
const fMonth = new Intl.DateTimeFormat("it-IT", { month: "short", timeZone: "UTC" });
const fLocal = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
const fRun = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" });
const hh = (t) => String(new Date(t).getUTCHours()).padStart(2, "0");
const runLabel = (t) => `${hh(t)}Z di ${fRun.format(new Date(t))}`;
const pad3 = (n) => String(n).padStart(3, "0");
const runId = (t) => new Date(t).toISOString().slice(0, 13).replace(/[-T]/g, "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function ago(t) {
  const min = Math.round((Date.now() - t) / 6e4);
  if (min < 1) return "adesso";
  if (min < 60) return `${min} min fa`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h fa` : `${Math.floor(h / 24)} g fa`;
}

// ---------- dati ----------
async function fetchManifest() {
  const r = await fetch(`data/manifest.json?t=${Date.now()}`, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status);
  const m = await r.json();
  m.ensembles = m.ensembles || {};
  if (m.maps_base && !document.querySelector(`link[href="${m.maps_base}"]`)) {  // le carte stanno su un altro indirizzo: collegamento pronto
    const l = document.createElement("link");
    l.rel = "preconnect"; l.href = m.maps_base;
    document.head.append(l);
  }
  return m;
}
async function getJSON(u) {
  if (!json.has(u)) json.set(u, fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return json.get(u);
}
const order = () => S.m.order || [...Object.keys(S.m.models), ...Object.keys(S.m.ensembles)];
const detIds = () => order().filter((id) => S.m.models[id]);
const ensIds = () => order().filter((id) => S.m.ensembles[id]);
const allRegions = () => S.m.regions.map((r) => r.id);

function panes() {
  if (S.view === "carte") return [{ kind: "det", id: S.model }];
  if (S.view === "confronto") return [{ kind: "det", id: S.a }, { kind: "det", id: S.b }];
  if (S.view === "ensemble") return [{ kind: "ens", id: S.ens }];
  return [];
}
const src = (p) => (p.kind === "det" ? S.m.models[p.id] : S.m.ensembles[p.id]);
const keyOf = (p) => (p.kind === "det" ? S.chart : S.product);
const paneRegions = (p) => (src(p) && src(p).regions) || allRegions();
function okRegions() {
  let r = allRegions();
  for (const p of panes()) r = r.filter((x) => paneRegions(p).includes(x));
  return r;
}
function steps(p) {
  const M = src(p);
  if (!M) return [];
  const run = Date.parse(M.run);
  return M.steps.map((s) => {
    const r = Date.parse(s.run || M.run);
    return { pane: p, id: p.id, h: s.h, run: r, valid: Date.parse(s.valid), lead: (Date.parse(s.valid) - run) / H,
             older: r !== run, charts: new Set(s.charts) };
  });
}
function baseRun() {
  const p = panes()[0];
  return p && src(p) ? Date.parse(src(p).run) : 0;
}
function timeline() {
  const map = new Map();
  panes().forEach((p, i) => {
    for (const s of steps(p)) {
      const o = map.get(s.valid) || { valid: s.valid, by: {} };
      o.by[p.id + "|" + i] = s;
      map.set(s.valid, o);
    }
  });
  const base = baseRun();
  return [...map.values()].sort((a, b) => a.valid - b.valid).map((o) => {
    const list = Object.values(o.by);
    return { ...o, lead: (o.valid - base) / H, older: list.every((s) => s.older),
             has: list.some((s) => s.charts.has(keyOf(s.pane))) };
  });
}
const url = (s) => `${S.m.maps_base || ""}maps/${s.id}/${S.region}/${keyOf(s.pane)}/${pad3(s.h)}.${src(s.pane).ext || "png"}?r=${runId(s.run)}`;

function img(u) {
  let im = cache.get(u);
  if (!im) {
    im = new Image();
    im.decoding = "async";
    im.src = u;
    cache.set(u, im);
    if (cache.size > 400) cache.delete(cache.keys().next().value);
  }
  return im;
}
const ready = (im) => im.complete && im.naturalWidth > 0;
const loaded = (im) => new Promise((res) => {
  if (im.complete) return res();
  im.addEventListener("load", res, { once: true });
  im.addEventListener("error", res, { once: true });
});

// ---------- barra laterale ----------
function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "onclick" || k === "onchange") e[k] = v; else if (v !== false && v != null) e.setAttribute(k, v);
  }
  if (text != null) e.textContent = text;
  return e;
}
function section(title) {
  const s = el("section", { class: "pill-r" });
  s.append(el("h2", {}, title));
  return s;
}
function opt(label, pressed, onclick, disabled, title) {
  const b = el("button", { class: "opt", "aria-pressed": String(!!pressed), title }, label);
  if (disabled) b.disabled = true;
  b.onclick = onclick;
  return b;
}
function modelSelect(label, value, onchange) {
  const wrap = document.createDocumentFragment();
  const id = "sel" + Math.random().toString(36).slice(2, 7);
  wrap.append(el("label", { for: id }, label));
  const sel = el("select", { id });
  for (const m of detIds()) {
    const o = el("option", { value: m }, S.m.models[m].short);
    o.selected = m === value;
    sel.append(o);
  }
  sel.onchange = () => onchange(sel.value);
  wrap.append(sel);
  return wrap;
}
function chartAvailable(c) { return panes().some((p) => (src(p)?.charts || []).includes(c)); }
const chartInRegion = (c, r) => { const ch = S.m.charts.find((x) => x.id === c); return !ch || !ch.regions || ch.regions.includes(r); };

/** Sul telefono le scelte sono file da scorrere: quella attiva si porta in vista. */
function inVista() {
  for (const f of document.querySelectorAll("#side .pill-r")) {
    const b = f.querySelector('[aria-pressed="true"]');
    if (b && f.scrollWidth > f.clientWidth) f.scrollLeft = b.offsetLeft - f.offsetLeft - (f.clientWidth - b.offsetWidth) / 2;
  }
}
function renderSide() {
  const side = $("side");
  side.innerHTML = "";
  if (S.view === "carte") {
    const s = section("Modello");
    for (const m of detIds()) s.append(opt(S.m.models[m].short, m === S.model, () => { S.model = m; update(); }, false, S.m.models[m].label));
    side.append(s);
  } else if (S.view === "confronto") {
    const s = section("Modelli affiancati");
    s.className = "";
    s.append(modelSelect("A sinistra", S.a, (v) => { S.a = v; update(); }));
    s.append(modelSelect("A destra", S.b, (v) => { S.b = v; update(); }));
    side.append(s);
  } else if (S.view === "ensemble") {
    const s = section("Ensemble");
    for (const m of ensIds()) s.append(opt(S.m.ensembles[m].short, m === S.ens, () => { S.ens = m; update(); }, false, S.m.ensembles[m].label));
    side.append(s);
  } else if (S.view === "localita") {
    const s = section("Località");
    for (const c of S.m.cities) s.append(opt(c.name, c.id === S.city, () => { S.city = c.id; renderSide(); inVista(); showLoc(); writeHash(); }));
    side.append(s);
    const e = section("Pennacchio ensemble");
    for (const m of ensIds()) e.append(opt(S.m.ensembles[m].short, m === S.plume, () => { S.plume = m; renderSide(); inVista(); showLoc(); writeHash(); }));
    if (!ensIds().length) e.append(el("p", { class: "note" }, "Gli ensemble non sono ancora stati generati."));
    side.append(e);
    return;
  }
  const ok = okRegions();
  const r = section("Area");
  r.id = "regions";
  for (const reg of S.m.regions) {
    const forModel = ok.includes(reg.id);
    const forChart = S.view === "ensemble" || chartInRegion(S.chart, reg.id);
    r.append(opt(reg.label, reg.id === S.region, () => { S.region = reg.id; update(); }, !(forModel && forChart),
      !forModel ? "Non disponibile per questo modello" : !forChart ? "Questa carta non c'è per quest'area" : null));
  }
  side.append(r);
  if (S.view === "ensemble") {
    const p = section("Prodotto");
    for (const pr of S.m.ens_products || []) p.append(opt(pr.label, pr.id === S.product, () => { S.product = pr.id; update(); }, false, pr.title));
    side.append(p);
    return;
  }
  const c = section("Carta");
  c.id = "charts";
  const sel = el("select", { class: "chartSelect", "aria-label": "Carta" });
  for (const g of S.m.groups) {
    c.append(el("h3", {}, g));
    const og = el("optgroup", { label: g });
    for (const ch of S.m.charts.filter((x) => x.group === g)) {
      const inReg = chartInRegion(ch.id, S.region);
      const av = chartAvailable(ch.id) && inReg;
      c.append(opt(ch.label, ch.id === S.chart, () => { S.chart = ch.id; update(); }, !av,
        av ? ch.title : !inReg ? "Disponibile solo per Italia ed Europa" : "Non disponibile per questo modello"));
      const o = el("option", { value: ch.id }, ch.label);
      o.selected = ch.id === S.chart; o.disabled = !av;
      og.append(o);
    }
    sel.append(og);
  }
  sel.onchange = () => { S.chart = sel.value; update(); };
  side.append(c, sel);
}

function renderRuns() {
  const out = [];
  for (const id of order()) {
    const M = S.m.models[id] || S.m.ensembles[id];
    if (!M) continue;
    const up = Date.parse(M.updated);
    const fresh = Date.now() - up < 3 * H;
    out.push(`<span title="${M.label}: pubblicata ${ago(up)}"><b>${M.short}</b> ${hh(Date.parse(M.run))}Z${fresh ? ' <span class="fresh">nuova</span>' : ""}</span>`);
  }
  $("runs").innerHTML = out.join("");
}

// ---------- carte ----------
function renderTimeline(tl) {
  const box = $("timeline");
  box.innerHTML = "";
  let day = null, slots = null;
  for (const t of tl) {
    const d = new Date(t.valid);
    const key = d.toISOString().slice(0, 10);
    if (key !== day) {
      day = key;
      const col = el("div", { class: "day" });
      col.innerHTML = `<div class="d">${fDay.format(d)} <span>${fMonth.format(d)}</span></div>`;
      slots = el("div", { class: "slots" });
      col.append(slots);
      box.append(col);
    }
    const b = el("button", { class: "slot" + (t.has ? "" : " na") + (t.older ? " older" : "") },
      S.view === "confronto" ? hh(t.valid) : `+${t.lead}`);
    b.title = `${fLocal.format(d)} ora italiana (${hh(t.valid)} UTC)` + (t.older ? " – da una corsa precedente" : "");
    b.dataset.valid = t.valid;
    b.onclick = () => { stop(); S.valid = t.valid; show(); };
    slots.append(b);
  }
}
// larghezza e altezza delle immagini dell'area scelta (nel manifest; per quelli vecchi, le misure di sempre)
const imgSize = () => S.m.regions.find((r) => r.id === S.region)?.px || { italia: [880, 870], emisfero_nord: [880, 900] }[S.region] || [960, 790];
function renderMaps() {
  const box = $("maps");
  const ps = panes();
  box.className = "maps" + (ps.length > 1 ? " two" : "");
  box.innerHTML = "";
  ps.forEach((p, i) => {
    const f = el("figure", { class: "map" });
    f.dataset.key = p.id + "|" + i;
    const [w, h] = imgSize();
    f.style.setProperty("--w", w); f.style.setProperty("--h", h);
    f.innerHTML = `<img alt=""><div class="missing"></div>`;
    box.append(f);
  });
}
function nearest(tl, v) {
  if (!tl.length) return null;
  if (v == null) return tl[0].valid;
  let best = tl[0];
  for (const t of tl) if (Math.abs(t.valid - v) < Math.abs(best.valid - v)) best = t;
  return best.valid;
}
function fixState() {
  if (!S.m.models[S.model]) S.model = detIds()[0];
  if (!S.m.models[S.a]) S.a = detIds()[0];
  if (!S.m.models[S.b]) S.b = detIds()[1] || detIds()[0];
  if (!S.m.ensembles[S.ens]) S.ens = ensIds()[0] || S.ens;
  if (!S.m.ensembles[S.plume]) S.plume = ensIds()[0] || S.plume;
  if (S.view === "ensemble" && !ensIds().length) S.view = "carte";
  if (["carte", "confronto", "ensemble"].includes(S.view)) {
    const ok = okRegions();
    if (!ok.includes(S.region)) S.region = ok[0] || allRegions()[0];
    if (S.view !== "ensemble" && !(chartAvailable(S.chart) && chartInRegion(S.chart, S.region)))
      S.chart = S.m.charts.find((c) => chartAvailable(c.id) && chartInRegion(c.id, S.region))?.id || S.chart;
    if (S.view === "ensemble" && !(S.m.ens_products || []).some((p) => p.id === S.product)) S.product = (S.m.ens_products || [{}])[0].id;
  }
}
const drawn = () => document.body.classList.remove("attesa");  // c'è il contenuto: si può mostrare il piè di pagina
setTimeout(drawn, 6000);
function update() {
  stop();
  const city = CITY_VIEWS.includes(S.view);
  if (!city) S.labView = S.view;
  for (const b of document.querySelectorAll("#labnav button[data-view]")) b.setAttribute("aria-pressed", b.dataset.view === S.view);
  $("menu").innerHTML = Ventaglio.menu(city ? VOCE[S.view] || "citta" : "carte", S.cityId || Citta.remembered());
  document.body.classList.toggle("chiaro", CHIARE.includes(S.view));
  document.body.classList.toggle("lab", !city);
  document.body.classList.toggle("con-piede", ["luoghi", "info", "ia", "neve"].includes(S.view) || !city);
  colore(!city ? "#0F2336" : ["giorni", "nevequi"].includes(S.view) ? "#1767C0" : S.view === "condividi" ? "#13283D" : null);
  $("vista").hidden = !city;
  $("lab").hidden = city;
  if (!city) { Radar.close(); Ventaglio.chiudi(); }
  if (city) { showCity().finally(drawn); return; }
  drawn();
  if (!S.m) {
    $("app").innerHTML = `<div class="empty"><h2>Le carte non sono ancora pronte</h2>
      <p>Il primo aggiornamento parte da solo all'arrivo di una nuova corsa e richiede circa un'ora. Ricarica la pagina più tardi.</p></div>`;
    return;
  }
  fixState();
  renderSide(); inVista();
  document.title = `${{ carte: "Carte dei modelli", confronto: "Confronto tra modelli", ensemble: "Gli scenari", localita: "Meteogramma" }[S.view]} – Ventaglio`;
  const loc = S.view === "localita";
  $("mapview").classList.toggle("hidden", loc);
  $("locview").classList.toggle("hidden", !loc);
  if (loc) { showLoc(); writeHash(); return; }
  const tl = timeline();
  S.valid = nearest(tl, S.valid);
  renderMaps(); renderTimeline(tl); show();
}
function titleOf() {
  if (S.view === "ensemble") return (S.m.ens_products || []).find((p) => p.id === S.product)?.label || "";
  return S.m.charts.find((c) => c.id === S.chart)?.label || "";
}
function show() {
  const tl = timeline();
  const t = tl.find((x) => x.valid === S.valid);
  if (!t) {
    $("lead").textContent = "–";
    $("when").textContent = "Nessuna carta disponibile per questa scelta.";
    return;
  }
  const region = S.m.regions.find((r) => r.id === S.region);
  const d = new Date(t.valid);
  $("lead").textContent = S.view === "confronto" ? `${hh(t.valid)}Z` : `+${t.lead} h`;
  $("when").innerHTML = `${cap(fLocal.format(d))} ora italiana<small>${titleOf()}, ${region.label}. Validità ${hh(t.valid)} UTC.</small>`;
  for (const fig of $("maps").children) {
    const [id, idx] = fig.dataset.key.split("|");
    const p = panes()[+idx], s = t.by[fig.dataset.key], M = src(p);
    const im = fig.querySelector("img"), miss = fig.querySelector(".missing");
    if (!s || !s.charts.has(keyOf(p))) {
      fig.classList.add("off");
      const reach = Math.max(...steps(p).filter((x) => !x.older).map((x) => x.lead));
      miss.textContent = !s
        ? `${M.short} non ha una carta per quest'ora: la sua corsa arriva fino a +${reach} h.`
        : s.h === 0 && /^prec/.test(S.chart)
          ? `“${titleOf()}” parte dalla prima scadenza: all'istante iniziale non c'è ancora pioggia caduta.`
          : `“${titleOf()}” non è disponibile per ${M.short} a questa scadenza.`;
      continue;
    }
    fig.classList.remove("off");
    const u = url(s);
    const pre = img(u);
    im.alt = `Carta ${M.short}: ${titleOf()}, ${region.label}, +${s.h} h`;
    if (ready(pre) || !im.getAttribute("src")) im.src = u;
    else loaded(pre).then(() => { if (S.valid === t.valid) im.src = u; });
  }
  for (const b of document.querySelectorAll(".slot")) {
    const cur = +b.dataset.valid === S.valid;
    if (cur) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    if (cur && !S.playing) {  // scorre solo la striscia, mai la pagina
      const f = $("timeline"), a = b.getBoundingClientRect(), c = f.getBoundingClientRect();
      if (a.left < c.left || a.right > c.right) f.scrollLeft += a.left - c.left - c.width / 2 + a.width / 2;
    }
  }
  const older = Object.values(t.by).filter((s) => s.older);
  const reachOf = (p) => Math.max(...steps(p).filter((x) => !x.older).map((x) => x.lead));
  $("hint").textContent = older.length
    ? `Questa carta viene dalla corsa ${runLabel(older[0].run)} (+${older[0].h} h): la corsa più recente di ${src(older[0].pane).short} arriva fino a +${reachOf(older[0].pane)} h.`
    : "Frecce ← → per cambiare scadenza, barra spaziatrice per l'animazione.";
  writeHash();
  const i = tl.indexOf(t);
  for (const k of [i + 1, i + 2, i - 1]) {
    const n = tl[k];
    if (n) for (const s of Object.values(n.by)) if (s.charts.has(keyOf(s.pane))) img(url(s));
  }
}
function step(dir) {
  const tl = timeline();
  const i = tl.findIndex((x) => x.valid === S.valid);
  if (i < 0) return;
  S.valid = tl[(i + dir + tl.length) % tl.length].valid;
  show();
}

// ---------- animazione ----------
async function tick() {
  if (!S.playing) return;
  const tl = timeline();
  const i = tl.findIndex((x) => x.valid === S.valid);
  const n = tl[(i + 1) % tl.length];
  await Promise.all(Object.values(n.by).filter((s) => s.charts.has(keyOf(s.pane))).map((s) => loaded(img(url(s)))));
  if (!S.playing) return;
  S.valid = n.valid; show();
  S.timer = setTimeout(tick, +$("speed").value * (i + 1 === tl.length - 1 ? 2.5 : 1));
}
function play() {
  if (S.view === "localita") return;
  S.playing = true;
  $("playIcon").innerHTML = '<path d="M3 2h4v12H3zM9 2h4v12H9z"/>';
  $("play").setAttribute("aria-label", "Ferma animazione");
  for (const t of timeline()) for (const s of Object.values(t.by)) if (s.charts.has(keyOf(s.pane))) img(url(s));
  tick();
}
function stop() {
  S.playing = false; clearTimeout(S.timer);
  $("playIcon").innerHTML = '<path d="M4 2v12l10-6z"/>';
  $("play").setAttribute("aria-label", "Avvia animazione");
}

// ---------- meteogrammi e pennacchi ----------
let chartLib = null;
function loadChartLib() {
  if (!chartLib) chartLib = new Promise((res, rej) => {
    const sc = el("script", { src: "vendor/chart.umd.js" });
    sc.onload = () => res(window.Chart); sc.onerror = rej;
    document.head.append(sc);
  });
  return chartLib;
}
const fTick = new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "numeric", timeZone: "UTC" });
function axisOpts(times) {
  return {
    ticks: { autoSkip: false, maxRotation: 0, font: { size: 11 },
      callback: (v, i) => { const d = new Date(times[i]); const h = d.getUTCHours();
        if (innerWidth < 900) return h === 0 && (times.length < 36 || d.getUTCDate() % 2 === 0) ? fTick.format(d).split(" ").reverse().join(" ").replace(/^(\d+) (\S+).*/, "$2 $1") : "";
        return h === 0 ? fTick.format(d) : h === 12 && times.length < 50 ? "12Z" : ""; } },
    grid: { color: (c) => (c.index != null && new Date(times[c.index]).getUTCHours() === 0 ? css("--rule-strong") : "rgba(0,0,0,0)") },
  };
}
function mkChart(Chart, box, type, times, datasets, yTitle, extra = {}) {
  Chart.defaults.color = css("--muted");
  Chart.defaults.borderColor = css("--rule");
  const c = new Chart(box, {
    type, data: { labels: times.map((t) => `${fTick.format(new Date(t))} ${hh(t)}Z`), datasets },
    options: Object.assign({
      locale: "it-IT", responsive: true, maintainAspectRatio: false, animation: false, spanGaps: true,
      interaction: { mode: "index", intersect: false },
      elements: { point: { radius: 0, hoverRadius: 3 }, line: { tension: 0.25 } },
      plugins: {
        legend: { labels: { boxWidth: 14, boxHeight: 3, font: { size: 12 }, filter: (it) => !it.text.startsWith("membro") } },
        tooltip: { filter: (it) => !it.dataset.label.startsWith("membro") },
      },
      scales: { x: axisOpts(times), y: { title: { display: true, text: yTitle, font: { size: 11 } }, ticks: { font: { size: 11 } } } },
    }, extra),
  });
  charts.push(c);
  return c;
}
function card(title, note) {
  const c = el("div", { class: "card" });
  const h = el("h3", {}, title);
  if (note) h.append(el("small", {}, note));
  const box = el("div", { class: "box" });
  const cv = el("canvas");
  box.append(cv);
  c.append(h, box);
  $("locCharts").append(c);
  return cv;
}
async function showLoc() {
  const city = S.m.cities.find((c) => c.id === S.city) || S.m.cities[0];
  S.city = city.id;
  $("locName").textContent = city.name;
  $("locInfo").textContent = "Caricamento…";
  let Chart;
  try { Chart = await loadChartLib(); } catch (e) {
    $("locInfo").textContent = "Non riesco a caricare la libreria dei grafici: controlla la connessione e ricarica la pagina.";
    return;
  }
  const ids = detIds();
  const det = await Promise.all(ids.map((id) => getJSON(`data/punti/${id}.json?r=${runId(Date.parse(S.m.models[id].run))}`)));
  const E = S.m.ensembles[S.plume];
  const ens = E ? await getJSON(`data/ensemble/${S.plume}.json?r=${runId(Date.parse(E.run))}`) : null;
  if (S.view !== "localita" || S.city !== city.id) return;
  charts.forEach((c) => c.destroy()); charts = [];
  $("locCharts").innerHTML = "";
  const times = [...new Set(det.flatMap((d) => (d ? d.valid.map(Date.parse) : [])))].sort((a, b) => a - b);
  const series = (d, v) => {
    if (!d || !d.cities[city.id] || !d.cities[city.id][v]) return null;
    const m = new Map(d.valid.map((t, i) => [Date.parse(t), d.cities[city.id][v][i]]));
    return times.map((t) => (m.has(t) ? m.get(t) : null));
  };
  const lines = (v, dash) => ids.map((id, i) => {
    const data = series(det[i], v);
    return data && { label: S.m.models[id].short + (dash ? " raffiche" : ""), data, borderColor: COLORS[id] || "#555",
      backgroundColor: COLORS[id] || "#555", borderWidth: dash ? 1.2 : 2, borderDash: dash ? [5, 4] : [] };
  }).filter(Boolean);
  $("locInfo").textContent = "Corse: " + ids.map((id) => `${S.m.models[id].short} ${runLabel(Date.parse(S.m.models[id].run))}`).join(", ") + ".";
  const add = (title, note) => card(title, note);
  $("locCharts").append(el("h3", { class: "section-title" }, "Modelli a confronto"));
  mkChart(Chart, add("Temperatura a 2 metri"), "line", times, lines("t2m"), "°C");
  mkChart(Chart, add("Temperatura a 850 hPa", "circa 1500 m"), "line", times, lines("t850"), "°C");
  mkChart(Chart, add("Precipitazioni", "nelle 6 ore precedenti"), "bar", times,
    lines("tp6").map((d) => Object.assign(d, { borderWidth: 0, barPercentage: 0.9, categoryPercentage: 0.85 })), "mm");
  mkChart(Chart, add("Vento medio e raffiche", "raffiche tratteggiate"), "line", times, [...lines("wind10"), ...lines("gust", true)], "km/h");
  mkChart(Chart, add("Pressione al livello del mare"), "line", times, lines("mslp"), "hPa");
  mkChart(Chart, add("Nuvolosità totale"), "line", times, lines("tcc"), "%", {});
  mkChart(Chart, add("Quota dello zero termico", "metri sul livello del mare"), "line", times, lines("fzl"), "m");
  mkChart(Chart, add("Neve al suolo"), "line", times, lines("snow"), "cm",
    { scales: { x: axisOpts(times), y: { min: 0, suggestedMax: 5, title: { display: true, text: "cm", font: { size: 11 } } } } });
  if (!ens) return;
  const et = ens.valid.map(Date.parse);
  const dIdx = ids.indexOf(ENS_DET[S.plume]);
  const plume = (v, unit, title, note, kind = "line") => {
    const mem = ens.cities[city.id] && ens.cities[city.id][v];
    if (!mem) return;
    const n = mem.length;
    const mean = et.map((_, j) => {
      const vals = mem.map((m) => m[j]).filter((x) => x != null);
      return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
    });
    const ink = css("--ink");
    const ds = mem.map((m, i) => ({ label: `membro ${i + 1}`, data: m, borderColor: css("--rule-strong") + "80", borderWidth: 1, type: "line" }));
    ds.push({ label: "media", data: mean, borderColor: ink, backgroundColor: ink, borderWidth: 2.6, type: "line" });
    if (dIdx >= 0 && det[dIdx]) {
      const m = new Map(det[dIdx].valid.map((t, i) => [Date.parse(t), det[dIdx].cities[city.id]?.[v]?.[i]]));
      ds.push({ label: `${S.m.models[ids[dIdx]].short} (deterministico)`, data: et.map((t) => m.get(t) ?? null),
        borderColor: COLORS[ids[dIdx]], backgroundColor: COLORS[ids[dIdx]], borderWidth: 2, borderDash: [6, 3], type: "line" });
    }
    mkChart(Chart, add(title, note), kind, et, ds, unit);
  };
  $("locCharts").append(el("h3", { class: "section-title" }, `Pennacchio ${E.short}`,));
  $("locCharts").lastChild.append(el("small", {}, `${ens.members} membri, corsa ${runLabel(Date.parse(E.run))}`));
  plume("t2m", "°C", "Temperatura a 2 metri", "ogni linea grigia è un membro");
  plume("t850", "°C", "Temperatura a 850 hPa");
  plume("tp6", "mm", "Precipitazioni", "nelle 6 ore precedenti, per membro");
  plume("mslp", "hPa", "Pressione al livello del mare");
  plume("z500", "dam", "Geopotenziale a 500 hPa");
}

// ---------- le schermate dell'app ----------
/** Colore della barra del telefono (Oggi lo cambia da sé, seguendo il cielo). */
function colore(c) {
  document.querySelector('meta[name="theme-color"]').content = c || css("--paper") || "#FFFFFF";
}
const TITOLI = { citta: "il meteo e quanto è sicuro", giorni: "i prossimi giorni", giorno: "il dettaglio del giorno", dati: "tutti i dati", allerta: "allerta meteo", nevequi: "neve e piste", condividi: "condividi la previsione" };
async function showCity() {
  const view = S.view, box = $("vista");
  if (view !== "radar" && view !== "centraline") Radar.close();
  if (!LUOGO.includes(view)) Ventaglio.chiudi();
  if (view === "radar" || view === "centraline") {
    const p = await Citta.place(S.cityId);
    if (S.view === view) await Radar.open(box, p, view);
  } else if (view === "info") await Citta.info();
  else if (view === "neve") await Citta.ski();
  else if (view === "ia") await Citta.ranking(S.station);
  else if (view === "luoghi") {
    document.title = "I tuoi luoghi – Ventaglio";
    try { await Citta.loadIndex(); } catch (e) { box.innerHTML = vuota("La previsione non è ancora pronta", "Arriva con il prossimo aggiornamento dei modelli. Riprova tra qualche minuto."); return; }
    if (S.view === view) Ventaglio.luoghi(box);
  } else await luogo(view, box);
  if (S.view === view) writeHash();
}
const vuota = (t, p) => `<section class="vuota"><h1>${t}</h1><p>${p}</p></section>`;
async function luogo(view, box) {
  if (!S.cityId) { S.view = "luoghi"; S.cityId = null; update(); return; }
  const id = S.cityId, r = await Citta.carica(id);
  if (S.view !== view || S.cityId !== id || r.superata) return;
  if (r.assente) { S.cityId = null; S.view = "luoghi"; update(); return; }
  if (r.errore) { Ventaglio.chiudi(); box.innerHTML = vuota("Qualcosa non va", r.errore); return; }
  S.cityId = r.data.id;
  if (view === "giorno" && !r.data.giorni.some((d) => d.data === S.giorno)) S.giorno = r.data.giorni[0].data;
  document.title = `${r.data.nome.split("/")[0]}: ${TITOLI[view]} – Ventaglio`;
  if (view === "condividi") { await Condividi.apri(box, r.data, S.giorno); return; }
  await Ventaglio.mostra(view, box, r.data, S.giorno);
}

// ---------- indirizzo condivisibile ----------
function writeHash() {
  let h;
  if (CITY_VIEWS.includes(S.view)) {
    const id = S.cityId ? "/" + S.cityId : "";
    h = { info: "#come-funziona", neve: "#neve", nevequi: "#neve" + id, luoghi: "#luoghi", ia: `#ia-contro-fisica${S.station ? "/" + S.station : ""}`,
      giorno: `#giorno/${S.giorno}${id}`, condividi: `#condividi${S.giorno ? "/" + S.giorno : ""}${id}` }[S.view] || `#${S.view}${id}`;
    if (location.hash !== h) history.replaceState(null, "", h);
    return;
  }
  const tl = S.view !== "localita" ? timeline().find((x) => x.valid === S.valid) : null;
  const lead = tl ? tl.lead : 0;
  if (S.view === "carte") h = `#carte/${S.model}/${S.region}/${S.chart}/${lead}`;
  else if (S.view === "confronto") h = `#confronto/${S.a}/${S.b}/${S.region}/${S.chart}/${lead}`;
  else if (S.view === "ensemble") h = `#ensemble/${S.ens}/${S.region}/${S.product}/${lead}`;
  else h = `#localita/${S.city}/${S.plume}`;
  if (location.hash !== h) history.replaceState(null, "", h);
}
const DATA = /^\d{4}-\d\d-\d\d$/;
function readHash() {
  let parts = [];
  try { parts = decodeURIComponent(location.hash.slice(1)).split("/").filter(Boolean); } catch (e) { /* indirizzo scritto male: pagina iniziale */ }
  const ultimo = () => Citta.remembered() || null;
  if (!parts.length) { S.view = "citta"; S.cityId = ultimo(); return; }
  const v = parts[0];
  if (["giorno", "condividi"].includes(v)) S.giorno = DATA.test(parts[1] || "") ? parts.splice(1, 1)[0] : null;
  const place = parts.slice(1, 3).join("/");  // un comune (#citta/pinzolo) o una sua località (#citta/pinzolo/madonna-di-campiglio)
  if (v === "neve") { S.view = place ? "nevequi" : "neve"; if (place) S.cityId = place; return; }
  if (LUOGO.includes(v) && v !== "nevequi") { S.view = v; S.cityId = place || ultimo(); return; }
  if (v === "luoghi") { S.view = "luoghi"; return; }
  if (v === "come-funziona") { S.view = "info"; return; }
  if (v === "radar" || v === "centraline") { S.view = v; S.cityId = place || S.cityId || ultimo(); return; }
  if (v === "ia-contro-fisica") { S.view = "ia"; S.station = parts[1] || null; return; }
  if (!S.m) { S.view = ["carte", "confronto", "ensemble", "localita"].includes(v) ? v : "carte"; return; }
  let lead;
  if (S.m.models[parts[0]] || parts[0] === "gfs" || parts[0] === "ecmwf") {  // vecchi link: #gfs/italia/z500/48
    S.view = "carte"; [S.model, S.region, S.chart, lead] = parts;
  } else if (parts[0] === "confronto" && parts.length >= 5 && S.m.models[parts[1]]) {
    S.view = "confronto"; [, S.a, S.b, S.region, S.chart, lead] = parts;
  } else if (parts[0] === "confronto") {
    S.view = "confronto"; [, S.region = S.region, S.chart = S.chart, lead] = parts;
  } else if (parts[0] === "carte") {
    S.view = S.labView && parts.length === 1 ? S.labView : "carte";
    if (parts.length > 1) [, S.model, S.region = S.region, S.chart = S.chart, lead] = parts;
  } else if (parts[0] === "ensemble") {
    S.view = "ensemble"; [, S.ens = S.ens, S.region = S.region, S.product = S.product, lead] = parts;
  } else if (parts[0] === "localita") {
    S.view = "localita"; S.city = parts[1] || S.city; S.plume = parts[2] || S.plume;
  } else { S.view = "citta"; S.cityId = ultimo(); return; }  // indirizzo sconosciuto
  fixState();
  if (lead !== undefined && !isNaN(+lead)) S.valid = baseRun() + +lead * H;
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 6000);
}

// ---------- avvio e aggiornamento automatico ----------
async function refresh() {
  // un aggiornamento non toglie da sotto gli occhi quello che si sta guardando: si ridisegna solo Oggi, Giorni e Luoghi
  Citta.refresh().then((changed) => { if (changed && ["citta", "giorni", "luoghi"].includes(S.view)) { update(); toast("Previsione aggiornata con le ultime corse"); } });
  try {
    const m = await fetchManifest();
    window.VENTAGLIO_MANIFEST = m;
    if (!S.m) { S.m = m; if (!$("lab").hidden) location.reload(); return; }
    if (m.generated === S.m.generated) { renderRuns(); return; }
    const all = (x) => ({ ...x.models, ...x.ensembles });
    const news = Object.keys(all(m)).filter((id) => !all(S.m)[id] || all(m)[id].run !== all(S.m)[id].run);
    const lead = S.valid != null ? (S.valid - baseRun()) / H : null;
    S.m = m;
    json.clear();
    if (lead != null) S.valid = baseRun() + lead * H;
    renderRuns();
    if (CITY_VIEWS.includes(S.view)) return;
    update();
    if (news.length) toast("Nuova corsa arrivata: " + news.map((id) => `${all(m)[id].short} ${hh(Date.parse(all(m)[id].run))}Z`).join(", "));
  } catch (e) { /* riprova al prossimo giro */ }
}
async function start() {
  Citta.init($("vista"), (id) => { location.hash = `#citta/${id}`; });
  try {
    S.m = await fetchManifest();
    window.VENTAGLIO_MANIFEST = S.m;
  } catch (e) { S.m = null; }
  readHash();
  update();
  if (S.m) renderRuns();
  setInterval(refresh, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}

$("labnav").addEventListener("click", (e) => { const b = e.target.closest("button[data-view]"); if (b) { S.view = b.dataset.view; update(); } });
window.addEventListener("ventaglio:toast", (e) => toast(e.detail));
// ---------- app installabile ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => { /* senza: il sito va lo stesso */ }));
}
let installEvt = null;
const mostraInstalla = () => { const b = $("installa"); if (b) b.hidden = !installEvt; };
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; mostraInstalla(); });
window.addEventListener("appinstalled", () => { installEvt = null; mostraInstalla(); toast("Ventaglio è installato"); });
window.addEventListener("ventaglio:luoghi", mostraInstalla);
document.addEventListener("click", (e) => {  // i due tasti in fondo a Luoghi
  const b = e.target.closest("#tema,#installa");
  if (!b) return;
  e.preventDefault();
  if (b.id === "tema") cambiaTema();
  else if (installEvt) { installEvt.prompt(); installEvt.userChoice.catch(() => null).then(() => { installEvt = null; mostraInstalla(); }); }
});
window.addEventListener("online", () => { if (CITY_VIEWS.includes(S.view)) update(); });
window.addEventListener("offline", () => toast("Sei offline: vedi l'ultima previsione scaricata"));

function cambiaTema() {
  const T = document.documentElement.dataset.theme, dark = T ? T === "dark" : matchMedia("(prefers-color-scheme: dark)").matches, next = dark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("ventaglio.tema", JSON.stringify(next)); } catch (e) { /* niente memoria: va bene lo stesso */ }
  colore(null);
}
$("prev").onclick = () => { stop(); step(-1); };
$("next").onclick = () => { stop(); step(1); };
$("play").onclick = () => (S.playing ? stop() : play());
document.addEventListener("keydown", (e) => {
  if (["localita", ...CITY_VIEWS].includes(S.view) || e.target.closest("select,input,textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowRight") { e.preventDefault(); stop(); step(1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); stop(); step(-1); }
  else if (e.key === " " && !e.target.closest("button")) { e.preventDefault(); S.playing ? stop() : play(); }
});
window.addEventListener("hashchange", () => { if (location.hash === "#") return; readHash(); update(); window.scrollTo(0, 0); });
start();
})();
