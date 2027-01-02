import { step } from "../../game/engine/slices.js";
import type { Trial } from "../declare.ts";

export default {
  name: "Le vieux téléphérique",
  about: "Au sud-est, dans une vallée : une ligne en panne à remettre en marche, cabine après cabine, jusqu'au levier d'en haut.",
  load: async () => {
    // Asked for before the world is built: it takes its valley from the mountains.
    const { init } = await import("../../game/world/cableway.js");
    return () => step(init);
  },
} satisfies Trial;
