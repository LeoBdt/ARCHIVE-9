import { REDUCED, T, V, fr, pick, usd } from "../engine/boot.js";
import { PASS_CALLS, TASKS } from "../data/server-data.js";
import { HASH, Vox, add, dispose, hv, mesh, simT, solids } from "../engine/three-setup.js";
import { note } from "../engine/labels.js";
import { deco } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { F, flag, hot, stLabel, station } from "./buildings.js";
import { drawCol, pass, treasury } from "./castle.js";
import { tipBox } from "./surroundings.js";
import { showVeil } from "./chronicles-crypt.js";
import { PLACES } from "../ui/map.js";
import { puff } from "../engine/loop.js";
import { html } from "../../ui/html.ts";

/* ---------- la salle des machines, round 2: what the room did not show yet (model chains, the Token Pass, who costs most, limits, the server, the caps) ---------- */
// floor=K: how much floor of a room is left to walk on (read it in body[data-floor]); K = the room's index in PLACES (default: the machine room).
// A 10 cm grid over the floor inside the walls; a cell is taken when a solid box stands on it between ankle and head height.
function floorLeft(b) {
  const x0 = b.x0 + 1, z0 = b.z0 + 1, x1 = b.x0 + b.w - 1, z1 = b.z0 + b.d - 1, S_ = 0.1; let free = 0, all = 0;
  const box = solids.filter((q) => q[1] < 1.9 && q[4] > 0.1 && q[3] > x0 && q[0] < x1 && q[5] > z0 && q[2] < z1);
  for (let x = x0 + S_ / 2; x < x1; x += S_) for (let z = z0 + S_ / 2; z < z1; z += S_) { all++; if (!box.some((q) => x > q[0] && x < q[3] && z > q[2] && z < q[5])) free++; }
  return { room: b.name, floor: +(all * S_ * S_).toFixed(1), free: +(free * S_ * S_).toFixed(1), share: Math.round((free / all) * 100) };
}

