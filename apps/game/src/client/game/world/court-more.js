import { surfMean } from "../engine/surfaces.js";
import { border, signpost } from "./court-borders.js";
import { RELAY, relay, writing } from "./court-relay.js";
import { COBBLE } from "./land.js";
import { MORE } from "./more-hook.js";

/* ---------- the court reworked (trial « La cour retravaillée ») ----------
   Each way is lined with the flowers of the house it goes to, and the carriers have their yard between the two houses that send the most, the Tri and
   the waiting room. The old cart is gone: a writing table stands under the oaks. Read before the world is built: the court is then laid with it. */
// the flowers along each way, in the order of court.js: white for the main one, then red for the Tri, gold for the waiting room, orange for the
// workshop, blue for the archives, cream for the printery, violet for the spells
const LINED = ["white", "red", "red", "gold", "gold", "orange", "blue", "cream", "violet"];
MORE.court = {
  yard: RELAY,
  floors: () => ({ setts: ["cobble", surfMean(COBBLE.street)] }),
  build(v, green, edge, GREEN) {
    border(v, green, (x, z) => { const [deep, way, far] = edge(x, z); return [deep, LINED[way], far]; }, GREEN); relay(v); writing(v, 14.6, 41.2);
    signpost(v, 5.2, 28.6, [["w", "e", "red"], ["w", "w", "violet"]]); signpost(v, 10.6, 7.4, [["g", "e", "gold"], ["g", "w", "orange"]]); signpost(v, -16.6, -2.6, [["b", "n", "blue"]]);
  },
};
