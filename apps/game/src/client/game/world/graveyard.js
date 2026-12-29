import { REF, T, V, fr, hash, pick, rng } from "../engine/boot.js";
import { DOSSIERS, DRAWERS, REMOVED, TIDY } from "../data/server-data.js";
import { GRID, S, Vox, add, dispose, h2, hv, mesh, sh, simT, solid, solids, stone } from "../engine/three-setup.js";
import { SEATS } from "../actors/seats-list.js";
import { note } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { reliefAt } from "./relief.js";
import { KEEP, lanterns } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { posteLamp } from "./stations.js";
import { hot, station } from "./buildings.js";
import { OUT_ST } from "./castle.js";
import { critters, nightOnly, tipBox } from "./surroundings.js";
import { PIXFONT, paintedPlane } from "./square.js";
import { SETTINGS, TECH } from "./chronicles-crypt.js";
import { memberOf } from "../actors/member-looks.js";
import { after, player } from "../actors/people.js";
import { AWAKE_MIN, vclock } from "../actors/villagers.js";
import { flapWings, fly, mkBird } from "../data/flows.js";
import { PIN, pinItem } from "../ui/pointing.js";
import { pEsc } from "../data/piles.js";

/* ---------- the graveyard of fragments: what the tidying took out of the dossiers for good (fact_operations: delete, merge) ----------
   WHAT RESTS HERE (the Journal's own rows: date, pass, dossier, reason, status; never a fragment's text)
   - a stone per fragment removed (op delete, status done or applied). Its shape says which pass removed it (GY_RUN), its band the drawer it
     was in, its earth how long ago: fresh today, bare for GY_WEEK days with a candle, grassed over after. Flowers: its person wrote in the
     last 24 hours (the villagers' own rule, AWAKE_MIN).
   - the caveau: a vault per fragment that absorbed others (op merge), a plaque per fragment it absorbed.
   - the gravedigger's corner: an open pit per removal that waits for an admin (status planned, the dry run), a wisp over each at night;
     his lantern burns while the dry run is on.
   NOT HERE: moved and rewritten fragments (they live), ignored messages (the sewers), unheard channels (shutters in town), old versions
   (the chronicles), quiet members (they are away, not dead), dismissed operations (the fragment stayed).
   0, FEW, MANY
   - the yard has GY_PLOTS plots (what fits between its walls and alleys): the newest removals lie there, oldest first from the north-west,
     so the newest are by the gravedigger. With none: open plots, each marked by its peg.
   - everything older rests in the ossuary under the north wall: a niche per month with its count. GY_NICHES niches (the wall's length):
     with more months, the first niche holds every older one.
   - the caveau has GY_VAULTS vaults and the corner GY_PITS pits: the newest, and the last one says how many more (smallFit, as everywhere).
   So the triangles do not grow with the numbers: about 14 000 at most, whatever was removed (body[data-gy] says how many now).
   RELIEF: everything here is placed from GY (x, z: the north-west corner) through gyY(x, z), the ground's height (GY.y0 today). Raise the
   place or terrace it there, nowhere else.
   Hashes: tombes=N (removals), fusions=N (merges), fosses=N (pits waiting). */
export const GY = { x: 103, z: -122, w: 30, d: 23, y0: 0, lights: [], key: null, mesh: [], solids: [], graves: [], vaults: [], pits: [], months: [], n: {} };
export const gyY = (x, z) => GY.y0 + reliefAt(GY.x + GY.w / 2, GY.z + GY.d / 2); // one height for the whole yard: its pad on the knoll (24-relief.js), 0 with #relief=off
// local metres (x east, z south, from the north-west corner) to the world
export const gyBox = (v, x, y, z, w, h, d, c, glow, faces) => v.box(GY.x + x, gyY(GY.x + x + w / 2, GY.z + z + d / 2) + y, GY.z + z, w, h, d, c, glow, faces);
const gyTop = (v, x, y, z, w, d, c) => gyBox(v, x, y, z, w, 0, d, c, false, 4);
export const gyStone = (v, x, y, z, w, h, d, c, seed) => stone(v, GY.x + x, gyY(GY.x + x + w / 2, GY.z + z + d / 2) + y, GY.z + z, w, h, d, c, seed);
export const gySolid = (x, y, z, w, h, d) => solid(GY.x + x, gyY(GY.x + x + w / 2, GY.z + z + d / 2) + y, GY.z + z, w, h, d);
export const gyAt = (x, y, z) => V(GY.x + x, gyY(GY.x + x, GY.z + z) + y, GY.z + z);
const gyPart = (x, y, z, w, h, d) => [GY.x + x, gyY(GY.x + x + w / 2, GY.z + z + d / 2) + y, GY.z + z, w, h, d];
export const gyHot = (st, x, y, z, w, h, d, item) => { const [a, b, c] = gyPart(x, y, z, w, h, d); return hot(st, a, b, c, w, h, d, item); };
const gyUnsolid = (q) => { const i = solids.indexOf(q); if (i >= 0) solids.splice(i, 1); for (const a of GRID.values()) { const j = a.indexOf(q); if (j >= 0) a.splice(j, 1); } }; // nothing grows in the yard, nor before the gate (you see it from the trail)

// the plots: five rows of twelve, less the caveau's forecourt and the gravedigger's corner
const GY_PLOTS = [];
// niches: the ossuary is 8.8 long, a niche and its pier 1.075 · vaults: 5 doors of 1.3 on the caveau's 10 m, two rows under its cornice
// pits: 3 of 1 m across the corner's 6 m, two rows before the tools
const GY_NICHES = 8, GY_VAULTS = 10, GY_PITS = 6, GY_WEEK = 7;
export const GY_M = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."], GY_MONTH = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
// the Journal's words for a pass and a status (apps/web/src/server/journal.ts)
export const GY_RUN = { nightly: "Rangement", cleanup: "Grand ménage des dossiers", analysis: "Analyse", site: "Après une correction" };
export const GY_STATUS = { done: "fait", applied: "appliqué par un admin", planned: "en attente d'un admin" };
const GY_SHAPE = { nightly: "stèle ronde", cleanup: "dalle basse", analysis: "obélisque", site: "planche de bois" };

