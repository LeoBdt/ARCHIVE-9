import { VOICE } from "../data/server-data.js";
import { solid } from "../engine/three-setup.js";
import { SEATS } from "../actors/seats-list.js";
import { surfMean, surfAs } from "../engine/surfaces.js";
import { cutOut } from "./archive-plan.js";
import { MAIN_W, PLAZA } from "./town.js";
import { COBBLE, KEEP, MZ, deco, paveLaid } from "./land.js";
import { g3Fit } from "../engine/grain-fitted.js";

/* ---------- the square between the drawbridge and the first street: its paving, where its things stand, and what a square is made of ---------- */
// Wide streets (14 from front to front, 7 between two houses: 23-town.js) and this square of 44 × 23. What stands on it is built in 46-square.js.
// where the ground is paved outside the courtyard and the streets (footsteps on stone): [x0, z0, x1, z1]
export let PAVED;
// the voice tents, one per voice channel (prod: the guild's voice channels, their order in Discord): the gate's end of the square, under the Crieur's
// balcony, open to the south. Two on the west half; the third and fourth take the east side; a fifth and more share the last one (its line names them all)
export const TENT_AT = [[-17.5, 66.5], [-10, 66.5], [18, 66.5], [18, 77]];
export let TENTS;
/* --- its floor, laid once ---
   One field of flagstones on each side of the road, in one tone: the tile draws the slabs, each a little different. A course of setts a metre wide
   holds each field in, along its edges and along the road, in the dark stone that frames the streets' crossings. The same course goes around the
   fountain, which is set in the floor. Nothing else is drawn: a line is there because something begins or ends. */
const FIELD = ["#a39b88", "#b5ac97", "#aaa18d", "#9a927f"], EDGE = 1, Y = 0.08;
const FOUNTAIN = [-15.1, 74.6, -9.9, 79.8]; // its basin (square.js)

