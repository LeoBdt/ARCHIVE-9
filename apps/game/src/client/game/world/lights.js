import { SEW } from "./sewers-hook.js";
import { $, REDUCED, T, V } from "../engine/boot.js";
import { PLAN, inCellar } from "./archive-plan.js";
import { STEPS } from "../data/server-data.js";
import { HANDS, LAMPS, S, SPILL, SPILLS, add, cam, col, gel, hemi, hv, nearSolids, pixTex, scene, simT, sun } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { CRYPT, groundAt, lanterns, underCrypt } from "./land.js";
import { buildings, stations } from "./buildings.js";
import { atelier, fires, pass, spells, torches, treasury } from "./castle.js";
import { nightOnly } from "./surroundings.js";
import { GY } from "./graveyard.js";
import { CRYPT_LIGHTS } from "./chronicles-crypt.js";
import { player, visitors } from "../actors/people.js";
import { sparks } from "../data/flows.js";
import { applySky, clouds, dome, motes, skyCur, sunDisc, set_applySky } from "./sky.js";
import { OPT, drawOpts, optTab, saveOpt } from "../ui/options.js";
import { locate, resolve } from "./places.js";
import { camTarget, puffs, wantLook } from "../engine/loop.js";
import { FALL_U } from "./weather-fall.js";
import { html } from "../../ui/html.ts";

/* ---------- light: what each place does to it (one table), and the lamps, shared out between everything that burns ---------- */
// THE TABLE. id: a sub-zone or a zone of 75-places.js, or the kind of a building (every channel's house is "salon").
//   col: the place's colour · dose 0..1: how much of it the daylight, the fog and the lamps take · int: strength (1 = the hour's own light)
//   warm -1..1: colder or warmer · haze: how near the fog comes (1 = the hour's own) · min: underground, the light never falls under this (strength of the sky light)
// Options, « Lumières » tunes col, dose, int and warm of each line; « Copier les réglages » gives them back as text to paste here.
export const LUM = {
  castle: { name: "Le château", col: "#ffe6c0", dose: 0.12, int: 1, warm: 0 },
  town: { name: "Le bourg des salons", col: "#ffd9a8", dose: 0.15, int: 1, warm: 0.05 },
  foothills: { name: "Les contreforts", col: "#c8dcff", dose: 0.3, int: 1.3, warm: 0 },
  "rust-woods": { name: "Les bois roux", col: "#ffb070", dose: 0.3, int: 1, warm: 0.1 },
  "pine-woods": { name: "La pinède noire", col: "#7fb0d8", dose: 0.4, int: 1.15, warm: -0.1, haze: 0.75 },
  "cherry-woods": { name: "Le bois des cerisiers", col: "#ffb8d0", dose: 0.35, int: 1, warm: 0.1 },
  orchards: { name: "Les vergers", col: "#fff0a8", dose: 0.25, int: 1, warm: 0.05 },
  meadows: { name: "Les prés du Royaume", col: "#ffffff", dose: 0, int: 1, warm: 0 },
  // outdoors
  well: { name: "Le puits", col: "#8fe0ff", dose: 0.2, int: 1, warm: 0 },
  "voice-tents": { name: "Les tentes des vocaux", col: "#ffb87a", dose: 0.25, int: 1, warm: 0.1 },
  drawbridge: { name: "Le pont-levis", col: "#ffc890", dose: 0.2, int: 1, warm: 0 },
  graveyard: { name: "Le cimetière des fragments", col: "#7dff9a", dose: 0.55, int: 0.95, warm: 0, haze: 0.45 },
  waterfall: { name: "La cascade", col: "#8fd4ff", dose: 0.4, int: 1.05, warm: -0.1, haze: 0.8 },
  lake: { name: "Le lac", col: "#a8dcff", dose: 0.3, int: 1.05, warm: 0 },
  "willow-islet": { name: "L'îlot du saule", col: "#a8f0b0", dose: 0.35, int: 1, warm: 0 },
  "stone-circle": { name: "Le cercle de pierres", col: "#7fe0ff", dose: 0.35, int: 1, warm: -0.1, haze: 0.8 },
  mill: { name: "Le moulin", col: "#ffe08a", dose: 0.25, int: 1, warm: 0.1 },
  farm: { name: "La ferme", col: "#ffe08a", dose: 0.3, int: 1, warm: 0.1 },
  watchtower: { name: "La tour du guet", col: "#ffb070", dose: 0.25, int: 1, warm: 0 },
  "south-pass": { name: "Le col du Sud", col: "#ffd0a0", dose: 0.2, int: 1, warm: 0 },
  belvedere: { name: "Le belvédère", col: "#d8e8ff", dose: 0.2, int: 1.1, warm: 0 },
  // underground
  cave: { name: "La grotte", col: "#7fd8ff", dose: 0.6, int: 1, warm: 0, min: 1.1 },
  sewers: { name: "Les égouts", col: "#b8e04a", dose: 0.6, int: 0.9, warm: 0, haze: 0.5, min: 1.1 },
  crypt: { name: "La crypte", col: "#7fa8ff", dose: 0.6, int: 1, warm: 0, min: 1.1 },
  // rooms
  keep: { name: "Le donjon", col: "#ff9a4a", dose: 0.35, int: 1.15, warm: 0.05 },
  tri: { name: "Le Tri", col: "#ffe2c0", dose: 0.25, int: 1.15, warm: 0 },
  waiting: { name: "La salle d'attente", col: "#ffcf8a", dose: 0.3, int: 1.15, warm: 0 },
  atelier: { name: "L'atelier", col: "#ffb070", dose: 0.35, int: 1.15, warm: 0 },
  archives: { name: "Les archives", col: "#ffc070", dose: 0.45, int: 1.25, warm: 0.1 },
  shop: { name: "Boutique du bourg", col: "#ffc890", dose: 0.3, int: 1.15, warm: 0.05 },
  treasury: { name: "La salle des machines", col: "#ff9a5a", dose: 0.4, int: 1.15, warm: 0 },
  printery: { name: "L'imprimerie", col: "#dfe8ff", dose: 0.3, int: 1.15, warm: 0 },
  spells: { name: "La tour des sorts", col: "#b48aff", dose: 0.55, int: 1.15, warm: 0 },
  chronicles: { name: "La maison des chroniques", col: "#ffd890", dose: 0.35, int: 1.15, warm: 0.05 },
  salon: { name: "Les maisons des salons", col: "#ffd09a", dose: 0.25, int: 1.15, warm: 0.05 },
};
export let LUM0;
export const LUM_KEYS = ["col", "dose", "int", "warm"];

