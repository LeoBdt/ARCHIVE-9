import type { Trial } from "../declare.ts";

export default {
  name: "Bord du monde",
  about: "Le col du Sud se ferme par une grille dans la montagne, et d'autres terres se voient au loin.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: the rock is carved with the rest.
    const { init } = await import("../../game/world/edge.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