/* --- the sample (prod: GET /api/journal rows `operations`, with the removed fragment's drawer joined) --- */
// the prototype's clock: its data is frozen on the evening of the last pass, so « today » is that day (prod: the real one)
let GY_T0;
export let GY_T1;
export const GY_WHY = ["Contredit par un message plus récent.", "Dit deux fois dans le même dossier.", "C'est passé, la date est derrière.", "Trop vague pour servir.", "Réglé depuis, un autre fragment le dit.", "Une blague prise pour un fait.", "Ne parle pas de cette personne."];
const GY_WHY2 = ["Les deux disent la même chose.", "Le second contient le premier.", "Même goût, dit deux fois."];
const gyRef = (r) => Array.from({ length: 6 }, () => REF[Math.floor(r() * REF.length)]).join("");
// (the reason by its own hash: drawn sixth from dice whose seeds are a step apart, the seven merges all had the first one)
export function gyMock(op, i, at, ref) {
  const r = rng(hash(op + i) + 5), who = DOSSIERS[1 + Math.floor(r() * r() * (DOSSIERS.length - 1))].name, x = r();
  return { id: op + i, op, ref: ref ?? gyRef(r), who, drawer: DRAWERS[Math.floor(r() * DRAWERS.length)][0], run: x < 0.72 ? "nightly" : x < 0.84 ? "cleanup" : x < 0.95 ? "analysis" : "site",
    status: r() < 0.8 ? "done" : "applied", why: (r(), (op === "merge" ? GY_WHY2 : GY_WHY)[hash("why" + op + i) % (op === "merge" ? GY_WHY2 : GY_WHY).length]), at, merged: op === "merge" ? Array.from({ length: 1 + (r() < 0.3) + (r() < 0.1) }, () => gyRef(r)) : [] };
}
// n dates from the first day to the last pass, the last `today` of them on that evening
export const gyDates = (n, today, seed) => { const r = rng(seed); return Array.from({ length: n }, (_, i) => (i >= n - today ? GY_T1 + (i - n + today) * 60000 : GY_T0 + r() * (GY_T1 - 86400000 - GY_T0))).sort((a, b) => a - b); };
// what waits for an admin, and what he applied: the crypt's own list (47-chronicles-admin.js)
const gyTech = () => GY.planned ?? TECH.operations.filter((o) => (o.op === "delete" || o.op === "merge") && o.status !== "dismissed" && o.status !== "failed").map((o) => ({ id: o.id, op: o.op, ref: o.ref, who: o.memberName, drawer: null, run: o.run, status: o.status, why: o.reason, at: Date.parse(o.decidedAt ?? o.createdAt), merged: (o.details.merged ?? []).map((m) => m.ref) }));
const gyAll = () => [...GY.ops, ...gyTech()];
export let GRAVES; // every fragment removed: the secret's line counts them (45-around.js)
// the tidying removed one (55-flows.js), or merged two: a stone, a vault
export function grave(ref, when, quiet, who, drawer) {
  GY.ops.push({ ...gyMock("delete", GY.ops.length, GY.now + 60000, ref), status: "done", run: "nightly", ...(who ? { who, drawer } : {}) }); GY.key = null;
  if (!quiet) note("grave", `#${ref} retiré`);
}
export function gyMerge(who, drawer) { const o = gyMock("merge", GY.ops.length, GY.now + 60000); GY.ops.push({ ...o, status: "done", run: "nightly", who, drawer }); GY.key = null; note("grave", `#${o.merged.join(", #")} fusionné${o.merged.length > 1 ? "s" : ""} dans #${o.ref}`); }

/* --- what never changes: walls, gate, alleys, the caveau, the ossuary, the old tree, the corner's tools --- */
let gyV;
let gyP;
export const gyS = (n) => (n > 1 ? "s" : ""), gyDay = (t) => { const d = new Date(t); return `${d.getDate()} ${GY_M[d.getMonth()]} ${d.getFullYear()}`; };
const gyDry = () => GY.planned ? true : SETTINGS.tidyDryRun, gySame = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
// its person wrote in the last 24 hours (52-villagers.js: the same rule shows or hides a villager)
const gyAwake = (who) => { const m = memberOf.get(who); return !!m?.last && m.last.at > vclock() - AWAKE_MIN * 60000; };
const gyEpitaph = (o, word, ...more) => fiche(`#${o.ref}`, [word, "", `le ${gyDay(o.at)}`], GY_RUN[o.run] ?? GY_RUN.nightly, ["dossier de", pEsc(o.who)], o.drawer && ["Tiroir", pEsc(o.drawer)], o.merged.length ? ["Absorbe", `#${o.merged.join(", #")}`] : null, `Raison : ${pEsc(o.why)}`, ["Statut", GY_STATUS[o.status]], ...more);
// the small parts of each « poste » (one part = one row), redrawn when the rows change, as in 83-small-parts.js
const gyParts = (st, list) => { const item = { quiet: true, parts: list, tip: () => st.name, verb: () => (PIN.item === item ? "Détacher" : "Épingler"), click: (h) => pinItem(h) }, m = hot(st, 0, 0, 0, 1, 1, 1, item); m.scale.setScalar(0); return m; };
let gyHots;
const gyPlates = []; // the niches' painted plates, made once
let gyFlame;

