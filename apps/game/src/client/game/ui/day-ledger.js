import { $, T, V, fr, hash, pick, rng, short } from "../engine/boot.js";
import { BOTS, DEC, DRAWERS, FILES, OUT, PASS_CALLS, REMOVED, SEEN, TASKS, TIDY, TOOLS, VOICE } from "../data/server-data.js";
import { HASH, S, Vox, add, hv, simT, solid } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { fiche } from "./info-sheet.js";
import { F, buildings, hot, station } from "../world/buildings.js";
import { archives, keep } from "../world/castle.js";
import { MEMBERS } from "../actors/member-looks.js";
import { BUDGETS, CHAINS, TPASS, routeLabel } from "../world/engine-room.js";
import { showVeil } from "../world/chronicles-crypt.js";
import { after } from "../actors/people.js";
import { salons } from "../data/flows.js";
import { madeUpFragment } from "../data/made-up-fragments.js";
import { closeCard, today } from "./fragment-card.js";
import { drawPanel, follow, setCap, set_panelHtml } from "../camera/views.js";
import { overflows } from "./pointing.js";
import { MSGS, restOf, talkHm } from "../data/replies.js";
import { pileFace } from "../data/piles.js";
import { K_ESPRIT } from "../world/keep-rooms.js";
import { add as addHtml, html, put } from "../../ui/html.ts";

