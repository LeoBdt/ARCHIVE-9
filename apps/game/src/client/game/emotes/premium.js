import { SEW } from "../world/sewers-hook.js";
import { REDUCED, T, V, pick } from "../engine/boot.js";
import { HASH, S, UNIT, Vox, cam, cv, dyn, hv, nearSolids } from "../engine/three-setup.js";
import { AC, BUF, BUS, ear, roomAt, snd } from "../sound/sound.js";
import { CAVE, groundAt, inSewer, mIdx, underCrypt } from "../world/land.js";
import { player, visitors } from "../actors/people.js";
import { walkers } from "../actors/villagers.js";
import { SKYV } from "../world/sky.js";
import { WXS } from "../world/weather.js";
import { AUDIO, MU, PREM_T, gainFor, nowS } from "../sound/audio.js";
import { LPOOL, L_, globalLight, lampPick } from "../world/lights.js";
import { EMOTES, EMO_HEAR, EMW, EW, eEase, eR, emoAnswers, emoBit, emoDef, emoDraw, emoEl, emoEnd, emoFree, emoPlay, emoPuff, emoRig, emoV } from "./emotes.js";
import { FXF, FXG, FXP, FX_TX, FX_WHITE, fxBall, fxComet, fxCut, fxDust, fxGo, fxHold, fxPut, fxRing } from "./particles.js";
import { ZONE_EM, ZM_OLD, zmDome, zmKill, zmTick } from "./zone.js";
import { MAP_EM } from "./map.js";
import { PH, over } from "../actors/physics.js";
import { SIT } from "../actors/seats.js";
import { CAM_CEIL } from "../camera/camera-rooms.js";
import { ROY } from "../shop/shop.js";
import { pnOn } from "../admin/panel-additions.js";
import { clk, puff } from "../engine/loop.js";
import { wheelNames } from "../ui/window-looks-late.js";
import { zcTick } from "./zone-camera.js";
import { OPT } from "../ui/options.js";
import { add as addHtml, html, put } from "../../ui/html.ts";

/* ---------- premium emotes: the wheel's second page (A, E, Tab or the mouse wheel while it is open) ---------- */
// Eight shows: a ball, a giant, a whale in the sky, an organ, the time stopped, the fireworks, a black hole, a flock of birds. Same law as the first
// page (85-emotes.js): only the figure's inside moves (its rig: place, size, whether it is seen), so the
// player's place, heading, collisions and camera never know: he is back where he started by construction, and a move key at any time ends it
// (premEnd; everything a show took is given back by premRestore). The height is cut to the free air over his head (premAir): under a ceiling it is played low.
// Phases and sounds: PREM_T and AUDIO.emotes (72-audio.js). Each emote is a pose(t) and a tick() fired ten times a second (bpm 600).
// prod: relayed like the others ({ id, at }). Nothing is bought: each one is the reward of something done in the game (report, lot 32).
export const PREM_CAP = 1200; // records kept at once for the points let go around figures (EMW.fx; the points themselves are one draw call, 85-emotes0-fx.js): twice the heaviest premium emote alone (emotetest « bits »), so two players' shows fit whole; over it the new ones are dropped
export const PREM = { objs: new Set(), fall: new Map(), hops: new Map(), flash: 0, glow: 0, dim: 0, shake: 0, tint: "#ffffff", lit: false, wheelAt: -9, seen: "", deep: 0, deepTint: "#ffffff", filt: "", filtSeen: "", todo: [], cols: {} };
const FIRE = ["#ffb061", "#f5d76e", "#fff1c9", "#ff4757"], GOLD = ["#f5d76e", "#ffe9a0", "#d9a93a"], LEAF = ["#4f8a3c", "#86b34f", "#b89a6a", "#d9cfb6"], DUST = ["#d9cfb6", "#b89a6a"];
export const pK = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), pOut = (k) => 1 - (1 - k) ** 3, pIn = (k) => k * k, T10 = (s) => Math.round(s * 10);
export const pSq = (r, s) => r.rig.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); // squash and stretch: the volume is kept
const pTurn = (r, k, n) => { r.rig.rotation.y = k >= 1 ? 0 : k * n * Math.PI * 2; }; // n whole turns, so it ends facing where it began
const pBounce = (r, w, a = 0.35) => pSq(r, 1 - a * Math.exp(-w * 7) * Math.cos(w * 17)); // a landing: squashed, then it rings out
const pExp = (w, k) => Math.exp(-Math.max(0, w) * k);

/* --- how high: the free air over someone's head --- */
export function premAir(p) {
  const { x, y, z } = p.position, b = roomAt(p.position), cave = CAVE.get(mIdx(x, z)); let top = y + 62;
  if (groundAt(x, z, y) > y + 1.9) return 0; // under the ground
  if (y < -1 && ((SEW.live ? SEW.has({ x, y, z }) : inSewer(x, z)) || underCrypt(x, z))) top = Math.min(top, -0.5); // the town's ground is the sewers' and the crypt's ceiling
  if (cave && cave[0] > y + 1.9) top = Math.min(top, cave[0]);
  if (b && b.h - CAM_CEIL > y + 1.9) top = Math.min(top, b.h - CAM_CEIL); // a hall's joists (87-rooms.js)
  for (const q of [...nearSolids(x, z), ...dyn]) if (over(q, x, z) && q[1] >= y + 1.9 && q[1] < top) top = q[1]; // a floor, a vault, a bridge above
  return Math.max(0, top - y - 2.5); // 2.5: the figure with its arms up
}
const premH = (e, want) => Math.min(want, (e.air ??= premAir(e.p)));
const premNear = (p) => (p === player ? 1 : Math.max(0, 1 - p.position.distanceTo(ear) / (EMO_HEAR * 2))); // someone else's show: felt up to twice the answering distance

/* --- what flies: the first page's bits, capped; some turn around their owner instead of falling --- */
function premBit(e, at, v, color, size, life, fall, flat = false) {
  if (EMW.fx.size >= PREM_CAP) return null; const h = emoBit(e.p, at, v, color, size, life, fall, flat); if (h) { h.own = e; if (h.i >= 0) FXP.own[h.i] = e; } return h;
}
// what turns around him instead of falling: no point of its own, it leaves a short stepped trail where it passes (premTick)
function premOrb(e, o, color, size, life, flat = false) {
  if (REDUCED || EMW.fx.size >= PREM_CAP || e.p.position.distanceTo(ear) > 48) return;
  EMW.fx.add({ i: -1, die: FXP.t + life, own: e, c: pC(color), c2: flat ? null : FX_WHITE, orb: { a: Math.random() * 6.28, vy: 0, rv: 0, ...o, c: e.p.position.clone(), rig: o.lift ? e.r.rig : null } });
}
// a world direction from two points of the figure's own space, covered in s seconds
function premBurst(e, at, n, colors, sp, fall = 3, life = 1.2, flat = false) {
  if (flat) { for (let j = 0; j < n; j++) { const y = 1 - (2 * (j + 0.5)) / n, r = Math.sqrt(1 - y * y), a = j * 2.4, k = sp * (0.8 + Math.random() * 0.4); premBit(e, at, [Math.cos(a) * r * k, y * k, Math.sin(a) * r * k], colors[j % colors.length], 0.13, life * (0.8 + Math.random() * 0.4), fall, true); } return; }
  if (REDUCED || e.p.position.distanceTo(ear) > 48) return; const w = premW(e, at[0], at[1], at[2]);
  fxBall(w.x, w.y, w.z, n, pC(colors[0]), pC(colors[1] ?? colors[0]), sp, FX_TX, life, { fall, own: e }); if (colors[2]) fxBall(w.x, w.y, w.z, n >> 1, pC(colors[2]), pC(colors[0]), sp * 0.55, FX_TX, life * 0.8, { fall, own: e, flash: FXG.star });
  EMW.fx.add({ i: -1, die: FXP.t + life, own: e });
}
function premDust(e, n, sp) { if (REDUCED || e.p.position.distanceTo(ear) > 48) return; const w = premW(e, 0, 0.12, 0); fxDust(w.x, w.y, w.z, n * 2, sp, pC(DUST[0]), pC(DUST[1]), FX_TX, { own: e }); EMW.fx.add({ i: -1, die: FXP.t + 0.8, own: e }); }

/* --- the bigger things (a ring that runs along the ground; each show's own are further down). Each lives `life` seconds, upd(k 0..1, dt, o) --- */
// a ring on the ground, drawn: the cells of a 40 × 40 grid that the circle crosses (a stepped circle, not a smooth one)
let PREM_RING;
export const premMat = (color, opacity = 1, glow = false) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, side: T.DoubleSide, blending: glow ? T.AdditiveBlending : T.NormalBlending });
function premObj(e, m, life, upd, done = null) { if (REDUCED) return null; m.traverse((o) => (o.raycast = () => { /* the pointer goes through */ })); EMW.box.add(m); const o = { e, m, t: 0, life, upd, done }; PREM.objs.add(o); upd(0, 0, o); return o; }
function premKill(o) { PREM.objs.delete(o); o.m.removeFromParent(); o.m.traverse((x) => { if (x.userData.key) x.geometry.dispose(); else x.material?.dispose(); if (x.isInstancedMesh) x.dispose?.(); }); } // a drawn part (Vox) shares the world's materials: only its geometry is its own
// a ring that runs along the ground from a place of his: drawn points, a star in two, that open at one speed and stop R away
function premRing(e, at, color, R, life = 0.6) {
  if (REDUCED || e.p.position.distanceTo(ear) > 48) return; const w = premW(e, at[0], at[1], at[2]), c = pC(color);
  fxRing(w.x, w.y, w.z, Math.round(14 + R * 5), c, FX_WHITE, R * 4, FX_TX * 2, life, { drag: 4, own: e }); EMW.fx.add({ i: -1, die: FXP.t + life, own: e });
}
// ARCHIVE-9's eye, 13 × 7 pixels: what the birds of « Nuée » draw in the air
export const PREM_EYE = ["....#####....", "..##.....##..", ".#...###...#.", "#...#####...#", ".#...###...#.", "..##.....##..", "....#####...."];

/* --- the screen and the world feel it: a flash and a dark rim (two overlays), the sky's light, a few pixels of shake on the canvas, the music bows.
   The camera itself is never touched. None of it with « reduce motion ». --- */
