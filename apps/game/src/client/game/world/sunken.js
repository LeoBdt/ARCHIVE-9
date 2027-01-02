import * as T from "three";
import { REDUCED } from "../engine/boot.js";
import { S, Vox, cam, h2, pixTex, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { burst } from "../data/flows.js";
import { cineDip } from "../ui/announce-queue.js";
import { fiche } from "../ui/info-sheet.js";
import { MH, mIdx, water } from "./land.js";
import { L_ } from "./lights.js";
import { bay, bed as beds, bloom, boards, fillHollows, hud, keep, kept, lamp, lantern, light, mix, nearWay, outing, raise, rope, sign, soft, tone, tuft, wall, way } from "./outings.js";
import { Glow, Lit, PICTURES, SHAPES, ceremony, clamp, out, playing, smooth } from "./outings-finish.js";
import { play } from "./outings-sounds.js";
import { DAM, DOOR, FLIGHT, FLOAT, FOUNTAIN, HOUSES, LEVELS, MILL, NAVE, ROPE, SECONDS, SHOP, STEPS, TOWER, WASH, WHEELS, bed, terrace } from "./sunken-plan.js";
import { tipBox } from "./surroundings.js";

/* ---------- the sunken village (a trial: trial/trials/village-englouti.ts) ----------
   Behind a dam in the east. One turns a sluice on the crest, the water goes down a step and uncovers the next, twice more, until the square is dry; then the
   church's bell wakes the village. Its windows stay lit, its fountain runs, the falls of the dam keep their rainbow, and a door opens through the dam. */
const WAY = [[94, 52], [108, 48], [126, 49], [144, 50], [158, 55], [167, 64], [172.6, 75]], BOX = [88, 30, 226, 100];
const dug = bay([160, 40, 222, 92], (x, z) => (x > 160 && x < 220 && z > 40 && z < 88) || nearWay(WAY, 7)(x, z));
const L = outing({
  id: "village-englouti", name: "Le village englouti", at: [186, 62], r: 34, box: BOX, flat: [[140, 38, 224, 92]], seen: 190,
  taken: (x, z) => dug.taken(x, z), felled: (x, z) => dug.taken(x, z) || nearWay(WAY, 3)(x, z) || (x > 174 && x < 224 && z > 36 && z < 92),
  carve() {
    dug.carve(); const all = new Map(); // the terraces, and a rim of rock higher than the water all around
    for (let x = 90; x < 262; x += 4) for (let z = 6; z < 126; z += 4) { const k = mIdx(x, z); if (k < 0) continue; if (x > 180 && x < 220 && z > 40 && z < 88) MH[k] = terrace(x); else if (MH[k] && x > 172 && x < 228 && z > 32 && z < 96) MH[k] = Math.max(MH[k], 10); all.set(k, [x, z]); }
    fillHollows(all, (x, z) => x > 176 && x < 220 && z > 40 && z < 88);
  },
  ground: (x, z) => { const b = bed(x, z); return b !== null && level - FLOAT > b ? level - FLOAT : null; },
  under: (p) => { const b = bed(p.x, p.z); if (b === null) return p.x > 174 && p.x < 181 && p.z > 38 && p.z < 90 ? "stone" : null; return level - FLOAT > b && p.y < level - FLOAT + 0.3 ? "water" : inShop(p) ? "wood" : p.x < 196 && p.y < 0.5 ? "stone" : null; },
  hears: (p) => (p.x > 164 && p.x < 222 && p.z > 38 && p.z < 90 && (gates > 0 || p.x > 180) ? "lake" : null),
});
const inShop = (p) => p.x > HOUSES[SHOP][0] && p.x < HOUSES[SHOP][2] && p.z > HOUSES[SHOP][1] && p.z < HOUSES[SHOP][3], BOXED = [201.5, 2.95, 75.9];
/** What there is to find here, in the shape of SECRETS. */
export const BOXD = { name: "La boîte à musique", at: new T.Vector3(BOXED[0], 2, BOXED[2]), r: 2.3, text: () => "Elle joue encore, un peu à côté. L'eau n'est jamais entrée ici." };
const STONE = "#8f9298", OLD = "#9a948a", WOOD = ["#6b4a30", "#5a4232", "#7a5638"], IRON = "#3a3a44", BRASS = "#b8893e", WEED = ["#2f5a44", "#3a6a48", "#284c40", "#4a6a3a"], SLATE = ["#4f6478", "#465a6e", "#5a7084"], MOSSY = ["#5a6a50", "#50604a", "#667658"];

export function* init() {
  yield* raise(L, function* (v, far, near) {
    dam(v, near); yield; pool(v); yield; square(v, near); yield; church(v, near); yield; for (const [i, h] of HOUSES.entries()) { house(v, near, h, i); yield; } shop(v, far, near); yield; mill(v); yield; wash(v); yield; wheels(v); yield; approach(v, near); yield;
    way(v, WAY, 1.3); yield; for (const [x, z] of [[98, 48.4], [112, 50.8], [130, 46.6], [147, 52.8], [161.6, 55]]) lamp(L, v, x, z);
    for (const z of [43, 62, 76]) { near.box(177.94, DAM.top, z - 0.06, 0.12, 2.2, 0.12, IRON).box(177.7, DAM.top + 2.2, z - 0.06, 0.6, 0.1, 0.12, IRON); solid(177.9, DAM.top, z - 0.1, 0.2, 2.2, 0.2); lantern(L, far, near, 177.76, DAM.top + 1.5, z, { top: DAM.top + 2.2, i: 20, d: 11, on: "lamp" }); }
  });

  sign(L, 90.6, 54.6, "Le village englouti", [108, 48]); yield; sheets(); yield; falls(); yield; shining(); yield; rainbow(); yield; drops = new Glow(300, L.root); paper = new Glow(120, L.root, true); yield;
  const k = kept("sunken"); done = k.done === true; gates = done ? 3 : Math.min(3, k.gates ?? 0); level = LEVELS[gates]; wake = done ? 99 : -1; bow = done ? 1 : 0; for (let i = 0; i < gates; i++) { flow[i] = 1; spun[i] = Math.PI * 4; }
  L.offer = offer; L.note = note; L.step = step;
}

/* --- the dam --- */
const STAIR_END = FLIGHT.z0 + FLIGHT.n * FLIGHT.run, MOUTHS = [[44, 3.5], [48, 1.9], [52, 0.9]]; let leafDoor = null, doorSolid = null;
function dam(v, near) {
  const { x0, x1, z0, z1, top } = DAM, w = x1 - x0, arch = DOOR.h;
  wall(v, x0, 0, z0, w, top - 0.3, DOOR.z0 - z0, STONE); wall(v, x0, 0, DOOR.z1, w, top - 0.3, z1 - DOOR.z1, STONE); wall(v, x0, arch, DOOR.z0, w, top - 0.3 - arch, DOOR.z1 - DOOR.z0, STONE);
  surfAs(v, "stone", () => { v.box(x0 - 0.12, top - 0.3, z0, w + 0.24, 0.3, z1 - z0, "#a5a8ad"); for (let z = z0 + 2; z < z1; z += 8) if (Math.abs(z - 82) > 2.4 && Math.abs(z - 50) > 1.2) v.box(x0 - 0.5, 0, z, 0.52, top - 1.6, 1.2, tone("#85888e", z)).box(x0 - 0.3, top - 1.6, z, 0.32, 0.6, 1.2, "#9a9da3"); });
  solid(x0, top - 0.3, z0, w, 0.3, z1 - z0); for (const [a, b] of [[z0, FLIGHT.landing], [FLIGHT.z0, z1]]) for (const x of [x0, x1 - 0.3]) wall(v, x, top, a, 0.3, 0.95, b - a, "#9a9da3");
  // one flight on each face, full down to its foot
  for (const x of [x0 - FLIGHT.w, x1]) { const edge = x < x0 ? x : x + FLIGHT.w - 0.2; wall(v, x, 0, FLIGHT.landing, FLIGHT.w, top, FLIGHT.z0 - FLIGHT.landing, OLD); for (let i = 0; i < FLIGHT.n; i++) { const h = top - ((i + 1) * top) / FLIGHT.n, z = FLIGHT.z0 + i * FLIGHT.run; if (h < 0.05) continue; surfAs(v, "stone", () => v.box(x, 0, z, FLIGHT.w, h, FLIGHT.run, tone("#a39d92", i, x, 0.07))); solid(x, 0, z, FLIGHT.w, h, FLIGHT.run); if (i % 3 === 1) near.box(edge + 0.06, h, z + 0.24, 0.08, 1, 0.08, IRON); }
    rope(L, [edge + 0.1, top + 0.95, FLIGHT.z0], [edge + 0.1, 1.1, STAIR_END], { w: 0.09, col: IRON }); near.box(edge + 0.06, top, FLIGHT.landing + 0.1, 0.08, 1, 0.08, IRON).box(edge + 0.06, top, FLIGHT.z0 - 0.1, 0.08, 1, 0.08, IRON).box(edge + 0.06, top + 0.92, FLIGHT.landing + 0.1, 0.08, 0.08, 1.9, IRON); solid(edge, top, FLIGHT.landing, 0.2, 1, 2); near.box(x + 0.1, top + 0.92, FLIGHT.landing + 0.05, FLIGHT.w - 0.2, 0.08, 0.08, IRON); solid(x, top, FLIGHT.landing, FLIGHT.w, 1, 0.12); }
  // the three mouths: a frame of stone, a lip of iron; weed where the water has stood
  for (const [z, y] of MOUTHS) surfAs(v, "stone", () => v.box(x0 - 0.34, y - 0.35, z - 1.35, 0.36, 0.35, 2.7, "#aeb1b6").box(x0 - 0.34, y + 1.5, z - 1.35, 0.36, 0.4, 2.7, "#aeb1b6").box(x0 - 0.34, y, z - 1.35, 0.36, 1.5, 0.35, "#a0a3a9").box(x0 - 0.34, y, z + 1, 0.36, 1.5, 0.35, "#a0a3a9").box(x0 - 0.02, y, z - 1, 0.03, 1.5, 2, "#15202a").box(x0 - 0.42, y - 0.06, z - 1, 0.46, 0.08, 2, IRON));
  natOn("bush"); soft(() => { for (let i = 0; i < 190; i++) { const z = z0 + 2 + h2(i, 1) * 49, y = h2(i, 2) * 6.6, l = 0.3 + h2(i, 3) * 0.8; if (z > FLIGHT.landing - 0.4 && z < STAIR_END && y < 8) continue; if (z > DOOR.z0 - 0.3 && z < DOOR.z1 + 0.3 && y < 3.4) continue; near.box(x1, y, z, 0.05 + h2(i, 4) * 0.07, l, 0.14 + h2(i, 5) * 0.24, mix(WEED, i)); } for (let i = 0; i < 60; i++) near.box(x0 - 0.14, 7.9 - h2(i, 7) * 1.7, z0 + 1 + h2(i, 6) * 50, 0.12, 0.5 + h2(i, 8), 0.24, mix(["#3f6a33", "#4f7a3a"], i)); }); natOff();
  // the way through, and its door of oak, barred on the village's side
  surfAs(v, "stone", () => { for (const x of [x0 - 0.2, x1 - 0.16]) v.box(x, 0, DOOR.z0 - 0.4, 0.36, arch + 0.4, 0.42, "#aeb1b6").box(x, 0, DOOR.z1 - 0.02, 0.36, arch + 0.4, 0.42, "#aeb1b6").box(x, arch, DOOR.z0, 0.36, 0.4, DOOR.z1 - DOOR.z0, "#aeb1b6"); });
  const g = new T.Group(), q = new Vox(), d = DOOR.z1 - DOOR.z0; boards(q, [-0.1, 0, 0, 0.2, arch, d], 2, 0.36, WOOD, 7); q.box(-0.05, 0.01, 0.005, 0.1, arch - 0.02, d - 0.01, "#3a2618"); /* no daylight between its planks */ surfAs(q, "metal", () => { for (const y of [0.5, 2.3]) q.box(-0.14, y, 0.05, 0.28, 0.16, d - 0.1, IRON); q.box(-0.18, 1.3, d - 0.5, 0.36, 0.3, 0.16, BRASS); }); g.add(q.build()); g.position.set(x0 + 0.5, 0, DOOR.z0); L.root.add(g); leafDoor = g; doorSolid = solid(x0 + 0.3, 0, DOOR.z0, 0.4, arch, d); light(L, 178, 2.5, 81.5, 16, 8, "#ffb45a", () => bow * 0.8);
}
// where the sluices send the water: a basin at the dam's foot, a grate under the rock
function pool(v) {
  surfAs(v, "stone", () => { for (const [x, z, w, d] of [[169.6, 40.6, 0.7, 14.6], [170.3, 40.6, 5.7, 0.7], [170.3, 54.5, 3.7, 0.7]]) for (let i = 0; i < Math.round(Math.max(w, d) / 1.1); i++) { const n = Math.round(Math.max(w, d) / 1.1), long = w > d; v.box(x + (long ? (i * w) / n : 0), 0, z + (long ? 0 : (i * d) / n), long ? w / n - 0.02 : w, 0.32, long ? d : d / n - 0.02, tone("#9a9da3", i, x, 0.09)); } v.box(170.3, 0, 41.3, 5.7, 0.03, 13.2, "#5a6068"); });
}
function approach(v, near) {
  natOn("rock"); for (const [x, z, s] of [[163.4, 43.4, 2.2], [165.6, 42.6, 1.2], [162.8, 84.6, 2], [166, 86.4, 1.3], [171.6, 86, 1.7]]) for (const [q, h, o] of [[1, 0.6, 0], [0.7, 0.9, 0.1]]) v.box(x - (s * q) / 2 + o, 0, z - (s * q) / 2, s * q, s * h, s * q, tone(mix(["#767a80", "#686c74", "#83868b"], x, z), q, x, 0.08)); natOff();
  surfAs(near, "wood", () => near.box(166.2, 0, 47, 2, 0.5, 0.9, "#7a5638").box(166.4, 0.5, 47.1, 1.6, 0.14, 0.7, "#8a6a4a")); solid(166.2, 0, 47, 2, 0.6, 0.9);
  for (let i = 0; i < 46; i++) { const x = 161 + h2(i, 41) * 13, z = 41 + h2(i, 42) * 46; if (x > 168.6 && z < 56) continue; if (nearWay(WAY, 2.2)(x, z) || (x > 171.6 && z > 55 && z < 84)) continue; for (let k = 0; k < 6; k++) { const a = x + (h2(i, k) - 0.5) * 2, b = z + (h2(k, i) - 0.5) * 2; if (k > 4) tuft(L, a, b); else bloom(L, a, b, ["blue", "cream", "violet", "white"][i % 4]); } }
  beds(L, [168.6, 41, 169.5, 55], (x, z) => (h2(Math.floor(z / 1.4), 3) < 0.2 ? null : x < 168.9 ? "" : ["blue", "white", "violet"][Math.floor(z / 2.3) % 3]), { y: 0 });
}

/* --- the village --- */
const ENTRY = { x: 200.3, w: 1.5, top: 4.3 }; // the clockmaker's doorway
// a band around a house: a slab where the house is full; around the clockmaker's, four sides, open at the door
function band(v, x0, y, z0, w, h, d, col, hollow) {
  if (!hollow) { v.box(x0, y, z0, w, h, d, col); return; } const t = 0.2, a = ENTRY.x - 0.12, b = ENTRY.x + ENTRY.w + 0.12;
  v.box(x0, y, z0, t, h, d, col).box(x0 + w - t, y, z0, t, h, d, col).box(x0 + t, y, z0 + d - t, w - 2 * t, h, t, col);
  if (y < ENTRY.top) v.box(x0 + t, y, z0, a - x0 - t, h, t, col).box(b, y, z0, x0 + w - t - b, h, t, col); else v.box(x0 + t, y, z0, w - 2 * t, h, t, col);
}
const panes = [], stains = (v, x0, z0, x1, z1, y0, y1, hollow = false) => soft(() => { // what the water has left on the walls: a line where it stood, weed under it
  for (const w of LEVELS.slice(0, 3)) if (w > y0 + 0.3 && w < y1) band(v, x0 - 0.03, w - 0.14, z0 - 0.03, x1 - x0 + 0.06, 0.16, z1 - z0 + 0.06, w > 6 ? "#7f8a6a" : "#5f7355", hollow);
  for (let i = 0; i < 40; i++) { const a = h2(i, x0 + z0), b = h2(i + 3, x0 - z0), y = y0 + h2(z0, i) ** 1.6 * (Math.min(y1, 6.8) - y0 - 0.5), l = 0.16 + h2(i, z0) * 0.5, t = 0.04 + b * 0.06, s = 0.1 + b * 0.2, side = i % 4, at = x0 + a * (x1 - x0 - s); if (hollow && !side && at + s > ENTRY.x && at < ENTRY.x + ENTRY.w) continue; if (side < 2) v.box(at, y, side ? z1 : z0 - t, s, l, t, mix(WEED, i, x0)); else v.box(side > 2 ? x1 : x0 - t, y, z0 + a * (z1 - z0 - s), t, l, s, mix(WEED, i, z0)); }
});
function roofed(v, [x0, z0, x1, z1], y, rise, along, cols) { // rows of slates, an eave all around
  const e = 0.35, x = along === "x", span = (x ? z1 - z0 : x1 - x0) / 2 + e, n = Math.ceil(span / 0.5), h = rise / n; surfAs(v, "roof", () => { for (let i = 0; i < n; i++) { const a = (i * span) / n, c = h2(i, x0) > 0.7 ? mix(MOSSY, i, z0) : mix(cols, i, x0); if (x) v.box(x0 - e, y + i * h, z0 - e + a, x1 - x0 + 2 * e, h + 0.02, z1 - z0 + 2 * e - 2 * a, tone(c, i, z0, 0.08)); else v.box(x0 - e + a, y + i * h, z0 - e, x1 - x0 + 2 * e - 2 * a, h + 0.02, z1 - z0 + 2 * e, tone(c, i, z0, 0.08)); } });
}
// a window: its frame and its sill here, its glass with all the others (shining)
function windowAt(v, x, y, z, nx, nz, dark = false) {
  const f = (w, h, d, a, b, c, col) => v.box(x - nx * 0.04 + (nx ? (nx * d) / 2 : a) - (nx ? d / 2 : w / 2), y + b, z - nz * 0.04 + (nz ? (nz * d) / 2 : c) - (nz ? d / 2 : w / 2), nx ? d : w, h, nz ? d : w, col);
  surfAs(v, "wood", () => { for (const s of [-0.56, 0.56]) f(0.12, 1.16, 0.16, s, -0.58, s, WOOD[1]); f(1.24, 0.12, 0.16, 0, 0.52, 0, WOOD[1]); f(1.36, 0.12, 0.3, 0, -0.66, 0, WOOD[0]); }); if (!dark) panes.push({ x: x + nx * 0.05, y, z: z + nz * 0.05, turn: nx ? Math.PI / 2 : 0, far: Math.hypot(x - TOWER.x, z - TOWER.z) });
}
function doorAt(v, x, y, z, nx, nz) { const w = 1.1, q = (a, b, c, h, t, col) => v.box(nx ? x + (nx > 0 ? 0 : -t) : x + a, y + b, nz ? z + (nz > 0 ? 0 : -t) : z + a, nx ? t : c, h, nz ? t : c, col); surfAs(v, "wood", () => { q(-w / 2, 0, w, 2.1, 0.08, "#5f3f2a"); for (const a of [-0.3, 0.04]) q(a, 0.1, 0.06, 1.9, 0.11, "#4a3020"); q(-w / 2 - 0.12, 0, 0.14, 2.2, 0.16, WOOD[1]); q(w / 2 - 0.02, 0, 0.14, 2.2, 0.16, WOOD[1]); q(-w / 2 - 0.12, 2.1, w + 0.24, 0.14, 0.18, WOOD[1]); q(0.34, 1, 0.1, 0.1, 0.14, BRASS); }); }
function timbers(v, [x0, z0, x1, z1], y, h, hollow) { const t = 0.08; surfAs(v, "wood", () => { for (const b of [0.55, h - 0.24]) band(v, x0 - t, y + b, z0 - t, x1 - x0 + 2 * t, 0.2, z1 - z0 + 2 * t, WOOD[1], hollow); for (const x of [x0 - t, x1 - 0.14]) for (const z of [z0 - t, z1 - 0.14]) v.box(x, y, z, 0.22, h, 0.22, WOOD[0]); }); }
function house(v, near, [x0, z0, x1, z1, h, rise, along, plaster], i) {
  const y = terrace(x0), b = [x0, z0, x1, z1], mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, cols = i % 3 === 1 ? ["#8a4a3c", "#7c4236", "#965444"] : SLATE;
  if (i !== SHOP) { surfAs(v, "plaster", () => v.box(x0, y, z0, x1 - x0, h, z1 - z0, plaster)); solid(x0, y, z0, x1 - x0, h, z1 - z0); surfAs(v, "stone", () => v.box(x0 - 0.06, y, z0 - 0.06, x1 - x0 + 0.12, 0.55, z1 - z0 + 0.12, "#85807a")); doorAt(v, x0, y, mz - 0.8, -1, 0); windowAt(v, x0 - 0.02, y + 1.6, mz + 1.3, -1, 0); windowAt(v, mx, y + 1.6, z0 - 0.02, 0, -1); windowAt(v, mx, y + 1.6, z1 + 0.02, 0, 1); windowAt(v, x1 + 0.02, y + 1.6, mz, 1, 0); }
  timbers(v, b, y, h, i === SHOP); roofed(v, b, y + h, rise, along, cols); surfAs(v, "stone", () => { v.box(x1 - 1.3, y + h, z1 - 1.4, 0.8, rise + 0.9, 0.8, "#8d867a").box(x1 - 1.4, y + h + rise + 0.9, z1 - 1.5, 1, 0.18, 1, "#a09a8e"); }); stains(near, x0, z0, x1, z1, y, y + h, i === SHOP);
  surfAs(v, "wood", () => { if (i % 2) v.box(x0 - 0.9, y, z1 - 1.1, 0.7, 0.75, 0.7, WOOD[2]).box(x0 - 0.94, y + 0.3, z1 - 1.14, 0.78, 0.1, 0.78, IRON); });
}
function square(v, near) {
  const a = v.auto; v.auto = false; surfAs(v, "stone", () => { for (let x = 180; x < 196; x++) for (let z = 40; z < 88; z++) { const d = h2(x, z); v.top(x, 0.03, z, 1, 1, d > 0.86 ? mix(WEED, x, z) : tone(mix(["#8a8f8c", "#7d837f", "#959a96"], x, z), x, z, 0.08)); } }); v.auto = a;
  for (const [x, z0, z1, from] of STEPS) for (let i = 0; i < 8; i++) { const h = (i + 1) * 0.25; surfAs(v, "stone", () => v.box(x + i * 0.5, from, z0, 0.5, h, z1 - z0, tone("#a39d92", i, x, 0.06))); solid(x + i * 0.5, from, z0, 0.5, h, z1 - z0); }
  // silt and weed on all that was under
  natOn("bush"); soft(() => { for (let i = 0; i < 260; i++) { const x = 181 + h2(i, 11) * 38.4, z = 40.6 + h2(i, 12) * 46.8, y = terrace(x), s = 0.2 + h2(i, 13) * 0.6; if (STEPS.some(([a, b, c]) => x > a - 0.6 && x < a + 4.6 && z > b - 0.6 && z < c + 0.6)) continue; near.box(x, y + 0.03, z, s, 0.05 + h2(i, 14) * 0.1, s * 0.7, mix(WEED, i)); if (i % 5 === 0) near.box(x, y, z, 0.08, 0.4 + h2(i, 15) * 0.5, 0.08, WEED[1]).box(x + 0.05, y, z + 0.1, 0.07, 0.3 + h2(i, 16) * 0.4, 0.07, WEED[3]); } }); natOff();
  // the fountain: two bowls, one above the other
  const { x, z, r } = FOUNTAIN; surfAs(v, "stone", () => { for (const [a, b, w, d] of [[-r, -r, 2 * r, 0.36], [-r, r - 0.36, 2 * r, 0.36], [-r, -r + 0.36, 0.36, 2 * r - 0.72], [r - 0.36, -r + 0.36, 0.36, 2 * r - 0.72]]) v.box(x + a, 0, z + b, w, 0.62, d, "#a5a098").box(x + a - 0.06, 0.62, z + b - 0.06, w + 0.12, 0.12, d + 0.12, "#b8b3aa"); v.box(x - r + 0.3, 0, z - r + 0.3, 2 * r - 0.6, 0.12, 2 * r - 0.6, "#6a757c").box(x - 0.4, 0, z - 0.4, 0.8, 0.5, 0.8, "#a5a098").box(x - 0.22, 0.5, z - 0.22, 0.44, 1.1, 0.44, "#b8b3aa").box(x - 0.7, 1.6, z - 0.7, 1.4, 0.22, 1.4, "#a5a098").box(x - 0.5, 1.82, z - 0.5, 1, 0.1, 1, "#b8b3aa").box(x - 0.13, 1.92, z - 0.13, 0.26, 0.5, 0.26, "#a5a098"); }); solid(x - r, 0, z - r, 2 * r, 0.74, 2 * r); solid(x - 0.5, 0.7, z - 0.5, 1, 1.7, 1); tipBox(x - 0.7, 0.7, z - 0.7, 1.4, 1.8, 1.4, () => fiche("La fontaine", "Elle n'attend plus que son village."));
}
/* --- the church: a nave of stone, a tower that came out of the water when nothing else did --- */
let bell = null, pull = null;
function church(v, near) {
  const { x, z, r, belfry, top } = TOWER, [a, b, c, d] = NAVE; wall(v, a, 0, b, c - a, 4.6, d - b, OLD); roofed(v, NAVE, 4.6, 2.3, "z", SLATE); stains(near, a, b, c, d, 0, 4.6); doorAt(v, (a + c) / 2, 0, d, 0, 1); for (const q of [47.6, 50.8]) { windowAt(v, a - 0.02, 2.4, q, -1, 0); windowAt(v, c + 0.02, 2.4, q, 1, 0); }
  wall(v, x - r, 0, z - r, 2 * r, belfry, 2 * r, "#a09a8e"); stains(near, x - r, z - r, x + r, z + r, 0, 7.4); for (const y of [4.9, belfry - 0.3]) surfAs(v, "stone", () => v.box(x - r - 0.14, y, z - r - 0.14, 2 * r + 0.28, 0.3, 2 * r + 0.28, "#b8b3aa")); windowAt(v, x, 7.9, z - r - 0.02, 0, -1); windowAt(v, x - r - 0.02, 8.2, z, -1, 0); windowAt(v, x + r + 0.02, 8.2, z, 1, 0);
  for (const p of [-r, r - 0.5]) for (const q of [-r, r - 0.5]) wall(v, x + p, belfry, z + q, 0.5, 2.7, 0.5, "#a09a8e"); surfAs(v, "wood", () => v.box(x - r, belfry + 2.4, z - 0.15, 2 * r, 0.3, 0.3, WOOD[1]));
  surfAs(v, "roof", () => { for (let i = 0; i < 6; i++) { const w = (r + 0.35) * (1 - i / 7.2); v.box(x - w, belfry + 2.7 + i * 0.5, z - w, 2 * w, 0.52, 2 * w, tone(SLATE[i % 3], i, 2)); } }); v.box(x - 0.34, top + 0.7, z - 0.34, 0.68, 0.1, 0.68, IRON).box(x - 0.38, top + 1.74, z - 0.38, 0.76, 0.1, 0.76, IRON).box(x - 0.2, top + 1.84, z - 0.2, 0.4, 0.16, 0.4, IRON).box(x - 0.05, top + 2, z - 0.05, 0.1, 0.7, 0.1, BRASS).box(x - 0.05, top + 2.3, z - 0.3, 0.1, 0.1, 0.6, BRASS);
  const g = new T.Group(), q = new Vox(); surfAs(q, "metal", () => { for (const [y, w, h] of [[-0.3, 0.36, 0.3], [-0.55, 0.62, 0.26], [-1, 0.78, 0.46], [-1.3, 0.96, 0.31], [-1.46, 1.16, 0.17]]) q.box(-w / 2, y, -w / 2, w, h, w, tone("#c9a24a", y * 10, 1, 0.1)); q.box(-0.06, -1.7, -0.06, 0.12, 0.5, 0.12, IRON).box(-0.1, -0.05, -0.1, 0.2, 0.12, 0.2, IRON); }); g.add(q.build()); g.position.set(x, belfry + 2.4, z); L.root.add(g); bell = g;
  const k = new T.Group(), w = new Vox(); w.box(-0.04, 0, -0.04, 0.08, belfry - 1.1, 0.08, "#b8a070").box(-0.09, 0, -0.09, 0.18, 0.5, 0.18, "#8a3a34").box(-0.07, 0.5, -0.07, 0.14, 0.1, 0.14, "#d9c48a"); k.add(w.build()); k.position.set(x - r - 0.3, 1.1, z); L.root.add(k); pull = k; v.box(x - r - 0.5, belfry - 0.1, z - 0.1, 0.5, 0.14, 0.2, IRON);
}
/* --- the clockmaker's: the only house one goes in. Tight as a watch, it never let the water in --- */
let shopDoor = null, shopSolid = null, lid = null; const hands = [];
function shop(v, far, near) {
  const [x0, z0, x1, z1, h, , , plaster] = HOUSES[SHOP], y = 2, t = 0.25, dx = ENTRY.x, dw = ENTRY.w, side = (x, z, w, d, b = y, up = h) => { surfAs(v, "plaster", () => v.box(x, b, z, w, up, d, plaster)); solid(x, b, z, w, up, d); };
  side(x0, z0, t, z1 - z0); side(x1 - t, z0, t, z1 - z0); side(x0, z1 - t, x1 - x0, t); side(x0, z0, dx - x0, t); side(dx + dw, z0, x1 - dx - dw, t); side(dx, z0, dw, t, y + 2.3, h - 2.3); boards(v, [x0, y, z0, x1 - x0, 0.16, z1 - z0], 0, 0.5, WOOD, 3); solid(x0, y, z0, x1 - x0, 0.16, z1 - z0); boards(v, [x0, y + h - 0.12, z0, x1 - x0, 0.12, z1 - z0], 2, 0.5, WOOD, 5); solid(x0, y + h - 0.12, z0, x1 - x0, 0.3, z1 - z0);
  windowAt(v, x1 + 0.02, y + 1.6, 74, 1, 0); windowAt(v, x0 - 0.02, y + 1.6, 74, -1, 0); surfAs(v, "wood", () => { v.box(dx - 0.12, y, z0 - 0.08, 0.14, 2.4, 0.2, WOOD[1]).box(dx + dw - 0.02, y, z0 - 0.08, 0.14, 2.4, 0.2, WOOD[1]).box(dx - 0.3, y + 2.35, z0 - 0.14, dw + 0.6, 0.16, 0.3, WOOD[0]); v.box(202.4, y + 2.1, z0 - 1, 0.1, 0.1, 1, WOOD[1]); });
  surfAs(near, "metal", () => near.box(202.1, y + 1.3, z0 - 0.9, 0.7, 0.7, 0.1, BRASS).box(202.42, y + 1.98, z0 - 0.88, 0.06, 0.16, 0.06, IRON).box(202.2, y + 1.4, z0 - 0.93, 0.5, 0.5, 0.05, "#f3ecd8").box(202.43, y + 1.63, z0 - 0.96, 0.05, 0.22, 0.03, IRON).box(202.43, y + 1.63, z0 - 0.96, 0.16, 0.05, 0.03, IRON));
  const g = new T.Group(), q = new Vox(); boards(q, [0, 0, -0.06, dw, 2.3, 0.12], 0, 0.3, ["#3f6a72", "#39606a", "#47747c"], 9); q.box(dw - 0.3, 1, -0.12, 0.12, 0.12, 0.24, BRASS); g.add(q.build()); g.position.set(dx, y, z0 + 0.12); L.root.add(g); shopDoor = g; shopSolid = solid(dx, y, z0, dw, 2.3, 0.25);
  // the bench, the box on it, clocks on every wall, none at the same hour
  surfAs(v, "wood", () => { v.box(200, y, 75.3, 3.1, 0.86, 1.1, WOOD[2]).box(199.9, y + 0.86, 75.2, 3.3, 0.09, 1.3, "#8a6a4a").box(200.2, y + 0.1, 75.26, 0.9, 0.6, 0.06, WOOD[1]).box(198.9, y, 71.8, 0.5, 2.2, 1.6, WOOD[1]); for (const k of [0.6, 1.2, 1.8]) v.box(199.38, y + k, 71.9, 0.06, 0.06, 1.4, BRASS); v.box(203.2, y, 72, 0.9, 1.9, 0.7, "#5f3f2a").box(203.3, y + 1.9, 72.05, 0.7, 0.3, 0.6, WOOD[0]); });
  const clock = (x, b, z, s, nx, nz, hour) => { const k = new T.Group(), c = new Vox(), f = s / 2; surfAs(c, "wood", () => c.box(-f - 0.07, -f - 0.07, -0.06, s + 0.14, s + 0.14, 0.1, WOOD[hour % 3])); c.box(-f, -f, 0.04, s, s, 0.03, "#f3ecd8"); for (const [a, e] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) c.box(a * f * 0.76 - 0.02, e * f * 0.76 - 0.02, 0.07, 0.04, 0.04, 0.01, IRON); k.add(c.build(false)); const m = new T.Group(), n = new Vox(); n.box(-0.015, 0, 0.075, 0.03, f * 0.7, 0.01, IRON); m.add(n.build(false)); k.add(m); k.position.set(x, b, z); k.rotation.y = Math.atan2(nx, nz); m.rotation.z = -hour; L.near.add(k); hands.push(m); };
  [[199.6, 4.1, 76.7, 0.6, 0, -1, 1], [200.7, 4.3, 76.7, 0.8, 0, -1, 2.2], [202.6, 4.2, 76.7, 0.5, 0, -1, 4], [203.5, 4, 76.7, 0.7, 0, -1, 5.3], [198.8, 4.3, 76, 0.5, 1, 0, 0.6], [204.2, 4.2, 75.8, 0.6, -1, 0, 3.1], [203.19, 3.5, 72.35, 0.5, -1, 0, 2.7]].forEach((c) => clock(...c));
  surfAs(near, "metal", () => { for (let i = 0; i < 9; i++) near.box(200.1 + h2(i, 1) * 0.9, y + 0.95, 75.4 + h2(i, 2) * 0.8, 0.06 + h2(i, 3) * 0.1, 0.03, 0.06 + h2(i, 4) * 0.1, i % 2 ? BRASS : "#8a929e"); }); lantern(L, far, near, 202.8, y + 1.7, 73.4, { top: y + h - 0.12, i: 20, d: 8, on: "always" });
  const [bx, by, bz] = BOXED; surfAs(near, "wood", () => near.box(bx - 0.24, by, bz - 0.18, 0.48, 0.24, 0.36, "#7a2f3a").box(bx - 0.26, by + 0.1, bz - 0.2, 0.52, 0.04, 0.4, BRASS)); near.box(bx - 0.18, by + 0.24, bz - 0.12, 0.36, 0.03, 0.24, "#d9b84a").box(bx - 0.14, by + 0.27, bz - 0.06, 0.28, 0.06, 0.1, BRASS).box(bx + 0.24, by + 0.06, bz - 0.03, 0.14, 0.05, 0.05, BRASS); const l = new T.Group(), c = new Vox(); surfAs(c, "wood", () => c.box(-0.24, 0, -0.36, 0.48, 0.06, 0.36, "#8a3a46")); l.add(c.build()); l.position.set(bx, by + 0.25, bz + 0.18); L.near.add(l); lid = l;
}
let millWheel = null;
function mill(v) {
  const [, z0, , z1] = HOUSES[MILL], z = (z0 + z1) / 2, y = 4 + 2.75; surfAs(v, "wood", () => { for (const s of [-1, 1]) v.box(210.2, 4, z + s * 0.5 - 0.15, 0.3, 2.9, 0.3, WOOD[1]); v.box(210.1, y - 0.15, z - 0.15, 2, 0.3, 0.3, WOOD[0]); });
  const g = new T.Group(), q = new Vox(); q.auto = false; surfAs(q, "wood", () => { for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283, c = Math.cos(a), s = Math.sin(a); for (const e of [-0.45, 0.33]) q.box(e, c * 2.2 - 0.3, s * 2.2 - 0.3, 0.12, 0.6, 0.6, tone(WOOD[i % 3], i)); if (i % 2) q.box(-0.4, c * 2.45 - 0.2, s * 2.45 - 0.2, 0.8, 0.4, 0.4, tone(WEED[i % 4], i)); } for (let k = -7; k <= 7; k++) for (const e of [-0.42, 0.34]) q.box(e, k * 0.28 - 0.14, -0.1, 0.08, 0.3, 0.2, WOOD[1]).box(e, -0.1, k * 0.28 - 0.14, 0.08, 0.2, 0.3, WOOD[1]); q.box(-0.55, -0.3, -0.3, 1.1, 0.6, 0.6, IRON); }); g.add(q.build()); g.position.set(211.15, y, z); L.root.add(g); millWheel = g; solid(210.6, 4, z - 2.65, 1.1, 5.4, 5.3);
}
function wash(v) {
  const [x0, z0, x1, z1] = WASH, y = 2; surfAs(v, "wood", () => { for (const x of [x0, x1 - 0.24]) for (const z of [z0, z1 - 0.24]) v.box(x, y, z, 0.24, 2.6, 0.24, WOOD[1]); for (const z of [z0, z1 - 0.24]) v.box(x0, y + 2.6, z, x1 - x0, 0.22, 0.24, WOOD[0]); }); for (const x of [x0, x1 - 0.24]) for (const z of [z0, z1 - 0.24]) solid(x, y, z, 0.24, 2.6, 0.24); roofed(v, WASH, y + 2.8, 1.5, "x", ["#8a4a3c", "#7c4236", "#965444"]);
  surfAs(v, "stone", () => { v.box(x0 + 1, y, z0 + 0.9, 4, 0.62, 0.3, "#a5a098").box(x0 + 1, y, z0 + 3, 4, 0.62, 0.3, "#a5a098").box(x0 + 1, y, z0 + 1.2, 0.3, 0.62, 1.8, "#a5a098").box(x0 + 4.7, y, z0 + 1.2, 0.3, 0.62, 1.8, "#a5a098").box(x0 + 1.3, y, z0 + 1.2, 3.4, 0.42, 1.8, "#3f7ca6"); }); solid(x0 + 1, y, z0 + 0.9, 4, 0.62, 2.4);
}
/* --- the sluices: a column of iron, a red wheel one turns with both hands --- */
const spin = [], spun = [0, 0, 0];
function wheels(v) { WHEELS.forEach(([x, y, z], i) => { const w = new T.Group(), q = new Vox(), ax = x - (i ? 0 : 1.1), az = z - (i ? 0.9 : 0); surfAs(v, "metal", () => v.box(ax - 0.34, y, az - 0.34, 0.68, 0.22, 0.68, "#2b2b35").box(ax - 0.17, y + 0.22, az - 0.17, 0.34, 0.95, 0.34, "#4a5260").box(ax - 0.25, y + 1.1, az - 0.25, 0.5, 0.22, 0.5, BRASS).box(ax - 0.05, y + 1.3, az - 0.05, 0.1, 0.2, 0.1, "#8a929e")); solid(ax - 0.4, y, az - 0.4, 0.8, 1.5, 0.8);
  q.auto = false; surfAs(q, "metal", () => { for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283; q.box(Math.cos(a) * 0.46 - 0.09, 0, Math.sin(a) * 0.46 - 0.09, 0.18, 0.1, 0.18, k % 4 ? "#b8413a" : "#d8584a"); } for (const s of [-1, 1]) q.box(s > 0 ? 0.08 : -0.42, 0.01, -0.04, 0.34, 0.07, 0.08, "#a63a34").box(-0.04, 0.01, s > 0 ? 0.08 : -0.42, 0.08, 0.07, 0.34, "#a63a34"); q.box(-0.1, -0.02, -0.1, 0.2, 0.16, 0.2, BRASS); }); w.add(q.build()); w.position.set(ax, y + 1.46, az); L.root.add(w); spin.push(w); }); }

