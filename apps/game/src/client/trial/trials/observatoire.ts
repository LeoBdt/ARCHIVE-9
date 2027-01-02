import type { Trial } from "../declare.ts";
import { step } from "../../game/engine/slices.js";

export default {
  name: "L'observatoire abandonné",
  about: "Au-dessus des pins noirs : un escalier le long de la falaise, une coupole à tourner à la main, six constellations à retrouver.",
  load: async () => {
    // Asked for before the world is built: it levels a shelf in the mountains.
    const { init } = await import("../../game/world/observatory.js");
    return () => step(init);
  },
} satisfies Trial;
