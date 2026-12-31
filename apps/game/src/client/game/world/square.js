import { T, V, fr, rng, short } from "../engine/boot.js";
import { BOTS, CH, DEC, DOSSIERS, RELEASES, SERVER, SKILLS, VOICE } from "../data/server-data.js";
import { HASH, S, Vox, add, dispose, hv, mesh, sh, simT, solid, solids, stone } from "../engine/three-setup.js";
import { SURF } from "../engine/surfaces.js";
import { g3Cloth, g3Fit } from "../engine/grain-fitted.js";
import { g4Slate } from "../engine/grain-named-rules.js";
import { g4Rope, mkBird } from "./built-details.js";
import { snd } from "../sound/sound.js";
import { MAIN_W, ROADS } from "./town.js";
import { KEEP, barrel, crate, deco, groundAt, lantern, oak } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { SQ } from "./squares-hook.js";
import { TENTS, bench, fountain } from "./square-paving.js";
import { buildings, dayTotal, flags, hot, msgsFig, outdoor, station } from "./buildings.js";
import { OUT_ST, keep } from "./castle.js";
import { critters, far } from "./surroundings.js";
import { MEMBERS, dayFr, looks } from "../actors/member-looks.js";
import { after, player } from "../actors/people.js";
import { guestBook, placeAll } from "../actors/villagers.js";
import { burst, flapWings, fly } from "../data/flows.js";
import { html } from "../../ui/html.ts";

/* ---------- three objects of the server and of ARCHIVE-9 (proposals 10 + 38, 11 + 14, 24 + 25), one each ---------- */
// The rule of what goes where: in the castle, what ARCHIVE-9 is and does (his sorting, memory, costs, versions, milestones, age);
// outside, the server and its people (salons, members, their messages, their records). So:
//   the record mast with the podium of the day at its foot: the server's day, on the square of the bourg;
//   the column of milestones, with his cake on the days of his age: his own growth, in the courtyard before his keep;
//   the board of the kingdom with the guest book on its back, the voice tents, a fountain, a small market: on the square too.
// Each is ONE « poste » with no red diamond (the thing itself is the way in): point at it to read its name, click to read it all.
// Built before scatter() (end of 47-chronicles-admin.js) so nature keeps off; what changes is drawn by draw*() (52-villagers.js runs them).

// a painted face: a canvas shown flat on a plane, lit a little by itself so it reads at night
export function paintedPlane(pw, ph, w, h) {
  const cvs = document.createElement("canvas"); cvs.width = pw; cvs.height = ph;
  const tex = new T.CanvasTexture(cvs); tex.magFilter = tex.minFilter = T.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = T.SRGBColorSpace;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.35 }));
  return { cvs, g: cvs.getContext("2d"), tex, m };
}
export const PIXFONT = (px, bold) => `${bold ? 700 : 400} ${px}px Silkscreen, monospace`;
// room for an object: [x0, z0, x1, z1] clear of every building (and its margin)
const clearOfBuildings = (q, m = 1) => !buildings.some((b) => q[0] < b.x0 + b.w + m && q[2] > b.x0 - m && q[1] < b.z0 + b.d + m && q[3] > b.z0 - m);

