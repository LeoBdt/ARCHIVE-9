import type { Trial } from "../declare.ts";

export default {
  name: "L'épave du lac",
  about: "Sur la rive ouest du lac : un bateau échoué, sa cale, sa cabine, un mât où grimper et une corde pour se balancer jusqu'à l'îlot.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: nothing else grows where it lies.
    const { init } = await import("../../game/world/wreck.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