let premFx;
let premVig;
export function premFlash(e, v, tint) { if (!OPT.emoFlash) return; const k = v * premNear(e.p); if (REDUCED || k < 0.02) return; if (k >= PREM.flash) PREM.tint = tint; PREM.flash = Math.max(PREM.flash, k); PREM.glow = Math.max(PREM.glow, k); }
function premDim(e, v) { if (!REDUCED) PREM.dim = Math.max(PREM.dim, v * premNear(e.p)); }
export function premShake(e, v) { if (OPT.emoFlash && !REDUCED) PREM.shake = Math.max(PREM.shake, v * premNear(e.p)); }
// those standing near hop when the ground is struck, the further the later (the wave runs 14 m/s)
function premHop(p, R, amp) {
  for (const q of [...visitors, ...walkers.values(), player]) {
    const d = q.position.distanceTo(p.position); if (q === p || d > R || !q.userData.limbs || !q.parent || !q.visible || (EMW.on.has(q) && !EMW.on.get(q).d.re) || q.userData.seat || roomAt(q.position) !== roomAt(p.position)) continue;
    if (q === player && (SIT.q || S.st || S.tp || !PH.ground)) continue; PREM.hops.set(q, { t: -d / 14, amp: amp * (1 - (d / R) * 0.6) });
  }
}
function premLand(e, pw) {
  premRing(e, [0, 0.08, 0], "#f3f0e7", 2 + 5 * pw, 0.55); premDust(e, Math.round(8 + 14 * pw), 2 + 3 * pw); premShake(e, pw);
  if (!REDUCED) for (let j = 0; j < 1 + 3 * pw; j++) puff(e.p.position.clone().add(V(eR(1.5), 0.3, eR(1.5))), "#d9cfb6", 0.6 + pw * 0.4);
  if (pw >= 0.5) premHop(e.p, 3 + 5 * pw, 0.5 * pw);
}
// the show is over: those near cheer (the first page's own rule and odds, emoAnswers)
function premCheer(e) { if (e.answer || e.cheered) return; e.cheered = true; if (e.d.stop) premDo(() => { premRelease(e); emoAnswers(e.p, "hourra", e.sure); }); else emoAnswers(e.p, "hourra", e.sure); }
export function premHold(p, id, sure) { const e = EMW.on.get(p); if (!emoDef(id)?.prem) return false; if (e) e.sure = sure; return true; }
// cut short or over: his things go with him, and from the air he falls back to his feet
export function premEnd(e) {
  if (e.d.prem) premLetGo(e);
  if (ZM_OLD && e.show && !e.d.map) zmKill(e.show, e.show.t < e.d.span - 0.2);
}
function premLetGo(e) {
  const y = e.r.rig.position.y; premRestore(e);
  for (const o of [...PREM.objs]) if (o.e === e) premKill(o);
  for (const h of EMW.fx) if (h.own === e && h.orb) h.die = Math.min(h.die, FXP.t + 0.3);
  if (y > 0.3) PREM.fall.set(e.p, { r: e.r, y, v: 0 });
}
// What an emote may do to the sky's light (globalLight: everything the sky lights, as far as the eye goes) depends on its level. A proximity emote (this page)
// is a thing of a few metres: its light is its real lights, its flash and its dark rim. The sky's own it moves no more than the kingdom's places do among
// themselves outdoors (LUM, 82-lights.js: int from 0.95, the graveyard, to 1.3, the foothills; dose up to 0.55): k within [0.95 / 1.3, 1.3 / 0.95], dose 0.55 at most.
// A zone or map show opens the bound by how much of it reaches the one who watches (PREM.wide: zmSky, 85-emotes3-zone.js).
export const PROX_SKY = [0.73, 1.37, 0.55];
export function premTick(dt) {
  zmTick(dt); zmDome(dt);
  if (PREM.todo.length) for (const fn of PREM.todo.splice(0)) fn();
  for (const [p, f] of PREM.fall) {
    if (EMW.on.has(p) || !p.parent) { PREM.fall.delete(p); continue; }
    f.v += 80 * dt; f.y -= f.v * dt; // 80 m/s²: from the rocket's 12 m he is down in half a second, the walk is not held up
    if (f.y > 0) { f.r.rig.position.y = f.y; f.r.rig.scale.set(0.92, 1.18, 0.92); continue; }
    f.r.rig.position.y = 0; f.r.rig.scale.set(1, 1, 1); PREM.fall.delete(p); const [name, db] = AUDIO.premium.land; snd(name, p.position, gainFor(name, db), 1, "world");
    emoPuff(p, 0, 10, 2.2);
  }
  for (const [q, h] of PREM.hops) {
    const r = (!EMW.on.has(q) || EMW.on.get(q).d.re) && q.parent && emoRig(q); if (!r) { PREM.hops.delete(q); continue; }
    h.t += dt; if (h.t >= 0.4) { r.rig.position.y = 0; PREM.hops.delete(q); } else if (h.t > 0 && !PREM.fall.has(q)) r.rig.position.y = Math.sin((h.t / 0.4) * Math.PI) * h.amp;
  }
  for (const o of [...PREM.objs]) { o.t += dt; if (o.t >= o.life || !o.e.p.parent) { const done = o.t >= o.life && o.done; premKill(o); if (done) done(); } else o.upd(o.t / o.life, dt, o); }
  for (const h of EMW.fx) { const o = h.orb; if (!o) continue; o.a += o.w * dt; o.y += o.vy * dt; o.r += o.rv * dt; fxPut(o.c.x + Math.cos(o.a) * o.r, o.c.y + o.y + (o.rig ? o.rig.position.y : 0), o.c.z + Math.sin(o.a) * o.r, 0, 0, 0, h.c, h.c2, FX_TX * 2, 0.22, 0, 0, FXG.dot, FXF.snap | FXF.steps, 0, 0, 1, h.own); }
  if (!S.mute) for (const e of EMW.on.values()) if (e.d.prem && e.p.position.distanceTo(ear) < EMO_HEAR) MU.duckUntil = Math.max(MU.duckUntil, nowS() + 0.5);
  // the screen. A storm's own lightning keeps the sky's light for itself (61-weather.js)
  const lit = PREM.glow > 0.02 || PREM.dim > 0.02 || PREM.deep > 0.02, deep = PREM.deep > PREM.glow;
  if (lit && !WXS.strike) { const w = PREM.wide, k = (1 - 0.4 * PREM.dim) * (1 - 0.8 * PREM.deep) * (1 + 1.6 * PREM.glow * (S.room ? 0.4 : 1)), dose = deep ? PREM.deep * 0.7 : PREM.glow * 0.5;
    PREM.sky[0] = Math.min(PROX_SKY[1] + 9 * w, Math.max(PROX_SKY[0] * (1 - w), k)); PREM.sky[1] = Math.min(PROX_SKY[2] + w, dose); globalLight(PREM.sky[0], deep ? PREM.deepTint : PREM.tint, PREM.sky[1]); SKYV.settle = Math.max(SKYV.settle, 0.1); PREM.lit = true; }
  else if (PREM.lit && !lit) { PREM.lit = false; PREM.wide = 0; PREM.sky[0] = 1; PREM.sky[1] = 0; if (!WXS.strike) { globalLight(); SKYV.settle = Math.max(SKYV.settle, 0.1); } }
  const sh = PREM.shake > 0.03 ? PREM.shake * 6 : 0, seen = `${Math.min(0.6, PREM.flash * 0.6).toFixed(2)} ${PREM.tint} ${Math.min(0.8, PREM.dim).toFixed(2)} ${sh ? Math.round(eR(2) * sh) + "," + Math.round(eR(2) * sh) : ""}`; // 6 px at most: the canvas slides, its edge shows the page's black for a frame
  if (seen !== PREM.seen) { const [f, tint, d, xy] = (PREM.seen = seen).split(" "); premFx.style.opacity = f; premFx.style.background = tint; premVig.style.opacity = d; cv.style.transform = xy ? `translate(${xy.replace(",", "px,")}px)` : ""; }
  if (PREM.filt !== PREM.filtSeen) cv.style.filter = PREM.filtSeen = PREM.filt; PREM.filt = ""; // asked for again by the pose at every frame: it goes with the show
  PREM.deep *= Math.exp(-dt * 3); if (PREM.deep < 0.01) PREM.deep = 0;
  PREM.flash *= Math.exp(-dt * 6); PREM.glow *= Math.exp(-dt * 5); PREM.dim *= Math.exp(-dt * 3); PREM.shake *= Math.exp(-dt * 7);
  if (PREM.flash < 0.01) PREM.flash = 0; if (PREM.glow < 0.01) PREM.glow = 0; if (PREM.dim < 0.01) PREM.dim = 0;
  zcTick(dt);
}


/* --- what the seven new shows share: real lights borrowed from the lamps, a sky held dark and tinted, sounds that stop with the show, neighbours who play along --- */
export const PREM_LIGHTS = 4; // real lights away from the lamps at once, out of their 11: 3 for one show (Bal, Orgue, Arrêt) and 1 of someone else's; the street keeps 7, its 6 posts in sight and a window
const BALC = ["#ff4757", "#5ef1ff", "#f5d76e", "#c4a0ff", "#3ddc84", "#ff8a3c"];
let PREM_CONE;
let PREM_BALL; // a spot's cone: its tip at the origin, one metre down
let PREM_DN;
let PREM_D;
let PREM_M;
let PREM_COL;
let PREM_S;
export const pC = (c) => (PREM.cols[c] ??= new T.Color(c));
const premW = (e, x, y, z) => e.p.localToWorld(emoV.set(x, y, z));
export const premDo = (fn) => PREM.todo.push(fn); // what touches someone else's emote waits for the end of the tick (emoTick walks a copy of the list)
// how far from him a show may spread: in a room, up to half a metre from its walls
// the whale and the eye have a front: each screen turns it to its own camera. Returns the turn from his own heading; premTo(e, a, x, z, out) = that place in his own space
const premFace = (e, g) => { g.rotation.y = Math.atan2(cam.position.x - g.position.x, cam.position.z - g.position.z); return g.rotation.y - e.p.rotation.y; };
const premReach = (e, want) => { const b = roomAt(e.p.position), { x, z } = e.p.position; return b ? Math.max(0.6, Math.min(want, x - b.x0 - 0.5, b.x0 + b.w - x - 0.5, z - b.z0 - 0.5, b.z0 + b.d - z - 0.5)) : want; };
// the lamps that burn nothing first, then those that burn the furthest from him. Given back by premRestore
function premLights(e, n) {
  e.lights = []; if (premNear(e.p) <= 0) return; let out = LPOOL.filter((l) => l.userData.prem).length;
  const d = (l) => (l.userData.s ? -l.userData.s.p.distanceTo(e.p.position) : -1e9);
  for (const l of LPOOL.slice(1).filter((l) => !l.userData.prem).sort((a, b) => d(a) - d(b))) { if (e.lights.length >= n || out >= PREM_LIGHTS) break; Object.assign(l.userData, { s: null, k: 0, off: false, prem: e }); l.intensity = 0; e.lights.push(l); out++; }
}
function premLit(e, j, x, y, z, color, i, d = 16) { const l = e.lights?.[j]; if (!l) return; l.position.copy(premW(e, x, y, z)); l.color.copy(pC(color)); l.intensity = Math.max(0, i) * premNear(e.p); l.distance = d; }
// the sky's light held down and tinted while a pose asks for it (it lets go by itself, premTick); by night there is less to take
function premDeep(e, v, tint) { const k = v * premNear(e.p) * (1 - 0.4 * L_.lamp); if (k >= PREM.deep) { PREM.deep = k; PREM.deepTint = tint; } }
function premSnd(e, name, db, rate) {
  if (!AC || S.mute || !BUF[name]) return; const at = e.p.position, d = at.distanceTo(ear); if (d > 48) return;
  const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = BUF[name]; s.playbackRate.value = rate; g.gain.value = (gainFor(name, db) * (roomAt(at) !== roomAt(ear) ? 0.5 : 1)) / (1 + (d / 8) ** 2);
  s.connect(g); g.connect(BUS.world); s.start(); (e.snds ??= []).push([s, g]);
}
// the new shows' clock: their sounds are fired from here (so they stop with the show), and a show ends if its room is left
function premCue(e, i) {
  if (i === 0) { e.room = roomAt(e.p.position); e.air ??= premAir(e.p); premDo(() => premWatch(e)); } else if (roomAt(e.p.position) !== e.room) { premDo(() => EMW.on.get(e.p) === e && emoEnd(e.p)); return; }
  for (const c of AUDIO.emotes[e.d.id]) if (T10(c[2] ?? 0) === i) premSnd(e, c[0], c[1], c[3] ?? 1);
}
// those near stop and watch (premWatch, at the start), and play along when the show says so: a pose of theirs for a while (premReact). They are let go by premRelease
export const PREM_MODE = {
  bal(r, t) { const b = (t * 124) / 60, s = Math.sin(b * Math.PI); r.rig.position.y = Math.abs(s) * 0.14; r.head.rotation.z = -s * 0.18; r.head.rotation.x = 0.15 * Math.abs(s); r.rig.rotation.z = s * 0.1; r.torso.rotation.y = Math.sin((b * Math.PI) / 2) * 0.4; r.arm.rotation.z = -1.2 - 1.2 * Math.max(0, s); r.lamp.rotation.z = 1.2 + 1.2 * Math.max(0, -s); r.l0.rotation.x = s * 0.3; r.l1.rotation.x = -s * 0.3; },
  peur(r, t) { const k = eEase(t / 0.25); r.torso.rotation.x = -0.35 * k; r.head.rotation.x = -0.35 * k; r.head.rotation.z = Math.sin(t * 31) * 0.06 * k; r.arm.rotation.set(-2.6 * k, 0, -0.4 * k); r.lamp.rotation.set(-2.6 * k, 0, 0.4 * k); r.rig.rotation.z = Math.sin(t * 40) * 0.03; r.l0.rotation.x = 0.3 * k; },
  ciel(r, t) { const k = eEase(t / 0.5); r.torso.rotation.x = -0.22 * k; r.head.rotation.x = -0.6 * k; r.head.rotation.y = Math.sin(t * 0.7) * 0.25 * k; r.arm.rotation.set(-2.7 * k, 0, -0.2 * k); r.rig.rotation.z = Math.sin(t * 1.3) * 0.04 * k; },
  fige(r) { r.head.rotation.y = 0.5; r.head.rotation.x = -0.15; r.l0.rotation.x = 0.6; r.l1.rotation.x = -0.6; r.arm.rotation.x = -0.55; r.lamp.rotation.x = 0.45; r.torso.rotation.x = 0.1; r.rig.position.y = 0.1; }, // caught mid-step
  tire(r, t) { const k = eEase(t / 0.4); r.torso.rotation.x = 0.5 * k; r.head.rotation.x = -0.5 * k; r.arm.rotation.x = r.lamp.rotation.x = -1.5 * k; r.rig.rotation.z = Math.sin(t * 23) * 0.06 * k; r.l0.rotation.x = -0.4 * k; r.l1.rotation.x = 0.5 * k; },
};
export const PREM_RE = [{ id: "r_voir", re: true, bpm: 60, beat() { /* no beat of its own */ }, pose(r, b, t, e) {
  const s = e.show, m = s && EMW.on.get(s.p) === s && s.t < s.modeEnd && PREM_MODE[s.mode]; if (!m) { r.torso.rotation.x = -0.06; r.head.rotation.x = -0.12; return; }
  m(r, s.t - s.modeAt); const o = eEase((s.modeEnd - s.t) / 0.25); if (o < 1) { for (const x of [r.rig, r.torso, r.head, r.arm, r.lamp, r.l0, r.l1]) x.rotation.set(x.rotation.x * o, x.rotation.y * o, x.rotation.z * o); r.rig.position.y *= o; }
} }];
function premRelease(e) { if (!e.re) return; for (const q of e.re) if (EMW.on.get(q)?.d.re) emoEnd(q); e.re.clear(); }
// 12 m (EMO_HEAR and a half): from further a show is a light in the street, not something you stop for
function premWatch(e) {
  if (EMW.on.get(e.p) !== e || e.answer) return;
  for (const q of [...visitors, ...walkers.values()]) if (q !== e.p && emoFree(q) && q.position.distanceTo(e.p.position) < EMO_HEAR * 1.5 && roomAt(q.position) === roomAt(e.p.position)) { const x = emoPlay(q, "r_voir", { answer: true, to: e.p, dur: e.dur - e.s }); if (x) { x.show = e; (e.re ??= new Set()).add(q); } }
}
function premReact(e, mode, dur) { e.mode = mode; e.modeAt = e.t; e.modeEnd = e.t + dur; }
// ONE way out for every show, whatever ends it (a move key, a « poste », a teleport, a bench, a room left, the page hidden, its own end): emoEnd → premEnd → here.
// The scale and the limbs are emoRest's, right after; the sky lets go by itself (premTick); the things and the turning bits are premEnd's
function premRestore(e) {
  e.r.rig.visible = true;
  if (e.lights?.length) { for (const l of e.lights) { l.userData.prem = null; l.intensity = 0; } lampPick(); } e.lights = null;
  if (e.snds && AC) for (const [s, g] of e.snds) { g.gain.setTargetAtTime(0, AC.currentTime, e.s < e.dur ? 0.06 : 0.15); s.stop(AC.currentTime + 0.6); } e.snds = null;
  for (const h of EMW.fx) if (h.own === e && h.tied) { fxCut(h.i, 0.3); h.die = Math.min(h.die, FXP.t + 0.3); }
  if (e.re?.size) premDo(() => premRelease(e));
  if (e.grey) { PREM.filt = ""; cv.style.filter = PREM.filtSeen = ""; }
}