/* ---------- le registre du jour (the keep, at the right hand of the throne): the site's « Journal » page as an open book on a lectern ---------- */
// Source: GET /api/journal (JournalRow[] of a day) and GET /api/journal/affair?day=&key= (one JournalAffair whole), apps/web/src/client/journal-types.ts.
// An affair here has the same fields: { key, at, kind, what, source, costUsd, passUsd, via, private, steps, hero, calls }. Same kinds, filters and
// sentences as Journal.tsx and server/journal.ts. Embeddings are left out, as the site does.
// One affair per decision of the day (DEC), so the book and the piles count the same; the paid calls of a task add up to its column (TASKS),
// the calls of the pass to PASS_CALLS and to its open window (TPASS).
const LG_KIND = { // [badge, colour, filter]
  reply: ["RÉPONSE", "#ff6b78", "reply"], triage: ["TRI", "#b9b9c3", "triage"], voice: ["VOCAL", "#f5c04a", "voice"], analysis: ["ANALYSE", "#6ee7a8", "analysis"], summary: ["RÉSUMÉ", "#6ee7a8", "analysis"],
  vision: ["FICHIER", "#6ee7a8", "analysis"], reflection: ["RÉFLEXION", "#c4a0ff", "reflection"], inquiry: ["ENQUÊTE", "#c4a0ff", "reflection"], status: ["STATUT", "#c4a0ff", "reflection"], code: ["CODE", "#d08a4e", "code"],
  search: ["RECHERCHE", "#7cc4ff", "web"], page: ["PAGE LUE", "#7cc4ff", "web"], setting: ["RÉGLAGE", "#e9e9ee", "setting"], access: ["ACCÈS", "#e9e9ee", "setting"], system: ["SYSTÈME", "#b9b9c3", "system"], fragment: ["FRAGMENT", "#5ad1c9", "fragment"], error: ["ERREUR", "#ff6b78", "error"],
};
const LG_TABS = [["all", "Tout"], ["reply", "Réponses"], ["triage", "Tri"], ["analysis", "Analyse"], ["fragment", "Fragments"], ["reflection", "Réflexions"], ["code", "Code"], ["web", "Web"], ["voice", "Vocal"], ["setting", "Réglages"], ["system", "Système"], ["error", "Erreurs"]];
const LG_TASK = { triage: "tri", reply: "réponse", analysis: "analyse", reflection: "réflexion", vision: "vision", voice: "voix", web: "web" };
const LG_SRC = { reported: "annoncé", estimated: "estimé", "token-pass": "Token Pass" };
const LG_VIA = { pass: "Token Pass", openrouter: "OpenRouter", fallback: "OpenRouter, secours" };
// the site's own formats: a cost of 0 is not written, four decimals (five under a thousandth)
const lgUsd = (n) => (!n ? "" : `${(n < 0.001 ? n.toFixed(5) : n.toFixed(4)).replace(".", ",")} $`);
const lgTok = (n) => (n < 1000 ? String(Math.round(n)) : `${(n / 1000).toFixed(1).replace(".", ",")} k`);
const lgMs = (n) => (n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(1).replace(".", ",")} s`);
export const lgS = (n) => (n > 1 ? "s" : "");
// refetched every minute, like the site's page (refetchInterval): the lines never move under the mouse in between
const LG_REFETCH = 60;
export let LG;

/* --- the calls and the affairs --- */
// a model call (ai_usage). Tokens are made up in the range of each task: [in, in, out, out, ms, ms]
const LG_SIZE = { triage: [900, 1500, 40, 90, 350, 700], reply: [9000, 16000, 80, 420, 1800, 6000], analysis: [4000, 9000, 600, 1800, 9000, 24000], vision: [1200, 2600, 90, 180, 1500, 3200], reflection: [16000, 22000, 1500, 2600, 20000, 40000] };
export function lgCall(task, cost, link = null, detail = "", r = Math.random) {
  const z = LG_SIZE[task], in_ = (i) => Math.round(z[i] + r() * (z[i + 1] - z[i]));
  const pass = !!link?.pass, rest = /pass/.test(link?.reason ?? "");
  return { task: LG_TASK[task] + (detail ? ` : ${detail}` : ""), id: task, model: link?.label ?? routeLabel(CHAINS[task][0]), inputTokens: in_(0), outputTokens: in_(2), durationMs: in_(4), costUsd: pass ? 0 : cost, costSource: pass ? "token-pass" : link?.free ? "free" : "reported", passUsd: pass ? link.debit : null, fallback: rest ? "secours" : null };
}
export const lgStep = (kind, at, what, call = null, sections = []) => ({ kind, at, what, costUsd: call?.costUsd ?? 0, model: call?.model ?? null, durationMs: call?.durationMs ?? null, sections });
export function lgAffair(a) {
  const main = a.calls.findLast((c) => c.id !== "triage" && c.id !== "web") ?? a.calls.at(-1);
  a.key = "run:" + ++LG.n; a.private ??= null; a.msg ??= null; a.hero ??= null;
  a.sum = () => { a.costUsd = a.calls.reduce((s, c) => s + (c.costUsd ?? 0), 0); a.passUsd = a.calls.reduce((s, c) => s + (c.passUsd ?? 0), 0); };
  a.via = !main || main.id === "web" ? null : main.passUsd !== null ? "pass" : main.fallback ? "fallback" : main.model.includes("OpenRouter") ? "openrouter" : null;
  a.sum(); return a;
}
// a decision and what came of it (server/journal.ts: outcomeWhat, privateStub)
function lgDecision({ at, who, b, out, reason, tri: t, reply = null, msg = null, interest, tools = [], webs = [] }) {
  const calls = [t, ...webs.map((w) => w.call), reply].filter(Boolean), kind = out === "ignored" ? "triage" : "reply";
  if (!b.c) return lgAffair({ at, kind, private: "channel", what: { ignored: "Message trié", silent: "Resté silencieux" }[out] ?? "Réponse envoyée dans un salon privé", source: "Salon privé", steps: [lgStep("reply", at, "")], calls });
  const place = short(b.c.name), what = { ignored: `${who} : pas pour moi, intérêt ${interest}/10`, silent: `Resté silencieux avec ${who}`, replied: `Répondu à ${who}${reply?.fallback ? ", par le secours" : ""}`, reacted: `Réagi au message de ${who}` }[out];
  const steps = [lgStep("triage", at, `${/lui parle$|^mention|^réponse à/.test(reason) && out === "replied" ? "Adressé" : "Pas adressé"}, intérêt ${interest}/10`, t, [{ t: "p", h: "Raison", text: reason }]), ...webs.map((w) => lgStep("search", at, w.what))];
  if (out !== "ignored") steps.push(lgStep("reply", at, out === "replied" ? `Envoyé dans ${place}` : what, reply, [...(tools.length ? [{ t: "list", h: "Outils", items: tools }] : []), ...(out !== "replied" ? [{ t: "p", h: "Raison", text: reason }] : [])]));
  return lgAffair({ at, kind, what, source: `${place} · ${who}`, steps, calls, msg });
}
const lgFrag = (at, ref, name, text, drawer, conf) => lgStep("fragment", at, `#${ref} ajouté au dossier de ${name}`, null, [...(text ? [{ t: "p", h: "Le fragment", text }] : []), { t: "list", h: "Tiroir", items: [conf ? `${drawer}, fiabilité ${conf} %` : drawer] }]);
const lgPiece = (at, n, call) => lgStep("analysis", at, `Analyse de ${n} message${lgS(n)}`, call);
function lgAnalysis(at, pieces, frags) {
  const a = { at, kind: "analysis", calls: pieces.map((p) => p[1]), steps: [...pieces.map(([n, c]) => lgPiece(at, n, c)), ...frags], read: pieces.reduce((s, p) => s + p[0], 0), pieces: pieces.length, people: new Set() };
  a.say = () => { const n = a.steps.filter((s) => s.kind === "fragment").length, p = [...a.people]; a.what = `Analyse de ${a.read} message${lgS(a.read)}${a.pieces > 1 ? ` en ${a.pieces} morceaux` : ""}${n ? ` : ${n} fragment${lgS(n)} gardé${lgS(n)}` : ""}`; a.source = `Analyse${p.length ? ` · ${p.slice(0, 3).join(", ")}${p.length > 3 ? ` et ${p.length - 3} autres` : ""}` : ""}`; };
  a.say(); return a;
}
const lgTidyOf = (name, at, ops, call) => lgAffair({ at, kind: "fragment", what: `Rangement : ${name}`, source: "Rangement", calls: call ? [call] : [], steps: [...(call ? [lgStep("fragment", at, "Rangement", call)] : []), lgStep("fragment", at, "Ce que j'ai fait", null, [{ t: "list", h: "Ce que j'ai fait", items: ops }])] });
const lgSummary = (name, at, call) => lgAffair({ at, kind: "summary", what: `Résumé du dossier de ${name} refait`, source: `Dossier de ${name}`, calls: call ? [call] : [], steps: [lgStep("summary", at, `Résumé du dossier de ${name} refait`, call)] });
function lgReflection(h, call, at = Date.parse(h.createdAt)) {
  const evening = h.source === "reflection", what = `Réflexion ${evening ? "du soir" : h.source === "midday" ? "de midi" : "du réveil"} : ${h.label > 0.5 ? `v${String(h.label - 0.5).replace(".", ",")} → ` : ""}v${String(h.label).replace(".", ",")}`;
  return lgAffair({ at, kind: "reflection", what, source: evening ? "Tâche du soir" : h.source === "midday" ? "Tâche de midi" : "Réveil", steps: [lgStep("reflection", at, what, call)], calls: [call], hero: h.state.notes ? ["Carnet du jour", h.state.notes] : null });
}

