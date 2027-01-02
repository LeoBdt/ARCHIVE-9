import { PRICES } from "@archive-9/game-protocol/shop";
import { PURSE_SOUNDS, countAt } from "./roy-count.js";
import { PURSE } from "../../net/purse.ts";
import { SAVES } from "../../net/saves.ts";
import { $, REDUCED, T, V } from "../engine/boot.js";
import { HANDS, HASH, R, S, cam, scene, simT } from "../engine/three-setup.js";
import { AC, BUF, BUS, audioOn, roomAt, snd, soundLater } from "../sound/sound.js";
import { inMoat, inWater, paved } from "../world/land.js";
import { WDRAW, WITEMS } from "../actors/wear-pieces.js";
import { skinV2 } from "../actors/wear-figure.js";
import { wearOwnAdd, wearOwnAll, wearOwns, wearPlayerSkin, wearPutOn, wearReskin } from "../actors/wear-player.js";
import { SHOPLIB } from "./shop-lib.js";
import { signLb } from "../world/castle.js";
import { SECRETS, secretNear } from "../world/surroundings.js";
import { SHOPW } from "./shop-building.js";
import { player } from "../actors/people.js";
import { WXS } from "../world/weather.js";
import { mapOpen } from "../camera/views.js";
import { OPT } from "../ui/options.js";
import { AUDIO, dbGain, earAt, gainFor } from "../sound/audio.js";
import { PROGRESS, PROGRESS_KEY, bookOpen, saveProgress, secretId } from "../world/places.js";
import { PLACES, front_ } from "../ui/map.js";
import { L_, src } from "../world/lights.js";
import { EMW, emoClose, emoEnd, emoRest, emoRig } from "../emotes/emotes.js";
import { fxDust } from "../emotes/particles.js";
import { PREM, PREMIUM, pC } from "../emotes/premium.js";
import { ZONE_EM } from "../emotes/zone.js";
import { MAP_EM } from "../emotes/map.js";
import { PH, floorAt } from "../actors/physics.js";
import { SIT } from "../actors/seats.js";
import { emoIcon } from "../ui/window-looks-late.js";
import { CAM_GAP, CAM_MIN } from "../camera/camera.js";
import { GARDE_SLOTS, GARDE_VUES } from "../ui/wardrobe-views.js";
import { FOV_IN } from "../camera/camera-rooms.js";
import { VOL } from "../camera/bird-flight.js";
import { petPickTick } from "./pets-panel.js";
import { shopLampTick } from "./shop-lamps.js";
import { shopReal, shopRealEnd, shopRealTick } from "./shop-emote-preview.js";
import { PN } from "../admin/panel.js";
import { pnOn, pnShut } from "../admin/panel-additions.js";
import { html, put } from "../../ui/html.ts";
import { hereKey } from "../ui/info-sheet.js";

/* ---------- the shop, lived in: the wallet (ROY), the sections and their papers, the pets that follow you, its music ----------
   The building is 46-zz-shop.js, the pets and their runtime 36-shop-lib.js (generated). Nothing here calls Royaume Games: the server does,
   and ROY is what it says. Test hooks and checks: 97-zz-shoptest.js. */
export let SHOP_B;
export let SHOP_FAM;
export let SHOP_RAR; // the kingdom's music stops at its door and comes back after (72-audio.js): the shop has its own
// (its lamps: 89-zz-shop-lamps.js)

/* --- ROY: what you have, what is yours, buying. All of it comes from the server (net/purse.ts), which alone decides. In development and in a
   trial the purse is made up (trial/purse.ts) and kept with the progress of this browser --- */
// { bal, own: { pet: [ids], emote: [ids] }, pet: the one out or null, moves: [{ at: ISO date, t, n, s }] (newest first) }
// The outfits that are yours are not here: the wardrobe has them (wearOwns, 32-wear-6-joueur.js), and ROY asks it.
// The prices shown, in ROY: the protocol's table, then the server's own. outfit: by the piece's rarity. emote: by its kind. pet: by rarity
export let ROY_PRICE;
export const royFresh = () => PURSE.madeUp?.fresh() ?? { bal: 0, own: { pet: [], emote: [] }, pet: null, moves: [] };
export let ROY;
// the kinds, as the server names them
const WIRE = { outfit: "piece", emote: "emote", pet: "pet" };
// where a movement stands, in the wallet
const royState = (m) => (m.state === "done" ? (m.amount < 0 ? `payé, ${SHOP_B.name}` : "reçu") : m.state === "refused" ? "refusé, rien n'a été payé" : m.state === "bank" ? "versé dès que la banque en a assez" : ROY.shop === "closed" ? "versé à l'ouverture de la caisse" : "en attente de Royaume Games");
const royThing = (m) => (m.kind === "pet" ? petOf(m.id)?.name : m.kind === "emote" ? emoShop(m.id)?.d.name : m.kind === "piece" ? fitOf(m.id)?.it.name : null) ?? "Un objet retiré";
// what set it off: the thing bought, the secret found, the first letter
const ROY_KIND = { outfit: "Tenue", piece: "Tenue", emote: "Émote", pet: "Familier" };
function royMove(m) {
  const t = m.kind === "letter" ? "Première lettre remise" : m.kind === "secret" ? `Secret trouvé : ${SECRETS.find((s) => secretId(s) === m.id)?.name ?? "un ancien secret"}` : `${ROY_KIND[m.kind]} ${royThing(m)}`;
  return { at: m.at, t, n: m.amount, s: royState(m), off: m.state === "refused" };
}
// the purse's two sounds, on the interface's fader. Made the first time they are heard
const ROY_DB = { roy_paid: -26, roy_spent: -31 };
function roySound(name) {
  if (AC && !BUF[name]) { const wave = PURSE_SOUNDS[name](AC.sampleRate); (BUF[name] = AC.createBuffer(1, wave.length, AC.sampleRate)).copyToChannel(wave, 0); }
  snd(name, null, gainFor(name, ROY_DB[name]));
}
// what was paid since the last purse: a reward, or a purchase that ended after its paper was closed
function royNews(was, now) {
  const key = (m) => `${m.kind} ${m.id}`, old = new Set(was.moves.filter((m) => m.state === "done").map(key)), fresh = now.moves.filter((m) => m.state === "done" && !old.has(key(m)));
  const won = fresh.reduce((n, m) => n + Math.max(0, m.amount), 0), got = PURSE.buying ? null : fresh.find((m) => m.amount < 0);
  if (won) { roySound("roy_paid"); shopFlash(won); } if (got) { roySound("roy_spent"); shopFlash(got.amount); shopSay(`${royThing(got)} : c'est à toi.`, 5); }
}
export const royNum = (n) => Math.abs(Math.round(n)).toLocaleString("fr-FR").replace(/\s/g, "\u202f"), roy = (n) => royNum(n) + "\u00a0ROY";
// the coin, 12 px (the mockup's own pixels)
export let ROY_PIC;
export let royCoin;

