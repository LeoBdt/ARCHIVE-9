import { whenBuilt } from "../engine/slices.js";
import { REDUCED, T, V, rng } from "../engine/boot.js";
import { HASH, S, Vox, add, cam, hv, simT } from "../engine/three-setup.js";
import { feed } from "../engine/labels.js";
import { UNITS, unit, units } from "../actors/units.js";
import { buildings } from "./buildings.js";
import { carnet, critters } from "./surroundings.js";
import { keep } from "./castle.js";
import { flameAt } from "./flames.js";
import { src } from "./lights.js";
import { cue, musicDuck } from "../sound/audio.js";
import { CINE_CUT, FINALES, annCut, announce, cineDip, cineEnd, cineStart, finaleOwed, trackAt } from "../ui/announce-queue.js";
import { PROGRESS, saveProgress } from "./places.js";
import { bannerPlay, bnDate, bnLetters, lookOf, strikeStep } from "../ui/banners.js";
import { FIRE, FX_SHOWS, fxRun } from "./finale-secrets.js";
import { borrow, calm, clamp01, easeOut, glows, shaft, shaftSet, smooth, through } from "./show-light.js";
import { WAY, flock } from "./show-voxels.js";
import { keeperOf, portrait, unmet } from "../ui/portraits.js";
import { base } from "../engine/loop.js";
import { u2Sign } from "../ui/banners-big-moments.js";
import { html, put } from "../../ui/html.ts";

/* ---------- the nine ARCHIVE: who you have met, and the finale when the ninth is ---------- */
// ONE RULE FOR ALL NINE: you have met a unit once you opened a « poste » it keeps, where it stands (it speaks to you there, 78-say.js).
// ARCH_HOME says where each one stands: the kind of its building, or the name of its own « poste » when it shares a hall or stands outdoors.
// metArchive(k) is the one way in: anything else that should count as a meeting (a ladder climbed, a unit clicked) calls it with the unit's number.
export let ARCH_N;
export const ARCH_HOME = { 1: "tri", 2: "atelier", 3: "archives", 4: "La galerie du Portraitiste", 5: "Le mirador de l'Éclaireur", 6: "printery", 7: "Le balcon du Crieur", 8: "treasury", 9: "keep" };
const archName = (k) => (k < 9 ? `ARCHIVE-${k} · ${UNITS[k][0]}` : UNITS[k][0]);
// where to look for it, by the name the world gives the place
export const archWhere = (k) => buildings.find((b) => b.kind === ARCH_HOME[k])?.name ?? ARCH_HOME[k];
export const archCount = () => Object.keys(PROGRESS.archives).filter((k) => UNITS[k]).length;
const archAll = () => archCount() >= ARCH_N;
export const archDate = () => bnDate(Object.values(PROGRESS.archives).sort().pop());
// the unit a « poste » makes you meet, or null
export function archiveAt(st) { const k = keeperOf(st), home = ARCH_HOME[k]; return st.name === home || st.b?.kind === home ? k : null; }
// quiet: counted without its announcement (a test hook). Returns true if it is a new meeting
export function metArchive(k, quiet = false) {
  k = +k; if (!UNITS[k] || PROGRESS.archives[k]) return false;
  PROGRESS.archives[k] = new Date().toISOString(); saveProgress(); carnet?.();
  if (quiet) return true;
  feed(`ARCHIVE rencontrée : ${archName(k)}`); meetShow(k); return true;
}
// its announcement: the « cachet » with its face, one horn note, one step higher up the scale of D for each unit met. The ninth owes the finale
const ARCH_SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14];
const archRate = (n) => 2 ** (ARCH_SCALE[(n - 1) % ARCH_SCALE.length] / 12);
export const meetCtx = (k, n) => ({ k, n, of: ARCH_N, name: archName(k), big: false });
export function meetShow(k, tried = false) {
  const n = Math.max(1, archCount());
  announce("meet", () => { cue("meet", archRate(n)); const ms = bannerPlay(lookOf("meet"), meetCtx(k, n)); if (!tried && archAll()) finaleOwed("archives"); return ms; }, { tag: k });
}

