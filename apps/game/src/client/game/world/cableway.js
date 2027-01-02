import * as T from "three";
import { REDUCED } from "../engine/boot.js";
import { S, Vox, cam, h2, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { MH, bush, mIdx, pine } from "./land.js";
import { L_ } from "./lights.js";
import { bay, bloom, boards, fillHollows, hud, keep, kept, lamp, lantern, light, mix, nearWay, outing, painted, raise, rope, seat, sign, soft, tone, tuft, wall, way } from "./outings.js";
import { Glow, Lit, PICTURES, SHAPES, ceremony, playing, smooth, spray } from "./outings-finish.js";
import { play } from "./outings-sounds.js";
import { CAB, LAMPS, LOOP, PULLS, ROUND, STATIONS, STRETCH, STUCK, Z, at, long, loop, pace, pull } from "./cableway-plan.js";
import { aloft, tipBox } from "./surroundings.js";

/* ---------- the abandoned cable car (a trial: trial/trials/telepherique.ts) ----------
   A valley of the south-east. One repairs the line from the bottom up: a cabin stuck in the air (a crank), one that has lost its counterweight (three stones),
   one without current (three levers). On the shelf at the top, the big lever: the whole line lights up and runs again, and goes on running. */
const WAY = [[91, 124], [100, 130], [108, 140], [113, 150], [115.6, 156]], BOX = [90, 112, 262, 200];
const { A, B, C, D } = STATIONS, BAG = new T.Vector3(174.6, 0, 156.2);
const rock = (x, z) => (z > Z - 4 && z < Z + 4 ? (x > B[0] && x < B[1] ? B[2] : x > C[0] && x < C[1] ? C[2] : 0) : 0), shelf = (x, z) => x > D[0] && x < D[1] && z > 156 && z < 180;
const dug = bay([104, 144, 222, 186], (x, z) => (x > 108 && x < 220 && z > 148 && z < 184) || nearWay(WAY, 7)(x, z));
const L = outing({
  id: "telepherique", name: "Le vieux téléphérique", at: [117, 164], r: 24, box: BOX, flat: [[98, 128, 222, 188]], seen: 190,
  taken: (x, z) => dug.taken(x, z) || shelf(x, z) || rock(x, z) > 0, felled: (x, z) => dug.taken(x, z) || nearWay(WAY, 3)(x, z) || (x > 104 && x < 220 && z > 146 && z < 186),
  carve() {
    dug.carve(); const all = new Map(); // then two needles of rock left standing, and the shelf, with the mountain going on above it
    for (let x = 90; x < 262; x += 4) for (let z = 134; z < 246; z += 4) { const k = mIdx(x, z), h = rock(x, z); if (k < 0) continue; if (h) MH[k] = h; else if (shelf(x, z)) MH[k] = D[2]; else if (MH[k] && x > D[1] && x < 250 && z > 150 && z < 186) MH[k] = Math.max(MH[k], 40); all.set(k, [x, z]); }
    // and beside it, eight metres over its rails: nobody jumps from the shelf to ledges without a way back
    for (const [k, [x, z]] of all) if (!shelf(x, z) && MH[k] && shelf(x, Math.min(178, Math.max(158, z))) && z > 146 && z < 190) MH[k] = Math.max(MH[k], D[2] + 8);
    fillHollows(all, (x, z) => shelf(x, z) || rock(x, z) > 0);
  },
  under: (p) => (p.y > 1 && p.x > 112 && p.x < 237 && Math.abs(p.z - Z) < 12 && !(p.x > D[0] + 9) ? "wood" : null),
});
/** What there is to find here, in the shape of SECRETS. */
export const MAIL = { name: "Le sac du facteur", at: BAG, r: 2.4, text: () => "Un sac de lettres jamais arrivées. La dernière dit seulement : « Je monte te voir dimanche. »" };
const PLANK = ["#8a6a4a", "#7a5c40", "#94734f", "#6f5339"], STEEL = ["#4a5260", "#566070", "#3f4652"], RED = ["#b8413a", "#a63a34", "#c24a40"], CREAM = ["#e8dcc0", "#ddd0b2"], GOLD = "#ffc46b", WARM = "#ffd98a";

const BULBS = 46, bulbAt = (i) => LOOP.x1 - ((LOOP.x1 - LOOP.x0) * i) / BULBS, hung = []; // the bulbs of the ropes, from the top down: [x, y, z, size]
export function* init() {
  yield* raise(L, function* (v, far, near) {
    valley(v); yield; stationA(v, far, near); yield; stationB(v, far, near); yield; stationC(v, far, near); yield; stationD(v, far, near); yield; wrecked(v, near); yield; masts(v); yield;
    way(v, WAY, 1.3); yield; for (const [x, z] of [[93.4, 128.4], [103, 130.4], [106.6, 142], [117.4, 149.4]]) lamp(L, v, x, z);
  });
  sign(L, 88.6, 126.6, "Le téléphérique", [100, 130]); yield; cabins(); yield; wheels(); yield; loopCabins(); yield; glasses(); yield; lights = new Glow(260, L.root); yield; levers(); yield;
  const k = kept("cable"); done = k.done === true; fixed = done ? 3 : Math.min(3, k.fixed ?? 0); if (fixed > 0) cabs[0].u = 0; if (fixed > 1) cabs[1].u = 0; if (fixed > 2) lamps = [true, true, true]; alive = done ? 1 : 0;
  camVolume({ name: "cable", in: () => riding !== null, dist: 12, pitch: [0.02, 0.6] });
  L.offer = offer; L.note = note; L.step = step;
}

/* --- the valley --- */
function valley(v) {
  natOn("rock"); for (const [x, z, s] of [[133, 152.6, 1.9], [135.2, 154, 1.1], [143.6, 180.4, 2.3], [146, 181.6, 1.3], [163.6, 180.6, 1.5], [180.6, 151.4, 2.5], [183.4, 152.6, 1.4], [205, 179.8, 2.2], [208, 178.4, 1.2], [212.8, 152.8, 1.7], [126.4, 181.4, 1.5], [168.6, 161.4, 0.8], [178.2, 177.4, 1]]) for (const [q, h, o] of [[1, 0.62, 0], [0.72, 0.9, 0.12], [0.42, 1.06, -0.1]]) v.box(x - (s * q) / 2 + o, 0, z - (s * q) / 2 - o, s * q, s * h, s * q, tone(mix(["#767a80", "#686c74", "#83868b"], x, z), q, x, 0.08)); natOff();
  for (const [x, z, n] of [[124, 151.6, 3], [129.6, 180, 5], [140.4, 150.8, 2], [150.6, 180.4, 4], [156.6, 151, 6], [171, 181, 3], [189.2, 180.8, 2], [193.6, 151.6, 5], [200.4, 153.4, 7], [214.4, 180.6, 4], [215.6, 158, 3], [134.6, 176.8, 8]]) { pine(x, z, () => 0.8 + h2(n, x) * 0.5, v, ["#1f6a45", "#1a5a3a"]); solid(x - 0.3, 0, z - 0.3, 0.6, 3, 0.6); }
  for (const [x, z, s] of [[128.6, 158, 0.8], [145, 156, 0.9], [166.4, 173.8, 0.8], [203, 163, 1], [211, 172.4, 0.8], [184, 161, 0.7]]) bush(x, z, s, v);
  // flowers by the handful, one kind to a patch
  for (let i = 0; i < 84; i++) { const x = 110 + h2(i, 1) * 108, z = 150 + h2(i, 2) * 32; if ((x < 123 && z > 154 && z < 174) || TOWERS.some(([a, b]) => Math.hypot(x - a, z - b) < 2.4)) continue; for (let k = 0; k < 6; k++) { const a = x + (h2(i, k + 5) - 0.5) * 2.6, b = z + (h2(k, i + 5) - 0.5) * 2.6; if (rock(a, b) || rock(a + 0.4, b + 0.4) || rock(a - 0.4, b - 0.4)) continue; if (k > 4) tuft(L, a, b); else bloom(L, a, b, ["cream", "violet", "white", "blue", "gold"][i % 5]); } }
}

/* --- what the stations are made of --- */
// a gantry over a platform's edge: two posts, a beam, the wheels the rope runs on
function gantry(v, x, y, top) { surfAs(v, "metal", () => { for (const s of [-1, 1]) { v.box(x - 0.2, y, Z + s * 2.5 - 0.2, 0.4, top - y + 0.4, 0.4, STEEL[0]).box(x - 0.34, y, Z + s * 2.5 - 0.34, 0.68, 0.3, 0.68, STEEL[2]); for (let k = 0; k < 3; k++) v.box(x - 0.13, top - 0.3 - k * 0.3, Z + s * (2.2 - k * 0.32) - 0.13, 0.26, 0.32, 0.34, STEEL[1]); } v.box(x - 0.24, top + 0.4, Z - 2.9, 0.48, 0.42, 5.8, RED[0]); }); surfAs(v, "metal", () => { for (const s of [-0.45, 0.2]) v.box(x + s, top - 0.02, Z - 0.1, 0.26, 0.26, 0.2, "#c9a24a"); v.box(x - 0.2, top + 0.1, Z - 0.1, 0.42, 0.34, 0.2, STEEL[2]); }); }
// posts and a hand-rail along an edge: [x0, z0] to [x1, z1], straight
function rail(v, near, y, [x0, z0], [x1, z1]) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 1.6)), ax = x1 !== x0; surfAs(v, "wood", () => { for (let i = 0; i <= n; i++) v.box(x0 + ((x1 - x0) * i) / n - 0.08, y, z0 + ((z1 - z0) * i) / n - 0.08, 0.16, 1.05, 0.16, PLANK[3]); for (const h of [0.5, 0.95]) near.box(Math.min(x0, x1) - (ax ? 0 : 0.05), y + h, Math.min(z0, z1) - (ax ? 0.05 : 0), ax ? l : 0.1, 0.1, ax ? 0.1 : l, PLANK[h > 0.6 ? 0 : 1]); }); solid(Math.min(x0, x1) - 0.08, y, Math.min(z0, z1) - 0.08, ax ? l + 0.16 : 0.16, 1.05, ax ? 0.16 : l + 0.16); }
// a pitched roof over [x0, x1] × [z0, z1], its ridge along z, in rows of shingles
function pitched(v, x0, x1, z0, z1, y, rise, cols) { const n = Math.ceil((x1 - x0) / 2 / 0.5), h = rise / n; surfAs(v, "roof", () => { for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) / 2 / n) * i, b = x1 - ((x1 - x0) / 2 / n) * i; v.box(a, y + i * h, z0, b - a, h + 0.02, z1 - z0, tone(mix(cols, i, x0), i, z0, 0.08)); } }); }
function board(v, x, y, z, text, w = 2.6) { surfAs(v, "wood", () => v.box(x - w / 2 - 0.1, y - 0.1, z - 0.06, w + 0.2, 0.74, 0.1, "#3a2a18")); const m = painted(text, w, 0.54, { bg: "#7a2420", ink: "#f6e9c8" }); m.position.set(x, y + 0.27, z + 0.05); L.near.add(m); }
const ropeY = (i, x) => { const s = STRETCH[i]; return s.a[1] + CAB.h + 1.9 + ((s.b[1] - s.a[1]) * (x - s.a[0])) / (s.b[0] - s.a[0]); };
function line(i) { const s = STRETCH[i], x0 = s.a[0] - CAB.off - 0.1, x1 = s.b[0] + CAB.off + 0.1; rope(L, [x0, ropeY(i, x0), Z], [x1, ropeY(i, x1), Z], { w: 0.1, col: "#5d6470" }); }