/* --- 11 + 14: the record mast, the podium of the day at its foot, on the square of the bourg --- */
// prod: GET /api/royaume today.n, record { day, n, people } (the busiest day before today); the podium: Snapshot.top of the direct
// (GET /api/screen/snapshot: talkers, the 3 humans who wrote most since midnight; channels, the 3 salons; repliedTo)
let RECORD;
// the square: a corner where the main road crosses a road of the bourg, the first one with nothing built on it (the salons interlock
// between the two roads, so today it is north of the second crossing). Both roads are 6 wide: the corner starts past their kerbs
export let SQUARE;
const MAST = { lo: 1.2, hi: 9.2 };
const recordTip = () => (RECORD.n ? fiche("Le record", [...msgsFig(RECORD.n), RECORD.day], ["personnes", RECORD.people]) : fiche("Pas encore de record"));
// messages since midnight: the Tri's decisions of the day, one per message (decisions table)
const todayMsgs = () => Object.values(DEC).reduce((s, n) => s + n, 0);
function topToday() {
  const talkers = MEMBERS.filter((m) => !m.bot && m.today > 0).map((m) => [m.name, m.today]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const channels = CH.map((c) => [c.name, dayTotal(c)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return { talkers, channels };
}
const squareDetail = () => { const { channels } = topToday(); return channels.length ? `Les salons en tête : ${channels.map(([n, k]) => `${short(n)} (${fr(k)})`).join(", ")}` : "Aucun salon n'a parlé depuis minuit."; };
// the pennant's height: today against the record, on a mast scaled to the larger of the two (today past the record: the collar comes down)
export function drawSquare() {
  const n = todayMsgs(), top = Math.max(RECORD.n, n, 1) * 1.1, y = (v) => MAST.lo + (MAST.hi - MAST.lo) * Math.min(1, v / top);
  SQUARE.pen.position.y += (y(n) - SQUARE.pen.position.y) * 0.3; SQUARE.mark.position.y = y(RECORD.n); SQUARE.mark.visible = RECORD.n > 0;
  const { talkers } = topToday(), key = talkers.map((t) => t[0]).join();
  if (key === SQUARE.key) return; SQUARE.key = key;
  SQUARE.steps.forEach((s) => { const t = talkers[s.k], lk = t && looks(t[0]); s.grp.visible = !!lk; if (lk) { s.ctx.drawImage(lk.cvs, 0, 0); s.tex.needsUpdate = true; } });
}
// someone comes into a voice channel (55-flows.js): the Crieur's welcome falls from his balcony to that channel's tent, and he stands there.
// Without a known channel, the fullest one. Nobody says when they leave: they stand there 90 s
export function joinVoice(n, channelId) {
  if (!VOICE.length) return; let i = VOICE.findIndex(([, who]) => who.includes(n)); const isNew = i < 0, at = VOICE.findIndex((v) => v[3] === channelId);
  if (isNew) i = at >= 0 ? at : VOICE.reduce((b, v, k) => (v[1].length > VOICE[b][1].length ? k : b), 0);
  const t = TENTS[i], m = mesh(0.3, 0.3, 0.3, "#ffb45a", true); m.position.set(0.9, 7, 51.6); add(m);
  fly(m, V(t.x, 2.2, t.z + 1), 1.3, 3, () => { burst(m.position, "#ffb45a", 8, 2); dispose(m); });
  if (isNew) { VOICE[i][1].push(n); placeAll(); after(90, () => { const k = VOICE[i][1].indexOf(n); if (k >= 0) VOICE[i][1].splice(k, 1); }); }
}

/* --- 24 + 25: the column of milestones before the keep, his cake on the days of his age --- */
// Steps (packages/db settings.ts live_screen.milestones, defaults): fragments every 50 (every 100: the big one), relations every 10,
// skills every 5, core versions every 10; replies: once a day, when the day's replies pass 100 (apps/screen milestones.ts milestoneOf).
// The site stores none of them: the screen counts them in memory (/api/direct lastMilestone is null). prod: a table milestones
// (kind, value, reached_at) written when one is crossed, and GET /api/milestones. Here: dates spread over his life, made up.
const MILESTONE = { facts: 50, bigFacts: 100, relations: 10, skills: 5, replies: 100, versions: 10 };
const MILE_KIND = { facts: ["Fragments", "#e9e4d6"], relations: ["Liens", "#3ddc84"], skills: ["Skills", "#c4a0ff"], versions: ["Versions du noyau", "#b3202f"] };
// a ring is 0.1 high every 0.2: two screen pixels apart at the camera's usual 27 m (one pixel there is 0.084 m at Pixels ×3).
// The shaft (4.4 m) holds the 22 latest; the plinth counts them all
const COLUMN = { shaft: 4.4, pitch: 0.2, y0: 1.1 };
// his birth: the first version of himself (prod: min(created_at) of self_state_versions, Snapshot.born); here the first core release
const BORN = () => new Date(Math.min(...RELEASES.filter((r) => r.kind === "core").map((r) => +new Date(r.createdAt)), +new Date("2026-09-02T18:12:00")));
// the day the column lives in (fete / fete=YYYY-MM-DD: pretend it is his next fête, or that day)
let FETE_DAY;
// apps/screen shared/milestones.ts ageTitle + calendar.ts monthlyBirthday: the monthly day (a 31st falls on the last day of shorter months), then every 100 days
function feteOn(born, day) {
  const months = (day.getFullYear() - born.getFullYear()) * 12 + day.getMonth() - born.getMonth(), md = Math.min(born.getDate(), new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate());
  if (months > 0 && day.getDate() === md) return months % 12 === 0 ? [months === 12 ? "1 an" : `${months / 12} ans`, months / 12] : [`${months} mois`, months];
  const days = Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate()) - new Date(born.getFullYear(), born.getMonth(), born.getDate())) / 864e5);
  return days > 0 && days % 100 === 0 ? [`${days} jours`, days / 100] : null;
}
function age() {
  const born = BORN(), now = new Date(); let day = FETE_DAY instanceof Date ? FETE_DAY : now, next = null;
  for (let k = 1; k < 400 && !next; k++) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k, 12); const f = feteOn(born, d); if (f) next = [f[0], d, f[1]]; }
  if (FETE_DAY === "next" && next) day = next[1];
  const f = feteOn(born, day), days = Math.round((new Date(day.getFullYear(), day.getMonth(), day.getDate()) - new Date(born.getFullYear(), born.getMonth(), born.getDate())) / 864e5);
  return { days, fete: f?.[0] ?? null, candles: Math.min(12, f?.[1] ?? 0), next };
}
// every milestone reached for good, oldest first: { kind, value, at, big }
function milestones() {
  const born = BORN().getTime(), now = Date.now(), L = [];
  const counts = { facts: DOSSIERS.reduce((s, d) => s + d.items.length, 0), relations: MEMBERS.filter((m) => !m.bot).length, skills: SKILLS.n, versions: RELEASES.filter((r) => r.kind === "core").length };
  for (const k in MILE_KIND) { const step = MILESTONE[k], n = counts[k]; for (let v = step; v <= n; v += step) L.push({ kind: k, value: v, big: k === "facts" && v % MILESTONE.bigFacts === 0, at: new Date(born + (now - born - 864e5) * (v / n) ** 0.85) }); }
  return L.sort((a, b) => a.at - b.at);
}
const mileLine = (m) => `${MILE_KIND[m.kind][0]} : ${fr(m.value)}, le ${dayFr(m.at)}`;
const columnDetail = () => { const L = milestones(), last = L.slice(-6).reverse(); return L.length ? html`Les derniers paliers :<br>${last.map((m, i) => html`${i ? html`<br>` : ""}${mileLine(m)}`)}${L.length > 6 ? html`<br>et ${L.length - 6} plus anciens` : ""}` : "Pas encore de palier."; };
export function drawColumn() {
  const L = milestones(), a = age(), key = `${L.length}${a.candles}${DEC.replied >= MILESTONE.replies}`;
  COLUMN.day.visible = DEC.replied >= MILESTONE.replies;
  if (key === COLUMN.key) return; COLUMN.key = key;
  const { x, z } = COLUMN.at, shown_ = L.slice(-COLUMN.rings), v = new Vox();
  shown_.forEach((m, i) => { const y = COLUMN.y0 + 0.1 + i * COLUMN.pitch; v.box(x - 0.58, y, z - 0.58, 1.16, 0.1, 1.16, m.big ? "#f5d76e" : MILE_KIND[m.kind][1], m.big); });
  COLUMN.parts = shown_.map((m, i) => ({ box: [x - 0.6, COLUMN.y0 + 0.05 + i * COLUMN.pitch, z - 0.6, 1.2, 0.2, 1.2], tip: () => fiche(mileLine(m)) }));
  for (const o of [...COLUMN.ringG.children]) dispose(o); COLUMN.ringG.add(v.build());
  // the cake and its candles
  const cake = COLUMN.cake; cake.visible = COLUMN.cakeHot.visible = !!a.fete; cake.children.slice(1).forEach(dispose);
  if (a.fete) { const cv = new Vox(); for (let k = 0; k < a.candles; k++) { const t = (k / a.candles) * 6.283, cx = Math.cos(t) * 0.34, cz = Math.sin(t) * 0.34; cv.box(cx - 0.04, 0.78, cz - 0.04, 0.08, 0.3, 0.08, k % 2 ? "#4aa3ff" : "#b3202f").box(cx - 0.03, 1.08, cz - 0.03, 0.06, 0.1, 0.06, "#ffc46b", true); } cake.add(cv.build(false)); }
}

