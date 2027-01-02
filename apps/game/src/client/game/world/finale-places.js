import { whenBuilt } from "../engine/slices.js";
import { REDUCED, T, V } from "../engine/boot.js";
import { HASH, S, UNIT, add, cam } from "../engine/three-setup.js";
import { mountAt } from "./land.js";
import { keep } from "./castle.js";
import { tipBox } from "./surroundings.js";
import { clouds } from "./sky.js";
import { cue, musicDuck } from "../sound/audio.js";
import { CINE_CUT, FINALES, annCut, cineDip, cineEnd, cineStart, finaleOwed, trackAt } from "../ui/announce-queue.js";
import { PROGRESS, SUBS, ZONES, showBanner, subById } from "./places.js";
import { BN_CROWNW, BN_WAX, EMBLEMS, bnDate, bnEmblem, bnLetters, bnWax, strikeStep } from "../ui/banners.js";
import { FXSKY, FX_SHOWS, fxClamp, fxMat, fxMesh, fxOut, fxRun, fxSmooth } from "./finale-secrets.js";
import { floorAt } from "../actors/physics.js";
import { base } from "../engine/loop.js";
import { u2Pl, u2Sign } from "../ui/banners-big-moments.js";
import { fiche } from "../ui/info-sheet.js";
import { html, put } from "../../ui/html.ts";

/* ---------- every place discovered: the cartographer's finale. The kingdom becomes its own map ---------- */
// The camera climbs straight over the Royaume until it lies flat like a chart (north up, as on the map), the light turns to paper,
// one great wax seal per land drops from the sky and stamps it with its name, then the chart is signed. What stays: a compass rose laid in
// the road at the south pass, one point per land in the land's colour, and a line in the notebook.
// Everything is a function of t (seconds from its start), so any moment can be shown still (bn=lieux&bt=MS).
export const LX_TITLE = "Royaume cartographié";
// rise: the climb. step: one land's seal after the other, 0.55 s apart, closer when there are many so that they all fit in LX_STAMP_S (8 lands: 4.4 s).
// The cadence (lieux_close: G, A, then D at +1.8 s) starts when the last seal is down; the chart is signed on its D. Then the dive to the rose.
const LX_RISE = 2.6, LX_STAMP_S = 4.4, LX_GAP = 0.55, LX_CAD = 1.8, LX_READ = 3.4, LX_DIVE = 2.2, LX_ROSE = 2.6;
export const lxT = () => { const n = ZONES.length, step = Math.min(LX_GAP, LX_STAMP_S / Math.max(1, n)), close = LX_RISE + n * step + 0.3, sign = close + LX_CAD, dive = sign + LX_READ, back = dive + LX_DIVE + LX_ROSE; return { n, step, close, sign, dive, back, end: back + 0.3 }; };
// the chart is seen from LX_H m up: the whole Royaume (440 m, the map's own width) fits in the height of the screen at the camera's 50 degrees
const LX_H = 520, LX_SEAL_R = 17, LX_FALL = 0.26, LX_HAZE = [700, 2400];
export const LX = { on: false, t0: 0, t: 0, frozen: null, done: {}, quiet: 0, T: null, seals: [], labels: [], el: null, rose: null, tip: null };
export let ROSE_AT;
export const ROSE_R = 3.4;
const ROSE_LIFT = 0.12; // its base: 4 cm over the road's cobbles, which are 8 cm thick (cobble(), 25-land.js) on the ground floorAt knows (roseBuild)
const placesAll = () => ZONES.length > 0 && ZONES.every((z) => PROGRESS.zones[z.id]) && SUBS.every((s) => PROGRESS.subs[s.id]);
// called when a discovery is announced (bannerShow): the last one owes the finale
export function placesDone() { if (placesAll()) finaleOwed("places"); }
export const placesDate = () => bnDate([...Object.values(PROGRESS.zones), ...Object.values(PROGRESS.subs)].sort().pop());

