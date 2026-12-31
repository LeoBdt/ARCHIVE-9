import { $, REDUCED, T, V, pick } from "../engine/boot.js";
import { UI2 } from "../ui2/state.js";
import { HASH, S, add, cv, hv } from "../engine/three-setup.js";
import { onRelease } from "../engine/keys.js";
import { AC, BUF, BUS, ear, earR, roomAt, snd } from "../sound/sound.js";
import { after, movers, player, visitors } from "../actors/people.js";
import { walkers } from "../actors/villagers.js";
import { mapOpen, setHover, showTip, set_drag } from "../camera/views.js";
import { AUDIO, MU, gainFor, nowS } from "../sound/audio.js";
import { CINE } from "../ui/announce-queue.js";
import { bookOpen } from "../world/places.js";
import { HAND, LPOOL, haloTex } from "../world/lights.js";
import { FXF, FXG, FXP, FX_TX, fxDust, fxPut, fxRnd, fxTick, fxWhere } from "./particles.js";
import { PREMIUM, PREM_RE, emoAcc, emoLocked, emoPage, emoPages, pC, pK, premDraw, premEnd, premFlip, premHold, premOpts, premPage, premTick } from "./premium.js";
import { ZM_RE, ZONE_EM, zmLine, zmPlay } from "./zone.js";
import { MAP_EM } from "./map.js";
import { PH } from "../actors/physics.js";
import { SIT } from "../actors/seats.js";
import { pnOn } from "../admin/panel-additions.js";
import { LANT } from "./emotes-lantern.js";
import { emoShop, roy } from "../shop/shop.js";
import { html, put } from "../../ui/html.ts";

