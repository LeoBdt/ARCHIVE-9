// The other players, and what the network needs to know of you. The figures are the game's own: drawn, dressed, seated and
// animated by the code that does it for you. They join `visitors`, so the lamps, the map, the steps and the shows count them in.
import { RUN_SPEED, WALK_SPEED } from "@archive-9/game-protocol/rules";
import { $ } from "../engine/boot.js";
import { S, add, dispose } from "../engine/three-setup.js";
import { label } from "../engine/labels.js";
import { grainOf } from "../actors/figures-grain.js";
import { wearFigure } from "../actors/wear-figure.js";
import { WEAR_SAVE, wearDress, wearKeep, wearReskin } from "../actors/wear-player.js";
import { player, stride, visitors } from "../actors/people.js";
import { giveLantern, plays, stroll } from "../actors/villagers.js";
import { PH, surfaceAt } from "../actors/physics.js";
import { SIT, seatPlaces, sitPose, standUp } from "../actors/seats.js";
import { EMW, emoDef, emoEnd, emoPlay } from "../emotes/emotes.js";
import { PN } from "../admin/panel.js";
import { PROGRESS, bookSet, saveProgress } from "../world/places.js";
import { OPT, applyOpt, drawOpts, saveOpt } from "../ui/options.js";
import { finalesSync } from "../ui/announce-queue.js";
import { applyMix } from "../sound/sound.js";
import { musicChosen } from "../sound/audio.js";
import { FIT, PETS, ROY, SHOPUI, petAlive, petBury, petFollow, petHeel, petMine, petOf, petPuff } from "../shop/shop.js";

/**
 * frozen: the keys don't move you (not connected). tick: run at each frame, once you have moved; now: the moment it shows.
 * figures: what the network can say of itself, for ui/stats.js; null when the page plays alone. Counted only between measure(true) and measure(false).
 * trip, players: null while cut. waits: someone stands still here for want of news.
 * @type {{ frozen: boolean, tick: ((dt: number, now: number) => void) | null, figures: null | { measure: (on: boolean) => void, read: (now: number) => { trip: number | null, waits: boolean, players: number | null, cuts: number, meter: Readonly<import("../../net/connection.ts").Meter> | null } } }}
 */
export const NET = { frozen: false, tick: null, figures: null };

const others = new Map();
const count = () => { const n = visitors.length + 1; $("#heren").textContent = n; $("#here").textContent = n > 1 ? "visiteurs" : "visiteur"; };

/* --- you --- */
const last = { x: 0, z: 0, ph: 0, played: null, emote: null };
/** @returns {import("../../net/session.ts").Mine} */
export function mine() {
  const p = player.position, away = !!(S.tp || SHOPUI.open || SHOPUI.real);
  // your legs move: you walk, even against a wall; the arrival walks you without the keys
  const moving = (S.ph ?? 0) !== last.ph || Math.hypot(p.x - last.x, p.z - last.z) > 0.001;
  last.x = p.x; last.z = p.z; last.ph = S.ph ?? 0;
  const motion = !PH.ground ? "air" : !moving || SIT.q ? "still" : S.keys.has("shift") ? "run" : "walk";
  // what the shop plays or puts on you to show it is between you and the shop
  const e = SHOPUI.open || SHOPUI.real ? null : EMW.on.get(player) ?? null;
  if (e !== last.played) { last.played = e; last.emote = e && { id: e.d.id, since: performance.now() - e.t * 1000 }; }
  const skin = WEAR_SAVE.skin ?? (FIT.on?.startsWith("podium:") ? FIT.base : player.userData.wear);
  return { away, pose: { x: p.x, y: p.y, z: p.z, heading: player.rotation.y, motion }, skin, pet: ROY.st.pet ?? null, petPlayedAt: PETS.playedAt, seat: SIT.q ? seatPlaces().indexOf(SIT.q) : null, emote: last.emote };
}
export function put(pose) { player.position.set(pose.x, pose.y, pose.z); player.rotation.y = pose.heading; PH.vy = 0; PH.ground = true; }
export const stand = () => standUp();
export const playing = plays;
export const book = bookSet;
/** @type {import("../../net/session.ts").Stage["adopt"]} */
export function adopt({ look, pet, options, notes }) {
  if (notes) {
    WEAR_SAVE.entree = notes.entered; if (notes.photo !== null) WEAR_SAVE.ia = notes.photo ? "yes" : "no"; if (notes.avatar !== undefined) WEAR_SAVE.avatar = notes.avatar; wearKeep();
    const seen = Object.keys(PROGRESS.finales).length; Object.assign(PROGRESS.finales, notes.finales); if (Object.keys(PROGRESS.finales).length > seen) finalesSync(); if (notes.petKey !== null) PROGRESS.petKey = notes.petKey;
    PROGRESS.playedS = Math.max(PROGRESS.playedS, notes.playedS); PROGRESS.walkedM = Math.max(PROGRESS.walkedM, notes.walkedM);
    saveProgress();
  }
  if (options) {
    const { music } = OPT; Object.assign(OPT, structuredClone(options)); saveOpt();
    // the smoothing waits for the next load: the canvas is born with it
    applyOpt(); applyMix(); if (OPT.music !== music) musicChosen(); if ($("#opts").style.display === "block") drawOpts();
  }
  if (look) wearDress(look);
  if (pet !== undefined) {
    const def = pet && petOf(pet); petFollow(def && petMine(def) ? pet : null);
  }
}

