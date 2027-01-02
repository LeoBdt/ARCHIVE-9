import { $, T, V } from "../engine/boot.js";
import { GATEKEEP, LOAD, PRELOAD } from "../ui/loading-screen.js";
import { LOADER } from "../ui/loading/loader.js";
import { HASH, S, UNIT, VIGNETTE, Vox, add, dyn, hv, simT } from "../engine/three-setup.js";
import { AC, BUF, BUS, SFX, audioOn, cueHush, snd } from "../sound/sound.js";
import { fires } from "../world/castle.js";
import { GATE, PASS } from "../world/surroundings.js";
import { player, stride } from "../actors/people.js";
import { OPT } from "../ui/options.js";
import { AUDIO } from "../sound/audio.js";
import { CINE } from "../ui/announce-queue.js";
import { holdGate } from "../ui/hold-to-skip.js";
import { PROGRESS, ZN, locate, settle } from "../world/places.js";
import { banner, bannerSet } from "../world/show-cloth.js";
import { easeOut, through } from "../world/show-light.js";
import { SRC, haloSrc, halos } from "../world/lights.js";
import { base, camTarget } from "../engine/loop.js";
import * as ONB from "../onboarding/index.js";

/* ---------- the way in: you wait outside the south gate, down the gorge, while the screen in front is up (the loading screen, the entry's
   booklet, the first letter's sheet); then you stand inside the gate, shut behind you, your own camera behind you. The gate itself is here
   too: its leaves, its portcullis and what hauls it, the fires of the way ---------- */
// It plays when the page opens without a test hook. Any hash word outside ARRIVE_OK (go=, at=, tp=, room=, st=, follow=, sim=, vignette, map…)
// spawns you where the hook says. #intro goes in without waiting for a click (headless), #intro=hold stops on the loading screen with its button.
const ARRIVE_OK = /^(jour|nuit|dbg|snd|admin|proprio|phase=.*|ui=.*|px=.*|aa=.*|intro(=.*)?)$/;
// from: where you wait (z); cam: where the camera stands meanwhile, [t, x, y, z, the point it looks at: x, y, z].
// first: behind the entry's booklet. The first letter has its own, nearer the gate (onboarding/index.js)
export const ARR_PLAN = { first: { from: 272, cam: [[0, 1.2, 2, 285.5, 0, 3.5, 262]] } };
// how far the leaves swing (rad), like the doors (doorLeaf)
const ARR_LEAF = 1.45;
// the music waits this long once the screen in front is gone: the gate first, then the kingdom
export const ARR_MUSIC_S = 9.5;
export let ARRIVE;
// the wind of the gorge, a bed of its own on the ambience bus while you wait outside; the town's voices behind the booklet are at ARR_TOWN_DB
export const ARR_WIND_DB = -37, ARR_TOWN_DB = -41;
let ARR_WIND = null;
export function arrWind(lvl) {
  if (!AC) return;
  if (!ARR_WIND) { if (!BUF.arr_wind || lvl <= 0) return; const src = AC.createBufferSource(), g = AC.createGain(); src.buffer = BUF.arr_wind; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(BUS.amb); src.start(); ARR_WIND = { src, g }; }
  ARR_WIND.g.gain.setTargetAtTime(lvl * (OPT.amb ? 1 : 0), AC.currentTime, 0.35);
}
function arrWindOff() { const b = ARR_WIND; if (!b) return; b.g.gain.setTargetAtTime(0, AC.currentTime, 0.4); b.src.stop(AC.currentTime + 2.5); ARR_WIND = null; }
// the gate's two leaves, hung on the towers: each turns on its hinge into the kingdom
let GATE_LEAVES;
let GATE_Q;
let GATE_AT;
export function setGate(k) { ARRIVE.gate = k; for (const g of GATE_LEAVES) g.rotation.y = -g.userData.s * ARR_LEAF * k; GATE_Q[3] = k > 0.05 ? GATE_Q[0] : GATE.x + GATE.w; }
/* --- what moves at the gate: the portcullis and what hauls it, the fires of the way and of the towers, the eyes (two stone heads,
   the lintel), two banners --- */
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
// the chains have run by as much, the weights are down by as much
export function passDraw() {
  const X = PASS_FX, A = ARRIVE, W = ARR_WHEEL, run = A.port * (GATE.h + 0.3);
  for (const e of X.eyes) for (const m of e.m) { m.visible = e.k > 0.01; m.scale.set(m.userData.s[0], m.userData.s[1] * easeOut(e.k), m.userData.s[2]); }
  for (const g of X.flags) bannerSet(g, easeOut(X.flag) * (1 + 0.07 * Math.sin(X.flag * Math.PI)));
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
}
// all of it lit (the gate of a kingdom you know, the gate once you are in) or all of it out (before your first steps)
function passAll(on) { const X = PASS_FX; for (const b of [...X.braz, ...X.top]) passFire(b, on); for (const e of X.eyes) { e.lit = on; e.k = on ? 1 : 0; } X.flag = on ? 1 : 0; passDraw(); }
export const arrSmooth = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