/* --- 10 + 38: the board of the kingdom at the south pass, the guest book on its back --- */
// prod: GET /api/royaume (today.n, here[] of every salon once each = the site's « réveillés », members.people, firstAt);
// the guest book: every player's discoveries (PROGRESS, saved with the Discord account): a route to add with the game, GET /api/jeu/discoveries
// It stands on the square, east of the main road, 2.3 m off it: its face to whoever walks up from the south gate, the guest book to whoever
// leaves the castle. Room around it: #gcheck (body[data-gcheck])
export let GATE_BOARD;
// days since the first message kept (prod: royaume firstAt)
// five lines: as many as the back holds at the size of the front's labels (8 px pixel font, 18 px a line, under the title)
const GUEST_LINES = 5;
let FIRST_DAY;
function gateNumbers() {
  const awake = new Set(); for (const c of CH) for (const n of c.here) if (!BOTS.has(n)) awake.add(n);
  const days = Math.floor((Date.now() - FIRST_DAY.getTime()) / 864e5), n = todayMsgs();
  return [
    [n, "MESSAGES", fiche(`${fr(n)} messages`, "depuis minuit")],
    [awake.size, "RÉVEILLÉS", fiche(`${awake.size} réveillés`, "ont écrit depuis moins de 45 min")],
    [SERVER.members, "MEMBRES", fiche(`${SERVER.members} membres`, "sur le serveur")],
    [days, "JOURS", fiche(`${fr(days)} jours`, ["depuis le premier message gardé", "", SERVER.first])],
  ];
}
export const whenFr = (d) => { const now = new Date(), t = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }), dd = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5); return dd === 0 ? `aujourd'hui à ${t}` : dd === 1 ? `hier à ${t}` : `le ${dayFr(d)}`; };
export function drawGate() {
  const F = GATE_BOARD.front, B = GATE_BOARD.back, nums = gateNumbers(), book = guestBook().slice(0, GUEST_LINES), key = nums.map((r) => r[0]).join() + "|" + book.map((d) => d.who + d.text).join();
  if (key === GATE_BOARD.key) return; GATE_BOARD.key = key;
  for (const [P, title] of [[F, "LE ROYAUME"], [B, "LIVRE D'OR"]]) { const g = P.g; g.fillStyle = "#2b2b35"; g.fillRect(0, 0, P.cvs.width, P.cvs.height); g4Slate(g, P.cvs.width, P.cvs.height, 2); g.fillStyle = "#f5d76e"; g.font = PIXFONT(16, true); g.textBaseline = "top"; g.textAlign = "left"; g.fillText(title, 10, 8); g.fillStyle = "#4a4a58"; g.fillRect(10, 28, P.cvs.width - 20, 2); }
  nums.forEach(([v, l], k) => { const g = F.g, y = 36 + k * 24; g.textAlign = "right"; g.fillStyle = "#e9e9ee"; g.font = PIXFONT(16, true); g.fillText(fr(v).replace(/\u202f|\u00a0/g, " "), 96, y); g.textAlign = "left"; g.fillStyle = "#f5d76e"; g.font = PIXFONT(8); g.fillText(l, 104, y + 6); });
  book.forEach((d, k) => { const g = B.g, y = 38 + k * 18; g.textAlign = "left"; g.fillStyle = "#e9e9ee"; g.font = PIXFONT(8); g.fillText(d.who.toUpperCase(), 10, y); g.fillStyle = "#f5d76e"; g.fillText(d.short.toUpperCase(), 66, y); });
  if (!book.length) { B.g.fillStyle = "#e9e9ee"; B.g.font = PIXFONT(8); B.g.fillText("PAS ENCORE DE DÉCOUVERTE", 10, 40); }
  F.tex.needsUpdate = B.tex.needsUpdate = true;
}
// #gcheck: the room in front of each face (what stands within 7 m of it, 1 m wider than the board), the ground under it, the road
export function gateCheck(at = null) { // run by 66-point.js once everything stands (the nature is scattered at the end of 47)
  const { w } = GATE_BOARD, c = at ?? GATE_BOARD.c, x0 = c.x - w / 2, x1 = x0 + w, own = (q) => q[0] >= x0 - 0.7 && q[3] <= x1 + 0.7 && q[2] >= c.z - 0.7 && q[5] <= c.z + 0.7;
  const face = (sg) => { const z0 = sg > 0 ? c.z + 0.3 : c.z - 7, z1 = sg > 0 ? c.z + 7 : c.z - 0.3, hit = solids.filter((q) => !own(q) && q[3] > x0 - 1 && q[0] < x1 + 1 && q[5] > z0 && q[2] < z1 && q[4] > 0.2 && q[1] < 3);
    const near = hit.length ? Math.min(...hit.map((q) => (sg > 0 ? q[2] - c.z : c.z - q[5]))) : 7; const gs = []; for (let x = x0 - 1; x <= x1 + 1; x += 0.5) for (let z = z0; z <= z1; z += 0.5) gs.push(groundAt(x, z));
    return `${sg > 0 ? "face" : "dos"} : ${hit.length} obstacle(s), libre sur ${near.toFixed(1)} m, sol ${Math.min(...gs).toFixed(2)} à ${Math.max(...gs).toFixed(2)}`; };
  document.body.dataset.gcheck = `${face(1)} | ${face(-1)} | bord de la route à ${(x0 - MAIN_W).toFixed(1)} m | sol sous le panneau ${groundAt(c.x, c.z).toFixed(2)} | postes ost=${outdoor.indexOf(OUT_ST.board)} et ${outdoor.indexOf(OUT_ST.guests)}`;
}

