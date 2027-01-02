/* ---------- the cave of the glow-worms: where it is dug, where the nests are (a trial: trial/trials/vers-luisants.ts) ----------
   In the western foothills. Cells of 4 m, as the mountains': a passage, a first room, two ways round the same rock, each with a room of its own, and a
   hall where both meet. A nest wakes its stretch of wall; it goes back to sleep unless the next one is awake before. */
// [x, z, how high its roof is, the stretch it belongs to]
export const CELLS = [
  [-188, 36, 5.6, "E"], [-188, 40, 5.8, "E"], [-192, 36, 5, "E"], [-192, 40, 5.3, "E"],
  [-196, 32, 6.2, "A"], [-196, 36, 7, "A"], [-196, 40, 7.4, "A"], [-196, 44, 6, "A"], [-200, 32, 6, "A"], [-200, 36, 7.4, "A"], [-200, 40, 7, "A"], [-200, 44, 6.2, "A"],
  [-200, 28, 5, "N"], [-200, 24, 5.2, "N"], [-204, 24, 5, "N"], [-204, 20, 5.6, "N"],
  [-208, 16, 7.4, "P"], [-208, 20, 8.2, "P"], [-208, 24, 7.4, "P"], [-212, 16, 8, "P"], [-212, 20, 9, "P"], [-212, 24, 8, "P"], [-216, 16, 7, "P"], [-216, 20, 8, "P"], [-216, 24, 7, "P"], [-212, 28, 5.4, "P"],
  [-200, 48, 5, "S"], [-200, 52, 5.4, "S"], [-204, 52, 5, "S"], [-204, 56, 5.4, "S"],
  [-208, 52, 7, "M"], [-208, 56, 8, "M"], [-208, 60, 7, "M"], [-212, 52, 7.6, "M"], [-212, 56, 9, "M"], [-212, 60, 7.4, "M"], [-216, 52, 7, "M"], [-216, 56, 7.6, "M"], [-216, 60, 6.6, "M"], [-216, 48, 5.4, "M"],
  ...[[-224, 9, 10, 10, 9], [-220, 10.6, 12.6, 12.6, 10.6], [-216, 11, 13.6, 13.6, 11], [-212, 10.6, 12.6, 12.6, 10.6], [-208, 9, 10.4, 10.4, 9]].flatMap(([x, ...h]) => h.map((y, i) => [x, 32 + i * 4, y, "H"])),
  [-220, 24, 5.4, "P"], // the miner's nook, behind the pillars
];
export const MOUTH = [-184, 40]; // where the day comes in, and the middle of it
// at: [x, z] on its wall, y 1.5 · out: the way it looks · next: who has to wake before it sleeps again (none: the hall keeps it awake) · of: the stretches it lights
export const NESTS = [
  { at: [-190.2, 36.5], out: [0, 1], next: [1], of: "E" },
  { at: [-199.5, 41.6], out: [1, 0], next: [2, 4], of: "A" },
  { at: [-198.4, 24.5], out: [0, 1], next: [3], of: "N" },
  { at: [-215.5, 20.4], out: [1, 0], next: [6], of: "P" },
  { at: [-202.4, 59.5], out: [0, -1], next: [5], of: "S" },
  { at: [-215.5, 59.4], out: [1, 0], next: [7], of: "M" },
  { at: [-218.4, 32.5], out: [0, 1], next: [], of: "H" },
  { at: [-210, 47.5], out: [0, -1], next: [], of: "H" },
];
export const SLEEP = 16; // seconds
export const LAKE = { x: -216, z: 40, rx: 5.6, rz: 5, isle: 2.1 }, STONES = [[-210.9, 40.1], [-212.5, 39.6], [-213.7, 40.2]];
const key = (x, z) => Math.floor(x / 4) * 1000 + Math.floor(z / 4), ROOF = new Map(CELLS.map((c) => [key(c[0] + 2, c[1] + 2), c]));
export const cellAt = (x, z) => ROOF.get(key(x, z)) ?? null;
/** Which nests hold: those whose next one is awake, and those of the hall. */
export const holds = (lit, i) => NESTS[i].next.length === 0 || NESTS[i].next.some((n) => lit[n]);
/** The way from a nest to another, from the middle of a cell to the next: what the sparks follow to show it. */
export function route(from, to) {
  const start = (i) => { const { at, out } = NESTS[i]; return cellAt(at[0] + out[0], at[1] + out[1]); }, a = start(from), b = start(to), came = new Map([[a, null]]);
  for (let row = [a]; row.length && !came.has(b); ) row = row.flatMap((c) => [[4, 0], [-4, 0], [0, 4], [0, -4]].flatMap(([x, z]) => { const n = cellAt(c[0] + 2 + x, c[1] + 2 + z); if (!n || came.has(n)) return []; came.set(n, c); return [n]; }));
  const line = []; for (let c = b; c; c = came.get(c)) line.unshift([c[0] + 2, c[1] + 2]); return [NESTS[from].at, ...line.slice(1, -1), NESTS[to].at];
}
