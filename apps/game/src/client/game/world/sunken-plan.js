/* ---------- the sunken village: its dam, its three terraces, the levels of its water (a trial: trial/trials/village-englouti.ts) ----------
   A valley of the east behind a dam. Three sluices let the water go in three steps; each one uncovers the terrace where the next is turned. */
export const LEVELS = [7, 3.6, 1.6, -0.4], FLOAT = 1.15, SECONDS = 6; // how high the water stands after each sluice; how deep your feet are in it: your head is out; how long a step takes
export const DAM = { x0: 176, x1: 180, z0: 38, z1: 90, top: 8.2 }, DOOR = { z0: 80.4, z1: 82.6, h: 3 };
export const BASIN = [180, 40, 220, 88]; // x0, z0, x1, z1
// the two flights of the dam, one on each face: 26 steps down from a landing on the crest
export const FLIGHT = { n: 26, run: 0.6, w: 1.8, z0: 58.4, landing: 56.4 };
const RISE = DAM.top / FLIGHT.n;
// from a terrace up to the next: [x0, z0, z1, from, to], eight steps of a quarter of a metre
export const STEPS = [[192, 64, 67, 0, 2], [204, 54, 57, 2, 4]];
/** What the ground is there, without the water, the houses nor the dam. */
export const terrace = (x) => (x < 196 ? 0 : x < 208 ? 2 : 4);
// [x0, z0, x1, z1, how high its walls are, its roof's rise, its ridge along, its plaster]. The fourth of them is the clockmaker's, the sixth the mill
export const HOUSES = [
  [190.5, 56.5, 195.5, 62, 3, 1.9, "z", "#d9cdb4"], [188.5, 71, 194.5, 77, 3.2, 2.1, "x", "#c9b79a"], [186.5, 83.5, 193, 87.6, 2.9, 1.7, "x", "#d3c2b0"],
  [198.5, 71, 204.5, 77, 3.1, 2, "x", "#d6c3a0"], [197.2, 50.4, 202.4, 55.4, 2.9, 1.8, "z", "#cbbfae"], [212, 61, 218, 68, 3.8, 2.3, "z", "#cfc3a8"],
  [197.5, 80.5, 203, 86, 3, 1.9, "z", "#d9cdb4"], [212, 43, 217.5, 48.5, 3, 1.9, "x", "#d3c2b0"], [211.5, 75, 217, 81, 3.1, 2, "z", "#c9b79a"], [212.5, 51.5, 217, 57, 2.9, 1.7, "z", "#d6c3a0"],
];
export const SHOP = 3, MILL = 5;
export const TOWER = { x: 187.8, z: 43.4, r: 1.9, belfry: 10.4, top: 15 }, NAVE = [185.2, 45.3, 190.6, 54], WASH = [199, 42.6, 205, 47.2], FOUNTAIN = { x: 187.4, z: 64.6, r: 1.9 };
// where one stands to turn each sluice: [x, its height, z]; to pull the bell's rope
export const WHEELS = [[178, 8.2, 50], [210, 4, 70.6], [202, 2, 49]], ROPE = [185.5, 0, 43.4];
const inBox = ([a, b, c, d], x, z, m = 0) => x > a - m && x < c + m && z > b - m && z < d + m;
/** How high one stands at (x, z) for a level of the water, or null where a wall is. m: how near a wall one can get. */
export function stand(x, z, level, m = 0.35) {
  const { x0, x1, top } = DAM, E = FLIGHT, end = E.z0 + E.n * E.run, k = Math.floor((z - E.z0) / E.run), stair = (z > E.landing && z < E.z0) ? top : z >= E.z0 && z < end ? top - (k + 1) * RISE : null;
  if (x > x0 && x <= x1) return top; if (x <= x0) return x > x0 - E.w && stair !== null ? stair : 0;
  if (x > BASIN[2] - m || z < BASIN[1] + m || z > BASIN[3] - m) return null; if (HOUSES.some((h) => inBox(h, x, z, m)) || inBox(NAVE, x, z, m) || Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z) < FOUNTAIN.r + m || inBox([TOWER.x - TOWER.r, TOWER.z - TOWER.r, TOWER.x + TOWER.r, TOWER.z + TOWER.r], x, z, m)) return null;
  let y = terrace(x); for (const [a, b, c, from] of STEPS) if (x > a && x < a + 4 && z > b && z < c) y = from + (Math.floor((x - a) / 0.5) + 1) * 0.25; if (x < x1 + E.w && stair !== null) y = Math.max(y, stair);
  return Math.max(y, level - FLOAT);
}
/** What is under the water there: the height of its bed. */
export const bed = (x, z) => (x >= BASIN[0] && x < BASIN[2] && z >= BASIN[1] && z < BASIN[3] ? terrace(x) : null);