export function gySync() {
  const all = gyAll(), key = all.map((o) => o.id + o.status[0] + (gyAwake(o.who) ? 1 : 0)).join(); if (key === GY.key) return; GY.key = key;
  const now = (GY.now = all.reduce((t, o) => Math.max(t, o.at), GY_T1)), v = new Vox(), e = new Vox(); e.surf = false;
  const B = (...a) => gyBox(v, ...a), E = (...a) => gyBox(e, ...a);
  for (const q of GY.solids) gyUnsolid(q); GY.solids = []; GY.mesh.forEach(dispose);
  // THE YARD: the newest removals, oldest first; the plots left are open
  const dead = all.filter((o) => o.op === "delete" && o.status !== "planned").sort((a, b) => a.at - b.at), yard = dead.slice(-GY_PLOTS.length), old = dead.slice(0, dead.length - yard.length);
  GRAVES.length = 0; GRAVES.push(...dead);
  GY.graves = yard.map((o, i) => {
    const [x, z] = GY_PLOTS[i], t = h2(i, 7) * 0.3, days = (now - o.at) / 86400000, fresh = gySame(o.at, now), week = days < GY_WEEK, awake = gyAwake(o.who), band = DRAWERS.find((d) => d[0] === o.drawer)?.[1] ?? "#c9a36a"; let f = 0.26, by = 0.62 + t;
    if (o.run === "cleanup") { B(x, 0, z - 0.05, 1.1, 0.5, 0.42, "#7d7d8c"); B(x + 0.1, 0.5, z, 0.9, 0.32 + t, 0.3, "#8d8d98"); f = 0.3; by = 0.6; }
    else if (o.run === "analysis") { B(x + 0.2, 0, z - 0.1, 0.7, 0.22, 0.52, "#7d7d8c"); B(x + 0.33, 0.22, z + 0.02, 0.44, 1.2 + t, 0.3, "#9a9aa6"); B(x + 0.4, 1.42 + t, z + 0.06, 0.3, 0.2, 0.22, "#8d8d98"); f = 0.32; by = 0.9 + t; }
    else if (o.run === "site") { E(x + 0.48, 0, z + 0.06, 0.14, 1.15 + t, 0.14, "#4a2f18"); E(x + 0.15, 0.62 + t, z + 0.2, 0.8, 0.44, 0.06, "#6b4527"); by = 0.92 + t; }
    else { B(x + 0.1, 0, z, 0.9, 1 + t, 0.26, "#8d8d98"); B(x + 0.25, 1 + t, z, 0.6, 0.2, 0.26, "#8d8d98"); B(x + 0.3, 0.42 + t, z + f, 0.5, 0.06, 0.02, "#4d545f"); B(x + 0.36, 0.28 + t, z + f, 0.38, 0.06, 0.02, "#4d545f"); }
    B(o.run === "analysis" ? x + 0.4 : x + 0.3, by, z + f, o.run === "analysis" ? 0.3 : 0.5, 0.1, 0.025, band);
    // its earth: fresh today, bare this week, grassed over after
    if (fresh) { E(x, 0, z + 0.32, 1.1, 0.26, 1.5, "#4a3520"); E(x + 0.2, 0.26, z + 0.6, 0.6, 0.1, 0.9, "#5a4226"); E(x + 1.12, 0, z + 1.2, 0.22, 0.14, 0.26, "#4a3520"); }
    else E(x, 0, z + 0.32, 1.1, week ? 0.15 : 0.1, 1.5, week ? "#5a4a32" : "#35603a");
    if (week) { E(x + 0.86, 0.1, z + 0.42, 0.1, 0.26, 0.1, "#e9e4d6"); gyBox(e, x + 0.88, 0.36, z + 0.44, 0.06, 0.1, 0.06, "#ffc46b", "lamp"); }
    if (awake) for (const [a, c, col] of [[0.08, 1.5, "#f5d76e"], [0.3, 1.62, "#e9e9ee"], [0.52, 1.52, "#c4a0ff"]]) { E(x + a + 0.05, 0.1, z + c + 0.05, 0.05, 0.26, 0.05, "#2f6b34"); E(x + a, 0.34, z + c, 0.16, 0.13, 0.16, col); }
    GY.solids.push(gySolid(x + 0.1, 0, z, 0.9, 1.2, 0.3));
    return { o, box: gyPart(x - 0.05, 0, z - 0.1, 1.2, 1.6, 2), tip: () => gyEpitaph(o, "Retiré", ["Pierre", GY_SHAPE[o.run] ?? GY_SHAPE.nightly], awake && `Fleurie : ${pEsc(o.who)} a écrit depuis moins de 24 h`) };
  });
  for (const [x, z] of GY_PLOTS.slice(yard.length)) { gyTop(e, x, 0.02, z + 0.3, 1.1, 1.5, "#2f5230"); E(x + 0.45, 0, z, 0.2, 0.16, 0.2, "#8d8d98"); }
  // THE OSSUARY: a niche per month of what no longer lies in the yard; with more months than niches, the first holds the older ones
  const byMonth = (l) => { const m = new Map(); for (const o of l) { const d = new Date(o.at), k = d.getFullYear() * 12 + d.getMonth(); m.set(k, (m.get(k) ?? 0) + 1); } return [...m].sort((a, b) => a[0] - b[0]); };
  const fold = (l) => (l.length <= GY_NICHES ? l.map(([k, n]) => [k, n, false]) : [[l[l.length - GY_NICHES][0], l.slice(0, l.length - GY_NICHES + 1).reduce((s, x) => s + x[1], 0), true], ...l.slice(l.length - GY_NICHES + 1).map(([k, n]) => [k, n, false])]);
  const name = (k, short) => `${(short ? GY_M : GY_MONTH)[k % 12]} ${Math.floor(k / 12)}`, niches = fold(byMonth(old));
  GY.months = fold(byMonth(dead)).map(([k, n, more]) => [(more ? "Jusqu'à " : "") + name(k, true), n]);
  niches.forEach(([k, n, more], i) => {
    const x = 0.8 + i * 1.075; B(x + 0.26, 0.5, 1.12, 0.36, 0.4, 0.36, "#8a7a5a"); B(x + 0.2, 0.9, 1.06, 0.48, 0.08, 0.48, "#6b5d42"); B(x + 0.33, 0.98, 1.19, 0.22, 0.1, 0.22, "#8a7a5a");
    const P = (gyPlates[i] ??= (() => { const p = paintedPlane(64, 40, 0.8, 0.5); p.m.position.copy(gyAt(x + 0.44, 1.75, 0.97)); p.m.userData.key = "plate"; return add(p.m), p; })()), g = P.g;
    g.fillStyle = "#2b2b35"; g.fillRect(0, 0, 64, 40); g.fillStyle = "#f3f0e7"; g.textAlign = "center"; g.textBaseline = "middle";
    for (const [t, y, px] of [[(more ? "< " : "") + name(k, true).toUpperCase(), 11, 8], [fr(n), 27, 16]]) { g.font = PIXFONT(px, true); const w = g.measureText(t).width; g.save(); g.translate(32, y); g.scale(Math.min(1, 58 / w), 1); g.fillText(t, 0, 0); g.restore(); }
    P.tex.needsUpdate = true; P.m.visible = true;
  });
  gyPlates.forEach((p, i) => { if (i >= niches.length) p.m.visible = false; });
  const nicheParts = niches.map(([k, n, more], i) => ({ box: gyPart(0.8 + i * 1.075, 0.5, 0.95, 0.875, 1.7, 0.75), tip: () => fiche(more ? `Jusqu'à ${name(k).toLowerCase()}` : name(k), [`fragment${gyS(n)} retiré${gyS(n)} à l'ossuaire`, fr(n)]) }));
  GY.graves.push(...nicheParts);
  // THE CAVEAU: the newest merges, top row first; a vault that waits for an admin stands ajar
  const merges = all.filter((o) => o.op === "merge").sort((a, b) => b.at - a.at), fit = (l, n) => (l.length <= n ? l : [...l.slice(0, n - 1), { more: l.length - n + 1 }]), VG = "#4a5a52";
  GY.vaults = []; for (let s = 0; s < GY_VAULTS; s++) {
    const o = fit(merges, GY_VAULTS)[s], x = 10.45 + (s % 5) * 1.9, y = s < 5 ? 2.05 : 0.55;
    B(x - 0.05, y + 1.15, 3, 1.4, 0.09, 0.1, "#9a9aa6"); B(x, y, 3, 1.3, 1.15, 0.03, "#14141a"); if (!o) continue;
    if (o.more) { B(x, y, 3.03, 1.3, 1.15, 0.05, VG); B(x + 0.25, y + 0.4, 3.08, 0.8, 0.36, 0.02, "#c9a36a"); GY.vaults.push({ box: gyPart(x, y, 3, 1.3, 1.15, 0.25), tip: () => fiche(`Et ${fr(o.more)} autre${gyS(o.more)} fusion${gyS(o.more)}`) }); continue; }
    if (o.status === "planned") B(x + 0.85, y, 3.03, 0.5, 1.15, 0.07, VG); else { B(x, y, 3.03, 1.3, 1.15, 0.05, VG); B(x + 0.6, y + 0.3, 3.08, 0.1, 0.16, 0.03, "#c9a36a"); }
    // a plaque per fragment it absorbed: three fit on a door, the third is brass when there are more (the vault's line names them all)
    o.merged.slice(0, 3).forEach((_, k) => o.status !== "planned" && B(x + 0.08 + k * 0.4, y + 0.74, 3.08, 0.34, 0.2, 0.02, k === 2 && o.merged.length > 3 ? "#c9a36a" : "#e9e4d6"));
    GY.vaults.push({ o, box: gyPart(x, y, 3, 1.3, 1.15, 0.25), tip: () => gyEpitaph(o, o.status === "planned" ? "Fusion proposée" : "Fusionné") });
  }
  // THE CORNER: an open pit per removal that waits, its earth beside it, a stake with its tag
  const wait = all.filter((o) => o.op === "delete" && o.status === "planned").sort((a, b) => b.at - a.at);
  GY.pits = fit(wait, GY_PITS).map((o, s) => {
    const x = 23.5 + (s % 3) * 1.9, z = s < 3 ? 15.5 : 18;
    gyTop(e, x, 0.04, z, 1, 1.9, "#15110c"); for (const [a, c, w, d] of [[-0.12, -0.12, 1.24, 0.12], [-0.12, 1.9, 1.24, 0.12], [-0.12, 0, 0.12, 1.9], [1, 0, 0.12, 1.9]]) E(x + a, 0, z + c, w, 0.1, d, "#5a4a32");
    E(x + 1.12, 0, z + 0.3, 0.5, 0.34, 1.2, "#4a3520"); E(x + 1.2, 0.34, z + 0.5, 0.34, 0.16, 0.7, "#5a4226"); E(x + 0.46, 0, z - 0.3, 0.09, 0.95, 0.09, "#4a2f18"); E(x + 0.3, 0.6, z - 0.2, 0.42, 0.28, 0.03, o.more ? "#c9a36a" : "#e9e4d6");
    return { o: o.more ? null : o, box: gyPart(x - 0.12, 0, z - 0.4, 1.8, 1, 2.45), tip: () => (o.more ? fiche(`Et ${fr(o.more)} autre${gyS(o.more)} fosse${gyS(o.more)}`) : gyEpitaph(o, "Retrait proposé")) };
  });
  if (!wait.length) GY.pits = [{ box: gyPart(25.9, 0, 20.5, 1.5, 1.95, 1.3), tip: () => fiche("Aucune fosse ouverte", "Rien n'attend l'accord d'un admin") }];
  GY.mesh = [add(v.build()), add(e.build())];
  GY.n = { dead: dead.length, yard: yard.length, old: old.length, merged: merges.filter((o) => o.status !== "planned").length, mergeWait: merges.filter((o) => o.status === "planned").length, wait: wait.length, today: dead.filter((o) => gySame(o.at, now)).length, mergedToday: merges.filter((o) => o.status !== "planned" && gySame(o.at, now)).length };
  // each parts' box holds its parts (what the « poste » frames)
  const bb = new T.Box3(), a = new T.Vector3();
  for (const k in gyHots) { const m = gyHots[k]; bb.makeEmpty(); for (const { box: [x, y, z, w, h, d] } of GY[k]) { bb.expandByPoint(a.set(x, y, z)); bb.expandByPoint(a.set(x + w, y + h, z + d)); } if (bb.isEmpty()) m.scale.setScalar(0); else { bb.getCenter(m.position); bb.getSize(m.scale); } }
  const tris = (g) => { let n = 0; g.traverse((m) => m.isMesh && (n += m.geometry.attributes.position.count / 3)); return n; };
  document.body.dataset.gy = `${GY_PLOTS.length} places | ${dead.length} retirés : ${yard.length} en terre, ${old.length} à l'ossuaire en ${niches.length} niches (${niches.map((x) => x[1]).join(" + ")}) | fusions ${merges.length} en ${GY.vaults.length} caveaux | fosses ${wait.length} en ${GY.pits.filter((p) => p.o).length} | triangles ${GY.mesh.reduce((s, g) => s + tris(g), 0)} qui changent, ${GY.fixed.reduce((n, g) => n + tris(g), 0)} fixes`;
}