// at load (engine/loop.js, with the spawn hooks): you stand outside, down the gorge; the screen in front waits for the click
export function arrivalSetup() {
  setGate(0); passAll(true); if (!ARRIVE.plays) return;
  const A = ARRIVE;
  A.pitch0 = S.pitch; A.dist0 = S.dist; arrivalReset(); S.intro = A; A.phase = "wait";
  document.body.classList.add("intro"); $("#cine").classList.add("on");
}
// you, the gate and the camera put where you wait. Someone new finds the fires out and the portcullis down; A.back (a kingdom you know): lit and lifted
export function arrivalReset() {
  const A = ARRIVE, P = A.plan;
  // where you end: the usual camera behind you stands 3 m inside the towers' north face, between the pass's walls
  A.from.set(GATE.x + GATE.w / 2, 0, P.from); A.to.set(A.from.x, 0, 200.5 - A.dist0 * Math.cos(A.pitch0)); A.path = P.cam;
  Object.assign(A, { settled: false, port: A.back ? 1 : 0 });
  player.position.copy(A.from); player.rotation.y = Math.PI;
  Object.assign(S, { yaw: 0, cy: 0, pitch: A.pitch0, cp: A.pitch0, dist: A.dist0, cd: A.dist0 });
  setGate(0); passAll(A.back); camTarget.copy(A.from).y += 1.5;
}
// every frame you wait, in place of your keys (engine/loop.js)
export function arrivalTick() {
  // a cutscene holds the stage (S.intro = a show with a `cam`: the finales): your keys are frozen, nothing else
  if (S.intro.cam) return;
  if (ARRIVE.phase === "wait") player.position.copy(ARRIVE.from);
}
// the camera while you wait, in place of the loop's (computed just before)
export function arrivalCam(pos, look) {
  if (S.intro.cam) return S.intro.cam(pos, look);
  const [, x, y, z, lx, ly, lz] = ARRIVE.path[0];
  pos.set(x, y, z); look.set(lx, ly, lz); base.copy(look);
}
// the zone and the place you end in, settled by hand (zoneTick waits for the way in to end): written in the notebook, not announced
function arrivalSettle() {
  const A = ARRIVE; if (A.settled) return; A.settled = true;
  const r = locate(A.to);
  Object.assign(ZN, { candZ: r.zone, sinceZ: simT, candS: r.sub, sinceS: simT, last: null });
  for (const [book, q] of [[PROGRESS.zones, r.zone], [PROGRESS.subs, r.sub]]) if (q && !book[q.id]) (PROGRESS.later ??= []).push(q.id); // their seals are owed: the first time you come back (settle, world/places.js)
  settle("zone", r.zone, true); if (r.sub) settle("sub", r.sub, true);
}
// in: you stand inside the gate, shut behind you and everything lit, the camera glides to its place
export function arrivalIn() {
  const A = ARRIVE;
  player.position.copy(A.to); stride(player, 0, 0); cueHush();
  if (A.gate > 0) snd(SFX.close, GATE_AT, 1, 0.6); setGate(0);
  S.tr = 0.8; arrivalSettle(); A.phase = "in"; arrivalEnd();
}
export function arrivalEnd() {
  const A = ARRIVE; if (A.phase === "done") return; A.phase = "done"; S.intro = null; if (CINE.cur === A) CINE.cur = null; stride(player, 0, 0);
  A.port = 0; passAll(true); if (AC) arrWindOff();
  GATEKEEP.on = false; $("#cine b").style.opacity = 0; $("#cine").classList.remove("on"); document.body.classList.remove("intro"); document.body.classList.add("arrived");
  setTimeout(() => document.body.classList.remove("arrived"), 1000);
}
// what a key or a click does in front of the game: the way in
const ARR_MOD = new Set(["shift", "control", "alt", "meta", "capslock", "tab"]);
// the loading screen first shows its way out, then calls back
function arrivalEnter() { if (LOADER.leave(arrivalEnter)) return; audioOn(); ONB.start(); }
export function loadHide() { const el = $("#load"); if (!ARRIVE.plays) { el.classList.add("off"); setTimeout(() => (el.style.display = "none"), 600); } GATEKEEP.on = false; }
// the last step is over: the way in opens once the sounds and (prod) the server are there
export async function loadDone() {
  await PRELOAD.all; await Promise.all(LOAD.waits); LOAD.done = true;
  if (!ARRIVE.plays) return loadHide();
  $("#enter").hidden = false; LOADER.ready();
  if (hv("intro") === "hold") return;
  // its button, and nothing else (but #intro)
  if (HASH.includes("intro")) arrivalEnter();
}