/* ---------- emotes: hold B, the wheel opens, the mouse's direction picks, letting go plays ---------- */
// Four dances (they last until you move) and four gestures (they end by themselves). Every sound and its level: AUDIO.emotes (72-audio.js).
// Only the figure's inside moves (emoRig): your place, your heading, the collisions and the camera never know about it.
// prod: the relay that sends { x, y, z, yaw } also carries `emote`: { id, at } or null (`at`: the server's clock when it began), so that
// everyone sees the same beat. Real players answer by themselves; the villagers are each browser's own and answer there (emoAnswers).
const EMO_KEY = "b", EMO_PAD = 0.1; // EMO_PAD: the loop files carry 0.1 s of themselves at each end (tools/emoloops.py)
export const EMO_WALK = ["z", "w", "s", "d", "q", "a", "arrowup", "arrowdown", "arrowleft", "arrowright", " "]; // what the loop walks and jumps with
export const EMO_HEAR = 8; // m: where snd() has lost half of a sound. Nearer than that you are « with » someone: he may answer, two same dances share one beat
export let EMW;
export const eSin = (b, n = 1) => Math.sin((b * Math.PI) / n), eMix = (a, b, k) => a + (b - a) * k, eEase = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const CONFETTI = ["#ff4757", "#f3f0e7", "#f5d76e", "#4aa3ff", "#3ddc84", "#c4a0ff"];
// the stiff dance: one pose a beat [free arm x, z, lantern arm x, z, chest turn, chest lean, left leg, right leg], reached in an eighth of a beat, then held
const STIFF = [[-1.57, 0, 0, 0, 0.5, 0, 0, 0], [-1.57, 0, -1.57, 0, -0.5, 0, -0.5, 0], [0, -1.57, 0, 1.57, 0, 0, 0, 0], [-3.1, 0, 0, 1.57, 0, 0.25, 0, -0.5], [-3.1, 0, -3.1, 0, 0.6, 0, 0, 0], [0, -1.57, -3.1, 0, -0.6, 0.25, 0.4, 0], [-1.57, 0, -1.57, 0, 0, 0.5, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
// r: rig (the whole figure), torso (hinged at the hip), head (hinged at the neck), arm (the free one), lamp (the one with the lantern), l0 l1 (legs).
// b: beats, t: seconds. `beat` runs once a beat: the small drawn effect (emoFx: points of 1/16 m, 85-emotes0-fx.js). icon: 11 × 11
const EMO_NOTE = ["#f3f0e7", "#f5d76e", "#ff8a94"], EMO_DUST = ["#d9cfb6", "#b89a6a"];
export const EMOTES = [
  { id: "gigue", name: "Gigue", bpm: 138.01, len: 13.912381, // sound: "Rejoicing"
    icon: ["....###....", "....###....", "....###....", "....###....", "....####...", "....######.", "....#######", "....#######", "...........", ".#.#.......", "..#..#....."],
    // a hop on each beat, the free leg kicked out; hands on the hips, a clap over the head every fourth beat; the head nods against the chest's lean
    pose(r, b) {
      const side = Math.floor(b) % 2 ? 1 : -1, k = Math.abs(eSin(b)), clap = Math.floor(b) % 4 === 3 ? eSin(b % 1) : 0;
      r.rig.position.y = k * 0.22; r.rig.rotation.y = ((Math.floor(b / 4) + eEase((b % 4) - 3)) % 8) * (Math.PI / 4);
      (side > 0 ? r.l0 : r.l1).rotation.x = -1.2 * k; (side > 0 ? r.l1 : r.l0).rotation.x = 0.35 * k;
      r.torso.rotation.z = side * 0.14 * k; r.head.rotation.z = -side * 0.2 * k; r.head.rotation.x = 0.12 * k;
      r.arm.rotation.z = -0.75 - 2 * clap; r.arm.rotation.x = -0.3 * clap; r.lamp.rotation.z = 2.3 + side * 0.25 * k;
    },
    beat(p, n) {
      emoPuff(p, n % 2 ? 0.2 : -0.2, 5, 1.3); // the foot that lands
      if (n % 2 === 0) emoFx(p, [fxRnd(0.5), 2.3, 0], [fxRnd(0.3), 0.7, 0], EMO_NOTE[(n / 2) % 3], null, { g: FXG.note, life: 1.5, drag: 0.6, f: FXF.hold });
      if (n % 4 === 3) for (let i = 0; i < 6; i++) emoFx(p, [-0.2, 2.6, 0.1], [fxRnd(1.5), 0.6 + Math.random(), fxRnd(1.5)], "#fff1c9", "#f5d76e", { g: i % 2 ? FXG.star : FXG.dot, life: 0.45, fall: 4, f: FXF.hot | FXF.dot }); // the clap
    } },
  { id: "balancier", name: "Balancier", bpm: 105, len: 9.142857, // "Rising Moon"; it leans to a side every second beat
    icon: ["....####...", "..###......", ".###.......", ".##........", "###........", "###.......#", "###......##", ".####..###.", ".#########.", "..#######..", "....###...."],
    // the whole body sways, the lantern swings wide a little late, the head follows the light
    pose(r, b) {
      const s = eSin(b, 2), late = eSin(b - 0.4, 2); r.rig.rotation.z = s * 0.07; r.torso.rotation.z = s * 0.16; r.torso.rotation.y = eSin(b, 4) * 0.25;
      r.head.rotation.z = late * 0.22; r.head.rotation.y = late * 0.3; r.head.rotation.x = -0.12;
      r.arm.rotation.z = -0.25 + late * 0.35; r.lamp.rotation.x = -1.1; r.lamp.rotation.z = 0.15 + late * 0.55;
      r.l0.rotation.z = r.l1.rotation.z = -s * 0.07; r.rig.position.y = Math.abs(s) * 0.04; r.flare = 0.35 + 0.15 * s;
    },
    // fireflies: warm points that blink and rise around him, a glint off the lantern at each end of the swing
    beat(p, n) {
      for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28; emoFx(p, [Math.cos(a) * 1.3, 0.3 + Math.random() * 1.2, Math.sin(a) * 1.3], [fxRnd(0.2), 0.35, fxRnd(0.2)], "#ffc46b", "#e8622a", { life: 2.6, f: FXF.twinkle }); }
      if (n % 2 === 0) emoFx(p, [0.55, 1.2, 0.5], [0, 0.2, 0], "#fff1c9", "#ffc46b", { g: FXG.cross, life: 0.35, f: FXF.hot | FXF.dot });
    } },
  { id: "toupie", name: "Toupie", bpm: 148.01, len: 12.972517, // "Market Day"; two hops, then two turns in the air
    icon: ["...#####...", "..#.....#..", ".#..###..#.", "#..#...#..#", "#.#..#..#.#", "#.#.#...#.#", "#.#..###..#", "#..#.....#.", ".#..#####..", "..#........", "...######.."],
    pose(r, b) {
      const c = b % 4, u = (c - 2) / 2;
      if (c < 2) { const k = Math.abs(eSin(c)); r.rig.position.y = k * 0.3; r.rig.scale.y = 1 - 0.14 * (1 - k); r.arm.rotation.x = r.lamp.rotation.x = -0.9 * k; r.l0.rotation.x = r.l1.rotation.x = 0.4 * k; r.head.rotation.x = 0.25 * (1 - k); }
      else { const w = Math.sin(u * Math.PI); r.rig.position.y = w * 0.75; r.rig.rotation.y = eEase(u) * Math.PI * 4; r.arm.rotation.z = -1.5 * w; r.lamp.rotation.z = 1.5 * w; r.l0.rotation.z = -0.3 * w; r.l1.rotation.z = 0.3 * w; r.head.rotation.x = -0.3 * w; }
    },
    // the turn draws two rings of stars around him, one at the knees, one at the shoulders; dust when he lands
    beat(p, n) {
      if (n % 4 === 2) for (const [y, c, c2] of [[0.5, "#4aa3ff", "#f3f0e7"], [1.4, "#5ef1ff", "#4aa3ff"]]) for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.28 + y, c_ = Math.cos(a), s = Math.sin(a); emoFx(p, [c_ * 0.6, y, s * 0.6], [c_ * 1.6 - s * 2.4, 0.5, s * 1.6 + c_ * 2.4], c, c2, { g: i % 2 ? FXG.star : FXG.dot, life: 0.8, drag: 2, f: FXF.hot | FXF.dot | (i % 2 ? 0 : FXF.twinkle) }); }
      if (n % 4 === 0) emoPuff(p, 0, 8, 1.8);
    } },
  { id: "protocole", name: "Protocole 9", bpm: 112, len: 8.571429, // built from recorded percussion, bass and horn
    icon: [".....#.....", ".....#.....", ".#########.", "##.......##", "##.##.##.##", "##.##.##.##", "##.......##", "##.#.#.#.##", ".#########.", "...........", "...#####..."],
    // one pose a beat, reached at once and held; the head snaps to a side on the off-beats, like ARCHIVE-9's units
    pose(r, b) {
      const n = Math.floor(b), k = Math.min(1, (b % 1) * 8), A = STIFF[(n + 7) % 8], B = STIFF[n % 8], v = (i) => eMix(A[i], B[i], k), shake = k >= 1 ? Math.sin(b * 90) * 0.03 * Math.max(0, 1 - (b % 1) * 3) : 0;
      r.arm.rotation.set(v(0), 0, v(1)); r.lamp.rotation.set(v(2), 0, v(3)); r.torso.rotation.set(v(5), v(4) + shake, 0); r.l0.rotation.x = v(6); r.l1.rotation.x = v(7);
      r.head.rotation.y = eMix([0, 0.7, 0, -0.7][(n + 3) % 4], [0, 0.7, 0, -0.7][n % 4], k); r.head.rotation.x = n % 8 === 7 ? 0.3 * k : 0;
      r.rig.rotation.y = ((Math.floor(b / 8) + (n % 8 === 7 ? k : 0)) % 4) * (Math.PI / 2);
    },
    // what an unit prints: red blocks and digits that come out over his head, on the beat
    beat(p, n) {
      for (let i = 0; i < 4; i++) emoFx(p, [(i - 1.5) * 0.28, 2.35, 0], [0, 0.9 + (i % 2) * 0.3, 0], i % 3 ? "#ff4757" : "#ff8a94", "#b3202f", { g: [FXG.block, FXG.one, FXG.zero, FXG.block][(i + n) % 4], life: 0.5, f: FXF.hot });
      if (n % 8 === 7) for (let i = 0; i < 10; i++) emoFx(p, [0, 1.3, 0], [fxRnd(2.4), 0.5 + Math.random() * 1.5, fxRnd(2.4)], "#ff4757", "#5c1420", { life: 0.5, fall: 5, g: i % 2 ? FXG.star : FXG.dot, f: FXF.hot | FXF.dot });
    } },
  { id: "salut", name: "Salut", bpm: 120, dur: 2.2,
    icon: ["....#.#....", "..#.#.#....", "..#.#.#.#..", "..#.#.#.#..", "..#######..", "..#######..", "#.#######..", "##.######..", ".########..", "..######...", "...####...."],
    // up on his toes, the hand waves from the wrist, the head tilts to the side he waves on
    pose(r, b) { const w = eSin(b, 0.5); r.arm.rotation.z = -2.6 + w * 0.38; r.arm.rotation.x = -0.15; r.torso.rotation.z = -0.08; r.head.rotation.z = -0.22 + w * 0.05; r.head.rotation.x = -0.1; r.rig.position.y = 0.08 * Math.abs(eSin(b)); r.lamp.rotation.z = 0.2; },
    beat(p, n) { if (n < 4) for (const x of [-0.3, 0, 0.3]) emoFx(p, [-0.85 + x, 2.3, 0], [x * 2.5, 0.9, 0], n % 2 ? "#f5d76e" : "#f3f0e7", "#d9b84a", { g: x ? FXG.dot : FXG.star, life: 0.5, drag: 1.5, f: FXF.hot | FXF.dot }); } },
  { id: "hourra", name: "Hourra", bpm: 120, dur: 2.6,
    icon: ["#....#....#", ".#...#...#.", "..#.....#..", ".....#.....", "....###....", "###.###.###", "....###....", ".....#.....", "..#.....#..", ".#...#...#.", "#....#....#"],
    // two jumps, both arms thrown up, the head back, the knees tucked in the air
    pose(r, b) { const k = Math.abs(eSin(b, 1.25)); r.rig.position.y = k * 0.6; r.rig.scale.y = 1 + 0.08 * k - 0.1 * (1 - k) * Math.abs(Math.cos((b * Math.PI) / 1.25)); r.arm.rotation.z = -2.75 + eSin(b, 0.5) * 0.15; r.lamp.rotation.z = 2.75 + eSin(b, 0.5) * 0.15; r.torso.rotation.x = -0.12 * k; r.head.rotation.x = -0.4 * k; r.l0.rotation.x = 0.55 * k; r.l1.rotation.x = -0.4 * k; },
    // paper in six colours thrown from both hands, it flutters down and lies; stars with it
    beat(p, n) {
      if (n !== 0 && n !== 2) return;
      for (let i = 0; i < 30; i++) emoBit(p, [i % 2 ? 0.5 : -0.5, 2.5, 0], [eR(3.4), 2.4 + Math.random() * 2.6, eR(3.4)], CONFETTI[i % CONFETTI.length], 0.15, 2.4, 5, true);
      for (let i = 0; i < 8; i++) emoFx(p, [0, 2.6, 0], [fxRnd(2.5), 2 + Math.random() * 2, fxRnd(2.5)], "#fff1c9", "#f5d76e", { g: FXG.star, life: 0.7, fall: 4, f: FXF.hot | FXF.dot | FXF.twinkle });
      emoPuff(p, 0, 6, 1.4);
    } },
  { id: "reverence", name: "Révérence", bpm: 120, dur: 2.8,
    icon: ["...........", "...........", ".##........", ".###.......", "..#####....", "...######..", "..##...##..", ".##....##..", "......###..", ".....##.#..", "....##..##."],
    // one leg back, the free arm swept wide, the chest down, the head lower still; he looks up again before he rises
    pose(r, b, t) { const k = eEase(t / 0.6) * eEase((2.7 - t) / 0.6), up = eEase(pK(t, 1.5, 1.9)); r.torso.rotation.x = 1.05 * k; r.head.rotation.x = (0.35 - 0.9 * up) * k; r.arm.rotation.set(-0.9 * k, 0, 0.75 * k - 1.9 * k * (1 - eEase(pK(t, 0.2, 0.7)))); r.lamp.rotation.z = 1.35 * k; r.l0.rotation.x = 0.5 * k; r.l1.rotation.x = -0.12 * k; r.rig.position.y = -0.04 * k; },
    // petals let down over him, a glint when he looks up
    beat(p, n) {
      if (n === 1 || n === 2) for (let i = 0; i < 9; i++) emoBit(p, [eR(1.4), 2.3 + Math.random() * 0.5, eR(1.4)], [eR(0.7), -0.2, eR(0.7)], pick(["#ff9bb3", "#ffc1cf", "#f3f0e7"]), 0.13, 2.2, 1.1, true);
      if (n === 3) emoFx(p, [0, 1.5, 0.9], [0, 0.3, 0], "#fff1c9", "#ff9bb3", { g: FXG.cross, life: 0.4, f: FXF.hot | FXF.dot });
    } },
  { id: "lanterne", name: "Lanterne", bpm: 120, dur: 3.2,
    icon: ["....###....", "...#...#...", "...#...#...", "..#######..", "...#...#...", "...#.#.#...", "...#.#.#...", "...#.#.#...", "...#...#...", "..#######..", "..#######.."],
    // the lantern held up at arm's length, he looks at it; it flares, then settles
    pose(r, b, t) { const k = eEase(t / 0.5), w = Math.sin(t * 2.2); r.lamp.rotation.x = -3 * k; r.lamp.rotation.z = 0.06 * w * k; r.torso.rotation.x = -0.1 * k; r.head.rotation.x = -0.45 * k; r.head.rotation.z = 0.12 * k; r.arm.rotation.z = -0.25 * k; r.rig.position.y = 0.06 * k; r.flare = eEase((t - 0.4) / 0.3) * eEase((3.1 - t) / 1.2); },
    // a ring of warm stars opens from the light, then embers rise from it
    beat(p, n) {
      if (n === 1) for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.28; emoFx(p, [0.45, 2.55, 0], [Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0], i % 2 ? "#ffc46b" : "#fff1c9", "#e8622a", { g: i % 2 ? FXG.dot : FXG.star, life: 0.7, drag: 2.5, f: FXF.hot | FXF.dot }); }
      if (n > 0 && n < 5) for (let i = 0; i < 5; i++) emoFx(p, [0.45 + fxRnd(0.25), 2.55, fxRnd(0.25)], [fxRnd(0.3), 0.5 + Math.random() * 0.6, fxRnd(0.3)], "#ffc46b", "#e8622a", { life: 1.2, f: FXF.twinkle | FXF.steps, tx: FX_TX });
    } },
];
export const emoDef = (id) => EMOTES.find((d) => d.id === id) ?? PREMIUM.find((d) => d.id === id) ?? PREM_RE.find((d) => d.id === id) ?? ZONE_EM.find((d) => d.id === id) ?? MAP_EM.find((d) => d.id === id) ?? ZM_RE.find((d) => d.id === id), eR = (n) => (Math.random() - 0.5) * n;