function stationA(v, far, near) {
  const [x0, x1, y] = A; wall(v, x0, 0, Z - 4, x1 - x0, y - 0.3, 8, "#9a948a"); boards(v, [x0 - 0.15, y - 0.3, Z - 4.15, x1 - x0 + 0.3, 0.3, 8.3], 0, 0.5, PLANK, 3);
  for (let i = 0; i < 10; i++) { const h = (i + 1) * 0.32; surfAs(v, "stone", () => v.box(114.2, 0, 159.5 + i * 0.45, 3, h, 0.46, tone("#a39d92", i, 2, 0.06))); solid(114.2, 0, 159.5 + i * 0.45, 3, h, 4.51 - i * 0.45); }
  rail(v, near, y, [x0, Z - 4], [114.1, Z - 4]); rail(v, near, y, [117.3, Z - 4], [x1, Z - 4]); rail(v, near, y, [x0, Z - 4], [x0, Z + 4]); rail(v, near, y, [x0, Z + 4], [x1, Z + 4]); rail(v, near, y, [x1, Z - 4], [x1, Z - 2.75]); rail(v, near, y, [x1, Z + 2.75], [x1, Z + 4]);
  // the hall of the wheel: open on the line, its roof patched
  for (const [x, z] of [[x0 + 0.5, Z - 3.4], [x0 + 0.5, Z + 3.4], [118.2, Z - 3.4], [118.2, Z + 3.4]]) { surfAs(v, "wood", () => v.box(x - 0.17, y, z - 0.17, 0.34, 3.7, 0.34, "#5a4232")); solid(x - 0.17, y, z - 0.17, 0.34, 3.7, 0.34); } surfAs(v, "wood", () => { for (const z of [Z - 3.4, Z + 3.4]) v.box(x0 + 0.1, y + 3.7, z - 0.16, 5.6, 0.3, 0.32, "#4f3a2a"); });
  pitched(v, x0 - 0.3, 119, Z - 4.3, Z + 4.3, y + 4, 1.7, RED); gantry(v, x1 - 0.3, y, ropeY(0, x1 - 0.3)); line(0); board(v, 115.7, y + 3.05, Z - 4.4, "En panne", 2.2); near.box(114.8, y + 3.66, Z - 4.48, 0.06, 0.45, 0.2, STEEL[2]).box(116.6, y + 3.66, Z - 4.48, 0.06, 0.45, 0.2, STEEL[2]);
  // the crank: a drum of rope, its handle turns (step)
  surfAs(v, "wood", () => v.box(118.7, y, Z + 2.2, 1.5, 0.2, 1.4, PLANK[3]).box(118.8, y + 0.2, Z + 2.3, 0.2, 1, 1.2, "#5a4232").box(119.9, y + 0.2, Z + 2.3, 0.2, 1, 1.2, "#5a4232")); surfAs(v, "metal", () => v.box(119, y + 0.55, Z + 2.5, 0.9, 0.8, 0.8, "#b8a070").box(119, y + 0.65, Z + 2.4, 0.9, 0.6, 1, "#a89060")); solid(118.7, y, Z + 2.2, 1.5, 1.35, 1.4);
  lantern(L, far, near, 116, y + 2.3, Z, { top: y + 4, i: 20, d: 11, on: "lamp" }); seatAt(v, 113.9, y, Z + 1.6, Math.PI / 2);
  surfAs(v, "wood", () => v.box(113.3, y, Z - 2.6, 0.9, 0.7, 0.9, "#8a6a4a").box(113.4, y + 0.7, Z - 2.5, 0.6, 0.5, 0.6, "#7a5c40"));
}
function seatAt(v, x, y, z, yaw) { const along = Math.abs(Math.sin(yaw)) > 0.5, w = along ? 0.5 : 1.8, d = along ? 1.8 : 0.5; surfAs(v, "wood", () => v.box(x - w / 2, y + 0.38, z - d / 2, w, 0.1, d, PLANK[0]).box(x - w / 2 + 0.06, y, z - d / 2 + 0.06, w - 0.12, 0.38, d - 0.12, PLANK[3])); seat(x, y + 0.48, z, yaw, 1.8); }
const STONES = [[154, 170.6], [158.4, 171], [158.7, 165]], BASKET = [155.2, 165.3]; let stones = [], held = -1, inside = 0, basket = null;
function stationB(v, far, near) {
  const [x0, x1, y] = B; boards(v, [x0, y, Z - 2.2, x1 - x0, 0.12, 4.4], 0, 0.5, PLANK, 11); gantry(v, x0 + 0.3, y, ropeY(0, x0 + 0.3)); gantry(v, x1 - 0.3, y, ropeY(1, x1 - 0.3)); line(1);
  for (const x of [x0 + 0.1, x1 - 0.1]) { rail(v, near, y, [x, Z - 3.9], [x, Z - 2.75]); rail(v, near, y, [x, Z + 2.75], [x, Z + 3.9]); } rail(v, near, y, [x0 + 0.1, Z - 3.9], [x1 - 0.1, Z - 3.9]); rail(v, near, y, [x0 + 0.1, Z + 3.9], [x1 - 0.1, Z + 3.9]);
  // the scale: a beam on two posts, a basket that hangs at one end
  surfAs(v, "wood", () => { for (const s of [-1, 1]) v.box(BASKET[0] + s * 0.95 - 0.1, y, BASKET[1] - 0.1, 0.2, 3.1, 0.2, "#5a4232"); v.box(BASKET[0] - 1.3, y + 3, BASKET[1] - 0.13, 2.6, 0.26, 0.26, "#6b4a30"); }); for (const s of [-1, 1]) solid(BASKET[0] + s * 0.95 - 0.1, y, BASKET[1] - 0.1, 0.2, 3.1, 0.2);
  lantern(L, far, near, 156, y + 2.2, Z + 3.3, { top: y + 3, i: 20, d: 11, on: "lamp" }); surfAs(v, "wood", () => v.box(155.9, y, Z + 3.5, 0.2, 3.1, 0.2, "#5a4232").box(155.9, y + 3, Z + 3.2, 0.2, 0.16, 0.5, "#5a4232")); solid(155.9, y, Z + 3.5, 0.2, 3, 0.2);
  for (const [i, [x, z]] of STONES.entries()) { const g = new T.Group(), q = new Vox(); natOn("rock"); q.box(-0.3, 0, -0.27, 0.6, 0.42, 0.54, "#8d9097").box(-0.22, 0.4, -0.2, 0.42, 0.12, 0.38, "#9b9ea4").box(-0.36, 0.08, -0.16, 0.72, 0.24, 0.34, "#7e8188"); natOff(); g.add(q.build()); g.position.set(x, y, z); g.rotation.y = i * 1.3; L.root.add(g); stones.push({ g, home: [x, y, z], in: false }); }
  const g = new T.Group(), q = new Vox(); surfAs(q, "wood", () => { q.box(-0.6, 0, -0.6, 1.2, 0.1, 1.2, PLANK[3]); for (const s of [-1, 1]) q.box(-0.6, 0.1, s * 0.56 - 0.04, 1.2, 0.42, 0.08, PLANK[0]).box(s * 0.56 - 0.04, 0.1, -0.6, 0.08, 0.42, 1.2, PLANK[2]); for (const [a, b] of [[-0.55, -0.55], [0.5, -0.55], [-0.55, 0.5], [0.5, 0.5]]) q.box(a, 0.5, b, 0.05, 1.3, 0.05, "#b8a070"); q.box(-0.58, 1.78, -0.58, 1.16, 0.08, 1.16, PLANK[3]).box(-0.03, 1.84, -0.03, 0.06, 2.2, 0.06, "#b8a070"); }); g.add(q.build()); g.position.set(BASKET[0], y + 1.05, BASKET[1]); L.root.add(g); basket = g; solid(BASKET[0] - 0.62, y, BASKET[1] - 0.62, 1.24, 1.6, 1.24);
}
/* --- the third: a small cabin of boards, three levers, three lamps --- */
const LEV = [[190.3, 164.9], [191.9, 164.9], [193.5, 164.9]]; let lamps = [...LAMPS], arms = [], alive = 0;
function stationC(v, far, near) {
  const [x0, x1, y] = C; boards(v, [x0, y, Z - 2.2, x1 - x0, 0.12, 4.4], 0, 0.5, PLANK, 21); gantry(v, x0 + 0.3, y, ropeY(1, x0 + 0.3)); gantry(v, x1 - 0.3, y, ropeY(2, x1 - 0.3)); line(2);
  for (const x of [x0 + 0.1, x1 - 0.1]) { rail(v, near, y, [x, Z - 3.9], [x, Z - 2.75]); rail(v, near, y, [x, Z + 2.75], [x, Z + 3.9]); } rail(v, near, y, [x0 + 0.1, Z + 3.9], [x1 - 0.1, Z + 3.9]);
  boards(v, [x0 + 0.6, y, Z - 3.95, x1 - x0 - 1.2, 2.5, 0.2], 0, 0.42, ["#a8743c", "#9a6a36", "#b58044"], 5); solid(x0 + 0.1, y, Z - 3.95, x1 - x0 - 0.2, 2.5, 0.2); surfAs(v, "roof", () => v.box(x0 + 0.3, y + 2.5, Z - 4, x1 - x0 - 0.6, 0.14, 1.9, RED[1]).box(x0 + 0.3, y + 2.62, Z - 4, x1 - x0 - 0.6, 0.12, 1.3, RED[0]));
  for (const x of [x0 + 0.5, x1 - 0.7]) { surfAs(v, "wood", () => v.box(x, y, Z - 2.5, 0.2, 2.5, 0.2, "#5a4232")); solid(x, y, Z - 2.5, 0.2, 2.5, 0.2); }
  LEV.forEach(([x, z]) => { surfAs(v, "metal", () => v.box(x - 0.34, y, z - 0.5, 0.68, 0.75, 0.6, STEEL[0]).box(x - 0.38, y + 0.72, z - 0.54, 0.76, 0.1, 0.68, STEEL[1]).box(x - 0.2, y + 1.7, z - 0.66, 0.4, 0.42, 0.14, "#2b2b35")); solid(x - 0.38, y, z - 0.54, 0.76, 0.82, 0.68); near.box(x - 0.05, y + 0.84, z - 0.62, 0.1, 0.86, 0.06, "#c9a24a"); });
  lantern(L, far, near, x1 - 0.9, y + 1.7, Z + 3.2, { i: 20, d: 11, on: "lamp" }); surfAs(v, "wood", () => v.box(x1 - 1.05, y, Z + 3.05, 0.3, 1.7, 0.3, "#5a4232")); solid(x1 - 1.05, y, Z + 3.05, 0.3, 1.7, 0.3);
}
/* --- the shelf: the big wheel's house, the lever, a terrace on the valley --- */
const LEVER = [225.2, 163.4]; let big = null;
function stationD(v, far, near) {
  const [x0, , y] = D; boards(v, [x0, y, Z - 4, 9, 0.12, 8], 0, 0.5, PLANK, 31); gantry(v, x0 + 0.3, y, ropeY(2, x0 + 0.3));
  for (const [a, b] of [[156.1, Z - 2.75], [Z + 2.75, 179.9]]) rail(v, near, y, [x0 + 0.1, a], [x0 + 0.1, b]); rail(v, near, y, [x0 + 0.1, 156.1], [235.9, 156.1]); rail(v, near, y, [x0 + 0.1, 179.9], [235.9, 179.9]);
  // the house
  wall(v, 229.6, y, 171.2, 6, 3.2, 6.6, "#a39d92"); surfAs(v, "wood", () => { v.box(229.5, y, 173.4, 0.14, 2.2, 1.3, "#6b3a24").box(229.48, y + 1.1, 174.4, 0.06, 0.12, 0.12, "#d9b84a"); for (const z of [171.9, 175.7]) { v.box(229.5, y + 1, z, 0.14, 1.1, 1, "#4f3a2a"); far.box(229.44, y + 1.08, z + 0.08, 0.08, 0.94, 0.84, "#ffd98a", "lamp"); v.box(229.4, y + 1.08, z + 0.46, 0.06, 0.94, 0.07, "#4f3a2a").box(229.4, y + 1.52, z + 0.08, 0.06, 0.07, 0.84, "#4f3a2a").box(229.36, y + 0.86, z - 0.08, 0.24, 0.14, 1.16, "#6b4a30"); } }); pitched(v, 229, 236.2, 170.7, 178.3, y + 3.2, 2.3, RED); v.box(234, y + 4, 176, 0.8, 2.6, 0.8, "#8d867a");
  for (let i = 0; i < 7; i++) surfAs(v, "wood", () => v.box(229.1, y + 0.1 + (i >> 2) * 0.32, 176.4 + (i % 4) * 0.34, 0.5, 0.3, 0.3, tone("#8a6a4a", i, 4)));
  // the lever's stand
  surfAs(v, "metal", () => v.box(LEVER[0] - 0.6, y, LEVER[1] - 0.5, 1.2, 0.62, 1, STEEL[2]).box(LEVER[0] - 0.48, y + 0.6, LEVER[1] - 0.4, 0.96, 0.4, 0.8, STEEL[0]).box(LEVER[0] - 0.3, y + 1, LEVER[1] - 0.35, 0.14, 0.34, 0.7, "#c9a24a").box(LEVER[0] + 0.16, y + 1, LEVER[1] - 0.35, 0.14, 0.34, 0.7, "#c9a24a")); solid(LEVER[0] - 0.6, y, LEVER[1] - 0.5, 1.2, 1.35, 1);
  const g = new T.Group(), q = new Vox(); surfAs(q, "metal", () => q.box(-0.09, 0, -0.09, 0.18, 1.5, 0.18, STEEL[1])); q.box(-0.16, 1.4, -0.16, 0.32, 0.42, 0.32, RED[0]); g.add(q.build()); g.position.set(LEVER[0], y + 1.05, LEVER[1]); L.root.add(g); big = g;
  lantern(L, far, near, 222.4, y + 1.6, 158.4, { i: 22, d: 12, on: "lamp" }); surfAs(v, "wood", () => v.box(222.28, y, 158.28, 0.26, 1.6, 0.26, "#5a4232")); solid(222.28, y, 158.28, 0.26, 1.6, 0.26); seatAt(v, 222.6, y, 161.2, -Math.PI / 2); seatAt(v, 222.6, y, 176, -Math.PI / 2);
  for (let i = 0; i < 44; i++) { const a = 229.4 + h2(i, 31) * 5.6, b = 157 + h2(i, 32) * 5.6; if (i % 3) bloom(L, a, b, ["blue", "white", "violet"][Math.floor(b / 1.9) % 3], y); else tuft(L, a, b, y); } tipBox(LEVER[0] - 0.6, y, LEVER[1] - 0.5, 1.2, 2.4, 1, () => fiche("Le grand levier", "Il met toute la ligne en marche, d'un seul coup."));
}
/* --- over it all, the towers of the small cabins: lattices, an arm across, a wheel at each end of the line --- */
const loopY = (x) => LOOP.y0 + ((LOOP.y1 - LOOP.y0) * (x - LOOP.x0)) / (LOOP.x1 - LOOP.x0), TOWERS = [[123.6, 176.4, 0], [156, 176.4, 0], [192, 176.4, 0]];
function masts(v) {
  const caps = new Vox();
  for (let i = 1; i < BULBS; i++) for (const s of [-1, 1]) { const x = bulbAt(i), y = loopY(x), z = Z + s * LOOP.r, big = TOWERS.some(([a]) => Math.abs(a - x) < 1.26); hung.push([x, y - (big ? 0.72 : 0.46), z, big ? 0.72 : 0.42]); caps.box(x - 0.07, y - 0.1, z - 0.07, 0.14, 0.14, 0.14, STEEL[2]).box(x - (big ? 0.11 : 0.07), y - (big ? 0.4 : 0.26), z - (big ? 0.11 : 0.07), big ? 0.22 : 0.14, big ? 0.34 : 0.18, big ? 0.22 : 0.14, "#b8893e"); }
  const high = caps.build(false); L.near.add(high); aloft.push(high);
  for (const s of [-1, 1]) rope(L, [LOOP.x0, LOOP.y0, Z + s * LOOP.r], [LOOP.x1, LOOP.y1, Z + s * LOOP.r], { w: 0.09, col: "#5d6470" });
  for (const [x, z, y] of TOWERS) { const top = loopY(x) + 0.4, n = Math.ceil((top - y) / 2); surfAs(v, "metal", () => { for (const [a, b] of [[-0.7, -0.7], [0.5, -0.7], [-0.7, 0.5], [0.5, 0.5]]) for (let k = 0; k < n; k++) v.box(x + a, y + k * 2, z + b, 0.2, Math.min(2, top - y - k * 2) + 0.02, 0.2, tone(STEEL[0], k, x, 0.06)); for (let k = 1; k < n; k++) v.box(x - 0.7, y + k * 2, z - 0.7, 1.4, 0.14, 0.12, STEEL[1]).box(x - 0.7, y + k * 2, z + 0.58, 1.4, 0.14, 0.12, STEEL[1]).box(x - 0.7, y + k * 2, z - 0.7, 0.12, 0.14, 1.4, STEEL[1]).box(x + 0.58, y + k * 2, z - 0.7, 0.12, 0.14, 1.4, STEEL[1]); v.box(x - 0.3, top, Z - LOOP.r - 0.6, 0.6, 0.4, 2 * LOOP.r + 5, RED[0]).box(x - 1, y, z - 1, 2, 0.5, 2, "#8d867a"); for (const s of [-1, 1]) v.box(x - 0.5, top - 0.38, Z + s * LOOP.r - 0.12, 1, 0.4, 0.24, "#c9a24a"); }); solid(x - 0.75, y, z - 0.75, 1.5, top - y, 1.5); light(L, x, loopY(x) - 1.4, Z + 2, 30, 18, WARM, () => alive * L_lamp()); }
  for (const [x, y, top] of [[LOOP.x0, A[2], LOOP.y0], [LOOP.x1, D[2], LOOP.y1]]) { // the two ends: a stout post, the wheel on it (wheels)
    const z = x < 200 ? Z + 9 : Z, foot = x < 200 ? 0 : y; surfAs(v, "metal", () => { v.box(x - 0.55, foot, z - 0.55, 1.1, top - foot + 0.5, 1.1, STEEL[0]).box(x - 0.8, foot, z - 0.8, 1.6, 0.7, 1.6, "#8d867a"); for (let k = foot + 2; k < top; k += 2.4) v.box(x - 0.62, k, z - 0.62, 1.24, 0.18, 1.24, STEEL[1]); if (z !== Z) v.box(x - 0.16, top + 0.2, Z - 0.16, 0.32, 0.3, 0.32, "#c9a24a").box(x - 0.4, top + 0.4, Z - 0.5, 0.8, 0.6, 10, RED[0]).box(x - 0.3, top - 1.2, Z + 6.6, 0.6, 1.7, 0.6, STEEL[1]); }); solid(x - 0.55, foot, z - 0.55, 1.1, top - foot, 1.1); }
}
const L_lamp = () => 0.35 + 0.65 * L_.lamp, turning = [];
const RIM = 16, rims = [];
function wheels() {
  for (const [x, y] of [[LOOP.x0, LOOP.y0], [LOOP.x1, LOOP.y1]]) { const g = new T.Group(), v = new Vox(), n = 42; v.auto = false; surfAs(v, "metal", () => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a) * (LOOP.r - 0.25), s = Math.sin(a) * (LOOP.r - 0.25); v.box(c - 0.35, -0.1, s - 0.35, 0.7, 0.3, 0.7, i % 2 ? RED[0] : RED[1]); } for (let k = 1; k < 9; k++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) v.box(a * k * 0.48 - (a ? 0.25 : 0.15), -0.02, b * k * 0.48 - (b ? 0.25 : 0.15), a ? 0.5 : 0.3, 0.14, b ? 0.5 : 0.3, STEEL[1]); v.box(-0.6, -0.2, -0.6, 1.2, 0.5, 1.2, "#c9a24a"); for (let i = 0; i < RIM; i++) { const a = (i / RIM) * 6.283; v.box(Math.cos(a) * (LOOP.r - 0.25) - 0.1, -0.24, Math.sin(a) * (LOOP.r - 0.25) - 0.1, 0.2, 0.16, 0.2, "#b8893e"); } }); g.add(v.build()); const rim = new Lit(g, RIM, SHAPES.bulb(), PICTURES.bulb(), { halo: 1.5 }); for (let i = 0; i < RIM; i++) { const a = (i / RIM) * 6.283; rim.put(i, Math.cos(a) * (LOOP.r - 0.25), -0.42, Math.sin(a) * (LOOP.r - 0.25), 0, 0.4); } rim.end(); rims.push(rim); g.position.set(x, y, Z); L.root.add(g); turning.push(g); aloft.push(g); }
  const v = new Vox(), [x, y] = [LOOP.x1, LOOP.y1]; surfAs(v, "metal", () => { v.box(x - 0.2, y + 0.3, Z - 0.2, 0.4, 5.4, 0.4, STEEL[0]); for (const k of [1.6, 3.2]) v.box(x - 0.5, y + k, Z - 0.5, 1, 0.14, 1, STEEL[1]); v.box(x - 0.9, y + 5.5, Z - 0.9, 1.8, 0.2, 1.8, RED[0]).box(x - 0.9, y + 7.1, Z - 0.9, 1.8, 0.2, 1.8, RED[0]).box(x - 0.5, y + 7.3, Z - 0.5, 1, 0.3, 1, RED[1]); for (const [a, b] of [[-0.8, -0.8], [0.66, -0.8], [-0.8, 0.66], [0.66, 0.66]]) v.box(x + a, y + 5.7, Z + b, 0.14, 1.4, 0.14, STEEL[2]); }); L.root.add(v.build());
  light(L, x, y + 6.4, Z, 60, 34, WARM, () => alive * L_lamp());
}

