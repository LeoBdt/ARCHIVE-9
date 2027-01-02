import type { Trial } from "../declare.ts";
import { step } from "../../game/engine/slices.js";

export default {
  name: "Les ruines suspendues",
  about: "Au nord-ouest, au pied des montagnes : un parcours de pierres en l'air jusqu'à un temple. Qui tombe revient à la dernière pierre.",
  load: async () => {
    // Asked for before the world is built: it takes its bay from the mountains.
    const { init } = await import("../../game/world/ruins.js");
    return () => step(init);
  },
} satisfies Trial;
