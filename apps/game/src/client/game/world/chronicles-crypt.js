import { $, REDUCED, T, V, fr, hash, usd } from "../engine/boot.js";
import { CH, DOSSIERS, PRIVATE, SERVER, VOICE } from "../data/server-data.js";
import { HASH, S, Vox, add, afterYou, dispose, dyn, hv, mesh, sh, simT, solid, stone } from "../engine/three-setup.js";
import { note } from "../engine/labels.js";
import { AC, SFX, snd } from "../sound/sound.js";
import { ROADS } from "./town.js";
import { CRYPT, CRYPT_WAYS, KEEP, banner, deco, flora, inCrypt, underCrypt } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { posteSpine } from "./stations.js";
import { brazierAt, torchAt } from "./flames.js";
import { F, GLYPH, bookcase, buildings, candle, chest, finish, flag, hall, hot, oneDec, rug, stLabel, station, stool, table } from "./buildings.js";
import { IPAL, fireAt, fires, keep, signs } from "./castle.js";
import { critters, far, scatter, tipBox } from "./surroundings.js";
import { player, timers } from "../actors/people.js";
import { closeCard } from "../ui/fragment-card.js";
import { leaveSt } from "../camera/views.js";
import { SUBS, ZN, settle, subById, zoneById } from "./places.js";
import { camRoom } from "../camera/camera.js";
import { camTarget, wantLook } from "../engine/loop.js";
import { overflows } from "../ui/pointing.js";
import { html, put } from "../../ui/html.ts";

/* ---------- the house of chronicles (every release and its notes) and the sealed chamber (what the site keeps for its admins) ---------- */
// The hanging sign of a building outside the courtyard (same sign as the courtyard's, see 40-castle.js)
function hangSign(b, rows) {
  const lat = V(b.out.z, 0, -b.out.x), P0 = b.door.clone().addScaledVector(lat, b.signOff ?? 4.7).addScaledVector(b.out, -0.3), piv = P0.clone().addScaledVector(lat, -1.35);
  deco.box(P0.x - 0.14, 0, P0.z - 0.14, 0.28, 4.9, 0.28, "#4a2f18").box(P0.x - 0.25, 0, P0.z - 0.25, 0.5, 0.3, 0.5, "#3a3a44"); solid(P0.x - 0.2, 0, P0.z - 0.2, 0.4, 4.9, 0.4);
  const arm = mesh(lat.x ? 1.9 : 0.16, 0.16, lat.x ? 0.16 : 1.9, "#4a2f18"); arm.position.copy(P0).addScaledVector(lat, -0.9).setY(4.6); add(arm);
  const v = new Vox(), px = 0.27;
  v.box(-1.2, -2.55, -0.08, 2.4, 2.4, 0.16, "#3a2a18").box(-1.3, -2.65, -0.1, 2.6, 0.12, 0.2, "#6b4527").box(-1.3, -0.17, -0.1, 2.6, 0.12, 0.2, "#6b4527").box(-0.9, -0.15, -0.03, 0.08, 0.3, 0.06, "#2b2b35").box(0.82, -0.15, -0.03, 0.08, 0.3, 0.06, "#2b2b35");
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === ".") return; v.box(-1.08 + c * px, -0.28 - (r + 1) * px, 0.08, px, px, 0.05, IPAL[ch], ch !== "k" && ch !== "w").box(1.08 - (c + 1) * px, -0.28 - (r + 1) * px, -0.13, px, px, 0.05, IPAL[ch], ch !== "k" && ch !== "w"); }));
  const sw = new T.Group(), g = new T.Group(); sw.add(v.build()); g.add(sw); g.position.copy(piv).setY(4.55); g.rotation.y = Math.atan2(b.out.x, b.out.z); add(g); signs.push(sw);
}
// a card over the game (the same veil as a fragment's card), closed by its button, a click beside it or Escape
export function showVeil(content, wire) {
  const veil = $("#veil");
  put(veil, html`<div class="card rel">${content}<button class="x"><kbd>Échap</kbd>Fermer</button></div>`); veil.style.display = "flex"; $("#tip").style.display = "none"; snd("bookFlip2", null, 0.5);
  veil.querySelector(".x").onclick = closeCard; veil.onclick = (e) => e.target === veil && closeCard(); wire?.(veil);
  // same rule as the panels (a card that pages itself, 68-piles.js, is already measured)
  const c = $("#veil .card"); if (!c || c.classList.contains("fit")) return; c.classList.remove("wide"); if (overflows(c)) c.classList.add("wide");
}

/* --- La maison des chroniques: the site's « Versions » page as a place --- */
// Source: GET /api/versions (allReleases), newest first. Shape of a release (apps/web/src/client/api.ts, Release):
// { id, kind: core | site | screen, label, sha, comment, items: [{ text, type?: new | changed | fixed | removed }], commits: [{ sha, title }], createdAt }
const REL_KIND = { core: ["NOYAU", "Le noyau", "#ff4757"], site: ["SITE", "Le site", "#7cc4ff"], screen: ["ÉCRAN", "L'écran", "#ffd166"] };
const REL_TYPE = [["new", "NOUVEAU", "#1f6a45"], ["changed", "CHANGÉ", "#1d4f7a"], ["fixed", "CORRIGÉ", "#7a5400"], ["removed", "RETIRÉ", "#4d545f"]];
const mkRelease = (kind, label, createdAt, comment, items, commits) => { const id = `${kind}-${label}`, sha = (n) => hash(id + n).toString(16).padStart(8, "0") + hash(n + id).toString(16).padStart(8, "0"); return { id, kind, label, sha: sha(0), comment, createdAt, items: items.map(([type, text], i) => ({ type, text, sha: sha(1 + (i % commits.length)) })), commits: commits.map((title, i) => ({ sha: sha(1 + i), title })) }; };
// values made up, oldest first here (the API answers newest first: see RELEASE_LOG)
export let RELEASE_LOG;
const relWhen = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}, ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`; };
const relMonth = (r) => r.createdAt.slice(0, 7), monthName = (key) => new Date(key + "-15").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const relLatest = (kind) => RELEASE_LOG.find((r) => r.kind === kind);
const relCount = (r) => `${r.items.length} changement${r.items.length > 1 ? "s" : ""} · ${r.commits.length} commit${r.commits.length > 1 ? "s" : ""}`;
const relRows = (r) => [[`changement${r.items.length > 1 ? "s" : ""}`, r.items.length, relWhen(r.createdAt)], [`commit${r.commits.length > 1 ? "s" : ""}`, r.commits.length]]; // the same, as the figures of a fiche
const relChip = (r) => html`<span class="dr" data-css="background:${REL_KIND[r.kind][2]};color:#0a0a0d">${REL_KIND[r.kind][0]}</span>`;
// the whole notes of a release, as the site's page shows them: comment, lines under their label, the commits
function relHtml(r) {
  const prev = RELEASE_LOG.slice(RELEASE_LOG.indexOf(r) + 1).find((x) => x.kind === r.kind);
  const groups = [[undefined, "", ""], ...REL_TYPE].map(([k, l, c]) => { const its = r.items.filter((i) => i.type === k); return its.length ? html`${l ? html`<h4 data-css="color:${c}">${l}</h4>` : ""}<ul>${its.map((i) => html`<li>${i.text}</li>`)}</ul>` : ""; });
  return html`${[html`${relChip(r)}<h2>${r.label}</h2><div class="meta">${r.sha.slice(0, 7)} · ${relWhen(r.createdAt)}${prev ? ` · après ${prev.label}` : ""}</div>${r.comment ? html`<p class="cm">« ${r.comment} »</p>` : ""}${groups}`,
    html`<h4>${r.commits.length > 1 ? `LES ${r.commits.length} COMMITS` : "LE COMMIT"}</h4><ul class="co">${r.commits.map((c) => html`<li><b>${c.sha.slice(0, 7)}</b> ${c.title}</li>`)}</ul>`]}`;
}
function openRelease(r, backTo = null) {
  showVeil(html`${backTo ? html`<button class="back">Revenir à ${monthName(backTo)}</button>` : ""}${relHtml(r)}`, (veil) => { const b = veil.querySelector(".back"); if (b) b.onclick = () => openMonth(backTo); });
}
// a month's register: one row per release, ten at a time like the site's list (PAGE in Versions.tsx)
const REL_PAGE = 10;
function openMonth(key, shown = REL_PAGE) {
  const list = RELEASE_LOG.filter((r) => relMonth(r) === key), page = list.slice(0, shown), left = list.length - page.length;
  showVeil(html`<h2>${monthName(key)}</h2><div class="meta">${list.length} version${list.length > 1 ? "s" : ""}</div><div data-css="margin-top:10px">${page.map((r, i) => html`<button class="row" data-i="${i}"><time>${relWhen(r.createdAt)}</time>${relChip(r)}<b>${r.label}</b><span class="w">${r.comment ?? r.items[0]?.text ?? ""}</span><small>${relCount(r)}</small></button>`)}</div>${left > 0 ? html`<button class="more">Afficher ${Math.min(left, REL_PAGE)} de plus</button>` : ""}`, (veil) => {
    veil.querySelectorAll(".row").forEach((x) => (x.onclick = () => openRelease(page[+x.dataset.i], key)));
    const m = veil.querySelector(".more"); if (m) m.onclick = () => openMonth(key, shown + REL_PAGE);
  });
}

// The wall holds what its board has room for: 11 sheets a row (10 m of board, one sheet every 0.9 m), 3 rows (the board is 3.3 m high).
// When it is full the oldest sheet comes down. Nothing is lost: every release is also in the register of its month, on the shelf.
const FRISE = { cols: 11, rows: 3, pitch: 0.9, x: -25.56, z0: 151.25, y0: 2.82, dy: 1.05 };
// The shelf: a register is 0.42 m wide, a level is 8.8 m long: 21 months a level, three levels = a little over five years.
export const LEDGERS = { per: 21, x0: -23.85, pitch: 0.42, z: 141.16, y0: 0.62, dy: 0.95 };
// the lecterns: a book is 1.1 wide, a reader before each and one more between two
export const CH_LECT = { x: -19.5, z: 151.7, pitch: 2.8 };
export let chronicles;
// the sheets and the registers are redrawn when a release comes out
function drawChronicle() {
  const b = chronicles; if (b.dyn) dispose(b.dyn);
  for (const st of [b.frise, b.ledgers]) { st.hots.forEach((m) => m.removeFromParent()); st.hots.length = 0; }
  const v = new Vox(), cap = FRISE.cols * FRISE.rows, sheets = RELEASE_LOG.slice(0, cap).reverse();
  sheets.forEach((r, k) => {
    const z = FRISE.z0 - (k % FRISE.cols) * FRISE.pitch, y = F + FRISE.y0 - Math.floor(k / FRISE.cols) * FRISE.dy, c = REL_KIND[r.kind][2], now = relLatest(r.kind) === r;
    v.box(FRISE.x, y, z, 0.03, 0.9, 0.7, "#e9e4d6").box(FRISE.x + 0.01, y + 0.72, z + 0.005, 0.03, 0.175, 0.69, c, true);
    for (let i = 0; i < Math.min(4, r.items.length + 1); i++) v.box(FRISE.x + 0.01, y + 0.56 - i * 0.14, z + 0.08, 0.03, 0.05, 0.54 - (i % 2) * 0.16, "#33333b");
    if (now) v.box(FRISE.x + 0.02, y + 0.84, z + 0.29, 0.06, 0.12, 0.12, "#f5d76e", true);
    hot(b.frise, FRISE.x - 0.05, y, z, 0.2, 0.9, 0.7, { quiet: true, tip: () => fiche(`${REL_KIND[r.kind][0]} ${r.label}`, r.comment ?? r.items[0]?.text ?? "", relRows(r)), click: () => openRelease(r) });
  });
  const months = [...new Set(RELEASE_LOG.map(relMonth))].reverse(), BK = ["#8a2a33", "#1d4f7a", "#1f6a45", "#7a5400", "#3d2a4f", "#26404f"];
  months.forEach((key, k) => {
    const x = LEDGERS.x0 + (k % LEDGERS.per) * LEDGERS.pitch, y = F + LEDGERS.y0 - 0.12 + Math.floor(k / LEDGERS.per) * LEDGERS.dy, list = RELEASE_LOG.filter((r) => relMonth(r) === key), hh = 0.62;
    v.box(x, y, LEDGERS.z, 0.34, hh, 0.42, BK[+key.slice(5) % BK.length]).box(x + 0.05, y + hh - 0.2, LEDGERS.z + 0.42, 0.24, 0.1, 0.02, "#d9b84a", true); posteSpine(v, x, y, LEDGERS.z, 0.34, hh, 0.42, BK[+key.slice(5) % BK.length]);
    hot(b.ledgers, x, y, LEDGERS.z, 0.36, hh, 0.46, { tip: () => fiche(monthName(key), [`version${list.length > 1 ? "s" : ""}`, list.length], Object.keys(REL_KIND).map((kd) => [REL_KIND[kd][1].toLowerCase(), list.filter((r) => r.kind === kd).length]).filter((p) => p[1])), click: () => openMonth(key) });
  });
  b.dyn = add(v.build());
  Object.keys(REL_KIND).forEach((k, i) => b.lecterns[i].set(`${REL_KIND[k][0]} ${relLatest(k)?.label ?? "?"}`));
}
// a release comes out (the live feed's « version » event): its sheet goes up, its lectern turns the page
const REL_SIM = [["fixed", "Une réponse ne part plus deux fois quand Discord tarde à confirmer."], ["changed", "Le tri pèse mieux les messages très courts."], ["new", "Un skill peut être appris depuis un fil."], ["fixed", "La passe reprend seule après une coupure de la base."]];
export function chronicleAdd(kind, label) {
  if (relLatest(kind)?.label === label) return;
  const k = RELEASE_LOG.length % REL_SIM.length, r = mkRelease(kind, label, new Date().toISOString(), null, [REL_SIM[k], REL_SIM[(k + 1) % REL_SIM.length]], ["fix(bot): release of the day"]);
  RELEASE_LOG.unshift(r); drawChronicle(); note("release", `${REL_KIND[kind][1]} ${label}`); snd("bookPlace2", V(-25, 2, 147), 0.8);
}

/* --- La crypte, under the keep: what the site keeps for its admins (Réglages, Accès, Le direct, Carnet, Rangement, Tiroirs, Stockage) --- */
// HOW IT IS PROTECTED (the same in production):
// - The site knows who you are (Discord session) and whether you are an admin or the owner: GET /api/me answers viewer.isAdmin and
//   viewer.isOwner (set by the API middleware, apps/web/src/server/app.ts). For a visitor the game asks nothing more.
// - What the crypt holds comes only from routes that answer 403 to anyone else: GET /api/settings, /api/direct, /api/technique (admins),
//   GET /api/access (the owner alone). The game calls them only once /api/me said admin, so a visitor's browser never holds that data.
// - The stair, the lowered portcullis and the bare vault are public: everyone sees there is a room for the site's admins. Its furniture,
//   its « postes » and every object in them are built from those answers (fillVault): whoever cheats past the gate finds stone walls.
// - The relay that shows the other players carries positions only: they see an admin go down the stair, never what the admin reads.
// - Every action is a card: the site's own question, the row the server writes in the Journal (apps/web/src/server/journal.ts), the route
//   it calls, then « Confirmer ». Nothing changes in one click. Inside, a second lock: the owner's cage (who holds a key, the daily caps).
// In this prototype: Options › « Accès (maquette) », or #admin / #proprio in the address. No call is made: the cards say which one.
export const ADMIN = { level: 0, k: 0, me: "" }; // 0 visitor, 1 admin, 2 owner; me: who signs the Journal rows (made up: Nico the admin, Kurt the owner)
export let ACCESS_FORCED;
// you are down there (the stair's lower half, the passage, the crypt); nobody is before the player exists (ADMIN.ready: setAccess ran)
const below = () => !!ADMIN.ready && player.position.y < CRYPT.top && underCrypt(player.position.x, player.position.z);

// --- the answers of those routes: made-up values in their real shapes (apps/web/src/client/api.ts); fields the crypt never shows are left out ---
const snow = (s) => "13" + String(hash(s)).padStart(16, "0"); // a Discord id, always the same for the same name
const onDay = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const atHour = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const todayAt = (hm) => `${new Date().toISOString().slice(0, 10)}T${hm}:00`;
const hh = (h) => `${String(h).padStart(2, "0")}:00`;
const mo = (bytes) => `${oneDec(bytes / 1e6)} Mo`;
const chLabel = (c) => (c.voice ? `le chat du vocal ${c.name}` : `#${c.name}`); // Settings.tsx, channelLabel
// SettingsView.channels = channel_directory: every channel the bot sees, voice ones too (their text chat). Two were never archived: no house in the bourg
let CHANNELS;
const UNHEARD = ["📢┃annonces", "🎲┃jdr", "🔒┃modération", "Vocal 2"];
const SPONT = [["observateur", "Il ne parle que quand on lui parle."], ["discret", "Au plus 2 interventions spontanées par heure et par salon."], ["normal", "Au plus 5 par heure et par salon."], ["bavard", "Au plus 12 par heure et par salon."]];
const MODEL_TAG = [["Jamais", "Aucune mention du modèle sous ses messages.", "never"], ["En secours", "Ajoute « -# noyau-<modèle> » quand un modèle de secours répond.", "fallback"], ["Toujours", "Ajoute « -# noyau-<modèle> » sous chaque réponse, modèle principal compris.", "always"]];
const CAPS = [["reply", "Réponses"], ["triage", "Tri des messages"], ["analysis", "Analyse des dossiers"], ["vision", "Images et fichiers"], ["voice", "Voix des accueils"], ["web", "Recherche web"]];
// GET /api/settings (SettingsView)
export let SETTINGS;
const capIn = (k) => { const b = SETTINGS.budgets, c = b.choices[k]; return c.source === "site" ? c.usd : b.env[k] ?? b.defaults[k]; }; // BudgetsView.inForce
// GET /api/direct (DirectView): the open screens live in the server's memory (no cap), the keys in screen_keys
let DIRECT;
// GET /api/technique (TechniqueView): the notebook (12 gaps, 7 wishes as WELL says), the tidy's operations, the drawers he opened, the storage
const mkNote = (kind, content, reason, source, createdAt, status = "open", answer = null, answeredAt = null) => ({ id: snow(content), kind, content, reason, label: null, source, status, answer, answeredAt, createdAt });
const mkOp = (memberName, op, ref, details, reason, status, createdAt) => ({ id: snow(ref + op), memberId: snow(memberName), memberName, factId: snow(ref), ref, op, status, reason, details, run: "nightly", createdAt, decidedAt: null, decidedBy: null });
export let TECH;
// GET /api/access (the owner alone): every member and their badge
let ACCESS;

