/* Ventaglio – le schermate dell'app: Oggi con il ventaglio delle ore, Giorni e il dettaglio di un giorno, Tutti i dati,
   Luoghi, Neve e piste di una località, Allerta. I dati e i testi comuni stanno in citta.js, le storie in condividi.js. */
(() => {
"use strict";
const C = window.Citta, h = C.h;
const { esc, num, cap, romeDate, addDays, dayName, dateObj, km, store } = h;
const INK = "#0B2342", ROSSO = "#E0122F", GIALLO = "#FFC400", BLU = "#0868E6";
const VENTI = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ovest", "ovest", "nord-ovest"];
const V = { root: null, raf: 0, fine: null, geo: null, pioggia: {} };

// ---------- piccoli aiuti ----------
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const rgb = (c) => `rgb(${c.join(",")})`;
const f1 = (v) => v.toFixed(1);
const segno = (t) => (t == null ? "–" : String(Math.round(t) || 0).replace("-", "−"));
const gradi = (t) => `${segno(t)}°`;
const nome = (data) => data.nome.split("/")[0];
const fermo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const vento8 = (dir) => VENTI[Math.round(((dir % 360) + 360) % 360 / 45) % 8];
const daVento = (dir) => `da ${vento8(dir)}`;
const fMese = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });
const fSett = new Intl.DateTimeFormat("it-IT", { weekday: "long", timeZone: "UTC" });
const fSettC = new Intl.DateTimeFormat("it-IT", { weekday: "short", timeZone: "UTC" });
const FESTE = { "12-25": "Natale", "01-01": "Capodanno", "08-15": "Ferragosto" };
/** "Oggi", "Domani", "Natale", "Giovedì 24" */
function nomeGiorno(iso, oggi = romeDate()) {
  if (iso === oggi) return "Oggi";
  if (iso === addDays(oggi, 1)) return "Domani";
  return FESTE[iso.slice(5)] || `${cap(fSett.format(dateObj(iso)))} ${dateObj(iso).getUTCDate()}`;
}
const giorni = (data) => { const o = romeDate(), g = data.giorni.filter((d) => d.data >= o); return g.length ? g : data.giorni; };
/** Istante UTC di un'ora italiana. */
function istante(iso, ora) {
  const t = Date.parse(iso + "T00:00:00Z") + ora * 36e5;
  const loc = Date.parse(new Date(t).toLocaleString("sv-SE", { timeZone: "Europe/Rome" }).replace(" ", "T") + "Z");
  return t - (loc - t);
}
const alle = (o) => (o % 24 === 0 ? "a mezzanotte" : o === 1 ? "all’1" : `alle ${o}`);
const dalle = (o) => (o % 24 === 0 ? "da mezzanotte" : o === 1 ? "dall’1" : `dalle ${o}`);

// ---------- disegni ----------
const NUVOLA = "M-62 34a27 27 0 0 1 2-54a40 40 0 0 1 74-14a30 30 0 0 1 44 20a24.500 24.500 0 0 1 4 48z";
const nuvola = (x, y, s, col, o = 1) => `<path d="${NUVOLA}" transform="translate(${f1(x)} ${f1(y)}) scale(${s})" fill="${col}" fill-opacity="${o}"/>`;
const IC = {
  condividi: '<path d="M12 15V4M7.800 8L12 3.800L16.200 8M7 11H5.500a1.500 1.500 0 0 0-1.500 1.500v6a1.500 1.500 0 0 0 1.500 1.500h13a1.500 1.500 0 0 0 1.500-1.500v-6a1.500 1.500 0 0 0-1.500-1.500H17"/>',
  cerca: '<path d="M10.500 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 0 0 0-13zM15.500 15.500L20.500 20.500"/>',
  stella: '<path d="M12 3.500l2.600 5.400l5.900.8l-4.300 4.100l1 5.900L12 16.900l-5.200 2.800l1-5.900L3.500 9.700l5.900-.8z"/>',
  neve: '<path d="M12 3V21M4.200 7.500L19.800 16.500M19.800 7.500L4.200 16.500M9.500 4.500L12 7L14.500 4.500M9.500 19.500L12 17L14.500 19.500"/>',
  giu: '<path d="M6 9.500L12 15.500L18 9.500"/>', su: '<path d="M6 14.500L12 8.500L18 14.500"/>', sin: '<path d="M14.500 5L8 12L14.500 19"/>', des: '<path d="M9.500 5L16 12L9.500 19"/>', chiudi: '<path d="M5.500 5.500L18.500 18.500M18.500 5.500L5.500 18.500"/>',
};
const ic = (n, size = 26, w = 2.2) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" stroke-width="${w}" aria-hidden="true">${IC[n]}</svg>`;
const triangolo = (w, a = INK, b = GIALLO) => `<svg width="${w}" height="${w}" viewBox="0 0 34 34" aria-hidden="true"><path d="M17 3L32 30H2z" fill="${a}"/><path d="M17 12.500V20.500M17 25v.1" stroke="${b}" stroke-width="3.200" stroke-linecap="round"/></svg>`;
const ALLERTA = { 1: { nome: "gialla", bg: "#FFC400", ink: INK }, 2: { nome: "arancione", bg: "#FF8A00", ink: INK }, 3: { nome: "rossa", bg: "#E0122F", ink: "#FFFFFF" } };

