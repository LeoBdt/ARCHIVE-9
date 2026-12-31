import { rng, V } from "../engine/boot.js";
import { torches } from "./castle.js";
import { barrel, oak } from "./land.js";
import { honour } from "./squares-honour.js";
import { SQ } from "./squares-hook.js";
import { lay } from "./squares-lay.js";
import { ways } from "./squares-ways.js";
import { yards } from "./squares-yards.js";

/* ---------- the castle's square, three ways (trial « Place du château ») ----------
   The well stays where it is (its details, its coins, its camera know the place), and so do the houses, what each has at its door, and the
   letters' routes. What changes: the floor, the lamps, what grows, where the loose things are gathered, and for one the column of milestones. */
const PLANS = { honneur: honour, metiers: yards, courrier: ways };
export function install(variant) {
  const plan = PLANS[variant]; let kind = null;
  SQ.court = {
    column: plan.column,
    pave: (v, grass, stair) => { kind = lay(v, grass, plan.at, stair); },
    soft: (x, z) => kind?.(x, z) === "lawn",
    build(v) {
      plan.build(v);
      // behind the houses, as before: three trees, a barrel, the light of the keep's back
      torches.push(V(0, 5, -30)); barrel(24, -26.5, v); oak(42, 41.5, rng(4), v); oak(-42, 40, rng(6), v); oak(-40, 14.5, rng(8), v);
    },
  };
}
