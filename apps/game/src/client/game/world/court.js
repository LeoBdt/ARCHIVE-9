import { rng } from "../engine/boot.js";
import { atOnce } from "../engine/slices.js";
import { barrel, bush, crate, flora, lantern, oak, planter } from "./land.js";
import { bench } from "./square-paving.js";
import { lay, ring, sack } from "./court-lay.js";
import { border, signpost } from "./court-borders.js";
import { RELAY, relay, writing } from "./court-relay.js";

/* ---------- « Les chemins du courrier »: a garden cut by the ways the letters really take ----------
   Nothing is drawn for show: a way is paved because something travels on it (the routes of data/flows.js), 4 m wide, the main one as wide as the
   gate. What no letter ever crosses has grown green. All the ways meet around the well. Each is lined with the flowers of the house it goes to, and
   the carriers have their yard between the two houses that send the most, the Tri and the waiting room. */
const WAYS = [ // the points are those of data/flows.js; the first is half as wide again
  [4, [0, 48], [0, -13]],
  [2, [0, 44], [8, 32], [18, 28], [26, 28]], // to the Tri
  [2, [25, 28], [16, 26], [5, 16]], // the Tri to the keep
  [2, [16, 26], [14, 10], [20, 0], [28, 0]], // the Tri to the waiting room
  [2, [0, -9], [4, -2], [12, 0], [28, 0]], // the keep to the waiting room
  [2, [28, 0], [10, 1], [-10, 1], [-26, 0]], // the waiting room to the workshop
  [2, [-25, 0], [-20, -4], [-20, -13]], // the workshop to the archives
  [2, [30, -18], [18, -18], [18, -2], [6, 6]], // the printery to the gate
  [2, [-4, 26], [-20, 28], [-36, 28]], // the spells, whose books fly out over it
];
// the flowers along each, in the same order: white for the main one, then red for the Tri, gold for the waiting room, orange for the workshop, blue for
// the archives, cream for the printery, violet for the spells
const LINED = ["white", "red", "red", "gold", "gold", "orange", "blue", "cream", "violet"];
// in front of a door, and where something stands or lands, the ground is paved
const DOORS = [[21, 17.5, 26, 37.5], [21, -6, 28, 6], [-26.5, -12, -20.5, 10], [-11, -14, 11, -8.5], [-10, -10, 9, -2.5], [-4, 38, 12, 44.5], [-36, 24, -31, 33], [10, -36, 18, -15]]; // the last: the crypt's stair
const GREEN = [-50, -12, 50, 44.5]; // from the keep's door to the gate; behind, the yard stays a yard
const HOUSES = [[26, 20, 46, 36], [28, -8, 48, 8], [-48, -10, -26, 14.5], [-46, 23, -34, 33]], APRON = 1.5;