/* --- what the flows add while you play (called from 55-flows.js) --- */
export const lgAdd = (a) => { if (LG.forced === null) LG.all.unshift(a); return a; };
export function ledDecision(L, out, reason, reply = null) {
  const u = L.userData, lo = { ignored: 0, silent: 4, replied: 7, reacted: 5 }[out];
  // the tools and searches played since the last answer belong to this one
  const mine = out === "replied" && u.b.c, tools = mine ? LG.tools.splice(0) : [], webs = mine ? Array.from({ length: LG.webs }, () => ({ what: "Recherche sur le web", call: null })) : []; if (mine) LG.webs = 0;
  lgAdd(lgDecision({ at: Date.now(), who: u.who, b: u.b, out, reason, tri: u.triCall, reply, msg: u.msg ?? null, interest: lo + Math.floor(Math.random() * 3), tools, webs }));
}
export const ledTool = (tool, detail) => (tool === "searchWeb" ? LG.webs++ : LG.tools.push(`${tool} : ${detail}`));
// a pass of the analysis: one affair, a step per packet, its fragments as they are carried
export function ledPacket(a, convs, cost, link) {
  const n = convs.reduce((s, c) => s + c.n, 0), call = lgCall("analysis", cost, link, `${n} message${lgS(n)}`);
  if (!a) a = lgAdd(lgAffair(lgAnalysis(Date.now(), [[n, call]], []))); else { a.calls.push(call); a.steps.push(lgPiece(Date.now(), n, call)); a.read += n; a.pieces++; a.sum(); a.say(); }
  for (const c of convs) c.led = a; return a;
}
export function ledFragment(cv, ref, dr, name) { const a = cv.led; if (!a) return; a.steps.push(lgFrag(Date.now(), ref, name, null, DRAWERS[dr][0])); a.people.add(name); a.say(); }
export const ledTidy = (name, op) => lgAdd(lgTidyOf(name, Date.now(), [op], null));
export const ledSummary = (name) => lgAdd(lgSummary(name, Date.now(), null));
export const ledReflection = (cost, link) => lgAdd(lgReflection(K_ESPRIT.history[0], lgCall("reflection", cost, link, K_ESPRIT.history[0].source === "reflection" ? "evening" : "midday")));
export const ledVoice = (who) => lgAdd(lgAffair({ at: Date.now(), kind: "voice", what: `Accueil de ${who}`, source: VOICE[0]?.[0] ?? "Vocal", steps: [lgStep("voice", Date.now(), `Accueil de ${who}`)], calls: [] }));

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
  if (!n) { g.fillText("RIEN", W / 4, 54); g.font = "700 13px 'JetBrains Mono', monospace"; g.fillText("AUJOURD'HUI", W / 4, 78); }
  else { g.font = "700 28px 'JetBrains Mono', monospace"; g.fillText(fr(n), W / 4, 46); g.font = "700 12px Silkscreen, monospace"; g.fillText(n > 1 ? "AFFAIRES" : "AFFAIRE", W / 4, 82); }
  g.textAlign = "left"; g.font = "700 16px 'JetBrains Mono', monospace";
  for (let i = 0; i < 5; i++) { const y = 9 + i * 23, a = LG.view[i]; g.fillStyle = "#c9c1ab"; g.fillRect(W / 2 + 9, y + 18, W / 2 - 18, 1); if (!a) continue; g.fillStyle = ink; g.fillText(talkHm(a.at), W / 2 + 9, y + 1); g.fillStyle = LG_KIND[a.kind][1]; g.fillRect(W / 2 + 63, y + 4, 9, 9); g.fillStyle = "#55555e"; g.fillRect(W / 2 + 76, y + 7, 7 + (hash(a.key) % 14), 3); }
  lgTex.needsUpdate = true;
}
function lgRefresh() { LG.at = simT; LG.view = LG.all.slice(); LG.v++; lgPaint(); }
// same rule as Journal.tsx (inGroup): an affair is under a filter when it, or one of its steps, is of that group
const lgIn = (a, g) => g === "all" || LG_KIND[a.kind][2] === g || a.steps.some((s) => LG_KIND[s.kind][2] === g);
const lgList = () => LG.view.filter((a) => lgIn(a, LG.tab));
const lgBadge = (k) => html`<span class="lg-k" data-css="background:${LG_KIND[k][1]}">${LG_KIND[k][0]}</span>`;
export const lgCosts = (a) => (a.passUsd ? [lgUsd(a.costUsd) || "0 $", `+ ${lgUsd(a.passUsd)} du pass`] : [lgUsd(a.costUsd)].filter(Boolean));
const lgCost = (a) => lgCosts(a).map((c, i) => html`${i ? html`<br>` : ""}${c}`);

