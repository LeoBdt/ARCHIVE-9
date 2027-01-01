import { SEW } from "./sewers-hook.js";

/* ---------- the plan of the sewers: one large cistern, and small places off it ----------
   Nothing here draws. x goes east, z south, y up; the town's ground is 0. A floor is yours only while your feet are under the ceiling of its room, so
   the meadow over the vaults stays a plain meadow, and the moat's bed (-1.1) over the hideout the moat's bed: no hole in them but the stair's.
   the stair (open to the sky) → the landing → a balcony halfway up the great cistern → its flight → the quays
   off the cistern: the hideout behind the waterfall (west), the store of the bales (east), the gallery (north) and the sluice room at its end */
export const FL = -14, WL = -14.4, BED = -15, BAL = -8, CEIL = -2;
export const STAIR = { x0: 70.4, x1: 83.6, z0: 32.6, z1: 35.6, n: 24, run: 0.55, sky: 74.5 }; // sky: open above from there on
const LID = -2.4; // the highest the stone over the stair begins (sewers-build.js)
export const HOLE = [73.5, 21, 78.5, 26]; // the grate, right over the heap
export const HEAP = [76, 23.5], ISLE = 4.4;
export const FLIGHT = { x0: 80, x1: 90.8, z0: 28.4, z1: 31, n: 18, run: 0.6 };
export const BALCONY = [62, 27, 80, 31];
export const PILLARS = [72, 84, 96].flatMap((x) => [17, 4].map((z) => [x, z]));
// name: [x0, z0, x1, z1, floor, ceiling]
export const ROOMS = {
  landing: [66.4, 32.6, 70.4, 35.6, BAL, -4.2], pass: [66.8, 31, 70.2, 32.6, BAL, -4.8], hall: [62, -9, 102, 31, FL, CEIL],
  hideDoor: [61, -6.5, 62, 4.5, FL, -9.4], hide: [55.5, -6.5, 61, 4.5, FL, -9.8],
  storeDoor: [102, 9.3, 103.4, 12.7, FL, -10.2], store: [103.4, 4, 114.4, 18, FL, -8.8],
  galleryDoor: [87, -10.4, 93, -9, FL, -9.2], gallery: [87, -33, 93, -10.4, FL, -8.8],
  sluiceDoor: [87, -34.2, 93, -33, FL, -9.6], sluice: [83, -46, 97, -34.2, FL, -6],
};
const R = Object.values(ROOMS), inR = ([a, b, c, d], x, z) => x >= a && x < c && z >= b && z < d;
const inHeap = (x, z) => (x - HEAP[0]) ** 2 + (z - HEAP[1]) ** 2;
// the water: four basins between the quays and two causeways, the foot of the waterfall, the channel that comes down the gallery
export const wet = (x, z) => {
  if (inHeap(x, z) < ISLE * ISLE) return false;
  if (x >= 66 && x < 98 && z >= -5 && z < 26) return !(z >= 9.5 && z < 12.5) && !(x >= 77 && x < 79.5);
  if (x >= 62 && x < 66 && z >= 20.5 && z < 23.5) return true; // under the Tri's pipe
  if (x >= 61 && x < 66 && z >= -4 && z < 2) return x >= 61.6;
  return x >= 89 && x < 91 && z >= -38 && z < -5;
};
const under = (x, z, y) => {
  const r = R.find((q) => inR(q, x, z)); if (!r || y >= r[5]) return null;
  if (inR(BALCONY, x, z) && y > BAL - 0.9) return BAL;
  if (x >= FLIGHT.x0 && x < FLIGHT.x1 && z >= FLIGHT.z0 && z < FLIGHT.z1) return BAL - ((BAL - FL) / FLIGHT.n) * (Math.floor((x - FLIGHT.x0) / FLIGHT.run) + 1);
  return r[4] === FL && wet(x, z) ? BED : r[4];
};
export const stairAt = (x, z) => x >= STAIR.x0 && x < STAIR.x1 && z >= STAIR.z0 && z < STAIR.z1;
export const stairY = (x) => (BAL / STAIR.n) * (Math.floor((STAIR.x1 - x) / STAIR.run - 1e-9) + 1);
// the stair's lower half goes under the meadow: over its lid you are on the grass
const onStair = (x, z, y) => stairAt(x, z) && (x >= STAIR.sky || y < LID);
// asked for every step of everyone: the rooms are only looked through by whoever is over them and below the highest ceiling
const AREA = [0, 1].map((i) => Math.min(...R.map((r) => r[i]))).concat([2, 3].map((i) => Math.max(...R.map((r) => r[i])))), TOP = Math.max(...R.map((r) => r[5]));
const room = (x, z, y) => (y < TOP && inR(AREA, x, z) ? under(x, z, y) : null);
SEW.ground = (x, z, y) => (onStair(x, z, y) ? stairY(x) : room(x, z, y));
SEW.has = (p) => p.y < -1 && (onStair(p.x, p.z, p.y) || room(p.x, p.z, p.y) !== null);
SEW.wet = (x, z) => wet(x, z);
SEW.out = [63.4, -5.2, 22];
