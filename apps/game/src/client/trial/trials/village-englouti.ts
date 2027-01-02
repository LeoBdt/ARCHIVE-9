import { step } from "../../game/engine/slices.js";
import type { Trial } from "../declare.ts";

export default {
  name: "Le village englouti",
  about: "À l'est, derrière un barrage : un village sous l'eau. Trois vannes à trouver pour la faire partir, puis une cloche à réveiller.",
  load: async () => {
    // Asked for before the world is built: it takes its valley from the mountains.
    const { init } = await import("../../game/world/sunken.js");
    return () => step(init);
  },
} satisfies Trial;
