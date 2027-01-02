import type { Trial } from "../declare.ts";
import { step } from "../../game/engine/slices.js";

export default {
  name: "Le grand arbre creux",
  about: "Dans les bois roux : un tronc où l'on entre, un escalier en colimaçon, des branches où marcher, une cabane au-dessus du Royaume.",
  load: async () => {
    // Asked for before the world is built: nothing else grows where it stands.
    const { init } = await import("../../game/world/great-tree.js");
    return () => step(init);
  },
} satisfies Trial;
