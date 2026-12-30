import { $, REDUCED, T, V } from "../engine/boot.js";
import { GATEKEEP, LOAD, PRELOAD } from "../ui/loading-screen.js";
import { LOAD2 } from "../ui/loading2/switch.js";
import { HASH, S, UNIT, VIGNETTE, Vox, add, dyn, hv, simT } from "../engine/three-setup.js";
import { tmp2 } from "../engine/labels.js";
import { AC, BUF, BUS, SFX, audioOn, cueHush, snd } from "../sound/sound.js";
import { fires } from "../world/castle.js";
import { GATE, PASS } from "../world/surroundings.js";
import { after, player, stride } from "../actors/people.js";
import { burst } from "../data/flows.js";
import { exitRoom } from "./views.js";
import { OPT } from "../ui/options.js";
import { AUDIO, cue, gainFor } from "../sound/audio.js";
import { CINE, cineStart, trackAt } from "../ui/announce-queue.js";
import { holdGate } from "../ui/hold-to-skip.js";
import { PROGRESS, ZN, locate, settle } from "../world/places.js";
import { welcomeCtx, welcomeShow } from "../ui/banners.js";
import { FIN_BANNER_S, finBanner, fxMat, fxMesh, fxOut, fxSolid } from "../world/finale-secrets.js";
import { SRC, haloSrc, halos } from "../world/lights.js";
import { FXF, FXG, FX_BIRD, FX_EMBER, FX_GOLD, FX_SMOKE, FX_TX, fxBall, fxCutOwn, fxDust, fxPut, fxRnd } from "../emotes/particles.js";
import { stepSnd } from "../actors/physics.js";
import { gardeEntryFirst } from "../ui/wardrobe-game.js";
import { base, camTarget, clk, frame } from "../engine/loop.js";
import { ONB } from "../onboarding/switch.js";

/* ---------- the arrival: a short directed scene. You come up the pass by the light of its braziers, the gate wakes, its portcullis is hauled up,
   the leaves open on the light, the camera climbs between the towers: the kingdom. Then it comes back down behind you and the welcome drops ---------- */