const toSeg = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - t * dx, z - az - t * dz); };
// how far inside the paved ground (positive), or outside
const paved = (x, z) => {
  let m = 8 - ring(x, z);
  for (const [w, ...p] of WAYS) for (let i = 0; i + 1 < p.length; i++) m = Math.max(m, w - toSeg(x, z, p[i], p[i + 1]));
  const rect = ([x0, z0, x1, z1], g = 0) => { m = Math.max(m, Math.min(x - x0 + g, x1 + g - x, z - z0 + g, z1 + g - z)); };
  rect(RELAY, 0.5); DOORS.forEach((r) => rect(r)); HOUSES.forEach((r) => rect(r, APRON)); return m;
};
// Lawn, by half-metre cells: nowhere narrower than 2 m, and no green under 12 m²: they would be crumbs between two ways
let lawn = null; const cell = (x, z) => Math.floor(x * 2) * 1000 + Math.floor(z * 2);
function* sow() {
  const wide = new Map(), kept = new Set(), near = [-1, -0.5, 0, 0.5, 1]; let n = 0;
  for (let x = GREEN[0] + 0.25; x < GREEN[2]; x += 0.5) for (let z = GREEN[1] + 0.25; z < GREEN[3]; z += 0.5) { if (!(n++ & 15)) yield; if (paved(x, z) <= 0 && near.some((a) => near.some((b) => Math.hypot(a, b) <= 1 && paved(x + a, z + b) <= -1))) wide.set(cell(x, z), [x, z]); }
  for (const from of [...wide.values()]) {
    if (!wide.has(cell(...from))) continue; const part = [from]; wide.delete(cell(...from));
    for (const [x, z] of part) for (const [a, b] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { const k = cell(x + a, z + b), c = wide.get(k); if (c) { wide.delete(k); part.push(c); } }
    if (part.length >= 48) for (const c of part) kept.add(cell(...c));
  }
  return kept;
}
// how far into the lawn a place is, which way it borders (its place in WAYS), and how far from it
const edge = (x, z) => { let best = 1e9, k = 0; WAYS.forEach(([w, ...p], i) => { for (let j = 0; j + 1 < p.length; j++) { const d = toSeg(x, z, p[j], p[j + 1]) - w; if (d < best) { best = d; k = i; } } }); return [-paved(x, z), k, best]; };
const green = (x, z) => (lawn ??= atOnce(sow())).has(cell(x, z));
const at = (x, z) => {
  if (green(x, z)) return "lawn";
  { const r = RELAY; if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return x < r[0] + 0.5 || z < r[1] + 0.5 || z > r[3] - 0.5 ? "dark" : "setts"; }
  // a course of setts around the well, and wherever stone meets grass
  if (ring(x, z) < 3) return "dark";
  for (const [a, b] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) if (green(x + a, z + b)) return "dark";
  return Math.abs(x) < 4 && z > -12 && z < 48 ? "pale" : "yard";
};
let kind = null;
/** The floor of the whole square. stair: the hole of the crypt's. */
export function* paveCourt(v, grass, stair) { lawn ??= yield* sow(); kind = yield* lay(v, grass, at, stair); }
/** Is it in the garden, lawns and ways? */
export const inGarden = (x, z) => x > GREEN[0] && x < GREEN[2] && z > GREEN[1] && z < GREEN[3];
/** Is it a lawn there? */
export const onLawn = (x, z) => inGarden(x, z) && kind?.(x, z) === "lawn";
/** What stands on it. */
export function* buildCourt(v) {
  // the lamps stand on the grass where two ways part, never on a way; none is more than 10 m from the next (two pools of 5 m: POOLR)
  for (const [x, z] of [[-4.8, 38], [4.8, 24.5], [-4.8, 30.6], [-4.8, 22.6], [11.8, 27], [18.4, 24], [11.2, 17], [-8.6, 15.6], [-8.6, 5.4], [11.2, 5.4], [17.4, 8.6], [-17, 3.6], [-17.4, -4.6], [11.4, -4.4], [-4.3, -9], [4.3, -9], [-13, 31]]) lantern(x - 0.12, z - 0.12, v);
  oak(12.6, 38, rng(4), v); oak(19, 35, rng(6), v); oak(-12.2, 37.8, rng(8), v); oak(-20, 40, rng(12), v); oak(-29, 38, rng(4), v); oak(-13.4, 20.6, rng(6), v); oak(-17.4, 11.4, rng(8), v); oak(-28, 19.6, rng(12), v); oak(20.4, 13.4, rng(4), v); oak(-14.6, -5.2, rng(12), v);
  bench(-9.6, 10.5, Math.PI / 2, 2.2, v); bench(9.4, 13, -Math.PI / 2, 2.2, v); bench(-14, 25.4, 0, 2.2, v);
  for (const [x, z, s] of [[-7, 34, 1], [-8.6, 41.6, 1.1], [21.4, 40.6, 1], [-16.6, 34, 0.9], [-24.6, 34.4, 1], [-11, 17, 0.8], [-22, 15.4, 1], [18.6, 18, 0.8], [-10.6, -4.8, 0.8]]) bush(x, z, s, v);
  planter(-8.5, -12.6, 3.4, 1.6, v); planter(5.1, -12.6, 3.4, 1.6, v);
  yield; yield* border(flora, green, (x, z) => { const [deep, way, far] = edge(x, z); return [deep, LINED[way], far]; }, GREEN); yield; relay(v); writing(v, 14.6, 41.2);
  signpost(v, 5.2, 28.6, [["e", "red"], ["w", "violet"]]); signpost(v, 10.6, 7.4, [["e", "gold"], ["w", "orange"]]); signpost(v, -16.6, -2.6, [["n", "blue"]]);
  barrel(22.4, 33.6, v); barrel(23.6, 34.4, v); crate(22.2, 36, 1.1, 0, v); crate(23.7, 36.2, 0.8, 0, v); crate(22.4, 36.1, 0.7, 1.1, v); sack(v, 24.9, 36.4);
  barrel(-24.6, 8.4, v); barrel(-23.5, 8.8, v); crate(21.5, -10.6, 1, 0, v);
  // behind the houses: three trees, a barrel
  barrel(24, -26.5, v); oak(42, 41.5, rng(4), v); oak(-42, 40, rng(6), v); oak(-40, 14.5, rng(8), v);
}
