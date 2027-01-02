import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, h2, sh, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_FAM, NS_M, set_NS_M } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { camRoom, camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { fiche } from "../ui/info-sheet.js";
import { keep, kept, lamp, lantern, light, mix, nearWay, outing, raise, rope as cord, seat, sign, soft, tone, way } from "./outings.js";
import { play } from "./outings-sounds.js";
import { tipBox } from "./surroundings.js";

/* ---------- the great hollow tree (a trial: trial/trials/grand-arbre.ts) ----------
   In the rust woods, east of the trail: a trunk one walks into, a stair winding up its inside, a way along its boughs, a hut that looks over the
   whole kingdom, and a rope to come down by. The trunk is made of cells of a metre, and each one stops you where you see it. */
const CX = 131, CZ = 18, IN = 5.2, OUT = 9, TOP = 25, FLOOR = 0; // the hollow's radius, the trunk's, its height
const WAY = [[95.6, 20], [104, 21.5], [113, 19], [121.5, 18]];
const HUT = [112, 12.5, 119, 19.5], DECK = 21.6, ROPE = [110.7, 16]; // the hut's floor: [x0, z0, x1, z1], its height, where the rope hangs
const L = outing({
  id: "grand-arbre", name: "Le grand arbre creux", at: [CX, CZ], r: 20, box: [94, -6, 154, 44], flat: [[116, 3, 146, 33]],
  felled: (x, z) => Math.hypot(x - CX, z - CZ) < 17 || nearWay(WAY, 3.6)(x, z) || Math.hypot(x - 115, z - 16) < 8,
  under: (p) => (p.y > 0.3 && Math.hypot(p.x - 124, p.z - CZ) < 24 ? "wood" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const ACORN = { name: "Le gland d'or", at: { x: 141.6, y: DECK - 0.2, z: 6.4 }, r: 1.7, hint: "Au bout de la branche où personne ne va", text: () => "Un gland d'or, posé dans un nid. L'arbre entier est sorti d'un gland pareil, il y a très longtemps." };

const BARK = ["#5a3a24", "#4f3320", "#644229", "#573822"], DARK = ["#6b4a30", "#5f4129", "#765336"], RUST = ["#c8622a", "#d9772b", "#a84a22", "#e0913a", "#b3402a", "#d9a53a"];
const bark = (fn) => { const was = NS_M; set_NS_M({ def: NS_FAM.bark2, pick: (hex, x, y, z, w, h, d) => (h >= Math.max(w, d) ? NS_FAM.bark2 : NS_FAM.bark2h) }); try { fn(); } finally { set_NS_M(was); } };
const leaf = (fn) => { const was = NS_M; set_NS_M({ def: NS_FAM.leaf3 }); try { fn(); } finally { set_NS_M(was); } };

export function* init() {
  yield* raise(L, function* (v, far, near) { bark(() => trunk(v, near)); yield; bark(() => roots(v)); yield; bark(() => boughs(v)); yield; yield* stair(v, near); yield; inside(v, far, near); yield; walk(v, far); yield; hut(v, far, near); yield; crown(v, far); yield; way(v, WAY, 1.4); yield; for (const [x, z] of [[101.5, 18.6], [112, 22], [119.4, 13.6], [120.4, 22.8]]) lamp(L, v, x, z); yield; });
  yield; sign(L, 97.6, 23.6, "Le grand arbre", [113, 19]); yield; motes(); yield;
  camRoom({ name: "le grand arbre" }, { box: [CX - IN + 0.3, FLOOR, CZ - IN + 0.3, CX + IN - 0.3, TOP - 1.4, CZ + IN - 0.3], gates: [{ s: "w", a0: CZ - 1.2, a1: CZ + 1.2, y1: 3.6, depth: 3 }, { s: "n", a0: CX - 1.2, a1: CX + 1.2, y1: 23.6, depth: 3 }], under: true, far: 9 });
  hall = { name: "la cabane", closed: true }; camRoom(hall, { box: [HUT[0] - 2.3, DECK, HUT[1] + 0.6, HUT[2] - 0.3, DECK + 3.4, HUT[3] - 0.5], gates: [{ s: "n", a0: 115.4, a1: 117.4, y1: DECK + 2.4, depth: 1 }], under: true, far: 7 });
  camVolume({ name: "branches", in: (p) => p.y > 18 && Math.hypot(p.x - 124, p.z - CZ) < 26, dist: 11, pitch: [0.05, 0.75] });
  L.offer = () => (rope ? null : near(ROPE[0], ROPE[1], 1.9, DECK) ? { text: "descendre par la corde", run: slide } : !kept("tree").acorn && player.position.distanceTo(ACORN.at) < ACORN.r ? { text: "ramasser le gland d'or", run: acorn, secret: true } : null);
  L.note = () => (said > 0 ? ACORN.text() : null); L.step = step;
}
const near = (x, z, r, y) => Math.abs(player.position.y - y) < 1.2 && Math.hypot(player.position.x - x, player.position.z - z) < r;

/* --- the trunk: cells of a metre, two high; only the faces that show --- */
const flute = (a) => 0.55 * Math.sin(a * 5 + 0.7) + 0.35 * Math.sin(a * 9 + 2.1);
const outer = (a, y) => OUT - 0.9 + flute(a) + 2.4 * Math.exp(-y / 2.6) + Math.max(0, y - 19) * 0.16 - 0.035 * Math.min(y, 19);
const door = (x, y, z) => (x < CX && Math.abs(z - CZ) < 1.5 && y < 4 && (y < 3 || Math.abs(z - CZ) < 1)) || (z < CZ && Math.abs(x - CX) < 1.5 && y > 19.9 && y < 24);
const knot = (x, y, z) => [[-7, 11, 3], [6, 8, -4], [3, 15, 7], [-4, 16, -6], [7, 18, 2]].some(([a, b, c]) => Math.abs(x - CX - a) < 1.6 && Math.abs(y - b) < 1.1 && Math.abs(z - CZ - c) < 1.6); // windows the wind made
const full = (i, k, j) => { const x = i + 0.5, z = j + 0.5, y = k * 2 + 1, u = x - CX, w = z - CZ, d = Math.hypot(u, w); return k >= 0 && y < TOP && d > IN - 0.35 && d < outer(Math.atan2(w, u), y) && !door(x, y, z) && !knot(x, y, z); };
function trunk(v, near) {
  v.auto = false;
  for (let i = CX - 12; i < CX + 12; i++) for (let j = CZ - 12; j < CZ + 12; j++) for (let k = 0; k * 2 < TOP; k++) {
    if (!full(i, k, j)) continue; const f = (full(i + 1, k, j) ? 0 : 1) | (full(i - 1, k, j) ? 0 : 2) | (full(i, k + 1, j) ? 0 : 4) | (full(i, k - 1, j) || !k ? 0 : 8) | (full(i, k, j + 1) ? 0 : 16) | (full(i, k, j - 1) ? 0 : 32); if (!f) continue;
    const d = Math.hypot(i + 0.5 - CX, j + 0.5 - CZ), inner = d < IN + 0.8; v.box(i, k * 2, j, 1, 2, 1, tone(mix(inner ? DARK : BARK, i * 3 + j, k), i, j + k, 0.08), false, f);
    // ribs of bark, moss on the north side and low down
    if (!inner && h2(i * 1.7 + k, j) > 0.5) { const a = Math.atan2(j + 0.5 - CZ, i + 0.5 - CX), x = i + 0.5 + Math.cos(a) * 0.45, z = j + 0.5 + Math.sin(a) * 0.45; near.box(x - 0.2, k * 2 + h2(j, k) * 0.6, z - 0.2, 0.42, 1.5, 0.42, tone(BARK[0], j, i + k, 0.18)); }
  }
  leaf(() => { for (let n = 0; n < 150; n++) { const a = h2(n, 3) * 6.28, y = h2(n, 5) ** 2 * 15, r = skin(a, y, true), s = 0.3 + h2(n, 8) * 0.7; if (r === null || (Math.sin(a) > 0.35 && y > 2)) continue; const x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r; if (Math.hypot(Math.min(0, x - CX + 4), z - CZ) < 2.4 && y < 4.6) continue; near.box(x - s / 2, y, z - s / 2, s, 0.3 + h2(n, 2) * 0.9, s, mix(["#4f7a3a", "#5f8a40", "#44702f"], n)); } });
  v.auto = true;
  // for the camera alone, in the thick of the wood: it never enters what is 1.5 thick, and a cell is 1 (camera.js, CAM_THICK)
  const q = (x0, y0, z0, x1, y1, z1) => solid(CX + x0, y0, CZ + z0, x1 - x0, y1 - y0, z1 - z0), a = 3.6, i = 5, o = 6.5;
  q(i, 0, -a, o, TOP, a); q(-a, 0, i, a, TOP, o); for (const [s, t] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) q(s > 0 ? a : -a - 1.5, 0, t > 0 ? a : -a - 1.5, s > 0 ? a + 1.5 : -a, TOP, t > 0 ? a + 1.5 : -a);
  q(-o, 0, -a, -i, TOP, -2); q(-o, 0, 2, -i, TOP, a); q(-o, 4, -2, -i, TOP, 2); q(-a, 0, -o, -2, TOP, -i); q(2, 0, -o, a, TOP, -i); q(-2, 0, -o, 2, 20, -i);
}
// how far from the middle the wood begins, seen from inside (out = false) or from outside, at that bearing and height
function skin(a, y, out) { for (let n = 0; n < 130; n++) { const r = out ? 15 - n * 0.1 : 3.6 + n * 0.1, x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r; if (full(Math.floor(x), Math.floor(y / 2), Math.floor(z))) return r; } return null; }
// roots: they leave the foot, sink and turn; none before the door
function roots(v) {
  for (let n = 0; n < 9; n++) { let a = (n / 9) * 6.283 + 0.35 + (h2(n, 1) - 0.5) * 0.3; if (Math.abs(Math.abs(a - Math.PI)) < 0.5) continue; const len = 5 + h2(n, 4) * 5; let x = CX + Math.cos(a) * 8.2, z = CZ + Math.sin(a) * 8.2;
    for (let t = 0; t < len; t += 0.7) { const u = 1 - t / len, w = 0.7 + u * 1.5, h = 0.3 + u * u * 2.5; v.box(x - w / 2, -0.3, z - w / 2, w, h + 0.3, w, tone(mix(BARK, n, t), t, n, 0.08)); a += (h2(n, t + 9) - 0.5) * 0.5; x += Math.cos(a) * 0.7; z += Math.sin(a) * 0.7; } }
}
// a bough: boxes along a line, thinner and thinner
function bough(v, pts, w0, w1) {
  v.auto = false; let n = 0; const all = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1], p[2] - pts[i][2]), 0); let gone = 0;
  for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), m = Math.ceil(l / 0.8); for (let k = 0; k < m; k++) { const t = k / m, w = w0 + (w1 - w0) * ((gone + t * l) / all), j = (h2(n, 3) - 0.5) * 0.2; v.box(a[0] + (b[0] - a[0]) * t - w / 2 + j, a[1] + (b[1] - a[1]) * t - w / 2, a[2] + (b[2] - a[2]) * t - w / 2 - j, w, w, w, tone(mix(BARK, n, i), n, i, 0.08)); n++; } gone += l; }
  v.auto = true;
}
const LIMBS = [[[136, 20, 20], [143, 25, 24], [148, 29, 27]], [[133, 21, 24], [136, 26, 31], [138, 30, 36]], [[126, 20, 23], [121, 25, 29], [117, 29, 33]], [[136, 21, 13], [144, 26, 9], [149, 30, 7]], [[131, 23, 18], [130, 29, 18], [128, 34, 17]], [[127, 22, 14], [121, 27, 7], [118, 30, 3]], [[125, 15, 17], [120, 18.4, 16.6], [115, 20.6, 16.2]], [[126, 14, 21], [121, 18, 20], [117, 20.6, 18.5]]];
function boughs(v) { LIMBS.forEach((p, i) => bough(v, p, i > 5 ? 1.5 : 2.4, i > 5 ? 0.8 : 1)); }