/** Che tempo c'è, in pezzi da disegnare: sole, luna, nuvola (1 chiara, 2 scura), gocce, fiocchi, lampo. */
function pezzi(code, notte) {
  const T = { sereno: [1, 0], "poco-nuvoloso": [1, 1], nuvoloso: [0, 1], coperto: [0, 2], rovesci: [1, 1, 2], pioggia: [0, 2, 3], "pioggia-forte": [0, 2, 4],
    temporale: [0, 2, 2, 0, 1], neve: [0, 1, 0, 3], "rovesci-neve": [1, 1, 0, 3], "pioggia-neve": [0, 1, 2, 1] }[code] || [0, 1];
  return { sole: T[0] && !notte, luna: T[0] && notte, nube: T[1], gocce: T[2] || 0, fiocchi: T[3] || 0, lampo: T[4] || 0 };
}
/** Il simbolo del tempo, centrato in 0,0 e largo circa 24. */
function simbolo(p, scuro) {
  const nube = scuro ? "#FFFFFF" : p.nube === 2 ? "#5A8FCC" : "#8AB8EA", acqua = scuro ? "#FFFFFF" : BLU, solo = !p.nube, y = p.gocce || p.fiocchi || p.lampo ? -3 : 0;
  const G = { 1: [1], 2: [-3, 5], 3: [-5, 1, 7], 4: [-7, -2, 3, 8] }[p.gocce] || [], F = { 1: [2], 3: [-5, 1, 7] }[p.fiocchi] || [];
  return `<g transform="translate(0 ${y})">${p.sole ? `<circle cx="${solo ? 0 : 5}" cy="${solo ? 1 : -5}" r="${solo ? 7.6 : 6.5}" fill="${scuro ? GIALLO : "#FFA800"}"/>` : ""}${
    p.luna ? `<path d="M3 -8A8.500 8.500 0 1 0 8.500 3.500A7 7 0 0 1 3 -8z" fill="${scuro ? "#E4EDFF" : "#5B70DC"}"${solo ? "" : ' transform="translate(5 -5) scale(.8)"'}/>` : ""}${
    p.nube ? `<path d="M-8.500 7a5 5 0 0 1 .4-10a7.300 7.300 0 0 1 13.600-1.600A5.800 5.800 0 0 1 8.500 7z" fill="${nube}"/>` : ""}${
    G.length ? `<path d="${G.map((x) => `M${x} 10.500l-1.600 ${p.gocce === 4 ? 5.500 : 4.500}`).join("")}" stroke="${acqua}" stroke-width="2.400" stroke-linecap="round" fill="none"/>` : ""}${
    F.length ? `<path d="${F.map((x, i) => `M${x} ${i === 1 ? 14.500 : 11.500}v.1`).join("")}" stroke="${acqua}" stroke-width="4" stroke-linecap="round" fill="none"/>` : ""}${
    p.lampo ? `<path d="M3 8L-2 14h3.600L-.6 19L6 12H2.600L5.200 8z" fill="${scuro ? GIALLO : "#FFA800"}"/>` : ""}</g>`;
}
const icona = (code, size = 34, notte = false) => `<svg width="${size}" height="${size}" viewBox="-15.500 -16 31 31" aria-hidden="true">${simbolo(pezzi(code, notte))}</svg>`;

/** Il ventaglietto della certezza: chiuso, socchiuso, aperto. */
function ventaglietto(stato, w = 40, scuro = false) {
  const [mezzo, n] = { deciso: [13, 2], quasi: [36, 4], aperto: [62, 6] }[stato] || [36, 4], cx = 60, cy = 72, R = 66, r = 30, rad = Math.PI / 180;
  const P = (g, q) => `${f1(cx + q * Math.sin(g * rad))} ${f1(cy - q * Math.cos(g * rad))}`, col = scuro ? ["#FFFFFF", "#B5D8FF"] : ["var(--v1)", "var(--v2)"], st = scuro ? "#FFFFFF" : "var(--ink)";
  let s = "";
  for (let k = 0; k <= n; k++) { const g = -mezzo + (2 * mezzo * k) / n; s += `<path d="M${cx} ${cy}L${P(g, r + 2)}" stroke="${st}" stroke-width="${k === 0 || k === n ? 5 : 3.500}"/>`; }
  for (let k = 0; k < n; k++) { const a = -mezzo + (2 * mezzo * k) / n, b = -mezzo + (2 * mezzo * (k + 1)) / n; s += `<path d="M${P(a, r)}L${P(a, R - (k % 2 ? 0 : 5))}L${P(b, R - (k % 2 ? 5 : 0))}L${P(b, r)}z" fill="${col[k % 2]}"/>`; }
  const stretto = stato === "deciso", vb = stretto ? "38 0 44 82" : "0 0 120 82", ww = stretto ? w * 0.42 : w;
  return `<svg width="${f1(ww)}" height="${f1(stretto ? (ww * 82) / 44 : (ww * 82) / 120)}" viewBox="${vb}" aria-hidden="true">${s}<circle cx="${cx}" cy="${cy}" r="7" fill="${ROSSO}"/></svg>`;
}
const SICURA = { deciso: "Previsione sicura", quasi: "Previsione abbastanza sicura", aperto: "Previsione incerta" };
const stato = (d) => d.incertezza?.stato || "quasi";

// ---------- parole ----------
const cieloDa = (n) => (n == null ? null : n > 85 ? "coperto" : n > 60 ? "nuvoloso" : n > 25 ? "poco-nuvoloso" : "sereno");
const CIELO = { sereno: "Sereno", "poco-nuvoloso": "Poco nuvoloso", nuvoloso: "Nuvoloso", coperto: "Coperto" };
const cieloGiorno = (d) => (CIELO[d.codice] ? d.codice : cieloDa(d.nubi) || "nuvoloso");
const nevoso = (c) => ["neve", "rovesci-neve", "pioggia-neve"].includes(c);
function quanta(mm, code) {  // quantità del giorno, a parole
  if (code === "pioggia-neve") return "Pioggia e neve";
  if (code === "neve" || code === "rovesci-neve") return mm >= 15 ? "Neve abbondante" : mm >= 4 ? "Neve" : "Neve debole";
  if (code === "temporale") return "Temporali";
  return mm >= 20 ? "Pioggia forte" : mm >= 7 ? "Pioggia" : "Pioggia debole";
}
const mmOCm = (mm, code) => (code === "neve" || code === "rovesci-neve" ? h.cmText(mm).replace("circa ", "") : h.mmText(mm));
/** La riga sotto il nome del giorno: "Pioggia debole, 4 mm", "Forse pioggia, 59%", "Sereno, asciutto". */
function breve(d) {
  const p = d.pioggia?.p, mm = d.pioggia?.mm ?? 0, sky = CIELO[cieloGiorno(d)], cosa = h.rainNoun(d)[0].toLowerCase();
  if (p == null) return mm >= 1 ? `${quanta(mm, d.codice)}, ${mmOCm(mm, d.codice)}` : `${sky}, asciutto`;
  if (p >= 50 && stato(d) !== "aperto") return `${quanta(mm, d.codice)}, ${mmOCm(mm, d.codice)}`;
  if (p >= 40) return `Forse ${cosa}, ${Math.round(p)}%`;
  if (p >= 15) return `${sky}, ${cosa} ${Math.round(p)}%`;
  return `${sky}, asciutto`;
}
const iconaGiorno = (d) => ((d.pioggia?.p ?? 0) >= 40 || d.codice === "temporale" ? d.codice : cieloGiorno(d));
function ricontrolla(d, oggi) {
  const r = d.incertezza?.ricontrolla;
  if (!r || stato(d) === "deciso") return "";
  return `Ricontrolla ${r <= oggi ? "stasera" : r === addDays(oggi, 1) ? "domani sera" : fSett.format(dateObj(r))}`;
}

// ---------- le ore ----------
/** Le ore da adesso in poi, fino a 32: { d, i, h, t, mm, nubi, kmh, dir, code, notte, passo }. */
function oreDa(data) {
  const out = [], oggi = romeDate();
  giorni(data).slice(0, 4).forEach((d, i) => {
    const rows = d.data === oggi ? h.hoursLeft(d) : d.ore || [];
    if (rows.length) for (const r of rows) out.push({ d, i, h: r[0], t: r[1], mm: r[2] || 0, nubi: r[3], kmh: r[4], dir: r[5], code: r[6], notte: !!r[7], passo: r[8] || 1 });
    else if (d.fasce) d.fasce.forEach((x, k) => { if (x && !(d.data === oggi && (k + 1) * 6 <= h.hourNow())) out.push({ d, i, h: [3, 9, 15, 21][k], fascia: k, t: x.t, mm: x.mm || 0, nubi: { sereno: 10, "poco-nuvoloso": 40, nuvoloso: 70 }[x.codice] ?? 95, kmh: d.vento?.kmh, dir: d.vento?.dir, code: x.codice, notte: k === 0 || k === 3, passo: 6 }); });
  });
  const p = out[0], m = p && p.d.data === oggi && p.fascia == null && p.h <= h.hourNow() ? C.misura(data) : null;
  if (m && m.t != null && m.fa <= 100 && Math.abs(m.t - p.t) <= 5) p.t = m.t;  // adesso vale la misura delle centraline, se c'è
  return out.filter((x) => x.t != null).slice(0, 32).map((x) => ({ ...x, nubi: x.nubi ?? 50, ora: x.mm / x.passo }));
}
function nomeOra(o) {
  if (o.code === "temporale") return "Temporale";
  if (o.ora >= 0.1 && nevoso(o.code)) return o.code === "pioggia-neve" ? "Pioggia e neve" : o.ora >= 1 ? "Neve" : "Neve debole";
  if (o.ora >= 4) return "Pioggia forte";
  if (o.ora >= 1) return "Pioggia";
  if (o.ora >= 0.3) return "Pioggia debole";
  if (o.ora >= 0.1) return "Qualche goccia";
  return CIELO[cieloDa(o.nubi)];
}
/** Cosa succede dopo, in una frase: quando piove, quando smette, se gela. */
function poi(data, O) {
  const adesso = h.hourNow(), oggi = romeDate(), G = giorni(data).slice(0, 2);
  for (const d of G) {
    const p = d.pioggia?.p ?? 0, qui = d.data === oggi, cosa = h.rainNoun(d)[0], verbo = cosa === "Neve" ? "nevica" : "piove", fine = cosa === "Neve" ? "nevicare" : "piovere";
    const w = (d.pioggia_ore || []).filter((x) => !qui || x[1] > adesso)[0];
    if (w && p >= 50) {
      if (qui && w[0] <= adesso) return w[1] >= 24 ? `${cap(verbo)} fino a stanotte.` : `Smette di ${fine} verso ${w[1] === 1 ? "l’1" : `le ${w[1]}`}.`;
      return `${qui ? (w[0] >= 18 ? "Stasera" : "Oggi") : "Domani"} ${verbo} ${w[0] <= 1 && w[1] >= 23 ? "tutto il giorno" : `${dalle(w[0])} ${alle(w[1])}`}.`;
    }
    if (p >= 30 && !(qui && O[0]?.i === 0 && (d.pioggia?.mm ?? 0) < 0.2)) return `${qui ? "Oggi" : "Domani"} ${p >= 60 ? "probabile" : "possibile"} ${cosa.toLowerCase()}.`;
  }
  const notte = O.filter((x, k) => k < 16 && x.notte);
  if (notte.length && O[0].t > 0 && Math.min(...notte.map((x) => x.t)) <= 0) return adesso >= 17 || adesso < 6 ? "Stanotte gela." : "La prossima notte gela.";
  return "Niente pioggia fino a domani sera.";
}

/** Colore del cielo in un'ora. */
function cielo(o) {
  const n = o.notte, c = (o.nubi ?? 50) / 100, neve = nevoso(o.code) && o.ora >= 0.1, r = lim(o.ora / 0.4, 0, 1), forte = lim((o.ora - 1) / 4, 0, 1) * 0.35 + (o.code === "temporale" ? 0.25 : 0);
  const chiaro = n ? [22, 38, 112] : [8, 104, 230], coperto = n ? [44, 60, 118] : [44, 110, 182], acqua = neve ? (n ? [52, 72, 134] : [58, 118, 188]) : n ? [14, 58, 108] : [0, 98, 140];
  return mix(mix(mix(chiaro, coperto, c * c), acqua, r), n ? [14, 22, 66] : [22, 48, 100], Math.min(forte, 0.6));
}
const cieloDi = (code, notte) => { const p = pezzi(code, notte); return rgb(cielo({ notte, nubi: { 0: 5, 1: p.sole || p.luna ? 45 : 75, 2: 100 }[p.nube], ora: p.gocce || p.fiocchi || p.lampo ? 0.5 : 0, code })); };

// ---------- pezzi di pagina ----------
const VOCI = [["citta", "Oggi", (on) => on ? `<circle cx="18.500" cy="7.500" r="4.500" fill="${GIALLO}"/><path d="M12 23L1.500 12.500A15 15 0 0 1 22.500 12.500z" fill="currentColor"/><circle cx="12" cy="22.500" r="2.500" fill="${ROSSO}"/>`
    : '<g class="t"><path d="M13 22.500L2.500 11.500A15.200 15.200 0 0 1 23.500 11.500z"/><path d="M13 22.500L9.500 7.700M13 22.500L16.500 7.700"/></g>'],
  ["giorni", "Giorni", () => '<g class="t"><path class="p" d="M3 13L23 5v16z"/><path d="M3 13h20"/></g>'],
  ["radar", "Radar", () => '<g class="t"><path d="M13 3a10 10 0 1 0 10 10M13 8a5 5 0 1 0 5 5M13 13L20.500 5.500"/></g>'],
  ["luoghi", "Luoghi", () => '<g class="t"><path class="p" d="M13 23.500s7.500-7 7.500-12.700a7.500 7.500 0 0 0-15 0C5.500 16.500 13 23.500 13 23.500z"/><path d="M13 13.200a2.600 2.600 0 1 0 0-5.200a2.600 2.600 0 0 0 0 5.200z"/></g>'],
  ["carte", "Carte", () => '<g class="t"><path class="p" d="M3 6.500L9.700 4L16.300 6.500L23 4V19.500L16.300 22L9.700 19.500L3 22z"/><path d="M9.700 4V19.500M16.300 6.500V22"/></g>']];
function menu(vista, id) {
  const dove = { citta: `#citta${id ? "/" + id : ""}`, giorni: `#giorni${id ? "/" + id : ""}`, radar: `#radar${id ? "/" + id : ""}`, luoghi: "#luoghi", carte: "#carte" };
  return VOCI.map(([v, t, d]) => `<a href="${esc(dove[v])}" data-vista="${v}"${v === vista ? ' aria-current="page"' : ""}><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">${d(v === vista)}</svg>${t}</a>`).join("");
}
const indietro = (href, t) => `<a class="indietro" href="${esc(href)}">${ic("sin", 24, 2.8)}${esc(t)}</a>`;
const bCondividi = (id, giorno) => `<a class="tondo-v" href="#condividi/${giorno ? giorno + "/" : ""}${esc(id)}" aria-label="Condividi">${ic("condividi")}</a>`;
const PIEGA = '<svg class="piega" viewBox="0 0 195 108" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H120L0 108z" fill="#FFFFFF" fill-opacity=".07"/></svg>';
const freccia = (dir) => `<g transform="translate(162 34) scale(.62)"><circle r="34" fill="none" stroke="#FFFFFF" stroke-opacity=".45" stroke-width="2.500" stroke-dasharray="2.500 10.850"/>${dir == null ? "" : `<path d="M0 -24L13 17L0 9L-13 17z" fill="#FFFFFF" transform="rotate(${Math.round(dir + 180)})"/>`}</g>`;
const ONDE = `<g transform="translate(76 0) scale(.62)">${[[44, 1], [60, 0.7], [76, 0.4]].map(([y, o]) => `<path d="M96 ${y}c10 0 10 -8 20 -8s10 8 20 8s10 -8 20 -8s10 8 20 8s10 -8 20 -8" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" stroke-opacity="${o}"/>`).join("")}</g>`;
const MONTI = '<path d="M128 46L150 22L162 34L170 26L188 46" fill="none" stroke="#FFFFFF" stroke-width="3.200" stroke-linejoin="round" stroke-linecap="round"/><path d="M124 34H192" stroke="#FFFFFF" stroke-width="2.400" stroke-dasharray="2.400 5" stroke-linecap="round"/>';
const pannello = (bg, t, grande, piccolo, art) => `<section class="pannello" style="background:${bg}">${PIEGA}<svg viewBox="0 0 195 108" preserveAspectRatio="xMaxYMin meet" aria-hidden="true">${art}</svg><h2>${t}</h2><b>${grande}</b><span>${piccolo}</span></section>`;
function pannelloVento(v) {
  if (!v || v.kmh == null) return pannello(BLU, "Vento", "–", "", freccia(null));
  return pannello(BLU, "Vento", `${num(v.kmh)} km/h`, `${v.dir == null ? "" : daVento(v.dir)}${v.raffiche ? `, fino a ${num(v.raffiche)}` : ""}`.replace(/^, /, ""), freccia(v.dir));
}
/** Mare per chi è sulla costa, zero termico per gli altri. */
function pannelloDue(d, data) {
  if (d.mare && data.mare_km != null) return pannello("#007385", "Mare", cap(h.DOUGLAS[d.mare.stato]), d.mare.max < 0.15 ? "senza onde" : `onde fino a ${f1(d.mare.max).replace(".", ",").replace(",0", "")} metr${d.mare.max === 1 ? "o" : "i"}`, ONDE);
  if (d.neve) return pannello("#007385", "Zero termico", `${num(d.neve.quota + 300)} metri`, "la quota dove gela", MONTI);
  return pannello("#007385", "Cielo", CIELO[cieloGiorno(d)], d.nubi == null ? "" : `nuvole ${num(d.nubi)}%`, "");
}
const senza0 = (t) => String(t || "").replace(/^0/, "");
/** Un ventaglio fermo di poche pieghe, da toccare (dettaglio del giorno e neve). pieghe: { h, v, p: pezzi, gr } */
function pieghe(L, k, passo, big) {
  const n = L.length, a0 = (-passo * (n - 1)) / 2, m = ((passo / 2) * Math.PI) / 180, s = Math.sin(m), c = Math.cos(m), giro = (g) => `rotate(${g.toFixed(2)} 195 214)`, r = 92;
  let st = "", fo = "";
  for (let i = 0; i <= n; i += n <= 5 ? 1 : 2) st += `<path d="M192 214L190.500 126L199.500 126L198 214z" transform="${giro(a0 - passo / 2 + i * passo + (i === 0 ? 1.6 : i === n ? -1.6 : 0))}" fill="#FFFFFF"/>`;
  if (n > 5 && n % 2) st += `<path d="M192 214L190.500 126L199.500 126L198 214z" transform="${giro(a0 - passo / 2 + n * passo - 1.6)}" fill="#FFFFFF"/>`;
  L.forEach((x, i) => {
    const on = i === k, R = on ? 194 : 178, yo = 214 - R + (on ? 24 : 21), z = on ? 5 : 11, rl = R - (i % 2 ? 0 : z), rr = R - (i % 2 ? z : 0);
    fo += `<g transform="${giro(a0 + i * passo)}"><path d="M${f1(195 - r * s)} ${f1(214 - r * c)}L${f1(195 - rl * s)} ${f1(214 - rl * c)}L${f1(195 + rr * s)} ${f1(214 - rr * c)}L${f1(195 + r * s)} ${f1(214 - r * c)}z" fill="${on ? "#FFFFFF" : i % 2 ? "#E4F1FF" : "#BADBFF"}"/>
      <text x="195" y="${yo}" text-anchor="middle" font-size="15" font-weight="600" fill="#1E4068">${x.h}</text>
      <g transform="translate(195 ${(yo + 215 - r - 9 - (big ? 16 : 13)) / 2}) scale(${big ? 1.25 : on ? 1.1 : 0.98})">${simbolo(x.p)}</g>
      <text x="195" y="${214 - r - 9}" text-anchor="middle" font-size="${x.v.length > 4 ? 16 : big ? 22 : n > 7 ? 17 : 18}" font-weight="700" fill="${INK}">${x.v}</text></g>`;
  });
  return `${st}${fo}<circle cx="195" cy="214" r="13" fill="${ROSSO}"/>`;
}
/** Collega tocchi e frecce di un ventaglio fermo. */
function ventaglioDaToccare(box, L, k0, passo, big, cambia) {
  let k = k0;
  const svg = box.querySelector(".vf-svg g"), lab = box.querySelector(".vf-lab"), nota = box.querySelector(".vf-nota");
  const mostra = () => { svg.innerHTML = pieghe(L, k, passo, big); lab.textContent = L[k].lab; nota.textContent = L[k].nota; if (cambia) cambia(k); };
  const vai = (q) => { k = lim(q, 0, L.length - 1); mostra(); };
  box.querySelector(".vf-tocca").addEventListener("click", (e) => {
    const b = box.querySelector(".vf-svg").getBoundingClientRect(), q = b.width / 390, x = (e.clientX - b.left) / q - 195, y = 214 - (e.clientY - b.top) / q;
    vai(Math.round(((Math.atan2(x, Math.max(y, 1)) * 180) / Math.PI + (passo * (L.length - 1)) / 2) / passo));
  });
  box.querySelector(".vf-prima").addEventListener("click", () => vai(k - 1));
  box.querySelector(".vf-dopo").addEventListener("click", () => vai(k + 1));
  mostra();
  return { vai, k: () => k };
}
const ventaglioFermo = (cosa) => `<div class="vf"><svg class="vf-svg" viewBox="0 0 390 232" aria-hidden="true"><g></g></svg><div class="vf-tocca"></div>
  <div class="vf-piede"><button type="button" class="tondo vf-prima" aria-label="${cosa} prima">${ic("sin", 20, 3)}</button><div aria-live="polite"><b class="vf-lab"></b><span class="vf-nota"></span></div><button type="button" class="tondo vf-dopo" aria-label="${cosa} dopo">${ic("des", 20, 3)}</button></div></div>`;

