/* ---------- the abandoned cable car: where its stations stand, how its cabins run, its three lamps (a trial: trial/trials/telepherique.ts) ----------
   One straight line, west to east, from the bottom of a valley to a shelf of the mountain. Three cabins, one per stretch, each stopped by something else. */
export const Z = 168, CAB = { l: 3.4, w: 3, h: 2.5, off: 1.75 }; // the line; a cabin: its length along it, its width, under its roof, from a platform's edge to its middle
// [west edge, east edge, height of the platform]
export const STATIONS = { A: [113, 121, 3.2], B: [152, 160, 12], C: [188, 196, 22], D: [220, 236, 30] };
const dock = ([x0, x1, y], east) => [east ? x1 + CAB.off : x0 - CAB.off, y];
export const STRETCH = [["A", "B"], ["B", "C"], ["C", "D"]].map(([a, b]) => ({ a: dock(STATIONS[a], true), b: dock(STATIONS[b], false), names: [a, b] }));
export const SPEED = 3.2; // metres a second: you look around, and the longest stretch stays under twelve seconds
export const long = (s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
/** Where a cabin is, u from 0 (below) to 1 (above). */
export const at = (s, u) => [s.a[0] + (s.b[0] - s.a[0]) * u, s.a[1] + (s.b[1] - s.a[1]) * u];
/** It leaves and arrives gently: how fast at u, for where it goes. */
export const pace = (s, u, to) => { const d = Math.abs(to - u) * long(s), g = Math.min(u, 1 - u) * long(s); return Math.max(0.35, SPEED * Math.min(1, (Math.min(d, g) + 0.25) / 1.6)); };
export const PULLS = 6, STUCK = 0.42; // the first cabin hangs there; that many turns of the crank bring it back
export const LAMPS = [true, false, true], LEVERS = [[0, 1], [0, 1, 2], [1, 2]]; // the third station: what each lever changes
export const pull = (lamps, i) => lamps.map((on, k) => (LEVERS[i].includes(k) ? !on : on));
// the small cabins that run above it all once the line is alive: up on one side, down on the other, around a wheel at each end
export const LOOP = { x0: 116, y0: 15, x1: 231, y1: 41.5, r: 4.6 };
const SIDE = Math.hypot(LOOP.x1 - LOOP.x0, LOOP.y1 - LOOP.y0), TURN = Math.PI * LOOP.r;
export const ROUND = 2 * (SIDE + TURN);
/** [x, y, z, the way it looks] after d metres of the round. */
export function loop(d) {
  d = ((d % ROUND) + ROUND) % ROUND; const { x0, y0, x1, y1, r } = LOOP, along = (u, s) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, Z + s * r, s > 0 ? 1 : -1];
  if (d < SIDE) return along(d / SIDE, 1); d -= SIDE; if (d < TURN) { const a = d / r; return [x1 + Math.sin(a) * r, y1, Z + Math.cos(a) * r, 1]; }
  d -= TURN; if (d < SIDE) return along(1 - d / SIDE, -1); const a = (d - SIDE) / r; return [x0 - Math.sin(a) * r, y0, Z - Math.cos(a) * r, 1];
}