// what shines: the bulbs, the lamp-house over the big wheel, the windows of the small cabins, the three lamps of the third station
let bulbs = null, house = null, windows = null, signals = null;
function glasses() {
  bulbs = new Lit(L.root, hung.length, SHAPES.bulb(), PICTURES.bulb(), { halo: 1.9 }); hung.forEach(([x, y, z, s], i) => bulbs.put(i, x, y, z, 0, s)); bulbs.end(); aloft.push(bulbs.mesh);
  house = new Lit(L.root, 1, SHAPES.house(), PICTURES.house(), { glow: 2.2, halo: 11 }); house.put(0, LOOP.x1, LOOP.y1 + 6.4, Z, 0, 1.3, 1.4, 1.3).end();
  windows = new Lit(L.root, SMALL, new T.BoxGeometry(1.64, 0.96, 1.24), PICTURES.pane(), { glow: 1.4, halo: 4.6 }); aloft.push(windows.mesh);
  signals = new Lit(L.near, 3, new T.BoxGeometry(0.32, 0.32, 0.08), PICTURES.lens(), { glow: 1.7, halo: 0.9 }); LEV.forEach(([x, z], i) => signals.put(i, x, C[2] + 1.91, z - 0.54)); signals.end();
}

/* --- the cabins: what one rides in --- */
const cabs = []; let riding = null, fixed = 0, done = false, cranks = 0, handle = null, turn = 0;
function shell(v, far, { l, w, h }, cols, glass = true) {
  surfAs(v, "wood", () => v.box(-l / 2, -0.22, -w / 2, l, 0.22, w, PLANK[3])); surfAs(v, "metal", () => {
    for (const s of [-1, 1]) { const z = s * (w / 2 - 0.06) - 0.06; v.box(-l / 2, 0, z, l, 0.96, 0.12, cols[0]).box(-l / 2, 0.42, z - 0.02, l, 0.14, 0.16, CREAM[0]).box(-l / 2, 0.96, z - 0.03, l, 0.1, 0.18, cols[1]); for (const a of [-l / 2, -0.07, l / 2 - 0.14]) v.box(a, 1.05, z, 0.14, h - 1.05, 0.12, CREAM[1]); }
    v.box(-l / 2 - 0.12, h, -w / 2 - 0.12, l + 0.24, 0.16, w + 0.24, cols[1]).box(-l / 2 + 0.2, h + 0.16, -w / 2 + 0.2, l - 0.4, 0.16, w - 0.4, cols[0]).box(-0.16, h + 0.3, -0.16, 0.32, 1.5, 0.32, STEEL[1]).box(-0.5, h + 1.7, -0.12, 1, 0.3, 0.24, STEEL[2]); });
  surfAs(v, "wood", () => { for (const s of [-1, 1]) v.box(-l / 2 + 0.4, 0.34, s * (w / 2 - 0.36) - 0.2, l - 0.8, 0.09, 0.4, PLANK[0]).box(-l / 2 + 0.5, 0, s * (w / 2 - 0.36) - 0.1, 0.14, 0.34, 0.2, PLANK[3]).box(l / 2 - 0.64, 0, s * (w / 2 - 0.36) - 0.1, 0.14, 0.34, 0.2, PLANK[3]); }); if (!glass) return; far.box(-0.16, h - 0.26, -0.16, 0.32, 0.22, 0.32, GOLD, "lamp"); v.box(-0.2, h - 0.3, -0.2, 0.4, 0.05, 0.4, STEEL[2]); for (const [a, b] of [[-0.2, -0.2], [0.15, -0.2], [-0.2, 0.15], [0.15, 0.15]]) v.box(a, h - 0.28, b, 0.05, 0.28, 0.05, STEEL[2]);
}
function cabins() {
  STRETCH.forEach((s, i) => {
    const g = new T.Group(), v = new Vox(true), far = new Vox(); shell(v, far, CAB, [RED, ["#2f6f86", "#285f74"], ["#4f8a4a", "#437a40"]][i]); g.add(v.build(), far.build(false)); L.root.add(g); aloft.push(g); const bars = [-1, 1].map((e) => { const q = new Vox(), b = new T.Group(); surfAs(q, "metal", () => q.box(-0.05, 0.84, -CAB.w / 2 + 0.1, 0.1, 0.12, CAB.w - 0.2, "#c9a24a").box(-0.04, 0.4, -CAB.w / 2 + 0.1, 0.08, 0.08, CAB.w - 0.2, "#c9a24a")); b.add(q.build()); b.position.x = e * (CAB.l / 2 - 0.06); g.add(b); return b; });
    const [[ax, ay], [bx, by]] = [s.a, s.b], body = (x0, y0, z0, w, h, d) => ({ q: solid(ax + x0, ay + y0, Z + z0, bx - ax + w, by - ay + h, d), o: [x0, y0, z0, x0 + w, y0 + h, z0 + d] }), { l, w, h } = CAB;
    const c = { i, s, g, bars, u: i === 0 ? STUCK : i === 1 ? 1 : 0, to: null, x: 0, y: 0, body: [body(-l / 2, -0.22, -w / 2, l, 0.22, w), body(-l / 2, 0, -w / 2, l, 1.05, 0.12), body(-l / 2, 0, w / 2 - 0.12, l, 1.05, 0.12), body(-l / 2, h, -w / 2, l, 0.3, w)], ends: [body(-l / 2, 0, -w / 2, 0.14, 1, w), body(l / 2 - 0.14, 0, -w / 2, 0.14, 1, w)], lamp: null };
    c.lamp = light(L, ax, ay + 2, Z, 14, 8, WARM, () => L_.lamp); cabs.push(c); put(c);
  });
  const g = new T.Group(), v = new Vox(); surfAs(v, "metal", () => v.box(-0.08, -0.08, -0.08, 0.34, 0.16, 0.16, STEEL[1]).box(0.12, -0.08, -0.08, 0.12, 0.6, 0.16, STEEL[1]).box(0.1, 0.44, -0.08, 0.42, 0.14, 0.16, "#8a6a4a")); g.add(v.build()); g.position.set(120.16, A[2] + 0.95, Z + 2.9); L.root.add(g); handle = g;
}
const shut = (c, e) => c.to !== null || (e ? c.u < 1 : c.u > 0); // an end opens on a platform, and only there
function put(c) {
  const [x, y] = at(c.s, c.u); c.x = x; c.y = y; c.g.position.set(x, y, Z); const set = ({ q, o }, on = true) => Object.assign(q, on ? [x + o[0], y + o[1], Z + o[2], x + o[3], y + o[4], Z + o[5]] : [0, -90, 0, 0, -89, 0]); c.body.forEach((b) => set(b)); c.ends.forEach((b, e) => { set(b, shut(c, e)); c.bars[e].visible = shut(c, e); }); c.lamp.p.set(x, y + 1.9, Z);
}
const within = (c, p, m = 0) => Math.abs(p.x - c.x) < CAB.l / 2 - m && Math.abs(p.z - Z) < CAB.w / 2 && p.y > c.y - 0.5 && p.y < c.y + 2;
function run(c, dt) {
  if (c.to === null) return; const x = c.x, y = c.y, d = Math.sign(c.to - c.u), p = player.position, mine = riding === c; c.u += (d * pace(c.s, c.u, c.to) * dt) / long(c.s); if ((c.to - c.u) * d <= 0) { c.u = c.to; c.to = null; }
  put(c); if (mine) { p.x += c.x - x; p.y = Math.max(p.y + c.y - y, c.y); p.x = Math.min(c.x + CAB.l / 2 - 0.5, Math.max(c.x - CAB.l / 2 + 0.5, p.x)); p.z = Math.min(Z + CAB.w / 2 - 0.5, Math.max(Z - CAB.w / 2 + 0.5, p.z)); if (p.y < c.y + 0.03) { PH.vy = 0; PH.ground = true; } }
  if (c.to === null) { if (mine) riding = null; play("dock", mine ? null : c.g.position, 0.5); } else if ((c.hum -= dt) <= 0) { c.hum = 2; play("ride", mine ? null : c.g.position, 0.3); }
}
function send(c, to) { c.to = to; c.hum = 0; play("lever", null, 0.5); put(c); }