// THE LAMPS OF A PLACE: p, col, i (candela), d (reach in metres), place (its line above colours and dims it), b (the building it burns in),
// on: "lamp" (at night), "always", or a function 0..1. Every light stands on something you see burn.
export const SRC = [], src = (p, col, i, d, place, on = "lamp", b = null) => { const s = { p, col: new T.Color(col), i, d, place, on, b, fl: 0 }; SRC.push(s); return s; };
const inB = (p) => buildings.find((b) => p.x > b.x0 && p.x < b.x0 + b.w && p.z > b.z0 && p.z < b.z0 + b.d && p.y > -1) ?? null; // the orb
let FORGE; // the falling water

// THE LPOOL. A light in three.js costs every lit pixel, wherever it is, and changing their number recompiles every material: there is a fixed
// number of real ones, given to what burns nearest to you. Under them, every lamp post keeps a pool of light painted on the ground, which costs
// one mesh for all of them: far away it is all there is, near you the real light takes over.
// 12 = the lamp posts within 25 m in the densest street (6), the rooms seen through their glass, your lantern; the first rig had 17.
const LPOOL_N = 12;
export let LPOOL;
export let HAND; // yours: always LPOOL[0]
export let L_;
const DARK = new Set(["cave", "sewers", "crypt", "cellar"]); // no window, no sky: the lantern burns there by day too
const srcOn = (s) => (s.on === "lamp" ? L_.lamp : s.on === "always" ? 1 : s.on());
export function lampPick() {
  const at = S.st ? wantLook : camTarget, here = S.st?.b ?? S.room, night = S.isNight, list = [];
  for (const v of visitors) if (!L_.others.has(v)) L_.others.set(v, { p: new T.Vector3(), col: HAND.col, i: HAND.i, d: 12, on: "lamp", b: null, fl: 0, who: v });
  for (const [v, s] of L_.others) if (!visitors.includes(v)) L_.others.delete(v); else s.p.copy(v.position).y += 1.7;
  for (const s of [...SRC, ...L_.others.values()]) {
    if (srcOn(s) < 0.02) continue;
    let d = s.p.distanceTo(at);
    if (s.b) { if (s.b === here) d *= 0.2; else if (!night || !(s.b.litN > 0) || (!s.room && here)) continue; else d = d * 1.6 + 6; } else if (here) d = d * 1.5 + 12;
    if (s.place === "crypt" ? at.y > -1 : at.y < CRYPT.top && underCrypt(at.x, at.z)) continue;
    if (PLAN.cellar && (s.place === "cellar") !== (at.y < -1 && inCellar(at.x, at.z))) continue; // a floor of stone in between
    // what burns already keeps its light unless something is clearly nearer: no lamp goes on and off as you walk
    if (d < 75) list.push([d * (LPOOL.some((l) => l.userData.s === s) ? 0.8 : 1), s]);
  }
  const near = list.sort((a, b) => a[0] - b[0]).slice(0, LPOOL_N - 1).map((x) => x[1]);
  for (const l of LPOOL.slice(1)) l.userData.off = !near.includes(l.userData.s);
  for (const s of near) if (!LPOOL.some((l) => l.userData.s === s)) { const l = LPOOL.slice(1).find((x) => !x.userData.prem && (!x.userData.s || (x.userData.off && x.userData.k < 0.03))); if (l) Object.assign(l.userData, { s, k: 0, off: false }); }
}
let LC;
let LW;
// a colour at the brightness of white, so that a tint never darkens; warmth moves red and blue apart
const tintOf = (col, dose, warm, out) => { out.set(col); const y = Math.max(0.12, 0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b); out.multiplyScalar(1 / y); out.setRGB(1 + (out.r - 1) * dose, 1 + (out.g - 1) * dose, 1 + (out.b - 1) * dose); out.r *= 1 + 0.4 * warm; out.b *= 1 - 0.4 * warm; return out; };
// which line of the table holds: the room at once (its walls are the border), outdoors the place with the margin of 75-places.js
function lumPlace() {
  if (L_.force) return L_.force;
  const b = S.st ? S.st.b : S.room; if (b && LUM[b.kind] && b.kind !== "crypt") return b.kind;
  const own = !S.st && !S.follow && !S.tp, w = own ? resolve(player.position) : locate(S.st ? wantLook : camTarget);
  return w.sub && !w.sub.b && LUM[w.sub.id] ? w.sub.id : LUM[w.zone.id] ? w.zone.id : "meadows";
}
const aim = (id) => { const p = LUM[id]; return { c: tintOf(p.col, p.dose, p.warm, new T.Color()), int: p.int, haze: p.haze ?? 1, min: p.min ?? 0, hem: p.hem ?? 1 }; };
// For the weather (61-weather.js): dims (k) and tints everything the sky lights, over the hour and the place. globalLight() gives it back.
export function globalLight(k = 1, tint = "#ffffff", dose = 0) { L_.ext.k = k; tintOf(tint, dose, 0, L_.ext.tint); }
// the hour's look goes on first (60-sky.js, the weather over it), the place over that
let _applySky62;
export function lightApply(c = L_.cur, fogged = true) {
  c ??= L_.cur ??= aim(L_.place ?? "meadows"); // asked for before the first tick (the map photo at load)
  const B = L_.base, X = L_.ext;
  hemi.color.copy(B.hemiC).multiply(c.c).multiply(X.tint); hemi.groundColor.copy(B.hemiG).multiply(c.c).multiply(X.tint); hemi.intensity = Math.max(B.hemiI * c.int * c.hem * X.k, c.min);
  // the sun keeps its own colour more than the shade does: half the place's tint
  sun.color.copy(B.sunC).multiply(LC.setRGB(1, 1, 1).lerp(c.c, 0.5)).multiply(X.tint); sun.intensity = B.sunI * c.int * X.k;
  if (fogged && scene.fog) { scene.fog.color.copy(B.fog).multiply(c.c).multiply(X.tint).multiplyScalar(X.k); scene.fog.near = B.fogN * c.haze; scene.fog.far = B.fogF * (0.5 + 0.5 * c.haze); }
}
const PLACE_S = 0.7, CUT_S = 0.12; // a place's light comes in 0.7 s (6 m at a walk = the margin of a zone); when the camera cuts, in a tenth of a second: still no pop, never the old room's light on the new one
export function lightTick(dt) {
  if ((L_.acc += dt) >= 0.1) { L_.acc = 0; L_.place = lumPlace(); if (L_.place !== L_.was) { L_.was = L_.place; L_.settle = 3; lampPick(); lumHere?.(); } }
  const to = aim(L_.place ?? "meadows"); if (!L_.cur) L_.cur = to;
  if (cam.position.distanceToSquared(L_.cam) > 36) L_.quick = 0.5; L_.cam.copy(cam.position); L_.quick -= dt;
  const k = 1 - Math.exp(-dt * 3 / (L_.quick > 0 ? CUT_S * 3 : PLACE_S)), c = L_.cur;
  c.c.lerp(to.c, k); for (const n of ["int", "haze", "min", "hem"]) c[n] += (to[n] - c[n]) * k;
  lightApply();
  // your lantern: at night, or where no sky comes; low in a room that has its own lamps. The light hangs an arm's length from you on the lantern's side, a little high: it lights you too and does not burn your own sleeve
  const inRoom = S.room && !DARK.has(L_.place), want = !player.visible || S.intro ? 0 : Math.max(L_.lamp * (inRoom ? 0.25 : 1), DARK.has(L_.place) ? 1 : 0);
  HAND.k += (want - HAND.k) * (1 - Math.exp(-dt * 5));
  const y = player.rotation.y, side = 1.2 * Math.sign(player.userData.limbs?.[3].position.x ?? 1); HAND.p.set(player.position.x + Math.sin(y) * 0.5 + Math.cos(y) * side, player.position.y + 2.2, player.position.z + Math.cos(y) * 0.5 - Math.sin(y) * side);
  HANDS.color.setScalar(0.3 + 0.7 * Math.max(HAND.k, L_.lamp)); LAMPS.color.setScalar(0.38 + 0.62 * L_.lamp);
  { const l = LPOOL[0]; l.position.copy(HAND.p); l.color.copy(HAND.col); l.distance = HAND.d; l.decay = 1; l.intensity = HAND.i * HAND.k * (REDUCED ? 1 : 1 + Math.sin(simT * 9) * 0.03); }
  { const q = atelier.benches[STEPS.indexOf(pass.step)]?.lamp.position; if (q) { LV.set(q.x, q.y + 1.1, q.z * 0.72); FORGE.p.lerp(LV, 1 - Math.exp(-dt * 4)); } }
  motes.visible = !(S.room && S.isNight); // no firefly in a house
  for (const l of LPOOL.slice(1)) {
    const u = l.userData, s = u.s; if (!s) continue;
    u.k += ((u.off ? 0 : 1) - u.k) * (1 - Math.exp(-dt * 7)); if (u.off && u.k < 0.02) { u.s = null; l.intensity = 0; continue; }
    if (s.who) s.p.set(s.who.position.x, s.who.position.y + 1.7, s.who.position.z);
    l.position.copy(s.p); l.distance = s.d; l.color.copy(s.col); const P = LUM[s.place]; if (P) l.color.multiply(tintOf(P.col, P.dose * 0.5, P.warm, LW));
    const fl = s.fl && !REDUCED ? 1 - 0.14 * s.fl * (0.5 + 0.5 * Math.sin(simT * 7.3 + s.p.x) * Math.sin(simT * 11.7 + s.p.z)) : 1;
    l.intensity = s.i * (s.room && s.b !== S.room ? 0.6 : 1) * srcOn(s) * u.k * (P?.int ?? 1) * fl;
  }
  groundTick();
}