// It plays when the page opens without a test hook. Any hash word outside ARRIVE_OK (go=, at=, tp=, room=, st=, follow=, sim=, vignette, map…)
// spawns you where the hook says, as before. #intro plays it without waiting for a click (headless), #intro=back the short one,
// #intro=new the long one, #intro=hold stops on the loading screen with its button, #introt=S jumps S seconds into it (for a capture).
// With intro in the hash the arrival plays whatever else the hash holds (#intro&nuit&introt=5). #arrcheck measures its camera (97-arrcheck.js).
const ARRIVE_OK = /^(jour|nuit|dbg|snd|admin|proprio|phase=.*|ui=.*|px=.*|aa=.*|intro(=.*)?)$/;
// THE TWO PLANS. first: five beats, each as long as its slowest thing needs:
//   the pass   0 → 3.4 s   two pairs of braziers catch as you come (12 m apart at 8 m/s: 1.5 s a pair), wind, dust
//   the gate   3.4 → 6 s   the court: the two heads then my eye open, 0.45 s apart (a gong each), the towers' fires catch
//   the haul   6 → 9.5 s   you stop; the portcullis goes up in ARR_PORT_S (its chains run, its weights come down), then the leaves open (ARR_OPEN_S)
//   the kingdom 9.5 → 14 s  you run in; the camera climbs between the towers to ARR_TOP and holds 1.2 s on the castle, the town and the lake
//                          (three things to find in the picture, 0.4 s each)
//   the return 14 → 16 s  it comes back down behind you (2 s; arrcheck measures 23.6 m/s at most), the welcome drops
// back (PROGRESS already knows a land): everything is lit and lifted, you run in from the court, the camera only looks over the lintel: 5.5 s.
// from, stop: where you start and where you wait (z); speed, run: m/s before and after `go`; seen: the z where the heads see you; walk, lift, open,
// go: seconds; top: how long the camera stays up; cam: its keys before it climbs, [t, x, y, z, the point it looks at: x, y, z];
// rise: the climb, the same keys counted from `go`; the last two keys (down behind you) are worked out from your own camera (arrivalPath)
export const ARR_PLAN = {
  first: { from: 272, stop: 224, speed: 8, run: 11, seen: 246, walk: 0.3, lift: 6, open: 8.3, go: 9.5, top: 1.2, down: 2,
    cam: [[0, 1.2, 2, 285.5, 0, 3.5, 262], [1.7, 2.1, 2.3, 272.5, 0, 4.5, 250], [3.4, -1.8, 3, 256, 0, 7, 222], [5, -2.6, 2.3, 243, 0, 8.5, 214], [6.4, 2.4, 1.7, 233.5, 0, 8, 213], [8.3, 3.2, 2.6, 230, 0.5, 4.6, 212], [9.5, 0, 3.2, 229, 0, 4.2, 204]],
    rise: [[0.9, 0, 7.5, 226, 0, 6, 196], [1.7, 0, 16.5, 216, 0, 9, 170], [2.5, 0, 25, 206, 0, 8, 120], [3.3, 0, 36, 197, -6, 6, 60]], drift: [0, 38, 193, -6, 5, 40] },
  back: { from: 232, stop: 232, speed: 13, run: 13, seen: 1e9, walk: 0.2, lift: 0, open: 0, go: 0.25, top: 0.5, down: 1.6,
    cam: [[0, 1.5, 3, 244, 0, 6, 212], [0.25, 1.4, 3.1, 242, 0, 6, 211]],
    rise: [[0.9, 0, 5, 233, 0, 5, 200], [1.8, 0, 14.5, 221, 0, 7, 180], [2.6, 0, 21, 210, 0, 6, 150], [3.2, 0, 23, 203, 0, 4, 120]], drift: [0, 23.5, 201, 0, 4, 110] },
};
// the leaves swing like the doors (doorLeaf); the screen comes out of black in ARR_DIP; a brazier catches when you are ARR_AHEAD m from it;
// the two heads then my eye on the lintel open ARR_EYE_GAP apart, each in ARR_EYE_S; ARR_PORT_S: the length of the chains' sample
export const ARR_OPEN_S = 1.1, ARR_CLOSE_S = 1.2, ARR_RAMP = 0.3, ARR_LEAF = 1.45, ARR_DIP = 0.9, ARR_PORT_S = 2.6, ARR_AHEAD = 7, ARR_EYE_GAP = 0.45, ARR_EYE_S = 0.35;
export let ARRIVE;
// two beds of its own, on the ambience bus: the wind of the gorge (dB by where you are: full in the gorge, less in the court, gone inside) and
// the town's voices coming in with the kingdom (by day; the game's own bed takes over where you end only if you are in the town: here it fades)
export const ARR_BEDS = { arr_wind: null, amb_crowd: null }, ARR_WIND_DB = [-37, -43], ARR_TOWN_DB = -41, ARR_SWELL_LEAD = 3.1;
export function arrBeds(wind, town) {
  if (!AC) return;
  for (const [k, lvl] of [["arr_wind", wind], ["amb_crowd", town]]) {
    if (!ARR_BEDS[k]) { if (!BUF[k] || lvl <= 0) continue; const src = AC.createBufferSource(), g = AC.createGain(); src.buffer = BUF[k]; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(BUS.amb); src.start(); ARR_BEDS[k] = { src, g }; }
    ARR_BEDS[k].g.gain.setTargetAtTime(lvl * (OPT.amb ? 1 : 0), AC.currentTime, 0.35);
  }
}
function arrBedsOff() { for (const k in ARR_BEDS) { const b = ARR_BEDS[k]; if (!b) continue; b.g.gain.setTargetAtTime(0, AC.currentTime, 0.4); b.src.stop(AC.currentTime + 2.5); ARR_BEDS[k] = null; } }
// each sound of the timeline once (a replay starts them again)
const arrCue = (key, kind, rate = 1, db = 0) => { if (ARRIVE.cues[key]) return; ARRIVE.cues[key] = true; cue(kind, rate, db); };
// the gate's two leaves, hung on the towers: each turns on its hinge into the kingdom
export let GATE_LEAVES;
let GATE_Q;
let GATE_AT;
export function setGate(k) { ARRIVE.gate = k; for (const g of GATE_LEAVES) g.rotation.y = -g.userData.s * ARR_LEAF * k; GATE_Q[3] = k > 0.05 ? GATE_Q[0] : GATE.x + GATE.w; }
function gateTo(open) { if (ARRIVE.gateTo === open) return; ARRIVE.gateTo = open; if (open) { snd("metalLatch", GATE_AT, 0.9); after(0.15, () => { snd(SFX.open, GATE_AT, 1, 0.62); snd("creak2", GATE_AT, 0.5, 0.8); }); } else snd(SFX.close, GATE_AT, 1, 0.6); }
/* --- what the arrival moves at the gate: the portcullis and what hauls it, the fires of the way and of the towers, the eyes (two stone heads,
   the lintel), two banners, the light that comes through the open leaves --- */