/* --- the one that fell: on its side in the valley, and what was in it --- */
function wrecked(v, near) {
  const g = new T.Group(), q = new Vox(), f = new Vox(); shell(q, f, { ...CAB, l: 3 }, ["#8a7a4a", "#7a6a3e"], false); g.add(q.build()); g.position.set(172.2, 0.9, 155.4); g.rotation.set(0.42, 0.5, -0.5); L.root.add(g); solid(170.6, 0, 153.9, 3, 3, 3);
  natOn("rock"); v.box(169.4, 0, 153, 1.6, 0.9, 1.4, "#767a80").box(173.4, 0, 153.2, 1.2, 0.6, 1, "#686c74"); natOff(); surfAs(v, "wood", () => v.box(175.8, 0, 153.8, 1.8, 0.14, 0.4, PLANK[0]).box(170.2, 0, 158.2, 0.4, 0.12, 1.5, PLANK[2]));
  const [x, , z] = BAG.toArray(); surfAs(v, "cloth", () => v.box(x - 0.34, 0, z - 0.28, 0.68, 0.5, 0.56, "#8a5a34").box(x - 0.26, 0.5, z - 0.2, 0.52, 0.2, 0.4, "#9a683e").box(x - 0.36, 0.26, z - 0.3, 0.72, 0.1, 0.6, "#5f3c22")); for (const [a, b, r] of [[0.6, 0.2, 0], [0.9, -0.4, 1], [-0.7, 0.6, 1], [0.3, 0.8, 0], [-0.2, -0.6, 0]]) soft(() => near.box(x + a, 0, z + b, r ? 0.22 : 0.34, 0.03, r ? 0.34 : 0.22, "#f3ecd8").box(x + a + 0.1, 0.03, z + b + 0.08, 0.07, 0.01, 0.07, "#b8413a")); light(L, x, 1.2, z, 7, 5, "#ffe2b0", "always");
}