/* --- data: shapes of the real routes, values made up --- */
// The chains, first link first, as the bot publishes them (bot_state "models", in GET /api/systeme → chains.chains; defaults: apps/bot/src/env.ts DEFAULT_ROUTES).
// "gateway:" is the Token Pass (Vercel), the others are paid by the OpenRouter credit (or Groq). Embeddings are not a chain: one model (EMBEDDING_MODEL),
// which the bot does not publish yet (prod: add it to bot_state "models", or read it from byModel where task = embedding).
export const CHAINS = {
  triage: ["openrouter:openai/gpt-oss-120b@cerebras|google-vertex|deepinfra", "groq:openai/gpt-oss-20b"],
  reply: ["gateway:deepseek/deepseek-v4.1-flash-1214", "openrouter:deepseek/deepseek-v4.1-flash", "openrouter:openai/gpt-oss-120b", "openrouter:openrouter/free"],
  analysis: ["gateway:deepseek/deepseek-v4.1-flash-1214", "openrouter:deepseek/deepseek-v4.1-flash"],
  vision: ["gateway:deepseek/deepseek-v4.1-flash-1214", "openrouter:deepseek/deepseek-v4.1-flash", "openrouter:google/gemini-3.1-flash-lite"],
  reflection: ["gateway:deepseek/deepseek-v4.1-flash-1214", "openrouter:deepseek/deepseek-v4.1-flash"],
  embedding: ["openrouter:baai/bge-m3"],
};
// the same words as the site (packages/core/src/model-names.ts: modelLabel, routeLabel)
const MODEL_WORDS = { deepseek: "DeepSeek", glm: "GLM", gpt: "GPT", qwen: "Qwen", llama: "Llama" }, PROVIDERS = { openrouter: "OpenRouter", groq: "Groq", gateway: "Token Pass" };
function modelLabel(m) {
  if (m === "openrouter/free" || m.includes("gpt-oss")) return m.split("/").pop();
  const name = m.split("/").pop(), dated = /-(\d{4})$/.exec(name);
  return (dated ? name.slice(0, -5) : name).split("-").map((w) => MODEL_WORDS[w] ?? (/^v\d/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(" ") + (dated ? ` -${dated[1]}` : "");
}
export const routeLabel = (id) => { const c = id.indexOf(":"), [m, hosts] = id.slice(c + 1).split("@"), h = hosts?.split("|")[0]; return `${modelLabel(m)} · ${PROVIDERS[id.slice(0, c)] ?? id.slice(0, c)}${h ? ` (${h[0].toUpperCase()}${h.slice(1)})` : ""}`; };
// Vercel's Token Pass (GET /api/systeme → pass: TokenPassView). Amounts in dollars of the subscription. A window opens at the first call and lasts 5 h;
// full, the chains skip the pass until it ends. windows: every window of the last 7 days, newest first (0 to about 34 of them: 7 × 24 h / 5 h).
const hAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
export let TPASS;
// the pauses of the pass the bot publishes with its chains (bot_state "models" → pauses: { id, reason: pass_window | pass_month, until })
const PASS_PAUSES = [];
// GET /api/systeme → openrouter.balanceUsd / takenAt: the real money left, read from OpenRouter now and then
let OR_CREDIT;
// GET /api/systeme → byPerson: the replies' cost per member over 14 days, the 8 dearest (the query's own limit)
let BY_PERSON;
// GET /api/systeme → budgets: the six daily caps over the last 24 h (packages/core/src/budgets.ts). Four of them have a column here; voice and web do not.
export let BUDGETS;
// GET /api/systeme → limits (packages/core/src/limits.ts, limitsView): every limit of the code, by area. Real names and values of 21/12: [name, value, origin]
const LIMIT_AREAS = [["reply", "Réponse"], ["triage", "Tri"], ["analysis", "Analyse"], ["memory", "Mémoire"], ["dossiers", "Dossiers"], ["investigation", "Enquête"], ["web", "Web"], ["files", "Fichiers"], ["pace", "Cadence"], ["budgets", "Budgets"], ["skills", "Skills"], ["discord", "Discord"]];
const LIMIT_ORIGINS = { bench: "mesuré au banc", prod: "recalé sur la prod", eye: "à l'œil", imposed: "imposé", computed: "calculé" };
const LIMITS = {
  reply: [["Étapes par réponse","6","eye"], ["Tokens écrits par tour","2 000 tokens","eye"], ["Message auquel il répond","1 500 car.","prod"], ["Autres messages du fil","300 car.","eye"], ["Mémoire courte du fil","6 h","eye"], ["Résultats de searchArchives","12 résultats","eye"], ["Section de doc lue par howIWork","2 500 car.","eye"], ["Skills ajoutées au prompt","10","eye"], ["Notes de carnet par jour","3","eye"], ["Rappels datés","3 / 3","eye"], ["Portée d'un rappel","60 j / 7 j","eye"]],
  triage: [["Tokens écrits par le tri","2 000 tokens","eye"]],
  analysis: [["Tokens écrits par l'analyse","16 000 tokens","bench"], ["Messages lus d'un coup","8 000 tokens","prod"], ["Quand une conversation est lue","15 min / 1 h / 10 min","prod"], ["Conversation lue sans attendre sa fin","8 000 tokens","prod"], ["Messages déjà lus montrés avant une conversation","6 / 45 min","prod"], ["Analyse finie, gardée à l'écran","15 s","computed"], ["Corrections relues par l'analyse","15","prod"]],
  memory: [["Tokens écrits par le rangement","16 000 tokens","bench"], ["Opérations par passe de rangement","20 / 10 / 10 / 10 / 2","prod"], ["Fragments relus d'un coup","6 000 tokens","bench"], ["Tokens écrits par une réflexion","8 000 tokens","eye"], ["Essais d'une réflexion illisible","3 / 1 h","prod"], ["Tokens d'un résumé de dossier","2 000 tokens","bench"], ["Éléments par liste de son état","10","eye"], ["Changements par liste","2","eye"], ["Affinité gagnée ou perdue par jour","1","eye"]],
  dossiers: [["Encore là, sur la page du Royaume","45 min","prod"], ["Nom d'une ligne de la carte","32 car.","computed"], ["Valeur corrigée sur le site","100 car.","computed"], ["Tiroirs personnels","6","eye"]],
  investigation: [["Requêtes SQL du soir","4","eye"], ["Lectures de code du soir","4","eye"], ["Lignes lues en SQL","100 lignes / 200 lignes","eye"], ["Délai d'une requête SQL","10 s / 20 s","eye"], ["Cellule SQL","300 car.","eye"], ["Code lu d'un coup","200 lignes / 12 000 car.","eye"], ["Résultats d'une recherche de code","30 résultats","eye"], ["Fichiers listés d'un dossier","150","bench"], ["Code du site lu sur GitHub","20 / 256 Ko / 6 s","bench"]],
  web: [["Recherches ou lectures web","2","bench"], ["Liens de sources sous une réponse","3","eye"], ["Résultats d'une recherche","5 résultats / 400 car.","bench"], ["Délai d'une recherche","10 s","eye"], ["Page téléchargée","2 Mo / 8 s","eye"], ["Texte gardé d'une page","6 000 car.","eye"], ["Redirections suivies","4","eye"]],
  files: [["Fichier texte joint","200 Ko","eye"], ["PDF joint","5 Mo / 50 pages / 20 s","eye"], ["Texte lu d'un fichier","30 000 car.","eye"], ["Image regardée","8 Mo","eye"], ["Tokens d'une description","3 000 tokens","eye"]],
  pace: [["Messages relus par rattrapage","1 000","eye"], ["Salon rattrapable","7 j","eye"], ["Validité d'une estimation","15 min","eye"], ["Interventions spontanées par heure","2 / 5 / 12","eye"], ["Actions confirmées par heure","5","eye"], ["Délai pour confirmer une action","10 min","eye"], ["Réponses à un autre bot","10","eye"], ["Écart entre deux réponses à un bot","10 s","eye"], ["Demandes IA du site par jour","200","eye"], ["Délai d'une demande du site","90 s","eye"], ["Arrêt propre du site","30 s","computed"], ["Même problème dans le journal","5 min","eye"], ["Essais de la voix pour un accueil","2 / 1,5 s","prod"]],
  budgets: [["Budget des réponses","1 $","eye"], ["Budget du tri","0,2 $","eye"], ["Budget de l'analyse","0,1 $","eye"], ["Budget des images et fichiers","0,1 $","eye"], ["Budget de la voix","0,5 $","eye"], ["Coûts vérifiés auprès d'OpenRouter","60 / 5 min","computed"], ["Délai pour trouver un coût exact","24 h","computed"], ["Alerte du Token Pass","80 %","computed"], ["Budget du web","0,25 $","computed"]],
  skills: [["Skills par membre","10","eye"], ["Skills sur le serveur","200","eye"], ["Règle d'une skill","400 car.","eye"], ["Durée d'une skill temporaire","7 j","eye"]],
  discord: [["Message envoyé","2 000 car.","imposed"], ["Sondage","10 / 55 car. / 168 h","imposed"], ["Pseudo / nom de salon","32 car. / 100 car.","imposed"], ["Fichier qu'il dépose","10 Mo","imposed"]],
};
// GET /api/screen/machine (le direct's « La machine », relayed by the site for anyone signed in): the host every 2 s, the services every 10 s
export let MACHINE;
const SERVICE_FR = { postgres: "la base", bot: "le bot", web: "le site" };
const hm = (iso = new Date()) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const dm = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });
const pc = (s) => `${Math.floor(s * 100)} %`;
// « 1,54 $ », « 5 $ »: dollars of the subscription, as the site writes them
const passUsd = (n) => (Number.isInteger(n) ? `${n} $` : `${n.toFixed(2).replace(".", ",")} $`);
const PASS_ALERT = 0.8; // PASS_ALERT_SHARE, packages/core/src/budgets.ts