/* --- the figure's hinges, made the first time he needs them --- */
// The head: the body is one drawn mesh (31-figures.js). Its boxes that stand wholly on or above the neck's line (1.4 m: the head, the hair, a hat) are moved
// to a mesh of their own, hinged at the neck; the rest (the torso and its top, a collar, a scarf that straddles the line) is unchanged. His ghost follows.
const EMO_NECK = 1.4, EMO_NECK_H = [0.1875, 0.125, 0.125]; // the neck's half-sizes, on the grid of 16 a metre
function emoHead(body) {
  const head = new T.Group(); head.position.y = EMO_NECK;
  for (const m of body.children.filter((x) => x.isMesh)) {
    const g = m.geometry, P = g.attributes.position.array, names = Object.keys(g.attributes), lo = {}, hi = {}; for (const k of names) { lo[k] = []; hi[k] = []; }
    // box by box, never face by face: the triangles that share a corner are one box, and a box is the head's when all of it stands on the neck's line.
    // (Face by face, the torso's own top, flat on that line, left with the head: the paving showed between a tilted head and the shoulder.)
    const id = new Map(), par = [], root = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, nT = P.length / 9, of = new Int32Array(nT), low = new Map();
    for (let t = 0; t < nT; t++) { let r0 = -1; for (let k = 0; k < 3; k++) { const o = t * 9 + k * 3, key = P[o].toFixed(4) + "," + P[o + 1].toFixed(4) + "," + P[o + 2].toFixed(4); let c = id.get(key); if (c === undefined) { id.set(key, (c = par.length)); par.push(c); } if (r0 < 0) r0 = root(c); else par[root(c)] = r0; } of[t] = r0; }
    for (let t = 0; t < nT; t++) { const r = (of[t] = root(of[t])); low.set(r, Math.min(low.get(r) ?? 9, P[t * 9 + 1], P[t * 9 + 4], P[t * 9 + 7])); }
    const put = (to, k, v, dy) => { const a = g.attributes[k], n = a.itemSize; for (let c = 0; c < n; c++) to[k].push(a.array[v * n + c] - (dy && k === "position" && c === 1 ? EMO_NECK : 0)); }, skull = [];
    for (let t = 0; t < nT; t++) { const up = low.get(of[t]) >= EMO_NECK - 1e-4; if (up && low.get(of[t]) < EMO_NECK + 1e-4) skull.push(t); for (const k of names) for (let v = t * 3; v < t * 3 + 3; v++) put(up ? hi : lo, k, v, up); }
    // the neck: a block of the head's own colours, from inside the torso up into the head, that stays with the body. A tilted head opens on it, not on the air.
    // 6 by 4 texels wide (inside the torso's 0.7 by 0.4 m and the head's 0.5), 2 texels down and 2 up: its far corner, 0.225 m from the pivot, never leaves the head's 0.25
    if (hi.position.length && skull.length) for (let a = 0; a < 3; a++) for (const sg of [1, -1]) {
      const N = g.attributes.normal?.array, src = skull.find((t) => N && N[t * 9 + a] * sg > 0.9) ?? skull[0], H = EMO_NECK_H, u = (a + 1) % 3, w = (a + 2) % 3, at = (su, sw) => { const p = [0, EMO_NECK, 0]; p[a] += sg * H[a]; p[u] += su * H[u]; p[w] += sw * H[w]; return p; };
      const quad = [at(-1, -1), at(1, -1), at(1, 1), at(-1, -1), at(1, 1), at(-1, 1)]; if (sg < 0) quad.reverse();
      for (const p of quad) for (const k of names) { if (k === "position") lo[k].push(p[0], p[1], p[2]); else if (k === "normal") lo[k].push(a === 0 ? sg : 0, a === 1 ? sg : 0, a === 2 ? sg : 0); else put(lo, k, src * 3, false); } }
    if (!hi.position.length) continue;
    const mk = (src) => { const q = new T.BufferGeometry(); for (const k of names) q.setAttribute(k, new T.Float32BufferAttribute(src[k], g.attributes[k].itemSize)); return q; }, gl = mk(lo), gh = mk(hi);
    const hm = new T.Mesh(gh, m.material); hm.castShadow = m.castShadow; hm.receiveShadow = m.receiveShadow; hm.renderOrder = m.renderOrder; hm.userData.key = m.userData.key; hm.raycast = m.raycast;
    for (const c of m.children) if (c.userData.ghost) { c.geometry = gl; const gc = new T.Mesh(gh, c.material); gc.renderOrder = c.renderOrder; gc.userData.ghost = true; hm.add(gc); }
    m.geometry = gl; g.dispose(); head.add(hm);
  }
  return head;
}
export function emoRig(p) {
  if (p.userData.rig) return p.userData.rig;
  const L = p.userData.limbs, body = p.children[0], rig = new T.Group(), torso = new T.Group(); if (!L) return null;
  // a wardrobe figure comes with its head on a hinge (32-wear-2-figure.js)
  const head = p.userData.head ?? emoHead(body); torso.position.y = 0.7;
  for (const o of [body, head, L[2], L[3]]) { torso.add(o); o.position.y -= 0.7; }
  rig.add(torso, L[0], L[1]); p.add(rig);
  // the pelvis stays with the legs and turns with the torso's twist only (32-wear-2-figure.js)
  if (p.userData.pelvis) rig.add(p.userData.pelvis);
  // the lantern's glow, for those who hold one (giveLantern, 52-villagers.js)
  let halo = null; if (p === player || visitors.includes(p)) { halo = new T.Sprite(new T.SpriteMaterial({ map: haloTex, color: "#ffc46b", transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })); halo.position.y = -1.03; halo.visible = false; halo.raycast = () => { /* the pointer goes through */ }; L[3].add(halo); }
  return (p.userData.rig = { rig, torso, head, arm: L[2], lamp: L[3], l0: L[0], l1: L[1], halo, flare: 0, own: p });
}
export function emoPelvis(r) { const pv = r.own.userData.pelvis; if (pv) pv.rotation.y = r.torso.rotation.y; }
export function emoRest(r) { for (const o of [r.rig, r.torso, r.head, r.arm, r.lamp, r.l0, r.l1]) o.rotation.set(0, 0, 0); emoPelvis(r); r.rig.position.set(0, 0, 0); r.rig.scale.set(1, 1, 1); r.flare = 0; if (r.halo) r.halo.visible = false;
  if (r.warm) { r.halo.material.color.copy(LANT.pale); r.warm = false; } // every pose starts from rest: after the lantern's own, the glow is pale again
}