/* --- the small cabins of the living line --- */
const SMALL = 12, small = []; let run0 = 0, swing = 0;
function loopCabins() {
  const v = new Vox(), col = ["#f0e4c8", "#e0d2b2"]; v.auto = false; surfAs(v, "metal", () => { v.box(-0.9, -2.7, -0.7, 1.8, 0.8, 1.4, RED[0]).box(-0.94, -1.98, -0.74, 1.88, 0.1, 1.48, col[0]).box(-0.96, -0.9, -0.76, 1.92, 0.2, 1.52, RED[1]).box(-0.6, -0.72, -0.5, 1.2, 0.14, 1, RED[0]); for (const [a, b] of [[-0.9, -0.7], [0.78, -0.7], [-0.9, 0.58], [0.78, 0.58]]) v.box(a, -1.9, b, 0.12, 1, 0.12, col[1]); v.box(-0.07, -0.6, -0.07, 0.14, 0.6, 0.14, STEEL[1]).box(-0.3, -0.08, -0.08, 0.6, 0.16, 0.16, STEEL[2]); }); v.auto = true;
  const first = v.build(); for (let i = 0; i < SMALL; i++) { const g = new T.Group(); g.add(i ? first.clone() : first); g.visible = false; L.root.add(g); small.push(g); aloft.push(g); }
}

