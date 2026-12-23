/* Ventaglio – Condividi: immagini 1080x1920 per le storie e 1080x1440 per i post, disegnate sul telefono.
   Il disegno è un SVG, le scritte si aggiungono sulla tela con il carattere del sito. */
(() => {
"use strict";
const h = window.Citta.h, P = window.Ventaglio.parti;
const { esc, cap, romeDate, addDays, dateObj } = h, { lim, gradi } = P;
const INK = "#0B2342", ROSSO = "#E0122F", GIALLO = "#FFC400", f1 = (v) => v.toFixed(1);
const S = { root: null, data: null, k: 0, post: false, detto: true, blob: null, n: 0 };
const fLungo = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const fCorto = new Intl.DateTimeFormat("it-IT", { weekday: "short", timeZone: "UTC" });

// ---------- detti e curiosità ----------
const DETTI = {
  pioggia: ["Cielo a pecorelle,|acqua a catinelle", "Tanto tuonò|che piovve", "Un millimetro di pioggia|è un litro d’acqua|al metro quadro", "Sposa bagnata,|sposa fortunata"],
  temporale: ["Tanto tuonò|che piovve", "Tre secondi tra lampo|e tuono: il temporale|è a un chilometro"],
  neve: ["Sotto la neve pane,|sotto l’acqua fame", "Anno di neve,|anno di bene", "Un centimetro di neve|sciolta è circa un|millimetro d’acqua"],
  sole: ["Rosso di sera,|bel tempo si spera", "Nebbia bassa|bel tempo lascia"],
  freddo: ["Salendo di mille metri|fa circa sei gradi|in meno"], vento: ["Chi semina vento|raccoglie tempesta"],
  mese: { 0: ["Anno di neve,|anno di bene"], 1: ["Febbraio, febbraietto,|corto e maledetto"], 2: ["Marzo pazzerello,|guarda il sole|e prendi l’ombrello"], 3: ["Aprile,|dolce dormire", "D’aprile ogni goccia|è un barile"], 4: ["Una rondine|non fa primavera"],
    5: ["Giugno,|la falce in pugno"], 7: ["La prima acqua d’agosto|rinfresca il bosco"], 10: ["L’estate di San Martino|dura tre giorni|e un pochino"], 11: ["Dicembre gelato|non va disprezzato"] } };
function detto(d, tipo) {
  const g = dateObj(d.data), giorno = g.getUTCDate(), mese = g.getUTCMonth(), p = d.pioggia?.p ?? 0, c = d.codice;
  if (tipo === "settimana" && mese === 11 && giorno >= 17 && giorno <= 25) return "Natale al balcone,|Pasqua al tizzone";
  if (tipo === "carta") return P.nevoso(c) ? DETTI.neve[2] : DETTI.pioggia[2];
  const L = c === "temporale" ? DETTI.temporale : P.nevoso(c) && p >= 40 ? DETTI.neve : p >= 50 ? DETTI.pioggia : (d.vento?.raffiche ?? 0) >= 70 ? DETTI.vento : (d.min ?? 9) <= -2 ? [...DETTI.freddo, ...(DETTI.mese[mese] || [])] : [...DETTI.sole, ...(DETTI.mese[mese] || [])];
  return L[(giorno + mese) % L.length];
}

// ---------- disegno ----------
const pol = (cx, cy, r, a) => `${f1(cx + r * Math.sin((a * Math.PI) / 180))} ${f1(cy - r * Math.cos((a * Math.PI) / 180))}`;
const raggi = (cx, cy) => Array.from({ length: 16 }, (_, k) => { const a = -90 + k * 22.5; return `<path d="M${cx} ${cy}L${pol(cx, cy, 2300, a)}L${pol(cx, cy, 2300, a + 22.5)}z" fill="${k % 2 ? "#081C3A" : "#FFFFFF"}" fill-opacity="${k % 2 ? 0.08 : 0.06}"/>`; }).join("");
const nuvola = (x, y, s, col) => `<path d="${P.NUVOLA}" transform="translate(${x} ${y}) scale(${s})" fill="${col}"/>`;
const TINTE = { sole: ["#FFF0BE", "#FFE28C", 0], luna: ["#18348A", "#132A72", 1], nube: ["#E4F1FF", "#BEDCFA", 0], poco: ["#FFF1C9", "#FFE7A6", 0], acqua: ["#2C8AF5", "#1173EE", 1], goccia: ["#9ED2FF", "#80C2FF", 0], neve: ["#FFFFFF", "#DAEAFF", 0] };
const tinta = (p) => (p.fiocchi ? "neve" : p.gocce === 1 ? "goccia" : p.gocce ? "acqua" : p.nube && p.sole ? "poco" : p.nube ? "nube" : p.luna ? "luna" : "sole");
/** Il ventaglio grande. pieghe: { h, h2, v, v2, p, bg }. Restituisce disegno e scritte. */
function ventaglio(L, passo, su, perno = ROSSO, r = 235) {
  const cx = 540, cy = 1545, n = L.length, a0 = (-passo * (n - 1)) / 2, m = ((passo / 2) * Math.PI) / 180, s = Math.sin(m), c = Math.cos(m); let st = "", fo = ""; const testi = [];
  for (let i = 0; i <= n; i++) if (i % 2 === 0 || i === n) st += `<path d="M${cx - 9} ${cy}L${cx - 13} ${cy - r - 12}H${cx + 13}L${cx + 9} ${cy}z" transform="rotate(${(a0 - passo / 2 + i * passo + (i === 0 ? 1.4 : i === n ? -1.4 : 0)).toFixed(2)} ${cx} ${cy})" fill="#FFFFFF"/>`;
  L.forEach((x, i) => {
    const on = i === su, R = 540 + (on ? 46 : 0), z = on ? 12 : 30, rl = R - (i % 2 ? 0 : z), rr = R - (i % 2 ? z : 0), T = TINTE[tinta(x.p)], col = x.bg || T[i % 2 ? 0 : 1], scuro = T[2] && !x.bg, t = scuro ? "#FFFFFF" : INK, a = a0 + i * passo, y = cy - R;
    fo += `<g transform="rotate(${a.toFixed(2)} ${cx} ${cy})"><path d="M${f1(cx - r * s)} ${f1(cy - r * c)}L${f1(cx - rl * s)} ${f1(cy - rl * c)}L${f1(cx + rr * s)} ${f1(cy - rr * c)}L${f1(cx + r * s)} ${f1(cy - r * c)}z" fill="${col}"/><g transform="translate(${cx} ${y + (x.h2 ? 178 : 146)}) scale(3.7)">${P.simbolo(x.p, scuro)}</g></g>`;
    testi.push({ a, y: y + 74, t: x.h, f: "600 " + (x.h2 || x.h.length > 5 ? 34 : 38), c: t }); if (x.h2) testi.push({ a, y: y + 116, t: x.h2, f: "700 44", c: t });
    testi.push({ a, y: x.h2 ? cy - r - 18 : cy - r - 34, t: x.v, f: "700 50", c: t }); if (x.v2) testi.push({ a, y: y + 270, t: x.v2, f: "700 42", c: "#0A4FC4" });
  });
  return { svg: `${st}${fo}<circle cx="${cx}" cy="${cy}" r="36" fill="${perno}"/>`, testi };
}
function arte(p) {
  const G = [[100, 960], [250, 1000], [400, 950], [560, 940], [60, 1130], [1010, 1230], [190, 1130], [760, 800], [890, 740], [1030, 690], [960, 850], [1040, 560], [930, 520]], nubi = nuvola(960, 1000, 2.7, "#98C1EC") + nuvola(850, 1085, 2.7, "#E8F3FF");
  const acqua = p.fiocchi ? `<path d="${G.map(([x, y]) => `M${x} ${y}v.1`).join("")}" stroke="#FFFFFF" stroke-width="26" stroke-linecap="round" stroke-opacity=".8" fill="none"/>` : p.gocce ? `<path d="${G.map(([x, y]) => `M${x} ${y}l-30 84`).join("")}" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" stroke-opacity=".5" fill="none"/>` : "";
  if (p.sole && !p.nube) return `<circle cx="850" cy="1070" r="236" fill="${GIALLO}"/>`;
  if (p.sole) return `<circle cx="960" cy="930" r="170" fill="${GIALLO}"/>${nuvola(850, 1085, 2.7, "#E8F3FF")}${acqua}`;
  return nubi + acqua;
}
const LEGENDA = [["1", 0], ["5", 1], ["10", 2], ["20 mm", 3]];
/** Prepara una storia: sfondo, disegno, scritte grandi. */
async function storia(tipo, data, d, conDetto) {
  const luogo = P.nome(data), testi = [], quando = cap(fLungo.format(dateObj(d.data))).replace(/^./, (c) => c.toLowerCase());
  if (tipo === "carta") {
    const F = (await Promise.all(["icon-eu", "ecmwf"].map(P.pioggiaDi))).map((x) => x?.giorni?.[d.data]).find(Boolean), geo = await P.geoItalia();
    if (!F || !geo) return null;
    const K = 2.66, dy = conDetto ? 0 : -190, TX = -8, TY = 668 + dy, q = (lo, la) => { const [x, y] = P.xyItalia(lo, la); return [x * K + TX, y * K + TY]; }, [px, py] = q(data.lon, data.lat);
    const lu = window.Citta.luoghi(), C = [["roma", 1], ["milano", 0], ["napoli", 1], ["palermo", 1], ["cagliari", 0], ["bari", 0], ["catania", 0], ["firenze", 0], ["torino", 0], ["venezia", 0], ["ancona", 0]].map(([id, f]) => [lu.find((x) => x.id === id), f]).filter(([x]) => x && x.id !== data.id);
    const nm = luogo, w = nm.length * 23, dx = px + 34 + w < 1060, zona = dx ? [px - 24, py - 34, px + 40 + w, py + 34] : [px - 40 - w, py - 34, px + 24, py + 34]; let punti = "";
    for (const [x, fine] of C) { const [a, b] = q(x.lon, x.lat), n = x.nome.split("/")[0], ww = n.length * 18 + 24, z = fine ? [a - ww, b - 24, a + 10, b + 24] : [a - 10, b - 24, a + ww, b + 24]; if (z[0] < zona[2] && z[2] > zona[0] && z[1] < zona[3] && z[3] > zona[1]) continue;
      punti += `<circle cx="${f1(a)}" cy="${f1(b)}" r="8" fill="${INK}"/>`; testi.push({ x: a + (fine ? -18 : 18), y: b + 12, t: n, f: "600 34", c: INK, al: fine ? "right" : "left", alone: 8 }); }
    testi.push({ x: px + (dx ? 34 : -34), y: py + 15, t: nm, f: "700 44", c: INK, al: dx ? "left" : "right", alone: 10 });
    const ly = (conDetto ? 762 : 572); LEGENDA.forEach(([t, i]) => testi.push({ x: 700 + i * 80, y: ly + 98, t, f: "600 30", c: INK }));
    return { bg: "#0868E6", testi, titolo: `Dove ${P.nevoso(d.codice) && d.codice !== "pioggia-neve" ? "nevica" : "piove"} ${quando}`, detto: detto(d, tipo),
      svg: `${raggi(540, 1545)}<clipPath id="f"><path d="M0 ${752 + dy}L1080 ${712 + dy}V${1712 + dy}L0 ${1752 + dy}z"/></clipPath><g clip-path="url(#f)"><path d="M0 0H1080V1920H0z" fill="#C6E0FA"/><g transform="translate(${TX} ${TY}) scale(${K / 10})"><path d="${geo.terra}" fill="#FFFFFF"/>${F.map((x, i) => (x ? `<path d="${x === "*" ? "M0 0h3900v3500h-3900z" : x}" fill="${P.BLUP[i]}"/>` : "")).join("")}<path d="${geo.regioni}" fill="none" stroke="#5C86B4" stroke-opacity=".5" stroke-width="5"/><path d="${geo.terra}" fill="none" stroke="#2C5C96" stroke-width="8"/></g></g>${punti}<circle cx="${f1(px)}" cy="${f1(py)}" r="20" fill="${ROSSO}" stroke="#FFFFFF" stroke-width="7"/>
        <path d="M672 ${ly}H1080V${ly + 118}H672z" fill="#FFFFFF"/>${P.BLUP.map((c, i) => `<path d="M${700 + i * 80} ${ly + 20 + (i % 2 ? 9 : 0)}L${780 + i * 80} ${ly + 20 + (i % 2 ? 0 : 9)}V${ly + 20 + (i % 2 ? 35 : 44)}L${700 + i * 80} ${ly + 20 + (i % 2 ? 44 : 35)}z" fill="${c}"/>`).join("")}` };
  }
  if (tipo === "settimana") {
    const oggi = romeDate(), G = P.giorni(data).filter((x) => x.max != null).slice(0, 8), L0 = G[0].data === oggi && G.length > 7 ? G.slice(1) : G.slice(0, 7), natale = L0.some((x) => x.data.endsWith("12-25")), bg = natale ? "#B80F2A" : "#0868E6", su = natale ? L0.findIndex((x) => x.data.endsWith("12-25")) : -1, primo = su >= 0 ? L0[su] : L0[0];
    const V = ventaglio(L0.map((x, i) => ({ h: cap(fCorto.format(dateObj(x.data)).slice(0, 3)), h2: String(dateObj(x.data).getUTCDate()), v: gradi(x.max), v2: (x.pioggia?.p ?? 0) >= 40 && P.stato(x) === "aperto" ? `${Math.round(x.pioggia.p)}%` : "", p: P.pezzi(P.iconaGiorno(x), false), bg: i === su ? GIALLO : natale ? (i % 2 ? "#F6D9DD" : "#FFFFFF") : i % 2 ? "#C2DEFF" : "#FFFFFF" })), L0.length >= 7 ? 22.4 : 25, su, natale ? GIALLO : ROSSO, 215);
    return { bg, svg: raggi(540, 1545) + V.svg, pieghe: V.testi, testi, titolo: su >= 0 ? `${luogo}, ${fLungo.format(dateObj(primo.data))}` : `${luogo}, i prossimi giorni`, max: su >= 0 ? primo.max : null, min: su >= 0 ? primo.min : null, grande: su >= 0 ? null : luogo, detto: detto(primo, tipo) };
  }
  const L = P.fasceGiorno(d, false), p = P.pezzi(P.iconaGiorno(d), false), su = L.length ? (Math.max(...L.map((x) => x.mm)) >= 0.3 ? L.findIndex((x) => x.mm === Math.max(...L.map((y) => y.mm))) : Math.max(0, L.findIndex((x) => x.da >= P.istante(d.data, 12)))) : -1;
  const V = L.length ? ventaglio(L.map((x) => ({ h: x.h, v: x.v, p: x.p })), L.length <= 4 ? 34 : L.length <= 6 ? 24 : 19.4, su) : { svg: "", testi: [] };
  return { bg: P.cieloDi(P.iconaGiorno(d), false), svg: raggi(540, 1545) + arte(p) + V.svg, pieghe: V.testi, testi, titolo: `${luogo}, ${quando}`, max: d.max, min: d.min, detto: detto(d, tipo) };
}
const immagine = (svg, w, hh) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}">${svg}</svg>`); });
let logo = null;
const prendiLogo = () => (logo ||= new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { logo = null; ok(null); }; i.src = "logo-scuro.svg"; }));
async function disegna(cv, tipo, data, d, conDetto, post) {
  const s = await storia(tipo, data, d, conDetto); if (!s) return false;
  const [im, lg] = await Promise.all([immagine(s.svg, 1080, 1920), prendiLogo(), document.fonts.load("600 40px Archivo", "à°").catch(() => null)]);
  cv.width = 1080; cv.height = post ? 1440 : 1920;
  const g = cv.getContext("2d"), F = (peso, px, stretto) => { g.font = `${peso} ${stretto ? stretto + " " : ""}${px}px Archivo, Arial, sans-serif`; }, spazio = (v) => { if ("letterSpacing" in g) g.letterSpacing = v + "px"; };
  g.fillStyle = s.bg; g.fillRect(0, 0, 1080, 1920); g.translate(0, post ? -195 : 0); g.drawImage(im, 0, 0, 1080, 1920);
  if (lg) g.drawImage(lg, 72, 256, 396, 84);
  g.fillStyle = "#FFFFFF"; g.textBaseline = "alphabetic";
  let px = 50; F(600, px); while (g.measureText(s.titolo).width > 930 && px > 34) { px -= 2; F(600, px); } g.fillText(s.titolo, 76, 428);
  let y = 470;
  if (s.max != null) {
    const gr = conDetto ? 330 : 450; F(600, gr, "condensed"); spazio(-10); const t = gradi(s.max), base = conDetto ? 699 : 789; g.fillText(t, 70, base); const w = g.measureText(t).width; spazio(0);
    if (s.min != null) { g.globalAlpha = 0.85; F(500, 120, "semi-condensed"); g.fillText(gradi(s.min), 70 + w + 34, base + 6); g.globalAlpha = 1; }
    y = base + 68;
  } else if (s.grande) { let q = 170; F(700, q, "condensed"); while (g.measureText(s.grande).width > 930 && q > 70) { q -= 6; F(700, q, "condensed"); } g.fillText(s.grande, 72, 470 + q * 0.72); y = 470 + q * 0.72 + 60; }
  if (conDetto) { F(700, 66, "semi-condensed"); spazio(-1); const R = s.detto.split("|"), q = R.length > 2 ? 56 : 66; F(700, q, "semi-condensed"); R.forEach((t, i) => g.fillText(t, 76, y + q * 0.9 + i * q * 1.17)); spazio(0); }
  for (const t of s.testi) { const [peso, q] = t.f.split(" "); F(peso, q); g.textAlign = t.al || "left"; if (t.alone) { g.lineJoin = "round"; g.lineWidth = t.alone; g.strokeStyle = "#FFFFFF"; g.strokeText(t.t, t.x, t.y); } g.fillStyle = t.c; g.fillText(t.t, t.x, t.y); }
  g.textAlign = "center";
  for (const t of s.pieghe || []) { g.save(); g.translate(540, 1545); g.rotate((t.a * Math.PI) / 180); const [peso, q] = t.f.split(" "); let qq = +q; F(peso, qq); while (g.measureText(t.t).width > 150 && qq > 22) { qq -= 2; F(peso, qq); } g.fillStyle = t.c; g.fillText(t.t, 0, t.y - 1545); g.restore(); }
  g.textAlign = "left";
  return true;
}