/* ---------- light on the ground: a half-metre grid of tiles laid on what is really there ---------- */
const CELL = 0.5, GEL_Y = 0.13; // over the paving and the door steps (0.12)
// how high light lands at a point: the ground or a low thing on it. null: a hole, water, a wall, or inside a building
function litFloor(x, z) {
  let y = groundAt(x, z); if (y < -0.4 || underCrypt(x, z)) return null;
  for (const b of buildings) if (b.kind !== "crypt" && x > b.x0 && x < b.x0 + b.w && z > b.z0 && z < b.z0 + b.d) return null;
  for (const q of nearSolids(x, z)) if (x > q[0] && x < q[3] && z > q[2] && z < q[5] && q[1] < 2) { if (q[4] > y + 0.45) return null; y = Math.max(y, q[4]); }
  return y;
}
// tiles: Map key → [x, z, y, strength]; where two patches meet the stronger one counts, light never adds up
const tile = (M, x, z, y, k) => { const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = i * 8192 + j, o = M.get(key); if (!o || o[3] < k) M.set(key, [i * CELL, j * CELL, y, k]); };
function tiles(list, mat, tint) {
  const p = [], c = [], n = []; col.set(tint);
  for (const [x, z, y, k] of list) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { p.push(x + a * CELL, y + GEL_Y, z + b * CELL); c.push(col.r * k, col.g * k, col.b * k); n.push(0, 1, 0); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(n, 3));
  const m = new T.Mesh(g, mat); m.renderOrder = 2; m.raycast = () => { /* the pointer goes through */ }; m.userData.key = "spill"; return add(m);
}
// lamp posts: a round pool each, that stops at walls; it gives way to the real light when that one stands here
let PMAT;
const POOLR = 5;
let posts;
let pools;
// a soft square glow around every flame that stands outdoors, and around the lanterns people hold
export let haloTex;
const mkHalos = (n, size) => { const a = new T.BufferAttribute(new Float32Array(n * 3).fill(-999), 3), m = add(new T.Points(new T.BufferGeometry().setAttribute("position", a), new T.PointsMaterial({ map: haloTex, color: "#ffb45a", size, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }))); m.frustumCulled = false; m.renderOrder = 3; m.raycast = () => { /* the pointer goes through */ }; return { m, a }; };
export let haloSrc;
let haloAt;
export let halos;
const HANDS_N = 32;
let handHalos; // 32 players in sight at once; past that a lantern still burns, without its glow
function groundTick() {
  PMAT.color.setScalar(L_.lamp); PMAT.visible = halos.m.visible = L_.lamp > 0.02; halos.m.material.opacity = 0.9 * L_.lamp;
  const hk = Math.max(L_.lamp, HAND.k) * (S.room ? 0 : 1); handHalos.m.visible = hk > 0.02; handHalos.m.material.opacity = 0.9 * hk;
  // near you the real lamp does the work: its painted pool falls to a quarter
  if (pools) for (const s of posts) { const l = LPOOL.find((q) => q.userData.s === s), g = 1 - 0.75 * (l?.userData.k ?? 0); if (Math.abs(g - s.g) < 0.02) continue; s.g = g; const a = pools.geometry.attributes.color; for (let i = 0; i < s.full.length; i++) a.array[s.at + i] = s.full[i] * g; a.addUpdateRange(s.at, s.full.length); a.needsUpdate = true; }
  if (!handHalos.m.visible) return; let n = 0;
  for (const p of [player, ...visitors]) { const h = p.userData.limbs?.[3]; if (!h || !p.visible || n >= HANDS_N) continue; h.localToWorld(LV.set(0, -1.03, 0)); handHalos.a.setXYZ(n++, LV.x, LV.y, LV.z); }
  for (; n < HANDS_N; n++) handHalos.a.setY(n, -999); handHalos.a.needsUpdate = true;
}
let LV;