/* --- inside: a stair carved round the wall, twice less a third of a turn; what lives there ---
   A step is 0.3 high (0.36 is climbed without a jump) and TURN wide: 0.57 m where one walks. It is cut in squares of a quarter of a metre, drawn and
   solid alike; its body goes 0.45 down, into the step under it, so that the whole flight is one piece held by the trunk. */
const RISE = 0.3, STEPS = 70, EDGE = 2.7, A0 = Math.PI - 0.42, TURN = (A0 + 2.5 * Math.PI - 0.34) / STEPS, LAND = STEPS * RISE + 0.06, RAIL = 0.95;
const stepA = (i) => A0 - TURN * (i + 0.5), stepY = (i) => (i + 1) * RISE;
function* stair(v, near) {
  const Q = 0.25, N = 22, cells = Array.from({ length: STEPS }, () => []);
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) { const x = (i + 0.5) * Q, z = (j + 0.5) * Q, d = Math.hypot(x, z); if (d < EDGE || d > IN + 0.1) continue; let n = (A0 - Math.atan2(z, x)) / TURN; while (n < 0) n += (2 * Math.PI) / TURN; for (; n < STEPS; n += (2 * Math.PI) / TURN) cells[Math.floor(n)].push([i, j]); }
  v.auto = false; for (const [n, list] of cells.entries()) { if (!(n % 8)) yield;
    const y = stepY(n), a = stepA(n), along = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? 0 : 1, rows = new Map(); for (const c of list) { const k = c[1 - along]; if (rows.has(k)) rows.get(k).push(c[along]); else rows.set(k, [c[along]]); }
    for (const [k, r] of rows) { r.sort((p, q) => p - q); for (let s = 0, e; s < r.length; s = e + 1) { e = s; while (r[e + 1] === r[e] + 1) e++; const p = r[s] * Q, l = (r[e] - r[s] + 1) * Q, [x, z, w, d] = along ? [k * Q, p, Q, l] : [p, k * Q, l, Q], foot = n < 6 ? 0 : y - 0.45;
      bark(() => v.box(CX + x, foot, CZ + z, w, y - 0.1 - foot, d, tone(DARK[n % 3], n, 4, 0.05))); surfAs(v, "wood", () => v.box(CX + x, y - 0.1, CZ + z, w, 0.1, d, tone(n % 2 ? "#b08450" : "#a47845", n, 1, 0.04))); } }
    // a baluster a step, its foot in the wood
    const [bx, bz] = [CX + Math.cos(a) * (EDGE + 0.28), CZ + Math.sin(a) * (EDGE + 0.28)]; v.box(bx - 0.055, y - 0.08, bz - 0.055, 0.11, RAIL + 0.08, 0.11, n % 2 ? "#5f3f26" : "#54371f");
  }
  yield;
  // the handrail: one piece from baluster to baluster, at the slope of the flight
  const at = (n, h) => { const a = stepA(n), r = EDGE + 0.28; return [CX + Math.cos(a) * r, stepY(n) + h, CZ + Math.sin(a) * r]; }; for (let n = 0; n < STEPS - 1; n++) cord(L, at(n, RAIL), at(n + 1, RAIL), { w: 0.15, col: "#c79a62" });
  // the newel where it starts, the landing at the door up there, railed on the two sides that give on the void
  const [x0, , z0] = at(-0.9, 0); v.box(x0 - 0.17, 0, z0 - 0.17, 0.34, 1.5, 0.34, "#5f3f26").box(x0 - 0.23, 1.5, z0 - 0.23, 0.46, 0.12, 0.46, "#c79a62"); cord(L, [x0, 1.35, z0], at(0, RAIL), { w: 0.15, col: "#c79a62" });
  const zi = CZ - EDGE, zo = CZ - 8.6, x1 = CX - 1.45; bark(() => v.box(x1, LAND - 1.1, zo, 2.9, 1, zi - zo, DARK[0])); surfAs(v, "wood", () => { for (let z = zo; z < zi - 0.01; z += 0.4) v.box(x1, LAND - 0.1, z, 2.9, 0.1, Math.min(0.385, zi - z), tone(Math.round(z * 2.5) % 2 ? "#b08450" : "#a47845", z, 1, 0.04)); });
  const post = (x, z) => v.box(x - 0.06, LAND - 0.05, z - 0.06, 0.12, RAIL + 0.1, 0.12, "#5f3f26"); for (let i = 0; i <= 6; i++) post(CX - 1.38 + i * 0.44, zi - 0.1); for (let i = 1; i <= 5; i++) post(CX - 1.38, zi - 0.1 - i * 0.44);
  v.box(CX - 1.46, LAND + RAIL, zi - 0.18, 2.9, 0.13, 0.16, "#c79a62").box(CX - 1.46, LAND + RAIL, zi - 2.5, 0.16, 0.13, 2.35, "#c79a62"); cord(L, at(STEPS - 1, RAIL), [CX + 1.3, LAND + RAIL + 0.06, zi - 0.1], { w: 0.15, col: "#c79a62" });
  v.auto = true; yield;
  // lanterns on the wall where the flight is darkest, half way between those of the chain
  for (const n of [13, 33, 55]) { const a = stepA(n), y = stepY(n) + 2.3, r = skin(a, y, false); const x = CX + Math.cos(a) * (r - 0.45), z = CZ + Math.sin(a) * (r - 0.45); near.box(Math.min(x, x + Math.cos(a) * 0.9) - 0.04, y + 0.75, Math.min(z, z + Math.sin(a) * 0.9) - 0.04, Math.abs(Math.cos(a)) * 0.9 + 0.08, 0.08, Math.abs(Math.sin(a)) * 0.9 + 0.08, "#2b2b35"); lantern(L, near, near, x, y, z, { top: y + 0.8, i: 20, d: 9 }); }
}
// the height of the flight over a place, the nearest above `y` under it: what hangs on the wall stays out of the way
const flightAt = (a) => { let n = (A0 - a) / TURN; while (n < 0) n += (2 * Math.PI) / TURN; const out = []; for (; n < STEPS + 3; n += (2 * Math.PI) / TURN) out.push(stepY(n)); return out; };
function inside(v, far, near) {
  v.auto = false; for (let x = -5; x < 5; x++) for (let z = -5; z < 5; z++) if (Math.hypot(x + 0.5, z + 0.5) < IN + 0.4) v.top(CX + x, 0.03, CZ + z, 1, 1, mix(["#5a4028", "#64482e", "#533a24"], x, z)); for (let x = -9; x < -4; x++) for (const z of [-1, 0]) v.top(CX + x, 0.035, CZ + z, 1, 1, "#7a5f3e"); v.auto = true;
  leaf(() => { for (let i = 0; i < 60; i++) { const a = h2(i, 7) * 6.28, d = h2(i, 9) * 2.4; near.box(CX + Math.cos(a) * d - 0.3, 0.03, CZ + Math.sin(a) * d - 0.3, 0.6, 0.06 + h2(i, 1) * 0.05, 0.6, mix(["#4f7a3a", "#5f8a40", "#44702f"], i)); } });
  // a table made of a stump, three stools, a book left open, a kettle
  v.box(CX - 0.8, 0, CZ + 0.4, 1.6, 0.85, 1.6, "#6b4527").box(CX - 0.9, 0.85, CZ + 0.3, 1.8, 0.12, 1.8, "#a8875a"); for (const [x, z] of [[-1.9, 1], [1.3, 1.2], [-0.3, -0.6]]) v.box(CX + x, 0, CZ + z, 0.6, 0.5, 0.6, "#7a5a3a"); near.box(CX - 0.5, 0.98, CZ + 0.7, 0.42, 0.05, 0.55, "#f3f0e7").box(CX - 0.07, 0.98, CZ + 0.7, 0.42, 0.05, 0.55, "#e9e4d6").box(CX + 0.4, 0.97, CZ + 1.3, 0.3, 0.28, 0.3, "#b8862e");
  // lanterns on a chain down the middle, a ceiling where the wood closes, mushrooms that glow up the wall
  for (const [y, top] of [[5, 11.5], [11.5, 18], [18, TOP - 0.9]]) lantern(L, far, near, CX, y, CZ, { top, s: 1.7, i: 34, d: 16 });
  bark(() => { v.auto = false; for (let x = -7; x < 7; x++) for (let z = -7; z < 7; z++) { const d = Math.hypot(x + 0.5, z + 0.5); if (d < 7.2) v.box(CX + x, TOP - 1.2 + h2(x, z) * 0.5, CZ + z, 1, 1.6 - d * 0.08, 1, mix(DARK, x, z)); } v.auto = true; }); solid(CX - 5, TOP - 1.2, CZ - 5, 10, 1.4, 10);
  for (let i = 0; i < 40; i++) { const a = h2(i, 21) * 6.28, y = 1 + h2(i, 23) * 21, r = skin(a, y, false), s = 0.3 + h2(i, 2) * 0.5; if (r === null || r > IN + 0.9 || flightAt(a).some((f) => y > f - 0.9 && y < f + 2.2)) continue; const x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r; near.box(x - s / 2, y, z - s / 2, s, 0.12, s, mix(["#5fe8d8", "#8ff0c8", "#ffb0e0"], i), true); near.box(x - s / 4, y - 0.16, z - s / 4, s / 2, 0.16, s / 2, "#dfe8e4"); }
  // the door's frame and its lantern
  const dx = CX - OUT - 0.9; v.box(dx, 0, CZ - 2, 0.6, 3.9, 0.55, "#7a5a3a").box(dx, 0, CZ + 1.45, 0.6, 3.9, 0.55, "#7a5a3a").box(dx - 0.1, 0, CZ - 2.1, 0.8, 0.45, 0.75, "#5a3a1e").box(dx - 0.1, 0, CZ + 1.35, 0.8, 0.45, 0.75, "#5a3a1e"); v.auto = false; v.box(dx - 0.1, 3.8, CZ - 2.3, 3.4, 0.45, 4.6, "#8a6a45").box(dx - 0.25, 4.25, CZ - 1.4, 3.4, 0.22, 2.8, "#6b4a2e"); v.auto = true;
  near.box(dx - 0.55, 3.5, CZ + 1.68, 0.6, 0.08, 0.08, "#2b2b35"); lantern(L, far, near, dx - 0.45, 2.7, CZ + 1.72, { top: 3.55, on: "lamp", i: 22, d: 13 });
  tipBox(CX - 0.9, 0, CZ + 0.3, 1.8, 1.3, 1.8, () => fiche("La table du bas", "Quelqu'un lisait ici. L'escalier monte jusqu'aux branches."));
}