/* --- what stays: the compass rose at the pass --- */
function roseBuild() {
  if (LX.rose) return;
  // slabs 6 cm thick, each layer 4 cm over the one below (y = the slab's middle): no two faces share a plane, from near or from the sky
  const g = new T.Group(), flat = (w, d, color, y = 0, glow = false) => { const m = new T.Mesh(UNIT, glow ? new T.MeshBasicMaterial({ color }) : new T.MeshLambertMaterial({ color })); m.scale.set(w, 0.06, d); m.position.y = y + 0.03; m.receiveShadow = !glow; m.raycast = () => { /* the pointer goes through */ }; return m; };
  // a ring of dark stones, then one point per land (long and short in turn), its tip lighter; my eye in the middle
  const ring = 24; for (let i = 0; i < ring; i++) { const a = (i / ring) * Math.PI * 2, m = flat(0.95, 0.5, i % 2 ? "#3a3a44" : "#2b2b35"); m.position.set(Math.sin(a) * (ROSE_R + 0.35), 0.07, -Math.cos(a) * (ROSE_R + 0.35)); m.rotation.y = -a; g.add(m); }
  g.add(flat(ROSE_R * 2, ROSE_R * 2, "#8d8d98", 0));
  ZONES.forEach((z, i) => {
    const a = (i / ZONES.length) * Math.PI * 2, long = i % 2 === 0 ? 1 : 0.72, p = new T.Group(), body = flat(0.8, ROSE_R * long * 0.72, z.color, 0.04), tip = flat(0.46, ROSE_R * long * 0.26, "#f3f0e7", 0.08);
    body.position.z = -ROSE_R * long * 0.36; tip.position.z = -ROSE_R * long * 0.85; p.add(body, tip); p.rotation.y = -a; p.userData.i = i; g.add(p);
  });
  g.add(flat(1.5, 1.5, "#2b2b35", 0.12), flat(1, 0.26, "#ff4757", 0.16, true));
  // on the road as it is there: the highest thing you walk on under it (cobbles, kerbs, the relief), read every half metre
  let top = -1e9; for (let x = -ROSE_R; x <= ROSE_R; x += 0.5) for (let z = -ROSE_R; z <= ROSE_R; z += 0.5) top = Math.max(top, floorAt(ROSE_AT.x + x, ROSE_AT.z + z, 2));
  ROSE_AT.y = top + ROSE_LIFT; g.position.copy(ROSE_AT); g.visible = false; LX.rose = add(g);
}
function roseSync() {
  const on = placesAll(); if (on) roseBuild(); if (!LX.rose) return;
  if (!LX.on) { LX.rose.visible = on; LX.rose.children.forEach((c) => (c.visible = true)); }
  // it can be pointed at once it is there
  if (on && !LX.tip) LX.tip = tipBox(ROSE_AT.x - ROSE_R, 0, ROSE_AT.z - ROSE_R, ROSE_R * 2, 0.4, ROSE_R * 2, () => fiche("La rose des contrées", `${ZONES.length} contrées et ${SUBS.length} lieux découverts, le ${placesDate()}.`));
  if (LX.tip) LX.tip.position.y = on ? ROSE_AT.y + 0.2 : -999;
}
export function bookPlaces() { return placesAll() ? html`<div class="allsec"><i></i><b>Tous les lieux découverts le ${placesDate()}</b><p>J'ai posé une rose des vents au col du Sud.</p></div>` : ""; }

