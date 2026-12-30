import { DOSSIERS, DRAWERS, DRAWER_OWNERS } from "../data/server-data.js";

/* ---------- the archives on paper: which shelf stands where, and what is dug under them ---------- */
// The stacks: aisles across the room, on both sides of a nave; shelves on both sides of each aisle, back to back with the next one.
// The room is as deep as the dossiers need, up to UP aisles; past that, those nothing changed for the longest go to a cellar dug under it.
export const ARCH = {
  X0: -48, Z0: -42, W: 30, // against the north-west corner of the courtyard; 30 wide leaves a lane of 4 to the keep's corner tower
  UNIT: 2.5,        // one place along a row: a shelf with its two sides (2.46) and a hair of air
  NAVE: 3,          // two can pass, one of them carrying scrolls
  AISLE: 3.4,       // the camera of a shelf stands 2.9 in front of it and stays in its aisle
  DEEP: 0.6,        // a shelf, back to front
  FRONT: 8.8,       // the reading room by the door: the hearth (6.2 long), the concierge's desk, the index
  MIN_SCROLL: 0.07, // the thinnest scroll you can still point at up close (about 6 screen pixels at ×3)
  LEVELS: 7,        // the rows of a case 2.7 high, the last one at 2.4: as high as a hand reaches
  WIDE: 2,          // a shelf of one case gets no wider than this many places: past that it is seen edge on from its aisle, so its scrolls pile up instead
  ROW: 0.36,        // from one row to the next
  UP: 3,            // aisles upstairs at most: a fourth would bring the porch (2 deep) within 0.6 of the workshop's wall
};
const PITCH = ARCH.AISLE + 2 * ARCH.DEEP;
ARCH.PER = Math.floor((ARCH.W - 2 - ARCH.NAVE) / 2 / ARCH.UNIT); // places from the nave to a side wall
ARCH.ROW_CAP = Math.floor((ARCH.UNIT - 0.4) / ARCH.MIN_SCROLL);  // scrolls side by side in one drawer of a shelf one place wide

// Under the room. The foundation of the castle is drawn down to -2; below it there is only the crypt (x -10.5 and east).
export const CELLAR = {
  TOP: -2.1,   // the ceiling, just under the foundation
  FLOOR: -7.2, // 5.1 under the ceiling: 4.7 under the ribs, a case of 9 rows (3.4) and its plate stand clear of them
  PER: 6,      // places from the nave to a side wall: 34 wide, from the rampart's inner face (x -50) to 5.5 short of the crypt's wall
  BAND: 8.6,   // the hall at the foot of the stair, from the first aisle to the stair's far side: the stair (3) and 4.9 to walk
  NORTH: -45.4, // no further than the rampart's inner face (-46); what does not fit there goes south, under the courtyard
  STEPS: 22, RUN: 0.42, // 22 rises of 0.33 (0.36 is climbed without jumping), 38 degrees: the keep's stair is 39
  XS: -43.5,   // the first step, clear of the hearth (-45.25); the last one ends at the nave
  WIDE: 3,
  OPEN: 19, // the steps with nothing over them but the reading room's ceiling: over the last three, the stone is 4.1 up or more; one more and the parapet would stand in the doorway
};

const countIn = (ds, d) => ds.items.filter((x) => x === d).length;

/* --- the rows of a shelf ---
   Every drawer has its own place, the same on every shelf: first those everyone has, seven to a case from the floor up, one case beside the other
   (the 13 a server starts with take two); then, on their shelf only, those that are one person's own, in the places left and in more cases if need be. */
const rowOf = (d) => ({ name: DRAWERS[d][0], color: DRAWERS[d][1], drawers: [d] });
const REST = { name: "Autres", color: "#9d9daa" };
function rowsOf(ds) {
  const all = DRAWERS.map((_, d) => d), mine = [...all.filter((d) => DRAWER_OWNERS[d] === null), ...all.filter((d) => DRAWER_OWNERS[d] !== null && DRAWER_OWNERS[d] === ds.id)];
  const most = ARCH.PER * ARCH.LEVELS; // as wide as a row of the room: 35 drawers. The last place gathers any more
  return mine.length <= most ? mine.map(rowOf) : [...mine.slice(0, most - 1).map(rowOf), { ...REST, drawers: mine.slice(most - 1) }];
}
// the row a drawer goes in; one the shelf has no row for joins the last one
export function rowFor(s, d) {
  const r = s.rows.findIndex((q) => q.drawers.includes(d)); if (r >= 0) return r;
  s.rows[s.rows.length - 1].drawers.push(d); return s.rows.length - 1;
}
// where a row is: its case (0 is on the left of whoever stands in front) and its level from the floor up
export const rowAt = (r) => ({ box: Math.floor(r / ARCH.LEVELS), level: r % ARCH.LEVELS });