/* --- its three stops, and the big lever --- */
function levers() { LEV.forEach(([x, z], i) => { const g = new T.Group(), v = new Vox(); surfAs(v, "metal", () => v.box(-0.05, 0, -0.05, 0.1, 0.66, 0.1, STEEL[1])); v.box(-0.09, 0.6, -0.09, 0.18, 0.2, 0.18, RED[0]); g.add(v.build()); g.position.set(x, C[2] + 0.8, z - 0.1); L.root.add(g); arms.push({ g, a: 0, to: LAMPS[i] ? -1 : 1, x }); }); }
function mended(n) { fixed = Math.max(fixed, n); const k = kept("cable"); k.fixed = fixed; keep(); play("rung", null, 0.4, 0.8 + n * 0.12); }
let show = null, lights = null, said = 0;
const by = (p, x, z, y, r = 1.7) => Math.abs(p.y - y) < 0.8 && Math.hypot(p.x - x, p.z - z) < r;
function offer() {
  const p = player.position; if (show || riding || !PH.ground) return null;
  for (const c of cabs) if (fixed > c.i && c.to === null && within(c, p, 0.3)) return { text: c.u ? "redescendre" : "monter", run: () => { riding = c; send(c, c.u ? 0 : 1); } };
  if (fixed < 1 && cranks < PULLS && by(p, 119.5, Z + 2.9, A[2], 2)) return { text: "tourner la manivelle", run: crank };
  if (held >= 0) { if (by(p, ...BASKET, B[2], 2)) return { text: "poser la pierre dans le panier", run: load }; } else if (fixed === 1) { const i = stones.findIndex((s) => !s.in && by(p, s.g.position.x, s.g.position.z, B[2], 1.3)); if (i >= 0) return { text: "prendre la pierre", run: () => { held = i; snd("cloth1", null, 0.5); } }; }
  if (fixed === 2) { const i = LEV.findIndex(([x, z]) => by(p, x, z + 0.6, C[2], 0.78)); if (i >= 0) return { text: "basculer le levier", run: () => tip(i) }; }
  if (by(p, LEVER[0], LEVER[1], D[2], 2) && fixed > 2) return { text: done ? "relancer la ligne" : "lancer la ligne", run: launch };
  // a cabin that is at the other end comes when called
  for (const c of cabs) if (fixed > c.i && c.to === null) for (const [e, d] of [[0, c.s.a], [1, c.s.b]]) if (c.u !== e && by(p, d[0] + (e ? 2.6 : -2.6), Z, d[1], 2.2)) return { text: "appeler la cabine", run: () => send(c, e) };
  if (!kept("cable").mail && p.distanceTo(BAG) < MAIL.r) return { text: "ouvrir le sac du facteur", run: () => { kept("cable").mail = true; keep(); said = 9; snd("bookFlip2", null, 0.5); burst(BAG.clone().setY(1), "#f3ecd8", 16, 2.4); } }; return null;
}
function note() {
  if (said > 0) return MAIL.text(); const p = player.position; if (show || riding) return null; if (held >= 0) return "Le panier du contrepoids est de l'autre côté.";
  if (fixed === 1 && by(p, 156, Z, B[2], 7)) return inside ? `Il manque encore ${3 - inside} pierre${inside < 2 ? "s" : ""} au contrepoids.` : "La cabine est restée là-haut. Son contrepoids est vide : il lui faut trois pierres.";
  if (fixed === 2 && by(p, 192, Z, C[2], 7)) return "Pas de courant. Il faut les trois lampes, mais chaque levier touche aussi à celle d'à côté."; if (fixed === 0 && by(p, 117, Z, A[2], 5)) return "La cabine est bloquée en l'air. La manivelle tourne encore."; return null;
}
function crank() { turn += Math.PI * 2; cranks++; play("crank", null, 0.55, 0.94 + cranks * 0.03); }
function load() { const s = stones[held]; s.in = true; s.slot = inside++; held = -1; play("dock", null, 0.35, 1.3); if (inside === 3) { mended(2); send(cabs[1], 0); } }
function tip(i) { arms[i].to = -arms[i].to; lamps = pull(lamps, i); play("lever", null, 0.6, 0.9 + i * 0.08); if (lamps.every(Boolean)) mended(3); }