const setts = (x0, z0, x1, z1) => { paveLaid(x0, z0, x1, z1); surfAs(deco, "cobble", () => deco.top(x0, Y, z0, x1 - x0, z1 - z0, surfMean(COBBLE.frame))); };
// a course around a rectangle, inside it or outside
function course([x0, z0, x1, z1], e) {
  const [a, b, c, d] = e > 0 ? [x0, z0, x1, z1] : [x0 + e, z0 + e, x1 - e, z1 - e], w = Math.abs(e);
  setts(a, b, c, b + w); setts(a, d - w, c, d); setts(a, b + w, a + w, d - w); setts(c - w, b + w, c, d - w);
}
export function layPlaza() {
  const [x0, z0, x1, z1] = PLAZA, around = [FOUNTAIN[0] - EDGE, FOUNTAIN[1] - EDGE, FOUNTAIN[2] + EDGE, FOUNTAIN[3] + EDGE]; KEEP.push([x0 - 1, z0 - 1, x1 + 1, z1 + 1]);
  for (const half of [[x0, z0, -MAIN_W, z1], [MAIN_W, z0, x1, z1]]) {
    course(half, EDGE);
    for (const [a, b, c, d] of cutOut([half[0] + EDGE, half[1] + EDGE, half[2] - EDGE, half[3] - EDGE], around)) { surfAs(deco, "flag", () => deco.top(a, Y, b, c - a, d - b, surfMean(FIELD))); paveLaid(a, b, c, d); }
  }
  course(FOUNTAIN, -EDGE);
}
// a stone basin with a column and a bowl (water stays still: it is not the moat's texture)
export function fountain(cx, cz) {
  // the basin and the bowl are water; the column is stone like the rim
  surfAs(deco, (hex) => (hex === "#3f86b8" || hex === "#9fd0f0" ? "water" : hex === "#8d8d98" ? "stone" : undefined), () => {
    const st = "#8d8d98", st2 = "#7d7d8c";
    for (const [x, z, w, d] of [[-2.6, -2.6, 5.2, 0.6], [-2.6, 2, 5.2, 0.6], [-2.6, -2, 0.6, 4], [2, -2, 0.6, 4]]) deco.box(cx + x, 0, cz + z, w, 0.7, d, st).box(cx + x - 0.05, 0.7, cz + z - 0.05, w + 0.1, 0.12, d + 0.1, st2);
    deco.top(cx - 2, 0.5, cz - 2, 4, 4, "#3f86b8").box(cx - 0.35, 0, cz - 0.35, 0.7, 1.9, 0.7, st).box(cx - 1, 1.9, cz - 1, 2, 0.3, 2, st2).top(cx - 0.8, 2.21, cz - 0.8, 1.6, 1.6, "#9fd0f0");
    solid(cx - 2.6, 0, cz - 2.6, 5.2, 0.82, 5.2);
  });
}
// a bench with a back, its middle at (x, z), facing yaw (0 = south, π/2 = east): people sit on it (SEATS, 11-seats.js)
export function bench(x, z, yaw, w = 2.2, v = deco) {
  g3Fit("bench", () => {
    const s = Math.round(Math.sin(yaw)), c = Math.round(Math.cos(yaw)), D = 0.6, X = c !== 0, wd = X ? w : D, dp = X ? D : w, x0 = x - wd / 2, z0 = z - dp / 2;
    v.box(x0, 0.4, z0, wd, 0.12, dp, "#6b4527").box(x0 + 0.1, 0, z0 + 0.1, 0.16, 0.4, 0.16, "#4a2f18").box(x0 + wd - 0.26, 0, z0 + dp - 0.26, 0.16, 0.4, 0.16, "#4a2f18").box(X ? x0 + 0.1 : x0 + wd - 0.26, 0, X ? z0 + dp - 0.26 : z0 + 0.1, 0.16, 0.4, 0.16, "#4a2f18").box(X ? x0 + wd - 0.26 : x0 + 0.1, 0, X ? z0 + 0.1 : z0 + dp - 0.26, 0.16, 0.4, 0.16, "#4a2f18");
    v.box(X ? x0 : s > 0 ? x0 : x0 + wd - 0.1, 0.62, X ? (c > 0 ? z0 : z0 + dp - 0.1) : z0, X ? wd : 0.1, 0.42, X ? 0.1 : dp, "#5a3a1e");
    // its uprights: from the ground, against the seat's back edge and behind the back they carry
    for (const u of [0.1, w - 0.26]) { if (X) v.box(x0 + u, 0, c > 0 ? z0 - 0.07 : z0 + dp, 0.16, 1, 0.07, "#4a2f18"); else v.box(s > 0 ? x0 - 0.07 : x0 + wd, 0, z0 + u, 0.07, 1, 0.16, "#4a2f18"); }
    solid(x0, 0, z0, wd, 0.52, dp); SEATS.push({ x, y: 0.52, z, yaw, w });
  });
}

export function init() {
/* ---------- the square between the drawbridge and the first street: its paving, where its things stand, and what a square is made of ---------- */
// Wide streets (14 from front to front, 7 between two houses: 23-town.js) and this square of 44 × 23. What stands on it is built in 46-square.js.
// where the ground is paved outside the courtyard and the streets (footsteps on stone): [x0, z0, x1, z1]
PAVED = [PLAZA, [-MAIN_W, MZ, MAIN_W, 208]];
// the voice tents, one per voice channel (prod: the guild's voice channels, their order in Discord): the gate's end of the square, under the Crieur's
// balcony, open to the south. Two on the west half; the third and fourth take the east side; a fifth and more share the last one (its line names them all)
TENTS = VOICE.map((_, i) => { const [x, z] = TENT_AT[Math.min(i, TENT_AT.length - 1)]; return { x, z, c: ["#b3202f", "#1d4f7a", "#1f6a45", "#7a5400"][Math.min(i, 3)] }; });
}
