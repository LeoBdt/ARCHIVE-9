import type { Trial } from "../declare.ts";

export default {
  name: "Sous le puits",
  about: "Une chambre secrète sous le puits du château : on y tombe par le puits, on en remonte par le seau.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: the well is then left open.
    const { init } = await import("../../game/world/well-room.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
