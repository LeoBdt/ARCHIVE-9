/* ---------- a fiche: what a thing says about itself, in parts (the bubble, the panel of a « poste », the follow panel lay them out) ---------- */
// fiche(title, ...parts). A part is:
//   "a sentence"                              a line of text (HTML allowed)
//   [label, value] or [label, value, date]    a figure: the value stands out, the date is set apart
//   { g: [label, text, fraction, colour] }    a gauge: its name, what it says, how full (0 to 1)
//   { k: "Message", col: "#e9e9ee" }          a small word over the title, with its colour chip (a flow)
//   { n: 5 }                                  the fiche of an ARCHIVE unit: its panel shows the text first and the figures in big
//   false / null / ""                         skipped (so `cond && [...]` can be written); an array of parts is flattened
// A fiche is still a string, the old one-line HTML (<b>title</b><br>…): whatever reads a tip as text (nameOf, the tests) keeps working.
// A tip written as a plain string still shows: ficheOf() reads its <b>title</b> and its <br> lines.
export let Fiche;
export function fiche(title, ...parts) {
  const body = [], o = {};
  const take = (p) => {
    if (!p) return;
    if (Array.isArray(p)) { if (Array.isArray(p[0]) || (p[0] && typeof p[0] === "object")) return p.forEach(take); if (p.length) body.push({ row: [p[0], p[1] ?? "", p[2] ?? ""] }); return; }
    if (typeof p === "object" && !(p instanceof String)) { if (p.g) body.push({ g: p.g }); else Object.assign(o, p); return; }
    body.push({ line: String(p) });
  };
  parts.forEach(take);
  const old = [`<b>${title}</b>`, ...body.map((x) => (x.line ?? (x.g ? `<em>${x.g[0]}</em> ${x.g[1]}` : `${x.row[0]}${x.row[0] !== "" && x.row[1] !== "" ? " : " : ""}${x.row[1]}${x.row[2] ? `, ${x.row[2]}` : ""}`)))].join("<br>");
  return Object.assign(new Fiche(old), { t: title, body }, o);
}
// any tip as a fiche: a fiche as it is, an old string by its <b>title</b> (or its first line) and its <br> lines
export function ficheOf(x) {
  if (x instanceof Fiche) return x;
  const s = String(x ?? ""); if (!s) return null;
  const m = /^\s*<b>(.*?)<\/b>(?:<br>)?/.exec(s), rest = (m ? s.slice(m[0].length) : s).split("<br>").filter((l) => l.trim());
  const title = m ? m[1] : rest.shift() ?? "";
  return Object.assign(new Fiche(s), { t: title, body: rest.map((line) => ({ line })) });
}
// the same fiche under a flow's name and colour
export const ficheKind = (x, k, col) => { const f = ficheOf(x) ?? fiche(""); return Object.assign(new Fiche(String(f)), f, { k, col }); };
// a key cap (cls: rd the way out, cy what a click does, dk on a light ground, gd)
export const kc = (t, cls = "") => `<kbd class="kc${cls ? " " + cls : ""}">${t}</kbd>`;
// the parts of a fiche as HTML: figures in a table (label, value, date), sentences, gauges; `bars`: an old item's bars ([fraction, colour]) under them
export function ficheBody(f, bars = []) {
  let h = "", rows = [];
  const flush = () => { if (rows.length) h += `<table class="fr">${rows.map(([l, v, d]) => `<tr><td>${l}</td><td class="v${String(v).replace(/<[^>]+>/g, "").length > 24 ? " w" : ""}">${v}</td>${rows.some((r) => r[2]) ? `<td class="d">${d}</td>` : ""}</tr>`).join("")}</table>`; rows = []; };
  const bar = (fr, c) => `<u class="fg"><i style="width:${Math.round(Math.min(1, Math.max(0, fr)) * 100)}%;background:${c}"></i></u>`;
  for (const x of f?.body ?? []) {
    if (x.row) { rows.push(x.row); continue; }
    flush(); h += x.g ? `<div class="g"><small>${x.g[0]}</small><span>${x.g[1]}</span>${bar(x.g[2], x.g[3])}</div>` : `<p>${x.line}</p>`;
  }
  flush();
  if (!(f?.body ?? []).some((x) => x.g)) h += bars.map(([fr, c]) => bar(fr, c)).join("");
  return h;
}
// the hover bubble: the title (under its flow's name when it has one), its parts, and at the foot what a click does
export function bubbleHtml(x, verb = "") {
  const f = ficheOf(x); if (!f) return "";
  return `<div class="bh">${f.col ? `<i style="background:${f.col}"></i>` : ""}<div>${f.k ? `<small>${f.k}</small>` : ""}<b>${f.t}</b></div></div><div class="bb">${ficheBody(f)}</div>${verb ? `<div class="bf">${kc("Clic", "dk")}${verb}</div>` : ""}`;
}
// the help line at the bottom, read in parts: what stands before the first key is its title (the part after « : » said plainly),
// then one group per action: its keys (joined by « ou », « à ») and what they do
function keyGroups(html) {
  const d = document.createElement("div"); d.innerHTML = html; const nodes = [...d.childNodes], at = nodes.findIndex((n) => n.nodeName === "KBD");
  const head = document.createElement("div"); head.append(...(at < 0 ? nodes : nodes.slice(0, at)).map((n) => n.cloneNode(true)));
  if (head.childNodes.length === 1 && head.firstChild.nodeName === "SPAN" && !head.firstChild.className) head.replaceChildren(...head.firstChild.childNodes); // a caption wrapped as one
  const groups = []; let g = null;
  for (const n of at < 0 ? [] : nodes.slice(at)) {
    if (n.nodeName === "KBD") { if (!g || g.a) groups.push((g = { k: [], a: "" })); g.k.push(n.textContent); continue; }
    const t = n.nodeType === 3 ? n.textContent : n.outerHTML, w = t.trim();
    if (g && !g.a && (w === "ou" || w === "à" || w === "")) { if (w) g.k.push(w); continue; }
    if (g) g.a += t;
  }
  for (const x of groups) x.a = x.a.trim();
  const title = head.innerHTML.trim().replace(/\s*:\s*$/, ""), cut = head.textContent.indexOf(" : ");
  // the title's own « : » (outside any tag) parts its name from what it says
  const i = cut < 0 ? -1 : title.indexOf(" : ");
  return { name: i < 0 ? title : title.slice(0, i), say: i < 0 ? "" : title.slice(i + 3), groups };
}
export function keyLineHtml(html, alt) {
  const { name, say, groups } = keyGroups(html ?? "");
  if (alt) groups.push({ k: ["Alt"], a: "ce qui se clique", alt: true });
  if (!name && !groups.length) return "";
  const caps = (g, cls) => g.k.map((x) => (x === "ou" || x === "à" ? `<i>${x}</i>` : kc(x, cls))).join("");
  return (name ? `<div class="kt win"><b>${name}</b>${say ? `<span>${say}</span>` : ""}</div>` : "")
    + (groups.length ? `<div class="kr">${groups.map((g) => { const esc = g.k.includes("Échap"), cls = esc ? "rd" : g.alt ? "cy" : ""; return `<span class="${esc ? "esc" : g.alt ? "alt" : ""}"><span class="ks">${caps(g, cls)}</span>${g.a}</span>`; }).join("")}</div>` : "");
}

export function init() {
/* ---------- a fiche: what a thing says about itself, in parts (the bubble, the panel of a « poste », the follow panel lay them out) ---------- */
// fiche(title, ...parts). A part is:
//   "a sentence"                              a line of text (HTML allowed)
//   [label, value] or [label, value, date]    a figure: the value stands out, the date is set apart
//   { g: [label, text, fraction, colour] }    a gauge: its name, what it says, how full (0 to 1)
//   { k: "Message", col: "#e9e9ee" }          a small word over the title, with its colour chip (a flow)
//   { n: 5 }                                  the fiche of an ARCHIVE unit: its panel shows the text first and the figures in big
//   false / null / ""                         skipped (so `cond && [...]` can be written); an array of parts is flattened
// A fiche is still a string, the old one-line HTML (<b>title</b><br>…): whatever reads a tip as text (nameOf, the tests) keeps working.
// A tip written as a plain string still shows: ficheOf() reads its <b>title</b> and its <br> lines.
Fiche = class Fiche extends String {};
}
