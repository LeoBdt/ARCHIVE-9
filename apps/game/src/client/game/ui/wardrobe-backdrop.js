import { T } from "../engine/boot.js";
import { S, cam, hemi, hv, scene } from "../engine/three-setup.js";
import { tmp2 } from "../engine/labels.js";
import { AC, BUF, BUS } from "../sound/sound.js";
import { PASS } from "../world/surroundings.js";
import { OPT } from "./options.js";
import { MU, gainFor, nowS } from "../sound/audio.js";
import { lightApply } from "../world/lights.js";
import { GARDE } from "./wardrobe-game.js";
import { ARRIVE, ARR_MUSIC_S, ARR_TOWN_DB, ARR_WIND_DB, PASS_FX, arrSmooth, arrWind, passDraw, passFire } from "../camera/arrival.js";
import { frame } from "../engine/loop.js";
import { atOnce } from "../engine/slices.js";

/* ---------- the entry's backdrop: the game itself, held where you wait outside (camera/arrival.js): you in the pass between its lit
   braziers, the mist, the gate shut ahead, the fires on its towers. Nothing of the kingdom shows. The camera is tipped down so that the
   towers' heads stand out above the sheet. At « Entrer » the sheet fades, the camera comes back up in that half second and the mist lifts.
   #entree=noir keeps the black backdrop ---------- */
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
export function* fondWarm() {
  const F = FOND; if (F.hid || !ARRIVE.path) return;
  const t0 = performance.now(), [, cx, cy, cz] = ARRIVE.path[0], r2 = FOND_FAR * FOND_FAR, hid = [], all = []; FOND_C.set(cx, cy, cz);
  scene.traverseVisible((o) => all.push(o));
  for (const o of all) {
    const g = o.geometry; if (!o.isMesh || o.isInstancedMesh || !o.frustumCulled || g.groups.length || g.morphAttributes.position) continue;
    if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius < FOND_FAR) continue;
    const a = g.attributes.position, ix = g.index, n = ix ? ix.count : a.count, near = new Uint8Array(a.count), w = new Float32Array(a.count * 3), keep = []; o.updateWorldMatrix(true, false);
    for (let i = 0; i < a.count; i++) { if (!(i & 4095)) yield; near[i] = tmp2.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).distanceToSquared(FOND_C) < r2 ? 1 : 0; w[i * 3] = tmp2.x; w[i * 3 + 1] = tmp2.y; w[i * 3 + 2] = tmp2.z; }
    for (let i = 0; i < n; i += 3) { if (!(i % 6144)) yield; const p = ix ? ix.getX(i) : i, q = ix ? ix.getX(i + 1) : i + 1, r = ix ? ix.getX(i + 2) : i + 2; if (near[p] || near[q] || near[r] || fondNear(w, p, q, r, r2)) keep.push(p, q, r); }
    hid.push([g, ix, new T.BufferAttribute(a.count > 65535 ? new Uint32Array(keep) : new Uint16Array(keep), 1)]);
  }
  F.hid = hid; F.ms = performance.now() - t0;
}
export function fondOn() {
  const F = FOND; atOnce(fondWarm()); F.on = true; F.k = 1; F.pan = 1;
  F.veil ??= (() => { const m = new T.Mesh(new T.SphereGeometry(FOND_VEIL, 24, 12), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, transparent: true, depthWrite: false })); m.renderOrder = 999; m.frustumCulled = false; scene.add(m); return m; })();
  for (const [g, , near] of F.hid) g.index = near;
  // every brazier of the way and the towers' fires burn behind the sheet
  for (const b of [...PASS_FX.braz, ...PASS_FX.top]) passFire(b, true);
  passDraw();
}
// the sheet goes: the game runs at its own pace again and draws everything, the mist is still whole and lifts from here
export function fondOff() {
  const F = FOND; if (!F.on) return; F.on = false; frame.slow = 0; for (const [g, all] of F.hid) g.index = all;
  // no music before the kingdom shows
  if (AC && MU.state === "wait") MU.at = Math.max(MU.at, nowS() + ARR_MUSIC_S);
}
// every frame it shows, just before the picture is drawn (90-loop.js)
export function fondTick(dt) {
  const F = FOND, fog = scene.fog; if (!F.on) F.k = Math.max(0, F.k - dt / FOND_LIFT);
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
  // the wind of the gorge. No music before the kingdom opens
  if (F.on) { arrWind(gainFor("arr_wind", ARR_WIND_DB)); if (MU.state === "wait") MU.at = Math.max(MU.at, nowS() + 1); } // no music while the sheet is up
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
