import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, Vox, cam, h2, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_FAM, NS_M, set_NS_M } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { camRoom, camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { MH, mIdx } from "./land.js";
import { L_ } from "./lights.js";
import { MORE } from "./more-hook.js";
import { fillHollows, hud, keep, kept, lamp, lantern, light, mix, nearWay, outing, raise, seat, sign, tone, way } from "./outings.js";
import { play } from "./outings-sounds.js";
import { tipBox } from "./surroundings.js";

/* ---------- the abandoned observatory (a trial: trial/trials/observatoire.ts) ----------
   A shelf cut in the range above the black pines, TOP high, reached by a flight in two legs along the cliff. In the round room a capstan turns the whole
   dome: six figures wait in the sky, each at its own bearing. One that stays in the slit a moment is found, and is drawn in gold on the ceiling. */
const CX = 142, CZ = -160, TOP = 22, F = TOP + 0.3, R = 8.6, WALL = 4.6, SHELF = 13.4; // the floor inside, the dome's radius, how high it starts, the shelf's radius
const LEG = { x0: 108, x1: 136, z0: -140, z1: -136, y: 16.8 }, LEG2 = { x0: 136, x1: 140, z0: -148, z1: -140 };
const WAY = [[97.4, -127.4], [101, -131], [104.6, -136], [108.6, -138]];
const LEDGE = [8, 14, 20, 28, 38, 48, 58], cells = new Set(), rim = new Set();
const open = (x, z) => (x > 104 && x < 144 && z > -140 && z < -124) || (x > LEG2.x0 && x < LEG2.x1 && z > LEG2.z0 && z < LEG2.z1), shelf = (x, z) => Math.hypot(x - CX, z - CZ) < SHELF && z < LEG2.z0;
const L = outing({
  id: "observatoire", name: "L'observatoire abandonné", at: [CX, CZ], r: 14, box: [94, -180, 164, -122], flat: [[102, -142, 142, -126]],
  inside: (p) => p.y > TOP - 1 && Math.hypot(p.x - CX, p.z - CZ) < 15, seen: 150,
  taken: (x, z) => cells.has(mIdx(x, z)) || rim.has(mIdx(x, z)),
  carve() { // the foot of the flight becomes meadow, the shelf is levelled, the rock around is stepped to both
    const zero = [], flat = []; for (let x = 82; x < 190; x += 4) for (let z = -210; z < -110; z += 4) { const k = mIdx(x, z); if (k < 0) continue; if (shelf(x, z)) { flat.push([x, z]); MH[k] = TOP; cells.add(k); } else if (open(x, z)) { zero.push([x, z]); if (MH[k]) { MH[k] = 0; cells.add(k); } } }
    for (let x = 82; x < 190; x += 4) for (let z = -210; z < -110; z += 4) { const k = mIdx(x, z); if (k < 0 || !MH[k] || cells.has(k)) continue; const d = (l) => Math.round(Math.min(...l.map(([a, b]) => Math.hypot(a - x, b - z))) / 4), a = d(zero), b = d(flat), n = 2 * Math.round(h2(x * 0.37, z * 0.61) * 2 - 1); if (b <= 3 || a <= 1) rim.add(k); if (a <= LEDGE.length) MH[k] = Math.max(4, Math.min(MH[k], LEDGE[a - 1] + n)); if (b <= 4 && (z < CZ - 2 || x > CX + 6)) MH[k] = Math.max(MH[k], TOP + [6, 12, 18, 24][b - 1] + n); else if (b <= 2) MH[k] = Math.min(MH[k], TOP - 4); }
    const around = new Map(); for (let x = 82; x < 190; x += 4) for (let z = -210; z < -110; z += 4) { const k = mIdx(x, z); if (k >= 0 && !cells.has(k)) around.set(k, [x, z]); }
    fillHollows(around, (x, z) => x > LEG2.x0 && x < LEG2.x1 && z > LEG2.z0 && z < LEG2.z1); // the second leg stands there, a wall
  },
  felled: (x, z) => (x > 103 && x < 164 && z < -125) || nearWay(WAY, 3)(x, z),
  under: (p) => (p.y > TOP - 0.5 && Math.hypot(p.x - CX, p.z - CZ) < R - 0.6 ? "wood" : p.y > 0.4 && p.x > 107 ? "stone" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const LENS = { name: "La lentille perdue", at: { x: CX + 6.4, y: TOP, z: CZ - 8.4 }, r: 1.7, hint: "Derrière la coupole, dans l'herbe", text: () => "Une lentille grosse comme une assiette. En la tournant vers le château, on compte les fenêtres." };
// the figures: a name, a bearing, stars [across, up] from -1 to 1, the lines between them
const FIGURES = [
  { name: "La Clé", a: 0.6, s: [[-0.9, 0], [-0.5, 0.5], [-0.1, 0], [-0.5, -0.5], [0.9, 0], [0.55, 0], [0.55, -0.5], [0.9, -0.5]], l: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 5], [5, 4], [5, 6], [4, 7]] },
  { name: "La Couronne", a: 1.75, s: [[-0.9, 0.5], [-0.7, -0.6], [0.7, -0.6], [0.9, 0.5], [0.4, 0], [0, 0.8], [-0.4, 0]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0]] },
  { name: "Le Chat", a: 2.6, s: [[-0.7, 0.9], [-0.7, -0.1], [-0.3, -0.7], [0.3, -0.7], [0.7, -0.1], [0.7, 0.9], [0.3, 0.45], [-0.3, 0.45]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0]] },
  { name: "La Lanterne", a: 3.8, s: [[0, 1], [-0.5, 0.5], [0.5, 0.5], [-0.5, -0.6], [0.5, -0.6], [0, -0.05]], l: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4]] },
  { name: "Le Moulin", a: 4.7, s: [[0, 0.2], [-0.8, 0.9], [0.8, 0.9], [-0.8, -0.45], [0.8, -0.45], [0, -1]], l: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5]] },
  { name: "L'Oiseau", a: 5.6, s: [[-1, 0.5], [-0.35, 0.1], [0, -0.4], [0.35, 0.1], [1, 0.5], [0, 0.4], [0, -0.95]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 3], [2, 6]] },
];
const PLASTER = ["#d8d2c4", "#cbc4b4", "#e2dccf"], STONE = ["#8f94a3", "#828795", "#9a9fae"], COPPER = ["#8fd3bd", "#7fc4ae", "#9fe0ca", "#74b8a3"], NIGHT = ["#1d2747", "#1a2340", "#222d50"], GOLD = "#d9b84a", IVY = ["#4f7a3a", "#5f8a40", "#3f6a33"];
const leaf = (fn) => { const was = NS_M; set_NS_M({ def: NS_FAM.leaf3 }); try { fn(); } finally { set_NS_M(was); } };
const round = (n, r, fn) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; fn(a, CX + Math.sin(a) * r, CZ + Math.cos(a) * r, i); } }, SIDES = 44, isDoor = (a, w = 0.2) => Math.min(a, Math.PI * 2 - a) < w;