/* Bal: the floor of lit tiles (one instanced mesh), the mirror ball and the dots it throws (two more), four spots */
function premBal(e, T_) {
  if (REDUCED) return;
  const g = new T.Group(), R = premReach(e, 3.5), ts = (R * 2) / 7, yB = Math.min(4.6, e.air + 1.8), bs = yB < 3 ? 0.55 : 1, per = 60 / 124, Rd = roomAt(e.p.position) ? R + 0.4 : 8, top = Math.min(yB + 2.5, 9);
  g.position.copy(premW(e, 0, 0, 0)); g.rotation.y = e.p.rotation.y;
  const floor = new T.InstancedMesh(UNIT, premMat("#ffffff", 0), 49), ball = new T.InstancedMesh(UNIT, premMat("#ffffff"), 60), dots = new T.InstancedMesh(UNIT, premMat("#ffffff", 0.85, true), 40), core = new T.Mesh(UNIT, premMat("#6b6b78"));
  for (const im of [floor, ball, dots]) im.frustumCulled = false;
  for (let j = 0; j < 49; j++) floor.setMatrixAt(j, PREM_M.makeScale(ts * 0.92, 0.05, ts * 0.92).setPosition(((j % 7) - 3) * ts, 0.17, (((j / 7) | 0) - 3) * ts));
  for (let j = 0; j < 60; j++) { const y = 1 - (2 * (j + 0.5)) / 60, r = Math.sqrt(1 - y * y), a = j * 2.4; ball.setMatrixAt(j, PREM_M.makeScale(0.2, 0.2, 0.2).setPosition(Math.cos(a) * r * 0.55, y * 0.55, Math.sin(a) * r * 0.55)); ball.setColorAt(j, PREM_COL.set(j % 3 ? "#e9e9ee" : j % 2 ? "#8fb7ff" : "#ffffff")); }
  const spots = [0, 1, 2, 3].map((j) => { const m = new T.Mesh(PREM_CONE, premMat(BALC[j], 0, true)), d = new T.Mesh(UNIT, premMat(BALC[j], 0, true)); g.add(m, d); return [m, d]; });
  core.scale.setScalar(0.72 * bs); ball.scale.setScalar(bs); g.add(floor, core, ball, dots);
  premObj(e, g, T_.dur - 0.1, (k, dt, o) => {
    const t = o.t, on = eEase(pK(t, 0.2, T_.drop)) * (1 - eEase(pK(t, T_.end, T_.end + 0.7))), b = (t - T_.beat) / per, bn = Math.floor(b), live = t >= T_.beat && t < T_.end, hit = live ? Math.exp(-(b - bn) * 3) : 0;
    // each tile has one of six colours; the pattern steps on the beat and half of them flash with it
    for (let j = 0; j < 49; j++) { const ix = j % 7, iz = (j / 7) | 0; floor.setColorAt(j, PREM_COL.copy(pC(BALC[live ? (ix * 3 + iz * 5 + bn * (1 + (j % 3))) % 6 : (ix + iz) % 6])).multiplyScalar(live ? 0.3 + 0.7 * hit * ((ix + iz + bn) % 2 ? 1 : 0.35) : 0.3)); }
    floor.instanceColor.needsUpdate = true; floor.material.opacity = 0.88 * on;
    const drop = pOut(pK(t, T_.drop - 0.6, T_.beat)) * (1 - pIn(pK(t, T_.end, T_.end + 0.8))), by = yB + 14 * (1 - drop), rot = t * 1.6;
    ball.position.y = core.position.y = by; ball.rotation.y = rot; core.rotation.y = rot;
    // the dots: 40 rays from the ball, turning with it, each seen where it lands: on the ground, or on a round wall Rd away
    for (let j = 0; j < 40; j++) {
      const y = 0.55 - (1.5 * (j + 0.5)) / 40, r = Math.sqrt(1 - y * y), a = j * 2.4 + rot * 0.6, dx = Math.cos(a) * r, dz = Math.sin(a) * r; let s = y < -0.05 ? yB / -y : 1e9, sz = drop > 0.95 ? 0.24 : 0;
      if (s * r > Rd) { s = Rd / r; if (yB + y * s > yB + 2.5) sz = 0; }
      dots.setMatrixAt(j, PREM_M.makeScale(sz, sz, sz).setPosition(dx * s, Math.max(0.2, yB + y * s), dz * s));
    }
    dots.instanceMatrix.needsUpdate = true; dots.material.opacity = 0.85 * on;
    spots.forEach(([m, d], j) => {
      const sx = j % 2 ? R : -R, sz = j < 2 ? R : -R, tx = Math.cos(t * 1.3 + j * 1.57) * R * 0.8, tz = Math.sin(t * 0.9 + j * 2.1) * R * 0.8, len = PREM_D.set(tx - sx, 0.2 - top, tz - sz).length();
      m.position.set(sx, top, sz); m.quaternion.setFromUnitVectors(PREM_DN, PREM_D.multiplyScalar(1 / len)); m.scale.set(len * 0.13, len, len * 0.13); m.material.opacity = 0.2 * on * drop;
      d.position.set(tx, 0.21, tz); d.scale.set(1.5, 0.03, 1.5); d.material.opacity = 0.45 * on * drop;
    });
  });
}
/* Géant: the ground cracks under each foot: six cracks of two strokes, dark with a hot seam */
const premBig = (e) => Math.max(1.3, Math.min(4.5, ((e.air ??= premAir(e.p)) + 2.5) / 2.4)); // 4.5 times in the open air; under a ceiling, what keeps his head under it (he is 2.4 m with his hat)
function premCracks(e, x, S) {
  if (REDUCED) return;
  const g = new T.Group(), dark = premMat("#0a0a0d", 0.9), hot = premMat("#ff8a3c", 0.9, true), k = 0.5 + S / 4.5; g.position.copy(premW(e, x, 0.15, 0.2)); g.rotation.y = Math.random() * 6.28;
  for (let j = 0; j < 6; j++) { let a = (j / 6) * 6.28 + eR(0.4), px = 0, pz = 0;
    for (let s = 0; s < 2; s++) { const L = (1.2 + Math.random() * 1.3) * k, cx = px + (Math.sin(a) * L) / 2, cz = pz + (Math.cos(a) * L) / 2;
      for (const [mat, w, y] of [[dark, 0.2, 0], [hot, 0.07, 0.02]]) { const m = new T.Mesh(UNIT, mat); m.scale.set(w / (s + 1), 0.03, L); m.position.set(cx, y, cz); m.rotation.y = a; g.add(m); }
      px += Math.sin(a) * L; pz += Math.cos(a) * L; a += eR(1.4); } }
  premObj(e, g, 3.2, (q, dt, o) => { dark.opacity = 0.9 * (1 - q * q); hot.opacity = Math.exp(-o.t * 2.2); });
}
/* Baleine: 26 × 10 pixels of whale, one instanced mesh, swimming across the sky; under it, ripples of light on the ground (a second one) */
const PREM_WHALE = [".................######...", "..#...........###########.", ".##.........##############", "###.......###########.####", "####....##################", ".#####################ooo.", "..######.ooooooooooooooo..", "...##.....ooooooooooooo...", "..............##o.........", "...............##........."];
function premWhale(e, T_) {
  if (REDUCED) return;
  const cells = []; PREM_WHALE.forEach((row, y) => [...row].forEach((c, x) => c !== "." && cells.push([x - 13, 5 - y, c === "o"])));
  // a pixel of 0.55 m in the open (a whale of 14 m); under a ceiling it shrinks to swim between his hat and the joists
  const air = e.air, px = Math.min(0.55, Math.max(0.1, (air + 1.2) / 14)), sc = px / 0.55, yW = Math.min(6.5, air + 2.2 - 5 * px), far = roomAt(e.p.position) ? premReach(e, 6) + 13 * px : 24, n = cells.length, WZ = -Math.min(6, premReach(e, 6)); // 6.5 m up and 6 m behind him from where you look: over his head on the screen, not out of it
  const im = new T.InstancedMesh(UNIT, premMat("#ffffff", 0), n), ca = new T.InstancedMesh(UNIT, premMat("#5ef1ff", 0, true), 24), g = new T.Group(); im.frustumCulled = ca.frustumCulled = false;
  cells.forEach((c, j) => im.setColorAt(j, PREM_COL.set(c[2] ? "#e6fbff" : c[1] > 2 ? "#8fd0ff" : "#4aa3ff")));
  g.add(im, ca); g.position.copy(premW(e, 0, 0, 0)); e.wyaw = premFace(e, g); e.wz = WZ; e.wpx = px;
  premObj(e, g, T_.gone + 1 - T_.come, (k, dt, o) => {
    const t = o.t, x0 = -far + 2 * far * k, op = eEase(t / 1.2) * eEase((o.life - t) / 1.2); e.wx = x0; e.wy = yW;
    for (let j = 0; j < n; j++) { const c = cells[j], ph = t * 2.2 - c[0] * 0.3, tail = Math.max(0, -c[0] - 4) / 9; // the tail beats more than the head
      im.setMatrixAt(j, PREM_M.makeScale(px, px, px * 2.4).setPosition(x0 + c[0] * px, yW + c[1] * px + Math.sin(ph) * px * (0.5 + 2.2 * tail), WZ + Math.cos(ph) * px * 0.3)); }
    im.instanceMatrix.needsUpdate = true; im.material.opacity = 0.94 * op;
    for (let j = 0; j < 24; j++) { const a = j * 2.4 + t * 0.4, rr = (1 + (j % 6) * 0.9) * Math.max(0.4, sc), w = 0.5 + 0.5 * Math.sin(t * 3 + j * 1.7); ca.setMatrixAt(j, PREM_M.makeScale(1.6 * w * Math.max(0.4, sc), 0.02, 0.32).setPosition(x0 * 0.5 + Math.cos(a) * rr, 0.17, WZ * 0.5 + Math.sin(a) * rr)); }
    ca.instanceMatrix.needsUpdate = true; ca.material.opacity = 0.4 * op;
  });
}
/* Orgue: nine stone pipes in a half-circle behind him, the tallest in the middle; each has a lit lip and a beam (a white core in a coloured sheath) */
const ORGC = ["#c4a0ff", "#5ef1ff", "#3ddc84", "#f5d76e", "#ff4757"], ORG_ON = [[0, 2, 4, 6, 8], [1, 3, 5, 7], [0, 1, 4, 7, 8], [0, 1, 2, 3, 4, 5, 6, 7, 8]];
const orgNow = (t, T_) => (t >= T_.fin ? 4 : Math.max(0, T_.chords.findLastIndex((c) => t >= c))); // which chord sounds
const orgHit = (t, T_, j) => { let v = 0; T_.chords.forEach((c, n) => { if (t >= c && (j < 0 || ORG_ON[n].includes(j))) v = Math.max(v, Math.exp(-(t - c) * 2.5)); }); const w = t - T_.fin; return w >= 0 ? Math.max(v, w < 2 ? 0.8 + 0.2 * Math.sin(t * 20 + j) : Math.exp(-(w - 2) * 3)) : v; };
function premOrgan(e, T_) {
  const R = Math.min(2.6, premReach(e, 2.6)), air = e.air; e.org = [];
  for (let j = 0; j < 9; j++) { const a = (((j - 4) / 4) * 100 * Math.PI) / 180, h = Math.min(air + 2, 2.4 + 2.8 * (1 - Math.abs(j - 4) / 4)); e.org.push([Math.sin(a) * R, h, -Math.cos(a) * R, Math.max(0.3, Math.min(26, air + 2.3 - h))]); }
  if (REDUCED) return;
  const g = new T.Group(); g.position.copy(premW(e, 0, 0, 0)); g.rotation.y = e.p.rotation.y;
  // a pipe, drawn on the grid of 16 a metre: a narrow foot on a stone plinth, the body in two tones of tin, the mouth (a dark slot under a brass lip) turned
  // to the organist, brass rings at the foot, the mouth and the rim, the open top dark inside. One mesh a pipe
  const pipes = e.org.map(([x, h, z, L], j) => {
    const pg = new T.Group(), v = new Vox(), w = j === 4 ? 0.5 : 0.4375, f = w / 2, tin = j % 2 ? "#9a98a8" : "#8d8a99", dk = "#5f5d6b", brass = "#d9a93a", mk = (sx, sy, y) => { const m = new T.Mesh(UNIT, premMat("#ffffff", 0, true)); m.scale.set(sx, sy, sx); m.position.y = y; pg.add(m); return m; };
    v.surf = false; v.box(-f - 0.0625, 0, -f - 0.0625, w + 0.125, 0.125, w + 0.125, "#6b6875").box(-f + 0.0625, 0.125, -f + 0.0625, w - 0.125, 0.5, w - 0.125, dk).box(-f, 0.625, -f, w, h - 0.625, w, tin);
    v.box(-f - 0.02, 0.625, -f - 0.02, w + 0.04, 0.0625, w + 0.04, brass).box(-f - 0.02, 1.0625, -f - 0.02, w + 0.04, 0.0625, w + 0.04, brass).box(-f - 0.02, h - 0.125, -f - 0.02, w + 0.04, 0.0625, w + 0.04, brass);
    v.box(-f + 0.0625, 0.8125, f, w - 0.125, 0.1875, 0.02, "#16161c").box(-f + 0.0625, 1, f, w - 0.125, 0.0625, 0.04, "#f5d76e").box(-f + 0.0625, h - 0.0625, -f + 0.0625, w - 0.125, 0.07, w - 0.125, "#16161c");
    for (let y = 1.5; y < h - 0.3; y += 0.75) v.box(-f - 0.005, y, -f - 0.005, w + 0.01, 0.0625, w + 0.01, dk); // the seams of the tin
    const body = v.build(false); pg.add(body); const lip = mk(w + 0.16, 0.125, h), sh = mk(0.5, L, h + L / 2), core = mk(0.125, L, h + L / 2);
    pg.position.set(x, 0, z); pg.rotation.y = Math.atan2(-x, -z); g.add(pg); return { pg, lip, sh, core, L };
  });
  premObj(e, g, T_.dur - 0.1, (k, dt, o) => {
    const t = o.t, cur = orgNow(t, T_);
    pipes.forEach((p, j) => {
      const d = Math.abs(j - 4) * 0.1, rise = pOut(pK(t, T_.rise + d, T_.rise + 0.5 + d)) * (1 - pIn(pK(t, T_.down, T_.down + 0.6))), v = orgHit(t, T_, j) * rise, col = pC(cur === 4 ? ORGC[(Math.floor(t * 6) + j) % 5] : ORGC[cur]);
      p.pg.scale.y = Math.max(0.001, rise); p.lip.material.color.copy(col); p.sh.material.color.copy(col); p.lip.material.opacity = (0.25 + 0.75 * v) * rise; p.sh.material.opacity = 0.4 * v; p.core.material.opacity = 0.9 * v; p.sh.scale.set(0.3 + 0.4 * v, p.L, 0.3 + 0.4 * v);
    });
  });
}
/* Arrêt: a clock face of light on the ground, its hands run down and stop with the time; the after-images he leaves */
function premClock(e, T_) {
  if (REDUCED) return;
  const g = new T.Group(), R = Math.min(4.5, premReach(e, 4.5)), face = premMat("#bfe9ff", 0, true), hand = premMat("#ffffff", 0, true), ring = new T.Mesh(PREM_RING, face), h1 = new T.Group(), h2 = new T.Group();
  g.position.copy(premW(e, 0, 0.16, 0)); g.rotation.y = e.p.rotation.y; ring.scale.set(R, 1, R); g.add(ring);
  for (let j = 0; j < 12; j++) { const m = new T.Mesh(UNIT, face), a = (j / 12) * 6.283, L = (j % 3 ? 0.08 : 0.18) * R; m.scale.set(0.12, 0.03, L); m.position.set(Math.sin(a) * (R * 0.8 - L / 2), 0, Math.cos(a) * (R * 0.8 - L / 2)); m.rotation.y = a; g.add(m); }
  for (const [h, L, w] of [[h1, 0.72, 0.14], [h2, 0.45, 0.22]]) { const m = new T.Mesh(UNIT, hand); m.scale.set(w, 0.04, L * R); m.position.set(0, 0.03, (L * R) / 2); h.add(m); g.add(h); }
  premObj(e, g, T_.snap + 1, (k, dt, o) => {
    const t = o.t, op = eEase(t / 0.5) * (1 - pK(t, T_.snap + 0.3, T_.snap + 1)), a = t < T_.stop ? 9 * t - (4.5 / T_.stop) * t * t : 4.5 * T_.stop + (t > T_.snap ? (t - T_.snap) ** 2 * 30 : 0);
    h1.rotation.y = -a; h2.rotation.y = -a / 12 - 1; face.opacity = (0.5 + (t >= T_.stop && t < T_.snap ? 0.15 * Math.sin(t * 2) : 0)) * op; hand.opacity = 0.9 * op;
  });
}
function premGhost(e, life) {
  if (REDUCED) return; const g = new T.Group(), mat = premMat("#bfe9ff", 0, true), rg = e.r.rig;
  for (const [sx, sy, sz, y] of [[0.62, 0.95, 0.36, 1.2], [0.46, 0.46, 0.4, 1.95], [0.5, 0.7, 0.3, 0.36]]) { const m = new T.Mesh(UNIT, mat); m.scale.set(sx, sy, sz); m.position.y = y; g.add(m); }
  g.position.copy(premW(e, rg.position.x, 0, rg.position.z)); g.rotation.y = e.p.rotation.y + rg.rotation.y;
  premObj(e, g, life, (k, dt, o) => { mat.opacity = 0.42 * Math.min(1, o.t * 6) * Math.min(1, (life - o.t) / 0.3); });
}
/* Trou noir: a black ball over his hands with two tilted rings of light; its white twin where he comes out */
const premHoleY = (e) => Math.min(3.2, (e.air ??= premAir(e.p)) + 1.9);
function premHole(e, T_) {
  if (REDUCED) return;
  const g = new T.Group(), tilt = new T.Group(), rim = premMat("#ff8a3c", 0.9, true), halo = premMat("#c4a0ff", 0.4, true), ball = new T.Mesh(PREM_BALL, new T.MeshBasicMaterial({ color: "#000000", fog: false })), d1 = new T.Mesh(PREM_RING, rim), d2 = new T.Mesh(PREM_RING, halo);
  tilt.rotation.z = 0.4; tilt.add(d1, d2); g.add(ball, tilt); g.position.copy(premW(e, 0, premHoleY(e), 0));
  premObj(e, g, T_.gone + 0.35 - T_.open, (k, dt, o) => {
    const t = o.t + T_.open, s = t < T_.eat ? 0.12 + 0.43 * eEase(pK(t, T_.open, T_.pull + 1)) + 0.03 * Math.sin(t * 9) : t < T_.gone ? 0.55 + 0.75 * pOut(pK(t, T_.eat, T_.gone)) : 1.3 * (1 - pIn(pK(t, T_.gone, T_.gone + 0.33)));
    ball.scale.setScalar(s); d1.scale.set(s * 2.2, 1, s * 2.2); d1.rotation.y += dt * 5; d2.scale.set(s * 3.3, 1, s * 3.3); d2.rotation.y -= dt * 2; rim.opacity = 0.7 + 0.3 * Math.sin(t * 30);
  });
}
function premTwin(e, T_, at) {
  if (REDUCED) return;
  const g = new T.Group(), ring = premMat("#ffffff", 0.9, true), ball = new T.Mesh(PREM_BALL, new T.MeshBasicMaterial({ color: "#ffffff", fog: false })), d1 = new T.Mesh(PREM_RING, ring); d1.rotation.z = -0.4; g.add(ball, d1); g.position.copy(premW(e, ...at));
  premObj(e, g, T_.land - T_.out + 0.3, (k, dt, o) => { const s = 0.9 * pOut(pK(o.t, 0, 0.15)) * (1 - pIn(pK(o.t, 0.45, o.life))); ball.scale.setScalar(Math.max(0.001, s)); d1.scale.set(s * 2.4, 1, s * 2.4); ring.opacity = 0.9 * (1 - k); });
}
/* Nuée: he bursts into as many birds as the eye has pixels (35), three boxes each, all in one instanced mesh. They wheel, draw the eye in red facing whoever looks, blink it, and come back as him */
function premFlock(e, T_) {
  if (REDUCED) return false;
  const air = e.air, sc = Math.min(1, Math.max(0.3, (air + 1.5) / 7.5)), px = 0.44 * sc, yE = Math.min(4.6, air + 2.3 - 3.2 * px), cells = [];
  PREM_EYE.forEach((row, y) => [...row].forEach((c, x) => c === "#" && cells.push([(x - 6) * px, (3 - y) * px])));
  const N = cells.length, im = new T.InstancedMesh(UNIT, premMat("#f3f0e7"), N * 3), g = new T.Group(), P = new Float32Array(N * 3), bs = 0.6 + 0.4 * sc; im.frustumCulled = false;
  for (let j = 0; j < N; j++) { P[j * 3] = eR(0.5); P[j * 3 + 1] = 0.4 + Math.random() * 1.6; P[j * 3 + 2] = eR(0.4); }
  g.add(im); g.position.copy(premW(e, 0, 0, 0)); const fa = premFace(e, g), fc = Math.cos(fa), fs = Math.sin(fa);
  premObj(e, g, T_.form - T_.burst + 0.05, (k, dt, o) => {
    const t = o.t + T_.burst, eye = eEase(pK(t, T_.shape - 0.9, T_.shape)) * (1 - eEase(pK(t, T_.back - 0.3, T_.back + 0.2))), home = pIn(pK(t, T_.back + 0.2, T_.form)), f = 1 - Math.exp(-dt * (3 + 5 * eye + 8 * home)), blink = Math.max(0, 1 - Math.abs(t - T_.blink) / 0.18);
    // the murmuration: the flock's heart turns around him, each bird turns around the heart
    const bw = 0.17 * bs + (px * 0.84 - 0.17 * bs) * eye, wing = 1 - eye, hx = Math.cos(t * 1.1) * 2.6 * sc, hy = yE - 0.6 * sc + Math.sin(t * 1.7) * 0.9 * sc, hz = Math.sin(t * 1.1) * 2.6 * sc; let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < N; j++) {
      const a = t * 1.9 + j * 0.37, rr = (1 + 0.8 * Math.sin(j * 1.3 + t * 0.9)) * 1.3 * sc, c = cells[j], i3 = j * 3, ox = P[i3], oz = P[i3 + 2];
      let tx = hx + Math.cos(a) * rr, ty = hy + Math.sin(a * 1.3 + j) * 0.8 * sc, tz = hz + Math.sin(a) * rr;
      tx += (c[0] - tx) * eye; ty += (yE + c[1] * (1 - 0.9 * blink) - ty) * eye; tz -= tz * eye; tx *= 1 - home; ty += (1.2 - ty) * home; tz *= 1 - home;
      const x = (P[i3] += (tx - ox) * f), y = (P[i3 + 1] += (ty - P[i3 + 1]) * f), z = (P[i3 + 2] += (tz - oz) * f), yaw = eye > 0.8 ? 0 : Math.atan2(x - ox, z - oz), w = Math.sin(t * 22 + j) * 0.3 * (1 - 0.6 * eye), wx = Math.cos(yaw) * 0.22 * bs, wz = Math.sin(yaw) * 0.22 * bs;
      im.setMatrixAt(i3, PREM_M.makeRotationY(yaw).scale(PREM_S.set(bw, bw, 0.36 * bs + (0.12 - 0.36 * bs) * eye)).setPosition(x, y, z)); // in the eye each bird folds into one square pixel
      im.setMatrixAt(i3 + 1, PREM_M.makeRotationY(yaw).scale(PREM_S.set(0.3 * bs * wing, 0.05 * wing, 0.2 * bs * wing)).setPosition(x + wx, y + w, z - wz));
      im.setMatrixAt(i3 + 2, PREM_M.makeRotationY(yaw).scale(PREM_S.set(0.3 * bs * wing, 0.05 * wing, 0.2 * bs * wing)).setPosition(x - wx, y + w, z + wz));
      cx += x; cy += y; cz += z;
    }
    im.instanceMatrix.needsUpdate = true; im.material.color.copy(pC("#f3f0e7")).lerp(pC("#ff4757"), eye); cx /= N; cz /= N; e.fx_ = cx * fc + cz * fs; e.fy_ = cy / N; e.fz_ = -cx * fs + cz * fc; e.eye = eye;
  });
  return true;
}

