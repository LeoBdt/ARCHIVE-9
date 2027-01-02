import { whenBuilt } from "../engine/slices.js";
import { REDUCED, T, V, rng } from "../engine/boot.js";
import { HASH, S, Vox, add, cam, sh } from "../engine/three-setup.js";
import { mountAt } from "./land.js";
import { keep } from "./castle.js";
import { tipBox } from "./surroundings.js";
import { clouds } from "./sky.js";
import { cue, musicDuck } from "../sound/audio.js";
import { CINE_CUT, FINALES, annCut, cineDip, cineEnd, cineStart, finaleOwed, trackAt } from "../ui/announce-queue.js";
import { PROGRESS, SUBS, ZONES, showBanner, subById } from "./places.js";
import { BN_CROWNW, EMBLEMS, bnDate, bnEmblem, bnLetters, bnWax, strikeStep } from "../ui/banners.js";
import { C_GOLD, FXSKY, FX_SHOWS, fxRun } from "./finale-secrets.js";
import { borrow, calm, clamp01, glows, smooth, through } from "./show-light.js";
import { STUFF, WAY, casting, flock } from "./show-voxels.js";
import { surfAs } from "../engine/surfaces.js";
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
// letters cut in the stone at the four winds, five points high
const WIND = { N: ["#..#", "##.#", "#.##", "#..#", "#..#"], E: ["###", "#..", "##.", "#..", "###"], S: [".##", "#..", ".#.", "..#", "##."], O: [".#.", "#.#", "#.#", "#.#", ".#."] };
function roseBuild() {
  if (LX.rose) return;
  // everything on a grid of an eighth of a metre. Each layer 4 cm over the one below: no two faces share a plane, from near or from the sky
  const g = new T.Group(), E = 0.125, v = new Vox(), row = (V_, y, z0, half, x0, c, glow) => V_.box(x0 - half, y, z0, half * 2, 0.06, E, c, glow);
  const disc = (r, y, c, hole = 0) => { for (let z = -r; z < r - 1e-6; z += E) { const q = Math.abs(z + E / 2), w = Math.round(Math.sqrt(Math.max(0, r * r - q * q)) / E) * E, h = q < hole ? Math.round(Math.sqrt(hole * hole - q * q) / E) * E : 0; if (w <= 0) continue; if (h > 0) { if (w > h) v.box(-w, y, z, w - h, 0.06, E, c).box(h, y, z, w - h, 0.06, E, c); } else v.box(-w, y, z, w * 2, 0.06, E, c); } };
  v.auto = false; const plain = (fn) => surfAs(v, false, fn);
  surfAs(v, "stone", () => disc(ROSE_R + 0.5, 0, "#4a4a56"));
  plain(() => { disc(ROSE_R + 0.25, 0.04, "#d9a53a", ROSE_R + 0.125); disc(ROSE_R + 0.12, 0.04, "#23232d", ROSE_R - 0.5); disc(ROSE_R - 0.5, 0.04, "#d9a53a", ROSE_R - 0.625); });
  surfAs(v, "stone", () => disc(ROSE_R - 0.62, 0.02, "#8f897c")); plain(() => { disc(2, 0.06, "#8f887a", 1.875); disc(1.25, 0.06, "#8f887a", 1.125);
    // the scale round it: sixty-four marks, one in four longer and gold; the winds' names between them
    for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2, r = ROSE_R - 0.2, q = (n) => Math.round(n / (E / 2)) * (E / 2); if (i % 16 < 2 || i % 16 > 14) continue; v.box(q(Math.sin(a) * r) - 0.04, 0.08, q(-Math.cos(a) * r) - 0.04, i % 4 ? 0.07 : 0.13, 0.05, i % 4 ? 0.07 : 0.13, i % 4 ? "#a8a294" : "#f5d76e"); }
    for (const [ch, x, z] of [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["O", -1, 0]]) { const R_ = WIND[ch], e = 0.085, r = ROSE_R - 0.19; R_.forEach((l, j) => [...l].forEach((c, i) => c === "#" && v.box(x * r + (i - l.length / 2) * e, 0.08, z * r + (j - 2.5) * e, e, 0.05, e, "#e8dcae"))); } });
  const base = v.build(false); g.add(base);
  ZONES.forEach((z, i) => {
    // a point: two halves that meet in a ridge, one in the light and one in the shade, edged with gold, a white tip
    const a = (i / ZONES.length) * Math.PI * 2, L = ROSE_R * (i % 2 === 0 ? 0.8 : 0.58), p = new T.Group(), q = new Vox(), n = Math.round(L / E), wide = i % 2 === 0 ? 0.52 : 0.4; q.auto = false; q.surf = false;
    for (let k = 2; k < n; k++) { const u = k / n, w = Math.max(E / 2, Math.round((u < 0.22 ? wide * (0.55 + (u / 0.22) * 0.45) : wide * (1 - (u - 0.22) / 0.78)) / (E / 2)) * (E / 2)), tip = u > 0.8, zz = -(k + 1) * E; row(q, 0.08, zz, w + 0.06, 0, "#e0ad45"); q.box(-w, 0.11, zz, w, 0.06, E, tip ? "#fffaf0" : sh(z.color, 1.18)).box(0, 0.11, zz, w, 0.06, E, tip ? "#cdc6b6" : sh(z.color, 0.62)); }
    p.add(q.build(false)); p.rotation.y = -a; p.userData.i = i; g.add(p);
  });
  // my eye in the middle, in its frame; the slit glows
  const m = new Vox(); m.surf = false; m.auto = false; m.box(-0.62, 0.14, -0.5, 1.24, 0.08, 1, "#e0ad45").box(-0.56, 0.16, -0.44, 1.12, 0.1, 0.88, "#f3efe2").box(-0.44, 0.18, -0.32, 0.88, 0.1, 0.64, "#14141c").box(-0.3, 0.2, -0.07, 0.6, 0.1, 0.14, "#ff4757", true); for (const x of [-0.56, 0.48]) for (const z of [-0.44, 0.36]) m.box(x, 0.19, z, 0.08, 0.09, 0.08, "#8d8d98"); g.add(m.build(false));
  g.traverse(through);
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
// a land's seal, 34 m across: wax poured in a round that is never quite one, its rim raised, the land's emblem standing out of it. On a grid of 1 m
const WAX = { "#": "#ff8f8a", "+": "#ffd48a", "-": "#6e1220" };
function sealCells(z, n) {
  const out = [], R = LX_SEAL_R, rows = EMBLEMS[z.id] ?? EMBLEMS.diamond, edge = (a) => R - 0.6 + Math.sin(a * 3 + n * 2) * 0.7 + Math.sin(a * 7 + n) * 0.5;
  for (let x = -18; x <= 18; x++) for (let y = -18; y <= 18; y++) { const r = Math.hypot(x, y), lim = edge(Math.atan2(y, x)); if (r > lim) continue;
    const e = rows[Math.floor((y + 12) / 2)]?.[Math.floor((x + 12) / 2)], rim = r > lim - 3; if (e && WAX[e] && x >= -12 && x < 12 && y >= -12) out.push([x, e === "-" ? 1 : 2, y, WAX[e], STUFF.wax]); else out.push([x, rim ? (r > lim - 1 ? 0 : 2) : 0, y, rim ? (r > lim - 1 ? "#8f1424" : "#d12a3d") : r > lim - 4.2 ? "#8a1322" : "#b51e30", STUFF.wax]); }
  return out;
}
function lxSeal(z, n) {
  const c = casting(sealCells(z, n), 1), g = new T.Group(); c.u.uSweep.value = 0; g.add(c.m);
  // it hovers over what stands there (trees, roofs; the keep for the castle's), where the land writes its name on the map
  const [x, zz] = z.at; g.userData = { z, c, y: z.id === "castle" ? keep.h + 14 : Math.max(0, mountAt(x, zz)) + 16 }; g.position.set(x, g.userData.y, zz); g.visible = false; return add(g);
}
// what the stamps raise (a ring of dust, drops of wax, sparks) and the road drawn from one seal to the next, in red dashes as on a chart. Told in advance
function lxFlock() {
  const T_ = lxT(), F = flock(ZONES.length * 150 + 420), r = rng(2718), cream = new T.Color("#e8d6a8"), wax = new T.Color("#c22236"), ink = new T.Color("#a01626"), gold = new T.Color("#ffc24a");
  LX.seals.forEach((g, i) => {
    const at = LX_RISE + i * T_.step + LX_FALL, { x, z } = g.position, y = g.userData.y;
    for (let k = 0; k < 84; k++) { const a = (k / 84) * 6.2832 + r() * 0.1, v = 46 + r() * 34; F.put(x + Math.cos(a) * 13, y - 1, z + Math.sin(a) * 13, Math.cos(a) * v, 6 + r() * 10, Math.sin(a) * v, cream, { at, life: 0.8 + r() * 0.7, size: 2.2 + r() * 2.4, drag: 2.6, way: WAY.dust, seed: r() }); }
    for (let k = 0; k < 26; k++) { const a = r() * 6.2832, v = 22 + r() * 34; F.put(x, y + 2, z, Math.cos(a) * v, 20 + r() * 26, Math.sin(a) * v, wax, { at, life: 0.9 + r() * 0.5, size: 1.5, drag: 0.8, fall: 60, way: WAY.dust, seed: r() }); }
    for (let k = 0; k < 40; k++) { const a = r() * 6.2832, v = 40 + r() * 50; F.put(x, y + 3, z, Math.cos(a) * v, 26 + r() * 30, Math.sin(a) * v, gold, { at: k % 2 ? at : T_.sign + 0.05, life: 0.8 + r() * 0.5, size: 1.3, drag: 2, fall: 20, seed: r() }); }
    // a little arc, never a straight rule
    const next = LX.seals[i + 1]; if (!next) return; const p = g.position, q = next.position, dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz), n = Math.floor((len - 2 * LX_SEAL_R - 6) / 7), bow = (i % 2 ? 1 : -1) * Math.min(18, len * 0.14);
    for (let k = 0; k < n; k++) { const u = (LX_SEAL_R + 5 + k * 7) / len, b = Math.sin(u * Math.PI) * bow, t0 = at + 0.1 + (k / n) * T_.step; for (const [e, f] of [[0, 0], [dx / len, dz / len]]) F.put(p.x + dx * u - (dz / len) * b + e * 1.9, Math.max(p.y, q.y) + 1, p.z + dz * u + (dx / len) * b + f * 1.9, 0, 0, 0, ink, { at: t0, life: T_.dive + 0.3 - t0, size: 2.3, way: WAY.stay }); }
  });
  // the rose: a puff of dust under each point as it is laid
  ZONES.forEach((z, i) => { const a = (i / ZONES.length) * Math.PI * 2, at = T_.dive + LX_DIVE * 0.55 + 0.5 + i * (1.2 / T_.n), c = new T.Color(z.color); for (let k = 0; k < 14; k++) { const w = r() * 6.2832, v = 1 + r() * 2.2, m = ROSE_R * (0.25 + 0.5 * r()); F.put(ROSE_AT.x + Math.sin(a) * m, ROSE_AT.y + 0.15, ROSE_AT.z - Math.cos(a) * m, Math.cos(w) * v, 0.8 + r() * 2.2, Math.sin(w) * v, k % 3 ? gold : c, { at, life: 0.6 + r() * 0.5, size: 0.085, drag: 1.5, fall: 5, seed: r() }); } });
  return F;
}
function lxBuild() {
  roseBuild(); if (LX.el) return;
  LX.seals = ZONES.map(lxSeal); LX.flock = lxFlock(); LX.glow = glows(ZONES.length + 1);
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
let lxW;
// where a label goes round its seal: [across, down]; 1 touches it on that side, the other slides along. Chosen once, then kept while the camera drifts
const LX_SIDES = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, 1], [-0.7, 1], [0.7, -1], [-0.7, -1], [1, 0.7], [-1, 0.7], [1, -0.7], [-1, -0.7]];
function lxPlace(i, L, x, y, r, placed) {
  const w = (L.w ??= L.offsetWidth), h = (L.h ??= L.offsetHeight), box = ([a, b]) => { const cx = x + a * (w / 2 + (Math.abs(a) === 1 ? r : 0)), cy = y + b * (h / 2 + (Math.abs(b) === 1 ? r : 0)); return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]; }, top = innerHeight * 0.09 + 52, low = innerHeight * 0.91 - 24;
  const hits = (q) => (q[1] < top || q[3] > low ? 1 : 0) + placed.filter((p) => p && q[0] < p[2] + 4 && q[2] > p[0] - 4 && q[1] < p[3] + 4 && q[3] > p[1] - 4).length + LX.seals.filter((g, j) => { if (j === i) return false; lxW.copy(g.position).project(cam); const sx = ((lxW.x + 1) / 2) * innerWidth, sy = ((1 - lxW.y) / 2) * innerHeight; return sx > q[0] - r && sx < q[2] + r && sy > q[1] - r && sy < q[3] + r; }).length * 0.6;
  L.side ??= LX_SIDES.reduce((best, s) => { const n = hits(box(s)); return n < best[0] ? [n, s] : best; }, [99, LX_SIDES[0]])[1];
  const q = box(L.side); L.style.left = Math.round(q[0]) + "px"; L.style.top = Math.round(q[1]) + "px"; return q;
}
export function lxDraw(t) {
  const T_ = LX.T, flat = smooth((t - LX_RISE * 0.55) / (LX_RISE * 0.45)) * (1 - smooth((t - T_.dive) / 0.5));
  // the light turns to paper while the camera lies flat, and comes back for the dive
  LX.el.style.setProperty("--k", flat.toFixed(3)); LX.paper.style.opacity = (flat * 0.85).toFixed(3); LX.el.classList.toggle("on", t > 0.1 && t < T_.end);
  Object.assign(FXSKY, { k: smooth(t / 1.2) * (1 - smooth((t - T_.back + 0.2) / 0.4)), phase: "noon", haze: LX_HAZE, stars: 0 });
  const placed = [];
  LX.seals.forEach((g, i) => {
    const at = LX_RISE + i * T_.step, u = (t - at) / LX_FALL, d = g.userData, gone = smooth((t - T_.dive) / 0.4);
    g.visible = u > 0 && gone < 1; LX.labels[i].classList.toggle("on", u >= 1 && t < T_.dive); if (!g.visible) return;
    // it falls from 240 m up, lands flat and wide, then takes its shape; all of them jump once when the chart is signed
    const k = Math.min(1, u), land = clamp01((u - 1) / 0.6), hop = Math.max(0, 1 - Math.abs(t - T_.sign - 0.08) / 0.16);
    g.position.y = d.y + 240 * (1 - k * k) + hop * 6; g.scale.set((1 + 0.25 * (1 - land)) * (1 - gone), 0.4 + 0.6 * land, (1 + 0.25 * (1 - land)) * (1 - gone));
    LX.glow.set(i, d.z.at[0], d.y + 4, d.z.at[1], 62, C_GOLD, calm() ? 0 : Math.exp(-Math.max(0, u - 1) * 1.6) * (u >= 1 ? 0.55 : 0) + hop * 0.35); d.c.u.uLit.value = 1 + (calm() ? 0 : Math.exp(-Math.max(0, u - 1) * 1.2) * 0.9);
    // its label on the chart: just south of it, or on the first free side if another one is there already
    lxV.set(d.z.at[0], d.y, d.z.at[1]).project(cam); const L = LX.labels[i], x = ((lxV.x + 1) / 2) * innerWidth, y = ((1 - lxV.y) / 2) * innerHeight, r = (LX_SEAL_R / (cam.position.y - d.y)) * innerHeight * 1.072; placed.push(lxPlace(i, L, x, y, r + 6, placed));
  });
  LX.flock.at(t, t < T_.end);
  // the chart's own seal and its title, half a second before the cadence lands (the wax strikes on it)
  const s0 = T_.sign - 0.5, showSign = t >= s0 && t < T_.dive + 0.4;
  if (showSign && LX.sign.style.display === "none") { LX.sign.style.display = ""; for (const a of LX.sign.getAnimations({ subtree: true })) { a.currentTime = (t - s0) * 1000; if (LX.frozen != null) a.pause(); } }
  if (!showSign) LX.sign.style.display = "none";
  // the rose: laid point by point while the camera comes down on it
  const r0 = T_.dive + LX_DIVE * 0.55; LX.rose.visible = t >= r0 || (placesAll() && t < CINE_CUT);
  const rk = LX.rose.visible && t >= r0 ? smooth((t - r0) / 0.8) * (1 - smooth((t - T_.back + 0.3) / 0.3)) : 0; LX.glow.m.visible = t < T_.end; LX.glow.set(LX.seals.length, ROSE_AT.x, ROSE_AT.y + 0.4, ROSE_AT.z, 9, C_GOLD, rk * 0.07); LX.glow.done(); LX.light?.set(0, ROSE_AT.x, ROSE_AT.y + 3.2, ROSE_AT.z, C_GOLD, rk * 9, 16);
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
function lxEnd() { cineEnd(LX); lxNear(LX_NEAR0); LX.on = false; FXSKY.k = 0; LX.el.classList.remove("on"); LX.paper.style.opacity = 0; LX.flock.at(-1, false); LX.glow.m.visible = false; LX.light?.back(); LX.light = null; for (const g of LX.seals) g.visible = false; if (LX.clouds) { LX.clouds = false; clouds.forEach((c) => (c.visible = true)); } roseSync(); }
function lieuxShow(freeze = null) {
  const T_ = lxT(), ms = T_.end * 1000;
  // reduced motion: nothing moves; the rose is there, the notebook says it, the music of the signing plays
  if (REDUCED && freeze == null) { cue("lieux-close"); roseSync(); if (LX.rose) LX.rose.visible = true; return 2000; }
  lxBuild(); Object.assign(LX, { on: true, t0: performance.now(), t: freeze ?? 0, frozen: freeze, done: {}, quiet: 0, T: T_, keys: lxCam(T_) }); lxScreen(); LX.light ??= borrow(1);
  cineStart(LX); musicDuck(T_.end); if (!FX_SHOWS.includes(lxStep)) FX_SHOWS.push(lxStep); fxRun(); return ms;
}

export function init() {
ROSE_AT = V(0, 0, 188);
LX.cam = (pos, look) => { if (LX.t < CINE_CUT) return; const p = trackAt(LX.keys, LX.t); pos.set(p[0], p[1], p[2]); look.set(p[3], p[4], p[5]); base.set(0, 0, 0); };
lxV = V(0, 0, 0);
lxW = V(0, 0, 0);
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
