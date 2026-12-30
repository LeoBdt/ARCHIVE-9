import type { Trial } from "../declare.ts";

export default {
  name: "Rendu",
  variants: { complet: "complet", leger: "léger" },
  order: -1,
  load: async (variant, asked) => {
    // In development it comes with its panel, and takes ?beau=avant too.
    if (import.meta.env.DEV) {
      const { start } = await import("../../game/dev/look-panel.js");
      return () => {
        start(asked);
      };
    }
    const { install } = await import("../../game/look/index.js");
    return () => {
      install(variant);
    };
  },
} satisfies Trial;
