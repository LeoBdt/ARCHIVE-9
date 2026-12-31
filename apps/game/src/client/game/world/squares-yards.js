import { rng } from "../engine/boot.js";
import { barrel, bush, crate, lantern, oak, planter } from "./land.js";
import { bench } from "./square-paving.js";
import { awning, cart, flowers, hedge, inside, pit, rail, ring, sack, staves, strawMan, table } from "./squares-lay.js";

/* ---------- « Cour des métiers »: a quiet floor, and the life of each house in front of its door (trial) ----------
   The road comes in cobbled as it is outside and goes to the keep. The rest is one floor of small setts. Each house works on its own apron of slabs: the Tri's
   deliveries, the workshop's wood, the waiting room's tables, the guards' sand. People rest on the grass west of the well, where no letter goes. */
const TRI = [12, 33, 26, 44], TRI_DOOR = [22, 17.5, 26, 33], SHOP = [-26, -9.5, -20.5, 14], WAIT = [21, -6, 28, 9.5], SAND = [-29, 35, -12, 43.5], APRONS = [TRI, TRI_DOOR, SHOP, WAIT];
const GREENS = [[-18, 8, -9, 25], [-17.5, -11, -10.5, -3], [9.5, -11, 16, -3.5]];
const at = (x, z) => {
  const a = Math.abs(x);
  if (ring(x, z) < 5) return ring(x, z) > 4.5 ? "dark" : "pale";
  if (a < 4 && z > -12 && z < 48) return a > 3.5 ? "dark" : "road";
  if (inside(x, z, SAND)) return "sand";
  return APRONS.some((r) => inside(x, z, r)) ? "yard" : GREENS.some((r) => inside(x, z, r)) ? "lawn" : GREENS.some(([a, b, c, d]) => inside(x, z, [a - 0.5, b - 0.5, c + 0.5, d + 0.5])) ? "dark" : "lane";
};
export const yards = {
  at, column: null,
  build(v) {
    // the lamps: along the road one side then the other, 8 m apart (each lights 5 m around: POOLR), two at the door, and one over each place where people stay
    for (const [x, z] of [[-4.9, 40], [4.9, 32], [-4.9, 24], [5.6, 18.6], [-5.6, 5.4], [4.9, -2.9], [-4.3, -9], [4.3, -9], [-10.8, -4.6], [17, 39.4], [-22, 34.4], [-17.8, 34.4], [20.4, 10.4], [-20, 7.6], [12.6, 9.4]]) lantern(x - 0.12, z - 0.12, v);
    // the Tri's deliveries, against the wall: two awnings, what waits under them, the cart that brought it
    awning(v, 12.6, 40.8, 4, 3, -1, ["#b3202f", "#f3f0e7"]); awning(v, 17.8, 40.8, 4, 3, -1, ["#b3202f", "#f3f0e7"]);
    crate(13, 42.4, 1.1, 0, v); crate(14.2, 42.6, 0.9, 0, v); crate(13.2, 42.5, 0.7, 1.1, v); sack(v, 15.4, 42.7); sack(v, 15.3, 41.8, 0.9); table(v, 18.3, 42, 2.4, 1); crate(18.6, 42.2, 0.5, 0.84, v); crate(19.6, 42.3, 0.4, 0.84, v); barrel(20.8, 42.4, v);
    cart(v, 13.4, 35.6); barrel(22.4, 34, v); barrel(23.6, 34.6, v); crate(22.3, 36.2, 1.1, 0, v); crate(23.8, 36.4, 0.8, 0, v);
    // the guards' ground: sand held in by a rail, a way in on the road's side, straw men, the staves, a bench for who watches
    rail(v, -29, 35, -21.4, 35); rail(v, -18.4, 35, -12, 35); rail(v, -12.2, 35.2, -12.2, 43.4);
    for (const x of [-26.2, -20.6, -15]) strawMan(v, x, 40.9); staves(v, -28.7, 36.4); bench(-25.4, 33.9, 0, 2.2, v); bush(-31.6, 41.8, 1, v); bush(-31.4, 38.6, 0.8, v);
    // around the well: a green with its trees, a hedge at its back, benches that look at the well
    oak(-11.4, 21.6, rng(4), v); oak(-15.6, 11, rng(8), v); oak(-11.7, 9.9, rng(6), v); oak(10.8, 11.6, rng(12), v); pit(v, 10.8, 11.6, 1.25);
    hedge(v, -18, 8, 0.5, 6.5); hedge(v, -18, 8, 7, 0.5); hedge(v, -9.5, 18, 0.5, 7); hedge(v, -14, 24.5, 4.5, 0.5); flowers(v, -9.9, 18.2, 0.5, 6, ["#b3202f", "#f5d76e", "#e9e9ee"]); flowers(v, -17.3, 8.6, 6, 0.5, ["#f5d76e", "#e9e9ee", "#c4a0ff"]); bench(-13, 14.6, Math.PI / 2, 2.2, v);
    bench(-6.6, 12, Math.PI / 2, 2.2, v); bench(8.4, 11.4, -Math.PI / 2, 2.2, v);
    // the workshop's wood: planks laid flat, a log on its trestle, the barrels of pitch under a shed
    for (let k = 0; k < 4; k++) v.box(-23.6, k * 0.16, -8.8 + k * 0.05, 1.6, 0.14, 3.2 - k * 0.1, k % 2 ? "#8a6a3a" : "#a07a45");
    for (const z of [6.2, 7.8]) v.box(-23.4, 0, z, 0.16, 0.8, 0.16, "#4a2f18").box(-22.4, 0, z, 0.16, 0.8, 0.16, "#4a2f18").box(-23.4, 0.8, z, 1.16, 0.12, 0.16, "#4a2f18"); v.box(-23.05, 0.92, 5.5, 0.5, 0.5, 3.2, "#6b4527").box(-23, 0.97, 5.48, 0.4, 0.4, 0.03, "#c9a66b").box(-23, 0.97, 8.69, 0.4, 0.4, 0.03, "#c9a66b");
    awning(v, -25.9, 10.6, 4.4, 3, 1, ["#7a5400", "#c9a66b"]); barrel(-25.4, 11, v); barrel(-24.3, 11.2, v); barrel(-25.2, 12.2, v); crate(-23, 11.1, 0.9, 0, v);
    // the waiting room's tables: long waits are spent outside
    for (const [x, z] of [[22, 5.6], [25.2, 5.6]]) { table(v, x, z + 0.75, 1.8, 0.8); bench(x + 0.9, z + 0.25, 0, 1.8, v); bench(x + 0.9, z + 2.1, Math.PI, 1.8, v); }
    awning(v, 21.4, 5, 6.2, 3.4, -1, ["#1d4f7a", "#f3f0e7"]); planter(18.7, 5.4, 1.6, 2.6, v);
    // by the keep
    planter(-8.5, -12.6, 3.4, 1.6, v); planter(5.1, -12.6, 3.4, 1.6, v); oak(-14.6, -7.4, rng(6), v); bench(-11.4, -7.5, Math.PI / 2, 2.2, v); oak(12.8, -7.4, rng(4), v); flowers(v, 9.9, -4.4, 5.6, 0.5, ["#b3202f", "#f5d76e", "#e9e9ee"]); flowers(v, -17, -4, 6, 0.5, ["#b3202f", "#f5d76e", "#e9e9ee"]); crate(21.5, -10.6, 1, 0, v);
  },
};