export function* init() {
  yield* raise(L, function* (v, far, near) { flight(v, near); yield; terrace(v, near); yield; drum(v, far, near); yield; inside(v, far, near); yield; way(v, WAY, 1.3); yield; lamp(L, v, 101.4, -128.6); yield; lamp(L, v, 106.8, -134.4); yield; });
  yield; sign(L, 98.6, -130.2, "L'observatoire", [108, -138]); yield; skyline(); yield; dome(); yield; figures(); yield; capstan(); yield;
  room = { name: "l'observatoire", closed: true }; camRoom(room, { box: [CX - 6.4, F, CZ - 6.4, CX + 6.4, F + 8, CZ + 6.4], gates: [{ s: "s", a0: CX - 1.3, a1: CX + 1.3, y1: F + 3.2, depth: 2.4 }], under: true, far: 9 });
  camVolume({ name: "flight", in: (p) => p.y > 0.6 && p.y < TOP - 0.2 && p.x > 107 && p.x < 141 && p.z < -135 && p.z > -149, dist: 14, pitch: [0.2, 0.9] });
  L.offer = offer; L.note = () => (said > 0 ? words : null); L.step = step; MORE.look = look;
}

/* --- the flight: a masonry stair along the cliff, a landing, a second leg up to the shelf --- */
function flight(v, near) {
  const n = 56, run = (LEG.x1 - LEG.x0) / n, up = LEG.y / n, step = (x, z, w, d, y, i) => { const [e, f] = w > d ? [0.2, 0] : [0, 0.2]; /* its ends are inside the sides */ v.auto = false; surfAs(v, "stone", () => v.box(x + e, y - 0.3, z + f, w - 2 * e, 0.3, d - 2 * f, tone(mix(STONE, i, 3), i, 1, 0.07))); v.auto = true; solid(x, 0, z, w, y, d); };
  for (let i = 0; i < n; i++) step(LEG.x0 + i * run, LEG.z0, run, 4, (i + 1) * up, i);
  // its two sides: one masonry from the ground (or the rock it leans on) up to the rail's foot, courses of a metre, blind arches to the south where it is high enough
  const flank = (x, z, w, d, top, out, arch = null) => {
    const X = out[0] ? 1 : 0, s = out[0] + out[1], rock = (t) => MH[mIdx(x + w * (X ? 0.5 : t) + out[0], z + d * (X ? t : 0.5) + out[1])], foot = Math.max(0, Math.min(rock(0.01), rock(0.99)) - 1); v.auto = false;
    surfAs(v, "stone", () => { for (let y = foot; y < top - 0.01; y += 1) { const h = Math.min(1, top - y), hole = arch !== null && y < arch - 3 && y > 0.5, e = hole ? -0.35 : 0.1, lo = s > 0 ? (X ? x + w : z + d) + e - 0.5 : (X ? x : z) - e, c = tone(hole ? "#5b6070" : mix(["#7b8090", "#717685", "#868b9b"], x + z, y), x + z, y, 0.08); if (X) v.box(lo, y, z, 0.5, h, d, c); else v.box(x, y, lo, w, h, 0.5, c); } });
    v.auto = true; if (X) solid(s > 0 ? x + w - 0.4 : x - 0.1, 0, z, 0.5, top, d); else solid(x, 0, s > 0 ? z + d - 0.4 : z - 0.1, w, top, 0.5); };
  const rail = (x, y, z, w, d) => { surfAs(v, "stone", () => { v.auto = false; v.box(x, y - 0.4, z, w, 1.3, d, tone(STONE[1], x, z)).box(x - 0.04, y + 0.9, z - 0.04, w + 0.08, 0.16, d + 0.08, STONE[2]); v.auto = true; }); solid(x, y - 0.6, z, w, 2.6, d); };
  for (let i = 0; i < n; i += 4) for (const s of [-1, 1]) { const x = LEG.x0 + i * run, z = s < 0 ? LEG.z0 : LEG.z1 - 0.4; rail(x, (i + 4) * up, z, run * 4, 0.4); flank(x, z, run * 4, 0.4, (i + 4) * up - 0.4, [0, s], s > 0 && (i % 16 === 4 || i % 16 === 8) ? (i - (i % 16)) * up : null); }
  v.auto = false; surfAs(v, "stone", () => v.box(136, LEG.y - 0.35, -140, 3.6, 0.35, 3.6, STONE[2])); v.auto = true; solid(136, 0, -140, 4, LEG.y, 4); rail(136, LEG.y, -136.4, 4, 0.4); rail(139.6, LEG.y, -140, 0.4, 3.6); flank(136, -136.4, 4, 0.4, LEG.y - 0.4, [0, 1]); flank(139.6, -140, 0.4, 4, LEG.y - 0.4, [1, 0]);
  const m = 17, rise = (TOP - LEG.y) / m, l = 8 / m; for (let i = 0; i < m; i++) step(LEG2.x0, LEG2.z1 - (i + 1) * l, 4, l, LEG.y + (i + 1) * rise, i + 70); for (let i = 0; i < m; i += 4) for (const s of [-1, 1]) { const k = Math.min(m, i + 4), x = s < 0 ? LEG2.x0 : LEG2.x1 - 0.4, y = LEG.y + k * rise, z = LEG2.z1 - k * l; rail(x, y, z, 0.4, (k - i) * l); flank(x, z, 0.4, (k - i) * l, y - 0.4, [s, 0]); }
  // a lantern stands on the coping: in the middle of a stone of it (two metres each), at its height
  const coping = (x) => (Math.floor((x - LEG.x0) / 2) * 4 + 4) * up + 1.06;
  for (const [x, y] of [[115, coping(115)], [121, coping(121)], [129, coping(129)], [138, LEG.y + 1.06]]) { const z = LEG.z1 - 0.2; near.box(x - 0.22, y, z - 0.22, 0.44, 0.1, 0.44, "#3a3a44"); v.auto = false; v.box(x - 0.17, y + 0.1, z - 0.17, 0.34, 0.5, 0.34, "#ffc46b", "lamp"); near.box(x - 0.24, y + 0.6, z - 0.24, 0.48, 0.12, 0.48, "#3a3a44").box(x - 0.13, y + 0.72, z - 0.13, 0.26, 0.1, 0.26, "#2b2b35"); for (const s of [-1, 1]) for (const q of [-1, 1]) near.box(x + s * 0.18 - 0.03, y + 0.1, z + q * 0.18 - 0.03, 0.06, 0.5, 0.06, "#2b2b35"); v.auto = true; light(L, x, y + 0.35, z, 24, 13); }
  leaf(() => { for (let i = 0; i < 60; i++) { const x = 110 + h2(i, 11) * 25, y = ((x - 108) / 28) * LEG.y, h = 0.6 + h2(i, 12) * Math.min(4, y * 0.6), s = 0.5 + h2(i, 13) * 0.8; near.box(x, Math.max(0, y + 0.5 - h - h2(i, 14) * y * 0.4), LEG.z1 + 0.08, s, h, 0.2, mix(IVY, i)); } });
}
/* --- the shelf: paving, its parapet on the side of the void, a bench that looks over the kingdom --- */
function terrace(v, near) {
  v.auto = false; for (let x = CX - 14; x < CX + 14; x += 2) for (let z = CZ - 14; z < CZ + 14; z += 2) { const d = Math.hypot(x + 1 - CX, z + 1 - CZ); if (d > 12.4 || d < R - 1 || (h2(x, z) > 0.7 && d > 9.5)) continue; surfAs(v, "stone", () => v.box(x + 0.04, TOP - 0.1, z + 0.04, 1.92, 0.12 + h2(z, x) * 0.05, 1.92, tone(mix(STONE, x, z), x, z, 0.08))); } v.auto = true;
  // along every edge of the shelf's cells that has nothing beside it
  for (let x = CX - 16; x < CX + 18; x += 4) for (let z = CZ - 14; z < CZ + 18; z += 4) { const a = Math.floor(x / 4) * 4, b = Math.floor(z / 4) * 4; if (MH[mIdx(a + 2, b + 2)] !== TOP) continue; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const h = MH[mIdx(a + 2 + i * 4, b + 2 + j * 4)]; if (h >= TOP) continue; if (j === 1 && a >= LEG2.x0 && a < LEG2.x1 && b + 4 === LEG2.z0) continue; const w = i ? 0.5 : 4, d = i ? 4 : 0.5, px = i > 0 ? a + 3.5 : a, pz = j > 0 ? b + 3.5 : b; surfAs(v, "stone", () => { v.auto = false; v.box(px, TOP, pz, w, 0.95, d, tone(STONE[0], a, b)).box(px - 0.06, TOP + 0.95, pz - 0.06, w + 0.12, 0.18, d + 0.12, STONE[2]); v.auto = true; }); solid(px, TOP - 0.4, pz, w, 3.4, d); } }
  const s = [CX - 9.4, CZ + 6.6]; v.auto = false; surfAs(v, "wood", () => v.box(s[0] - 0.4, TOP + 0.42, s[1] - 1, 0.8, 0.12, 2, "#8a6a4a").box(s[0] - 0.3, TOP, s[1] - 0.8, 0.6, 0.42, 0.2, "#5f4632").box(s[0] - 0.3, TOP, s[1] + 0.6, 0.6, 0.42, 0.2, "#5f4632")); v.auto = true; solid(s[0] - 0.4, TOP, s[1] - 1, 0.8, 0.54, 2); seat(s[0], TOP + 0.54, s[1], -0.9, 1.6);
  leaf(() => { for (let i = 0; i < 60; i++) { const a = h2(i, 21) * 6.28, r = 9.4 + h2(i, 22) * 3, q = 0.3 + h2(i, 23) * 0.6, x = CX + Math.sin(a) * r, z = CZ + Math.cos(a) * r; if (isDoor(a, 0.4) || MH[mIdx(x, z)] !== TOP) continue; near.box(x, TOP, z, q, q * 0.8, q, mix(i % 5 ? IVY : ["#8f9be0", "#e0d08f"], i)); } });
  // the lens in the grass
  const { x, z } = LENS.at; near.box(x - 0.3, TOP + 0.02, z - 0.3, 0.6, 0.1, 0.6, GOLD).box(x - 0.22, TOP + 0.06, z - 0.22, 0.44, 0.1, 0.44, "#bfeaf5", true);
}
/* --- the round wall: pilasters, tall windows, the door on the south, the rail the dome turns on --- */
function drum(v, far, near) {
  v.auto = false;
  round(SIDES, R - 0.3, (a, x, z, i) => { if (isDoor(a)) return; const pil = i % 4 === 2, win = i % 4 === 0; for (let y = -0.6; y < WALL - 0.3; y += 0.86) { if (win && y > 0.9 && y < 3.2) continue; const s = pil ? 1.5 : 1.34, c = y < 0.2 ? STONE[1] : pil ? STONE[2] : mix(PLASTER, i, y * 3); surfAs(v, "stone", () => v.box(x - s / 2, F + y, z - s / 2, s, 0.87, s, tone(c, i, y, 0.06))); } if (win) far.box(x - 0.5, F + 1.1, z - 0.5, 1, 2.2, 1, "#ffcf7a", "lit"); });
  round(SIDES, R + 0.1, (a, x, z, i) => { surfAs(v, "stone", () => v.box(x - 0.75, F + WALL - 0.3, z - 0.75, 1.5, 0.36, 1.5, tone(STONE[2], i))); if (i % 2) near.box(x - 0.2, F + WALL - 0.6, z - 0.2, 0.4, 0.3, 0.4, STONE[1]); });
  // the porch
  surfAs(v, "stone", () => { for (const s of [-1, 1]) v.box(CX + s * 1.75 - 0.4, F - 0.3, CZ + R - 1.2, 0.8, 3.8, 2.2, STONE[2]); v.box(CX - 2.4, F + 3.2, CZ + R - 1.2, 4.8, 0.6, 2.4, STONE[1]).box(CX - 1.6, F + 3.8, CZ + R - 1, 3.2, 0.6, 2, STONE[2]).box(CX - 0.8, F + 4.4, CZ + R - 0.8, 1.6, 0.5, 1.6, STONE[1]).box(CX - 1.4, TOP - 0.1, CZ + R - 1.2, 2.8, 0.28, 2.6, STONE[0]); }); far.box(CX - 0.35, F + 3.45, CZ + R + 1.14, 0.7, 0.2, 0.12, GOLD, true);
  v.auto = true; solid(CX - 1.4, TOP - 0.1, CZ + R - 1.2, 2.8, 0.25, 2.6);
  // one leaf hangs open, the other lies on the paving
  surfAs(v, "wood", () => { v.auto = false; v.box(CX - 1.42, TOP + 0.18, CZ + R + 0.9, 0.14, 3.02, 1.2, "#6b4a30").box(CX + 3.4, TOP + 0.05, CZ + R + 1.36, 2.6, 0.14, 1.2, "#6b4a30"); /* along the wall: across it, it came out through the parapet */ v.auto = true; });
  round(SIDES, R - 0.3, (a, x, z) => { if (!isDoor(a)) solid(x - 0.68, TOP - 0.2, z - 0.68, 1.36, WALL + 0.6, 1.36); }); for (const s of [-1, 1]) solid(CX + s * 1.75 - 0.4, F - 0.3, CZ + R - 1.2, 0.8, 3.8, 2.2);
  leaf(() => { round(90, R + 0.55, (a, x, z, i) => { if (isDoor(a, 0.35) || h2(i, 31) > 0.55) return; const h = 0.8 + h2(i, 32) * 3.4, up = h2(i, 33) > 0.5, s = 0.5 + h2(i, 34) * 0.6; near.box(x - s / 2, up ? F + WALL - h : F - 0.3, z - s / 2, s, h, s, mix(IVY, i)); }); });
}
/* --- inside: boards in rings, the astronomer's table, his shelves, a globe, what fell --- */
function inside(v, far, near) {
  v.auto = false; for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) { const d = Math.hypot(x + 0.5, z + 0.5); if (d > R - 0.9) continue; surfAs(v, "wood", () => v.box(CX + x, F - 0.35, CZ + z, 1, 0.35, 0.985, d > 2.4 && d < 3.7 ? tone("#4b4f63", x, z, 0.05) : tone(mix(["#7a5a42", "#6d4f3a", "#85644a"], z, Math.floor(x / 3)), x, z, 0.06))); } v.auto = true; solid(CX - 7.4, TOP - 0.3, CZ - 7.4, 14.8, 0.6, 14.8);
  const T0 = [CX - 5.6, CZ + 2.4]; v.box(T0[0] - 0.7, F, T0[1] - 1.2, 1.3, 0.95, 2.4, "#6b4a30"); near.box(T0[0] - 0.5, F + 0.95, T0[1] - 0.9, 0.9, 0.04, 1.3, "#e9e0c8").box(T0[0] - 0.3, F + 0.99, T0[1] - 0.6, 0.5, 0.02, 0.06, "#2b3a6a").box(T0[0] - 0.1, F + 0.95, T0[1] + 0.7, 0.4, 0.22, 0.3, "#8a2f2a"); far.box(T0[0] - 0.45, F + 0.95, T0[1] + 0.55, 0.22, 0.4, 0.22, "#ffcf7a", true); light(L, T0[0] + 0.5, F + 2, T0[1], 20, 9, "#ffb45a", "always");
  for (const [a, h] of [[1.95, 2.6], [2.35, 2.2], [4.1, 2.6]]) { const x = CX + Math.sin(a) * 6.95, z = CZ + Math.cos(a) * 6.95; v.box(x - 0.6, F, z - 0.6, 1.2, h, 1.2, "#5f4632"); for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) if (h2(i, k + a * 9) > 0.25) { const q = 0.5 + h2(i, k) * 0.14; near.box(...((sx) => (sx ? [x - Math.sign(Math.sin(a)) * 0.64 - 0.06, F + 0.25 + k * 0.78, z - 0.45 + i * 0.16, 0.12, q, 0.13] : [x - 0.45 + i * 0.16, F + 0.25 + k * 0.78, z - Math.sign(Math.cos(a)) * 0.64 - 0.06, 0.13, q, 0.12]))(Math.abs(Math.sin(a)) > Math.abs(Math.cos(a))), mix(["#8a2f2a", "#2b4a7a", "#4a6a3a", "#b8903a", "#5a3a6a"], i, k + a)); } }
  // the globe of the sky on its foot
  const g = [CX + 5.7, CZ + 3.8]; v.box(g[0] - 0.4, F, g[1] - 0.4, 0.8, 0.3, 0.8, "#5f4632").box(g[0] - 0.12, F + 0.3, g[1] - 0.12, 0.24, 0.5, 0.24, GOLD); for (const [w, h] of [[0.7, 1.2], [1.05, 0.9], [1.2, 0.5]]) near.box(g[0] - w / 2, F + 1.4 - h / 2, g[1] - w / 2, w, h, w, "#24346a"); near.box(g[0] - 0.72, F + 1.36, g[1] - 0.72, 1.44, 0.08, 1.44, GOLD); solid(g[0] - 0.6, F, g[1] - 0.6, 1.2, 2, 1.2);
  tipBox(g[0] - 0.7, F, g[1] - 0.7, 1.4, 2, 1.4, () => fiche("Le globe du ciel", "Six figures y sont gravées. Le reste du ciel est resté en blanc."));
  light(L, CX, F + 5.5, CZ, 26, 13, "#7f95ff", "always"); lantern(L, far, near, CX, F + 2.5, CZ + R + 0.9, { top: F + 3.2, i: 30, d: 14, on: "lamp" }); light(L, CX, F + WALL + R + 3.2, CZ, 30, 20, "#ffe6a0"); 
}