/* --- the show --- */
const lxPix = (id) => { const rows = EMBLEMS[id] ?? EMBLEMS.diamond, c = document.createElement("canvas"); c.width = rows[0].length; c.height = rows.length; const g = c.getContext("2d"); rows.forEach((r, y) => [...r].forEach((ch, x) => { if (BN_WAX[ch]) { g.fillStyle = BN_WAX[ch]; g.fillRect(x, y, 1, 1); } })); const t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter; t.colorSpace = T.SRGBColorSpace; return t; };
// a land's seal, 34 m across: an octagon of wax (three boxes), the land's emblem pressed on top, the ring of dust it raises
function lxSeal(z) {
  const g = new T.Group(), r = LX_SEAL_R, wax = (w, d, color, y) => { const m = new T.Mesh(UNIT, new T.MeshBasicMaterial({ color, fog: false })); m.scale.set(w, 3, d); m.position.y = y; m.raycast = () => { /* the pointer goes through */ }; return m; };
  g.add(wax(2 * r, 0.83 * r, "#8a1f2b", 0), wax(0.83 * r, 2 * r, "#8a1f2b", 0), wax(1.42 * r, 1.42 * r, "#8a1f2b", 0), wax(1.7 * r, 0.7 * r, "#b3202f", 0.4), wax(0.7 * r, 1.7 * r, "#b3202f", 0.4), wax(1.2 * r, 1.2 * r, "#b3202f", 0.4));
  const em = new T.Mesh(new T.PlaneGeometry(1.15 * r, 1.15 * r), new T.MeshBasicMaterial({ map: lxPix(z.id), transparent: true, fog: false, depthWrite: false })); em.rotation.x = -Math.PI / 2; em.position.y = 2; em.raycast = () => { /* the pointer goes through */ }; em.renderOrder = 21; g.add(em);
  const dust = fxMesh(fxMat("#fffbe0", 0)); dust.userData.dust = true; g.add(dust);
  // it hovers over what stands there (trees, roofs; the keep for the castle's), where the land writes its name on the map
  const [x, zz] = z.at; g.userData = { z, y: (z.id === "castle" ? keep.h + 14 : Math.max(0, mountAt(x, zz)) + 16), dust }; g.position.set(x, g.userData.y, zz); g.visible = false; return add(g);
}
function lxBuild() {
  roseBuild(); if (LX.el) return;
  LX.seals = ZONES.map(lxSeal);
  const el = document.createElement("div"); el.id = "lx"; document.body.append(el); LX.el = el;
  // the paper is its own element on the page: it multiplies the picture under it (inside #lx, a stacking context, it would only veil it)
  LX.paper = document.createElement("div"); LX.paper.id = "lxp"; document.body.append(LX.paper);
}
// the camera: [t, x, y, z, then the point it looks at]. Up from the castle's forecourt to the chart's height, a slow drift while the seals fall, then down to the rose, seen with the gate of the pass behind it
const lxCam = (T_) => [[0, 0, 60, 128, 0, 12, -27], [LX_RISE * 0.5, 0, 300, 100, 0, 6, -20], [LX_RISE, 0, LX_H, 46, 0, 0, -8], [T_.dive, 0, LX_H - 26, 40, 0, 0, -8], [T_.dive + LX_DIVE * 0.6, 0, 120, 150, 0, 0, 176], [T_.dive + LX_DIVE * 0.85, 0, 38, 168, 0, 0, 186], [T_.dive + LX_DIVE, 0, 13, 178, 0, 0, 188], [T_.back, 0, 9.5, 180.5, 0, 0, 188]];
const lxOnce = (key, at, fn) => { if (LX.t >= at && !LX.done[key]) { LX.done[key] = true; if (LX.frozen == null && at >= LX.quiet) fn(); } };
// the screen's half: the paper over the picture, its frame and its title, one label per land, and at the end the chart's own seal
export function lxScreen() {
  const T_ = LX.T, date = placesDate(), step = strikeStep(LX_TITLE, 700);
  put(LX.el, html`${[html`<div class="frame"><i></i><b class="cart">Carte du Royaume d'ARCHIVE-9</b><span class="north">N</span></div>`,
    ZONES.map((z, i) => html`<div class="lab" data-i="${i}"><b>${z.name}</b>${z.subs.length ? html`<span>${z.subs.length} ${z.subs.length > 1 ? "lieux" : "lieu"}</span>` : ""}</div>`),
    html`<div class="bn bn-lxs wl" data-css="--d:${(T_.dive - T_.sign + 0.5 + 0.4) * 1000}ms"><div class="wc" data-css="--st:${step}ms;--after:${1100 + LX_TITLE.length * step}ms"><div class="gs">${bnWax(bnEmblem("diamond", BN_CROWNW), true)}</div><div class="charter"><div class="k">${ZONES.length} contrées sur ${ZONES.length}, ${SUBS.length} lieux sur ${SUBS.length}</div><h2>${bnLetters(LX_TITLE)}</h2><div class="n">Le ${date}</div><div class="n">J'ai posé une rose des vents au col du Sud.</div></div></div></div>`]}`);
  LX.labels = [...LX.el.querySelectorAll(".lab")]; LX.sign = LX.el.querySelector(".bn-lxs"); LX.sign.style.display = "none";
  const Z = ZONES.length, P = SUBS.length;
  // shown from half a second before the signing to 0.4 s into the dive (lxDraw): it lifts just before
  LX.sign = u2Sign(LX.sign, { title: LX_TITLE, counts: [[`${Z} / ${Z}`, u2Pl(Z, "contrée", "contrées")], [`${P} / ${P}`, u2Pl(P, "lieu", "lieux")]], date: `Le ${placesDate()}`, say: "J'ai posé une rose des vents au col du Sud.", cine: true }, (T_.dive - T_.sign + 0.9) * 1000);
}
let lxV;
export function lxDraw(t) {
  const T_ = LX.T, flat = fxSmooth((t - LX_RISE * 0.55) / (LX_RISE * 0.45)) * (1 - fxSmooth((t - T_.dive) / 0.5));
  // the light turns to paper while the camera lies flat, and comes back for the dive
  LX.el.style.setProperty("--k", flat.toFixed(3)); LX.paper.style.opacity = (flat * 0.85).toFixed(3); LX.el.classList.toggle("on", t > 0.1 && t < T_.end);
  Object.assign(FXSKY, { k: fxSmooth(t / 1.2) * (1 - fxSmooth((t - T_.back + 0.2) / 0.4)), phase: "noon", haze: LX_HAZE, stars: 0 });
  LX.seals.forEach((g, i) => {
    const at = LX_RISE + i * T_.step, u = (t - at) / LX_FALL, d = g.userData, gone = fxSmooth((t - T_.dive) / 0.4);
    g.visible = u > 0 && gone < 1; LX.labels[i].classList.toggle("on", u >= 1 && t < T_.dive); if (!g.visible) return;
    // it falls from 240 m up, lands flat and wide, then takes its shape; all of them jump once when the chart is signed
    const k = Math.min(1, u), land = fxClamp((u - 1) / 0.6), hop = Math.max(0, 1 - Math.abs(t - T_.sign - 0.08) / 0.16);
    g.position.y = d.y + 240 * (1 - k * k) + hop * 6; g.scale.set((1 + 0.25 * (1 - land)) * (1 - gone), 0.4 + 0.6 * land, (1 + 0.25 * (1 - land)) * (1 - gone));
    const du = (u - 1) / 2.2; d.dust.visible = du > 0 && du < 1; if (d.dust.visible) { const s = LX_SEAL_R * (2.2 + 3.4 * fxOut(du)); d.dust.scale.set(s, 0.5, s); d.dust.material.opacity = 0.5 * (1 - du); d.dust.rotation.y = Math.PI / 4; }
    // its label, just south of it on the chart
    lxV.set(d.z.at[0], d.y, d.z.at[1] + LX_SEAL_R + 7).project(cam); const L = LX.labels[i].style; L.left = ((lxV.x + 1) / 2) * innerWidth + "px"; L.top = ((1 - lxV.y) / 2) * innerHeight + "px";
  });
  // the chart's own seal and its title, half a second before the cadence lands (the wax strikes on it)
  const s0 = T_.sign - 0.5, showSign = t >= s0 && t < T_.dive + 0.4;
  if (showSign && LX.sign.style.display === "none") { LX.sign.style.display = ""; for (const a of LX.sign.getAnimations({ subtree: true })) { a.currentTime = (t - s0) * 1000; if (LX.frozen != null) a.pause(); } }
  if (!showSign) LX.sign.style.display = "none";
  // the rose: laid point by point while the camera comes down on it
  const r0 = T_.dive + LX_DIVE * 0.55; LX.rose.visible = t >= r0 || (placesAll() && t < CINE_CUT);
  LX.rose.children.forEach((c) => { if (c.userData.i != null) { const u = (t - r0 - 0.5 - c.userData.i * (1.2 / T_.n)) / 0.25; c.visible = u > 0; c.scale.setScalar(u > 0 && u < 1 ? 1 + 0.8 * (1 - u) : 1); } });
  // from the sky the depth buffer is too coarse for what lies a few cm over the ground (a 24 bit one steps by 3 cm at 520 m with the usual
  // near plane of 0.5 m: paths and slabs flicker in lines): the near plane follows the camera's height (a quarter of it; nothing comes closer)
  lxNear(Math.max(LX_NEAR0, cam.position.y * 0.25));
  if (LX.clouds !== (flat > 0.02)) { LX.clouds = flat > 0.02; clouds.forEach((c) => (c.visible = !LX.clouds)); }
}
function lxStep(now) {
  if (!LX.on) return false;
  const T_ = LX.T, t = (LX.t = LX.frozen ?? (now - LX.t0) / 1000);
  if (t > T_.end && LX.frozen == null) { lxEnd(); return false; }
  lxDraw(t);
  lxOnce("open", 0.25, () => cue("lieux-open"));
  // a stamp and a harp note per land, one step higher each (the scale of D: D E F sharp A B, then the octave)
  ZONES.forEach((z, i) => lxOnce("s" + i, LX_RISE + i * T_.step + LX_FALL, () => { cue("lieux-seal"); cue("lieux-note", 2 ** (([0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 5)) / 12)); }));
  lxOnce("close", T_.close, () => cue("lieux-close"));
  lxOnce("sign", T_.sign, () => cue("finale-lock"));
  ZONES.forEach((z, i) => lxOnce("r" + i, T_.dive + LX_DIVE * 0.55 + 0.5 + i * (1.2 / T_.n), () => cue("lieux-note", 2 ** (([0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 5)) / 12), -6)));
  cineDip(t, CINE_CUT, T_.back);
  if (t >= T_.back) cineEnd(LX);
  return true;
}
let LX_NEAR0;
const lxNear = (n) => { if (Math.abs(n - cam.near) > 0.01) { cam.near = n; cam.updateProjectionMatrix(); } };
function lxEnd() { cineEnd(LX); lxNear(LX_NEAR0); LX.on = false; FXSKY.k = 0; LX.el.classList.remove("on"); LX.paper.style.opacity = 0; for (const g of LX.seals) g.visible = false; if (LX.clouds) { LX.clouds = false; clouds.forEach((c) => (c.visible = true)); } roseSync(); }
function lieuxShow(freeze = null) {
  const T_ = lxT(), ms = T_.end * 1000;
  // reduced motion: nothing moves; the rose is there, the notebook says it, the music of the signing plays
  if (REDUCED && freeze == null) { cue("lieux-close"); roseSync(); if (LX.rose) LX.rose.visible = true; return 2000; }
  lxBuild(); Object.assign(LX, { on: true, t0: performance.now(), t: freeze ?? 0, frozen: freeze, done: {}, quiet: 0, T: T_, keys: lxCam(T_) }); lxScreen();
  cineStart(LX); musicDuck(T_.end); if (!FX_SHOWS.includes(lxStep)) FX_SHOWS.push(lxStep); fxRun(); return ms;
}

export function init() {
ROSE_AT = V(0, 0, 188);
LX.cam = (pos, look) => { if (LX.t < CINE_CUT) return; const p = trackAt(LX.keys, LX.t); pos.set(p[0], p[1], p[2]); look.set(p[3], p[4], p[5]); base.set(0, 0, 0); };
lxV = V(0, 0, 0);
LX_NEAR0 = cam.near;
// a key or a click ends it: one cut to black and you are back, the rose laid, nothing more is heard; the queue goes on from there
LX.skip = () => {
  if (LX.frozen != null || LX.t < 0.4 || LX.t >= LX.T.back) return;
  LX.quiet = Infinity; LX.t0 = performance.now() - LX.T.back * 1000; LX.t = LX.T.back; S.tr = 0.8; annCut((LX.T.end - LX.T.back) * 1000);
};
FINALES.places = { name: LX_TITLE, done: placesAll, show: lieuxShow, sync: roseSync };
// test hook lastplace: every land and every place but one counted (not saved), then the last one discovered for real (its seal, then the finale)
whenBuilt(() => {
  roseSync();
  if (HASH.includes("lastplace")) { const stamp = new Date().toISOString(), last = subById.mill ?? SUBS[SUBS.length - 1]; for (const z of ZONES) PROGRESS.zones[z.id] ??= stamp; for (const s of SUBS) PROGRESS.subs[s.id] ??= stamp; PROGRESS.finales = {}; showBanner("sub-first", last, true); }
}, { ms: 600 });
}