/* --- the catalogue --- */
let SHOP_ORDER;
// the rarities' colours, dark enough for cream paper
export const SHOP_DEEP = { commun: ["#6f6757", "#fff"], peu: ["#2c7a2a", "#fff"], rare: ["#1d64b4", "#fff"], epique: ["#7a35bd", "#fff"], legendaire: ["#e0a01a", "#26221d"], donne: ["#b3202f", "#fff"] };
// never sold: given by what you did in the game, read from your real progress
export const SHOP_GIVEN = { cle: ["Quand tous les secrets sont trouvés", () => SECRETS.length > 0 && SECRETS.every((s) => s.found)], mini9: ["Après les 9 ARCHIVE rencontrés", () => Object.keys(PROGRESS.archives).length >= 9] };
export const petOf = (id) => SHOP_FAM.find((f) => f.id === id), petPrice = (d) => ROY_PRICE.pet[d.rar], petMine = (d) => ROY.owns("pet", d.id) || !!SHOP_GIVEN[d.id]?.[1]();
export const petTall = (d) => (d.perch === "hover" ? Math.max(d.h, 1) : d.h);
// the emotes for sale: the three paid pages of the wheel, as they are (85-emotes2-premium.js, 85-emotes3-zone.js, 85-emotes4-map.js)
export let SHOP_EMO;
export const emoShop = (id) => { for (const [k, name, list, col] of SHOP_EMO) { const d = list.find((x) => x.id === id); if (d) return { d, kind: k, group: name, col, price: ROY_PRICE.emote[k] }; } return null; };
/* --- outfits: the wardrobe's pieces that have a rarity (WITEMS, 32-wear-1-pieces.js), read from its table each time: no id, no count here --- */
// base: the skin you came in with (or the one you last put on); on: the piece being tried, "slot:id"; rev: the pictures' key, new with each base
export const FIT = { slot: null, base: null, on: null, rev: 0, face: 0, sig: null };
const fitSlots = () => GARDE_SLOTS.filter((sl) => WITEMS[sl.id].some((x) => x.rar));
export const fitOf = (key) => { const [slot, id] = (key ?? "").split(":"), it = WITEMS[slot]?.find((x) => x.id === id && x.rar); return it ? { key, sl: GARDE_SLOTS.find((x) => x.id === slot), it, price: ROY_PRICE.outfit[it.rar] } : null; };
export const fitGet = (s, sl) => sl.p.split(".").reduce((o, k) => o?.[k], s);
const fitWith = (s, sl, id) => { const o = JSON.parse(JSON.stringify(s)), ks = sl.p.split("."), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = id; return o; };
// tried on: drawn on you, not kept (wearReskin keeps nothing). A piece of the back is shown from behind
// (on the podium what your hand holds, a lantern, a sword, is put down unless it is the piece you try: it stood across the picture. `away`: as you are, whole)
const fitHeld = (id) => /c\.held\(/.test(String(WDRAW.extra[id]?.draw ?? ""));
function fitTry(key, away = false) {
  const f = away ? null : fitOf(key), tag = away ? "" : "podium:" + (f?.key ?? "");
  if (FIT.on !== tag) { let k = f ? fitWith(FIT.base, f.sl, f.it.id) : FIT.base; if (!away && f?.sl.id !== "extra" && fitHeld(k.extra)) k = fitWith(k, GARDE_SLOTS.find((x) => x.id === "extra"), "none"); wearReskin(player, k); FIT.on = tag; }
  if (!away) player.rotation.y = FIT.face + (f?.sl.back ? Math.PI : 0);
}
// the small pictures are the wardrobe's own (GARDE_VUES.thumb): you, wearing the piece; 0.4 and π − 0.5 are its two angles. It gives an address
// at once (an empty picture until drawn) and fills the <img> that carry it itself, a few a frame: nothing here waits for them
export const fitPic = (f) => GARDE_VUES.thumb(fitWith(FIT.base, f.sl, f.it.id), "shop" + FIT.rev + "|" + f.key, 84, 84, f.sl.cam, f.sl.back ? Math.PI - 0.5 : 0.4);
// the skin the pictures and the try-ons start from; with a new one, all the pictures are asked for ahead
export function fitBase(early = false) {
  const b = skinV2(wearPlayerSkin()), sig = JSON.stringify(b); FIT.base = b; if (sig === FIT.sig) return; FIT.sig = sig; FIT.rev++;
  GARDE_VUES.warm(); const ask = () => { for (const sl of fitSlots()) for (const x of WITEMS[sl.id]) if (x.rar) fitPic(fitOf(sl.id + ":" + x.id)); };
  if (early) GARDE_VUES.ahead("shop", ask); else ask();
}
/** What its papers show, made once you are in the kingdom: the pets' pictures one a frame, the outfits' when there is time. */
export function shopAhead() { petPics(); if (player.userData.wearParts) fitBase(true); }

/* --- the living pets: some in their places, the chosen one on the stand, yours at your heels --- */
/* --- prepared ahead, one small job a frame: the tiles' pictures, the pets in their places. No paper waits for them: a tile is blank, then has its picture --- */
// PREP_MS: a quarter of a frame at 60 a second; one job at least while there is one (measured on a laptop's GPU: a pet's picture 9 ms, a piece's 2 to 10, a pet 5)
export const PREP = { q: [] }, PREP_MS = 4, PIC_BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
function prepTick() { const t0 = performance.now(); while (PREP.q.length) { PREP.q.shift()(); if (performance.now() - t0 > PREP_MS) break; } }
const picSet = (id, url) => { for (const im of document.querySelectorAll(`img[data-pic="${id}"]`)) im.src = url; };
export let PETS;
// a pet's light is one of the game's shared lamps (a real one of its own would recompile every material): one for yours, one for the stand
let PET_L;
export function petAlive(def, p, yaw, k = 1, lit = false) {
  const fx = new SHOPLIB.Fx(scene, lit ? 260 : 50), o = SHOPLIB.spawn(scene, { ...def, light: null }, fx), s = SHOPLIB.newState(fx), v = new T.Vector3(); s.small = true; s.t = Math.random() * 20;
  fx.im.raycast = () => { /* the pointer goes through */ }; o.root.traverse((m) => { m.raycast = () => { /* the pointer goes through */ }; }); if (o.pet.out) o.pet.out.traverse((m) => { m.raycast = () => { /* the pointer goes through */ }; });
  o.root.position.set(...p); o.root.rotation.y = yaw; o.root.scale.setScalar(k);
  // the ground around it, in its own frame: what you would walk on there (a floor, a step, the water's face), never under its own feet
  s.ground = (x, z) => { v.set(x, 0, z).applyMatrix4(o.root.matrixWorld); return Math.max(0, petFloor(v.x, v.z, o.root.position.y + 0.5) - o.root.position.y) / (o.root.scale.y || 1); };
  s.tone = () => "#8a6a3a"; s.props = () => [];
  return { def, o, s, fx, x: p[0], y: p[1], z: p[2], yaw, v: 0, T: 0 };
}
// water is a pet's ground at its face (the moat, the lake: the ground under them is 0.9 to 1.1 lower)
export const petFloor = (x, z, y) => { const f = paved(x, z, floorAt(x, z, y)); return f < -0.5 && (inMoat(x, z) || inWater(x, z)) ? -0.3 : f; };
export function petBury(a) { if (!a) return; a.s.act = -1; a.s.dt = 1 / 60; a.o.pet.update(a.s); scene.remove(a.o.root, a.fx.im); if (a.o.pet.out) scene.remove(a.o.pet.out); a.o.root.traverse((m) => m.geometry?.dispose()); a.fx.im.dispose(); }
export const petPuff = (x, y, z, n = 14, c = "#f3f0e7", c2 = "#d8cfb6") => { if (!REDUCED) fxDust(x, y + 0.2, z, n, 1.1, pC(c), pC(c2)); };
function petLive(a, dt, move = 0, speed = 0, who = player) {
  const s = a.s; s.t += dt; s.dt = dt; s.speed = speed; s.move += (move - s.move) * (1 - Math.exp(-10 * dt)); s.ph += dt * (5 + speed * 1.7) * s.move; s.night = L_.lamp; s.rain = S.room ? 0 : WXS.cur.rain ?? 0;
  if (s.act >= 0 && (s.act += dt / (a.def.act ?? 4)) >= 1) s.act = -1;
  if (s.secret >= 0 && (s.secret += dt) > 3.2) s.secret = -1;
  a.o.root.updateMatrixWorld(); s.owner.copy(who.position); a.o.root.worldToLocal(s.owner); a.o.step(s);
}
function petLamp(i, a) { const L = PET_L[i], l = a?.def.light; if (!l) { L.k = 0; return; } const at = a.o.pet.lampAt ?? l.at ?? [0, 0.6, 0]; L.p.set(at[0], at[1], at[2]); a.o.root.localToWorld(L.p); L.col.set(l.color); L.i = (l.power ?? 3) * 3; L.d = (l.dist ?? 4) * 2; L.b = roomAt(L.p); L.k = a.o.root.visible ? a.o.pet.lamp ?? 1 : 0; }
// who waits in the shop: one per place, the biggest that fits, every rarity in turn (the mockup's rule), never the one on the stand nor what is yours
function petDisplay() {
  if (PETS.disp) return PETS.disp;
  const left = SHOP_FAM.filter((d) => petPrice(d) && !["baleineau", "trounoir", "distributeur"].includes(d.id)), used = new Set(), out = [], want = ["legendaire", "epique", "rare", "peu", "commun"];
  SHOPW.stalls.map((s, i) => [s, i]).sort((a, b) => a[0].max - b[0].max).forEach(([s, i], n) => { const ok = (d) => !used.has(d.id) && petTall(d) <= s.max + 0.01, r = want[want.length - 1 - (n % want.length)], d = left.find((d) => ok(d) && d.rar === r) ?? left.find(ok); if (d) { used.add(d.id); out[i] = d; } });
  return (PETS.disp = out);
}
// PET_SEEN: the pets in their places live only while you are this near the shop (its pillars and windows show them from the street): the room's diagonal and the porch
const PET_SEEN = 26;
export function petStock(on) {
  const D = petDisplay(), there = (i) => PETS.want && D[i] && D[i].id !== (SHOPUI.open === "familiers" ? SHOPUI.pick.familiers : null) && !petMine(D[i]); PETS.want = on;
  SHOPW.stalls.forEach((s, i) => {
    if (!there(i)) { if (PETS.stalls[i]) { petBury(PETS.stalls[i]); PETS.stalls[i] = null; } }
    else if (!PETS.stalls[i] && !PETS.due?.[i]) { (PETS.due ??= [])[i] = true; PREP.q.push(() => { PETS.due[i] = false; if (there(i) && !PETS.stalls[i]) PETS.stalls[i] = petAlive(D[i], s.p, s.yaw, s.k, false); }); }
  });
}
export function petPresent() {
  const sec = shopSec("familiers"), sh = sec?.show ?? SHOPW.show, d = SHOPUI.open === "familiers" ? petOf(SHOPUI.pick.familiers) : null;
  if (PETS.shown?.def === d) return; petBury(PETS.shown); PETS.shown = null;
  if (d && ROY.st.pet !== d.id) { PETS.shown = petAlive(d, sh.p, sh.yaw, Math.min(1, sh.max / petTall(d)), true); petPuff(...sh.p); }
}
// yours: out (id) or put away (null). One at a time
export function petFollow(id, from = null) {
  petBury(PETS.mate); PETS.mate = null; ROY.st.pet = id && petOf(id) ? id : null; ROY.save(); if (!ROY.st.pet) return;
  const p = player.position, a = (PETS.mate = petAlive(petOf(id), from ?? [p.x - 0.9, p.y, p.z + 0.3], player.rotation.y, 1, true)); a.s.small = false;
}
/* --- the bird's journey (88-zz-vol.js) with a pet: it is taken along, each by what it is (its own data: gait, h) ---
   wing (gait "fly"): it flies beside you, a wing's length to the left, and drifts out in the bends
   back (no taller than PET_BACK): it rides on the bird's back, behind its head
   foot (the others): it hangs under the bird's left wing, beside you, and swings in the bends
   It goes to its place while your arms go up (the 0.45 s before the bird takes you), and is set down beside you as your feet touch the ground. */
// PET_BACK: the bird's head stands 0.8 m over its back: what is lower than that rides there without hiding it
const PET_BACK = 0.7;
let PET_FLY;
export const petMode = (d) => (d.gait === "fly" ? "wing" : d.h <= PET_BACK ? "back" : "foot");
function petFly(m, dt) {
  const F = PET_FLY, o = VOL.o, tr = VOL.trip, D = VOL.D, t = VOL.t, bird = S.tp.o, P = player.position, mode = petMode(m.def), tall = petTall(m.def);
  const sst = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  if (F.tp !== S.tp) { F.tp = S.tp; F.g0 = [m.x, m.y, m.z]; F.yaw0 = m.yaw; F.sway = 0; F.by = bird.rotation.y; const sn = Math.sin(tr.face), cs = Math.cos(tr.face), gx = tr.b.x - cs * 1.05 - sn * 0.15, gz = tr.b.z + sn * 1.05 - cs * 0.15; F.g1 = [gx, petFloor(gx, gz, tr.b.y + 0.5), gz]; }
  // its place by the bird: the bank is followed late (a weight on a rope)
  F.sway += (o.bRoll - F.sway) * (1 - Math.exp(-4 * dt)); bird.updateMatrixWorld();
  // (the bird's heading is followed late too: it turns in one frame when it rears up and when it lets go)
  F.by += Math.atan2(Math.sin(bird.rotation.y - F.by), Math.cos(bird.rotation.y - F.by)) * (1 - Math.exp(-5 * dt));
  const by = F.by, rx = Math.cos(by), rz = -Math.sin(by), fx = Math.sin(by), fz = Math.cos(by); let c;
  if (mode === "back") { const v = bird.localToWorld(F.v.set(0, 0.35, -0.12)); c = [v.x, v.y, v.z]; }
  else if (mode === "foot") { const off = -(1 + tall * 0.3) + F.sway * 1.2; c = [bird.position.x + rx * off, bird.position.y - 0.45 - tall, bird.position.z + rz * off]; }
  else { const off = -2.4 + F.sway * 2, bob = Math.sin(t * 5) * 0.15; c = [P.x + rx * off - fx * 0.6, P.y + 0.9 + bob, P.z + rz * off - fz * 0.6]; }
  // up as your arms go up (a hop for the one that climbs on the back), down as your feet come down
  const k0 = sst(D.tg - 0.45, D.tg, t), k1 = sst(D.tl - 0.5, D.tl, t), hop = Math.sin(Math.PI * k0) * (mode === "back" ? 0.9 : 0.25) + Math.sin(Math.PI * k1) * 0.2, L = (a, b, k) => a + (b - a) * k;
  m.x = L(L(F.g0[0], c[0], k0), F.g1[0], k1); m.y = L(L(F.g0[1], c[1], k0), F.g1[1], k1) + hop; m.z = L(L(F.g0[2], c[2], k0), F.g1[2], k1);
  const ang = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k; m.yaw = ang(ang(F.yaw0, by, k0), tr.face, k1);
  m.v = 0; PETS.away = 0; PETS.rest = 0; if (!m.o.root.visible) m.o.root.visible = m.fx.im.visible = true;
  m.o.root.position.set(m.x, m.y, m.z); m.o.root.rotation.y = m.yaw; m.s.sit += (0 - m.s.sit) * (1 - Math.exp(-6 * dt));
  const air = k0 > 0 && k1 < 1; petLive(m, dt, air && mode === "wing" ? 1 : 0, air && mode === "wing" ? 5.2 : 0); petLamp(0, m);
}
// PET_FAR: further than this from you (a flight, a door key, the map), it is put back at your heels: twice what it runs in a second
const PET_RUN = 13, PET_FAR = 26;
function petTick(dt) {
  const p = player.position, near = Math.hypot(p.x - SHOP_B.mid.x, p.z - SHOP_B.mid.z) < PET_SEEN;
  // coming near: the pets take their places and the tiles' pictures are made, a little a frame
  if (near !== PETS.near) { PETS.near = near; petStock(near); if (near) { petPics(); if (player.userData.wearParts && !SHOPUI.open) fitBase(); } }
  const t = SHOPW.t;
  PETS.stalls.forEach((a, i) => { if (!a) return; const q = (t + i * 5.3) % 23; if (q < dt && a.s.act < 0 && !PETS.shown) a.s.act = 0; a.s.sit += ((q > 8 && a.s.act < 0 ? 1 : 0) - a.s.sit) * (1 - Math.exp(-3 * dt)); a.o.root.rotation.y = SHOPW.stalls[i].yaw + SHOPLIB_wob(t * 0.15, i) * 0.5; petLive(a, dt); });
  // on the stand: it turns to be seen, then plays its scene by itself once
  const sh = PETS.shown; if (sh) { sh.T += dt; if (sh.T > 1.6 && !sh.played) { sh.played = true; sh.s.act = 0; } sh.s.sit += ((sh.s.act < 0 && sh.T % 14 > 9 ? 1 : 0) - sh.s.sit) * (1 - Math.exp(-3 * dt)); sh.o.root.rotation.y = sh.yaw + Math.sin(sh.T * 0.6) * 0.55; petLive(sh, dt); }
  petLamp(1, sh);
  const m = PETS.mate; if (!m) { petLamp(0, null); return; }
  // the bird's journey: it comes along (petFly)
  if (S.tp?.vol && VOL.o) { petFly(m, dt); return; }
  // the short arc, a cutscene: it waits out of sight, and is back at your heels after
  const gone = !!S.tp || !!S.intro; if (gone) PETS.away = 1;
  const show = !gone && player.visible; if (m.o.root.visible !== show) m.o.root.visible = m.fx.im.visible = show; if (gone) { petLamp(0, null); return; }
  { const n = Object.keys(PROGRESS.secrets).length; if (n > PETS.secretN) m.s.secret = 0; PETS.secretN = n; } // you find a secret, it knows
  petHeel(m, PETS, player, dt, !S.keys.size || !!SIT.q, S.keys.has("shift")); petLamp(0, m);
}
// a pet at the heels of its owner: you, or another player (net/others.js). F: what it remembers (away, rest); idle: the owner stands, fast: they run
export function petHeel(m, F, who, dt, idle, fast) {
  const p = who.position, sn = Math.sin(who.rotation.y), cs = Math.cos(who.rotation.y), at = (r, f) => [p.x + cs * r + sn * f, p.z - sn * r + cs * f];
  F.rest = idle ? (F.rest ?? 0) + dt : 0;
  const [tx, tz] = F.rest > 0.25 ? at(-1.05, -0.15) : at(-0.75, -0.95); let dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
  if (F.away || d > PET_FAR || Math.abs(p.y - m.y) > 6) { F.away = 0; m.x = tx; m.z = tz; m.y = petFloor(tx, tz, p.y + 0.5); m.v = 0; m.yaw = who.rotation.y; dx = dz = d = 0; petPuff(m.x, m.y, m.z); }
  const want = d < 0.12 || m.s.act >= 0 ? 0 : Math.min(d * 3.2, PET_RUN * (fast ? 1.6 : 1));
  m.v += (want - m.v) * (1 - Math.exp(-10 * dt)); if (d > 0.001) { const st = Math.min(d, m.v * dt); m.x += (dx / d) * st; m.z += (dz / d) * st; }
  { const qx = m.x - p.x, qz = m.z - p.z, l = Math.hypot(qx, qz) || 1; if (l < 0.62) { m.x = p.x + (qx / l) * 0.62; m.z = p.z + (qz / l) * 0.62; } }
  // its feet: the floor a walker would have there, from your own height (a stair, a slope's steps, a room's floor, the water's face)
  const gy = petFloor(m.x, m.z, Math.max(m.y, p.y) + 0.4); m.y += (gy - m.y) * (1 - Math.exp(-(gy > m.y ? 16 : 9) * dt));
  const to = m.v > 0.5 ? Math.atan2(dx, dz) : who.rotation.y + 2.2; m.yaw += Math.atan2(Math.sin(to - m.yaw), Math.cos(to - m.yaw)) * (1 - Math.exp(-7 * dt));
  m.s.sit += ((F.rest > 1.5 && m.s.act < 0 && m.v < 0.4 ? 1 : 0) - m.s.sit) * (1 - Math.exp(-3 * dt));
  m.o.root.position.set(m.x, m.y, m.z); m.o.root.rotation.y = m.yaw;
  // its legs keep the pace of a pet's own run (5.2 m/s in the mockup) when it runs after you faster
  petLive(m, dt, Math.min(1, Math.max(0, (m.v - 0.15) / 1.05)), Math.min(m.v, 5.2), who);
}
const SHOPLIB_wob = (t, seed = 0) => (Math.sin(t * 1.7 + seed * 5.1) + Math.sin(t * 2.9 + seed * 1.3) + Math.sin(t * 0.83 + seed * 9.7)) / 3;
// the tiles' pictures: each pet at rest, drawn once on cream, the first time the paper opens (PIC_PX: a tile is 84 px wide at most, twice for a dense screen)
const PIC_PX = 168;
export function petPics() {
  if (PETS.picsDone) return; PETS.picsDone = true;
  const L = SHOPLIB.litScene(0); L.sc.remove(L.floor); L.sc.background = new T.Color("#fbf8ee"); const N = PIC_PX, k = new T.PerspectiveCamera(24, 1, 0.05, 40), bx = new T.Box3(), q = new T.Box3(), z = new T.Vector3(), c = new T.Vector3();
  const rt = new T.WebGLRenderTarget(N, N, { samples: 4 }), buf = new Uint8Array(N * N * 4), cc = document.createElement("canvas"); cc.width = cc.height = N; const g = cc.getContext("2d"), img = g.createImageData(N, N);
  // a render target holds linear light: back to the screen's curve by hand
  const lut = Uint8Array.from({ length: 256 }, (_, i) => { const v = i / 255; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
  const one = (d) => {
    const was = R.getRenderTarget(), fx = new SHOPLIB.Fx(L.sc, 40), o = SHOPLIB.spawn(L.sc, { ...d, light: null }, fx), s = SHOPLIB.lend(SHOPLIB.newState(fx), o, L.sc); for (let i = 0; i < 20; i++) { s.dt = 1 / 30; s.t += s.dt; o.step(s); } o.root.updateMatrixWorld(true); bx.makeEmpty();
    const go = (m) => { if (!m.visible) return; if (m.isMesh && m.geometry.attributes.position && m.material.opacity > 0.3) { m.geometry.computeBoundingBox(); q.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); bx.union(q); } m.children.forEach(go); }; go(o.pet.g); bx.getSize(z); bx.getCenter(c);
    const r = Math.max(z.y, Math.hypot(z.x, z.z) * 0.78) * 0.56, D = r / Math.tan((12 * Math.PI) / 180); k.position.set(c.x + D * 0.5, c.y + D * 0.28, c.z + D * 0.84); k.lookAt(c);
    R.setRenderTarget(rt); R.render(L.sc, k); R.readRenderTargetPixels(rt, 0, 0, N, N, buf); R.setRenderTarget(was);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = ((N - 1 - y) * N + x) * 4, b = (y * N + x) * 4; img.data[b] = lut[buf[a]]; img.data[b + 1] = lut[buf[a + 1]]; img.data[b + 2] = lut[buf[a + 2]]; img.data[b + 3] = 255; }
    g.putImageData(img, 0, 0); picSet(d.id, (PETS.pics[d.id] = cc.toDataURL("image/webp", 0.85)));
    L.sc.remove(o.root, fx.im); if (o.pet.out) L.sc.remove(o.pet.out); o.root.traverse((m) => m.geometry?.dispose()); fx.im.dispose();
  };
  for (const d of PN?.fam ?? SHOP_FAM) if (!PETS.pics[d.id]) PREP.q.push(() => one(d)); PREP.q.push(() => rt.dispose());
}

/* --- the sections and their papers --- */
export let SHOPUI;
export const shopSec = (id) => SHOPW.sec.find((s) => s.id === id);
const SHOP_LABEL = { familiers: "voir les familiers", comptoir: "ouvrir le porte-monnaie", emotes: "voir les émotes", tenues: "voir les tenues" };
const shopShut = (id) => (id === "tenues" && !(player.userData.wearParts && fitSlots().length)) || pnShut(id);
// (every frame, from shopTick) a balance that changed is counted up or down to. The first one, or after a silence, is shown at once
const ROY_COUNT = { from: null, to: null, at: 0 };
export function shopPurse() {
  const C = ROY_COUNT, now = performance.now() / 1000;
  if (ROY.down) C.to = null; else if (C.to !== ROY.balance) { C.from = C.to === null || REDUCED ? ROY.balance : countAt(C.from, C.to, now - C.at); C.to = ROY.balance; C.at = now; }
  const v = ROY.down ? "indisponible" : royNum(countAt(C.from, C.to, now - C.at)); if (SHOPUI.purse.dataset.v === v) return;
  SHOPUI.purse.dataset.v = v; SHOPUI.purse.setAttribute("aria-label", "Porte-monnaie, " + (ROY.down ? "solde indisponible" : roy(ROY.balance)));
}
export function shopSay(t, sec = 4) { SHOPUI.sayEl.textContent = t; SHOPUI.say = sec; SHOPW.shop.clerk?.greet?.(); }
export const shopHead = (t, sold = true) => html`<header><h2>${t}</h2>${sold ? html`<span class="sold">${ROY.down ? "Solde indisponible" : [royCoin, royNum(ROY.balance)]}</span>` : ""}<button class="x" data-a="close" aria-label="Fermer">X</button></header>`;
// why nothing is sold now, and the way to ask again
const royShut = (then, closed = "") => (ROY.shop === "closed" ? `La caisse n'est pas encore ouverte.${closed}` : ROY.shop === "wait" || PURSE.asking ? "On demande à Royaume Games." : `Royaume Games ne répond pas. ${then}`);
const royRetry = () => (ROY.shop === "down" && !PURSE.asking && !PURSE.madeUp ? html`<button class="b2" data-a="retry">Réessayer</button>` : "");
// what one thing for sale says and offers. Three weights on one row: b3 a look, b2 a way back, b1 the one that counts
// (item: what ROY.waits asks)
const SAID = { gone: "Ton jeu vient d'être effacé, et cet achat avec.", price: "Son prix vient de changer. Regarde le nouveau avant d'acheter.", funds: "Ton solde a changé, l'achat n'est pas passé. Rien n'a été payé.", unsold: "Ce n'est plus à vendre. Rien n'a été payé.", cut: "La connexion s'est coupée. Si l'achat est parti, il se terminera tout seul, sans payer deux fois." };
function shopDeal({ name, tag, tagCol, mine, price, given, lines, look, own, item }) {
  const lack = price - ROY.balance, st = PURSE.buying ? "pay" : SHOPUI.step, b3 = look ? html`<button class="b3" data-a="look">${look}</button>` : ""; let msg = "", acts;
  if (mine) acts = html`${b3}${own ?? html`<button class="b1" aria-disabled="true">À toi</button>`}`;
  else if (!price) { msg = given ?? ""; acts = html`${b3}<button class="b1" aria-disabled="true">Pas à vendre</button>`; }
  else if (ROY.waits(...item)) { msg = "Royaume Games n'a pas encore répondu. Ton achat se terminera tout seul, sans payer deux fois."; acts = html`${b3}<button class="b1" aria-disabled="true">${roy(price)}</button>`; }
  else if (st === "pay") { msg = "Paiement en cours"; acts = html`<button class="b1" aria-disabled="true">${roy(price)}</button>`; }
  else if (ROY.down) { msg = royShut("Les achats reprendront après.", " Tu peux tout regarder en attendant."); acts = html`${b3}${royRetry()}<button class="b1" aria-disabled="true">${roy(price)}</button>`; }
  else if (lack > 0) { msg = `Il te manque ${roy(lack)}.`; acts = html`${b3}<button class="b1" aria-disabled="true">${royCoin}${roy(price)}</button>`; }
  else if (st === "ask") { msg = `Il te restera ${roy(ROY.balance - price)}.`; acts = html`<button class="b2" data-a="no">Annuler</button><button class="b1" data-a="pay">${royCoin}Payer ${roy(price)}</button>`; }
  else { msg = SAID[SHOPUI.said] ?? ""; acts = html`${b3}<button class="b1" data-a="ask">${royCoin}Acheter ${roy(price)}</button>`; }
  return html`<section class="det" data-css="--r:${tagCol[0]};--rk:${tagCol[1]}"><h3>${name}<i>${tag}</i>${mine ? html`<i class="own">À toi</i>` : ""}</h3>${msg ? html`<p class="msg" role="status">${msg}</p>` : ""}${st || !lines?.length ? "" : html`<ul>${lines.map((x) => html`<li>${x}</li>`)}</ul>`}<div class="acts">${acts}</div></section>`;
}
export const shopTile = (id, pic, name, pressed, mark) => html`<button class="tile" data-a="pick" data-id="${id}" aria-pressed="${String(pressed)}">${pic}<span>${name}</span>${mark ? html`<em>${mark}</em>` : ""}</button>`;
function shopPets() {
  const pk = SHOPUI.pick.familiers, d = petOf(pk), out = ROY.st.pet;
  const tiles = SHOP_ORDER.filter((r) => SHOP_FAM.some((f) => f.rar === r)).map((r) => html`<div class="rar" data-css="--r:${SHOP_DEEP[r][0]}"><span>${SHOP_RAR[r].name}</span><span>${ROY_PRICE.pet[r] ? roy(ROY_PRICE.pet[r]) : ""}</span></div><div class="tiles">${SHOP_FAM.filter((f) => f.rar === r).map((f) => shopTile(f.id, html`<img data-pic="${f.id}" src="${PETS.pics[f.id] ?? PIC_BLANK}" alt="">`, f.name, f.id === pk, out === f.id ? "Avec toi" : petMine(f) ? "À toi" : ""))}</div>`);
  return html`${shopHead("Familiers")}<div class="list">${tiles}</div>${shopDeal({ name: d.name, tag: SHOP_RAR[d.rar].name, tagCol: SHOP_DEEP[d.rar], mine: petMine(d), price: petPrice(d), given: SHOP_GIVEN[d.id]?.[0], item: ["pet", d.id], lines: d.does.slice(0, 4), look: "Voir sa scène",
    own: out === d.id ? html`<button class="b1" data-a="leave">Le ranger</button>` : html`<button class="b1" data-a="take">L'emmener</button>` })}`;
}
function shopEmotes() {
  const pk = SHOPUI.pick.emotes, e = emoShop(pk);
  const tiles = SHOP_EMO.map(([k, name, all, col]) => [k, name, all.filter((d) => pnOn("emote", d.id)), col]).filter((g) => g[2].length).map(([k, name, list, col]) => html`<div class="rar" data-css="--r:${col}"><span>${name}</span><span>${roy(ROY_PRICE.emote[k])}</span></div><div class="tiles">${list.map((d) => shopTile(d.id, html`<i class="ico">${emoIcon(d.icon)}</i>`, d.name, d.id === pk, ROY.owns("emote", d.id) ? "À toi" : ""))}</div>`);
  return html`${shopHead("Émotes")}<div class="list">${tiles}</div>${shopDeal({ name: e.d.name, tag: e.group, tagCol: [e.col, "#fff"], mine: ROY.owns("emote", pk), price: e.price, item: ["emote", pk], look: "Voir en vrai" })}`;
}
function shopOutfits() {
  const SL = fitSlots(), sl = SL.find((x) => x.id === FIT.slot) ?? SL[0], f = fitOf(SHOPUI.pick.tenues), L = WITEMS[sl.id].filter((x) => x.rar), RARS = Object.keys(ROY_PRICE.outfit);
  const tabs = html`<nav class="slots">${SL.map((x) => html`<button data-a="slot" data-id="${x.id}" aria-pressed="${String(x === sl)}">${x.name}</button>`)}</nav>`;
  const tiles = RARS.filter((r) => L.some((x) => x.rar === r)).map((r) => html`<div class="rar" data-css="--r:${SHOP_DEEP[r][0]}"><span>${SHOP_RAR[r].name}</span><span>${roy(ROY_PRICE.outfit[r])}</span></div><div class="tiles">${L.filter((x) => x.rar === r).map((x) => { const k = sl.id + ":" + x.id; return shopTile(k, html`<img src="${fitPic(fitOf(k))}" alt="">`, x.name, k === f?.key, fitGet(FIT.base, sl) === x.id ? "Sur toi" : wearOwns(sl.id, x.id) ? "À toi" : ""); })}</div>`);
  return html`${[html`${shopHead("Tenues")}${tabs}<div class="list">${tiles}</div>`,
    f ? shopDeal({ name: f.it.name, tag: SHOP_RAR[f.it.rar].name, tagCol: SHOP_DEEP[f.it.rar], mine: wearOwns(f.sl.id, f.it.id), price: f.price, item: ["outfit", f.key], own: fitGet(FIT.base, f.sl) === f.it.id ? html`<button class="b1" aria-disabled="true">Sur toi</button>` : html`<button class="b1" data-a="wear">Mettre</button>` }) : ""]}`;
}
const shopDay = (iso) => { const d = new Date(iso), z = (n) => String(n).padStart(2, "0"); return `${z(d.getDate())}/${z(d.getMonth() + 1)} à ${z(d.getHours())}:${z(d.getMinutes())}`; };
function shopWallet() {
  const M = ROY.st.moves, L = M.slice(0, SHOPUI.shown), out = petOf(ROY.st.pet);
  return html`${shopHead("Porte-monnaie", false)}<div class="big">${royCoin}${ROY.down ? "Indisponible" : roy(ROY.balance)}</div><div class="list">${ROY.down ? html`<div class="with"><span>${royShut("Ton solde reviendra après.")}</span>${royRetry()}</div>` : ""}${out ? html`<div class="with"><b>${out.name} est avec toi</b><button class="b2" data-a="leave">Le ranger</button></div>` : ""}<h4>Mouvements dans le jeu</h4>${L.length ? L.map((m) => html`<div class="mv"><b>${m.t}</b><b class="${m.n > 0 ? "in" : ""}">${m.off ? "" : m.n > 0 ? "+" : "−"}${royNum(m.n)}</b><small>${shopDay(m.at)}, ${m.s}</small></div>`) : html`<p class="none">Aucun mouvement</p>`}${M.length > SHOPUI.shown ? html`<button class="b2 more" data-a="more">Afficher plus</button>` : ""}</div>`;
}
export function shopDraw(full = true) {
  const p = SHOPUI.el, o = SHOPUI.open; document.body.classList.toggle("shopopen", !!o); shopPurse(); if (!o) { p.hidden = true; return; } p.hidden = !!SHOPUI.real;
  const top = p.querySelector(".list")?.scrollTop ?? 0, fk = document.activeElement?.dataset?.id;
  put(p, o === "familiers" ? shopPets() : o === "emotes" ? shopEmotes() : o === "tenues" ? shopOutfits() : shopWallet()); const l = p.querySelector(".list"); if (l) l.scrollTop = top;
  if (fk) p.querySelector(`[data-id="${fk}"]`)?.focus({ preventScroll: true }); if (full) p.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
}
// where the camera stands to look at what a section shows: before it, on the side you stand, inside the room (nothing opens)
const shopFree = () => (innerWidth <= innerHeight ? 0.38 : 1);
function shopView(sec, tall) {
  const sh = sec.show ?? (sec.id === "familiers" ? SHOPW.show : null), f = sh ? sh.p : [sec.at[0], SHOPW.F, sec.at[1]], max = tall ?? sh?.max ?? 2, q = SHOP_B.cam.box, m = CAM_GAP;
  // from the side the mockup's own view of this section looks from (its camera stood outside the walls it hid: only its heading is kept)
  const from = sec.cam ?? sec.at; let dx = from[0] - f[0], dz = from[1] - f[2]; const l = Math.hypot(dx, dz); if (l < 0.3) { dx = -Math.sin(sec.yaw); dz = -Math.cos(sec.yaw); } else { dx /= l; dz /= l; }
  // far enough to hold its height and a third more in the 60° of a room (FOV_IN), never nearer than CAM_MIN
  // (upright screen: the paper takes the lower 62 % of it, style.css: what is shown must fit in the 38 % left)
  const free = shopFree();
  const D = Math.max(CAM_MIN, (max * 1.35) / free / 2 / Math.tan((FOV_IN * Math.PI) / 360) + 0.6), cl = (v, a, b) => Math.min(b - m, Math.max(a + m, v));
  return { pos: [cl(f[0] + dx * D, q[0], q[3]), cl(f[1] + max * 0.55 + 0.5, q[1], q[4]), cl(f[2] + dz * D, q[2], q[5])], look: [f[0], f[1] + max * 0.45, f[2]], f, dir: [dx, dz] };
}
// the traveller's lantern in your hand (giveLantern, 52-villagers.js): put down while you stand on the podium or the stage, it hid what is shown
export function shopLantern(on) { for (const c of player.userData.limbs[3].children) { let is = false; c.traverse((m) => { if (m.material === HANDS) is = true; }); if (is) c.visible = on; } }
export function shopEnter(id) {
  if (shopShut(id)) { shopSay(id === "tenues" ? "Les tenues ? Je les recouds encore. Repasse bientôt." : "Rien à vendre ici pour l'instant. Repasse bientôt."); return; }
  if (SHOPUI.open) shopLeave(); S.keys.clear(); if (EMW.open) emoClose(false); emoEnd(player);
  SHOPUI.open = id; SHOPUI.step = SHOPUI.said = null; PURSE.ask(); const sec = shopSec(id);
  if (id === "familiers") { petPics(); shopSay("Prends ton temps, ils adorent qu'on les regarde."); SHOPUI.view = shopView(sec); player.visible = false; petStock(true); petPresent(); }
  else if (id === "emotes") { const v = (SHOPUI.view = shopStage(SHOPUI.pick.emotes)), p = player.position; SHOPUI.back = [p.x, p.y, p.z, player.rotation.y]; p.set(v.f[0], v.f[1], v.f[2]); player.rotation.y = Math.atan2(v.dir[0], v.dir[1]); PH.vy = 0; SHOPUI.rest = 0.4; }
  // tenues: you stand on the tailor's podium, as on the stage, and wear what you pick
  else if (id === "tenues") {
    const v = (SHOPUI.view = shopView(sec)), p = player.position; SHOPUI.back = [p.x, p.y, p.z, player.rotation.y]; p.set(v.f[0], v.f[1], v.f[2]); PH.vy = 0;
    FIT.face = Math.atan2(v.dir[0], v.dir[1]); fitBase(); FIT.on = "";
    const SL = fitSlots(); if (!fitOf(SHOPUI.pick.tenues)) { FIT.slot = SL[0].id; SHOPUI.pick.tenues = FIT.slot + ":" + WITEMS[FIT.slot].find((x) => x.rar).id; } else FIT.slot = SHOPUI.pick.tenues.split(":")[0];
    fitTry(SHOPUI.pick.tenues);
  }
  if (id === "tenues" || id === "emotes") shopLantern(false);
  snd("bookOpen", null, 0.4); shopDraw();
}
export function shopLeave() {
  const id = SHOPUI.open; if (!id) return; if (SHOPUI.real) shopRealEnd(); shopPreview(null); SHOPUI.open = null; SHOPUI.step = null; SHOPUI.view = null; player.visible = true;
  if (SHOPUI.back) { const b = SHOPUI.back; player.position.set(b[0], b[1], b[2]); player.rotation.y = b[3]; SHOPUI.back = null; }
  shopLantern(true); if (id === "tenues") fitTry(null, true); // what was only tried comes off: you leave as you came, or with what you put on
  petPresent(); petStock(!!PETS.near); snd("bookClose", null, 0.4); shopDraw();
}
// an emote on the stage: your gesture only (its `pose`), under a copy of its entry that starts nothing: no show in the sky, no villager moved,
// no lamp taken, no sound, and the screen's own accents (flash, dark rim, shake, grey) left as they were. You never rise through the ceiling
const STAGE_H = { fig: 0, up: 1.22, k: 1 }; // fig: your height at rest, read off the figure; up: with both arms raised (measured on the gestures, shopemo « top »)
const stageRoom = () => (shopSec("emotes").show?.max ?? 4.5) - 0.3;
function stageDef(e) {
  if (!STAGE_H.fig) { emoRest(emoRig(player)); player.updateMatrixWorld(true); STAGE_H.fig = new T.Box3().setFromObject(player).max.y - player.position.y; }
  return { ...e.d, len: 0, beat() { /* the preview makes no sound of its own */ }, pose(r, b, t, x) { const k = [PREM.flash, PREM.glow, PREM.dim, PREM.deep, PREM.shake]; e.d.pose(r, b, t, x); [PREM.flash, PREM.glow, PREM.dim, PREM.deep, PREM.shake] = k; PREM.filt = "";
    r.rig.position.y = Math.max(0, Math.min(r.rig.position.y, stageRoom() - STAGE_H.fig * STAGE_H.up * r.rig.scale.y));
    // nor step off the stage (« Arrêt » walks 4 m away): 0.65 m, half your width with an arm out, inside its rim
    const q = r.rig.position, h = Math.hypot(q.x, q.z), R = (shopSec("emotes").show?.r ?? 1.25) - 0.65; if (h > R) { q.x *= R / h; q.z *= R / h; }
    // and where the room is too short for the picture to hold the gesture (an upright phone), the whole of you is shown smaller (shopStage)
    if (STAGE_H.k < 1) { r.rig.scale.multiplyScalar(STAGE_H.k); q.y *= STAGE_H.k; } } };
}
const stageDur = (e) => Math.min(e.d.dur ?? 8, e.d.span ?? 99);
// how tall the picture must be for this emote: its gesture gone through once, ten times a second, nothing drawn (2.6 m at least: you and a hand over your head)
function shopTall(id) {
  const e = emoShop(id), r = e && emoRig(player); if (!r) return 2.6; const d = stageDef(e), x = { p: player, d, r, t: 0, s: 0, n: -1, dur: stageDur(e), answer: true }; let top = 2.6;
  for (let t = 0; t < x.dur; t += 0.1) { emoRest(r); x.t = x.s = t; d.pose(r, (t * d.bpm) / 60, t, x); top = Math.max(top, r.rig.position.y + STAGE_H.fig * STAGE_H.up * Math.max(1, r.rig.scale.y) + 0.2, 2.6 * Math.max(r.rig.scale.x, r.rig.scale.y)); } // (grown: as much room around as at your own size) emoRest(r);
  return Math.min(top, shopSec("emotes").show?.max ?? 4.5);
}
// the stage's view for this emote, and how much of your size the room lets it show (1.35 and 0.6: shopView's own margins)
function shopStage(id) {
  STAGE_H.k = 1; const sec = shopSec("emotes"), need = shopTall(id), v = shopView(sec, need), D = Math.hypot(v.pos[0] - v.f[0], v.pos[2] - v.f[2]);
  STAGE_H.k = Math.min(1, ((D - 0.6) * 2 * Math.tan((FOV_IN * Math.PI) / 360) * shopFree()) / 1.35 / need);
  // (the picture then looks at your smaller self, not at the height you would have reached)
  if (STAGE_H.k < 1) { const h = need * STAGE_H.k; v.look[1] = v.f[1] + h * 0.45; v.pos[1] = Math.min(v.pos[1], v.f[1] + h * 0.55 + 0.5); }
  return v;
}
export function shopPreview(id) {
  if (SHOPUI.prev) { emoEnd(player); SHOPUI.prev = null; } const e = id && emoShop(id), r = e && emoRig(player); if (!r) return;
  SHOPUI.prev = { p: player, d: stageDef(e), r, t: 0, s: 0, n: -1, dur: stageDur(e), to: null, answer: true, lead: null, held: null, src: null }; EMW.on.set(player, SHOPUI.prev);
}
export function shopBuy() {
  const o = SHOPUI.open, pk = SHOPUI.pick[o], it = o === "familiers" ? { kind: "pet", price: petPrice(petOf(pk)), name: petOf(pk).name } : o === "emotes" ? { kind: "emote", price: emoShop(pk).price, name: emoShop(pk).d.name } : { kind: "outfit", price: fitOf(pk).price, name: fitOf(pk).it.name };
  if (SHOPUI.step === "pay" || PURSE.buying) return; SHOPUI.step = "pay"; const buying = ROY.buy(it.kind, pk, it.price, it.name); shopDraw(false);
  buying.then((end) => {
    // the paper may have been closed meanwhile, or another one opened
    const here = SHOPUI.open === o && SHOPUI.step === "pay", got = end === "given" || end === "owned"; if (here) { SHOPUI.step = null; SHOPUI.said = end; }
    if (!got) { shopDraw(false); return; }
    if (end === "given") { roySound("roy_spent"); shopFlash(-it.price); }
    if (here && it.kind === "pet") { const sh = shopSec("familiers")?.show ?? SHOPW.show; petPuff(...sh.p, 24, "#fdc828", "#fff3a8"); petBury(PETS.shown); PETS.shown = null; shopLeave(); petFollow(pk, [...sh.p]); shopSay(`${it.name} est à toi. Prends-en soin.`, 5); } // the paper closes: you see it leave the stand and come
    else { shopDraw(false); shopSay(it.kind === "emote" ? "Elle est à toi." : it.kind === "pet" ? `${it.name} est à toi. Prends-en soin.` : "C'est à toi. Tu peux la mettre tout de suite.", 4); }
  });
}
function shopFlash(n) { const e = SHOPUI.deltaEl; e.textContent = (n > 0 ? "+" : "−") + royNum(n); e.hidden = false; clearTimeout(shopFlash.t); shopFlash.t = setTimeout(() => { e.hidden = true; }, 2200); }
/* --- where E is offered: on the floor before each section's own furniture, not in a circle round a point ---
   A section's things: the stand, stage or podium its show stands on (the counter: where the clerk is); for the pets, also every piece that holds one.
   You are at a section when you stand within reach of one of its things with nothing between you and it (another piece, a pillar): never across
   a table, never from the next section. Reach: 1.5 m (a step and an arm), more for the thing the section's own standing point is further from.
   Two sections in reach: the nearer thing's. No flicker at an edge: the one you are at is kept 0.3 m further, and another must be 0.3 m nearer. */
const SHOP_REACH = 1.5, SHOP_KEEP = 0.3;
export let SHOP_AREA;
export function shopNear() { if (S.room !== SHOP_B || SHOPUI.open || S.st || S.follow || S.tp || SIT.q) return null; const p = player.position; return SHOP_AREA.at(p.x, p.z, SHOPUI.near); }
// the line at the bottom (90-loop.js): the usual key pastille
export const shopLine = () => (SHOPUI.real ? html`<kbd>Échap</kbd> revenir à la boutique` : SHOPUI.open ? html`<kbd>Échap</kbd> fermer` : SHOPUI.near ? (shopShut(SHOPUI.near.id) ? html`<span class=k>${{ familiers: "Familiers", emotes: "Émotes" }[SHOPUI.near.id] ?? "Tenues"}</span> bientôt` : hereKey("E", SHOP_LABEL[SHOPUI.near.id])) : null);
export function shopCam(wantPos, wantLook, dt) {
  const U = SHOPUI, v = U.view; U.ck += ((v ? 1 : 0) - U.ck) * (1 - Math.exp(-dt * 7)); if (v) { U.cp.set(...v.pos); U.cl.set(...v.look); }
  if (U.ck < 0.004) { U.ck = 0; return; } wantPos.lerp(U.cp, U.ck); wantLook.lerp(U.cl, U.ck);
}

/* --- its music and its bell. Urban Shop (sons/README.md), whole, looped on its own samples; never filtered inside --- */
// SHOP_MUS.db: the level at the ear inside, 3 dB over the kingdom's music (-30, 72-audio.js) and under its Music fader like it.
// From the street: nothing past `far` metres of the door, 7 dB less at the door itself, and only its lows (`cut` Hz) through the wall
const SHOP_MUS = { db: -27, mean: -13.8, far: 16, ask: 60, street: 0.44, cut: 420, src: null, g: null, lp: null, k: 0, in: false };
function shopMusic() {
  const M = SHOP_MUS, p = earAt(), d = Math.hypot(p.x - SHOPW.door[0], p.z - SHOPW.door[1]), inside = roomAt(p) === SHOP_B;
  const want = !AC || S.mute || !OPT.music || SHOPUI.real ? 0 : inside ? 1 : M.street * Math.max(0, 1 - d / M.far) ** 1.5;
  // its file is big: asked a good walk before the door, not while the game loads
  if (AC && !BUF.shop_music && OPT.music && d < M.ask) soundLater("shop_music"); if (!AC || !BUF.shop_music) return;
  if (want > 0 && !M.src) { M.src = AC.createBufferSource(); M.src.buffer = BUF.shop_music; M.src.loop = true; M.lp = AC.createBiquadFilter(); M.lp.type = "lowpass"; M.lp.frequency.value = inside ? 20000 : M.cut; M.g = AC.createGain(); M.g.gain.value = 0; M.src.connect(M.lp); M.lp.connect(M.g); M.g.connect(BUS.main); M.src.start(); M.in = inside; }
  if (!M.src) return;
  const g = want * dbGain(M.db - M.mean) * OPT.mix.music; if (Math.abs(g - M.k) > 0.0005) { M.k = g; M.g.gain.setTargetAtTime(g, AC.currentTime, 0.35); }
  // from the street it is muffled (M.cut), and opens up as the door does: the whole band through an open door
  { const f = inside ? 20000 : Math.round(M.cut * (20000 / M.cut) ** SHOPW.open); if (Math.abs(f - (M.f ?? 0)) > (M.f ?? 0) * 0.03 || inside !== M.in) { M.f = f; M.in = inside; M.lp.frequency.setTargetAtTime(f, AC.currentTime, 0.1); } }
  // far away for a while: it stops, and starts from its first bar next time
  M.idle = want > 0 ? 0 : (M.idle ?? 0) + 1; if (M.idle > 600) { try { M.src.stop(); } catch { /* already stopped */ } M.src.disconnect(); M.src = null; M.k = 0; }
}

/* --- every frame (90-loop.js, after the camera) --- */
export function shopTick(dt) {
  const U = SHOPUI; U.near = shopNear(); for (const s of SHOPW.sec) s.src.mark?.(s === U.near || s.id === U.open);
  // on the stage you stand where the stage is, whatever the floor under it says
  // on the podium and on the stage you stand still, arms down, breathing slowly (the loop saw you in the air over the floor: its falling pose is undone)
  const still = () => { const L = player.userData.limbs, a = Math.sin(simT * 1.6) * 0.035; L[0].rotation.x = L[1].rotation.x = 0; L[2].rotation.x = a; L[3].rotation.x = -a; };
  if (U.open === "tenues" && U.view) { player.position.y = U.view.f[1]; PH.vy = 0; PH.ground = true; still(); }
  if (U.open === "emotes" && U.view && !EMW.on.has(player)) still();
  // the gesture of the emote picked, again and again, a second of rest between two
  if (U.open === "emotes" && U.view) { player.position.y = U.view.f[1]; PH.vy = 0; PH.ground = true; if (!EMW.on.has(player)) { U.prev = null; if ((U.rest -= dt) <= 0) { U.rest = 1; shopPreview(U.pick.emotes); } } }
  shopRealTick();
  if (U.open && U.open !== "bourse" && !U.real && S.room !== SHOP_B) shopLeave();
  if (S.sign === SHOP_B) signLb.pos.copy(SHOP_B.signAt);
  petTick(dt); prepTick(); shopMusic(); shopPurse(); petPickTick(); shopLampTick();
  // the clerk's words, over his head
  U.say -= dt; const el = U.sayEl, o = SHOPW.shop.clerk?.g ?? SHOPW.shop.clerk;
  if (U.say <= 0 || !o?.getWorldPosition || S.room !== SHOP_B) { if (!el.hidden) el.hidden = true; } else { const v = o.getWorldPosition(shopTick.v ??= new T.Vector3()); v.y += 2.25; v.project(cam); const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight; el.hidden = v.z > 1 || x < 0 || x > innerWidth; el.style.left = Math.min(innerWidth - 130, Math.max(130, x)) + "px"; el.style.top = Math.max(86, y) + "px"; }
}

export function init() {
/* ---------- the shop, lived in: the wallet (ROY), the sections and their papers, the pets that follow you, its music ----------
   The building is 46-zz-shop.js, the pets and their runtime 36-shop-lib.js (generated). Nothing here calls Royaume Games: the server does,
   and ROY is what it says. Test hooks and checks: 97-zz-shoptest.js. */
SHOP_B = SHOPW.b;
SHOP_FAM = SHOPLIB.FAM;
SHOP_RAR = SHOPLIB.RAR;
PLACES.push([SHOP_B.name, front_(SHOP_B), SHOP_B]); // on the map and in the pigeon's addresses, as every building (last: the others keep their number)
AUDIO.places.shop = { open: 0.1, music: "pause" };
ROY_PRICE = { outfit: { ...PRICES.piece }, emote: { ...PRICES.emote }, pet: Object.fromEntries(Object.keys(SHOP_RAR).map((k) => [k, PRICES.pet[k] ?? 0])) };
ROY = {
  // a test balance or purchase from the address (#solde= #achat= #avec=) is never saved
  sim: /[#&](solde|achat|avec)=/.test(HASH), st: royFresh(),
  // open, down or closed, as the server says; wait: it said nothing yet. A made-up purse is open, or down when the admin panel says so
  get shop() { const m = PURSE.madeUp; return m ? (m.down ? "down" : "open") : PURSE.purse?.shop ?? (PURSE.silent ? "down" : "wait"); },
  get down() { return this.shop !== "open"; },
  set down(v) { if (PURSE.madeUp) PURSE.madeUp.down = v; },
  load() {
    let p = null; try { p = JSON.parse(SAVES.read(PROGRESS_KEY) ?? "null")?.shop; } catch { /* no readable save: a fresh purse */ }
    if (PURSE.madeUp) { if (p && !this.sim) { const f = royFresh(); this.st = { ...f, ...p, own: { ...f.own, ...p.own } }; } if (!this.sim) PROGRESS.shop = this.st; return; }
    // the pet that follows you is all that is kept from here
    this.st.pet = p?.pet ?? null; PROGRESS.shop = { get pet() { return ROY.st.pet; } }; PURSE.changed = (was) => this.take(was); PURSE.own(SAVES.owned);
  },
  save() { if (!this.sim) saveProgress(); },
  get balance() { return this.st.bal; },
  // an outfit is "slot:id"
  owns(kind, id) { return kind === "outfit" ? wearOwns(...id.split(":")) : this.st.own[kind].includes(id); },
  // a purchase that left and whose end nobody knows yet
  waits(kind, id) { return !PURSE.madeUp && !!PURSE.purse?.moves.some((m) => m.state === "answer" && m.amount < 0 && m.kind === WIRE[kind] && m.id === id); },
  // a made-up purse only: a real one has what the server says
  give(kind, id) { if (!PURSE.madeUp) return; if (kind === "outfit") wearOwnAdd(...id.split(":")); else this.st.own[kind].push(id); },
  /** How it ended (BuyEnd, net/purse.ts). The server reads the price in its own table: this one says what was shown to you. */
  async buy(kind, id, price, name) {
    if (!PURSE.madeUp) return PURSE.buy(WIRE[kind], id, price);
    if (this.down) return "down"; if (this.owns(kind, id)) return "owned"; if (price > this.st.bal) return "funds";
    this.give(kind, id); PURSE.madeUp.move(this.st, { t: `${ROY_KIND[kind]} ${name}`, n: -price, s: `payé, ${SHOP_B.name}` }); this.save(); return "given";
  },
  // the first letter's pay: due while the server has no trace of it. Paid once, whatever is replayed
  letterDue(paidHere) { return PURSE.madeUp ? !paidHere : !!PURSE.purse?.kept && !PURSE.letterPaid; },
  letter(name, n) { if (!PURSE.madeUp) { PURSE.letter(); return; } PURSE.madeUp.move(this.st, { t: name, n, s: "reçu" }); this.save(); roySound("roy_paid"); shopFlash(n); },
  /** The server's purse, in what the shop draws. */
  take(was) {
    const { purse, owned } = PURSE, st = this.st; st.own = { pet: [...owned.pet], emote: [...owned.emote] }; wearOwnAll(owned.piece);
    if (purse) { const { piece, emote, pet } = purse.prices; Object.assign(ROY_PRICE.outfit, piece); Object.assign(ROY_PRICE.emote, emote); Object.assign(ROY_PRICE.pet, pet); st.bal = purse.balance ?? 0; st.moves = purse.moves.map(royMove); }
    if (!SHOPUI) return; shopPurse(); if (purse && was) royNews(was, purse); if (SHOPUI.open && SHOPUI.step !== "pay") shopDraw(false);
  },
};
ROY.load();
// the coin, 12 px (the mockup's own pixels)
ROY_PIC = (() => { const M = ["....KKKK....", "..KKJHHHKK..", ".KJHFFFFHHK.", ".KHFFFFFFHK.", "KHFKFKKFKFHK", "KHFKKIGKKFHK", "KGFKIGGEKFGK", "KGFKKKKKKFGK", ".KEFFFFFFEK.", ".KEHFFFFHEK.", "..KKEEEEKK..", "....KKKK...."], P = { K: "#5a3300", J: "#fffef6", H: "#fff3a8", F: "#fdc828", G: "#f0ae14", I: "#fffef6", E: "#c98500" }; const c = document.createElement("canvas"); c.width = c.height = 12; const g = c.getContext("2d"); M.forEach((r, j) => [...r].forEach((k, i) => { if (P[k]) { g.fillStyle = P[k]; g.fillRect(i, j, 1, 1); } })); return c.toDataURL(); })();
royCoin = html`<img class="coin" src="${ROY_PIC}" alt="">`;

/* --- the catalogue --- */
SHOP_ORDER = Object.keys(SHOP_RAR); SHOP_FAM.sort((a, b) => SHOP_ORDER.indexOf(a.rar) - SHOP_ORDER.indexOf(b.rar));
// the emotes for sale: the three paid pages of the wheel, as they are (85-emotes2-premium.js, 85-emotes3-zone.js, 85-emotes4-map.js)
SHOP_EMO = [["premium", "Premium", PREMIUM, "#b8860b"], ["zone", "Zone", ZONE_EM, "#1d64b4"], ["map", "Carte", MAP_EM, "#7a35bd"]];
PETS = { stalls: [], shown: null, mate: null, disp: null, pics: {}, secretN: Object.keys(PROGRESS.secrets).length, away: 0, playedAt: 0 };
// a pet's light is one of the game's shared lamps (a real one of its own would recompile every material): one for yours, one for the stand
PET_L = [0, 1].map(() => { const s = src(V(0, -99, 0), "#ffffff", 0, 6, null, () => s.k ?? 0); s.k = 0; return s; });
/* --- the bird's journey (88-zz-vol.js) with a pet: it is taken along, each by what it is (its own data: gait, h) ---
   wing (gait "fly"): it flies beside you, a wing's length to the left, and drifts out in the bends
   back (no taller than PET_BACK): it rides on the bird's back, behind its head
   foot (the others): it hangs under the bird's left wing, beside you, and swings in the bends
   It goes to its place while your arms go up (the 0.45 s before the bird takes you), and is set down beside you as your feet touch the ground. */
// PET_BACK: the bird's head stands 0.8 m over its back: what is lower than that rides there without hiding it
PET_FLY = { tp: null, g0: null, g1: null, yaw0: 0, sway: 0, v: new T.Vector3() };

/* --- the sections and their papers --- */
SHOPUI = { open: null, el: null, step: null, said: null, pick: { familiers: "renard", emotes: PREMIUM[0].id, tenues: null }, shown: 8, near: null, view: null, ck: 0, cp: new T.Vector3(), cl: new T.Vector3(), back: null, say: 0, prev: null, rest: 0, real: null }; // pnShut: every thing of the section switched off (admin panel)
{
  const el = (SHOPUI.el = document.createElement("aside")); el.id = "shop"; el.className = "pap"; el.hidden = true;
  const say = (SHOPUI.sayEl = document.createElement("div")); say.id = "shopsay"; say.hidden = true;
  const delta = (SHOPUI.deltaEl = document.createElement("div")); delta.id = "shopdelta"; delta.hidden = true;
  document.body.append(el, say, delta);
  // the purse: with the other buttons of the top bar, everywhere in the game
  const b = (SHOPUI.purse = document.createElement("button")); b.id = "broy"; b.dataset.l = "Porte-monnaie"; put(b, html`${royCoin}<span>Porte-monnaie</span>`); $(".hud.tr").prepend(b);
  b.onclick = () => { audioOn(); if (SHOPUI.open === "bourse" || SHOPUI.open === "comptoir") shopLeave(); else if (!S.intro && !S.tp) shopEnter("bourse"); };
}
SHOPUI.el.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]"); if (!b || (SHOPUI.step === "pay" && b.dataset.a !== "close")) return; const a = b.dataset.a, o = SHOPUI.open; SHOPUI.said = null; snd("metalClick", null, 0.4);
  if (a === "close") shopLeave();
  else if (a === "pick") { SHOPUI.pick[o] = b.dataset.id; SHOPUI.step = null; if (o === "familiers") petPresent(); if (o === "emotes") { SHOPUI.view = shopStage(b.dataset.id); shopPreview(b.dataset.id); } if (o === "tenues") fitTry(b.dataset.id); shopDraw(false); }
  else if (a === "slot") { FIT.slot = b.dataset.id; SHOPUI.step = null; SHOPUI.pick.tenues = FIT.slot + ":" + WITEMS[FIT.slot].find((x) => x.rar).id; fitTry(SHOPUI.pick.tenues); shopDraw(false); }
  else if (a === "look") { if (o === "emotes") shopReal(SHOPUI.pick.emotes); else { const p = PETS.shown ?? PETS.mate; if (p && p.s.act < 0) p.s.act = 0; } }
  else if (a === "ask") { SHOPUI.step = "ask"; shopDraw(false); } else if (a === "no") { SHOPUI.step = null; shopDraw(false); } else if (a === "pay") shopBuy();
  else if (a === "take") { const sh = shopSec("familiers")?.show ?? SHOPW.show, from = PETS.shown ? [...sh.p] : null; petBury(PETS.shown); PETS.shown = null; shopLeave(); petFollow(SHOPUI.pick.familiers, from); }
  else if (a === "leave") { petFollow(null); if (o === "familiers") petPresent(); shopDraw(false); }
  // « Mettre »: the wardrobe's own way (wearPutOn wears it and keeps the skin); it becomes what you leave with
  else if (a === "wear") { const f = fitOf(SHOPUI.pick.tenues); if (f && wearOwns(f.sl.id, f.it.id) && (fitTry(null, true), wearPutOn(f.sl.id, f.it.id))) { fitBase(); fitTry(f.key); shopSay("Elle te va bien."); } shopDraw(false); }
  else if (a === "retry") { PURSE.ask(); shopDraw(false); }
  else if (a === "more") { SHOPUI.shown += 8; shopDraw(false); }
});
SHOP_AREA = (() => {
  const F = SHOPW.furn, has = (r, x, z, m = 0.1) => x > r[0] - m && x < r[2] + m && z > r[1] - m && z < r[3] + m, ck = (SHOPW.shop.clerk?.g ?? SHOPW.hold).getWorldPosition(new T.Vector3());
  const gap = (r, x, z) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
  const cols = SHOPLIB.SHOP.cols.map(([a, b]) => { const [x, z] = SHOPW.to(a + SHOPLIB.SHOP.x, b + SHOPLIB.SHOP.z); return [x - 0.17, z - 0.17, x + 0.17, z + 0.17]; });
  const areas = SHOPW.sec.map((s) => {
    const c = s.show ? [s.show.p[0], s.show.p[2]] : [ck.x, ck.z]; let main = F.filter((r) => has(r, c[0], c[1])); if (!main.length) main = [[c[0] - 0.5, c[1] - 0.5, c[0] + 0.5, c[1] + 0.5]];
    const reach = Math.max(SHOP_REACH, Math.min(...main.map((r) => gap(r, s.at[0], s.at[1]))) + SHOP_KEEP), things = main.map((r) => [r, reach]);
    if (s.id === "familiers") for (const r of F) if (!main.includes(r) && SHOPW.stalls.some((st) => has(r, st.p[0], st.p[2], 0.3))) things.push([r, SHOP_REACH]);
    return { s, things };
  });
  const own = new Map(); for (const a of areas) for (const [r] of a.things) own.set(r, a);
  // nothing between (x, z) and the nearest point of r: no other piece, no pillar (shrunk by `slack` for the section you are already at)
  const clear = (x, z, r, slack) => { const nx = Math.min(r[2], Math.max(r[0], x)), nz = Math.min(r[3], Math.max(r[1], z)), l = Math.hypot(nx - x, nz - z), n = Math.ceil(l / 0.05);
    for (let i = 0; i < n; i++) { const qx = x + ((nx - x) * i) / n, qz = z + ((nz - z) * i) / n; for (const o of F) if (o !== r && has(o, qx, qz, -slack)) return false; for (const o of cols) if (has(o, qx, qz, -slack)) return false; } return true; };
  const at = (x, z, cur = null) => { let best = null, m = 1e9; for (const a of areas) { const mine = a.s === cur; for (const [r, reach] of a.things) { const d = gap(r, x, z); if (d > reach + (mine ? SHOP_KEEP : 0) || d - (mine ? SHOP_KEEP : 0) >= m || !clear(x, z, r, mine ? 0.15 : 0)) continue; m = d - (mine ? SHOP_KEEP : 0); best = a.s; } } return best; };
  return { areas, at, cols };
})();
// keys: E opens the section you stand at; a paper open keeps every key for itself (Escape: one step back, then closed)
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (SHOPUI.open) { e.stopImmediatePropagation(); if (k === "escape") { if (SHOPUI.real) shopRealEnd(); else if (SHOPUI.step === "ask") { SHOPUI.step = null; shopDraw(false); } else shopLeave(); } if (k === " " || k.startsWith("arrow")) { if (!e.target.closest?.("#shop")) e.preventDefault(); } return; }
  if (k === "e" && !e.repeat && SHOPUI.near && !mapOpen() && !bookOpen() && !secretNear()) { e.stopImmediatePropagation(); audioOn(); shopEnter(SHOPUI.near.id); }
}, true);
AUDIO.mean.shop_bell = -20;
if (ROY.st.pet && petOf(ROY.st.pet) && petMine(petOf(ROY.st.pet))) petFollow(ROY.st.pet); else ROY.st.pet = null;
shopPurse();
}
