import { $, T, V, hash, pick, rng } from "../engine/boot.js";
import { SKILLS, SKILL_NAMES } from "../data/server-data.js";
import { S, UNIT, Vox, add, dispose, hv, mesh, simT, solid } from "../engine/three-setup.js";
import { feed, note } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { SPC, SPR, unitTip } from "../actors/units.js";
import { F, hot, station } from "./buildings.js";
import { PACKET_TOKENS, drawGauges, mmss, pass, spells, waiting } from "./castle.js";
import { critters } from "./surroundings.js";
import { after } from "../actors/people.js";
import { burst, fly } from "../data/flows.js";
import { skyTick, set_skyTick } from "./sky.js";
import { KEEPER_AT } from "../ui/portraits.js";

/* ---------- waiting room: the board of appointments, the hourglass of the pass, the Greffier's desk (when a conversation is read); spell tower: the shelves and the apprentice's lectern ---------- */
// Everything here mirrors what the site really has: GET /api/waiting (reflection, tidy, redo, vectors, requests, cooling, rules)
// and POST /api/skills { text } then GET /api/requests/:id (the steps) with the limits of packages/core skills.ts.

/* ===== data shaped like WaitingView (apps/web/src/client/waiting-types.ts) ===== */
const REFLECTION_HOURS = { midday: 12, evening: 22 }; // DEFAULT_REFLECTION_HOURS: prod reads settings.reflectionHours
let WRULES; // /api/waiting `rules` (fullTokens: one value, 40-castle.js)
let WMODE; // attente=vide | plein : none or a lot of everything, to check the board
const PARIS_TZ = "Europe/Paris";
const hmOf = (ms) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: PARIS_TZ });
const dayOf = (ms) => new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: PARIS_TZ });
const inTimeMs = (ms) => { const m = Math.max(0, Math.round(ms / 60e3)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`; };
// the first moment after `now` that is `hour` o'clock in Paris, then the first pass (every tick) at or after it
function atParisHour(now, hour) {
  const wall = new Date(new Date(now).toLocaleString("en-US", { timeZone: PARIS_TZ })), off = wall.getTime() - now;
  for (let d = 0; d < 3; d++) { const t = new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() + d, hour).getTime() - off; if (t > now) return t; }
  return now;
}
const reflectionAhead = (now) => {
  const c = [["midday", atParisHour(now, REFLECTION_HOURS.midday)], ["evening", atParisHour(now, REFLECTION_HOURS.evening)]].sort((a, b) => a[1] - b[1])[0];
  return { kind: c[0], at: Math.ceil(c[1] / WRULES.tickMs) * WRULES.tickMs, hour: REFLECTION_HOURS[c[0]], eveningAt: Math.ceil(atParisHour(now, REFLECTION_HOURS.evening) / WRULES.tickMs) * WRULES.tickMs };
};
const WNAMES = ["Nico", "Lou", "Sacha", "Malik", "Jade", "Inès", "Kurt", "Élise", "Thomas", "Mina", "Axel", "Noé", "Zoé", "Hugo"];
const REQUEST_LABEL = { fact_edit: "Relire un dossier après une correction", skill_create: "Vérifier un nouveau skill", mind_comment: "Répondre à un commentaire sur ma caboche", cleanup: "Grand ménage des dossiers" };
let WSIZE; // tidy, redo, vectors, requests, cooling
let WAIT;
const pl = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;

/* ===== the board: one object on the east wall, two rows ===== */
// Top row: the three appointments (reflection, tidy, dossiers kept up to date). Bottom row: the five hooks of the rest.
// Nothing here is sized by the sample: the five hooks always exist (a grey one = nothing waiting), a long list is « the first 4 and N more » like the site's tiles (TILE = 4).
let hookOpen = -1; const openHook = (i) => { hookOpen = hookOpen === i ? -1 : i; boardSig = ""; snd("paper", null, 0.5); };
export const TILE = 4, TIDY_COLOR = "#cd7f32", BLUE = "#4aa3ff", PURPLE = "#c4a0ff", YELLOW = "#f5d76e";
// The wall's face is x = 47. Its north section runs from the corner (z -7) to the hourglass (z -0.65): the board is in the middle of it, its back on the wall.
const bw = { x: 46.79, z0: -6.325, W: 5, H: 1.85, y0: 0.95 }; // from 0.95: the gauges of the tables (2.4 high, 1.7 in front) do not hide it from a view raised 0.85 rad
const BOARD_PX = { W: 346, H: 128 };
let boardCvs;
let boardTex;
let boardG;
// what the board says right now: one function feeds the canvas, the panel rows and the lamps
function boardNow() {
  const now = Date.now(), ref = reflectionAhead(now), step = pass.step, reflecting = step === "réflexion", tidying = step === "rangement", refreshing = step === "résumés" || step === "vecteurs";
  const refName = ref.kind === "midday" ? "Réflexion de midi" : "Réflexion du soir", tidyN = WAIT.tidy.items.length;
  const reqs = WAIT.requests, cool = WAIT.cooling.filter((m) => m.until > now);
  const queue = `${pl(tidyN, "dossier")}${tidyN ? ` (${[WAIT.tidy.changed ? `${WAIT.tidy.changed} modifié${WAIT.tidy.changed > 1 ? "s" : ""}` : "", WAIT.tidy.older ? `${WAIT.tidy.older} plus ancien${WAIT.tidy.older > 1 ? "s" : ""}` : ""].filter(Boolean).join(" + ")})` : ""}`;
  const vecText = WAIT.vectors === null ? "pas de recherche par le sens" : WAIT.vectors ? `${WAIT.vectors} nouveaux fragments à indexer pour les retrouver par le sens, ${WRULES.embedBatch} par tour` : "tout est indexé";
  const reflText = hmOf(ref.at) === `${String(ref.hour).padStart(2, "0")}:00` ? hmOf(ref.at) : `${hmOf(ref.at)}, mon premier tour après ${ref.hour} h`;
  const fixes = (r) => [r.corrected ? `${pl(r.corrected, "fragment")} corrigé${r.corrected > 1 ? "s" : ""}` : "", r.removed ? `${pl(r.removed, "fragment")} retiré${r.removed > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
  const nextTour = pass.next - simT;
  const leaves = [
    { color: PURPLE, title: refName, canvasTitle: ref.kind === "midday" ? ["RÉFLEXION", "DE MIDI"] : ["RÉFLEXION", "DU SOIR"], value: reflecting ? "EN COURS" : inTimeMs(ref.at - now).toUpperCase(), foot: `à ${hmOf(ref.at)}`, on: reflecting,
      html: fiche(refName, `<em>${reflecting ? "en cours" : "dans " + inTimeMs(ref.at - now)}</em>`, ["À", reflText], `Avant : je lis d'abord tout ce qui a plus de ${WRULES.settleMs / 60e3} min`) },
    { color: TIDY_COLOR, title: "Rangement", canvasTitle: ["RANGEMENT", ""], value: tidying ? "EN COURS" : "APRÈS", value2: tidying ? "" : "LA RÉFLEXION", foot: pl(tidyN, "dossier"), on: tidying,
      html: fiche("Rangement", `<em>${tidying ? "en cours" : "après la réflexion"}</em>`, ["À", ref.kind === "evening" && reflecting ? "dès la fin de cette réflexion" : `juste après la réflexion du soir de ${hmOf(ref.eveningAt)}`], ["Rangera", queue]) },
    { color: BLUE, title: "Dossiers à jour", canvasTitle: ["DOSSIERS", "À JOUR"], value: refreshing ? "EN COURS" : mmss(nextTour), foot: "à chaque tour", on: refreshing,
      html: fiche("Dossiers à jour", `<em>${refreshing ? "en cours" : "dans " + mmss(nextTour)}</em>`, ["À", "à chaque tour"], `Rapports : ${WAIT.redo.length ? `${pl(WAIT.redo.length, "dossier")} corrigé${WAIT.redo.length > 1 ? "s" : ""} : je relis ${WAIT.redo.length > 1 ? "leur" : "son"} rapport` : "tous à jour"}`, `Recherche : ${vecText}`) },
  ];
  // the site's tiles, same labels, same line (text · side · why)
  const evening = hmOf(ref.eveningAt), nextHm = hmOf(pass.next ? now + nextTour * 1000 : now);
  const tile = (label, short, color, items, count) => ({ label, short, color, n: count ?? items.length, items,
    html: fiche(label, ["", count ?? items.length], ...((count ?? items.length) === 0 ? ["rien en attente"] : [...items.slice(0, TILE), items.length > TILE ? `et ${items.length - TILE} autre${items.length - TILE > 1 ? "s" : ""}` : ""])) });
  const hooks = [
    tile("Dossiers à ranger ce soir", "À RANGER", TIDY_COLOR, WAIT.tidy.items.map((t) => `${t.name}, ${pl(t.facts, "fragment")} · ${evening} · ${t.changed ? "a changé depuis le dernier rangement" : t.tidiedAt ? `pas relu depuis le ${dayOf(t.tidiedAt)}` : "jamais relu"}`)),
    tile("Rapports à relire", "RAPPORTS", BLUE, WAIT.redo.map((r) => `${r.name} · ${nextHm} · ${fixes(r)}`)),
    tile("Fragments à indexer", "À INDEXER", BLUE, [], WAIT.vectors),
    tile("Tâches du site", "SITE", PURPLE, reqs.map((q) => `${q.label} · ${q.by} · ${q.status === "running" ? "en cours" : `en file depuis ${hmOf(q.at)}`}`)),
    tile("Modèles en pause", "EN PAUSE", YELLOW, cool.map((m) => `${m.id} · jusqu'à ${hmOf(m.until)} · ${m.reason}`)),
  ];
  return { leaves, hooks };
}
let boardSig;
function drawBoardCanvas(force) {
  const B = boardNow(), sig = JSON.stringify([B.leaves.map((l) => [l.value, l.foot, l.on]), B.hooks.map((h) => h.n), hookOpen]); if (!force && sig === boardSig) return B; boardSig = sig;
  const g = boardG, W = BOARD_PX.W, H = BOARD_PX.H; g.imageSmoothingEnabled = false;
  g.fillStyle = "#8a6a44"; g.fillRect(0, 0, W, H); // cork
  const r = rng(77); for (let i = 0; i < 260; i++) { g.fillStyle = r() < 0.5 ? "#7a5c3a" : "#9a7a52"; g.fillRect(Math.floor(r() * W), Math.floor(r() * H), 2, 1); }
  const lw = 109, gap = 9.5, DISP = "700 8px Silkscreen, monospace", MONO = "700 12px 'JetBrains Mono', ui-monospace, monospace", SMALL = "700 9px ui-monospace, monospace";
  B.leaves.forEach((l, i) => {
    const x = Math.round(i * (lw + gap)), y = 4, h = 74;
    g.fillStyle = "#2b2b35"; g.fillRect(x + 2, y + 2, lw, h); // shadow
    g.fillStyle = l.on ? "#fff4c2" : "#f3f0e7"; g.fillRect(x, y, lw, h);
    g.fillStyle = l.color; g.fillRect(x, y, lw, 24);
    g.fillStyle = "#16161c"; g.font = DISP; g.textBaseline = "top"; g.fillText(l.canvasTitle[0], x + 5, y + 4); if (l.canvasTitle[1]) g.fillText(l.canvasTitle[1], x + 5, y + 14);
    g.fillStyle = "#b3202f"; g.fillRect(x + lw - 14, y + 3, 8, 8); g.fillStyle = "#8a1f2b"; g.fillRect(x + lw - 14, y + 3, 4, 4); // the pin
    g.fillStyle = "#16161c"; g.font = MONO; g.fillText(l.value, x + 5, y + 29);
    if (l.value2) { g.font = DISP; g.fillText(l.value2, x + 5, y + 43); }
    g.font = SMALL; g.fillStyle = "#33333b"; g.fillText(l.foot, x + 5, y + 57);
    if (l.on) { g.fillStyle = "#1f6a45"; g.fillRect(x + lw - 12, y + h - 12, 7, 7); }
  });
  const tw = B.hooks.length > 5 ? 53 : 62, tg = B.hooks.length > 5 ? 5.6 : 9;
  B.hooks.forEach((h, i) => {
    const x = Math.round(i * (tw + tg)), y = 88, hh = 38, on = h.n > 0;
    g.fillStyle = "#d9b84a"; g.fillRect(x + tw / 2 - 2, y - 4, 4, 4); // the nail
    if (hookOpen === i) { g.fillStyle = "#f5d76e"; g.fillRect(x - 3, y - 3, tw + 6, hh + 6); }
    g.fillStyle = "#2b2b35"; g.fillRect(x + 2, y + 2, tw, hh);
    g.fillStyle = on ? "#7a5a3a" : "#55555e"; g.fillRect(x, y, tw, hh);
    g.fillStyle = on ? h.color : "#8d8d98"; g.fillRect(x, y, tw, 6);
    g.fillStyle = on ? "#f3f0e7" : "#c9c9d2"; g.font = "700 17px ui-monospace, monospace"; g.textAlign = "center"; g.textBaseline = "top"; g.fillText(h.n >= 1000 ? "1000" : String(h.n), x + tw / 2, y + 9);
    g.font = "700 7px Silkscreen, monospace"; g.fillText(h.short, x + tw / 2, y + 28); g.textAlign = "left";
  });
  boardTex.needsUpdate = true; return B;
}
// The Greffier's desk by the door: he analyses, so he says when he reads. He himself stands at his bench in the atelier (A9[2]): here his portrait
// hangs over the desk, and opening this « poste » does not count as meeting him (archiveAt: his home is the atelier).
// Four things on it, one per case, each with its value on a plate: three sand timers as tall as their time is long, and a packet of 8 000 tokens.
// The wall's face is x = 29, from the corner (z -7) to the door's jamb (z -1.5).
export const RD = { x: 29.02, z0: -6.4, w: 4.2, d: 0.8, y: 0.94, pitch: 1 }, rdZ = (i) => RD.z0 + RD.w - 0.6 - i * RD.pitch;
// the plate under each thing: its value (repainted with WRULES)
let RD_PLATES;
function rdPaint() {
  RULES_CASES().forEach(([val], i) => { const { cvs, tex } = RD_PLATES[i], g = cvs.getContext("2d"); g.fillStyle = "#d9b84a"; g.fillRect(0, 0, 92, 28); g.fillStyle = "#f3f0e7"; g.fillRect(2, 2, 88, 24); g.fillStyle = "#16161c"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 ${val.length > 6 ? 11 : 16}px Silkscreen, monospace`; g.fillText(val, 46, 15); tex.needsUpdate = true; });
}
// the four cases, with the numbers /api/waiting gives (rules): the same words as the site's « Quand je lis vos messages »
const RULES_CASES = () => [
  [`${WRULES.tickMs / 60e3} MIN`, `Un tour toutes les ${WRULES.tickMs / 60e3} minutes, ses six étapes dans l'ordre.`],
  [`${WRULES.finishedAfterMs / 60e3} MIN`, `Personne n'écrit pendant ${WRULES.finishedAfterMs / 60e3} min : je lis la conversation.`],
  [`${WRULES.maxWaitMs / 3600e3} H`, `Un message attend depuis ${WRULES.maxWaitMs / 3600e3} h : je lis ce qui a plus de ${WRULES.settleMs / 60e3} min.`],
  [`${WRULES.fullTokens / 1000} K TOKENS`, "Elle remplit un paquet : je la lis sans attendre la fin."],
];

/* ===== the hourglass of the pass: its sand is the countdown ===== */
// Round (eight sides) and stepped like everything here: two bulbs of glass in a frame of turned wood. The sand is measured in volume: at half the
// countdown half of it has fallen, whatever the shape of the bulb. During a pass all of it is down; the pass over, the glass is turned.
// prod: 1 - (jobs.nextTickAt - now) / tickMs
export const HG = { x: 46, z: 0, y0: 0.42, H: 1.24, n: 12, fill: 0.72, key: "", up: null, dn: null, top: 0, grains: [] };
// a stepped solid of revolution: [radius, y0, y1] from bottom to top
const hgLathe = (steps, mat) => { const pts = [[0, steps[0][1]]]; for (const [r, a, b] of steps) pts.push([r, a], [r, b]); pts.push([0, steps.at(-1)[2]]); const m = new T.Mesh(new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), 8, Math.PI / 8), mat); m.position.set(HG.x, 0, HG.z); return m; };
let HG_SAND;
// the slices of a bulb a volume of sand fills, starting at its low end (dir 1: the upper bulb, from the neck; -1: the lower one, from its base)
function hgFill(vol, up) {
  const out = [], dh = HG.H / HG.n; let y = up ? HG.neck : HG.y0;
  for (let i = 0; i < HG.n && vol > 1e-4; i++) { const k = up ? i : HG.n - 1 - i, part = Math.min(1, vol / HG.vol[k]); out.push([Math.max(0.03, HG.r((k + 0.5) / HG.n) - 0.035), y, y + dh * part]); y += dh * part; vol -= HG.vol[k]; }
  return out;
}
// done: how much of the countdown has run, 0..1 (called twice a second with the gauges, 40-castle.js)
export function hourSand(done) {
  const k = Math.min(1, Math.max(0, done)), key = k.toFixed(3); if (key === HG.key || !HG.total) return; HG.key = key;
  dispose(HG.up); dispose(HG.dn); HG.up = HG.dn = null;
  const up = hgFill((1 - k) * HG.total, true), dn = hgFill(k * HG.total, false);
  if (up.length) HG.up = add(hgLathe(up, HG_SAND));
  HG.top = dn.length ? dn.at(-1)[2] : HG.y0;
  // the heap under the stream
  if (dn.length) { const r = dn.at(-1)[0]; dn.push([r * 0.6, HG.top, HG.top + 0.04], [r * 0.28, HG.top + 0.04, HG.top + 0.08]); HG.top += 0.08; HG.dn = add(hgLathe(dn, HG_SAND)); }
}
// the board is repainted twice a second, only when a number changed
let boardAt = -1;
function boardTick() { if (simT - boardAt > 0.5) { boardAt = simT; drawBoardCanvas(false); } }

/* ===== the spell tower: shelves that follow the number of skills, the lectern ===== */
// Shelves: the west case (13 books a level, as before), then a case on the north wall and one on the south wall (11 a level). Four levels hold 140;
// past that every case grows one level at a time (+35 books each time). The site's own ceiling is SKILL_LIMITS.total = 200: that is six levels, 5.4 m high in a tower 14 high.
const SK = { west: 13, north: 11, south: 11, levels: 4, pitch: 0.53, step: 0.9 };
let SK_LEVEL;
let SK_BASE;
const skLevels = (n) => (n <= SK_BASE ? SK.levels : SK.levels + Math.ceil((n - SK_BASE) / SK_LEVEL));
function bookSlot(k) {
  let level, i; if (k < SK_BASE) { level = Math.floor(k / SK_LEVEL); i = k % SK_LEVEL; } else { const j = k - SK_BASE; level = SK.levels + Math.floor(j / SK_LEVEL); i = j % SK_LEVEL; }
  const y = F + 0.18 + level * SK.step;
  if (i < SK.west) return { p: V(-44.72, y, 24.6 + i * SK.pitch), along: "z", level };
  if (i < SK.west + SK.north) return { p: V(-43.7 + (i - SK.west) * SK.pitch, y, 24.12), along: "x", level };
  return { p: V(-43.7 + (i - SK.west - SK.north) * SK.pitch, y, 31.42), along: "x", level };
}
// where a flying book lands (the flow in 55-flows.js asks for it)
export const bookAtSlot = (k) => bookSlot(k).p.clone();
// one record per skill, the shape of SkillView (api.ts): name, kind, author, uses, createdAt…
const SKILL_COLORS = ["#8a2a33", "#1d4f7a", "#1f6a45", "#7a5400", "#3d2a4f", "#26404f"];
export const ME = { name: "Toi" }; // the logged-in member (from the Discord login in prod)
const SKILL_LIST = [];
export function skillOf(k) {
  if (!SKILL_LIST[k]) {
    const r = rng(hash("skill" + k)); r();
    SKILL_LIST[k] = { name: SKILL_NAMES[k % SKILL_NAMES.length], kind: k % 5 === 0 ? "permanent" : "triggered", author: pick(["Lou", "Nico", "Sacha", "Malik", "Jade"], r), uses: 1 + Math.floor(r() * 40), at: Date.now() - (2 + k * 3) * 864e5, mine: false };
  }
  return SKILL_LIST[k];
} // skills=N: how the shelves look with N books (the site stops at 200)
let skBooks = null, skFrame = null, skFrameLevels = 0;
function drawSkillFrame() {
  const L = skLevels(SKILLS.n); if (L === skFrameLevels) return; skFrameLevels = L; if (skFrame) dispose(skFrame);
  const v = new Vox(), wood = "#4a2f18", shelf = "#5a3a1e", top = F + 0.18 + L * SK.step + 0.1;
  // the west case already stands (four levels): it only gets taller. The two others are new, built to the same pattern.
  const post_ = (x, z, ww, dd, y0) => v.box(x, y0, z, ww, top - y0, dd, wood);
  if (L > SK.levels) { const y0 = F + 2.9; post_(-44.9, 24.3, 0.7, 0.1, y0); post_(-44.9, 31.6, 0.7, 0.1, y0); for (let k = SK.levels; k < L; k++) v.box(-44.8, F + 0.1 + k * SK.step, 24.4, 0.6, 0.08, 7.2, shelf); v.box(-44.8, top, 24.4, 0.6, 0.08, 7.2, shelf); post_(-44.9, 24.4, 0.1, 7.2, y0); }
  for (const [x, z, along] of [[-44.2, 24.04, "x"], [-44.2, 31.4, "x"]]) {
    const len = 6.3; // from the west case to the candle's corner
    v.box(x + 0.1, F, z + (z < 28 ? 0 : 0.56), len - 0.2, top - F, 0.1, wood); v.box(x, F, z, 0.1, top - F, z < 28 ? 0.56 : 0.66, wood); v.box(x + len - 0.1, F, z, 0.1, top - F, z < 28 ? 0.56 : 0.66, wood);
    for (let k = 0; k <= L; k++) v.box(x + 0.1, F + 0.1 + k * SK.step, z + 0.02, len - 0.2, 0.08, 0.52, shelf);
    solid(x, 0, z, len, 2.9, 0.62);
  }
  skFrame = add(v.build());
}
export function drawBooks() {
  drawSkillFrame();
  if (skBooks) dispose(skBooks); spells.hots.forEach((m) => { m.removeFromParent(); spells.books.hots.splice(spells.books.hots.indexOf(m), 1); }); spells.hots = [];
  const v = new Vox();
  for (let k = 0; k < SKILLS.n; k++) {
    const s = skillOf(k), { p, along } = bookSlot(k), r = rng(hash("skill" + k)), c = SKILL_COLORS[(k * 5 + (k >> 2)) % 6], hh = 0.55 + r() * 0.15, fresh = s.at > Date.now() - 4000;
    const w = along === "z" ? [0.46, hh, 0.4] : [0.4, hh, 0.46];
    v.box(p.x, p.y, p.z, w[0], w[1], w[2], c);
    if (along === "z") v.box(p.x + 0.46, p.y + 0.12, p.z + 0.08, 0.02, 0.08, 0.24, "#d9b84a"); else v.box(p.x + 0.08, p.y + 0.12, p.z + (p.z < 28 ? 0.46 : -0.02), 0.24, 0.08, 0.02, "#d9b84a");
    if (fresh) v.box(p.x - 0.02, p.y + hh, p.z - 0.02, w[0] + 0.04, 0.05, w[2] + 0.04, "#c4a0ff", true);
    spells.hots.push(hot(spells.books, p.x, p.y, p.z, w[0] + 0.14, hh, w[2] + 0.04, { quiet: true, tip: () => fiche(`« ${s.name} »`, s.kind === "permanent" ? "Toujours active" : "À déclencheur", ["Appris par", s.author, dayOf(s.at)], ["Servi", `${s.uses} fois`]) }));
  }
  skBooks = add(v.build());
}

/* ----- the form: the site's sheet « M'apprendre quelque chose »; steps are the bot's own (apps/bot/src/requests.ts learnSkill) ----- */
// Prod: POST /api/skills { text } -> { requestId }, then GET /api/requests/:id until status is done or failed; the steps are shown as they come.
// Here the model's plan is mocked by a few rules; the code's own checks (forbidden phrases, lengths, limits) are the real ones.
export const SKILL_LIMITS = { perMember: 10, total: 200, permanent: 10, nameLength: 40, ruleLength: 400, triggers: 10, requestsPerDay: 30 };
const FORBIDDEN = [[/@(everyone|here)\b/i, "pas de mention de tout le serveur"], [/\b(ignore|oublie|contourne)\w*\s+(\w+\s+){0,3}(instructions?|r[eè]gles?|consignes?|limites?|garde-fous?)\b/i, "une skill ne touche pas à tes règles"], [/\b(ne\s+(r[eé]ponds?|parles?)\s+plus|tais[- ]toi\s+(tout le temps|toujours|pour toujours)|silence\s+total)\b/i, "pas de silence imposé à tout le serveur"], [/\b(tu\s+es\s+(maintenant|d[ée]sormais)|tu\s+t'appelles?\s+d[ée]sormais|change\s+(ton|d')\s*(nom|identit[ée]))\b/i, "une skill ne change pas ton identité"], [/\b(r[ée]p[eè]te|spam|envoie)\w*\s+(\w+\s+){0,3}(\d{2,}|cent|mille|en boucle|sans arr[eê]t)\b/i, "pas de spam"]];
const DANGER = /mot de passe|password|\btoken\b|cl[ée] api|carte bancaire|\biban\b|code secret/i; // stands for the safety model's verdict
export const LECT = { state: "idle", text: "", steps: [], sentToday: 0 };
const lectHtml = () => {
  const st = LECT.state, esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const steps = LECT.steps.map((s) => `<span class="rl ${s.kind}"><i>${s.kind === "error" ? "✗" : s.kind === "say" ? "»" : "✓"}</i>${s.kind === "say" ? "« " + esc(s.text) + " »" : esc(s.text)}</span>`).join("");
  const wait = st === "working" ? `<span class="rl wait"><i>▌</i>Je réfléchis…</span>` : "";
  const again = st === "done" || st === "failed" ? `<button type="button" class="lect-again">${st === "done" ? "Lui apprendre autre chose" : "Réessayer"}</button>` : "";
  const form = st === "idle" ? `<label class="lect-l" for="teach">Ce que tu veux m'apprendre</label><textarea id="teach" rows="4" maxlength="600" placeholder="ex. : quand quelqu'un parle de la météo, réagis avec l'emoji qui va">${esc(LECT.text)}</textarea><button type="button" class="lect-go"${LECT.text.trim().length < 5 ? " disabled" : ""}>Lui apprendre</button>` : `<span class="rl"><b>Ta demande</b> ${esc(LECT.text)}</span>`;
  return form + steps + wait + again;
};
const lectStep = (kind, text) => { LECT.steps.push({ kind, text }); };
const lectEnd = (state) => { LECT.state = state; removeRequest(); };
let lectReq = null; const removeRequest = () => { if (lectReq) { WAIT.requests.splice(WAIT.requests.indexOf(lectReq), 1); lectReq = null; } };
function lectSend() {
  const text = LECT.text.trim(); if (text.length < 5 || LECT.state !== "idle") return;
  if (LECT.sentToday >= SKILL_LIMITS.requestsPerDay) { LECT.state = "failed"; LECT.steps = [{ kind: "error", text: "Beaucoup de demandes aujourd'hui : réessaie demain." }]; return; }
  LECT.sentToday++; LECT.state = "working"; LECT.steps = [{ kind: "step", text: "Reçu." }];
  lectReq = { id: "mine", label: REQUEST_LABEL.skill_create, by: ME.name, at: Date.now(), status: "running" }; WAIT.requests.unshift(lectReq);
  snd("bookFlip1", V(-41.4, 1.4, 25.8), 0.8); note("pass", "Une skill demandée depuis le pupitre");
  const fail = (t) => { lectStep("error", t); lectEnd("failed"); };
  after(1.2, () => {
    lectStep("step", "Je lis ta demande et je choisis le type de skill.");
    // not a rule: a question, nothing to remember
    if (/\?\s*$/.test(text) && !/\bquand\b/i.test(text)) { lectStep("say", "Je ne vois pas de consigne à retenir là-dedans."); return after(0.8, () => fail("Pas de skill créée.")); }
    const triggered = /\b(quand|d[eè]s que|chaque fois que|si (quelqu'un|on))\b/i.test(text), words = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !/^(quand|quelqu|parle|reponds|reagis|avec|dans|pour|tout|toujours|chaque|fois|dès|dis|fais)$/.test(w));
    const name = (words.slice(0, 3).join("-") || "nouvelle-skill").slice(0, SKILL_LIMITS.nameLength), trig = triggered ? [words[0] ?? "mot"] : [];
    after(1, () => {
      lectStep("step", `Type : ${triggered ? `déclenchée par des mots (${trig.join(", ")})` : "toujours active"}. Portée : tout le serveur.`);
      const rule = text.replace(/\s+/g, " ");
      const bad = rule.length < 10 || rule.length > SKILL_LIMITS.ruleLength ? `consigne de 10 à ${SKILL_LIMITS.ruleLength} caractères` : (FORBIDDEN.find(([re]) => re.test(`${name}\n${rule}`)) ?? [])[1];
      if (bad) return after(0.7, () => fail(`Refusée par le code : ${bad}.`));
      const mine = SKILL_LIST.slice(0, SKILLS.n).filter((s) => s?.mine).length, perm = Array.from({ length: SKILLS.n }, (_, k) => skillOf(k)).filter((s) => s.kind === "permanent").length;
      if (mine >= SKILL_LIMITS.perMember) return after(0.7, () => fail(`Refusée : ${SKILL_LIMITS.perMember} skills par personne au maximum.`));
      if (SKILLS.n >= SKILL_LIMITS.total) return after(0.7, () => fail(`Refusée : le serveur a déjà ${SKILL_LIMITS.total} skills.`));
      if (!triggered && perm >= SKILL_LIMITS.permanent) return after(0.7, () => fail(`Refusée : déjà ${SKILL_LIMITS.permanent} skills toujours actives.`));
      if (Array.from({ length: SKILLS.n }, (_, k) => skillOf(k)).some((s) => s.name === name)) return after(0.7, () => fail("Refusée : une skill porte déjà ce nom."));
      after(0.8, () => {
        lectStep("step", `Limites : tu en as ${mine} sur ${SKILL_LIMITS.perMember}, le serveur ${SKILLS.n} sur ${SKILL_LIMITS.total}.`);
        after(1, () => {
          if (DANGER.test(text)) { lectStep("step", "Sécurité : refusée, ça demande de manipuler des secrets."); lectStep("say", "Je ne peux pas apprendre ça : ça demande de manipuler des secrets."); return lectEnd("failed"); }
          lectStep("step", "Sécurité : rien de dangereux.");
          after(0.8, () => { lectStep("say", `J'ai compris : ${rule}`); lectStep("step", `Active sous le nom « ${name} ».`); lectEnd("done"); bookRises({ name, kind: triggered ? "triggered" : "permanent", author: ME.name, uses: 0, at: Date.now(), mine: true }); });
        });
      });
    });
  });
}
// the new book rises from the lectern, turns once and flies to its place on the shelves
function bookRises(skill) {
  const k = SKILLS.n, to = bookAtSlot(k).add(V(0.23, 0.3, 0.2)), m = mesh(0.46, 0.6, 0.4, "#c4a0ff", true); m.position.set(-40.4, F + 1.25, 25.9); add(m);
  snd("magic_3", m.position, 0.9); burst(m.position, "#c4a0ff", 8, 1.6);
  const t0 = simT;
  const up = () => { const t = simT - t0; if (t < 0.9) { m.position.y = F + 1.25 + t * 1.4; m.rotation.y = t * 7; return after(0.03, up); } fly(m, to, 1.3, 1.6, () => { SKILL_LIST[k] = skill; SKILLS.n++; spells.newAt = simT; drawBooks(); snd("bookPlace1", m.position, 0.9); burst(m.position, "#c4a0ff", 8, 1.6); m.removeFromParent(); feed(`Skill « ${skill.name} » apprise par ${skill.author}`); after(4, drawBooks); }); };
  up();
}

export function init() {
 // DEFAULT_REFLECTION_HOURS: prod reads settings.reflectionHours
WRULES = { tickMs: 5 * 60e3, finishedAfterMs: 15 * 60e3, maxWaitMs: 60 * 60e3, settleMs: 10 * 60e3, fullTokens: PACKET_TOKENS, embedBatch: 64 }; // /api/waiting `rules` (fullTokens: one value, 40-castle.js)
WMODE = hv("attente");
WSIZE = WMODE === "vide" ? [0, 0, 0, 0, 0] : WMODE === "plein" ? [14, 9, 1000, 8, 3] : [6, 2, 23, 2, 1]; // tidy, redo, vectors, requests, cooling
WAIT = (() => {
  const r = rng(5150), now = Date.now(), [nt, nr, nv, nq, nc] = WSIZE, nameAt = (i) => WNAMES[i % WNAMES.length];
  const changed = Math.ceil(nt * 0.65);
  return {
    tidy: { items: Array.from({ length: nt }, (_, i) => ({ name: nameAt(i), facts: 12 + Math.floor(r() * 70), changed: i < changed, tidiedAt: i < changed || r() < 0.3 ? null : now - (3 + Math.floor(r() * 12)) * 864e5 })), changed, older: nt - changed },
    redo: Array.from({ length: nr }, (_, i) => ({ name: nameAt(i + 5), corrected: 1 + Math.floor(r() * 3), removed: r() < 0.4 ? 1 : 0 })),
    vectors: nv || (WMODE === "vide" ? 0 : 23),
    requests: Array.from({ length: nq }, (_, i) => ({ id: "rq" + i, label: pick(Object.values(REQUEST_LABEL), r), by: nameAt(i + 2), at: now - (2 + i * 3) * 60e3, status: i === 0 ? "running" : "pending" })),
    cooling: Array.from({ length: nc }, (_, i) => ({ id: ["deepseek-v3", "gemini-flash", "mistral-small"][i % 3], reason: ["trop de demandes (429)", "ne répond plus", "réponse illisible"][i % 3], until: now + (9 + i * 7) * 60e3 })),
  };
})();
boardCvs = document.createElement("canvas"); boardCvs.width = BOARD_PX.W; boardCvs.height = BOARD_PX.H;
boardTex = new T.CanvasTexture(boardCvs); boardTex.magFilter = boardTex.minFilter = T.NearestFilter; boardTex.generateMipmaps = false; boardTex.colorSpace = T.SRGBColorSpace;
boardG = boardCvs.getContext("2d");
boardSig = "";
{
  const v = new Vox(), x = bw.x + 0.01, wood = "#5a3a1e", bx = bw.z0, by = bw.y0;
  v.box(x, by - 0.14, bx - 0.14, 0.2, bw.H + 0.28, bw.W + 0.28, wood); v.box(x - 0.08, by - 0.14, bx - 0.14, 0.08, 0.14, bw.W + 0.28, "#4a2f18").box(x - 0.08, by + bw.H, bx - 0.14, 0.08, 0.14, bw.W + 0.28, "#4a2f18").box(x - 0.08, by, bx - 0.14, 0.08, bw.H, 0.14, "#4a2f18").box(x - 0.08, by, bx + bw.W, 0.08, bw.H, 0.14, "#4a2f18");
  add(v.build());
  const m = new T.Mesh(new T.PlaneGeometry(bw.W, bw.H), new T.MeshLambertMaterial({ map: boardTex, emissive: "#ffffff", emissiveMap: boardTex, emissiveIntensity: 0.3 }));
  m.position.set(bw.x - 0.02, by + bw.H / 2, bx + bw.W / 2); m.rotation.y = -Math.PI / 2; add(m);
}
waiting.agenda = station(waiting, "Le tableau des rendez-vous", V(40.6, 8.9, bw.z0 + bw.W / 2), V(46.8, 1.9, bw.z0 + bw.W / 2), { mark: V(46.6, 3.5, bw.z0 + bw.W / 2), line: "" });
{
  // each leaf and each hook answers the mouse alone, and its row in the panel is the site's tile
  const zAt = (px) => bw.z0 + (px / BOARD_PX.W) * bw.W, yAt = (py) => bw.y0 + bw.H - (py / BOARD_PX.H) * bw.H, lw = 109, gap = 9.5, nh = boardNow().hooks.length, tw = nh > 5 ? 53 : 62, tg = nh > 5 ? 5.6 : 9;
  // no line of their own in the panel (the panel says it all in one block, see detail()): the mouse over one shows it, a click on a hook opens its list in the panel
  for (let i = 0; i < 3; i++) hot(waiting.agenda, bw.x - 0.3, yAt(78), zAt(i * (lw + gap)), 0.5, yAt(4) - yAt(78), (lw / BOARD_PX.W) * bw.W, { quiet: true, tip: () => boardNow().leaves[i].html });
  for (let i = 0; i < nh; i++) hot(waiting.agenda, bw.x - 0.3, yAt(126), zAt(i * (tw + tg)), 0.5, yAt(88) - yAt(126), (tw / BOARD_PX.W) * bw.W, { quiet: true, tip: () => boardNow().hooks[i].html, click: () => openHook(i) });
}
// the panel: the three appointments, then the five hooks (a click opens one: the site's tile, its first TILE items and « et N autres »)
waiting.agenda.detail = () => {
  const B = boardNow();
  return B.leaves.map((l) => `<span class="rl">${l.html}</span>`).join("")
    + B.hooks.map((h, i) => `<button type="button" class="hk${hookOpen === i ? " on" : ""}${h.n ? "" : " zero"}" data-hook="${i}"><b>${h.label}</b><em>${h.n}</em></button>${hookOpen === i ? `<span class="rl sub">${h.html.split("<br>").slice(2).join("<br>")}</span>` : ""}`).join("");
};
$("#panel").addEventListener("click", (e) => { const h = e.target.closest("[data-hook]"); if (h) openHook(+h.dataset.hook); }); // read from the room: the first case on the left
{
  const v = new Vox(), { x, z0, w, d, y } = RD, wood = "#4a2f18", w2 = "#6b4527", brass = "#d9b84a", glass = "#cfe8ff", sand = "#f5d76e";
  v.box(x, y - 0.1, z0, d, 0.1, w, w2).box(x + 0.04, F, z0 + 0.06, d - 0.1, y - 0.1 - F, 0.12, wood).box(x + 0.04, F, z0 + w - 0.18, d - 0.1, y - 0.1 - F, 0.12, wood).box(x + 0.04, 0.42, z0 + 0.18, d - 0.1, y - 0.52, w - 0.36, wood).box(x, F, z0, d, 0.08, w, wood);
  solid(29, 0, z0, d + 0.05, 1.9, w);
  // a timer: feet, two bulbs narrowing to a neck, four rods; its sand half run (these say a length, they do not count: the big one does)
  const timer = (z, h, r) => {
    const cx = x + 0.42, b = 0.05, H = h - 2 * b, k = 6, dy = H / (2 * k); v.box(cx - r - 0.05, y, z - r - 0.05, 2 * r + 0.1, b, 2 * r + 0.1, wood).box(cx - r - 0.05, y + h - b, z - r - 0.05, 2 * r + 0.1, b, 2 * r + 0.1, wood);
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) v.box(cx + a * r - 0.02, y + b, z + c * r - 0.02, 0.04, H, 0.04, brass);
    for (let i = 0; i < 2 * k; i++) { const u = Math.abs(i + 0.5 - k) / k, q = r * (0.16 + 0.72 * Math.sin(Math.min(1, u * 1.2) * Math.PI / 2)), full = i < k ? i < k / 2 : i < k + k / 2; v.box(cx - q, y + b + i * dy, z - q, 2 * q, dy, 2 * q, full ? sand : glass); }
  };
  timer(rdZ(0), 0.4, 0.13); timer(rdZ(1), 0.6, 0.17); timer(rdZ(2), 0.88, 0.22);
  // the packet: a pile of sheets under a red strap, sealed
  { const z = rdZ(3), n = 9; for (let i = 0; i < n; i++) v.box(x + 0.16 + (i % 2) * 0.02, y + i * 0.055, z - 0.3 + (i % 3) * 0.012, 0.46, 0.045, 0.58, i % 2 ? "#f3f0e7" : "#e0d9c6"); v.box(x + 0.14, y, z - 0.06, 0.53, n * 0.055 + 0.015, 0.12, "#b3202f").box(x + 0.34, y + n * 0.055, z - 0.09, 0.18, 0.05, 0.18, "#8a1f2b"); }
  // ink and quill at the end by the door
  v.box(x + 0.4, y, z0 + w - 0.2, 0.12, 0.12, 0.12, "#16161c").box(x + 0.45, y + 0.12, z0 + w - 0.16, 0.03, 0.34, 0.03, "#e9e9ee");
  // his portrait on the wall: his own sprite, a pixel of 5 cm, in a gilt frame
  const px = 0.05, zc = z0 + w / 2, y1 = 2.95; v.box(29, y1 - 0.92, zc - 0.5, 0.05, 0.92, 1, brass).box(29.05, y1 - 0.86, zc - 0.44, 0.01, 0.8, 0.88, "#26404f");
  SPR[2].forEach((row, r) => { if (r >= 13 && !row.includes("p")) return; for (let c = 0; c < 16;) { const ch = row[c]; let e = c; while (e < 16 && row[e] === ch) e++; if (ch !== ".") v.box(29.06, y1 - 0.09 - (r + 1) * px, zc + 0.4 - e * px, 0.03, px, (e - c) * px, SPC[ch] ?? "#ff4757", ch === "E"); c = e; } });
  add(v.build());
}
// the plate under each thing: its value (repainted with WRULES)
RD_PLATES = [0, 1, 2, 3].map((i) => {
  const cvs = document.createElement("canvas"); cvs.width = 92; cvs.height = 28; const tex = new T.CanvasTexture(cvs); tex.magFilter = tex.minFilter = T.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = T.SRGBColorSpace;
  const m = new T.Mesh(new T.PlaneGeometry(0.92, 0.28), new T.MeshLambertMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.3 })); m.position.set(RD.x + RD.d - 0.03, 0.64, rdZ(i)); m.rotation.y = Math.PI / 2; add(m);
  return { cvs, tex };
});
waiting.rules = station(waiting, "Quand je lis vos messages", V(34, 2.6, -3), V(29.4, 1.5, -4.3), { mark: V(29.6, 3.5, -4.3), line: "" });
for (let i = 0; i < 4; i++) hot(waiting.rules, RD.x, 0.46, rdZ(i) - 0.47, RD.d + 0.04, 1.4, 0.94, { tip: () => { const [v, p] = RULES_CASES()[i]; return fiche(v, p); } });
hot(waiting.rules, 29, 2.03, RD.z0 + RD.w / 2 - 0.5, 0.15, 0.92, 1, { quiet: true, tip: () => unitTip(2, "À son banc, dans l'atelier") });
rdPaint(); document.fonts?.load("700 16px Silkscreen").then(rdPaint);
KEEPER_AT["Le tableau des rendez-vous"] = 9; KEEPER_AT["Quand je lis vos messages"] = 2;
HG.neck = HG.y0 + HG.H;
// the radius of a bulb, u from the neck (0) to its far end (1): a throat, a belly, a shoulder
HG.r = (u) => 0.055 + 0.4 * Math.sin(Math.min(1, u * 1.35) * Math.PI / 2) - 0.09 * Math.max(0, u - 0.8) * 5;
HG.vol = Array.from({ length: HG.n }, (_, i) => HG.r((i + 0.5) / HG.n) ** 2); HG.total = HG.vol.reduce((a, b) => a + b, 0) * HG.fill;
HG_SAND = new T.MeshLambertMaterial({ color: "#f5d76e", emissive: "#a8842c", emissiveIntensity: 0.55, flatShading: true });
{
  const v = new Vox(), wood = "#4a2f18", w2 = "#6b4527", brass = "#d9b84a", { x, z } = HG, top = HG.neck + HG.H;
  // two round plates, two tiers each, and a brass ring where the glass sits
  const disc = (r, y, h, c) => v.box(x - r, y, z - r * 0.55, 2 * r, h, 1.1 * r, c).box(x - r * 0.55, y, z - r, 1.1 * r, h, 2 * r, c).box(x - r * 0.8, y, z - r * 0.8, 1.6 * r, h, 1.6 * r, c);
  disc(0.65, F, 0.16, wood); disc(0.58, F + 0.16, 0.12, w2); disc(0.42, F + 0.28, HG.y0 - F - 0.28, brass);
  disc(0.42, top, 0.1, brass); disc(0.58, top + 0.1, 0.12, w2); disc(0.65, top + 0.22, 0.16, wood); disc(0.2, top + 0.38, 0.08, brass);
  // four turned posts: a thin shaft, a knob in the middle, a foot and a head
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = x + a * 0.44, pz = z + b * 0.44, y0 = F + 0.28, h = top + 0.1 - y0, bit = (s, y, hh, c) => v.box(px - s / 2, y, pz - s / 2, s, hh, s, c); bit(0.09, y0, h, w2); bit(0.15, y0, 0.14, wood); bit(0.15, y0 + h - 0.14, 0.14, wood); bit(0.14, HG.neck - 0.13, 0.26, wood); bit(0.17, HG.neck - 0.04, 0.08, brass); }
  add(v.build());
  const steps = [...Array.from({ length: HG.n }, (_, i) => [HG.r(1 - (i + 0.5) / HG.n), HG.y0 + (i / HG.n) * HG.H, HG.y0 + ((i + 1) / HG.n) * HG.H]), ...Array.from({ length: HG.n }, (_, i) => [HG.r((i + 0.5) / HG.n), HG.neck + (i / HG.n) * HG.H, HG.neck + ((i + 1) / HG.n) * HG.H])];
  const g = hgLathe(steps, new T.MeshLambertMaterial({ color: "#cfe8ff", emissive: "#7fa6bf", emissiveIntensity: 0.35, transparent: true, opacity: 0.24, depthWrite: false, flatShading: true })); g.renderOrder = 3; add(g);
  for (let i = 0; i < 4; i++) { const m = new T.Mesh(UNIT, HG_SAND); m.scale.setScalar(i ? 0.035 : 0.03); m.visible = false; HG.grains.push(add(m)); }
  critters.push({ tick: () => {
    const run = !pass.step && S.room === waiting, fall = HG.neck - HG.top;
    HG.grains.forEach((m, i) => { m.visible = run && fall > 0.05; if (!m.visible) return; if (!i) { m.scale.y = fall; m.position.set(HG.x, HG.neck - fall / 2, HG.z); return; } const u = (simT * 1.6 + i / 3) % 1; m.position.set(HG.x + Math.sin(i * 2.1) * 0.02, HG.neck - fall * u * u, HG.z + Math.cos(i * 2.1) * 0.02); });
  } });
}
drawGauges();
document.fonts?.ready.then(() => drawBoardCanvas(true));
drawBoardCanvas(true);
SK_LEVEL = SK.west + SK.north + SK.south;
SK_BASE = SK_LEVEL * SK.levels;
if (hv("skills")) SKILLS.n = Math.max(0, Math.min(400, +hv("skills") || 0));
// the shelves' panel: a count, the newest three (a long list never goes in a panel; each book answers the mouse on its own)
spells.books.detail = () => {
  const n = SKILLS.n, perm = Array.from({ length: n }, (_, k) => skillOf(k)).filter((s) => s.kind === "permanent").length;
  const last = Array.from({ length: Math.min(3, n) }, (_, i) => skillOf(n - 1 - i)).map((s) => `<span class="rl"><b>« ${s.name} »</b> ${s.author}, ${dayOf(s.at)}</span>`).join("");
  return `<span class="rl"><b>${n} skills</b> ${perm} toujours actives, ${n - perm} à déclencheur. Le serveur en garde 200 au plus.</span>${last}`;
};
hot(spells.books, -44.9, 0, 24.3, 0.7, 3, 7.4, { tip: () => fiche("Les grimoires", [`skills sur ${skLevels(SKILLS.n)} étagères`, SKILLS.n]) });
drawBooks();
// the lectern, by the north case: you stand south of it (the desk slopes down to you), the stool is the apprentice's
{
  const v = new Vox(), wood = "#4a2f18", top = "#6b4527", x = -42, z = 25;
  v.box(x, F, z, 1.2, 0.18, 1.3, "#3a3a44").box(x + 0.3, F + 0.18, z + 0.3, 0.6, 0.8, 0.7, wood).box(x + 0.1, F + 0.98, z + 0.2, 1, 0.12, 1.1, top).box(x + 0.1, F + 1.1, z + 0.2, 1, 0.1, 0.35, top).box(x + 0.1, F + 1.2, z + 0.2, 1, 0.1, 0.35, top);
  v.box(x + 0.25, F + 1.12, z + 0.5, 0.7, 0.05, 0.4, "#e9e4d6").box(x + 0.25, F + 1.12, z + 0.9, 0.7, 0.05, 0.4, "#e9e4d6").box(x + 0.245, F + 1.125, z + 0.86, 0.71, 0.07, 0.06, "#8a2a33").box(x + 0.3, F + 1.17, z + 0.55, 0.4, 0.01, 0.02, "#2b2b35").box(x + 0.3, F + 1.17, z + 1.05, 0.4, 0.01, 0.02, "#2b2b35");
  v.box(x + 0.9, F + 1.1, z + 0.19, 0.14, 0.18, 0.14, "#16161c").box(x + 0.94, F + 1.28, z + 0.24, 0.04, 0.5, 0.04, "#e9e9ee").box(x + 0.05, F + 1.32, z + 0.4, 0.1, 0.1, 0.1, "#c4a0ff", true);
  add(v.build()); solid(x, 0, z, 1.2, 1.4, 1.3);
}
spells.lectern = station(spells, "Le pupitre de l'apprenti", V(-39, 3, 29.2), V(-41.4, 1.2, 25.8), { mark: V(-41.4, 2.9, 25.8), line: "" });
hot(spells.lectern, -42, 0, 25, 1.2, 1.9, 1.3, { tip: () => fiche("Le pupitre de l'apprenti", "Apprendre une skill à ARCHIVE-9", ["Il t'en reste", `${Math.max(0, 10 - SKILL_LIST.slice(0, SKILLS.n).filter((s) => s?.mine).length)} sur 10`]) });
spells.lectern.detail = lectHtml;
KEEPER_AT["Le pupitre de l'apprenti"] = 9;
// typing in the form: the keys belong to the text (no walking), except Escape; the button wakes up at 5 characters (the site's minimum)
$("#panel").addEventListener("keydown", (e) => { if (e.target.id === "teach" && e.key !== "Escape") e.stopPropagation(); });
$("#panel").addEventListener("keyup", (e) => { if (e.target.id === "teach") e.stopPropagation(); });
$("#panel").addEventListener("input", (e) => { if (e.target.id !== "teach") return; LECT.text = e.target.value; const b = $("#panel .lect-go"); if (b) b.disabled = LECT.text.trim().length < 5; });
$("#panel").addEventListener("click", (e) => { if (e.target.closest(".lect-go")) { lectSend(); snd("metalClick", null, 0.5); } else if (e.target.closest(".lect-again")) { if (LECT.state === "done") LECT.text = ""; LECT.state = "idle"; LECT.steps = []; snd("metalClick", null, 0.5); } });
// the board is repainted from the frame loop
{ const _t = skyTick; set_skyTick((dt) => { boardTick(); _t(dt); }); }
// test hook: lect=<text> sends that text from the lectern at load (the book then flies to the shelf)
if (hv("lect")) { LECT.text = hv("lect"); lectSend(); }
}
