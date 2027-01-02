import type { Trial } from "../declare.ts";
import { step } from "../../game/engine/slices.js";

export default {
  name: "L'hippodrome",
  about: "Dans les prés de l'est : une piste à haies, une cloche de départ, des tribunes, et ton propre fantôme à battre.",
  load: async () => {
    // Asked for before the world is built: it takes its bay from the mountain with the rest.
    const { init } = await import("../../game/world/racecourse.js");
    return () => step(init);
  },
} satisfies Trial;