/* --- out on the boughs: a log, a bridge of planks and ropes, and a bough nobody takes --- */
const PATH = [[131, 10.4, DECK - 0.55], [130.4, 7.4, DECK - 0.4], [125.6, 5.4, DECK - 0.3], [118.6, 8, DECK - 0.15], [116.4, 12.8, DECK]], SIDE = [[131.4, 8.2, DECK - 0.4], [136.4, 5.6, DECK - 0.3], [141.6, 6.4, DECK - 0.2]];
function planks(v, far, pts, w, kind) {
  let n = 0; for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.ceil(l / 0.5), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    for (let k = 0; k < m; k++, n++) { const t = k / m, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = a[2] + (b[2] - a[2]) * t, log = kind(i); v.auto = false; if (log) bark(() => v.box(x - w / 2, y - 1.1, z - w / 2, w, 1.1, w, tone(mix(BARK, n, i), n, 2, 0.07))); else surfAs(v, "wood", () => v.box(x - w / 2, y - 0.16 - (n % 2) * 0.012, z - w / 2, w, 0.16, w, tone(n % 2 ? "#8a6a45" : "#7a5a3a", n, 5)));
      v.auto = true; solid(x - w / 2, y - (log ? 1.1 : 0.3), z - w / 2, w, log ? 1.1 : 0.3, w);
    }
    // a rope on each side from post to post, hanging a little
    if (!kind(i)) for (const s of [-1, 1]) { const m = Math.max(1, Math.round(l / 2.4)), at = (t) => [a[0] + (b[0] - a[0]) * t + nx * s * (w / 2 - 0.03), a[2] + (b[2] - a[2]) * t, a[1] + (b[1] - a[1]) * t + nz * s * (w / 2 - 0.03)]; for (let k = 0; k <= m; k++) { const [x, y, z] = at(k / m); v.box(x - 0.08, y - 0.3, z - 0.08, 0.16, 1.4, 0.16, "#5a3a1e"); if (k) { const p = at((k - 1) / m); cord(L, [p[0], p[1] + 1, p[2]], [x, y + 1, z], { sag: 0.14, w: 0.08 }); cord(L, [p[0], p[1] + 0.5, p[2]], [x, y + 0.5, z], { sag: 0.1, w: 0.06 }); } } } }
}
function walk(v, far) {
  planks(v, far, PATH, 1.9, (i) => i < 2); planks(v, far, SIDE, 1.5, () => true); bough(v, [[128, 17, 11], [127, 20, 7], [122, 20.4, 5.6]], 1.6, 0.9);
  // the nest at its end
  const { x, y, z } = ACORN.at; v.auto = false; for (let i = 0; i < 16; i++) { const a = i * 0.3927; v.box(x + 0.4 + Math.cos(a) * 0.7 - 0.22, y, z + Math.sin(a) * 0.7 - 0.22, 0.44, 0.3 + h2(i, 2) * 0.12, 0.44, mix(["#a8875a", "#8a6a45", "#c4a06a"], i)); } v.box(x - 0.1, y - 0.02, z - 0.5, 1, 0.1, 1, "#9a7a4e"); v.auto = true;
  far.box(x + 0.26, y + 0.06, z - 0.15, 0.3, 0.06, 0.3, "#f5d76e", true).box(x + 0.2, y + 0.12, z - 0.21, 0.42, 0.34, 0.42, "#f5d76e", true); far.box(x + 0.15, y + 0.46, z - 0.26, 0.52, 0.12, 0.52, "#a8742a").box(x + 0.22, y + 0.58, z - 0.19, 0.38, 0.08, 0.38, "#8a5c20").box(x + 0.37, y + 0.66, z - 0.04, 0.08, 0.14, 0.08, "#5a3a1e"); light(L, x + 0.4, y + 0.9, z, 7, 5, "#ffd76e", "always");
}