/* --- the water. Three sheets, one under the other: the deeper a thing lies, the bluer it gets. All go down together --- */
const sheet = []; let level = LEVELS[0], gates = 0, done = false; const flow = [0, 0, 0], falling = []; let strands = null, basin = null;
let drift = null; // its own copy of the game's water: the look dresses the first material that holds the original (look/water.js)
const calm = (m) => { m.castShadow = false; m.raycast = () => { /* the pointer goes through */ }; return m; };
function sheets() {
  drift = water.clone();   const [x0, z0, x1, z1] = [DAM.x1 - 0.2, 37.5, 221.5, 90.5], g = new T.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (x1 - x0)) / 8, (uv.getY(i) * (z1 - z0)) / 8);
  for (const [d, o] of [[0, 0.5], [0.9, 0.42], [2.4, 0.55]]) { const m = calm(new T.Mesh(g, new T.MeshLambertMaterial({ map: drift, color: d ? "#7fa8b8" : "#ffffff", transparent: true, opacity: o, depthWrite: false, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor }))); m.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); m.userData.d = d; m.renderOrder = 6 - d; m.receiveShadow = !d; L.root.add(m); sheet.push(m); }
  const p = new T.PlaneGeometry(5.6, 13.1).rotateX(-Math.PI / 2), u = p.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 0.7, u.getY(i) * 1.64); basin = calm(new T.Mesh(p, new T.MeshLambertMaterial({ map: drift }))); basin.position.set(173.1, 0.2, 47.9); basin.receiveShadow = true; L.root.add(basin);
}
// what each sluice sends down the dam's face: strands, some before the others, that bend outwards
function falls() {
  strands = pixTex(32, 64, (c) => { c.fillStyle = "#5f9ec4"; c.fillRect(0, 0, 32, 64); for (let i = 0; i < 90; i++) { c.fillStyle = ["#3f86b8", "#8fc4e0", "#cfeaf6", "#ffffff"][i % 7 > 3 ? i % 3 : i % 4]; const x = Math.floor(h2(i, 1) * 32), y = Math.floor(h2(i, 2) * 64), l = 5 + Math.floor(h2(i, 3) * 22); for (const o of [0, -64]) c.fillRect(x, y + o, 1 + (i % 4 === 0), l); } }); strands.wrapS = strands.wrapT = T.RepeatWrapping;
  const mat = new T.MeshLambertMaterial({ map: strands, emissive: "#ffffff", emissiveMap: strands, emissiveIntensity: 0.16, side: T.DoubleSide });
  for (const [z, y] of MOUTHS) { const p = [], n = [], u = [], R = 6; for (let s = 0; s < 6; s++) { const a = z - 0.96 + s * 0.32, b = a + 0.33, o = ((s * 7) % 3) * 0.11, at = (k) => { const t = k / R; return [DAM.x0 - 0.1 - o - Math.sqrt(t) * 0.95, t * (y + 0.5) * -1]; }; for (let k = 0; k < R; k++) { const [x0, y0] = at(k), [x1, y1] = at(k + 1); for (const [x, q, w] of [[x0, y0, a], [x1, y1, a], [x1, y1, b], [x0, y0, a], [x1, y1, b], [x0, y0, b]]) { p.push(x, q, w); n.push(-0.9, 0.44, 0); u.push(w / 2 + o, q / 4); } for (const w of [a, b]) for (const [x, q, e] of [[x0, y0, 0], [x1, y1, 0], [x1 + 0.3, y1, 1], [x0, y0, 0], [x1 + 0.3, y1, 1], [x0 + 0.3, y0, 1]]) { p.push(x, q, w); n.push(0, 0, w === a ? -1 : 1); u.push(e * 0.15 + o, q / 4); } } }
    const g = new T.BufferGeometry(); for (const [k, a, s] of [["position", p, 3], ["normal", n, 3], ["uv", u, 2]]) g.setAttribute(k, new T.Float32BufferAttribute(a, s)); const m = calm(new T.Mesh(g, mat)); m.position.set(0, y + 0.5, 0); L.root.add(m); falling.push(m); }
}
function runs(dt) { // the level, the sheets, the falls
  const to = LEVELS[gates], v = (Math.abs(LEVELS[0] - LEVELS[1]) / SECONDS) * dt; level = level > to ? Math.max(to, level - v) : Math.min(to, level + v); if (level > to - 0.05 && level < to + 0.05) level = to;
  for (const m of sheet) { m.position.y = level - m.userData.d + (REDUCED || m.userData.d ? 0 : Math.sin(simT * 0.8) * 0.03); m.visible = m.position.y > -0.1; } let any = 0;
  flow.forEach((k, i) => { flow[i] = k += ((gates > i ? (i === 2 || done || gates === i + 1 || level > to + 0.1 ? 1 : 0.55) : 0) - k) * (1 - Math.exp(-dt * 1.8)); const m = falling[i]; m.visible = k > 0.03; m.scale.y = Math.min(1, k * 1.6); any = Math.max(any, k); });
  basin.visible = any > 0.02; basin.position.y = 0.03 + 0.17 * clamp(any * 1.4); if (!REDUCED) strands.offset.y = (simT * 0.9) % 1; drift.offset.copy(water.offset);
}

