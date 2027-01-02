import { whenBuilt } from "../engine/slices.js";
import { $, T, V, fr, hash } from "../engine/boot.js";
import { HASH, S, Vox, add, hv, simT, solid } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { fiche } from "./info-sheet.js";
import { F, hot, station } from "../world/buildings.js";
import { keep } from "../world/castle.js";
import { showVeil } from "../world/chronicles-crypt.js";
import { after } from "../actors/people.js";
import { closeCard, redrawWhen, today } from "./fragment-card.js";
import { drawPanel, follow, setCap, set_panelHtml } from "../camera/views.js";
import { overflows } from "./pointing.js";
import { MSG_OF, restOf, talkHm } from "../data/replies.js";
import { pileFace } from "../data/piles.js";
import { LIVE, nameOf } from "../data/live.js";
import { SITE, siteWord } from "../../net/site.ts";
import { add as addHtml, html, put } from "../../ui/html.ts";

/* ---------- le registre du jour (the keep, at the right hand of the throne): the site's « Journal » page as an open book on a lectern ---------- */
// Source: GET /api/journal (the day's rows) and GET /api/journal/affair?day=&key= (one affair whole), read by net/site-shapes.ts. Same kinds, filters
// and sentences as Journal.tsx: the site decides what the player may see of an affair.
const LG_KIND = { // [badge, colour, filter]
  reply: ["RÉPONSE", "#ff6b78", "reply"], triage: ["TRI", "#b9b9c3", "triage"], voice: ["VOCAL", "#f5c04a", "voice"], analysis: ["ANALYSE", "#6ee7a8", "analysis"], summary: ["RÉSUMÉ", "#6ee7a8", "analysis"],
  vision: ["FICHIER", "#6ee7a8", "analysis"], reflection: ["RÉFLEXION", "#c4a0ff", "reflection"], inquiry: ["ENQUÊTE", "#c4a0ff", "reflection"], status: ["STATUT", "#c4a0ff", "reflection"], code: ["CODE", "#d08a4e", "code"],
  search: ["RECHERCHE", "#7cc4ff", "web"], page: ["PAGE LUE", "#7cc4ff", "web"], setting: ["RÉGLAGE", "#e9e9ee", "setting"], access: ["ACCÈS", "#e9e9ee", "setting"], system: ["SYSTÈME", "#b9b9c3", "system"], fragment: ["FRAGMENT", "#5ad1c9", "fragment"], order: ["ORDRE", "#e9a26b", "team"], meeting: ["RÉUNION", "#e9a26b", "team"], method: ["MÉTHODE", "#e9a26b", "team"], error: ["ERREUR", "#ff6b78", "error"],
};
const LG_TABS = [["all", "Tout"], ["reply", "Réponses"], ["triage", "Tri"], ["analysis", "Analyse"], ["fragment", "Fragments"], ["reflection", "Réflexions"], ["code", "Code"], ["web", "Web"], ["voice", "Vocal"], ["team", "Équipe"], ["setting", "Réglages"], ["system", "Système"], ["error", "Erreurs"]];
const kindOf = (k) => LG_KIND[k] ?? LG_KIND.system;
// the other ARCHIVEs' work has its filter on the days they did some
const lgTabs = () => LG_TABS.filter(([g]) => g !== "team" || LG.view.some((a) => lgIn(a, g)));
const LG_SRC = { exact: "exact", reported: "annoncé", estimated: "estimé", free: "gratuit", "token-pass": "Token Pass" };
const LG_VIA = { pass: "Token Pass", openrouter: "OpenRouter", fallback: "OpenRouter, secours" };
// the site's own formats: a cost of 0 is not written, four decimals (five under a thousandth)
const lgUsd = (n) => (!n ? "" : `${(n < 0.001 ? n.toFixed(5) : n.toFixed(4)).replace(".", ",")} $`);
const lgTok = (n) => (n < 1000 ? String(Math.round(n)) : `${(n / 1000).toFixed(1).replace(".", ",")} k`);
const lgMs = (n) => (n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(1).replace(".", ",")} s`);
export const lgS = (n) => (n > 1 ? "s" : "");
// refetched every minute, like the site's page (refetchInterval): the lines never move under the mouse in between
const LG_REFETCH = 60;
// all: the last day read; view: the one on show; word: what is said in its place while there is none
export let LG;
const book = () => LIVE.journal ?? SITE;
// one of its affairs, whole
export const lgWhole = (a) => book().affair(LG.day, a.key);
const lgSign = (a) => `${a.steps.length} ${a.costUsd} ${a.passUsd} ${a.what}`;
function lgTake(d) {
  // an affair opened then gone on: read again when it is next opened
  const was = new Map(LG.day === d.day ? LG.all.map((a) => [a.key, lgSign(a)]) : []); for (const a of d.rows) if (was.has(a.key) && was.get(a.key) !== lgSign(a)) book().affair(d.day, a.key).forget();
  LG.day = d.day; LG.all = d.rows; LG.word = "";
}
async function lgRenew() {
  const held = await book().journal.renew(); if (held.data) lgTake(held.data); else if (LG.day === null) LG.word = siteWord(held);
  if (!LG.from) { lgRefresh(); if (S.st === keep.ledger) drawPanel(); }
}

/* --- the book: against the south wall, between the bookcase and the sewers' hatch, off the letters' way --- */
// between the dais (z -32.8), the column (x 4.4) and the stair (x 8.4): 0.85 left to walk on its narrow side (you are 0.7 wide), nothing before the throne
export let LG_AT;
export const LG_PX = { W: 208, H: 128 };
let lgCvs;
let lgTex;
// the two pages: the day and its count, then the last lines as the panel lists them (hour, colour of the kind, ink)
function lgPaint() {
  const g = lgCvs.getContext("2d"), { W, H } = LG_PX, n = LG.view.length, ink = "#2b2b35"; g.fillStyle = "#f3f0e7"; g.fillRect(0, 0, W, H); g.fillStyle = "#d6cfba"; g.fillRect(W / 2 - 3, 0, 6, H); g.textBaseline = "top"; g.textAlign = "center"; g.fillStyle = "#8a1f2b"; g.font = "700 16px Silkscreen, monospace"; g.fillText(today().toUpperCase(), W / 4, 12); g.fillRect(14, 34, W / 2 - 28, 2);
  g.fillStyle = ink;
  if (LG.word) { /* not read yet: the date alone */ }
  else if (!n) { g.fillText("RIEN", W / 4, 54); g.font = "700 13px 'JetBrains Mono', monospace"; g.fillText("AUJOURD'HUI", W / 4, 78); }
  else { g.font = "700 28px 'JetBrains Mono', monospace"; g.fillText(fr(n), W / 4, 46); g.font = "700 12px Silkscreen, monospace"; g.fillText(n > 1 ? "AFFAIRES" : "AFFAIRE", W / 4, 82); }
  g.textAlign = "left"; g.font = "700 16px 'JetBrains Mono', monospace";
  for (let i = 0; i < 5; i++) { const y = 9 + i * 23, a = LG.view[i]; g.fillStyle = "#c9c1ab"; g.fillRect(W / 2 + 9, y + 18, W / 2 - 18, 1); if (!a) continue; g.fillStyle = ink; g.fillText(talkHm(a.at), W / 2 + 9, y + 1); g.fillStyle = kindOf(a.kind)[1]; g.fillRect(W / 2 + 63, y + 4, 9, 9); g.fillStyle = "#55555e"; g.fillRect(W / 2 + 76, y + 7, 7 + (hash(a.key) % 14), 3); }
  lgTex.needsUpdate = true;
}
function lgRefresh() { LG.at = simT; LG.view = LG.all.slice(); LG.v++; lgPaint(); }
// same rule as Journal.tsx (inGroup): an affair is under a filter when it, or one of its steps, is of that group
const lgIn = (a, g) => g === "all" || kindOf(a.kind)[2] === g || a.steps.some((s) => kindOf(s.kind)[2] === g);
const lgList = () => LG.view.filter((a) => lgIn(a, LG.tab));
const lgBadge = (k) => html`<span class="lg-k" data-css="background:${kindOf(k)[1]}">${kindOf(k)[0]}</span>`;
export const lgCosts = (a) => (a.passUsd ? [lgUsd(a.costUsd) || "0 $", `+ ${lgUsd(a.passUsd)} du pass`] : [lgUsd(a.costUsd)].filter(Boolean));
const lgCost = (a) => lgCosts(a).map((c, i) => html`${i ? html`<br>` : ""}${c}`);

/* --- a line opened: the whole case, on a card that turns its pages when it is too long --- */
// a text longer than a card is cut between two paragraphs, or two words: each piece can then stand on its own page
const LONG = 700;
const pieces = (text) => text.split(/\n\s*\n/).flatMap((p) => { const out = []; while (p.length > LONG) { const at = p.lastIndexOf(" ", LONG), n = at > 0 ? at : LONG; out.push(p.slice(0, n)); p = p.slice(n).trimStart(); } return [...out, p]; });
const lgSect = (s) => html`<div class="lg-s">${s.h ? html`<em>${s.h}</em>` : ""}${s.t === "list" ? html`<ul>${s.items.map((x) => html`<li>${x}</li>`)}</ul>` : html`<p>${s.text}</p>`}</div>`;
const lgCut = (s) => (s.t === "p" ? pieces(s.text).map((text, i) => ({ ...s, h: i ? "" : s.h, text })) : s.items.reduce((l, x) => { const o = l.at(-1); if (o && o.n + x.length <= LONG) { o.items.push(x); o.n += x.length; } else l.push({ ...s, h: o ? "" : s.h, items: [x], n: x.length }); return l; }, []));
const lgSects = (l) => l.flatMap(lgCut);
function lgBody(a, c) {
  const rows = [], line = (who, at, text, bot) => pieces(text).map((t, i) => (i ? html`<div class="lg-m"><i></i><div><p>${t}</p></div></div>` : html`<div class="lg-m">${pileFace({ bot, who })}<div><b>${who}</b> <time>${talkHm(at)}</time><p>${t}</p></div></div>`)), talk = c.hero?.talk;
  if (a.private) rows.push(html`<p>${a.private === "dm" ? "Message privé" : "Salon privé"} : je ne montre que l'issue. La personne et les admins voient le détail depuis leur propre journal.</p>`);
  if (talk) rows.push(...line(nameOf(talk.whoId) ?? talk.who, talk.at ?? a.at, talk.ask, false), ...(talk.sent ? line("ARCHIVE-9", a.at, talk.sent, true) : []));
  if (c.hero?.block) rows.push(...lgSects([c.hero.block]).map(lgSect));
  // a step keeps its sections under it; past a card's length they follow it, one by one
  if (c.steps.length > 1) c.steps.forEach((s, i) => { const l = lgSects(s.sections), short = l.length === s.sections.length && l.length < 4; rows.push(html`${i ? "" : html`<h4>ÉTAPES</h4>`}<div class="lg-st"><i>${i + 1}</i>${lgBadge(s.kind)}<b>${s.what || a.what}</b><span class="c">${talkHm(s.at)}${s.costUsd ? html`<br>${lgUsd(s.costUsd)}` : ""}</span>${short ? l.map(lgSect) : ""}</div>`, ...(short ? [] : l.map(lgSect))); });
  else rows.push(...lgSects(c.steps[0]?.sections ?? []).map(lgSect));
  c.calls.forEach((k, i) => rows.push(html`${i ? "" : html`<h4>APPELS ET COÛT</h4>`}<div class="lg-c"><b>${k.task}</b><span>${k.model}<br>${lgMs(k.durationMs)}${k.fallback ? `, ${k.fallback}` : ""}</span><span>${lgTok(k.inputTokens)} tokens lus<br>${lgTok(k.outputTokens)} écrits</span><span class="c">${lgUsd(k.costUsd) || (k.costUsd === null ? "?" : "0 $")}${k.passUsd !== null ? html`<br>${lgUsd(k.passUsd)} du pass` : html`<br>${LG_SRC[k.costSource] ?? "inconnu"}`}</span></div>`));
  if (c.calls.length) rows.push(html`<div class="lg-c tot"><b>Total</b><span>${c.calls.length} appel${lgS(c.calls.length)}</span><span></span><span class="c">${lgUsd(a.costUsd) || "0 $"}${a.passUsd ? html`<br>${lgUsd(a.passUsd)} du pass` : ""}</span></div>`);
  if (MSG_OF.has(a.messageId)) rows.push(html`<button class="lg-f">Suivre le message</button>`); // one that waits for the analysis, or written since you came
  return rows;
}
// a: its row; the affair itself is asked for when it is opened
export function lgCase(a, from = 0, back = []) {
  const route = lgWhole(a), held = route.read(), day = new Date(a.at).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }), rows = held.data ? lgBody(a, held.data) : [html`<p>${siteWord(held)}</p>`];
  showVeil(html`${lgBadge(a.kind)}<h2>${a.what}</h2><div class="meta"><span>${day}, ${talkHm(a.at)}</span><span>${a.source}</span></div><div class="lg-b"></div><div class="nav"><button>‹ D'avant</button><button>La suite ›</button></div>`, (el) => {
    const card = el.querySelector(".card"), box = el.querySelector(".lg-b"), nav = el.querySelector(".nav"), [prev, next] = nav.children; card.classList.add("fit", "lg-card");
    let i = from; for (; i < rows.length; i++) { const d = document.createElement("div"); put(d, rows[i]); box.append(d); if (i > from && overflows(card)) { d.remove(); break; } }
    if (!from && i >= rows.length) nav.remove();
    prev.style.visibility = from ? "" : "hidden"; next.style.visibility = i < rows.length ? "" : "hidden";
    prev.onclick = () => lgCase(a, back.at(-1), back.slice(0, -1)); next.onclick = () => lgCase(a, i, [...back, from]);
    const f = el.querySelector(".lg-f"); if (f) f.onclick = () => { closeCard(); const o = restOf(MSG_OF.get(a.messageId)); follow(o); setCap(o.userData.cap?.() ?? ""); };
  });
  if (!held.data) redrawWhen(route, () => lgCase(a, from, back));
}