/* --- the hut: a floor on two boughs, three walls, a roof of thatch, a balcony that looks west over everything --- */
function hut(v, far, near) {
  const [x0, z0, x1, z1] = HUT, y = DECK, w = "#8a6238";
  v.auto = false; surfAs(v, "wood", () => { for (let z = z0; z < z1; z += 0.5) v.box(x0 - 2.4, y - 0.25, z, x1 - x0 + 2.4, 0.25, 0.49, tone(z % 1 ? "#8a6a45" : "#7d5e3b", z, 1)); }); for (const z of [z0 + 0.8, z1 - 1.4]) v.box(x0 - 2.2, y - 0.8, z, x1 - x0 + 2, 0.55, 0.6, "#4a2f18"); v.auto = true; solid(x0 - 2.4, y - 0.8, z0, x1 - x0 + 2.4, 0.8, z1 - z0);
  // walls of the room (x 113.6 to 118.6), open to the balcony, a door on the north where the bridge comes
  const a = 113.4, b = 118.8, c = z0 + 0.5, d = z1 - 0.4, H = 3; const board = (x, z, ww, dd, h0 = 0, h1 = H) => { v.auto = false; surfAs(v, "wood", () => v.box(x, y + h0, z, ww, h1 - h0, dd, tone(w, x * 3, z * 2))); v.auto = true; };
  for (let x = a; x < b; x += 0.6) { board(x, d, 0.58, 0.22); if (Math.abs(x + 0.3 - 116.4) > 1) board(x, c, 0.58, 0.22); else board(x, c, 0.58, 0.22, 2.4, H); } for (let z = c; z < d; z += 0.6) { const win = z > c + 1.6 && z < c + 4; board(b, z, 0.22, 0.58, 0, win ? 1 : H); if (win) board(b, z, 0.22, 0.58, 2.2, H); }
  solid(a, y, d, b - a, H, 0.25); solid(a, y, c, 1.9, H, 0.25); solid(117.5, y, c, b - 117.5, H, 0.25); solid(b, y, c, 0.25, H, d - c); far.box(b + 0.08, y + 1, c + 1.8, 0.06, 1.2, 2.4, "#ffcf7a", "lit");
  for (const [x, z] of [[a - 0.1, c - 0.1], [a - 0.1, d], [b, c - 0.1], [b, d]]) v.box(x, y, z, 0.35, H + 0.2, 0.35, "#4a2f18");
  // the roof: thatch in steps, a small stack that leans
  v.auto = false; surfAs(v, "thatch", () => { for (let k = 0; k < 7; k++) { const o = 1.1 - k * 0.55; v.box(a - 0.5 - 0.3 * (k < 2 ? 1 : 0), y + H + k * 0.42, c - o, b - a + 1.1, 0.46, d - c + 2 * o, tone("#c9a24a", k, 2, 0.07)); } }); v.box(a - 0.7, y + H + 2.85, (c + d) / 2 - 0.45, b - a + 1.6, 0.25, 0.9, "#8a6238").box(117.4, y + H + 1, 17.6, 0.8, 2.6, 0.8, "#6b6b75").box(117.3, y + H + 3.6, 17.5, 1, 0.2, 1, "#55555f"); v.auto = true;
  // inside: a hammock, a chest, a shelf, a carpet, the lantern
  v.box(117.4, y, 14.2, 1.2, 0.8, 0.8, "#6b4527"); surfAs(near, "cloth", () => { near.box(114, y + 0.01, 14, 2.8, 0.04, 3.2, "#7a2a34").box(114.3, y + 0.05, 14.3, 2.2, 0.02, 2.6, "#c98a4a"); });
  hammock(v, near, y, H);
  for (let i = 0; i < 6; i++) near.box(118.3, y + 1.5, 13.4 + i * 0.16, 0.3, 0.36 + h2(i, 4) * 0.12, 0.14, mix(["#b3202f", "#1d4f7a", "#1f6a45", "#d9b84a"], i)); near.box(118.25, y + 1.42, 13.2, 0.5, 0.08, 1.4, "#5a3a1e");
  lantern(L, far, near, 116.2, y + 2.2, 15.8, { top: y + H + 0.1, i: 24, d: 12 });
  // the balcony: its rail, a bench, a spyglass on its stand, the beam and its rope
  const r0 = x0 - 2.4; for (let z = z0; z <= z1; z += 1.4) if (Math.abs(z - ROPE[1]) > 1.2) v.box(r0, y, z - 0.07, 0.14, 1.05, 0.14, "#5a3a1e"); v.auto = false; for (const [p, q] of [[z0, ROPE[1] - 1], [ROPE[1] + 1, z1]]) { v.box(r0 - 0.03, y + 1, p, 0.2, 0.12, q - p, "#a8875a"); solid(r0, y, p, 0.16, 1.1, q - p); } for (const z of [z0, z1 - 0.14]) { v.box(r0, y + 1, z, a - r0, 0.12, 0.18, "#a8875a"); solid(r0, y, z, a - r0, 1.1, 0.14); for (let x = r0 + 1; x < a; x += 1.1) v.box(x, y, z, 0.12, 1.02, 0.12, "#5a3a1e"); }
  v.auto = true; v.box(111.4, y, 18.1, 1.8, 0.45, 0.6, "#7a5a3a"); seat(112.3, y + 0.45, 18.3, Math.PI, 1.8);
  v.auto = false; v.box(r0 - 1.2, y + 3, ROPE[1] - 0.12, 5, 0.26, 0.26, "#4a2f18"); v.auto = true; soft(() => { for (let q = 0.6; q < y + 3; q += 1.25) far.box(ROPE[0] - 1.5, q, ROPE[1] - 0.05, 0.1, Math.min(1.25, y + 3.1 - q), 0.1, "#c9b083"); for (let q = 2; q < y; q += 3.4) far.box(ROPE[0] - 1.56, q, ROPE[1] - 0.11, 0.22, 0.24, 0.22, "#a8875a"); });
  tipBox(ROPE[0] - 1.58, y - 1.5, ROPE[1] - 0.13, 0.26, 4.4, 0.26, () => fiche("La corde", "Pour redescendre d'un trait."));
  spyglass(v, near, y);
}

