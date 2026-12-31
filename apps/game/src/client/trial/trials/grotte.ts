import type { Trial } from "../declare.ts";

export default {
  name: "Le jardin de la grotte",
  about: "Derrière la cascade, la grotte s'ouvre sur un puits de lumière : un cerisier, seul au milieu de l'eau.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: it digs its rock with the rest of the mountain.
    const { init } = await import("../../game/world/grotto.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