/* --- what shines once it is awake --- */
let glass = null, top = null, drops = null, paper = null, arch = null, wake = -1, bow = 0;
function shining() {
  glass = new Lit(L.root, panes.length, new T.BoxGeometry(1.02, 1.02, 0.1), PICTURES.pane(), { glow: 1.3, asleep: "#1d2c33", halo: 2.6 }); panes.forEach((p, i) => glass.put(i, p.x, p.y, p.z, p.turn)); glass.end();
  top = new Lit(L.root, 1, SHAPES.house(), PICTURES.house(), { glow: 2.1, asleep: "#26343a", halo: 10 }); top.put(0, TOWER.x, TOWER.top + 1.27, TOWER.z, 0, 0.62, 0.94, 0.62).end();
  light(L, TOWER.x, TOWER.top + 0.4, TOWER.z, 60, 30, "#ffcf7a", () => (wake > 0 ? 0.35 + 0.65 * L_.lamp : 0)); for (const [x, y, z] of [[186.4, 2.8, 58], [196.6, 4.6, 69], [209, 6.8, 58.6], [194, 2.6, 80], [209.4, 6.6, 72.6], [205.4, 4.4, 79]]) light(L, x, y, z, 26, 14, "#ffc06a", () => clamp((wake - Math.hypot(x - TOWER.x, z - TOWER.z) / 9) * 1.2) * (0.25 + 0.75 * L_.lamp));
}
function rainbow() { // seven bands, in blocks of a quarter of a metre, over the falls
  const R = 15, g = new T.PlaneGeometry(2 * R + 2, R + 1).rotateY(-Math.PI / 2), m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: { k: { value: 0 }, grow: { value: 0 }, t: { value: 0 } },
    vertexShader: `varying vec2 q; void main() { q = (uv - vec2(0.5, 0.0)) * vec2(${2 * R + 2}.0, ${R + 1}.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float k, grow, t; varying vec2 q; vec3 band(float i) { return i < 1.0 ? vec3(0.55, 0.3, 1.0) : i < 2.0 ? vec3(0.28, 0.45, 1.0) : i < 3.0 ? vec3(0.2, 0.85, 1.0) : i < 4.0 ? vec3(0.3, 1.0, 0.45) : i < 5.0 ? vec3(1.0, 0.92, 0.3) : i < 6.0 ? vec3(1.0, 0.58, 0.2) : vec3(1.0, 0.26, 0.25); }
      void main() { vec2 p = (floor(q * 4.0) + 0.5) / 4.0; float r = length(p), i = floor((r - 11.3) / 0.5), a = atan(p.y, p.x) / 3.1416; if (i < 0.0 || i > 6.0 || a > grow) discard;
        float foot = smoothstep(0.0, 0.16, a) * smoothstep(1.0, 0.84, a), twinkle = 0.86 + 0.14 * sin(p.x * 2.1 + p.y * 1.7 - t * 1.6), e = k * (0.35 + 0.65 * foot) * twinkle; gl_FragColor = vec4(band(i) * e, e * 0.5); }` });
  m.userData.own = true; arch = calm(new T.Mesh(g, m)); arch.position.set(173.6, (R + 1) / 2 + 0.2, 48); arch.renderOrder = 19; L.root.add(arch);
}
const flock = Array.from({ length: 18 }, (_, i) => ({ a: h2(i, 1) * 6.283, r: 5 + h2(i, 2) * 9, up: 3 + h2(i, 3) * 8, v: 0.5 + h2(i, 4) * 0.4 }));
function shine(t) {
  const day = 1 - 0.3 * (1 - L_.lamp); panes.forEach((p, i) => glass.shine(i, wake < 0 ? 0 : smooth((wake - p.far / 9) / 0.35) * (day + 0.7 * Math.exp(-Math.max(0, wake - p.far / 9) * 1.6)), i % 5 ? "#ffffff" : "#ffd9a0", 0.28)); glass.end(); top.shine(0, wake < 0 ? 0 : clamp(wake * 1.4) * (1 + 0.05 * Math.sin(simT * 2)), "#ffd98a", 0.7).end();
  const u = arch.material.uniforms; u.k.value = (0.5 - 0.24 * L_.lamp) * clamp(bow * 2); u.grow.value = out(bow) * 1.01; u.t.value = REDUCED ? 0 : simT % 1000; arch.visible = bow > 0.01;
  drops.begin(); paper.begin(); const now = REDUCED ? 0.4 : simT, p = player.position, deep = bed(p.x, p.z), wading = deep !== null && level - FLOAT > deep && p.y < level;
  if (wading) for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, c = (now * 0.7 + (i % 2) * 0.5) % 1, r = 0.45 + c * 0.9; paper.put(p.x + Math.cos(a) * r, level + 0.03, p.z + Math.sin(a) * r, 0.16 * (1 - c), 0.03, 0.2 * (1 - c), "#d9eef8", -a); } // rings around who swims
  flow.forEach((k, i) => { if (k > 0.1) for (let j = 0; j < 20; j++) { const q = (now * 1.3 + h2(j, i)) % 1, a = h2(i, j + 5) * 6.283, z = MOUTHS[i][0] + (h2(j, 9) - 0.5) * 2, s = 0.16 * (1 - q) * k; paper.put(174.7 + Math.cos(a) * q * 1.1, 0.25 + q * 1.5 * (1 - q) * (1 + h2(j, 2)), z + Math.sin(a) * q * 0.8, s, s, s, j % 3 ? "#e8f6fc" : "#a8d4ea", a); } });
  if (wake > 1) { const { x, z } = FOUNTAIN; for (let i = 0; i < 44; i++) { const q = (now * 0.9 + i / 44) % 1, a = i * 2.4, r = i % 3 ? 0.55 + q * 0.75 : q * 0.5, y = i % 3 ? 1.9 + q * 0.5 - q * q * 1.9 : 2.4 + 2.6 * q * (1 - q) * 1.2 - q * 0.5; drops.put(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.11, 0.15, 0.11, i % 2 ? "#bfe6f8" : "#7fc0e6", a); } }
  if (t !== null) ring(t); drops.end(); paper.end();
}