// two posts from floor to beam, a ring on each, ropes that fan out to a bar, and between the bars a striped cloth that sags with its edges up
function hammock(v, near, y, H) {
  const z = 18.15, x0 = 113.9, x1 = 118.45, a = 114.7, b = 117.65, up = 1.95, hang = 1.28, sag = 0.56, W = 1.04, N = 26, M = 7;
  for (const x of [x0, x1]) { v.box(x - 0.11, y, z - 0.11, 0.22, H, 0.22, "#5a3a1e").box(x - 0.17, y, z - 0.17, 0.34, 0.16, 0.34, "#4a2f18").box(x - 0.17, y + H - 0.3, z - 0.17, 0.34, 0.14, 0.34, "#4a2f18"); near.box(x - 0.13, y + up - 0.07, z - 0.13, 0.26, 0.14, 0.26, "#3a3a44"); }
  for (const [p, e, s] of [[x0 + 0.13, a, 1], [x1 - 0.13, b, -1]]) { near.box(p - (s > 0 ? 0 : 0.1), y + up - 0.05, z - 0.03, 0.1, 0.1, 0.06, "#8a929e"); surfAs(near, "wood", () => near.box(e - 0.035, y + hang - 0.035, z - W / 2 - 0.07, 0.07, 0.07, W + 0.14, "#8a6238")); for (let k = 0; k < 5; k++) cord(L, [p + s * 0.07, y + up, z], [e, y + hang, z - W / 2 + 0.04 + (k * (W - 0.08)) / 4], { w: 0.035, col: "#d9c48a" }); }
  soft(() => surfAs(near, "cloth", () => { for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const t = (i + 0.5) / N, c = ((j + 0.5) / M) * 2 - 1, low = Math.sin(t * Math.PI), d = (b - a) / N, h = hang - sag * low * (1 - 0.34 * c * c) - 0.03; near.box(a + i * d - 0.004, y + h - 0.06, z - W / 2 + (j * W) / M, d + 0.008, 0.11, W / M + 0.004, j === 0 || j === M - 1 ? "#e9e4d6" : [1, 4].includes(i % 6) ? "#f0e6cc" : tone(Math.floor(i / 6) % 2 ? "#3f6a72" : "#b8503a", i, j, 0.05)); }
    near.box(a + 0.34, y + hang - 0.33, z - 0.3, 0.36, 0.16, 0.6, "#f3ecd8").box(a + 0.3, y + hang - 0.3, z - 0.26, 0.44, 0.1, 0.52, "#e4dac0"); }));
  solid(a, y + 0.55, z - W / 2, b - a, 0.75, W);
}
// what one looks through from up there: a brass spyglass on three legs, a plate with the hut's name on its tray
const GLASS = [110.9, 13.7];
function spyglass(v, near, y) {
  const [x, z] = GLASS, BR = "#c9a24a"; for (const [a, b] of [[-0.3, -0.24], [-0.3, 0.24], [0.34, 0]]) for (let k = 0; k < 8; k++) { const t = k / 8; v.box(x + a * (1 - t) - 0.035, y + k * 0.15, z + b * (1 - t) - 0.035, 0.07, 0.155, 0.07, "#5a3a1e"); }
  near.box(x - 0.11, y + 1.18, z - 0.11, 0.22, 0.1, 0.22, "#3a3a44").box(x - 0.05, y + 1.26, z - 0.05, 0.1, 0.12, 0.1, BR);
  for (const [a, l, r, c] of [[-0.72, 0.1, 0.11, "#e0bc62"], [-0.63, 0.44, 0.085, "#7a2f2a"], [-0.2, 0.06, 0.1, BR], [-0.15, 0.4, 0.07, BR], [0.24, 0.05, 0.085, "#e0bc62"], [0.28, 0.24, 0.052, BR], [0.5, 0.06, 0.07, "#2b2b35"]]) near.box(x + a, y + 1.46 - r - a * 0.06, z - r, l, 2 * r, 2 * r, c);
  solid(x - 0.3, y, z - 0.25, 0.6, 1.5, 0.5); tipBox(x - 0.78, y + 1.1, z - 0.16, 1.4, 0.54, 0.32, () => fiche("La cabane", "Tout le Royaume tient dans la fenêtre."));
}