/* --- a line opened: the whole case, on a card that turns its pages when it is too long --- */
const lgSect = (s) => html`<div class="lg-s"><em>${s.h}</em>${s.t === "list" ? html`<ul>${s.items.map((x) => html`<li>${x}</li>`)}</ul>` : html`<p>${s.text}</p>`}</div>`;
function lgBody(a) {
  const rows = [], sent = a.msg?.kids.find((k) => k.bot), line = (who, at, text, bot) => html`<div class="lg-m">${pileFace({ bot, who })}<div><b>${who}</b> <time>${talkHm(at)}</time><p>${text}</p></div></div>`;
  if (a.private) rows.push(html`<p>Salon privé : je ne montre que l'issue. La personne et les admins voient le détail depuis leur propre journal.</p>`);
  if (a.msg?.text) rows.push(html`${line(a.msg.who, a.msg.at, a.msg.text, false)}${sent?.text ? line("ARCHIVE-9", sent.at, sent.text, true) : ""}`);
  if (a.hero) rows.push(lgSect({ h: a.hero[0], t: "p", text: a.hero[1] }));
  if (a.steps.length > 1) a.steps.forEach((s, i) => rows.push(html`${i ? "" : html`<h4>ÉTAPES</h4>`}<div class="lg-st"><i>${i + 1}</i>${lgBadge(s.kind)}<b>${s.what || a.what}</b><span class="c">${talkHm(s.at)}${s.costUsd ? html`<br>${lgUsd(s.costUsd)}` : ""}</span>${s.sections.map(lgSect)}</div>`));
  else (a.steps[0]?.sections ?? []).forEach((s) => rows.push(lgSect(s)));
  a.calls.forEach((c, i) => rows.push(html`${i ? "" : html`<h4>APPELS ET COÛT</h4>`}<div class="lg-c"><b>${c.task}</b><span>${c.model}<br>${lgMs(c.durationMs)}${c.fallback ? `, ${c.fallback}` : ""}</span><span>${lgTok(c.inputTokens)} tokens lus<br>${lgTok(c.outputTokens)} écrits</span><span class="c">${lgUsd(c.costUsd) || "0 $"}${c.passUsd !== null ? html`<br>${lgUsd(c.passUsd)} du pass` : html`<br>${LG_SRC[c.costSource] ?? "gratuit"}`}</span></div>`));
  if (a.calls.length) rows.push(html`<div class="lg-c tot"><b>Total</b><span>${a.calls.length} appel${lgS(a.calls.length)}</span><span></span><span class="c">${lgUsd(a.costUsd) || "0 $"}${a.passUsd ? html`<br>${lgUsd(a.passUsd)} du pass` : ""}</span></div>`);
  if (a.msg) rows.push(html`<button class="lg-f">Suivre le message</button>`);
  return rows;
}
export function lgCase(a, from = 0, back = []) {
  const day = new Date(a.at).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }), rows = lgBody(a);
  showVeil(html`${lgBadge(a.kind)}<h2>${a.what}</h2><div class="meta"><span>${day}, ${talkHm(a.at)}</span><span>${a.source}</span></div><div class="lg-b"></div><div class="nav"><button>‹ D'avant</button><button>La suite ›</button></div>`, (el) => {
    const card = el.querySelector(".card"), box = el.querySelector(".lg-b"), nav = el.querySelector(".nav"), [prev, next] = nav.children; card.classList.add("fit", "lg-card");
    let i = from; for (; i < rows.length; i++) { const d = document.createElement("div"); put(d, rows[i]); box.append(d); if (i > from && overflows(card)) { d.remove(); break; } }
    if (!from && i >= rows.length) nav.remove();
    prev.style.visibility = from ? "" : "hidden"; next.style.visibility = i < rows.length ? "" : "hidden";
    prev.onclick = () => lgCase(a, back.at(-1), back.slice(0, -1)); next.onclick = () => lgCase(a, i, [...back, from]);
    const f = el.querySelector(".lg-f"); if (f) f.onclick = () => { closeCard(); const o = restOf(a.msg); follow(o); setCap(o.userData.cap?.() ?? ""); };
  });
}