/* --- the finish. The bell rings for the first time in a hundred years; at each stroke a ring of light goes out over the roofs and the windows wake where it passes; birds leave the
   tower; then, from the kingdom's side, the falls and the rainbow that grows over them --- */
const K = { toll: [1, 2.9, 4.8, 7.6], cut: 6.9, bow: 7.3, door: 8.6, sign: 9.6, len: 13.8 };
function ring(t) {
  for (const from of K.toll) { const u = t - from; if (u < 0 || u > 4) continue; const r = u * 9; for (let i = 0; i < 64; i++) { const a = (i / 64) * 6.283 + from, x = TOWER.x + Math.cos(a) * r, z = TOWER.z + Math.sin(a) * r, s = 0.24 * (1 - u / 4) * (0.6 + 0.4 * h2(i, 1)); if (x > 181 && x < 219 && z < 87 && z > 41) drops.put(x, 9.6 - 2.4 * smooth(u / 3) + Math.sin(a * 5 + u * 3) * 0.3, z, s, s * 1.5, s, i % 3 ? "#ffd98a" : "#fff4d8", a, 0.2); } }
  const u = t - K.toll[0]; if (u > 0) for (const b of flock) { const e = smooth(u / 2.4), a = b.a + u * b.v, x = TOWER.x + Math.cos(a) * (b.r + u * 0.8) * e, z = TOWER.z + Math.sin(a) * (b.r + u * 0.8) * e, y = TOWER.belfry + 1 + b.up * e, f = Math.sin(simT * 13 + b.a * 9), h = -a - Math.PI / 2; for (const s of [-1, 1]) paper.put(x + Math.cos(a) * s * 0.24, y + f * 0.13, z + Math.sin(a) * s * 0.24, 0.44, 0.05 + Math.abs(f) * 0.16, 0.26, "#f6f2e8", h); paper.put(x, y, z, 0.2, 0.16, 0.5, "#e2dccf", h); }
}
let show = null, said = 0, swing = 0, hauled = 0, tune = 0;
function ringBell() {
  hauled = 1; if (done) { swing = 1; play("toll", null, 0.6); return; } const k = kept("sunken"), first = !k.done; k.done = true; k.gates = 3; keep();
  if (REDUCED) { done = true; wake = 99; bow = 1; play("toll", null, 0.6); return; }
  show = ceremony({ len: K.len, draw: finish, night: 0.9, done: () => { show = null; done = true; wake = 99; bow = 1; },
    keys: [[0.9, 182.4, 2.2, 50.4, 187, 8.6, 43.6], [2.6, 183.2, 8.4, 53.5, 187.8, 12.2, 43.4], [4.6, 183.6, 13.4, 73, 197, 3.6, 57], ...[0.03, 0.02].map((q) => [K.cut - q, 185, 15, 83, 203, 3, 60]), ...[0, 0.01].map((q) => [K.cut + q, 150, 6, 62, 176, 8.5, 49]), [9, 145, 7.4, 64, 176, 10.6, 50], [K.len, 139, 8.6, 66.5, 176, 15, 52]],
    cues: [[0, () => play("gather", null, 0.35)], ...K.toll.map((t, i) => [t, () => { swing = 1; hauled = 1; play("toll", null, i === 3 ? 0.35 : 0.6); }]), [1.2, () => play("vault", null, 0.35)], [K.cut - 0.25, () => cineDip()], [K.bow, () => play("crown", null, 0.5)], [K.door, () => play("dock", null, 0.3)]],
    sign: { at: K.sign, title: "Le village respire", counts: [["3 / 3", "vannes"], [String(HOUSES.length), "maisons"]], date: "", say: first ? "Ses fenêtres restent allumées, et la porte du barrage est ouverte." : "Ses fenêtres sont de nouveau allumées." } });
}
function finish(t) { wake = t < K.toll[0] ? -1 : t - K.toll[0]; bow = clamp((t - K.bow) / 2); }

