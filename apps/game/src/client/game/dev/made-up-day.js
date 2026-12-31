import { pick, rng, short } from "../engine/boot.js";
import { BOTS, DEC, DRAWERS, FILES, NAMES, OUT, PASS_CALLS, BURIED, SEEN, TASKS, TIDY, TOOLS, VOICE } from "../data/server-data.js";
import { hv } from "../engine/three-setup.js";
import { buildings } from "../world/buildings.js";
import { archives } from "../world/castle.js";
import { MEMBERS } from "../actors/member-looks.js";
import { BUDGETS, CHAINS, TPASS, routeLabel } from "../world/engine-room.js";
import { K_ESPRIT } from "../world/keep-rooms.js";
import { salons } from "../data/flows.js";
import { madeUpFragment } from "./made-up-fragments.js";

export const REASONS = {
  ignored: ["personne ne lui parle", "suite d'échange entre eux", "une blague entre eux, il reste dehors", "on parle de lui, pas à lui", "rien à ajouter"],
  silent: ["la question est déjà réglée", "lu, rien à ajouter d'utile"],
  replied: ["on lui parle", "mention", "dans AGENTS, il répond librement", "réponse à son message"],
  reacted: ["une réaction suffit"],
};

/* ---------- the journal of a made-up server (development only): the design's own day, then what made-up-life.js plays ---------- */
// It answers what net/site.ts does for GET /api/journal and GET /api/journal/affair (net/site-shapes.ts: journalShape, affairShape).
// One affair per decision of the day (DEC), so the book and the piles count the same; the paid calls of a task add up to its column (TASKS),
// the calls of the pass to PASS_CALLS and to its open window (TPASS).
const LG_TASK = { triage: "tri", reply: "réponse", analysis: "analyse", reflection: "réflexion", vision: "vision", voice: "voix", web: "web" };
const s_ = (k) => (k > 1 ? "s" : ""), idOf = (name) => { for (const [id, x] of NAMES) if (x === name) return id; return null; };
// what was said before you came (made-up-life.js), in the order the design wrote it: { room, past, id, who, at, dec, text, sent }
export const SAID = [];
const said = (open) => [...open.flatMap((b) => SAID.filter((m) => !m.past && m.room === b.c.id).map((m) => Object.assign(m, { b }))), ...open.flatMap((b) => SAID.filter((m) => m.past && m.room === b.c.id).map((m) => Object.assign(m, { b })))];
let all = null, n = 0; const forced = hv("reg") === null ? null : +hv("reg");

