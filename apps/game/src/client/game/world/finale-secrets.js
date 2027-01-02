import { whenBuilt } from "../engine/slices.js";
import { $, REDUCED, T, V, rng } from "../engine/boot.js";
import { S, Vox, add, cam, simT } from "../engine/three-setup.js";
import { CX, CZ, mountAt } from "./land.js";
import { brazierAt, flameAt } from "./flames.js";
import { keep } from "./castle.js";
import { SECRETS, critters } from "./surroundings.js";
import { villagers } from "../actors/people.js";
import { FX_GOLD, FX_TX, FX_WHITE, fxBall, fxDust, fxRing } from "../emotes/particles.js";
import { banner, bannerSet } from "./show-cloth.js";
import { borrow, calm, clamp01, easeOut, glows, shaft, shaftSet, smooth, through } from "./show-light.js";
import { FW_RISE, STUFF, WAY, casting, flock, rocket, rocketCubes } from "./show-voxels.js";
import { LOOKS, applySky, clouds, mixLook, mkLook, skyCur } from "./sky.js";
import { SECRET_T, cue, musicDuck } from "../sound/audio.js";
import { FINALES, annCut, cineDip, cineEnd, cineStart, trackAt } from "../ui/announce-queue.js";
import { BSE, FIN, FIN_TITLE, bannerPlay, finaleCtx, lookOf } from "../ui/banners.js";
import { base } from "../engine/loop.js";
import { html } from "../../ui/html.ts";

/* ---------- light in the world: the column over a secret just found, and the finale when the last one is (its screen half is in 76-banners.js) ----------
   The finale: a beam rises from every secret, they lean together over the keep, a crown forms; fires then run from the keep to the ramparts and
   on to the crest of the mountains, banners unroll, the night falls, fireworks, and a star is lit over the keep. The camera flies round it all. */
// Nothing here is built before it is needed, and none of it can be pointed at. What it is made of: show-light.js (beams, haloes, real lights),
// show-voxels.js (the crown, the fireworks), show-cloth.js (the banners).
let fxD;
let fxP;
let fxQ;
export let C_GOLD;
export let FIRE;
let DUST;
let DUST2;
// one loop for all of it, running only while something shines. FX_SHOWS: the other finales' own step (77-lieux.js, 78-archives.js), each (now) => still running
export const FX_SHOWS = [];
export let fxLive = false;
export function fxRun() { if (fxLive) return; fxLive = true; const step = () => { const now = performance.now(), a = secretLight(now), b = finaleStep(now), c = FX_SHOWS.map((f) => f(now)).some(Boolean); if (a || b || c) requestAnimationFrame(step); else fxLive = false; }; requestAnimationFrame(step); }

/* --- a secret found: a column of light where it is. It flickers low while the look gathers, shoots up on the burst, stays while you read, fades --- */
const SECRET_COL = { h: 70, up: 0.25, hold: 4.6, out: 1 }; // metres, then seconds from the burst
const SECW = { beam: null, glow: null, light: null, s: null, t0: 0 };
export function secretWorld(s) {
  if (REDUCED) return; SECW.beam ??= shaft(); SECW.glow ??= glows(1); SECW.light?.back(); SECW.light = borrow(1); SECW.s = s; SECW.t0 = performance.now(); fxRun();
  // a ball of stars and a ring of dust where it was
  setTimeout(() => { const { x, y, z } = s.at; fxBall(x, y + 1.8, z, 46, FX_GOLD, FX_WHITE, 7.5, FX_TX, 1.3, { add: 1 }); fxRing(x, y + 0.3, z, 26, FX_GOLD, FX_WHITE, 7, FX_TX, 0.9, { add: 1 }); fxDust(x, y + 0.2, z, 22, 4, DUST, DUST2); }, SECRET_T.burst * 1000);
}
function secretLight(now) {
  const s = SECW.s; if (!s) return false;
  const t = (now - SECW.t0) / 1000 - SECRET_T.burst, C = SECRET_COL;
  if (t > C.hold + C.out) { SECW.beam.visible = SECW.glow.m.visible = false; SECW.light.back(); SECW.light = null; SECW.s = null; return false; }
  const beat = calm() ? 0 : 1, h = t < 0 ? 2.5 + Math.sin(now / 40) * 0.8 * beat : C.h * easeOut(t / C.up), k = t < 0 ? 0.6 : 1 - clamp01((t - C.hold) / C.out), hit = t < 0 ? 0 : Math.exp(-t * 3.5) * beat;
  shaftSet(SECW.beam, fxP.copy(s.at), fxQ.copy(s.at).setY(s.at.y + h), t < 0 ? 0.6 : 1.5 + hit * 1.2, k, now / 1000, Math.min(h * 0.7, 40));
  SECW.glow.m.visible = true; SECW.glow.set(0, s.at.x, s.at.y + 1.2, s.at.z, 9 + hit * 10, C_GOLD, k * (0.5 + hit)); SECW.glow.done();
  SECW.light.set(0, s.at.x, s.at.y + 2.4, s.at.z, C_GOLD, k * (26 + 90 * hit), 26);
  return true;
}