/* --- the notebook's page: nine portraits, met or not, their names and what they do --- */
export function bookArchives() {
  const row = (k) => { const at = PROGRESS.archives[k]; return html`<div class="au${at ? " ok" : ""}"><img src="${at ? portrait(k) : unmet(k)}" alt=""><b>${archName(k)}</b><em>${at ? `Rencontré le ${bnDate(at)}` : `Pas encore rencontré : ${archWhere(k)}`}</em><p>${UNITS[k][1]}</p></div>`; };
  return html`<h3>Les ARCHIVE : ${archCount()} sur ${ARCH_N}</h3>${archAll() ? html`<div class="allsec"><i></i><b>Les neuf rencontrées le ${archDate()}</b><p>Neuf veilleuses brûlent au pied de mon trône.</p></div>` : ""}<div class="aus">${Object.keys(UNITS).map(row)}</div>`;
}

/* --- the finale: the nine gather in the hall of the keep. The eight come down one by one in a shaft of light before the throne, each with its note;
   they bow to you, ARCHIVE-9's eye flares behind them on the chord, nine night-lights catch along the dais. Those lights stay.
   Everything is a function of t (seconds from its start): bn=archives&bt=MS shows any moment still --- */
export const AX_TITLE = "Les neuf ARCHIVE";
// one unit every 0.5 s from 0.6 s; they bow (turn); the roll starts 0.9 s before the chord (arch_chord.mp3: its chord is at 0.9 s)
export const AX_STEP = 0.5;
export let AX_T;
export const AX = { on: false, t0: 0, t: 0, frozen: null, done: {}, quiet: 0, us: [], lamps: null, el: null, light: null, halo: null };
// where the eight stand: one row across the hall in front of the dais, facing the door, so that all of them show at once (a unit is 2.08 m
// wide: 2.33 m apart; every other one 0.4 m back). In front of the columns (z -31 to -30) and past the table of orders (z above -28.4).
// Seen from the door the row is 18.4 m wide at 14 m: it fills 89 % of a 16:10 screen; narrower screens close the row up (AX.kx). tools/axplan.py
const AX_SPOTS = [[-1.165, -29], [1.165, -29], [-3.495, -29.4], [3.495, -29.4], [-5.825, -29], [5.825, -29], [-8.155, -29.4], [8.155, -29.4]];
let AX_THRONE;
const AX_DROP = 7;
function lampsBuild() {
  if (AX.lamps) return;
  // nine night-lights on the first step of the dais (its front edge is at z -32.8), 1.5 apart: a brass dish with its handle, a candle that has run, a real flame.
  // The middle one is his, in red glass
  const g = new T.Group(), v = new Vox(); v.surf = false; v.auto = false; const e = 0.0625, B = ["#d9a53a", "#8a5f1c", "#f7dd86"];
  for (let i = 0; i < ARCH_N; i++) {
    const x = (i - (ARCH_N - 1) / 2) * 1.5, z = -33.2, y = 0.3, his = i === (ARCH_N - 1) / 2, b = (a, h, c, w, hh, d, col, glow = false) => v.box(x + a * e, y + h * e, z + c * e, w * e, hh * e, d * e, col, glow);
    b(-3, 0, -3, 6, 1, 6, B[1]); b(-2, 1, -2, 4, 1, 4, B[0]); b(-4, 2, -3, 8, 1, 6, B[0]); b(-3, 2, -4, 6, 1, 8, B[0]); for (const s of [-1, 1]) { b(s > 0 ? 4 : -5, 3, -3, 1, 1, 6, B[2]); b(-3, 3, s > 0 ? 4 : -5, 6, 1, 1, B[2]); } b(5, 3, -1, 2, 1, 2, B[0]); b(7, 1, -1, 1, 3, 2, B[1]);
    if (his) { for (const [a, c] of [[-3, -3], [2, -3], [-3, 2], [2, 2]]) b(a, 3, c, 1, 8, 1, B[2]); b(-2, 3, -2, 4, 1, 4, "#ff4757", true); b(-3, 11, -3, 6, 1, 1, B[0]); b(-3, 11, 2, 6, 1, 1, B[0]); b(-3, 11, -2, 1, 1, 4, B[0]); b(2, 11, -2, 1, 1, 4, B[0]); }
    b(-1.5, 3, -1.5, 3, his ? 2 : 4, 3, "#f3ead0"); b(-2, 3, -0.5, 1, 2, 1, "#e0d3b0"); b(1, 3, 0.5, 1, 1, 1, "#fff8e4"); b(-0.5, his ? 5 : 7, -0.5, 1, 1, 1, "#2a1c14");
    const f = flameAt(x, y + (his ? 6 : 8) * e, z, his ? 0.3 : 0.24, 3); f.userData.i = i; f.traverse(through); g.add(f);
  }
  const dishes = v.build(false); dishes.traverse(through); g.add(dishes); const halo = glows(ARCH_N); halo.set(0, 0, 0, 0, 0, FIRE, 0);
  g.visible = false; AX.lamps = add(g); AX.wicks = g.children.filter((m) => m.userData.i != null);
  // what they shed on the step and on the floor: one lamp among the others, for the nine
  src(V(0, 1.5, -32), "#ffab5a", 15, 11, "keep", () => (g.visible && AX.wicks[0].visible && AX.wicks[0].scale.y > 0.5 ? 1 : 0), keep).room = true;
  AX.lampGlow = () => { halo.m.visible = g.visible; if (!g.visible) return; for (const m of AX.wicks) halo.set(m.userData.i, m.position.x, m.position.y + 0.12, m.position.z, m.userData.i === (ARCH_N - 1) / 2 ? 1.5 : 1.1, m.userData.i === (ARCH_N - 1) / 2 ? RED : FIRE, m.visible ? (calm() ? 0.5 : 0.5 + Math.sin(simT * 9 + m.userData.i * 2.3) * 0.06) : 0); halo.done(); };
  critters.push({ tick: () => { if (S.room === keep || AX.on) AX.lampGlow(); else halo.m.visible = false; } });
}
function lampsSync() { const on = archAll(); if (on) lampsBuild(); if (AX.lamps && !AX.on) { AX.lamps.visible = on; for (const m of AX.wicks) { m.visible = true; m.scale.setScalar(1); } AX.lampGlow(); } }
function axBuild() {
  lampsBuild(); if (AX.el) return;
  // the eight as they stand at their posts, built again for the hall (not counted among the units of the world), each with its shaft of light
  for (let k = 1; k < ARCH_N; k++) {
    const u = unit(k); units.pop(); u.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); const beam = shaft({ col: "#ff5a4a", heart: "#ffd9c0" });
    u.visible = false; AX.us.push({ k, u: add(u), beam, at: AX_SPOTS[(k - 1) % AX_SPOTS.length] });
  }
  AX.halo = glows(ARCH_N + 1);
  // the dust each one raises as it lands, then on the chord the gold and red thrown from the throne, and the scraps that come down from the vault until the end
  const F = (AX.flock = flock(8 * 40 + 220 + 240)), r = rng(909), stone = [new T.Color("#cbb994"), new T.Color("#8f7f63")], gold = new T.Color("#ffc24a"), red = new T.Color("#ff3b4e"), paper = ["#ffc53d", "#e0283c", "#fff3d8", "#c8912a"].map((c) => new T.Color(c));
  AX.us.forEach((o, i) => { const at = AX_T.first + i * AX_STEP + 0.45; for (let k = 0; k < 40; k++) { const a = (k / 40) * 6.2832, v = 1.8 + r() * 2.4, spark = k % 4 === 0; F.put(o.at[0] * AX.kx + Math.cos(a) * 0.5, 0.15, o.at[1] + Math.sin(a) * 0.4, Math.cos(a) * v, spark ? 2 + r() * 2.5 : 0.4 + r() * 0.8, Math.sin(a) * v, spark ? red : stone[k % 2], { at, life: 0.5 + r() * 0.5, size: spark ? 0.08 : 0.14 + r() * 0.1, drag: 2.6, fall: spark ? 7 : 1, way: spark ? WAY.spark : WAY.dust, seed: r() }); } });
  for (let k = 0; k < 220; k++) { const u = r() * 2 - 1, a = r() * 6.2832, w = Math.sqrt(1 - u * u), v = 6 + r() * 9; F.put(AX_THRONE.x, AX_THRONE.y + 0.8, AX_THRONE.z + 1.4, Math.cos(a) * w * v, u * v * 0.8 + 2.5, Math.abs(Math.sin(a) * w) * v, k % 3 ? gold : red, { at: AX_T.chord, life: 0.8 + r() * 0.9, size: 0.1 + r() * 0.06, drag: 1.6, fall: 5, seed: r() }); }
  for (let k = 0; k < 240; k++) F.put((r() - 0.5) * 19, 8 + r() * 2, -36 + r() * 17, 0, 0, 0, paper[k % 4], { at: AX_T.chord + 0.1 + r() * 2.6, life: 5.5, size: 0.14, fall: 1.5 + r() * 1.1, way: WAY.paper, seed: r() });
  const el = document.createElement("div"); el.id = "ax"; document.body.append(el); AX.el = el;
}
// the camera stays in the hall (the keep's walls are at x ±11, its door wall at z -14, the throne's at z -40) with its back to the door, so the
// whole row and ARCHIVE-9 above it stay in the picture from the first unit to the end: it only comes down, from above the door to eye level.
// The title covers the top of the screen from the chord: ARCHIVE-9's head stays under it. [t, x, y, z, then the point it looks at]
let AX_CAM;
const axOnce = (key, at, fn) => { if (AX.t >= at && !AX.done[key]) { AX.done[key] = true; if (AX.frozen == null && at >= AX.quiet) fn(); } };
export function axScreen() {
  const step = strikeStep(AX_TITLE, 700), T_ = AX_T;
  put(AX.el, html`${[html`<div class="row">${Object.keys(UNITS).map((k) => html`<div class="p" data-k="${k}"><img src="${portrait(+k)}" alt=""><b>${k < 9 ? "A" + k : "A9"}</b><span>${UNITS[k][0]}</span></div>`)}</div>`,
    html`<div class="bn bn-axs" data-css="--d:${(T_.back - T_.chord + 0.5) * 1000}ms;--st:${step}ms"><div class="fin"><b>${bnLetters(AX_TITLE)}</b><div class="n">${ARCH_N} sur ${ARCH_N}, le ${archDate()}</div><p>Tu connais toute mon équipe.</p></div></div>`]}`);
  AX.ps = [...AX.el.querySelectorAll(".p")]; AX.sign = AX.el.querySelector(".bn-axs"); AX.sign.style.display = "none";
  // shown from the chord; gone 0.25 s before the cut to black that brings you back (the dip starts 0.2 s before it).
  // The nine faces are not drawn on it: the row along the bottom already names them, and the banner must stay clear of ARCHIVE-9 on its throne
  AX.sign = u2Sign(AX.sign, { title: AX_TITLE, counts: [[`${ARCH_N} / ${ARCH_N}`, "ARCHIVE"]], cine: true, date: `Le ${archDate()}`, say: "Tu connais toute mon équipe." }, (T_.back - T_.chord - 0.25) * 1000);
}
let axA;
let RED;
let WARM;
let axB;
function axDraw(t) {
  const T_ = AX_T, out = 1 - smooth((t - T_.back + 0.3) / 0.3), flare = t > T_.chord ? Math.exp(-(t - T_.chord) * 1.3) * (calm() ? 0.25 : 1) : 0;
  AX.el.classList.toggle("on", t > CINE_CUT && t < T_.end);
  AX.us.forEach((o, i) => {
    const at = T_.first + i * AX_STEP, u = (t - at) / 0.45, x = o.at[0] * AX.kx, z = o.at[1], g = o.u;
    g.visible = u > 0 && t < T_.back + 0.1; AX.ps[i].classList.toggle("on", u >= 0.6);
    // the shaft comes first, the unit rides down it and lands with a squash; then it hovers as at its post
    const k = easeOut(u), land = clamp01((u - 1) / 0.3), y = 0.35 + AX_DROP * (1 - k) + Math.sin(t * 2.2 + i * 1.7) * 0.07 * land;
    const sh_ = t > at - 0.25 && t < T_.back ? Math.max(0.09 + 0.4 * flare, 1 - clamp01((u - 0.8) / 0.8)) * out : 0; shaftSet(o.beam, axA.set(x, 0.1, z), axB.set(x, 0.1 + 14 * easeOut((t - at + 0.25) / 0.3), z), 1, sh_ * 0.62, t, 6); AX.halo.set(i, x, y + 1, z + 0.2, 5, RED, calm() ? 0 : u > 1 ? Math.exp(-(u - 1) * 2.5) * 0.35 * out : 0);
    if (!g.visible) return;
    // facing you (the door) all along; they bow together, and jump on the chord
    const bow = Math.sin(Math.PI * clamp01((t - T_.turn - 0.15 - i * 0.04) / 1)), jump = Math.max(0, Math.sin(Math.PI * clamp01((t - T_.chord - i * 0.04) / 0.45)));
    g.position.set(x, y + jump * 0.9, z); g.rotation.y = Math.atan2(-x, -15 - z); g.userData.body.rotation.x = bow * 0.55;
    g.scale.set(1 + 0.25 * (1 - land) * (u >= 1 ? 1 : 0), u >= 1 ? 0.7 + 0.3 * land : 1, 1);
  });
  // ARCHIVE-9 on its throne: the last portrait, a red glow that swells on the roll and flares on the chord
  const roll = smooth((t - T_.roll) / 0.9);
  AX.ps[ARCH_N - 1].classList.toggle("on", t >= T_.chord); AX.el.classList.toggle("all", t >= T_.chord);
  AX.halo.m.visible = t < T_.end; AX.halo.set(ARCH_N - 1, AX_THRONE.x, AX_THRONE.y + 0.9, AX_THRONE.z + 0.6, 7 + roll * 2 + flare * 6, RED, (0.2 * roll + 0.34 * flare) * out); AX.halo.set(ARCH_N, 0, 0, 0, 0, RED, 0); AX.halo.done(); AX.flock.at(t, t < T_.end);
  AX.light?.set(0, 0, 7, -24, WARM, (30 * smooth(t / 0.8) + 50 * flare) * out, 40); AX.light?.set(1, AX_THRONE.x, AX_THRONE.y + 1.5, AX_THRONE.z + 3.4, RED, (10 * roll + 30 * flare) * out, 18);
  // the nine night-lights catch one after the other from the middle outward, on the chord
  AX.lamps.visible = true;
  for (const m of AX.wicks) { const u = (t - T_.chord - Math.abs(m.userData.i - (ARCH_N - 1) / 2) * 0.09) / 0.2; m.visible = u > 0 || (archAll() && t < CINE_CUT); m.scale.setScalar(u > 0 && u < 1 ? 1 + 1.2 * (1 - u) : 1); }
  const s0 = T_.chord, showSign = t >= s0 && t < T_.back + 0.2;
  if (showSign && AX.sign.style.display === "none") { AX.sign.style.display = ""; for (const a of AX.sign.getAnimations({ subtree: true })) { a.currentTime = (t - s0) * 1000; if (AX.frozen != null) a.pause(); } }
  if (!showSign) AX.sign.style.display = "none";
}
function axStep(now) {
  if (!AX.on) return false;
  const T_ = AX_T, t = (AX.t = AX.frozen ?? (now - AX.t0) / 1000);
  if (t > T_.end && AX.frozen == null) { axEnd(); return false; }
  axDraw(t);
  AX.us.forEach((o, i) => axOnce("n" + i, T_.first + i * AX_STEP + 0.4, () => cue("arch-note", archRate(i + 1))));
  axOnce("roll", T_.roll, () => cue("arch-chord"));
  axOnce("lock", T_.chord, () => { cue("finale-lock"); });
  cineDip(t, CINE_CUT, T_.back);
  if (t >= T_.back) cineEnd(AX);
  return true;
}
function axEnd() { cineEnd(AX); AX.on = false; AX.el.classList.remove("on", "all"); for (const o of AX.us) { o.u.visible = false; o.beam.visible = false; } AX.halo.m.visible = false; AX.flock.at(-1, false); AX.light?.back(); AX.light = null; lampsSync(); }
function archivesShow(freeze = null) {
  // reduced motion: nothing moves; the night-lights are lit, the notebook says it, the chord plays
  if (REDUCED && freeze == null) { cue("arch-chord"); lampsSync(); if (AX.lamps) { AX.lamps.visible = true; AX.lampGlow(); } return 2000; }
  AX.kx = Math.min(1, cam.aspect / 1.6); axBuild(); Object.assign(AX, { on: true, t0: performance.now(), t: freeze ?? 0, frozen: freeze, done: {}, quiet: 0 }); axScreen(); AX.light ??= borrow(2);
  cineStart(AX); musicDuck(AX_T.end); if (!FX_SHOWS.includes(axStep)) FX_SHOWS.push(axStep); fxRun(); return AX_T.end * 1000;
}