// ---------- pagina ----------
const IC = { condividi: "M12 15V4M7.800 8L12 3.800L16.200 8M7 11H5.500a1.500 1.500 0 0 0-1.500 1.500v6a1.500 1.500 0 0 0 1.500 1.500h13a1.500 1.500 0 0 0 1.500-1.500v-6a1.500 1.500 0 0 0-1.500-1.500H17", salva: "M12 4V15M7.500 11L12 15.500L16.500 11M5 20H19", link: "M10 14a4 4 0 0 0 5.700 0l3.300-3.300a4 4 0 0 0-5.700-5.700L12 6.300M14 10a4 4 0 0 0-5.700 0L5 13.300A4 4 0 0 0 10.700 19L12 17.700", chiudi: "M5.500 5.500L18.500 18.500M18.500 5.500L5.500 18.500" };
const ic = (n, s, w) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" stroke-width="${w}" aria-hidden="true"><path d="${IC[n]}"/></svg>`;
const avviso = (t) => window.dispatchEvent(new CustomEvent("ventaglio:toast", { detail: t }));
const conFoglio = () => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] })); } catch (e) { return false; } };
const file = () => new File([S.blob], `ventaglio-${S.data.id.replace("/", "-")}-${S.post ? "post" : "storia"}.png`, { type: "image/png" });
const indirizzo = () => `${location.origin}${location.pathname}#citta/${S.data.id}`;
function salva() {
  if (!S.blob) return;
  const a = document.createElement("a"); a.href = URL.createObjectURL(S.blob); a.download = file().name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  avviso("Immagine salvata");
}
async function manda() {
  if (!S.blob) return;
  if (!conFoglio()) { salva(); return; }
  try { await navigator.share({ files: [file()], title: `Il meteo di ${P.nome(S.data)}`, text: `Il meteo di ${P.nome(S.data)} su Ventaglio: ${indirizzo()}` }); } catch (e) { if (e && e.name !== "AbortError") salva(); }
}
async function copia() {
  try { await navigator.clipboard.writeText(indirizzo()); avviso("Link copiato"); } catch (e) { avviso(indirizzo()); }
}
async function apri(root, data, iso) {
  window.Ventaglio.chiudi(); Object.assign(S, { root, data, k: 0, blob: null });
  const G = P.giorni(data), oggi = romeDate(), scelto = iso && G.find((d) => d.data === iso), voci = [];
  if (scelto) voci.push(["giorno", scelto]); else G.slice(0, 2).forEach((d) => voci.push(["giorno", d]));
  if (!scelto && new Date().getHours() >= 17 && voci.length > 1) S.k = 1;  // di sera interessa domani
  if (G.length >= 5) voci.push(["settimana", G[0]]);
  const conPioggia = (scelto ? [scelto] : G.slice(0, 3)).find((d) => d.data > oggi && (d.pioggia?.p ?? 0) >= 40); if (conPioggia) voci.push(["carta", conPioggia]);
  const nomi = voci.map(([t, d]) => (t === "settimana" ? "Settimana" : t === "carta" ? "Carta" : P.nomeGiorno(d.data, oggi))), foglio = conFoglio();
  root.innerHTML = `<section class="condividi"><div class="colonna"><header><h1>Condividi</h1><a class="chiudi" href="${scelto ? `#giorno/${iso}/` : "#citta/"}${esc(data.id)}" aria-label="Chiudi">${ic("chiudi", 24, 2.8)}</a></header>
    <div class="c-tela"><canvas width="1080" height="1920" role="img" aria-label="Anteprima dell’immagine"></canvas></div>
    <div class="scelte" role="group" aria-label="Che cosa condividere">${nomi.map((n, i) => `<button type="button" data-k="${i}">${esc(n)}</button>`).join("")}</div>
    <button type="button" class="interr" role="switch" aria-checked="${S.detto}">Detto o curiosità meteo<i></i></button>
    <div class="formati" role="group" aria-label="Formato"><button type="button" data-f="0">Storia</button><button type="button" data-f="1">Post</button></div>
    <button type="button" class="giallo" data-a="manda">${ic(foglio ? "condividi" : "salva", 22, 2.4)}<span></span></button><div class="altre">${foglio ? `<button type="button" data-a="salva">${ic("salva", 18, 2.6)}Salva</button>` : ""}<button type="button" data-a="copia">${ic("link", 18, 2.4)}Copia il link</button></div></div></section>`;
  const cv = root.querySelector("canvas"), aggiorna = async () => {
    const n = ++S.n; S.blob = null;
    root.querySelectorAll("[data-k]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.k === S.k)); root.querySelectorAll("[data-f]").forEach((b) => b.setAttribute("aria-pressed", !!+b.dataset.f === S.post));
    root.querySelector(".interr").setAttribute("aria-checked", S.detto); root.querySelector(".c-tela").classList.toggle("post", S.post);
    root.querySelector(".giallo span").textContent = foglio ? (S.post ? "Condividi il post" : "Condividi la storia") : "Salva l’immagine";
    const nuova = document.createElement("canvas"), [t, d] = voci[S.k]; let ok = false;
    try { ok = await disegna(nuova, t, data, d, S.detto, S.post); } catch (e) { ok = false; }
    if (n !== S.n || !cv.isConnected) return;
    if (!ok) { if (t === "carta") { avviso("La carta della pioggia non è ancora pronta"); S.k = 0; aggiorna(); } else avviso("Non riesco a creare l’immagine su questo telefono"); return; }
    cv.width = nuova.width; cv.height = nuova.height; cv.getContext("2d").drawImage(nuova, 0, 0);
    S.blob = await new Promise((si) => nuova.toBlob(si, "image/png"));  // pronta prima del tocco: iPhone vuole così
  };
  root.querySelector(".condividi").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.k) { S.k = +b.dataset.k; aggiorna(); } else if (b.dataset.f) { S.post = !!+b.dataset.f; aggiorna(); } else if (b.classList.contains("interr")) { S.detto = !S.detto; aggiorna(); } else ({ manda, salva, copia })[b.dataset.a]?.();
  });
  void lim; await aggiorna();
}
window.Condividi = { apri };
})();