/* --- what flies: drawn points (85-emotes0-fx.js). EMW.fx keeps one small record per point let go here: { i: its number, die, own, tied, orb } --- */
export let emoV;
// from a place and with a speed of the figure's own space. o: { g: FXG, f: FXF, tx, life, fall, drag, add, delay }
function emoFx(p, at, v, c, c2 = null, o = {}) {
  if (REDUCED || p.position.distanceTo(ear) > 48) return null; // 48: as far as snd() carries
  p.updateWorldMatrix(true, false); const w = p.localToWorld(emoV.set(at[0], at[1], at[2])), a = p.rotation.y, ca = Math.cos(a), sa = Math.sin(a), life = o.life ?? 1;
  const h = { i: fxPut(w.x, w.y, w.z, v[0] * ca + v[2] * sa, v[1], -v[0] * sa + v[2] * ca, pC(c), c2 ? pC(c2) : null, o.tx ?? FX_TX, life, o.fall ?? 0, o.drag ?? 0, o.g ?? FXG.dot, (o.f ?? 0) | FXF.snap, o.add ?? 0, o.delay ?? 0), die: FXP.t + (o.delay ?? 0) + life, own: null };
  EMW.fx.add(h); return h;
}
// dust under a foot: n points, low and wide
export function emoPuff(p, x, n, sp) { if (REDUCED || p.position.distanceTo(ear) > 48) return; p.updateWorldMatrix(true, false); const w = p.localToWorld(emoV.set(x, 0.1, 0)); fxDust(w.x, w.y, w.z, n, sp, pC(EMO_DUST[0]), pC(EMO_DUST[1])); EMW.fx.add({ i: -1, die: FXP.t + 0.8, own: null }); }
// the older call, kept for all that uses it: `at` in his own space, `v` in the world's. A spark is a star or a texel and dies where it meets the ground;
// `flat` is paper: two texels wide, it flutters, drags, and lies where it lands for what is left of its life
export function emoBit(p, at, v, color, size, life, fall, flat = false) {
  if (REDUCED || p.position.distanceTo(ear) > 48) return null;
  p.updateWorldMatrix(true, false); const w = p.localToWorld(emoV.set(at[0], at[1], at[2])), c = pC(color), floor = p.position.y + 0.06, drag = flat ? 1.4 : 0, n = (EMW.seq = (EMW.seq ?? 0) + 1); let t = life;
  if (fall > 0) for (let k = 1; k <= 16; k++) if (fxWhere(w.x, w.y, w.z, v[0], v[1], v[2], fall, drag, (life * k) / 16)[1] < floor) { t = Math.max(0.05, (life * (k - 0.5)) / 16); break; }
  const h = { i: fxPut(w.x, w.y, w.z, v[0], v[1], v[2], c, null, flat ? FX_TX * 2 : FX_TX, t, fall, drag, flat || size < 0.1 || n % 2 ? FXG.dot : FXG.star, FXF.snap | (flat ? FXF.twinkle | FXF.hold : FXF.hot | FXF.dot)), die: FXP.t + t, own: null };
  if (flat && t < life) { const q = fxWhere(w.x, w.y, w.z, v[0], v[1], v[2], fall, drag, t); fxPut(q[0], floor, q[2], 0, 0, 0, c, null, FX_TX * 2, life - t, 0, 0, FXG.dot, FXF.snap | FXF.steps, 0, t); h.die = FXP.t + life; }
  EMW.fx.add(h); return h;
}
function emoFly(dt) { EMW.box.visible = !mapOpen(); fxTick(dt); for (const h of EMW.fx) if (h.die <= FXP.t) EMW.fx.delete(h); }

