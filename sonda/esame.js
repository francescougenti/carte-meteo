() => {
  const W = innerWidth, out = [], vis = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const nome = (e) => { let s = e.tagName.toLowerCase(); if (e.id) s += "#" + e.id; const c = e.getAttribute("class"); if (c) s += "." + c.trim().split(/\s+/).slice(0, 2).join("."); const p = e.parentElement; return (p && p !== document.body ? (p.getAttribute("class") || p.id || p.tagName.toLowerCase()).split(" ")[0] + " > " : "") + s; };
  const testi = [], tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const inScorr = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll)/.test(o.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  while (tw.nextNode()) {
    const n = tw.currentNode, e = n.parentElement; if (!n.data.trim() || !e || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TITLE)$/.test(e.tagName) || !vis(e) || e.closest("title,desc")) continue;
    if (/undefined|NaN|\bnull\b|\[object|Invalid Date|Infinity/.test(n.data)) out.push(["PAROLA", nome(e), n.data.trim().slice(0, 60)]);
    const r = document.createRange(); r.selectNodeContents(n); const st = getComputedStyle(e), fs = parseFloat(st.fontSize), svg = e.ownerSVGElement;
    const R = [...r.getClientRects()].filter((q) => q.width > 1 && q.height > 1); if (!R.length) continue;
    const sr = st.clipPath === "inset(50%)" || [...function* () { for (let p = e; p; p = p.parentElement) yield p; }()].some((p) => getComputedStyle(p).clipPath === "inset(50%)"); if (sr) continue;
    const alto = svg ? R[0].height / 1.2 : fs; if (alto < 11.5) out.push(["PICCOLO", nome(e), alto.toFixed(1) + "px " + n.data.trim().slice(0, 40)]);
    for (const q of R) { if ((q.left < -1 || q.right > W + 1) && !inScorr(e) && !svg) out.push(["FUORI", nome(e), `${q.left | 0}..${q.right | 0} ` + n.data.trim().slice(0, 40)]); }
    const nav = document.querySelector('#menu')?.getBoundingClientRect(), coperto = nav && !e.closest('#menu') && getComputedStyle(document.querySelector('#menu')).position === 'fixed' && R[0].bottom > nav.top && R[0].top < nav.bottom;
    if (!coperto) testi.push({ e, t: n.data.trim(), R, svg: !!svg, col: svg ? st.fill : st.color, fs: alto, fw: +st.fontWeight, op: (() => { let o = 1; for (let p = e; p; p = p.parentElement) o *= +getComputedStyle(p).opacity; return o; })() });
  }
  for (const e of document.querySelectorAll("body *")) {
    if (!vis(e) || e.ownerSVGElement) continue; const s = getComputedStyle(e);
    if (/hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && e.textContent.trim() && !e.querySelector("svg,canvas,img,.leaflet-pane") && s.clipPath !== "inset(50%)") out.push(["TAGLIATO", nome(e), `${e.scrollWidth}>${e.clientWidth} ` + e.textContent.trim().slice(0, 50)]);
  }
  // testi che si toccano tra loro
  for (let i = 0; i < testi.length; i++) for (let j = i + 1; j < testi.length; j++) {
    const a = testi[i], b = testi[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    if (a.e.closest("#menu") || b.e.closest("#menu")) continue; if (inScorr(a.e) !== inScorr(b.e)) continue;
    for (const p of a.R) for (const q of b.R) { const dx = Math.min(p.right, q.right) - Math.max(p.left, q.left), dy = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); if (dx > 3 && dy > Math.min(p.height, q.height) * 0.34) { out.push(["SOVRAPPOSTI", nome(a.e) + " / " + nome(b.e), `"${a.t.slice(0, 24)}" "${b.t.slice(0, 24)}"`]); } }
  }
  for (const e of document.querySelectorAll("a[href],button,select,input,[role=button]")) {
    if (!vis(e)) continue; const q = e.getBoundingClientRect(); if (!q.width) continue;
    const linea = e.tagName === "A" && getComputedStyle(e).display === "inline" && e.parentElement.textContent.trim().length > e.textContent.trim().length + 8;
    if (!linea && !e.closest(".leaflet-control-attribution") && (q.height < 38 || q.width < 30) && e.type !== "range") out.push(["DITO", nome(e), `${q.width | 0}x${q.height | 0} ` + (e.textContent.trim() || e.getAttribute("aria-label") || "").slice(0, 30)]);
    if (!(e.textContent.trim() || e.getAttribute("aria-label") || e.getAttribute("title") || e.labels?.length || e.querySelector("img[alt]:not([alt=''])"))) out.push(["SENZA NOME", nome(e), e.outerHTML.slice(0, 90)]);
  }
  for (const i of document.images) { if (!i.hasAttribute("alt") && !i.closest(".leaflet-container")) out.push(["ALT", nome(i), i.src.slice(-50)]); if (vis(i) && i.complete && !i.naturalWidth && i.src) out.push(["IMMAGINE", nome(i), i.src.slice(-80)]); }
  const h1 = [...document.querySelectorAll("h1")].filter(vis).length; if (h1 !== 1) out.push(["H1", "", String(h1)]);
  const ids = {}; for (const e of document.querySelectorAll("[id]")) ids[e.id] = (ids[e.id] || 0) + 1; for (const k in ids) if (ids[k] > 1) out.push(["ID DOPPIO", k, String(ids[k])]);
  if (document.documentElement.scrollWidth > W + 1) out.push(["LARGO", "", `${document.documentElement.scrollWidth}>${W}`]);
  const visti = new Set(), U = out.filter((o) => { const k = o.join("|"); if (visti.has(k)) return false; visti.add(k); return true; });
  return { out: U, testi: testi.map((t) => ({ t: t.t.slice(0, 40), n: nome(t.e), col: t.col, fs: t.fs, fw: t.fw, op: t.op, r: t.R.slice(0, 1).map((q) => [q.left + scrollX, q.top + scrollY, q.width, q.height])[0] })) };
}
