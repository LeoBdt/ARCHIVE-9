import { REDUCED, T } from "../engine/boot.js";
import { S, cam, hemi, hv, scene } from "../engine/three-setup.js";
import { tmp2 } from "../engine/labels.js";
import { AC, BUF, BUS } from "../sound/sound.js";
import { PASS } from "../world/surroundings.js";
import { after } from "../actors/people.js";
import { OPT } from "./options.js";
import { MU, gainFor, nowS } from "../sound/audio.js";
import { lightApply } from "../world/lights.js";
import { FX_SMOKE, FX_TX, fxDust } from "../emotes/particles.js";
import { GARDE } from "./wardrobe-game.js";
import { ARRIVE, ARR_AHEAD, ARR_DIP, ARR_RAMP, ARR_TOWN_DB, ARR_WIND_DB, PASS_FX, arrBeds, arrSmooth, passDraw, passFire } from "../camera/arrival.js";
import { frame } from "../engine/loop.js";

/* ---------- the entry's backdrop: the game itself, held on the arrival's first shot (88-arrival.js): you in the pass between its lit
   braziers, the mist, the gate shut ahead, the fires on its towers. Nothing of the kingdom shows. The camera is tipped down so that the
   towers' heads stand out above the sheet. At « Entrer » the sheet fades, the camera comes back up in that half second, a gust puts out
   the towers' fires and the braziers ahead (the arrival lights them again on its own beats), the mist lifts and the arrival goes on. #entree=noir keeps the black backdrop ---------- */
