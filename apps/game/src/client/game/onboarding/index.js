import { DEVTOOLS, REDUCED } from "../engine/boot.js";
import { S, cam, simT } from "../engine/three-setup.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { ARRIVE, ARR_PLAN, arrivalReset, arrivalSkip, arrivalStart, loadHide } from "../camera/arrival.js";
import { occluded } from "../camera/camera.js";
import { exitRoom, follow, mapOpen, unfollow } from "../camera/views.js";
import { camTarget } from "../engine/loop.js";
import { bodies, player, movers, visitors } from "../actors/people.js";
import { nm, salons } from "../data/flows.js";
import { SECRETS } from "../world/surroundings.js";
import { annBusy, cineEnd, cineStart } from "../ui/announce-queue.js";
import { gardeEntryFirst } from "../ui/wardrobe-game.js";
import { fondOff } from "../ui/wardrobe-backdrop.js";
import { toggleOpts } from "../ui/options.js";
import { EMW } from "../emotes/emotes.js";
import { html } from "../../ui/html.ts";
import "../../style-onboarding.css";
import { ONB } from "./switch.js";
import { arriving, fresh, next, resumed } from "./state.ts";
import * as STORE from "./store.js";
import { TXT } from "./texts.js";
import * as PAGE from "./page.js";
import * as PASS from "./pass.js";
import * as REVEAL from "./reveal.js";
import * as THREAD from "./thread.js";
import * as LETTER from "./letter.js";
import * as ANSWER from "./answer.js";
import * as AFTER from "./after.js";
import { WAYS } from "./variants.js";

/* ---------- the first minutes: your first letter ----------
   You sign your pass before the shut gate, you write one line to ARCHIVE-9, the gate opens on the kingdom, and you carry your letter up the road
   every message takes, to its eye. It answers, pays you, and shows three ways on. One key asked for at a time, only when it is of use.
   What comes next is decided in state.ts; this file plays each step. Nothing here is sent to the others: they see someone walk in,
   walk up the road, stand a few seconds before the keep.
   The character is chosen before all this (the entry). variants.js holds three other ways in; the choice between them is the address's (dev/tools.js). */
const { say, ask, asked, unask } = PAGE;
export const D = { st: null, on: false, heroT: 0, from: null, t: 0, stepAt: 0, walked: 0, last: null, yaw0: 0, told: new Set(), askAt: 0, target: null, calm: 0, dest: null, lesson: false, turnTo: null, met: 0, way: null, fresh: false, words: null };
const API = { arrived(words, s = 2.8) { D.words = words; D.wait = s; S.dist = 7.5; S.pitch = 0.34; /* before the well, not behind it */ send("arrived"); }, landed() { S.yaw = 0; near(); API.arrived(null, 2.2); }, learn: (l) => { if (!learned(l)) learn(l); }, skip: () => send("skip") };
const me = () => ({ x: player.position.x, y: player.position.y + 1.2, z: player.position.z });
// the side of someone that you do not stand on
const side = (p) => { const a = PAGE.onScreen(p), b = PAGE.onScreen(player.position); return a && b && b.x > a.x ? -1 : 1; };
const learned = (l) => D.st.learned.includes(l);
function send(t, more = {}) { const was = D.st; D.st = STORE.save(next(was, { t, ...more })); if (D.st.step !== was.step) enter(D.st.step); }
function learn(lesson, done = true) { if (asked() === lesson) unask(done); D.askAt = simT; if (!learned(lesson)) D.st = STORE.save(next(D.st, { t: "learned", lesson })); }

