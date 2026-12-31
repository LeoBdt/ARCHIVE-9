import type { Trial } from "../declare.ts";

export default {
  name: "L'observatoire abandonné",
  about: "Au-dessus des pins noirs : un escalier le long de la falaise, une coupole à tourner à la main, six constellations à retrouver.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: it levels a shelf in the mountains.
    const { init } = await import("../../game/world/observatory.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