// ================= Oggi =================
function montagne(neve) {
  const cap1 = neve ? "#F2F6FC" : "#86A8DC", cap2 = neve ? "#B8D0F2" : "#6288C6";
  return `<path d="M70 462L-120 772H93z" fill="#3E68BE"/><path d="M70 462L93 772H260z" fill="#284E9E"/><path d="M70 462L5 567L43 546L79 583z" fill="${cap1}"/><path d="M70 462L79 583L101 546L135 567z" fill="${cap2}"/><path d="M196 478L26 772H216z" fill="#3E68BE"/><path d="M196 478L216 772H366z" fill="#284E9E"/><path d="M196 478L138 578L172 558L204 593z" fill="${cap1}"/><path d="M196 478L204 593L224 558L254 578z" fill="${cap2}"/><path d="M322 438L92 772H350z" fill="#4C7CD2"/><path d="M322 438L350 772H552z" fill="#305BB0"/><path d="M322 438L244 552L289 529L333 569z" fill="${cap1}"/><path d="M322 438L333 569L359 529L400 552z" fill="${cap2}"/>`;
}
const GOCCE = "M30 372l-9 26M78 404l-9 26M118 366l-9 26M160 408l-9 26M206 372l-9 26M248 412l-9 26M292 368l-9 26M336 404l-9 26M372 376l-9 26M52 446l-9 26M352 452l-9 26M300 440l-9 26M100 450l-9 26";
const FIOCCHI = GOCCE.replace(/l-9 26/g, "v.1");
function fascia(data) {
  const oggi = romeDate(), a = [oggi, addDays(oggi, 1)].map((iso) => C.alertOf(data.id, iso)), lv = Math.max(...a.map((x) => x?.level || 0));
  if (!lv) return "";
  const A = ALLERTA[lv], pari = a[0]?.level === lv && a[1]?.level === lv, k = a[0]?.level === lv ? 0 : 1, R = a[k].rischi, frane = [R.includes("idrogeologico") && "frane", R.includes("idraulico") && "piene"].filter(Boolean).join(" e "), cosa = [R.includes("temporali") && "temporali", frane && `rischio ${frane}`].filter(Boolean).join(", ");
  return `<a class="fascia" href="#allerta/${esc(data.id)}" style="background:${A.bg};color:${A.ink}">${triangolo(34, A.ink, A.bg)}<span><b>Allerta ${A.nome}</b><span>${pari ? "Oggi e domani" : k ? "Domani" : "Oggi"}${cosa ? `: ${esc(cosa)}` : ""}</span></span>${ic("des", 22, 2.8)}</a>`;
}
function oggi(root, data) {
  const O = oreDa(data), n = O.length, id = data.id, near = C.nearSki(data, 15), monti = near.length > 0 || (data.alt ?? 0) >= 1000, fas = fascia(data), nm = nome(data);
  const nota = store("nota"); if (nota) store("nota", null);
  if (!n) { root.innerHTML = `<section class="vuota"><h1>${esc(nm)}</h1><p>La previsione delle prossime ore non è ancora arrivata. Riprova tra qualche minuto.</p><p><a class="pieno" href="#giorni/${esc(id)}">Guarda i prossimi giorni</a></p></section>`; return; }
  const meseNeve = [10, 11, 0, 1, 2, 3].includes(new Date().getMonth());
  root.innerHTML = `<section class="oggi${fas ? " con-fascia" : ""}" aria-label="Il tempo a ${esc(nm)}">
    <svg class="scena" viewBox="0 0 390 768" aria-hidden="true"><circle class="s-sole" r="54" fill="${GIALLO}"/><path class="s-luna" d="M20 -38A44 44 0 1 0 40 18A36 36 0 0 1 20 -38z" fill="#E9EEF8"/>
      <g class="s-nubi">${"<path d=\"" + NUVOLA + "\"/>".repeat(1)}${`<path d="${NUVOLA}"/>`.repeat(4)}</g>${monti ? `<g class="s-monti">${montagne(meseNeve || (giorni(data)[0].neve?.suolo ?? 0) >= 1)}</g>` : ""}
      <path class="s-acqua" d="${GOCCE}" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" fill="none"/><path class="s-fiocchi" d="${FIOCCHI}" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" fill="none"/><g class="s-vent"></g><circle cx="195" cy="748" r="15" fill="${ROSSO}"/></svg>
    ${fas}<div class="o-tocco"></div>
    <div class="o-in"><header class="o-testa"><div><h1${nm.length > 16 ? ' class="lungo"' : ""}>${esc(nm)}</h1><div class="o-quando" aria-live="polite"></div></div>
      <div class="o-tasti">${bCondividi(id)}<a class="tondo-v" href="#luoghi" aria-label="Cerca o cambia luogo">${ic("cerca")}</a></div></header>
      <div class="o-temp"><div class="o-gradi"></div><div class="o-estremi"><div>Massima <span class="o-max"></span></div><div>Minima <span class="o-min"></span></div></div></div>
      <div class="o-testo"><h2 class="o-cielo"></h2><p class="o-frase"></p>${nota ? `<p class="o-nota">${esc(nota)}</p>` : ""}${navigator.onLine === false ? `<p class="o-nota">Sei offline: previsione aggiornata ${esc(h.whenText(Date.parse(data.aggiornato)))}.</p>` : ""}
        <div class="o-azioni"><a class="contorno" href="#dati/${esc(id)}">Tutti i dati${ic("giu", 18, 2.8)}</a>${near.length ? `<a class="pieno" href="#neve/${esc(id)}">${ic("neve", 22)}Neve e piste</a>` : ""}</div></div></div>
    <button type="button" class="tondo o-prima" aria-label="Ora prima">${ic("sin", 20, 3)}</button><button type="button" class="tondo o-dopo" aria-label="Ora dopo">${ic("des", 20, 3)}</button></section>`;
  const box = root.querySelector(".oggi"), $ = (s) => box.querySelector(s), scena = $(".scena"), nubi = [...box.querySelectorAll(".s-nubi path")], G = giorni(data), dopo = poi(data, O);
  const E = { sole: $(".s-sole"), luna: $(".s-luna"), monti: $(".s-monti"), acqua: $(".s-acqua"), fiocchi: $(".s-fiocchi"), vent: $(".s-vent"), quando: $(".o-quando"), gradi: $(".o-gradi"), max: $(".o-max"), min: $(".o-min"), cielo: $(".o-cielo"), frase: $(".o-frase") };
  let pos = 0, scala = 1, ultima = -1, corpo = 15;
  const misura = () => {  // la scena è larga come il telefono; su schermi larghi cresce, su quelli bassi si stringe
    const b = box.getBoundingClientRect(); scala = lim(Math.min(b.width / 390, 1.45, (b.height - (fas ? 470 : 410)) / 262), 0.78, 1.45);
    scena.style.width = `${390 * scala}px`; scena.style.height = `${768 * scala}px`; box.style.setProperty("--s", scala.toFixed(3)); corpo = f1(Math.max(15, 13.2 / scala));
  };
  /** Fin dove arrivano le scritte, in unità della scena: sole, nuvole e pioggia restano più in basso. */
  const scritte = [...box.querySelectorAll(".fascia,.o-testa h1,.o-quando,.o-gradi,.o-estremi,.o-cielo,.o-frase,.o-nota,.o-azioni>a")];
  const sotto = () => {
    const b = scena.getBoundingClientRect(), R = scritte.map((e) => e.getBoundingClientRect()).filter((q) => q.width).map((q) => [(q.left - b.left) / scala - 8, (q.right - b.left) / scala + 8, (q.bottom - b.top) / scala + 10]);
    return (x0, x1) => Math.max(0, ...R.filter((q) => q[0] < x1 && q[1] > x0).map((q) => q[2]));
  };
  let limite = () => 0;
  const arco = (g, r) => [195 + r * Math.sin((g * Math.PI) / 180), 748 - r * Math.cos((g * Math.PI) / 180)], giro = (g) => `rotate(${g.toFixed(2)} 195 748)`, minuti = (t) => { const [a, b] = String(t || "").split(":"); return a ? +a + b / 60 : null; };
  const stato2 = (f, a, b, k) => f(O[a]) * (1 - k) + f(O[b]) * k;  // pieno o assente quando il ventaglio è fermo, sfuma solo mentre gira
  const NUBI = [[14, 296, 1.1, 0.72, 1], [-28, 290, 1.05, 0.84, 1], [36, 262, 1.3, 0.35, 0.55], [-46, 262, 1.25, 0.5, 0.7], [-7, 268, 1.2, 0.15, 0.3]];
  const fa0 = () => -42 * (1 - lim(pos / 2.1, 0, 1)) + 42 * lim((pos - (n - 3.1)) / 2.1, 0, 1);
  function disegna() {
    const i = lim(Math.round(pos), 0, n - 1), o = O[i], a = Math.floor(pos), b = Math.min(n - 1, a + 1), k = pos - a, L = (q) => O[a][q] + (O[b][q] - O[a][q]) * k, fa = fa0(), svan = (g) => lim((78 - Math.abs(g)) / 14, 0, 1);
    const ora = (O[a].h + (((O[b].h - O[a].h + 24) % 24) * k)) % 24, su = minuti(o.d.alba) ?? 6.5, giu = minuti(o.d.tramonto) ?? 18, mezzo = (su + giu) / 2, buio = o.notte, nu = L("nubi") / 100, r = L("ora"), nev = nevoso(o.code);
    const giorno = !buio && ora > su - 0.4 && ora < giu + 0.6, S = arco(lim(((ora - mezzo) / (giu - su)) * 100, -60, 60), 284), M = arco(lim((((ora - giu + 24) % 24) / (24 - giu + su) - 0.5) * 104, -60, 60), 296);
    let piega = "", st = "", chiuse = "";
    for (let q = Math.max(0, Math.floor(pos) - 6); q <= Math.min(n - 1, Math.ceil(pos) + 6); q++) {
      const g = (q - pos) * 20 + fa; if (Math.abs(g) > 77) continue;
      const w = Math.max(0, 1 - Math.abs(q - pos)), R = 226 + 20 * w, z = 15 * (1 - w * 0.6), rl = R - (q % 2 ? 0 : z), rr = R - (q % 2 ? z : 0), s = Math.sin(Math.PI / 18), c = Math.cos(Math.PI / 18), x = O[q];
      const base = buio ? (q % 2 ? [224, 233, 255] : [178, 200, 246]) : q % 2 ? [238, 246, 255] : [188, 219, 255], p = pezzi(x.ora >= 0.1 || x.code === "temporale" ? x.code : cieloDa(x.nubi), x.notte);
      if (x.ora >= 0.1 && !p.gocce && !p.fiocchi) { p.nube = p.nube || 1; p.gocce = x.ora >= 0.3 ? 3 : 1; } else if (p.gocce === 3 && x.ora < 0.3) p.gocce = 1;
      piega += `<g transform="${giro(g)}" opacity="${svan(g).toFixed(2)}"><path d="M${f1(195 - 112 * s)} ${f1(748 - 112 * c)}L${f1(195 - rl * s)} ${f1(748 - rl * c)}L${f1(195 + rr * s)} ${f1(748 - rr * c)}L${f1(195 + 112 * s)} ${f1(748 - 112 * c)}z" fill="${rgb(mix(base, [255, 255, 255], w))}"/><text x="195" y="${f1(748 - R + 35)}" text-anchor="middle" font-size="${corpo}" font-weight="600" fill="#1E4068">${q === 0 && x.passo <= 3 ? "Ora" : x.fascia != null ? h.FASCE[x.fascia] : x.h}</text><g transform="translate(195 ${f1(748 - R + 61 + w)}) scale(${(1.02 + 0.14 * w).toFixed(2)})">${simbolo(p)}</g><text x="195" y="${f1(748 - R + 100 + 2 * w)}" text-anchor="middle" font-size="22" font-weight="700" fill="${INK}">${gradi(x.t)}</text></g>`;
    }
    const inizio = -pos * 20 + fa - 10;  // le ore già passate restano piegate, come un ventaglio che si apre con la giornata
    if (inizio > -76) for (let j = 0; j < 5; j++) { const g1 = inizio - j * 3.4, g0 = g1 - 3.4, ra = 222 - j * 3 - (j % 2 ? 0 : 7), rb = 222 - j * 3 - (j % 2 ? 7 : 0), c = (x) => x.map(f1).join(" "); chiuse += `<path d="M${c(arco(g0, 112))}L${c(arco(g0, ra))}L${c(arco(g1, rb))}L${c(arco(g1, 112))}z" fill="${buio ? (j % 2 ? "#9CB5F0" : "#768FD6") : j % 2 ? "#B0D3FF" : "#82B5F4"}"/>`; }
    const stecca = (g, op) => `<path d="M191 748L189 620L201 620L199 748z" transform="${giro(g)}" fill="#FFFFFF" fill-opacity="${op}"/>`;
    if (inizio > -60) st += stecca(inizio - 17, 1);
    for (let q = Math.floor(pos) - 7; q <= pos + 7; q++) if (q % 2 === 0 && q >= 0 && q < n - 1) st += stecca((q - pos) * 20 + fa + 10, svan((q - pos) * 20 + fa + 10).toFixed(2));
    E.vent.innerHTML = st + chiuse + piega;
    box.style.background = rgb(mix(cielo(O[a]), cielo(O[b]), k));
    const velo = (x) => (x.nubi > 85 ? 0 : 1), basso = (y, x0, x1, alto) => Math.max(y, limite(x0, x1) + alto);
    E.sole.setAttribute("cx", f1(S[0])); E.sole.setAttribute("cy", f1(basso(S[1], S[0] - 54, S[0] + 54, 54))); E.sole.setAttribute("fill-opacity", giorno ? stato2(velo, a, b, k).toFixed(2) : 0);
    E.luna.setAttribute("transform", `translate(${f1(M[0])} ${f1(basso(M[1], M[0] - 48, M[0] + 48, 48))})`); E.luna.setAttribute("fill-opacity", giorno ? 0 : stato2(velo, a, b, k).toFixed(2));
    const posti = NUBI.map(([g, q], j) => arco(g + 4 * Math.sin(pos * 0.5 + j * 2), q)), spinta = Math.max(0, ...posti.map(([x, y], j) => (stato2((q) => (q.nubi / 100 > NUBI[j][3] ? 1 : 0), a, b, k) > 0 ? limite(x - 62 * NUBI[j][2], x + 62 * NUBI[j][2]) + 56 * NUBI[j][2] - y : 0)));
    NUBI.forEach(([, , s, soglia, scura], j) => {
      const [x, y] = posti[j], e = nubi[j];
      e.setAttribute("transform", `translate(${f1(x)} ${f1(y + spinta)}) scale(${s})`); e.setAttribute("fill-opacity", stato2((q) => (q.nubi / 100 > soglia ? 1 : 0), a, b, k).toFixed(2)); e.setAttribute("fill", rgb(mix(buio ? [100, 120, 192] : [255, 255, 255], buio ? [74, 94, 166] : [166, 204, 244], lim(nu * scura, 0, 1))));
    });
    if (E.monti) E.monti.setAttribute("transform", `translate(0 ${f1(Math.max(0, ...[[70, 462], [196, 478], [322, 438]].map(([x, y]) => limite(x - 30, x + 30) - y)))})`);
    const caduta = Math.max(0, limite(20, 372) - 364); E.acqua.setAttribute("transform", `translate(0 ${f1(caduta)})`); E.fiocchi.setAttribute("transform", `translate(0 ${f1(caduta)})`);
    E.acqua.setAttribute("stroke-opacity", nev && o.code !== "pioggia-neve" ? 0 : lim(r / 0.4, 0, 1) * 0.6); E.fiocchi.setAttribute("stroke-opacity", nev ? lim(r / 0.3, 0, 1) * 0.85 : 0);
    if (i === ultima) return;
    ultima = i;
    const v = o.kmh == null ? "" : o.kmh < 3 ? "Quasi senza vento." : `Vento ${daVento(o.dir ?? 0)}, ${num(o.kmh)} km/h.`, dd = o.d.data === romeDate() ? "Oggi" : o.d.data === addDays(romeDate(), 1) ? "Domani" : cap(fSett.format(dateObj(o.d.data)));
    E.quando.textContent = i === 0 && o.passo <= 3 ? "Adesso" : o.fascia != null ? `${dd}, ${h.FASCE[o.fascia].toLowerCase()}` : `${dd} ${alle(o.h)}`;
    E.gradi.textContent = gradi(o.t); for (const [e, v] of [[E.max, o.d.max], [E.min, o.d.min]]) { e.textContent = v == null ? "" : gradi(v); e.parentNode.hidden = v == null; } E.cielo.textContent = nomeOra(o);
    E.frase.innerHTML = `<span>${i === 0 ? dopo : o.ora >= 0.1 ? (nevoso(o.code) && o.code !== "pioggia-neve" ? `${cap(h.cmText(o.mm))} di neve.` : `${h.mmText(o.mm)} in ${o.passo === 1 ? "un’ora" : `${o.passo} ore`}.`) : "Niente pioggia."}</span> <span>${v.replace("-", "\u2060-\u2060")}</span>`;
  }
  function vai(to) {
    to = lim(Math.round(to), 0, n - 1); cancelAnimationFrame(V.raf);
    if (fermo()) { pos = to; disegna(); return; }
    const da = pos, t0 = performance.now(), dur = 260 + Math.min(320, Math.abs(to - da) * 60);
    const passo = (t) => { const k = lim((t - t0) / dur, 0, 1); pos = da + (to - da) * (1 - (1 - k) ** 3); disegna(); if (k < 1) V.raf = requestAnimationFrame(passo); };
    V.raf = requestAnimationFrame(passo);
  }
  let D = null; const tocco = $(".o-tocco");
  tocco.addEventListener("pointerdown", (e) => { cancelAnimationFrame(V.raf); D = { x: e.clientX, p: pos, m: false }; try { tocco.setPointerCapture(e.pointerId); } catch (x) { /* va bene lo stesso */ } });
  tocco.addEventListener("pointermove", (e) => { if (!D) return; const dx = (e.clientX - D.x) / scala; if (Math.abs(dx) > 5) D.m = true; if (D.m) { pos = lim(D.p - dx / 62, 0, n - 1); disegna(); } });
  const su = (e) => {
    const d = D; D = null; if (!d) return;
    if (d.m || e.type === "pointercancel") { vai(pos); return; }
    const b = scena.getBoundingClientRect(), x = (e.clientX - b.left) / scala - 195, y = 748 - (e.clientY - b.top) / scala; if (y > 0) vai(pos + ((Math.atan2(x, y) * 180) / Math.PI - fa0()) / 20);
  };
  tocco.addEventListener("pointerup", su); tocco.addEventListener("pointercancel", su);
  $(".o-prima").addEventListener("click", () => vai(Math.round(pos) - 1)); $(".o-dopo").addEventListener("click", () => vai(Math.round(pos) + 1));
  const tasti = (e) => { if (e.target.closest("input,select,textarea") || e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === "ArrowRight") vai(Math.round(pos) + 1); else if (e.key === "ArrowLeft") vai(Math.round(pos) - 1); };
  const largo = () => { misura(); limite = sotto(); disegna(); };
  document.addEventListener("keydown", tasti); window.addEventListener("resize", largo);
  V.fine = () => { cancelAnimationFrame(V.raf); document.removeEventListener("keydown", tasti); window.removeEventListener("resize", largo); };
  void G; misura(); disegna(); limite = sotto(); disegna();
  if (document.fonts?.ready) document.fonts.ready.then(() => { if (box.isConnected) { limite = sotto(); disegna(); } });
}