export function init() {
/* --- 11 + 14: the record mast, the podium of the day at its foot, on the square of the bourg --- */
// prod: GET /api/royaume today.n, record { day, n, people } (the busiest day before today); the podium: Snapshot.top of the direct
// (GET /api/screen/snapshot: talkers, the 3 humans who wrote most since midnight; channels, the 3 salons; repliedTo)
RECORD = { day: SERVER.busiest[0], n: SERVER.busiest[1], people: SERVER.busiest[2] };
// the square: a corner where the main road crosses a road of the bourg, the first one with nothing built on it (the salons interlock
// between the two roads, so today it is north of the second crossing). Both roads are 6 wide: the corner starts past their kerbs
SQUARE = (() => {
  const W = 8, D = 7;
  for (const rz of ROADS) for (const [sx, sz] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
    const x0 = sx > 0 ? 4.4 : -4.4 - W, z0 = sz > 0 ? rz + 4.2 : rz - 4.2 - D, q = [x0, z0, x0 + W, z0 + D];
    if (clearOfBuildings(q, 1.5)) return { rz, sx, sz, q, c: V(x0 + W / 2, 0, z0 + D / 2) };
  }
  console.warn("no free corner for the square's mast"); const rz = ROADS[0]; return { rz, sx: 1, sz: -1, q: [4.4, rz - 11.2, 12.4, rz - 4.2], c: V(8.4, 0, rz - 7.7) };
})();
{
  const { c, sz, sx } = SQUARE, mx = c.x, mz = c.z + sz * 2, fz = -sz; KEEP.push(SQUARE.q);
  SQUARE.mast = V(mx, 0, mz);
  // the mast on its stone, a halyard, a gold ball on top
  stone(deco, mx - 0.8, 0, mz - 0.8, 1.6, 0.6, 1.6, "#8d8d98", 21); deco.box(mx - 0.15, 0.6, mz - 0.15, 0.3, MAST.hi + 0.3, 0.3, "#5a3a1e");
  far.box(mx + 0.16, 0.9, mz - 0.03, 0.05, MAST.hi - 0.4, 0.05, "#e9e4d6").box(mx - 0.25, MAST.hi + 0.9, mz - 0.25, 0.5, 0.5, 0.5, "#d9b84a");
  // the podium, its steps towards the road: 2nd on the left of who looks at it from the road, 1st in the middle, 3rd on the right
  const L = sz > 0 ? 1 : -1, pz = c.z - sz * 1.4, H = [1.2, 0.8, 0.5], X = [0, L * 1.35, -L * 1.35], MED = ["#f5d76e", "#d2d6de", "#c8813a"];
  SQUARE.steps = H.map((h, k) => {
    const x = mx + X[k] - 0.65, z = pz - 0.6;
    stone(deco, x, 0, z, 1.3, h, 1.2, k ? "#7d7d8c" : "#8d8d98", 30 + k); deco.box(x + 0.35, h * 0.35, fz > 0 ? z + 1.2 : z - 0.04, 0.6, h * 0.4, 0.04, MED[k]);
    // the face of whoever stands at this place today: their avatar, in a little frame on the step
    const p = paintedPlane(16, 16, 0.8, 0.8), fv = new Vox(); fv.box(-0.5, -0.5, -0.05, 1, 1, 0.08, "#4a2f18").box(-0.08, -0.6, -0.2, 0.16, 0.1, 0.3, "#4a2f18");
    const grp = new T.Group(); grp.add(fv.build(), p.m); p.m.position.z = 0.04; grp.position.set(mx + X[k], h + 0.62, pz); grp.rotation.y = fz > 0 ? 0 : Math.PI; grp.visible = false; add(grp);
    return { x, z, h, k, ctx: p.g, tex: p.tex, grp };
  });
  // the pennant goes up and down the halyard; the gold collar marks the record's height
  const pen = new T.Group(), cloth = mesh(1.6, 0.9, 0.08, "#b3202f"), tail = mesh(0.6, 0.45, 0.08, "#b3202f"); cloth.position.set(1.0, 0, 0); tail.position.set(2.05, 0.1, 0); pen.add(cloth, tail);
  pen.position.set(mx + 0.1, MAST.lo, mz); pen.rotation.y = sx > 0 ? 0 : Math.PI; add(pen); flags.push(pen); SQUARE.pen = pen;
  const mark = mesh(0.56, 0.16, 0.56, "#f5d76e", true); mark.position.set(mx, MAST.lo, mz); add(mark); SQUARE.mark = mark;
  const st = station(null, "Le mât du record", V(mx + sx * 6, 5.5, c.z - sz * 9.5), V(mx, 3.2, c.z), { quiet: true, line: "", detail: () => squareDetail() });
  OUT_ST.square = st;
  hot(st, mx - 0.5, 0.6, mz - 0.5, 1, MAST.hi + 0.8, 1, { parts: () => [{ box: [mx - 0.4, SQUARE.mark.position.y - 0.2, mz - 0.4, 0.8, 0.4, 0.8], tip: recordTip }, { box: [mx, SQUARE.pen.position.y - 0.5, mz - 0.2, 2.6, 1, 0.4], tip: () => fiche("Le fanion", msgsFig(todayMsgs(), " depuis minuit")) }], tip: () => fiche("Aujourd'hui", msgsFig(todayMsgs(), " depuis minuit"), RECORD.n ? ["du record", `${Math.round((todayMsgs() / RECORD.n) * 100)} %`] : "") });
  hot(st, mx - 0.8, 0, mz - 0.8, 1.6, 0.6, 1.6, { tip: () => recordTip() });
  SQUARE.steps.forEach((s) => hot(st, s.x, 0, s.z, 1.3, s.h + 1.1, 1.2, { tip: () => { const t = topToday().talkers[s.k]; return t ? fiche(`${s.k + 1}${s.k ? "e" : "er"} : ${t[0]}`, msgsFig(t[1], " aujourd'hui")) : fiche(`${s.k + 1}${s.k ? "e" : "er"} place`, "personne encore") ; } }));
}

/* --- the rest of the square: the voice tents, the fountain, benches and trees, two market carts, bunting along the way through --- */
{
  const wood = "#4a2f18";
  // a tent per voice channel (TENTS, 33-aere.js), its back to the moat, open to the square: a floor, a bench inside, a striped roof
  const drawn = new Set();
  for (const { x, z, c } of TENTS) {
    if (drawn.has(x + "," + z)) continue; drawn.add(x + "," + z);
    SURF.auto = "cloth";
    for (let i = 0; i < 5; i++) g3Fit(i ? null : "ceiling", () => far.box(x - 2.6 + i * 0.55, 2.1 + i * 0.6, z - 2.6 + i * 0.55, 5.2 - i * 1.1, 0.6, 5.2 - i * 1.1, i % 2 ? "#f3f0e7" : c));
    SURF.auto = true;
    for (const [a, b] of [[-2.5, -2.5], [2.2, -2.5], [-2.5, 2.2], [2.2, 2.2]]) deco.box(x + a, 0, z + b, 0.3, 2.1, 0.3, wood);
    g3Fit("canvas", () => deco.box(x - 2.5, 0, z - 2.35, 5, 2.1, 0.12, sh(c, 0.8))).box(x - 0.9, 0, z - 0.4, 1.8, 0.5, 0.8, "#6b4527").top(x - 2.2, 0.1, z - 2.2, 4.4, 4.4, "#8a7a5a"); far.box(x - 0.2, 5, z - 0.2, 0.4, 0.9, 0.4, wood);
  }
  // the west half's middle: the fountain, a bench on three sides of it, two trees
  fountain(-12.5, 77.2); bench(-17, 77.2, Math.PI / 2); bench(-8, 77.2, -Math.PI / 2); bench(-12.5, 81.4, Math.PI); oak(-19.8, 80.8, rng(31)); oak(-19.8, 73.6, rng(34));
  // the east side: a bench before the podium and the board, a tree, and the market where no tent stands
  bench(14, 71.6, -Math.PI / 2); oak(19.4, 81, rng(32));
  // what a cart sells, piece by piece: a rimmed tray per kind of goods, a chalk slate behind it (buyers stand on the west side)
  const tray = (tx, tz, kind, r) => {
    const y = 0.95, W = 1.2, D = 0.86, rim = "#8a6a3c", y1 = y + 0.05, b = (...a) => far.box(...a), pick = (a) => a[Math.floor(r() * a.length)];
    b(tx, y, tz, W, 0.05, D, "#c9a66b"); b(tx, y, tz, W, 0.16, 0.05, rim); b(tx, y, tz + D - 0.05, W, 0.16, 0.05, rim); b(tx, y1, tz + 0.05, 0.05, 0.11, D - 0.1, rim); b(tx + W - 0.05, y1, tz + 0.05, 0.05, 0.11, D - 0.1, rim);
    b(tx + W + 0.08, y, tz + D / 2 - 0.015, 0.03, 0.34, 0.03, wood); b(tx + W + 0.07, y + 0.34, tz + D / 2 - 0.13, 0.03, 0.17, 0.26, "#2b2b35"); b(tx + W + 0.062, y + 0.44, tz + D / 2 - 0.09, 0.01, 0.02, 0.16, "#f3f0e7"); b(tx + W + 0.062, y + 0.39, tz + D / 2 - 0.09, 0.01, 0.02, 0.09, "#f3f0e7");
    if (kind.round) { // a heap of fruit, 5 by 3 then 4 by 2 then 3: each one a body and a paler crown, a stem where its top shows, a leaf now and then
      const s = 0.2, g = 0.22;
      [[5, 3], [4, 2], [3, 1]].forEach(([nx, nz], l) => { for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const fx = tx + 0.055 + (l * g) / 2 + i * g + (r() - 0.5) * 0.016, fz = tz + 0.08 + (l * g) / 2 + j * g + (r() - 0.5) * 0.016, fy = y1 + l * 0.17, c = pick(kind.round);
        b(fx, fy, fz, s, 0.16, s, c); b(fx + 0.03, fy + 0.16, fz + 0.03, s - 0.06, 0.03, s - 0.06, sh(c, 1.14));
        if (l === 2 || i === 0 || i === nx - 1 || j === 0 || j === nz - 1) { b(fx + 0.08, fy + 0.19, fz + 0.08, 0.04, 0.05, 0.04, "#3a2a14"); if (r() < 0.5) b(fx + 0.1, fy + 0.215, fz + 0.055, 0.09, 0.02, 0.05, kind.leaf); }
      } });
    }
    if (kind.heads) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { // six heads: a heart, four outer leaves of unequal height, a pale top
      const c = pick(kind.heads), hx = tx + 0.09 + i * 0.36, hz = tz + 0.08 + j * 0.37, o = sh(c, 0.8);
      b(hx + 0.03, y1, hz + 0.03, 0.26, 0.22, 0.26, c); b(hx, y1, hz + 0.05, 0.03, 0.15 + r() * 0.05, 0.22, o); b(hx + 0.29, y1, hz + 0.05, 0.03, 0.13 + r() * 0.05, 0.22, o); b(hx + 0.05, y1, hz, 0.22, 0.14 + r() * 0.05, 0.03, o); b(hx + 0.05, y1, hz + 0.29, 0.22, 0.15 + r() * 0.05, 0.03, o);
      b(hx + 0.09, y1 + 0.22, hz + 0.09, 0.14, 0.04, 0.14, sh(c, 1.2)); b(hx + 0.14, y1 + 0.26, hz + 0.12, 0.04, 0.02, 0.08, sh(c, 0.72));
    }
    if (kind.bread) { // four long loaves with their slashes, two round ones scored in a cross
      const [cr, sc] = kind.bread;
      for (let i = 0; i < 4; i++) { const bx = tx + 0.08 + i * 0.15, c = sh(cr, 0.9 + r() * 0.2); b(bx, y1, tz + 0.08, 0.12, 0.1, 0.7, c); b(bx + 0.02, y1 + 0.1, tz + 0.11, 0.08, 0.02, 0.64, sh(c, 1.1)); for (let n = 0; n < 4; n++) b(bx + 0.02, y1 + 0.12, tz + 0.17 + n * 0.15, 0.08, 0.012, 0.04, sc); }
      for (let j = 0; j < 2; j++) { const lx = tx + 0.74, lz = tz + 0.08 + j * 0.37, c = sh(cr, 0.78 + j * 0.12); b(lx, y1, lz, 0.34, 0.13, 0.32, c); b(lx + 0.04, y1 + 0.13, lz + 0.04, 0.26, 0.05, 0.24, sh(c, 1.08)); b(lx + 0.07, y1 + 0.18, lz + 0.145, 0.2, 0.012, 0.03, sc); b(lx + 0.155, y1 + 0.18, lz + 0.07, 0.03, 0.012, 0.18, sc); }
    }
    if (kind.blooms) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { // six tin buckets, five cut flowers in each: stem, bloom, heart, a leaf
      const px = tx + 0.1 + i * 0.36, pz = tz + 0.09 + j * 0.37, c = kind.blooms[(i + j) % kind.blooms.length];
      b(px, y1, pz, 0.28, 0.2, 0.28, "#7d8590"); b(px - 0.012, y1 + 0.17, pz - 0.012, 0.304, 0.04, 0.304, "#9aa3ae");
      for (const [u, v, h] of [[0.03, 0.03, 0.2], [0.17, 0.05, 0.27], [0.05, 0.17, 0.24], [0.17, 0.17, 0.17], [0.1, 0.1, 0.33]]) { const hh = h + r() * 0.04; b(px + u + 0.03, y1 + 0.21, pz + v + 0.03, 0.03, hh, 0.03, "#3f7a35"); b(px + u + 0.06, y1 + 0.21 + hh * 0.5, pz + v + 0.02, 0.06, 0.02, 0.04, "#4f8a3a"); b(px + u, y1 + 0.21 + hh, pz + v, 0.09, 0.07, 0.09, c); b(px + u + 0.03, y1 + 0.28 + hh, pz + v + 0.03, 0.03, 0.02, 0.03, c === "#f5d76e" ? "#b8862e" : "#f5d76e"); }
    }
    if (kind.cheese) { // a whole wheel, one with a quarter cut out (its paste showing, the knife beside it), a row of small rounds, one in red wax
      const [paste, rind] = kind.cheese, wx = tx + 0.64;
      b(tx + 0.1, y1, tz + 0.08, 0.44, 0.16, 0.44, rind); b(tx + 0.13, y1 + 0.16, tz + 0.11, 0.38, 0.02, 0.38, sh(rind, 1.1)); b(tx + 0.1, y1 + 0.06, tz + 0.074, 0.44, 0.03, 0.006, sh(rind, 0.8));
      b(wx + 0.22, y1, tz + 0.08, 0.22, 0.16, 0.44, rind); b(wx, y1, tz + 0.3, 0.22, 0.16, 0.22, rind); b(wx + 0.208, y1, tz + 0.09, 0.012, 0.15, 0.21, paste); b(wx + 0.01, y1, tz + 0.288, 0.2, 0.15, 0.012, paste);
      b(wx + 0.03, y1, tz + 0.12, 0.03, 0.012, 0.16, "#c9ced6"); b(wx + 0.025, y1, tz + 0.07, 0.04, 0.03, 0.06, wood);
      for (let i = 0; i < 5; i++) { const c = i === 3 ? "#b3202f" : i % 2 ? paste : sh(rind, 0.9); b(tx + 0.1 + i * 0.205, y1, tz + 0.6, 0.17, 0.1, 0.17, c); b(tx + 0.125 + i * 0.205, y1 + 0.1, tz + 0.625, 0.12, 0.02, 0.12, sh(c, 1.1)); }
    }
  };
  const cart = (x, z, c, goods) => {
    const ph = 1.55; // (the back posts went through the cloth)
    deco.box(x - 0.8, 0.7, z - 1.6, 1.6, 0.25, 3.2, "#6b4527").box(x - 0.7, 0, z - 1.5, 0.16, 0.7, 0.16, wood).box(x + 0.54, 0, z - 1.5, 0.16, 0.7, 0.16, wood).box(x - 0.7, 0, z + 1.34, 0.16, 0.7, 0.16, wood).box(x + 0.54, 0, z + 1.34, 0.16, 0.7, 0.16, wood).box(x + 0.6, 0.95, z - 1.6, 0.14, ph, 0.14, wood).box(x + 0.6, 0.95, z + 1.46, 0.14, ph, 0.14, wood).box(x - 0.8, 0.95, z - 1.6, 0.12, 1.55, 0.12, wood).box(x - 0.8, 0.95, z + 1.48, 0.12, 1.55, 0.12, wood);
    solid(x - 0.8, 0, z - 1.6, 1.6, 1.3, 3.2);
    // one flat cloth in seven widths, its edge hanging right in front of it: no step of 2 cm between two widths, no ledge, no face in another's plane
    for (let k = 0; k < 7; k++) { const cc = k % 2 ? "#f3f0e7" : c, zz = z - 1.75 + k * 0.5, ends = (k === 0 ? 32 : 0) | (k === 6 ? 16 : 0); g3Cloth(far, () => far.box(x - 1.11, 2.5, zz, 2.06, 0.14, 0.5, cc, false, 13 | ends).box(x - 1.17, 2.24, zz, 0.06, 0.4, 0.5, cc, false, 15 | ends)); }
    goods.forEach((g, k) => tray(x - 0.6, z - 1.4 + k * 0.98, g, rng(977 + Math.round(x * 7 + z * 13) + k)));
  };
  if (TENTS.length < 3) { cart(18.2, 65.4, "#1f6a45", [{ round: ["#e0782a", "#d9652f", "#ec8a35"], leaf: "#3f7a35" }, { heads: ["#7aad42", "#8fc06a", "#6a9c3a"] }, { round: ["#b3202f", "#8a2a33", "#c9432f", "#b9c04a"], leaf: "#4f8a3a" }]); barrel(17.6, 68.4); crate(18.8, 68.4, 0.9); }
  if (TENTS.length < 4) { cart(18.2, 74.4, "#7a5400", [{ bread: ["#c08a3e", "#f0dcae"] }, { blooms: ["#f2a7c3", "#c4a0ff", "#f5d76e"] }, { cheese: ["#f5e6a8", "#d9b84a"] }]); crate(17.7, 77, 0.8); }
  // lamps on its corners and along the way through; bunting from lamp to lamp, over your head
  for (const [x, z] of [[-4.95, 61], [4.7, 61], [-4.95, 71.6], [4.7, 71.6], [-4.95, 82.2], [4.7, 82.2], [-21.4, 62], [21, 62], [-21.4, 82], [21, 70.2], [14, 82.2]]) lantern(x, z);
  for (const x of [-4.83, 4.82]) for (const [a, b] of [[61.1, 71.7], [71.7, 82.3]]) for (let k = 0; k < 13; k++) { const u = k / 12, y = 3.75 - Math.sin(Math.PI * u) * 0.5, z = a + (b - a) * u; if (!k) g4Rope(24, a, b, (q) => 3.75 - Math.sin(Math.PI * q) * 0.5, 0.04, (p, yy, l, h) => far.box(x - 0.026, yy, p, 0.052, h, l, "#2b2b35")); if (k && k < 12) g3Fit("pennon", () => far.box(x - 0.02, y - 0.4, z - 0.2, 0.04, 0.4, 0.4, ["#b3202f", "#f3f0e7", "#d9b84a"][k % 3]).box(x - 0.02, y - 0.55, z - 0.1, 0.04, 0.15, 0.2, ["#b3202f", "#f3f0e7", "#d9b84a"][k % 3])); }
  for (const x of [-4.83, 4.82]) for (const z of [61.1, 71.7, 82.3]) far.box(x - 0.06, 3.3, z - 0.06, 0.12, 0.6, 0.12, "#2b2b35");
  // four pigeons by the fountain: they peck, and leave when you come
  for (const [x, z, a] of [[-10.6, 73.2, 1], [-14.4, 73.4, 4], [-15.2, 81, 2], [-9, 74.6, 5]]) {
    const c = mkBird("#8d8d98", "#6b6b75"), home = V(x, 0.1, z); c.position.copy(home); c.rotation.y = a; add(c); let away = false;
    critters.push({ tick: () => { if (away) return; c.rotation.x = Math.max(0, Math.sin(simT * 5 + a * 3)) * (Math.sin(simT * 0.7 + a) > 0 ? 0.5 : 0); if (S.tp || player.position.distanceTo(home) > 4) return; away = true; c.rotation.x = 0; snd("cloth2", home, 0.6); fly(c, home.clone().add(V(8 - a * 4, 14, -22)), 2.4, 4, () => after(12, () => fly(c, home, 3, 5, () => { away = false; flapWings(c, 0); c.rotation.set(0, a, 0); }))); } });
  }
}
COLUMN.rings = Math.floor(COLUMN.shaft / COLUMN.pitch);
// before the keep, left of its door, off the lanes
COLUMN.at = SQ.court?.column ? V(SQ.court.column[0], 0, SQ.court.column[1]) : keep.door.clone().add(V(-7.5, 0, 5.5));
{
  const { x, z } = COLUMN.at, top = COLUMN.y0 + COLUMN.shaft;
  if (!clearOfBuildings([x - 1.6, z - 1.6, x + 1.6, z + 1.6], 0.5)) console.warn("the column of milestones stands in a building");
  stone(deco, x - 1.6, 0, z - 1.6, 3.2, 0.25, 3.2, "#7d7d8c", 41); stone(deco, x - 1.3, 0.25, z - 1.3, 2.6, 0.85, 2.6, "#8d8d98", 42);
  deco.box(x - 0.5, 1.1, z - 0.5, 1, COLUMN.shaft, 1, "#6b6b75").box(x - 0.85, top, z - 0.85, 1.7, 0.35, 1.7, "#c2b8a0").box(x - 0.95, top + 0.35, z - 0.95, 1.9, 0.2, 1.9, "#b8ae96");
  // the plaque of his birth, on the side that faces the main lane
  deco.box(x + 1.3, 0.45, z - 0.55, 0.04, 0.45, 1.1, "#d9b84a");
  COLUMN.ringG = add(new T.Group());
  // the band of the day: it glows once the day's replies passed their step
  COLUMN.day = mesh(1.74, 0.12, 1.74, "#f5d76e", true); COLUMN.day.position.set(x, top + 0.17, z); add(COLUMN.day);
  // the cake: three tiers, a candle per month (or year, or hundred days) up to twelve, the room on its top
  const cake = new T.Group(), cv = new Vox(); cv.box(-0.7, 0, -0.7, 1.4, 0.42, 1.4, "#f3f0e7").box(-0.72, 0.3, -0.72, 1.44, 0.08, 1.44, "#ff9bb3").box(-0.5, 0.42, -0.5, 1, 0.36, 1, "#ffc1cf").box(-0.52, 0.66, -0.52, 1.04, 0.06, 1.04, "#f3f0e7");
  cake.add(cv.build()); cake.position.set(x, top + 0.55, z); cake.visible = false; add(cake); COLUMN.cake = cake;
  const st = station(null, "La colonne des paliers", V(x + 7.5, 4.4, z + 5), V(x, 3, z), { quiet: true, line: "", detail: () => columnDetail() });
  OUT_ST.column = st;
  hot(st, x - 0.62, COLUMN.y0, z - 0.62, 1.24, COLUMN.shaft, 1.24, { parts: () => COLUMN.parts ?? [], tip: () => { const L = milestones(); return fiche(`${L.length} paliers en tout`, Object.entries(MILE_KIND).map(([k, [n]]) => [n, L.filter((m) => m.kind === k).length])); } });
  hot(st, x - 0.95, top, z - 0.95, 1.9, 0.6, 1.9, { tip: () => { const r = DEC.replied; return fiche("Les réponses du jour", ["depuis minuit", fr(r)], r >= MILESTONE.replies ? `le palier de ${MILESTONE.replies} est passé` : ["palier à", MILESTONE.replies]); } });
  hot(st, x - 1.6, 0, z - 1.6, 3.2, 1.1, 3.2, { tip: () => { const a = age(); return fiche(`Né le ${dayFr(BORN())}`, ["jours", a.days], a.fete ? ["aujourd'hui", a.fete] : ["Prochaine fête", a.next[0], dayFr(a.next[1])]); } });
  COLUMN.cakeHot = hot(st, x - 0.75, top + 0.55, z - 0.75, 1.5, 1.4, 1.5, { tip: () => { const a = age(); return a.fete ? fiche(`Sa fête : ${a.fete}`, ["Né le", "", dayFr(BORN())]) : ""; } });
}
// the day the column lives in (fete / fete=YYYY-MM-DD: pretend it is his next fête, or that day)
FETE_DAY = (() => { const f = hv("fete"); if (f && /^\d{4}-\d\d-\d\d$/.test(f)) return new Date(f + "T12:00:00"); return HASH.includes("fete") ? "next" : null; })();

