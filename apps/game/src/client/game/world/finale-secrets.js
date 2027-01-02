import { whenBuilt } from "../engine/slices.js";
import { REDUCED, T, V, rng } from "../engine/boot.js";
import { S, UNIT, add, simT } from "../engine/three-setup.js";
import { CX, CZ, mountAt } from "./land.js";
import { flameAt } from "./flames.js";
import { keep } from "./castle.js";
import { SECRETS, critters } from "./surroundings.js";
import { villagers } from "../actors/people.js";
import { burst } from "../data/flows.js";
import { LOOKS, applySky, mixLook, mkLook, skyCur } from "./sky.js";
import { SECRET_T, cue, musicDuck } from "../sound/audio.js";
import { FINALES, annCut, cineDip, cineEnd, cineStart, trackAt } from "../ui/announce-queue.js";
import { BSE, FIN, FIN_TITLE, bannerPlay, finaleCtx, lookOf } from "../ui/banners.js";
import { base } from "../engine/loop.js";
import { html } from "../../ui/html.ts";

/* ---------- light in the world: the column over a secret just found, and the finale when the last one is (its screen half is in 76-banners.js) ----------
   The finale: a beam rises from every secret, they lean together over the keep, a crown forms; fires then run from the keep to the ramparts and
   on to the crest of the mountains, banners unroll, the night falls, fireworks, and a star is lit over the keep. The camera flies round it all. */
// Nothing here is built before it is needed, and none of it can be pointed at.
export const fxMat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, fog: false, depthWrite: false, blending: T.AdditiveBlending });
export const fxMesh = (mat) => { const m = new T.Mesh(UNIT, mat); m.raycast = () => { /* the pointer goes through */ }; m.renderOrder = 20; return m; };
let FX_UP;
let fxD;
let fxP;
let fxQ;
export const fxClamp = (u) => Math.min(1, Math.max(0, u)), fxSmooth = (u) => { u = fxClamp(u); return u * u * (3 - 2 * u); }, fxOut = (u) => 1 - (1 - fxClamp(u)) ** 3;
// a beam of light between two points: a white core in a golden halo. k: how bright (0 hides it)
export function lightBeam() { const g = new T.Group(), halo = fxMesh(fxMat("#f5d76e", 0.4)), core = fxMesh(fxMat("#fffbe0", 0.95)); g.add(halo, core); g.userData = { core, halo }; g.visible = false; return add(g); }
export function beamSet(g, a, b, w, k = 1) {
  const len = a.distanceTo(b); g.visible = k > 0.01 && len > 0.05; if (!g.visible) return;
  g.position.copy(a).add(b).multiplyScalar(0.5); g.quaternion.setFromUnitVectors(FX_UP, fxD.copy(b).sub(a).normalize());
  g.userData.core.scale.set(w * 0.35, len, w * 0.35); g.userData.halo.scale.set(w, len, w); g.userData.core.material.opacity = 0.95 * k; g.userData.halo.material.opacity = 0.4 * k;
}
// one loop for all of it, running only while something shines. FX_SHOWS: the other finales' own step (77-lieux.js, 78-archives.js), each (now) => still running
export const FX_SHOWS = [];
export let fxLive = false;
export function fxRun() { if (fxLive) return; fxLive = true; const step = () => { const now = performance.now(), a = secretLight(now), b = finaleStep(now), c = FX_SHOWS.map((f) => f(now)).some(Boolean); if (a || b || c) requestAnimationFrame(step); else fxLive = false; }; requestAnimationFrame(step); }

/* --- a secret found: a column of light where it is. It flickers low while the look gathers, shoots up on the burst, stays while you read, fades --- */
const SECRET_COL = { h: 70, up: 0.25, hold: 4.6, out: 1 }; // metres, then seconds from the burst
const SECW = { beam: null, s: null, t0: 0 };
export function secretWorld(s) {
  if (REDUCED) return; SECW.beam ??= lightBeam(); SECW.s = s; SECW.t0 = performance.now(); fxRun();
  setTimeout(() => { const at = s.at.clone().add(V(0, 1.6, 0)); burst(at, "#f5d76e", 30, 5); burst(at, "#fffbe0", 16, 3); }, SECRET_T.burst * 1000);
}
function secretLight(now) {
  const s = SECW.s; if (!s) return false;
  const t = (now - SECW.t0) / 1000 - SECRET_T.burst, C = SECRET_COL;
  if (t > C.hold + C.out) { SECW.beam.visible = false; SECW.s = null; return false; }
  const h = t < 0 ? 2.5 + Math.sin(now / 40) * 0.8 : C.h * fxOut(t / C.up), k = t < 0 ? 0.6 : 1 - fxClamp((t - C.hold) / C.out);
  beamSet(SECW.beam, fxP.copy(s.at), fxQ.copy(s.at).setY(s.at.y + h), t < 0 ? 0.8 : 1.6 + Math.sin(now / 90) * 0.25, k);
  return true;
}

