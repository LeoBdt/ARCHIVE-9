import { Html, html, markupOf, nodesOf } from "../../ui/html.ts";
import { SHOW_KEY } from "../engine/keys.js";
/* ---------- a fiche: what a thing says about itself, in parts (the bubble, the panel of a « poste », the follow panel lay them out) ---------- */
// fiche(title, ...parts). A part is:
//   "a sentence"                              a line of text (HTML allowed)
//   [label, value] or [label, value, date]    a figure: the value stands out, the date is set apart
//   { g: [label, text, fraction, colour] }    a gauge: its name, what it says, how full (0 to 1)
//   { k: "Message", col: "#e9e9ee" }          a small word over the title, with its colour chip (a flow)
//   { n: 5 }                                  the fiche of an ARCHIVE unit: its panel shows the text first and the figures in big
//   false / null / ""                         skipped (so `cond && [...]` can be written); an array of parts is flattened
// A fiche is also markup, the old one-line HTML (<b>title</b><br>…): whatever reads a tip as text (nameOf, the tests) keeps working.
// A tip written as a plain text still shows: ficheOf() takes it as a title.
export let Fiche;
export function fiche(title, ...parts) {
  const body = [], o = {};
  const take = (p) => {
    if (!p) return;
    if (Array.isArray(p)) { if (Array.isArray(p[0]) || isPart(p[0])) return p.forEach(take); if (p.length) body.push({ row: [p[0], p[1] ?? "", p[2] ?? ""] }); return; }
    if (isPart(p)) { if (p.g) body.push({ g: p.g }); else Object.assign(o, p); return; }
    body.push({ line: p });
  };
  parts.forEach(take);
  return Object.assign(new Fiche(String(html`<b>${title}</b>${body.map((x) => html`<br>${partLine(x)}`)}`)), { t: title, body }, o);
}
const isPart = (p) => !!p && typeof p === "object" && !(p instanceof Html);
// a part on one line
export const partLine = (x) => x.line ?? (x.g ? html`<em>${x.g[0]}</em> ${x.g[1]}` : html`${x.row[0]}${x.row[0] !== "" && x.row[1] !== "" ? " : " : ""}${x.row[1]}${x.row[2] ? html`, ${x.row[2]}` : ""}`);
// any tip as a fiche: a fiche as it is, a plain text as its title
export const ficheOf = (x) => (x instanceof Fiche ? x : x ? fiche(x) : null);
// the same fiche under a flow's name and colour
export const ficheKind = (x, k, col) => { const f = ficheOf(x) ?? fiche(""); return Object.assign(new Fiche(String(f)), f, { k, col }); };
// a key cap (cls: rd the way out, cy what a click does, dk on a light ground, gd)
export const kc = (t, cls = "") => html`<kbd class="kc${cls ? " " + cls : ""}" data-k="${String(t).toLowerCase()}">${t}</kbd>`;
const textLen = (v) => (v instanceof Html ? String(v).replace(/<[^>]+>/g, "").replace(/&#?\w+;/g, "x") : String(v)).length;
// the parts of a fiche as HTML: figures in a table (label, value, date), sentences, gauges; `bars`: an old item's bars ([fraction, colour]) under them
export function ficheBody(f, bars = []) {
  const h = []; let rows = [];
  const flush = () => { if (rows.length) h.push(html`<table class="fr">${rows.map(([l, v, d]) => html`<tr><td>${l}</td><td class="v${textLen(v) > 24 ? " w" : ""}">${v}</td>${rows.some((r) => r[2]) ? html`<td class="d">${d}</td>` : ""}</tr>`)}</table>`); rows = []; };
  const bar = (fr, c) => html`<u class="fg"><i data-css="width:${Math.round(Math.min(1, Math.max(0, fr)) * 100)}%;background:${c}"></i></u>`;
  for (const x of f?.body ?? []) {
    if (x.row) { rows.push(x.row); continue; }
    flush(); h.push(x.g ? html`<div class="g"><small>${x.g[0]}</small><span>${x.g[1]}</span>${bar(x.g[2], x.g[3])}</div>` : html`<p>${x.line}</p>`);
  }
  flush();
  if (!(f?.body ?? []).some((x) => x.g)) h.push(bars.map(([fr, c]) => bar(fr, c)));
  return html`${h}`;
}
// the hover bubble: the title (under its flow's name when it has one), its parts, and at the foot what a click does
export function bubbleHtml(x, verb = "") {
  const f = ficheOf(x); if (!f) return "";
  return html`<div class="bh">${f.col ? html`<i data-css="background:${f.col}"></i>` : ""}<div>${f.k ? html`<small>${f.k}</small>` : ""}<b>${f.t}</b></div></div><div class="bb">${ficheBody(f)}</div>${verb ? html`<div class="bf">${kc("Clic", "dk")}${verb}</div>` : ""}`;
}
// the help line at the bottom, read in parts: what stands before the first key is its title (the part after « : » said plainly),
// then one group per action: its keys (joined by « ou », « à ») and what they do
function keyGroups(line) {
  const nodes = [...nodesOf(line).childNodes], at = nodes.findIndex((n) => n.nodeName === "KBD"); let head = at < 0 ? nodes : nodes.slice(0, at);
  if (head.length === 1 && head[0].nodeName === "SPAN" && !head[0].className) head = [...head[0].childNodes]; // a caption wrapped as one
  const groups = []; let g = null;
  for (const n of at < 0 ? [] : nodes.slice(at)) {
    if (n.nodeName === "KBD") { if (!g || g.a.length) groups.push((g = { k: [], a: [], go: n.classList.contains("go"), sec: n.classList.contains("sec") })); g.k.push(n.textContent); continue; }
    const w = n.nodeType === 3 ? n.data.trim() : null;
    if (g && !g.a.length && (w === "ou" || w === "à" || w === "")) { if (w) g.k.push(w); continue; }
    if (g) g.a.push(n);
  }
  for (const x of groups) x.a = trimmed(x.a);
  // the title's own « : » (outside any tag) parts its name from what it says
  const end = head.at(-1); if (end?.nodeType === 3) end.data = end.data.replace(/\s*:?\s*$/, "");
  const i = head.findIndex((n) => n.nodeType === 3 && n.data.includes(" : ")); let say = [];
  if (i >= 0) { const rest = head[i].splitText(head[i].data.indexOf(" : ")); rest.data = rest.data.slice(3); say = [rest, ...head.slice(i + 1)]; head = head.slice(0, i + 1); }
  return { name: trimmed(head), say: say.length ? markupOf(say) : "", groups };
}
// some nodes as markup, without the spaces around them
function trimmed(l) {
  if (l[0]?.nodeType === 3) l[0].data = l[0].data.trimStart(); const end = l.at(-1); if (end?.nodeType === 3) end.data = end.data.trimEnd();
  return l.some((n) => n.nodeType !== 3 || n.data) ? markupOf(l) : "";
}
/** What a key does right here, right now (a door, a seat, the shop): green, over the keys that are always there, wherever it is said.
    Gold is for what reveals a secret, and nothing else. */
export const hereKey = (key, text, secret = false) => html`<kbd class="go ${secret ? "sec" : ""}">${key}</kbd> ${text}`;
export const hereHtml = (key, text, secret = false) => html`<kbd class="u2k ${secret ? "gd" : "gn"}">${key}</kbd><span>${text}</span>`;
export function keyLineHtml(line, alt) {
  const { name, say, groups } = keyGroups(line);
  if (alt) groups.push({ k: [SHOW_KEY.toUpperCase()], a: "ce qui se clique" });
  if (!name && !groups.length) return "";
  const now = groups.filter((g) => g.go), rest = groups.filter((g) => !g.go);
  const caps = (g, cls) => g.k.map((x) => (x === "ou" || x === "à" ? html`<i>${x}</i>` : kc(x, cls)));
  return html`${[name ? html`<div class="kt win"><b>${name}</b>${say ? html`<span>${say}</span>` : ""}</div>` : "",
    now.map((g) => html`<div class="goact ${g.sec ? "sec" : ""}">${hereHtml(g.k[0], g.a, g.sec)}</div>`),
    rest.length ? html`<div class="kr">${rest.map((g) => { const esc = g.k.includes("Échap"); return html`<span class="${esc ? "esc" : ""}"><span class="ks">${caps(g, esc ? "rd" : "")}</span>${g.a}</span>`; })}</div>` : ""]}`;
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
// A fiche is also markup, the old one-line HTML (<b>title</b><br>…): whatever reads a tip as text (nameOf, the tests) keeps working.
// A tip written as a plain text still shows: ficheOf() takes it as a title.
Fiche = class Fiche extends Html {};
}