export function init() {
LG = { all: [], view: [], v: 0, tab: "all", from: 0, to: 0, back: [], open: false, n: 0, forced: hv("reg") === null ? null : +hv("reg"), tools: [], webs: 0 };

/* --- the day before the game opened, from what the world already holds --- */
{
  const r = rng(2112), now = Date.now(), hm0 = new Date(now).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).split(":").map(Number), day = (hm0[0] * 60 + hm0[1]) * 60000, t0 = now - day;
  // few people at night, more in the evening
  const busy = (t) => { const h = ((t - t0) / 3600e3) % 24; return h < 2 ? 0.5 : h < 8 ? 0.08 : h < 17 ? 0.6 : 1; };
  const someTime = (end) => { for (let i = 0; i < 60; i++) { const t = t0 + r() * Math.max(1, end - t0); if (r() < busy(t)) return t; } return end; };
  const C = (task, detail) => lgCall(task, 0, null, detail, r), left = { ...DEC }, out = [], open = salons(), people = (b) => (b.guests ?? []).filter((n) => !BOTS.has(n));
  const decide_ = (o, at, who, b, msg = null) => { left[o]--; const lo = { ignored: 0, silent: 4, replied: 7, reacted: 5 }[o]; return { at, who, b, out: o, msg, reason: pick(OUT[o].reasons, r), tri: C("triage"), reply: o === "ignored" ? null : C("reply"), interest: lo + Math.floor(r() * 3), tools: [], webs: [] }; };
  // the messages the salons still show: same decision as when you follow them (67-replies.js restOf)
  for (const m of MSGS) { if (m.bot || m.at < t0) continue; m.dec ??= m.b.c.cat === "AGENTS" ? "ignored" : pick(["ignored", "ignored", "ignored", "silent", "reacted"], r); if (left[m.dec] > 0) out.push(decide_(m.dec, m.at, m.who, m.b, m)); }
  const first = Math.max(t0, Math.min(now, ...out.map((d) => d.at))), privs = buildings.filter((x) => x.kind === "private"), names = [...new Set(open.flatMap(people))];
  // nobody at a table right now: anyone of the server
  if (!names.length) names.push(...MEMBERS.filter((m) => !m.bot).map((m) => m.name)); if (!names.length) names.push("quelqu'un");
  const weigh = open.map((b) => [b, b.c.n]), total = weigh.reduce((s, w) => s + w[1], 0);
  for (const o of Object.keys(OUT)) while (left[o] > 0 && (open.length || privs.length)) {
    if (privs.length && (r() < 0.08 || !open.length)) { out.push(decide_(o, someTime(first), null, pick(privs, r))); continue; }
    let x = r() * total, b = open[0]; for (const [k, w] of weigh) if ((x -= w) <= 0) { b = k; break; }
    out.push(decide_(o, someTime(first), pick(people(b).length ? people(b) : names, r), b));
  }
  // the tools of the day (TOOLS), spread over the answers; reactions are decisions of their own
  const answered = out.filter((d) => d.out === "replied" && d.b.c), used = (n, f) => { for (let i = 0; i < n && answered.length; i++) f(pick(answered, r), i); };
  for (const [tool, n] of TOOLS) {
    if (tool === "addReaction") continue;
    if (tool === "searchWeb") { used(n, (d) => d.webs.push({ what: "Recherche sur le web", call: { task: "web", id: "web", model: "search · tavily", inputTokens: 0, outputTokens: 0, durationMs: 700 + r() * 900, costUsd: BUDGETS.find((x) => x.key === "web").spent / n, costSource: "estimated", passUsd: null, fallback: null } })); continue; }
    used(n, (d, i) => d.tools.push(tool === "makeFile" ? `${tool} : ${FILES[i % FILES.length]}` : tool));
  }
  // the background tasks: passes of analysis, summaries, the tidy, images, reflections
  const bg = [], frags = archives.shelves.filter((s) => s.ds.items.length > 3);
  for (let i = 0; i < 6; i++) {
    const at = t0 + day * ((i + 0.7) / 6.6), n = [38, 64, 27, 81, 45, 52][i], pieces = n > 60 ? [[Math.ceil(n / 2), C("analysis", `${Math.ceil(n / 2)} messages`)], [Math.floor(n / 2), C("analysis", `${Math.floor(n / 2)} messages`)]] : [[n, C("analysis", `${n} messages`)]];
    const a = lgAnalysis(at, pieces, []);
    for (let k = 0; k < Math.round(n / 10) && frags.length; k++) { const s = frags[(i * 7 + k * 3) % frags.length], j = s.ds.items.length - 1 - ((i + k) % 3), dr = s.ds.items[j], f = madeUpFragment(s.ds.name, j, dr, []); if (a.steps.some((x) => x.what.includes(f.ref))) continue; a.steps.push(lgFrag(at + 20000, f.ref, s.ds.name, f.text, DRAWERS[dr][0], f.conf * 20)); a.people.add(s.ds.name); }
    a.say(); bg.push([a.calls, () => lgAffair(a)]);
  }
  ["Lou", "Théo"].forEach((n, i) => { const c = C("analysis", `dossier ${n}`), at = t0 + day * (0.35 + i * 0.4); bg.push([[c], () => lgSummary(n, at, c)]); });
  {
    const S_ = (n) => archives.shelves.find((s) => s.ds.name === n), who = ["Nico", "Malik", "Inès"].filter((n) => S_(n)?.ds.items.length), ops = who.map(() => []), ref = (n, k) => { const s = S_(n), j = k % s.ds.items.length; return madeUpFragment(s.ds.name, j, s.ds.items[j], []); }, D_ = (i) => DRAWERS[i % Math.min(7, DRAWERS.length)][0]; let k = 0; // sample names: nothing to tell without them
    const one = (f) => { if (!who.length) return; const i = k++ % who.length; ops[i].push(f(who[i], ref(who[i], k), i)); };
    for (let i = 0; i < TIDY.move; i++) one((n, f, j) => `#${f.ref} déplacé de ${D_(i + j)} vers ${D_(i + j + 2)}`);
    for (let i = 0; i < TIDY.merge; i++) one((n, f) => `#${ref(n, k + 9).ref} fusionné dans #${f.ref} : « ${f.text} »`);
    for (let i = 0; i < TIDY.delete; i++) one((n, f) => `#${(REMOVED.at(-1 - i) ?? [f.ref])[0]} retiré : « ${f.text} »`);
    who.forEach((n, i) => { const c = C("analysis", `rangement ${n}`), at = t0 + day * 0.9 + i * 40000; bg.push([[c], () => lgTidyOf(n, at, ops[i], c)]); });
    // the site's summary of the evening: one line for all its dossiers, its cost is theirs (tidyWords)
    if (who.length) bg.push([[], () => { const at = t0 + day * 0.9 + 80001, L = bg.flatMap(([cs]) => cs).filter((c) => c.task.includes("rangement")), a = lgAffair({ at, kind: "fragment", what: `Bilan du rangement : ${who.length} dossiers, ${TIDY.merge + TIDY.delete} fragments en moins, ${TIDY.move} changés de tiroir`, source: "Rangement", calls: [], steps: who.map((n, i) => lgStep("fragment", t0 + day * 0.9 + i * 40000, `Rangement : ${n}`, L[i], [])) }); a.costUsd = L.reduce((x, c) => x + c.costUsd, 0); return a; }]);
  }
  for (let i = 0; i < SEEN.images; i++) { const c = C("vision", "image png"), at = someTime(now); bg.push([[c], () => lgAffair({ at, kind: "vision", what: "Image regardée : png", source: "Fichiers et images", steps: [lgStep("vision", at, "Image regardée : png", c)], calls: [c] })]); }
  // his versions of the day (79-keep-rooms.js); none yet today: the last one, at the start of the day
  { const H = K_ESPRIT.history, mine = H.filter((h) => Date.parse(h.createdAt) >= t0 && Date.parse(h.createdAt) <= now); for (const h of mine.length ? mine : H.slice(0, 1)) { const c = C("reflection", h.source === "reflection" ? "evening" : "midday"), at = Math.max(t0 + 1, Date.parse(h.createdAt)); bg.push([[c], () => lgReflection(h, c, at)]); } }
  // who paid: the last calls went through the pass (PASS_CALLS of them), the ones before through OpenRouter; every column that has gold keeps at least one paid call
  const at_ = new Map(); out.forEach((d) => d.reply && at_.set(d.reply, d.at)); bg.forEach(([cs], i) => cs.forEach((c) => at_.set(c, t0 + day * (i / bg.length))));
  const calls = [...at_.keys()].sort((a, b) => at_.get(a) - at_.get(b)), paid = new Set(["reply", "analysis", "vision", "reflection"].map((t) => calls.find((c) => c.id === t)).filter(Boolean));
  for (const c of calls) if (paid.size < calls.length - PASS_CALLS.n) paid.add(c);
  const share = (list, sum, set) => { const w = list.reduce((s, c) => s + c.inputTokens + c.outputTokens * 4, 0); for (const c of list) set(c, (sum * (c.inputTokens + c.outputTokens * 4)) / w); };
  for (const t of TASKS) share(t.id === "triage" ? out.map((d) => d.tri) : [...paid].filter((c) => c.id === t.id), t.spent, (c, v) => { c.costUsd = v; if (t.id !== "triage") c.model = routeLabel(CHAINS[t.id][1]); });
  share(calls.filter((c) => !paid.has(c)), TPASS.window.usedUsd, (c, v) => { c.costUsd = 0; c.passUsd = v; c.costSource = "token-pass"; });
  LG.all = [...out.map(lgDecision), ...bg.map(([, f]) => f())];
  // the welcomes in voice: the voice is paid per character (they stand in for tokens), out of its own budget
  for (let i = 0; i < SEEN.voice; i++) { const at = someTime(now), who = ["Lou", "Jade", "Kurt"][i % 3], c = { task: "voix", id: "voice", model: "Mai Voice 2.1 Flash · OpenRouter", inputTokens: 90, outputTokens: 0, durationMs: 1400, costUsd: BUDGETS.find((x) => x.key === "voice").spent / SEEN.voice, costSource: "estimated", passUsd: null, fallback: null }; LG.all.push(lgAffair({ at, kind: "voice", what: `Accueil de ${who}`, source: VOICE[0]?.[0] ?? "Vocal", steps: [lgStep("voice", at, `Accueil de ${who}`, c)], calls: [c] })); }
  LG.all.sort((a, b) => b.at - a.at);
  // test hook #reg=N: exactly N lines (0: a day with nothing), and the flows add none
  if (LG.forced !== null) { const L = LG.all; LG.all = Array.from({ length: LG.forced }, (_, i) => (i < L.length ? L[i] : { ...L[i % L.length], key: "more:" + i })).sort((a, b) => b.at - a.at); }
}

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
lgRefresh(); Promise.all(["700 16px Silkscreen", "700 16px 'JetBrains Mono'"].map((f) => document.fonts.load(f))).then(() => { lgPaint(); if (S.st === keep.ledger) { set_panelHtml(""); drawPanel(); } }); // lines measured before the fonts came are measured again
// a page further than the first stays as it is: its lines would slide to the next one
after(LG_REFETCH, function again() { if (!LG.from) lgRefresh(); after(LG_REFETCH, again); });