/* --- the finale. Everything is a function of t (seconds from its start, FIN in 76-banners.js), so any moment can be shown still (bn=finale&bt=MS) --- */
const FIN_BEAM = { h: 150, up: 0.5, w: 4.4, gap: 0.3 }; // a beam: metres high, seconds to rise, metres wide; at most 0.3 s between two (fewer secrets do not stretch the wait)
const FIN_LEAN_S = 0.9;
let FIN_OUT; // the beams lean together in 0.9 s; the lights go out 1.4 s after the seal, in 1.2 s
// rockets: one every quarter of a second between the last chord and the seal, then five at once on the seal
let FIN_ROCKETS;
const FIN_SALVO = 5;
const FIN_SPARKS = 40;
const FIN_SPARK_S = 1.5;
// the sky turns to night in 1.2 s (the phase « night » of 60-sky.js, the stars full, the haze pushed back so that the whole kingdom shows from the crest)
export const FIN_NIGHT_S = 1.2, FIN_HAZE = [320, 1200];
// the beacons: the fire runs outward from the keep, from the moment the last beam is up to the last chord. On the crest of the mountains (FIN_RING m from
// the middle, where the rock stands about 50 high) one fire every 15 degrees: 24 of them, 62 m apart, so each reads as its own light from the widest shot
const FIN_RING = 236;
const FIN_BEACON_DEG = 15;
let FIN_FIRE;
// the banners unroll on the last chord, in 0.6 s: [x, top, z, width, length, which side it faces]
export const FIN_BANNER_S = 0.6;
let FIN_BANNERS;
// the camera: [t, degrees round the keep (0 = due south of it, negative = to the west), metres from it, height, the height it looks at].
// From over the south pass it dives towards the keep while the beams rise, looks up as they lean together, then pulls back and up in a wide turn
// round the crown, over the crest (the rock is 84 at most), so that the fires on the mountains and the fireworks are all in the picture
let FIN_CAM;
const FIN_SCALE = [0, 2, 4, 5, 7, 9, 11]; // the beams' notes climb a major scale, two octaves at most
export let FW;
const finBeamAt = (i) => FIN.beam0 + i * Math.min(FIN_BEAM.gap, (FIN.beam1 - FIN.beam0) / Math.max(1, FW.spots.length - 1));
// the camera of the finale (the loop asks S.intro.cam), read on its path
const finCamAt = (t, pos) => { const [a, r, y, ly] = trackAt(FIN_CAM, t), rad = (a * Math.PI) / 180; pos.set(Math.sin(rad) * r, y, -27 + Math.cos(rad) * r); return ly; };
// one beacon: the flame of the braziers (fireAt, 40-castle.js) grown to its size, a halo, a short column of light over it
function finBeacon(x, y, z, size) {
  const g = new T.Group(), f = flameAt(0, 0, 0, size, 4), halo = fxMesh(fxMat("#ff9b3d", 0.3)), col = fxMesh(fxMat("#ffd27a", 0.22));
  f.removeFromParent(); f.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); halo.scale.setScalar(size * 2.6); halo.position.y = size * 0.5; col.scale.set(size * 0.5, size * 9, size * 0.5); col.position.y = size * 5;
  g.add(f, halo, col); g.position.set(x, y, z); g.visible = false; g.userData = { f, halo, col, d: Math.hypot(x, z + 27) }; return add(g);
}
// one banner: red cloth hung from its top, a gold hem, my eye in gold on it
export function finBanner([x, top, z, w, len, side]) {
  const g = new T.Group(), cloth = fxSolid("#b3202f"), hem = fxSolid("#f5d76e"), eye = fxSolid("#f5d76e"), box = fxSolid("#5e141d"), th = 0.14;
  const sz = (m, a, h, y) => { m.scale.set(side === "z" ? a : th, h, side === "z" ? th : a); m.position.y = y; };
  sz(cloth, w, 1, -0.5); sz(hem, w, 0.05, -0.975); sz(box, w * 0.62, 0.22, -0.42); sz(eye, w * 0.4, 0.05, -0.42);
  for (const [m, k] of [[hem, 1], [box, 1], [eye, 2]]) m.position[side === "z" ? "z" : "x"] = (side === "z" ? Math.sign(z + 27) : Math.sign(x)) * 0.02 * k;
  g.add(cloth, hem, box, eye); g.position.set(x, top, z); g.userData = { len }; g.visible = false; return add(g);
}
// cloth that shows at night as by day: it is not lit
export const fxSolid = (color) => { const m = new T.Mesh(UNIT, new T.MeshBasicMaterial({ color, fog: false })); m.raycast = () => { /* the pointer goes through */ }; return m; };
const FIN_CUT = 0.2; // the cut to that camera and back: a dip to black, 0.2 s each side, like the arrival's
function finaleBuild() {
  if (FW.pts) return;
  // the fires, nearest to the keep first: its four spires, the rampart's corner towers and walls, then the crest all around (the pass keeps its own braziers)
  for (const [x, z] of [[-12, -41], [12, -41], [-12, -13], [12, -13]]) FW.fires.push(finBeacon(x, keep.h + 10.2, z, 1.8));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) FW.fires.push(finBeacon(sx * CX, sx > 0 && sz > 0 ? 17.5 : 22.4, sz * CZ, 2.6));
  for (const [x, z] of [[-26, -CZ + 1], [0, -CZ + 1], [26, -CZ + 1], [-CX + 1, -24], [-CX + 1, 0], [-CX + 1, 24], [CX - 1, -24], [CX - 1, 0], [CX - 1, 24], [-31, CZ - 1], [31, CZ - 1]]) FW.fires.push(finBeacon(x, 8.1, z, 1.3));
  for (let a = 0; a < 360; a += FIN_BEACON_DEG) { const x = Math.cos((a * Math.PI) / 180) * FIN_RING, z = Math.sin((a * Math.PI) / 180) * FIN_RING; if (Math.abs(x) > 20 || z < 0) FW.fires.push(finBeacon(x, mountAt(x, z), z, 5)); }
  FW.fireMax = Math.max(...FW.fires.map((g) => g.userData.d));
  FW.flags = FIN_BANNERS.map(finBanner);
  // the crown that forms where the beams meet: a band, spikes, a jewel on each
  const gold = new T.MeshBasicMaterial({ color: "#f5d76e", fog: false }), dark = new T.MeshBasicMaterial({ color: "#d9a520", fog: false }), red = new T.MeshBasicMaterial({ color: "#b3202f", fog: false });
  const g = new T.Group(), R = 15, n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, at = (m, y, sx, sy, sz, r = R) => { m.position.set(Math.cos(a) * r, y, Math.sin(a) * r); m.rotation.y = -a; m.scale.set(sx, sy, sz); g.add(m); };
    at(fxMesh(i % 2 ? dark : gold), 0, 2, 5.5, 8.4);
    if (i % 2 === 0) { at(fxMesh(gold), 6, 2, 6.5, 3.4); at(fxMesh(red), 10.6, 2.6, 2.6, 2.6, R + 0.2); }
  }
  g.position.copy(FW.apex); g.visible = false; FW.crown = add(g);
  FW.flash = add(fxMesh(fxMat("#fffbe0", 0))); FW.flash.position.copy(FW.apex); FW.flash.visible = false;
  // fireworks: every spark of every rocket is one square point
  const r = rng(505), cols = ["#f5d76e", "#fffbe0", "#ff9b3d", "#c4a0ff", "#7fe0ff"], N = FIN_ROCKETS + FIN_SALVO, per = FIN_SPARKS + 1;
  for (let j = 0; j < N; j++) {
    const salvo = j >= FIN_ROCKETS, at = salvo ? FIN.lock - 0.55 : FIN.h2 + 0.1 + (j * (FIN.lock - FIN.h2 - 0.6)) / Math.max(1, FIN_ROCKETS - 1);
    const dirs = Array.from({ length: FIN_SPARKS }, () => { const u = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - u * u), sp = 60 + r() * 40; return [Math.cos(a) * s * sp, u * sp, Math.sin(a) * s * sp]; });
    FW.rockets.push({ at, x: salvo ? (j - FIN_ROCKETS - (FIN_SALVO - 1) / 2) * 62 : (r() - 0.5) * 300, z: salvo ? 30 : -80 + r() * 220, top: salvo ? 120 : 60 + r() * 60, col: new T.Color(cols[j % cols.length]), dirs });
  }
  const geo = new T.BufferGeometry(), col = new Float32Array(N * per * 3);
  FW.rockets.forEach((k, j) => { for (let i = 0; i < per; i++) (i ? k.col : new T.Color("#fffbe0")).toArray(col, (j * per + i) * 3); });
  geo.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(N * per * 3).fill(-9999), 3)); geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  FW.pts = add(new T.Points(geo, new T.PointsMaterial({ size: 6, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }))); FW.pts.frustumCulled = false; FW.pts.raycast = () => { /* the pointer goes through */ }; FW.pts.visible = false;
}
// once in a show: sounds and other things that are not a function of t
function finOnce(key, t, at, fn) { if (t >= at && !FW.done[key]) { FW.done[key] = true; if (FW.frozen == null && !FW.mute?.(key)) fn(); } }
function finaleDraw(t) {
  const B = FIN_BEAM, out = 1 - fxClamp((t - FIN_OUT[0]) / FIN_OUT[1]), lean = fxSmooth((t - FIN.h1) / FIN_LEAN_S), hit = t > FIN.h2 ? Math.exp(-(t - FIN.h2) * 3) : 0;
  FW.spots.forEach((p, i) => {
    const g = (FW.beams[i] ??= lightBeam()), k = fxOut((t - finBeamAt(i)) / B.up);
    fxQ.set(p.x, p.y + B.h * k, p.z).lerp(FW.apex, lean);
    beamSet(g, fxP.copy(p), fxQ, (B.w + Math.sin(t * 9 + i) * 0.5) * (1 + hit * 1.5), k > 0 ? out : 0);
  });
  // the crown pops (a little too big, then its size), turns, and shrinks away with the lights
  const ck = (t - FIN.h2) / 0.5, cs = ck <= 0 ? 0 : (ck < 1 ? fxOut(ck) * (1 + 0.3 * Math.sin(ck * Math.PI)) : 1) * out;
  FW.crown.visible = cs > 0.01; FW.crown.scale.setScalar(Math.max(0.01, cs)); FW.crown.rotation.y = t * 0.8; FW.crown.position.y = FW.apex.y + Math.sin(t * 2) * 0.8;
  // a flash where they meet, on each chord and on the seal
  let fl = 0, fs = 0; for (const [at, size] of [[FIN.h1 + FIN_LEAN_S * 0.8, 30], [FIN.h2, 70]]) { const u = (t - at) / 0.45; if (u > 0 && u < 1) { fl = 1 - u; fs = size * (0.3 + 0.7 * u); } }
  FW.flash.visible = fl > 0; FW.flash.scale.setScalar(Math.max(0.01, fs)); FW.flash.material.opacity = fl * 0.85; FW.flash.rotation.set(t * 2, t * 3, 0);
  // rockets: a point climbing, then its sparks thrown out, slowed by the air and pulled down
  const pos = FW.pts.geometry.attributes.position, per = FIN_SPARKS + 1; FW.pts.visible = t > FIN.h2 && t < FIN.lock + FIN_SPARK_S + 0.2;
  if (FW.pts.visible) {
    FW.rockets.forEach((k, j) => {
      const u = t - k.at, o = j * per, tau = u - 0.55;
      pos.setXYZ(o, k.x, u > 0 && tau < 0 ? 8 + (k.top - 8) * fxOut(u / 0.55) : -9999, k.z);
      for (let i = 0; i < FIN_SPARKS; i++) {
        // the last third of its life a spark blinks out
        const live = tau >= 0 && tau < FIN_SPARK_S && (tau < FIN_SPARK_S * 0.66 || (Math.floor(tau * 18) + i) % 2 === 0), d = k.dirs[i], e = (1 - Math.exp(-2.2 * Math.max(0, tau))) / 2.2;
        if (live) pos.setXYZ(o + 1 + i, k.x + d[0] * e, k.top + d[1] * e - 7 * tau * tau, k.z + d[2] * e); else pos.setY(o + 1 + i, -9999);
      }
    });
    pos.needsUpdate = true;
  }
  // everyone cheers: arms up, waving, from the last chord until the lights go out
  const cheer = t > FIN.h2 && t < FIN_OUT[0];
  if (cheer || FW.cheered) { villagers.forEach((p, i) => { const L = p.userData.limbs; if (L) L[2].rotation.x = L[3].rotation.x = cheer ? Math.PI + Math.sin(t * 11 + i) * 0.45 : 0; }); FW.cheered = cheer; }
  // the fire runs outward: each beacon catches when the wave reaches it, a little too big at first, then flickers
  FW.fires.forEach((g, i) => {
    const u = (t - (FIN_FIRE[0] + (g.userData.d / FW.fireMax) * (FIN_FIRE[1] - FIN_FIRE[0]))) / 0.35, k = u <= 0 ? 0 : (u < 1 ? fxOut(u) * (1 + 0.5 * Math.sin(u * Math.PI)) : 1) * out;
    g.visible = k > 0.01; if (!g.visible) return;
    const fl = 1 + Math.sin(t * 13 + i * 2.1) * 0.12; g.userData.f.scale.set(k, k * fl, k); g.userData.halo.material.opacity = 0.3 * k * fl; g.userData.halo.rotation.y = t + i; g.userData.col.material.opacity = 0.22 * k; g.userData.col.scale.y = g.userData.halo.scale.x * 3.4 * fl;
  });
  // the banners drop on the last chord (they overshoot and settle), sway, and roll back up with the lights
  FW.flags.forEach((g, i) => {
    const u = (t - FIN.h2 - i * 0.05) / FIN_BANNER_S, k = u <= 0 ? 0 : (u < 1 ? fxOut(u) * (1 + 0.12 * Math.sin(u * Math.PI)) : 1) * out;
    g.visible = k > 0.01; g.scale.y = Math.max(0.01, g.userData.len * k);
  });
  // the star is lit over the keep when the seal lands: it bursts out, then keeps its size
  if (FW.star) { const u = (t - FIN.lock) / 0.6; FW.star.visible = u > 0; FW.star.scale.setScalar(u > 0 && u < 1 ? fxOut(u) * (1 + 1.2 * Math.sin(u * Math.PI)) : 1); }
  Object.assign(FXSKY, { k: Math.min(fxSmooth(t / FIN_NIGHT_S), out), phase: "night", haze: FIN_HAZE, stars: 1 });
}
// the sky of a finale, put on after the sky's own tick (it runs with the critters, just before the frame is drawn): FXSKY.k of the way (0 to 1)
// to a phase of 60-sky.js with its haze pushed back. The light is left where it is (nothing swings)
export let FXSKY;
function finaleSky() {
  if (FXSKY.k <= 0.001) { if (FXSKY.on) { FXSKY.on = false; applySky(skyCur); } return; }
  FXSKY.a ??= mkLook(); FXSKY.b ??= mkLook(); const L = LOOKS[FXSKY.phase], A = FXSKY.a;
  mixLook(A, L, L, 1); A.dir.copy(skyCur.dir); A.disc.copy(skyCur.disc); A.discS = skyCur.discS; A.stars = FXSKY.stars; [A.fogN, A.fogF] = FXSKY.haze;
  mixLook(FXSKY.b, skyCur, A, FXSKY.k); FXSKY.b.up = skyCur.up; FXSKY.on = true; applySky(FXSKY.b);
}
// a firework is heard after it is seen: the sound takes its time from the burst to the camera (343 m/s), and a far one is quieter (6 dB less per 150 m, 8 at most)
let fwTmp;
function finaleBooms(t) {
  FW.rockets.forEach((k, j) => {
    const at = k.at + 0.55; finCamAt(at, fwTmp); const d = Math.hypot(fwTmp.x - k.x, fwTmp.y - k.top, fwTmp.z - k.z), salvo = j >= FIN_ROCKETS, less = -Math.min(8, (d / 150) * 6);
    // one burst in two has its low boom (all three of the middle of the salvo), the others their crackle; the salvo is announced by the mortars' thump
    if (salvo ? j - FIN_ROCKETS >= 1 && j - FIN_ROCKETS <= 3 : j % 2 === 0) finOnce("boom" + j, t, at + d / 343, () => cue(`finale-boom${1 + (j % 3)}`, salvo ? 0.92 : 1, salvo ? less + 2 : less));
    else finOnce("crk" + j, t, at + 0.15 + d / 343, () => cue("finale-crackle", 1, less));
    if (salvo && j === FIN_ROCKETS) finOnce("launch", t, k.at, () => cue("finale-launch"));
  });
}
export function finaleStep(now) {
  if (!FW.on) return false;
  const t = (FW.t = FW.frozen ?? (now - FW.t0) / 1000);
  if (t > FIN.end + 0.3 && FW.frozen == null) { cineEnd(FW); FW.cine = false; finaleDraw(FIN.end + 9); FXSKY.k = 0; FW.on = false; starSync(); return false; }
  finaleDraw(t);
  FW.spots.forEach((p, i) => finOnce("b" + i, t, finBeamAt(i), () => cue("finale-beam", 2 ** ((FIN_SCALE[i % 7] + 12 * (Math.floor(i / 7) % 2)) / 12))));
  finOnce("music", t, FIN.music, () => cue("finale"));
  [0.25, 0.95, 1.65, 2.35].forEach((d, i) => finOnce("bell" + i, t, FIN.h2 + d, () => cue("finale-bell", [1, 0.84, 1.12, 0.75][i])));
  finaleBooms(t);
  finOnce("lock", t, FIN.lock, () => cue("finale-lock"));
  if (FW.cine) { cineDip(t, FIN_CUT, FIN.back); if (t >= FIN.back) finaleCineEnd(); }
  return true;
}
function finaleCineEnd() { if (!FW.cine) return; FW.cine = false; cineEnd(FW); }
// freeze = a moment to show still, in seconds (test hook). Returns the ms it stays (74-queue.js)
function finaleShow(freeze = null) {
  const ms = bannerPlay(lookOf("finale"), finaleCtx(), BSE, freeze == null ? null : freeze * 1000);
  starBuild();
  // reduced motion: the seal shown still (bannerPlay), its music, the star on the keep; nothing moves, you keep your hands
  if (REDUCED && freeze == null) { cue("finale"); cue("finale-lock"); FW.star.visible = true; setTimeout(starSync, ms); return ms; }
  finaleBuild(); FW.spots = SECRETS.map((s) => s.at.clone());
  Object.assign(FW, { on: true, t0: performance.now(), t: freeze ?? 0, frozen: freeze, done: {}, mute: null, cine: true, ms });
  cineStart(FW); musicDuck(FIN.end);
  fxRun(); return ms;
}
/* --- what stays: a golden star turning over the keep's flag once every secret is found, and a line in the notebook --- */
const finaleDone = () => SECRETS.length > 0 && SECRETS.every((s) => s.found);
function starBuild() {
  if (FW.star) return;
  const g = new T.Group(), gem = fxMesh(new T.MeshBasicMaterial({ color: "#f5d76e", fog: false })), glow = fxMesh(fxMat("#f5d76e", 0.3)), ray = fxMesh(fxMat("#fffbe0", 0.22));
  gem.scale.setScalar(2.4); gem.rotation.set(Math.PI / 4, 0, Math.atan(Math.SQRT1_2)); glow.scale.setScalar(4.2); glow.rotation.copy(gem.rotation); ray.scale.set(0.7, 22, 0.7); ray.position.y = 12;
  g.add(gem, glow, ray); g.position.set(0, keep.h + 13, -27); g.visible = false; FW.star = add(g);
  critters.push({ tick: () => { if (!FW.on) { g.visible = finaleDone(); g.scale.setScalar(1); } if (g.visible) { g.rotation.y = simT * 0.9; g.position.y = keep.h + 13 + Math.sin(simT * 1.6) * 0.3; } } });
}
function starSync() { if (finaleDone()) starBuild(); if (FW.star) FW.star.visible = finaleDone(); }
// the notebook's line (75-places.js: drawBook)
export function bookFinale() { return finaleDone() ? html`<div class="allsec"><i></i><b>Tous les secrets trouvés le ${finaleCtx().date}</b><p>J'ai allumé une étoile au-dessus du donjon.</p></div>` : ""; }