/* --- the calls and the affairs --- */
// a model call (ai_usage). Tokens are made up in the range of each task: [in, in, out, out, ms, ms]
const LG_SIZE = { triage: [900, 1500, 40, 90, 350, 700], reply: [9000, 16000, 80, 420, 1800, 6000], analysis: [4000, 9000, 600, 1800, 9000, 24000], vision: [1200, 2600, 90, 180, 1500, 3200], reflection: [16000, 22000, 1500, 2600, 20000, 40000] };
function lgCall(task, cost, link = null, detail = "", r = Math.random) {
  const z = LG_SIZE[task], in_ = (i) => Math.round(z[i] + r() * (z[i + 1] - z[i]));
  const pass = !!link?.pass, rest = /pass/.test(link?.reason ?? "");
  return { task: LG_TASK[task] + (detail ? ` : ${detail}` : ""), id: task, model: link?.label ?? routeLabel(CHAINS[task][0]), inputTokens: in_(0), outputTokens: in_(2), durationMs: in_(4), costUsd: pass ? 0 : cost, costSource: pass ? "token-pass" : link?.free ? "free" : "reported", passUsd: pass ? link.debit : null, fallback: rest ? "secours" : null };
}
const lgStep = (kind, at, what, call = null, sections = []) => ({ kind, at, what, costUsd: call?.costUsd ?? 0, model: call?.model ?? null, durationMs: call?.durationMs ?? null, sections });
function lgAffair(a) {
  const main = a.calls.findLast((c) => c.id !== "triage" && c.id !== "web") ?? a.calls.at(-1);
  a.key = "run:" + ++n; a.private ??= null; a.messageId ??= null; a.hero ??= null;
  a.sum = () => { a.costUsd = a.calls.reduce((s, c) => s + (c.costUsd ?? 0), 0); a.passUsd = a.calls.reduce((s, c) => s + (c.passUsd ?? 0), 0); };
  a.via = !main || main.id === "web" ? null : main.passUsd !== null ? "pass" : main.fallback ? "fallback" : main.model.includes("OpenRouter") ? "openrouter" : null;
  a.sum(); return a;
}
// a decision and what came of it (server/journal.ts: outcomeWhat, privateStub)
function lgDecision({ at, who, b, out, reason, tri: t, reply = null, msg = null, interest, tools = [], webs = [] }) {
  const calls = [t, ...webs.map((w) => w.call), reply].filter(Boolean), kind = out === "ignored" ? "triage" : "reply";
  if (!b.c) return lgAffair({ at, kind, private: "dm", what: { ignored: "Message trié", silent: "Resté silencieux" }[out] ?? "Réponse envoyée en MP", source: "Message privé", steps: [lgStep("reply", at, "")], calls });
  const place = short(b.c.name), what = { ignored: `${who} : pas pour moi, intérêt ${interest}/10`, silent: `Resté silencieux avec ${who}`, replied: `Répondu à ${who}${reply?.fallback ? ", par le secours" : ""}`, reacted: `Réagi au message de ${who}` }[out];
  const steps = [lgStep("triage", at, `${/lui parle$|^mention|^réponse à/.test(reason) && out === "replied" ? "Adressé" : "Pas adressé"}, intérêt ${interest}/10`, t, [{ t: "p", h: "Raison", text: reason }]), ...webs.map((w) => lgStep("search", at, w.what))];
  if (out !== "ignored") steps.push(lgStep("reply", at, out === "replied" ? `Envoyé dans ${place}` : what, reply, [...(tools.length ? [{ t: "list", h: "Outils", items: tools }] : []), ...(out !== "replied" ? [{ t: "p", h: "Raison", text: reason }] : [])]));
  return lgAffair({ at, kind, what, source: `${place} · ${who}`, steps, calls, messageId: msg?.id ?? null, hero: msg?.text ? { talk: { who, whoId: idOf(who) ?? "", at: msg.at, ask: msg.text, sent: msg.sent ?? null } } : null });
}
const lgFrag = (at, ref, name, text, drawer, conf) => lgStep("fragment", at, `#${ref} ajouté au dossier de ${name}`, null, [...(text ? [{ t: "p", h: "Le fragment", text }] : []), { t: "list", h: "Tiroir", items: [conf ? `${drawer}, fiabilité ${conf} %` : drawer] }]);
const lgPiece = (at, n, call) => lgStep("analysis", at, `Analyse de ${n} message${s_(n)}`, call);
function lgAnalysis(at, pieces, frags) {
  const a = { at, kind: "analysis", calls: pieces.map((p) => p[1]), steps: [...pieces.map(([n, c]) => lgPiece(at, n, c)), ...frags], read: pieces.reduce((s, p) => s + p[0], 0), pieces: pieces.length, people: new Set() };
  a.say = () => { const n = a.steps.filter((s) => s.kind === "fragment").length, p = [...a.people]; a.what = `Analyse de ${a.read} message${s_(a.read)}${a.pieces > 1 ? ` en ${a.pieces} morceaux` : ""}${n ? ` : ${n} fragment${s_(n)} gardé${s_(n)}` : ""}`; a.source = `Analyse${p.length ? ` · ${p.slice(0, 3).join(", ")}${p.length > 3 ? ` et ${p.length - 3} autres` : ""}` : ""}`; };
  a.say(); return a;
}
const lgTidyOf = (name, at, ops, call) => lgAffair({ at, kind: "fragment", what: `Rangement : ${name}`, source: "Rangement", calls: call ? [call] : [], steps: [...(call ? [lgStep("fragment", at, "Rangement", call)] : []), lgStep("fragment", at, "Ce que j'ai fait", null, [{ t: "list", h: "Ce que j'ai fait", items: ops }])] });
const lgSummary = (name, at, call) => lgAffair({ at, kind: "summary", what: `Résumé du dossier de ${name} refait`, source: `Dossier de ${name}`, calls: call ? [call] : [], steps: [lgStep("summary", at, `Résumé du dossier de ${name} refait`, call)] });
function lgReflection(h, call, at = Date.parse(h.createdAt)) {
  const evening = h.source === "reflection", what = `Réflexion ${evening ? "du soir" : h.source === "midday" ? "de midi" : "du réveil"} : ${h.label > 0.5 ? `v${String(h.label - 0.5).replace(".", ",")} → ` : ""}v${String(h.label).replace(".", ",")}`;
  return lgAffair({ at, kind: "reflection", what, source: evening ? "Tâche du soir" : h.source === "midday" ? "Tâche de midi" : "Réveil", steps: [lgStep("reflection", at, what, call)], calls: [call], hero: h.state.notes ? { block: { t: "p", h: "Carnet du jour", text: h.state.notes } } : null });
}