// --- what the server writes in the Journal (journal.ts: SETTING_LABEL, value, settingValue, objectChanges, opLine) ---
const SET_LABEL = { paused: "Pause", spontaneity: "Spontanéité", showFallbackTag: "Montrer le secours", showModelAlways: "Montrer le modèle", showWebSources: "Sources web", botLoopMax: "Réponses d'affilée à un bot", listenedChannelIds: "Salons écoutés", reflectionHours: "Heures des réflexions", tidyDryRun: "Mode d'essai du rangement", voicePresence: "Présence en vocal", budgets: "Plafonds du jour" };
const jValue = (v) => (v === null || v === undefined ? "rien" : typeof v === "boolean" ? (v ? "oui" : "non") : Array.isArray(v) ? (v.length ? v.join(", ") : "rien") : typeof v === "object" ? JSON.stringify(v) : String(v));
const setValue = (k, v) => (k === "spontaneity" ? SPONT[v]?.[0] ?? String(v) : k === "listenedChannelIds" ? `${v.length} salons` : jValue(v));
const stored = (k) => (k === "budgets" ? SETTINGS.budgets.choices : SETTINGS[k]); // what the settings table holds for that key
function journalOf(change) {
  return Object.entries(change).filter(([k, v]) => JSON.stringify(stored(k)) !== JSON.stringify(v)).map(([k, v]) => {
    const a = stored(k), lines = a && typeof a === "object" && !Array.isArray(a) ? [...new Set([...Object.keys(a), ...Object.keys(v)])].filter((x) => JSON.stringify(a[x]) !== JSON.stringify(v[x])).map((x) => `${x} : ${jValue(a[x])} → ${jValue(v[x])}`) : [];
    return lines.length ? html`<p>${SET_LABEL[k]} changés, par ${ADMIN.me}</p><ul>${lines.map((l) => html`<li>${l}</li>`)}</ul>` : html`<p>${SET_LABEL[k]} : ${setValue(k, a)} → ${setValue(k, v)}, par ${ADMIN.me}</p>`;
  });
}
const tidyLine = (o) => { const d = o.details, id = o.ref ? `#${o.ref} ` : ""; return o.op === "move" ? `${id}déplacé de ${d.from ?? "?"} vers ${d.to ?? "?"}` : o.op === "merge" ? `${(d.merged ?? []).map((m) => `#${m.ref}`).join(", ") || "?"} fusionné${(d.merged?.length ?? 0) > 1 ? "s" : ""} dans ${id}: « ${d.after ?? ""} »` : o.op === "delete" ? `${id}retiré : « ${d.before ?? ""} »` : o.op; };
function applySettings(change) { for (const [k, v] of Object.entries(change)) { if (k === "budgets") SETTINGS.budgets.choices = structuredClone(v); else SETTINGS[k] = structuredClone(v); } TECH.tidyDryRun = SETTINGS.tidyDryRun; }

// --- the cards: a change asked from the crypt shows the site's own question, the Journal row(s), the route; nothing happens before « Confirmer » ---
const brief = (body) => JSON.stringify(body, (k, v) => (Array.isArray(v) && v.length > 3 ? `[${v.length} ids]` : v));
const confirmHtml = (q, rows, route, body, ok = "Confirmer") => html`<p class="q">${q}</p><h4>AU JOURNAL</h4><div class="jr">${rows}</div><p class="rt">${route}${body ? " " + brief(body) : ""}</p><div class="acts"><button class="ok">${ok}</button><button class="no">Annuler</button></div>`;
function admCard(content, wire) { showVeil(html`<div class="adm">${content}</div>`, (veil) => { wire?.(veil); veil.querySelectorAll(".no").forEach((x) => (x.onclick = closeCard)); }); }
// « Confirmer »: the change is made (here in the made-up data), the room redrawn from it, the line noted under the « poste »
function onOk(el, fn) { const ok = el.querySelector(".ok"); if (ok) ok.onclick = () => { fn(); closeCard(); fillVault(); snd("metalClick", null, 0.6); }; el.querySelectorAll(".no").forEach((x) => (x.onclick = closeCard)); }
const pickRow = (opts) => html`<div class="pk">${opts.map((o, i) => html`<button data-p="${i}"${o.cur ? html` class="on" disabled` : ""}>${o.label}</button>`)}</div>`;
const onPick = (veil, fn) => veil.querySelectorAll("[data-p]").forEach((x) => (x.onclick = () => { veil.querySelectorAll("[data-p]").forEach((y) => y.classList.toggle("sel", y === x)); fn(x.dataset.p); }));

// 31. the eight units of the page Réglages, left to right as on the site; questions and small texts are the site's (Settings.tsx)
export const LEVERS = [
  { name: "Marche / arrêt", kind: "lever", up: (s) => !s.paused, lamp: (s) => (s.paused ? "#ff9b3d" : "#3ddc84"), state: (s) => [s.paused ? "EN PAUSE" : "EN MARCHE", "En pause, ARCHIVE-9 n'écrit plus rien, mais il écoute et archive toujours."], options: (s) => [{ q: s.paused ? "Relancer ARCHIVE-9 ?" : "Mettre ARCHIVE-9 en pause ?", change: { paused: !s.paused } }] },
  { name: "Spontanéité dans AGENTS", kind: "notch", n: 4, at: (s) => s.spontaneity, state: (s) => [`« ${SPONT[s.spontaneity][0]} »`, SPONT[s.spontaneity][1]], options: (s) => SPONT.map(([name], i) => ({ label: name, cur: i === s.spontaneity, q: `Passer la spontanéité à « ${name} » ?`, change: { spontaneity: i } })) },
  { name: "Réflexions", kind: "dials", state: (s) => `Midi : ${hh(s.reflectionHours.midday)} · Soir : ${hh(s.reflectionHours.evening)}`,
    input: (s) => ["midday", "evening"].map((k, j) => html`<label>${j ? "Soir" : "Midi"} <select data-k="${k}">${Array.from({ length: 24 }, (_, h) => html`<option value="${h}"${h === s.reflectionHours[k] ? " selected" : ""}>${hh(h)}</option>`)}</select></label>`),
    read: (veil, s) => { const r = { ...s.reflectionHours }; veil.querySelectorAll("select").forEach((x) => (r[x.dataset.k] = +x.value)); if (r.midday >= r.evening) return { bad: "Midi doit venir avant le soir." }; const k = r.midday !== s.reflectionHours.midday ? "midday" : r.evening !== s.reflectionHours.evening ? "evening" : null; return k && { q: `Réflexion ${k === "midday" ? "de midi" : "du soir"} à ${hh(r[k])} ?`, change: { reflectionHours: { ...s.reflectionHours, [k]: r[k] } } }; } },
  { name: "Noyau affiché", kind: "notch", n: 3, at: (s) => (s.showModelAlways ? 2 : s.showFallbackTag ? 1 : 0), state: (s) => MODEL_TAG[s.showModelAlways ? 2 : s.showFallbackTag ? 1 : 0][1], options: (s) => MODEL_TAG.map(([name, , v], i) => ({ label: name, cur: i === (s.showModelAlways ? 2 : s.showFallbackTag ? 1 : 0), q: `Afficher le noyau : « ${name} » ?`, change: { showModelAlways: v === "always", showFallbackTag: v !== "never" } })) },
  { name: "Sources web", kind: "lever", up: (s) => s.showWebSources, state: (s) => (s.showWebSources ? "Sous une réponse qui a utilisé le web : les pages lues, ou la recherche faite." : "Ses réponses ne disent pas d'où vient ce qu'il a trouvé sur le web."), options: (s) => [{ q: s.showWebSources ? "Ne plus afficher les sources web sous ses réponses ?" : "Afficher les sources web sous ses réponses ?", change: { showWebSources: !s.showWebSources } }] },
  { name: "Boucle entre bots", kind: "counter", state: (s) => `Après ${s.botLoopMax} réponse${s.botLoopMax > 1 ? "s" : ""} d'affilée à des bots dans un salon, il se tait jusqu'au prochain message d'un humain. Partout, AGENTS compris.`,
    input: (s) => html`<label>D'affilée <input type="number" min="1" max="100" value="${s.botLoopMax}"></label>`,
    read: (veil, s) => { const n = +veil.querySelector(".pk input").value; if (!Number.isInteger(n) || n < 1 || n > 100) return { bad: "Entre 1 et 100." }; return n !== s.botLoopMax && { q: `Arrêter après ${n} réponse${n > 1 ? "s" : ""} d'affilée à un bot ?`, change: { botLoopMax: n } }; } },
  { name: "Rangement des dossiers", kind: "lever", up: (s) => s.tidyDryRun, lamp: (s) => (s.tidyDryRun ? "#f5d76e" : "#3ddc84"), state: (s) => (s.tidyDryRun ? "Mode d'essai : ses fusions et suppressions attendent l'accord d'un admin dans Rangement." : "Il fusionne et supprime seul."), options: (s) => [{ q: s.tidyDryRun ? "Laisser ARCHIVE-9 fusionner et supprimer seul ?" : "Repasser en mode d'essai ?", change: { tidyDryRun: !s.tidyDryRun } }] },
  { name: "Présence en vocal", kind: "lever", up: (s) => s.voicePresence, state: (s) => (!s.voicePresence ? "Il reste hors des salons vocaux." : s.spontaneity === 0 ? "En mode observateur, il reste hors du vocal." : "Il rejoint le salon vocal le plus peuplé, suit le monde et accueille à voix haute qui arrive avec un de ses fragments. Il n'entend rien de ce qui s'y dit."), options: (s) => [{ q: s.voicePresence ? "Garder ARCHIVE-9 hors du vocal ?" : "Laisser ARCHIVE-9 rejoindre le vocal ?", change: { voicePresence: !s.voicePresence } }] },
];
// what a unit says of itself, one line or two
const leverSays = (L, s) => [L.state(s)].flat();
function leverCard(L) {
  const s = SETTINGS, opts = L.options?.(s) ?? [];
  admCard(html`<span class="dr tag">RÉGLAGES</span><h2>${L.name}</h2><p>${leverSays(L, s).map((x, i) => html`${i ? html`<br>` : ""}${x}`)}</p>${L.input ? html`<div class="pk">${L.input(s)}</div>` : opts.length > 1 ? pickRow(opts) : ""}<div class="cf"></div>`, (veil) => {
    const cf = veil.querySelector(".cf"), show = (o) => {
      put(cf, !o ? "" : o.bad ? html`<p class="q">${o.bad}</p>` : confirmHtml(o.q, journalOf(o.change), "POST /api/settings", o.change));
      if (o?.change) onOk(cf, () => { applySettings(o.change); note("crypt", `${L.name} : ${leverSays(L, SETTINGS)[0]}`); });
    };
    if (L.input) veil.querySelectorAll(".pk input, .pk select").forEach((x) => (x.oninput = () => show(L.read(veil, s))));
    else if (opts.length === 1) show(opts[0]);
    else onPick(veil, (i) => show(opts[+i]));
  });
}

// 32. the salons: one card per channel, the list by category, the site's catch-up in two steps (CatchUpSheet)
const heard = (c) => SETTINGS.listenedChannelIds.includes(c.id), ready = (c) => heard(c) && SETTINGS.catchUp.ready.includes(c.id);
function channelCard(c) {
  const s = SETTINGS, on = heard(c), L = chLabel(c);
  const opts = [{ label: on ? "Ne plus écouter" : "Écouter et archiver", q: on ? `Ne plus écouter ${L} ?` : `Écouter et archiver ${L} ?`, change: { listenedChannelIds: on ? s.listenedChannelIds.filter((x) => x !== c.id) : [...s.listenedChannelIds, c.id] } }, ...(ready(c) ? [{ label: "Rattraper", catchUp: true }] : [])];
  admCard(html`<span class="dr tag">SALONS</span><h2>${L}</h2><p>${c.category ?? "Sans catégorie"} · ${on ? "écouté et archivé" : "pas écouté"}${c.isPublic === false ? " · privé" : ""}</p>${ready(c) ? html`<p>Ouvert il y a moins de 7 jours, jamais relu : il peut être rattrapé une fois.</p>` : ""}${pickRow(opts)}<div class="cf"></div>`, (veil) => {
    const cf = veil.querySelector(".cf");
    onPick(veil, (i) => { const o = opts[+i]; if (o.catchUp) return catchUpForm(cf, c); put(cf, confirmHtml(o.q, journalOf(o.change), "POST /api/settings", o.change)); onOk(cf, () => { applySettings(o.change); note("crypt", `${L} : ${on ? "plus écouté" : "écouté"}`); }); });
  });
}
function catchUpForm(cf, c) {
  const max = SETTINGS.catchUp.max, L = chLabel(c);
  put(cf, html`<div class="pk"><label>Messages à relire, ${max} au plus <input type="number" min="1" max="${max}" value="${Math.min(200, max)}"></label><button class="est">Estimer</button></div><p class="rt">POST /api/admin/catchup { channelId, count }</p><div class="cf2"></div>`);
  cf.querySelector(".est").onclick = () => {
    const n = +cf.querySelector("input").value, box = cf.querySelector(".cf2"); if (!Number.isInteger(n) || n < 1 || n > max) { put(box, html`<p class="q">Entre 1 et ${max}.</p>`); return; }
    // the bot answers the estimate (lowUsd, highUsd); made up here
    put(box, confirmHtml(`Coût estimé : ${usd(n * 0.00004)} à ${usd(n * 0.00012)}`, [html`<p>Rattrapage de ${L} : ${n} messages</p>`], "POST /api/admin/catchup/start", { planId: "…" }, "Lancer"));
    onOk(box, () => { SETTINGS.catchUp.ready = SETTINGS.catchUp.ready.filter((x) => x !== c.id); note("crypt", `Rattrapage de ${L} : ${n} messages`); });
  };
}
const PAGE_N = 8; // rows a card shows before « Afficher plus » (the site's lists are bounded the same way)
function channelsCard(cat, shown = PAGE_N) {
  const list = SETTINGS.channels.filter((c) => cat === undefined || (c.category ?? "") === cat), page = list.slice(0, shown), left = list.length - page.length;
  admCard(html`<span class="dr tag">SALONS</span><h2>${cat === undefined ? "Salons qu'il écoute" : cat || "Sans catégorie"}</h2><p>${list.filter(heard).length} sur ${list.length}</p>${page.map((c, i) => html`<button class="row" data-i="${i}"><b>${chLabel(c)}</b><small>${heard(c) ? "écouté" : "pas écouté"}${ready(c) ? " · à rattraper" : ""}</small></button>`)}${left > 0 ? html`<button class="more">Afficher ${Math.min(left, PAGE_N)} de plus</button>` : ""}`, (veil) => {
    veil.querySelectorAll(".row").forEach((x) => (x.onclick = () => channelCard(page[+x.dataset.i])));
    const m = veil.querySelector(".more"); if (m) m.onclick = () => channelsCard(cat, shown + PAGE_N);
  });
}

// 34. the notebook (the owner answers, admins read), the tidy's operations waiting for an admin, the drawers
const NOTE_KIND = [["gap", "Ce qui me manque"], ["wish", "Ce que j'aimerais changer chez moi"]], NOTE_STAMP = { done: "FAIT", later: "PLUS TARD", declined: "REFUSÉ" };
const noteCount = (k) => { const all = TECH.notes.filter((n) => n.kind === k); return [NOTE_KIND.find((x) => x[0] === k)[1], `${all.filter((n) => n.status === "open").length} sans réponse sur ${all.length}`]; };
function notesCard(shown = { gap: 5, wish: 5 }) {
  const own = ADMIN.level > 1, group = ([k, title]) => {
    const all = TECH.notes.filter((n) => n.kind === k), page = all.slice(0, shown[k]), left = all.length - page.length;
    return html`${[html`<h4>${title.toUpperCase()} · ${all.length}</h4>${page.map((n) => html`<div class="ln"><b>${n.content}</b>${NOTE_STAMP[n.status] ? html`<span class="st">${NOTE_STAMP[n.status]}</span>` : ""}${n.reason ? html`<p>${n.reason}</p>` : ""}<p class="d">${onDay(n.createdAt)} · ${n.source === "reflection" ? "en réflexion" : "en conversation"}</p>${n.answer ? html`<p>« ${n.answer} », le ${onDay(n.answeredAt)}</p>` : ""}${own ? html`<button data-n="${n.id}">Répondre</button>` : ""}</div>`)}`,
      left > 0 ? html`<button class="more" data-k="${k}">Afficher ${Math.min(left, 5)} de plus</button>` : ""]}`;
  };
  admCard(html`<span class="dr tag">TECHNIQUE</span><h2>Mon carnet</h2>${own ? "" : html`<p>Seul le propriétaire y répond.</p>`}${NOTE_KIND.map(group)}`, (veil) => {
    veil.querySelectorAll(".more").forEach((x) => (x.onclick = () => notesCard({ ...shown, [x.dataset.k]: shown[x.dataset.k] + 5 })));
    veil.querySelectorAll("[data-n]").forEach((x) => (x.onclick = () => noteCard(TECH.notes.find((n) => n.id === x.dataset.n))));
  });
}
function noteCard(n) {
  const opts = [["done", "Fait"], ["later", "Plus tard"], ["declined", "Refusé"], ["open", "Rouvrir"]].map(([v, label]) => ({ v, label, cur: n.status === v }));
  admCard(html`<span class="dr tag">MON CARNET</span><h2>${n.content}</h2>${n.reason ? html`<p>${n.reason}</p>` : ""}${pickRow(opts)}<label class="ta">Un mot pour lui (optionnel)<textarea maxlength="500">${n.answer ?? ""}</textarea></label><div class="cf"></div>`, (veil) => {
    let status = null; const cf = veil.querySelector(".cf"), ta = veil.querySelector("textarea");
    const show = () => { if (!status) return; const answer = ta.value.trim() || null; put(cf, confirmHtml("Envoyer cette réponse ?", [html`<p>Réponse à une note du carnet, par ${ADMIN.me}</p>`], `POST /api/technique/notes/${n.id}`, { status, answer })); onOk(cf, () => { Object.assign(n, { status, answer, answeredAt: new Date().toISOString() }); note("crypt", `Carnet : « ${n.content} » ${NOTE_STAMP[status] ?? "rouvert"}`); }); };
    onPick(veil, (i) => { status = opts[+i].v; show(); }); ta.oninput = show;
  });
}
const OP_NAME = { merge: "FUSION", delete: "RETRAIT", move: "DÉPLACEMENT" };
const planned = () => TECH.operations.filter((o) => o.status === "planned");
const tidyTip = () => { const p = planned(), n = (op) => p.filter((o) => o.op === op).length; return fiche("Rangement", p.length ? [["en attente d'un accord", p.length], ["fusions", n("merge")], ["retraits", n("delete")]] : "Rien n'attend d'accord", SETTINGS.tidyDryRun ? "Mode d'essai" : "Il fusionne et supprime seul"); };
function tidyCard(shown = 5) {
  const p = planned(), page = p.slice(0, shown), left = p.length - page.length;
  admCard(html`${[html`<span class="dr tag">RANGEMENT</span><h2>En attente d'un accord</h2><p>${SETTINGS.tidyDryRun ? "Mode d'essai : ses fusions et suppressions attendent l'accord d'un admin dans Rangement." : "Il fusionne et supprime seul."}</p>`,
    p.length ? page.map((o) => html`<div class="ln"><b>Dossier de ${o.memberName}</b><span class="st">${OP_NAME[o.op]}</span><p>${tidyLine(o)}</p><p class="d">${o.reason} · ${onDay(o.createdAt)}</p><button data-o="${o.id}" data-a="apply">Appliquer</button><button data-o="${o.id}" data-a="dismiss">Écarter</button></div>`) : html`<p>Rien n'attend d'accord.</p>`,
    html`${left > 0 ? html`<button class="more">Afficher ${Math.min(left, 5)} de plus</button>` : ""}<div class="cf"></div>`]}`, (veil) => {
    const cf = veil.querySelector(".cf"), m = veil.querySelector(".more"); if (m) m.onclick = () => tidyCard(shown + 5);
    veil.querySelectorAll("[data-o]").forEach((x) => (x.onclick = () => {
      const o = TECH.operations.find((y) => y.id === x.dataset.o), apply = x.dataset.a === "apply";
      put(cf, confirmHtml(apply ? "Appliquer ce rangement ?" : "Écarter ce rangement ?", [html`<p>${ADMIN.me} a ${apply ? "validé" : "écarté"} le rangement du dossier de ${o.memberName} : ${tidyLine(o)}</p>`], `POST /api/technique/operations/${o.id}`, { action: x.dataset.a }));
      onOk(cf, () => { Object.assign(o, { status: apply ? "applied" : "dismissed", decidedAt: new Date().toISOString(), decidedBy: ADMIN.me }); note("crypt", `Rangement de ${o.memberName} : ${apply ? "validé" : "écarté"}`); }); cf.scrollIntoView({ block: "nearest" });
    }));
  });
}
function drawersCard(shown = PAGE_N) {
  const dw = TECH.drawers, page = dw.slice(0, shown), left = dw.length - page.length;
  admCard(html`<span class="dr tag">TIROIRS</span><h2>Les tiroirs que j'ai ouverts</h2>${page.map((d) => html`<div class="ln"><b>${d.label}</b><small>${d.count} fragments · ${d.owner ? `perso, ${d.owner}` : "commun"} · ${onDay(d.created_at)}</small>${d.reason ? html`<p>${d.reason}</p>` : ""}</div>`)}${left > 0 ? html`<button class="more">Afficher ${Math.min(left, PAGE_N)} de plus</button>` : ""}`, (veil) => { const m = veil.querySelector(".more"); if (m) m.onclick = () => drawersCard(shown + PAGE_N); });
}