/* --- the dome: copper outside, night inside, a slit one can see the sky through; it turns in one piece --- */
// The range stands up to 62 degrees over the room on its east side: a figure stands over the rock of its own bearing, never lower than LOWEST (43 degrees,
// over the dome's drum). CEILING: they hang under the clouds (the lowest is at 81, sky.js), which would hide them. WIDE: half a figure, in radians; the slit shows 0.15 on each side
const SLIT = 2.3, LOWEST = 0.75, CEILING = 52, WIDE = 0.13, AIR = 0.06, N_H = 72, horizon = [];
function skyline() { // the rock's height seen from the capstan, every 5 degrees, the highest of what a figure is wide
  const raw = []; for (let b = 0; b < N_H; b++) { const a = (b / N_H) * Math.PI * 2; let m = 0; for (let r = 10; r < 260; r += 2) { const k = mIdx(CX + Math.sin(a) * r, CZ + Math.cos(a) * r); if (k >= 0) m = Math.max(m, Math.atan2(MH[k] + 2 - F - 1.6, r)); } raw.push(m); } // (2: the trees and ledges on it)
  const top = raw.map((_, b) => Math.max(...[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => raw[(b + i + N_H) % N_H]))); top.forEach((_, b) => horizon.push([-3, -2, -1, 0, 1, 2, 3].reduce((t, i) => t + Math.max(LOWEST, top[(b + i + N_H) % N_H] + AIR + WIDE), 0) / 7));
}
const highAt = (a) => { const q = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * N_H, i = Math.floor(q); return horizon[i % N_H] + (horizon[(i + 1) % N_H] - horizon[i % N_H]) * (q - i); };
let shell = null, turnA = 4.25, turnV = 0;
function dome() {
  const v = new Vox(), g = new T.Group(), at = (r, el, a, s, h, c, m) => { const x = Math.sin(a) * Math.cos(el) * r, z = Math.cos(a) * Math.cos(el) * r; v.box(x - s / 2, Math.sin(el) * r - h / 2, z - s / 2, s, h, s, c, m); };
  const cut = (r, el, a) => Math.abs(Math.sin(a) * Math.cos(el) * r) < SLIT && Math.cos(a) > 0 && el > 0.06 && el < 1.4; // (whole at the very top: the finial stands there)
  for (let k = 0; k <= 11; k++) { const el = (k / 11) * 1.5, n = Math.max(4, Math.round((2 * Math.PI * R * Math.cos(el)) / 0.98)); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; if (cut(R, el, a)) continue; const rib = Math.abs(Math.sin(a * 6)) < 0.16; surfAs(v, "slate", () => at(R + (rib ? 0.14 : 0), el, a, 1.12, 1.24, rib && k < 11 ? GOLD : tone(mix(COPPER, i, k), i, k, 0.08))); at(R - 0.62, el, a, 1.02, 1.16, mix(NIGHT, i, k)); if (h2(i, k + 40) > 0.72) at(R - 1.12, el, a, 0.09, 0.09, "#f3e6b0", true); } }
  // the slit's two cheeks, the ring it turns on
  for (let k = 1; k <= 11; k++) { const el = (k / 11) * 1.42, r = R + 0.1; for (const s of [-1, 1]) v.box(s * (SLIT + 0.12) - 0.2, Math.sin(el) * r - 0.65, Math.cos(el) * r - 0.65, 0.4, 1.3, 1.3, GOLD); }
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; at(R - 0.1, 0, a, 0.95, 0.5, i % 2 ? "#b8903a" : GOLD); if (i % 2) v.box(Math.sin(a) * (R - 0.95) - 0.12, -0.35, Math.cos(a) * (R - 0.95) - 0.12, 0.24, 0.3, 0.24, "#8a6a2a"); }
  v.box(-0.5, R + 0.2, -0.5, 1, 0.7, 1, GOLD).box(-0.2, R + 0.9, -0.2, 0.4, 1.8, 0.4, GOLD).box(-0.42, R + 2.5, -0.42, 0.84, 0.84, 0.84, "#ffe6a0", true);
  // the glass, hung beside the slit
  for (let i = 0; i < 9; i++) { const t = i / 8, w = 0.55 + t * 0.4; v.box(3.5 - t * 0.5 - w / 2, 0.6 + t * 2.3, 2 + t * 4 - w / 2, w, w, 0.62, i % 3 === 2 ? GOLD : "#8a5a2a"); } v.box(3.36, -0.3, 3.2, 0.2, 1.6, 0.2, "#5b6070").box(3.36, -0.4, 3.2, 0.24, 0.24, 4.4, "#5b6070");
  g.add(v.build()); g.position.set(CX, F + WALL + 0.25, CZ); g.rotation.y = turnA; L.root.add(g); shell = g;
}
/* --- the six figures: far away in the sky, and once found in gold on the ceiling, which turns with the dome: they never cross the slit --- */
const sky = [], gold = [], WHITE_ = new T.Color("#eaf4ff"), INK = new T.Color("#1b2a63"); let ink = null;
function figures() {
  ink = new T.MeshBasicMaterial({ color: "#eaf4ff", toneMapped: false, fog: false }); const gm = new T.MeshBasicMaterial({ color: "#ffd76a", toneMapped: false, fog: false }), box = new T.BoxGeometry(1, 1, 1), O = new T.Object3D(), MID = new T.Vector3();
  const put = (f, a0, el, r, k, star, line, deep, m, to) => {
    const p = f.s.map(([x, y]) => { const e = el + y * k, a = a0 - (x * k) / Math.cos(el); return new T.Vector3(Math.sin(a) * Math.cos(e) * r, Math.sin(e) * r, Math.cos(a) * Math.cos(e) * r); }), g = new T.InstancedMesh(box, m, f.s.length + f.l.length); let n = 0;
    const bit = (w, h, l) => { O.scale.set(w, h, l); O.updateMatrix(); g.setMatrixAt(n++, O.matrix); };
    O.up.set(0, 1, 0); for (const q of p) { O.position.copy(q); O.lookAt(MID); bit(star, star, deep || star); }
    for (const [i, j] of f.l) { O.position.copy(p[i]).add(p[j]).multiplyScalar(0.5); O.up.copy(O.position).normalize(); O.lookAt(p[j]); bit(line, deep || line, p[i].distanceTo(p[j])); }
    g.raycast = () => { /* the pointer goes through */ }; g.frustumCulled = false; to.add(g); return g;
  };
  const far = new T.Group(); far.position.set(CX, F + WALL + 0.25, CZ); L.root.add(far);
  FIGURES.forEach((f, i) => {
    const e = highAt(f.a), r = CEILING / Math.sin(e + WIDE), s = put(f, f.a, e, r, WIDE, 0.022 * r, 0.006 * r, 0, ink, far); s.visible = false; sky.push(s);
    // on the ceiling: seven places round the dome, the slit has the first. Deep enough to be set in the panels, whose faces step by 0.2
    const d = put(f, ((i + 1) * Math.PI * 2) / 7, 0.62, R - 1.22, 0.24, 0.3, 0.1, 0.75, gm, shell); d.visible = !!kept("stars")[f.name]; gold.push(d);
  });
}
/* --- the capstan in the middle: four bars one pushes round --- */
let cap = null; const BAR = 2.9;
function capstan() { const v = new Vox(); surfAs(v, "wood", () => { v.box(-0.45, 0, -0.45, 0.9, 1.2, 0.9, "#6b4a30").box(-0.6, 1.15, -0.6, 1.2, 0.25, 1.2, "#5f4632").box(-BAR, 0.86, -0.09, BAR * 2, 0.18, 0.18, "#8a6a4a").box(-0.09, 0.86, -BAR, 0.18, 0.18, BAR * 2, "#8a6a4a"); }); v.box(-0.5, 0.3, -0.5, 1, 0.12, 1, GOLD).box(-0.25, 1.4, -0.25, 0.5, 0.14, 0.5, GOLD); cap = new T.Group(); cap.add(v.build()); cap.position.set(CX, F, CZ); L.root.add(cap); solid(CX - 0.6, F, CZ - 0.6, 1.2, 1.4, 1.2);
  // the bars stop you too: short boxes along each, known all round, that follow them
  for (let b = 0; b < 4; b++) for (let k = 0; k < 7; k++) bars.push({ a: (b * Math.PI) / 2, r: 0.85 + k * 0.32, q: solid(CX - BAR, F + 0.84, CZ - BAR, BAR * 2, 0.2, BAR * 2) }); hands(); }
