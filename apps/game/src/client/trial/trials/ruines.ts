import type { Trial } from "../declare.ts";

export default {
  name: "Les ruines suspendues",
  about: "Au nord-ouest, au pied des montagnes : un parcours de pierres en l'air jusqu'à un temple. Qui tombe revient à la dernière pierre.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: it takes its bay from the mountains.
    const { init } = await import("../../game/world/ruins.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