/* --- a step begins --- */
function enter(step) {
  D.stepAt = simT; D.told.clear();
  if (step === "pass" || step === "word") return PASS.passOpen() ? PASS.passDraw(step) : openPass(step);
  if (step === "reveal") { PASS.passClose(); LETTER.letterCarry(); D.from = { pos: cam.position.clone(), look: null, t: 0 }; REVEAL.revealStart(); fondOff(); return REDUCED ? stills() : arrivalStart(); }
  if (step === "walk") return D.way ? wayIn() : road();
  if (step === "answer") { unask(); PAGE.hush(); PAGE.goal(null); THREAD.threadOff(); return ANSWER.answerPlay(() => ANSWER.answerShow(D.st.word, D.st.paid, () => send("read"))); }
  if (step === "free") { unask(); if (D.words) say(D.words); return; } // the coins first, or its first words (free)
  if (step === "done") finish();
}
function openPass(step) { D.heroT = 0; PASS.passShow(step, (name, word) => (name === "word" ? send("word", { word }) : send(name))); }
/* another way in than the road with the letter: you stand where it begins, and it takes over. `inside`: you had passed the gate already */
function wayIn(inside = false) {
  D.words = null; leaveGate(); if (D.way.from && !inside) { player.position.set(0, 0, D.way.from); camTarget.copy(player.position).y += 1.5; } near(); PAGE.hudAway(true); D.way.start(API);
}
/* the road: the letter over your head, the thread at your feet, the bars away */
function road(resume = false) {
  if (resume) near();
  Object.assign(D, { walked: 0, last: null, yaw0: S.yaw, askAt: simT, target: null }); PAGE.hudAway(true); if (!LETTER.letterAt()) LETTER.letterCarry();
  THREAD.threadTo(); say(resume ? TXT.resume : TXT.go);
}
function finish() {
  const skipped = D.st.end === "skipped", early = PASS.passOpen(); unask(); PAGE.goal(null); AFTER.freeClose();
  if (skipped) { D.way?.stop(); THREAD.threadOff(); if (LETTER.letterAt()) { LETTER.letterGone(); say(TXT.left, 4500); } PAGE.hudAway(false); }
  if (early) { PASS.passClose(); fondOff(); D.from = null; leaveGate(); }
}
/* straight in: you stand inside the gate, your camera behind you, the eyelids open */
function leaveGate() { ONB.quiet = true; PAGE.lidsShut(true, 0); if (ARRIVE.phase !== "play") arrivalStart(); if (ARRIVE.phase === "play") arrivalSkip(); S.tr = 0; camTarget.copy(player.position).y += 1.5; setTimeout(() => PAGE.lidsShut(false, 420), 60); }
/* less motion: three pictures, cut one to the next, the same words */
function stills() {
  loadHide(); REVEAL.stillNames(); let i = -1, t0 = 0; const show = { word: "passer", skip: end, cam(pos, look) {
    if (i < 0 || simT - t0 > 3.2) { t0 = simT; i++; if (i >= REVEAL.STILLS.length) return end(); }
    const [p, kind] = REVEAL.STILLS[i]; pos.set(p[0], p[1], p[2]); look.set(p[3], p[4], p[5]); REVEAL.still(kind); } };
  function end() { cineEnd(show); REVEAL.revealEnd(); S.intro = ARRIVE; leaveGate(); landed(); }
  cineStart(show);
}
// the road is walked with the camera lower and nearer than the game's usual place: you see yourself, the letter, the thread, the houses' doors. The wheel changes it as ever
const ROAD = { dist: 13, pitch: 0.27 };
function near() { S.dist = S.cd = ROAD.dist; S.pitch = S.cp = ROAD.pitch; S.tr = 0; }
function landed() { near(); REVEAL.revealEnd(); PAGE.lidsShut(false, 420); D.from = null; send("landed"); }