/* --- the day before you came, from what the world already holds --- */
function dayBefore() {
  const r = rng(2112), now = Date.now(), hm0 = new Date(now).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).split(":").map(Number), day = (hm0[0] * 60 + hm0[1]) * 60000, t0 = now - day;
  // few people at night, more in the evening
  const busy = (t) => { const h = ((t - t0) / 3600e3) % 24; return h < 2 ? 0.5 : h < 8 ? 0.08 : h < 17 ? 0.6 : 1; };
  const someTime = (end) => { for (let i = 0; i < 60; i++) { const t = t0 + r() * Math.max(1, end - t0); if (r() < busy(t)) return t; } return end; };
  const C = (task, detail) => lgCall(task, 0, null, detail, r), left = { ...DEC }, out = [], open = salons(), people = (b) => (b.guests ?? []).filter((n) => !BOTS.has(n));
  const decide_ = (o, at, who, b, msg = null) => { left[o]--; const lo = { ignored: 0, silent: 4, replied: 7, reacted: 5 }[o]; return { at, who, b, out: o, msg, reason: pick(REASONS[o], r), tri: C("triage"), reply: o === "ignored" ? null : C("reply"), interest: lo + Math.floor(r() * 3), tools: [], webs: [] }; };
  // the messages the salons still show: same decision as when you follow them (67-replies.js restOf)
  for (const m of said(open)) { if (m.at < t0) continue; m.dec ??= m.b.c.cat === "AGENTS" ? "ignored" : pick(["ignored", "ignored", "ignored", "silent", "reacted"], r); if (left[m.dec] > 0) out.push(decide_(m.dec, m.at, m.who, m.b, m)); }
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
    for (let i = 0; i < TIDY.delete; i++) one((n, f) => `#${(BURIED.newest.filter((g) => g.op === "delete" && g.status !== "planned").at(-1 - i)?.ref ?? f.ref)} retiré : « ${f.text} »`);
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
  all = [...out.map(lgDecision), ...bg.map(([, f]) => f())];
  // the welcomes in voice: the voice is paid per character (they stand in for tokens), out of its own budget
  for (let i = 0; i < SEEN.voice; i++) { const at = someTime(now), who = ["Lou", "Jade", "Kurt"][i % 3], c = { task: "voix", id: "voice", model: "Mai Voice 2.1 Flash · OpenRouter", inputTokens: 90, outputTokens: 0, durationMs: 1400, costUsd: BUDGETS.find((x) => x.key === "voice").spent / SEEN.voice, costSource: "estimated", passUsd: null, fallback: null }; all.push(lgAffair({ at, kind: "voice", what: `Accueil de ${who}`, source: VOICE[0]?.[0] ?? "Vocal", steps: [lgStep("voice", at, `Accueil de ${who}`, c)], calls: [c] })); }
  all.sort((a, b) => b.at - a.at);
  // test hook #reg=N: exactly N lines (0: a day with nothing), and the flows add none
  if (forced !== null) { const L = all; all = Array.from({ length: forced }, (_, i) => (i < L.length ? L[i] : { ...L[i % L.length], key: "more:" + i })).sort((a, b) => b.at - a.at); }
}

