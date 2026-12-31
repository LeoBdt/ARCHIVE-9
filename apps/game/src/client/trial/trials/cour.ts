import type { Trial } from "../declare.ts";

export default {
  name: "La cour retravaillée",
  about: "La cour retravaillée : fleurs le long des chemins, cour des porteurs, table d'écriture.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: the court is laid with the rest.
    await import("../../game/world/court-more.js");
    return () => undefined;
  },
} satisfies Trial;