// ================= Tutti i dati =================
function dati(root, data) {
  const d = giorni(data)[0], O = oreDa(data), o = O[0], mis = C.misura(data), m = mis && (mis.t == null || mis.fa <= 120) ? mis : null, id = data.id;
  const mn = new Date(), ora = mn.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }), min = (t) => { const [a, b] = String(t || "0:0").split(":"); return +a * 60 + +b; };
  const a = min(d.alba), t = min(d.tramonto), q = min(ora), fuori = q > a && q < t, k = lim((q - a) / Math.max(1, t - a), 0, 1), g = (k - 0.5) * Math.PI, x = 195 + 150 * Math.sin(g), y = 176 - 128 * Math.cos(g);
  const dom = giorni(data)[1], sole = !d.alba ? "" : `<section class="sole${fuori ? "" : " notte"}"><svg viewBox="0 0 390 176" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${fuori ? `<path d="M45 176A150 128 0 0 1 345 176" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 10"/><circle cx="${f1(x)}" cy="${f1(y)}" r="21" fill="#FFFFFF"/><circle cx="${f1(x)}" cy="${f1(y)}" r="14" fill="#FF8000"/>` : ""}</svg>
    <h2>${q < a ? `Alba alle ${senza0(d.alba)}` : q < t ? `Tramonto alle ${senza0(d.tramonto)}` : `Alba di domani alle ${senza0(dom?.alba || d.alba)}`}</h2><p>${q < a ? `Tramonto alle ${senza0(d.tramonto)}` : q < t ? `Alba di domani alle ${senza0(dom?.alba || d.alba)}` : `Il sole è tramontato alle ${senza0(d.tramonto)}`}</p></section>`;
  const voce = (k1, v) => (v == null || v === "" ? "" : `<div><dt>${k1}</dt><dd>${v}</dd></div>`), v = o ? { kmh: o.kmh, dir: o.dir, raffiche: d.vento?.raffiche } : d.vento;
  const T = m && m.t != null ? `${h.dec1(m.t)}°` : o ? gradi(o.t) : gradi(d.max);
  root.innerHTML = `<section class="dati colonna"><header class="testata"><div><h1>${esc(nome(data))}, adesso</h1><p>${o ? `${nomeOra(o)}, ${gradi(o.t)}` : ""}</p></div><a class="chiudi" href="#citta/${esc(id)}" aria-label="Chiudi">${ic("chiudi", 22, 2.8)}</a></header>
    <section class="misure"><div class="m-gr"><b>${T}</b><p>${m && m.t != null ? `misurati alle ${senza0(m.ora)} ${m.n > 1 ? `da ${m.n} centraline vicine` : `dalla centralina ${esc(m.nome)}`}` : m?.scarto ? `le centraline vicine non sono d’accordo: da ${h.dec1(m.scarto[0])}° a ${h.dec1(m.scarto[1])}°` : "previsti adesso dai modelli"}</p></div>
      <dl class="voci">${voce(m?.min != null ? "Finora oggi" : "Oggi", m?.min != null ? `${h.dec1(m.min)}° / ${h.dec1(m.max)}°` : `${gradi(d.min)} / ${gradi(d.max)}`)}${voce("Umidità", m?.umidita != null ? `${num(m.umidita)}%` : "")}${voce("Pioggia di oggi", m?.pioggia != null ? h.mmText(m.pioggia) : d.pioggia?.mm != null ? h.mmText(d.pioggia.mm) : "")}</dl></section>
    <div class="due">${pannelloVento(v)}${pannelloDue(d, data)}</div>${sole}
    ${C.novita(data)}<div id="cams"></div>${C.stationsBlock(data)}
    <p class="piccolo">Previsione aggiornata ${esc(h.whenText(Date.parse(data.aggiornato)))}${data.alt != null ? `, a ${num(data.alt)} metri di quota` : ""}.${m ? " Misure: rete MeteoNetwork, controllate a ogni giro." : ""}</p></section>`;
  C.wireStations(root, data); C.webcamsIn(root.querySelector("#cams"), data);
}

// ================= Giorni =================
function nastro(G) {
  const n = G.length, dx = 330 / Math.max(1, n - 1), X = G.map((_, i) => 30 + i * dx), hi = G.map((d) => Math.max(d.max_f?.[1] ?? d.max, d.max)), lo = G.map((d) => Math.min(d.min_f?.[0] ?? d.min, d.min));
  const A = Math.min(...lo), B = Math.max(...hi), u = Math.min(12, 178 / Math.max(6, B - A)), Y = (v) => 238 - (v - A) * u, mz = (238 - 60 - (B - A) * u) / 2, y = (v) => Y(v) - mz;
  const est = (v) => { const p = v.map((q, i) => [X[i], y(q)]); return [[0, p[0][1] + (p[0][1] - p[1][1]) * 0.4], ...p, [390, p[n - 1][1]]]; }, P = (p) => `${f1(p[0])} ${f1(p[1])}`;
  const MX = est(G.map((d) => d.max)), MN = est(G.map((d) => d.min)), HI = est(hi), LO = est(lo); let s = "";
  const alto = Math.min(...hi.map(y)) - 26, giu = Math.max(...lo.map(y)) + 56;  // il disegno è alto quanto serve
  const banda = (a, b, col) => { for (let i = 0; i < a.length - 1; i++) s += `<path d="M${P(a[i])}L${P(a[i + 1])}L${P(b[i + 1])}L${P(b[i])}z" ${col(i)}/>`; };
  for (const [a, b] of [[HI, MX], [MN, LO]]) banda(a, b, (i) => `fill="#FFFFFF" fill-opacity="${i % 2 ? 0.3 : 0.18}"`);
  banda(MX, MN, (i) => `fill="${i % 2 ? "#FFFFFF" : "#C9E1FF"}"`);
  G.forEach((d, i) => { s += `<text x="${f1(X[i])}" y="${f1(y(hi[i]) - 8)}" font-size="16" font-weight="700">${gradi(d.max)}</text><text x="${f1(X[i])}" y="${f1(y(lo[i]) + 18)}" font-size="15" font-weight="500">${gradi(d.min)}</text><text x="${f1(X[i])}" y="${f1(giu)}" font-size="13.500" font-weight="600">${i === 0 && d.data === romeDate() ? "Oggi" : cap(fSettC.format(dateObj(d.data)).slice(0, 3))}</text>`; });
  return `<svg class="nastro" viewBox="0 ${f1(alto)} 390 ${f1(giu + 12 - alto)}" role="img" aria-label="Massime e minime dei prossimi giorni: il nastro bianco è la previsione, le ali trasparenti dove può arrivare"><g text-anchor="middle" fill="#FFFFFF">${s}</g></svg>`;
}
function giorniPagina(root, data) {
  const G = giorni(data).filter((d) => d.max != null && d.min != null), oggiIso = romeDate(), id = data.id;
  const righe = G.map((d) => {
    const al = C.alertOf(id, d.data), st = stato(d), r = st === "aperto" ? ricontrolla(d, oggiIso) : "";
    return `<li><a href="#giorno/${d.data}/${esc(id)}">${icona(iconaGiorno(d), 44)}<span class="g-testo"><b>${nomeGiorno(d.data, oggiIso)}</b><span>${esc(breve(d))}</span>${r ? `<span class="g-ric">${r}</span>` : ""}${al ? `<span class="g-al" style="background:${ALLERTA[al.level].bg};color:${ALLERTA[al.level].ink}">${triangolo(16, ALLERTA[al.level].ink, ALLERTA[al.level].bg)}Allerta ${ALLERTA[al.level].nome}</span>` : ""}</span>
      <span class="g-temp">${gradi(d.max)}<small>${gradi(d.min)}</small></span><span class="g-vent" role="img" aria-label="${SICURA[st]}">${ventaglietto(st, 38)}</span>${ic("des", 20, 2.6)}</a></li>`;
  }).join("");
  root.innerHTML = `<section class="giorni"><header class="blu"><div class="colonna"><h1>${G.length === 10 ? "Dieci" : G.length} giorni a ${esc(nome(data))}</h1><p>Fasce chiare: quanto possono cambiare</p>${G.length > 1 ? nastro(G) : ""}</div></header><ul class="colonna lista-g">${righe}</ul></section>`;
}