// 35. the live: a screen's card (reload, test), all of them at once (id « all »), a key's card (revoke), the keys and a new one
const screenLine = (scr) => `${scr.kind === "kiosque" ? "Kiosque" : "Navigateur"} depuis ${atHour(scr.since)} · son ${scr.sound ? "allumé" : "coupé"}${scr.music ? ` · ${scr.music}` : ""}`;
function screenCard(scr) {
  const id = scr?.id ?? "all", who = scr ? `« ${scr.name} »` : "tous les écrans";
  const opts = [{ cmd: "reload", label: scr ? "Recharger" : "Recharger tous les écrans", q: `Recharger ${who} ?` }, { cmd: "test", label: "Envoyer un test", q: `Envoyer un test à ${who} ?` }];
  admCard(html`<span class="dr tag">LE DIRECT</span><h2>${scr ? scr.name : "Les écrans branchés"}</h2><p>${scr ? screenLine(scr) : `${DIRECT.screens.length} en ce moment`}</p>${pickRow(opts)}<div class="cf"></div>`, (veil) => {
    const cf = veil.querySelector(".cf");
    onPick(veil, (i) => { const o = opts[+i]; put(cf, confirmHtml(o.q, [html`<p>Commande envoyée au direct : ${o.cmd}, par ${ADMIN.me}</p>`], `POST /api/direct/screens/${id}/${o.cmd}`)); onOk(cf, () => note("crypt", `${scr ? scr.name : "Tous les écrans"} : ${o.cmd === "reload" ? "rechargé" : "test envoyé"}`)); });
  });
}
function screensCard(shown = PAGE_N) {
  const list = DIRECT.screens, page = list.slice(0, shown), left = list.length - page.length;
  admCard(html`<span class="dr tag">LE DIRECT</span><h2>Les écrans branchés</h2><p>${list.length} en ce moment</p>${page.map((x, i) => html`<button class="row" data-i="${i}"><b>${x.name}</b><small>${screenLine(x)}</small></button>`)}${left > 0 ? html`<button class="more">Afficher ${Math.min(left, PAGE_N)} de plus</button>` : ""}`, (veil) => {
    veil.querySelectorAll(".row").forEach((x) => (x.onclick = () => screenCard(page[+x.dataset.i]))); const m = veil.querySelector(".more"); if (m) m.onclick = () => screensCard(shown + PAGE_N);
  });
}
const keyLine = (k) => `À ${k.owner} · créée le ${onDay(k.createdAt)} · ${k.lastUsedAt ? `servie le ${onDay(k.lastUsedAt)} à ${atHour(k.lastUsedAt)}` : "jamais servie"}`;
function keyCard(k) {
  admCard(html`<span class="dr tag">LE DIRECT</span><h2>Clé « ${k.name} »</h2><p>${keyLine(k)}</p>${pickRow([{ label: "Révoquer" }])}<div class="cf"></div>`, (veil) => {
    const cf = veil.querySelector(".cf");
    onPick(veil, () => { put(cf, html`<p>Les kiosques qui s'en servent se déconnectent dans la minute.</p>${confirmHtml(`Révoquer la clé de ${k.name} ?`, [html`<p>Clé d'écran retirée : ${k.name}</p><p class="d">Par ${ADMIN.me}</p>`], `POST /api/direct/keys/${k.id}/revoke`)}`); onOk(cf, () => { DIRECT.keys = DIRECT.keys.filter((x) => x !== k); DIRECT.screens = DIRECT.screens.filter((x) => x.keyId !== k.id); note("crypt", `Clé « ${k.name} » retirée`); }); });
  });
}
function keysCard(shown = PAGE_N) {
  const list = DIRECT.keys, page = list.slice(0, shown), left = list.length - page.length;
  admCard(html`<span class="dr tag">LE DIRECT</span><h2>Les clés</h2>${page.map((k, i) => html`<button class="row" data-i="${i}"><b>${k.name}</b><small>${keyLine(k)}</small></button>`)}${left > 0 ? html`<button class="more">Afficher ${Math.min(left, PAGE_N)} de plus</button>` : ""}<div class="pk"><label>Nouvelle clé <input type="text" maxlength="40" value="${DIRECT.nextName}"></label><button class="mk">Créer</button></div><div class="cf"></div>`, (veil) => {
    veil.querySelectorAll(".row").forEach((x) => (x.onclick = () => keyCard(page[+x.dataset.i]))); const m = veil.querySelector(".more"); if (m) m.onclick = () => keysCard(shown + PAGE_N);
    const cf = veil.querySelector(".cf");
    veil.querySelector(".mk").onclick = () => { const name = veil.querySelector(".pk input").value.trim(); if (!name) return; put(cf, confirmHtml(`Créer la clé « ${name} » ?`, [html`<p>Clé d'écran créée : ${name}</p><p class="d">Par ${ADMIN.me}</p>`], "POST /api/direct/keys", { name })); onOk(cf, () => { DIRECT.keys.push({ id: `key-${DIRECT.keys.length + 9}`, name, owner: ADMIN.me, createdAt: new Date().toISOString(), lastUsedAt: null }); note("crypt", `Clé « ${name} » créée`); }); };
  });
}

// 30. the second lock, the owner's alone: who holds a key (GET /api/access) and the daily caps (only the owner sets them, 403 otherwise)
function accessCard(shown = PAGE_N) {
  const admins = ACCESS.filter((m) => m.isAdmin || m.isOwner), others = ACCESS.filter((m) => !m.isAdmin && !m.isOwner), page = others.slice(0, shown), left = others.length - page.length;
  const row = (m, act) => html`<div class="ln"><b>${m.name}</b>${m.isOwner ? html`<span class="st">PROPRIÉTAIRE</span>` : m.isAdmin ? html`<span class="st">ADMIN</span>` : ""}${act ? html`<button data-m="${m.id}">${act}</button>` : ""}</div>`;
  admCard(html`<span class="dr tag">ACCÈS</span><h2>Qui peut régler ARCHIVE-9</h2>${admins.map((m) => row(m, m.isOwner ? "" : "Retirer le badge"))}<h4>LES AUTRES MEMBRES · ${others.length}</h4>${page.map((m) => row(m, "Lui donner un badge"))}${left > 0 ? html`<button class="more">Afficher ${Math.min(left, PAGE_N)} de plus</button>` : ""}<div class="cf"></div>`, (veil) => {
    const cf = veil.querySelector(".cf"), m = veil.querySelector(".more"); if (m) m.onclick = () => accessCard(shown + PAGE_N);
    veil.querySelectorAll("[data-m]").forEach((x) => (x.onclick = () => {
      const who = ACCESS.find((y) => y.id === x.dataset.m), admin = !who.isAdmin;
      put(cf, confirmHtml(who.isAdmin ? `Retirer les droits d'admin à ${who.name} ?` : `Nommer ${who.name} admin ?`, [html`<p>${admin ? "Devient admin du site" : "N'est plus admin du site"}</p><p class="d">Pour ${who.name} · Par ${ADMIN.me}</p>`], "POST /api/access", { memberId: who.id, admin }));
      onOk(cf, () => { who.isAdmin = admin; note("crypt", `${who.name} : ${admin ? "devient admin" : "n'est plus admin"}`); }); cf.scrollIntoView({ block: "nearest" });
    }));
  });
}
function capCard(key, label) {
  const b = SETTINGS.budgets, c = b.choices[key], env = b.env[key], def = b.defaults[key];
  admCard(html`<span class="dr tag">PLAFONDS</span><h2>${label}</h2><p>${usd(b.spent[key] ?? 0)} sur 24 h · plafond ${usd(capIn(key))}<br>.env : ${env === undefined ? `vide, ${usd(def)} par défaut` : usd(env)}</p><div class="pk"><button data-p="0"${c.source === "env" ? html` class="on" disabled` : ""}>Celui du .env</button><label>Celui du site <input type="number" min="0" step="0.05" value="${c.usd}"></label></div><div class="cf"></div>`, (veil) => {
    const cf = veil.querySelector(".cf"), show = (choice) => {
      if (JSON.stringify(choice) === JSON.stringify(c)) { cf.replaceChildren(); return; }
      const change = { budgets: { ...b.choices, [key]: choice } }, now = choice.source === "site" ? choice.usd : env ?? def;
      put(cf, confirmHtml(`${label} : plafond à ${usd(now)} par jour ?`, journalOf(change), "POST /api/settings", change));
      onOk(cf, () => { applySettings(change); note("crypt", `${label} : plafond à ${usd(now)}`); });
    };
    onPick(veil, () => show({ source: "env", usd: c.usd })); veil.querySelector(".pk input").oninput = (e) => { const n = +e.target.value; if (e.target.value !== "" && n >= 0) show({ source: "site", usd: n }); };
  });
}

// --- the place: a stone box under the keep (CRYPT, 25-land.js), 20 × 24 m = 480 m², 4.5 m under the ceiling. Public, and bare. ---
// The stair is in the court along the keep's east wall (x 12 to 16, z -34 to -18), its gate on the lane: far from the throne.
export let vault;

// --- the furniture: built from what the admin routes answer, nothing for a visitor ---
function clearVault() {
  const b = vault; if (b.inside) { dispose(b.inside); b.inside = null; }
  for (const m of b.lamps) dispose(m); b.lamps.length = 0; b.blink.length = 0;
  for (const q of b.dyn) dyn.splice(dyn.indexOf(q), 1); b.dyn.length = 0;
  for (const st of b.stations) { st.hots.forEach((m) => m.removeFromParent()); st.hots.length = 0; }
}
// added to by stations-extra.js: the vault is first filled before that file is ready
export let fillVault = function () {
  clearVault(); if (!ADMIN.level) return;
  const v = new Vox(), Y = CRYPT.y + F, block = (x, y, z, w, h, d) => { const q = [x, y, z, x + w, y + h, z + d]; dyn.push(q); vault.dyn.push(q); };
  fillLevers(v, Y, block); fillBourg(v, Y, block); fillCellar(v, Y, block); fillDesk(v, Y, block); fillScreens(v, Y, block); fillCage(v, Y, block);
  vault.inside = add(v.build());
};
// 31. the console along the north wall: eight units of 1.3 m, as many as the page Réglages has (the caps are the owner's, in the cage)
function fillLevers(v, Y, block) {
  const st = vault.levers, s = SETTINGS, z0 = -37.5, top = Y + 1, iron = "#2b2b35";
  v.box(-5.3, Y, z0, 10.6, 1, 1.2, "#3a3a44").box(-5.4, top, z0 - 0.05, 10.8, 0.1, 1.3, iron).box(-5.3, top, z0, 10.6, 1.4, 0.22, "#2f2f38"); block(-5.4, Y, z0, 10.8, 2.5, 1.3);
  LEVERS.forEach((L, i) => {
    const x = -5.3 + i * 1.325, cx = x + 0.66, py = top + 0.1;
    v.box(x + 0.06, py, z0 + 0.4, 1.2, 0.04, 0.7, "#4d4d58").box(x + 0.2, top + 1.05, z0 + 0.22, 0.9, 0.2, 0.03, "#e9e4d6");
    if (L.kind === "lever") { const up = L.up(s); v.box(cx - 0.2, py, z0 + 0.6, 0.4, 0.12, 0.4, "#5d5d68").box(cx - 0.05, py + 0.12, up ? z0 + 0.6 : z0 + 0.84, 0.1, 0.7, 0.1, "#d9b84a").box(cx - 0.1, py + 0.8, up ? z0 + 0.57 : z0 + 0.81, 0.2, 0.18, 0.16, "#b3202f"); }
    if (L.kind === "notch") { const k = L.at(s), gap = 1.04 / L.n; for (let j = 0; j < L.n; j++) v.box(x + 0.14 + j * gap, py, z0 + 0.7, gap * 0.7, j === k ? 0.22 : 0.08, 0.3, j === k ? "#f5d76e" : "#6b6b75", j === k); }
    if (L.kind === "dials") [s.reflectionHours.midday, s.reflectionHours.evening].forEach((hr, j) => { const dx = x + 0.12 + j * 0.56, a = ((hr % 12) / 12) * Math.PI * 2; v.box(dx, top + 0.3, z0 + 0.22, 0.48, 0.48, 0.04, "#e9e4d6").box(dx + 0.21, top + 0.51, z0 + 0.26, 0.06, 0.06, 0.03, iron).box(dx + 0.21 + Math.sin(a) * 0.13, top + 0.51 + Math.cos(a) * 0.13, z0 + 0.26, 0.06, 0.06, 0.03, "#b3202f"); });
    if (L.kind === "counter") { const t = String(s.botLoopMax), px = 0.07; v.box(x + 0.2, top + 0.3, z0 + 0.22, 0.9, 0.5, 0.02, "#16161c"); [...t].forEach((ch, c) => { const m = GLYPH[ch]; for (let q = 0; q < 15; q++) if (m[q] === "1") v.box(cx - (t.length * 0.28) / 2 + c * 0.28 + (q % 3) * px, top + 0.68 - Math.floor(q / 3) * px, z0 + 0.245, px, px, 0.02, "#f5d76e", true); }); }
    const lamp = L.lamp?.(s) ?? (L.up?.(s) ? "#3ddc84" : null); v.box(x + 1.02, top + 0.8, z0 + 0.2, 0.18, 0.18, 0.05, lamp ?? "#3a3a44", !!lamp);
    hot(st, x + 0.03, top, z0, 1.28, 1.4, 1.25, { tip: () => fiche(L.name, ...(L.kind === "dials" ? [["Midi", hh(s.reflectionHours.midday)], ["Soir", hh(s.reflectionHours.evening)]] : leverSays(L, s))), verb: "Régler", click: () => leverCard(L) });
  });
}
// 32. the bourg on a table of 9.2 × 3.6 m, at the scale where its box fits (about 1:20); one lantern per channel of the directory.
// A channel with a house in the bourg has its lantern at its door; the others (never archived, voice chats) stand on the quay along
// the front edge: 18 at 0.45 m, more and the step tightens to share the 8.4 m.
function fillBourg(v, Y, block) {
  const st = vault.bourg, s = SETTINGS, iron = "#2b2b35", T0 = Y + 0.86, tx = -4.6, tz = -29, TW = 9.2, TD = 3.6, mw = TW - 0.4, md = TD - 1.05;
  v.box(tx, T0 - 0.12, tz, TW, 0.12, TD, "#5a3a1e"); for (const [a, c] of [[0.1, 0.1], [TW - 0.3, 0.1], [0.1, TD - 0.3], [TW - 0.3, TD - 0.3]]) v.box(tx + a, Y, tz + c, 0.2, 0.74, 0.2, "#4a2f18");
  block(tx, Y, tz, TW, 0.9, TD); v.box(tx + 0.2, T0, tz + 0.2, mw, 0.02, md, "#3f6e36").box(tx + 0.2, T0, tz + TD - 0.75, mw, 0.03, 0.55, "#6b4527");
  const town = buildings.filter((x) => x.kind === "salon" || x.kind === "private"), q = [Math.min(...town.map((x) => x.x0)) - 4, Math.min(...town.map((x) => x.z0)) - 4, Math.max(...town.map((x) => x.x0 + x.w)) + 4, Math.max(...town.map((x) => x.z0 + x.d)) + 4];
  const k = Math.min(mw / (q[2] - q[0]), md / (q[3] - q[1])), ox = tx + 0.2 + (mw - (q[2] - q[0]) * k) / 2, oz = tz + 0.2 + (md - (q[3] - q[1]) * k) / 2, at = (x, z) => [ox + (x - q[0]) * k, oz + (z - q[1]) * k];
  for (const rz of ROADS) { const [a, c] = at(q[0], rz - 3), [e] = at(q[2], rz); v.box(a, T0 + 0.02, c, e - a, 0.01, 6 * k, "#b8ae96"); }
  { const [a, c] = at(-3, q[1]), [, e] = at(3, q[3]); v.box(a, T0 + 0.02, c, 6 * k, 0.01, e - c, "#b8ae96"); }
  for (const x of town) { const [a, c] = at(x.x0, x.z0), pv = x.kind === "private"; v.box(a, T0 + 0.02, c, x.w * k, 0.16, x.d * k, pv ? "#5d5d68" : "#ecdcb8").box(a - 0.02, T0 + 0.18, c - 0.02, x.w * k + 0.04, 0.06, x.d * k + 0.04, pv ? "#3a3a44" : "#8a2a33"); }
  const privs = town.filter((x) => x.kind === "private"), privCh = s.channels.filter((c) => c.isPublic === false);
  const home = (c) => (c.voice ? null : c.isPublic === false ? privs[privCh.indexOf(c)] : town.find((x) => x.kind === "salon" && x.c.name === c.name)) ?? null;
  const quay = s.channels.filter((c) => !home(c)), pitch = Math.min(0.45, (mw - 0.4) / Math.max(1, quay.length));
  const lantern = (x, z, c) => {
    const lit = heard(c), r = ready(c);
    v.box(x - 0.02, T0, z - 0.02, 0.04, 0.34, 0.04, iron).box(x - 0.07, T0 + 0.34, z - 0.07, 0.14, 0.03, 0.14, iron).box(x - 0.055, T0 + 0.375, z - 0.055, 0.11, 0.13, 0.11, lit && !r ? "#f5d76e" : "#3a3a44", lit && !r).box(x - 0.07, T0 + 0.505, z - 0.07, 0.14, 0.03, 0.14, iron);
    if (r) { const m = mesh(0.125, 0.135, 0.125, "#f5d76e", true); m.position.set(x, T0 + 0.44, z); add(m); vault.lamps.push(m); vault.blink.push(m); }
    hot(st, x - 0.2, T0, z - 0.2, 0.4, 0.6, 0.4, { quiet: !r, tip: () => fiche(chLabel(c), lit ? "Écouté et archivé" : "Pas écouté", r ? "À rattraper : ouvert il y a moins de 7 jours, jamais relu" : ""), click: () => channelCard(c) });
  };
  for (const c of s.channels) { const hm = home(c); if (hm) { const [a, cz] = at(hm.door.x, hm.door.z); lantern(a, cz, c); } }
  quay.forEach((c, i) => lantern(tx + 0.4 + pitch / 2 + i * pitch, tz + TD - 0.48, c));
  // the brass plates on the table's front edge: one per category, as the site groups the salons
  const cats = [...new Set(s.channels.map((c) => c.category ?? ""))], pw = (mw - 0.1 * (cats.length - 1)) / cats.length;
  hot(st, tx, Y, tz, TW, 0.74, TD - 0.1, { tip: () => fiche("Salons qu'il écoute", [`sur ${s.channels.length}`, s.channels.filter(heard).length]), click: () => channelsCard() });
  cats.forEach((cat, i) => { const x = tx + 0.2 + i * (pw + 0.1), list = s.channels.filter((c) => (c.category ?? "") === cat); v.box(x, T0 - 0.1, tz + TD, pw, 0.08, 0.02, "#d9b84a"); hot(st, x, T0 - 0.3, tz + TD - 0.1, pw, 0.3, 0.2, { tip: () => fiche(cat || "Sans catégorie", [`sur ${list.length} écoutés`, list.filter(heard).length]), click: () => channelsCard(cat) }); });
}
// 33. the cellar along the west wall: the API lists 14 tables at most; a barrel's diameter grows with the cube root of its bytes (its
// volume is the weight), the heaviest 1.5 m, none under 0.35 m (about 45 px from the « poste »: still something you can point at).
// One row holds 16.6 m; fourteen barrels as big as the heaviest (14 × 1.72) would not fit: the row then goes on, on a rack above.
export const CELLAR = { x: -9.5, z0: -37.2, z1: -20.6, gap: 0.22, max: 1.5, min: 0.35, rack: 2 };
function fillCellar(v, Y, block) {
  const st = vault.cellar, { counts, tables } = TECH.storage, rest = Math.max(0, +counts.database_bytes - tables.reduce((n, t) => n + t.bytes, 0));
  const all = [...tables, { name: "tout le reste", bytes: rest, rest: true }], big = Math.max(...all.map((t) => t.bytes));
  let z = CELLAR.z0, tier = 0;
  for (const t of all) {
    const d = Math.max(CELLAR.min, CELLAR.max * Math.cbrt(t.bytes / big)), h = t.rest ? d * 0.8 : d * 1.25;
    if (z + d > CELLAR.z1 && !tier) { tier = 1; z = CELLAR.z0; v.box(CELLAR.x - 0.05, Y + CELLAR.rack - 0.1, CELLAR.z0 - 0.1, 1.7, 0.1, CELLAR.z1 - CELLAR.z0 + 0.2, "#4a2f18"); for (const zz of [CELLAR.z0, CELLAR.z1 - 0.1]) v.box(CELLAR.x + 1.5, Y, zz, 0.12, CELLAR.rack, 0.12, "#4a2f18"); }
    const y = Y + tier * CELLAR.rack, x = CELLAR.x;
    v.box(x, y, z, d, h, d, t.rest ? "#6b5a3a" : "#8a6a3a").box(x - 0.03, y + h * 0.15, z - 0.03, d + 0.06, 0.07, d + 0.06, "#3a3a44").box(x - 0.03, y + h * 0.8, z - 0.03, d + 0.06, 0.07, d + 0.06, "#3a3a44").box(x + 0.04, y + h, z + 0.04, d - 0.08, 0.03, d - 0.08, "#6b4527").box(x + d, y + h * 0.42, z + d * 0.2, 0.02, Math.min(0.2, h * 0.2), d * 0.6, "#e9e4d6");
    if (!tier) block(x, y, z, d, h, d);
    hot(st, x, y, z, d, h, d, { tip: () => fiche(t.name, t.rest ? ["les autres tables", mo(t.bytes)] : [["lignes", fr(t.rows)], ["", mo(t.bytes)]]) });
    z += d + CELLAR.gap;
  }
  // « Ses yeux », the site's gauge: 20 cells, the share of images described; the files read beside it
  const imgs = +counts.images, seen = +counts.images_described, lit = imgs ? Math.round((20 * seen) / imgs) : 0, pz = -28.1, py = Y + 2.4;
  v.box(-9.62, py, pz, 0.06, 1.25, 3, "#16161c").box(-9.58, py + 0.88, pz + 1.15, 0.05, 0.26, 0.7, "#e9e4d6").box(-9.56, py + 0.94, pz + 1.4, 0.04, 0.14, 0.2, "#1d4f7a", true);
  for (let i = 0; i < 20; i++) v.box(-9.58, py + 0.14 + Math.floor(i / 10) * 0.34, pz + 0.16 + (i % 10) * 0.27, 0.04, 0.26, 0.22, i < lit ? "#7cc4ff" : "#3a3a44", i < lit);
  hot(st, -9.7, py, pz, 0.3, 1.25, 3, { tip: () => fiche("Ses yeux", [`images décrites sur ${fr(imgs)}`, fr(seen)], [`fichiers lus sur ${counts.files}`, counts.files_read]) });
}
// 34. the desk by the south wall: the notebook (a line per note still waiting, 8 a page at most), the tray, the drawers' cabinet (16 fronts)
function fillDesk(v, Y, block) {
  const st = vault.desk, top = Y + 0.85, wood = "#4a2f18", dw = TECH.drawers, open = (k) => TECH.notes.filter((n) => n.kind === k && n.status === "open").length;
  v.box(2.4, top - 0.12, -16.6, 4.8, 0.12, 1.4, "#6b4527"); for (const [a, c] of [[0.1, 0.1], [4.5, 0.1], [0.1, 1.1], [4.5, 1.1]]) v.box(2.4 + a, Y, -16.6 + c, 0.2, 0.73, 0.2, wood); block(2.4, Y, -16.6, 4.8, 0.9, 1.4);
  v.box(4.3, Y + 0.45, -17.7, 0.7, 0.08, 0.7, "#6b4527"); for (const [a, c] of [[0.05, 0.05], [0.55, 0.05], [0.05, 0.55], [0.55, 0.55]]) v.box(4.3 + a, Y, -17.7 + c, 0.1, 0.45, 0.1, wood); block(4.3, Y, -17.7, 0.7, 0.6, 0.7);
  v.box(2.7, top, -16.3, 0.6, 0.05, 0.85, "#e9e4d6").box(3.32, top, -16.3, 0.6, 0.05, 0.85, "#e0d9c6").box(3.29, top + 0.05, -16.3, 0.06, 0.02, 0.85, "#b3202f");
  ["gap", "wish"].forEach((k, j) => { for (let i = 0; i < Math.min(8, open(k)); i++) v.box(2.78 + j * 0.62, top + 0.052, -16.2 + i * 0.09, 0.44, 0.01, 0.04, "#33333b"); });
  hot(st, 2.6, top - 0.05, -16.4, 1.45, 0.3, 1.05, { tip: () => fiche("Mon carnet", noteCount("gap"), noteCount("wish")), click: () => notesCard() });
  v.box(4.6, top, -16.4, 1.3, 0.04, 1, "#3a3a44"); for (const [a, c, w, d] of [[0, 0, 1.3, 0.05], [0, 0.95, 1.3, 0.05], [0, 0, 0.05, 1], [1.25, 0, 0.05, 1]]) v.box(4.6 + a, top, -16.4 + c, w, 0.16, d, "#3a3a44");
  planned().slice(0, 10).forEach((o, i) => v.box(4.7 + (i % 2) * 0.04, top + 0.04 + i * 0.03, -16.3, 1.05, 0.025, 0.8, o.op === "delete" ? "#e0c4c4" : "#e9e4d6"));
  hot(st, 4.55, top - 0.05, -16.45, 1.4, 0.5, 1.1, { tip: tidyTip, click: () => tidyCard() });
  const cx = 7.7, cz = -14.85; v.box(cx, Y, cz, 1.9, 2.1, 0.8, "#5a3a1e"); block(cx, Y, cz, 1.9, 2.1, 0.8);
  for (let i = 0; i < 16; i++) {
    const x = cx + 0.08 + (i % 4) * 0.45, y = Y + 0.2 + (3 - Math.floor(i / 4)) * 0.47, d = dw[i];
    v.box(x, y, cz - 0.04, 0.38, 0.38, 0.04, d ? "#8a6a3a" : "#4a2f18");
    if (d) { v.box(x + 0.1, y + 0.24, cz - 0.06, 0.18, 0.08, 0.02, d.owner ? "#b3202f" : "#d9b84a").box(x + 0.15, y + 0.1, cz - 0.07, 0.08, 0.06, 0.03, "#2b2b35"); hot(st, x, y, cz - 0.12, 0.38, 0.38, 0.1, { quiet: true, tip: () => fiche(d.label, ["fragments", d.count, onDay(d.created_at)], d.owner ? ["perso", d.owner] : "commun"), click: () => drawersCard() }); }
  }
  hot(st, cx, Y, cz - 0.1, 1.9, 2.1, 0.9, { tip: () => fiche("Les tiroirs que j'ai ouverts", ["", dw.length], ["dont perso", dw.filter((d) => d.owner).length]), click: () => drawersCard() });
}
// 35. the east wall, between its pilasters: 8 frames (2 bays × 2 × 2 rows); more open screens and the last frame says how many more.
// Under them a rail of 18 hooks at 0.5 m, one key each; the button in front speaks to all the screens at once.
const REGIE = { x: 9.55, bays: [-28.6, -23.6], fw: 1.9, fh: 1.1, rows: [1.6, 2.9], hook: 0.5, z0: -28.4 };
function fillScreens(v, Y, block) {
  const st = vault.screens, D = DIRECT, iron = "#2b2b35", slots = [];
  for (const ry of REGIE.rows) for (const bz of REGIE.bays) for (let c = 0; c < 2; c++) slots.push([Y + ry, bz + 0.15 + c * (REGIE.fw + 0.2)]);
  const over = D.screens.length > slots.length;
  slots.forEach(([y, z], i) => {
    const scr = D.screens[i], more = over && i === slots.length - 1, x = REGIE.x;
    v.box(x, y, z, 0.12, REGIE.fh, REGIE.fw, iron).box(x - 0.03, y + 0.08, z + 0.08, 0.03, REGIE.fh - 0.16, REGIE.fw - 0.16, more ? "#3a3a44" : scr ? (scr.kind === "kiosque" ? "#5c1420" : "#1d3a5c") : "#16161c", !!scr);
    if (more) { const t = `${D.screens.length - slots.length + 1}`, px = 0.08; [...t].forEach((ch, c) => { const m = GLYPH[ch]; for (let q2 = 0; q2 < 15; q2++) if (m[q2] === "1") v.box(x - 0.05, y + 0.75 - Math.floor(q2 / 3) * px, z + 0.7 + c * 0.32 + (q2 % 3) * px, 0.02, px, px, "#e9e4d6", true); }); hot(st, x - 0.2, y, z, 0.35, REGIE.fh, REGIE.fw, { tip: () => fiche(`${D.screens.length - slots.length + 1} écrans de plus`), click: () => screensCard() }); return; }
    if (!scr) return;
    v.box(x - 0.05, y + 0.62, z + 0.3, 0.02, 0.3, 1.3, scr.kind === "kiosque" ? "#ffd166" : "#7cc4ff", true); if (scr.sound) v.box(x - 0.05, y + 0.18, z + 1.5, 0.02, 0.2, 0.2, "#3ddc84", true);
    hot(st, x - 0.2, y, z, 0.35, REGIE.fh, REGIE.fw, { tip: () => fiche(scr.name, [scr.kind === "kiosque" ? "Kiosque" : "Navigateur", "", `depuis ${atHour(scr.since)}`], ["son", scr.sound ? "allumé" : "coupé"], scr.music), click: () => screenCard(scr) });
  });
  v.box(REGIE.x - 0.02, Y + 1.12, REGIE.z0 - 0.2, 0.06, 0.06, 18 * REGIE.hook + 0.2, iron);
  D.keys.slice(0, 18).forEach((k, i) => {
    const z = REGIE.z0 + i * REGIE.hook + 0.25, c = k.lastUsedAt ? "#d9b84a" : "#8d8d98", x = REGIE.x - 0.04;
    v.box(x, Y + 0.95, z - 0.08, 0.04, 0.16, 0.16, c).box(x, Y + 0.6, z - 0.02, 0.04, 0.36, 0.05, c).box(x, Y + 0.6, z + 0.03, 0.04, 0.1, 0.08, c);
    hot(st, x - 0.15, Y + 0.55, z - 0.2, 0.3, 0.65, 0.4, { tip: () => fiche(`Clé « ${k.name} »`, ["À", k.owner], ["créée", "", `le ${onDay(k.createdAt)}`], k.lastUsedAt ? ["servie", "", `le ${onDay(k.lastUsedAt)} à ${atHour(k.lastUsedAt)}`] : "jamais servie"), click: () => keyCard(k) });
  });
  hot(st, REGIE.x - 0.1, Y + 1.05, REGIE.z0 - 0.2, 0.2, 0.2, 18 * REGIE.hook + 0.2, { tip: () => fiche("Les clés", ["", D.keys.length]), click: () => keysCard() });
  v.box(8.4, Y, -24.5, 0.8, 1.05, 1, "#3a3a44").box(8.35, Y + 1.05, -24.55, 0.9, 0.08, 1.1, iron).box(8.6, Y + 1.13, -24.2, 0.4, 0.14, 0.4, "#b3202f").box(8.65, Y + 1.27, -24.15, 0.3, 0.06, 0.3, "#ffd166", true); block(8.35, Y, -24.55, 0.9, 1.2, 1.1);
  hot(st, 8.35, Y, -24.55, 0.9, 1.4, 1.1, { tip: () => fiche("Les écrans branchés", ["en ce moment", D.screens.length]), click: () => screenCard(null) });
}
// 30. the cage in the south-west corner (4.5 × 5.5 m): bars to the ribs, its own gate. For an admin it stays shut and nothing of the
// owner's is in it (GET /api/access answers 403); for the owner it opens on the key board (12 hooks) and the six caps' dials.
function fillCage(v, Y, block) {
  const st = vault.cage, own = ADMIN.level > 1, iron = "#2b2b35", gx = -5.5, gz = -19.5, z1 = CRYPT.z1, hb = CRYPT.top - 0.4 - Y, door = [-17.6, -15.6];
  for (let x = -9.5; x < gx; x += 0.6) v.box(x, Y, gz - 0.04, 0.08, hb, 0.08, iron);
  for (let z = gz + 0.3; z < z1 - 0.05; z += 0.6) { const inDoor = z > door[0] && z < door[1]; if (!(inDoor && own)) v.box(gx - 0.04, Y, z, 0.08, hb, 0.08, inDoor ? "#3a3a44" : iron); }
  for (const y of [Y + 0.9, Y + 2.6]) v.box(-9.6, y, gz - 0.07, gx + 9.6, 0.12, 0.14, iron).box(gx - 0.07, y, gz, 0.14, 0.12, z1 - gz, iron);
  block(-9.6, Y, gz - 0.1, gx + 9.6, hb, 0.2); block(gx - 0.1, Y, gz, 0.2, hb, door[0] - gz); block(gx - 0.1, Y, door[1], 0.2, hb, z1 - door[1]); if (!own) block(gx - 0.1, Y, door[0], 0.2, hb, door[1] - door[0]);
  // the chest on its dais: its lid shut with a gold padlock, or open
  const cx = -8.8, cz = -17.5, cy = Y + 0.2;
  v.box(-9.4, Y, -17.9, 2.6, 0.2, 1.8, "#7d7d8c").box(cx, cy, cz, 1.4, 0.65, 0.9, "#6b4527").box(cx - 0.03, cy + 0.2, cz - 0.03, 1.46, 0.08, 0.96, "#d9b84a"); block(-9.4, Y, -17.9, 2.6, 1.2, 1.8);
  if (!own) {
    v.box(cx - 0.03, cy + 0.65, cz - 0.03, 1.46, 0.28, 0.96, "#5a3a1e").box(cx + 0.6, cy + 0.42, cz - 0.08, 0.22, 0.28, 0.06, "#d9b84a").box(gx - 0.22, Y + 1.0, -16.9, 0.12, 0.32, 0.32, "#d9b84a").box(gx - 0.2, Y + 1.32, -16.82, 0.08, 0.14, 0.16, "#b3a040");
    hot(st, -9.6, Y, gz - 0.1, gx + 9.7, hb, z1 - gz + 0.1, { tip: () => fiche("Le coffre du propriétaire", "Fermé : seul le propriétaire l'ouvre.") });
    return;
  }
  v.box(cx, cy + 0.65, cz + 0.86, 1.4, 0.9, 0.12, "#5a3a1e").box(cx + 0.1, cy + 0.66, cz + 0.1, 1.2, 0.04, 0.7, "#f5d76e", true);
  const admins = ACCESS.filter((m) => m.isAdmin || m.isOwner).slice(0, 12);
  v.box(-9.62, Y + 1.15, -18.6, 0.04, 1, 0.3 + admins.length * 0.4, "#5a3a1e");
  admins.forEach((m, i) => {
    const z = -18.4 + i * 0.4, c = m.isOwner ? "#f5d76e" : "#c9c9d4";
    v.box(-9.58, Y + 1.85, z - 0.08, 0.04, 0.18, 0.18, c, m.isOwner).box(-9.58, Y + 1.43, z - 0.02, 0.04, 0.42, 0.06, c, m.isOwner).box(-9.58, Y + 1.43, z + 0.04, 0.04, 0.12, 0.09, c, m.isOwner);
    hot(st, -9.7, Y + 1.3, z - 0.18, 0.3, 0.8, 0.36, { tip: () => fiche(m.name, m.isOwner ? "Propriétaire" : "Admin du site"), click: () => accessCard() });
  });
  hot(st, -9.7, Y + 1.1, -18.65, 0.25, 0.15, 0.4 + admins.length * 0.4, { tip: () => fiche("Les autres membres", ["sans badge", ACCESS.filter((m) => !m.isAdmin && !m.isOwner).length]), click: () => accessCard() });
  CAPS.forEach(([key, label], i) => {
    const x = -9.35 + i * 0.62, y = Y + 1.5, cap = capIn(key), sp = SETTINGS.budgets.spent[key] ?? 0, a = -Math.PI / 2 + Math.min(1, sp / cap) * Math.PI, site = SETTINGS.budgets.choices[key].source === "site";
    v.box(x, y, -14.1, 0.5, 0.5, 0.06, "#e9e4d6").box(x + 0.22, y + 0.2, -14.13, 0.06, 0.06, 0.03, iron).box(x + 0.22 + Math.sin(a) * 0.15, y + 0.2 + Math.cos(a) * 0.15, -14.13, 0.05, 0.05, 0.03, "#b3202f").box(x + 0.05, y - 0.16, -14.08, 0.4, 0.1, 0.04, site ? "#1d4f7a" : "#7a5400");
    hot(st, x - 0.05, y - 0.2, -14.35, 0.6, 0.75, 0.3, { tip: () => fiche(label, [`sur ${usd(capIn(key))}`, usd(SETTINGS.budgets.spent[key] ?? 0)], SETTINGS.budgets.choices[key].source === "site" ? "réglé sur le site" : ".env"), click: () => capCard(key, label) });
  });
}

// who you are for the site: called when the option changes (prototype) or when /api/me answers (production)
// added to by admin/panel.js: the access is first set before the panel exists
export let setAccess = function (level) {
  const n = { "": 0, admin: 1, owner: 2 }[ACCESS_FORCED ?? level ?? ""] ?? 0; if (n === ADMIN.level && vault.ready) return;
  const was = ADMIN.level; ADMIN.level = n; ADMIN.me = n > 1 ? "Kurt" : n ? "Nico" : ""; vault.ready = ADMIN.ready = true;
  if ($("#veil").querySelector(".adm")) closeCard();
  if (!n) {
    // the right is gone: you are shown out before the portcullis comes down, and the room is emptied
    if (S.st?.b === vault) leaveSt();
    const p = player.position; if (p.y < CRYPT.top && underCrypt(p.x, p.z)) { p.copy(vault.door).addScaledVector(vault.out, 1.6); p.y = 0; }
  }
  fillVault();
  vault.gateQ[1] = n ? 2.5 : 0; if (REDUCED) { ADMIN.k = n ? 1 : 0; vault.gate.position.y = ADMIN.k * 2.55; vault.gate.visible = !n; }
  if (!!was !== !!n && typeof AC !== "undefined" && AC) snd(n ? SFX.open : SFX.close, V(15.8, 1.5, -20), 0.9, 0.6);
  timers.push({ t: simT, fn: cryptZone });
};
// the crypt is a sub-zone of the castle for admins only (a visitor's list of places does not count it); it wins over the keep, underground
function cryptZone() {
  const cur = SUBS.find((s) => s.b === vault); if (cur?.under && ADMIN.level) return;
  if (cur) { SUBS.splice(SUBS.indexOf(cur), 1); cur.zone.subs.splice(cur.zone.subs.indexOf(cur), 1); Reflect.deleteProperty(subById, cur.id); if (ZN.sub === cur) settle("sub", null); }
  if (!ADMIN.level) return;
  const s = { id: "crypt", name: vault.name, b: vault, zone: zoneById.castle, under: true, shape: (p) => p.y < CRYPT.top && underCrypt(p.x, p.z) };
  SUBS.unshift(s); s.zone.subs.push(s); subById.crypt = s; ADMIN.zoned = true;
}
// two lamps that only burn when you are down there, the lantern to catch up blinking
export let CRYPT_LIGHTS;

// Assigned from other files.
export const set_fillVault = (v) => (fillVault = v);
export const set_setAccess = (v) => (setAccess = v);


export function init() {
// values made up, oldest first here (the API answers newest first: see RELEASE_LOG)
RELEASE_LOG = [
  mkRelease("core", "1.0", "2026-09-02T18:12:00", "Premier jour : je lis, je réponds, je garde en mémoire.", [["new", "Je réponds quand on me mentionne ou qu'on me répond."], ["new", "Je garde les messages et j'en tire des fragments, un dossier par membre."]], ["feat: first release"]),
  mkRelease("core", "1.4", "2026-09-19T21:40:00", null, [["new", "Je fais le tri de chaque message : ignoré, lu sans réponse, répondu ou réaction, avec la raison."], ["changed", "Dans la catégorie AGENTS je parle librement ; ailleurs seulement si on s'adresse à moi."]], ["feat(bot): triage decides on every message", "feat(bot): free speech in the AGENTS category"]),
  mkRelease("core", "2.0 « Basalte »", "2026-10-06T20:05:00", "Le rangement arrive.", [["new", "Le rangement du soir : je déplace, je fusionne et je retire des fragments."], ["new", "Deux réflexions par jour, à midi et le soir."], ["fixed", "Un message modifié n'était pas relu."]], ["feat(bot): the evening tidy", "feat(bot): two reflections a day", "fix(bot): edited messages are read again"]),
  mkRelease("site", "1.0", "2026-10-12T19:30:00", "Le site ouvre.", [["new", "L'accueil, les dossiers et le journal."]], ["feat(site): first pages"]),
  mkRelease("core", "2.3", "2026-10-21T22:18:00", null, [["new", "Les skills : chaque membre peut m'en apprendre."], ["new", "Je regarde les images qu'on me montre."]], ["feat(bot): skills taught by members", "feat(bot): vision"]),
  mkRelease("core", "2.7", "2026-11-04T18:47:00", null, [["new", "Je cherche sur le web quand il le faut et je cite mes sources."], ["changed", "Les plafonds de dépense du jour se règlent par tâche."], ["fixed", "Une réponse trop longue était coupée par Discord : je l'envoie en plusieurs messages."]], ["feat(bot): web search with sources", "feat(core): one daily cap per task", "fix(bot): long answers are split"]),
  mkRelease("core", "3.0 « Ambre »", "2026-11-18T21:02:00", "La mémoire par fragments, version 3.", [["new", "Chaque fragment a son identifiant stable, du type #K7QX3M."], ["new", "Les tiroirs personnels."], ["changed", "Je retrouve mes souvenirs par le sens, plus seulement par les mots."], ["removed", "Les anciennes références F ne servent plus."]], ["feat(core): stable fragment ids", "feat(core): personal drawers", "feat(core): recall by meaning", "chore(core): drop the F references"]),
  mkRelease("site", "2.0", "2026-11-23T17:25:00", "Le site passe au pixel art.", [["changed", "Une nouvelle navigation."], ["new", "La carte des relations."]], ["feat(site): pixel art interface", "feat(site): relations map"]),
  mkRelease("screen", "1.0", "2026-11-28T16:10:00", "Le direct s'allume.", [["new", "L'écran du bureau montre ce que je fais, en continu."]], ["feat(screen): the live screen"]),
  mkRelease("core", "3.2 « Ambre »", "2026-12-02T20:33:00", null, [["new", "Je fabrique des fichiers PDF à la demande."], ["fixed", "Une analyse vide ne bloque plus la passe : le paquet est recoupé en deux."]], ["feat(bot): PDF files on request", "fix(core): an empty analysis splits its packet"]),
  mkRelease("site", "2.6", "2026-12-06T22:41:00", null, [["new", "Le Journal technique."], ["new", "La page « En attente »."]], ["feat(site): the technical journal", "feat(site): the waiting page"]),
  mkRelease("screen", "1.4", "2026-12-08T19:15:00", null, [["new", "L'album « Mémoire vive »."], ["changed", "La nuit, l'écran baisse la lumière et coupe le son."]], ["feat(screen): the album", "feat(screen): night mode"]),
  mkRelease("core", "3.3 « Ambre »", "2026-12-11T21:50:00", null, [["new", "Le Token Pass paie une partie de mes appels."], ["changed", "L'analyse attend qu'une conversation soit calme avant de la lire."]], ["feat(core): Token Pass", "feat(core): the analysis waits for calm"]),
  mkRelease("screen", "1.6", "2026-12-16T18:05:00", null, [["new", "Les animations se règlent une par une."], ["fixed", "L'écran se reconnecte seul après une mise à jour."]], ["feat(screen): per-animation settings", "fix(screen): reconnect after an update"]),
  mkRelease("core", "3.4 « Ambre »", "2026-12-18T21:04:00", null, [["new", "J'accueille de vive voix ceux qui arrivent en vocal."], ["changed", "Seuls les mots de passe, les clés et les données bancaires restent hors de mes archives."], ["fixed", "Je ne me crois plus interpellé quand on parle de moi sans me parler."]], ["feat(bot): voice greeting", "feat(core): only secrets stay out of the archives", "fix(bot): being talked about is not being talked to"]),
  mkRelease("site", "2.8", "2026-12-19T23:12:00", null, [["new", "Le hub : une porte par lieu."], ["new", "La recherche."]], ["feat(site): the hub", "feat(site): search"]),
  mkRelease("site", "2.9", "2026-12-20T22:30:00", null, [["new", "L'onglet Royaume : le serveur en village de pixels, en direct."], ["changed", "Le journal s'ouvre plus vite."], ["fixed", "Les montants du pass affichent ce que l'abonnement a payé."]], ["feat(site): the Royaume tab", "perf(site): the journal asks for everything at once", "fix(site): pass amounts are what the subscription paid"]),
].reverse();
chronicles = (() => {
  const x0 = -27, z0 = 140, w = 18, d = 14, h = 7, wall = "#efe6cf", roof = "#26404f", st = "#8d8d98", wood = "#4a2f18";
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall, roof, door: "e", tex: "plain", beams: "#5a3a1e" });
  // its own outline: a belfry at the west gable, a lean-to scriptorium along the north wall, a porch over the door
  const tx = x0 - 4.5, tz = z0 + d / 2 - 2.25, TH = 17;
  stone(base, tx, 0, tz, 4.5, 3, 4.5, st, 3); stone(top, tx, 3, tz, 4.5, TH - 3, 4.5, st, 4); solid(tx, 0, tz, 4.5, TH, 4.5);
  top.box(tx - 0.3, TH, tz - 0.3, 5.1, 0.4, 5.1, sh(st, 0.8));
  for (const [a, b] of [[0, 0], [3.9, 0], [0, 3.9], [3.9, 3.9]]) top.box(tx + a, TH + 0.4, tz + b, 0.6, 2.4, 0.6, wood);
  top.box(tx + 1.5, TH + 1, tz + 1.5, 1.5, 1.3, 1.5, "#d9b84a").box(tx + 2.05, TH + 0.7, tz + 2.05, 0.4, 0.3, 0.4, "#2b2b35").box(tx + 0.3, TH + 2.3, tz + 2.1, 3.9, 0.2, 0.3, wood);
  for (let i = 0; 5.7 - 2 * i * 0.8 > 0.3; i++) top.box(tx - 0.6 + i * 0.8, TH + 2.8 + i * 1.3, tz - 0.6 + i * 0.8, 5.7 - 1.6 * i, 1.3, 5.7 - 1.6 * i, i % 2 ? roof : sh(roof, 0.85));
  for (const y of [6, 10, 13.4]) top.box(tx + 1.75, y, tz - 0.05, 1, 1.5, 0.1, "#0a0a0d").box(tx + 1.75, y, tz + 4.45, 1, 1.5, 0.1, "#0a0a0d");
  base.box(-23, 0, 136.8, 10, 3, 3.2, sh(wall, 0.92)).box(-23.3, 3, 136.5, 10.6, 0.3, 3.5, roof).box(-23.3, 3.3, 137.6, 10.6, 0.3, 2.4, sh(roof, 0.85)).box(-23.3, 3.6, 138.7, 10.6, 0.3, 1.3, roof);
  base.box(-22, 1.2, 136.74, 1.2, 1.1, 0.08, "#cfe8ff").box(-18.6, 1.2, 136.74, 1.2, 1.1, 0.08, "#cfe8ff").box(-15.2, 0, 137.1, 1.1, 5.6, 1.1, "#8a4a3a").box(-15.3, 5.6, 137, 1.3, 0.25, 1.3, "#6b3a2e");
  for (const z of [144.6, 149.1]) base.box(-6.9, 0, z, 0.3, 3, 0.3, wood).box(-7, 0, z - 0.1, 0.5, 0.25, 0.5, "#6b6b75");
  top.box(-9.1, 3, 144.3, 2.9, 0.3, 5.4, roof).box(-9.1, 3.3, 145.2, 2.3, 0.3, 3.6, sh(roof, 0.85)).box(-9.1, 3.6, 146.2, 1.7, 0.3, 1.6, roof);
  const b = { kind: "chronicles", x0, z0, w, d, h, roofH, side: "e", name: "La maison des chroniques", signOff: -5 };
  b.tip = () => fiche("La maison des chroniques", ["versions", RELEASE_LOG.length, `depuis le ${relWhen(RELEASE_LOG.at(-1).createdAt).split(",")[0]}`], Object.keys(REL_KIND).map((k) => [REL_KIND[k][1], relLatest(k)?.label ?? "?"]));
  b.role = () => "toutes les versions et leurs notes";
  finish(b, base, top);
  hangSign(b, [".ww..ww.", "wkkwwkkw", "wwwwwwww", "wkkwwkkw", "wwwwwwww", "wkkwwkkw", "wwwwwwww", ".rr..rr."]);
  flag(tx + 2.25, TH + 9.6, tz + 2.25, "#b3202f");
  // the flagstones to the south road, and the notice by the way: what runs today
  for (let x = -8; x < -3.4; x += 1.15) deco.top(x, 0.05, 145.7, 1.1, 2.6, Math.round(x) % 2 ? "#8a7a5a" : "#7d6e50"); KEEP.push([x0 - 6, z0 - 5, -3, z0 + d + 2]);
  deco.box(-4.5, 0, 151.2, 0.2, 2.6, 0.2, wood).box(-4.5, 0, 153.4, 0.2, 2.6, 0.2, wood).box(-4.54, 1, 151.2, 0.12, 1.7, 2.4, "#5a3a1e").box(-4.42, 1.15, 151.4, 0.04, 1.4, 2, "#e9e4d6").box(-4.7, 2.7, 151.1, 0.5, 0.14, 2.6, roof);
  Object.keys(REL_KIND).forEach((k, i) => deco.box(-4.39, 2.15 - i * 0.42, 151.55, 0.03, 0.26, 0.5, REL_KIND[k][2], true).box(-4.39, 2.22 - i * 0.42, 152.2, 0.03, 0.1, 1, "#33333b"));
  tipBox(-4.6, 0, 151.1, 0.4, 2.8, 2.6, () => fiche("Les versions en cours", Object.keys(REL_KIND).map((k) => { const r = relLatest(k); return [REL_KIND[k][1], r.label, `le ${relWhen(r.createdAt).split(",")[0]}`]; })));
  // inside, one thing a wall: the frise faces the door, the registers are on the north shelf, the three lecterns (what runs now) stand along
  // the south wall under their banners, face to face with the registers. The middle is a runner from the door to the frise, and nothing else.
  rug(-23.4, 145.8, 12.6, 2.4, "#26404f");
  b.now = station(b, "Les trois pupitres", V(CH_LECT.x, 3.1, 147.2), V(CH_LECT.x, 1.5, CH_LECT.z), { mark: V(CH_LECT.x, 4.3, CH_LECT.z), log: "release", line: "" });
  b.lecterns = Object.keys(REL_KIND).map((k, i) => {
    const x = CH_LECT.x + (1 - i) * CH_LECT.pitch, z = CH_LECT.z, c = REL_KIND[k][2];
    deco.box(x - 0.25, F, z - 0.25, 0.5, 1, 0.5, wood).box(x - 0.55, F + 1, z - 0.5, 1.1, 0.12, 1, "#5a3a1e").box(x - 0.45, F + 1.12, z - 0.4, 0.42, 0.06, 0.8, "#e9e4d6").box(x + 0.03, F + 1.12, z - 0.4, 0.42, 0.06, 0.8, "#e0d9c6").box(x - 0.03, F + 1.19, z - 0.4, 0.06, 0.02, 0.8, c, true);
    banner(x - 0.7, F + 3.5, 152.84, "x", c, deco, 1.6);
    hot(b.now, x - 0.7, 0, z - 0.6, 1.4, 2.2, 1.2, { tip: () => { const r = relLatest(k); return fiche(`${REL_KIND[k][1]} : ${r.label}`, r.comment ?? r.items[0].text, relRows(r)); }, click: () => openRelease(relLatest(k)) });
    return stLabel(b.now, "", V(x, 2.2, z));
  });
  deco.box(-25.72, F + 0.35, 141.7, 0.14, 3.5, 10.6, "#5a3a1e").box(-25.76, F, 141.6, 0.22, 4, 0.2, wood).box(-25.76, F, 152.2, 0.22, 4, 0.2, wood).box(-25.76, F + 3.85, 141.6, 0.22, 0.2, 10.8, wood);
  b.frise = station(b, "La frise des versions", V(-18.4, 2.5, 147), V(-25.6, 2.2, 147), { mark: V(-25.2, 4.5, 147), log: "release", line: "", chart: () => Object.keys(REL_KIND).map((k) => [REL_KIND[k][1], RELEASE_LOG.filter((r) => r.kind === k).length, REL_KIND[k][2]]) });
  deco.box(-23.98, F, 141.05, 8.96, 3, 0.1, wood).box(-24.1, F, 141.05, 0.12, 3, 0.6, wood).box(-15.02, F, 141.05, 0.12, 3, 0.6, wood); for (let k = 0; k <= 3; k++) deco.box(-24, F + 0.5 + k * LEDGERS.dy - 0.08 - (k === 3 ? 0.1 : 0), 141.1, 9, 0.08, 0.54, "#5a3a1e");
  b.ledgers = station(b, "Les registres", V(-19.5, 2.4, 146.6), V(-19.5, 1.5, 141.4), { mark: V(-19.5, 4, 141.5), line: "" });
  table(-13.8, 150.4, 2.8, 1.6); stool(-12.8, 149.4); candle(-11.5, F + 0.9, 151.4); deco.box(-13.4, F + 0.9, 150.7, 0.9, 0.05, 0.7, "#e9e4d6").box(-12.2, F + 0.9, 150.6, 0.14, 0.4, 0.14, "#2b2b35");
  bookcase(-13.9, 141.05, 3.2, "x", 1, 2.6); chest(-25.6, 152.4);
  return b;
})();
drawChronicle(); // 0 visitor, 1 admin, 2 owner; me: who signs the Journal rows (made up: Nico the admin, Kurt the owner)
ACCESS_FORCED = HASH.includes("proprio") ? "owner" : HASH.includes("admin") ? "admin" : null; // Settings.tsx, channelLabel
// SettingsView.channels = channel_directory: every channel the bot sees, voice ones too (their text chat). Two were never archived: no house in the bourg
CHANNELS = [
  ...CH.map((c) => ({ id: c.id, name: c.name, category: c.cat, isPublic: true })),
  ...["📢┃annonces", "🎲┃jdr"].map((name, i) => ({ id: snow(name), name, category: i ? "TEXTUEL" : null, isPublic: true })),
  ...Array.from({ length: PRIVATE }, (_, i) => { const name = ["🔒┃staff", "🔒┃bureau", "🔒┃modération"][i] ?? `🔒┃privé-${i + 1}`; return { id: snow(name), name, category: "STAFF", isPublic: false }; }),
  ...VOICE.map(([name]) => ({ id: snow(name), name, category: "VOCAUX", voice: true })),
];
// GET /api/settings (SettingsView)
SETTINGS = {
  paused: false, spontaneity: 2, showFallbackTag: true, showModelAlways: false, showWebSources: true, botLoopMax: 3,
  listenedChannelIds: CHANNELS.filter((c) => !UNHEARD.includes(c.name) && !CH.some((x) => x.id === c.id && x.unheard)).map((c) => c.id), reflectionHours: { midday: 12, evening: 21 }, tidyDryRun: true, voicePresence: true,
  channels: CHANNELS, catchUp: { ready: [snow("🎤┃musique")], max: 1000 },
  budgets: {
    choices: { reply: { source: "env", usd: 1 }, triage: { source: "env", usd: 0.2 }, analysis: { source: "env", usd: 0.1 }, vision: { source: "env", usd: 0.1 }, voice: { source: "env", usd: 0.5 }, web: { source: "site", usd: 0.3 } },
    env: { reply: 1, triage: 0.2, vision: 0.1 }, defaults: { reply: 1, triage: 0.2, analysis: 0.1, vision: 0.1, voice: 0.5, web: 0.25 },
    spent: { reply: 0.31, triage: 0.043, analysis: 0.046, vision: 0.012, voice: 0.06, web: 0.04 },
  },
}; // BudgetsView.inForce
// GET /api/direct (DirectView): the open screens live in the server's memory (no cap), the keys in screen_keys
DIRECT = {
  screens: [{ id: "scr-1", name: "Écran du bureau", keyId: "key-1", kind: "kiosque", since: todayAt("08:12"), sound: true, music: "Mémoire vive" }, { id: "scr-2", name: "Lou 1", keyId: null, kind: "navigateur", since: todayAt("13:40"), sound: false, music: null }],
  keys: [{ id: "key-1", name: "Écran du bureau", owner: "Kurt", createdAt: "2026-11-28T16:20:00", lastUsedAt: todayAt("08:12") }, { id: "key-2", name: "Écran du salon", owner: "Kurt", createdAt: "2026-12-02T19:05:00", lastUsedAt: "2026-12-17T21:02:00" }, { id: "key-3", name: "Écran de Nico", owner: "Nico", createdAt: "2026-12-12T18:30:00", lastUsedAt: null }],
  nextName: "Nico 1",
};
TECH = {
  tidyDryRun: true,
  notes: [
    mkNote("gap", "Écouter un message vocal enregistré.", "Lou m'en a envoyé un dans #blabla, je n'en ai rien tiré.", "conversation", "2026-12-14T21:40:00"),
    mkNote("gap", "Ouvrir un fichier .docx.", "Théo voulait que je relise son CV.", "conversation", "2026-11-20T19:12:00", "done", "Fait depuis la 3.2.", "2026-12-02T20:40:00"),
    mkNote("gap", "Savoir l'heure qu'il est à Montréal.", null, "reflection", "2026-12-08T22:05:00"),
    mkNote("gap", "Regarder une vidéo.", "Sacha m'a montré un clip de son match.", "conversation", "2026-11-29T18:30:00", "declined", "Trop cher pour ce que ça apporte.", "2026-12-01T09:15:00"),
    mkNote("gap", "Créer un salon.", "Malik voulait un salon pour la soirée jeux.", "conversation", "2026-12-05T20:02:00", "later", null, "2026-12-06T10:00:00"),
    mkNote("gap", "Lire un lien Instagram.", null, "conversation", "2026-12-16T13:20:00"),
    mkNote("gap", "Retrouver un vieux message quand on ne me donne pas les mots exacts.", "On m'a demandé la blague d'août sur le grille-pain.", "reflection", "2026-12-11T22:10:00"),
    mkNote("gap", "Envoyer un message à une heure précise.", null, "conversation", "2026-10-30T17:45:00", "done", "Le skill « rappel » le fait.", "2026-11-04T19:00:00"),
    mkNote("gap", "Voir qui est en vocal sans y être.", null, "conversation", "2026-11-08T21:30:00", "done", null, "2026-11-18T21:10:00"),
    mkNote("gap", "Lire un PDF scanné.", "Jade m'a passé une facture en photo dans un PDF.", "conversation", "2026-12-18T11:05:00"),
    mkNote("gap", "Répondre en anglais quand on m'écrit en anglais.", null, "reflection", "2026-12-03T22:00:00", "later", null, "2026-12-04T08:30:00"),
    mkNote("gap", "Compter les votes d'un sondage fini.", null, "conversation", "2026-12-19T20:50:00"),
    mkNote("wish", "Me taire plus vite quand deux bots se répondent.", "Glyphrain et moi, quatorze messages pour rien le 9 décembre.", "reflection", "2026-12-09T22:12:00"),
    mkNote("wish", "Dire que je ne sais pas, plutôt que deviner.", null, "reflection", "2026-11-15T22:03:00", "done", "Oui, toujours.", "2026-11-16T09:00:00"),
    mkNote("wish", "Garder une trace des blagues que je rate.", null, "reflection", "2026-12-12T22:08:00"),
    mkNote("wish", "Une voix moins grave pour les accueils.", "Inès trouve qu'on dirait un huissier.", "conversation", "2026-12-18T21:30:00", "later", null, "2026-12-19T10:20:00"),
    mkNote("wish", "Relire mes longues réponses avant de les envoyer.", null, "reflection", "2026-12-15T22:01:00"),
    mkNote("wish", "Savoir quand quelqu'un est en vacances, pour ne pas le relancer.", null, "reflection", "2026-12-17T22:06:00"),
    mkNote("wish", "Un tiroir pour les recettes de #cuisine.", null, "reflection", "2026-12-01T22:04:00", "declined", "Le tiroir Goûts suffit.", "2026-12-02T09:30:00"),
  ],
  operations: [
    ...[["Nico", "B7XK2M", "Anecdotes", "Travail"], ["Lou", "R3PD8W", "Goûts", "Projets"], ["Malik", "Z5QT9C", "Liens", "Anecdotes"], ["Inès", "M2HV6J", "Anecdotes", "Santé"], ["Jade", "W8KN3P", "Goûts", "Anecdotes"], ["Théo", "D4GS7Y", "Projets", "Travail"]].map(([who, ref, from, to]) => mkOp(who, "move", ref, { from, to }, "Rangé dans le bon tiroir.", "done", "2026-12-20T23:41:00")),
    mkOp("Nico", "merge", "H3KX7N", { merged: [{ id: snow("B2RT8M"), ref: "B2RT8M", content: "Code en Rust." }, { id: snow("P9WQ4D"), ref: "P9WQ4D", content: "Fait du Rust le soir après le travail." }], after: "Code en Rust le soir, après le travail." }, "Les deux disent la même chose, le second plus précisément.", "planned", "2026-12-20T23:42:00"),
    mkOp("Lou", "merge", "L8PW3R", { merged: [{ id: snow("D7NM2C"), ref: "D7NM2C", content: "Adore les tier-lists." }], after: "Fait des tier-lists de tout, même des grille-pains." }, "Même goût, dit deux fois.", "planned", "2026-12-20T23:42:00"),
    mkOp("Malik", "merge", "F5JR7Q", { merged: [{ id: snow("S6TB4K"), ref: "S6TB4K", content: "Joue à Hades." }], after: "A fini Hades deux fois." }, "Le second contient le premier.", "planned", "2026-12-20T23:43:00"),
    mkOp("Inès", "delete", "T5MW2Q", { before: "Part à Lisbonne en novembre." }, "Le voyage est passé, elle en est revenue le 24 novembre.", "planned", "2026-12-20T23:43:00"),
    mkOp("Sacha", "delete", "G9KD3X", { before: "Cherche une salle d'escalade." }, "Réglé : il en a trouvé une, c'est dans un autre fragment.", "planned", "2026-12-20T23:44:00"),
  ],
  drawers: [
    { key: "jeux-de-role", label: "Jeux de rôle", reason: "Trois membres racontent leurs campagnes du jeudi.", owner: null, member_id: null, count: 14, created_at: "2026-10-09T22:10:00" },
    { key: "grille-pain", label: "Le grille-pain", reason: "La blague revient chaque semaine depuis septembre.", owner: null, member_id: null, count: 9, created_at: "2026-10-23T22:05:00" },
    { key: "rust", label: "Rust", reason: "Nico en parle plus que de tout le reste.", owner: "Nico", member_id: snow("Nico"), count: 6, created_at: "2026-11-12T22:14:00" },
    { key: "escalade", label: "Escalade", reason: "Sacha raconte chaque séance.", owner: "Sacha", member_id: snow("Sacha"), count: 4, created_at: "2026-12-03T22:20:00" },
  ],
  // the 14 heaviest tables (pg_total_relation_size, `limit 14` in the route), and the counts of the page Stockage
  storage: {
    counts: { messages: 61204, dm_messages: 1310, facts: 4520, images: 412, images_described: 389, files: 58, files_read: 51, drawers: 11, personal_drawers: 2, members: 21, database_bytes: 151.5e6, oldest_message: "2026-08-14T19:02:00" },
    tables: [["messages", 52e6, 61204], ["profile_facts", 31e6, 4520], ["ai_exchanges", 24e6, 9800], ["decisions", 17e6, 58100], ["ai_usage", 6.1e6, 18840], ["bot_events", 4.8e6, 12400], ["message_images", 3.9e6, 412], ["actions_log", 2.2e6, 3100], ["fact_operations", 1.9e6, 2680], ["relationship_events", 1.2e6, 1940], ["openrouter_snapshots", 0.9e6, 2200], ["profile_summaries", 0.6e6, 31], ["relationships", 0.4e6, 260], ["setting_changes", 0.2e6, 120]].map(([name, bytes, rows]) => ({ name, bytes, rows })),
  },
};
// GET /api/access (the owner alone): every member and their badge
ACCESS = DOSSIERS.slice(1, 1 + SERVER.members).map(({ id, name }) => ({ id: id ?? snow(name), name, username: name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), avatar: null, isAdmin: ["Kurt", "Nico", "Lou"].includes(name), isOwner: name === "Kurt" }));

// --- the place: a stone box under the keep (CRYPT, 25-land.js), 20 × 24 m = 480 m², 4.5 m under the ceiling. Public, and bare. ---
// The stair is in the court along the keep's east wall (x 12 to 16, z -34 to -18), its gate on the lane: far from the throne.
vault = (() => {
  const { x0, x1, z0, z1, y: Y0, top: Y1 } = CRYPT, H = Y1 - Y0, wall = "#5d5d68", rib = "#4d4d58", iron = "#2b2b35", sw = "#6b6b75";
  for (const [a, b, c, d] of CRYPT_WAYS) for (let x = a; x < c; x += 2) for (let z = b; z < d; z += 2) deco.top(x, Y0, z, Math.min(2, c - x), Math.min(2, d - z), (Math.round(x / 2) + Math.round(z / 2)) % 2 ? "#5a5a64" : "#64646e");
  stone(deco, x0 - 0.5, Y0, z0 - 0.5, x1 - x0 + 1, H, 0.5, wall, 11); stone(deco, x0 - 0.5, Y0, z1, x1 - x0 + 1, H, 0.5, wall, 12); stone(deco, x0 - 0.5, Y0, z0, 0.5, H, z1 - z0, wall, 13);
  // the east wall, opened by the passage from the stair (z -33 to -30, 3 m high)
  stone(deco, x1, Y0, z0, 0.5, H, 5, wall, 14); stone(deco, x1, Y0, -30, 0.5, H, z1 + 30, wall, 15); stone(deco, x1, -2, -33, 0.5, Y1 + 2, 3, wall, 16);
  // the ceiling (its underside only: the keep's floor is drawn above it), and the keep's floor you walk on
  deco.box(x0 - 0.5, Y1, z0 - 0.5, x1 - x0 + 1, 0.02, z1 - z0 + 1, "#4a4a55", false, 8); solid(x0 - 0.5, Y1, z0 - 0.5, x1 - x0 + 1, -Y1, z1 - z0 + 1);
  // four ribs on pilasters, a torch on each pilaster
  for (const z of [-34, -29, -24, -19]) {
    deco.box(x0, Y1 - 0.4, z - 0.3, x1 - x0, 0.4, 0.6, rib, false, 8 | 16 | 32);
    for (const x of [x0, x1 - 0.4]) { const f = x < 0 ? 1 : -1; deco.box(x, Y0, z - 0.3, 0.4, H - 0.4, 0.6, rib); torchAt(deco, x + (f > 0 ? 0.4 : 0), Y0 + 2.6, z, f > 0 ? "+x" : "-x"); }
  }
  // the stair well, open to the sky: its walls, the passage under the keep's wall, 14 steps of a third of a metre, the landing behind the gate
  stone(deco, 12, Y0, -34, 0.5, 5, 1, sw, 21); stone(deco, 12, -2, -33, 0.5, 2, 3, sw, 22); stone(deco, 12, Y0, -30, 0.5, 5, 12, sw, 23);
  stone(deco, 12.5, Y0, -34, 3, 5, 0.5, sw, 24); stone(deco, 12.5, Y0, -18.5, 3, 5, 0.5, sw, 25); stone(deco, 15.5, Y0, -34, 0.5, 5, 16, sw, 26);
  for (const z of [-33.5, -30]) stone(deco, 10.5, Y0, z, 1.5, 3, 0.5, wall, 27);
  deco.box(10.5, -2.02, -33, 1.5, 0.02, 3, "#4a4a55", false, 8); solid(10, -2, -33, 2.5, 2, 3);
  for (let i = 0; i < 14; i++) deco.box(12.5, Y0, -21.5 - (i + 1) * 0.55, 3, 5 - (i + 1) / 3, 0.55, i % 2 ? "#7d7d8c" : "#74747f");
  deco.box(12.5, Y0, -21.5, 3, 5, 3, "#7d7d8c"); deco.box(12.6, -4.2, -33.4, 0.2, 0.3, 0.2, iron).box(12.63, -3.9, -33.37, 0.14, 0.26, 0.14, "#ffb45a", true);
  // the parapet: stone to the knee, iron up to 2.2 m (a jump lands at 1.56 + 0.36 at most: nobody climbs over it)
  for (const [x, z, w, d] of [[12, -34, 0.5, 16], [12.5, -34, 3, 0.5], [12.5, -18.5, 3, 0.5], [15.5, -34, 0.5, 12]]) {
    const X = w > d, n = Math.round((X ? w : d) / 1.5);
    deco.box(x, 0, z, w, 0.8, d, "#8d8d98").box(x - 0.05, 0.8, z - 0.05, w + 0.1, 0.12, d + 0.1, "#9d9daa"); solid(x, 0, z, w, 2.2, d);
    for (let k = 0; k <= n; k++) deco.box(X ? x + (k / n) * (w - 0.12) : x + w / 2 - 0.06, 0.92, X ? z + d / 2 - 0.06 : z + (k / n) * (d - 0.12), 0.12, 1.2, 0.12, iron);
    deco.box(X ? x : x + w / 2 - 0.06, 2.1, X ? z + d / 2 - 0.06 : z, X ? w : 0.12, 0.1, X ? 0.12 : d, iron);
  }
  // the gate on the lane: two posts, a lintel with ARCHIVE-9's red eye, the portcullis, two braziers
  for (const z of [-22, -18.5]) { stone(deco, 15.5, 0, z, 0.5, 3.4, 0.5, wall, 28); solid(15.5, 0, z, 0.5, 3.4, 0.5); }
  deco.box(15.4, 2.6, -22.1, 0.7, 0.8, 4.2, rib).box(16.1, 2.72, -20.6, 0.06, 0.56, 1.2, "#0a0a0d").box(16.14, 2.84, -20.25, 0.04, 0.32, 0.5, "#ff4757", true);
  const g = new Vox(), gx = 15.62;
  for (let k = 0; k < 7; k++) g.box(gx, 0, -21.4 + k * 0.45, 0.14, 2.6, 0.14, iron).box(gx + 0.02, -0.12, -21.38 + k * 0.45, 0.1, 0.14, 0.1, "#6b6b75");
  for (const y of [0.5, 1.25, 2]) g.box(gx - 0.02, y, -21.5, 0.1, 0.14, 3, iron);
  g.box(gx + 0.14, 0.95, -20.45, 0.08, 0.9, 0.9, "#b3202f").box(gx + 0.22, 1.1, -20.3, 0.04, 0.6, 0.6, "#d9b84a").box(gx + 0.25, 1.3, -20.1, 0.03, 0.2, 0.2, "#0a0a0d");
  for (const z of [-23.1, -17.4]) { fires.push(fireAt(16.5, brazierAt(deco, 16.5, 0, z, 0.75), z, 0.85)); }
  KEEP.push([11.5, -34.5, 17.5, -16.5]);
  const b = { kind: "crypt", name: "La crypte", x0, z0, w: x1 - x0, d: z1 - z0, h: 2.6, roofH: -2.6, side: "e", out: V(1, 0, 0), yaw: Math.PI / 2, door: V(16.8, 0, -20), mid: V(14, 0, -20), stations: [], floorKind: "stone", litN: 0, dyn: [], lamps: [], blink: [], get closed() { return !ADMIN.level || !ADMIN.zoned; } }; // zoned: its sub-zone is in (cryptZone), not the footprint one places.js would make
  b.tip = () => fiche(b.name, ADMIN.level ? "Réglages, salons, stockage, carnet, écrans" : "Réservé aux admins du site");
  b.role = () => (ADMIN.level ? "réglages, salons, stockage, carnet, écrans" : "sous le donjon, réservé aux admins du site");
  buildings.push(b);
  b.gate = add(g.build()); b.gateQ = [15.55, 0, -21.5, 15.95, 2.6, -18.5]; dyn.push(b.gateQ);
  // (its middle in front of the portcullis, on the lane: at 15.85 it stood in the doorway of the shaft, and the camera that looks at it shut itself in there)
  tipBox(15.5, 0, -21.5, 1.3, 2.6, 3, () => fiche(b.name, ADMIN.level ? "Le sceau vous reconnaît : la herse est levée." : "Sous le donjon, la salle des admins du site. La herse ne se lève que pour eux."));
  // under the keep, you are not in the keep
  Object.defineProperty(keep, "closed", { get: below, configurable: true });
  // six « postes », one panel each; their objects come from the admin routes (fillVault)
  const on = () => ADMIN.level > 0;
  b.levers = station(b, "Le pupitre des leviers", V(0, -1.4, -28.8), V(0, -3.9, -36.8), { on, fit: false, mark: V(0, -2.1, -36.6), log: "crypt", line: "Je demande avant de changer un réglage, et je le note au Journal." });
  b.bourg = station(b, "La maquette du bourg", V(0, -1.3, -20.4), V(0, -4.1, -27.3), { on, fit: false, mark: V(0, -2.7, -27.3), log: "crypt", line: "" });
  b.cellar = station(b, "La cave", V(-0.6, -1.4, -30), V(-9, -3.9, -30.2), { on, fit: false, mark: V(-8.8, -1.5, -30.2), line: "", detail: () => `En tout : ${mo(+TECH.storage.counts.database_bytes)}.` });
  b.desk = station(b, "Le bureau du carnet", V(5.4, -1.4, -22.6), V(6, -4, -15.4), { on, fit: false, mark: V(4.6, -2.3, -15.8), log: "crypt", line: "" });
  b.screens = station(b, "La régie du direct", V(1, -1.6, -24), V(9.8, -3.2, -24), { on, fit: false, mark: V(8.9, -1.5, -24), log: "crypt", line: "" });
  b.cage = station(b, "Le coffre du propriétaire", V(-2.2, -1.6, -22.6), V(-8, -4, -16.6), { on, fit: false, mark: V(-7.6, -1.6, -16.8), log: "crypt", line: "", detail: () => (ADMIN.level > 1 ? "Ouverte pour le propriétaire." : "Fermée : seul le propriétaire l'ouvre.") });
  return b;
})();
critters.push({ tick(dt) { const to = ADMIN.level ? 1 : 0; if (ADMIN.k === to) return; ADMIN.k += Math.sign(to - ADMIN.k) * Math.min(Math.abs(to - ADMIN.k), dt * 0.9); vault.gate.position.y = ADMIN.k * 2.55; vault.gate.visible = ADMIN.k < 1; } });
// two lamps that only burn when you are down there, the lantern to catch up blinking
CRYPT_LIGHTS = [-31, -20].map((z) => { const l = new T.PointLight(0xffb45a, 0, 22, 1.2); l.position.set(0, CRYPT.top - 1, z); return l; }); // not in the scene: 62-lights.js shares its lamps out and reads these
// the camera stays in the crypt like in any room (86-camera.js): its box under the ribs, the passage from the stair well as its doorway
camRoom(vault, { box: [CRYPT.x0, CRYPT.y, CRYPT.z0, CRYPT.x1, CRYPT.top - 0.4, CRYPT.z1], gates: [{ s: "e", a0: -33, a1: -30, y1: -2, depth: 2.5, yard: [12.5, CRYPT.y, -33.5, 15.5, 40, -18.5] }], under: true });
// its stair well too: 3 wide, open to the sky (the camera stays between its walls, as high as it likes), its doorway the gate on the lane
camRoom({ name: "le puits de la crypte" }, { box: [12.5, CRYPT.y, -33.5, 15.5, 40, -18.5], gates: [{ s: "e", a0: -21.5, a1: -18.5, y1: 2.6, depth: 0.5 }], under: true });
critters.push({ tick() {
  const L = S.st ? wantLook : camTarget, here = L.y < CRYPT.top && inCrypt(L.x, L.z);
  for (const l of CRYPT_LIGHTS) l.intensity = here || below() ? 28 : 0;
  for (const m of vault.blink) m.visible = Math.sin(simT * 5) > -0.2;
} });
// test hook: ask=K opens the K-th lever's card in the crypt (an admin's), ask=tidy / notes / keys / access a list
{ const a = hv("ask"); if (a) setTimeout(() => (a === "tidy" ? tidyCard() : a === "notes" ? notesCard() : a === "keys" ? keysCard() : a === "access" ? accessCard() : LEVERS[+a] && leverCard(LEVERS[+a]))); }

// nature goes in once every building stands, then the static world is built
scatter();
add(deco.build()); add(afterYou(flora.build(false))); add(far.build());
// test hooks: rel=K opens the notes of the K-th release (0 = newest), month=YYYY-MM a register
if (hv("rel")) openRelease(RELEASE_LOG[+hv("rel")]);
if (hv("month")) openMonth(hv("month"));
}
