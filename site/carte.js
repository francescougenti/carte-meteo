/* Ventaglio – la sezione Carte, per appassionati: le 17 carte dei modelli, i confronti, il meteogramma e la verifica.
   Le carte sono disegnate qui dai tracciati di meteo/carte.py (nomi, soglie e colori in geo/carte.json);
   Europa e Atlantico, emisfero e scenari restano immagini. */
(() => {
"use strict";
const { esc, cap, getJSON } = window.Citta.h, P = window.Ventaglio.parti, { lim } = P;
const INK = "#0B2342", ROSSO = "#E0122F", GIALLO = "#FFC400", BLU = "#4FAEFF", MUTO = "#B6CCE8", LIN = "#2A5288", BG = "#081F42", PAN = "#10305E";
const ORA = 36e5, W = 390, H = 364, TZ = "Europe/Rome", f1 = (v) => v.toFixed(1);
const MOD = [["icon-eu", "ICON-EU"], ["ecmwf", "ECMWF"], ["aifs", "AIFS, IA"], ["gfs", "GFS"]], TINTE = { "icon-eu": "#4FAEFF", ecmwf: "#FFFFFF", aifs: GIALLO, gfs: "#30D0A8" };
const PRODOTTI = [{ id: "spaghetti", prod: true, gruppo: "Scenari", nome: "Spaghetti 500 hPa", sotto: "la stessa linea in ogni scenario" }, { id: "media", prod: true, gruppo: "Scenari", nome: "Media e dispersione", sotto: "500 hPa, quanto sono divisi gli scenari" }];
const CALDI = ["#FFE08A", "#FFAE14", "#FA6A0A", "#D81E1E"], FREDDI = ["#B4DCFF", "#55A6FF", "#1F5CE0", "#3328A8"];  // IA meno fisica
const S = { root: null, man: null, def: null, vista: "carte", c: "t850", m: "ecmwf", ens: "ecmwf-ens", area: "europa_ovest", t: null, punto: null, casa: null, ia: false, elenco: false, va: null, giro: 0,
  citta: null, fascia: "t850", linee: false, conf: "t2m", ver: 0, i: 6 };
const $ = (q, r = S.root) => r.querySelector(q), $$ = (q, r = S.root) => [...r.querySelectorAll(q)];
const ricorda = () => { try { localStorage.setItem("ventaglio.carte", JSON.stringify({ c: S.c, m: S.m, area: S.area })); } catch (e) { /* solo una comodità */ } };
const parla = (t) => window.dispatchEvent(new CustomEvent("ventaglio:toast", { detail: t }));

// ---------- date (ora italiana) ----------
const F = (o) => { const f = new Intl.DateTimeFormat("it-IT", { timeZone: TZ, ...o }); return (t) => f.format(new Date(t)); };
const giornoISO = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date(t)), oraDi = (t) => +F({ hour: "numeric", hourCycle: "h23" })(t).replace(/\D/g, "");
const fSett = F({ weekday: "short" }), fNum = F({ day: "numeric" }), fMese = F({ month: "short" }), fMeseL = F({ month: "long" }), fSettL = F({ weekday: "long" });
const quandoBreve = (t) => `${fSett(t)} ${fNum(t)} ${fMese(t)}, ore ${oraDi(t)}`, quandoLungo = (t) => `${cap(fSettL(t))} ${fNum(t)} ${fMeseL(t)}, ore ${oraDi(t)}`;
const zz = (iso) => iso.slice(11, 13) + "Z", corsa = (iso) => iso.slice(0, 13).replace(/\D/g, "");
const it = (v, d = 0) => v.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" }).replace(/^-/, "−").replace(/^−(0(,0+)?)$/, "$1");

// ---------- che cosa c'è ----------
const modello = (id) => S.man.models[id] || S.man.ensembles[id], ensId = () => ["ecmwf-ens", "gefs"].filter((x) => S.man.ensembles[x]);
const carta = (id = S.c) => S.def.carte.find((x) => x.id === id) || PRODOTTI.find((x) => x.id === id), tutte = () => [...S.def.carte, ...(ensId().length ? PRODOTTI : [])];
const conForme = (mid) => (S.man.models[mid]?.schema || 0) >= 5;
function passi(mid) {
  const e = modello(mid); if (!e) return [];
  return (e._p ||= e.steps.map((s) => ({ h: s.h, run: s.run || e.run, t: Date.parse(s.valid), carte: new Set(s.charts) })));
}
const passiDi = (mid, c) => passi(mid).filter((x) => x.carte.has(c)), haCarta = (mid, c) => passi(mid).some((x) => x.carte.has(c));
const usato = () => (carta().prod ? S.ens : S.m);
function aree(mid = usato(), c = carta()) {
  const e = modello(mid), R = S.man.regions || [], solo = (S.man.charts || []).find((x) => x.id === c.id)?.regions;
  return R.filter((r) => (r.forme ? !c.prod && conForme(mid) : (e.regions || []).includes(r.id) && (c.prod || !solo || solo.includes(r.id)))).map((r) => ({ id: r.id, nome: r.label, forme: !!r.forme, px: r.px }));
}
const area = () => aree().find((a) => a.id === S.area) || aree()[0];
const vicino = (L, t) => L.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), L[0]);
/** Scadenze da mostrare: quelle del modello, o nel confronto quelle di almeno due modelli. */
function tempi() {
  if (S.vista !== "confronto") return passiDi(usato(), S.c).map((x) => x.t);
  const n = new Map(); for (const [m] of MOD) for (const x of passiDi(m, S.c)) n.set(x.t, (n.get(x.t) || 0) + 1);
  return [...n].filter(([, k]) => k > 1).map(([t]) => t).sort((a, b) => a - b);
}
function sistema() {
  if (!carta()) S.c = "t850";
  if (S.vista === "confronto" && carta().prod) S.c = "z500";
  if (carta().prod) { if (!S.man.ensembles[S.ens]) S.ens = ensId()[0]; }
  else if (!S.man.models[S.m] || !haCarta(S.m, S.c)) S.m = ["ecmwf", "gfs", "icon-eu", "aifs"].find((m) => S.man.models[m] && haCarta(m, S.c)) || Object.keys(S.man.models)[0];
  if (S.vista === "confronto") { if (!S.def.aree[S.area]) S.area = "europa_ovest"; }
  else { const A = aree(); if (!A.some((a) => a.id === S.area)) S.area = (A.find((a) => a.id === "europa_ovest") || A.find((a) => a.id === "europa") || A[0] || {}).id; }
  const T = tempi(); if (T.length) S.t = S.t == null ? T.find((t) => t >= Date.now()) ?? T[T.length - 1] : vicino(T, S.t);
}

// ---------- dati ----------
const cassa = new Map(), visti = {};
function blocco(mid, ar, k, b) {
  const e = S.man.models[mid], u = `${S.man.maps_base || ""}maps/${mid}/f/${ar}/${k}/${b}.json?r=${corsa(e.run)}`;
  if (!cassa.has(u)) {
    const p = fetch(u).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    p.then((J) => { if (!J.z) return; const v = (visti[`${ar}|${k}`] ||= [99, 0]); for (const z of J.z) { const i = z.findIndex((d) => d !== "*"); v[0] = Math.min(v[0], i < 0 ? z.length : i); v[1] = Math.max(v[1], z.length); } }, () => cassa.delete(u));
    cassa.set(u, p); if (cassa.size > 200) cassa.delete(cassa.keys().next().value);
  }
  return cassa.get(u);
}
async function quadro(mid, ar, k, t) {
  const v = t / 6e4, J = await blocco(mid, ar, k, Math.floor(v / 2880)), i = J.p.findIndex((p) => p[2] === v);
  return i < 0 ? null : Object.fromEntries(Object.entries(J).map(([n, x]) => [n, x[i]]));
}
const geo = {};
const coste = (ar) => (geo[ar] ||= getJSON(ar === "italia" ? "geo/italia.json?v=1" : "geo/europa.json?v=1").then((g) => ({ ...g, s: ar === "italia" ? 0.1 : 1 / S.def.aree[ar].q })));
/** Tutto quello che serve per disegnare una carta: zone, linee, coste. */
async function prepara(mid, ar, c, t, righe = true) {
  const C = carta(c), [z, l, g] = await Promise.all([quadro(mid, ar, c, t), righe && C.linee ? quadro(mid, ar, "_" + C.linee, t).catch(() => null) : null, coste(ar)]);
  return z ? { C, z, l, g, A: S.def.aree[ar] } : null;
}
function decodifica(g, i, sc) { const N = S.def.alfabeto.length, q = ((S.def.alfabeto.indexOf(g[2 * i]) * N + S.def.alfabeto.indexOf(g[2 * i + 1])) / (N * N - 1)) * (sc.length - 1), k = Math.min(sc.length - 2, Math.floor(q)); return sc[k] + (sc[k + 1] - sc[k]) * (q - k); }
/** Il valore della griglia in un punto (null fuori dalla carta). */
function leggi(g, A, lo, la, sc) {
  const [x0, y0, nx, ny, p] = A.griglia, a = (lo - x0) / p, b = (la - y0) / p; if (!g || a < 0 || b < 0 || a > nx - 1 || b > ny - 1) return null;
  const i = Math.min(nx - 2, Math.floor(a)), j = Math.min(ny - 2, Math.floor(b)), u = a - i, w = b - j, v = (m, n) => decodifica(g, n * nx + m, sc);
  return (v(i, j) * (1 - u) + v(i + 1, j) * u) * (1 - w) + (v(i, j + 1) * (1 - u) + v(i + 1, j + 1) * u) * w;
}
const merc = (la) => (Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) * 180) / Math.PI;
const xy = (A, lo, la) => [(lo - A.lon0) * A.k, (A.m0 - merc(la)) * A.k], lola = (A, x, y) => [x / A.k + A.lon0, ((Math.atan(Math.exp(((A.m0 - y / A.k) * Math.PI) / 180)) * 2 - Math.PI / 2) * 180) / Math.PI];
function scrivi(c, v, fine) {
  const u = carta(c).unita; if (v == null) return "–";
  if (u === "°C") return it(v, fine ? 1 : 0) + "°"; if (c === "prec6" || c === "preccum") return (v < 0.2 ? "0" : it(v, v < 10 ? 1 : 0)) + " mm";
  if (c === "zero") return it(Math.round(v / 50) * 50) + " m"; if (c === "cape") return it(v < 20 ? 0 : Math.round(v / 10) * 10) + " J/kg"; return it(c === "neve" && v < 1 ? 0 : v) + (u === "%" ? "%" : " " + u);
}

