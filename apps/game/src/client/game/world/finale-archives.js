import { whenBuilt } from "../engine/slices.js";
import { REDUCED, T, V } from "../engine/boot.js";
import { HASH, S, UNIT, add, cam, hv, simT } from "../engine/three-setup.js";
import { feed } from "../engine/labels.js";
import { UNITS, unit, units } from "../actors/units.js";
import { buildings } from "./buildings.js";
import { carnet, critters } from "./surroundings.js";
import { burst } from "../data/flows.js";
import { cue, musicDuck } from "../sound/audio.js";
import { CINE_CUT, FINALES, annCut, announce, cineDip, cineEnd, cineStart, finaleOwed, trackAt } from "../ui/announce-queue.js";
import { PROGRESS, saveProgress } from "./places.js";
import { bannerPlay, bnDate, bnLetters, lookOf, strikeStep } from "../ui/banners.js";
import { FX_SHOWS, beamSet, fxClamp, fxMat, fxMesh, fxOut, fxRun, fxSmooth, lightBeam } from "./finale-secrets.js";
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
  // nine night-lights on the first step of the dais (its front edge is at z -32.8), 1.5 apart
  const g = new T.Group();
  for (let i = 0; i < ARCH_N; i++) {
    const x = (i - (ARCH_N - 1) / 2) * 1.5, base = new T.Mesh(UNIT, new T.MeshLambertMaterial({ color: "#2b2b35" })), fl = new T.Mesh(UNIT, new T.MeshBasicMaterial({ color: i === (ARCH_N - 1) / 2 ? "#ff4757" : "#ffb45a" }));
    base.scale.set(0.34, 0.16, 0.34); base.position.set(x, 0.38, -33.2); fl.scale.set(0.2, 0.3, 0.2); fl.position.set(x, 0.61, -33.2); fl.userData.i = i; base.raycast = fl.raycast = () => { /* the pointer goes through */ }; g.add(base, fl);
  }
  g.visible = false; AX.lamps = add(g);
  critters.push({ tick: () => { if (g.visible && !AX.on) for (const m of g.children) if (m.userData.i != null) m.scale.y = 0.3 + Math.sin(simT * 9 + m.userData.i * 2.3) * 0.05; } });
}
function lampsSync() { const on = archAll(); if (on) lampsBuild(); if (AX.lamps && !AX.on) { AX.lamps.visible = on; AX.lamps.children.forEach((m) => (m.visible = true)); } }
function axBuild() {
  lampsBuild(); if (AX.el) return;
  // the eight as they stand at their posts, built again for the hall (not counted among the units of the world), each with its shaft of light
  for (let k = 1; k < ARCH_N; k++) {
    const u = unit(k); units.pop(); u.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); const beam = lightBeam(); beam.userData.halo.material = fxMat("#ff4757", 0.35); beam.userData.core.material = fxMat("#fffbe0", 0.9);
    u.visible = false; AX.us.push({ k, u: add(u), beam, at: AX_SPOTS[(k - 1) % AX_SPOTS.length] });
  }
  AX.light = add(new T.PointLight(0xffd9a0, 0, 40, 1.1)); AX.light.position.set(0, 7, -24);
  AX.halo = add(fxMesh(fxMat("#ff4757", 0))); AX.halo.position.copy(AX_THRONE); AX.halo.visible = false;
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
let axB;
function axDraw(t) {
  const T_ = AX_T, out = 1 - fxSmooth((t - T_.back + 0.3) / 0.3), flare = t > T_.chord ? Math.exp(-(t - T_.chord) * 1.3) : 0;
  AX.el.classList.toggle("on", t > CINE_CUT && t < T_.end);
  AX.us.forEach((o, i) => {
    const at = T_.first + i * AX_STEP, u = (t - at) / 0.45, x = o.at[0] * AX.kx, z = o.at[1], g = o.u;
    g.visible = u > 0 && t < T_.back + 0.1; AX.ps[i].classList.toggle("on", u >= 0.6);
    // the shaft comes first, the unit rides down it and lands with a squash; then it hovers as at its post
    const k = fxOut(u), land = fxClamp((u - 1) / 0.3), y = 0.35 + AX_DROP * (1 - k) + Math.sin(t * 2.2 + i * 1.7) * 0.07 * land;
    beamSet(o.beam, axA.set(x, 0.1, z), axB.set(x, 0.1 + 14 * fxOut((t - at + 0.25) / 0.3), z), 1.5, t > at - 0.25 && t < T_.back ? Math.max(0.12, 1 - fxClamp((u - 0.8) / 0.8)) * out : 0);
    if (!g.visible) return;
    // facing you (the door) all along; they bow together, and jump on the chord
    const bow = Math.sin(Math.PI * fxClamp((t - T_.turn - 0.15 - i * 0.04) / 1)), jump = Math.max(0, Math.sin(Math.PI * fxClamp((t - T_.chord - i * 0.04) / 0.45)));
    g.position.set(x, y + jump * 0.9, z); g.rotation.y = Math.atan2(-x, -15 - z); g.userData.body.rotation.x = bow * 0.55;
    g.scale.set(1 + 0.25 * (1 - land) * (u >= 1 ? 1 : 0), u >= 1 ? 0.7 + 0.3 * land : 1, 1);
  });
  // ARCHIVE-9 on its throne: the last portrait, a red glow that swells on the roll and flares on the chord
  const roll = fxSmooth((t - T_.roll) / 0.9);
  AX.ps[ARCH_N - 1].classList.toggle("on", t >= T_.chord); AX.el.classList.toggle("all", t >= T_.chord);
  AX.halo.visible = roll > 0 && out > 0; AX.halo.scale.setScalar(2.5 + roll * 2 + flare * 9); AX.halo.material.opacity = (0.12 * roll + 0.5 * flare) * out; AX.halo.rotation.set(t, t * 1.3, 0);
  AX.light.intensity = (30 * fxSmooth(t / 0.8) + 60 * flare) * out;
  // the nine night-lights catch one after the other from the middle outward, on the chord
  AX.lamps.visible = true;
  for (const m of AX.lamps.children) if (m.userData.i != null) { const u = (t - T_.chord - Math.abs(m.userData.i - (ARCH_N - 1) / 2) * 0.09) / 0.2; m.visible = u > 0 || (archAll() && t < CINE_CUT); m.scale.y = 0.3 * (u > 0 && u < 1 ? 1 + 2 * (1 - u) : 1); }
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
  axOnce("lock", T_.chord, () => { cue("finale-lock"); burst(AX_THRONE.clone(), "#ff4757", 40, 6); burst(AX_THRONE.clone(), "#f5d76e", 24, 4); });
  cineDip(t, CINE_CUT, T_.back);
  if (t >= T_.back) cineEnd(AX);
  return true;
}
function axEnd() { cineEnd(AX); AX.on = false; AX.el.classList.remove("on", "all"); for (const o of AX.us) { o.u.visible = false; o.beam.visible = false; } AX.halo.visible = false; AX.light.intensity = 0; lampsSync(); }
function archivesShow(freeze = null) {
  // reduced motion: nothing moves; the night-lights are lit, the notebook says it, the chord plays
  if (REDUCED && freeze == null) { cue("arch-chord"); lampsSync(); if (AX.lamps) AX.lamps.visible = true; return 2000; }
  axBuild(); Object.assign(AX, { on: true, t0: performance.now(), t: freeze ?? 0, frozen: freeze, done: {}, quiet: 0, kx: Math.min(1, cam.aspect / 1.6) }); axScreen();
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