/* --- the others --- */
export function dress(id, name, look) {
  const o = others.get(id); if (o) { wearReskin(o.g, look); return; }
  const g = wearFigure(look); g.userData.name = name;
  // they answer an emote by themselves, on their own page: here nobody makes them (emoFree, emotes.js)
  g.userData.busy = true;
  grainOf(g); giveLantern(g); add(g); visitors.push(g);
  // players walk through each other: nobody can block a door
  const l = label(name, null, "who", () => !S.st, 45); l.obj = g; l.dy = 2.5;
  others.set(id, { g, l, ph: 0, place: null, pet: null, heel: null, moving: false, fast: false }); count();
}
export function place(id, pose, dt, lived) {
  const o = others.get(id), g = o.g; o.moving = pose.motion === "walk" || pose.motion === "run"; o.fast = pose.motion === "run";
  if (o.place) { o.place.who = g; sitPose(g, o.place); }
  else {
    g.position.set(pose.x, pose.y, pose.z); g.rotation.y = pose.heading;
    // the legs, as the loop moves yours; held back by the network, they stop where they are
    if (pose.motion === "air") { const L = g.userData.limbs; L[0].rotation.x = 0.6; L[1].rotation.x = -0.3; L[2].rotation.x = L[3].rotation.x = -2.4; }
    else { if (o.moving) o.ph += lived * (6 + (o.fast ? RUN_SPEED : WALK_SPEED) * (surfaceAt(g.position) === "water" ? 0.55 : 1) * 0.55); stride(g, o.ph, o.moving ? 1 : 0); }
  }
  if (o.pet) petHeel(o.pet, o.heel, g, dt, !o.moving, o.fast);
}
export function pet(id, name) {
  const o = others.get(id), p = o.g.position; petBury(o.pet); o.pet = null;
  // the full list: your admin panel may hide some from your own shop
  const def = PN.fam.find((f) => f.id === name); if (!def) return;
  o.heel = { away: 0, rest: 0 }; o.pet = petAlive(def, [p.x - 0.9, p.y, p.z + 0.3], o.g.rotation.y, 1, true); o.pet.s.small = false; petPuff(p.x - 0.9, p.y, p.z + 0.3);
}
export function petPlays(id) { const m = others.get(id).pet; if (m) m.s.act = 0; }
export function sit(id, seat) {
  const o = others.get(id), q = seat === null ? null : seatPlaces()[seat] ?? null;
  if (o.place && o.place.who === o.g) o.place.who = null;
  // the villagers are this browser's own: one who had that place gives way
  const was = q?.who; if (was && was !== player && was.userData.seat === q) stroll(was);
  o.place = o.g.userData.seat = q; if (!q) stride(o.g, 0, 0);
}
export function emote(id, name, late, joined) {
  const g = others.get(id).g; if (!name) { emoEnd(g); return; }
  const d = emoDef(name);
  // a dance is joined where it is; a gesture that is over stays over, and a show is built from its first second: nobody comes in halfway
  if (!d || (!d.len && (joined || late >= d.dur))) return;
  const e = emoPlay(g, name); if (e && d.len && !e.lead) { e.t = late; e.n = Math.floor((late * d.bpm) / 60) - 1; }
}
export function drop(id) {
  const o = others.get(id); if (!o) return; others.delete(id); sitFree(o); emoEnd(o.g); petBury(o.pet); o.l.kill();
  visitors.splice(visitors.indexOf(o.g), 1);
  dispose(o.g); count();
}
const sitFree = (o) => { if (o.place?.who === o.g) o.place.who = null; };
/** For the tools of dev/: someone else's figure, their pet and their place. */
export const seen = (id) => others.get(id) ?? [...others.values()][0];