// ---------- disegno ----------
function frecce(s) {
  let o = ""; const AL = S.def.alfabeto;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "!") continue;
    const a = (AL.indexOf(s[i]) / 64) * 2 * Math.PI, x = 13 + 26 * (i % 15), y = 18 + 26 * Math.floor(i / 15), dx = Math.sin(a), dy = -Math.cos(a), p = (q, w) => `${f1(x + dx * q - dy * w)} ${f1(y + dy * q + dx * w)}`;
    o += `M${p(-8, 0)}L${p(8, 0)}M${p(3.5, -3.4)}L${p(8, 0)}L${p(3.5, 3.4)}`;
  }
  return o;
}
const NV = 'vector-effect="non-scaling-stroke"', tratto = (d, col, w, att = "") => (d ? `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" ${NV} stroke-linejoin="round" ${att}/>` : "");
/** I tracciati di una carta in un riquadro 390 x 364; piccola: per le miniature. */
function strati({ C, z, l, g, A }, piccola) {
  const k = 1 / A.q, tutto = `M0 0h${W * A.q}v${H * A.q}h-${W * A.q}z`, bordo = C.pieno ? INK : "#3A6492", lin = C.pieno ? "#FFFFFF" : INK, w = piccola ? 0.9 : 1.5;
  return `<path d="M0 0H${W}V${H}H0z" fill="${C.col[0]}"/>${C.pieno ? "" : `<g transform="scale(${g.s})"><path d="${g.terra}" fill="${C.id === "tcc" ? "#74B6F6" : "#FFFFFF"}"/></g>`}<g transform="scale(${k})">${z.z.map((d, i) => (d ? `<path d="${d === "*" ? tutto : d}" fill="${C.col[i + 1]}"/>` : "")).join("")}</g>
    <g transform="scale(${g.s})">${piccola ? "" : tratto(g.regioni, bordo, 0.8, 'stroke-opacity=".5"')}${tratto(g.terra, bordo, piccola ? 0.8 : 1.2)}</g><g transform="scale(${k})">${l ? tratto(l.d, lin, w) : ""}${tratto(z.d, INK, w, 'stroke-dasharray="7 5"')}</g>${z.a ? (piccola ? "" : tratto(frecce(z.a), "#FFFFFF", 3.4, 'stroke-opacity=".75" stroke-linecap="round"')) + tratto(frecce(z.a), INK, piccola ? 0.9 : 1.5, 'stroke-linecap="round"') : ""}`;
}
/** Valori delle linee e centri di alta e bassa pressione: [x, y, testo, grandezza, colore, bordo]. */
function scritte({ C, l }) {
  if (!l) return []; const chiaro = C.pieno ? ["#FFFFFF", INK] : [INK, "#FFFFFF"];
  return [...(l.e || []).map(([x, y, v]) => [x, y + 4, String(v), 12, ...chiaro]), ...(C.id === "thetae850" ? [] : l.c || []).flatMap(([s, x, y, v]) => [[x, y + 7, s, 24, s === "A" ? "#0A4FC4" : ROSSO, "#FFFFFF"], [x, y + 21, String(v), 12, INK, "#FFFFFF"]])];
}
const testiSVG = (D, u) => scritte(D).map(([x, y, t, g, c, b]) => `<text x="${x}" y="${y}" font-size="${f1(g * u)}" fill="${c}" stroke="${b}" stroke-width="${f1((g > 20 ? 4.5 : 3) * u)}">${t}</text>`).join("");
function classi(C, ar) {  // la legenda tiene solo le classi viste finora
  const [v0, v1] = visti[`${ar}|${C.id}`] || [0, C.liv.length], a = Math.min(v0, C.liv.length - 1); let b = Math.max(v1, a + 1);
  if (["cape", "neve", "gust", "prec6", "preccum", "wind10", "jet250"].includes(C.id)) b = Math.max(b, a + 6);
  return [a, Math.min(b, C.liv.length)];
}
const largoLeg = () => lim(Math.round(($(".c-legenda")?.clientWidth || 390) - 40), 270, 420);  // le scritte restano grandi 13 px su ogni schermo
function legenda(C, ar, L = largoLeg()) {
  const [a, b] = classi(C, ar), cl = C.col.slice(a, b + 1), w = L / cl.length, salto = { t850: 4, t500: 4, t2m: 4, z500: 12, mslp: 12, thetae850: 8 }[C.id] || 0, fine = L - 8.2 * C.unita.length; let ult = -99, o = "";
  cl.forEach((c, i) => { o += `<path d="M${f1(i * w)} 0H${f1((i + 1) * w + 0.3)}V10H${f1(i * w)}z" fill="${c}"/>`; });
  for (let i = a; i < b; i++) { const v = C.liv[i], t = v < 1000 ? String(v).replace(".", ",").replace("-", "−") : it(v), x = (i - a + 1) * w, q = 3.8 * t.length; if ((salto && v % salto) || x - q < ult + 9 || x + q > fine - 8 || x - q < -2) continue; o += `<text x="${f1(x)}" y="25" text-anchor="middle">${t}</text>`; ult = x + q; }
  return `<svg class="c-leg" viewBox="0 0 ${L} 28" role="img" aria-label="Legenda in ${esc(C.unita)}">${o}<text x="${L}" y="25" text-anchor="end" fill="${MUTO}">${C.unita}</text></svg>`;
}
function legendaDiff(C) {
  const col = [...FREDDI].reverse().concat("#F3F6F8", "#F3F6F8", CALDI), L = largoLeg(), w = L / 10, s = C.scarto;
  return `<svg class="c-leg" viewBox="0 0 ${L} 28" role="img" aria-label="Differenza in ${esc(C.unita)}">${col.map((c, i) => `<path d="M${f1(i * w)} 0h${f1(w + 0.3)}v10h-${f1(w + 0.3)}z" fill="${c}"/>`).join("")}${s ? [-4, -3, -2, -1, 0, 1, 2, 3].map((q) => `<text x="${f1((q + 5) * w)}" y="25" text-anchor="middle">${q > 0 ? "+" : ""}${it(q * s)}</text>`).join("") : ""}<text x="${L}" y="25" text-anchor="end" fill="${MUTO}">${C.unita}</text></svg>`;
}

// ---------- pezzi comuni ----------
const ic = (d, n = 22, w = 2.6) => `<svg width="${n}" height="${n}" viewBox="0 0 22 22" class="ic" stroke-width="${w}" aria-hidden="true"><path d="${d}"/></svg>`, GIU = "M5 8L11 14L17 8";
const PLAY = `<svg width="24" height="24" viewBox="0 0 24 24" fill="${ROSSO}" aria-hidden="true"><path d="M7.500 4.500L20 12L7.500 19.500z"/></svg>`, PAUSA = `<svg width="24" height="24" viewBox="0 0 24 24" fill="${ROSSO}" aria-hidden="true"><path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z"/></svg>`;
const SCHEDE = [["carte", "Carte"], ["confronto", "Confronto"], ["meteogramma", "Meteogramma"], ["verifica", "Verifica"]];
const testata = () => `<header class="c-testa"><h1>Appassionati meteo</h1>${S.vista === "carte" ? `<button type="button" class="c-manda" data-a="manda" aria-label="Condividi la carta">${P.ic("condividi", 26, 2.2)}</button>` : ""}</header>
  <nav class="c-schede" aria-label="Strumenti">${SCHEDE.map(([v, n]) => `<button type="button" data-a="vista" data-v="${v}"${v === S.vista ? ' aria-current="page"' : ""}>${n}</button>`).join("")}</nav>`;
const scelta = () => `<div class="c-carta"><button type="button" data-a="prima" aria-label="Carta prima">${ic("M14 4L7 11L14 18", 22, 2.8)}</button><button type="button" class="c-nome" data-a="elenco" aria-label="Scegli la carta"><b><span id="cNome"></span>${ic(GIU, 18, 3)}</b><span id="cSotto"></span></button><button type="button" data-a="dopo" aria-label="Carta dopo">${ic("M8 4L15 11L8 18", 22, 2.8)}</button></div>`;
const segmenti = (nome, L, on, a) => `<div class="c-seg" role="group" aria-label="${nome}">${L.map(([v, n]) => `<button type="button" data-a="${a}" data-v="${v}" aria-pressed="${v === on}">${n}</button>`).join("")}</div>`;
const tempoHTML = '<div class="c-tempo"><div class="c-giorni" role="group" aria-label="Giorno"></div><div class="c-ore"><button type="button" class="c-play" data-a="play" aria-label="Fai scorrere le ore"></button><div class="c-seg" id="cOre" role="group" aria-label="Ora"></div><span id="cPiu"></span></div></div>';
const guasto = (t = "Non riesco a scaricare questa carta.") => `<div class="c-guasto"><p>${t}</p><button type="button" data-a="riprova">Riprova</button></div>`;
/** Giorni e ore: si ridisegnano solo se cambiano, così la striscia non torna all'inizio. */
function tempo() {
  const T = tempi(), box = $(".c-giorni"); if (!box) return;
  const G = new Map(); for (const t of T) { const g = giornoISO(t); if (!G.has(g)) G.set(g, []); G.get(g).push(t); }
  const chiave = [...G.keys()].join(), oggi = giornoISO(S.t);
  if (box.dataset.k !== chiave) { box.dataset.k = chiave; box.innerHTML = [...G].map(([g, L]) => `<button type="button" data-a="giorno" data-v="${g}"><b>${fSett(L[0])}</b><span>${fNum(L[0])}</span></button>`).join(""); }
  for (const b of box.children) { const on = b.dataset.v === oggi; b.setAttribute("aria-pressed", on); if (on && (b.offsetLeft < box.scrollLeft || b.offsetLeft + b.offsetWidth > box.scrollLeft + box.clientWidth)) box.scrollLeft = b.offsetLeft - (box.clientWidth - b.offsetWidth) / 2; }
  $("#cOre").innerHTML = (G.get(oggi) || []).map((t) => `<button type="button" data-a="ora" data-v="${t}" aria-pressed="${t === S.t}">ore ${oraDi(t)}</button>`).join("");
  const e = S.vista === "carte" ? modello(usato()) : null; $("#cPiu").textContent = e ? `+${Math.round((S.t - Date.parse(e.run)) / ORA)} h` : "";
  const p = $(".c-play"); p.innerHTML = S.va ? PAUSA : PLAY; p.setAttribute("aria-label", S.va ? "Ferma" : "Fai scorrere le ore");
}
const ferma = () => { clearTimeout(S.va); S.va = null; };
function vaiA(t) { S.t = t; tempo(); disegna(); }
function passo(d) { const T = tempi(), i = T.indexOf(S.t); vaiA(T[(i + d + T.length) % T.length]); }
async function suona() {
  if (S.va) { ferma(); tempo(); return; }
  const giro = async () => {  // la carta dopo si mostra solo quando è pronta
    const T = tempi(), i = (T.indexOf(S.t) + 1) % T.length, qui = S.va; try { await pronta(T[i]); } catch (e) { /* si mostra l'avviso */ }
    if (S.va !== qui || !S.va) return; vaiA(T[i]); S.va = setTimeout(giro, i === T.length - 1 ? 1500 : 420); tempo();
  };
  S.va = setTimeout(giro, 60); tempo();
}
const immagini = new Map();
function foto(mid, t) {
  const s = passiDi(mid, S.c).find((x) => x.t === t); if (!s) return null;
  const u = `${S.man.maps_base || ""}maps/${mid}/${S.area}/${S.c}/${String(s.h).padStart(3, "0")}.${modello(mid).ext || "webp"}?r=${corsa(s.run)}`;
  if (!immagini.has(u)) { const i = new Image(); i.decoding = "async"; i.src = u; immagini.set(u, i); if (immagini.size > 120) immagini.delete(immagini.keys().next().value); }
  return immagini.get(u);
}
const pronta = (t) => { if (S.vista === "confronto") return Promise.allSettled(MOD.filter(([m]) => S.man.models[m]).map(([m]) => prepara(m, S.area, S.c, t))); if (area().forme) return prepara(S.m, S.area, S.c, t); const i = foto(usato(), t); return i && !i.complete ? new Promise((ok) => { i.addEventListener("load", ok, { once: true }); i.addEventListener("error", ok, { once: true }); }) : null; };

// ---------- Carte ----------
function vistaCarte() {
  S.root.innerHTML = `${testata()}<div class="c-due"><div class="c-mappa"><div class="c-riquadro" id="cMappa"></div><label class="c-area"><span class="sr">Area</span><select id="cArea" aria-label="Area della carta"></select>${ic(GIU, 16, 3)}</label></div>
    <div class="c-lato">${scelta()}<div class="c-modelli" role="group" aria-label="Modello"></div><div class="c-letto" aria-live="polite"></div><div class="c-legenda"></div>${tempoHTML}</div></div>`;
}
function modelli() {
  const C = carta(), L = C.prod ? ensId().map((m) => [m, m === "gefs" ? "GEFS" : "ECMWF ENS"]) : MOD.filter(([m]) => S.man.models[m]);
  $(".c-modelli").innerHTML = L.map(([m, n]) => { const no = !haCarta(m, C.id); return `<button type="button" data-a="modello" data-v="${m}" aria-pressed="${m === usato()}"${no ? " disabled" : ""}><b>${n}</b><span>${no ? "non c’è" : `corsa ${zz(modello(m).run)}`}</span></button>`; }).join("");
  $("#cArea").innerHTML = aree().map((a) => `<option value="${a.id}"${a.id === S.area ? " selected" : ""}>${esc(a.nome)}</option>`).join("");
}
function titoli() { const C = carta(); $("#cNome").textContent = C.nome; $("#cSotto").textContent = C.sotto; document.title = `${C.nome} – Ventaglio`; }
async function disegnaCarta() {
  const giro = ++S.giro, box = $("#cMappa"), C = carta(), A = area(), mid = usato(), t = S.t; if (!A) { box.innerHTML = guasto("Questa carta non c’è ancora: arriva con la prossima corsa."); return; }
  if (!A.forme) {
    const i = foto(mid, t); $(".c-letto").hidden = $(".c-legenda").hidden = true; box.classList.add("c-foto"); box.style.setProperty("--w", A.px?.[0] || 960); box.style.setProperty("--h", A.px?.[1] || 790);
    if (!i) { box.innerHTML = guasto("Questa carta non c’è per quest’ora."); return; }
    const metti = () => { if (giro === S.giro) { i.alt = `${C.nome}, ${A.nome}, ${quandoLungo(t)}`; box.replaceChildren(i); } };
    if (i.complete && i.naturalWidth) metti(); else { i.addEventListener("load", metti, { once: true }); i.addEventListener("error", () => { if (giro === S.giro) box.innerHTML = guasto(); }, { once: true }); if (!box.firstElementChild || box.querySelector("svg")) box.innerHTML = '<div class="c-attesa">Scarico la carta…</div>'; }
    return;
  }
  $(".c-letto").hidden = $(".c-legenda").hidden = false; box.classList.remove("c-foto"); if (!box.firstElementChild || box.querySelector("img,.c-guasto")) box.innerHTML = '<div class="c-attesa">Scarico la carta…</div>';
  let D = null; try { D = await prepara(mid, A.id, C.id, t); } catch (e) { if (giro === S.giro) box.innerHTML = guasto(navigator.onLine === false ? "Sei offline: questa carta non è tra quelle già scaricate." : undefined); return; }
  if (giro !== S.giro || !box.isConnected) return;
  if (!D) { box.innerHTML = guasto("Questa carta non c’è per quest’ora."); return; }
  S.D = D; const larga = box.clientWidth || W, u = larga < 480 ? Math.max(1, W / larga) : Math.max(0.5, 480 / larga);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${C.nome}, ${A.nome}, ${quandoLungo(t)}`)}">${strati(D)}<g class="c-testi">${testiSVG(D, u)}</g><g id="cMira"></g></svg>`;
  $(".c-legenda").innerHTML = legenda(C, A.id); lettura(u);
  for (const d of [1, 2]) { const T = tempi(), n = T[T.indexOf(t) + d]; if (n) prepara(mid, A.id, C.id, n).catch(() => {}); }  // le due dopo, pronte
}
function lettura(u = Math.max(0.5, Math.min(1, 480 / ($("#cMappa").clientWidth || W)))) {
  const { C, z, l, A } = S.D, casa = !S.punto, pt = S.punto || [S.casa.lon, S.casa.lat], [x, y] = xy(A, ...pt), fuori = x < 0 || y < 0 || x > W || y > H, v = leggi(z.g, A, ...pt, C.scala), V = []; let da = "";
  if (z.a && v >= 5) { const q = z.a[lim(Math.round((y - 18) / 26), 0, 13) * 15 + lim(Math.round((x - 13) / 26), 0, 14)]; if (q && q !== "!") da = ` da ${["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(((S.def.alfabeto.indexOf(q) / 64) * 360 + 180) / 45) % 8]}`; }
  V.push([C.valore, scrivi(C.id, v, true) + (v == null ? "" : da)]);
  if (l) { const w = leggi(l.g, A, ...pt, A.linee[C.linee]), t = [{ mslp: "Pressione", z500: "Z 500", z250: "Z 250" }[C.linee], w == null ? "–" : `${it(w)}${C.linee === "mslp" ? " hPa" : " dam"}`]; if (C.id === "mslp") V.unshift(t); else V.push(t); }
  const s = passiDi(S.m, C.id).find((q) => q.t === S.t), prima = s && s.run !== modello(S.m).run ? zz(s.run) : "";  // ECMWF 06 e 18: le scadenze lunghe sono della corsa di prima
  $(".c-letto").innerHTML = `<div><b>${casa ? esc(S.casa.nome) : `${it(Math.abs(pt[1]), 1)} N, ${it(Math.abs(pt[0]), 1)} ${pt[0] < 0 ? "O" : "E"}`}</b><span>${quandoBreve(S.t)}${prima ? `, corsa ${prima}` : ""}</span></div>${V.map(([n, q]) => `<div><span>${n}</span><b>${q}</b></div>`).join("")}`;
  const m = "M-16 0H-6M6 0H16M0 -16V-6M0 6V16";
  $("#cMira").innerHTML = fuori ? "" : `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(u)})"><path d="${m}" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/><path d="${m}" stroke="${ROSSO}" stroke-width="2.600" stroke-linecap="round"/><circle r="2.600" fill="${ROSSO}" stroke="#FFFFFF" stroke-width="1.200"/></g>`;
}
function tocca(e) {
  const s = e.target.closest("#cMappa svg"); if (!s || !S.D) return; const b = s.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * W, y = ((e.clientY - b.top) / b.height) * H, [cx, cy] = xy(S.D.A, S.casa.lon, S.casa.lat);
  S.punto = Math.hypot(x - cx, y - cy) < 9 ? null : lola(S.D.A, x, y); lettura();
}

// ---------- Confronto ----------
function vistaConfronto() {
  S.root.innerHTML = `${testata()}<div class="c-stretta">${scelta()}<div class="c-riga">${segmenti("Vista", [["0", "Quattro modelli"], ["1", "IA meno fisica"]], S.ia ? "1" : "0", "ia")}${segmenti("Area", [["italia", "Italia"], ["europa_ovest", "Europa"]], S.area, "areaC")}</div>${tempoHTML}</div>
    <div class="c-griglia" id="cQuattro"></div><div class="c-stretta"><div class="c-legenda"></div><p class="c-nota" id="cNota"></p><section class="c-tabella" id="cTab"></section></div>`;
}
/** Differenza tra due griglie, disegnata a gradini di colore su una tela. */
function differenza(tela, a, b, A, C) {
  const [x0, y0, nx, ny, p] = A.griglia, V = new Float32Array(nx * ny), dpr = Math.min(2, devicePixelRatio || 1), w = Math.round((tela.clientWidth || W) * dpr), hh = Math.round((w * H) / W);
  for (let i = 0; i < V.length; i++) V[i] = decodifica(a, i, C.scala) - decodifica(b, i, C.scala);
  tela.width = w; tela.height = hh; const g = tela.getContext("2d"), im = g.createImageData(w, hh), D = im.data, rgb = (q) => [1, 3, 5].map((k) => parseInt(q.slice(k, k + 2), 16)), CC = CALDI.map(rgb), FF = FREDDI.map(rgb), Z = rgb("#F3F6F8");
  const pesi = (q, n) => { const i = Math.floor(q), u = q - i, c = [((1 - u) ** 3) / 6, (3 * u ** 3 - 6 * u ** 2 + 4) / 6, (-3 * u ** 3 + 3 * u ** 2 + 3 * u + 1) / 6, u ** 3 / 6]; return c.map((k, j) => [lim(i - 1 + j, 0, n - 1), k]); };  // B-spline: niente spigoli
  const PX = Array.from({ length: w }, (_, x) => pesi((((x + 0.5) / w) * W / A.k + A.lon0 - x0) / p, nx)), riga = new Float32Array(nx);
  for (let y = 0; y < hh; y++) {
    const PY = pesi((lola(A, 0, ((y + 0.5) / hh) * H)[1] - y0) / p, ny); for (let i = 0; i < nx; i++) riga[i] = PY.reduce((s, [j, k]) => s + V[j * nx + i] * k, 0);
    for (let x = 0; x < w; x++) { const q = PX[x], v = (riga[q[0][0]] * q[0][1] + riga[q[1][0]] * q[1][1] + riga[q[2][0]] * q[2][1] + riga[q[3][0]] * q[3][1]) / C.scarto, n = Math.min(4, Math.floor(Math.abs(v))), c = n ? (v > 0 ? CC : FF)[n - 1] : Z, o = (y * w + x) * 4; D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = 255; }
  }
  g.putImageData(im, 0, 0);
}
async function disegnaConfronto() {
  const giro = ++S.giro, box = $("#cQuattro"), C = carta(), t = S.t, ar = S.area, L = MOD.filter(([m]) => S.man.models[m]); let D;
  if (S.ia) {
    box.className = "c-griglia una"; const ha = C.scarto && haCarta("aifs", C.id) && conForme("aifs"), [a, e, g] = await Promise.all([ha && prepara("aifs", ar, C.id, t, false).catch(() => null), ha && prepara("ecmwf", ar, C.id, t, false).catch(() => null), coste(ar)]); if (giro !== S.giro || !box.isConnected) return;
    const no = !ha ? "AIFS non calcola questa carta: niente da confrontare." : !a || !e ? "Per quest’ora manca uno dei due modelli." : "";
    box.innerHTML = `<div class="c-diff"><canvas></canvas><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Differenza tra AIFS ed ECMWF">${no ? "" : `<g transform="scale(${g.s})">${tratto(g.regioni, INK, 0.8, 'stroke-opacity=".4"')}${tratto(g.terra, INK, 1.2)}</g>`}</svg>${no ? `<p>${no}</p>` : ""}</div>`;
    if (!no) differenza(box.querySelector("canvas"), a.z.g, e.z.g, S.def.aree[ar], C);
    $(".c-legenda").innerHTML = legendaDiff(C); $("#cNota").textContent = no ? "" : "AIFS meno ECMWF: giallo dove l’IA ha valori più alti, blu dove sono più bassi.";
  } else {
    D = await Promise.all(L.map(([m]) => (haCarta(m, C.id) && conForme(m) ? prepara(m, ar, C.id, t).catch(() => 0) : null))); if (giro !== S.giro || !box.isConnected) return;
    const [px, py] = xy(S.def.aree[ar], S.casa.lon, S.casa.lat); box.className = "c-griglia";
    box.innerHTML = L.map(([m, n], i) => { const d = D[i]; return d ? `<button type="button" data-a="apri" data-v="${m}" aria-label="Apri ${esc(n)}"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${strati(d, true)}<circle cx="${f1(px)}" cy="${f1(py)}" r="8" fill="${ROSSO}" stroke="#FFFFFF" stroke-width="3"/></svg><span>${n}</span></button>`
      : `<div class="c-vuota"><span>${n}</span><p>${d === 0 ? "Carta non scaricata" : haCarta(m, C.id) ? "Non arriva a quest’ora" : `${n.split(",")[0]} non la calcola`}</p></div>`; }).join("");
    $(".c-legenda").innerHTML = legenda(C, ar); $("#cNota").textContent = "Tocca un modello per aprirlo in grande.";
  }
  tabella(giro);
}
/** I valori a casa, alla stessa ora di quattro giorni. */
async function tabella(giro) {
  const box = $("#cTab"), C = carta(), dentro = (ar) => { const [x0, y0, nx, ny, p] = S.def.aree[ar].griglia; return S.casa.lon > x0 && S.casa.lon < x0 + (nx - 1) * p && S.casa.lat > y0 && S.casa.lat < y0 + (ny - 1) * p; }, ar = dentro("italia") ? "italia" : "europa_ovest";
  const T = tempi(), G = [0, 1, 2, 3].map((k) => S.t + k * 24 * ORA).filter((t) => T.includes(t)), L = MOD.filter(([m]) => S.man.models[m]);
  const V = await Promise.all(L.map(([m]) => Promise.all(G.map((t) => (passiDi(m, C.id).some((x) => x.t === t) && conForme(m) ? quadro(m, ar, C.id, t).then((q) => (q ? leggi(q.g, S.def.aree[ar], S.casa.lon, S.casa.lat, C.scala) : null)).catch(() => null) : null)))));
  if (giro !== S.giro || !box.isConnected) return; const n = (v) => (v == null ? "–" : scrivi(C.id, v, true).replace(/ .*|°|%/, ""));
  const scarto = G.map((_, j) => { const q = V.map((r) => r[j]).filter((v) => v != null); return q.length > 1 ? Math.max(...q) - Math.min(...q) : null; });
  box.innerHTML = `<h2>Valori a ${esc(S.casa.nome)}, ${C.unita}</h2><table><thead><tr><th scope="col">Modello</th>${G.map((t) => `<th scope="col">${cap(fSett(t))} ${fNum(t)}</th>`).join("")}</tr></thead><tbody>${L.map(([, nm], i) => `<tr><th scope="row">${nm}</th>${V[i].map((v) => `<td>${n(v)}</td>`).join("")}</tr>`).join("")}<tr><th scope="row">Scarto</th>${scarto.map((v) => `<td>${n(v)}</td>`).join("")}</tr></tbody></table>`;
}

// ---------- Tutte le carte ----------
function vistaElenco() {
  const t = S.t, G = new Map(); for (const C of tutte()) { if (S.vista === "confronto" && C.prod) continue; if (!G.has(C.gruppo)) G.set(C.gruppo, []); G.get(C.gruppo).push(C); }
  const mid = S.man.models[S.m] ? S.m : "ecmwf", nomeM = MOD.find(([m]) => m === mid)?.[1] || "";
  S.root.innerHTML = `<section class="c-elenco"><header><div><h1>Tutte le carte</h1><p>${nomeM}, ${quandoBreve(t)}</p></div><button type="button" data-a="chiudi" aria-label="Chiudi">${ic("M5 5L17 17M17 5L5 17", 22, 2.8)}</button></header>
    ${[...G].map(([g, L]) => `<h2>${g}</h2><div class="c-schedine">${L.map((C) => { const m = C.prod ? S.ens : haCarta(mid, C.id) ? mid : "ecmwf"; return `<button type="button" data-a="scegli" data-v="${C.id}" data-m="${m}"${C.id === S.c ? ' aria-current="true"' : ""}><span class="c-mini"${C.prod ? "" : ` style="background:${C.col[0]}"`}></span><b>${C.nome}</b><span>${m !== mid && !C.prod ? `solo ${MOD.filter(([q]) => haCarta(q, C.id)).map(([, n]) => n.split(",")[0]).join(", ")}` : C.sotto.split(", con")[0]}</span></button>`; }).join("")}</div>`).join("")}</section>`;
  scrollTo(0, 0);
  const oss = new IntersectionObserver((E) => E.forEach(async (e) => {
    if (!e.isIntersecting) return; oss.unobserve(e.target); const b = e.target, c = b.dataset.v, m = b.dataset.m, box = b.querySelector(".c-mini"), C = carta(c);
    if (C.prod) { box.innerHTML = `<svg viewBox="0 0 164 116" aria-hidden="true"><path d="M0 0H164V116H0z" fill="#E4F1FF"/>${[0, 1, 2, 3, 4, 5].map((k) => tratto(`M0 ${30 + k * 4}C40 ${10 + k * 7} 70 ${66 - k * 5} 104 ${40 + k * 3}S150 ${30 + k * 9} 164 ${26 + k * 6}`, "#1F5CE0", 1.2) + tratto(`M0 ${76 + k * 3}C40 ${60 + k * 6} 80 ${104 - k * 5} 110 ${84 + k * 3}S150 ${70 + k * 7} 164 ${76 + k * 5}`, ROSSO, 1.2)).join("")}</svg>`; return; }
    try { const T = passiDi(m, c).map((x) => x.t), D = conForme(m) ? await prepara(m, "europa_ovest", c, vicino(T, t), false) : null; if (D && box.isConnected) box.innerHTML = `<svg viewBox="76 98 283 200" aria-hidden="true">${strati(D, true)}</svg>`; } catch (x) { /* resta il colore */ }
  }), { rootMargin: "200px" });
  $$(".c-schedine button").forEach((b) => oss.observe(b));
}

// ---------- Meteogramma ----------
const quantili = (M, i) => { const v = M.map((r) => r[i]).filter((x) => x != null).sort((a, b) => a - b); if (v.length < 3) return null; return [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => { const k = q * (v.length - 1), j = Math.floor(k); return v[j] + (v[Math.min(j + 1, v.length - 1)] - v[j]) * (k - j); }); };
const VARI = { t850: ["T 850 hPa", "Temperatura a 850 hPa, °C", "°", 4], t2m: ["T 2 metri", "Temperatura a 2 metri, °C", "°", 5], z500: ["Z 500 hPa", "Geopotenziale 500 hPa, dam", " dam", 8] };
const CONF = [["t2m", "Temperatura", "°C", 1], ["tp6", "Pioggia", "mm in 6 ore", 1], ["wind10", "Vento", "km/h", 0], ["gust", "Raffiche", "km/h", 0], ["mslp", "Pressione", "hPa", 0], ["tcc", "Nubi", "%", 0], ["t850", "T 850", "°C", 1], ["fzl", "Zero termico", "m", 0], ["snow", "Neve", "cm", 0]];
function vistaMeteogramma() {
  const C = S.man.cities || [], E = ensId(); if (!C.some((x) => x.id === S.citta)) S.citta = null;
  S.root.innerHTML = `${testata()}<div class="c-stretta"><div class="c-dove"><label class="c-luogo"><span class="sr">Località</span><select id="cCitta">${C.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select>${ic(GIU, 16, 3)}</label>${E.length > 1 ? segmenti("Scenari", E.map((e) => [e, e === "gefs" ? "GEFS" : "ECMWF"]), S.man.ensembles[S.ens] ? S.ens : E[0], "ens") : ""}</div>
    <div class="c-ora" aria-live="polite"></div><div class="c-riga">${segmenti("Come mostrare gli scenari", [["0", "Fasce"], ["1", "Tutte le linee"]], S.linee ? "1" : "0", "linee")}${segmenti("Che cosa", Object.entries(VARI).map(([k, v]) => [k, v[0].replace(" hPa", "").replace(" metri", " m")]), S.fascia, "fascia")}</div>
    <div class="c-graf" id="cScen"></div><p class="c-voci"><span><i style="background:#FFFFFF"></i>mediana</span><span><i style="background:${GIALLO}"></i>AIFS, IA</span><span><i class="q" style="opacity:.75"></i>metà degli scenari</span><span><i class="q" style="opacity:.35"></i>otto su dieci</span></p>
    <h2 class="c-h2">Modelli a confronto</h2><div class="c-pillole" role="group" aria-label="Grandezza">${CONF.map(([k, n]) => `<button type="button" data-a="conf" data-v="${k}" aria-pressed="${k === S.conf}">${n}</button>`).join("")}</div><div class="c-graf" id="cConf"></div><p class="c-voci" id="cVoci"></p></div>`;
}
/** Asse delle date e righe orizzontali di un grafico; X e Y sono in pixel veri, così le scritte non cambiano grandezza. */
function assi(x, y0, alto, tacche, Y, titolo, largo) { return `<text x="14" y="${y0 - 10}" class="g-t">${titolo}</text>${tacche.map((v) => `<path d="M34 ${f1(Y(v))}H${largo - 6}" stroke="${LIN}" stroke-width="${v === 0 && alto > 80 ? 2 : 1}"/><text x="28" y="${f1(Y(v) + 4)}" text-anchor="end" class="g-n">${it(v).replace(/\./g, v < 2000 && /hPa/.test(titolo) ? "" : ".")}</text>`).join("")}`; }
function giorniAsse(T, X, y0, y1, yt) {
  let o = "", ult = -99; const G = new Map(); T.forEach((t) => { const g = giornoISO(t); if (!G.has(g)) G.set(g, []); G.get(g).push(t); });
  for (const [, L] of G) { const a = X(L[0]), m = (X(L[0]) + X(L[L.length - 1])) / 2; if (L[0] !== T[0]) for (const [p, q] of y0.map((v, i) => [v, y1[i]])) o += `<path d="M${f1(a)} ${p}V${q}" stroke="${LIN}"/>`; if (m - ult < 27 || L.length < 2) continue; ult = m; o += `<text x="${f1(m)}" y="${yt}" text-anchor="middle" class="g-g">${cap(fSett(L[0]))}</text><text x="${f1(m)}" y="${yt + 16}" text-anchor="middle" class="g-n">${fNum(L[0])}</text>`; }
  return o;
}
const tondi = (lo, hi, n) => { const s = [1, 2, 4, 5, 8, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((q) => (hi - lo) / q <= n) || 2000, a = Math.floor(lo / s) * s, b = Math.ceil(hi / s) * s, L = []; for (let v = a; v <= b; v += s) L.push(v); return L.length < 2 ? [a, a + s] : L; };
async function disegnaMeteogramma() {
  const giro = ++S.giro, C = S.man.cities || [], id = S.citta || (S.citta = await cittaVicina(C)), eid = S.man.ensembles[S.ens] ? S.ens : ensId()[0]; if (giro !== S.giro || !$("#cCitta")) return; $("#cCitta").value = id;
  const E = eid && await getJSON(`data/ensemble/${eid}.json?r=${corsa(S.man.ensembles[eid].run)}`).catch(() => null), D = Object.fromEntries(await Promise.all(MOD.filter(([m]) => S.man.models[m]).map(async ([m]) => [m, await getJSON(`data/punti/${m}.json?r=${corsa(S.man.models[m].run)}`).catch(() => null)])));
  if (giro !== S.giro || !$("#cScen")) return; const Q = E?.cities?.[id];
  S.mg = { E, Q, D, id, eid }; if (Q) scenari(); else $("#cScen").innerHTML = '<p class="c-nota">Gli scenari non sono disponibili in questo momento.</p>'; confrontoModelli();
}
async function cittaVicina(C) {
  if (C.some((x) => x.id === S.casa.id)) return S.casa.id; const L = window.Citta.luoghi(), d = (x) => { const p = L.find((q) => q.id === x.id); return p ? (p.lat - S.casa.lat) ** 2 + ((p.lon - S.casa.lon) * 0.75) ** 2 : 1e9; };
  return [...C].sort((a, b) => d(a) - d(b))[0]?.id;
}
const serie = (d, id, k) => { const c = d?.cities?.[id]?.[k]; return c ? d.valid.map((t, i) => [Date.parse(t), c[i]]).filter(([, v]) => v != null) : []; };
const linea = (L, X, Y) => (L.length ? "M" + L.map(([t, v]) => `${f1(X(t))} ${f1(Y(v))}`).join("L") : "");
function scenari() {
  const { E, Q, D, id, eid } = S.mg, box = $("#cScen"), L = Math.max(320, box.clientWidth), T = E.valid.map(Date.parse), [, titolo, , gr] = VARI[S.fascia], n = T.length, X = (t) => 34 + ((t - T[0]) / (T[n - 1] - T[0])) * (L - 40), alto = L > 600 ? 250 : 176;
  const M = Q[S.fascia], q = T.map((_, i) => quantili(M, i)), qp = T.map((_, i) => quantili(Q.mslp, i)), pr = T.map((_, i) => { const v = Q.tp6.map((r) => r[i]).filter((x) => x != null); return v.length ? Math.round((v.filter((x) => x >= 1).length / v.length) * 100) : null; });
  const tutti = M.flat().filter((v) => v != null), lo = Math.floor(Math.min(...tutti) / gr) * gr, hi = Math.ceil(Math.max(...tutti) / gr) * gr, y1 = 26, y2 = y1 + alto + 34, y3 = y2 + 74 + 34, Y = (v) => y1 + alto - ((v - lo) / (hi - lo)) * alto, YR = (v) => y2 + 74 - (v / 100) * 74;
  const pp = qp.filter(Boolean), tp = tondi(Math.min(...pp.map((x) => x[0])), Math.max(...pp.map((x) => x[4])), 4), YP = (v) => y3 + 92 - ((v - tp[0]) / (tp[tp.length - 1] - tp[0])) * 92, fascia = (R, a, b, YY) => { const I = R.map((x, i) => [i, x]).filter(([, x]) => x); return "M" + I.map(([i, x]) => `${f1(X(T[i]))} ${f1(YY(x[a]))}`).join("L") + "L" + I.reverse().map(([i, x]) => `${f1(X(T[i]))} ${f1(YY(x[b]))}`).join("L") + "z"; };
  const med = (R) => R.map((x, i) => [T[i], x?.[2]]).filter(([, v]) => v != null), ai = (k) => serie(D.aifs, id, k).filter(([t]) => t >= T[0] && t <= T[n - 1]), t1 = []; for (let v = lo; v <= hi; v += gr * (hi - lo > gr * 7 ? 2 : 1)) t1.push(v); const bw = (L - 40) / (n - 1), tot = y3 + 92;
  box.innerHTML = `<svg width="${L}" height="${tot + 42}" viewBox="0 0 ${L} ${tot + 42}" role="img" aria-label="${esc(titolo)}, pioggia e pressione negli scenari">${giorniAsse(T, X, [y1, y2, y3], [y1 + alto, y2 + 74, tot], tot + 18)}${assi(X, y1, alto, t1, Y, titolo, L)}
    ${S.linee ? `<path d="${M.map((r) => linea(r.map((v, i) => [T[i], v]).filter(([, v]) => v != null), X, Y)).join("")}" fill="none" stroke="${BLU}" stroke-opacity=".55"/>` : `<path d="${fascia(q, 0, 4, Y)}" fill="${BLU}" fill-opacity=".3"/><path d="${fascia(q, 1, 3, Y)}" fill="${BLU}" fill-opacity=".45"/>`}${tratto(linea(ai(S.fascia), X, Y), GIALLO, 2.2)}${tratto(linea(med(q), X, Y), "#FFFFFF", 2.6)}
    ${assi(X, y2, 74, [0, 50, 100], YR, "Scenari con almeno 1 mm in 6 ore, %", L)}${pr.map((v, i) => (v ? `<path d="M${f1(X(T[i]) - bw + 0.8)} ${f1(YR(v))}H${f1(X(T[i]) - 0.8)}V${y2 + 74}H${f1(X(T[i]) - bw + 0.8)}z" fill="${BLU}"/>` : "")).join("")}
    ${assi(X, y3, 92, tp, YP, "Pressione al suolo, hPa", L)}<path d="${fascia(qp, 0, 4, YP)}" fill="${BLU}" fill-opacity=".3"/><path d="${fascia(qp, 1, 3, YP)}" fill="${BLU}" fill-opacity=".45"/>${tratto(linea(ai("mslp"), X, YP), GIALLO, 2.2)}${tratto(linea(med(qp), X, YP), "#FFFFFF", 2.6)}<g class="g-cur"></g></svg>
    <input type="range" min="0" max="${n - 1}" value="${S.i = lim(S.i, 0, n - 1)}" aria-label="Scorri le ore" style="height:${tot}px;left:26px;width:${L - 24}px">`;
  const segna = () => {
    const i = S.i, t = T[i], u = VARI[S.fascia], a = q[i], b = qp[i], x = X(t), d = S.fascia === "z500" ? 0 : 1;
    box.querySelector(".g-cur").innerHTML = `<path d="M${f1(x)} ${y1}V${y1 + alto}M${f1(x)} ${y2}V${y2 + 74}M${f1(x)} ${y3}V${tot}" stroke="${ROSSO}" stroke-width="2.600"/>${a ? `<circle cx="${f1(x)}" cy="${f1(Y(a[2]))}" r="6" fill="${ROSSO}" stroke="#FFFFFF" stroke-width="2"/>` : ""}`;
    $(".c-ora").innerHTML = `<p><b>${quandoLungo(t)}</b><span>${eid === "gefs" ? "GEFS" : "ECMWF ENS"}, ${E.members} scenari, corsa ${zz(E.run)}</span></p><div><span>${u[0]}</span><b>${a ? it(a[2], d) + u[2] : "–"}</b><span>${a ? `da ${it(a[0], d)} a ${it(a[4], d)}` : ""}</span></div><div><span>Pioggia in 6 ore</span><b>${pr[i] == null ? "–" : `${pr[i]}%`}</b><span>degli scenari</span></div><div><span>Pressione</span><b>${b ? `${it(b[2])} hPa` : "–"}</b><span>${b ? `da ${it(b[0])} a ${it(b[4])}` : ""}</span></div>`;
    S.tt = t; if (S.segnaConf) S.segnaConf();
  };
  box.querySelector("input").addEventListener("input", (e) => { S.i = +e.target.value; segna(); }); segna();
}
function confrontoModelli() {
  const { D, id } = S.mg, box = $("#cConf"), L = Math.max(320, box.clientWidth), [k, nk, u, dc] = CONF.find((x) => x[0] === S.conf), R = MOD.map(([m, n]) => [m, n, serie(D[m], id, k)]).filter((x) => x[2].length); S.segnaConf = null;
  if (!R.length) { box.innerHTML = '<p class="c-nota">Dati non disponibili.</p>'; $("#cVoci").innerHTML = ""; return; }
  const T = [...new Set(R.flatMap((x) => x[2].map(([t]) => t)))].sort((a, b) => a - b).slice(0, 65), v = R.flatMap((x) => x[2].map(([, y]) => y)), base = ["tp6", "wind10", "gust", "tcc", "snow"].includes(k) ? 0 : Math.min(...v), ta = tondi(base, Math.max(...v, base + (k === "tp6" ? 5 : k === "snow" ? 5 : 1)), 5), alto = L > 600 ? 230 : 168, y0 = 26, lo = ta[0], hi = ta[ta.length - 1];
  const sin = k === "fzl" ? 46 : 34, X = (t) => sin + ((t - T[0]) / (T[T.length - 1] - T[0])) * (L - sin - 6), Y = (q) => y0 + alto - ((q - lo) / (hi - lo)) * alto, bw = (L - 40) / T.length;
  box.innerHTML = `<svg width="${L}" height="${y0 + alto + 42}" viewBox="0 0 ${L} ${y0 + alto + 42}" role="img" aria-label="Confronto tra i modelli">${giorniAsse(T, X, [y0], [y0 + alto], y0 + alto + 18)}${assi(X, y0, alto, ta, Y, `${nk}, ${u}`, L).replace(/x="28"/g, `x="${sin - 6}"`)}${k === "tp6" ? R.map(([m, , s], j) => s.map(([t, q]) => (q >= 0.1 ? `<path d="M${f1(X(t) - bw + (bw * (j + 0.1)) / R.length)} ${f1(Y(q))}h${f1((bw * 0.8) / R.length)}V${y0 + alto}h-${f1((bw * 0.8) / R.length)}z" fill="${TINTE[m]}"/>` : "")).join("")).join("") : R.map(([m, , s]) => tratto(linea(s.filter(([t]) => t <= T[T.length - 1]), X, Y), TINTE[m], 2.2)).join("")}<g class="g-cur"></g></svg>
    <input type="range" min="0" max="${T.length - 1}" value="0" aria-label="Scorri le ore" style="height:${y0 + alto}px;left:${sin - 8}px;width:${L - sin + 10}px">`;
  const inp = box.querySelector("input"), mostra = (t) => { const x = X(t); box.querySelector(".g-cur").innerHTML = x < sin - 1 || x > L ? "" : `<path d="M${f1(x)} ${y0}V${y0 + alto}" stroke="${ROSSO}" stroke-width="2.600"/>`; $("#cVoci").innerHTML = `<b>${quandoLungo(t)}</b>${R.map(([m, n, s]) => { const q = s.find(([a]) => a === t); return `<span><i style="background:${TINTE[m]}"></i>${n} <b>${q ? it(q[1], dc) : "–"}</b></span>`; }).join("")}`; };
  inp.addEventListener("input", () => mostra(T[+inp.value])); S.segnaConf = () => { const t = vicino(T, S.tt ?? Date.now()); inp.value = T.indexOf(t); mostra(t); }; S.segnaConf();
}

// ---------- Verifica ----------
const MISURE = [["errore", "Media", "Errore medio, °C"], ["errore_max", "Massime", "Errore sulle massime, °C"], ["errore_min", "Minime", "Errore sulle minime, °C"], ["scarto", "Tendenza", "Tendenza, °C"]];
function vistaVerifica() { S.root.innerHTML = `${testata()}<div class="c-stretta" id="cVer"><p class="c-nota">Scarico la verifica…</p></div>`; }
async function disegnaVerifica() {
  const giro = ++S.giro; let V = null; try { V = S.V ||= await getJSON(`data/verifica/classifica.json?u=${Date.now()}`); } catch (e) { /* sotto */ } const box = $("#cVer"); if (giro !== S.giro || !box) return;
  const I = V?.italia, GG = ["1", "3", "5"], N = [["ventaglio", "Ventaglio", "#FFFFFF"], ["icon-eu", "ICON-EU", "#A8D6FF"], ["ecmwf", "ECMWF", "#3D97FF"], ["gfs", "GFS", "#30D0A8"], ["aifs", "AIFS, IA", GIALLO]].filter(([m]) => GG.some((g) => I?.[g]?.[m]));
  if (!N.length) { box.innerHTML = '<p class="c-nota">La verifica non è disponibile in questo momento.</p>'; return; }
  const [k, , tit] = MISURE[S.ver], bias = k === "scarto", T = N.map(([m]) => GG.map((g) => I[g]?.[m]?.[k] ?? null)), tt = T.flat().filter((v) => v != null), mi = bias ? 0 : Math.min(...tt), ma = Math.max(...tt.map(Math.abs)), RA = ["#CFE8FF", "#97CCFF", "#58A6F8", "#1F70D0", "#1556A8"], n1 = (v) => (bias && v > 0 ? "+" : "") + it(v, 1);
  const ord = N.map((_, i) => i).sort((a, b) => Math.abs(T[a][0] ?? 99) - Math.abs(T[b][0] ?? 99)), cella = (v) => { if (v == null) return "<td>–</td>"; const q = Math.min(4, Math.floor(((Math.abs(v) - mi) / (ma - mi || 1)) * 4.999)); return `<td style="background:${RA[q]};color:${q < 3 ? INK : "#FFFFFF"}">${n1(v)}</td>`; };
  const L = Math.min(620, Math.max(320, box.clientWidth - 40)), b0 = bias ? Math.min(0, Math.floor(Math.min(...tt))) : Math.floor(mi), b1 = Math.max(b0 + 1, Math.ceil(Math.max(...tt))), Y = (v) => 140 - ((v - b0) / (b1 - b0)) * 128, X = (j) => 34 + ((L - 126) / 2) * j;
  const fine = ord.map((i) => { const p = T[i].map((v, j) => [j, v]).filter((q) => q[1] != null), u = p[p.length - 1]; return { i, p, x: X(u[0]) + 8, y: Y(u[1]) + 4 }; }).sort((a, b) => a.y - b.y);
  fine.forEach((q, j) => { for (let z = 0; z < j; z++) if (Math.abs(fine[z].x - q.x) < 60 && q.y - fine[z].y < 15) q.y = fine[z].y + 15; }); const giu = Math.max(0, fine[fine.length - 1].y - 142); if (giu) fine.forEach((q) => { q.y -= giu; });
  const tac = tondi(b0, b1, 6).filter((v) => v >= b0 && v <= b1), D = (s) => { const d = new Date(s + "T12:00:00Z"); return `${fNum(d)} ${fMeseL(d)}`; }, gd = GG.map((g) => Math.max(0, ...Object.values(I[g] || {}).map((x) => x.giorni || 0)));
  box.innerHTML = `<div class="c-tit"><h2>${tit}</h2><p>${bias ? "Con il più prevede troppo caldo, con il meno troppo freddo" : "Quanto sbaglia in media: più basso è meglio"}</p></div>${segmenti("Misura", MISURE.map((x, i) => [String(i), x[1]]), String(S.ver), "misura")}
    <table class="c-calore"><thead><tr><th scope="col">Modello</th><th scope="col">a 1 giorno</th><th scope="col">a 3 giorni</th><th scope="col">a 5 giorni</th></tr></thead><tbody>${ord.map((i) => `<tr><th scope="row">${N[i][1]}</th>${T[i].map(cella).join("")}</tr>`).join("")}</tbody></table>
    <h2 class="c-h2">Come cambia con la distanza</h2><div class="c-graf"><svg width="${L}" height="168" viewBox="0 0 ${L} 168" role="img" aria-label="La misura scelta a uno, tre e cinque giorni">${tac.map((v) => `<path d="M30 ${f1(Y(v))}H${X(2)}" stroke="${LIN}"/><text x="22" y="${f1(Y(v) + 4)}" text-anchor="end" class="g-n">${it(v)}</text>`).join("")}${fine.map((q) => `<path d="M${q.p.map(([j, v]) => `${f1(X(j))} ${f1(Y(v))}`).join("L")}" fill="none" stroke="${N[q.i][2]}" stroke-width="${N[q.i][0] === "ventaglio" ? 4 : 2.4}" stroke-linejoin="round" stroke-linecap="round"/><text x="${f1(q.x)}" y="${f1(q.y)}" class="g-g" style="fill:${N[q.i][2]}">${N[q.i][1]}</text>`).join("")}<text x="34" y="164" class="g-g">1 giorno</text><text x="${X(1)}" y="164" text-anchor="middle" class="g-g">3 giorni</text><text x="${X(2)}" y="164" text-anchor="middle" class="g-g">5 giorni</text></svg></div>
    <p class="c-nota">${Object.keys(V.stazioni || {}).length} aeroporti, dal ${D(V.dal)} al ${D(V.al)}. Giornate confrontate: ${gd[0]} a un giorno, ${gd[1]} a tre, ${gd[2]} a cinque. <a href="#ia-contro-fisica">Aeroporto per aeroporto</a></p>`;
}

// ---------- l'immagine da condividere ----------
const daSVG = (s) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s); });
async function manda() {
  const C = carta(), A = area(), mid = usato(), nm = [...MOD, ["gefs", "GEFS"], ["ecmwf-ens", "ECMWF ENS"]].find(([m]) => m === mid)?.[1] || mid, nome = `ventaglio-${C.id}-${mid}-${giornoISO(S.t)}-${String(oraDi(S.t)).padStart(2, "0")}.png`;
  const tela = document.createElement("canvas"), g = tela.getContext("2d"), LW = 1080, scr = (t, x, y, f, c = "#FFFFFF", al = "left", bordo) => { g.font = `${f} Archivo, Arial, sans-serif`; g.textAlign = al; g.fillStyle = c; if (bordo) { g.strokeStyle = bordo[0]; g.lineWidth = bordo[1]; g.lineJoin = "round"; g.strokeText(t, x, y); } g.fillText(t, x, y); };
  try {
    await Promise.all(["500 30px Archivo", "700 52px Archivo"].map((f) => document.fonts.load(f))); tela.width = LW; tela.height = 1350; g.fillStyle = BG; g.fillRect(0, 0, LW, 1350);
    scr(C.nome, 50, 92, "700 52px"); scr(`${nm}, corsa ${zz(modello(mid).run)}`, 50, 142, "500 32px", MUTO); scr(quandoLungo(S.t), 50, 186, "700 32px", GIALLO);
    const logo = await daSVG(await fetch("logo-scuro.svg").then((r) => r.text())).catch(() => null); if (logo) { const w = 250, k = logo.naturalHeight / logo.naturalWidth || 0.21; g.drawImage(logo, LW - 50 - w, 52, w, w * k); }
    if (A.forme) {
      const D = await prepara(mid, A.id, C.id, S.t), k = LW / W, i = await daSVG(`<svg xmlns="http://www.w3.org/2000/svg" width="${LW}" height="${LW * H / W}" viewBox="0 0 ${W} ${H}">${strati(D).replace(/vector-effect="non-scaling-stroke"/g, NV).replace(/stroke-width="([\d.]+)"/g, (_, w) => `stroke-width="${(w * 2).toFixed(1)}"`)}</svg>`);
      g.drawImage(i, 0, 226); for (const [x, y, t, q, c, b] of scritte(D)) scr(t, x * k, y * k + 226, `700 ${q * 2.1}px`, c, "center", [b, q > 20 ? 11 : 7]);
      const [a, b] = classi(C, A.id), cl = C.col.slice(a, b + 1), w = 980 / cl.length; let ult = 0; cl.forEach((c, j) => { g.fillStyle = c; g.fillRect(50 + j * w, 1258, w + 0.5, 26); });
      const salto = { t850: 4, t500: 4, t2m: 4, z500: 12, mslp: 12, thetae850: 8 }[C.id] || 0; g.font = "600 26px Archivo, Arial, sans-serif"; for (let j = a; j < b; j++) { const v = C.liv[j], t = v < 1000 ? String(v).replace(".", ",").replace("-", "−") : it(v), x = 50 + (j - a + 1) * w, q = g.measureText(t).width / 2; if ((salto && v % salto) || x - q < ult + 16 || x + q > 930) continue; scr(t, x, 1318, "600 26px", "#FFFFFF", "center"); ult = x + q; } scr(C.unita, 1030, 1318, "600 26px", MUTO, "right");
    } else { const i = await new Promise((ok, ko) => { const q = new Image(); q.crossOrigin = "anonymous"; q.onload = () => ok(q); q.onerror = ko; q.src = foto(mid, S.t).src + "&c=1"; }), hh = (LW * i.naturalHeight) / i.naturalWidth; g.drawImage(i, 0, 226 + Math.max(0, (1080 - hh) / 2), LW, hh); }
    const blob = await new Promise((ok) => tela.toBlob(ok, "image/png")), file = new File([blob], nome, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: C.nome, text: `${C.nome}, ${quandoLungo(S.t)}: ${location.href}` }); } catch (e) { if (e?.name !== "AbortError") throw e; } return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); parla("Immagine salvata");
  } catch (e) { parla("Non riesco a creare l’immagine: riprova tra poco"); }
}