// THE HAUL, on each tower's face outside: a wheel (ARR_WHEEL up, its axle in two iron cheeks), a chain over it. One end goes down to a stone
// weight between two rails, the other into a collar at the lintel's foot, to the portcullis. The weight comes down what the portcullis goes up.
// ARR_DROP: the weight comes down a little less than the portcullis goes up, it stops a hand over its stone pad
const ARR_WHEEL = { y: 8.8, r: 0.6, xa: 6.9, xb: 5.6, z: 213.95, link: 0.14, wy: 7.5 };
const ARR_DROP = 0.98;
let ARR_LINKS;
export let PASS_FX;
export function passFire(b, on) {
  if (b.lit === on) return; b.lit = on; b.f.visible = on; const i = fires.indexOf(b.f); if (on && i < 0) fires.push(b.f); else if (!on && i >= 0) fires.splice(i, 1);
  // its lamp and its halo with it
  if (b.src) b.src.i = on ? b.i0 : 0; if (b.hi >= 0) { halos.a.setY(b.hi, on ? b.hy : -999); halos.a.needsUpdate = true; }
}
let ARR_LM;
// everything as it is: the eyes open like lids (k), the banners hang by how far they dropped, the portcullis is lifted into the lintel,
// the chains have run by as much, the weights are down by as much, the light is as strong as the leaves are open
export function passDraw() {
  const X = PASS_FX, A = ARRIVE, W = ARR_WHEEL, run = A.port * (GATE.h + 0.3);
  for (const e of X.eyes) for (const m of e.m) { m.visible = e.k > 0.01; m.scale.set(m.userData.s[0], m.userData.s[1] * fxOut(e.k), m.userData.s[2]); }
  for (const g of X.flags) { g.visible = X.flag > 0.01; g.scale.y = Math.max(0.01, g.userData.len * fxOut(X.flag) * (1 + 0.12 * Math.sin(X.flag * Math.PI))); }
  X.port.position.y = run;
  if (X.run !== run) {
    X.run = run; let n = 0;
    const link = (x, y, flat) => { ARR_LM.makeScale(flat ? 0.1 : 0.04, W.link + 0.04, flat ? 0.04 : 0.1).setPosition(x, y, W.z); X.links.setMatrixAt(n++, ARR_LM); };
    for (const s of [-1, 1]) {
      const wy = W.wy - run * ARR_DROP; X.weights[s < 0 ? 0 : 1].position.y = wy; X.wheels[s < 0 ? 0 : 1].rotation.z = (-s * run) / W.r;
      // the links keep their place on the chain: down the weight's side they go with it, up the gate's side they come up
      for (let y = wy + 0.14 + W.link / 2, k = 0; y < W.y && n < ARR_LINKS; y += W.link, k++) link(s * W.xa, y, k % 2);
      for (let y = 5.5 + ((run % (2 * W.link)) + W.link / 2), k = 0; y < W.y && n < ARR_LINKS; y += W.link, k++) link(s * W.xb, y, k % 2);
    }
    X.links.count = n; X.links.instanceMatrix.needsUpdate = true;
  }
  for (const q of X.shaft) { q.visible = X.light > 0.01; q.material.opacity = 0.5 * X.light * q.userData.k; }
}
// all of it lit (the gate of a kingdom you know, the gate once you are in) or all of it out (before your first steps)
function passAll(on) { const X = PASS_FX; for (const b of [...X.braz, ...X.top]) passFire(b, on); for (const e of X.eyes) { e.lit = on; e.k = on ? 1 : 0; } X.flag = on ? 1 : 0; X.light = 0; passDraw(); }
export const arrSmooth = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
// the camera's whole path: the plan's keys, the climb counted from `go`, the hold up there, then down to where the usual camera stands at the
// end (behind you at your pitch and distance). A.down: when it starts down (the welcome drops then), A.end: when it has landed
function arrivalPath(A) {
  const P = A.plan, cz = A.dist0 * Math.cos(A.pitch0), cy = 1.5 + A.dist0 * Math.sin(A.pitch0), up = P.rise[P.rise.length - 1][0];
  A.reach = P.go + ARR_RAMP / 2 + (P.stop - A.to.z) / P.run; // when you are where you end
  A.down = Math.max(P.go + up + P.top, A.reach - P.down * 0.6); A.end = A.down + P.down;
  A.path = [...P.cam, ...P.rise.map(([t, ...k]) => [P.go + t, ...k]), [A.down, ...P.drift], [A.down + P.down * 0.55, 0, cy + (P.drift[1] - cy) * 0.3, A.to.z + cz + 3, 0, 2.5, A.to.z - 24], [A.end, 0, cy, A.to.z + cz, 0, 1.5, A.to.z]];
}
// at load (90-loop.js, with the spawn hooks): you stand outside, down the gorge; the screen in front waits for the click
export function arrivalSetup() {
  setGate(0); passAll(true); if (!ARRIVE.plays) return;
  const A = ARRIVE;
  A.pitch0 = S.pitch; A.dist0 = S.dist; arrivalReset(); S.intro = A; A.phase = "wait";
  document.body.classList.add("intro"); $("#cine").classList.add("on");
}
// you, the gate and the camera put where the plan starts
export function arrivalReset() {
  const A = ARRIVE, P = A.plan;
  // where you end: the usual camera behind you stands 3 m inside the towers' north face, between the pass's walls
  A.from.set(GATE.x + GATE.w / 2, 0, P.from); A.to.set(A.from.x, 0, 200.5 - A.dist0 * Math.cos(A.pitch0)); arrivalPath(A);
  Object.assign(A, { t: 0, v: 0, banner: false, shut: false, gateTo: 0, seen: null, flagAt: null, port: A.back ? 1 : 0, portTo: A.back ? 1 : 0, cues: {}, dust: 0, lockAt: null });
  player.position.copy(A.from); player.rotation.y = Math.PI; A.shut0 = GATE.z - GATE.w / 2 - 1;
  Object.assign(S, { yaw: 0, cy: 0, pitch: A.pitch0, cp: A.pitch0, dist: A.dist0, cd: A.dist0 });
  setGate(0); passAll(A.back); camTarget.copy(A.from).y += 1.5;
}
export function arrivalStart() {
  const A = ARRIVE; A.phase = "play"; A.t = 0; A.at = performance.now();
  if (REDUCED) arrivalSkip();
}
// seen again from Options > Découvertes: the same scene from its start, wherever you were (a room is left first). You end where it ends:
// inside the south gate, the gate shut behind you, your own camera behind you
export function arrivalReplay(back) {
  const A = ARRIVE; if (S.intro) return;
  if (S.room) exitRoom();
  A.back = back; A.plan = ARR_PLAN[back ? "back" : "first"]; A.pitch0 = S.pitch; A.dist0 = S.dist;
  cineStart(A); arrivalReset(); arrivalStart();
}
// every frame of the arrival, in place of your keys (90-loop.js)
export function arrivalTick(dt) {
  // another cutscene holds the stage (S.intro = a show with a `cam`: the finales): your keys are frozen, nothing else
  if (S.intro.cam) return;
  const A = ARRIVE, P = A.plan, X = PASS_FX, me = player;
  if (A.phase === "wait") { me.position.copy(A.from); return; }
  A.t += dt; const t = A.t, z = me.position.z;
  $("#cine b").style.opacity = A.fond ? 0 : Math.max(0, 1 - t / ARR_DIP); // A.fond: the entry showed this very picture (87-garde-4-fond.js)
  // the wind of the gorge, and what it carries: dust and a little snow blown past you towards the gate (about 16 specks a second, one texel each)
  if (!A.back) arrCue("gust", "arr-gust");
  arrBeds(z > 206 ? gainFor("arr_wind", ARR_WIND_DB[z > 244 ? 0 : 1]) : 0, !S.isNight && t > P.go + 1.5 && t < A.down + 0.6 ? gainFor("amb_crowd", ARR_TOWN_DB) : 0);
  if (z > 214) for (A.dust += dt * 16; A.dust >= 1; A.dust--) { const snow = Math.random() < 0.4; fxPut(fxRnd(7), 0.2 + Math.random() * 5, z + 14 - Math.random() * 22, fxRnd(0.5), 0.3 + fxRnd(0.4), -(5 + Math.random() * 5), snow ? ARR_SNOW : ARR_DUST, snow ? ARR_SNOW : ARR_DUST2, FX_TX, 1.2 + Math.random() * 0.8, 0.4, 0, FXG.dot, FXF.hold, 0, 0, 1, A); }
  // the way lights up as you come: each pair of braziers (a rush of flame, sparks thrown up), then the two heads and my eye one after the other
  // (a gong under each head), the towers' fires last
  let caught = false; for (const b of X.braz) if (!b.lit && z < b.z + ARR_AHEAD && t > ARR_DIP) { passFire(b, true); caught = true; const p = b.f.position; fxBall(p.x, p.y + 0.5, p.z, 14, FX_GOLD, FX_EMBER, 3.2, FX_TX, 0.7, { g: FXG.dot, fall: 5, own: A }); fxDust(p.x, p.y, p.z, 8, 1.6, FX_EMBER, FX_SMOKE, FX_TX, { own: A }); }
  if (caught) cue("arr-ignite", 0.9 + Math.random() * 0.25);
  if (A.seen == null && z < P.seen) A.seen = t;
  X.eyes.forEach((e, i) => {
    if (!e.lit && A.seen != null && t >= A.seen + i * ARR_EYE_GAP) { e.lit = true; burst(e.at, "#ff4757", 10, 3); if (i < 2) cue("gate-gong", i ? 1 : 0.94); else { for (const b of X.top) { passFire(b, true); fxBall(b.f.position.x, b.f.position.y + 1, b.f.position.z, 22, FX_GOLD, FX_EMBER, 5, FX_TX * 2, 0.9, { g: FXG.dot, fall: 5, own: A }); } cue("arr-ignite", 0.7, 2); } }
    if (e.lit && e.k < 1) e.k = Math.min(1, e.k + dt / ARR_EYE_S);
  });
  // the haul: ratchet, chains and the weight of the thing, dust from the sill, the banners drop on the towers; it locks at the top; then the
  // leaves open, crows leave the towers, the light comes through; both shut once you are past where the leaves sweep
  if (t >= P.lift && !A.shut && !A.portTo) { A.portTo = 1; A.flagAt = t + 0.3; if (A.port < 1) { cue("gate-winch"); cue("arr-chain"); cue("arr-rumble"); A.lockAt = 0; for (const x of [-4, -2, 0, 2, 4]) fxDust(x, 0.1, PASS.port, 7, 1.8, ARR_DUST, ARR_DUST2, FX_TX, { own: A }); } }
  if (t >= P.open && !A.shut && !A.gateTo) { gateTo(true); if (!A.back) { arrCue("crows", "arr-crows"); for (const s of [-1, 1]) for (let i = 0; i < 7; i++) fxPut(s * (6 + Math.random() * 4), PASS.tower + 1.5, 205 + Math.random() * 7, s * (2 + Math.random() * 4), 2.5 + Math.random() * 3, -(4 + Math.random() * 6), FX_BIRD[1], FX_BIRD[1], 0.2, 4 + Math.random() * 2, -0.5, 0.1, FXG.bird, FXF.flap | FXF.hold, 0, Math.random() * 0.5, 2, A); } }
  if (A.gateTo && z < A.shut0) { A.shut = true; gateTo(false); A.portTo = 0; }
  const was = A.port; A.port = Math.min(1, Math.max(0, A.port + (A.portTo ? dt / ARR_PORT_S : -dt / ARR_CLOSE_S)));
  if (A.lockAt === 0 && was < 1 && A.port >= 1) { A.lockAt = t; cue("arr-clang"); snd("secret_thump", null, gainFor("secret_thump", -30), 1, "cues"); for (const s of [-1, 1]) fxDust(s * ARR_WHEEL.xa, 1.7, ARR_WHEEL.z, 6, 1.2, ARR_DUST, ARR_DUST2, FX_TX, { own: A }); }
  if (A.flagAt != null && X.flag < 1) X.flag = Math.min(1, Math.max(0, (t - A.flagAt) / FIN_BANNER_S));
  setGate(Math.min(1, Math.max(0, A.gate + (A.gateTo ? dt / ARR_OPEN_S : -dt / ARR_CLOSE_S))));
  // the light: as wide as the leaves are open while you stand outside, gone as the camera leaves the court
  X.light = A.gate * (1 - arrSmooth((t - P.go - 1.2) / 1.2)); passDraw();
  // the kingdom's sounds: the swell starts so that its top falls when the camera is up, a bell answers from the castle
  if (!A.back) { if (t >= A.down - P.top - ARR_SWELL_LEAD) arrCue("swell", "arr-swell"); if (t >= A.down - P.top + 0.2) arrCue("bell", "arr-bell"); }
  // the walk, straight along the road: up to the gate, a wait while it opens, then in
  const goal = t < P.go ? P.stop : A.to.z, sp = t < P.go ? P.speed : P.run;
  if (t >= P.walk && z > goal) {
    A.v = Math.min(sp, A.v + (sp / ARR_RAMP) * dt); me.position.z = Math.max(goal, z - A.v * dt);
    A.ph += dt * (6 + A.v * 0.55); stride(me, A.ph, 1);
    const foot = Math.floor(A.ph / Math.PI); if (foot !== A.foot) { A.foot = foot; stepSnd(me.position, null, 0.5); }
  } else { A.v = 0; stride(me, 0, 0); }
  // the welcome drops as the camera starts down: the kingdom has been seen whole first
  if (t >= A.down) arrivalBanner();
  if (t >= A.end && me.position.z <= A.to.z && A.gate <= 0) arrivalEnd();
}
let ARR_DUST;
let ARR_DUST2;
let ARR_SNOW;
// the arrival's own camera, in place of the loop's (computed just before): on its path, then handed to the usual one over the last 0.8 s
export function arrivalCam(pos, look) {
  if (S.intro.cam) return S.intro.cam(pos, look);
  const A = ARRIVE, [x, y, z, lx, ly, lz] = trackAt(A.path, Math.min(A.t, A.end)), w = arrSmooth((A.t - (A.end - 0.8)) / 0.8);
  pos.copy(tmp2.set(x, y, z).lerp(pos, w)); look.copy(tmp2.set(lx, ly, lz).lerp(look, w)); base.copy(look);
}
function arrivalBanner() {
  const A = ARRIVE; if (A.banner) return; A.banner = true;
  // the welcome first (76-banners.js), read before the land is counted; it holds the screen (ZN.until), so the land's own banner comes a moment after it left
  if (!ONB.quiet) welcomeShow(welcomeCtx(A.back));
  // the zone and the place you end in, settled by hand (zoneTick waits for the arrival to end): written in the notebook, not announced.
  // The welcome is the news of the arrival; two more banners over the first steps were too much at once (Léo, 28/12)
  const r = locate(A.to);
  Object.assign(ZN, { candZ: r.zone, sinceZ: simT, candS: r.sub, sinceS: simT, last: null });
  for (const [book, q] of [[PROGRESS.zones, r.zone], [PROGRESS.subs, r.sub]]) if (q && !book[q.id]) (PROGRESS.later ??= []).push(q.id); // their seals are owed: the first time you come back (settle, 75-places.js)
  settle("zone", r.zone, true); if (r.sub) settle("sub", r.sub, true);
}
// a key or a click: you are at the end at once, the gate shut behind you and everything lit, its sounds cut, the camera glides to its place
export function arrivalSkip() {
  const A = ARRIVE; if (A.phase !== "play") return;
  player.position.copy(A.to); stride(player, 0, 0); cueHush(); fxCutOwn(A, 0.2);
  if (A.gate > 0) snd(SFX.close, GATE_AT, 1, 0.6); A.gateTo = false; A.shut = true; setGate(0); A.port = A.portTo = 0; passAll(true);
  S.tr = 0.8; $("#cine b").style.opacity = 0; arrivalBanner(); arrivalEnd();
}
export function arrivalEnd() {
  const A = ARRIVE; if (A.phase === "done") return; A.phase = "done"; S.intro = null; if (CINE.cur === A) CINE.cur = null; stride(player, 0, 0);
  A.port = A.portTo = 0; passAll(true); if (AC) arrBedsOff();
  GATEKEEP.on = false; $("#cine b").style.opacity = 0; $("#cine").classList.remove("on"); document.body.classList.remove("intro"); document.body.classList.add("arrived");
  setTimeout(() => document.body.classList.remove("arrived"), 1000);
}
// what a key or a click does in front of the game: the way in, then skipping the arrival (the same press never does both)
const ARR_MOD = new Set(["shift", "control", "alt", "meta", "capslock", "tab"]);
// the second loading screen first shows its way out, then calls back; the entry's second version comes next, then the arrival as it was
function arrivalEnter() { if (LOAD2.leave?.(arrivalEnter)) return; audioOn(); if (ONB.enter?.()) return; if (gardeEntryFirst(arrivalEnter)) return; arrivalStart(); loadHide(); }
export function loadHide() { const el = $("#load"); if (!LOAD2.on || !ARRIVE.plays) { el.classList.add("off"); setTimeout(() => (el.style.display = "none"), 600); } if (ARRIVE.phase !== "play") GATEKEEP.on = false; }
// the last step is over: the way in opens once the sounds and (prod) the server are there
export async function loadDone() {
  await PRELOAD.all; await Promise.all(LOAD.waits); LOAD.done = true;
  if (!ARRIVE.plays) return loadHide();
  $("#enter").hidden = false; $("#load").classList.add("ready"); LOAD2.ready();
  if (hv("intro") === "hold") return;
  // no click needed when the browser already lets the sound play (prod: you came from the site's hub by a click), nor for #intro
  // the second loading screen: its button, and nothing else
  if (HASH.includes("intro") || (!LOAD2.on && navigator.userActivation?.hasBeenActive)) arrivalEnter();
  const jump = +hv("introt"); if (jump && ARRIVE.phase === "play") { const real = clk.getDelta; clk.getDelta = () => 0.05; frame.noDraw = true; for (let i = 0; i < jump * 20; i++) frame(); clk.getDelta = real; frame.noDraw = false; }
}