/* --- 10 + 38: the board of the kingdom at the south pass, the guest book on its back --- */
// prod: GET /api/royaume (today.n, here[] of every salon once each = the site's « réveillés », members.people, firstAt);
// the guest book: every player's discoveries (PROGRESS, saved with the Discord account): a route to add with the game, GET /api/jeu/discoveries
// It stands on the square, east of the main road, 2.3 m off it: its face to whoever walks up from the south gate, the guest book to whoever
// leaves the castle. Room around it: #gcheck (body[data-gcheck])
GATE_BOARD = { c: V(8, 0, 67), w: 3.4, h: 2.2, y: 1.15 };
FIRST_DAY = new Date(new Date(SERVER.firstAt ?? Date.now()).toDateString());
{
  const { c, w, h, y } = GATE_BOARD, x0 = c.x - w / 2, wood = "#5a3a1e";
  KEEP.push([x0 - 2, c.z - 7.5, x0 + w + 2, c.z + 7.5]); // nothing grows where you stand to read either face
  for (const px of [x0 - 0.18, x0 + w - 0.07]) deco.box(px, 0, c.z - 0.13, 0.25, y + h + 0.5, 0.26, "#4a2f18");
  deco.box(x0 - 0.1, y - 0.1, c.z - 0.1, w + 0.2, h + 0.2, 0.2, wood);
  for (let i = 0; i < 3; i++) far.box(x0 - 0.45 + i * 0.25, y + h + 0.2 + i * 0.25, c.z - 0.55 + i * 0.12, w + 0.9 - i * 0.5, 0.25, 1.1 - i * 0.24, i % 2 ? "#75232b" : "#8a2a33");
  const PW = 204, PH = 132;
  GATE_BOARD.front = paintedPlane(PW, PH, w - 0.2, h - 0.2); GATE_BOARD.back = paintedPlane(PW, PH, w - 0.2, h - 0.2);
  GATE_BOARD.front.m.position.set(c.x, y + h / 2, c.z + 0.11); GATE_BOARD.back.m.position.set(c.x, y + h / 2, c.z - 0.11); GATE_BOARD.back.m.rotation.y = Math.PI;
  add(GATE_BOARD.front.m); add(GATE_BOARD.back.m);
  const front = station(null, "Le panneau du Royaume", V(c.x + 2.2, 2.9, c.z + 6.5), V(c.x, y + h / 2, c.z), { quiet: true, line: "" });
  const back = station(null, "Le livre d'or", V(c.x + 2.2, 2.9, c.z - 6.5), V(c.x, y + h / 2, c.z), { quiet: true, line: "" });
  OUT_ST.board = front; OUT_ST.guests = back;
  // one hot band per row of the face, so the panel says each line in full
  const row = (st, k, n, z, tip) => hot(st, x0, y + h - (k + 1) * (h / n), z, w, h / n, 0.14, { tip });
  const rows = () => gateNumbers();
  row(front, 0, 5, c.z + 0.04, () => fiche("Le Royaume aujourd'hui", ["relevé à", "", new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })]));
  for (let k = 0; k < 4; k++) row(front, k + 1, 5, c.z + 0.04, () => rows()[k][2]);
  row(back, 0, GUEST_LINES + 1, c.z - 0.18, () => fiche("Le livre d'or", guestBook().length ? `les ${Math.min(GUEST_LINES, guestBook().length)} dernières découvertes des joueurs` : "personne n'a encore rien découvert"));
  for (let k = 0; k < GUEST_LINES; k++) row(back, k + 1, GUEST_LINES + 1, c.z - 0.18, () => { const d = guestBook()[k]; return d ? fiche(d.who, d.text, whenFr(d.at)) : ""; });
}
}
