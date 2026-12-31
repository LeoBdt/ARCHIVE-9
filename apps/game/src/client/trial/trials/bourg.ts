import type { Trial } from "../declare.ts";

export default {
  name: "Dallage de la grand-place",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    const { install } = await import("../../game/world/squares-plaza.js");
    install();
    return undefined;
  },
} satisfies Trial;