/* --- the eight. pose(r, b, t, e): t seconds, e.air the free height. tick(e, i, t): i tenths of a second, y where his feet are now.
   x: the new shows' flags (stop: its sounds, lights and neighbours are handed back by premRestore; up: he leaves the ground) --- */
const prem = (id, name, icon, pose, tick, x = null) => ({ id, name, prem: true, bpm: 600, dur: PREM_T[id].dur, icon, pose, ...x,
  beat(p, n, e) { if (!e) return; for (let i = (e.pn ?? -1) + 1; i <= n; i++) { if (x) premCue(e, i); tick(e, i, i / 10, e.r.rig.position.y, PREM_T[id]); } e.pn = n; } });
export let PREMIUM;

/* --- the wheel's pages --- */
// The wheel shows every emote, a kind after the other, always at the same place (Léo, 29/12): the ones you do not own are there, locked: grey, a
// padlock where the key is, their price in the middle. They cannot be played. 8 a page: the keys 1 to 8 pick one; a ninth of the same kind opens a second page.
// #emotes=all, #emopage=, #emotetest: as if everything were bought (to try them; nothing is kept)
let EMO_ALL;
const EMO_KINDS = [["Émotes", "#ff4757", () => EMOTES], ["Premium", "#f5d76e", () => PREMIUM], ["Zone", "#6fd3ff", () => ZONE_EM], ["Carte", "#fff4d6", () => MAP_EM]];
export function emoPages() {
  if (EMW.src) return EMW.src.pages();
  return EMO_KINDS.flatMap(([name, acc, all], k) => { const L = all().filter((d) => pnOn("emote", d.id)), n = Math.ceil(L.length / 8); return Array.from({ length: n }, (_, i) => ({ k, acc, name: n > 1 ? `${name} ${i + 1}` : name, list: L.slice(i * 8, i * 8 + 8) })); });
}
export const emoLocked = (d) => EMW.src ? EMW.src.locked(d) : !EMO_ALL && !EMOTES.includes(d) && !ROY.owns("emote", d.id);
export const emoAt = () => { const P = emoPages(); return P[Math.min(EMW.page, P.length - 1)]; }, emoPage = () => emoAt().list, emoAcc = () => emoAt().acc;
// a padlock of 7 × 8 points
export const EMO_LOCK = html`<svg class="lock" width="14" height="16" viewBox="0 0 7 8" shape-rendering="crispEdges"><path d="M2 0h3v1h1v2h1v5h-7v-5h1v-2h1zM2 1v2h3v-2zM3 5v2h1v-2z" fill-rule="evenodd"/></svg>`;
let PAGES;
export function premPage(n) {
  EMW.page = n = Math.min(n, emoPages().length - 1); emoEl.classList.toggle("prem", !!emoAt().k); emoEl.dataset.pg = emoAt().k; const N = emoPage().length, R_ = EW.r0 + (EW.r1 - EW.r0) * 0.55;
  emoEl.querySelectorAll("b").forEach((el, i) => { el.style.display = i < N ? "" : "none"; if (i >= N) return; const a = (i * Math.PI * 2) / N; el.style.left = Math.round((EW.n / 2 + Math.sin(a) * R_) * 2) + "px"; el.style.top = Math.round((EW.n / 2 - Math.cos(a) * R_ + 3) * 2) + "px"; put(el, html`<kbd>${i + 1}</kbd><br>${emoPage()[i].name}`); });
  emoEl.querySelectorAll("em s").forEach((el, i) => el.classList.toggle("on", i === n)); emoEl.querySelector("em span").textContent = emoAt().name;
  wheelNames();
}
// the mouse wheel turns one page a gesture: a trackpad sends dozens of events for one swipe (0.3 s: longer than a swipe's tail of events is felt)
export function premFlip(dir, wheel = false) {
  if (wheel) { if (nowS() - PREM.wheelAt < 0.3) return; PREM.wheelAt = nowS(); }
  const n = emoPages().length; if (n < 2) return; premPage((EMW.page + dir + n) % n); emoDraw(); const [name, db] = AUDIO.premium.page; snd(name, null, gainFor(name, db));
}
export function premDraw() { emoEl.querySelectorAll("b").forEach((el, i) => el.classList.toggle("on", i === EMW.pick)); }
// Options: the pages of the wheel after the first one, with the keys they have there
export const premOpts = () => emoPages().slice(1).map((p, i) => html`<h3>${p.k === 1 ? "Émotes premium" : p.k === 2 ? "Émotes de zone" : "Émotes de carte"}</h3><div class="emol"><span><kbd>B</kbd>maintenu, page ${i + 2}${p.k > 1 ? ", dehors" : ""}, puis</span>${p.list.map((d, j) => (emoLocked(d) ? html`<span class="lk">${EMO_LOCK}${d.name}</span>` : html`<span><kbd>${j + 1}</kbd>${d.name}</span>`))}</div>`);