export function init() {
KEEP.push([GY.x - 1, GY.z - 1, GY.x + GY.w + 1, GY.z + GY.d + 3], [GY.x + 9, GY.z + GY.d, GY.x + 21, GY.z + GY.d + 10]);
for (const [j, z] of [5.6, 8.5, 12.9, 15.8, 18.7].entries()) for (const x of [1.5, 17.55].flatMap((x0) => [0, 1, 2, 3, 4, 5].map((k) => x0 + k * 1.95))) {
  if (j === 0 && x + 1.1 > 9.8 && x < 20.2) continue;
  if (j >= 3 && x >= 23.2) continue;
  GY_PLOTS.push([x, z]);
}

/* --- the sample (prod: GET /api/journal rows `operations`, with the removed fragment's drawer joined) --- */
// the prototype's clock: its data is frozen on the evening of the last pass, so « today » is that day (prod: the real one)
GY_T0 = new Date(2026, 7, 14, 21, 30).getTime();
GY_T1 = new Date(2026, 11, 20, 23, 40).getTime();
GY.ops = [];
{
  const N = hv("tombes"), M = hv("fusions"), K = hv("fosses");
  if (N != null) gyDates(Math.max(0, +N || 0), TIDY.delete, 61).forEach((at, i) => GY.ops.push(gyMock("delete", i, at)));
  else REMOVED.forEach(([ref, when], i) => { const [d, m] = when.split(" "), today = i >= REMOVED.length - TIDY.delete; GY.ops.push(gyMock("delete", i, today ? GY_T1 + i * 60000 : new Date(2026, GY_M.indexOf(m), +d, 23, 40).getTime(), ref)); });
  // seven merges in the sample, three of them today (TIDY.merge)
  gyDates(M != null ? Math.max(0, +M || 0) : 7, TIDY.merge, 62).forEach((at, i) => GY.ops.push(gyMock("merge", i, at)));
  if (K != null) GY.planned = Array.from({ length: Math.max(0, +K || 0) }, (_, i) => ({ ...gyMock("delete", 9000 + i, GY_T1 + 180000 + i * 1000), id: "pit" + i, status: "planned", run: "nightly" }));
}
GRAVES = GY.ops.filter((o) => o.op === "delete");

/* --- what never changes: walls, gate, alleys, the caveau, the ossuary, the old tree, the corner's tools --- */
gyV = new Vox();
gyP = new Vox(); gyP.surf = false; // gyP: earth and plants, no built surface (12-surfaces.js)
{
  const ST = "#6b6b75", ST2 = "#7d7d8c", DARK = "#4d545f", IRON = "#2b2b35", GRAVEL = ["#6b6250", "#5f5747"], { w: W, d: D } = GY;
  // the wall, in stretches of 3 m: each takes its own ground height
  const wall = (x, z, len, ax) => { for (let a = 0; a < len; a += 3) { const l = Math.min(3, len - a), [bx, bz, bw, bd] = ax ? [x + a, z, l, 0.6] : [x, z + a, 0.6, l]; gyStone(gyV, bx, 0, bz, bw, 1.2, bd, ST, 3); gyBox(gyV, bx - (ax ? 0 : 0.06), 1.2, bz - (ax ? 0.06 : 0), bw + (ax ? 0 : 0.12), 0.12, bd + (ax ? 0.12 : 0), ST2); gySolid(bx, 0, bz, bw, 1.32, bd); } };
  wall(0, 0, W, true); wall(0, D - 0.6, 12.3, true); wall(17.7, D - 0.6, 12.3, true); wall(0, 0.6, D - 1.2, false); wall(W - 0.6, 0.6, D - 1.2, false);
  for (const [x, z] of [[-0.1, -0.1], [W - 0.7, -0.1], [-0.1, D - 0.7], [W - 0.7, D - 0.7]]) { gyStone(gyV, x, 0, z, 0.8, 1.8, 0.8, DARK, 5); gyBox(gyV, x - 0.08, 1.8, z - 0.08, 0.96, 0.16, 0.96, ST2); gySolid(x, 0, z, 0.8, 1.96, 0.8); }
  // an iron railing on the front wall, and the gate: two pillars, an arch, both leaves open inwards
  for (const x0 of [0.7, 17.7]) { for (let x = x0 + 0.25; x < x0 + 11.6; x += 0.5) gyBox(gyV, x, 1.32, D - 0.34, 0.07, 0.95, 0.07, IRON); gyBox(gyV, x0, 2.02, D - 0.35, 11.6, 0.07, 0.09, IRON); gyBox(gyV, x0, 1.5, D - 0.35, 11.6, 0.07, 0.09, IRON); }
  for (const x of [12.3, 17]) { gyStone(gyV, x, 0, D - 0.65, 0.7, 3.2, 0.7, DARK, 7); gyBox(gyV, x - 0.1, 3.2, D - 0.75, 0.9, 0.18, 0.9, ST2); gyBox(gyV, x + 0.15, 3.38, D - 0.5, 0.4, 0.3, 0.4, ST); gySolid(x, 0, D - 0.65, 0.7, 3.4, 0.7); }
  gyBox(gyV, 13, 3.05, D - 0.36, 4, 0.1, 0.1, IRON); gyBox(gyV, 13.6, 3.15, D - 0.36, 2.8, 0.1, 0.1, IRON); gyBox(gyV, 14.2, 3.25, D - 0.36, 1.6, 0.45, 0.1, IRON); gyBox(gyV, 14.9, 3.7, D - 0.36, 0.2, 0.4, 0.1, IRON);
  for (let x = 13.3; x < 17; x += 0.45) gyBox(gyV, x, 2.75, D - 0.34, 0.06, 0.3, 0.06, IRON);
  for (const x of [13, 16.92]) { for (let z = D - 2.5; z < D - 0.6; z += 0.27) gyBox(gyV, x + 0.01, 0.12, z, 0.06, 2.2 + (Math.abs(z - (D - 1.55)) < 0.5 ? 0.25 : 0), 0.06, IRON); gyBox(gyV, x, 0.3, D - 2.5, 0.08, 0.08, 1.9, IRON); gyBox(gyV, x, 2, D - 2.5, 0.08, 0.08, 1.9, IRON); gySolid(x, 0, D - 2.5, 0.08, 2.3, 1.9); }
  gyBox(gyV, 12.38, 1.3, D + 0.05, 0.54, 0.7, 0.04, "#8a7a4a"); for (const y of [1.78, 1.62, 1.46]) gyBox(gyV, 12.46, y, D + 0.09, 0.38, 0.05, 0.01, "#3a2f1a");
  // the alleys: from the trail's end through the gate to the caveau, and across
  for (let z = 3.3; z < D + 2.5; z++) gyTop(gyV, 13.6, 0.03, z, 2.8, Math.min(1, D + 2.5 - z), GRAVEL[Math.floor(z) % 2]);
  for (const [x0, x1] of [[0.8, 13.6], [16.4, W - 0.8]]) for (let x = x0; x < x1; x++) gyTop(gyV, x, 0.03, 11.1, Math.min(1, x1 - x), 1.4, GRAVEL[Math.floor(x) % 2]);
  for (const [x0, x1] of [[9.8, 13.6], [16.4, 20.2]]) for (let z = 3.3; z < 8; z++) gyTop(gyV, x0, 0.03, z, x1 - x0, Math.min(1, 8 - z), GRAVEL[(Math.floor(z) + 1) % 2]);
  // THE CAVEAU: one closed block (the camera never stands in it), pilasters between its vaults, a cornice, a stepped pediment
  gyStone(gyV, 10, 0, 0.6, 10, 3.6, 2.4, ST2, 11); gySolid(10, 0, 0.6, 10, 3.9, 2.7); gyBox(gyV, 9.7, 0, 0.6, 10.6, 0.3, 2.7, ST);
  for (let i = 0; i < 6; i++) gyBox(gyV, 10 + i * 1.9 + (i === 5 ? 0.2 : i ? -0.1 : 0), 0.3, 3, 0.3, 3.3, 0.14, "#8d8d98");
  gyBox(gyV, 9.7, 3.6, 0.6, 10.6, 0.3, 2.7, "#8d8d98"); gyBox(gyV, 10.5, 3.9, 0.9, 9, 0.4, 2.25, ST2); gyBox(gyV, 12, 4.3, 1.1, 6, 0.4, 1.9, ST2); gyBox(gyV, 13.8, 4.7, 1.3, 2.4, 0.3, 1.5, "#8d8d98");
  gyBox(gyV, 13.9, 3.96, 3.15, 2.2, 0.28, 0.04, "#8a7a4a"); for (const x of [14.1, 14.9, 15.5]) gyBox(gyV, x, 4.07, 3.19, 0.45, 0.06, 0.01, "#3a2f1a");
  gyBox(gyV, 14.86, 5, 1.9, 0.28, 0.2, 0.28, IRON); gyBox(gyV, 14.8, 5.2, 1.84, 0.4, 0.5, 0.4, "#7dffb0", "lamp"); gyBox(gyV, 14.76, 5.7, 1.8, 0.48, 0.1, 0.48, IRON);
  GY.lights.push([GY.x + 15, gyY(GY.x + 15, GY.z + 3.6) + 4.6, GY.z + 3.6, "#5dffa0", 20, 15]);
  // THE OSSUARY: a base, a dark back, piers between the niches, a lintel
  gyStone(gyV, 0.6, 0, 0.6, 8.8, 0.5, 1.1, ST, 13); gyBox(gyV, 0.6, 0.5, 0.6, 8.8, 1.7, 0.35, "#33333b"); gySolid(0.6, 0, 0.6, 8.8, 2.72, 1.1);
  for (let i = 0; i <= GY_NICHES; i++) gyBox(gyV, 0.6 + i * 1.075, 0.5, 0.95, 0.2, 1.7, 0.75, i % 2 ? ST : sh(ST, 0.93));
  gyBox(gyV, 0.6, 2.2, 0.6, 8.8, 0.4, 1.15, ST2); gyBox(gyV, 0.55, 2.6, 0.55, 8.9, 0.12, 1.25, "#8d8d98");
  // two lamp posts where the alleys cross, a stone bench before the ossuary and one under the old tree
  for (const [x, z] of [[12.95, 10.55], [16.8, 12.75]]) { posteLamp((...q) => gyBox(gyV, ...q), x, 0, z); gySolid(x, 0, z, 0.25, 3.2, 0.25); lanterns.push(gyAt(x + 0.12, 2.9, z + 0.12)); }
  for (const [x, z, yaw] of [[5, 3.7, Math.PI], [22.6, 4, 0]]) { gyBox(gyV, x - 1, 0.38, z - 0.3, 2, 0.14, 0.6, "#8d8d98"); gyBox(gyV, x - 0.85, 0, z - 0.22, 0.3, 0.38, 0.44, ST); gyBox(gyV, x + 0.55, 0, z - 0.22, 0.3, 0.38, 0.44, ST); gySolid(x - 1, 0, z - 0.3, 2, 0.52, 0.6); SEATS.push({ x: GY.x + x, y: gyY(GY.x + x, GY.z + z) + 0.52, z: GY.z + z, yaw, w: 2 }); }
  // THE OLD TREE, dead and bare, in the north-east corner
  { const T1 = "#3d3029", T2 = "#4a3a2e", x = 25, z = 2.9;
    gyP.surf = false; for (const [a, b, c, w, h, d, col] of [[-0.55, 0, -0.55, 1.1, 2.6, 1.1, T1], [-0.8, 0, -0.3, 0.3, 0.5, 0.6, T1], [0.5, 0, -0.1, 0.35, 0.4, 0.5, T1], [-0.2, 0, 0.5, 0.5, 0.35, 0.3, T1], [-0.4, 2.6, -0.4, 0.8, 1.8, 0.8, T2], [-0.25, 4.4, -0.25, 0.5, 1.5, 0.5, T2], [0.4, 3, -0.15, 1.7, 0.26, 0.3, T2], [1.9, 3, -0.15, 0.26, 1.1, 0.26, T2], [-1.9, 3.9, -0.1, 1.5, 0.24, 0.26, T2], [-1.9, 3.9, -0.1, 0.22, 0.9, 0.22, T2], [-0.1, 3.5, 0.4, 0.24, 0.24, 1.3, T2], [-0.1, 3.5, 1.5, 0.2, 0.8, 0.2, T2], [-0.12, 4.9, -1.4, 0.22, 0.22, 1.2, T2], [0.25, 5.5, -0.1, 0.9, 0.18, 0.2, T2], [-0.1, 5.9, -0.1, 0.2, 0.7, 0.2, T2]]) gyBox(gyP, x + a, b, z + c, w, h, d, col);
    gySolid(x - 0.55, 0, z - 0.55, 1.1, 4.4, 1.1); }
  // ivy on the walls, the caveau's flanks and the gate's pillars
  { const r = rng(46), G = ["#2c5230", "#315a34", "#366238", "#274a2c"], tuft = (x, y, z, ax) => gyBox(gyP, x, y, z, ax ? 0.35 + r() * 0.35 : 0.07, 0.25 + r() * 0.3, ax ? 0.07 : 0.35 + r() * 0.35, pick(G, r));
    const climb = (x, z, ax, top) => { for (let y = 0.05, o = 0; y < top; y += 0.22 + r() * 0.2) { o += (r() - 0.5) * 0.4; tuft(ax ? x + o : x, y, ax ? z : z + o, ax); } };
    for (const x of [21, 23.4, 27.2, 28.6]) climb(x, 0.6, true, 0.9 + r() * 0.6); for (const z of [2, 6.4, 9.2, 14.5, 17.8, 21]) { climb(0.6, z, false, 0.7 + r() * 0.7); climb(W - 0.67, z + 1.1, false, 0.7 + r() * 0.7); }
    for (const z of [0.9, 1.7, 2.4]) { climb(9.93, z, false, 1.4 + r() * 2); climb(20, z, false, 1 + r() * 2.2); } climb(12.35, D - 0.72, true, 2.4); climb(17.3, D - 0.72, true, 1.5); climb(9.4, 1.0, false, 2.2); }
  // THE GRAVEDIGGER'S CORNER: his barrow, a heap of earth with the spade in it, his storm lantern on its post
  { const WD = "#6b4527", WD2 = "#4a2f18", E = "#4a3520";
    for (const [a, b, c, w, h, d, col] of [[23.7, 0.34, 20.7, 1.1, 0.1, 0.7, WD], [23.7, 0.44, 20.7, 1.1, 0.26, 0.08, WD], [23.7, 0.44, 21.32, 1.1, 0.26, 0.08, WD], [23.7, 0.44, 20.78, 0.08, 0.26, 0.54, WD], [24.72, 0.44, 20.78, 0.08, 0.26, 0.54, WD], [23.42, 0.02, 20.98, 0.4, 0.4, 0.14, "#33333b"], [24.6, 0, 20.75, 0.1, 0.34, 0.1, WD2], [24.6, 0, 21.25, 0.1, 0.34, 0.1, WD2], [24.8, 0.5, 20.72, 0.7, 0.07, 0.07, WD2], [24.8, 0.5, 21.31, 0.7, 0.07, 0.07, WD2], [23.8, 0.44, 20.8, 0.9, 0.2, 0.5, E]]) gyBox(gyP, a, b, c, w, h, d, col);
    gySolid(23.7, 0, 20.7, 1.1, 0.7, 0.7);
    for (const [a, b, c, w, h, d] of [[25.9, 0, 20.5, 1.5, 0.3, 1.3], [26.1, 0.3, 20.7, 1.1, 0.25, 0.9], [26.35, 0.55, 20.9, 0.6, 0.18, 0.5]]) gyBox(gyP, a, b, c, w, h, d, E);
    gyBox(gyP, 26.6, 0.6, 21.1, 0.07, 1.25, 0.07, WD); gyBox(gyP, 26.5, 1.85, 21.08, 0.27, 0.08, 0.1, WD2); gyBox(gyP, 26.5, 0.45, 21.09, 0.27, 0.3, 0.05, "#8d8d98"); gySolid(25.9, 0, 20.5, 1.5, 0.5, 1.3);
    gyBox(gyV, 28.5, 0, 21.5, 0.14, 1.9, 0.14, WD2); gyBox(gyV, 28.5, 1.76, 21.1, 0.14, 0.1, 0.4, WD2); gyBox(gyV, 28.42, 1.22, 21.02, 0.3, 0.06, 0.3, IRON); gyBox(gyV, 28.42, 1.62, 21.02, 0.3, 0.06, 0.3, IRON); for (const [a, c] of [[0, 0], [0.26, 0], [0, 0.26], [0.26, 0.26]]) gyBox(gyV, 28.42 + a, 1.28, 21.02 + c, 0.04, 0.34, 0.04, IRON);
    gySolid(28.5, 0, 21.5, 0.14, 1.9, 0.14); }
  GY.fixed = [add(gyV.build()), add(gyP.build())];
}

/* --- the « postes » --- */
OUT_ST.graves = station(null, "Le cimetière des fragments", gyAt(15, 15, 35), gyAt(15, 0.6, 12), { mark: gyAt(15, 4.6, 11.8), log: "grave", line: "", chart: () => GY.months.map(([l, n]) => [l, n, "#8d8d98"]) });
OUT_ST.vaults = station(null, "Le caveau des fusions", gyAt(15, 3.6, 13.5), gyAt(15, 1.9, 3), { mark: gyAt(15, 6.6, 2), log: "grave", line: "" });
OUT_ST.digger = station(null, "Le coin du fossoyeur", gyAt(21, 7.5, 11.5), gyAt(26.2, 0.5, 18.8), { mark: gyAt(26.2, 3.2, 18.4), line: "" });
gyHot(OUT_ST.graves, 12.3, 1.2, GY.d, 0.7, 0.9, 0.2, { tip: () => fiche("Le cimetière des fragments", GY.n.dead ? [`fragment${gyS(GY.n.dead)} retiré${gyS(GY.n.dead)} depuis le début`, fr(GY.n.dead)] : "Aucun fragment retiré depuis le début", [`en terre sur ${GY_PLOTS.length} places`, fr(GY.n.yard)], GY.n.old ? ["à l'ossuaire", fr(GY.n.old)] : null) });
gyHot(OUT_ST.vaults, 13.8, 3.9, 3.1, 2.4, 0.4, 0.2, { tip: () => fiche("Le caveau des fusions", GY.n.merged ? [`fusion${gyS(GY.n.merged)} depuis le début`, fr(GY.n.merged)] : "Aucune fusion depuis le début", GY.n.mergeWait ? ["en attente d'un admin", fr(GY.n.mergeWait)] : null) });
gyHot(OUT_ST.digger, 28.3, 1.1, 20.9, 0.55, 0.85, 0.75, { tip: () => fiche("La lanterne du fossoyeur", gyDry() ? "Mode d'essai : ses fusions et suppressions attendent l'accord d'un admin" : "Il fusionne et supprime seul") });
gyHot(OUT_ST.digger, 23.4, 0, 20.6, 2.2, 0.8, 0.9, { tip: () => fiche("La brouette", "Aujourd'hui", [`tombe${gyS(GY.n.today)} fraîche${gyS(GY.n.today)}`, fr(GY.n.today)], [`fusion${gyS(GY.n.mergedToday)} au caveau`, fr(GY.n.mergedToday)]) });
gyHots = { graves: gyParts(OUT_ST.graves, () => GY.graves), vaults: gyParts(OUT_ST.vaults, () => GY.vaults), pits: gyParts(OUT_ST.digger, () => GY.pits) }; // the niches' painted plates, made once
gyFlame = mesh(0.16, 0.22, 0.16, "#ffc46b", true); gyFlame.position.copy(gyAt(28.57, 1.39, 21.17)); gyFlame.userData.key = "flame"; add(gyFlame);
GY.lights.push([GY.x + 28.57, gyY(GY.x + 28.57, GY.z + 21.17) + 1.5, GY.z + 21.17, "#ffb45a", 10, 9, () => (S.isNight && gyDry() ? 1 : 0)]);
GY.lights.push([GY.x + 26, gyY(GY.x + 26, GY.z + 17.6) + 1.8, GY.z + 17.6, "#5dffa0", 14, 12, () => (S.isNight && GY.pits.some((p) => p.o) ? 1 : 0)]);
document.fonts?.ready.then(() => (GY.key = null)); // the plates again, once the pixel font is there

/* --- the small lives: wisps over the open pits, mist on the ground at night, two crows on the old tree, an owl at its top --- */
{
  const wisps = Array.from({ length: GY_PITS }, (_, k) => { const m = mesh(0.22, 0.22, 0.22, "#9fffd0", true); m.position.copy(gyAt(24 + (k % 3) * 1.9, 1.5, (k < 3 ? 15.5 : 18) + 0.95)); m.userData.key = "wisp"; m.visible = false; nightOnly.push(m); return add(m); });
  const mist = [[7, 9, 11, 5], [22, 8, 12, 4.5], [8, 18, 12, 5], [20, 15, 9, 4], [15, 3.4, 12, 3]].map(([x, z, w, d], k) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color: "#bff0d0", transparent: true, opacity: 0.1, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.copy(gyAt(x, 0.42 + k * 0.05, z)); m.userData = { key: "mist", x: m.position.x }; m.raycast = () => {}; m.visible = false; nightOnly.push(m); return add(m); });
  let at = -9;
  critters.push({ tick: () => {
    if (simT - at >= 0.5 || simT < at) { at = simT; gySync(); gyFlame.visible = gyDry(); }
    wisps.forEach((m, k) => { m.visible = !!S.isNight && !!GY.pits[k]?.o; m.position.y = gyY(m.position.x, m.position.z) + 1.4 + Math.sin(simT * 1.3 + k * 1.7) * 0.4; });
    if (S.isNight) mist.forEach((m, k) => { m.position.x = m.userData.x + Math.sin(simT * 0.07 + k * 2.1) * 1.6; m.material.opacity = 0.08 + 0.03 * Math.sin(simT * 0.21 + k); });
  } });
  // the crows leave when you come, and come back
  for (const [x, y, z] of [[26.6, 3.26, 2.9], [23.5, 4.14, 2.92]]) {
    const c = mkBird("#1a1a20", "#2b2b35"), home = gyAt(x, y, z); c.position.copy(home); c.rotation.y = 2; c.userData.kind = "pigeon"; add(c); let away = false;
    critters.push({ tick: () => { if (away || S.tp || player.position.distanceTo(home) > 9) return; away = true; snd("cloth2", home, 1); fly(c, home.clone().add(V(30, 22, -40)), 3.5, 8, () => after(16, () => fly(c, home, 4, 10, () => { away = false; flapWings(c, 0); c.rotation.set(0, 2, 0); }))); } });
  }
  // (not a counted secret) the owl is there at night only: it knows when the gravedigger comes
  { const o = new Vox(), p = gyAt(24.86, 6.6, 2.76); o.box(p.x, p.y, p.z, 0.3, 0.42, 0.28, "#6b5d42").box(p.x - 0.03, p.y + 0.36, p.z + 0.02, 0.36, 0.1, 0.24, "#4a3f2c").box(p.x + 0.04, p.y + 0.24, p.z + 0.28, 0.08, 0.08, 0.02, "#f5d76e", true).box(p.x + 0.18, p.y + 0.24, p.z + 0.28, 0.08, 0.08, 0.02, "#f5d76e", true);
    const g = add(o.build(false)), t = tipBox(p.x - 0.1, p.y - 0.05, p.z - 0.1, 0.5, 0.6, 0.5, () => fiche("La chouette", `Le rangement passe chaque soir, après la réflexion de ${SETTINGS.reflectionHours.evening} h`)); g.visible = t.visible = false; nightOnly.push(g, t); }
}
}