export function init() {
FX_UP = V(0, 1, 0);
fxD = V(0, 0, 0);
fxP = V(0, 0, 0);
fxQ = V(0, 0, 0); // a beam: metres high, seconds to rise, metres wide; at most 0.3 s between two (fewer secrets do not stretch the wait)
FIN_OUT = [FIN.lock + 1.4, 1.2]; // the beams lean together in 0.9 s; the lights go out 1.4 s after the seal, in 1.2 s
// rockets: one every quarter of a second between the last chord and the seal, then five at once on the seal
FIN_ROCKETS = Math.round((FIN.lock - FIN.h2 - 0.6) / 0.25);
// the beacons: the fire runs outward from the keep, from the moment the last beam is up to the last chord. On the crest of the mountains (FIN_RING m from
// the middle, where the rock stands about 50 high) one fire every 15 degrees: 24 of them, 62 m apart, so each reads as its own light from the widest shot
FIN_FIRE = [FIN.beam1, FIN.h2];
// the banners unroll on the last chord, in 0.6 s: [x, top, z, width, length, which side it faces]
FIN_BANNERS = [[-6.6, 23.4, -13.8, 3, 15, "z"], [6.6, 23.4, -13.8, 3, 15, "z"], [-CX, 12.4, CZ + 4.12, 4, 9, "z"], [CX, 12.4, CZ + 4.12, 4, 9, "z"], [-CX - 4.12, 12.4, CZ, 4, 9, "x"], [CX + 4.12, 12.4, CZ, 4, 9, "x"], [-CX - 4.12, 12.4, -CZ, 4, 9, "x"], [CX + 4.12, 12.4, -CZ, 4, 9, "x"]];
// the camera: [t, degrees round the keep (0 = due south of it, negative = to the west), metres from it, height, the height it looks at].
// From over the south pass it dives towards the keep while the beams rise, looks up as they lean together, then pulls back and up in a wide turn
// round the crown, over the crest (the rock is 84 at most), so that the fires on the mountains and the fireworks are all in the picture
FIN_CAM = [[0, 0, 252, 98, 12], [FIN.h1, -9, 158, 64, 30], [FIN.h2, -21, 150, 56, 58], [FIN.lock, -58, 250, 126, 48], [FIN.back + 0.4, -76, 272, 138, 44]]; // the beams' notes climb a major scale, two octaves at most
FW = { on: false, t0: 0, t: 0, frozen: null, cine: false, done: {}, beams: [], spots: [], apex: V(0, 104, -27), crown: null, flash: null, pts: null, rockets: [], star: null, fires: [], flags: [] };
FW.cam = (pos, look) => { if (!FW.cine || FW.t < FIN_CUT) return; look.set(0, finCamAt(FW.t, pos), -27); base.set(0, 0, 0); };
// the sky of a finale, put on after the sky's own tick (it runs with the critters, just before the frame is drawn): FXSKY.k of the way (0 to 1)
// to a phase of 60-sky.js with its haze pushed back. The light is left where it is (nothing swings)
FXSKY = { k: 0, phase: "night", haze: FIN_HAZE, stars: 1, on: false, a: null, b: null };
critters.push({ tick: finaleSky });
// a firework is heard after it is seen: the sound takes its time from the burst to the camera (343 m/s), and a far one is quieter (6 dB less per 150 m, 8 at most)
fwTmp = V(0, 0, 0);
// a key or a click during the show: you are back at once, the seal lands right away
FW.skip = () => {
  if (!FW.cine || FW.frozen != null || FW.t < 0.4) return;
  // what the jump passes over stays silent, but the seal's own stroke
  const to = Math.max(FW.t, FIN.lock - 0.05), jump = to - FW.t; FW.mute = (key) => key !== "lock";
  FW.t0 -= jump * 1000; for (const a of BSE.getAnimations({ subtree: true })) a.currentTime = to * 1000;
  S.tr = 0.8; finaleCineEnd(); annCut(Math.max(0, FW.ms - to * 1000));
};
FINALES.secrets = { name: FIN_TITLE, done: () => finaleDone(), show: finaleShow, sync: () => starSync() };
whenBuilt(starSync, { ms: 600 });
}