/* --- the finale. Everything is a function of t (seconds from its start, FIN in 76-banners.js), so any moment can be shown still (bn=finale&bt=MS) --- */
const FIN_BEAM = { h: 150, up: 0.5, w: 4.6, gap: 0.3 }; // a beam: metres high, seconds to rise, metres wide; at most 0.3 s between two (fewer secrets do not stretch the wait)
const FIN_LEAN_S = 0.9;
let FIN_OUT; // the beams lean together in 0.9 s; the lights go out 1.4 s after the seal, in 1.2 s
// rockets: one every quarter of a second between the last chord and the seal, then five at once on the seal
let FIN_ROCKETS;
const FIN_SALVO = 5;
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
// one beacon: an iron basket (all of them in one piece: V_), its flame, and where its halo sits
function finBeacon(V_, x, y, z, size) {
  const f = flameAt(x, brazierAt(V_, x, y, z, size * 0.8) - size * 0.1, z, size, 5); f.traverse(through); f.visible = false;
  return { f, size, x, y: f.position.y, z, d: Math.hypot(x, z + 27) };
}
// the crown: gold on a band of stones, one for each secret, four arches over red velvet, and my eye on top. On a grid of 75 cm, 28 m across
const LILY = ["....#....", "...###...", "..##o##..", ".###o###.", "#.##o##.#", "##.###.##", ".#######.", "..#####..", "...###..."], STONES = ["#ff3b52", "#39c8ff", "#47e08a", "#b36bff", "#ffb02e"];
function crownCells(gems) {
  const out = new Map(), { gold, gem, cloth } = STUFF, put = (x, y, z, c, stuff = gold) => out.set(`${Math.round(x)},${Math.round(y)},${Math.round(z)}`, [Math.round(x), Math.round(y), Math.round(z), c, stuff]), R = 18, polar = (a, r, y, c, stuff) => put(Math.cos(a) * r, y, Math.sin(a) * r, c, stuff), N = 150;
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; // the two rims, the band between them and its chasing
    for (const y of [0, 1, 7, 8]) for (const r of [R, R + 1]) polar(a, r, y, y % 7 ? "#ffcf4a" : "#d9951c"); for (let y = 2; y < 7; y++) polar(a, R, y, (i + y) % 6 === 0 || (i - y + 60) % 6 === 0 ? "#ffe59a" : "#c07a12"); if (i % 5 === 0) polar(a, R + 2, 0, "#fff1c4"); if (i % 5 === 2) polar(a, R + 2, 8, "#fff1c4"); }
  // the velvet, under the arches
  for (let y = 7; y < 20; y++) { const r = 16.5 * Math.sqrt(1 - ((y - 7) / 13.5) ** 2), n = Math.ceil(r * 7); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, fold = Math.cos(a * 16) * 0.5; polar(a, r + fold, y, fold > 0 ? "#c4142c" : "#8c0d20", cloth); } }
  // around the band, from one point to the next: a lily of nine, a pearl on its spike
  for (let k = 0; k < 16; k++) { const a0 = (k / 16) * Math.PI * 2, lily = k % 2 === 0; if (lily) LILY.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === ".") return; const a = a0 + (i - 4) / (R + 1), y = 9 + LILY.length - 1 - j; polar(a, R + 1, y, ch === "o" ? "#ffeeb0" : i + j > 9 ? "#d9951c" : "#ffcf4a"); if (ch === "o") polar(a, R + 2, y, "#ffeeb0"); else polar(a, R, y, "#b87412"); }));
    else { for (let y = 9; y < 13; y++) for (const i of y < 11 ? [-1, 0, 1] : [0]) polar(a0 + i / R, R + 1, y, "#ffcf4a"); for (const [dy, r] of [[13, 1], [14, 1], [13, 2], [14, 2]]) for (const i of [-0.5, 0.5]) polar(a0 + i / R, R + r - 0.5, dy, "#fff6e4", gem); } }
  // the arches: from four lilies to the middle, edged with pearls
  for (let k = 0; k < 4; k++) { const a0 = (k / 4) * Math.PI * 2; for (let i = 0; i <= 44; i++) { const u = (i / 44) * Math.PI * 0.5, r = (R + 0.5) * Math.cos(u), y = 15 + 11 * Math.sin(u); for (const s of [-1, 0, 1]) put(Math.cos(a0) * r - Math.sin(a0) * s, y, Math.sin(a0) * r + Math.cos(a0) * s, s ? "#d9951c" : "#ffdc74"); if (i % 4 === 0) put(Math.cos(a0) * r, y + 1, Math.sin(a0) * r, "#fff6e4", gem); } }
  // on top: a collar, and my head with its eye, on both sides
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) put(x, 27, z, "#ffcf4a");
  for (let x = -4; x <= 4; x++) for (let y = 28; y <= 34; y++) for (let z = -2; z <= 2; z++) { if (Math.abs(x) < 4 && y > 28 && y < 34 && Math.abs(z) < 2) continue; const face = Math.abs(z) === 2, rim = Math.abs(x) === 4 || y === 28 || y === 34, slit = face && y === 31 && Math.abs(x) < 3; put(x, y, z, slit ? "#ff2c44" : rim ? "#fff3d0" : face ? "#1a1a24" : "#e8dcb8", slit ? gem : face && !rim ? cloth : gold); }
  for (const y of [35, 36]) put(0, y, 0, "#ff2c44", gem);
  // the stones of the band, each in its claws
  for (let k = 0; k < gems; k++) { const a0 = ((k + 0.5) / gems) * Math.PI * 2, c = STONES[k % STONES.length], big = gems <= 16 ? 2 : 1; for (let i = -big - 1; i <= big + 1; i++) for (let y = 4 - big - 1 + 0.5; y <= 5 + big; y++) { const q = Math.abs(i) + Math.abs(y - 4.5); if (q > big + 1.5) continue; polar(a0 + i / (R + 2), R + (q < big ? 3 : 2), y, q > big + 0.5 ? "#fff0bd" : c, q > big + 0.5 ? gold : gem); } }
  return [...out.values()];
}
const CROWN_CELL = 0.75, CROWN_IN = 1.15; // seconds it takes to gather, cube by cube, done on the last chord
const FIN_CUT = 0.2; // the cut to that camera and back: a dip to black, 0.2 s each side, like the arrival's
function finaleBuild() {
  if (FW.fw) return;
  // the fires, nearest to the keep first: its four spires, the rampart's corner towers and walls, then the crest all around (the pass keeps its own braziers)
  const V_ = new Vox();
  for (const [x, z] of [[-12, -41], [12, -41], [-12, -13], [12, -13]]) FW.fires.push(finBeacon(V_, x, keep.h + 9.9, z, 1.8));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) FW.fires.push(finBeacon(V_, sx * CX, sx > 0 && sz > 0 ? 17.3 : 22.2, sz * CZ, 2.4));
  for (const [x, z] of [[-26, -CZ + 1], [0, -CZ + 1], [26, -CZ + 1], [-CX + 1, -24], [-CX + 1, 0], [-CX + 1, 24], [CX - 1, -24], [CX - 1, 0], [CX - 1, 24], [-31, CZ - 1], [31, CZ - 1]]) FW.fires.push(finBeacon(V_, x, 8.1, z, 1.3));
  for (let a = 0; a < 360; a += FIN_BEACON_DEG) { const x = Math.cos((a * Math.PI) / 180) * FIN_RING, z = Math.sin((a * Math.PI) / 180) * FIN_RING; if (Math.abs(x) > 20 || z < 0) FW.fires.push(finBeacon(V_, x, mountAt(x, z), z, 5)); }
  FW.fireMax = Math.max(...FW.fires.map((f) => f.d)); FW.baskets = add(V_.build(false)); FW.baskets.traverse(through);
  FW.flags = FIN_BANNERS.map((b) => banner(b, b[5] === "z" ? Math.sign(b[2] + 27) : Math.sign(b[0])));
  // the crown that forms where the beams meet, from its band up
  FW.crown = casting(crownCells(SECRETS.length), CROWN_CELL, { far: 46, order: (x, y) => clamp01(y / 36) }); FW.crown.m.position.copy(FW.apex); FW.crown.m.visible = false; add(FW.crown.m);
  FW.glow = glows(FW.fires.length + 2 + FIN_ROCKETS + FIN_SALVO);
  // fireworks, each told in advance; the salvo of the seal has my face in the middle, turned to where the camera is by then
  const r = rng(505), cols = [["#ffc24a", "#fff0b8"], ["#ff4d6a", "#ffc24a"], ["#4fc8ff", "#e8fbff"], ["#b877ff", "#ff9ad8"], ["#52e6a0", "#fff0b8"]].map((p) => p.map((c) => new T.Color(c))), N = FIN_ROCKETS + FIN_SALVO, kinds = ["peony", "ring", "willow"];
  FW.fw = flock(N * rocketCubes + FW.fires.length * 10 + 260);
  for (let j = 0; j < N; j++) {
    const salvo = j >= FIN_ROCKETS, i = j - FIN_ROCKETS, at = salvo ? FIN.lock - FW_RISE : FIN.h2 + 0.1 + (j * (FIN.lock - FIN.h2 - 0.6)) / Math.max(1, FIN_ROCKETS - 1), mid = salvo && i === (FIN_SALVO - 1) / 2, [a, b] = mid ? [new T.Color("#fff3d8"), new T.Color("#ff2c44")] : cols[j % cols.length];
    // the camera stands south and west of the keep: across its view, not along it
    const rad = (FIN_CAM[3][1] * Math.PI) / 180, side = [Math.cos(rad), -Math.sin(rad)], off = salvo ? (i - (FIN_SALVO - 1) / 2) * 66 : (r() - 0.5) * 290, far = salvo ? (mid ? -30 : -60) : -90 + r() * 120;
    const k = { at, x: side[0] * off + Math.sin(rad) * far, z: -27 + side[1] * off + Math.cos(rad) * far, top: salvo ? (mid ? 150 : 122) : 84 + r() * 52, kind: mid ? "eye" : salvo ? "peony" : kinds[j % 3], a, b, face: [Math.sin(rad), Math.cos(rad)] };
    FW.rockets.push(k); rocket(FW.fw, k, r);
  }
  // the embers of each fire, for as long as it burns; then the gold that rains from the crown when it goes
  for (const f of FW.fires) { const t0 = fireAt(f); for (let i = 0; i < 10; i++) FW.fw.put(f.x + (r() - 0.5) * f.size * 0.6, f.y + f.size * 0.6, f.z + (r() - 0.5) * f.size * 0.6, (r() - 0.5) * f.size, f.size * (1.2 + r() * 1.4), (r() - 0.5) * f.size, FIRE, { at: t0 + i * 0.55 * r() + i * 0.45, life: 1.5 + r(), size: f.size * 0.09, drag: 0.5, seed: r() }); }
  for (let i = 0; i < 260; i++) { const g = r() * 6.2832, d = Math.sqrt(r()) * 26; FW.fw.put(Math.cos(g) * d, FW.apex.y + 4 - r() * 8, -27 + Math.sin(g) * d, 0, 0, 0, i % 4 ? C_GOLD : FIRE, { at: FIN.lock + r() * 1.6, life: 4, size: 0.55, fall: 9 + r() * 6, way: WAY.paper, seed: r() }); }
}
const fireAt = (f) => FIN_FIRE[0] + (f.d / FW.fireMax) * (FIN_FIRE[1] - FIN_FIRE[0]);
// once in a show: sounds and other things that are not a function of t
function finOnce(key, t, at, fn) { if (t >= at && !FW.done[key]) { FW.done[key] = true; if (FW.frozen == null && !FW.mute?.(key)) fn(); } }
function finaleDraw(t) {
  const B = FIN_BEAM, out = 1 - clamp01((t - FIN_OUT[0]) / FIN_OUT[1]), lean = smooth((t - FIN.h1) / FIN_LEAN_S), beat = calm() ? 0 : 1, hit = t > FIN.h2 ? Math.exp(-(t - FIN.h2) * 3) * beat : 0, on = t < FIN.end;
  FW.spots.forEach((p, i) => {
    const g = (FW.beams[i] ??= shaft()), k = easeOut((t - finBeamAt(i)) / B.up);
    fxQ.set(p.x, p.y + B.h * k, p.z).lerp(fxD.copy(FW.apex).setY(FW.apex.y + 3), lean);
    shaftSet(g, fxP.copy(p), fxQ, B.w * (1 - 0.25 * lean) * (1 + hit * 0.8), k > 0 ? out * (0.85 - 0.3 * lean + 0.5 * hit) : 0, t, (1 - lean) * 80 + 6);
  });
  // the crown gathers out of the light where they meet, turns, and runs down into the star at the end
  const C = FW.crown, ck = clamp01((t - FIN.h2 + CROWN_IN) / CROWN_IN), gone = smooth((t - FIN_OUT[0]) / FIN_OUT[1]), turn = t * 0.45;
  C.m.visible = ck > 0 && gone < 1; C.u.uK.value = ck; C.u.uOut.value = gone; C.u.uT.value = calm() ? 0 : t; C.m.rotation.y = turn; C.m.position.y = FW.apex.y - 3 + Math.sin(t * 2) * 0.5; C.u.uLit.value = 1 + hit * 0.7;
  C.u.uTo.value.set(0, keep.h + 14 - C.m.position.y, 0);
  // where they meet: a halo that swells on each chord and on the seal
  let fl = 0; for (const at of [FIN.h1 + FIN_LEAN_S * 0.8, FIN.h2, FIN.lock]) if (t > at) fl = Math.max(fl, Math.exp(-(t - at) * 4) * beat);
  const G = FW.glow; G.m.visible = on; G.set(0, FW.apex.x, FW.apex.y + 2, FW.apex.z, 60 + fl * 70, C_GOLD, lean * out * (0.35 + 1.1 * fl)); G.set(1, 0, keep.h + 14, -27, 30 * (1 + 2 * Math.exp(-Math.max(0, t - FIN.lock) * 3) * beat), C_GOLD, t > FIN.lock - 0.02 ? 0.8 * out : 0);
  // rockets: their cubes know where they are; each burst lights the sky round it for a moment, and the nearest ones the ground too
  FW.fw.at(t, on); let near = null; FW.rockets.forEach((k, j) => { const u = t - k.at - FW_RISE, f = u > 0 && u < 1.2 ? Math.exp(-u * 4.5) * beat : 0; G.set(2 + j, k.x, k.top, k.z, 90, k.a, f * 0.8); if (f > (near?.f ?? 0.02)) near = { k, f }; });
  const L = FW.light; if (L) { L.set(0, FW.apex.x, FW.apex.y - 14, FW.apex.z, C_GOLD, lean * out * (900 + 1500 * fl), 190, 1); if (near) L.set(1, near.k.x * 0.6, near.k.top * 0.7, near.k.z * 0.6, near.k.a, near.f * 1300, 240, 1); else L.set(1, 0, 90, 0, C_GOLD, 0, 1); }
  // everyone cheers: arms up, waving, from the last chord until the lights go out
  const cheer = t > FIN.h2 && t < FIN_OUT[0];
  if (cheer || FW.cheered) { villagers.forEach((p, i) => { const L = p.userData.limbs; if (L) L[2].rotation.x = L[3].rotation.x = cheer ? Math.PI + Math.sin(t * 11 + i) * 0.45 : 0; }); FW.cheered = cheer; }
  // the fire runs outward: each beacon catches when the wave reaches it, a little too big at first, then flickers
  FW.baskets.visible = on;
  FW.fires.forEach((f, i) => {
    const u = (t - fireAt(f)) / 0.35, k = u <= 0 ? 0 : (u < 1 ? easeOut(u) * (1 + 0.5 * Math.sin(u * Math.PI)) : 1) * out, fl = calm() ? 1 : 1 + Math.sin(t * 13 + i * 2.1) * 0.12;
    f.f.visible = k > 0.01; if (f.f.visible) f.f.scale.set(k, k * fl, k); G.set(2 + FW.rockets.length + i, f.x, f.y + f.size * 0.5, f.z, f.size * 7 * fl, FIRE, k * 0.75);
  });
  G.done();
  // the page's gems turn round the crown, wherever it is on the screen
  if (t > FIN.h2 - 0.1 && t < FIN.lock) { if (!FW.ring?.isConnected) FW.ring = document.querySelector(".bn-final .orbit"); if (FW.ring) { fxD.copy(FW.apex).setY(FW.apex.y + 8).project(cam); FW.ring.style.top = `${((1 - fxD.y) * 50).toFixed(2)}vh`; } } else FW.ring = null;
  // the banners unroll on the last chord (they overshoot and settle), hang in their folds, and roll back up with the lights
  FW.flags.forEach((g, i) => { const u = (t - FIN.h2 - i * 0.05) / FIN_BANNER_S; bannerSet(g, u <= 0 ? 0 : (u < 1 ? easeOut(u) * (1 + 0.07 * Math.sin(u * Math.PI)) : 1) * out); });
  // the star is lit over the keep when the seal lands: it bursts out, then keeps its size
  if (FW.star) { const u = (t - FIN.lock) / 0.6; FW.star.visible = u > 0; FW.star.scale.setScalar(u > 0 && u < 1 ? easeOut(u) * (1 + 1.2 * Math.sin(u * Math.PI)) : 1); }
  // the clouds thin out to let the night, the crown and the fireworks show
  const open = smooth(t / FIN_NIGHT_S) * (on ? out : 0); for (const c of clouds) c.scale.setScalar(Math.max(0.001, 1 - open)); 
  Object.assign(FXSKY, { k: Math.min(smooth(t / FIN_NIGHT_S), out), phase: "night", haze: FIN_HAZE, stars: 1 });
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
    const at = k.at + FW_RISE; finCamAt(at, fwTmp); const d = Math.hypot(fwTmp.x - k.x, fwTmp.y - k.top, fwTmp.z - k.z), salvo = j >= FIN_ROCKETS, less = -Math.min(8, (d / 150) * 6);
    // one burst in two has its low boom (all three of the middle of the salvo), the others their crackle; the salvo is announced by the mortars' thump
    if (salvo ? j - FIN_ROCKETS >= 1 && j - FIN_ROCKETS <= 3 : j % 2 === 0) finOnce("boom" + j, t, at + d / 343, () => cue(`finale-boom${1 + (j % 3)}`, salvo ? 0.92 : 1, salvo ? less + 2 : less));
    else finOnce("crk" + j, t, at + 0.15 + d / 343, () => cue("finale-crackle", 1, less));
    if (salvo && j === FIN_ROCKETS) finOnce("launch", t, k.at, () => cue("finale-launch"));
  });
}
export function finaleStep(now) {
  if (!FW.on) return false;
  const t = (FW.t = FW.frozen ?? (now - FW.t0) / 1000);
  if (t > FIN.end + 0.3 && FW.frozen == null) { cineEnd(FW); FW.cine = false; finaleDraw(FIN.end + 9); FXSKY.k = 0; FW.on = false; FW.light?.back(); FW.light = null; starSync(); return false; }
  // the first time, the whole show is drawn once under the black of the cut: what the graphics card must get ready (0.4 s) is not seen
  if (!FW.warm && FW.cine && t >= FIN_CUT / 2) { FW.warm = true; finaleDraw(FIN.h2 + 2.6); $("#cine b").style.opacity = 1; return true; }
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
  if (REDUCED && freeze == null) { cue("finale"); cue("finale-lock"); FW.star.visible = true; FW.starPose(); setTimeout(starSync, ms); return ms; }
  finaleBuild(); FW.spots = SECRETS.map((s) => s.at.clone()); FW.spots.forEach((_, i) => (FW.beams[i] ??= shaft())); FW.light ??= borrow(2);
  Object.assign(FW, { on: true, t0: performance.now(), t: freeze ?? 0, frozen: freeze, done: {}, mute: null, cine: true, ms });
  cineStart(FW); musicDuck(FIN.end); finaleDraw(FW.t);
  fxRun(); return ms;
}
/* --- what stays: a golden star turning over the keep's flag once every secret is found, and a line in the notebook --- */
const finaleDone = () => SECRETS.length > 0 && SECRETS.every((s) => s.found);
function starBuild() {
  if (FW.star) return;
  // a star of six points, cut in gold, in its halo, and a thread of light over it
  const cells = [], n = 7; for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) { const q = Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y)) + Math.sqrt(Math.abs(z)), in_ = (a, b, c) => Math.sqrt(Math.abs(a)) + Math.sqrt(Math.abs(b)) + Math.sqrt(Math.abs(c)) <= 2.9; if (q > 2.9 || (in_(x + 1, y, z) && in_(x - 1, y, z) && in_(x, y + 1, z) && in_(x, y - 1, z) && in_(x, y, z + 1) && in_(x, y, z - 1))) continue; const core = Math.abs(x) + Math.abs(y) + Math.abs(z) < 4; cells.push([x, y, z, core ? "#fff0b0" : "#ffc53d", core ? STUFF.gem : STUFF.gold]); }
  const g = new T.Group(), gem = casting(cells, 0.34), halo = glows(1), ray = shaft({ pool: false }), foot = V(0, keep.h + 14, -27), head = V(0, keep.h + 38, -27); g.add(gem.m); gem.m.frustumCulled = true; gem.m.geometry.boundingSphere = new T.Sphere(V(0, 0, 0), 3);
  g.position.set(0, keep.h + 13, -27); g.visible = false; FW.star = add(g);
  FW.starPose = () => { const on = g.visible; halo.m.visible = on; if (!on) { ray.visible = false; return; }
    gem.u.uT.value = simT; g.rotation.y = simT * 0.9; g.position.y = keep.h + 13 + Math.sin(simT * 1.6) * 0.3; halo.set(0, 0, g.position.y, -27, 15, C_GOLD, 0.55); halo.done(); shaftSet(ray, foot.setY(g.position.y), head.setY(g.position.y + 24), 0.8, 0.45, simT, 20); };
  critters.push({ tick: () => { if (!FW.on) { g.visible = finaleDone(); g.scale.setScalar(1); } FW.starPose(); } });
}
function starSync() { if (finaleDone()) starBuild(); if (FW.star) { FW.star.visible = finaleDone(); FW.starPose(); } }
// the notebook's line (75-places.js: drawBook)
export function bookFinale() { return finaleDone() ? html`<div class="allsec"><i></i><b>Tous les secrets trouvés le ${finaleCtx().date}</b><p>J'ai allumé une étoile au-dessus du donjon.</p></div>` : ""; }

export function init() {
C_GOLD = new T.Color("#ffc24a");
FIRE = new T.Color("#ff8a2e");
DUST = new T.Color("#d8c49a");
DUST2 = new T.Color("#8a7450");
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
FIN_CAM = [[0, 0, 252, 98, 12], [FIN.h1, -9, 158, 64, 30], [FIN.h2, -21, 160, 56, 74], [FIN.lock, -50, 300, 225, 145], [FIN.back + 0.4, -66, 322, 243, 155]]; // the beams' notes climb a major scale, two octaves at most
FW = { on: false, t0: 0, t: 0, frozen: null, cine: false, done: {}, beams: [], spots: [], apex: V(0, 104, -27), crown: null, glow: null, light: null, fw: null, baskets: null, rockets: [], star: null, fires: [], flags: [] };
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