/* --- the crown: heaps of leaves at the end of each limb and over the trunk, thin over the hut so that it keeps its view --- */
function crown(v, far) {
  const heaps = [[131, 31, 18, 8.5], [139, 29, 25, 6], [148, 30, 27, 5.5], [138, 31, 36, 5.5], [131, 28.5, 29, 5.5], [117, 30.4, 32, 5.4], [123, 30.5, 26, 5], [148, 31, 7, 5.6], [140, 30, 12, 6], [118, 31.6, 4, 5], [126, 31, 8, 5.4], [128, 36.5, 17, 6.5], [135, 35, 22, 5.5], [115, 32.6, 17, 5.2], [122, 34, 17, 5.6], [146, 27, 18, 4.6]];
  v.auto = false; leaf(() => heaps.forEach(([x, y, z, r], n) => {
    const c0 = RUST[n % RUST.length]; v.box(x - r * 0.62, y - r * 0.32, z - r * 0.62, r * 1.24, r * 0.72, r * 1.24, tone(c0, n, 1)); v.box(x - r * 0.42, y + r * 0.36, z - r * 0.42, r * 0.84, r * 0.34, r * 0.84, sh(c0, 1.14));
    for (let i = 0; i < 22; i++) { const a = i * 2.4 + n, t = h2(i, n), u = t * 2 - 1, q = Math.sqrt(1 - u * u * 0.7), s = r * (0.26 + h2(n, i) * 0.24), px = x + Math.cos(a) * r * 0.72 * q, pz = z + Math.sin(a) * r * 0.72 * q, py = y + u * r * 0.42; v.box(px - s / 2, py - s * 0.35, pz - s / 2, s, s * 0.72, s, tone(h2(i, n + 4) > 0.75 ? RUST[(n + 1) % RUST.length] : c0, i, n, 0.13)); if (i % 2) far.box(px - s * 0.28, py + s * 0.37, pz - s * 0.28, s * 0.56, s * 0.2, s * 0.56, sh(c0, 1.22)); }
  })); v.auto = true;
  // what fell from it
  for (let i = 0; i < 220; i++) { const a = h2(i, 31) * 6.28, d = 8 + h2(i, 33) * 12, x = CX + Math.cos(a) * d, z = CZ + Math.sin(a) * d; if (x > 117 && x < 145 && z > 4 && z < 32) far.top(x, 0.035, z, 0.34, 0.3, RUST[i % 6]); }
}