export function init() {
/* ---------- the nine ARCHIVE: who you have met, and the finale when the ninth is ---------- */
// ONE RULE FOR ALL NINE: you have met a unit once you opened a « poste » it keeps, where it stands (it speaks to you there, 78-say.js).
// ARCH_HOME says where each one stands: the kind of its building, or the name of its own « poste » when it shares a hall or stands outdoors.
// metArchive(k) is the one way in: anything else that should count as a meeting (a ladder climbed, a unit clicked) calls it with the unit's number.
ARCH_N = Object.keys(UNITS).length;
// one unit every 0.5 s from 0.6 s; they bow (turn); the roll starts 0.9 s before the chord (arch_chord.mp3: its chord is at 0.9 s)
AX_T = (() => { const first = 0.6, turn = first + (ARCH_N - 1) * AX_STEP + 0.3, chord = turn + 1.5; return { first, turn, roll: chord - 0.9, chord, back: chord + 5.2, end: chord + 5.5 }; })();
AX_THRONE = V(0, 3.2, -36.3);
// the camera stays in the hall (the keep's walls are at x ±11, its door wall at z -14, the throne's at z -40) with its back to the door, so the
// whole row and ARCHIVE-9 above it stay in the picture from the first unit to the end: it only comes down, from above the door to eye level.
// The title covers the top of the screen from the chord: ARCHIVE-9's head stays under it. [t, x, y, z, then the point it looks at]
AX_CAM = [[0, 0, 7, -15.2, 0, 2.2, -29.2], [AX_T.turn, 0, 5.2, -15.2, 0, 2.5, -29.2], [AX_T.chord, 0, 3.8, -15.2, 0, 2.7, -29.2], [AX_T.back, 0, 3.4, -15.2, 0, 2.7, -29.2]];
AX.cam = (pos, look) => { if (AX.t < CINE_CUT) return; const p = trackAt(AX_CAM, AX.t); pos.set(p[0], p[1], p[2]); look.set(p[3], p[4], p[5]); base.set(0, 0, -27); };
axA = V(0, 0, 0);
RED = new T.Color("#ff3b4e");
WARM = new T.Color("#ffd9a0");
axB = V(0, 0, 0);
// a key or a click ends it: one cut to black and you are back, the night-lights lit, nothing more is heard; the queue goes on from there
AX.skip = () => {
  if (AX.frozen != null || AX.t < 0.4 || AX.t >= AX_T.back) return;
  AX.quiet = Infinity; AX.t0 = performance.now() - AX_T.back * 1000; AX.t = AX_T.back; S.tr = 0.8; annCut((AX_T.end - AX_T.back) * 1000);
};
FINALES.archives = { name: AX_TITLE, done: archAll, show: archivesShow, sync: lampsSync };
// test hooks (nothing is saved): met=K meets unit K now (met=3,5 several), metall meets the first eight without a word, then the ninth for real
whenBuilt(() => {
  lampsSync();
  if (hv("met")) for (const k of hv("met").split(",")) metArchive(k);
  if (HASH.includes("metall")) { PROGRESS.finales = {}; for (let k = 1; k < ARCH_N; k++) metArchive(k, true); metArchive(ARCH_N); }
}, { ms: 700 });
}