/* --- playing one --- */
// what stops it, and keeps the wheel shut: a « poste », a teleport, a cutscene (the finales are S.intro too), a bench, the air under your feet
const emoStop = () => !!(S.st || S.tp || S.intro || CINE.cur || SIT.q || !PH.ground);
const emoCan = () => !emoStop() && !S.follow && !mapOpen() && !bookOpen() && $("#veil").style.display !== "flex";
// o: { answer: he answers someone, dur: seconds (a dance has none of its own), to: who he turns to }
export function emoPlay(p, id, o = {}) {
  if (!zmPlay(p, id)) return null;
  const d = emoDef(id), r = d && emoRig(p); if (!r) return null; emoEnd(p);
  const e = { p, d, r, t: 0, s: 0, n: -1, dur: o.dur ?? d.dur ?? Infinity, to: o.to ?? null, answer: !!o.answer, lead: null, held: null, src: null };
  // someone near already dances it: you take his beat, and his music is yours
  if (d.len) for (const x of EMW.on.values()) if (x.d === d && !x.lead && x.p.position.distanceTo(p.position) < EMO_HEAR) { e.lead = x; e.t = x.t; e.n = Math.floor((x.t * d.bpm) / 60) - 1; break; }
  EMW.on.set(p, e);
  if (!d.len && !d.stop) for (const [name, db, wait = 0, rate = 1] of AUDIO.emotes[id]) { const play = () => EMW.on.get(p) === e && snd(name, p.position, gainFor(name, db), rate, "world"); if (wait) after(wait, play); else play(); }
  if (!o.answer) emoAnswers(p, id, o.sure);
  return e;
}
export function emoEnd(p) {
  const e = EMW.on.get(p); if (!e) return; EMW.on.delete(p); premEnd(e); emoRest(e.r); emoHush(e); if (e.held) for (const [m, sp] of e.held) m.speed = sp;
}
// the music of a dance: one loop where its dancer is, by the same law as snd() (distance, side, walls)
function emoHush(e) { if (!e.src) return; const { s, g } = e.src; g.gain.setTargetAtTime(0, AC.currentTime, 0.08); s.stop(AC.currentTime + 0.5); e.src = null; }
function emoMusic(e) {
  if (e.lead && EMW.on.get(e.lead.p) !== e.lead) e.lead = null;
  if (!e.d.len || e.lead) return; const [name, db] = AUDIO.emotes[e.d.id][0]; if (!AC || !BUF[name]) return;
  if (!e.src) {
    const s = AC.createBufferSource(), g = AC.createGain(), lp = AC.createBiquadFilter(), pan = AC.createStereoPanner(); s.buffer = BUF[name]; s.loop = true; s.loopStart = EMO_PAD; s.loopEnd = EMO_PAD + e.d.len;
    lp.type = "lowpass"; g.gain.value = 0; s.connect(lp); lp.connect(pan); pan.connect(g); g.connect(BUS.world); s.start(0, EMO_PAD + (e.t % e.d.len)); e.src = { s, g, lp, pan, at: AC.currentTime - e.t };
  }
  const q = e.p.position, dx = q.x - ear.x, dz = q.z - ear.z, d = Math.hypot(dx, q.y - ear.y, dz), wall = roomAt(q) !== roomAt(ear), now = AC.currentTime;
  e.src.g.gain.setTargetAtTime(d > 48 ? 0 : (gainFor(name, db) * (wall ? 0.5 : 1)) / (1 + (d / 8) ** 2), now, 0.06); e.src.lp.frequency.setTargetAtTime(wall ? 900 : 20000, now, 0.06);
  e.src.pan.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, ((dx * earR.x + dz * earR.z) / (d + 3)) * 1.2)), now, 0.06);
  if (d < EMO_HEAR && !S.mute) MU.duckUntil = Math.max(MU.duckUntil, nowS() + 0.3); // the music bows as under a discovery (AUDIO.music.duck)
}
// one rule: whoever stands or strolls within EMO_HEAR of an emote answers it one time in two. A gesture gets the same gesture (a lantern: a wave, villagers
// have none), a dance is joined for four bars. Those at a table, on a bench or on their way to write somewhere are left alone
export const emoFree = (q) => !!q.userData.limbs && !!q.parent && q.visible && !EMW.on.has(q) && !q.userData.seat && !q.userData.busy && !q.userData.inb;
export function emoAnswers(p, id, sure = false) {
  if (premHold(p, id, sure)) return;
  const d = emoDef(id), back = id === "lanterne" ? "salut" : id, near = (q) => q !== p && emoFree(q) && q.position.distanceTo(p.position) < EMO_HEAR && roomAt(q.position) === roomAt(p.position);
  for (const q of [...visitors, ...walkers.values()]) if (near(q) && (sure || Math.random() < 0.5)) after(sure ? 0 : 0.3 + Math.random() * 0.4, () => { if (near(q) && (!d.len || EMW.on.get(p)?.d === d)) emoPlay(q, back, { answer: true, to: p, dur: d.len ? (16 * 60) / d.bpm : undefined }); });
}
export function emoTick(dt) {
  if (EMW.open && !(EMW.src?.can ?? emoCan)()) emoClose(false);
  if (EMW.on.has(player) && (emoStop() || EMO_WALK.some((k) => S.keys.has(k)))) emoEnd(player);
  for (const [p, e] of [...EMW.on]) {
    e.s += dt; if (!p.parent || e.s >= e.dur) { emoEnd(p); continue; }
    // someone on his way stops for it, then goes on (walk, 55-flows.js)
    if (p !== player) for (const m of movers) if (m.o === p && m.speed) { (e.held ??= []).push([m, m.speed]); m.speed = 0; }
    emoMusic(e); e.t = e.lead ? e.lead.t : e.src && AC.state === "running" ? AC.currentTime - e.src.at : e.t + dt; // the steps follow the music's own clock
    const b = (e.t * e.d.bpm) / 60, k = eEase(e.s / 0.2) * eEase((e.dur - e.s) / 0.25), r = e.r; emoRest(r); e.d.pose(r, b, e.t, e); emoPelvis(r);
    if (k < 1) { for (const o of [r.rig, r.torso, r.head, r.arm, r.lamp, r.l0, r.l1]) o.rotation.set(o.rotation.x * k, o.rotation.y * k, o.rotation.z * k); r.rig.position.y *= k; r.flare *= k; }
    if (e.to?.parent) { const a = Math.atan2(e.to.position.x - p.position.x, e.to.position.z - p.position.z) - p.rotation.y; r.rig.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * k; }
    if (r.halo && r.flare > 0.01) { r.halo.visible = true; r.halo.scale.setScalar(1.2 + 3.4 * r.flare); r.halo.material.opacity = Math.min(1, r.flare * 1.3); }
    if (p === player && r.flare > 0.01) LPOOL[0].intensity = Math.max(LPOOL[0].intensity, HAND.i * (1 + r.flare) * r.flare); // your own lamp, twice as strong at its best
    const n = Math.floor(b); if (n !== e.n) { e.n = n; e.d.beat(p, n, e); }
  }
  emoFly(dt); premTick(dt);
}