/* --- leaves that fall and lights that float, the rope, the acorn --- */
const N = 40, M4 = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), ONE = new T.Vector3(1, 1, 1); let falling = null, sparks = null, said = 0;
function motes() {
  falling = new T.InstancedMesh(new T.BoxGeometry(0.3, 0.03, 0.26), new T.MeshLambertMaterial({ color: "#ffffff" }), N); const c = new T.Color(); for (let i = 0; i < N; i++) falling.setColorAt(i, c.set(RUST[i % 6])); falling.frustumCulled = false; falling.raycast = () => { /* the pointer goes through */ }; L.near.add(falling);
  sparks = new T.InstancedMesh(new T.BoxGeometry(0.07, 0.07, 0.07), new T.MeshBasicMaterial({ color: "#ffe9a0" }), 34); sparks.frustumCulled = false; sparks.raycast = falling.raycast; L.near.add(sparks);
}
function acorn() { kept("tree").acorn = true; keep(); said = 8; play("harp-5", null, 0.55); burst(V(ACORN.at.x + 0.4, ACORN.at.y + 0.8, ACORN.at.z), "#f5d76e", 22, 3); }
let rope = 0, hall = null; // the hut is a room only for whoever is up there, not for who walks under it
function slide() { rope = 1; player.position.x = ROPE[0] - 1.85; player.position.z = ROPE[1]; player.rotation.y = -Math.PI / 2; play("leaves", null, 0.4); }
function step(dt, close) {
  if (said > 0) said -= dt; hall.closed = player.position.y < DECK - 1 || rope > 0;
  if (rope) { const p = player.position; p.x = ROPE[0] - 1.85; p.z = ROPE[1]; p.y = Math.max(0, p.y - 8 * dt); PH.vy = 0; PH.ground = false; const l = player.userData.limbs; if (l) { l[2].rotation.x = l[3].rotation.x = -2.8; } if (p.y < 0.4 || S.tp || S.intro) { rope = 0; play("landing", null, 0.4); } }
  if (!L.near.visible || !close) return; const t = REDUCED ? 0 : simT;
  for (let i = 0; i < N; i++) { const s = 0.5 + h2(i, 2) * 0.5, q = (t * s * 0.045 + h2(i, 1)) % 1, a = h2(i, 4) * 6.28, r = 8 + h2(i, 6) * 13; E.set(t * s * 1.6 + i, i, t * s); falling.setMatrixAt(i, M4.compose(P.set(CX + Math.cos(a) * r + Math.sin(q * 14 + i) * 1.1, 29 - q * 29, CZ + Math.sin(a) * r + Math.cos(q * 11 + i)), Q.setFromEuler(E), ONE)); } falling.instanceMatrix.needsUpdate = true;
  Q.identity(); for (let i = 0; i < 34; i++) { const a = h2(i, 8) * 6.28 + t * 0.12 * (i % 2 ? 1 : -1), r = 0.6 + h2(i, 3) * 2.2; sparks.setMatrixAt(i, M4.compose(P.set(CX + Math.cos(a) * r, 1 + ((h2(i, 5) * 22 + t * 0.25) % 22), CZ + Math.sin(a) * r), Q, ONE)); } sparks.instanceMatrix.needsUpdate = true;
}