// ---------- insieme ----------
const VISTE = { carte: vistaCarte, confronto: vistaConfronto, meteogramma: vistaMeteogramma, verifica: vistaVerifica }, DISEGNI = { carte: disegnaCarta, confronto: disegnaConfronto, meteogramma: disegnaMeteogramma, verifica: disegnaVerifica };
function disegna() { indirizzo(); return DISEGNI[S.vista](); }
function tutto() {
  sistema(); S.segnaConf = null; if (S.elenco) { vistaElenco(); return; }
  VISTE[S.vista](); if (S.vista === "carte") modelli(); if (S.vista === "carte" || S.vista === "confronto") { titoli(); tempo(); ricorda(); } else document.title = `${S.vista === "verifica" ? "Verifica dei modelli" : "Meteogramma"} – Ventaglio`; disegna();
}
function indirizzo() {
  const C = carta(), piu = Math.round((S.t - Date.parse(modello(S.vista === "confronto" ? "ecmwf" : usato())?.run || 0)) / ORA);
  const u = S.vista === "verifica" ? "#verifica" : S.vista === "meteogramma" ? `#localita/${S.citta || S.casa.id || ""}` : S.vista === "confronto" ? `#confronto/${S.area}/${S.c}/${piu}` : `#${C.prod ? "ensemble" : "carte"}/${usato()}/${S.area}/${S.c}/${piu}`;
  if (location.hash !== u) history.replaceState(null, "", u);
}
/** L'indirizzo decide che cosa mostrare; valgono anche tutti quelli vecchi (#gfs/italia/z500/12, #confronto/gfs/ecmwf/...). */
function daIndirizzo(p) {
  const v = p[0], ore = (x, mid) => { const e = modello(mid); if (x != null && x !== "" && !isNaN(+x) && e) S.t = Date.parse(e.run) + +x * ORA; }, zona = (a) => { if (a && ((S.man.regions || []).some((r) => r.id === a))) S.area = a; }; S.elenco = false;
  if (v === "verifica") S.vista = "verifica"; else if (v === "localita" || v === "meteogramma") { S.vista = "meteogramma"; if (p[1]) S.citta = p[1]; if (S.man.ensembles[p[2]]) S.ens = p[2]; }
  else if (v === "confronto") { S.vista = "confronto"; const q = S.man.models[p[1]] ? p.slice(3) : p.slice(1), rif = S.man.models[p[1]] ? p[1] : "ecmwf"; zona(q[0]); if (carta(q[1])) S.c = q[1]; ore(q[2], rif); }
  else if (v === "ensemble") { S.vista = "carte"; if (S.man.ensembles[p[1]]) S.ens = p[1]; zona(p[2]); S.c = PRODOTTI.some((x) => x.id === p[3]) ? p[3] : "spaghetti"; ore(p[4], S.ens); }
  else { const q = v === "carte" ? p.slice(1) : p; if (!q.length) { if (v === "carte" && !["carte", "confronto"].includes(S.vista)) S.vista = "carte"; return; } S.vista = "carte"; if (S.man.models[q[0]]) S.m = q[0]; zona(q[1]); if (carta(q[2])) S.c = q[2]; ore(q[3], S.m); }
}
const AZIONI = {
  vista: (v) => { ferma(); S.vista = v; tutto(); scrollTo(0, 0); }, elenco: () => { ferma(); S.elenco = true; vistaElenco(); }, chiudi: () => { S.elenco = false; tutto(); scrollTo(0, 0); }, scegli: (v) => { S.c = v; S.elenco = false; tutto(); scrollTo(0, 0); },
  prima: () => cambia(-1), dopo: () => cambia(1), modello: (v) => { if (carta().prod) S.ens = v; else S.m = v; sistema(); modelli(); tempo(); ricorda(); disegna(); }, giorno: (v) => { ferma(); const T = tempi().filter((t) => giornoISO(t) === v); vaiA(T.find((t) => oraDi(t) === oraDi(S.t)) ?? vicino(T, T[0] + 12 * ORA)); },
  ora: (v) => { ferma(); vaiA(+v); }, play: suona, riprova: () => disegna(), manda, ia: (v) => { S.ia = v === "1"; tutto(); }, areaC: (v) => { S.area = v; tutto(); }, apri: (v) => { ferma(); S.m = v; S.vista = "carte"; tutto(); scrollTo(0, 0); },
  linee: (v) => { S.linee = v === "1"; premi("linee", v); scenari(); }, fascia: (v) => { S.fascia = v; premi("fascia", v); scenari(); }, ens: (v) => { S.ens = v; premi("ens", v); disegna(); }, conf: (v) => { S.conf = v; premi("conf", v); confrontoModelli(); }, misura: (v) => { S.ver = +v; disegna(); } };
