import { placesOf } from "../data/snapshot.js";
import { FIELDS, TRAILS, lineDist } from "./land.js";

/* ---------- the town builds itself: where each channel's house goes, and which roads are laid ---------- */
// THE RULE. Channels are taken in the order they were added (CH). Each has a rank for good (`place`, from the snapshot), and the n-th
// place of the town is its own: one that left or turned private leaves a gap, so nobody else moves. A rank past the last place takes the first gap.
// Nothing here looks at a name, a category or a count.
// Places come road by road, from the main road outwards. A road full, the next one is laid further south. After the last road the land allows,
// the roads grow at both ends, up to the next obstacle. After that there is no place left: 46-unhoused.js puts the others on a board.
// Everything else reads the result: ROADS (z of each road), ROAD_X (its two ends), SLOTS (the places in use), TOWN_CLEAR (the rock that gives way).
// SETBACK: from a road's middle to a front (14 from front to front) · GAP: between two houses · FIRST: the first house stands 1.6 off the main road's kerb (4.4)
export const SETBACK = 7;
const GAP = 7;
const HOUSE = [14, 12];
export let PITCH;
const FIRST = 13;
const PER_SIDE = 4;
// half-widths by rank: the main road 8 wide, a street 6, a trail 3
export const MAIN_W = 4, STREET_W = 3, TRAIL_W = 1.5;
// Streets 1 and 2 are 32 apart: their middle rows interlock (odd places on one, even on the other). The third passes south of the wheat field
// (its fence ends at z 163) and has two full rows. A fourth would need 2 × (7 + 12) + 5 = 43 more: z 211, in the south gate's towers (z 203 to 213).
export const STREETS = [86, 118, 168], STREET_ENDS = [-86, 90];
export const PLAZA = [-22, 60, 22, 83]; // the square, from the moat to the first street
// what a house never stands on: [x0, z0, x1, z1] (the farm, the private cabins, the glade, the mill, the chronicles' house, the pass's cliffs)
// the shop's plot (46-zz-shop.js): east of the main road, from the third street's kerb to 12 m before the south gate. Whole rock cells (4 m)
export const SHOP_PLOT = [8, 172, 28, 192], SHOP_PATH = [180, 183]; // SHOP_PATH: the z of the paved way from the road to its door (3 m wide, the door is 1.8)
const TOWN_KEEP = () => [PLAZA, SHOP_PLOT, [68, 126, 92.5, 158], [96, 70, 110, 105], [-143, 117, -125, 135], [-134, 50, -106, 64], [-33, 135, -3, 156], [-20, 176, 20, 260], ...FIELDS.map(([x, z, w, d]) => [x - 1.5, z - 1.5, x + w + 6, z + d + 1.5])];
// the farthest a house may go: the edge of the map (220) less the 6 m a zone holds you past its edge
const TOWN_EDGE = 214;
function townPlaces() {
  const keep = TOWN_KEEP(), out = [], [W, D] = HOUSE, hit = (q, o, mx, mz) => q[0] < o[2] + mx && q[2] > o[0] - mx && q[1] < o[3] + mz && q[3] > o[1] - mz;
  const free = (q, rz) => {
    if (q[0] < -TOWN_EDGE || q[2] > TOWN_EDGE || q[3] > TOWN_EDGE || keep.some((o) => hit(q, o, 0, 0))) return false;
    if (STREETS.some((r) => r !== rz && q[1] < r + STREET_W + 2 && q[3] > r - STREET_W - 2) || out.some((s) => hit(q, s.q, GAP - 0.01, 4.99))) return false;
    for (let x = q[0]; x <= q[2]; x += 2) for (let z = q[1]; z <= q[3]; z += 2) if (TRAILS.some((L) => lineDist(L, x, z) < TRAIL_W + 1.5)) return false;
    return true;
  };
  const place = (rz, x, north) => { const z0 = north ? rz - SETBACK - D : rz + SETBACK, q = [x - W / 2, z0, x + W / 2, z0 + D]; if (free(q, rz)) out.push({ x, sx: Math.sign(x), rz, north, q }); };
  STREETS.forEach((rz, i) => { for (let k = 1; k <= PER_SIDE; k++) for (const north of [true, false]) for (const sx of [1, -1]) {
    if (i === 0 && k === 1) continue; // the square's neighbours stay open, on both sides of the street
    if ((i === 0 && !north && k % 2 === 0) || (i === 1 && north && k % 2)) continue;
    place(rz, sx * (FIRST + (k - 1) * PITCH), north);
  } });
  // both ends, a metre at a time, as far as the street itself can go; then taken by the way their letters walk to the gate (|x| + z), the shortest first
  const base = out.length;
  for (const rz of STREETS) for (const sx of [1, -1]) for (let x = Math.abs(STREET_ENDS[sx > 0 ? 1 : 0]) + 1; x < TOWN_EDGE; x++) {
    if (keep.some((o) => hit([sx * x - 1, rz - STREET_W, sx * x + 1, rz + STREET_W], o, 0, 0))) break;
    for (const north of [true, false]) place(rz, sx * (x + W / 2), north);
  }
  const way = (s) => Math.abs(s.x) + s.rz; out.push(...out.splice(base).sort((a, b) => way(a) - way(b)));
  return out;
}
export const PLACES_ALL = [];
export const SLOTS = [];
export let ROADS;
export const ROAD_X = {};
export const TOWN_CLEAR = [];
// called by 25-land.js once the trails are drawn, before the mountains rise. The first two streets always exist: trails leave from their ends
export function townLay(ranks) {
  PLACES_ALL.push(...townPlaces()); SLOTS.push(...placesOf(ranks, PLACES_ALL.length).map((k) => PLACES_ALL[k]));
  for (const rz of STREETS.slice(2)) if (SLOTS.some((s) => s.rz === rz)) ROADS.push(rz);
  for (const rz of ROADS) { const xs = SLOTS.filter((s) => s.rz === rz).map((s) => s.x); ROAD_X[rz] = [Math.min(STREET_ENDS[0], ...xs.map((x) => x - 3)), Math.max(STREET_ENDS[1], ...xs.map((x) => x + 3))]; }
  // the mountains step back from what is built: 6 m of grass around it
  for (const s of SLOTS) TOWN_CLEAR.push([s.q[0] - 6, s.q[1] - 6, s.q[2] + 6, s.q[3] + 6]); for (const rz of ROADS) TOWN_CLEAR.push([ROAD_X[rz][0] - 6, rz - STREET_W - 6, ROAD_X[rz][1] + 6, rz + STREET_W + 6]);
}
export const onStreet = (x, z, m = 0) => ROADS.some((rz) => Math.abs(z - rz) < STREET_W + m && x > ROAD_X[rz][0] - m && x < ROAD_X[rz][1] + m);
export const inTownClear = (x, z) => TOWN_CLEAR.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);

export function init() {
/* ---------- the town builds itself: where each channel's house goes, and which roads are laid ---------- */
// THE RULE. Channels are taken in the order they were added (CH). Each has a rank for good (`place`, from the snapshot), and the n-th
// place of the town is its own: one that left or turned private leaves a gap, so nobody else moves. A rank past the last place takes the first gap.
// Nothing here looks at a name, a category or a count.
// Places come road by road, from the main road outwards. A road full, the next one is laid further south. After the last road the land allows,
// the roads grow at both ends, up to the next obstacle. After that there is no place left: 46-unhoused.js puts the others on a board.
// Everything else reads the result: ROADS (z of each road), ROAD_X (its two ends), SLOTS (the places in use), TOWN_CLEAR (the rock that gives way).
// SETBACK: from a road's middle to a front (14 from front to front) · GAP: between two houses · FIRST: the first house stands 1.6 off the main road's kerb (4.4)
PITCH = HOUSE[0] + GAP;
ROADS = STREETS.slice(0, 2);
}