/* ---------- the map's photo: only what stands there (80-map.js) ---------- */
// away with the fog, the sky, the fireflies, the rain, smoke, sparks, halos, red diamonds, people (the map has its own marks for them);
// and the light is the hour's, not the one of the place you open the map from
export function mapClean() {
  const U = FALL_U, wet = [U.uWet.value, U.uShade.value, U.uGrey.value]; // the photo is of the land, not of its weather: dry, without cloud shadows
  const fog = scene.fog, off = [], hide = (o) => { if (o.visible) { o.visible = false; off.push(o); } };
  [player, ...visitors, ...clouds, dome, sunDisc, ...puffs, ...sparks, ...nightOnly, ...stations.map((s) => s.marker)].forEach(hide);
  scene.traverse((o) => { if (o.isPoints || o.isSprite || o.isLineSegments) hide(o); });
  const was = LPOOL[0].intensity; LPOOL[0].intensity = 0; scene.fog = null; lightApply(aim("meadows"), false);
  U.uWet.value = U.uShade.value = U.uGrey.value = 0;
  return () => { [U.uWet.value, U.uShade.value, U.uGrey.value] = wet; off.forEach((o) => (o.visible = true)); LPOOL[0].intensity = was; scene.fog = fog; lightApply(); };
}

/* ---------- Options, « Lumières » ---------- */
const LUM_UI = { open: null };
export const LUM_SL = [["dose", "Force", 0, 100, (v) => `${Math.round(v * 100)} %`], ["int", "Intensité", 0, 200, (v) => `${Math.round(v * 100)} %`], ["warm", "Chaleur", -100, 100, (v) => (v > 0 ? "+" : "") + Math.round(v * 100)]];
export const lumChanged = (id) => LUM_KEYS.some((k) => LUM[id][k] !== LUM0[id][k]);
export function lumOpts() {
  const here = L_.force ?? L_.place, open = (LUM_UI.open ??= here);
  const row = (id) => { const p = LUM[id]; return html`<div class="lu${id === open ? " on" : ""}"><button data-lum="${id}" aria-expanded="${String(id === open)}"><i data-css="background:${p.col}"></i>${p.name}${lumChanged(id) ? html`<em>modifié</em>` : ""}${id === here ? html`<b>ici</b>` : ""}</button>${id === open ? html`<div class="mx"><label>Couleur</label><input type="color" value="${p.col}"><b>${p.col}</b>${LUM_SL.map(([k, l, a, z, f]) => html`<label>${l}</label><input type="range" class="lus" min="${a}" max="${z}" step="5" value="${Math.round(p[k] * 100)}" data-l="${k}"><b>${f(p[k])}</b>`)}</div><div class="row"><button id="lutry" aria-pressed="${String(L_.force === id)}">Essayer là où je suis</button><button id="lureset">Valeurs d'origine</button></div>` : ""}</div>`; };
  return html`<h3>Lumière de chaque lieu</h3><div class="lum">${Object.keys(LUM).map(row)}</div><div class="row act"><button id="luall">Tout remettre d'origine</button><button id="lucopy">Copier les réglages</button></div>`;
}
export function lumSave() { OPT.lum = {}; for (const id in LUM) if (lumChanged(id)) OPT.lum[id] = Object.fromEntries(LUM_KEYS.map((k) => [k, LUM[id][k]])); saveOpt(); }
export function lumWire(el) {
  const id = LUM_UI.open, p = LUM[id], redraw = () => { const y = el.scrollTop; lumSave(); drawOpts(); el.scrollTop = y; };
  el.querySelectorAll("[data-lum]").forEach((x) => (x.onclick = () => { LUM_UI.open = x.dataset.lum === id ? "" : x.dataset.lum; L_.force = null; snd("metalClick", null, 0.4); redraw(); }));
  el.querySelectorAll(".lus").forEach((x) => (x.oninput = () => { const s = LUM_SL.find((q) => q[0] === x.dataset.l); p[s[0]] = +x.value / 100; x.nextElementSibling.textContent = s[4](p[s[0]]); lumSave(); }));
  const c = el.querySelector("input[type=color]"); if (c) c.oninput = () => { p.col = c.value; c.nextElementSibling.textContent = c.value; lumSave(); };
  if ($("#lutry")) $("#lutry").onclick = () => { L_.force = L_.force === id ? null : id; redraw(); };
  if ($("#lureset")) $("#lureset").onclick = () => { Object.assign(p, LUM0[id]); redraw(); };
  $("#luall").onclick = () => { for (const k in LUM) Object.assign(LUM[k], LUM0[k]); redraw(); };
  // what was changed, or the whole table when nothing was
  $("#lucopy").onclick = (e) => { const b = e.currentTarget, ids = Object.keys(LUM).filter(lumChanged), t = JSON.stringify(Object.fromEntries((ids.length ? ids : Object.keys(LUM)).map((k) => [k, Object.fromEntries(LUM_KEYS.map((q) => [q, LUM[k][q]]))]))); (navigator.clipboard?.writeText(t) ?? Promise.reject()).then(() => (b.textContent = "Copié"), () => prompt("Réglages", t)); };
}
const lumHere = () => { if (optTab === "lum" && $("#opts").style.display === "block" && !$("#opts").contains(document.activeElement)) drawOpts(); };

export function init() {
LUM0 = JSON.parse(JSON.stringify(LUM));
for (const id in OPT.lum ??= {}) if (LUM[id]) Object.assign(LUM[id], OPT.lum[id]);
// Strengths: a lamp post (2.9 m up) gives the ground at its foot about what the noon sun gives, a tenth of it 6 m away
for (const p of lanterns) src(p, "#ffb45a", 24, 15, null).post = true;
for (const p of torches) if (!lanterns.some((l) => l.distanceTo(p) < 1) && !inB(p)) src(p, "#ff9b3d", 34, 20, null);
for (const f of fires) { const p = f.position.clone(), b = inB(p); p.y += 0.9; src(p, b?.kind === "keep" ? "#ff7a2e" : "#ff9b3d", b ? 16 : 22, b ? 13 : 16, b?.kind ?? null, b ? "always" : "lamp", b).fl = 1; }
// one lamp in the middle of each room: by day for the room you are in, at night for the lit ones around (you see them through the glass)
for (const b of buildings) if (b.low && !b.closed && b.kind !== "crypt") { const s = src(V(b.mid.x, Math.min(b.h - 0.8, b.low + 2.2), b.mid.z), "#ffc078", 30, Math.max(b.w, b.d) * 0.6 + 6, b.kind, "always", b); s.room = true; }
CRYPT_LIGHTS.forEach((l, i) => src(l.position, "#86a8ff", 30, 22, "crypt", () => CRYPT_LIGHTS[i].intensity / 28));
src(V(27.9, 2.2, -24.6), "#ff7a34", 26, 13, "treasury", "always", treasury).fl = 0.6; // the boiler's fire
src(V(-41.05, 2.6, 27.95), "#a06aff", 15, 12, "spells", "always", spells); // the orb
FORGE = src(V(-37.7, 2.6, 0), "#ff6a22", 24, 12, "atelier", () => (pass.step ? 1 : 0), atelier); FORGE.fl = 1; // the fire of a pass: it burns at the bench of the step under way
src(V(-33.6, 2, 31.4), "#b48aff", 16, 12, "spells"); src(V(-46.6, 2, 34), "#b48aff", 16, 12, "spells"); // the crystals at the tower's foot
for (const [x, y, z, c, i, d] of [[-185.6, 2.6, -85.9, "#5fd0ff", 34, 16], [-178.6, 2, -86.2, "#b08aff", 24, 13], [-184.8, 2.2, -82, "#5fd0ff", 22, 12]]) src(V(x, y, z), c, i, d, "cave", "always"); // the cave's crystals
for (const [x, y, z, c, i, d, on] of GY.lights) src(V(x, y, z), c, i, d, "graveyard", on); // the caveau's green lamp, the wisps, the gravedigger's lantern (46-graveyard.js)
src(V(-134, 2.4, 126), "#6fdcff", 26, 15, "stone-circle"); // the marks of the stones
if (!SEW.on) for (const [x, z] of [[68, 28], [79, 28]]) src(V(x, 1.2, z), "#b4e03a", 6, 15, "sewers", "always"); // the sludge
src(V(-168.6, 3, -84), "#8fd4ff", 16, 16, "waterfall"); // the falling water

// THE LPOOL. A light in three.js costs every lit pixel, wherever it is, and changing their number recompiles every material: there is a fixed
// number of real ones, given to what burns nearest to you. Under them, every lamp post keeps a pool of light painted on the ground, which costs
// one mesh for all of them: far away it is all there is, near you the real light takes over.
// 12 = the lamp posts within 25 m in the densest street (6), the rooms seen through their glass, your lantern; the first rig had 17.
LPOOL = Array.from({ length: LPOOL_N }, () => { const l = new T.PointLight(0xffffff, 0, 10, 1.5); l.userData = { s: null, k: 0 }; return add(l); });
HAND = { p: new T.Vector3(), k: 0, col: new T.Color("#ffb860"), i: 18, d: 18 }; // yours: always LPOOL[0]
L_ = { lamp: 0, place: null, force: LUM[hv("lum")] ? hv("lum") : null, acc: 9, cam: new T.Vector3(), quick: 0, base: { hemiC: new T.Color(), hemiG: new T.Color(), fog: new T.Color(), sunC: new T.Color(), hemiI: 0, sunI: 0, fogN: 1, fogF: 2 }, cur: null, ext: { k: 1, tint: new T.Color(1, 1, 1), dose: 0 }, others: new Map() };
LC = new T.Color();
LW = new T.Color();
// the hour's look goes on first (60-sky.js, the weather over it), the place over that
_applySky62 = applySky;
set_applySky((l) => { _applySky62(l); const B = L_.base; B.hemiC.copy(hemi.color); B.hemiG.copy(hemi.groundColor); B.hemiI = hemi.intensity; B.sunC.copy(sun.color); B.sunI = sun.intensity; if (scene.fog) { B.fog.copy(scene.fog.color); B.fogN = scene.fog.near; B.fogF = scene.fog.far; } L_.lamp = l.lamp; if (L_.cur) lightApply(); });
// windows: from each lit one the light walks away from the wall and stops at the first thing in its way (a hole, a wall, water).
// A high window lights farther and weaker; four steps of strength, like the bands of the sky
{
  const M = new Map();
  for (const w of SPILLS) {
    if (w.y > 8) continue; // 8 m up it would land behind the next house
    const len = 2.6 + w.y * 0.3, s0 = Math.min(1.2, w.y * 0.25), top = 1 / (1 + w.y / 6);
    for (let u = w.a - 0.75; u < w.a + w.ww + 0.75; u += CELL) for (let t = 0.25; t < s0 + len; t += CELL) {
      const x = w.X ? u : w.o + w.out * t, z = w.X ? w.o + w.out * t : u, y = litFloor(x, z); if (y === null) break;
      const f = 1 - Math.max(0, t - s0) / len, side = u < w.a - 0.2 || u > w.a + w.ww + 0.2; if (t < s0 || (side && t < s0 + 0.8)) continue;
      tile(M, x, z, y, 0.7 * top * (Math.ceil(f * 4) / 4) * (side ? 0.55 : 1));
    }
  }
  if (M.size) tiles(M.values(), SPILL, "#ffc070");
}
// lamp posts: a round pool each, that stops at walls; it gives way to the real light when that one stands here
PMAT = gel();
posts = SRC.filter((s) => s.post);
for (const s of posts) {
  const M = new Map(), { x: cx, z: cz } = s.p;
  for (let x = cx - POOLR; x <= cx + POOLR; x += CELL) for (let z = cz - POOLR; z <= cz + POOLR; z += CELL) {
    const r = Math.hypot(x - cx, z - cz); if (r > POOLR) continue; const y = litFloor(x, z); if (y === null) continue;
    let ok = true; for (let t = 1; t < r; t += 0.7) { const a = cx + ((x - cx) * t) / r, b = cz + ((z - cz) * t) / r; if (buildings.some((q) => a > q.x0 && a < q.x0 + q.w && b > q.z0 && b < q.z0 + q.d)) { ok = false; break; } }
    if (ok) tile(M, x, z, y, 0.85 * (Math.ceil((1 - r / POOLR) * 5) / 5));
  }
  s.list = [...M.values()];
}
pools = posts.length ? tiles(posts.flatMap((s) => { s.at = 0; return s.list; }), PMAT, "#ffb860") : null;
if (pools) { let at = 0; const a = pools.geometry.attributes.color; for (const s of posts) { s.at = at * 18; at += s.list.length; s.full = a.array.slice(s.at, at * 18); s.g = 1; delete s.list; } }
// a soft square glow around every flame that stands outdoors, and around the lanterns people hold
haloTex = pixTex(16, 16, (c) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const r = Math.hypot(i - 7.5, j - 7.5) / 8, k = Math.ceil(Math.max(0, 1 - r) * 4) / 4; c.fillStyle = `rgba(255,255,255,${k * k * 0.5})`; c.fillRect(i, j, 1, 1); } });
haloSrc = SRC.filter((s) => !s.b && s.on === "lamp" && !s.place);
haloAt = haloSrc.map((s) => s.p);
halos = mkHalos(haloAt.length, 3.4); haloAt.forEach((p, i) => halos.a.setXYZ(i, p.x, p.y, p.z));
handHalos = mkHalos(HANDS_N, 1.5);
LV = new T.Vector3();
applySky(skyCur);
}