// FOND_FOG: the mist starts past you (the first shot stands 13.5 m behind you) and is whole 130 m out; the gate's towers, 72 m out, are
// half gone. FOND_VEIL: a shell of mist just past that, over the sky and whatever the fog does not take; nothing further is drawn (far).
// The backdrop is drawn at the display's own rate: one of its pictures costs 3.7 ms by day and 4.2 by night on the owner's GPU at 1920 × 1200 (tools/steps/e2perf.mjs times the whole path). FOND_LIFT: the mist is gone
// when the first braziers have caught. FOND_TOWN: the town behind the shut gate: its voices under 300 Hz, 10 dB under what the open gate gives.
// FOND_PAN: the sheet's own fade. FOND_LIT: the pass is a dark place by design (the arrival is played by the light of its fires); behind the
// sheet the sky's light is not let under [day, night], the night's is the moon's colour and its mist is lit by it
const FOND_FOG = [12, 130], FOND_VEIL = 135, FOND_FAR = 150, FOND_LIFT = 2.4, FOND_TOWN = { hz: 300, db: -10 }, FOND_PAN = 0.5;
const FOND_LIT = [1.1, 0.9];
let FOND_MOON;
let FOND_NMIST;
export const FOND = { on: false, k: 0, veil: null, town: null, tris: 0, hid: null, ms: 0, pan: 0, ang: 0 };
// what stands behind the entry: "col" (the pass) on the way in, black when asked for or when the entry is played again from the game
export function fondMode() { return hv("entree") !== "noir" && ARRIVE.phase === "wait" ? "col" : "noir"; }
// the world's big merged meshes (the town, the castle, the lands) cannot be culled by their bounds: while the sheet is up each is drawn
// through an index of its own triangles within sight of the first shot. Worked out once, before the first click when the entry is
// expected (87-garde-3-jeu.js); F.ms: how long it took
let FOND_TRI;
let FOND_C;
let FOND_V;
// a triangle none of whose corners is within sight can still cross it (the flat ground beside the road: two triangles far longer than the sight): its box
// first, one axis after the other, then its nearest point. w: the corners' world places
function fondNear(w, p, q, s, r2) {
  const c = FOND_C; let d2 = 0; p *= 3; q *= 3; s *= 3;
  for (let k = 0; k < 3; k++) { const v = k ? (k > 1 ? c.z : c.y) : c.x, e = w[p + k] - v, f = w[q + k] - v, g = w[s + k] - v; if (e > 0 && f > 0 && g > 0) { const d = e < f ? (e < g ? e : g) : f < g ? f : g; d2 += d * d; } else if (e < 0 && f < 0 && g < 0) { const d = e > f ? (e > g ? e : g) : f > g ? f : g; d2 += d * d; } if (d2 >= r2) return false; }
  FOND_TRI.a.fromArray(w, p); FOND_TRI.b.fromArray(w, q); FOND_TRI.c.fromArray(w, s);
  return FOND_TRI.closestPointToPoint(c, FOND_V).distanceToSquared(c) < r2;
}
export function fondWarm() {
  const F = FOND; if (F.hid || !ARRIVE.path) return;
  const t0 = performance.now(), [, cx, cy, cz] = ARRIVE.path[0], r2 = FOND_FAR * FOND_FAR; F.hid = []; FOND_C.set(cx, cy, cz);
  scene.traverseVisible((o) => {
    const g = o.geometry; if (!o.isMesh || o.isInstancedMesh || !o.frustumCulled || g.groups.length || g.morphAttributes.position) return;
    if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius < FOND_FAR) return;
    const a = g.attributes.position, ix = g.index, n = ix ? ix.count : a.count, near = new Uint8Array(a.count), w = new Float32Array(a.count * 3), keep = []; o.updateWorldMatrix(true, false);
    for (let i = 0; i < a.count; i++) { near[i] = tmp2.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).distanceToSquared(FOND_C) < r2 ? 1 : 0; w[i * 3] = tmp2.x; w[i * 3 + 1] = tmp2.y; w[i * 3 + 2] = tmp2.z; }
    for (let i = 0; i < n; i += 3) { const p = ix ? ix.getX(i) : i, q = ix ? ix.getX(i + 1) : i + 1, r = ix ? ix.getX(i + 2) : i + 2; if (near[p] || near[q] || near[r] || fondNear(w, p, q, r, r2)) keep.push(p, q, r); }
    F.hid.push([g, ix, new T.BufferAttribute(a.count > 65535 ? new Uint32Array(keep) : new Uint16Array(keep), 1)]);
  });
  F.ms = performance.now() - t0;
}
export function fondOn() {
  const F = FOND; fondWarm(); F.on = true; F.k = 1; F.pan = 1;
  F.veil ??= (() => { const m = new T.Mesh(new T.SphereGeometry(FOND_VEIL, 24, 12), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, transparent: true, depthWrite: false })); m.renderOrder = 999; m.frustumCulled = false; scene.add(m); return m; })();
  for (const [g, , near] of F.hid) g.index = near;
  // every brazier of the way and the towers' fires burn behind the sheet
  for (const b of [...PASS_FX.braz, ...PASS_FX.top]) passFire(b, true);
  passDraw();
}
// the sheet goes: the game runs at its own pace again and draws everything, the mist is still whole and lifts from here
export function fondOff() {
  const F = FOND, A = ARRIVE, P = A.plan; if (!F.on) return; F.on = false; frame.slow = 0; A.fond = true; for (const [g, all] of F.hid) g.index = all;
  // no music before the kingdom shows (P.go)
  if (AC && MU.state === "wait") MU.at = Math.max(MU.at, nowS() + P.go);
  // the gust that opens the arrival puts out the braziers ahead, the nearest first, 0.15 s apart; those the arrival lights in its first
  // second anyway (you are within ARR_AHEAD of them when its screen has opened) stay lit. They catch again as you come: its own beat
  if (A.back || REDUCED) return;
  const z1 = P.from - P.speed * Math.max(0, ARR_DIP - P.walk - ARR_RAMP / 2); let n = 0;
  for (const b of [...PASS_FX.braz, ...PASS_FX.top].sort((a, b) => (b.z ?? 0) - (a.z ?? 0))) if (b.z == null || b.z + ARR_AHEAD <= z1) after(0.25 + 0.15 * Math.floor(n++ / 2), () => { if (A.phase !== "play" || !b.lit) return; passFire(b, false); const p = b.f.position; fxDust(p.x, p.y + 0.3, p.z, 6, 1.2, FX_SMOKE, FX_SMOKE, FX_TX, { own: A }); });
}
// every frame it shows, just before the picture is drawn (90-loop.js)
export function fondTick(dt) {
  const F = FOND, fog = scene.fog; if (!F.on && (F.k = Math.max(0, F.k - dt / FOND_LIFT)) <= 0) ARRIVE.fond = false;
  const k = arrSmooth(F.k), far = F.on ? FOND_FAR : 900;
  lightApply(); // the hour's and the place's own light and mist first, mine over them
  fog.near += (FOND_FOG[0] - fog.near) * k; fog.far += (FOND_FOG[1] - fog.far) * k;
  hemi.intensity += Math.max(0, FOND_LIT[S.isNight ? 1 : 0] - hemi.intensity) * k;
  if (S.isNight) { hemi.color.lerp(FOND_MOON, k); hemi.groundColor.lerp(FOND_MOON, k * 0.5); fog.color.lerp(FOND_NMIST, k); }
  // the sheet stands over the gate: the camera is tipped down, so that the towers' heads and their fires stand out above the sheet (their
  // top a little under the middle of the margin over it) and the braziers nearest you on either side of it
  const top = GARDE.scr?.getBoundingClientRect().top;
  if (top != null) { const [, , cy, cz, , ly, lz] = ARRIVE.path[0], f = innerHeight / 2 / Math.tan((cam.fov * Math.PI) / 360); F.ang = Math.max(0, Math.atan((innerHeight / 2 - 0.55 * top) / f) - (Math.atan((PASS.tower - cy) / (cz - PASS.z0)) - Math.atan((ly - cy) / (cz - lz)))); }
  if (!F.on) F.pan = Math.max(0, F.pan - dt / FOND_PAN);
  cam.rotateX(-F.ang * arrSmooth(F.pan));
  F.veil.position.copy(cam.position); F.veil.material.color.copy(fog.color); F.veil.material.opacity = k; F.veil.visible = k > 0;
  if (cam.far !== far) { cam.far = far; cam.updateProjectionMatrix(); }
  if (!AC) return;
  // the wind is the arrival's own bed: it goes on under it. No music before the kingdom opens
  if (F.on) { arrBeds(gainFor("arr_wind", ARR_WIND_DB[0]), 0); if (MU.state === "wait") MU.at = Math.max(MU.at, nowS() + 1); } // no music while the sheet is up
  if (F.on && !F.town && !S.isNight && BUF.amb_crowd) { const src = AC.createBufferSource(), lp = AC.createBiquadFilter(), g = AC.createGain(); src.buffer = BUF.amb_crowd; src.loop = true; lp.type = "lowpass"; lp.frequency.value = FOND_TOWN.hz; g.gain.value = 0; src.connect(lp); lp.connect(g); g.connect(BUS.amb); src.start(); F.town = { src, g }; }
  if (F.town) { F.town.g.gain.setTargetAtTime(F.on && OPT.amb ? gainFor("amb_crowd", ARR_TOWN_DB + FOND_TOWN.db) : 0, AC.currentTime, 0.35); if (!F.on && F.k <= 0) { F.town.src.stop(AC.currentTime + 1.5); F.town = null; } }
}

export function init() {
FOND_MOON = new T.Color("#a9bce6");
FOND_NMIST = new T.Color("#4a5878");
// the world's big merged meshes (the town, the castle, the lands) cannot be culled by their bounds: while the sheet is up each is drawn
// through an index of its own triangles within sight of the first shot. Worked out once, before the first click when the entry is
// expected (87-garde-3-jeu.js); F.ms: how long it took
FOND_TRI = new T.Triangle();
FOND_C = new T.Vector3();
FOND_V = new T.Vector3();
}
