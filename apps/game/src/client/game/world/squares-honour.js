import { rng } from "../engine/boot.js";
import { barrel, crate, lantern, oak, planter } from "./land.js";
import { bench } from "./square-paving.js";
import { bed, cart, inside, pit, ring, sack, standard } from "./squares-lay.js";

/* ---------- « Place d'honneur »: one axis, from the gate to the keep's door, and two sides alike (trial) ----------
   The road enters by the gate at its own width (8 m) and goes on in pale slabs between two courses of setts, opens in a ring around the well,
   ends in a forecourt before the door. The two ways that join facing doors cross it (z 0: workshop and waiting room; z 28: spells and Tri).
   The ways are slabs, the rest small setts: the axis is seen from the gate without a line drawn around everything. What stands on the left stands
   on the right. */
const M = (r) => [r, [-r[2], r[1], -r[0], r[3]]]; // a rectangle and its mirror
// beds only where no letter goes: along the two sides, and in the two corners by the gate
const SIDE = M([20.5, 6, 25, 17]), CORNER = M([12, 35.5, 21, 43]), BEDS = [...SIDE, ...CORNER];
const TREES = [[8.5, 36.5], [8.25, 23.75], [14.5, -7]], PIT = 1.25; // the avenue: a pair where the letters leave room beside the way (they cross it at z 32, 16 and 0)
const COURT_N = -12, FORE = [-10, COURT_N, 10, -2.5];
const CRATE = [5.5, -5]; // where a deployment's crate lands (deployment.js); the column of milestones answers it on the other side

const at = (x, z) => {
  const a = Math.abs(x), o = ring(x, z);
  if (BEDS.some((b) => inside(x, z, b))) return "lawn";
  // the ring: a course around the well, a pale floor, a course around it; 8 m is what it takes for two people and a bench on each side of the well
  if (o < 8) return o < 3 || o > 7 ? "dark" : "pale";
  if (inside(x, z, FORE)) { const e = Math.min(x - FORE[0], FORE[2] - x, FORE[3] - z), p = Math.max(Math.abs(a - CRATE[0]), Math.abs(z - CRATE[1])); return e < 0.5 || (p > 2 && p < 2.5) ? "dark" : "pale"; }
  if (a < 4 && z > COURT_N && z < 48) return a > 3 ? "dark" : "pale";
  for (const [zz, x0, x1] of [[0, -26, 28], [28, -34, 26]]) { const b = Math.abs(z - zz); if (b < 2 && x > x0 && x < x1) return "pale"; }
  return TREES.some(([tx, tz]) => Math.max(Math.abs(a - tx), Math.abs(z - tz)) < PIT) ? "lawn" : "lane";
};
export const honour = {
  at, column: [-CRATE[0], CRATE[1]],
  build(v) {
    // the lamps: a pool of light is 5 m wide (POOLR), so one every 8 m on each side of the way leaves no dark between two. At the ring they step
    // aside with it, and the last pair stands at the forecourt's corners, where the braziers take over. One more by each bed
    for (const [x, z] of [[5.2, 40], [5.2, 32], [5.2, 24], [7.2, 16.5], [7.2, 7.5], [10.5, -2.2], [19.4, 11.5], [14.2, 34.2]]) for (const s of [-1, 1]) lantern(s * x - 0.12, z - 0.12, v);
    for (const b of BEDS) bed(v, b, ["#b3202f", "#d9b84a", "#e9e9ee"]);
    // a tree in the middle of each corner bed; three in a row along the sides, a crown (3.8 m) apart
    for (const s of [-1, 1]) { oak(s * 16.5, 39.2, rng(4), v); for (const [x, z] of TREES) { oak(s * x, z, rng(40), v); pit(v, s * x, z, PIT); } for (const z of [7.9, 11.5, 15.1]) oak(s * 22.75, z, rng(40), v); }
    // benches: two that face the well, two that face the way to the Tri and to the spells
    for (const s of [-1, 1]) { bench(s * 9.2, 12, -s * Math.PI / 2, 2.2, v); bench(s * 16.5, 34.6, Math.PI, 2.2, v); }
    // the forecourt: flower boxes against the keep's wall and at the feet of its towers, a standard on each side
    planter(-8.5, -12.6, 3.4, 1.6, v); planter(5.1, -12.6, 3.4, 1.6, v); planter(-13.7, -10.7, 3.4, 1.2, v); planter(10.3, -10.7, 3.4, 1.2, v);
    for (const s of [-1, 1]) for (const z of [36, 20.5]) standard(v, s * 5.2, z, "#8a1f2b");
    // what the Tri receives is by the Tri, out of the picture: the cart, the barrels, the crates
    cart(v, 22, 40.6); barrel(22.4, 33.6, v); barrel(23.6, 34.4, v); crate(22.2, 36, 1.1, 0, v); crate(23.7, 36.2, 0.8, 0, v); crate(22.4, 36.1, 0.7, 1.1, v); sack(v, 24.9, 36.4); sack(v, 24.7, 37.4, 0.9);
    barrel(-24.6, 18.4, v); barrel(-23.5, 18.8, v); crate(21.5, -10.6, 1, 0, v);
  },
};
