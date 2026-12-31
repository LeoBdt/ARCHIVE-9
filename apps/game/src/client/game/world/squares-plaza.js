import { surfAs, surfMean } from "../engine/surfaces.js";
import { cutOut } from "./archive-plan.js";
import { COBBLE, deco } from "./land.js";
import { SQ } from "./squares-hook.js";
import { MAIN_W, PLAZA } from "./town.js";

/* ---------- the town square's floor, laid once (trial) ----------
   One field of flagstones on each side of the road, in one tone: the tile draws the slabs, each a little different. A course of setts a metre wide
   holds each field in, along its edges and along the road, in the dark stone that frames the streets' crossings. The same course goes around the
   fountain, which is set in the floor. Nothing else is drawn: a line is there because something begins or ends. */
const FIELD = ["#a39b88", "#b5ac97", "#aaa18d", "#9a927f"], EDGE = 1, Y = 0.08;
const FOUNTAIN = [-15.1, 74.6, -9.9, 79.8]; // its basin (square.js)

const setts = (x0, z0, x1, z1) => surfAs(deco, "cobble", () => deco.top(x0, Y, z0, x1 - x0, z1 - z0, surfMean(COBBLE.frame)));
// a course around a rectangle, inside it or outside
function course([x0, z0, x1, z1], e) {
  const [a, b, c, d] = e > 0 ? [x0, z0, x1, z1] : [x0 + e, z0 + e, x1 - e, z1 - e], w = Math.abs(e);
  setts(a, b, c, b + w); setts(a, d - w, c, d); setts(a, b + w, a + w, d - w); setts(c - w, b + w, c, d - w);
}
export function install() {
  SQ.plaza = () => {
    const [x0, z0, x1, z1] = PLAZA, around = [FOUNTAIN[0] - EDGE, FOUNTAIN[1] - EDGE, FOUNTAIN[2] + EDGE, FOUNTAIN[3] + EDGE];
    for (const half of [[x0, z0, -MAIN_W, z1], [MAIN_W, z0, x1, z1]]) {
      course(half, EDGE);
      for (const [a, b, c, d] of cutOut([half[0] + EDGE, half[1] + EDGE, half[2] - EDGE, half[3] - EDGE], around)) surfAs(deco, "flag", () => deco.top(a, Y, b, c - a, d - b, surfMean(FIELD)));
    }
    course(FOUNTAIN, -EDGE);
  };
}