const bars = []; let set = null;
function hands() { if (set === turnA) return; set = turnA; for (const { a, r, q } of bars) { const x = CX + Math.sin(a + turnA) * r, z = CZ + Math.cos(a + turnA) * r; q[0] = x - 0.16; q[3] = x + 0.16; q[2] = z - 0.16; q[5] = z + 0.16; } }

/* --- what one does: push, wait for a figure to stand in the slit --- */
let room = null, push = null, still = 0, said = 0, words = "", all = 0; const TAU = Math.PI * 2, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), count = () => FIGURES.filter((f) => kept("stars")[f.name]).length;
function offer() {
  const p = player.position; if (push) return { text: "lâcher la barre", run: () => { push = null; hud(null); } };
  if (Math.abs(p.y - F) < 0.6 && Math.hypot(p.x - CX, p.z - CZ) < 3.6) return { text: "pousser le cabestan", run: () => { push = { t: 0, v: 0 }; snd("metalLatch", null, 0.5); } };
  if (!kept("stars").lens && p.distanceTo(LENS.at) < LENS.r) return { text: "ramasser la lentille", secret: true, run: () => { kept("stars").lens = true; keep(); say(LENS.text()); play("harp-6", null, 0.5); burst(V(LENS.at.x, TOP + 0.4, LENS.at.z), "#bfeaf5", 18, 2.6); } }; return null;
}
// while one pushes, the camera stands low and looks up at the slit, at the height a figure would have there; it goes there and comes back in half a second
let up = 0, lean = 1; const EYE = new T.Vector3(), Q0 = new T.Quaternion(), Q1 = new T.Quaternion();
function look(dt) {
  up += ((push ? 1 : 0) - up) * (1 - Math.exp(-dt * 6)); if (up < 0.004) { up = 0; return; } const s = Math.sin(turnA), c = Math.cos(turnA);
  Q0.copy(cam.quaternion); const e = highAt(turnA), back = 5.2 - 6.2 * Math.min(1, Math.max(0, (e - LOWEST) / 0.55)); // (the higher it looks, the further forward: the top of the slit is over the capstan)
  cam.position.lerp(EYE.set(CX - s * back, F + 1.6, CZ - c * back), up); cam.lookAt(cam.position.x + s * Math.cos(e), cam.position.y + Math.sin(e), cam.position.z + c * Math.cos(e)); Q1.copy(cam.quaternion); cam.quaternion.copy(Q0).slerp(Q1, up);
}
function say(t) { words = t; said = 8; }
function found(f, i) { kept("stars")[f.name] = true; keep(); gold[i].visible = true; const n = count(); say(n === FIGURES.length ? `${f.name}, la dernière. Le plafond est complet.` : `${f.name} est au plafond.`); play(n === FIGURES.length ? "crown" : "harp-" + Math.min(8, 1 + n), null, 0.6); burst(V(CX + Math.sin(f.a) * 5, F + WALL + 5, CZ + Math.cos(f.a) * 5), "#ffd76a", 34, 4); if (n === FIGURES.length) all = 6; }
function step(dt, close) {
  if (said > 0) said -= dt; const p = player.position, inIt = p.y > TOP - 0.6 && Math.hypot(p.x - CX, p.z - CZ) < R; room.closed = !(p.y > TOP - 0.6); for (const s of sky) s.visible = inIt; if (inIt) ink.color.lerpColors(INK, WHITE_, Math.min(1, L_.lamp * 1.6)); // ink on the day, white on the night
  if (push && (S.tp || S.intro || !close)) { push = null; hud(null); } if (!close) return;
  const keys = S.keys, side = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("q") || keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  if (push) {
    if (keys.has("z") || keys.has("w") || keys.has("s") || keys.has("arrowup") || keys.has("arrowdown")) { push = null; hud(null); } // you walk away from it
  }
  // heavy to start, slow to stop
  turnV += ((push ? -side * 0.62 : 0) - turnV) * (1 - Math.exp(-dt * (side && push ? 2.2 : 3.4))); if (Math.abs(turnV) < 0.002) turnV = 0; turnA = (turnA + turnV * dt + TAU) % TAU; shell.rotation.y = turnA; cap.rotation.y = turnA; hands(); if (Math.abs(turnV) > 0.05) lean = turnV > 0 ? 1 : -1;
  if (push) {
    push.t += dt; const a = turnA + Math.PI - lean * 0.24, r = 2.35, x = CX + Math.sin(a) * r, z = CZ + Math.cos(a) * r, k = Math.min(1, dt * 9 + (push.t > 0.6 ? 1 : 0)); p.x += (x - p.x) * k; p.z += (z - p.z) * k; p.y = F; PH.vy = 0; PH.ground = true; player.rotation.y = side || Math.abs(turnV) > 0.05 ? a + (turnV >= 0 ? 1 : -1) * Math.PI / 2 : turnA;
    // the camera stays across from the slit
    S.yaw += wrap(turnA + Math.PI - S.yaw) * (1 - Math.exp(-dt * 7)); S.pitch += (0.04 - S.pitch) * (1 - Math.exp(-dt * 5)); const limbs = player.userData.limbs; if (limbs) { const w = Math.sin(simT * 8) * Math.min(0.7, Math.abs(turnV) * 1.6); limbs[0].rotation.x = w; limbs[1].rotation.x = -w; limbs[2].rotation.x = limbs[3].rotation.x = -1.35; }
    push.v -= dt; if (Math.abs(turnV) > 0.12 && push.v < 0) { push.v = 0.55; snd("creak2", null, 0.16, 0.7 + h2(simT, 1) * 0.2); }
    const i = FIGURES.findIndex((f) => Math.abs(wrap(f.a - turnA)) < 0.075); still = i >= 0 && Math.abs(turnV) < 0.2 ? still + dt : 0; if (i >= 0 && still > 0.7 && !kept("stars")[FIGURES[i].name]) found(FIGURES[i], i);
    const now = i >= 0 && kept("stars")[FIGURES[i].name] ? FIGURES[i].name : "?"; // the nearest one still to find, once it is a slit and a half away: which way to push
    const next = FIGURES.filter((f) => !kept("stars")[f.name]).map((f) => wrap(f.a - turnA)).sort((p, q) => Math.abs(p) - Math.abs(q))[0], side2 = next !== undefined && i < 0 && Math.abs(next) < 0.7 ? (next > 0 ? "à gauche" : "à droite") : null;
    hud([["Tourner", "Q et D"], ["Figures", `${count()} / ${FIGURES.length}`], side2 ? ["Une figure", side2] : ["Dans la fente", now]]);
  }
  if (all > 0) all -= dt; if (!REDUCED && L_.lamp >= 0) gold.forEach((g, i) => { const s = 1 + (all > 0 ? 0.02 * Math.sin(simT * 6 + i) : 0); g.scale.setScalar(s); });
}