export function init() {
ARRIVE = (() => {
  const words = HASH.replace(/^#/, "").split("&").filter(Boolean), mode = hv("intro");
  const plays = !VIGNETTE && (HASH.includes("intro") || words.every((w) => ARRIVE_OK.test(w)));
  const back = mode === "back" || (mode !== "new" && Object.keys(PROGRESS.zones).length > 0);
  return { plays, back, plan: ARR_PLAN[back ? "back" : "first"], phase: plays ? "setup" : null, t: 0, v: 0, banner: false, gate: 0, gateTo: 0, port: 0, portTo: 0, seen: null, flagAt: null, from: V(0, 0, 0), to: V(0, 0, 0), ph: 0, foot: 0, cues: {} };
})();
/* --- its sounds (sons/README.md, « L'arrivée »): real CC0 takes, levelled like the rest (AUDIO.mean = the file's own mean level, tools/loud.sh) --- */
Object.assign(AUDIO.mean, { arr_wind: -18.1, arr_gust: -18, arr_ignite: -19, arr_chain: -23, arr_rumble: -13.3, arr_clang: -21.8, arr_crows: -20.3, arr_swell: -19.4 });
Object.assign(AUDIO.cues, {
  // a gust as the screen opens; a brazier catching; the chains and the weight of the portcullis under its ratchet (gate-winch), its stop at the top
  "arr-gust": { id: "arr_gust", db: -31 }, "arr-ignite": { id: "arr_ignite", db: -30 }, "arr-chain": { id: "arr_chain", db: -28 }, "arr-rumble": { id: "arr_rumble", db: -27 }, "arr-clang": { id: "arr_clang", db: -27 },
  // crows off the towers when the leaves open; the swell under the climb (its top 3.1 s after its start: on the kingdom), as loud as a land found less 2 dB; a bell from the castle
  "arr-crows": { id: "arr_crows", db: -33 }, "arr-swell": { id: "arr_swell", db: -19, duck: true }, "arr-bell": { id: "bell_3", db: -34 },
});
// the gate's two leaves, hung on the towers: each turns on its hinge into the kingdom
GATE_LEAVES = [-1, 1].map((s) => {
  const v = new Vox(), half = GATE.w / 2, n = 5, sw = half / n, x0 = s < 0 ? 0 : -half, z = -GATE.d / 2;
  for (let k = 0; k < n; k++) v.box(x0 + k * sw, 0, z, sw - 0.03, GATE.h, GATE.d, (k + (s < 0 ? 0 : 1)) % 2 ? "#5a3a1e" : "#6b4527");
  v.box(x0, 1.3, z - 0.1, half, 0.3, 0.12, "#2b2b35").box(x0, 4, z - 0.1, half, 0.3, 0.12, "#2b2b35").box(s < 0 ? half - 0.5 : -half + 0.3, 2.4, z - 0.16, 0.2, 0.3, 0.1, "#d9b84a");
  // the wicket new members come in by (55-flows.js: member), on the east leaf
  if (s > 0) v.box(-half + 0.9, 0, z - 0.09, 1.6, 2.5, 0.1, "#0a0a0d").box(-half + 0.7, 2.5, z - 0.1, 2, 0.2, 0.12, "#2b2b35");
  // the pass's side wears the same: the two iron straps, the handle, the wicket (the planks' own face was bare out there)
  const zo = z + GATE.d; v.box(x0, 1.3, zo - 0.02, half, 0.3, 0.12, "#2b2b35").box(x0, 4, zo - 0.02, half, 0.3, 0.12, "#2b2b35").box(s < 0 ? half - 0.5 : -half + 0.3, 2.4, zo + 0.06, 0.2, 0.3, 0.1, "#d9b84a");
  if (s > 0) v.box(-half + 0.9, 0, zo - 0.01, 1.6, 2.5, 0.1, "#0a0a0d").box(-half + 0.7, 2.5, zo - 0.02, 2, 0.2, 0.12, "#2b2b35");
  const g = add(v.build()); g.position.set(s < 0 ? GATE.x : GATE.x + GATE.w, 0, GATE.z + GATE.d / 2); g.userData.s = s; return g;
});
GATE_Q = [GATE.x, 0, GATE.z, GATE.x + GATE.w, GATE.h, GATE.z + GATE.d];
GATE_AT = V(GATE.x + GATE.w / 2, 2.5, GATE.z);
dyn.push(GATE_Q);
/* --- what the arrival moves at the gate: the portcullis and what hauls it, the fires of the way and of the towers, the eyes (two stone heads,
   the lintel), two banners, the light that comes through the open leaves --- */
// THE HAUL, on each tower's face outside: a wheel (ARR_WHEEL up, its axle in two iron cheeks), a chain over it. One end goes down to a stone
// weight between two rails, the other into a collar at the lintel's foot, to the portcullis. The weight comes down what the portcullis goes up.
// ARR_DROP: the weight comes down a little less than the portcullis goes up, it stops a hand over its stone pad
ARR_LINKS = 2 * (Math.ceil((ARR_WHEEL.y - 1.5) / ARR_WHEEL.link) + Math.ceil((ARR_WHEEL.y - 5.4) / ARR_WHEEL.link));
PASS_FX = (() => {
  const v = new Vox(), w = GATE.w, h = GATE.h + 0.3, W = ARR_WHEEL;
  for (let x = 0; x <= w - 0.2; x += 0.98) v.box(GATE.x + x, 0.35, -0.11, 0.22, h - 0.35, 0.22, "#2b2b35").box(GATE.x + x + 0.03, 0, -0.08, 0.16, 0.35, 0.16, "#8d8d98");
  for (let y = 1.1; y < h; y += 1.4) v.box(GATE.x, y, -0.07, w, 0.2, 0.14, "#3a3a44");
  const port = add(v.build()); port.position.set(0, 0, PASS.port);
  const glow = (x, y, z, sx, sy, sz) => { const m = fxSolid("#ff4757"); m.position.set(x, y, z); m.userData.s = [sx, sy, sz]; return add(m); };
  // the fires were made with the pass (45-around.js) so that they have their lamps; here: which lamp and which halo is whose
  const fire = (f) => { f.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); const src = SRC.find((s) => s.fl && Math.abs(s.p.x - f.position.x) < 0.1 && Math.abs(s.p.z - f.position.z) < 0.1) ?? null, hi = haloSrc.indexOf(src); return { f, z: f.position.z, lit: true, src, i0: src?.i ?? 0, hi, hy: hi >= 0 ? halos.a.getY(hi) : 0 }; };
  const braz = PASS.fires.map(fire), top = PASS.tops.map(fire);
  // a head's eyes are its sprite's row 6 (six pixels), its lamp the two red pixels of row 1; my eye on the lintel: the same slit
  const P = PASS, head = (s) => ({ lit: true, k: 1, at: V(s * P.cx, P.plinth + 5.5 * P.px, P.z0 + 5.6 * P.px), m: [glow(s * P.cx, P.plinth + 5.5 * P.px, P.z0 + 5.6 * P.px - 0.44, 6 * P.px, P.px, 0.16), glow(s * P.cx, P.plinth + 10.5 * P.px, P.z0 + P.px, 2 * P.px + 0.08, P.px + 0.08, 2 * P.px + 0.08)] });
  const eyes = [head(-1), head(1), { lit: true, k: 1, at: V(0, 8.7, 213.3), m: [glow(0, 8.7, 213.26, 4.5, 0.9, 0.12)] }];
  const flags = [-7.75, 7.75].map((x) => finBanner([x, PASS.tower - 0.6, 213.58, 3, PASS.tower - 0.6 - (ARR_WHEEL.y + 3.5 * ARR_WHEEL.r), "z"])); // their foot hangs 3.5 r over the haul's axles: a wheel's corner turns up to 1.41 r, from the road it stands 0.25 m higher against the cloth, the cloth drops 7 % past its length (0.6 m): 0.4 m is left between them
  // the haul's fixed parts, its two wheels, its two weights, and every link of its chains in one mesh
  const m = new Vox(), IRON = "#2b2b35", wheels = [], weights = [];
  for (const s of [-1, 1]) {
    const cx = (s * (W.xa + W.xb)) / 2;
    m.box(cx - 0.5, W.y - 0.35, 213.5, 0.16, 0.7, 0.75, IRON).box(cx + 0.34, W.y - 0.35, 213.5, 0.16, 0.7, 0.75, IRON).box(cx - 0.6, W.y - 0.5, 213.5, 1.2, 0.16, 0.3, "#55555f");
    for (const dx of [-0.62, 0.5]) m.box(s * W.xa + dx, 0.2, 213.55, 0.12, W.wy + 0.2, 0.12, IRON); // the weight's rails
    m.box(s * W.xa - 0.7, 0, 213.5, 1.4, 0.2, 0.75, "#55555f").box(s * W.xb - 0.3, 5.1, 213.5, 0.6, 0.35, 0.7, "#6b6b75").box(s * W.xb - 0.16, 5.45, 213.78, 0.32, 0.1, 0.32, IRON); // the stop under it, the collar
    const wh = new Vox(), R = W.r; wh.box(-R, -0.09, -0.07, 2 * R, 0.18, 0.14, "#4a4a56").box(-0.09, -R, -0.07, 0.18, 2 * R, 0.14, "#4a4a56").box(-0.2, -0.2, -0.12, 0.4, 0.4, 0.24, IRON);
    wh.box(-R, R - 0.14, -0.1, 2 * R, 0.14, 0.2, IRON).box(-R, -R, -0.1, 2 * R, 0.14, 0.2, IRON).box(-R, -R, -0.1, 0.14, 2 * R, 0.2, IRON).box(R - 0.14, -R, -0.1, 0.14, 2 * R, 0.2, IRON);
    const wg = add(wh.build(false)); wg.position.set(cx, W.y, W.z); wg.userData.s = s; wheels.push(wg);
    const wt = new Vox(); wt.box(-0.5, -1.2, -0.3, 1, 1.2, 0.6, "#6b6b75").box(-0.54, -0.5, -0.34, 1.08, 0.16, 0.68, IRON).box(-0.54, -1.05, -0.34, 1.08, 0.16, 0.68, IRON).box(-0.1, 0, -0.1, 0.2, 0.14, 0.2, IRON).box(-0.22, -0.92, -0.33, 0.44, 0.3, 0.04, "#b3202f");
    const tg = add(wt.build(false)); tg.position.set(s * W.xa, W.wy, W.z); weights.push(tg);
  }
  add(m.build(false));
  const links = new T.InstancedMesh(UNIT, new T.MeshLambertMaterial({ color: "#3a3a44" }), ARR_LINKS); links.raycast = () => { /* the pointer goes through */ }; links.frustumCulled = false; links.count = 0; add(links);
  // the light through the open leaves: three pale slabs on the court's flagstones, wider and fainter away from the gate, and the doorway itself
  const shaft = [[0, 0.07, 213, 9.4, 0.02, 9, 1], [0, 0.07, 222.5, 12, 0.02, 10, 0.6], [0, 0.07, 232, 15, 0.02, 9, 0.28], [0, 2.8, 206.9, 9.8, 5.6, 0.05, 0.7]].map(([x, y, z, sx, sy, sz, k]) => { const q = fxMesh(fxMat("#ffe9bd", 0)); q.position.set(x, y, z); q.scale.set(sx, sy, sz); q.userData.k = k; q.visible = false; return add(q); });
  return { port, braz, top, eyes, flags, flag: 1, wheels, weights, links, shaft, light: 0 };
})();
ARR_LM = new T.Matrix4();
ARR_DUST = new T.Color("#b8aa8a");
ARR_DUST2 = new T.Color("#8a7f66");
ARR_SNOW = new T.Color("#e9e9ee");
ARRIVE.skip = arrivalSkip;
GATEKEEP.fn = (e) => {
  const ours = ONB.gate?.(e) ?? null; if (ours !== null) return ours; // onboarding/
  const press = (e.type === "pointerdown" && e.button === 0) || (e.type === "keydown" && !e.repeat && !e.metaKey && !e.ctrlKey && !ARR_MOD.has((e.key ?? "").toLowerCase()));
  // a finale's own cutscene (74-queue.js): held, the press skips it (75-hold.js)
  if (CINE.cur && CINE.cur !== ARRIVE) { const s = CINE.cur; if (s.now?.(e)) return false; return holdGate(e, press, (by) => s.skip?.(by), () => CINE.cur === s); }
  if (ARRIVE.phase === "play") {
    return holdGate(e, press && performance.now() - ARRIVE.at > 400, arrivalSkip, () => ARRIVE.phase === "play");
  }
  if ((LOAD2.enters ? LOAD2.enters(e) : press) && LOAD.done && ARRIVE.phase === "wait" && !$("#enter").hidden) arrivalEnter();
  return !!LOAD2.lets?.(e);
}; // a first visit meets the entry first: 87-garde-3-jeu.js
// a sound context made without a click (#intro) starts at the next one
addEventListener("pointerdown", () => { if (AC?.state === "suspended") AC.resume(); }, { capture: true });
}