const premi = (a, v) => $$(`[data-a="${a}"]`).forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
function cambia(d) { const L = tutte().filter((x) => S.vista !== "confronto" || !x.prod), i = L.findIndex((x) => x.id === S.c); S.c = L[(i + d + L.length) % L.length].id; const va = !!S.va; ferma(); sistema(); titoli(); if (S.vista === "carte") modelli(); tempo(); ricorda(); disegna(); if (va) suona(); }
let largo = 0;
function ascolta(root) {
  root.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) { AZIONI[b.dataset.a](b.dataset.v); return; } tocca(e); });
  root.addEventListener("change", (e) => { if (e.target.id === "cArea") { S.area = e.target.value; S.punto = null; sistema(); modelli(); tempo(); ricorda(); disegna(); } if (e.target.id === "cCitta") { S.citta = e.target.value; disegna(); } });
  document.addEventListener("keydown", (e) => {
    if (!S.vivo || S.elenco || !["carte", "confronto"].includes(S.vista) || e.altKey || e.ctrlKey || e.metaKey || e.target.closest("input,select,textarea")) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); ferma(); passo(e.key === "ArrowRight" ? 1 : -1); } else if (e.key === " " && !e.target.closest("button,a")) { e.preventDefault(); suona(); }
  });
  addEventListener("resize", () => { if (!S.vivo || S.elenco || Math.abs(innerWidth - largo) < 2) return; largo = innerWidth; clearTimeout(S.rs); S.rs = setTimeout(() => { if (S.vivo) disegna(); }, 150); });
}
async function mostra(root, man, parti) {
  if (!S.root) { S.root = root; ascolta(root); try { Object.assign(S, JSON.parse(localStorage.getItem("ventaglio.carte")) || {}); } catch (e) { /* prima volta */ } }
  S.vivo = true; S.man = man; largo = innerWidth;
  if (!man || !Object.keys(man.models || {}).length) { root.innerHTML = '<div class="c-stretta"><h1 class="c-h2">Le carte non sono ancora pronte</h1><p class="c-nota">Arrivano con la prossima corsa dei modelli. Riapri la pagina più tardi.</p></div>'; return; }
  try {
    const id = window.Citta.remembered(), [def, p] = await Promise.all([S.def || getJSON("geo/carte.json?v=2"), id ? window.Citta.place(id).catch(() => null) : null]); S.def = def;
    S.casa = p && p.lat != null ? { id: p.id, nome: p.nome.split("/")[0], lat: p.lat, lon: p.lon } : { id: "roma", nome: "Roma", lat: 41.89, lon: 12.48 };
  } catch (e) { root.innerHTML = `<div class="c-stretta"><p class="c-nota">Non riesco a scaricare le carte: controlla la connessione.</p></div>`; return; }
  if (!S.vivo) return; daIndirizzo(parti); tutto();
}
/** Una corsa nuova mentre si guarda: si resta sulla stessa ora. */
function aggiorna(man) { const T = S.man; S.man = man; if (!S.vivo || !S.def || S.elenco) return; if (!T || Object.keys(man.models).some((m) => T.models[m]?.run !== man.models[m].run) || T.maps_base !== man.maps_base) { ferma(); S.V = null; tutto(); } }
function chiudi() { S.vivo = false; ferma(); S.giro++; }
window.Carte = { mostra, aggiorna, chiudi, vive: ["carte", "confronto", "ensemble", "localita", "meteogramma", "verifica"] };
})();