// what a dossier needs: its rows, its cases, the places it takes
function shelfFor(ds) {
  const rows = rowsOf(ds), cases = Math.max(1, Math.ceil(rows.length / ARCH.LEVELS)), fullest = Math.max(0, ...rows.map((q) => q.drawers.reduce((n, d) => n + countIn(ds, d), 0)));
  return { ds, rows, cases, span: Math.max(cases, Math.min(ARCH.WIDE, Math.ceil(fullest / ARCH.ROW_CAP))) };
}
// places are given in the order of the dossiers (a shelf only moves when one before it widens): aisle by aisle from the door,
// north side then south side, west of the nave then east, from the nave outwards. A new aisle (4 × PER places) opens when the last one is full
function rowsLay(shelves, per) {
  let aisle = 0, seg = 0, j = 0; const places = [];
  for (const s of shelves) {
    if (j + s.span > per) { j = 0; if (++seg === 4) { seg = 0; aisle++; } }
    places.push({ ...s, aisle, north: seg < 2, east: seg % 2 === 1, j }); j += s.span;
  }
  return { places, aisles: aisle + 1 };
}
// who stays upstairs when there isn't room for all: the server's own, then the latest changed, as many as fit. Both floors keep the order the dossiers
// were opened in, so a shelf only moves when one changes floor, not each time something is noted
function floors(shelves) {
  const all = rowsLay(shelves, ARCH.PER); if (all.aisles <= ARCH.UP) return { up: all, down: [] };
  const latest = shelves.slice(1).sort((a, b) => b.ds.changedAt - a.ds.changedAt);
  for (let n = latest.length - 1; ; n--) {
    const stay = new Set([shelves[0], ...latest.slice(0, n)]), up = rowsLay(shelves.filter((s) => stay.has(s)), ARCH.PER);
    if (up.aisles <= ARCH.UP || n === 0) return { up, down: shelves.filter((s) => !stay.has(s)) };
  }
}

// what is left of a rectangle [x0, z0, x1, z1] once another one is cut out of it
export function cutOut([x0, z0, x1, z1], [a, b, c, d]) {
  if (a >= x1 || c <= x0 || b >= z1 || d <= z0) return [[x0, z0, x1, z1]];
  const n = Math.max(z0, b), s = Math.min(z1, d);
  return [[x0, z0, x1, n], [x0, s, x1, z1], [x0, n, a, s], [c, n, x1, s]].filter(([p, q, r, t]) => r - p > 1e-6 && t - q > 1e-6);
}

/** { places, aisles, zs: the south wall, cellar: null or what is dug } */
export let PLAN = { places: [], aisles: 1, zs: 0, cellar: null };
const southOf = (aisles) => ARCH.Z0 + 2 + aisles * PITCH + ARCH.FRONT;
export const aisleAt = (aisle) => ARCH.Z0 + 1 + (PLAN.aisles - aisle - 1) * PITCH; // the north edge of an aisle upstairs, the first by the reading room
export const cellarAisleAt = (aisle) => { const c = PLAN.cellar; return aisle < c.north ? c.b0 - (aisle + 1) * PITCH : c.b1 + (aisle - c.north) * PITCH; };

// the ground asks for it before anything is built (the stair well is cut out of the castle's foundation): land.js
export function archiveLay() {
  const { up, down } = floors(DOSSIERS.map(shelfFor)), zs = southOf(up.aisles);
  PLAN = { places: up.places, aisles: up.aisles, zs, cellar: null };
  if (!down.length) return;
  const { places, aisles: n } = rowsLay(down, CELLAR.PER);
  const C = CELLAR, cx = ARCH.X0 + ARCH.W / 2, half = ARCH.NAVE / 2 + C.PER * ARCH.UNIT + 0.5, b1 = zs - 0.6, b0 = b1 - C.BAND, most = Math.floor((b0 - C.NORTH) / PITCH), north = Math.min(n, most), south = n - north;
  const rise = -C.FLOOR / C.STEPS, sz1 = zs - 1.3, sz0 = sz1 - C.WIDE;
  const open = C.XS + C.OPEN * C.RUN;
  PLAN.cellar = {
    places, aisles: n, north, cx, b0, b1, rise, sz0, sz1, open, foot: C.XS + C.STEPS * C.RUN,
    x0: cx - half, x1: cx + half, z0: b0 - north * PITCH - 0.3, z1: b1 + (south ? south * PITCH + 0.3 : 0),
    well: [C.XS, sz0, open, sz1], cut: [C.XS - 0.3, sz0 - 0.3, open + 0.3, sz1 + 0.3], // cut: with the stone that lines it
  };
}
export const inCellar = (x, z) => { const c = PLAN.cellar; return c !== null && x >= c.x0 && x < c.x1 && z >= c.z0 && z < c.z1; };
// is the cellar's floor what lies under you: in the stair well, or anywhere in it once you are below its ceiling (the courtyard is over it)
export const underCellar = (x, z, y) => { const c = PLAN.cellar; return c !== null && ((x >= c.well[0] && x < c.well[2] && z >= c.well[1] && z < c.well[3]) || (y < CELLAR.TOP && inCellar(x, z))); };
export const cellarCut = (rect) => (PLAN.cellar ? cutOut(rect, PLAN.cellar.cut) : [rect]);
