import type { Trial } from "../declare.ts";
import { step } from "../../game/engine/slices.js";

export default {
  name: "L'épave du lac",
  about: "Sur la rive ouest du lac : un bateau échoué, sa cale, sa cabine, un mât où grimper et une corde pour se balancer jusqu'à l'îlot.",
  load: async () => {
    // Asked for before the world is built: nothing else grows where it lies.
    const { init } = await import("../../game/world/wreck.js");
    return () => step(init);
  },
} satisfies Trial;