/* --- the wheel --- */
// drawn at half size (2 px pixels): 8 slices, white stepped frames, the one you point at in red. The mouse counts from where it was when the wheel
// opened, so its place on the screen does not choose for you; nothing picked while it stays in the middle disc
export const EW = { n: 240, r0: 36, r1: 118 };
export let emoEl;
// the ring alone on the canvas (the icons are with their names, window-looks-late.js); the middle says what letting go will do
export function emoDraw() {
  const L = emoPage(), LK = L.map(emoLocked), acc = emoAcc(), { n, r0, r1 } = EW, N = L.length, seg = (Math.PI * 2) / N, c = emoEl.querySelector("canvas").getContext("2d"), im = c.createImageData(n, n), h = n / 2, dot = (x, y, hex) => { const k = (y * n + x) * 4, v = parseInt(hex.slice(1), 16); im.data[k] = v >> 16; im.data[k + 1] = (v >> 8) & 255; im.data[k + 2] = v & 255; im.data[k + 3] = 255; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x + 0.5 - h, dy = y + 0.5 - h, r = Math.hypot(dx, dy); if (r > r1) continue;
    if (r < r0 - 3) { dot(x, y, r > r0 - 4 ? (EMW.pick < 0 ? acc : "#e9e9ee") : "#0d0d12"); continue; }
    const t = (Math.atan2(dx, -dy) + Math.PI * 2 + seg / 2) % (Math.PI * 2), a = t % seg, i = Math.floor(t / seg), side = r * Math.sin(Math.min(a, seg - a, Math.PI / 2));
    if (r < r0 || side < 1.5) continue; // the gap between two slices
    dot(x, y, r > r1 - 1.2 || r < r0 + 1.2 || side < 2.7 ? (LK[i] && i !== EMW.pick ? "#55555f" : "#e9e9ee") : i === EMW.pick ? (LK[i] ? "#33333b" : acc) : LK[i] ? "#1c1c22" : "#0d0d12");
  }
  if (UI2.wheel) UI2.wheel(c, LK); else c.putImageData(im, 0, 0); // [ui2]
  put(emoEl.querySelector("p"), EMW.src ? EMW.src.says(emoPage()[EMW.pick]) : EMW.pick < 0 ? html`<strong>Annuler</strong>` : LK[EMW.pick] ? html`<small>Bloquée</small><strong>${emoPage()[EMW.pick].name}</strong><small class="pr">${roy(emoShop(emoPage()[EMW.pick].id).price)}<br>à la boutique</small>` : html`<small>Jouer</small><strong>${emoPage()[EMW.pick].name}</strong>`); premDraw();
}
// src: something else than the emotes to choose from, on the same wheel (shop/pet-wheel.js). { of: its name, key: the one held, click: a click chooses,
// can(), pages() as emoPages gives them, page: the one it opens at, locked(it), says(it or undefined): the words in the middle, line(): the help line, pick(it) }
export function emoOpen(src = null) {
  EMW.src = src; if (!emoPages().length) { EMW.src = null; return; } // every emote switched off (admin panel): no wheel
  emoEl.dataset.of = src?.of ?? "emotes"; Object.assign(EMW, { open: true, pick: -1, x: 0, y: 0 }); S.keys.clear(); set_drag(null); cv.style.cursor = "grab"; setHover(null); showTip("");
  emoEl.querySelector("i").style.transform = ""; emoEl.classList.add("on"); document.body.classList.add("emowheel"); premPage(src ? src.page : EMW.used ?? 0); emoDraw(); snd("metalClick", null, 0.3);
}
export function emoClose(play) {
  if (!EMW.open) return; EMW.open = false; emoEl.classList.remove("on"); document.body.classList.remove("emowheel");
  const src = EMW.src, it = play ? emoPage()[EMW.pick] : null, shut = it && emoLocked(it); if (it && !src) EMW.used = EMW.page; EMW.src = null;
  if (shut) snd("metalLatch", null, 0.3); else if (it) { if (src) src.pick(it); else emoPlay(player, it.id); }
}
// chosen while the wheel stays up: a locked one leaves it there, its price in the middle
function emoChoose() { if (EMW.pick >= 0 && emoLocked(emoPage()[EMW.pick])) { emoDraw(); snd("metalLatch", null, 0.3); } else emoClose(true); }
function emoAim(dx, dy) {
  const max = EW.r1 * 2, l0 = Math.hypot((EMW.x += dx), (EMW.y += dy)); if (l0 > max) { EMW.x *= max / l0; EMW.y *= max / l0; }
  const l = Math.min(l0, max), was = EMW.pick; EMW.pick = l < EW.r0 * 2 ? -1 : Math.round((Math.atan2(EMW.x, -EMW.y) / (Math.PI * 2)) * emoPage().length + emoPage().length) % emoPage().length;
  emoEl.querySelector("i").style.transform = `translate(${Math.round(EMW.x / 2) * 2}px,${Math.round(EMW.y / 2) * 2}px)`; if (EMW.pick !== was) { emoDraw(); snd("known_tick", null, 0.25); }
}
// the keys (called first by the game's own listeners, 65-views.js): true = the wheel took it. The digits by their place: on a French keyboard they need no shift
export function emoKey(e, k) {
  if (!EMW.open) { if (k !== EMO_KEY || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !emoCan()) return false; emoOpen(); return true; }
  const n = /^(?:Digit|Numpad)([1-8])$/.exec(e.code ?? ""); if (n) { if (n[1] <= emoPage().length) { EMW.pick = n[1] - 1; emoChoose(); } } else if (k === "enter" && EMW.src?.click) emoChoose(); else if (k === "escape") emoClose(false); else if (k === "a" || k === "e" || k === "tab") premFlip(k === "a" || e.shiftKey ? -1 : 1);
  if (k === "tab") e.preventDefault(); return true;
}
export function emoKeyUp(k) { if (k === (EMW.src?.key ?? EMO_KEY)) emoClose(true); }
// the line at the bottom, and the list in Options
export const emoLine = () => (EMW.open && EMW.src ? EMW.src.line() : EMW.open ? html`<kbd>Souris</kbd> ou <kbd>1</kbd>${emoPage().length > 1 ? html` à <kbd>${emoPage().length}</kbd>` : ""} choisir${emoPages().length > 1 ? html` <kbd>A</kbd> <kbd>E</kbd> ou <kbd>Molette</kbd> changer de page` : ""} <kbd>Échap</kbd> annuler` : zmLine() ? zmLine() : EMW.on.has(player) && !S.follow ? html`<kbd>ZQSD</kbd> arrêter <kbd>B</kbd> une autre émote` : null);
export const emoOpts = () => html`<h3>Émotes</h3><div class="emol"><span><kbd>B</kbd>maintenu, puis</span>${EMOTES.filter((d) => pnOn("emote", d.id)).map((d, i) => html`<span><kbd>${i + 1}</kbd>${d.name}</span>`)}</div>${premOpts()}`;
export function emoBeside() { visitors.forEach((v, i) => { const at = player.position.clone().add(V(i ? 2.3 : -2.3, 0, i ? -0.6 : 0.4)); v.position.copy(at); for (const m of movers) if (m.o === v && m.curve) { m.curve = new T.CatmullRomCurve3([at, m.curve.getPointAt(1)]); m.len = m.curve.getLength(); m.s = 0; } }); }