export function init() {
/* --- the bigger things (a ring that runs along the ground; each show's own are further down). Each lives `life` seconds, upd(k 0..1, dt, o) --- */
// a ring on the ground, drawn: the cells of a 40 × 40 grid that the circle crosses (a stepped circle, not a smooth one)
PREM_RING = (() => { const N = 40, p = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = ((i + 0.5) / N) * 2 - 1, z = ((j + 0.5) / N) * 2 - 1, r = Math.hypot(x, z), h = 1 / N; if (r < 0.86 || r > 1) continue; p.push(x - h, 0, z - h, x - h, 0, z + h, x + h, 0, z + h, x - h, 0, z - h, x + h, 0, z + h, x + h, 0, z - h); } const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); return g; })();

/* --- the screen and the world feel it: a flash and a dark rim (two overlays), the sky's light, a few pixels of shake on the canvas, the music bows.
   The camera itself is never touched. None of it with « reduce motion ». --- */
premFx = document.createElement("div");
premVig = document.createElement("div"); premFx.id = "premfx"; premVig.id = "premvig"; document.body.append(premFx, premVig); PREM.wide = 0; PREM.sky = [1, 0];
PREM_CONE = new T.CylinderGeometry(0.06, 1, 1, 10, 1, true).translate(0, -0.5, 0);
PREM_BALL = new T.SphereGeometry(1, 14, 10); // a spot's cone: its tip at the origin, one metre down
PREM_DN = new T.Vector3(0, -1, 0);
PREM_D = new T.Vector3();
PREM_M = new T.Matrix4();
PREM_COL = new T.Color();
PREM_S = new T.Vector3();
for (const d of PREM_RE) AUDIO.emotes[d.id] = [];
document.addEventListener("visibilitychange", () => { if (document.hidden) for (const [p, e] of [...EMW.on]) if (e.d.stop) emoEnd(p); });
PREMIUM = [
  // the day goes dark, a floor of lit tiles under him, a mirror ball comes down and throws its dots around, four spots sweep: sixteen beats of dance, and those near dance too
  prem("bal", "Bal", [".....#.....", ".....#.....", "...#####...", "..#.#.#.#..", "..#######..", "..#.#.#.#..", "..#######..", "...#####...", "...........", ".#.#.#.#.#.", "#.#.#.#.#.#"],
    (r, b, t, e) => {
      const T_ = PREM_T.bal, on = eEase(pK(t, 0.2, T_.drop)) * (1 - eEase(pK(t, T_.end, T_.end + 0.7))), q = (t - T_.beat) / (60 / 124), s = Math.sin(q * Math.PI), up = Math.abs(s), live = t >= T_.beat && t < T_.end;
      premDeep(e, 0.75 * on, "#4a2a8a");
      if (t < T_.beat) { const k = eEase(t / 0.5); r.arm.rotation.x = -3 * k; r.torso.rotation.x = -0.15 * k; r.head.rotation.x = -0.5 * k; r.l0.rotation.x = Math.max(0, Math.sin(t * 13)) * -0.3 * k; r.flare = 0.3 * k; }
      else if (live) {
        const bar = Math.floor(q / 4) % 4;
        r.rig.position.y = up * 0.2; r.rig.rotation.z = s * 0.1; r.head.rotation.z = -s * 0.2; r.head.rotation.x = 0.2 * up; r.torso.rotation.y = Math.sin((q * Math.PI) / 2) * 0.5; r.l0.rotation.x = s * 0.45; r.l1.rotation.x = -s * 0.45; r.flare = 0.5 + 0.5 * up;
        if (bar === 0) { r.arm.rotation.z = s > 0 ? -2.5 * up : -0.4; r.lamp.rotation.z = s < 0 ? 2.5 * up : 0.4; } // one arm at the sky, then the other
        else if (bar === 1) { r.arm.rotation.x = -1.4 + Math.sin(q * Math.PI * 2) * 0.6; r.lamp.rotation.x = -1.4 - Math.sin(q * Math.PI * 2) * 0.6; r.torso.rotation.x = 0.15; } // the fists roll
        else if (bar === 2) { pTurn(r, eEase((q % 4) / 4), 2); r.arm.rotation.z = -1.6; r.lamp.rotation.z = 1.6; } // two turns, arms out
        else { r.rig.position.y = up * 0.7; r.arm.rotation.x = r.lamp.rotation.x = -2.9; pSq(r, 1 + 0.12 * up); } // jumps
      } else { const k = pExp(t - T_.end - 0.5, 4); r.arm.rotation.z = -2.6 * k; r.lamp.rotation.z = 0.5 * k; r.torso.rotation.x = -0.2 * k; r.l1.rotation.z = 0.5 * k; }
      // three real lights turn over the floor, all of one colour, a new one on each beat (three colours at once add up to white: seen)
      const bn = Math.max(0, Math.floor(q)), hit = live ? 0.45 + 0.55 * Math.exp(-(q - Math.floor(q)) * 3) : 0.3;
      for (let j = 0; j < 3; j++) { const a = t * 1.3 + j * 2.094; premLit(e, j, Math.cos(a) * 2.4, 2.6, Math.sin(a) * 2.4, BALC[bn % 6], 38 * on * hit, 14); }
    },
    (e, i, t, y, T_) => {
      if (i === 0) { premLights(e, 3); premBal(e, T_); }
      if (i === T10(T_.drop)) { premFlash(e, 0.3, "#c4a0ff"); premShake(e, 0.4); }
      if (i === T10(T_.beat)) { premFlash(e, 0.5, "#ff4757"); premRing(e, [0, 0.2, 0], "#5ef1ff", 7); premReact(e, "bal", T_.end - T_.beat); }
      if (t >= T_.beat && t < T_.end) { for (let j = 0; j < 2; j++) premBit(e, [eR(5), Math.min(4, e.air + 1.5), eR(5)], [eR(0.6), -0.4, eR(0.6)], BALC[(i + j) % 6], 0.13, 1.8, 1.2, true); if ((i - T10(T_.beat)) % 19 === 0) premRing(e, [0, 0.2, 0], BALC[(i >> 2) % 6], 6, 0.7); } // confetti; a ring every bar (four beats at 124: 1.94 s)
      if (i === T10(T_.end)) { premFlash(e, 0.4, "#f5d76e"); premBurst(e, [0, 2.6, 0], 30, BALC, 5, 3, 1); }
      if (i === T10(T_.end) + 2) premCheer(e);
    }, { stop: true }),
  // he grows in three jerks to four times and a half his size, stamps twice (the ground cracks, everyone hops), laughs down at the town, then shrinks with a pop
  prem("geant", "Géant", ["..###......", "..###......", ".#####.....", "#.###.#....", "#.###.#....", "..###......", "..#.#...#..", "..#.#..###.", "..#.#...#..", ".##.##.#.#.", "..........."],
    (r, b, t, e) => {
      const T_ = PREM_T.geant, S = premBig(e), g3 = pK(t, T_.grow, T_.big) * 3, st = Math.min(2, Math.floor(g3)), gk = t < T_.big ? (st + pOut(Math.min(1, (g3 - st) * 1.6))) / 3 : 1;
      const sz = t < T_.shrink ? 1 + (S - 1) * gk : t < T_.pop ? S + (0.4 - S) * pIn(pK(t, T_.shrink, T_.pop)) : 1, big = Math.min(1, (sz - 1) / (S - 1));
      let sq = 1, stomp = 0;
      if (t < T_.grow) { const k = eEase(t / T_.grow); sq = 1 - 0.2 * k; r.torso.rotation.x = 0.3 * k; r.arm.rotation.z = 0.3 * k; r.lamp.rotation.z = -0.3 * k; }
      else if (t < T_.big) { sq = 1 + 0.12 * Math.sin(g3 * Math.PI * 2) * (1 - gk * 0.5); r.arm.rotation.z = -1.3 * gk; r.lamp.rotation.z = 1.3 * gk; r.torso.rotation.x = -0.15 * gk; }
      else if (t < T_.roar) {
        [T_.s1, T_.s2].forEach((s, j) => { const leg = j ? r.l1 : r.l0, lift = eEase(pK(t, s - 0.55, s - 0.15)) * (1 - pK(t, s - 0.1, s)), w = t - s; leg.rotation.x = Math.min(leg.rotation.x, -1.3 * lift); r.rig.rotation.z += (j ? -0.1 : 0.1) * lift; if (w >= 0) { sq *= 1 - 0.2 * Math.exp(-w * 7) * Math.cos(w * 17); stomp = Math.max(stomp, Math.exp(-w * 4)); } });
        r.arm.rotation.z = -0.5; r.lamp.rotation.z = 0.5;
      } else if (t < T_.shrink) { const k = eEase(pK(t, T_.roar, T_.roar + 0.3)) * (1 - eEase(pK(t, T_.shrink - 0.4, T_.shrink))); r.torso.rotation.x = -0.4 * k; r.head.rotation.x = -0.45 * k + Math.sin(t * 19) * 0.08 * k; r.arm.rotation.z = -2 * k; r.lamp.rotation.z = 2 * k; r.rig.rotation.z = Math.sin(t * 38) * 0.035 * k; sq = 1 + 0.05 * Math.sin(t * 19) * k; r.flare = k; }
      else if (t < T_.pop) { r.rig.rotation.z = Math.sin(t * 30) * 0.08; r.arm.rotation.z = 0.3; r.lamp.rotation.z = -0.3; }
      else { const w = t - T_.pop; sq = 1 + 0.35 * Math.exp(-w * 7) * Math.cos(w * 17); r.arm.rotation.z = -2.2 * pExp(w, 2.5); r.lamp.rotation.z = 2.2 * pExp(w, 2.5); }
      r.rig.scale.set(sz / Math.sqrt(sq), sz * sq, sz / Math.sqrt(sq)); // the feet stay on the ground: the figure grows from them
      premDeep(e, 0.4 * big, "#ff8a3c"); premLit(e, 0, 0, 1.5 * sz, 1.2 * sz, "#ffb061", 32 * big, 10 + 3 * sz); premLit(e, 1, 0, 0.8, 0.5, "#ff4757", 90 * stomp, 18);
    },
    (e, i, t, y, T_) => {
      const S = premBig(e);
      if (i === 0) premLights(e, 2);
      for (let j = 0; j < 3; j++) if (i === T10(T_.grow) + j * 6) { premRing(e, [0, 0.1, 0], "#f3f0e7", 3 + 2 * j, 0.5); premDust(e, 10, 3 + j); premShake(e, 0.3 + 0.15 * j); premFlash(e, 0.15, "#ffb061"); if (!j) premReact(e, "peur", 1.6); }
      [T_.s1, T_.s2].forEach((s, j) => { if (i !== T10(s)) return; const x = (j ? 0.3 : -0.3) * S;
        premRing(e, [x, 0.1, 0], "#f3f0e7", 13, 0.8); premRing(e, [x, 0.12, 0], "#ff8a3c", 7, 0.9); premShake(e, 1); premFlash(e, 0.45, "#ff8a3c"); premHop(e.p, 14, 0.7); premCracks(e, x, S);
        for (let n = 0; n < 30; n++) premBit(e, [x + eR(S), 0.15, eR(S)], [eR(8), 2 + Math.random() * 5, eR(8)], n % 3 ? pick(DUST) : "#6b6b78", 0.12 + Math.random() * 0.14, 1.2, 12); });
      if (i === T10(T_.roar)) premReact(e, "peur", T_.shrink - T_.roar - 0.3);
      if (t >= T_.roar + 0.2 && t < T_.shrink - 0.5) { // the laugh blows
        if (i % 3 === 0) { premRing(e, [0, 1.9 * S, 0.4], "#fff1c9", 9, 0.7); premShake(e, 0.25); }
        for (let j = 0; j < 3; j++) { const a = Math.random() * 6.28; premBit(e, [Math.cos(a) * S * 0.5, 0.3 + Math.random() * 1.5, Math.sin(a) * S * 0.5], [Math.cos(a) * 9, 1 + Math.random() * 2, Math.sin(a) * 9], j ? pick(LEAF) : pick(DUST), 0.14, 0.9, 3, true); }
      }
      if (i === T10(T_.pop)) { premBurst(e, [0, 1.2, 0], 36, ["#f3f0e7", "#f5d76e", "#5ef1ff"], 6, 3, 1); premRing(e, [0, 0.1, 0], "#ffffff", 5); premFlash(e, 0.5, "#ffffff"); premHop(e.p, 6, 0.25); }
      if (i === T10(T_.pop) + 3) premCheer(e);
    }, { stop: true }),
  // the day sinks into deep blue, stars come out, and a great whale of light swims slowly across the sky over him, singing; he only holds his lantern up
  prem("baleine", "Baleine", ["...........", "......#....", ".....#.#...", "#......#...", "##..#####..", "##.#######.", ".#########.", "..#######..", "...........", ".#..#..#..#", "..........."],
    (r, b, t, e) => {
      const T_ = PREM_T.baleine, on = eEase(pK(t, T_.dim, T_.come)) * (1 - eEase(pK(t, T_.gone - 0.4, T_.gone + 0.8))), k = eEase(pK(t, 0.2, 1)) * (1 - eEase(pK(t, T_.gone, T_.gone + 0.8))), sing = eEase(pK(t, T_.sing, T_.sing + 0.6)) * k, a = e.wyaw ?? 0, wx = Math.max(-8, Math.min(8, (e.wx ?? 0) * 0.6)), wz = (e.wz ?? -6) * 0.5, lx = wx * Math.cos(a) + wz * Math.sin(a), lz = -wx * Math.sin(a) + wz * Math.cos(a); // under the whale, in his own space
      r.lamp.rotation.x = -3 * k; r.torso.rotation.x = -0.2 * k; r.head.rotation.x = -0.6 * k; r.head.rotation.y = Math.max(-0.7, Math.min(0.7, -lx / 8)) * k; r.torso.rotation.y = Math.max(-0.5, Math.min(0.5, -lx / 12)) * k; r.arm.rotation.z = -1.1 * sing; r.rig.rotation.z = Math.sin(t * 1.2) * 0.04 * k; r.flare = k * (0.8 + 0.2 * Math.sin(t * 4));
      premDeep(e, 0.5 * on, "#1c3f9e"); // 0.5: the Bal's and the Orgue's own depth less a third (Léo, 25/12: less dark)
      premLit(e, 0, lx, 3.4, lz, "#5ef1ff", (42 + 14 * Math.sin(t * 3)) * on, 22); premLit(e, 1, 0, 2.6, 0.8, "#4aa3ff", 14 * on, 12);
    },
    (e, i, t, y, T_) => {
      if (i === 0) premLights(e, 2);
      if (i === T10(T_.dim)) for (let j = 0; j < 30; j++) { const m = premBit(e, [eR(34), Math.min(e.air + 2, 6 + Math.random() * 9), eR(34)], [0, 0, 0], j % 4 ? "#e6fbff" : "#5ef1ff", 0.1, T_.gone + 0.6 - T_.dim, 0); if (m) m.tied = true; } // the stars
      if (i === T10(T_.come)) { premWhale(e, T_); premReact(e, "ciel", T_.gone - T_.come); }
      if (t > T_.come && t < T_.gone + 0.8 && e.wx != null) { // plankton off its tail
        const px = e.wpx, ca = Math.cos(e.wyaw), sa = Math.sin(e.wyaw), at = (x, y) => [x * ca + e.wz * sa, y, -x * sa + e.wz * ca]; for (let j = 0; j < 3; j++) premBit(e, at(e.wx - (13 - j * 6) * px + eR(2 * px), e.wy + eR(5 * px)), [eR(0.4), -0.35, eR(0.4)], ["#5ef1ff", "#3ddc84", "#e6fbff"][j], 0.11, 2.4, 0.25);
        if (t >= T_.sing && t < T_.gone - 1.4 && (i - T10(T_.sing)) % 12 === 0) { premRing(e, at(e.wx + 9 * px, e.wy), "#5ef1ff", 18 * px, 1.6); premRing(e, [0, 0.15, 0], "#4aa3ff", 9, 1.8); premFlash(e, 0.18, "#5ef1ff"); } // it sings: a halo around its head, a ripple under him
      }
      if (i === T10(T_.gone) + 6) premCheer(e);
    }, { stop: true }),
  // nine stone pipes burst out of the ground behind him; he plays the air: four chords, each a colour, each firing beams of light from its pipes, then the full organ
  prem("orgue", "Orgue", [".....#.....", "...#.#.#...", "...#.#.#...", ".#.#.#.#.#.", ".#.#.#.#.#.", ".#.#.#.#.#.", ".#.#.#.#.#.", ".#.#.#.#.#.", ".#.#.#.#.#.", "###########", "###########"],
    (r, b, t, e) => {
      const T_ = PREM_T.orgue, on = eEase(pK(t, T_.rise, T_.rise + 0.8)) * (1 - eEase(pK(t, T_.down, T_.down + 0.6))), k = eEase(pK(t, 0.3, 1.2)) * (1 - eEase(pK(t, T_.fin - 0.2, T_.fin))), fin = eEase(pK(t, T_.fin, T_.fin + 0.3)) * (1 - eEase(pK(t, T_.down - 0.3, T_.down))), bow = Math.sin(pK(t, T_.down, T_.dur - 0.1) * Math.PI);
      let hi = 0, sq = 1; for (const c of T_.chords) { hi = Math.max(hi, eEase(pK(t, c - 0.3, c - 0.06)) * (1 - pK(t, c, c + 0.12))); if (t >= c) sq *= 1 - 0.12 * Math.exp(-(t - c) * 8) * Math.cos((t - c) * 18); }
      // the hands hammer a keyboard that is not there, the feet work the pedals; before a chord both arms go up
      r.arm.rotation.x = (-1.3 + 0.35 * Math.sin(t * 14)) * k * (1 - hi) - 2.9 * hi; r.lamp.rotation.x = (-1.3 - 0.35 * Math.sin(t * 14)) * k * (1 - hi) - 2.9 * hi;
      r.head.rotation.x = 0.3 * k * (1 - hi) - 0.5 * hi - 0.6 * fin + 0.3 * bow; r.head.rotation.z = Math.sin(t * 3.5) * 0.15 * k; r.torso.rotation.x = (0.2 + 0.08 * Math.sin(t * 7)) * k - 0.35 * fin + 0.7 * bow; r.torso.rotation.y = Math.sin(t * 1.8) * 0.3 * k; r.l0.rotation.x = Math.max(0, Math.sin(t * 5)) * -0.4 * k; r.l1.rotation.x = Math.max(0, -Math.sin(t * 5)) * -0.4 * k;
      r.arm.rotation.z = -2.3 * fin; r.lamp.rotation.z = 2.3 * fin; r.rig.position.y = Math.min(0.6, premH(e, 0.6)) * fin; r.rig.rotation.z = Math.sin(t * 41) * 0.025 * fin; pSq(r, sq); r.flare = Math.max(fin, 0.4 * k);
      premDeep(e, 0.6 * on, "#3a2a7a");
      const v = orgHit(t, T_, -1), cur = orgNow(t, T_); for (let j = 0; j < 3; j++) premLit(e, j, (j - 1) * 2.2, 3.2, j === 1 ? -2.4 : -1.4, cur === 4 ? ORGC[(Math.floor(t * 6) + j) % 5] : ORGC[cur], (12 + 70 * v) * on, 16);
    },
    (e, i, t, y, T_) => {
      if (i === 0) { premLights(e, 3); premOrgan(e, T_); }
      if (t >= T_.rise && t < T_.rise + 1.2) { premDust(e, 3, 3); premShake(e, 0.2); }
      const notes = (n, col) => { for (const j of ORG_ON[n]) { const q = e.org[j]; for (let s = 0; s < 3; s++) premBit(e, [q[0], q[1], q[2]], [eR(0.6), 6 + Math.random() * 4, eR(0.6)], col ?? ORGC[(j + s) % 5], 0.11, 0.9, 3); } };
      T_.chords.forEach((c, n) => { if (i === T10(c)) { premFlash(e, 0.35, ORGC[n]); premRing(e, [0, 0.15, 0], ORGC[n], 6 + n, 0.7); premShake(e, 0.35); premHop(e.p, 8, 0.2); notes(n, ORGC[n]); } });
      if (i === T10(T_.fin)) { premFlash(e, 0.6, "#ffffff"); premRing(e, [0, 0.15, 0], "#ff4757", 11, 0.9); premRing(e, [0, 0.15, 0], "#f5d76e", 7, 0.9); premShake(e, 0.7); premHop(e.p, 10, 0.35); notes(3); premReact(e, "ciel", T_.down - T_.fin); }
      if (t > T_.fin && t < T_.fin + 2) { premShake(e, 0.1); for (let s = 0; s < 4; s++) { const q = pick(e.org); premBit(e, [q[0], q[1] + Math.random() * Math.min(6, q[3]), q[2]], [eR(1), 3 + Math.random() * 3, eR(1)], ORGC[(i + s) % 5], 0.1, 0.8, 2); } }
      if (i === T10(T_.down)) premDust(e, 14, 3);
      if (i === T10(T_.down) + 3) premCheer(e);
    }, { stop: true }),
  // a clock of light turns on the ground and runs down: the time stops. Colours leave, the leaves hang in the air, those near are caught mid-step; he alone walks backwards through his own after-images, then lets it all go
  prem("temps", "Arrêt", ["...#####...", "..#.....#..", ".#...#...#.", "#....#....#", "#....#....#", "#....###..#", "#.........#", "#.........#", ".#.......#.", "..#.....#..", "...#####..."],
    (r, b, t, e) => {
      const T_ = PREM_T.temps, rr = (e.reach ??= Math.min(1.7, premReach(e, 1.7)));
      if (t < T_.stop) { const k = eEase(t / 0.6), sn = pK(t, T_.stop - 0.15, T_.stop); r.arm.rotation.x = -3 * k * (1 - sn) - 0.6 * sn; r.torso.rotation.x = -0.15 * k + 0.4 * sn; r.flare = 0.4 * k; }
      else if (t < T_.snap) {
        if (premNear(e.p) > 0.4) { PREM.filt = "grayscale(0.94) contrast(1.12) brightness(0.92)"; e.grey = true; }
        // a circle through where he stands, walked backwards: he faces away from where he goes, and is back at the snap
        const a = pK(t, T_.stop + 0.4, T_.snap - 0.5) * Math.PI * 2, step = Math.sin(t * 9);
        r.rig.position.set(Math.sin(a) * rr, Math.abs(step) * 0.04, (1 - Math.cos(a)) * rr); r.rig.rotation.y = (-Math.PI / 2) * eEase(pK(t, T_.stop, T_.stop + 0.4)) - a + (Math.PI / 2) * eEase(pK(t, T_.snap - 0.5, T_.snap));
        r.l0.rotation.x = step * 0.55; r.l1.rotation.x = -step * 0.55; r.torso.rotation.x = 0.18; r.arm.rotation.x = -0.5 - step * 0.3; r.lamp.rotation.x = -0.2 + step * 0.3;
        premLit(e, 0, r.rig.position.x, 2.4, r.rig.position.z, "#bfe9ff", 35, 12);
      } else { const w = t - T_.snap; r.arm.rotation.z = -2.4 * pExp(w, 2); r.lamp.rotation.z = 2.4 * pExp(w, 2); pBounce(r, w, 0.25); r.flare = pExp(w, 2); for (let j = 0; j < 3; j++) premLit(e, j, Math.cos(j * 2.1) * 2.5, 2.5, Math.sin(j * 2.1) * 2.5, BALC[j * 2], 80 * pExp(w, 2.2), 16); }
    },
    (e, i, t, y, T_) => {
      if (i === 0) { premLights(e, 3); premClock(e, T_); }
      if (i === 8) { e.bits = []; for (let j = 0; j < 36; j++) { const m = premBit(e, [eR(7), 0.2, eR(7)], [eR(1.5), 4 + Math.random() * 4, eR(1.5)], j % 3 ? pick(LEAF) : pick(GOLD), 0.16, 12, 9, true); if (m) { m.tied = true; e.bits.push(m); } } } // leaves thrown up, to be caught in the air
      if (i === T10(T_.stop)) {
        for (const m of e.bits ?? []) { fxHold(m.i, T_.snap - T_.stop + 0.2); m.die = FXP.t + T_.snap - T_.stop + 0.2; }
        premFlash(e, 0.5, "#ffffff"); premRing(e, [0, 0.15, 0], "#ffffff", 12, 0.5); premReact(e, "fige", T_.snap - T_.stop);
      }
      if (t > T_.stop + 0.5 && t < T_.snap - 0.6 && (i - T10(T_.stop)) % 6 === 0) premGhost(e, T_.snap - t + 0.1);
      if (i === T10(T_.snap)) {
        for (const m of e.bits ?? []) { fxGo(m.i, eR(5), 3 + Math.random() * 4, eR(5), 9, 1.6); m.die = FXP.t + 1.6; }
        premBurst(e, [0, 1.4, 0], 48, BALC, 8, 4, 1.2); premRing(e, [0, 0.15, 0], "#ff4757", 10, 0.7); premRing(e, [0, 0.15, 0], "#5ef1ff", 7, 0.7); premRing(e, [0, 0.15, 0], "#f5d76e", 4, 0.7); premFlash(e, 0.8, "#ffffff"); premShake(e, 0.8);
        premHop(e.p, 12, 0.4);
      }
      if (i === T10(T_.snap) + 5) premCheer(e);
    }, { stop: true }),
  // three rockets from his hands, one arm then the other; the fourth is himself: 8 m up, a gold burst, and he floats down in the rain of it
  prem("bouquet", "Bouquet", ["#....#....#", ".#...#...#.", "..#.....#..", "...........", "##..###..##", "....###....", "....###....", ".....#.....", ".....#.....", ".....#.....", ".....#....."],
    (r, b, t, e) => {
      const T_ = PREM_T.bouquet, H = premH(e, 8);
      if (t < T_.go) {
        T_.shots.forEach((s, j) => { const limb = j % 2 ? r.lamp : r.arm, up = eEase(pK(t, s - 0.3, s)) * (1 - eEase(pK(t, s + 0.3, s + 0.6))), u = t - s; limb.rotation.x = Math.min(limb.rotation.x, -3 * up);
          if (u >= 0 && u < 0.6) { const a = Math.exp(-u * 7); pSq(r, 1 - 0.18 * a * Math.cos(u * 20)); r.rig.position.y = Math.sin(pK(u, 0, 0.4) * Math.PI) * 0.3; r.torso.rotation.x = -0.25 * a; } });
        const g = eEase(pK(t, T_.go - 0.35, T_.go)); if (g > 0) { pSq(r, 1 - 0.25 * g); r.arm.rotation.x = r.lamp.rotation.x = -3 * g; r.torso.rotation.x = 0.3 * g; } r.flare = 0.3;
      } else if (t < T_.top) { const u = pOut(pK(t, T_.go, T_.top)); r.rig.position.y = H * u; pSq(r, 1 + 0.35 * (1 - u)); r.arm.rotation.x = r.lamp.rotation.x = -3.05; pTurn(r, u * 0.999, 2); r.flare = 1; }
      else if (t < T_.land) { const d = eEase(pK(t, T_.down, T_.land)), w = t - T_.top; r.rig.position.y = H * (1 - d) + Math.sin(w * 3) * 0.15 * (1 - d); r.arm.rotation.z = -2.2 + Math.sin(w * 6) * 0.2; r.lamp.rotation.z = 2.2 - Math.sin(w * 6) * 0.2; r.l0.rotation.z = -0.4; r.l1.rotation.z = 0.4; r.rig.rotation.z = Math.sin(w * 2.5) * 0.15 * (1 - d); pSq(r, 1 + 0.3 * Math.exp(-w * 6)); r.flare = 1 - d * 0.6; }
      else { const w = t - T_.land; pBounce(r, w, 0.25); r.arm.rotation.z = -2.4 * pExp(w, 2); r.lamp.rotation.z = 2.4 * pExp(w, 2); }
    },
    (e, i, t, y, T_) => {
      const air = premH(e, 62);
      T_.shots.forEach((s, j) => {
        const from = [j % 2 ? 0.45 : -0.45, 2.3, 0], to = [[-2.6, 2.6, 0][j], Math.min(8 + j * 1.5, air + 2.2), 0.6], cols = [["#4aa3ff", "#5ef1ff", "#f3f0e7"], ["#3ddc84", "#f5d76e", "#f3f0e7"], ["#ff4757", "#ff8a94", "#c4a0ff"]][j];
        if (i === T10(s) && !REDUCED) { const a = premW(e, ...from).clone(), b = premW(e, ...to); fxComet(a.x, a.y, a.z, b.x, b.y, b.z, T_.fly, pC("#fff1c9"), FX_TX, { own: e }); for (let n = 0; n < 6; n++) premBit(e, from, [eR(2), -1 - Math.random() * 2, eR(2)], FIRE[n % 3], 0.09, 0.4, 3); }
        if (i === T10(s + T_.fly)) { premBurst(e, to, 34, cols, 5); premFlash(e, 0.3, cols[0]); }
      });
      if (i === T10(T_.go)) { premDust(e, 8, 2); premShake(e, 0.3); }
      if (t >= T_.go && t < T_.top) for (let j = 0; j < 5; j++) premBit(e, [eR(0.3), y + 0.1, eR(0.3)], [eR(1.2), -4 - Math.random() * 3, eR(1.2)], GOLD[j % 3], 0.12, 0.6, 4);
      if (i === T10(T_.top)) { premBurst(e, [0, y + 2.6, 0], 40, ["#f5d76e", "#fff1c9"], 6.5); premBurst(e, [0, y + 2.6, 0], 24, ["#ff4757", "#ff8a94"], 3.5); premFlash(e, 0.6, "#f5d76e"); premShake(e, 0.6); premRing(e, [0, y + 1, 0], "#f5d76e", 7); }
      if (t >= T_.top && t < T_.down + 0.3) for (let j = 0; j < 3; j++) premBit(e, [eR(5), y + 2 + eR(2), eR(5)], [0, -0.5, 0], "#f5d76e", 0.08, 1.2, 1.5);
      if (i === T10(T_.land)) { premLand(e, 0.3); premCheer(e); }
    }),
  // a small black ball opens over his hands: the light bends to it, leaves and coins spiral in, then himself, drawn out thin. A white twin opens beside, throws him out, and he lands where he stood
  prem("trou", "Trou noir", ["........##.", "....###..#.", "..#######..", ".###...###.", "###.....###", "##.......##", "###.....###", ".###...###.", "..#######..", ".#..###....", ".##........"],
    (r, b, t, e) => {
      const T_ = PREM_T.trou, yH = premHoleY(e), tw = (e.tw ??= [Math.min(2.6, premReach(e, 2.6)), Math.min(4.2, e.air + 1.2), 0.6]), on = eEase(pK(t, T_.open, T_.pull)) * (1 - pK(t, T_.gone + 0.2, T_.out)), w2 = t - T_.out;
      premDeep(e, 0.4 * on, "#5a2aa0"); premDim(e, 0.5 * on); // less dark (Léo, 25/12): the hole and its rings still read, the street stays seen
      if (t < T_.eat) { const k = eEase(pK(t, 0.1, T_.open + 0.2)), pull = pK(t, T_.pull, T_.eat); r.head.rotation.x = -0.6 * k; r.arm.rotation.set(-2.9 * k, 0, 0.25 * k); r.lamp.rotation.set(-2.9 * k, 0, -0.25 * k); r.torso.rotation.x = -0.12 * k; pSq(r, 1 + 0.25 * pull * pull); r.rig.rotation.z = Math.sin(t * 31) * 0.04 * pull; r.rig.position.y = 0.25 * pull * pull; r.flare = 0.3 * k; }
      else if (t < T_.out) { const u = pIn(pK(t, T_.eat, T_.gone)), th = 1 - 0.88 * u; r.rig.position.y = 0.25 + (yH - 0.25) * u; r.rig.scale.set(th, (1 + 1.6 * Math.sin(u * Math.PI)) * (1 - 0.85 * u), th); r.rig.rotation.y = u * 14; r.arm.rotation.x = r.lamp.rotation.x = -3; }
      else if (t < T_.land) { const u = pK(t, T_.out, T_.land), s = 0.2 + 0.8 * pOut(pK(u, 0, 0.3)); r.rig.position.set(tw[0] * (1 - u), tw[1] * (1 - u * u), tw[2] * (1 - u)); r.rig.scale.set(s, s, s); pTurn(r, u * 0.999, 2); r.arm.rotation.z = -2.2; r.lamp.rotation.z = 2.2; r.l0.rotation.x = -0.8 * (1 - u); r.l1.rotation.x = 0.5 * (1 - u); r.flare = 1 - u; }
      else { const w = t - T_.land; pBounce(r, w, 0.4); r.torso.rotation.x = 0.4 * pExp(w, 3); r.arm.rotation.z = -1.2 * pExp(w, 2.5); r.lamp.rotation.z = 1.2 * pExp(w, 2.5); }
      r.rig.visible = REDUCED || !(t >= T_.gone && t < T_.out);
      premLit(e, 0, 0, yH - 0.9, 0.5, "#ff8a3c", (40 + 15 * Math.sin(t * 30)) * on, 12);
      if (w2 >= 0) premLit(e, 1, tw[0], tw[1], tw[2] + 0.6, "#ffffff", 110 * pExp(w2, 1.8), 20); else premLit(e, 1, 0, 1, -1.5, "#c4a0ff", 25 * on, 12);
    },
    (e, i, t, y, T_) => {
      const yH = premHoleY(e);
      if (i === 0) premLights(e, 2);
      if (i === T10(T_.open)) { premHole(e, T_); premFlash(e, 0.2, "#c4a0ff"); premRing(e, [0, yH, 0], "#c4a0ff", 3, 0.5); }
      if (i === T10(T_.pull)) premReact(e, "tire", T_.gone - T_.pull);
      if (t >= T_.pull && t < T_.gone) { // what lies around spirals in; sparks turn on its rim
        for (let j = 0; j < 4; j++) { const r0 = 3 + Math.random() * 3, life = 1.1; premOrb(e, { r: r0, w: 4 + Math.random() * 3, y: 0.15, vy: (yH - 0.15) / life, rv: -r0 / life }, j === 3 ? pick(GOLD) : j ? pick(LEAF) : "#c4a0ff", 0.14, life, j > 0); }
        for (let j = 0; j < 2; j++) premOrb(e, { r: 1, w: 12, y: yH + eR(0.2), rv: -1.2 }, j ? "#ffb061" : "#fff1c9", 0.09, 0.6);
        premShake(e, 0.12 * pK(t, T_.pull, T_.eat));
      }
      if (i === T10(T_.eat)) { premShake(e, 0.5); premRing(e, [0, 0.15, 0], "#c4a0ff", 5, 0.5); }
      if (i === T10(T_.gone) + 3) premFlash(e, 0.3, "#c4a0ff");
      if (i === T10(T_.out)) { premTwin(e, T_, e.tw); premFlash(e, 0.9, "#ffffff"); premShake(e, 0.6); premBurst(e, e.tw, 40, ["#ffffff", "#bfe9ff", "#f5d76e"], 6, 3, 1); premRing(e, e.tw, "#ffffff", 6, 0.6); }
      if (t > T_.out && t < T_.land) for (let j = 0; j < 3; j++) premBit(e, [e.r.rig.position.x + eR(0.5), y + 1 + eR(0.8), e.r.rig.position.z + eR(0.5)], [eR(1), 0.5, eR(1)], j ? "#ffffff" : "#bfe9ff", 0.1, 0.5, 1);
      if (i === T10(T_.land)) premLand(e, 0.8);
      if (i === T10(T_.land) + 3) premCheer(e);
    }, { stop: true, up: true }),
  // he folds up and bursts into a flock of birds: they wheel around the place in a murmuration, draw ARCHIVE-9's eye in red in the air (it blinks), then pour back into him
  prem("nuee", "Nuée", ["...........", ".#...#.....", "..#.#...#.#", "...#.....#.", "...........", "#...#......", ".#.#...#...", "..#...#.#..", ".....#...#.", "...........", "..........."],
    (r, b, t, e) => {
      const T_ = PREM_T.nuee, on = eEase(pK(t, T_.burst, T_.burst + 0.6)) * (1 - eEase(pK(t, T_.back, T_.form))), eye = e.eye ?? 0, w = t - T_.form;
      if (t < T_.burst) { const k = eEase(t / 0.7); pSq(r, 1 - 0.3 * k); r.torso.rotation.x = 0.5 * k; r.arm.rotation.set(-0.8 * k, 0, 1 * k); r.lamp.rotation.set(-0.8 * k, 0, -1 * k); r.rig.rotation.z = Math.sin(t * 50) * 0.03 * k; r.flare = 0.4 * k; }
      else if (w >= 0) { pBounce(r, w, 0.4); r.arm.rotation.z = -2.3 * pExp(w, 2.2); r.lamp.rotation.z = 2.3 * pExp(w, 2.2); r.flare = pExp(w, 2); }
      else { r.arm.rotation.z = -1.6; r.lamp.rotation.z = 1.6; }
      r.rig.visible = !(e.flock && t >= T_.burst && w < 0);
      premDeep(e, 0.6 * on * (0.5 + 0.5 * eye), "#8a1020");
      premLit(e, 0, e.fx_ ?? 0, e.fy_ ?? 3, (e.fz_ ?? 0) + 0.8, eye > 0.5 ? "#ff4757" : "#fff1c9", (28 + 45 * eye) * on, 16);
      premLit(e, 1, 0, 1.2, 1.5, "#ff4757", 30 * eye * on + (w >= 0 ? 70 * pExp(w, 3) : 0), 14);
    },
    (e, i, t, y, T_) => {
      if (i === 0) premLights(e, 2);
      if (i === T10(T_.burst)) { e.flock = premFlock(e, T_); premBurst(e, [0, 1.2, 0], 26, ["#f3f0e7", "#d9cfb6"], 4, 2, 1, true); premFlash(e, 0.4, "#ffffff"); premRing(e, [0, 0.15, 0], "#f3f0e7", 4); premReact(e, "ciel", T_.back - T_.burst); }
      if (t > T_.burst && t < T_.form && e.fx_ != null) for (let j = 0; j < 3; j++) premBit(e, [e.fx_ + eR(2.4), e.fy_ + eR(1.4), e.fz_ + eR(2.4)], [0, -0.3, 0], e.eye > 0.5 ? (j ? "#ff4757" : "#ff8a94") : "#f3f0e7", 0.07, 0.7, 0.4, e.eye < 0.5); // feathers, then red motes
      if (i === T10(T_.shape)) { premFlash(e, 0.35, "#ff4757"); premRing(e, [0, 0.15, 0], "#ff4757", 6, 0.8); premShake(e, 0.3); }
      if (t > T_.shape && t < T_.back && (i - T10(T_.shape)) % 8 === 0) premRing(e, [0, 0.15, 0], "#ff4757", 4, 0.8);
      if (i === T10(T_.blink)) premFlash(e, 0.2, "#ff4757");
      if (i === T10(T_.form)) { premFlash(e, 0.6, "#fff1c9"); premBurst(e, [0, 1.2, 0], 30, ["#ff4757", "#f3f0e7"], 5, 3, 0.9, true); premRing(e, [0, 0.15, 0], "#ff4757", 5); premDust(e, 8, 2.5); }
      if (i === T10(T_.form) + 3) premCheer(e);
    }, { stop: true }),
];

