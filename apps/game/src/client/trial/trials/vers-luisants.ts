import { step } from "../../game/engine/slices.js";
import type { Trial } from "../declare.ts";

export default {
  name: "La grotte aux vers luisants",
  about: "À l'ouest, sous les montagnes : une grotte noire qui s'éclaire en réveillant les nids, l'un après l'autre, avant qu'ils se rendorment.",
  load: async () => {
    // Asked for before the world is built: its rooms are dug in the mountains.
    const { init } = await import("../../game/world/worms.js");
    return () => step(init);
  },
} satisfies Trial;