// ================= Il dettaglio di un giorno =================
/** Le fasce del giorno: ogni 3 ore quando i modelli danno le ore, altrimenti notte, mattina, pomeriggio, sera. */
function fasceGiorno(d, prob) {
  const rows = h.hoursLeft(d), out = [], quanto = (mm, code) => (mm < 0.1 ? "asciutto" : nevoso(code) && code !== "pioggia-neve" ? `${h.cmText(mm)} di neve` : h.mmText(mm));
  if (rows.length && !prob) {
    const passo = rows[0][8] || 1, gruppi = new Map();
    for (const r of rows) { const s = passo >= 3 ? r[0] : Math.floor(r[0] / 3) * 3; if (!gruppi.has(s)) gruppi.set(s, []); gruppi.get(s).push(r); }
    for (const [s, L] of gruppi) {
      const c = L[Math.floor(L.length / 2)], mm = L.reduce((a, r) => a + (r[2] || 0), 0), nubi = L.reduce((a, r) => a + (r[3] ?? 50), 0) / L.length, worst = L.map((r) => r[6]).find((x) => ["temporale", "neve", "pioggia-neve", "pioggia-forte"].includes(x));
      const code = mm / 3 >= 0.1 ? worst || "pioggia" : cieloDa(nubi), p = pezzi(code, !!c[7]); if (mm / 3 >= 0.1 && p.gocce === 3 && mm < 1) p.gocce = 1;
      const primo = L[0][0], fine = Math.max(...L.map((r) => r[0])) + passo, t = c[1] ?? L[0][1];
      const testo = mm / 3 >= 0.1 ? `${cap(nomeOra({ code, ora: mm / 3, nubi }).toLowerCase())}, ${quanto(mm, code)}` : `${CIELO[cieloDa(nubi)]}, asciutto`;
      out.push({ h: String(primo), lab: `${primo % 24 === 0 ? "Da mezzanotte" : cap(dalle(primo))} ${alle(fine)}`, v: gradi(t), p, nota: testo, da: istante(d.data, primo), a: istante(d.data, fine), mm });
    }
    return out;
  }
  const cosa = h.rainNoun(d)[0].toLowerCase(), n0 = d.data === romeDate() ? h.hourNow() : 0;
  (d.fasce || []).forEach((x, k) => {
    if (!x || (k + 1) * 6 <= n0) return;
    const pr = x.p ?? 0, code = prob ? (pr >= 40 ? "pioggia" : pr >= 20 ? "pioggia" : x.codice) : x.codice, p = pezzi(CIELO[code] || pr >= 20 ? code : cieloDa(d.nubi), k === 0 || k === 3); if (prob && pr < 40 && p.gocce === 3) p.gocce = 1;
    if (prob && nevoso(d.codice) && p.gocce) { p.fiocchi = p.gocce === 1 ? 1 : 3; p.gocce = 0; }
    out.push({ h: h.FASCE[k], lab: h.FASCE[k], v: prob ? `${Math.round(pr)}%` : gradi(x.t), p, nota: prob ? `${cap(cosa)} ${pr < 20 ? "improbabile" : pr < 60 ? "possibile" : "probabile"}, ${gradi(x.t)}` : `${h.LABEL[x.codice] || ""}${pr >= 20 ? `, ${cosa} ${Math.round(pr)}%` : ""}`, da: istante(d.data, k * 6), a: istante(d.data, (k + 1) * 6), mm: x.mm || 0, pr });
  });
  return out;
}
async function pioggiaDi(nomeFile) {
  const v = C.versione();
  if (V.pioggia[nomeFile]?.v !== v) V.pioggia[nomeFile] = { v, p: h.getJSON(`data/pioggia/${nomeFile}.json?u=${encodeURIComponent(v)}`).catch(() => null) };
  return V.pioggia[nomeFile].p;
}
const geoItalia = () => (V.geo ||= h.getJSON("geo/italia.json?v=1").catch(() => { V.geo = null; return null; }));
const merc = (la) => (Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) * 180) / Math.PI;
const xyItalia = (lo, la) => [(lo - 4.4) * 24, (merc(47.75) - merc(la)) * 24];
function forma(F, da, a) {  // il fotogramma che copre di più la fascia scelta
  let best = null, q = 0;
  F.tempi.forEach(([x, y], i) => { const s = Math.min(a, Date.parse(y)) - Math.max(da, Date.parse(x)); if (s > q) { q = s; best = i; } });
  return best != null && q >= 0.45 * (a - da) ? F.forme[best] : null;
}
/** Posizione e scala della carta: tutta Italia oppure i dintorni del luogo, senza uscire dai bordi. */
function vistaItalia(W, H, px, py, italia, vicino) {
  const S = italia ? Math.min(W / 390, H / 350) : vicino * Math.max(1, Math.min(W / 480, 1.3));
  return italia ? [(W - 390 * S) / 2, (H - 350 * S) / 2, S] : [lim(W / 2 - px * S, W - 390 * S, 0), lim(H / 2 + 4 - py * S, H - 350 * S, 0), S];
}
const BLUP = ["#93CEFF", "#45A6FF", "#1173EE", "#0A3CA6"];
const strisciaLegenda = (cols, w = 96, hh = 16) => `<svg width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" aria-hidden="true">${cols.map((c, i) => { const p = w / cols.length; return `<path d="M${f1(i * p)} ${i % 2 ? 3 : 0}L${f1((i + 1) * p)} ${i % 2 ? 0 : 3}V${i % 2 ? hh - 3 : hh}L${f1(i * p)} ${i % 2 ? hh : hh - 3}z" fill="${c}"/>`; }).join("")}</svg>`;
const GRANDI = ["roma", "milano", "napoli", "palermo", "cagliari", "torino", "venezia", "firenze", "bari", "genova", "bologna", "catania", "ancona", "trento", "reggio-calabria", "pescara", "perugia", "lecce", "sassari", "potenza", "trieste", "cosenza", "foggia", "taranto", "brindisi", "bolzano", "aosta", "verona", "livorno", "salerno", "messina"];
/** Città da scrivere sulla carta: le più note e vicine, senza scritte sovrapposte. */
function cittaSu(vista, qui, italia, W, H) {
  const lu = C.luoghi(), O = [...GRANDI.map((id) => lu.find((x) => x.id === id)), ...lu].filter(Boolean), fatte = [], usate = new Set();
  const occupa = [[qui[0] - 16, qui[1] - 16, qui[0] + 16, qui[1] + 16], [...qui.slice(2), 0]].slice(0, 1); if (qui[4]) occupa.push(qui[4]);
  for (const p of O) {
    if (usate.has(p.id) || fatte.length >= (italia ? 9 : 7)) continue;
    usate.add(p.id); const [a, b] = xyItalia(p.lon, p.lat), x = a * vista[2] + vista[0], y = b * vista[2] + vista[1], nn = p.nome.split("/")[0], w = nn.length * 7.6 + 12;
    if (x < 12 || x > W - 12 || y < 84 || y > H - 92) continue;
    const fine = x + w < W - 8, r = fine ? [x - 6, y - 11, x + w, y + 11] : [x - w, y - 11, x + 6, y + 11];
    if ((!fine && x - w < 8) || occupa.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) continue;
    occupa.push(r); fatte.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="3.200" fill="${INK}"/><text x="${f1(x + (fine ? 9 : -9))}" y="${f1(y + 5)}" text-anchor="${fine ? "start" : "end"}">${esc(nn)}</text>`);
  }
  return fatte.join("");
}
async function cartaPioggia(box, data, d, L, prob, ventaglio) {
  const nomi = prob ? ["ecmwf-ens"] : ["icon-eu", "ecmwf"], [geo, ...F] = await Promise.all([geoItalia(), ...nomi.map(pioggiaDi)]);
  const T = L.map((x) => { for (const q of F) { const z = q && forma(q, x.da, x.a); if (z) return z; } return null; });
  if (!geo || !box.isConnected || T.filter(Boolean).length < Math.max(1, L.length * 0.6)) { box.remove(); return null; }
  const [px, py] = xyItalia(data.lon, data.lat); let italia = false, va = null, W = 390, H = 372;
  const vista = () => vistaItalia(W, H, px, py, italia, 3.3);
  box.innerHTML = `<svg role="img" aria-label="${prob ? "Quanto è probabile la pioggia" : "Dove piove"}"><g class="cp-v"><path d="${geo.terra}" class="cp-terra"/><g class="cp-f"></g><path d="${geo.regioni}" class="cp-reg"/><path d="${geo.terra}" class="cp-costa"/></g><g class="cp-n"></g></svg>
    <h2 class="cp-t">${prob ? (nevoso(d.codice) ? "Quanto è probabile la neve" : "Quanto è probabile la pioggia") : d.codice === "neve" ? "Dove nevica" : "Dove piove"}</h2><button type="button" class="cp-zoom">Tutta Italia</button><button type="button" class="play cp-play" aria-label="Fai scorrere le ore"></button>
    <div class="cp-leg"><span>${prob ? "20%" : "debole"}</span>${strisciaLegenda(BLUP)}<span>${prob ? "80%" : "forte"}</span></div>`;
  const g = box.querySelector(".cp-v"), fz = box.querySelector(".cp-f"), nn = box.querySelector(".cp-n"), zoom = box.querySelector(".cp-zoom"), pl = box.querySelector(".cp-play");
  const quadro = () => {
    W = box.clientWidth || 390; H = box.clientHeight || 372; box.firstElementChild.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const v = vista(), x = px * v[2] + v[0], y = py * v[2] + v[1], nm = nome(data), w = nm.length * 9.5 + 16, dx = x + w < W - 8;
    g.setAttribute("transform", `translate(${f1(v[0])} ${f1(v[1])}) scale(${(v[2] / 10).toFixed(3)})`);
    nn.innerHTML = `<g font-size="14" font-weight="600" class="cp-nomi">${cittaSu(v, [x, y, 0, 0, dx ? [x, y - 14, x + w, y + 14] : [x - w, y - 14, x, y + 14]], italia, W, H)}</g><circle cx="${f1(x)}" cy="${f1(y)}" r="8" fill="${ROSSO}" stroke="#FFFFFF" stroke-width="3"/><text class="cp-nomi" x="${f1(x + (dx ? 13 : -13))}" y="${f1(y + 6)}" text-anchor="${dx ? "start" : "end"}" font-size="17" font-weight="700">${esc(nm)}</text>`;
    zoom.textContent = italia ? "Vicino a me" : "Tutta Italia";
  };
  const mostra = (k) => { fz.innerHTML = (T[k] || []).map((p, i) => (p ? `<path d="${p === "*" ? "M0 0h3900v3500h-3900z" : p}" fill="${BLUP[i]}"/>` : "")).join(""); };
  const tasto = () => { pl.innerHTML = va ? PAUSA : AVVIA; pl.setAttribute("aria-label", va ? "Ferma" : "Fai scorrere le ore"); };
  const ferma = () => { clearTimeout(va); va = null; tasto(); };
  pl.addEventListener("click", () => { if (va) { ferma(); return; } const passo = () => { const k = (ventaglio.k() + 1) % L.length; ventaglio.vai(k); va = setTimeout(passo, k === L.length - 1 ? 1600 : 750); }; va = setTimeout(passo, 200); tasto(); });
  zoom.addEventListener("click", () => { italia = !italia; quadro(); });
  const prima = V.fine; window.addEventListener("resize", quadro); V.fine = () => { ferma(); window.removeEventListener("resize", quadro); if (prima) prima(); };
  quadro(); mostra(ventaglio.k()); tasto();
  return { mostra, ferma };
}
const AVVIA = `<svg width="24" height="24" viewBox="0 0 24 24" fill="${ROSSO}" aria-hidden="true"><path d="M7.500 4.500L20 12L7.500 19.500z"/></svg>`, PAUSA = `<svg width="24" height="24" viewBox="0 0 24 24" fill="${ROSSO}" aria-hidden="true"><path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z"/></svg>`;
function arteGiorno(code) {
  const p = pezzi(code, false), G = (xs, y) => `<path d="${xs.map((x) => `M${x} ${y}l-9 23`).join("")}" stroke="#FFFFFF" stroke-width="4.500" stroke-linecap="round" stroke-opacity=".85" fill="none"/>`, F = (xs, y) => `<path d="${xs.map((x, i) => `M${x} ${y + (i % 2) * 14}v.1`).join("")}" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" fill="none"/>`;
  const acqua = p.fiocchi ? F([262, 290, 318, 346], 176) : p.gocce ? G(p.gocce === 2 ? [276, 310] : [262, 294, 326], 168) : "", lampo = p.lampo ? `<path d="M318 158L300 184h13L304 208L330 176H316L326 158z" fill="${GIALLO}"/>` : "";
  if (p.sole && !p.nube) return `<circle cx="318" cy="150" r="50" fill="${GIALLO}"/>`;
  if (p.sole) return `<circle cx="332" cy="100" r="36" fill="${GIALLO}"/>${acqua}${nuvola(292, 130, 0.98, "#E8F3FF")}`;
  return `${acqua}${lampo}${nuvola(334, 104, 0.85, "#98C1EC")}${nuvola(288, 124, 1, "#E8F3FF")}`;
}
/** Quanti scenari sono d'accordo, a parole. */
function perche(d, data, oggiIso) {
  const r = d.pioggia || {}, k = r.scenari ?? r.futuri, u = d.incertezza || {}, cosa = h.rainNoun(d)[0].toLowerCase(), qui = nome(data), parti = [];
  if (k != null && r.su && (u.motivo === "pioggia" || stato(d) === "deciso")) parti.push(k >= r.su / 2 ? `${k} scenari su ${r.su} portano ${cosa} a ${qui}${k < r.su * 0.9 ? `, gli altri ${r.su - k} no` : ""}.` : `${r.su - k} scenari su ${r.su} non portano ${cosa} a ${qui}.`);
  if (u.motivo !== "pioggia" && stato(d) !== "deciso" && d.max_f) parti.push(`La massima può andare da ${gradi(d.max_f[0])} a ${gradi(d.max_f[1])}.`);
  const rc = ricontrolla(d, oggiIso); if (rc) parti.push(`${rc}.`);
  return parti.join(" ") || "Gli scenari dei modelli sono d’accordo tra loro.";
}
function fraseGiorno(d) {
  const p = d.pioggia?.p ?? 0, mm = d.pioggia?.mm ?? 0, sky = CIELO[cieloGiorno(d)], [cosa] = h.rainNoun(d), oggiQui = d.data === romeDate(), w = (d.pioggia_ore || []).filter((x) => !oggiQui || x[1] > h.hourNow());
  if (p >= 50 && stato(d) !== "aperto") return `${quanta(mm, d.codice)}${w.length ? ` ${w[0][0] <= 1 && w[0][1] >= 23 ? "tutto il giorno" : `${dalle(w[0][0])} ${alle(w[0][1])}`}` : ""}, ${mmOCm(mm, d.codice)}.`;
  if (p >= 25) { const F = (d.fasce || []).map((x, i) => [x?.p ?? 0, i]).sort((a, b) => b[0] - a[0])[0]; return `Forse ${cosa.toLowerCase()}${F && F[0] >= 25 ? `, soprattutto ${["di notte", "al mattino", "nel pomeriggio", "la sera"][F[1]]}` : ""}.`; }
  return `${sky} e asciutto.`;
}
const IT = (v) => (v == null ? "–" : v.toFixed(1).replace(/^-0\.0$/, "0.0").replace(".", ",").replace("-", "−"));
function giorno(root, data, iso) {
  const G = giorni(data), oggiIso = romeDate(), i = Math.max(0, G.findIndex((d) => d.data === iso)), d = G[i], id = data.id, st = stato(d), p = d.pioggia?.p ?? 0;
  const lontano = !(d.ore || []).length, prob = p >= 20 && p < 85 && (st === "aperto" || lontano), L = fasceGiorno(d, prob), conCarta = p >= 25 || (d.pioggia?.mm ?? 0) >= 1, sky = cieloDi(iconaGiorno(d), false), rel = nomeGiorno(d.data, oggiIso), corto = /\d$/.test(rel) ? rel.replace(/ \d+$/, "") : rel, ds = corto === rel ? `${cap(fSett.format(dateObj(d.data)))} ${fMese.format(dateObj(d.data))}` : fMese.format(dateObj(d.data)), al = C.alertOf(id, d.data);
  let k0 = 0; if (L.length) { const m = L.map((x) => (prob ? x.pr : x.mm)), M = Math.max(...m); k0 = M >= (prob ? 20 : 0.3) ? m.indexOf(M) : Math.max(0, L.findIndex((x) => x.da >= istante(d.data, 12))); if (d.data === oggiIso) k0 = M >= 0.3 && !prob ? k0 : 0; }
  const MM = { ecmwf: "ECMWF", aifs: 'AIFS<i class="tag-i">IA</i>', gfs: "GFS", "icon-eu": "ICON" }, modelli = Object.keys(MM).filter((m) => d.modelli?.[m]);
  root.innerHTML = `<section class="giorno"><div class="gg-cielo" style="background:${sky};--sky:${sky}"><div class="colonna"><svg class="gg-arte" viewBox="236 60 154 150" aria-hidden="true">${arteGiorno(iconaGiorno(d))}</svg>
      <header><div class="barra">${indietro(`#giorni/${id}`, "Giorni")}${bCondividi(id, d.data)}</div><h1>${corto}</h1><p class="gg-data">${ds}</p>
      <p class="gg-t"><b>${gradi(d.max)}</b><span>${gradi(d.min)}</span></p><p class="gg-frase">${esc(fraseGiorno(d))}</p>
      ${al ? `<a class="g-al grande" href="#allerta/${esc(id)}" style="background:${ALLERTA[al.level].bg};color:${ALLERTA[al.level].ink}">${triangolo(18, ALLERTA[al.level].ink, ALLERTA[al.level].bg)}Allerta ${ALLERTA[al.level].nome}</a>` : ""}
      <button type="button" class="sicura s-${st}" aria-expanded="false">${ventaglietto(st, st === "deciso" ? 33 : 30, st === "deciso")}${SICURA[st]}</button><p class="gg-perche" hidden>${esc(perche(d, data, oggiIso))}</p></header></div>
    ${conCarta && L.length ? '<div class="carta-p"></div>' : ""}<div class="colonna">${L.length ? ventaglioFermo(prob || lontano ? "Fascia" : "Ore") : ""}</div></div>
    <div class="due colonna">${pannelloVento(d.vento)}${pannelloDue(d, data)}</div>${d.alba ? `<div class="alba"><div class="colonna">Alba alle ${senza0(d.alba)}, tramonto alle ${senza0(d.tramonto)}</div></div>` : ""}
    <div class="colonna pad">${modelli.length ? `<h2>Cosa dicono i modelli</h2><table class="tab"><thead><tr><th scope="col">Modello</th><th scope="col">Massima</th><th scope="col">Minima</th><th scope="col">Pioggia</th></tr></thead><tbody>${modelli.map((m) => { const x = d.modelli[m]; return `<tr${x.escluso ? ' class="fuori"' : ""}><th scope="row">${MM[m]}</th><td>${IT(x.max)}${x.max == null ? "" : "°"}</td><td>${IT(x.min)}${x.min == null ? "" : "°"}</td><td>${x.mm == null ? "–" : `${x.mm < 0.05 ? "0" : IT(x.mm)} mm`}</td></tr>`; }).join("")}</tbody></table>${modelli.some((m) => d.modelli[m].escluso) ? '<p class="piccolo">Il modello in grigio è molto diverso dagli altri e non entra nella previsione.</p>' : ""}` : ""}
    <details class="altro"><summary>Altri dettagli${ic("giu", 20, 2.6)}</summary><div>${C.altriDettagli(data, d, i > 0 ? dayName(G[i - 1].data, oggiIso) : "ieri", oggiIso)}</div></details></div></section>`;
  const b = root.querySelector(".sicura"), t = root.querySelector(".gg-perche"); b.addEventListener("click", () => { t.hidden = !t.hidden; b.setAttribute("aria-expanded", String(!t.hidden)); });
  if (!L.length) return;
  let carta = null; const passo = L.length <= 2 ? 40 : L.length <= 4 ? 36 : L.length <= 6 ? 25 : 19.4, vf = ventaglioDaToccare(root.querySelector(".vf"), L, k0, passo, L.length <= 5, (k) => { if (carta) carta.mostra(k); });
  root.querySelector(".vf").addEventListener("click", (e) => { if (e.isTrusted && carta) carta.ferma(); });
  const cb = root.querySelector(".carta-p"); if (cb) cartaPioggia(cb, data, d, L, prob, vf).then((c) => { carta = c; }).catch(() => cb.remove());
}

// ================= Luoghi =================
function cieloStriscia(o) {
  const p = pezzi(o.ora >= 0.1 ? o.code : cieloDa(o.nubi), o.notte); let s = "";
  if (p.gocce || p.fiocchi) s += p.fiocchi ? '<path d="M186 88v.1M208 98v.1M230 86v.1M250 98v.1" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>' : '<path d="M186 84l-6 15M208 84l-6 15M230 84l-6 15" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-opacity=".8"/>';
  if (p.sole) s += `<circle cx="230" cy="46" r="25" fill="${GIALLO}"/>`;
  if (p.luna) s += '<path d="M20 -38A44 44 0 1 0 40 18A36 36 0 0 1 20 -38z" transform="translate(222 52) scale(.6)" fill="#E9EEF8"/>';
  if (p.nube) s += p.sole || p.luna ? nuvola(204, 68, 0.64, o.notte ? "#7F98DA" : "#FFFFFF") : nuvola(184, 48, 0.62, o.notte ? "#4A64B4" : "#A0C6F0") + nuvola(220, 64, 0.72, o.notte ? "#6F89D2" : "#CDE5FB");
  return s;
}
function striscia(l, i, x, qui) {
  const pari = i % 2 === 0, o = x?.o, fav = C.isFav(l.id), nn = l.nome.split("/")[0].replace(/ (a|al|con|d|da|dei|del|della|delle|di|e|in|la|sul|sulla) /gi, " $1\u00a0"), lunga = Math.max(...nn.split(/[ ’'-]/).map((q) => q.length)), t = `<div><b>${esc(nn)}</b><span>${x === undefined ? "…" : o ? nomeOra(o) : "non disponibile"}</span></div>${o ? `<svg class="st-arte" viewBox="138 14 140 90" aria-hidden="true">${cieloStriscia(o)}</svg><strong>${gradi(o.t)}</strong>` : ""}`;
  return `<li class="striscia ${pari ? "pari" : "dispari"}${lunga > 13 ? " l3" : lunga > 9 ? " l2" : lunga > 7 ? " l1" : ""}" data-id="${esc(l.id)}" style="background:${o ? rgb(cielo(o)) : "#2C6EB6"}"><a href="#citta/${esc(l.id)}"><svg class="st-piega" viewBox="0 0 390 126" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H${pari ? 170 : 250}L${pari ? 250 : 170} 126H0z" fill="#FFFFFF" fill-opacity=".06"/></svg>${t}</a>
    <button type="button" class="stella" aria-pressed="${fav}" aria-label="${fav ? `Togli ${esc(l.nome)} dai tuoi luoghi` : `Tieni ${esc(l.nome)} tra i tuoi luoghi`}">${ic("stella", 24, 2)}</button></li>`;
}
const riga = (href, d, t, s, att = "") => `<a href="${href}"${att}><svg width="30" height="30" viewBox="0 0 30 30" class="ic" stroke-width="2.400" aria-hidden="true">${d}</svg><span><b>${t}</b><span>${s}</span></span></a>`;
async function luoghi(root) {
  const fav = C.favs(), ult = store("citta"), L = fav.map((x) => ({ id: x.id, nome: x.nome })); let qui = null;
  if (ult && !L.some((x) => x.id === ult)) { qui = await C.place(ult).catch(() => null); if (qui) L.unshift({ id: qui.id, nome: qui.nome }); }
  const byReg = new Map(); for (const p of C.luoghi()) { const r = p.regione.split("/")[0]; if (!byReg.has(r)) byReg.set(r, []); byReg.get(r).push(p); }
  const regs = [...byReg.keys()].sort((a, b) => a.localeCompare(b, "it")).map((r) => `<div><h3>${esc(r)}</h3><p>${byReg.get(r).sort((a, b) => a.nome.localeCompare(b.nome, "it")).map((p) => `<a href="#citta/${p.id}">${esc(p.nome.split("/")[0])}</a>`).join(" ")}</p></div>`).join("");
  const nuovo = !L.length;
  root.innerHTML = `<section class="luoghi"><div class="colonna"><h1>${nuovo ? `<img class="logo" src="logo-chiaro.svg" width="264" height="56" alt="Ventaglio"><img class="logo scuro" src="logo-scuro.svg" width="264" height="56" alt="">` : "I tuoi luoghi"}</h1>${nuovo ? '<p class="benvenuto">Il meteo del tuo comune e quanto è sicuro. Scrivi dove sei.</p>' : ""}${C.search("Comune o frazione")}</div>
    ${L.length ? `<ul class="strisce">${L.map((l, i) => striscia(l, i)).join("")}</ul>` : ""}
    <div class="colonna"><div class="righe">${riga("#neve", '<path d="M3 25L12 8L17 17L20 12L27 25z"/><path d="M9 14l3 2l3-2"/>', "Neve e piste", "Impianti aperti e neve a terra")}${riga("#come-funziona", '<path d="M15 4a11 11 0 1 0 0 22a11 11 0 0 0 0-22zM11.500 12a3.500 3.500 0 1 1 5 3.200c-1 .6-1.500 1.200-1.500 2.300M15 21.200v.1"/>', "Come funziona", "Perché il ventaglio si apre e si chiude")}${riga("#", '<path d="M15 4a11 11 0 1 0 0 22a11 11 0 0 0 0-22z"/><path d="M15 4a11 11 0 0 1 0 22z" fill="currentColor"/>', "Tema chiaro o scuro", "Cambia i colori delle pagine", ' id="tema" role="button"')}${riga("#", '<path d="M15 4V18M9 12.500L15 18.500L21 12.500M5 25H25"/>', "Installa Ventaglio", "Sulla schermata del telefono, come un’app", ' id="installa" role="button" hidden')}</div>
    <details class="altro capoluoghi"${nuovo ? " open" : ""}><summary>Tutti i capoluoghi${ic("giu", 20, 2.6)}</summary><div class="regioni">${regs}</div></details></div></section>`;
  C.wireSearch(root);
  root.addEventListener("click", stellaClick);
  const prima = V.fine; V.fine = () => { root.removeEventListener("click", stellaClick); if (prima) prima(); };
  window.dispatchEvent(new CustomEvent("ventaglio:luoghi"));
  const st = C.loadStations().catch(() => {});
  await Promise.all(L.map(async (l, i) => {
    let x = null; try { await st; const r = await C.previsione(l.id); if (r) x = { o: oreDa(r)[0] }; } catch (e) { /* resta il nome */ }
    const e = root.querySelector(`.striscia[data-id="${CSS.escape(l.id)}"]`); if (e) e.outerHTML = striscia(l, i, x);
  }));
}
function stellaClick(e) {
  const b = e.target.closest(".stella"); if (!b) return;
  e.preventDefault(); const li = b.closest(".striscia"), n = li.querySelector("b").textContent, on = C.toggleFav({ id: li.dataset.id, nome: n });
  b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? `Togli ${n} dai tuoi luoghi` : `Tieni ${n} tra i tuoi luoghi`);
  window.dispatchEvent(new CustomEvent("ventaglio:toast", { detail: on ? `${n} resta tra i tuoi luoghi` : `${n} tolto dai tuoi luoghi` }));
}

// ================= Neve e piste di una località =================
const VAL = ["#A4DC2A", "#FFE020", "#FF9500", "#E8152F", "#7E0A20"];
function stecche(n, ap, sw) {  // un ventaglio con una stecca per impianto o pista: blu aperta, grigia chiusa
  const g = (i) => ((-76 + (152 * i) / Math.max(1, n - 1)) * Math.PI) / 180, l = (i) => `M${f1(82 + 26 * Math.sin(g(i)))} ${f1(88 - 26 * Math.cos(g(i)))}L${f1(82 + 78 * Math.sin(g(i)))} ${f1(88 - 78 * Math.cos(g(i)))}`, D = (a, b) => { let s = ""; for (let i = a; i < b; i++) s += l(i); return s; };
  return `<svg viewBox="0 0 164 100" aria-hidden="true"><path d="${D(ap, n)}" class="st-chiusa" stroke-width="${sw}"/><path d="${D(0, ap)}" stroke="${BLU}" stroke-width="${sw}"/><circle cx="82" cy="88" r="8" fill="${ROSSO}"/></svg>`;
}
function conto(v, t, chiuso) {
  if (!v || !v[1]) return "";
  const ap = v[0] ?? (chiuso ? 0 : null), n = Math.min(v[1], 60), k = ap == null ? 0 : Math.round((ap / v[1]) * n);
  return `<div class="conto">${stecche(n, k, lim(130 / n, 2.2, 7))}<b>${ap == null ? v[1] : `${ap} su ${v[1]}`}</b><span>${ap == null ? t.replace(" aperti", "").replace(" aperte", "") : t}</span></div>`;
}
const MONTAGNA = `<path d="M96 236L-60 450H150z" fill="#3A80DA"/><path d="M96 236L150 450H270z" fill="#2869C2"/><path d="M96 236L52 296L74 288L92 304L116 270z" fill="#EAF1F9"/><path d="M274 128L70 450H306z" fill="#6AA8F2"/><path d="M274 128L306 450H470z" fill="#3A7ACA"/><path d="M274 128L190 261L222 244L250 276L290 240z" fill="#FFFFFF"/><path d="M274 128L290 240L318 262L336 232L356 250z" fill="#C0DBFA"/><path d="M274 128V96" stroke="${INK}" stroke-width="3"/><path d="M275 96h26l-7 8l7 8h-26z" fill="${ROSSO}"/>${
  [[236, 372, 1], [262, 380, 1.2], [338, 366, 1], [364, 376, 1.25], [312, 384, 0.9]].map(([x, y, s]) => `<path d="M${x} ${y - 34 * s}L${x - 12 * s} ${y}H${x}z" fill="#0A8A6C"/><path d="M${x} ${y - 34 * s}L${x + 12 * s} ${y}H${x}z" fill="#066350"/>`).join("")}<path d="M-1600 352L0 372L130 352L300 384L390 362L1600 384V450H-1600z" fill="#FFFFFF"/><path d="M130 352L300 384L210 450H60z" fill="#DDEBFA"/>`;
function neve(root, data) {
  const near = C.nearSki(data, 25), id = data.id, G = giorni(data), d0 = G[0];
  if (!near.length) { location.replace("#neve"); return; }
  const { r, d: dist } = near[0], N = r.neve || [], m = r.modello || {}, valle = N[0] ?? m.valle, cima = N[1] ?? m.cima, stima = N[1] == null && m.cima != null, chiuso = r.stato === "closed";
  const L = G.slice(d0.data === romeDate() ? 1 : 0, 7).map((g) => {
    const p = g.pioggia?.p ?? 0, mm = g.pioggia?.mm ?? 0, q = g.neve?.quota ?? 9999, cm = p >= 25 && mm >= 1 && q <= 2000 ? Math.max(1, Math.round(mm)) : 0, nu = g.nubi ?? 50, nn = nomeGiorno(g.data);
    return { h: cap(fSettC.format(dateObj(g.data)).slice(0, 3)), v: cm ? `${cm} cm` : "–", p: pezzi(cm ? "neve" : cieloDa(nu), false), lab: nn, nota: cm ? `Neve al ${Math.round(p)}%, sopra i ${num(q)} metri` : "Niente neve", cm };
  });
  const v = r.valanghe, q = d0.quota || {}, w = 68.4, val = !v ? "" : `<section class="valanghe"><div class="colonna"><div><h2>Pericolo valanghe</h2><b style="color:${VAL[v - 1]}">${h.AVALANCHE[v]}</b></div><svg viewBox="0 0 342 60" role="img" aria-label="Pericolo valanghe ${v} su 5">${VAL.map((c, i) => { const on = i === v - 1, t = on ? 0 : 16; return `<path d="M${f1(i * w)} ${t + (i % 2 ? 0 : 6)}L${f1((i + 1) * w)} ${t + (i % 2 ? 6 : 0)}V${i % 2 ? 58 : 52}L${f1(i * w)} ${i % 2 ? 52 : 58}z" fill="${c}" fill-opacity="${on ? 1 : 0.62}"/><text x="${f1(i * w + 34.2)}" y="${on ? 40 : 43}" text-anchor="middle" font-size="${on ? 28 : 17}" font-weight="700" fill="${i < 3 ? INK : "#FFFFFF"}" fill-opacity="${on || i < 3 ? 1 : 0.9}">${i + 1}</text>`; }).join("")}</svg><p>Riguarda chi esce dalle piste.</p></div></section>`;
  const piste = r.piste && r.piste[1] ? conto(r.piste, "piste aperte", chiuso) : r.km && r.km[1] ? conto(r.km.map((x) => (x == null ? null : Math.round(x))), "km di piste aperti", chiuso) : "", imp = conto(r.impianti, "impianti aperti", chiuso);
  const vicini = near.slice(1, 5).filter(({ r: o }) => o.impianti?.[1] || o.neve?.[1] != null || o.modello?.cima != null).map(({ r: o, d: dd }) => { const c = o.neve?.[1] ?? o.modello?.cima; return `<a href="#neve/${esc(o.comune)}"><span><b>${esc(o.nome)}</b><span>a ${Math.max(1, Math.round(dd))} km${o.impianti?.[1] ? `, impianti ${o.impianti[0] ?? "–"} su ${o.impianti[1]}` : ""}</span></span><strong>${c == null ? "–" : `${num(c)} cm`}</strong></a>`; }).join("");
  root.innerHTML = `<section class="pag-neve"><div class="n-monte"><div class="colonna"><svg viewBox="0 0 390 450" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${MONTAGNA}</svg><header><div class="barra">${indietro(`#citta/${id}`, "Oggi")}${bCondividi(id)}</div><h1>${esc(r.nome)}</h1>${dist > 5 ? `<p>a ${Math.round(dist)} km da ${esc(nome(data))}</p>` : ""}</header>
      <div class="n-cima"><span>In cima</span><b>${cima == null ? "–" : `${num(cima)} cm`}</b></div><div class="n-valle"><span>A valle</span><b>${valle == null ? "–" : `${num(valle)} cm`}</b></div></div></div>
    <div class="colonna conti">${chiuso ? '<p class="n-chiuso">Oggi il comprensorio è chiuso.</p>' : ""}${imp}${piste}</div>${val}
    <div class="n-fresca"><div class="colonna"><h2>Neve fresca a 2.000 metri</h2>${ventaglioFermo("Giorno")}</div></div>
    <div class="due colonna">${d0.neve ? pannello("#007385", "Zero termico", `${num(d0.neve.quota + 300)} metri`, "oggi", MONTI) : ""}${q.vento != null ? pannello("#0A4FC4", "Vento in quota", `${num(q.vento)} km/h`, q.dir == null ? "" : daVento(q.dir), freccia(q.dir)) : ""}</div>
    <div class="colonna pad">${vicini ? `<h2>Neve in cima, qui vicino</h2><div class="vicini">${vicini}</div>` : ""}<p class="piccolo">${stima ? "La neve in cima è una stima dei modelli: il comprensorio non la pubblica. " : ""}${r.controllato ? `Bollettino raccolto ${esc(h.whenText(Date.parse(r.controllato)))} da LiftRadar. ` : ""}${v ? "Valanghe: AINEVA ed Euregio. " : ""}<a href="#neve">Tutti i comprensori</a></p></div></section>`;
  const M = Math.max(...L.map((x) => x.cm)); if (L.length) ventaglioDaToccare(root.querySelector(".vf"), L, M > 0 ? L.findIndex((x) => x.cm === M) : 0, L.length > 5 ? 25 : 30, false);
}

// ================= Allerta =================
const RISCHI = {
  idraulico: ["Rischio idraulico", '<path d="M3 9c4 0 4-3 8-3s4 3 8 3s4-3 8-3M3 17c4 0 4-3 8-3s4 3 8 3s4-3 8-3M3 25c4 0 4-3 8-3s4 3 8 3s4-3 8-3"/>', { 1: "I fiumi più grandi possono salire", 2: "Possibili allagamenti vicino ai fiumi", 3: "Allagamenti estesi vicino ai fiumi" }],
  idrogeologico: ["Rischio idrogeologico", '<path d="M15 4L28 26H2z"/><path d="M15 11l-4 6h7l-4 6"/>', { 1: "Possibili allagamenti e piccole frane, in singole zone", 2: "Frane e allagamenti più diffusi", 3: "Frane e allagamenti estesi" }],
  temporali: ["Temporali", '<path d="M17 3L7 17h7l-2 10L23 12h-7z"/>', { 1: "Possibili fulmini, grandine e raffiche di vento", 2: "Temporali forti e diffusi, con grandine e raffiche", 3: "Temporali molto forti" }] };
async function allerta(root, data) {
  const A = C.alerts(), id = data.id, com = id.split("/")[0], z = A && A.comuni?.[com] != null ? A.zone[A.comuni[com]] : null, oggiIso = romeDate(), dom = addDays(oggiIso, 1);
  const liv = (iso) => (!z ? null : iso === A.oggi ? z.oggi : iso === A.domani ? z.domani : null), LV = { oggi: liv(oggiIso), domani: liv(dom) };
  const mx = (k) => Math.max(...(LV[k] || [0])), nessuna = !mx("oggi") && !mx("domani");
  if (!A) { root.innerHTML = `<section class="vuota"><h1>Allerte non disponibili</h1><p>Il bollettino della Protezione Civile non è arrivato. Riprova tra qualche minuto.</p><p><a class="pieno" href="#citta/${esc(id)}">Torna a Oggi</a></p></section>`; return; }
  let g = mx("oggi") || nessuna ? "oggi" : "domani", italia = nessuna;
  const entrambi = mx("oggi") && mx("domani"), uscito = { oggi: [A.oggi, A.domani].includes(oggiIso), domani: [A.oggi, A.domani].includes(dom) };
  const geoP = geoItalia(), zoneP = h.getJSON(`data/allerte-zone.json?u=${encodeURIComponent(A.bollettino)}`).catch(() => null);
  const pagina = async () => {
    const lv = mx(g), a = ALLERTA[lv || 1], rischi = A.rischi.map((r, i) => [r, (LV[g] || [])[i] || 0]).filter(([, l]) => l).sort((x, y) => y[1] - x[1]);
    root.innerHTML = `<section class="pag-allerta"><header style="background:${lv ? a.bg : "#A4DC2A"};color:${lv ? a.ink : INK}"><div class="colonna">${indietro(`#citta/${id}`, "Oggi")}<div class="al-testa"><div><h1>${lv ? `Allerta<br>${a.nome}` : uscito[g] ? "Nessuna<br>allerta" : "In<br>arrivo"}</h1><p>${esc(nome(data))}, ${(nessuna && uscito.oggi && uscito.domani) || (entrambi && mx("oggi") === mx("domani")) ? "oggi e domani" : g}</p></div>${lv ? triangolo(112, a.ink, a.bg) : !uscito[g] ? "" : '<svg class="al-ok" viewBox="0 0 84 84" aria-hidden="true"><path d="M10 44L32 66L74 18" fill="none" stroke="#0B2342" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/></svg>'}</div></div></header>
      <div class="al-carta"><button type="button" class="cp-zoom">Tutta Italia</button><div class="al-giorni" role="group" aria-label="Giorno"><button type="button" data-g="oggi" aria-pressed="${g === "oggi"}">Oggi</button><button type="button" data-g="domani" aria-pressed="${g === "domani"}">Domani</button></div></div>
      <div class="colonna pad">${nessuna ? "" : `<svg class="al-scala" viewBox="0 0 342 58" role="img" aria-label="${lv ? `Livello: allerta ${a.nome}` : "Nessuna allerta"}">${[1, 2, 3].map((l) => { const on = l === lv, x = (l - 1) * 114, t = on ? 0 : 10, i = l - 1; return `<path d="M${x} ${t + (i % 2 ? 0 : 6)}L${x + 114} ${t + (i % 2 ? 6 : 0)}V${i % 2 ? 56 : 50}L${x} ${i % 2 ? 50 : 56}z" fill="${ALLERTA[l].bg}" fill-opacity="${on ? 1 : 0.34}"/><text x="${x + 57}" y="${on ? 34 : 37}" text-anchor="middle" font-size="${on ? 18 : 16}" font-weight="700" fill="${on ? ALLERTA[l].ink : "currentColor"}" fill-opacity="${on ? 1 : 0.9}">${cap(ALLERTA[l].nome)}</text>`; }).join("")}</svg>`}
      <ul class="rischi${nessuna ? " nessuno" : ""}">${rischi.map(([r, l]) => `<li><svg width="34" height="34" viewBox="0 0 30 30" class="ic" stroke-width="2.600" aria-hidden="true">${RISCHI[r]?.[1] || ""}</svg><span><b>${RISCHI[r]?.[0] || cap(r)}${l !== lv ? `, ${ALLERTA[l].nome}` : ""}</b><span>${RISCHI[r]?.[2][l] || ""}</span></span></li>`).join("") || `<li><span>${uscito[g] ? `La Protezione Civile non segnala rischi in questa zona${nessuna ? "" : ` ${g}`}.` : `Il bollettino per ${g} esce nel primo pomeriggio.`}</span></li>`}</ul>
      ${lv ? `<h2>Cosa fare</h2><ul class="fare"><li>Evita i sottopassi e le strade che si allagano</li><li>Stai lontano da fiumi e canali</li>${rischi.some(([r]) => r === "temporali") ? "<li>Con i fulmini resta al chiuso, lontano dagli alberi</li>" : ""}${lv >= 2 ? "<li>Non scendere in cantine e garage</li><li>Se puoi, rimanda i viaggi</li>" : ""}<li>Segui gli avvisi del tuo comune</li></ul>` : ""}
      <a class="scuro-b" href="${esc(A.link)}" target="_blank" rel="noopener">Bollettino della Protezione Civile</a><p class="piccolo">${z ? `Zona ${esc(z.nome)}. ` : ""}${esc(A.nome)}.</p></div></section>`;
    root.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => { g = b.dataset.g; pagina(); }));
    const box = root.querySelector(".al-carta"), [geo, Z] = await Promise.all([geoP, zoneP]);
    if (!box.isConnected) return;
    if (!geo || !Z || Z.bollettino !== A.bollettino) { box.classList.add("senza"); return; }
    const [px, py] = xyItalia(data.lon, data.lat), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Zone in allerta"); box.prepend(svg);
    const zoom = box.querySelector(".cp-zoom"), quadro = () => {
      const W = box.clientWidth || 390, H = box.clientHeight || 380, v = vistaItalia(W, H, px, py, italia, 4.2), x = px * v[2] + v[0], y = py * v[2] + v[1], nm = nome(data), w = nm.length * 9.5 + 16, dx = x + w < W - 8;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      svg.innerHTML = `<g transform="translate(${f1(v[0])} ${f1(v[1])}) scale(${(v[2] / 10).toFixed(3)})"><path d="${geo.terra}" class="cp-terra"/>${A.zone.map((q, i) => { const l = Math.max(...q[g === "oggi" ? "oggi" : "domani"]); return l && Z.forme[i] ? `<path d="${Z.forme[i]}" fill="${ALLERTA[l].bg}"/>` : ""; }).join("")}<path d="${geo.regioni}" class="cp-reg"/><path d="${geo.terra}" class="cp-costa"/></g><g font-size="14" font-weight="600" class="cp-nomi">${cittaSu(v, [x, y, 0, 0, dx ? [x, y - 14, x + w, y + 14] : [x - w, y - 14, x, y + 14]], italia, W, H)}</g><circle cx="${f1(x)}" cy="${f1(y)}" r="8" fill="${ROSSO}" stroke="#FFFFFF" stroke-width="3"/><text class="cp-nomi" x="${f1(x + (dx ? 13 : -13))}" y="${f1(y + 6)}" text-anchor="${dx ? "start" : "end"}" font-size="17" font-weight="700">${esc(nm)}</text>`;
      zoom.textContent = italia ? "Vicino a me" : "Tutta Italia";
    };
    zoom.addEventListener("click", () => { italia = !italia; quadro(); }); quadro();
  };
  await pagina();
}

window.Ventaglio = {
  menu,
  /** Mostra una schermata di un luogo; prima ferma quella di prima. */
  mostra(vista, root, data, giornoIso) {
    this.chiudi(); V.root = root;
    if (vista === "citta") oggi(root, data); else if (vista === "dati") dati(root, data); else if (vista === "giorni") giorniPagina(root, data); else if (vista === "giorno") giorno(root, data, giornoIso);
    else if (vista === "nevequi") neve(root, data); else if (vista === "allerta") return allerta(root, data);
    return undefined;
  },
  luoghi(root) { this.chiudi(); return luoghi(root); },
  chiudi() { if (V.fine) { const f = V.fine; V.fine = null; f(); } },
  // per le storie da condividere
  parti: { ventaglietto, ic, oreDa, giorni, fasceGiorno, pezzi, simbolo, cielo, cieloDi, iconaGiorno, nomeGiorno, pioggiaDi, geoItalia, xyItalia, nome, stato, cieloGiorno, nevoso, gradi, NUVOLA, lim, rgb, BLUP, istante },
};
})();