/* --- the wheel's pages --- */
// The wheel shows every emote, a kind after the other, always at the same place (Léo, 29/12): the ones you do not own are there, locked: grey, a
// padlock where the key is, their price in the middle. They cannot be played. 8 a page: the keys 1 to 8 pick one; a ninth of the same kind opens a second page.
// #emotes=all, #emopage=, #emotetest: as if everything were bought (to try them; nothing is kept)
EMO_ALL = /[#&](emotes=all|emopage|emotetest)/.test(HASH);
PAGES = EMO_KINDS.map(([n]) => n);
addHtml(emoEl.querySelector(".in"), html`<em><kbd>A</kbd>${PAGES.map(() => html`<s></s>`)}<span></span><kbd>E</kbd></em>`);
// test hooks: emopage=2 with emowheel[=N] opens the wheel on the premium page. emofreeze=T with emote=ID: the game stops T seconds into your emote (a capture)
// (to get there fast: sim=N with N = T - 1.6. The emote starts 0.45 s in and sim=N plays N + 2 s, 90-loop.js; a freeze asked for during those is lost and comes late)
if (hv("emopage")) EMW.used = Math.min(PAGES.length, Math.max(1, +hv("emopage"))) - 1;
if (hv("emofreeze")) { const at = +hv("emofreeze"), go = setInterval(() => { if ((EMW.on.get(player)?.t ?? 0) >= at) { clearInterval(go); clk.getDelta = () => 0; } }, 5); }
}
