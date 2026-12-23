/* Ventaglio – indirizzi, menu e aggiornamento automatico. La sezione Carte è in carte.js. */
(() => {
"use strict";
const $ = (id) => document.getElementById(id);
// schermate dell'app (il resto è la sezione Carte); quelle di LUOGO mostrano la previsione di un comune
const LUOGO = ["citta", "giorni", "giorno", "dati", "allerta", "nevequi", "condividi"];
const VOCE = { giorni: "giorni", giorno: "giorni", radar: "radar", centraline: "radar", luoghi: "luoghi", nevequi: "luoghi", neve: "luoghi", info: "luoghi", ia: "luoghi" };
const CHIARE = ["giorni", "giorno", "dati", "luoghi", "info", "ia", "neve", "nevequi", "allerta"];
const S = { m: null, view: "citta", cityId: null, giorno: null, station: null, voce: null, parti: [] };
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// ---------- elenco delle corse ----------
async function fetchManifest() {
  const r = await fetch(`data/manifest.json?t=${Date.now()}`, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status);
  const m = await r.json();
  m.ensembles = m.ensembles || {};
  if (m.maps_base && !document.querySelector(`link[href="${m.maps_base}"]`)) {  // le carte stanno su un altro indirizzo: collegamento pronto
    const l = document.createElement("link");
    l.rel = "preconnect"; l.crossOrigin = "anonymous"; l.href = m.maps_base;
    document.head.append(l);
  }
  return m;
}

function cambiaTema() {
  const T = document.documentElement.dataset.theme, dark = T ? T === "dark" : matchMedia("(prefers-color-scheme: dark)").matches, next = dark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("ventaglio.tema", JSON.stringify(next)); } catch (e) { /* niente memoria: va bene lo stesso */ }
  colore(null);
}
const drawn = () => document.body.classList.remove("attesa");  // c'è il contenuto: si può mostrare il piè di pagina
setTimeout(drawn, 6000);
function update() {
  const carte = S.view === "carte";
  $("menu").innerHTML = Ventaglio.menu(carte ? "carte" : VOCE[S.view] || "citta", S.cityId || Citta.remembered());
  document.body.classList.toggle("chiaro", CHIARE.includes(S.view));
  document.body.classList.toggle("lab", carte);
  document.body.classList.toggle("senza-menu", S.view === "condividi");  // si esce con la crocetta: lì serve tutto lo schermo
  document.body.classList.toggle("con-piede", ["luoghi", "info", "ia", "neve", "carte"].includes(S.view));
  colore(carte ? "#0F2336" : ["giorni", "nevequi"].includes(S.view) ? "#1767C0" : S.view === "condividi" ? "#13283D" : null);
  $("vista").hidden = carte;
  $("lab").hidden = !carte;
  if (!carte) { Carte.chiudi(); showCity().finally(drawn); return; }
  Radar.close(); Ventaglio.chiudi();
  Carte.mostra($("lab"), S.m, S.parti).finally(drawn);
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
  } else if (view === "info") await Citta.info(S.voce);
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
  const id = S.cityId ? "/" + S.cityId : "";
  const h = { info: `#come-funziona${S.voce ? "/" + S.voce : ""}`, neve: "#neve", nevequi: "#neve" + id, luoghi: "#luoghi", ia: `#ia-contro-fisica${S.station ? "/" + S.station : ""}`,
    giorno: `#giorno/${S.giorno}${id}`, condividi: `#condividi${S.giorno ? "/" + S.giorno : ""}${id}` }[S.view] || `#${S.view}${id}`;
  if (location.hash !== h) history.replaceState(null, "", h);
}
const DATA = /^\d{4}-\d\d-\d\d$/;
function readHash() {
  let parts = [];
  try { parts = decodeURIComponent(location.hash.slice(1)).split("/").filter(Boolean); } catch (e) { /* indirizzo scritto male: pagina iniziale */ }
  const ultimo = () => Citta.remembered() || null, v = parts[0];
  if (!v) { S.view = "citta"; S.cityId = ultimo(); return; }
  if (["giorno", "condividi"].includes(v)) S.giorno = DATA.test(parts[1] || "") ? parts.splice(1, 1)[0] : null;
  const place = parts.slice(1, 3).join("/");  // un comune (#citta/pinzolo) o una sua località (#citta/pinzolo/madonna-di-campiglio)
  if (v === "neve") { S.view = place ? "nevequi" : "neve"; if (place) S.cityId = place; return; }
  if (LUOGO.includes(v) && v !== "nevequi") { S.view = v; S.cityId = place || ultimo(); return; }
  if (v === "luoghi") { S.view = "luoghi"; return; }
  if (v === "come-funziona") { S.view = "info"; S.voce = parts[1] || null; return; }
  if (v === "radar" || v === "centraline") { S.view = v; S.cityId = place || S.cityId || ultimo(); return; }
  if (v === "ia-contro-fisica") { S.view = "ia"; S.station = parts[1] || null; return; }
  if (Carte.vive.includes(v) || (S.m && S.m.models[v]) || ["gfs", "ecmwf"].includes(v)) { S.view = "carte"; S.parti = parts; return; }  // anche i vecchi link: #gfs/italia/z500/48
  S.view = "citta"; S.cityId = ultimo();  // indirizzo sconosciuto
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
    const m = await fetchManifest(), prima = S.m;
    if (prima && m.generated === prima.generated) return;
    S.m = m;
    if (S.view !== "carte") return;
    if (!prima) { update(); return; }
    Carte.aggiorna(m);
    const all = (x) => ({ ...x.models, ...x.ensembles }), news = Object.keys(all(m)).filter((id) => all(m)[id].run !== all(prima)[id]?.run);
    if (news.length) toast("Nuova corsa arrivata: " + news.map((id) => `${all(m)[id].short} ${all(m)[id].run.slice(11, 13)}Z`).join(", "));
  } catch (e) { /* riprova al prossimo giro */ }
}
async function start() {
  Citta.init($("vista"), (id) => { location.hash = `#citta/${id}`; });
  try { S.m = await fetchManifest(); } catch (e) { S.m = null; }
  readHash();
  update();
  setInterval(refresh, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}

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
window.addEventListener("online", () => { if (S.view !== "carte") update(); });
window.addEventListener("offline", () => toast("Sei offline: vedi l'ultima previsione scaricata"));
window.addEventListener("hashchange", () => { if (location.hash === "#") return; readHash(); update(); window.scrollTo(0, 0); });
start();
})();