/* --- the chains: a valve per model on the pipe that already feeds the columns (the beam the coins drop from) ---
   Before: one gold spout per column, nothing said which model answered. Now the pipe over each column carries that task's chain, one valve
   per link, in the order the bot tries them. The valve that answered a call lights: blue for the Token Pass, gold for a link paid by the
   OpenRouter credit (or Groq), green for the free one. A link after the first one answering is a fallback (ai_usage.fallback_reason is set):
   its light flashes brick red, and it keeps a dark red tell-tale until midnight. A link the bot has put in pause (pass window or month spent) is orange.
   The coin or the token now leaves from that valve. prod: each ai_usage row (task, model, provider, fallback_reason, cost_usd, pass_debit_usd)
   through the game's events; the 30-day counts are byModel (calls, fallbacks) of GET /api/systeme. */
const VALVE = { pass: "#4aa3ff", paid: "#f5d76e", free: "#3ddc84", fallback: "#b3202f", pause: "#ff9b3d", fired: "#7a2a33" }, VALVE_DIM = { pass: "#1f4a73", paid: "#6b5a20", free: "#1f5a3a" };
const VALVE_30D = { triage: [9300, 41], reply: [2140, 19, 3, 1], analysis: [1310, 0], vision: [40, 2, 0], reflection: [62, 0], embedding: [1800] };
const SECOURS = { n: 0, last: null }; // fallbacks since midnight (ai_usage where fallback_reason is not null)
const valves = [];
let VC;
const pauseOf = (vl) => PASS_PAUSES.find((p) => p.id === vl.id && Date.parse(p.until) > Date.now()) ?? null;
const valveTip = (vl) => {
  const p = pauseOf(vl), t = vl.c.t.label;
  return fiche(vl.label, vl.k ? `Secours n° ${vl.k} pour « ${t} »` : `Le premier essayé pour « ${t} »`, ["appels en 30 jours", fr(vl.calls)], vl.fallbacks ? ["dont en secours", fr(vl.fallbacks)] : null,
    vl.last && `Dernier secours à ${vl.last[0]} : ${vl.last[1]}`, p && html`<em>En pause jusqu'à ${hm(p.until)} : ${p.reason === "pass_month" ? "le mois du pass est épuisé" : "la fenêtre du pass est pleine"}</em>`);
}; // the chains: first line of the panel (the eight lines do not all fit on a laptop)
// a call: which link answers it (prod: the ai_usage row says it). Made up here, in the order the bot really follows:
// a link in pause is skipped; the day's cap spent, the paid links are skipped (packages/ai/src/runtime.ts, freeOnly); now and then a link fails and the next one answers.
export function chainCall(task, cost) {
  const c = treasury.cols.find((x) => x.t.id === task), vs = c.valves, t = c.t, capped = t.cap && t.spent >= t.cap;
  const usable = (vl) => !pauseOf(vl) && !(capped && !vl.pass && !vl.free);
  let i = vs.findIndex(usable), reason = null; if (i < 0) i = vs.length - 1;
  if (i > 0) reason = pauseOf(vs[0]) ? (pauseOf(vs[0]).reason === "pass_month" ? "le mois du pass est épuisé" : "la fenêtre du pass est pleine") : "le plafond du jour est atteint";
  if (Math.random() < 0.05) { const j = vs.findIndex((x, n) => n > i && usable(x)); if (j > 0) { i = j; reason = pick(["délai dépassé", "erreur chez le fournisseur"]); } }
  const vl = vs[i]; vl.calls++; vl.flash = 1; vl.col = i ? VALVE.fallback : vl.pass ? VALVE.pass : vl.free ? VALVE.free : VALVE.paid;
  if (i) { vl.fallbacks++; vl.today++; vl.last = [hm(), reason]; SECOURS.n++; SECOURS.last = [hm(), t.label, vl.label, reason]; note("gold", `${t.label} : le secours ${vl.label} a répondu (${reason})`); }
  return { vl, k: i, label: vl.label, pass: vl.pass, free: vl.free, reason, debit: vl.pass ? cost / TPASS.marketRatio : 0, at: V(vl.x, F + 4.75, -41.8) };
}
// the coin or token has landed: the pass's window and month take its debit; full, the pass pauses until the window ends (as the bot does)
export function chainLanded(link) {
  if (!link.pass) return;
  const w = TPASS.window; w.usedUsd = Math.min(w.limitUsd, w.usedUsd + link.debit); w.ourUsd += link.debit; w.calls++; TPASS.usedUsd += link.debit; TPASS.ourMonthUsd += link.debit;
  Object.assign(TPASS.windows[0], { usedUsd: w.usedUsd, ourUsd: w.ourUsd, calls: w.calls });
  if (w.usedUsd >= w.limitUsd && !PASS_PAUSES.length) { TPASS.windows[0].fullAt = new Date().toISOString(); PASS_PAUSES.push({ id: CHAINS.reply[0], reason: "pass_window", until: w.endsAt }); note("gold", `Token Pass : fenêtre pleine, OpenRouter jusqu'à ${hm(w.endsAt)}`); }
}

/* --- the Token Pass: ONE tank where the blue tokens fall (it was the 7th column). The water is the 5-hour window in progress, against
   its limit, with the site's twenty graduations (orange from 80 %); the thin tube on its side is the month. The windows of the last 7 days
   are not objects: they are the list of its card (four, then ten more at a time, as on the site). */