export function init() {
LG = { day: null, all: [], view: [], v: 0, tab: "all", from: 0, to: 0, back: [], open: false, word: siteWord({ state: "loading" }) };
{ const d = book().journal.peek(); if (d) lgTake(d); }

/* --- the book: against the south wall, between the bookcase and the sewers' hatch, off the letters' way --- */
// between the dais (z -32.8), the column (x 4.4) and the stair (x 8.4): 0.85 left to walk on its narrow side (you are 0.7 wide), nothing before the throne
LG_AT = { x: 6.4, y: F + 1.38, z: -31.1, tilt: 0.62 };
lgCvs = document.createElement("canvas"); lgCvs.width = LG_PX.W; lgCvs.height = LG_PX.H;
lgTex = new T.CanvasTexture(lgCvs); lgTex.magFilter = lgTex.minFilter = T.NearestFilter; lgTex.generateMipmaps = false; lgTex.colorSpace = T.SRGBColorSpace;
{
  const { x, y, z, tilt } = LG_AT, v = new Vox(), wood = "#4a2f18", w2 = "#6b4527";
  v.box(x - 0.6, F, z - 0.4, 1.2, 0.14, 0.9, wood).box(x - 0.22, F + 0.14, z - 0.16, 0.44, 0.95, 0.44, w2).box(x - 0.4, F + 1.05, z - 0.3, 0.8, 0.12, 0.7, wood);
  add(v.build()); solid(x - 1.15, 0, z - 0.45, 2.3, 2, 1);
  // the desk and the book lie tilted towards whoever reads, his back to the room
  const t = new Vox(); t.box(-1.2, -0.12, -0.74, 2.4, 0.12, 1.48, w2).box(-1.2, 0, -0.8, 2.4, 0.12, 0.08, wood)
    .box(-1.1, 0, -0.68, 2.2, 0.06, 1.34, "#8a1f2b").box(-1.04, 0.06, -0.64, 1.02, 0.1, 1.26, "#d6cfba").box(0.02, 0.06, -0.64, 1.02, 0.1, 1.26, "#d6cfba").box(-0.02, 0.06, -0.64, 0.04, 0.07, 1.26, "#8a8474").box(0.5, 0.165, -0.86, 0.1, 0.02, 0.3, "#b3202f");
  const g = t.build(), page = new T.Mesh(new T.PlaneGeometry(2.08, 1.26), new T.MeshLambertMaterial({ map: lgTex, emissive: "#ffffff", emissiveMap: lgTex, emissiveIntensity: 0.3 }));
  page.rotation.set(-Math.PI / 2, 0, Math.PI); page.position.set(0, 0.168, -0.01); g.add(page);
  g.position.set(x, y, z); g.rotation.order = "YXZ"; g.rotation.set(-tilt, Math.PI, 0); add(g); // turned to whoever comes from the hall
}
lgRefresh(); whenBuilt(() => { lgPaint(); if (S.st === keep.ledger) { set_panelHtml(""); drawPanel(); } }, { also: Promise.all(["700 16px Silkscreen", "700 16px 'JetBrains Mono'"].map((f) => document.fonts.load(f))) }); // lines measured before the fonts came are measured again
// a page further than the first stays as it is: its lines would slide to the next one
after(LG.word ? 0 : LG_REFETCH, function again() { void lgRenew(); after(LG_REFETCH, again); });

/* --- its « poste »: the ledger in the panel --- */
keep.ledger = station(keep, "Le registre du jour", V(LG_AT.x, 4.9, LG_AT.z + 2.72), V(LG_AT.x, 1.6, LG_AT.z), { mark: V(LG_AT.x, 3.5, LG_AT.z), leave: () => Object.assign(LG, { open: false, tab: "all", from: 0, back: [] }) });
hot(keep.ledger, LG_AT.x - 1.2, 0.9, LG_AT.z - 0.7, 2.4, 1.3, 1.4, { quiet: true, tip: () => fiche("Le registre du jour", LG.view.length ? [`affaire${lgS(LG.view.length)} aujourd'hui`, fr(LG.view.length)] : LG.word || "Rien aujourd'hui") });
keep.ledger.sheet = () => {
  if (!LG.open) { LG.open = true; lgRefresh(); if (LG.day !== null) void lgRenew(); }
  return html`<div class="lg" data-v="${LG.v} ${LG.tab} ${LG.from} ${innerWidth} ${innerHeight}"><div class="lg-tabs">${lgTabs().map(([g, l]) => html`<button type="button" data-tab="${g}" aria-pressed="${String(LG.tab === g)}">${g === "all" ? "" : html`<i data-css="background:${Object.values(LG_KIND).find((k) => k[2] === g)[1]}"></i>`}${l} <b>${fr(LG.view.filter((a) => lgIn(a, g)).length)}</b></button>`)}</div><div class="lg-rows"></div><div class="lg-nav"></div></div>`;
};
// a page is what the panel can hold in this window: lines are added until the next one would not fit (nothing scrolls, nothing is cut)
keep.ledger.fill = (el) => {
  const box = el.querySelector(".lg-rows"), nav = el.querySelector(".lg-nav"), L = lgList();
  if (!L.length) { nav.remove(); put(box, html`<p class="lg-none">${LG.view.length ? "Rien avec ce filtre." : LG.word || "Rien aujourd'hui."}</p>`); return; }
  const say = (to) => { put(nav, html`${LG.from ? html`<button type="button" data-pg="back">Revenir</button>` : ""}<span>${fr(LG.from + 1)} à ${fr(to)} sur ${fr(L.length)}</span>${to < L.length ? html`<button type="button" data-pg="more">Afficher plus</button>` : ""}`); };
  say(LG.from + 1); let i = LG.from;
  for (; i < L.length; i++) {
    const a = L[i];
    addHtml(box, html`<button type="button" class="lg-row" data-a="${i}"><time>${talkHm(a.at)}</time>${lgBadge(a.kind)}<span class="w"><b>${a.what}</b><small>${a.source}${a.via ? ` · ${LG_VIA[a.via]}` : ""}</small></span><span class="c">${lgCost(a)}</span></button>`);
    if (i > LG.from && overflows(el)) { box.lastElementChild.remove(); break; }
  }
  LG.to = i; say(i);
};
$("#panel").addEventListener("click", (e) => {
  if (S.st !== keep.ledger) return; const t = e.target.closest("[data-tab]"), p = e.target.closest("[data-pg]"), a = e.target.closest("[data-a]");
  if (a) return lgCase(lgList()[+a.dataset.a]);
  if (t) Object.assign(LG, { tab: t.dataset.tab, from: 0, back: [] }); else if (p?.dataset.pg === "more") { LG.back.push(LG.from); LG.from = LG.to; } else if (p) LG.from = LG.back.pop() ?? 0; else return;
  snd("bookFlip2", null, 0.4); drawPanel();
});
// test hooks, with room=6&st=7: regtab=triage (a filter), regpg=N (N pages further), regcase=N (opens line N of the page) or regcase=analysis (the first of a kind, or whose line starts so: regcase=Rangement), through real button clicks;
// body[data-reg]: what the panel and the card show, and whether something overflows
if (hv("regtab") || hv("regcase") || hv("regpg") || HASH.includes("regcheck")) setTimeout(() => {
  const press = (q) => $(q)?.click(), kind = hv("regcase");
  if (hv("regtab")) press(`#panel [data-tab="${hv("regtab")}"]`); for (let i = 0; i < +(hv("regpg") ?? 0); i++) press('#panel [data-pg="more"]');
  if (kind) { if (/^\d+$/.test(kind)) press(`#panel [data-a="${LG.from + +kind}"]`); else lgCase(LG.view.find((a) => a.kind === kind || a.what.startsWith(decodeURIComponent(kind)))); }
  const c = $("#veil .card");
  document.body.dataset.reg = JSON.stringify({ lines: LG.all.length, shown: $("#panel .lg-nav")?.textContent ?? $("#panel .lg-none")?.textContent, rows: document.querySelectorAll("#panel .lg-row").length, over: overflows($("#panel")), wide: $("#panel").classList.contains("wide"), card: c ? [c.querySelector("h2")?.textContent, c.querySelectorAll(".lg-b > div").length, overflows(c)] : null });
}, 1200);
}
