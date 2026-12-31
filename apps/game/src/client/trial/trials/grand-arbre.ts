import type { Trial } from "../declare.ts";

export default {
  name: "Le grand arbre creux",
  about: "Dans les bois roux : un tronc où l'on entre, un escalier en colimaçon, des branches où marcher, une cabane au-dessus du Royaume.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    // Asked for before the world is built: nothing else grows where it stands.
    const { init } = await import("../../game/world/great-tree.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