let passCol;
const openWindow = () => (TPASS.window && Date.parse(TPASS.window.endsAt) > Date.now() ? TPASS.window : null);
const shares = () => { const w = openWindow(); return [w?.limitUsd ? Math.min(1, w.usedUsd / w.limitUsd) : 0, Math.min(1, TPASS.usedUsd / TPASS.grantedUsd)]; };
const TASK_FR = { reply: "Réponse", analysis: "Analyse, rangement, résumé", reflection: "Réflexion", vision: "Vision", triage: "Tri" };
function openPass(shown = 4) {
  const w = openWindow(), [ws, ms] = shares(), list = TPASS.windows.slice(0, shown), left = TPASS.windows.length - list.length;
  const row = (x) => { const s = x.limitUsd ? x.usedUsd / x.limitUsd : 0; return html`<li><b>${dm(x.startedAt)} ${hm(x.startedAt)} → ${hm(x.endsAt)}</b> ${pc(s)} · ${fr(x.calls)} appels · ${x.fullAt ? `pleine à ${hm(x.fullAt)}, OpenRouter jusqu'à ${hm(x.endsAt)}${x.fallbacks ? ` (${fr(x.fallbacks)} appels)` : ""}` : x.open ? "en cours" : "normale"}</li>`; };
  showVeil(html`${[html`<span class="dr" data-css="background:#4aa3ff;color:#0a0a0d">TOKEN PASS</span><h2>${passUsd(TPASS.grantedUsd)} par mois</h2><div class="meta">relevé Vercel à ${hm(TPASS.takenAt)} · ${dm(TPASS.takenAt)}</div>`,
    html`<h4>La fenêtre de 5 h</h4><p>${w ? `Ouverte à ${hm(w.startedAt)} par mon premier appel, jusqu'à ${hm(w.endsAt)} : ${pc(ws)}, ${passUsd(w.usedUsd)} sur ${passUsd(w.limitUsd)}, ${fr(w.calls)} appels. Pleine, mes chaînes passent à OpenRouter jusqu'à sa fin.` : "Aucune fenêtre ouverte : la prochaine s'ouvre à mon prochain appel."}</p>`,
    html`<h4>Le mois</h4><p>Du ${dm(TPASS.monthStartsAt)} au ${dm(TPASS.monthEndsAt)} : ${pc(ms)}, ${passUsd(TPASS.usedUsd)} sur ${passUsd(TPASS.grantedUsd)}. Au rythme des 7 derniers jours, ≈ ${pc(TPASS.projectedShare)} à la fin du mois.</p>`,
    html`<h4>Les fenêtres des 7 derniers jours</h4><ul class="co">${list.map(row)}</ul><div class="meta">${list.length} sur ${TPASS.windows.length}</div>${left > 0 ? html`<button class="more">Afficher ${Math.min(left, 10)} de plus</button>` : ""}`,
    html`<h4>Par tâche, ce mois-ci</h4><ul class="co">${TPASS.byTask.map((t) => html`<li><b>${TASK_FR[t.task] ?? t.task}</b> ${fr(t.passCalls)} appels par le pass (${passUsd(t.passUsd)}), ${fr(t.fallbacks)} en secours chez OpenRouter (${usd(t.costUsd)})</li>`)}</ul>`,
    html`<h4>Le coffre d'OpenRouter</h4><p>${usd(OR_CREDIT.balanceUsd)} de crédit, relevé à ${hm(OR_CREDIT.takenAt)} : l'argent réel des pièces d'or.</p>`]}`, (veil) => { const m = veil.querySelector(".more"); if (m) m.onclick = () => openPass(shown + 10); });
}
function openLimits(area = LIMIT_AREAS[0][0], shown = 10) {
  const list = LIMITS[area] ?? [], page = list.slice(0, shown), left = list.length - page.length, n = Object.values(LIMITS).reduce((s, l) => s + l.length, 0);
  showVeil(html`${[html`<span class="dr" data-css="background:#b8862e;color:#0a0a0d">LIMITES</span><h2>Ce qui me limite</h2><div class="meta">${n} limites, ${Object.values(LIMITS).flat().filter((l) => l[2] === "eye").length} à l'œil</div>`,
    html`<div class="chips">${LIMIT_AREAS.map(([k, l]) => html`<button data-a="${k}" aria-pressed="${String(k === area)}">${l} ${LIMITS[k]?.length ?? 0}</button>`)}</div>`,
    html`<ul class="co">${page.map(([name, val, o]) => html`<li><b>${val}</b> ${name} · <i>${LIMIT_ORIGINS[o]}</i></li>`)}</ul>${left > 0 ? html`<button class="more">Afficher ${Math.min(left, 10)} de plus</button>` : ""}`]}`,
  (veil) => { veil.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => openLimits(b.dataset.a))); const m = veil.querySelector(".more"); if (m) m.onclick = () => openLimits(area, shown + 10); });
}

/* --- la chaudière, against the room's south wall (outside, it takes no floor inside): the real server, « La machine » of le direct ---
   pressure dial = CPU, sight glass = memory, thermometer = the hottest sensor, a lamp per service (the base, the bot, the site). Its stack
   smokes with the CPU. Click it: it is a « poste » with no diamond (the boiler is its own way in). Source: GET /api/screen/machine. */
let boiler;

/* --- the caps (proposal 23): a flag on the room's roof, orange when a cap passes 80 % of its 24 hours, red at 100 % (the levels of
   le direct's budget alert). Nothing flies below 80 %. Every cap of GET /api/systeme → budgets counts, not only those with a column. --- */
let capFlag;
function capLevel() { let m = 0; for (const b of BUDGETS) if (b.inForce) m = Math.max(m, b.spent / b.inForce); return m >= 1 ? 100 : m >= 0.8 ? 80 : 0; }

// every frame (90-loop.js): the valves' lights, the boiler's needles, its smoke, the flag
let BOILER_TOP;
export function engineTick(dt) {
  for (const vl of valves) {
    vl.flash = Math.max(0, vl.flash - dt * 0.7);
    const base = pauseOf(vl) ? VALVE.pause : vl.today ? VALVE.fired : VALVE_DIM[vl.kind];
    vl.lamp.material.color.set(base).lerp(VC.set(vl.col), vl.flash);
  }
  const B = boiler, M = MACHINE;
  // made up: the host idles, the pass and every call warm it up (prod: the reading every 2 s)
  if (simT > B.next && M.known && !M.frozen) { B.next = simT + 2; M.readAt = Date.now(); M.cpu = Math.min(100, 5 + (M.boost ?? 0) + (pass.step ? 30 : 0) + 30 * Math.max(0, 1 - (simT - (treasury.paidAt ?? -9)) / 3) + Math.random() * 6); M.memory.used = Math.min(M.memory.total, M.memory.used + (Math.random() - 0.5) * 4e7); M.temperature = 41 + M.cpu * 0.28; M.uptime += 2; }
  const cpu = M.known ? M.cpu ?? 0 : 0; B.a += (2.1 - (cpu / 100) * 4.2 - B.a) * Math.min(1, dt * 4); B.needle.rotation.z = B.a;
  const mem = M.memory ? M.memory.used / M.memory.total : 0, tc = M.temperature == null ? 0 : Math.min(1, Math.max(0, (M.temperature - 20) / 70));
  B.level.scale.y = Math.max(0.02, mem * 1.64); B.level.position.y = 0.47 + B.level.scale.y / 2; B.heat.scale.y = Math.max(0.02, tc * 1.6); B.heat.position.y = 0.5 + B.heat.scale.y / 2;
  M.services.forEach((s, i) => B.lamps[i].material.color.set(!M.known ? "#6b6b75" : s.ok ? "#3ddc84" : Math.sin(simT * 8) > 0 ? "#ff9b3d" : "#5c1420"));
  if (!REDUCED && M.known && Math.random() < dt * (0.3 + cpu / 25)) puff(BOILER_TOP, "#e9e9ee", 0.5);
  const lv = capLevel(); if (lv !== capFlag.level) { capFlag.level = lv; capFlag.show(!!lv); capFlag.cloth.material.color.set(lv >= 100 ? "#b3202f" : "#ff9b3d"); }
  if (openWindow() !== passCol.wasOpen) { passCol.wasOpen = openWindow(); drawCol(passCol); }
  // enginecheck: the flag, the pass and the valves in body[data-engine]
  if (HASH.includes("enginecheck")) document.body.dataset.engine = JSON.stringify({ cap: capFlag.level, flag: capFlag.cloth.parent.visible, color: "#" + capFlag.cloth.material.color.getHexString(), pause: PASS_PAUSES.map((p) => p.reason), window: shares().map((x) => +x.toFixed(2)), secours: SECOURS.n, fired: valves.filter((v) => v.today).map((v) => v.label), cpu: Math.round(MACHINE.cpu) });
}
// (78-say.js comes later: 88-deploy.js puts these in KEEPER_AT)
export const ENGINE_KEEPERS = { "La chaudière": 8 };

export function init() {
// (once the whole module has run: every solid of every file is in)
if (HASH.includes("floor")) queueMicrotask(() => (document.body.dataset.floor = JSON.stringify(floorLeft(hv("floor") ? PLACES[+hv("floor")][2] : treasury))));
TPASS = {
  takenAt: hAgo(0.2), grantedUsd: 5, usedUsd: 1.54, monthStartsAt: hAgo(96), monthEndsAt: hAgo(-648), marketRatio: 10, ourMonthUsd: 1.55, projectedShare: 0.46,
  window: { startedAt: hAgo(2), endsAt: hAgo(-3), usedUsd: 0.62, limitUsd: 1, ourUsd: 0.63, calls: PASS_CALLS.n, cacheShare: 0.91 },
  windows: [[2, -3, 0.62, 212, null, null], [9, 4, 1, 612, 5.1, 23], [27, 22, 0.18, 148, null, null], [33, 28, 0.41, 260, null, null], [51, 46, 1, 590, 47.3, 31], [57, 52, 0.22, 131, null, null], [75, 70, 0.35, 207, null, null], [99, 94, 0.29, 166, null, null], [104, 99, 0.12, 64, null, null], [123, 118, 0.57, 301, null, null], [128, 123, 0.08, 40, null, null], [147, 142, 0.44, 233, null, null]]
    .map(([a, b, used, calls, full, fb], i) => ({ startedAt: hAgo(a), endsAt: hAgo(b), open: i === 0, usedUsd: used, limitUsd: 1, ourUsd: used * 1.01, calls, fullAt: full ? hAgo(full) : null, fallbacks: fb })),
  byTask: [{ task: "reply", passCalls: 2140, passUsd: 0.82, fallbacks: 23, costUsd: 0.03 }, { task: "analysis", passCalls: 1310, passUsd: 0.64, fallbacks: 0, costUsd: 0 }, { task: "reflection", passCalls: 62, passUsd: 0.08, fallbacks: 0, costUsd: 0 }],
};
// GET /api/systeme → openrouter.balanceUsd / takenAt: the real money left, read from OpenRouter now and then
OR_CREDIT = { balanceUsd: 4.12, takenAt: hAgo(0.3) };
// GET /api/systeme → byPerson: the replies' cost per member over 14 days, the 8 dearest (the query's own limit)
BY_PERSON = [["Nico", 3.1, 140], ["Lou", 2.65, 121], ["Malik", 2.2, 102], ["Sacha", 1.75, 83], ["Inès", 1.3, 64], ["Jade", 0.85, 45], ["Théo", 0.55, 26], ["Kurt", 0.31, 12]].map(([name, costUsd, replies]) => ({ name, costUsd, replies }));
// GET /api/systeme → budgets: the six daily caps over the last 24 h (packages/core/src/budgets.ts). Four of them have a column here; voice and web do not.
BUDGETS = [["reply", "réponses"], ["triage", "tri"], ["analysis", "analyse"], ["vision", "images"], ["voice", "vocal"], ["web", "recherche web"]].map(([key, label]) => ({ key, label, get inForce() { return TASKS.find((t) => t.id === key)?.cap ?? { voice: 0.5, web: 0.25 }[key]; }, get spent() { return TASKS.find((t) => t.id === key)?.spent ?? { voice: 0.06, web: 0.04 }[key]; } }));
// GET /api/screen/machine (le direct's « La machine », relayed by the site for anyone signed in): the host every 2 s, the services every 10 s
MACHINE = { cpu: 12, memory: { used: 2.9e9, total: 7.8e9 }, disk: { used: 61e9, total: 234e9 }, temperature: 47, uptime: 19 * 86400 + 4 * 3600, load: 0.4, history: [], services: [{ name: "postgres", ok: true }, { name: "bot", ok: true }, { name: "web", ok: true }], readAt: Date.now(), known: true }; // fallbacks since midnight (ai_usage where fallback_reason is not null)
VC = new T.Color();
{
  const v = new Vox(), z = -42.05, y = F + 4.96, cu = "#b87333";
  for (const c of treasury.cols) {
    const ch = CHAINS[c.t.id]; if (!ch) continue;
    c.valves = ch.map((id, k) => {
      const x = c.p.x + 0.45 + (k - (ch.length - 1) / 2) * 0.55;
      // the stem out of the pipe, the hand-wheel (rim, spokes, hub) turned to the room
      v.box(x - 0.05, y - 0.05, z, 0.1, 0.1, 0.12, "#8a6a3a").box(x - 0.2, y + 0.16, z + 0.12, 0.4, 0.05, 0.05, cu).box(x - 0.2, y - 0.21, z + 0.12, 0.4, 0.05, 0.05, cu).box(x - 0.21, y - 0.2, z + 0.12, 0.05, 0.41, 0.05, cu).box(x + 0.16, y - 0.2, z + 0.12, 0.05, 0.41, 0.05, cu)
        .box(x - 0.18, y - 0.02, z + 0.13, 0.36, 0.04, 0.03, "#8a5a2b").box(x - 0.02, y - 0.18, z + 0.13, 0.04, 0.36, 0.03, "#8a5a2b").box(x - 0.06, y - 0.06, z + 0.15, 0.12, 0.12, 0.04, "#d9b84a");
      const kind = id.startsWith("gateway:") ? "pass" : id.endsWith("openrouter/free") ? "free" : "paid", lamp = mesh(0.16, 0.12, 0.16, VALVE_DIM[kind], true); lamp.position.set(x, F + 5.21, -42.22); add(lamp);
      const n30 = VALVE_30D[c.t.id]?.[k] ?? 0;
      return { c, k, id, x, lamp, kind, label: routeLabel(id), pass: kind === "pass", free: kind === "free", calls: n30, fallbacks: k ? n30 : 0, today: 0, flash: 0, col: VALVE[kind], last: null };
    });
    valves.push(...c.valves);
  }
  add(v.build(false));
}
hot(treasury.gold, 27.6, F + 4.7, -42.45, 19.6, 0.75, 0.75, { frame: false, parts: valves.map((vl) => ({ box: [vl.x - 0.25, F + 4.72, -42.3, 0.5, 0.62, 0.48], tip: () => valveTip(vl) })),
  tip: () => fiche("Les chaînes de modèles", SECOURS.n ? [["secours depuis minuit", SECOURS.n], `le dernier à ${SECOURS.last[0]} pour « ${SECOURS.last[1]} » : ${SECOURS.last[2]}`] : "Aucun secours depuis minuit : chaque appel est passé par le premier de sa chaîne") });
treasury.gold.hots.unshift(treasury.gold.hots.pop());

/* --- the Token Pass: ONE tank where the blue tokens fall (it was the 7th column). The water is the 5-hour window in progress, against
   its limit, with the site's twenty graduations (orange from 80 %); the thin tube on its side is the month. The windows of the last 7 days
   are not objects: they are the list of its card (four, then ten more at a time, as on the site). */
passCol = treasury.cols.find((c) => c.t.id === "pass");
passCol.draw = (c) => {
  if (c.mesh) dispose(c.mesh);
  const v = new Vox(), X = c.p.x - 0.05, Z = c.p.z - 0.05, Y = F + 0.36, H = 2.3, W = 1, [ws, ms] = shares(), w = openWindow();
  // the water (it glows), the glass around it, the iron frame, the graduations on the front
  if (ws > 0) v.box(X + 0.07, Y + 0.04, Z + 0.07, W - 0.14, Math.max(0.03, ws * (H - 0.08)), W - 0.14, ws >= PASS_ALERT ? "#ff9b3d" : "#4aa3ff", true);
  v.box(X + 0.04, Y, Z + 0.04, W - 0.08, H, W - 0.08, "#cfe8ff", "dark");
  for (const [a, b] of [[0, 0], [W - 0.1, 0], [0, W - 0.1], [W - 0.1, W - 0.1]]) v.box(X + a, Y, Z + b, 0.1, H, 0.1, "#2b2b35");
  v.box(X - 0.04, Y + H, Z - 0.04, W + 0.08, 0.12, W + 0.08, "#2b2b35").box(X - 0.04, Y - 0.06, Z - 0.04, W + 0.08, 0.1, W + 0.08, "#2b2b35");
  for (let i = 1; i < 20; i++) { const yy = Y + (i / 20) * H, hot = i >= 16; v.box(X + 0.1, yy - 0.012, Z + W - 0.02, i % 5 ? 0.16 : 0.3, 0.024, 0.035, hot ? "#ff9b3d" : "#e9e9ee", hot); }
  // the month, in a thin tube against the east side, its own mark at 80 %
  v.box(X + W + 0.02, Y, Z + 0.3, 0.2, H, 0.4, "#16161c").box(X + W + 0.05, Y + 0.02, Z + 0.33, 0.14, Math.max(0.02, ms * (H - 0.04)), 0.34, "#9fd0f0", true).box(X + W, Y + PASS_ALERT * H, Z + 0.28, 0.24, 0.03, 0.44, "#ff9b3d", true);
  c.mesh = add(v.build(false));
  c.lbl.set(w ? `pass · ${pc(ws)}` : "pass · fermé");
};
passCol.tip = () => {
  const w = openWindow(), [ws, ms] = shares();
  return fiche("Token Pass", w ? { g: ["Fenêtre de 5 h", `${pc(ws)}, ${passUsd(w.usedUsd)} sur ${passUsd(w.limitUsd)}, jusqu'à ${hm(w.endsAt)}`, ws, "#4aa3ff"] } : "Aucune fenêtre ouverte : mon prochain appel en ouvre une", { g: ["Le mois", `${pc(ms)}, ${passUsd(TPASS.usedUsd)} sur ${passUsd(TPASS.grantedUsd)}`, ms, "#9fd0f0"] }, `Relevé Vercel à ${hm(TPASS.takenAt)}`);
};
passCol.item.bars = () => shares().map((s, i) => [s, i ? "#9fd0f0" : "#4aa3ff"]);
passCol.item.click = () => openPass();
drawCol(passCol);
// the chest in the corner, by the first column: OpenRouter's credit, the real money the gold coins come out of
deco.box(27.85, F + 0.86, -41.2, 0.34, 0.06, 0.34, "#f5d76e", true).box(28.3, F + 0.86, -41.05, 0.3, 0.1, 0.3, "#d9b84a").box(28.0, F + 0.92, -40.95, 0.3, 0.06, 0.3, "#f5d76e", true);
hot(treasury.gold, 27.6, 0, -41.45, 1.3, 1, 0.9, { tip: () => fiche("Le coffre d'OpenRouter", ["de crédit", usd(OR_CREDIT.balanceUsd), `relevé à ${hm(OR_CREDIT.takenAt)}`]), click: () => openPass(), quiet: true });

/* --- the east wall: « Qui me coûte le plus » as gold bags, and ONE plaque for « Ce qui me limite » --- */
// Bags: one per member of byPerson (at most 8: the route's own limit), hung on a rail above head height (no floor taken), their size
// from the square root of their cost against the dearest. None yet: the bare rail and its line « Personne encore ».
// The limits: 83 on 21/12, in 12 areas. Not 83 plaques: one riveted plaque, a click opens the list by area (10 lines, then 10 more).
treasury.costs = station(treasury, "Qui me coûte le plus", V(40.2, 3.1, -37.6), V(46.7, 2.1, -37.6), { mark: V(46.4, 3.7, -38.3), line: "" });
{
  const v = new Vox(), X = 46.98, top = Math.max(0.0001, ...BY_PERSON.map((p) => p.costUsd));
  v.box(46.72, F + 2.84, -40.85, 0.26, 0.1, 4.5, "#5a3a1e"); for (const z of [-40.8, -36.5]) v.box(46.8, F + 2.5, z, 0.18, 0.34, 0.12, "#4a2f18");
  // one line in the panel for the whole rail, each bag answers the mouse on its own
  const parts = [];
  hot(treasury.costs, 46.2, F + 1.9, -40.9, 0.8, 1.2, 4.6, { parts, tip: () => (BY_PERSON.length ? fiche("Qui me coûte le plus", BY_PERSON.map((p) => [p.name, usd(p.costUsd)]), "les réponses d'ARCHIVE-9 sur 14 jours") : fiche("Qui me coûte le plus", "Personne encore.")) });
  BY_PERSON.forEach((p, k) => {
    const s = 0.28 + 0.2 * Math.sqrt(p.costUsd / top), cz = -40.5 + k * 0.52, yb = F + 2.6 - s * 1.15;
    v.box(X - 0.16, F + 2.6, cz - 0.02, 0.04, 0.26, 0.04, "#c9a66b").box(X - s - 0.02, yb, cz - s / 2, s, s * 1.15, s, k % 2 ? "#a07a4a" : "#8a6a3a").box(X - s * 0.6 - 0.02, yb + s * 1.15, cz - s * 0.2, s * 0.4, 0.08, s * 0.4, "#5a3a1e")
      .box(X - s * 0.55 - 0.02, yb + s * 1.15 + 0.08, cz - 0.06, 0.12, 0.05, 0.12, "#f5d76e", true).box(X - s - 0.04, yb + s * 0.35, cz - 0.1, 0.02, 0.18, 0.2, "#e9e4d6");
    parts.push({ box: [X - s - 0.06, yb, cz - s / 2 - 0.02, s + 0.08, s * 1.15 + 0.4, s + 0.04], tip: () => fiche(p.name, ["en 14 jours", usd(p.costUsd)], ["réponses", fr(p.replies)]) });
    stLabel(treasury.costs, `${p.name} · ${usd(p.costUsd)}`, V(X - 0.4, k % 2 ? yb - 0.15 : F + 3.25, cz));
  });
  // the plaque, over the barrel
  v.box(46.9, F + 1.35, -36.05, 0.08, 1.1, 1.3, "#b8862e").box(46.86, F + 1.33, -36.08, 0.06, 1.14, 0.06, "#d9b84a").box(46.86, F + 1.33, -34.8, 0.06, 1.14, 0.06, "#d9b84a").box(46.86, F + 2.41, -36.08, 0.06, 0.06, 1.34, "#d9b84a").box(46.86, F + 1.33, -36.08, 0.06, 0.06, 1.34, "#d9b84a");
  for (const [y, z] of [[1.47, -35.95], [1.47, -34.95], [2.27, -35.95], [2.27, -34.95]]) v.box(46.84, F + y, z, 0.04, 0.07, 0.07, "#8a5a2b");
  for (let i = 0; i < 6; i++) v.box(46.85, F + 2.12 - i * 0.12, -35.8, 0.03, 0.04, 0.8 - (i % 3) * 0.18, "#5a4518");
  add(v.build());
  hot(treasury.costs, 46.7, F + 1.3, -36.1, 0.35, 1.2, 1.4, { tip: () => { const n = Object.values(LIMITS).reduce((s, l) => s + l.length, 0), byO = {}; for (const l of Object.values(LIMITS)) for (const [, , o] of l) byO[o] = (byO[o] ?? 0) + 1; return fiche("Ce qui me limite", [`limites dans ${LIMIT_AREAS.length} domaines`, n], Object.entries(byO).sort((a, b) => b[1] - a[1]).map(([o, c]) => [LIMIT_ORIGINS[o], c])); }, click: () => openLimits() });
}

/* --- la chaudière, against the room's south wall (outside, it takes no floor inside): the real server, « La machine » of le direct ---
   pressure dial = CPU, sight glass = memory, thermometer = the hottest sensor, a lamp per service (the base, the bot, the site). Its stack
   smokes with the CPU. Click it: it is a « poste » with no diamond (the boiler is its own way in). Source: GET /api/screen/machine. */
boiler = (() => {
  const st = station(null, "La chaudière", V(28.1, 2.9, -20.4), V(28.1, 1.3, -26.6), { quiet: true, line: "" });
  const z = -25.74, d = new Vox();
  d.box(27.17, 0.95, z, 0.76, 0.76, 0.05, "#e9e4d6").box(27.12, 0.9, z - 0.02, 0.86, 0.86, 0.04, "#8a5a2b");
  for (let i = 0; i <= 10; i++) { const a = 2.1 - (i / 10) * 4.2; d.box(27.55 - Math.sin(a) * 0.3 - 0.025, 1.33 + Math.cos(a) * 0.3 - 0.025, z + 0.05, 0.05, 0.05, 0.02, i >= 8 ? "#b3202f" : "#33333b", i >= 8); }
  d.box(26.9, 0.45, z, 0.2, 1.7, 0.06, "#16161c").box(26.88, 0.42, z - 0.01, 0.24, 0.05, 0.08, "#8a5a2b").box(26.88, 2.13, z - 0.01, 0.24, 0.05, 0.08, "#8a5a2b");
  d.box(29.08, 0.45, z, 0.18, 1.7, 0.06, "#e9e4d6").box(29.12, 0.38, z + 0.02, 0.1, 0.12, 0.06, "#b3202f", true);
  for (let i = 0; i < 3; i++) d.box(27.28 + i * 0.6, 2.3, -26.02, 0.34, 0.12, 0.3, "#2b2b35");
  add(d.build());
  const mk = (w, h, dd, c, x, y, zz) => { const m = mesh(w, h, dd, c, true); m.position.set(x, y, zz); return add(m); };
  const needle = new T.Group(), nm = mesh(0.05, 0.3, 0.02, "#b3202f", true); nm.position.y = 0.13; needle.add(nm); needle.position.set(27.55, 1.33, z + 0.07); add(needle);
  const level = mk(0.12, 1, 0.03, "#4aa3ff", 27, 0.47, z + 0.06), heat = mk(0.08, 1, 0.03, "#b3202f", 29.17, 0.5, z + 0.07);
  const lamps = MACHINE.services.map((s, i) => mk(0.24, 0.16, 0.2, "#3ddc84", 27.45 + i * 0.6, 2.5, -25.92));
  const gb = (n) => `${(n / 1e9).toFixed(1).replace(".", ",")} Go`, since = () => `relevé à ${hm(MACHINE.readAt)}`;
  hot(st, 27.1, 0.85, z - 0.1, 0.9, 0.95, 0.3, { tip: () => fiche("Pression : le processeur", ["sur les 2 dernières secondes", MACHINE.cpu == null ? "inconnu" : `${Math.round(MACHINE.cpu)} %`, since()]) });
  hot(st, 26.82, 0.4, z - 0.1, 0.34, 1.8, 0.3, { tip: () => fiche("Niveau : la mémoire", ...(MACHINE.memory ? [[`sur ${gb(MACHINE.memory.total)}`, gb(MACHINE.memory.used), since()]] : ["inconnue", since()])) });
  hot(st, 29.02, 0.35, z - 0.1, 0.3, 1.85, 0.3, { tip: () => fiche("Thermomètre", ...(MACHINE.temperature == null ? ["pas de capteur", since()] : [["le capteur le plus chaud", `${Math.round(MACHINE.temperature)} °C`, since()]])) });
  MACHINE.services.forEach((s, i) => hot(st, 27.25 + i * 0.6, 2.25, -26.1, 0.42, 0.4, 0.4, { tip: () => fiche(`Lampe : ${SERVICE_FR[s.name]}`, ["vérifié toutes les 10 s", !MACHINE.known ? "pas de nouvelles" : s.ok ? "répond" : "ne répond pas"]) }));
  hot(st, 26.8, 0, -27.8, 2.6, 2.3, 1.9, { frame: false, tip: () => fiche("La chaudière", ["Allumée depuis", `${Math.floor(MACHINE.uptime / 86400)} j ${Math.floor((MACHINE.uptime % 86400) / 3600)} h`], ["Disque", MACHINE.disk ? `${gb(MACHINE.disk.used)} sur ${gb(MACHINE.disk.total)}` : "inconnu"]) });
  return { st, needle, level, heat, lamps, a: 0, next: 0 };
})();

/* --- the caps (proposal 23): a flag on the room's roof, orange when a cap passes 80 % of its 24 hours, red at 100 % (the levels of
   le direct's budget alert). Nothing flies below 80 %. Every cap of GET /api/systeme → budgets counts, not only those with a column. --- */
capFlag = (() => {
  const ry = treasury.h + treasury.roofH, cloth = flag(26.3, ry + 2.3, -36, "#ff9b3d", 2.2, 1.3), pole = cloth.parent.parent;
  const tb = tipBox(25.9, ry, -36.8, 2.9, 3.4, 1.6, () => { const hi = BUDGETS.filter((b) => b.inForce && b.spent / b.inForce >= 0.8); return fiche("Plafonds du jour", hi.map((b) => ({ g: [b.label, `${pc(b.spent / b.inForce)}, ${usd(b.spent)} sur ${usd(b.inForce)}${b.spent >= b.inForce ? (b.key === "reply" ? ", je ne réponds plus qu'à qui me parle, avec les modèles gratuits" : ", atteint") : ""}`, b.spent / b.inForce, b.spent >= b.inForce ? "#b3202f" : "#ff9b3d"] })), "sur les dernières 24 h"); });
  const show = (on) => { for (const o of pole.children) o.visible = on; tb.visible = on; }; show(false);
  return { cloth, show, level: 0 };
})();
// test hooks: plafond=80|100 puts the replies at that share of their cap; passfull fills the pass window (its pause starts)
if (hv("plafond")) { const t = TASKS.find((x) => x.id === "reply"); t.spent = t.cap * (+hv("plafond") >= 100 ? 1.02 : 0.84); treasury.cols.forEach(drawCol); }
// passcard / limitscard: open the Token Pass's card or the limits' card at load
if (HASH.includes("passcard")) queueMicrotask(() => openPass()); else if (HASH.includes("limitscard")) queueMicrotask(() => openLimits(hv("limitscard") ?? undefined));
if (HASH.includes("passfull")) { TPASS.window.usedUsd = TPASS.window.limitUsd; chainLanded({ pass: true, debit: 0 }); drawCol(passCol); }

// every frame (90-loop.js): the valves' lights, the boiler's needles, its smoke, the flag
BOILER_TOP = V(28.05, 6.5, -27.8);
// the panel's voice for the two new « postes », and the old one of the gold now that the room has its valves and its tank
treasury.gold.line = "";
}
