/* ---------- the hanging ruins' course: where each ledge is, and what its jump asks (a trial: trial/trials/ruines.ts) ----------
   A jump leaves at 9 m/s and falls at 26 (actors/physics.js); one walks at 8 m/s, runs at 15. A ledge holds you with your feet half out (0.35), at both
   ends. So what a jump asks is its gap, less 0.7, over what a walk crosses while it rises that much: EASE. Between 0.2 and 0.6 here: never a run, never a
   jump where one doesn't see the landing, and room to spare on every one (ruins-plan.test.ts). */
// [x, z, how high its top is, width, depth, kind]: P a broken pillar, A a piece of arch, F a stone that floats, T the temple
export const LEDGES = [
  [-60, -190, 0.9, 4, 4, "P"], [-64.9, -191.8, 2, 2.6, 2.6, "P"], [-69.9, -193.6, 3.2, 2.6, 2.6, "P"], [-76.4, -194, 4.3, 6, 2.2, "A"], [-82.8, -195.4, 5.4, 2.1, 2.1, "F"], [-87.6, -193.2, 6.5, 2.1, 2.1, "F"],
  [-92.8, -195.2, 7.6, 3.4, 3.4, "P"], [-97.6, -198, 8.7, 2, 2, "F"], [-101.2, -201.8, 9.8, 2, 2, "F"], [-104.6, -206, 10.9, 3.4, 3.4, "P"], [-103.4, -211.4, 12, 2, 2, "F"], [-98.6, -213.6, 13, 2, 2, "F"],
  [-91.2, -213.2, 13.6, 7, 1.2, "A"], [-83.2, -212, 14.7, 3.4, 3.4, "P"], [-77.6, -210.6, 15.8, 2.2, 2.2, "F"], [-72.6, -212.4, 16.8, 2, 2, "F"], [-67.2, -211.2, 17.8, 4.4, 2, "A"], [-64.6, -206.4, 18.7, 2.2, 2.2, "F"], [-56, -208, 19.4, 10, 10, "T"],
];
export const SIDE = [-109.8, -207.4, 11.5, 2.6, 2.6, "F"]; // one stone aside from the course
export const REST = [6, 9, 13], END = LEDGES.length - 1; // the ones with a rope down
// the two that drift to and fro: which, along x and z how far each way, in how many seconds there and back. At most 1.3 m/s: a sixth of a walk
export const SLIDES = [{ i: 14, x: 0, z: 1.6, every: 8 }, { i: 17, x: 0.9, z: 0, every: 6 }];
export const slid = (s, t) => { const k = Math.sin((t / s.every) * Math.PI * 2); return [LEDGES[s.i][0] + s.x * k, LEDGES[s.i][1] + s.z * k]; };
/** What the jump from a to b asks, between 0 and 1 (all that a walk can do); `at` and `to`: where they stand, if not at rest. */
export function ease(a, b, at = a, to = b) {
  const dx = Math.max(0, Math.abs(at[0] - to[0]) - (a[3] + b[3]) / 2), dz = Math.max(0, Math.abs(at[1] - to[1]) - (a[4] + b[4]) / 2), rise = b[2] - a[2];
  return Math.max(0, Math.hypot(dx, dz) - 0.7) / ((8 * (9 + Math.sqrt(81 - 52 * rise))) / 26);
}