/* --- what it answers --- */
const rowOf = ({ key, at, kind, what, source, costUsd, passUsd, via, private: priv, messageId, steps }) => ({ key, at, kind, what, source, costUsd, passUsd, via, private: priv, messageId, steps: steps.map((s) => ({ kind: s.kind, what: s.what })) });
const caseOf = (a) => ({ ...rowOf(a), hero: a.hero, steps: a.steps, calls: a.calls });
const ready = (data) => ({ state: "ready", data });
const page = () => { if (!all) dayBefore(); return { day: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }), rows: all.map(rowOf) }; };
export const madeUpJournal = {
  journal: { peek: page, renew: () => Promise.resolve(ready(page())) },
  affair: (_, key) => { const a = all.find((x) => x.key === key), held = a ? ready(caseOf(a)) : { state: "failed" }; return { peek: () => held.data ?? null, read: () => held, settled: () => Promise.resolve(held), forget: () => { /* always current */ } }; },
};

/* --- what the life adds --- */
const put = (a) => { if (!all) dayBefore(); if (forced === null) all.unshift(a); return a; };
// c: what made-up-life.js call() gives
const callOf = (task, c, detail = "") => lgCall(task, c.costUsd, { label: routeLabel(c.link), pass: c.passUsd !== null, debit: c.passUsd, reason: c.fallback ? "pass" : "" }, detail);
let tools = [], webs = 0;
export const dayTool = (tool, file) => { if (tool === "searchWeb") webs++; else tools.push(file ? `${tool} : ${file}` : tool); };
export function dayDecision(b, m, out, reason, tri, reply, sent) {
  const lo = { ignored: 0, silent: 4, replied: 7, reacted: 5 }[out], mine = out === "replied" && b.c; // the tools and searches played since the last answer belong to this one
  put(lgDecision({ at: Date.now(), who: m.who, b, out, reason, tri: callOf("triage", tri), reply: reply && callOf("reply", reply), msg: b.c ? { ...m, sent } : null, interest: lo + Math.floor(Math.random() * 3), tools: mine ? tools : [], webs: mine ? Array.from({ length: webs }, () => ({ what: "Recherche sur le web", call: null })) : [] }));
  if (mine) { tools = []; webs = 0; }
}
// a pass of the analysis: one affair, a step per packet, its fragments as they are kept
export function dayPacket(a, count, c) {
  const call = callOf("analysis", c, `${count} message${s_(count)}`); if (!a) return put(lgAffair(lgAnalysis(Date.now(), [[count, call]], [])));
  a.calls.push(call); a.steps.push(lgPiece(Date.now(), count, call)); a.read += count; a.pieces++; a.sum(); a.say(); return a;
}
export function dayFragment(a, ref, name, drawer) { a.steps.push(lgFrag(Date.now(), ref, name, null, drawer)); a.people.add(name); a.say(); }
export const dayTidy = (name, op) => put(lgTidyOf(name, Date.now(), [op], null));
export const daySummary = (name) => put(lgSummary(name, Date.now(), null));
export const dayReflection = (c) => put(lgReflection(K_ESPRIT.history[0], callOf("reflection", c, K_ESPRIT.history[0].source === "reflection" ? "evening" : "midday")));
export const dayVoice = (who) => put(lgAffair({ at: Date.now(), kind: "voice", what: `Accueil de ${who}`, source: VOICE[0]?.[0] ?? "Vocal", steps: [lgStep("voice", Date.now(), `Accueil de ${who}`)], calls: [] }));
