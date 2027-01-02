import type { Trial } from "../declare.ts";
import { step } from "../../game/engine/slices.js";

export default {
  name: "Le labyrinthe de haies",
  about: "Au bout d'un défilé, près du col du Sud : des haies plus hautes que toi, une petite tour au milieu qui montre la sortie, et un raccourci caché.",
  load: async () => {
    // Asked for before the world is built: it takes its bay from the mountain with the rest.
    const { init } = await import("../../game/world/maze.js");
    return () => step(init);
  },
} satisfies Trial;