/* --- while a step lasts --- */
const kmFrom = (z) => player.position.z < z;
// a channel's house close to the road ahead, with someone in it
const houseNear = () => salons().find((b) => (b.guests ?? []).length && Math.hypot(b.door.x - player.position.x, b.door.z - player.position.z) < 17);
// a letter on its way that the camera sees well: the one nearest the middle of the picture
function letterInSight() {
  let best = null, d = 1e9; for (const m of movers) { const o = m.o, u = o.userData; if (u.kind !== "letter" || !u.who || !o.parent) continue; const s = PAGE.onScreen(o.position, 150), far = o.position.distanceTo(player.position); if (!s || far > 34 || s.y > innerHeight - 230 || occluded(cam.position, o.position)) continue; const k = Math.abs(s.x - innerWidth / 2) + far * 6; if (k < d) { d = k; best = o; } } return best;
}
function lessons() {
  const p = player.position, wait = simT - D.askAt, id = asked();
  if (D.last) D.walked += Math.hypot(p.x - D.last.x, p.z - D.last.z); D.last = { x: p.x, z: p.z };
  if (Math.abs(S.yaw - D.yaw0) > 0.5 && !learned("turn")) learn("turn", id === "turn");
  if (S.keys.has("shift") && D.walked > 6 && !learned("run")) learn("run", id === "run");
  // the letter followed: how to come back; a step brings you back too
  if (S.follow) { if (id !== "back") { D.yawWas = S.yaw; if (!learned("follow")) learn("follow"); say(TXT.following); ask("back", TXT.k.back, null, () => unfollow()); } return; }
  if (id === "back") { learn("back"); D.turnTo = S.yaw + Math.atan2(Math.sin(D.yawWas - S.yaw), Math.cos(D.yawWas - S.yaw)); /* the letter turned at the corners and your eyes with it: they come back the way you were going */ say(TXT.go); D.askAt = simT; }
  if (ANSWER.answerOpen()) return;
  if (player.position.distanceTo({ x: 0, y: 0, z: -5 }) < 7) { if (id !== "give") { unask(); say(TXT.here); ask("give", TXT.k.give, me, () => give()); } return; }
  if (id === "give") { unask(); say(TXT.go); }
  if (!learned("walk")) { if (D.walked > 3.5) learn("walk"); else { if (wait > 0.8) ask("walk", TXT.k.walk, me); if (wait > 14 && !D.told.has("idle")) { D.told.add("idle"); say(TXT.idle([PAGE.letterOf("KeyW")])); } } return; }
  if (id === "turn" || id === "run" || id === "follow") {
    // nobody has to: a key left alone for a while goes away, and does not come back
    if (id === "follow") { const s = D.target?.parent && PAGE.onScreen(D.target.position, 60); if (!s) { D.target = letterInSight(); if (!D.target) return unask(); say(TXT.passingBy(D.target.userData.who, nm(D.target.userData.b))); } }
    if (simT - D.shownAt > 10) { learn(id, false); if (id === "follow") say(TXT.go); } return;
  }
  const show = (l, words, where, act) => { D.shownAt = simT; ask(l, words, where, act); };
  if (!learned("turn") && wait > 1) return show("turn", TXT.k.turn, me);
  if (!learned("run") && wait > 1.2 && p.z > 70 && S.keys.size) return show("run", TXT.k.run, me);
  if (!learned("follow") && learned("turn") && wait > 1.5 && p.z < 160 && !annBusy()) { const o = letterInSight(); if (o) { D.target = o; say(TXT.passingBy(o.userData.who, nm(o.userData.b))); show("follow", TXT.k.follow, () => D.target?.position, () => D.target?.parent && follow(D.target)); } }

}
function tour() {
  if (S.follow || asked() === "follow" || asked() === "give") return; const tell = (k, text) => { if (D.told.has(k)) return; D.told.add(k); say(text); };
  if (kmFrom(60) && player.position.z > 30) return tell("bridge", TXT.bridge);
  const b = houseNear(); if (b && !D.told.has("house")) return tell("house", TXT.house(b.name, b.guests));
}
function give() { if (D.st.step !== "walk" || S.follow) return; learn("give"); send("given"); }
/* the two keys that wait for their moment, once the road is over: a room full of things to click, someone close by */
function later(dt) {
  if (D.st.end !== "played" || S.st || S.follow || mapOpen() || annBusy()) { if (asked() === "alt" || asked() === "wave") unask(); D.met = 0; return; }
  if (asked() === "alt") { if (S.keys.has("alt")) learn("alt"); else if (!S.room || simT - D.shownAt > 12) learn("alt", false); return; }
  if (asked() === "wave") { if (EMW.open || EMW.on.has(player)) learn("wave"); else if (simT - D.shownAt > 9) learn("wave", false); return; }
  if (asked() && asked() !== "walk") return;
  // someone who has not walked yet: they came as a letter
  if (!learned("walk")) { D.from0 ??= player.position.clone(); if (player.position.distanceTo(D.from0) > 3) { D.from0 = null; learn("walk", asked() === "walk"); } else if (!asked()) ask("walk", TXT.k.walk, me); return; }
  if (S.room && !learned("alt")) { if ((D.met += dt) > 1.5) { D.shownAt = simT; D.met = 0; ask("alt", TXT.k.alt); } return; }
  const v = !S.room && !learned("wave") ? visitors.find((x) => x.position.distanceTo(player.position) < 7) : null;
  if (!v) D.met = 0; else if ((D.met += dt) > 0.6) { D.shownAt = simT; D.met = 0; ask("wave", TXT.k.wave(v.userData.name), () => ({ x: v.position.x, y: v.position.y + 1.3, z: v.position.z, side: side(v.position) })); }
}
/* the three boards, then the map: where you go is where the thread goes */
function free() {
  // walked away without choosing: that is a choice
  if (AFTER.freeOpen()) { if (AFTER.freeFar() > 16) AFTER.freePick(-1); return; }
  if (simT - D.stepAt < (D.way ? D.wait : REDUCED ? 0 : 0.9)) return; // the coins reach the purse first
  if (annBusy() && simT - D.stepAt < 7) return; // a place's banner is up: one thing at a time
  say(TXT.free); AFTER.freeShow((q) => {
    PAGE.hush(); PAGE.hudShow("map"); PAGE.hudAway(false); if (q?.way) { THREAD.threadTo(q.way); D.dest = q; }
    say(q ? (q.way ? TXT.off : q.why) : TXT.mapSay, q ? 6000 : 7000); D.mapAt = simT + (q ? 6.5 : 0.3); send("chosen");
    // the camera turns to the way you chose: you are looking at the keep, everything else is behind you
    if (q?.way) D.turnTo = S.yaw + Math.PI;
  });
}
function mapLesson() {
  if (!D.mapAt || learned("map")) return; if (mapOpen()) { D.mapAt = 0; PAGE.hush(); return learn("map"); }
  if (simT < D.mapAt || S.room || S.follow || (asked() && asked() !== "map")) return;
  if (asked() !== "map") { D.shownAt = simT; if (PAGE.saying() !== TXT.mapSay) say(TXT.mapSay, 7000); ask("map", TXT.k.map, me); } else if (simT - D.shownAt > 10) { D.mapAt = 0; learn("map", false); }
}