export function init() {
ARRIVE = (() => {
  const words = HASH.replace(/^#/, "").split("&").filter(Boolean);
  const plays = !VIGNETTE && (HASH.includes("intro") || words.every((w) => ARRIVE_OK.test(w)));
  return { plays, back: Object.keys(PROGRESS.zones).length > 0, plan: ARR_PLAN.first, phase: plays ? "setup" : null, settled: false, gate: 0, port: 0, from: V(0, 0, 0), to: V(0, 0, 0) };
})();
/* --- its sounds: real CC0 takes, levelled like the rest (AUDIO.mean = the file's own mean level) --- */
Object.assign(AUDIO.mean, { arr_wind: -18.1, arr_chain: -23, arr_rumble: -13.3, arr_clang: -21.8 });
// the chains and the weight of the portcullis under its ratchet (gate-winch), its stop at the top
Object.assign(AUDIO.cues, { "arr-chain": { id: "arr_chain", db: -28 }, "arr-rumble": { id: "arr_rumble", db: -27 }, "arr-clang": { id: "arr_clang", db: -27 } });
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
/* --- what moves at the gate: the portcullis and what hauls it, the fires of the way and of the towers, the eyes (two stone heads,
   the lintel), two banners --- */
// THE HAUL, on each tower's face outside: a wheel (ARR_WHEEL up, its axle in two iron cheeks), a chain over it. One end goes down to a stone
// weight between two rails, the other into a collar at the lintel's foot, to the portcullis. The weight comes down what the portcullis goes up.
// ARR_DROP: the weight comes down a little less than the portcullis goes up, it stops a hand over its stone pad
ARR_LINKS = 2 * (Math.ceil((ARR_WHEEL.y - 1.5) / ARR_WHEEL.link) + Math.ceil((ARR_WHEEL.y - 5.4) / ARR_WHEEL.link));
PASS_FX = (() => {
  const v = new Vox(), w = GATE.w, h = GATE.h + 0.3, W = ARR_WHEEL;
  for (let x = 0; x <= w - 0.2; x += 0.98) v.box(GATE.x + x, 0.35, -0.11, 0.22, h - 0.35, 0.22, "#2b2b35").box(GATE.x + x + 0.03, 0, -0.08, 0.16, 0.35, 0.16, "#8d8d98");
  for (let y = 1.1; y < h; y += 1.4) v.box(GATE.x, y, -0.07, w, 0.2, 0.14, "#3a3a44");
  const port = add(v.build()); port.position.set(0, 0, PASS.port);
  const glow = (x, y, z, sx, sy, sz) => { const m = through(new T.Mesh(UNIT, new T.MeshBasicMaterial({ color: "#ff4757", fog: false }))); m.position.set(x, y, z); m.userData.s = [sx, sy, sz]; return add(m); };
  // the fires were made with the pass (45-around.js) so that they have their lamps; here: which lamp and which halo is whose
  const fire = (f) => { f.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); const src = SRC.find((s) => s.fl && Math.abs(s.p.x - f.position.x) < 0.1 && Math.abs(s.p.z - f.position.z) < 0.1) ?? null, hi = haloSrc.indexOf(src); return { f, z: f.position.z, lit: true, src, i0: src?.i ?? 0, hi, hy: hi >= 0 ? halos.a.getY(hi) : 0 }; };
  const braz = PASS.fires.map(fire), top = PASS.tops.map(fire);
  // a head's eyes are its sprite's row 6 (six pixels), its lamp the two red pixels of row 1; my eye on the lintel: the same slit
  const P = PASS, head = (s) => ({ lit: true, k: 1, at: V(s * P.cx, P.plinth + 5.5 * P.px, P.z0 + 5.6 * P.px), m: [glow(s * P.cx, P.plinth + 5.5 * P.px, P.z0 + 5.6 * P.px - 0.44, 6 * P.px, P.px, 0.16), glow(s * P.cx, P.plinth + 10.5 * P.px, P.z0 + P.px, 2 * P.px + 0.08, P.px + 0.08, 2 * P.px + 0.08)] });
  const eyes = [head(-1), head(1), { lit: true, k: 1, at: V(0, 8.7, 213.3), m: [glow(0, 8.7, 213.26, 4.5, 0.9, 0.12)] }];
  const flags = [-7.75, 7.75].map((x) => banner([x, PASS.tower - 0.6, 213.58, 3, PASS.tower - 0.6 - (ARR_WHEEL.y + 3.5 * ARR_WHEEL.r), "z"], 1)); // their foot hangs 3.5 r over the haul's axles: a wheel's corner turns up to 1.41 r, from the road it stands 0.25 m higher against the cloth, the cloth drops 7 % past its length (0.6 m): 0.4 m is left between them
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
  return { port, braz, top, eyes, flags, flag: 1, wheels, weights, links };
})();
ARR_LM = new T.Matrix4();
GATEKEEP.fn = (e) => {
  const ours = ONB.gate(e); if (ours !== null) return ours; // the first letter's sheet
  const press = (e.type === "pointerdown" && e.button === 0) || (e.type === "keydown" && !e.repeat && !e.metaKey && !e.ctrlKey && !ARR_MOD.has((e.key ?? "").toLowerCase()));
  // a finale's own cutscene (74-queue.js): held, the press skips it (75-hold.js)
  if (CINE.cur && CINE.cur !== ARRIVE) { const s = CINE.cur; if (s.now?.(e)) return false; return holdGate(e, press, (by) => s.skip?.(by), () => CINE.cur === s); }
  if (LOADER.enters(e) && LOAD.done && ARRIVE.phase === "wait" && !$("#enter").hidden) arrivalEnter();
  return LOADER.lets(e);
}; // a first visit meets the entry first: 87-garde-3-jeu.js
// a sound context made without a click (#intro) starts at the next one
addEventListener("pointerdown", () => { if (AC?.state === "suspended") AC.resume(); }, { capture: true });
}