export function init() {
 // m: where snd() has lost half of a sound. Nearer than that you are « with » someone: he may answer, two same dances share one beat
EMW = { on: new Map(), open: false, page: 0, pick: -1, x: 0, y: 0, fx: new Set(), box: add(new T.Group()) };

/* --- what flies: drawn points (85-emotes0-fx.js). EMW.fx keeps one small record per point let go here: { i: its number, die, own, tied, orb } --- */
emoV = new T.Vector3();
emoEl = document.createElement("div"); emoEl.id = "emow";
put(emoEl, html`<div class="in"><canvas width="${EW.n}" height="${EW.n}"></canvas>${EMOTES.map((d, i) => { const a = (i * Math.PI) / 4, R_ = EW.r0 + (EW.r1 - EW.r0) * 0.55; return html`<b data-css="left:${Math.round((EW.n / 2 + Math.sin(a) * R_) * 2)}px;top:${Math.round((EW.n / 2 - Math.cos(a) * R_ + 3) * 2)}px"><kbd>${i + 1}</kbd><br>${d.name}</b>`; })}<p>Annuler</p><i></i></div>`);
document.body.append(emoEl);
onRelease(() => emoClose(false));
// while it is open the mouse belongs to it: nothing reaches the world, the camera or the buttons
for (const type of ["pointermove", "pointerdown", "pointerup", "click", "dblclick", "wheel", "contextmenu"]) addEventListener(type, (e) => { if (!EMW.open) return; e.stopImmediatePropagation(); if (type !== "pointermove") e.preventDefault(); else emoAim(e.movementX ?? 0, e.movementY ?? 0); if (type === "wheel") premFlip(e.deltaY < 0 ? -1 : 1, true); if (type === "click" && EMW.src?.click) emoChoose(); }, { capture: true, passive: false });

/* --- test hooks ---
   emote=ID: you play it, Zoé and Tom are brought beside you and answer. emote=ID&who=Name: that player or stroller plays it. emowheel[=N]: the wheel open, on slice N
   emotetest: 97-emotetest.js */
after(0.4, () => {
  const w = HASH.includes("emowheel"), id = hv("emote"), who = hv("who"); if (w) { emoOpen(); const n = +(hv("emowheel") ?? 0); if (n) { const a = ((n - 1) * Math.PI * 2) / emoPage().length; emoAim(Math.sin(a) * 160, -Math.cos(a) * 160); } }
  if (!emoDef(id)) return;
  if (who) { const p = visitors.find((v) => v.userData.name === who) ?? walkers.get(who); document.body.dataset.emote = p && emoFree(p) && emoPlay(p, id, { sure: true }) ? `${who} ${id}` : `${who} : pas libre`; return; }
  emoBeside(); emoPlay(player, id, { sure: true });
});
}