/* --- the finish. The wheel turns, light runs down the rope from tower to tower to the very bottom; the small cabins come out one by one; they never stop again --- */
const W = { hit: 1.3, run: 1.7, down: 3, leave: 4.9, sign: 8.6, len: 12.8 };
function launch() {
  const k = kept("cable"), first = !k.done; k.done = true; k.fixed = 3; keep(); play("lever", null, 0.7, 0.7); pulled = 1;
  if (REDUCED) { done = true; alive = 1; play("crown", null, 0.4); return; }
  const from = alive; done = false; alive = 0; if (from) run0 = 0;
  show = ceremony({ len: W.len, draw: finish, night: 0.85, done: () => { show = null; done = true; alive = 1; },
    keys: [[0.9, 219, 35, 158, 229, 36, 168], [W.hit, 219.6, 35.4, 158, 230, 38.5, 168], [2.6, 205, 41, 152, 226, 38, 168], [4.4, 160, 33, 146, 176, 21, 168], [5.6, 138, 24, 147, 168, 20, 169], [8.2, 112, 22, 141, 176, 28, 168], [W.len, 104, 23, 138, 176, 47, 163]],
    cues: [[0.2, () => play("gather", null, 0.4)], [W.hit, () => { play("wake", null, 0.5); play("wheel", null, 0.5); }], ...[0, 1, 2, 3].map((i) => [W.run + (i * W.down) / 3, () => play("rung", null, 0.3, 1.25 - i * 0.12)]), [W.leave, () => { play("bell", null, 0.4); play("ride", null, 0.3); }], [W.leave + 1.4, () => play("crown", null, 0.5)]],
    sign: { at: W.sign, title: "La ligne repart", counts: [["3 / 3", "cabines"], [String(SMALL), "nacelles"]], date: "", say: first ? "Ses lumières montent et descendent maintenant toutes seules, jour et nuit." : "Un tour de plus, pour le plaisir." } });
}
let pulled = 0; const WHITE = ["#ffffff", WARM, GOLD];
const ends = [LOOP.x1, 192, 156, LOOP.x0];
function finish(t) { alive = smooth((t - W.hit) / 1); for (let i = 0; i < SMALL; i++) small[i].visible = t > W.leave + i * 0.34; }
const front = (t) => LOOP.x1 - (LOOP.x1 - LOOP.x0) * ((t - W.run) / W.down); // where the light has got to
function glow(t) {
  const { x0, x1, r } = LOOP, now = REDUCED ? 0 : simT, f = t === null ? -99 : front(t), on = (x) => (t === null ? (done ? 1 : 0) : smooth((x - f) / 3) * (1 + 1.1 * Math.exp(-Math.max(0, x - f) * 0.16)));
  hung.forEach(([x], i) => bulbs.shine(i, on(x) * (0.86 + 0.14 * Math.sin(now * 2.2 + i * 0.7)), (i >> 1) % 4 ? "#ffffff" : "#ffb08a")); bulbs.end();
  rims.forEach((m, e) => { const k = on(e ? x1 : x0 + 0.1); for (let i = 0; i < RIM; i++) m.shine(i, k * (0.75 + 0.25 * Math.sin(now * 5 - i * 1.57)), i % 2 ? "#ffffff" : "#ffb08a"); m.end(); });
  house.shine(0, on(x1) * (1 + 0.06 * Math.sin(now * 2)), WARM, 0.8).end();
  small.forEach((g, i) => { const p = g.position; if (g.visible) windows.put(i, p.x, p.y - 1.42, p.z, g.rotation.y).shine(i, 1, "#ffffff", 0.35); else windows.put(i, 0, -99, 0); }); windows.end();
  if (t === null) return; const u = (t - W.run) / W.down; if (u > 0 && u < 1.05) for (const s of [-1, 1]) for (let i = 0; i < 46; i++) { const q = h2(i, s + 3), a = f + q * 15, k = 0.34 * (1 - q) ** 1.5; if (a < x1) lights.put(a, loopY(a) - 0.2 + (h2(i, 7) - 0.5) * 1.3 * q - q * q * 1.4, Z + s * r + (h2(7, i) - 0.5) * 1.3 * q, k, k * 1.4, k, WHITE[i % 3], a * 2, 0.3); } // what runs down the ropes sheds sparks
  spray(lights, t, W.hit, x1, LOOP.y1 + 6.4, Z, 70, 9, 8, WHITE, 3); ends.slice(1).forEach((x, i) => spray(lights, t, W.run + ((i + 1) * W.down) / 3, x, loopY(x), Z, 34, 6, 6, WHITE, i + 10));
}
function step(dt, close) {
  const t = show && playing() === show ? show.t : null; if (t !== null) show.step(); const p = player.position; if (said > 0) said -= dt; if (S.tp) riding = null;
  if (fixed < 1 && cranks) { const c = cabs[0]; c.u = Math.max(STUCK * (1 - Math.min(1, cranks / PULLS)), c.u - dt * 0.13); put(c); if (c.u <= 0) { mended(1); play("dock", null, 0.5); } }
  for (const c of cabs) run(c, dt); if (handle.rotation.x < turn) handle.rotation.x = Math.min(turn, handle.rotation.x + dt * 9);
  const shown = Math.hypot(cam.position.x - 170, cam.position.z - Z) < 420;
  // stones: where they lie, in your arms, in the basket
  stones.forEach((s, i) => { const g = s.g.position; if (fixed > 1 && !s.in) { s.in = true; s.slot = inside++; } if (i === held) { g.set(p.x + Math.sin(player.rotation.y) * 0.62, p.y + 0.95, p.z + Math.cos(player.rotation.y) * 0.62); s.g.rotation.y = player.rotation.y; } else if (s.in) g.set(BASKET[0] + [-0.24, 0.26, 0.02][s.slot], basket.position.y + [0.1, 0.1, 0.5][s.slot], BASKET[1] + [-0.1, 0.06, 0.04][s.slot]); else g.set(...s.home); });
  if (held >= 0) { const l = player.userData.limbs; if (l) l[2].rotation.x = l[3].rotation.x = -1.35; if (!by(p, 156, Z, B[2], 9)) { held = -1; snd("metalClick", null, 0.3); } }
  const low = B[2] + 1.05 - (inside / 3) * 0.95; basket.position.y += (low - basket.position.y) * (1 - Math.exp(-dt * 3));
  for (const a of arms) { a.a += (a.to * 0.5 - a.a) * (1 - Math.exp(-dt * 12)); a.g.rotation.x = a.a; }
  const down = show || done ? 1 : 0; pulled += (down - pulled) * (1 - Math.exp(-dt * 6)); big.rotation.x = -0.6 + 1.2 * pulled; if (show) { player.rotation.y = Math.atan2(LEVER[0] - p.x, LEVER[1] - p.z); const l = player.userData.limbs; if (l) l[2].rotation.x = l[3].rotation.x = -1.4 * (1 - smooth((show.t - 1) / 1)); }
  if (shown && alive) { swing += dt * 2.6 * alive * (REDUCED ? 0 : 1); for (const g of turning) g.rotation.y = -swing / LOOP.r; run0 += dt * 2.6 * alive * (REDUCED ? 0 : 1); for (let i = 0; i < SMALL; i++) { const [x, y, z, w] = loop(run0 - (i * ROUND) / SMALL); small[i].position.set(x, y, z); small[i].rotation.y = w > 0 ? 0 : Math.PI; if (!show) small[i].visible = done; } }
  lights.begin(); if (shown) { glow(t); if (close) { lamps.forEach((on, i) => signals.shine(i, on ? 1 : 0.34, on ? "#8ff07a" : "#ff6a4a", 0.5)); signals.end(); } } lights.end();
  hud(fixed < 1 && cranks > 0 && by(p, 119.5, Z + 2.9, A[2], 3) ? [["Manivelle", `${Math.min(cranks, PULLS)} / ${PULLS}`]] : null);
}