/* --- what one does --- */
const by = (p, [x, y, z], r = 1.6) => Math.abs(p.y - y) < 0.9 && Math.hypot(p.x - x, p.z - z) < r;
function offer() {
  const p = player.position; if (show) return null; const still = level === LEVELS[gates];
  if (gates < 3 && still && by(p, WHEELS[gates])) return { text: "tourner la vanne", run: turn }; if (done && still && by(p, WHEELS[0])) return { text: "refermer les vannes", run: refill };
  if (gates === 3 && still && by(p, ROPE, 1.7)) return { text: "sonner la cloche", run: ringBell };
  if (shopOpen > 0.5 && p.distanceTo(BOXD.at) < BOXD.r && inShop(p)) return { text: "ouvrir la boîte à musique", run: () => { kept("sunken").box = true; keep(); said = 9; tune = 6.4; play("music-box", null, 0.7); burst(BOXD.at.clone().setY(3.3), "#ffd98a", 12, 1.6); } }; return null;
}
function turn() { const i = gates++; const k = kept("sunken"); k.gates = gates; keep(); play("sluice", null, 0.6, 1 - i * 0.05); setTimeout(() => play("drain", null, 0.55, 1 - i * 0.06), 500); burst(new T.Vector3(WHEELS[i][0], WHEELS[i][1] + 1.4, WHEELS[i][2]), "#9fd0f0", 14, 2.2); }
function refill() { gates = 0; done = false; wake = -1; bow = 0; kept("sunken").gates = 0; keep(); play("sluice", null, 0.6, 0.85); setTimeout(() => play("drain", null, 0.4, 0.8), 400); }
const WHERE = ["", "La deuxième vanne est au fond du village, près de la roue du moulin.", "La troisième est au lavoir, sur la terrasse du milieu.", "La place est sèche. La corde de la cloche pend au pied du clocher."];
function note() {
  if (said > 0) return BOXD.text(); if (show) return null; const p = player.position; if (gates && !done && hintFor > 0) return WHERE[gates];
  if (!gates && by(p, [178, DAM.top, 50], 12)) return "Un village est là-dessous. La première vanne est sur le barrage."; if (gates === 3 && !done && by(p, [184, 0, 47], 9)) return "Il ne manque que la cloche."; if (!done && p.x < 176 && p.x > 172 && Math.abs(p.z - 81.5) < 2) return "Cette porte se ferme de l'autre côté."; return null;
}
let hintFor = 0, heard = 0, shopOpen = 0, wet = false, wheelV = 0;
function step(dt, close) {
  const t = show && playing() === show ? show.t : null; if (t !== null) show.step(); const p = player.position, seen = Math.hypot(cam.position.x - 186, cam.position.z - 62) < 260; if (said > 0) said -= dt; if (tune > 0) tune -= dt;
  if (gates !== heard) { heard = gates; hintFor = 14; } if (hintFor > 0 && close) hintFor -= dt; if (!S.tp) runs(dt); if (t === null && done) wake = Math.min(99, wake + dt);
  // what turns, opens and swings
  spin.forEach((w, i) => { const to = gates > i ? Math.PI * 4 : 0; spun[i] += Math.max(-4 * dt, Math.min(4 * dt, to - spun[i])); w.rotation.y = spun[i]; }); wheelV += (((level < 6.9 && level > LEVELS[gates]) || done ? 0.5 : 0) - wheelV) * (1 - Math.exp(-dt)); if (!REDUCED) millWheel.rotation.x += wheelV * dt;
  swing *= Math.exp(-dt * 0.3); bell.rotation.x = REDUCED ? 0 : Math.sin(simT * 3.3) * 0.75 * swing; hauled = Math.max(0, hauled - dt * 1.1); pull.position.y = 1.1 - 0.5 * Math.sin(hauled * Math.PI);
  const open = level < 1.9 ? 1 : 0; shopOpen += (open - shopOpen) * (1 - Math.exp(-dt * 2)); shopDoor.rotation.y = -1.7 * shopOpen; Object.assign(shopSolid, shopOpen > 0.5 ? { 1: -90, 4: -89 } : { 1: 2, 4: 4.3 }); leafDoor.rotation.y = 1.5 * smooth(bow * 1.2); Object.assign(doorSolid, bow > 0.5 ? { 1: -90, 4: -89 } : { 1: 0, 4: DOOR.h }); lid.rotation.x = -1.5 * smooth(Math.min(tune, 6.4 - tune) * 2); if (close) hands.forEach((h, i) => { h.rotation.z -= dt * 0.02 * (1 + (i % 3)); });
  if (show) { player.rotation.y = Math.atan2(TOWER.x - p.x, TOWER.z - p.z); const l = player.userData.limbs; if (l && t < 2) l[2].rotation.x = l[3].rotation.x = -2.6 + 1.2 * Math.sin(hauled * Math.PI); }
  const b = bed(p.x, p.z), now = b !== null && level - FLOAT > b && p.y < level - FLOAT + 0.1; if (now && !wet && PH.ground && level === LEVELS[gates]) play("splash", null, 0.5); wet = now;
  if (seen) shine(t); else { drops.begin(); drops.end(); paper.begin(); paper.end(); } hud(close && !show && gates > 0 && gates < 3 && p.x > 170 ? [["Vannes", `${gates} / 3`]] : null);
}