/* --- its « poste »: the ledger in the panel --- */
keep.ledger = station(keep, "Le registre du jour", V(LG_AT.x, 4.9, LG_AT.z + 2.72), V(LG_AT.x, 1.6, LG_AT.z), { mark: V(LG_AT.x, 3.5, LG_AT.z), leave: () => Object.assign(LG, { open: false, tab: "all", from: 0, back: [] }) });
hot(keep.ledger, LG_AT.x - 1.2, 0.9, LG_AT.z - 0.7, 2.4, 1.3, 1.4, { quiet: true, tip: () => fiche("Le registre du jour", LG.view.length ? [`affaire${lgS(LG.view.length)} aujourd'hui`, fr(LG.view.length)] : "Rien aujourd'hui") });
keep.ledger.sheet = () => {
  if (!LG.open) { LG.open = true; lgRefresh(); }
  return html`<div class="lg" data-v="${LG.v} ${LG.tab} ${LG.from} ${innerWidth} ${innerHeight}"><div class="lg-tabs">${LG_TABS.map(([g, l]) => html`<button type="button" data-tab="${g}" aria-pressed="${String(LG.tab === g)}">${g === "all" ? "" : html`<i data-css="background:${Object.values(LG_KIND).find((k) => k[2] === g)[1]}"></i>`}${l} <b>${fr(LG.view.filter((a) => lgIn(a, g)).length)}</b></button>`)}</div><div class="lg-rows"></div><div class="lg-nav"></div></div>`;
};
// a page is what the panel can hold in this window: lines are added until the next one would not fit (nothing scrolls, nothing is cut)
keep.ledger.fill = (el) => {
  const box = el.querySelector(".lg-rows"), nav = el.querySelector(".lg-nav"), L = lgList();
  if (!L.length) { nav.remove(); put(box, html`<p class="lg-none">${LG.view.length ? "Rien avec ce filtre." : "Rien aujourd'hui."}</p>`); return; }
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
  const c = $("#veil .card"), sum = (id, k) => LG.all.flatMap((a) => a.calls).filter((x) => !id || x.id === id).reduce((s, x) => s + (x[k] ?? 0), 0);
  document.body.dataset.reg = JSON.stringify({ lines: LG.all.length, dec: DEC, decisions: LG.all.filter((a) => a.calls[0]?.id === "triage").length, shown: $("#panel .lg-nav")?.textContent ?? $("#panel .lg-none")?.textContent, rows: document.querySelectorAll("#panel .lg-row").length, over: overflows($("#panel")), wide: $("#panel").classList.contains("wide"), card: c ? [c.querySelector("h2")?.textContent, c.querySelectorAll(".lg-b > div").length, overflows(c)] : null, passCalls: [LG.all.flatMap((a) => a.calls).filter((x) => x.passUsd !== null).length, PASS_CALLS.n], pass: [sum(null, "passUsd"), TPASS.window.usedUsd], paid: TASKS.map((t) => [t.id, +sum(t.id, "costUsd").toFixed(4), +t.spent.toFixed(4)]) });
}, 1200);
}