export function tick(dt) {
  if (!D.on) return; const st = D.st.step; PASS.passTick(dt); LETTER.letterTick(dt); AFTER.freeTick();
  if (st === "reveal" && !REDUCED) { if (ARRIVE.phase === "play") REVEAL.revealTick(dt); else if (ARRIVE.phase === "done") landed(); }
  // a passer-by coming the other way would hold you head-on for as long as they stand there: on this road you go through. Their boxes are set again each frame
  if (st === "walk") for (const [, q] of bodies) q[4] = -99;
  if (st === "walk" && !S.intro) { if (D.way) D.way.tick(dt, API); else { lessons(); tour(); } }
  D.way?.draw(dt);
  // the answer left open and you gone: it is put away, and paid
  if (ANSWER.answerOpen()) { D.readFrom ??= player.position.clone(); if (player.position.distanceTo(D.readFrom) > 9) ANSWER.answerTake(); } else D.readFrom = null;
  if (st === "free" && !S.intro) free();
  if (st === "done") { mapLesson(); later(dt); }
  if (D.turnTo !== null) { const d = D.turnTo - S.yaw; S.yaw += d * (REDUCED ? 1 : 1 - Math.exp(-dt * 3.5)); if (Math.abs(d) < 0.02 || S.keys.size) D.turnTo = null; }
  const left = THREAD.threadLeft(S.cy); THREAD.threadTick(dt); PAGE.goal(st === "walk" && left && !S.intro ? left.metres : null, left?.turn ?? 0);
  if (D.dest && left && left.metres < 4.5) { D.dest = null; THREAD.threadOff(); }
  PAGE.pageTick();
}
/* the camera: before you while you sign, then round behind you as the road begins */
const HERO = { look: null };
export function camera(pos, look, dt) {
  if (!D.on) return; HERO.look ??= look.clone();
  if (PASS.passOpen()) { D.heroT += dt; PASS.passCam(pos, look, D.heroT); HERO.pos = (HERO.pos ?? pos.clone()).copy(pos); HERO.look.copy(look); return; }
  if (D.from && ARRIVE.phase === "play") { const u = Math.min(1, ARRIVE.t / 1.9), k = 1 - u * u * (3 - 2 * u); if (k <= 0) { D.from = null; return; } pos.lerp(HERO.pos, k); look.lerp(HERO.look, k); }
}
/* every event while the screen is held: the sheet's own */
function gate(e) { return PASS.passOpen() ? PASS.passGate(e) : null; }
/* the way in was pressed. False: not ours, the game goes on as it was */
function start() {
  // someone new makes their character first; they are still new when they come back from it
  const saved = STORE.load(), who = D.fresh ? "new" : arriving(saved, STORE.known()); if (who === "new" && !D.fresh) { D.fresh = true; if (gardeEntryFirst(start)) return true; }
  D.fresh = false; ONB.quiet = true; D.on = true; D.way = WAYS[DEVTOOLS.arrival] ?? null;
  if (who === "back") { D.st = saved ?? { ...fresh(), step: "done", end: "skipped" }; loadHide(); leaveGate(); say(TXT.again(PASS.myName(), SECRETS.filter((s) => !s.found).length), 4500); return true; }
  D.st = who === "new" ? { ...fresh(), step: D.way ? "walk" : "word" } : resumed(saved); ARRIVE.back = false; ARRIVE.plan = ARR_PLAN.welcome; arrivalReset(); loadHide(); GATEKEEP.on = true;
  if (D.way) { if (D.st.step === "walk") wayIn(who !== "new"); else if (D.st.step === "free") { leaveGate(); enter("free"); } else { D.st = { ...fresh(D.st.paid), step: "walk" }; wayIn(); } }
  else if (D.st.step === "pass" || D.st.step === "word") openPass(D.st.step); else { leaveGate(); if (D.st.step === "walk") road(true); else enter(D.st.step); }
  return true;
}
/* Options, « Mon personnage »: all of it again, from the pass. What was paid stays paid */
function replay() {
  toggleOpts(); if (S.room) exitRoom(); PAGE.pageClear(); THREAD.threadOff(); AFTER.freeClose(); D.st = STORE.save(fresh(D.st?.paid ?? true), true); D.on = true; ONB.quiet = true;
  ARRIVE.back = false; ARRIVE.plan = ARR_PLAN.welcome; cineStart(ARRIVE); arrivalReset(); ARRIVE.phase = "wait"; if (D.way) { D.st = { ...D.st, step: "walk" }; wayIn(); } else openPass("pass");
}

export function init() {
  ARR_PLAN.welcome = REVEAL.PLAN; PAGE.init(); PASS.init(); THREAD.init();
  Object.assign(ONB, { enter: start, gate, tick, cam: camera, opts: () => html`<button id="gaccueil">${TXT.replay}</button>`, optsWire: (o) => { const b = o.querySelector("#gaccueil"); if (b) b.onclick = replay; } });
  PAGE.onLeave(() => send("skip"));
  addEventListener("keydown", (e) => {
    if (!D.on || GATEKEEP.on || e.repeat) return; const k = e.key.toLowerCase();
    if (k === "e" && asked() === "give") { e.stopImmediatePropagation(); give(); }
    else if (k === "enter" && ANSWER.answerOpen()) { e.stopImmediatePropagation(); ANSWER.answerTake(); }
    else if (AFTER.freeOpen() && /^[1-3]$/.test(k) && !EMW.open) { e.stopImmediatePropagation(); AFTER.freePick(+k - 1); }
  }, true);
}
